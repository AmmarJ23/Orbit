// Real Claude Code sessions for the agent view (DISCUSSION.md, "Phase 2: tracking").
//
// Claude Code runs `claude-hook.sh` as an async command hook on each session event. The script
// moves the event's JSON into Orbit's inbox folder as one file, so Claude never waits on Orbit
// and events are kept while Orbit is closed. A reader thread here takes the files in time order,
// applies the state rules, matches each session to a task, stores sessions and transcript lines
// in orbit.sqlite, and sends the session list to the window as `orbit://agents`.
use crate::launch;
use crate::model::{AgentDetail, LaunchMethod, LaunchMode, LaunchModel, OpenIn, Preferences, Source, Task};
use crate::service::{now_ms, Service};
use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use serde_json::{json, Map, Value};
use std::collections::{BTreeMap, HashMap};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant, UNIX_EPOCH};

// Lines a session keeps; the window gets the newest SENT of them.
const KEEP: usize = 200;
const SENT: usize = 40;
// Every Claude Code event Orbit listens to.
pub const EVENTS: [&str; 12] = [
    "SessionStart",
    "SessionEnd",
    "UserPromptSubmit",
    "PreToolUse",
    "PostToolUse",
    "PostToolUseFailure",
    "PermissionRequest",
    "Notification",
    "Stop",
    "StopFailure",
    "SubagentStart",
    "SubagentStop",
];
// Orbit's own hook entries are the ones whose command names this script.
const SCRIPT: &str = "claude-hook.sh";
const STORAGE_ERROR: &str = "Orbit could not read or save agent sessions in its local database.";
// How long a launch waits for its session when Orbit could not read the session ID.
const PENDING_MS: u64 = 120_000;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, serde::Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum AgentState {
    Working,
    Waiting,
    Done,
    Failed,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Line {
    pub kind: &'static str,
    pub text: String,
    pub at: u64,
}

#[derive(Clone, Debug, Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
struct Session {
    id: String,
    state: AgentState,
    // Claude Code's custom session title, when there is one.
    custom_title: Option<String>,
    first_prompt: Option<String>,
    cwd: String,
    repo: String,
    branch: Option<String>,
    // Repository root and branch: manual assignments are remembered against this.
    key: String,
    task_id: Option<String>,
    // "auto" when an ID was found, "manual" when you chose the task, none otherwise.
    matched: Option<String>,
    started: u64,
    updated: u64,
    subagents: u32,
    ended: bool,
    seq: u64,
    // The tool call a permission prompt is open for (its tool_use_id, else its name), and when
    // the prompt opened. Hook events can arrive out of order, and sibling tool calls in a batch
    // keep reporting, so only this call's result, a new prompt, a stop, or a new tool call that
    // starts well after the prompt ends the waiting state.
    #[serde(default)]
    asking: Option<String>,
    #[serde(default)]
    asking_at: u64,
    // The task a launch gave this session. It comes before branch and prompt matching.
    #[serde(default)]
    pin: Option<Pin>,
    // Set when Orbit started this session.
    #[serde(default)]
    launched: Option<Launched>,
    #[serde(skip)]
    lines: Vec<Line>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Pin {
    task: Option<String>,
    // True after you changed the task with ASN.
    manual: bool,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Launched {
    launch_id: String,
    // The background session's short ID, for attach and stop. None for a Terminal launch, and
    // after the desktop app took the session over.
    short_id: Option<String>,
    // Launched with the Claude desktop app method: opened there at once, and handed over to it
    // when the first turn ends (see `handover`).
    #[serde(default)]
    desktop: bool,
}
// A launch that waits for its session: the first new session in this repository takes its task.
struct Pending {
    launch_id: String,
    task_id: String,
    repo: String,
    at: u64,
    short_id: Option<String>,
    desktop: bool,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LaunchRequest {
    launch_id: String,
    task_id: String,
    repo: String,
    prompt: String,
    #[serde(default)]
    attachments: Vec<String>,
    method: LaunchMethod,
    mode: LaunchMode,
    model: LaunchModel,
    worktree: bool,
}
#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LaunchResult {
    method: LaunchMethod,
    session_id: Option<String>,
    short_id: Option<String>,
    command: String,
    // Something the launch could not finish, shown on the launch screen.
    notice: Option<String>,
    // False when Orbit is not connected to Claude Code, so it cannot follow the session.
    tracked: bool,
    sessions: Vec<SessionView>,
}
#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RepoInfo {
    path: String,
    name: String,
    trusted: bool,
    last: u64,
}
#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LaunchRecord {
    task_id: String,
    project: Option<String>,
    repo: String,
    at: u64,
}
#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LaunchOptions {
    claude: Option<String>,
    claude_error: Option<String>,
    connected: bool,
    repos: Vec<RepoInfo>,
    launches: Vec<LaunchRecord>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SessionView {
    id: String,
    state: AgentState,
    title: String,
    cwd: String,
    repo: String,
    branch: Option<String>,
    task_id: Option<String>,
    matched: Option<String>,
    started: u64,
    updated: u64,
    subagents: u32,
    // The short ID of a background session Orbit launched: it can be opened and stopped.
    short_id: Option<String>,
    lines: Vec<Line>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentsStatus {
    pub connected: bool,
    pub settings_path: String,
    pub settings_error: Option<String>,
    pub sessions: Vec<SessionView>,
}

// What Connect or Disconnect will change in settings.json, shown before it is written.
#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SettingsPreview {
    pub path: String,
    pub backup: String,
    pub change: String,
    pub entries: usize,
}

struct Git {
    root: Option<String>,
    // The main repository folder (for a worktree, the repository it belongs to).
    main: Option<String>,
    repo: String,
    branch: Option<String>,
    at: Instant,
}

struct Inner {
    db: Connection,
    sessions: BTreeMap<String, Session>,
    // Repository-and-branch key to the task you chose (None: you chose no task).
    assignments: HashMap<String, Option<String>>,
    git: HashMap<String, Git>,
    pending: Vec<Pending>,
    // Saved pasted images, one folder per launch.
    attachments: PathBuf,
    // When Orbit last checked a desktop launch for handover (see `handover`).
    handover: HashMap<String, u64>,
    focus: Focus,
}

// Orbit's main window, for a desktop launch that must not leave the Claude desktop app in front.
#[derive(Clone)]
pub struct Focus {
    pub focused: Arc<dyn Fn() -> bool + Send + Sync>,
    pub raise: Arc<dyn Fn() + Send + Sync>,
}

// Opens a launched session in the desktop app on its own thread (the transcript wait can take a
// few seconds). The desktop app brings itself to the front when it opens the link. If Orbit was in
// front just before, Orbit takes the front back, so the launch stays in the background.
fn open_quietly(focus: &Focus, id: String) {
    let focus = focus.clone();
    std::thread::spawn(move || {
        if launch::desktop_ready(&id).is_err() {
            return;
        }
        let front = (focus.focused)();
        if launch::open_resume(&id).is_err() || !front {
            return;
        }
        let until = Instant::now() + Duration::from_secs(3);
        while (focus.focused)() && Instant::now() < until {
            std::thread::sleep(Duration::from_millis(50));
        }
        (focus.raise)();
        std::thread::sleep(Duration::from_millis(300));
        if !(focus.focused)() {
            launch::activate_orbit();
        }
    });
}

pub struct Agents {
    inner: Mutex<Inner>,
    directory: PathBuf,
    host: Arc<Service>,
    emit: Arc<dyn Fn(Vec<SessionView>) + Send + Sync>,
    stopped: AtomicBool,
}

// Agent preferences, read from the main preferences once per batch.
struct Rules {
    detail: AgentDetail,
    done_ms: u64,
    gone_ms: u64,
    silence_ms: u64,
    ignored: Vec<PathBuf>,
}
impl Rules {
    fn from(preferences: &Preferences) -> Self {
        let home = home();
        Self {
            detail: preferences.agent_detail,
            done_ms: preferences.agent_done_minutes as u64 * 60_000,
            gone_ms: preferences.agent_gone_minutes as u64 * 60_000,
            silence_ms: preferences.agent_silence_minutes as u64 * 60_000,
            ignored: preferences
                .agent_ignored
                .iter()
                .map(|path| path.trim())
                .filter(|path| !path.is_empty())
                .map(|path| match path.strip_prefix("~/") {
                    Some(rest) => home.join(rest),
                    None if path == "~" => home.clone(),
                    None => PathBuf::from(path),
                })
                .collect(),
        }
    }
    fn ignores(&self, cwd: &str) -> bool {
        let cwd = Path::new(cwd);
        self.ignored.iter().any(|folder| cwd.starts_with(folder))
    }
    fn keeps(&self, kind: &str) -> bool {
        match self.detail {
            AgentDetail::Full => true,
            AgentDetail::Tools => !matches!(kind, "prompt" | "done"),
            AgentDetail::Off => false,
        }
    }
}

fn home() -> PathBuf {
    std::env::var_os("HOME")
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from("/"))
}
pub fn settings_path() -> PathBuf {
    home().join(".claude").join("settings.json")
}
fn backup_path() -> PathBuf {
    home().join(".claude").join("settings.json.orbit-backup")
}

