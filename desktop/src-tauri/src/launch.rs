// Starting Claude Code sessions from Orbit (DISCUSSION.md, "Phase 3: launch").
//
// These are the parts that talk to the system: finding `claude`, checking folder trust and
// repositories, running `claude --bg`, opening the deep link, and opening a terminal that attaches
// to a background session. agents.rs owns the sessions and the database.
use crate::model::{LaunchMode, LaunchModel, Source, TerminalApp, Task};
use serde_json::Value;
use std::io::{BufRead, BufReader, Read};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::Mutex;
use std::time::{Duration, Instant};

// Where `claude` was found, and the setting it was found for.
static CLAUDE: Mutex<Option<(String, PathBuf)>> = Mutex::new(None);

fn home() -> PathBuf {
    std::env::var_os("HOME").map(PathBuf::from).unwrap_or_else(|| PathBuf::from("/"))
}
pub fn expand(path: &str) -> PathBuf {
    let path = path.trim();
    match path.strip_prefix("~/") {
        Some(rest) => home().join(rest),
        None if path == "~" => home(),
        None => PathBuf::from(path),
    }
}

// An app opened from Finder has a short PATH. Add the usual install folders so `claude` and the
// tools it starts are found.
fn path_env(claude: &Path) -> String {
    let mut parts: Vec<String> = Vec::new();
    if let Some(dir) = claude.parent() {
        parts.push(dir.display().to_string());
    }
    let home = home();
    for dir in [
        home.join(".local/bin").display().to_string(),
        "/opt/homebrew/bin".into(),
        "/usr/local/bin".into(),
        "/usr/bin".into(),
        "/bin".into(),
        "/usr/sbin".into(),
        "/sbin".into(),
    ] {
        parts.push(dir);
    }
    if let Some(path) = std::env::var_os("PATH") {
        parts.push(path.to_string_lossy().into_owned());
    }
    parts.join(":")
}

// The setting, else your login shell, else the usual install folders.
pub fn find_claude(setting: &str) -> Result<PathBuf, String> {
    let setting = setting.trim().to_string();
    if !setting.is_empty() {
        let path = expand(&setting);
        return if path.is_file() {
            Ok(path)
        } else {
            Err(format!("The Claude Code path in settings ({}) is not a file.", path.display()))
        };
    }
    if let Some((for_setting, path)) = CLAUDE.lock().unwrap().clone() {
        if for_setting == setting && path.is_file() {
            return Ok(path);
        }
    }
    let shell = std::env::var("SHELL").ok().filter(|s| s.starts_with('/')).unwrap_or_else(|| "/bin/zsh".into());
    let mut found = None;
    for flags in ["-lc", "-ilc"] {
        let output = run(Command::new(&shell).args([flags, "command -v claude"]), Duration::from_secs(10));
        if let Ok((true, out, _)) = output {
            if let Some(line) = out.lines().map(str::trim).find(|l| l.starts_with('/')) {
                if Path::new(line).is_file() {
                    found = Some(PathBuf::from(line));
                    break;
                }
            }
        }
    }
    if found.is_none() {
        let home = home();
        found = [
            PathBuf::from("/opt/homebrew/bin/claude"),
            PathBuf::from("/usr/local/bin/claude"),
            home.join(".local/bin/claude"),
            home.join(".claude/local/claude"),
        ]
        .into_iter()
        .find(|p| p.is_file());
    }
    match found {
        Some(path) => {
            *CLAUDE.lock().unwrap() = Some((setting, path.clone()));
            Ok(path)
        }
        None => Err("Orbit could not find Claude Code. Set its path in Settings → Agents → Claude Code path.".into()),
    }
}

