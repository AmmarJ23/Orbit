<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="design/logo/masters/orbit-lockup-horizontal-dark.svg">
  <img src="design/logo/masters/orbit-lockup-horizontal-light.svg" alt="Orbit" width="280">
</picture>

### Your tasks and agents, as a solar system you can watch from a second screen.

Orbit is a local desktop app that turns your Redmine and ClickUp assignments into low‑poly planets.<br>
Work in progress circles the core, Claude Code agents fly around the tasks they work on,<br>
and finished work falls into the core.

<p>
  <a href="https://github.com/AmmarJ23/Orbit/releases/latest"><img src="https://img.shields.io/github/v/release/AmmarJ23/Orbit?style=flat-square&label=release&labelColor=0C1222&color=245BA8" alt="Latest release"></a>
  <img src="https://img.shields.io/badge/macOS-desktop-0C1222?style=flat-square&logo=apple&logoColor=A2D3FF" alt="macOS desktop app">
  <img src="https://img.shields.io/badge/Tauri-2-0C1222?style=flat-square&logo=tauri&logoColor=A2D3FF" alt="Tauri 2">
  <img src="https://img.shields.io/badge/Three.js-0.186-0C1222?style=flat-square&logo=threedotjs&logoColor=A2D3FF" alt="Three.js 0.186">
  <img src="https://img.shields.io/badge/Rust-SQLite%20%2B%20Keychain-0C1222?style=flat-square&logo=rust&logoColor=A2D3FF" alt="Rust, SQLite and Keychain">
  <img src="https://img.shields.io/badge/status-early%20development-245BA8?style=flat-square" alt="Status: early development">
</p>

<p>
  <a href="#install"><b>Install</b></a> ·
  <a href="#new-in-020-agents"><b>Agents</b></a> ·
  <a href="#how-it-works"><b>How it works</b></a> ·
  <a href="#privacy-by-design"><b>Privacy</b></a> ·
  <a href="desktop/README.md"><b>Desktop guide</b></a> ·
  <a href="#roadmap"><b>Roadmap</b></a>
</p>

<img src="docs/screenshots/overview.jpg" alt="Orbit's active system: a low-poly planetary system with two source orbits around a dark core, agents beside the planets they work on, unstarted tasks waiting on the outer ring, and the station at the top right" width="100%">

</div>

<br>

## Why Orbit

Task lists are built to be scanned, then closed. Orbit is built to stay open. It lives on your second monitor, keeps itself in sync, and shows the shape of your week at a glance: what you are working on, which agent needs an answer, and how much has quietly moved to done.

- **One sky for every source.** Redmine tickets ride the inner ring, ClickUp tasks the outer one. Unstarted work waits as exoplanets on the outer waiting ring.
- **Your workflow, not theirs.** Orbit keeps its own *Not started / In progress / Done* state for each task. It never writes back to Redmine or ClickUp.
- **Agents in view.** Claude Code sessions circle the planets they work on, so you see from across the room when one needs you.
- **Local and quiet.** No Orbit account, no server, no telemetry. Tasks live in SQLite on your computer, API keys in the system keychain.

## New in 0.2.0: agents

Orbit now shows your Claude Code sessions in the same sky as your tasks, and starts new ones from a cockpit.

<img src="docs/screenshots/control-room.jpg" alt="The control room: a cockpit with a curved band of screens, one for each Claude Code session. One session waits for permission, one has failed, the centre screen tracks the planet Lyra, and a launch panel sits in front" width="100%">

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/screenshots/agent-states.jpg" alt="The active system with agents at work: an amber aurora over Lyra, a dark storm on Atlas, and small craft beside Mira, Vega, Elara and Nova">
      <h3>Read a session from across the room</h3>
      <p>Each session is a small craft around its task’s planet. A flux tube means it is working, an <b>amber aurora</b> means it is waiting on you, a fading ring means it is done, and a storm means it failed.</p>
    </td>
    <td width="50%" valign="top">
      <img src="docs/screenshots/launch-console.jpg" alt="The launch console with fields for planet, repository and prompt, options for method, mode, model and worktree, a Launch button, and the exact command below it">
      <h3>Launch from a task</h3>
      <p>Pick a planet, a repository and a prompt template, attach files, and choose the mode, model and worktree. The console shows the exact <code>claude</code> command before you run it.</p>
    </td>
  </tr>
</table>