// One line of text, cut to `max` characters, with the cut shown.
fn short(text: &str, max: usize) -> String {
    let line = text
        .lines()
        .map(str::trim)
        .find(|line| !line.is_empty())
        .unwrap_or("");
    let mut out: String = line.chars().take(max).collect();
    if line.chars().count() > max {
        out.push('…');
    }
    out
}
fn text_of<'a>(value: &'a Value, key: &str) -> Option<&'a str> {
    value.get(key).and_then(Value::as_str).filter(|s| !s.is_empty())
}
fn base_name(path: &str) -> String {
    Path::new(path)
        .file_name()
        .map(|name| name.to_string_lossy().into_owned())
        .unwrap_or_else(|| path.to_string())
}

// MCP tools read as "server:tool", as in Claude Code's own list.
fn tool_name(name: &str) -> String {
    match name.strip_prefix("mcp__").and_then(|rest| rest.split_once("__")) {
        Some((server, tool)) => format!("{server}:{tool}"),
        None => name.to_string(),
    }
}
// "Read(src/session.ts)" from a tool name and its input, in the CLI's style.
fn tool_call(event: &Value, cwd: &str) -> String {
    let name = tool_name(text_of(event, "tool_name").unwrap_or("Tool"));
    let input = event.get("tool_input").cloned().unwrap_or(Value::Null);
    let argument = [
        "command",
        "file_path",
        "notebook_path",
        "path",
        "pattern",
        "url",
        "query",
        "skill",
        "description",
        "prompt",
    ]
    .iter()
    .find_map(|key| text_of(&input, key))
    .map(|value| {
        let value = value
            .strip_prefix(cwd)
            .map(|rest| rest.trim_start_matches('/'))
            .unwrap_or(value);
        short(value, 90)
    });
    match argument {
        Some(argument) => format!("{name}({argument})"),
        None => name.to_string(),
    }
}
// A short result line for the tools whose result has a clear summary.
fn tool_result(event: &Value) -> Option<String> {
    let name = text_of(event, "tool_name")?;
    let response = event.get("tool_response")?;
    let count = |key: &str| response.get(key).and_then(Value::as_u64);
    match name {
        "Bash" => {
            let out = text_of(response, "stdout").or_else(|| text_of(response, "stderr"));
            Some(out.map(|text| short(text, 110)).unwrap_or_else(|| "(No output)".into()))
        }
        "Read" => response
            .get("file")
            .and_then(|file| file.get("numLines"))
            .and_then(Value::as_u64)
            .map(|n| format!("Read {n} lines")),
        "Edit" | "MultiEdit" => text_of(response, "filePath").map(|p| format!("Updated {}", base_name(p))),
        "Write" => text_of(response, "filePath").map(|p| format!("Wrote {}", base_name(p))),
        "Grep" | "Glob" => count("numFiles").map(|n| format!("Found {n} files")),
        _ => None,
    }
}

// Task IDs in a branch name or a prompt, matched against the tasks Orbit has.
// Redmine: "#26430", or "26430" as its own word in a branch ("feat/26430-fix"). In a prompt a bare
// number counts only with "#" or a following "-", so "fix 3 bugs" finds nothing.
// ClickUp: "CU-abc123", or a raw ID that Orbit already knows.
fn find_tasks(text: &str, branch: bool, tasks: &[Task]) -> Vec<String> {
    let chars: Vec<char> = text.chars().collect();
    let mut words = Vec::new();
    let mut i = 0;
    while i < chars.len() {
        if chars[i].is_ascii_alphanumeric() {
            let start = i;
            while i < chars.len() && chars[i].is_ascii_alphanumeric() {
                i += 1;
            }
            let word: String = chars[start..i].iter().collect();
            let before = if start > 0 { Some(chars[start - 1]) } else { None };
            let after = chars.get(i).copied();
            words.push((word, before, after));
        } else {
            i += 1;
        }
    }
    let mut found = Vec::new();
    for (index, (word, before, after)) in words.iter().enumerate() {
        let numeric = word.chars().all(|c| c.is_ascii_digit());
        if numeric && (branch || *before == Some('#') || *after == Some('-')) {
            for task in tasks.iter().filter(|t| t.source == Source::Redmine && t.external_id == *word) {
                found.push(task.id.clone());
            }
        }
        // "CU-abc123" splits into "CU" and "abc123".
        let clickup_tagged = index > 0
            && *before == Some('-')
            && words[index - 1].0.eq_ignore_ascii_case("cu");
        if !numeric || clickup_tagged {
            for task in tasks.iter().filter(|t| {
                t.source == Source::ClickUp && t.external_id.eq_ignore_ascii_case(word)
            }) {
                found.push(task.id.clone());
            }
        }
    }
    found.sort();
    found.dedup();
    found
}

impl Agents {
    pub fn open(
        directory: &Path,
        host: Arc<Service>,
        emit: Arc<dyn Fn(Vec<SessionView>) + Send + Sync>,
        focus: Focus,
    ) -> Result<Arc<Self>, String> {
        let db = Connection::open(directory.join("orbit.sqlite")).map_err(|_| STORAGE_ERROR)?;
        db.busy_timeout(Duration::from_secs(5)).map_err(|_| STORAGE_ERROR)?;
        db.execute_batch(
            "CREATE TABLE IF NOT EXISTS agent_sessions (id TEXT PRIMARY KEY, document TEXT NOT NULL);
             CREATE TABLE IF NOT EXISTS agent_lines (session_id TEXT NOT NULL, seq INTEGER NOT NULL,
               kind TEXT NOT NULL, text TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY(session_id, seq));
             CREATE TABLE IF NOT EXISTS agent_assignments (key TEXT PRIMARY KEY, task_id TEXT);
             CREATE TABLE IF NOT EXISTS agent_launches (id TEXT PRIMARY KEY, task_id TEXT NOT NULL,
               project TEXT, repo TEXT NOT NULL, method TEXT NOT NULL, short_id TEXT, session_id TEXT,
               at INTEGER NOT NULL);",
        )
        .map_err(|_| STORAGE_ERROR)?;
        let mut sessions = BTreeMap::new();
        {
            let mut query = db
                .prepare("SELECT document FROM agent_sessions")
                .map_err(|_| STORAGE_ERROR)?;
            let rows = query
                .query_map([], |row| row.get::<_, String>(0))
                .map_err(|_| STORAGE_ERROR)?;
            for document in rows.flatten() {
                if let Ok(session) = serde_json::from_str::<Session>(&document) {
                    sessions.insert(session.id.clone(), session);
                }
            }
            let mut query = db
                .prepare("SELECT session_id, kind, text, at FROM agent_lines ORDER BY session_id, seq")
                .map_err(|_| STORAGE_ERROR)?;
            let rows = query
                .query_map([], |row| {
                    Ok((
                        row.get::<_, String>(0)?,
                        row.get::<_, String>(1)?,
                        row.get::<_, String>(2)?,
                        row.get::<_, i64>(3)?,
                    ))
                })
                .map_err(|_| STORAGE_ERROR)?;
            for (id, kind, text, at) in rows.flatten() {
                if let Some(session) = sessions.get_mut(&id) {
                    session.lines.push(Line { kind: kind_of(&kind), text, at: at as u64 });
                }
            }
        }
        let mut assignments = HashMap::new();
        {
            let mut query = db
                .prepare("SELECT key, task_id FROM agent_assignments")
                .map_err(|_| STORAGE_ERROR)?;
            let rows = query
                .query_map([], |row| Ok((row.get::<_, String>(0)?, row.get::<_, Option<String>>(1)?)))
                .map_err(|_| STORAGE_ERROR)?;
            for (key, task) in rows.flatten() {
                assignments.insert(key, task);
            }
        }
        let inbox = directory.join("agent-events");
        std::fs::create_dir_all(&inbox).map_err(|_| "Could not create Orbit's agent inbox.")?;
        // Pasted images whose session is gone, from a console you closed or an earlier run.
        let attachments = directory.join("agent-attachments");
        if let Ok(entries) = std::fs::read_dir(&attachments) {
            let used: Vec<String> = sessions.values().filter_map(|s| s.launched.as_ref().map(|l| l.launch_id.clone())).collect();
            for entry in entries.flatten() {
                let name = entry.file_name().to_string_lossy().into_owned();
                let old = entry
                    .metadata()
                    .and_then(|m| m.modified())
                    .ok()
                    .and_then(|m| m.elapsed().ok())
                    .is_some_and(|age| age > Duration::from_secs(24 * 3600));
                if old && !used.contains(&name) {
                    let _ = std::fs::remove_dir_all(entry.path());
                }
            }
        }
        let agents = Arc::new(Self {
            inner: Mutex::new(Inner { db, sessions, assignments, git: HashMap::new(), pending: Vec::new(), attachments, handover: HashMap::new(), focus }),
            directory: directory.to_path_buf(),
            host,
            emit,
            stopped: AtomicBool::new(false),
        });
        // Keep the installed script current, in case Orbit's folder moved.
        if is_connected(&read_settings().ok().flatten()) {
            let _ = agents.install_script();
        }
        Ok(agents)
    }