// Runs a command with a time limit. Returns (success, stdout, stderr).
fn run(command: &mut Command, limit: Duration) -> Result<(bool, String, String), String> {
    let mut child = command
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|error| format!("Could not start {}: {error}", command.get_program().to_string_lossy()))?;
    // Read both pipes line by line on threads: a process that `claude --bg` starts could keep
    // them open after `claude` itself exits, so the reader might never see the end.
    let pipe = |reader: Box<dyn Read + Send>| {
        let (send, receive) = std::sync::mpsc::channel::<String>();
        std::thread::spawn(move || {
            for line in BufReader::new(reader).lines() {
                let Ok(line) = line else { break };
                if send.send(line).is_err() {
                    break;
                }
            }
        });
        receive
    };
    let out = pipe(Box::new(child.stdout.take().unwrap()));
    let err = pipe(Box::new(child.stderr.take().unwrap()));
    let started = Instant::now();
    let status = loop {
        if let Some(status) = child.try_wait().map_err(|_| "Could not wait for the command.")? {
            break status;
        }
        if started.elapsed() > limit {
            let _ = child.kill();
            return Err("The command did not finish in time.".into());
        }
        std::thread::sleep(Duration::from_millis(50));
    };
    // Lines written before the exit are in the channel; wait briefly for the last ones.
    let collect = |receive: std::sync::mpsc::Receiver<String>| {
        let mut lines = Vec::new();
        while let Ok(line) = receive.recv_timeout(Duration::from_millis(300)) {
            lines.push(line);
        }
        lines.join("\n")
    };
    let out = collect(out);
    let err = collect(err);
    Ok((status.success(), out, err))
}

fn claude_command(claude: &Path) -> Command {
    let mut command = Command::new(claude);
    command.env("PATH", path_env(claude));
    command
}

// Removes terminal colour and cursor codes.
fn plain(text: &str) -> String {
    let mut out = String::new();
    let mut chars = text.chars().peekable();
    while let Some(c) = chars.next() {
        if c == '\u{1b}' {
            if chars.peek() == Some(&'[') {
                chars.next();
                while let Some(&n) = chars.peek() {
                    chars.next();
                    if n.is_ascii_alphabetic() {
                        break;
                    }
                }
            }
            continue;
        }
        out.push(c);
    }
    out
}

pub struct Repo {
    // The main repository folder. For a worktree, the folder of the repository it belongs to.
    pub root: String,
    pub name: String,
}
// The repository that holds `path`, or None when it is not in a git repository.
pub fn repo_of(path: &str) -> Option<Repo> {
    let program = if Path::new("/usr/bin/git").exists() { "/usr/bin/git" } else { "git" };
    let (ok, out, _) = run(
        Command::new(program).args(["-C", path, "rev-parse", "--path-format=absolute", "--show-toplevel", "--git-common-dir"]),
        Duration::from_secs(5),
    )
    .ok()?;
    let lines: Vec<&str> = out.lines().collect();
    if !ok || lines.len() < 2 {
        return None;
    }
    let root = lines[1].strip_suffix("/.git").unwrap_or(lines[0]).to_string();
    let name = Path::new(&root).file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_else(|| root.clone());
    Some(Repo { root, name })
}

// Claude Code trusts a folder when you accepted its trust prompt there or in a parent folder.
pub fn trusted(path: &str) -> bool {
    let Ok(text) = std::fs::read_to_string(home().join(".claude.json")) else { return false };
    let Ok(config) = serde_json::from_str::<Value>(&text) else { return false };
    let Some(projects) = config.get("projects").and_then(Value::as_object) else { return false };
    let mut folder = Some(Path::new(path));
    while let Some(current) = folder {
        let key = current.display().to_string();
        if projects
            .get(&key)
            .and_then(|p| p.get("hasTrustDialogAccepted"))
            .and_then(Value::as_bool)
            == Some(true)
        {
            return true;
        }
        folder = current.parent();
    }
    false
}

// "#26430 Fix the timeout", cut to 60 characters.
pub fn session_name(task: &Task) -> String {
    let reference = match task.source {
        Source::ClickUp => format!("CU-{}", task.external_id),
        Source::Redmine => format!("#{}", task.external_id),
    };
    let full = format!("{reference} {}", task.title.split_whitespace().collect::<Vec<_>>().join(" "));
    let mut name: String = full.chars().take(60).collect();
    if full.chars().count() > 60 {
        name.pop();
        name.push('…');
    }
    name
}