- **A screen for every session.** Six status screens show the state, repository, branch and last transcript lines. Past six, the **session board** on the centre screen lists them all, the most urgent first. Put any session on any screen, and **PIN** it there.
- **Linked to the right task.** Orbit finds the Redmine or ClickUp ID in the branch name or the first prompt. You can also assign a session by hand, and Orbit remembers the choice for that branch.
- **Open and stop.** Sessions you launch in the background can be opened in Terminal, iTerm or the Claude desktop app, and stopped from Orbit.
- **Fast way in.** The room opens in about 0.6 seconds. Scroll or pinch to zoom into a screen.

To start, open **Settings → Agents** and select **Connect Claude Code**. Orbit shows you the change to `~/.claude/settings.json` before it writes it, and **Disconnect** removes it. You need [Claude Code](https://code.claude.com) installed. Agents are built for macOS; they have not been tested on Windows.

## Features

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/screenshots/selected-task.jpg" alt="A selected ClickUp planet, Mira, ringed on the outer orbit with a callout that shows its linked note and offers Complete and De-orbit">
      <h3>Click a planet, move a task</h3>
      <p>Select any planet to see its source, status and a link back to the original ticket. <b>Enter orbit</b> starts a task with an eased transfer onto its source ring. <b>De-orbit</b> sends it back to the waiting ring.</p>
    </td>
    <td width="50%" valign="top">
      <img src="docs/screenshots/completion.jpg" alt="A completing planet breaking into debris as it crosses into the glowing core, with a callout reading Crossing the event horizon">
      <h3>Completion you can feel</h3>
      <p>Finishing a task decays its orbit. The planet spirals inward, crumbles into a debris cloud that circles once more, and falls into the core with a flare.</p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/screenshots/completion-glimpse.jpg" alt="A preview window showing the completed task reassembling in a separate completed system">
      <h3>A second system for finished work</h3>
      <p>Done tasks reassemble in their own system, shown in a live glimpse as they arrive. Travel there with one of five camera transitions: glide, warp, core, map or dip.</p>
    </td>
    <td width="50%" valign="top">
      <img src="docs/screenshots/tasks.jpg" alt="The Tasks tab listing Redmine and ClickUp tasks grouped by source and project, with subtasks, status pills and per-row visibility toggles">
      <h3>Tasks tab for the long lists</h3>
      <p>Source, then list, then task, then subtasks, with search and filters. Hide a task, a branch or a whole list from the sky. Hidden stays hidden across every sync.</p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/screenshots/notes.jpg" alt="The Notes tab with a list of notes on the left and the note Login timeout, linked to the planet Lyra, open on the right">
      <h3>Notes that orbit their task</h3>
      <p>Write notes in Markdown or rich text. A note linked to a task becomes a probe around its planet; the rest dock at the station. Notes are stored on your computer only.</p>
    </td>
    <td width="50%" valign="top">
      <img src="docs/screenshots/zen.jpg" alt="Zen mode: the planetary system alone, with every panel and control hidden">
      <h3>Zen mode</h3>
      <p>Press <kbd>Z</kbd> and every panel disappears, leaving only the sky. Made for a fullscreen second display.</p>
    </td>
  </tr>
  <tr>
    <td colspan="2" valign="top">
      <img src="docs/screenshots/completed-system.jpg" width="100%" alt="The completed system with a finished Redmine task settled on its ring around a pale core">
      <h3>Built to stay open all day</h3>
      <p>Rendering stops when the window is hidden or minimised and resumes from the latest state, with no replayed animations. Frame limit and resolution are yours to set; Orbit never degrades quality behind your back.</p>
    </td>
  </tr>
</table>

## Install

Download the latest version from [**Releases**](https://github.com/AmmarJ23/Orbit/releases/latest): a universal DMG for Mac, or an installer for Windows.

Orbit is not notarised or signed yet, so the first launch needs one extra step.

- **Mac:** drag Orbit to Applications, then run this once in Terminal:

  ```sh
  xattr -dr com.apple.quarantine /Applications/Orbit.app
  ```

- **Windows:** if SmartScreen warns you, choose **More info → Run anyway**.

Then open **Settings** (the space station, or <kbd>⌘</kbd> <kbd>,</kbd>), add your Redmine server and API key or your ClickUp token, and your assigned tasks arrive as planets.

## Build from source

You need **Node.js**, **Rust** and **Xcode** (or its Command Line Tools) on a Mac.

```sh
git clone https://github.com/AmmarJ23/Orbit.git
cd Orbit/desktop
npm ci
npm run dev
```

That opens the native app with hot reload. To see the scene without connecting anything, run the demo, which ships sample planets and animation controls:

```sh
npm run dev:demo
```

Build a standalone app bundle:

```sh
npm run build
open src-tauri/target/release/bundle/macos/Orbit.app
```

> [!NOTE]
> Local builds are development bundles without signing or notarisation. The [desktop guide](desktop/README.md) covers modes, environment flags and native verification.

## How it works

```mermaid
flowchart LR
    R[Redmine REST API] -- GET only --> W
    C[ClickUp REST API] -- GET only --> W
    A[Claude Code sessions] -- hook events --> E
    subgraph Mac["Your computer"]
        E[Agent event folder<br>read every 500 ms] --> DB
        W[Rust sync worker<br>every 20 s] --> DB[(SQLite<br>orbit.sqlite)]
        K[macOS Keychain] -. API keys .-> W
        DB --> UI[Three.js scene<br>in Tauri WebView]
        UI -- workflow state --> DB
    end
    UI -- launches --> A
```

| Layer | What it does |
| --- | --- |
| **Sync** | A native worker polls each connected source every 20 seconds, fetches every page, then reconciles. A task missing from a complete snapshot becomes Done; one that returns becomes Not started. Failed or partial fetches never change state. |
| **Storage** | One versioned, transactional document in `~/Library/Application Support/my.ammar.orbit/orbit.sqlite`: tasks, workflow states, notes, preferences and last sync. Agent sessions and their recent transcript lines have their own tables beside it. Cached tasks work offline. |
| **Agents** | Claude Code hooks write one small file for each event, and Orbit stores it and deletes the file. Hooks run in the background, so Claude never waits for Orbit. Launches run your own `claude` command. |
| **Credentials** | Keys go straight to macOS Keychain (Credential Manager on Windows) and never return to the web layer. An optional VPN can be connected automatically before each Redmine sync. |
| **Scene** | Plain JavaScript and Three.js, rendered in WKWebView. One render loop, gated on visibility rather than focus, so the sky keeps moving on a second screen. |
| **Window** | Closing hides Orbit and keeps syncing; <kbd>⌘</kbd> <kbd>Q</kbd> quits. Position, size and fullscreen are restored on launch. |

## Privacy by design

- **Read‑only integrations.** Orbit only sends `GET` requests to Redmine and ClickUp. Your source statuses are never changed.
- **No backend.** Orbit has no server. Its own requests go only to the Redmine and ClickUp servers you configure.
- **Agents use your Claude Code.** Sessions run in your own install, under your own account, and talk to Anthropic as they always do. Orbit keeps the last 200 transcript lines of each session locally; set **Transcript detail** to keep fewer or none. Showing launches in the Claude desktop app uses Remote Control and is off by default.
- **Secrets stay in the keychain.** The database stores a reference to each credential, never the key itself.
- **The demo is sealed off.** `Orbit Demo.app` has its own bundle identifier and cannot reach live storage, credentials or sync.

Orbit is an independent project, not affiliated with Anthropic, Redmine or ClickUp.

## Project layout

| Path | Contents |
| --- | --- |
| [`desktop/`](desktop/) | The app: Tauri 2 shell in Rust, Three.js scene, sync, storage, agents. |
| [`site/`](site/) | The website: one live sky, plain HTML, CSS and Three.js. |
| [`redmine/`](redmine/) | Standalone, GET‑only Redmine client and CLI. |
| [`clickup/`](clickup/) | Standalone, read‑only ClickUp client and CLI. |
| [`prototype/planetary-animation/`](prototype/planetary-animation/README.md) | The original browser animation study the app grew from. |
| [`design/`](design/) | Logo system, palette, concept art and motion research. |
| [`DISCUSSION.md`](DISCUSSION.md) | Product decisions and the locked platform direction. |

## Roadmap

- [x] Native Mac shell with restored window state and hide‑to‑background
- [x] Persistent local workflow state in SQLite
- [x] Redmine sync, with optional VPN before each sync
- [x] ClickUp sync, subtasks included
- [x] Hide and reveal tasks, branches and lists
- [x] Completed system with five travel transitions
- [x] Zen mode
- [x] Windows build
- [x] Personal notes as probes around their planets
- [x] Claude Code sessions in the sky and the control room
- [x] Launch, open and stop agents from Orbit
- [ ] Gentle sound alerts for new assignments and waiting agents
- [ ] Full navigation of the completed system
- [ ] Signed, notarised releases

<br>

<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="design/logo/masters/orbit-symbol-dark.svg">
    <img src="design/logo/masters/orbit-symbol-light.svg" alt="" width="40">
  </picture>
  <br>
  <sub>Everything in Orbit.</sub>
</div>