    pub fn start(self: &Arc<Self>) {
        let agents = Arc::clone(self);
        std::thread::spawn(move || {
            let mut tick = 0u32;
            while !agents.stopped.load(Ordering::Relaxed) {
                let changed = agents.read_inbox();
                // Timers and task matches every 5 seconds: tasks can arrive with a sync.
                let timed = tick % 10 == 0 && agents.housekeep();
                if changed || timed {
                    agents.publish();
                }
                tick = tick.wrapping_add(1);
                std::thread::sleep(Duration::from_millis(500));
            }
        });
    }
    pub fn stop(&self) {
        self.stopped.store(true, Ordering::Relaxed);
    }

    fn inbox(&self) -> PathBuf {
        self.directory.join("agent-events")
    }
    fn script(&self) -> PathBuf {
        self.directory.join(SCRIPT)
    }
    fn hook_command(&self) -> String {
        // Single quotes: the path has a space ("Application Support").
        format!("'{}'", self.script().display().to_string().replace('\'', "'\\''"))
    }

    fn install_script(&self) -> Result<(), String> {
        let inbox = self.inbox().display().to_string().replace('\'', "'\\''");
        let script = format!(
            "#!/bin/sh\n\
             # Orbit: moves one Claude Code hook event into Orbit's inbox. Orbit installs and removes it.\n\
             dir='{inbox}'\n\
             mkdir -p \"$dir\" || exit 0\n\
             tmp=\"$dir/.$$.tmp\"\n\
             cat > \"$tmp\" && mv \"$tmp\" \"$dir/$(date +%s)-$$.json\"\n\
             exit 0\n"
        );
        std::fs::write(self.script(), script).map_err(|_| "Could not write Orbit's hook script.")?;
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            std::fs::set_permissions(self.script(), std::fs::Permissions::from_mode(0o755))
                .map_err(|_| "Could not make Orbit's hook script runnable.")?;
        }
        Ok(())
    }

    // Takes the inbox files in time order. A file is deleted after its event is stored.
    fn read_inbox(&self) -> bool {
        let Ok(entries) = std::fs::read_dir(self.inbox()) else { return false };
        let mut files: Vec<(u128, String, PathBuf)> = entries
            .flatten()
            .filter(|entry| entry.file_name().to_string_lossy().ends_with(".json"))
            .filter_map(|entry| {
                let modified = entry.metadata().ok()?.modified().ok()?;
                let nanos = modified.duration_since(UNIX_EPOCH).ok()?.as_nanos();
                Some((nanos, entry.file_name().to_string_lossy().into_owned(), entry.path()))
            })
            .collect();
        if files.is_empty() {
            return false;
        }
        files.sort();
        let snapshot = self.host.snapshot();
        let rules = Rules::from(&snapshot.preferences);
        let mut inner = self.inner.lock().unwrap();
        let mut changed = false;
        for (nanos, _, path) in files.into_iter().take(500) {
            let event = std::fs::read(&path)
                .ok()
                .and_then(|bytes| serde_json::from_slice::<Value>(&bytes).ok());
            if let Some(event) = event {
                changed |= inner.handle(&event, (nanos / 1_000_000) as u64, &rules, &snapshot.tasks);
            }
            let _ = std::fs::remove_file(&path);
        }
        changed
    }

    // Applies the timers and the task matches. True when a session changed.
    fn housekeep(&self) -> bool {
        let snapshot = self.host.snapshot();
        let rules = Rules::from(&snapshot.preferences);
        let mut inner = self.inner.lock().unwrap();
        let now = now_ms();
        inner.pending.retain(|p| now.saturating_sub(p.at) < PENDING_MS);
        let mut changed = false;
        let mut gone = Vec::new();
        let ids: Vec<String> = inner.sessions.keys().cloned().collect();
        for id in ids {
            let session = inner.sessions.get_mut(&id).unwrap();
            let idle = now.saturating_sub(session.updated);
            if rules.ignores(&session.cwd)
                || idle > rules.gone_ms
                || (session.state == AgentState::Done && idle > rules.done_ms)
            {
                gone.push(id);
                continue;
            }
            // An Esc interrupt sends no event: a silent working session has stopped.
            if session.state == AgentState::Working && idle > rules.silence_ms {
                session.state = AgentState::Done;
                session.subagents = 0;
                changed = true;
                inner.save(&id);
            }
            changed |= inner.resolve(&id, &snapshot.tasks);
        }
        for id in gone {
            inner.remove(&id);
            changed = true;
        }
        drop(inner);
        let claude_path = &snapshot.preferences.agent_claude_path;
        changed |= self.poll_launched(claude_path, &rules, now);
        changed | self.handover(claude_path, now)
    }

    // Hooks are the main source of session events, but Orbit can be disconnected from Claude
    // Code, and a hook can be missed. For the background sessions it launched, Orbit also asks
    // `claude agents`, so a finished turn shows as done and a desktop launch is handed over.
    // Without hooks, Orbit takes the reply from the session's transcript.
    fn poll_launched(&self, claude_path: &str, rules: &Rules, now: u64) -> bool {
        let watched: Vec<(String, String)> = {
            let inner = self.inner.lock().unwrap();
            inner
                .sessions
                .values()
                .filter(|s| s.state == AgentState::Working)
                .filter_map(|s| Some((s.id.clone(), s.launched.as_ref()?.short_id.clone()?)))
                .collect()
        };
        if watched.is_empty() {
            return false;
        }
        let Ok(claude) = launch::find_claude(claude_path) else { return false };
        let Some(list) = launch::background_sessions(&claude) else { return false };
        let connected = is_connected(&read_settings().ok().flatten());
        let mut inner = self.inner.lock().unwrap();
        let mut changed = false;
        for (id, short_id) in watched {
            let Some(entry) = list.iter().find(|e| e.get("id").and_then(Value::as_str) == Some(short_id.as_str())) else {
                continue;
            };
            let finished = matches!(entry.get("state").and_then(Value::as_str), Some("done" | "stopped"));
            if !finished || !launch::entry_idle(entry) {
                continue;
            }
            let Some(session) = inner.sessions.get_mut(&id) else { continue };
            // With hooks, the Stop event can still be on its way: give it a few seconds.
            if session.state != AgentState::Working || (connected && now.saturating_sub(session.updated) < 10_000) {
                continue;
            }
            session.state = AgentState::Done;
            session.subagents = 0;
            session.asking = None;
            session.updated = now;
            if !connected && rules.keeps("done") {
                if let Some(reply) = launch::last_reply(&id) {
                    inner.append(&id, vec![("done", short(&reply, 200))], now);
                }
            }
            inner.save(&id);
            changed = true;
        }
        changed
    }

    // A desktop launch runs in the background and is open in the desktop app. When its turn ends,
    // Orbit stops the background process, so the desktop app is the only one to continue the
    // session. Orbit's silence rule can mark a long quiet turn done, so Orbit first asks Claude
    // Code whether the process is idle, at most every 30 s per session.
    fn handover(&self, claude_path: &str, now: u64) -> bool {
        let due: Vec<(String, String)> = {
            let mut inner = self.inner.lock().unwrap();
            let due: Vec<(String, String)> = inner
                .sessions
                .values()
                .filter(|s| s.state == AgentState::Done)
                .filter_map(|s| {
                    let launched = s.launched.as_ref().filter(|l| l.desktop)?;
                    Some((s.id.clone(), launched.short_id.clone()?))
                })
                .filter(|(id, _)| now.saturating_sub(inner.handover.get(id).copied().unwrap_or(0)) >= 30_000)
                .collect();
            for (id, _) in &due {
                inner.handover.insert(id.clone(), now);
            }
            due
        };
        if due.is_empty() {
            return false;
        }
        let Ok(claude) = launch::find_claude(claude_path) else { return false };
        let mut changed = false;
        for (id, short) in due {
            if !launch::background_idle(&claude, &short) || launch::stop(&claude, &short).is_err() {
                continue;
            }
            let mut inner = self.inner.lock().unwrap();
            inner.handover.remove(&id);
            if let Some(session) = inner.sessions.get_mut(&id) {
                if let Some(launched) = session.launched.as_mut() {
                    launched.short_id = None;
                }
                inner.append(&id, vec![("result", "Handed over to the Claude desktop app".into())], now_ms());
                inner.save(&id);
                changed = true;
            }
        }
        changed
    }

    pub fn views(&self) -> Vec<SessionView> {
        let inner = self.inner.lock().unwrap();
        inner.sessions.values().map(view).collect()
    }
    fn publish(&self) {
        (self.emit)(self.views());
    }

    pub fn status(&self) -> AgentsStatus {
        let (connected, settings_error) = match read_settings() {
            Ok(settings) => (is_connected(&settings), None),
            Err(error) => (false, Some(error)),
        };
        AgentsStatus {
            connected,
            settings_path: settings_path().display().to_string(),
            settings_error,
            sessions: self.views(),
        }
    }

    // Every stored line of one session, for LOG.
    pub fn transcript(&self, id: &str) -> Vec<Line> {
        self.inner.lock().unwrap().sessions.get(id).map(|s| s.lines.clone()).unwrap_or_default()
    }

    // ACK: a session you have seen leaves the room, with its stored lines.
    pub fn ack(&self, id: &str) -> Vec<SessionView> {
        self.inner.lock().unwrap().remove(id);
        let views = self.views();
        (self.emit)(views.clone());
        views
    }

    // Assigns a session's repository and branch to a task, or to no task, and remembers it.
    pub fn assign(&self, id: &str, task_id: Option<String>) -> Result<Vec<SessionView>, String> {
        let snapshot = self.host.snapshot();
        if let Some(task) = &task_id {
            if !snapshot.tasks.iter().any(|t| &t.id == task) {
                return Err("This task is no longer in Orbit.".into());
            }
        }
        {
            let mut inner = self.inner.lock().unwrap();
            let session = inner.sessions.get_mut(id).ok_or("This session has ended.")?;
            // A launched session keeps its own task; the choice is not remembered for the branch.
            if let Some(pin) = session.pin.as_mut() {
                pin.task = task_id.clone();
                pin.manual = true;
                inner.resolve(id, &snapshot.tasks);
                inner.save(id);
                drop(inner);
                let views = self.views();
                (self.emit)(views.clone());
                return Ok(views);
            }
            let key = session.key.clone();
            inner
                .db
                .execute(
                    "INSERT INTO agent_assignments(key, task_id) VALUES(?1, ?2)
                     ON CONFLICT(key) DO UPDATE SET task_id=excluded.task_id",
                    params![key, task_id],
                )
                .map_err(|_| STORAGE_ERROR)?;
            inner.assignments.insert(key, task_id);
            let ids: Vec<String> = inner.sessions.keys().cloned().collect();
            for other in ids {
                inner.resolve(&other, &snapshot.tasks);
            }
        }
        let views = self.views();
        (self.emit)(views.clone());
        Ok(views)
    }

    // What the launch console needs: where `claude` is, the repositories, and recent launches.
    pub fn launch_options(&self) -> LaunchOptions {
        let snapshot = self.host.snapshot();
        let (claude, claude_error) = match launch::find_claude(&snapshot.preferences.agent_claude_path) {
            Ok(path) => (Some(path.display().to_string()), None),
            Err(error) => (None, Some(error)),
        };
        let connected = is_connected(&read_settings().ok().flatten());
        // Folder to last use: tracked sessions, launches, then the Repositories setting.
        let mut folders: Vec<(String, u64)> = Vec::new();
        let mut launches = Vec::new();
        {
            let inner = self.inner.lock().unwrap();
            for session in inner.sessions.values() {
                let base = session.key.split('|').next().unwrap_or(&session.cwd).to_string();
                folders.push((base, session.updated));
            }
            let records: Vec<LaunchRecord> = match inner
                .db
                .prepare("SELECT task_id, project, repo, at FROM agent_launches ORDER BY at DESC LIMIT 200")
            {
                Ok(mut query) => query
                    .query_map([], |row| {
                        Ok(LaunchRecord {
                            task_id: row.get(0)?,
                            project: row.get(1)?,
                            repo: row.get(2)?,
                            at: row.get::<_, i64>(3)? as u64,
                        })
                    })
                    .map(|rows| rows.flatten().collect())
                    .unwrap_or_default(),
                Err(_) => Vec::new(),
            };
            launches.extend(records);
        }
        folders.extend(launches.iter().map(|l| (l.repo.clone(), l.at)));
        folders.extend(snapshot.preferences.agent_repositories.iter().map(|p| (launch::expand(p).display().to_string(), 0)));
        let mut seen: HashMap<String, Option<String>> = HashMap::new();
        let mut repos: Vec<RepoInfo> = Vec::new();
        for (folder, last) in folders {
            let root = seen
                .entry(folder.clone())
                .or_insert_with(|| launch::repo_of(&folder).map(|r| r.root))
                .clone();
            let Some(root) = root else { continue };
            match repos.iter_mut().find(|r| r.path == root) {
                Some(repo) => repo.last = repo.last.max(last),
                None => repos.push(RepoInfo {
                    name: base_name(&root),
                    trusted: launch::trusted(&root),
                    path: root,
                    last,
                }),
            }
        }
        repos.sort_by(|a, b| b.last.cmp(&a.last).then_with(|| a.name.cmp(&b.name)));
        LaunchOptions { claude, claude_error, connected, repos, launches }
    }

    // A folder you chose with Browse…: its repository, and whether Claude Code trusts it.
    pub fn check_repo(&self, path: &str) -> Result<RepoInfo, String> {
        let folder = launch::expand(path);
        if !folder.is_dir() {
            return Err("This folder does not exist.".into());
        }
        let repo = launch::repo_of(&folder.display().to_string()).ok_or("This folder is not in a git repository.")?;
        Ok(RepoInfo { trusted: launch::trusted(&repo.root), name: repo.name, path: repo.root, last: 0 })
    }

    pub fn launch(&self, request: LaunchRequest) -> Result<LaunchResult, String> {
        if request.launch_id.is_empty()
            || request.launch_id.len() > 64
            || !request.launch_id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-')
        {
            return Err("Invalid launch.".into());
        }
        if request.prompt.trim().is_empty() && request.attachments.is_empty() {
            return Err("Write a prompt first.".into());
        }
        if request.prompt.len() > 100_000 || request.attachments.len() > 20 {
            return Err("The prompt or the attachment list is too long.".into());
        }
        for path in &request.attachments {
            if !Path::new(path).is_absolute() || !Path::new(path).exists() {
                return Err(format!("This attachment is not there any more: {path}"));
            }
        }
        let snapshot = self.host.snapshot();
        let task = snapshot
            .tasks
            .iter()
            .find(|t| t.id == request.task_id)
            .cloned()
            .ok_or("This task is no longer in Orbit.")?;
        let folder = launch::expand(&request.repo).display().to_string();
        let repo = launch::repo_of(&folder).ok_or("This folder is not in a git repository.")?;
        let prompt = launch::full_prompt(&request.prompt, &request.attachments);
        let connected = is_connected(&read_settings().ok().flatten());
        let at = now_ms();
        let record = |inner: &Inner, short: Option<&str>, session: Option<&str>| {
            let _ = inner.db.execute(
                "INSERT INTO agent_launches(id, task_id, project, repo, method, short_id, session_id, at)
                 VALUES(?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)
                 ON CONFLICT(id) DO UPDATE SET short_id=excluded.short_id, session_id=excluded.session_id",
                params![
                    request.launch_id,
                    task.id,
                    task.project,
                    repo.root,
                    match request.method {
                        LaunchMethod::Background => "background",
                        LaunchMethod::Terminal => "terminal",
                        LaunchMethod::Desktop => "desktop",
                    },
                    short,
                    session,
                    at as i64
                ],
            );
        };
        // A Terminal launch leaves you to press Enter, so Orbit gets no session ID. The first new
        // session from that repository takes the task (see `Pending`).
        if request.method == LaunchMethod::Terminal {
            launch::open_deep_link(&repo.root, &prompt)?;
            let command = launch::deep_link(&repo.root, &prompt);
            let mut inner = self.inner.lock().unwrap();
            record(&inner, None, None);
            inner.pending.push(Pending {
                launch_id: request.launch_id.clone(),
                task_id: task.id.clone(),
                repo: repo.root.clone(),
                at,
                short_id: None,
                desktop: false,
            });
            drop(inner);
            return Ok(LaunchResult {
                method: request.method,
                session_id: None,
                short_id: None,
                command,
                notice: None,
                tracked: connected,
                sessions: self.views(),
            });
        }
        if !launch::trusted(&repo.root) {
            return Err("Claude Code does not trust this folder yet. Launch it with the Terminal method once and accept the trust prompt.".into());
        }
        let claude = launch::find_claude(&snapshot.preferences.agent_claude_path)?;
        let args = launch::background_args(
            &launch::session_name(&task),
            request.mode,
            request.model,
            request.worktree,
            &prompt,
        );
        let short = launch::start_background(&claude, &repo.root, &args)?;
        let found = launch::lookup(&claude, &short);
        // The Claude desktop app method is a background launch that also opens in the desktop app.
        let desktop = request.method == LaunchMethod::Desktop;
        let mut session_id = found.as_ref().map(|(id, _)| id.clone());
        {
            let mut inner = self.inner.lock().unwrap();
            record(&inner, Some(&short), found.as_ref().map(|(id, _)| id.as_str()));
            match &found {
                Some((id, cwd)) => {
                    let cwd = if cwd.is_empty() { repo.root.clone() } else { cwd.clone() };
                    if !inner.sessions.contains_key(id) {
                        inner.create(id, &cwd, at);
                    }
                    let session = inner.sessions.get_mut(id).unwrap();
                    if session.first_prompt.is_none() {
                        session.first_prompt = Some(prompt.chars().take(2000).collect());
                    }
                    session.pin = Some(Pin { task: Some(task.id.clone()), manual: false });
                    session.launched = Some(Launched { launch_id: request.launch_id.clone(), short_id: Some(short.clone()), desktop });
                    // Without hooks no event reports the prompt (see `poll_launched`).
                    if !connected && session.lines.is_empty() && Rules::from(&snapshot.preferences).keeps("prompt") {
                        inner.append(id, vec![("prompt", self::short(&prompt, 200))], at);
                    }
                    inner.resolve(id, &snapshot.tasks);
                    inner.save(id);
                }
                // Orbit could not read the session ID. Hooks still report the session: take the
                // newest unclaimed session that started in this repository since the launch, or
                // else the first one that arrives.
                None => {
                    let claimed = inner
                        .sessions
                        .values()
                        .filter(|s| s.pin.is_none() && s.started + 5_000 >= at)
                        .filter(|s| inner.git.get(&s.cwd).and_then(|g| g.main.as_ref()) == Some(&repo.root))
                        .max_by_key(|s| s.started)
                        .map(|s| s.id.clone());
                    match claimed {
                        Some(id) => {
                            let session = inner.sessions.get_mut(&id).unwrap();
                            session.pin = Some(Pin { task: Some(task.id.clone()), manual: false });
                            session.launched = Some(Launched { launch_id: request.launch_id.clone(), short_id: Some(short.clone()), desktop });
                            inner.resolve(&id, &snapshot.tasks);
                            inner.save(&id);
                            record(&inner, Some(&short), Some(&id));
                            session_id = Some(id);
                        }
                        None => inner.pending.push(Pending {
                            launch_id: request.launch_id.clone(),
                            task_id: task.id.clone(),
                            repo: repo.root.clone(),
                            at,
                            short_id: Some(short.clone()),
                            desktop,
                        }),
                    }
                }
            }
        }
        self.publish();
        let mut command = launch::command_line(&args);
        let mut notice = None;
        if desktop {
            // The session already runs. Opening waits for its transcript (see
            // `launch::open_in_desktop`), so it happens on its own thread. With no ID yet, the
            // session opens when its first event arrives (see `handle`).
            match &session_id {
                Some(id) => {
                    command.push_str(&format!(" && open 'claude://resume?session={id}'"));
                    open_quietly(&self.inner.lock().unwrap().focus, id.clone());
                }
                None => notice = Some("The session runs in the background. It opens in the desktop app when Orbit sees its first event.".into()),
            }
        }
        Ok(LaunchResult {
            method: request.method,
            session_id,
            short_id: Some(short),
            command,
            notice,
            tracked: connected,
            sessions: self.views(),
        })
    }

    fn short_id(&self, id: &str) -> Result<String, String> {
        self.inner
            .lock()
            .unwrap()
            .sessions
            .get(id)
            .and_then(|s| s.launched.as_ref())
            .and_then(|l| l.short_id.clone())
            .ok_or_else(|| "Orbit did not start this session in the background, so it cannot open it.".into())
    }

    // Opens a terminal attached to a background session Orbit launched.
    // With **Open sessions in** set to the desktop app, a done session moves there: Orbit stops
    // the background process first, so only one process writes the session, then the desktop
    // app imports it under the same ID. A working or waiting session still has a live turn, and
    // a failed one is dropped when its process ends, so those open in the terminal instead.
    pub fn attach(&self, id: &str) -> Result<(), String> {
        let short = self.short_id(id)?;
        let preferences = self.host.snapshot().preferences;
        let claude = launch::find_claude(&preferences.agent_claude_path)?;
        let done = self.inner.lock().unwrap().sessions.get(id).is_some_and(|s| s.state == AgentState::Done);
        if preferences.agent_open_in != OpenIn::Desktop || !done {
            return launch::attach(&claude, &short, preferences.agent_terminal_app, &self.directory.join("agent-launch"));
        }
        launch::stop(&claude, &short)?;
        launch::open_in_desktop(id)?;
        {
            let mut inner = self.inner.lock().unwrap();
            if let Some(session) = inner.sessions.get_mut(id) {
                // The session now lives in the desktop app: no background process to open or stop.
                if let Some(launched) = session.launched.as_mut() {
                    launched.short_id = None;
                }
                inner.append(id, vec![("result", "Opened in the Claude desktop app".into())], now_ms());
                inner.save(id);
            }
        }
        self.publish();
        Ok(())
    }

    // Stops a background session Orbit launched. A stopped session sends no Stop event.
    pub fn stop_session(&self, id: &str) -> Result<Vec<SessionView>, String> {
        let short = self.short_id(id)?;
        let claude = launch::find_claude(&self.host.snapshot().preferences.agent_claude_path)?;
        launch::stop(&claude, &short)?;
        {
            let mut inner = self.inner.lock().unwrap();
            let now = now_ms();
            if let Some(session) = inner.sessions.get_mut(id) {
                session.state = AgentState::Done;
                session.subagents = 0;
                session.asking = None;
                session.updated = now;
                inner.append(id, vec![("result", "Stopped from Orbit".into())], now);
                inner.save(id);
            }
        }
        let views = self.views();
        (self.emit)(views.clone());
        Ok(views)
    }

    // Saves a pasted image for a launch and returns its path.
    pub fn save_paste(&self, launch_id: &str, data: &str, extension: &str) -> Result<String, String> {
        if launch_id.is_empty() || launch_id.len() > 64 || !launch_id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-') {
            return Err("Invalid launch.".into());
        }
        if !["png", "jpg", "jpeg", "gif", "webp"].contains(&extension) {
            return Err("Orbit can attach PNG, JPEG, GIF, or WebP images.".into());
        }
        let bytes = launch::decode_base64(data).ok_or("The pasted image could not be read.")?;
        if bytes.is_empty() || bytes.len() > 20 * 1024 * 1024 {
            return Err("The pasted image is empty or larger than 20 MB.".into());
        }
        let folder = self.inner.lock().unwrap().attachments.join(launch_id);
        std::fs::create_dir_all(&folder).map_err(|_| "Could not create the attachment folder.")?;
        let count = std::fs::read_dir(&folder).map(|d| d.count()).unwrap_or(0);
        let file = folder.join(format!("paste-{}.{extension}", count + 1));
        std::fs::write(&file, bytes).map_err(|_| "Could not save the pasted image.")?;
        Ok(file.display().to_string())
    }

    // The hook entries Orbit adds: one async command per event.
    fn entries(&self) -> Map<String, Value> {
        let command = self.hook_command();
        EVENTS
            .iter()
            .map(|event| {
                let mut group = Map::new();
                if matches!(*event, "PreToolUse" | "PostToolUse" | "PostToolUseFailure" | "PermissionRequest") {
                    group.insert("matcher".into(), json!("*"));
                }
                group.insert(
                    "hooks".into(),
                    json!([{ "type": "command", "command": command, "async": true, "timeout": 10 }]),
                );
                (event.to_string(), json!([Value::Object(group)]))
            })
            .collect()
    }

    pub fn preview(&self, connect: bool) -> Result<SettingsPreview, String> {
        let settings = read_settings()?;
        let (change, entries) = if connect {
            let entries = self.entries();
            let mut text = serde_json::to_string_pretty(&json!({ "hooks": entries })).unwrap_or_default();
            text.push('\n');
            (text, EVENTS.len())
        } else {
            let mut removed = Vec::new();
            if let Some(hooks) = settings.as_ref().and_then(|s| s.get("hooks")).and_then(Value::as_object) {
                for (event, groups) in hooks {
                    for group in groups.as_array().into_iter().flatten() {
                        for hook in group.get("hooks").and_then(Value::as_array).into_iter().flatten() {
                            if is_orbit(hook) {
                                removed.push(event.clone());
                            }
                        }
                    }
                }
            }
            let count = removed.len();
            (removed.join("\n"), count)
        };
        Ok(SettingsPreview {
            path: settings_path().display().to_string(),
            backup: backup_path().display().to_string(),
            change,
            entries,
        })
    }

    pub fn connect(&self) -> Result<AgentsStatus, String> {
        let mut settings = read_settings()?.unwrap_or_else(|| json!({}));
        self.install_script()?;
        let object = settings.as_object_mut().ok_or("settings.json is not a JSON object. Orbit has not changed it.")?;
        strip_orbit(object);
        let hooks = object
            .entry("hooks")
            .or_insert_with(|| json!({}))
            .as_object_mut()
            .ok_or("The \"hooks\" key in settings.json is not an object. Orbit has not changed it.")?;
        for (event, groups) in self.entries() {
            let list = hooks.entry(event).or_insert_with(|| json!([]));
            let Some(list) = list.as_array_mut() else {
                return Err("A hook event in settings.json is not a list. Orbit has not changed it.".into());
            };
            list.extend(groups.as_array().cloned().unwrap_or_default());
        }
        write_settings(&settings)?;
        Ok(self.status())
    }

    pub fn disconnect(&self) -> Result<AgentsStatus, String> {
        if let Some(mut settings) = read_settings()? {
            if let Some(object) = settings.as_object_mut() {
                strip_orbit(object);
                write_settings(&settings)?;
            }
        }
        Ok(self.status())
    }
}