// The prompt with one `@path` line per attachment. A path with a space is quoted.
pub fn full_prompt(prompt: &str, attachments: &[String]) -> String {
    let mut text = prompt.trim_end().to_string();
    if !attachments.is_empty() {
        text.push_str("\n\n");
        let lines: Vec<String> = attachments
            .iter()
            .map(|path| if path.contains(char::is_whitespace) { format!("@\"{path}\"") } else { format!("@{path}") })
            .collect();
        text.push_str(&lines.join("\n"));
    }
    // A prompt that starts with "-" would read as an option.
    if text.starts_with('-') {
        text.insert(0, ' ');
    }
    text
}

pub fn background_args(name: &str, mode: LaunchMode, model: LaunchModel, worktree: bool, prompt: &str) -> Vec<String> {
    // `--worktree [name]` takes an optional value, so it comes before the other options: last,
    // it would take the prompt as the worktree name.
    let mut args = vec!["--bg".to_string()];
    if worktree {
        args.push("--worktree".into());
    }
    args.extend(["-n".into(), name.into()]);
    let mode = match mode {
        LaunchMode::Default => None,
        LaunchMode::Manual => Some("manual"),
        LaunchMode::Plan => Some("plan"),
        LaunchMode::AcceptEdits => Some("acceptEdits"),
        LaunchMode::Auto => Some("auto"),
    };
    if let Some(mode) = mode {
        args.extend(["--permission-mode".into(), mode.into()]);
    }
    let model = match model {
        LaunchModel::Default => None,
        LaunchModel::Opus => Some("opus"),
        LaunchModel::Sonnet => Some("sonnet"),
        LaunchModel::Haiku => Some("haiku"),
    };
    if let Some(model) = model {
        args.extend(["--model".into(), model.into()]);
    }
    args.push(prompt.into());
    args
}

fn quote(arg: &str) -> String {
    if !arg.is_empty() && arg.chars().all(|c| c.is_ascii_alphanumeric() || "-_./:=@".contains(c)) {
        arg.to_string()
    } else {
        format!("'{}'", arg.replace('\'', "'\\''"))
    }
}
pub fn command_line(args: &[String]) -> String {
    let mut parts = vec!["claude".to_string()];
    parts.extend(args.iter().map(|a| quote(a)));
    parts.join(" ")
}

// Runs `claude --bg` in the folder. Returns the short session ID it prints.
pub fn start_background(claude: &Path, folder: &str, args: &[String]) -> Result<String, String> {
    let (ok, out, err) = run(claude_command(claude).current_dir(folder).args(args), Duration::from_secs(60))?;
    let out = plain(&out);
    let err = plain(&err);
    if let Some(line) = out.lines().chain(err.lines()).find(|l| l.contains("backgrounded")) {
        if let Some(id) = line.split('·').nth(1).map(str::trim).filter(|id| !id.is_empty()) {
            return Ok(id.to_string());
        }
    }
    let message = err
        .lines()
        .chain(out.lines())
        .map(str::trim)
        .find(|l| !l.is_empty())
        .unwrap_or(if ok { "Claude Code did not print a session ID." } else { "Claude Code could not start the session." })
        .to_string();
    Err(message)
}

// The full session ID and folder of a background session, from `claude agents --json --all`.
pub fn lookup(claude: &Path, short_id: &str) -> Option<(String, String)> {
    for _ in 0..10 {
        if let Ok((true, out, _)) = run(claude_command(claude).args(["agents", "--json", "--all"]), Duration::from_secs(10)) {
            if let Ok(Value::Array(list)) = serde_json::from_str::<Value>(&out) {
                for entry in list {
                    if entry.get("id").and_then(Value::as_str) == Some(short_id) {
                        let session = entry.get("sessionId").and_then(Value::as_str).map(str::to_string);
                        let cwd = entry.get("cwd").and_then(Value::as_str).unwrap_or("").to_string();
                        if let Some(session) = session {
                            return Some((session, cwd));
                        }
                    }
                }
            }
        }
        std::thread::sleep(Duration::from_millis(500));
    }
    None
}

// Claude Code's own list of background sessions (`claude agents`), or None if it cannot be read.
pub fn background_sessions(claude: &Path) -> Option<Vec<Value>> {
    let Ok((true, out, _)) = run(claude_command(claude).args(["agents", "--json", "--all"]), Duration::from_secs(10)) else {
        return None;
    };
    match serde_json::from_str::<Value>(&out) {
        Ok(Value::Array(list)) => Some(list),
        _ => None,
    }
}
// True when a `claude agents` entry has no turn running, so stopping it loses nothing.
pub fn entry_idle(entry: &Value) -> bool {
    entry.get("state").and_then(Value::as_str) != Some("working")
        && entry.get("status").and_then(Value::as_str) != Some("busy")
}
pub fn background_idle(claude: &Path, short_id: &str) -> bool {
    background_sessions(claude)
        .and_then(|list| list.into_iter().find(|entry| entry.get("id").and_then(Value::as_str) == Some(short_id)))
        .is_some_and(|entry| entry_idle(&entry))
}

fn encode(text: &str) -> String {
    let mut out = String::new();
    for byte in text.bytes() {
        if byte.is_ascii_alphanumeric() || b"-_.~".contains(&byte) {
            out.push(byte as char);
        } else {
            out.push_str(&format!("%{byte:02X}"));
        }
    }
    out
}
pub fn deep_link(folder: &str, prompt: &str) -> String {
    format!("claude-cli://open?cwd={}&q={}", encode(folder), encode(prompt))
}
pub fn open_deep_link(folder: &str, prompt: &str) -> Result<(), String> {
    open_link(&deep_link(folder, prompt))
}

// The Claude desktop app's own links (its `claude://` handler, not documented).
// `resume` imports a Claude Code session into the desktop app's sidebar under the same ID and
// opens it there. The desktop app reads the session's transcript, so output written after the
// import shows there too. (`code/new?folder=&q=` only fills in a new session's prompt, which you
// must send yourself, so Orbit does not use it.)
pub fn open_in_desktop(session_id: &str) -> Result<(), String> {
    desktop_ready(session_id)?;
    open_resume(session_id)
}
// Checks the ID and waits for the transcript. The desktop app refuses the import
// ("transcript_missing") until Claude Code has written the session's transcript, which can come
// a few seconds after `claude --bg` returns.
pub fn desktop_ready(session_id: &str) -> Result<(), String> {
    if session_id.is_empty() || !session_id.chars().all(|c| c.is_ascii_hexdigit() || c == '-') {
        return Err("This session has no valid ID.".into());
    }
    let until = Instant::now() + Duration::from_secs(30);
    while transcript(session_id).is_none() {
        if Instant::now() >= until {
            return Err("Claude Code did not write the session's transcript in time.".into());
        }
        std::thread::sleep(Duration::from_millis(250));
    }
    Ok(())
}
// Imports the session into the desktop app's sidebar under the same ID. The desktop app comes to
// the front when it opens the link, even with `open -g`.
pub fn open_resume(session_id: &str) -> Result<(), String> {
    open_link(&format!("claude://resume?session={session_id}"))
}
// Claude Code keeps each transcript at <config>/projects/<folder key>/<session id>.jsonl.
fn transcript(session_id: &str) -> Option<PathBuf> {
    let config = std::env::var_os("CLAUDE_CONFIG_DIR")
        .map(PathBuf::from)
        .unwrap_or_else(|| expand("~/.claude"));
    let file = format!("{session_id}.jsonl");
    std::fs::read_dir(config.join("projects"))
        .ok()?
        .flatten()
        .map(|dir| dir.path().join(&file))
        .find(|path| path.is_file())
}
// The text of Claude's last reply in a session's transcript. Orbit uses it when no hook reports
// the session.
pub fn last_reply(session_id: &str) -> Option<String> {
    let text = std::fs::read_to_string(transcript(session_id)?).ok()?;
    text.lines().rev().find_map(|line| {
        let entry: Value = serde_json::from_str(line).ok()?;
        if entry.get("type").and_then(Value::as_str) != Some("assistant") {
            return None;
        }
        let parts = entry.pointer("/message/content")?.as_array()?;
        let reply = parts
            .iter()
            .filter(|part| part.get("type").and_then(Value::as_str) == Some("text"))
            .filter_map(|part| part.get("text").and_then(Value::as_str))
            .collect::<Vec<_>>()
            .join("\n");
        let reply = reply.trim();
        (!reply.is_empty()).then(|| reply.to_string())
    })
}
// Brings Orbit's own app to the front through Launch Services, for when the window cannot take
// the front itself. Does nothing outside an app bundle.
pub fn activate_orbit() {
    let Ok(exe) = std::env::current_exe() else { return };
    let Some(bundle) = exe.ancestors().find(|p| p.extension().is_some_and(|e| e == "app")) else { return };
    let _ = run(Command::new("/usr/bin/open").arg(bundle), Duration::from_secs(5));
}
fn open_link(link: &str) -> Result<(), String> {
    let (ok, _, err) = run(Command::new("/usr/bin/open").arg(link), Duration::from_secs(15))?;
    if ok {
        Ok(())
    } else {
        Err(format!("macOS could not open the Claude link. {}", err.trim()))
    }
}