fn kind_of(kind: &str) -> &'static str {
    match kind {
        "prompt" => "prompt",
        "tool" => "tool",
        "result" => "result",
        "error" => "error",
        "ask" => "ask",
        "sub" => "sub",
        "done" => "done",
        _ => "result",
    }
}

fn view(session: &Session) -> SessionView {
    let title = session
        .custom_title
        .clone()
        .or_else(|| session.first_prompt.as_deref().map(|p| short(p, 80)))
        .unwrap_or_else(|| "New session".into());
    let from = session.lines.len().saturating_sub(SENT);
    SessionView {
        id: session.id.clone(),
        state: session.state,
        title,
        cwd: session.cwd.clone(),
        repo: session.repo.clone(),
        branch: session.branch.clone(),
        task_id: session.task_id.clone(),
        matched: session.matched.clone(),
        started: session.started,
        updated: session.updated,
        subagents: session.subagents,
        short_id: session.launched.as_ref().and_then(|l| l.short_id.clone()),
        lines: session.lines[from..].to_vec(),
    }
}

impl Inner {
    fn create(&mut self, id: &str, cwd: &str, at: u64) {
        let (root, repo, branch) = self.git(cwd, true);
        let key = format!("{}|{}", root.unwrap_or_else(|| cwd.to_string()), branch.clone().unwrap_or_default());
        self.sessions.insert(
            id.to_string(),
            Session {
                id: id.to_string(),
                state: AgentState::Working,
                custom_title: None,
                first_prompt: None,
                cwd: cwd.to_string(),
                repo,
                branch,
                key,
                task_id: None,
                matched: None,
                started: at,
                updated: at,
                subagents: 0,
                ended: false,
                seq: 0,
                asking: None,
                asking_at: 0,
                pin: None,
                launched: None,
                lines: Vec::new(),
            },
        );
    }

    fn git(&mut self, cwd: &str, fresh: bool) -> (Option<String>, String, Option<String>) {
        if let Some(git) = self.git.get(cwd) {
            if !fresh && git.at.elapsed() < Duration::from_secs(60) {
                return (git.root.clone(), git.repo.clone(), git.branch.clone());
            }
        }
        let program = if Path::new("/usr/bin/git").exists() { "/usr/bin/git" } else { "git" };
        let output = std::process::Command::new(program)
            .args(["-C", cwd, "rev-parse", "--path-format=absolute", "--show-toplevel", "--git-common-dir", "--abbrev-ref", "HEAD"])
            .stdin(std::process::Stdio::null())
            .stderr(std::process::Stdio::null())
            .output();
        let lines: Vec<String> = output
            .ok()
            .filter(|o| o.status.success())
            .map(|o| String::from_utf8_lossy(&o.stdout).lines().map(str::to_string).collect())
            .unwrap_or_default();
        let git = if lines.len() >= 3 {
            // A worktree's folder is named after the worktree; the repository is the common
            // directory's parent.
            let repo = lines[1]
                .strip_suffix("/.git")
                .map(base_name)
                .unwrap_or_else(|| base_name(&lines[0]));
            let branch = Some(lines[2].clone()).filter(|b| b != "HEAD");
            let main = Some(lines[1].strip_suffix("/.git").map(str::to_string).unwrap_or_else(|| lines[0].clone()));
            Git { root: Some(lines[0].clone()), main, repo, branch, at: Instant::now() }
        } else {
            Git { root: None, main: None, repo: base_name(cwd), branch: None, at: Instant::now() }
        };
        let out = (git.root.clone(), git.repo.clone(), git.branch.clone());
        self.git.insert(cwd.to_string(), git);
        out
    }