// Opens a terminal window that runs `claude attach <id>`. A .command file opens in a terminal app
// without any automation permission.
pub fn attach(claude: &Path, short_id: &str, app: TerminalApp, folder: &Path) -> Result<(), String> {
    if !short_id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-') {
        return Err("This session has no valid ID.".into());
    }
    std::fs::create_dir_all(folder).map_err(|_| "Could not create Orbit's launch folder.")?;
    let file = folder.join(format!("attach-{short_id}.command"));
    let claude = claude.display().to_string().replace('\'', "'\\''");
    let script = format!(
        "#!/bin/sh\n# Orbit: opens a background Claude Code session.\nexport PATH='{}'\nclear\nexec '{claude}' attach {short_id}\n",
        path_env(Path::new(&claude)).replace('\'', "'\\''")
    );
    std::fs::write(&file, script).map_err(|_| "Could not write the attach script.")?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        std::fs::set_permissions(&file, std::fs::Permissions::from_mode(0o755)).map_err(|_| "Could not make the attach script runnable.")?;
    }
    let app = match app {
        TerminalApp::Terminal => "Terminal",
        TerminalApp::Iterm => "iTerm",
    };
    let (ok, _, err) = run(Command::new("/usr/bin/open").args(["-a", app]).arg(&file), Duration::from_secs(15))?;
    if ok {
        Ok(())
    } else {
        Err(format!("Could not open {app}. {}", err.trim()))
    }
}

pub fn stop(claude: &Path, short_id: &str) -> Result<(), String> {
    let (ok, out, err) = run(claude_command(claude).args(["stop", short_id]), Duration::from_secs(20))?;
    if ok {
        Ok(())
    } else {
        let message = plain(&err).lines().chain(plain(&out).lines()).map(str::trim).find(|l| !l.is_empty()).map(str::to_string);
        Err(message.unwrap_or_else(|| "Claude Code could not stop the session.".into()))
    }
}

// Standard base64, for pasted images sent from the window.
pub fn decode_base64(text: &str) -> Option<Vec<u8>> {
    let value = |c: u8| -> Option<u32> {
        Some(match c {
            b'A'..=b'Z' => c - b'A',
            b'a'..=b'z' => c - b'a' + 26,
            b'0'..=b'9' => c - b'0' + 52,
            b'+' => 62,
            b'/' => 63,
            _ => return None,
        } as u32)
    };
    let bytes: Vec<u8> = text.bytes().filter(|b| !b.is_ascii_whitespace() && *b != b'=').collect();
    let mut out = Vec::with_capacity(bytes.len() * 3 / 4);
    for chunk in bytes.chunks(4) {
        let mut n = 0u32;
        for (i, &c) in chunk.iter().enumerate() {
            n |= value(c)? << (18 - 6 * i);
        }
        out.push((n >> 16) as u8);
        if chunk.len() > 2 {
            out.push((n >> 8) as u8);
        }
        if chunk.len() > 3 {
            out.push(n as u8);
        }
    }
    Some(out)
}