    // One hook event. True when the session list changed.
    fn handle(&mut self, event: &Value, at: u64, rules: &Rules, tasks: &[Task]) -> bool {
        let Some(id) = text_of(event, "session_id").map(str::to_string) else { return false };
        let name = text_of(event, "hook_event_name").unwrap_or("");
        let cwd = text_of(event, "cwd").unwrap_or("/").to_string();
        if rules.ignores(&cwd) {
            if self.sessions.contains_key(&id) {
                self.remove(&id);
                return true;
            }
            return false;
        }
        if name == "SessionEnd" {
            // A done session stays for its lifetime; the others end with the session.
            let Some(session) = self.sessions.get_mut(&id) else { return false };
            // A desktop launch still runs in the background until Orbit hands it over. When the
            // desktop app opens the session, it starts its own check process on the same ID, and
            // that process ends at once. Its SessionEnd must not end the background session.
            if session.launched.as_ref().is_some_and(|l| l.desktop && l.short_id.is_some()) {
                return false;
            }
            if session.state == AgentState::Done {
                session.ended = true;
                self.save(&id);
            } else {
                self.remove(&id);
            }
            return true;
        }
        // These events alone do not start a session in Orbit (a late event after ACK, say).
        if !self.sessions.contains_key(&id)
            && matches!(name, "SessionStart" | "Notification" | "SubagentStop")
        {
            return false;
        }
        let prompt = name == "UserPromptSubmit";
        if !self.sessions.contains_key(&id) {
            self.create(&id, &cwd, at);
            // A Terminal launch, or a background launch whose ID Orbit could not read, waits
            // for the first new session in its repository.
            let main = self.git.get(&cwd).and_then(|g| g.main.clone());
            if let Some(index) = self
                .pending
                .iter()
                .position(|p| Some(&p.repo) == main.as_ref() && at + 5_000 >= p.at && at < p.at + PENDING_MS)
            {
                let pending = self.pending.remove(index);
                let _ = self.db.execute(
                    "UPDATE agent_launches SET session_id=?1 WHERE id=?2",
                    params![id, pending.launch_id],
                );
                let session = self.sessions.get_mut(&id).unwrap();
                session.pin = Some(Pin { task: Some(pending.task_id), manual: false });
                session.launched = Some(Launched { launch_id: pending.launch_id, short_id: pending.short_id, desktop: pending.desktop });
                if pending.desktop {
                    open_quietly(&self.focus, id.clone());
                }
            }
        } else if prompt {
            // The branch can change between prompts.
            let (root, repo, branch) = self.git(&cwd, true);
            let session = self.sessions.get_mut(&id).unwrap();
            session.key = format!("{}|{}", root.unwrap_or_else(|| cwd.clone()), branch.clone().unwrap_or_default());
            session.repo = repo;
            session.branch = branch;
            session.cwd = cwd.clone();
        }
        let inside = text_of(event, "agent_type").map(|t| format!("{t} · "));
        let mut lines: Vec<(&'static str, String)> = Vec::new();
        let session = self.sessions.get_mut(&id).unwrap();
        session.updated = session.updated.max(at);
        session.ended = false;
        if let Some(title) = text_of(event, "session_title") {
            session.custom_title = Some(short(title, 80));
        }
        let call_id = text_of(event, "tool_use_id")
            .or_else(|| text_of(event, "tool_name"))
            .map(str::to_string);
        // Tool events set working unless a permission prompt is still open (see `asking`).
        let resumes = match (name, &session.asking) {
            (_, None) => true,
            ("PostToolUse" | "PostToolUseFailure", Some(asking)) => call_id.as_ref() == Some(asking),
            ("PreToolUse", Some(asking)) => {
                call_id.as_ref() != Some(asking) && at > session.asking_at + 2_000
            }
            _ => false,
        };
        if resumes && matches!(name, "PreToolUse" | "PostToolUse" | "PostToolUseFailure" | "SubagentStart") {
            session.asking = None;
            session.state = AgentState::Working;
        }
        if matches!(name, "UserPromptSubmit" | "Stop" | "StopFailure") {
            session.asking = None;
        }
        match name {
            "SessionStart" => {}
            "UserPromptSubmit" => {
                let text = text_of(event, "prompt").unwrap_or("");
                if session.first_prompt.is_none() && !text.trim().is_empty() {
                    session.first_prompt = Some(text.chars().take(2000).collect());
                }
                session.state = AgentState::Working;
                lines.push(("prompt", short(text, 200)));
            }
            "PreToolUse" => {
                let call = tool_call(event, &cwd);
                // An Agent call's own line comes from SubagentStart.
                if text_of(event, "tool_name") != Some("Agent") && text_of(event, "tool_name") != Some("Task") {
                    lines.push(("tool", format!("{}{call}", inside.clone().unwrap_or_default())));
                }
            }
            "PostToolUse" => {
                if let Some(result) = tool_result(event) {
                    lines.push(("result", result));
                }
            }
            "PostToolUseFailure" => {
                // "Exit code 1\ncat: missing.txt: No such file" reads as "Exit code 1 · cat: …".
                let error = text_of(event, "error")
                    .map(|e| {
                        let lines: Vec<&str> = e.lines().map(str::trim).filter(|l| !l.is_empty()).take(2).collect();
                        short(&lines.join(" · "), 110)
                    })
                    .unwrap_or_else(|| "failed".into());
                let tool = tool_name(text_of(event, "tool_name").unwrap_or("Tool"));
                if event.get("is_interrupt").and_then(Value::as_bool) == Some(true) {
                    lines.push(("error", format!("{tool}: interrupted")));
                } else {
                    lines.push(("error", format!("{tool}: {error}")));
                }
            }
            "PermissionRequest" => {
                session.state = AgentState::Waiting;
                session.asking = call_id.clone();
                session.asking_at = at;
                lines.push(("ask", format!("Allow {}?", tool_call(event, &cwd))));
            }
            "Notification" => {
                // The permission prompt duplicates PermissionRequest; the idle prompt is ignored.
                if text_of(event, "notification_type") == Some("elicitation_dialog") {
                    session.state = AgentState::Waiting;
                    lines.push(("ask", short(text_of(event, "message").unwrap_or("Claude has a question."), 110)));
                } else {
                    return false;
                }
            }
            "Stop" => {
                session.state = AgentState::Done;
                session.subagents = 0;
                if let Some(reply) = text_of(event, "last_assistant_message") {
                    lines.push(("done", short(reply, 200)));
                }
            }
            "StopFailure" => {
                session.state = AgentState::Failed;
                session.subagents = 0;
                let error = event
                    .get("error")
                    .map(|e| match e {
                        Value::String(s) => s.clone(),
                        Value::Object(o) => o
                            .get("message")
                            .or_else(|| o.get("type"))
                            .and_then(Value::as_str)
                            .unwrap_or("API error")
                            .to_string(),
                        _ => "API error".into(),
                    })
                    .or_else(|| text_of(event, "error_type").map(str::to_string))
                    .unwrap_or_else(|| "API error".into());
                lines.push(("error", format!("Stopped: {}", short(&error, 110))));
            }
            "SubagentStart" => {
                session.subagents += 1;
                let kind = text_of(event, "agent_type").unwrap_or("agent");
                lines.push(("sub", format!("Agent({kind}) running · {} subagent{}", session.subagents, if session.subagents == 1 { "" } else { "s" })));
            }
            "SubagentStop" => {
                // Claude Code's own helper agents stop without a start; they get no line.
                if session.subagents == 0 {
                    return false;
                }
                session.subagents -= 1;
                let kind = text_of(event, "agent_type").unwrap_or("agent");
                lines.push(("sub", format!("Agent({kind}) finished")));
            }
            _ => return false,
        }
        let lines: Vec<(&'static str, String)> = lines.into_iter().filter(|(kind, _)| rules.keeps(kind)).collect();
        self.append(&id, lines, at);
        self.resolve(&id, tasks);
        self.save(&id);
        true
    }

    fn append(&mut self, id: &str, lines: Vec<(&'static str, String)>, at: u64) {
        let Some(session) = self.sessions.get_mut(id) else { return };
        for (kind, text) in lines {
            session.seq += 1;
            let _ = self.db.execute(
                "INSERT OR REPLACE INTO agent_lines(session_id, seq, kind, text, at) VALUES(?1, ?2, ?3, ?4, ?5)",
                params![id, session.seq as i64, kind, text, at as i64],
            );
            session.lines.push(Line { kind, text, at });
        }
        if session.lines.len() > KEEP {
            session.lines.drain(..session.lines.len() - KEEP);
            let _ = self.db.execute(
                "DELETE FROM agent_lines WHERE session_id=?1 AND seq<=?2",
                params![id, (session.seq as i64) - KEEP as i64],
            );
        }
    }

    // The task for a session: your choice for its repository and branch, else an ID found in
    // the branch, else in the first prompt. Two different tasks found means no task.
    fn resolve(&mut self, id: &str, tasks: &[Task]) -> bool {
        let Some(session) = self.sessions.get(id) else { return false };
        let (task, matched) = if let Some(pin) = &session.pin {
            // A launched task that is no longer in Orbit shows at the station.
            let task = pin.task.clone().filter(|t| tasks.iter().any(|known| &known.id == t));
            (task, Some(if pin.manual { "manual" } else { "launch" }.to_string()))
        } else if let Some(choice) = self.assignments.get(&session.key) {
            (choice.clone(), Some("manual".to_string()))
        } else {
            let from_branch = session.branch.as_deref().map(|b| find_tasks(b, true, tasks)).unwrap_or_default();
            let found = if from_branch.is_empty() {
                session.first_prompt.as_deref().map(|p| find_tasks(p, false, tasks)).unwrap_or_default()
            } else {
                from_branch
            };
            if found.len() == 1 {
                (Some(found[0].clone()), Some("auto".to_string()))
            } else {
                (None, None)
            }
        };
        let session = self.sessions.get_mut(id).unwrap();
        if session.task_id == task && session.matched == matched {
            return false;
        }
        session.task_id = task;
        session.matched = matched;
        self.save(id);
        true
    }

    fn save(&self, id: &str) {
        if let Some(session) = self.sessions.get(id) {
            if let Ok(document) = serde_json::to_string(session) {
                let _ = self.db.execute(
                    "INSERT INTO agent_sessions(id, document) VALUES(?1, ?2)
                     ON CONFLICT(id) DO UPDATE SET document=excluded.document",
                    params![id, document],
                );
            }
        }
    }
    fn remove(&mut self, id: &str) {
        if let Some(launched) = self.sessions.get(id).and_then(|s| s.launched.clone()) {
            let _ = std::fs::remove_dir_all(self.attachments.join(&launched.launch_id));
        }
        self.sessions.remove(id);
        let _ = self.db.execute("DELETE FROM agent_sessions WHERE id=?1", params![id]);
        let _ = self.db.execute("DELETE FROM agent_lines WHERE session_id=?1", params![id]);
    }
}

fn is_orbit(hook: &Value) -> bool {
    hook.get("command")
        .and_then(Value::as_str)
        .is_some_and(|command| command.contains("my.ammar.orbit") && command.contains(SCRIPT))
}
fn is_connected(settings: &Option<Value>) -> bool {
    let Some(hooks) = settings.as_ref().and_then(|s| s.get("hooks")).and_then(Value::as_object) else {
        return false;
    };
    EVENTS.iter().all(|event| {
        hooks
            .get(*event)
            .and_then(Value::as_array)
            .into_iter()
            .flatten()
            .any(|group| group.get("hooks").and_then(Value::as_array).into_iter().flatten().any(is_orbit))
    })
}
// Removes Orbit's hooks only. A group, event or "hooks" key that holds nothing else goes too.
fn strip_orbit(settings: &mut Map<String, Value>) {
    let Some(hooks) = settings.get_mut("hooks").and_then(Value::as_object_mut) else { return };
    let mut touched = false;
    for groups in hooks.values_mut() {
        let Some(list) = groups.as_array_mut() else { continue };
        for group in list.iter_mut() {
            if let Some(inner) = group.get_mut("hooks").and_then(Value::as_array_mut) {
                let before = inner.len();
                inner.retain(|hook| !is_orbit(hook));
                touched |= inner.len() != before;
            }
        }
        list.retain(|group| {
            group.get("hooks").and_then(Value::as_array).map_or(true, |inner| !inner.is_empty())
        });
    }
    if touched {
        hooks.retain(|_, groups| groups.as_array().map_or(true, |list| !list.is_empty()));
        if hooks.is_empty() {
            settings.remove("hooks");
        }
    }
}
// None when there is no settings file yet.
fn read_settings() -> Result<Option<Value>, String> {
    let path = settings_path();
    let text = match std::fs::read_to_string(&path) {
        Ok(text) => text,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(None),
        Err(_) => return Err(format!("Orbit could not read {}.", path.display())),
    };
    if text.trim().is_empty() {
        return Ok(None);
    }
    serde_json::from_str(&text)
        .map(Some)
        .map_err(|error| format!("{} is not valid JSON ({error}). Orbit has not changed it.", path.display()))
}
fn write_settings(settings: &Value) -> Result<(), String> {
    let path = settings_path();
    let backup = backup_path();
    // The first change keeps a copy of the file as it was.
    if path.exists() && !backup.exists() {
        std::fs::copy(&path, &backup).map_err(|_| "Orbit could not back up settings.json. It has not changed it.")?;
    }
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent).map_err(|_| "Orbit could not create ~/.claude.")?;
    }
    let mut text = serde_json::to_string_pretty(settings).map_err(|_| "Orbit could not write settings.json.")?;
    text.push('\n');
    let temporary = path.with_extension("json.orbit-tmp");
    std::fs::write(&temporary, text).map_err(|_| "Orbit could not write settings.json.")?;
    std::fs::rename(&temporary, &path).map_err(|_| "Orbit could not write settings.json.".into())
}

#[cfg(test)]
mod tests {
    use super::*;
    fn task(id: &str, source: Source, external: &str) -> Task {
        Task {
            id: id.into(),
            source,
            parent_id: None,
            external_id: external.into(),
            title: id.into(),
            project: None,
            priority: None,
            url: String::new(),
            state: crate::model::OrbitState::NotStarted,
            completed_from: None,
            upstream_present: true,
            seed: 1,
            hidden: false,
        }
    }
    #[test]
    fn finds_task_ids() {
        let tasks = [task("r1", Source::Redmine, "26430"), task("c1", Source::ClickUp, "86c1abcde")];
        assert_eq!(find_tasks("feat/26430-fix-timeout", true, &tasks), ["r1"]);
        assert_eq!(find_tasks("fix #26430 please", false, &tasks), ["r1"]);
        assert!(find_tasks("fix 26430 please", false, &tasks).is_empty());
        assert_eq!(find_tasks("CU-86c1abcde", true, &tasks), ["c1"]);
        assert_eq!(find_tasks("look at 86C1ABCDE", false, &tasks), ["c1"]);
        assert_eq!(find_tasks("26430 and CU-86c1abcde", true, &tasks).len(), 2);
    }
    #[test]
    fn strips_only_orbit_hooks() {
        let mut settings = json!({
            "env": {},
            "hooks": {
                "Stop": [
                    { "hooks": [{ "type": "command", "command": "node other.js" }] },
                    { "hooks": [{ "type": "command", "command": "'/x/my.ammar.orbit/claude-hook.sh'" }] }
                ],
                "PreToolUse": [{ "matcher": "*", "hooks": [{ "type": "command", "command": "'/x/my.ammar.orbit/claude-hook.sh'" }] }]
            }
        });
        strip_orbit(settings.as_object_mut().unwrap());
        assert_eq!(settings, json!({ "env": {}, "hooks": { "Stop": [{ "hooks": [{ "type": "command", "command": "node other.js" }] }] } }));
        let mut only = json!({ "hooks": { "Stop": [{ "hooks": [{ "command": "'/x/my.ammar.orbit/claude-hook.sh'" }] }] } });
        strip_orbit(only.as_object_mut().unwrap());
        assert_eq!(only, json!({}));
    }
}
