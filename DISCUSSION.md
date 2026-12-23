# Personal task dashboard — discussion notes

Recorded on 9 October 2026.

## Purpose

Build a private dashboard for one person that combines tasks from Redmine, ClickUp, and personal notes. The dashboard should support viewing tasks and updating external tasks directly, with updates close to live.

The initial discussion below predates the platform decision. The locked direction recorded at the end of this document supersedes earlier proposals where they conflict.

## Task sources and API access

### Redmine

Redmine exposes a REST API with JSON support. An administrator must enable it under Administration → Settings → API. A user's API key is available on their account page and can be sent in the `X-Redmine-API-Key` header.

Fetch open issues assigned directly to the authenticated user:

```http
GET /issues.json?assigned_to_id=me&status_id=open
```

Retrieve the authenticated user's account details and numeric ID:

```http
GET /users/current.json
```

Collection results are paginated; the integration must retrieve all relevant pages.

### ClickUp

ClickUp provides a public REST API. A personal API token is suitable for this single-user dashboard and can be generated under Settings → Apps. Send it in the `Authorization` header. OAuth is an option if the application later supports other users.

Fetch workspace tasks filtered to a user's ClickUp ID:

```http
GET https://api.clickup.com/api/v2/team/{workspace_id}/task?assignees[]={user_id}
```

The API only exposes tasks the authenticated user can access. This endpoint returns up to 100 tasks per page, so pagination is required. Consider explicitly including subtasks if the dashboard should show them.

### Personal notes

Personal tasks and notes can be created directly in the dashboard and stored in its own storage. Importing notes from another app would require choosing that app and an integration method.

## API costs and near-live updates

- Self-hosted Redmine has no separate per-request API fee. A managed Redmine provider may impose its own policies, fees, or limits.
- ClickUp API access is included on Free Forever. At the time of the discussion, the documented per-token limits are 100 requests/minute for Free Forever, Unlimited, and Business; 1,000 for Business Plus; and 10,000 for Enterprise / Enterprise Plus.
- Hosting the dashboard and backend is a separate potential cost. No hosting plan or budget was chosen.
- Rate limits and plan availability should be rechecked when implementing. These figures describe the public REST API, not ClickUp's MCP service.

### Proposed synchronization approach

Use ClickUp API webhooks for task changes. Events cover task creation, updates, deletion, status changes, assignee changes, and due-date changes. The backend receives the event, updates or refreshes the task, and sends the result to the open dashboard. Webhooks support near-live behavior, but no fixed delivery latency was established.

For Redmine, begin by polling every 15–30 seconds while the dashboard is open. At a 15-second interval, one request per refresh means four requests per minute; pagination increases this. Confirm the interval is suitable for the Redmine server and its configured limits. A webhook plugin or custom integration could provide push updates if the server administrator can enable it.

Personal task changes can appear immediately. A manual refresh button and last-sync timestamp would make freshness visible. Periodic reconciliation alongside webhooks would help recover missed changes.

## Updating tasks from the dashboard

Both APIs support writing changes to the original tasks, subject to the authenticated user's permissions and each system's workflow.

### Redmine

```http
PUT /issues/{issue_id}.json
```

Updates can cover title/subject, description, status, priority, assignee, dates, custom fields, and notes/comments, subject to field and workflow restrictions. Redmine 5.0 and later can return allowed status transitions with:

```http
GET /issues/{issue_id}.json?include=allowed_statuses
```

### ClickUp

```http
PUT https://api.clickup.com/api/v2/task/{task_id}
```

Supported fields include title/name, description, status, priority, assignees, start/due dates, and time estimates. Custom fields use the separate Set Custom Field Value endpoint. Comments and other actions may require their own endpoints.

### Proposed save flow

1. The user edits a task in the dashboard.
2. The backend sends only the intended changes to the relevant service using credentials kept server-side.
3. The dashboard confirms the save after the external service accepts it, and refreshes the authoritative task state.
4. Webhooks or polling bring in changes made elsewhere.

Show save failures clearly and account for concurrent changes made by other people. Keep personal notes, daily priorities, and snoozes separate from shared external task fields, with clear labels identifying which edits affect the source task.

## Redmine assignee lookup by email

Redmine's issue filter and assignment field use numeric user IDs, rather than email addresses directly.

An administrator can search users with:

```http
GET /users.json?name=ammar%40example.com
```

The `name` filter searches login, first name, last name, and email. It is a search rather than a guaranteed exact-email lookup, so verify the returned email before selecting the user. The users-list endpoint requires administrator privileges.

After resolving a matching account, fetch its issues using the returned ID:

```http
GET /issues.json?assigned_to_id=123&status_id=open
```

Use `assigned_to_id` with that numeric ID when assigning an issue. For this personal dashboard, `assigned_to_id=me` avoids email lookup and does not require administrator privileges.

## Suggested first version

- One combined task list with Today, Overdue, Upcoming, and Inbox views.
- Source badges, project/list information, and links to the original tasks.
- Shared display fields: title, source, external ID, project/list, status, priority, due date, and original link.
- Private notes, personal daily priorities, and snoozing stored by the dashboard.
- Personal task creation and editing.
- External task editing with source-specific fields and allowed statuses.
- ClickUp webhooks, Redmine polling, manual refresh, and visible synchronization status.

The initial suggestion was to start with read-only imports; the later discussion expanded the desired capability to updating external tasks from the dashboard. No live accounts were connected and no tasks were changed during this discussion.

## Official references

- [Redmine REST API and authentication](https://www.redmine.org/projects/redmine/wiki/REST_Api)
- [Redmine issues: filters, updates, and allowed statuses](https://www.redmine.org/projects/redmine/wiki/Rest_Issues)
- [Redmine users: email search and current-user lookup](https://www.redmine.org/projects/redmine/wiki/Rest_Users)
- [Redmine plugin hooks](https://www.redmine.org/projects/redmine/wiki/Hooks)
- [ClickUp authentication](https://developer.clickup.com/docs/authentication)
- [ClickUp filtered workspace tasks](https://developer.clickup.com/reference/getfilteredteamtasks)
- [ClickUp rate limits](https://developer.clickup.com/docs/rate-limits)
- [ClickUp webhooks](https://developer.clickup.com/docs/webhooks)
- [ClickUp task updates](https://developer.clickup.com/reference/updatetask)
- [ClickUp custom field updates](https://developer.clickup.com/reference/setcustomfieldvalue)

## Locked platform direction — 9 October 2026

User approved a local desktop companion built with Tauri and Three.js. Target the current Mac first, keeping a future Windows implementation feasible. No implementation is requested by this decision alone.

### Daily use and window behavior

- Primarily an enjoyable, continuously animated second-screen dashboard for glancing at tasks and noticing new assignments.
- Launch manually, restore window placement, and usually run fullscreen. Allow hiding or minimizing when the screen is needed.
- Closing the window keeps the application running, syncing and playing subtle sound alerts for new assignments. Explicit quitting ends the application.
- New assignments receive a visual highlight and subtle sound. Updates should arrive as soon as practical, but strict real-time delivery is not required; urgent work is communicated separately.
- Access away from the usual computer is not a requirement.

### Data and integrations

- Keep integration credentials and personal notes only on the user's computer. Use local persistence; no hosted backend is selected or required for the initial architecture.
- Offline: show cached external tasks and allow personal-note edits. External task edits wait until connectivity returns; offline external-write queues are out of scope.
- Earlier hosted-backend and webhook proposals are provisional. Choose a synchronization approach compatible with the local desktop architecture; assess polling first rather than assuming a public webhook receiver.
- Redmine typically has fewer than 20 unfinished tasks. ClickUp may have more.
- Allow hiding individual tasks and subtasks within Orbit. Hidden tasks stay hidden across source updates until manually revealed; hiding is a private display setting.
- Viewing is the primary workflow. Earlier external-editing capability remains part of the product discussion; its first-version scope is not yet settled.

### 3D and performance

- Three.js renders low-poly planets with gentle, continuous movement around the centre.
- Users can rotate around the system and select planets to inspect tasks. Zoom is secondary; free-flight exploration is not required.
- Keep animation running while Orbit is visible, including when another application has focus.
- Resource efficiency is a requirement. Provide explicit user controls for frame rate, rendering resolution, shadows and effects; do not silently downgrade visual quality.
- Rendering can stop while hidden/minimized, independently of synchronization and sound alerts.
- Before full application development, validate a representative fullscreen scene on the current Mac for sustained CPU/GPU use, memory and impact on normal work. The selected rendering approach must pass that practical check; no performance guarantee has been established.
- Leave platform-specific window, credential-storage and background behavior behind clear boundaries, and test the scene in the relevant webviews before claiming Windows support.

Next proposed implementation step: a small Tauri + Three.js rendering/performance prototype. UI framework, local storage library, packaging/distribution details and exact synchronization intervals remain undecided.

### Planet creation clarification — 10 October 2026

The prototype supports creating sample planets with a name, Redmine/ClickUp source and Not started/In progress state. The user explicitly requested no persistence for prototype testing; the actual application must save planets and their states locally. This sample creation does not create external Redmine/ClickUp tasks.

### Prototype handoff and next development phase — 15 October 2026

The user considers the prototype mostly done. The next development phase is the Tauri Mac application, using the existing Three.js scene and approved interactions as the starting point. Further prototype polish can follow later.

The first milestone is a runnable native Mac app: establish the Tauri/Rust toolchain, host the existing scene, restore window placement, distinguish closing the window from quitting, and pause rendering while hidden. Validate sustained resource use in the native Mac webview as part of this milestone. This supersedes waiting for additional browser-prototype validation before starting the native shell.

Local persistence, secure credential storage, live task integrations, notes and background alerts follow the native foundation. The Redmine integration remains read-only, and Orbit owns its separate To do / Doing / Done state.

## Notes and probes — 22 October 2026

User settled the notes design in a requirements interview. No implementation is requested by this decision alone. Notes are local only, like task state, and never reach Redmine or ClickUp.

### Note model

- A note has a title and a markdown body. Markdown is the stored form.
- A note links to zero or more tasks. Each link is a separate probe in the scene.
- A note has an automatically assigned colour (see Colour), an optional pin, and created/edited times.
- Deleting a note asks for confirmation first, in the Notes tab and in the probe callout alike.

### Probes in the scene

Every note is shown as small man-made probes: one per link, or exactly one when the note is unlinked.

- **Unlinked probes rest at the settings station first, then on an outer belt** (about 11–11.8 units, past the waiting ring). The station has about 10 dock slots. Pinned notes always dock; the remaining slots go first come, first served by when the probe became unlinked; the rest drift on the belt. Pinning when the dock is full pushes the newest unpinned docked probe to the belt. Pins are capped at the slot count. When a slot frees up, the longest-waiting belt probe flies up into it.
- **Linking** sends a probe out to the planet, where it orbits as a moon. A note's first link uses its resting probe; each further link launches a new one. Unlinking returns the probe to rest if it was the note's last link, otherwise it fades out.
- **Completion:** the probe falls with the planet but does not crumble. It tumbles in the debris cloud, goes dark at the horizon, relights when the planet reassembles, and orbits it in the completed system. A reopened task brings its probes back with it.
- **Unlinking from a done task** sends the probe from the completed system back to rest in the active system. The style is a preference: Flight (real path across the gap), Jump (blink out, blink in) or Core (dive into the completed core, emerge from the active core). Reduced motion uses Jump.
- **Hiding a task** sends its probes interstellar: they burn out past the belt and fade into the stars. Links are kept. Showing the task brings them back. In the Notes tab such a link reads "Out of range · task hidden".
- **Deleting a note** makes all its probes explode at once in both systems: a small flash in the note's colour and drifting fragments, about 1.5 seconds, no shockwave and no camera shake. Reduced motion fades them out.
- Visibility rule as elsewhere: when nobody is watching, probes simply settle in their final place.

### Probe look — decided 22 October 2026

- **Probe style** (preference): Dish probe (default) or Satellite, both low-poly in the station's blue metal, about a third the size of the smallest planet. The note's colour is the light on the antenna or mast, drawn as a glow and an additive halo rather than a scene light.
- **Station docks** (preference, independent of probe style): Ring berths (default, 10 berths around the habitat ring, turning with it, empty berths faint) or Mast rack (10 berths staggered up and down the mast), or one of four tenders: a small craft on a line from the foot of the mast that holds the 10 berths instead of the station. Tug collar (short hull, turning collar), Pier barge (long truss, five berths a side), Hub urchin (faceted core, a berth at each of ten arm tips, tumbling slowly) and Deck carrier (flat deck under a solar sail, probes upright, never turns). A Tender line preference (Slack default, Taut, Beaded) shows only while a tender is chosen. Switching moves docked probes to their new berths. Added 24 October 2026.
- **Belt:** probes beyond the docks drift slowly at about 11–11.8 units, with a very faint dotted guide and no solid ring.
- **Moons:** each link has its own small orbit, spaced by link order and tilted differently so several moons don't overlap, with no trails. The same applies in the completed system.
- **Hover and select:** hovering a probe shows the note title as a small tag. Probes have no permanent labels.
- **Built 22 October 2026** (desktop/src/probes.js, probe-callout.js). Settings: Note colours, Probe style, Station docks, Probe return and Probe blink in the station's Notes tab (Motion & quality was later split into Motion, Scenery and Notes). Orbits and belt drift follow simulation time, so Pause motion stops them; flights, fades, interstellar exits and explosions answer the user's own actions and run on real time.

### Colour and light

- A note's colour is its only identifier; there is no per-note blink rhythm. All of a note's probes share it, and the Notes tab and side card show the same colour dot.
- Two colour modes, a preference: **Palette** (about 8 hand-tuned glow colours, least-used one assigned at creation and stored) and **Hashed** (hue from a hash of the note id, fixed lightness and saturation, skipping the hues used by Redmine, ClickUp and the core). Every note stores its palette slot regardless of mode, so switching is a cross-fade and switching back restores the same colours. Colours never change when a note is edited.
- **Probe blink** (preference, on by default): each probe occasionally pulses once, slowly, at random unsynchronised intervals, for atmosphere only. Off under reduced motion.
- Selecting or hovering a probe brightens all of that note's probes, in both systems, whatever the blink setting.

### Probe callout

Clicking a probe opens a callout like the planet one:

- Colour dot and title.
- Rendered markdown preview cut off at about 5 lines or 250–300 characters, with a fade. Headings shrink to body size.
- Link tags with each linked task's title and source icon. The tag for the planet this probe orbits is highlighted. Clicking a tag selects that planet, travelling to the other system if needed. Hidden tasks' tags are dimmed "Out of range". An unlinked probe shows "Unlinked".
- **Open in Notes**, plus icon buttons for pin, link (inline searchable task picker), unlink (this probe's link only; hidden when resting) and delete (inline confirmation).

### Notes in the planet callout — decided 22 October 2026

The planet callout lists the notes orbiting that planet; clicking one selects its probe and opens the probe callout, and hovering one brightens its probes. The style is a preference (station Notes tab, "Notes on planets"): **Note chips** (default, coloured chips above the actions), **Probe dots** (coloured dots beside the planet name, title on hover), **Note list** (rows with the note's first line) or **Task and Notes tabs** (a Notes tab beside the task details). Every style ends with two icon buttons: a page with a plus (**New note** — a blank note linked to this task, opened in the Notes tab with its title focused, so its probe launches) and a chain link (**Link a note** — a searchable picker inside the callout listing notes not yet on this planet, pinned first then most recently edited, each with its colour and where its probe is now; Enter picks the first row, Escape closes it). Their tooltips are short and fixed, "New linked note" and "Link existing note", because task titles can be long; the list style labels the buttons instead. A planet with no notes still shows the label and the two buttons; the label reads "Probes · 0", tabs "Notes · 0".

### Notes tab

Replaces the disabled Notes tab in the header and uses the Tasks tab's glass panel.

- Two views, remembered: **List** (notes on the left, editor on the right) and **Grid** (cards with a coloured top edge; clicking opens the editor as a sheet).
- Pinned notes are grouped at the top in both views.
- Header: search (titles and bodies), **Sort** and **Filter** buttons, view toggle, New note.
- Sort (remembered): last edited, created, title A–Z, colour, with an ascending/descending toggle. Sort applies within the pinned and other groups.
- Filter (combinable, count badge when active): link state (all, unlinked, linked), probe location (docked, belt, in orbit, completed system, out of range), linked source (Redmine, ClickUp), colour.
- Editor: **Markdown** tab (raw text) and **Rich** tab (document-style, no visible markup, formatting toolbar on selection), editing the same markdown. Rich only writes markdown back after an edit there, so viewing never normalises the text. The last used tab is remembered. An Obsidian-style live editor (markup shown only on the cursor line) remains a candidate for a later third mode.
- Rendered markdown (Rich tab, callout, side card) is sanitised before it reaches the webview.
- Empty state invites writing the first note and explains probes in one line.

### Side card

The existing "Personal notes" side card works like the source cards: count, up to 8 rows with pinned notes first, then "n more · Open in Notes".

### Preferences

New Motion & quality settings, possibly grouped under Notes: probe return style (Flight, Jump, Core), probe blink, note colour mode (Palette, Hashed). Reduced motion overrides return style to Jump and turns blink off.

### Deferred

- Whether "interstellar" becomes a place you can visit.
- Obsidian-style editor mode.
- The three return styles may ship one at a time behind the setting.

## Agents — 4 December 2026

Scope locked after a design interview. Work happens on the `feat/agent-view` branch.

### Purpose

The agent view is an added feature. It makes Orbit more than a task tracker and adds agent integration. Tasks stay the main subject of the scene. Agents are a layer on the task planets.

Orbit runs as an ambient view on a side screen most of the time. The main test for each visual is this: you can read it at a glance, in peripheral vision.

### Phases

1. **Visuals.** Build the scene and the control room with fake agents. Lock the look before any tracking code.
2. **Tracking.** Show real Claude Code sessions. Claude Code hooks send session events to Orbit. Hooks run in sessions in the Claude desktop app and in the terminal.
3. **Launch.** Start sessions from the control room.

Decide edge cases after you review phase 1: hidden tasks, the completed system, reduced motion, and sound.

Status on 2026-12-05: the phase 1 design is good enough for now. The scene craft, the state phenomena, and the control room cockpit are in place on `feat/agent-view`. Phase 2 is built and tested (see "Phase 2: tracking"). It also settles two phase 1 edge cases: hidden tasks and the completed system. Reduced motion and sound are still open. Phase 3 is decided and planned (see "Phase 3: launch").

### Scene

#### Craft

- Each Claude Code session is one craft.
- A craft flies a close orbit around its task's planet. The orbit is inside the orbits of note probes. Each craft has its own lane.
- The station is the home of all craft. Craft start, rest, and return there.
- A setting sets the maximum number of craft on one planet. Past the maximum, one craft shows a count.
- Sessions with no linked task show as one marker at the station, with a count. Select the marker to see them in the control room.

#### States

A session has four states: **working**, **waiting on you**, **done**, and **failed**. Each state shows as a planetary phenomenon, not as UI. Each state has a style setting.

| State | Style options | Default |
|---|---|---|
| Working | Flux tube and footprint, plain beam, none | Flux tube and footprint |
| Waiting on you | Aurora at the pole, halo, plume burst | Aurora at the pole |
| Done | Fading ring trace, craft light only | Fading ring trace |
| Failed | Storm spot and lightning, red craft light | Storm spot and lightning |

Descriptions of the defaults:

- **Flux tube and footprint.** A thin tube links the craft to the planet's pole. A faint spot glows where the tube meets the planet. This is based on the auroral footprint that Io makes on Jupiter.
- **Aurora at the pole.** The footprint becomes a bright auroral ring at the pole, with a slow pulse. It is the strongest signal in the scene, because it needs your action.
- **Fading ring trace.** The craft leaves a faint ring along its orbit. The ring fades over time. This is based on how the plumes of Enceladus supply Saturn's E ring.
- **Storm spot and lightning.** A small dark storm shows on the planet, with rare lightning flashes. The craft drifts out of its orbit. The storm stays until you open the session or dismiss it.

Each state uses a change in both light and motion. You can then identify a state without colour.

### Control room

Corrected on 2026-12-04: the control room is a first-person room, not a list panel.

- A new **Agents** tab in the top navigation opens the control room. The tab is next to **Overview**, **Tasks**, and **Notes**.
- The control room is a small module beside the station, on the side that faces the system. It is not the station cabin from `feat/station-view`. That cabin does not have the right mood.
- The camera flies to the module, the view dips to dark, and you sit inside. Drag to look around, all the way round (the limit of 100° to each side was removed on 2026-12-23). Scroll or pinch to zoom up to 4 times towards the pointer (the view is enlarged and does not turn; while zoomed in, a drag slides across it first); the screens are drawn with more pixels once the zoom stops (Screen detail: Sharper when you zoom in by default, Always sharp, or Standard). Press Esc or select another tab to leave.
- Revised on 2026-12-04 after review: the room is a cockpit. A faceted canopy wraps the front and climbs to the ceiling, so the system fills most of the view. The struts run from the sill up to the ceiling edge.
- The mood is mission control with cockpit details: a metal deck under the screens with ambient strips, an overhead switch panel with blinking lights, a faceted desk round the seat with levers and armrests, handrails, cable bundles, and a floor grating. References: the Orion and Crew Dragon glass cockpits (large central screens, few physical switches), airliner overhead panels, and supercar carbon centre tunnels.
- The console is one curved band of screens in a shared housing, edge to edge, with the planet screen in the centre. The launch terminal sits in front of it, on the desk. The terminals are bright panels. The text uses the Claude Code CLI type and colours: `>` for the prompt, `⏺` for tool calls, `⎿` for results, and the spinner while working.
- Status terminals: six on the dash, one session on each. A terminal shows the state, the title, the task, the repository, the elapsed time, and the last lines of the transcript. A band in the state's colour runs along the top. Waiting sessions get the terminals nearest the centre. Past six sessions, see **Session board**. Select a status terminal to track its session's planet on the planet screen. You stay in the room. Status terminals on the tracked planet get an accent frame.
- Planet screen: the large centre screen. A camera tracks one planet and shows it live, with the sessions on that planet. The arrows step through the planets. Select the planet to leave the room and fly to it.
- Launch control: a small panel with cut corners that stands on the back of the desk's centre section. It holds the launch screen, a **REPO** knob, a **PROMPT** knob, and a lit **LAUNCH** button in a hatched surround. It launches an agent on the tracked planet. In phase 1 it adds a demo session. In phase 3 it starts a real Claude Code session.
- Deck, added on 2026-12-23: it carries the console. Each screen edge has a bolted clamp on the deck and a rib under it. The screens stand a little above the deck, and their cables run along it (a power cable, a signal cable and a flat data ribbon) from clamp to clamp, held by straps. At the middle of each screen, a junction box sends all three over the lip into a socket at the foot of the screen. Vented covers close the space between the ribs. Before this, it was a plain carbon shelf that did not show what held the screens.
- Bezel strips: under each console screen, in the panels' style. A status screen's strip has its name (MFD 1 to MFD 6), a **TRK** key that tracks the session's planet, a **PIN** key, and a lamp that shows the session's state. The planet screen's strip has **◀**, **FLY**, **▶**, and **BOARD** keys.
- **Session board**, added on 2026-12-12 because the room showed only six sessions. It lists every session on the centre screen, the most urgent first.
  - Select a session on the board, then select the status screen that should show it. Any of the six screens can take it. If the session already has its own screen, the two screens swap. If not, the session that was there takes the least urgent screen, or stays on the board only.
  - A screen keeps the session you put there until you press **PIN** or the session ends. **PIN** also keeps the session that a screen shows now. Pins do not survive a restart.
  - The **Centre screen** setting: **Automatic** (the default), **Planet**, **Planet and sessions**, or **Sessions**. Automatic shows the planet up to 6 sessions, the planet beside the board up to 14, and the board alone past 14. **BOARD** changes the view until you leave the room.
  - The **Finished sessions** setting: **Share a screen** (the default) or **One screen each**. Past six sessions, finished sessions share the screens that the others leave free, at most four on each. Select a tile to choose it; the soft keys then act on it. When six sessions are not finished, finished ones are on the board only.
  - The **STATUS** display on the desk's left corner counts the sessions that no screen shows.
- **Side walls**, added on 2026-12-23 because the walls looked empty. `desktop/src/room-walls.js` builds them.
  - Right: the mission board. It lists the tasks in progress, not started, and completed (at most three completed). Select a task to open **Tasks** over the room at that task. Hidden tasks are not on the board, because they have no planet. The task on the planet screen is highlighted.
  - Left: the notes board. It shows up to eight notes as cards in clips, the pinned notes first, then the latest edits. Select a card to open the note over the room. Free clips stay empty.
  - The header and the footer of a board open **Tasks** or **Notes** over the room. The footer says how many items do not fit.
  - Changed on 2026-12-23: these views first left the room, which broke the flow. Now they lie over it. Press Esc, click beside the view, or select **Agents** to go back to your seat. Select a task's title in the view to leave the room and fly to its planet.
  - Back wall: a closed airlock hatch, added on 2026-12-23 when the view became free to turn all the way round. The wall then moved back 70 cm, with one more bay with a tall locker on each side and a longer skylight. `BACK` in `control-room.js` sets where it stands.
  - System chart, right of the hatch: the system from above. Tasks in progress are on their source's orbit, and tasks not started are on the belt. The task on the planet screen has a ring. Select a planet to open **Tasks** over the room at that task.
  - The hatch works like the International Space Station's (NASA brief [OCHMO-TB-028](https://www.nasa.gov/wp-content/uploads/2023/12/ochmo-tb-028-vehicle-hatches.pdf)): a window with a hand crank that turns a ring gear, which drives eight latches at the rim. Each latch is a claw on a pivot: a rod from the gear pushes its tail, and its hook holds a roller on the frame. It has the station's pressure equalisation valve and warning label. It first had the station's instruction cards too, but they looked like paper notes on the metal, so they were removed. Cables join the valve, the crank and a gear sensor to a junction box. The first version was a tall door with a lever handle and an **AIRLOCK** label, and it looked like a door in a building. The station's hatch is nearly square. The user asked for the shape of a door, so this one is tall and a little narrower, with the window at eye level. Through the window you see the rest of the station: a tunnel, a bright module, and one more module that ends at a closed hatch (`room-corridor.js`). It is a real model at true size, and the view shifts behind the rim as your head turns. The first version was a painted picture. The user said it felt like a picture, because its perspective was too steep and nothing moved.
  - A space suit stands left of the hatch. The user asked for a suit like the ones in *Interstellar* and *The Martian*, not too bulky. The cloth, the hard chest yoke, the neck ring and the chest module follow the first. The slim fit, the coloured panels, the helmet lamp (one pod with a camera, on the left side only), the sun visor and the wrist computer follow the second. The room's lamps cast no shadows, so the suit has soft shading of its own, worked out once when the room is built. The trunk, shoulders and hips are one mesh, so no two skins overlap. The code is in `room-suit.js`. The board behind the suit has a lamp hood, a padded rest, and two service hoses that go to the pack; it has no name plate. The cables in the back corners end in two power boxes, BUS A and BUS B, which are decoration. Below the chart are the **CABIN AIR** panel and an air vent. The panel has the values that NASA requires a cabin to record: pressure, oxygen, carbon dioxide, temperature and humidity. It also has the station's alarm lights. The needles show normal values and do not move. The lights are always off: the **ASK** and **FAIL** lamps on the overhead panel show the real sessions. The user later asked for Orbit's blue in place of orange on the suit, so its bands and panels are blue. The hose from the wall socket stays orange, like the hatch seal. A first version of the boots followed the Apollo lunar overshoes, but the user chose the *Interstellar* boots as the reference: a quilted gaiter with two dark bands over the ankle, a light upper with a toe cap, a strap over the instep, and a dark, thick sole with teeth. The trousers follow the same film: side panels, a domed knee cap between two ribbed bands, a thigh pocket and a calf pocket. The pockets sit upright (the user did not like a slanted flap). The film's cream panels were tried, but the user wants the suit to stay white. Thin blue piping marks the panel seams instead.
  - The rear bays have a plant growth unit (right) and shelves with spares (left). The middle bays have a fire extinguisher (right), and emergency oxygen, a medical kit and a torch (left).
  - `desktop/src/room-decals.js` draws everything that is printed on this equipment, on one sheet.
  - All of this equipment, the lockers and the two short handrails are decoration.
- **Settings panels**, added on 2026-12-22: the controls on the overhead panel and the desk are the settings. Before this, they were decoration. `desktop/src/room-settings.js` says which setting is where, and `desktop/src/room-controls.js` builds the hardware.
  - Overhead: **SKY**, **CARDS**, **DISPLAY**, **PROBES**, **ROOM**, and **AGENTS**. The **ASK** and **FAIL** lamps show the real sessions.
  - The desk, added on 2026-12-23: one band round the seat in five flat sections, the same depth all round. It replaced a centre pedestal, two side consoles, and a separate launch panel that hung from the screens.
  - Desk, front: metal covers in the style of the lockers, with screws and vents, over a dark strip and the floor light. Before this, it was plain carbon weave.
  - Desk, centre: launch control stands at the back. In front of it is **LAUNCH**, the defaults for new sessions.
  - Desk, corners: the **STATUS** display on the left. On the right, **LEVERS** has the orbit speed and the craft for each planet.
  - Desk, left side: **SETUP** has keys for settings that need typing or a confirmation. A key opens the Settings card at that setting. The **REDMINE**, **CLICKUP**, and **CLAUDE** keys light when the source is connected.
  - Desk, right side: **TRACKING** has the transcript detail, the VPN, and the times. **WALLS** has the wall labels.
  - Select a switch to change it. Select the right half of a knob for the next option, or the left half for the previous one. You can also drag a knob or a lever. A tag beside the pointer shows the name, the value, and what a click does.
  - The controls use the inputs of the Settings card, so both always agree. A dash means that the setting does not apply now.
- The **Control room lights** setting sets the colour of the ambient strips: blue (the default), amber, or off. Amber was the default until 23 December 2026; the user chose blue.
- The **Wall labels** setting (the **SIGNS** knob on the desk's right side) sets the style of the labels on the lockers and equipment, added on 2026-12-23. **Metal plaques** (the default) are engraved plates. **Lit displays** are small dark modules with amber text. Before this, the labels were flat text in the font of the screens, which looked neither printed nor digital.
- The Agents setting has two forms: **Control room** (the default) and **Glass panel**, a list at the station.
- **Control room opening**, added on 2026-12-12 because the 2.2 s flight became annoying with daily use:
  - **Push-in** (the default): the camera leans towards the station and dissolves into the room, in about 0.6 s.
  - **Power-on**: you are in the seat at once, in the dark. The strips come up, the main lights catch, then the switches and screens light from the centre, in about 0.8 s. The room takes clicks throughout.
  - **Cut**: a short dip to dark. Reduced motion always uses it.
  - **Full flight**: a 1.2 s flight to the station. A click on the scene or a key skips it.
- The room opens directly from the completed system, and **Overview** takes you back there. Full flight uses Push-in for this case.

### Phase 2: tracking — decided 5 December 2026

Decided in a design interview on 2026-12-05. Phase 2 shows real Claude Code sessions from this Mac in the scene and in the control room.

#### Decisions

- **Scope.** Orbit tracks all Claude Code sessions on this Mac, in the terminal and in the desktop app. It does not track other machines.
- **Hooks.** **Connect Claude Code** adds global hooks to `~/.claude/settings.json`. **Disconnect** removes them. Both buttons show the change to the file before they write it.
- **Hook command.** Orbit installs `~/Library/Application Support/my.ammar.orbit/claude-hook.sh`. The script needs no `jq` or `node`. It moves each payload into the `agent-events/` folder as one file. Each entry is an `async` command hook, so Claude never waits on Orbit.
- **Changed during implementation (2026-12-05).** The plan said one appended `agent-events.jsonl` file with offset reads and trimming. One file per event replaces it, for these reasons:
  - Parallel hooks cannot mix their lines.
  - A large payload is written whole.
  - Orbit deletes each file after it stores the event, so there is no trim race.
- **Events.** `SessionStart`, `SessionEnd`, `UserPromptSubmit`, `PreToolUse`, `PostToolUse`, `PostToolUseFailure`, `PermissionRequest`, `Notification`, `Stop`, `StopFailure`, `SubagentStart`, and `SubagentStop`.
- **Settings file safety.** Connect keeps all other keys and hooks. Before the first write, Orbit copies the file to `settings.json.orbit-backup`. Orbit identifies its own entries by the script path. If the file is not valid JSON, Orbit does not change it and shows the error.
- **Transport.** Orbit reads the inbox folder every 500 ms, in file time order. It deletes each file after it stores the event. The inbox keeps events while Orbit is closed. Orbit reads them on its next start.
- **States.**
  - Working: a prompt or a tool event.
  - Waiting: `PermissionRequest`, or an elicitation notification.
  - While a permission prompt is open, other tool events do not end the waiting state. Hook events can arrive out of order, and sibling calls in a batch keep reporting. These events end it: the result of that tool call, a new prompt, a stop, or a new tool call that starts more than 2 s after the prompt.
  - Done: `Stop`. A new prompt sets the session to working again.
  - Failed: `StopFailure` only.
  - A `PostToolUseFailure` is a red transcript line, not a failure of the session.
  - Orbit ignores the idle notification.
  - If a working session has no events for 10 minutes, it becomes done. This covers an Esc interrupt, which sends no event.
- **Lifetimes.** These are settings:
  - A done session stays for 30 minutes.
  - A failed or waiting session stays until the session ends or you select ACK.
  - A session with no events for 2 hours is removed.
- **Session to task.**
  - Orbit runs git in the session's `cwd` to get the branch.
  - Orbit looks for a task ID in the branch first, then in the first prompt.
  - It recognizes Redmine IDs (`#26430`, `26430-fix-…`) and ClickUp IDs (`CU-abc123`, or a raw ID that Orbit knows).
  - It matches only tasks that are in Orbit. If more than one task matches, Orbit assigns none.
  - A session with no task goes to the station beacon.
- **Manual assignment.**
  - In the room, **ASN** on a status strip assigns the session to the tracked planet. A second press on the same planet unassigns it.
  - The glass panel has an assign menu.
  - Orbit remembers each choice for that repository and branch.
- **Hidden or completed task.**
  - If filters hide the matched task, the session shows at the station beacon, labelled with the task ID.
  - If the task is completed, the craft goes to its planet in the completed system when that planet is visible. If it is not visible, the craft goes to the station.
- **Label.** The title is the custom session title, if there is one. If not, it is the first prompt, cut short. The meta line shows the repository folder, the branch, and the elapsed time.
- **Transcript.** It is built from hook payloads only. Orbit does not read `transcript_path`. A line is one of these:
  - a prompt
  - a tool call with a short argument summary
  - a failure, as a red line
  - a permission request
  - a subagent line
  - the final reply
- **Transcript detail.** A setting: **Full** (default), **Tools only**, or **Off**.
- **Subagents.** A subagent folds into its parent session. It shows as a line, for example `⏺ Agent(explore) running · 2 subagents`. It has no craft of its own.
- **Keys.**
  - **ACK** removes a done, failed, or waiting session. Changed after the live test: a closed terminal sends no `SessionEnd`, so its waiting session needs a way out.
  - **LOG** switches that screen to the full stored transcript, newest page first. Each press shows the page before. After the oldest page, it goes back to the normal view.
  - **ASN** assigns the session to the tracked planet. A second press unassigns it.
- **More than six sessions.**
  - Order: waiting, failed, working, done. Within a state, the session with the most recent event comes first.
  - Station sessions are included.
  - A session keeps its screen while it stays in the top six.
  - The STATUS mini display shows the extra count, for example "+3", and lists all sessions.
- **Ignored folders.** A setting with one path per line. Orbit drops sessions whose `cwd` is inside a listed folder, and deletes their stored lines.
- **Demo agents.** The **Show demo agents** setting is off after you connect. Demo craft are marked "demo".
- **Builds.** Real tracking runs in the live app only. Demo builds and the web demo keep demo agents and hide **Connect Claude Code**.
- **LAUNCH.** In the live app, the launch panel is unlit and does nothing until phase 3.
- **Storage.**
  - `orbit.sqlite` stores the sessions, the assignments, and the last 200 transcript lines of each session.
  - ACK and expiry delete a session's lines.
- **Out of scope.** macOS notifications and sound for waiting or failed sessions are a later item.

#### Plan

1. **Rust module `agents.rs` (live build only).**
   - Install the hook script.
   - Commands to preview, connect, and disconnect the `settings.json` hooks, with the backup and the JSON check.
   - Tables `agent_sessions`, `agent_lines`, and `agent_assignments` in `orbit.sqlite`.
2. **Event reader.**
   - A thread reads the spool every 500 ms from the stored offset.
   - It applies the state rules, folds subagents, and makes transcript lines. It cuts large payloads.
   - It trims the spool.
   - It sends `orbit://agents` to the window with the session list.
3. **Matching.**
   - Find the branch with `git -C <cwd> rev-parse --abbrev-ref HEAD`, cached per `cwd`.
   - Find task IDs against the tasks that `service.rs` knows.
   - Apply the stored assignments. Apply the ignored folders.
4. **Expiry.** A timer applies the 10-minute silence rule, the done lifetime, and the 2-hour removal. It applies the setting values.
5. **Commands for the window.** `agents_status`, `agents_preview`, `agents_connect`, `agents_disconnect`, `agents_ack`, `agents_assign`, and `agents_transcript`.
6. **Preferences.** Add these to `model.rs`, each with its default:
   - transcript detail
   - done lifetime
   - removal time
   - working silence
   - ignored folders
   - show demo agents
7. **`agents-view.js`.**
   - Merge the live sessions with the demo sessions, if demo agents are on.
   - Keep the phase 1 session shape. Add the branch, the lines, the subagent count, and the `demo` flag.
   - Settings tab: **Connect Claude Code** or **Disconnect**, with the preview, and the new settings.
   - Glass panel: an assign menu and ACK.
8. **`control-room.js`.**
   - Replace `demoLog` with the session's lines.
   - Add the ASN key. Make LOG and ACK work.
   - Apply the screen order rule and the "+N" on the mini display.
   - Make the launch panel unlit in the live app.
9. **`scene.js` and `agents.js`.** Put sessions on hidden tasks at the station beacon with a task ID label. Put sessions on completed tasks on the planet in the completed system, or at the station.
10. **Check from end to end in the live app.**
    - Connect. Confirm that a user-level hook fires in the desktop app.
    - Run `claude -p` in a test folder on a branch that has a task ID. See the craft arrive and change state.
    - Trigger a permission request. Trigger a tool failure.
    - Use ASN, LOG, and ACK.
    - Disconnect. Confirm that `settings.json` is the same as before, except for Orbit's entries.

Acceptance: a real session in the terminal or the desktop app shows as a craft on its task's planet within seconds. Its state changes live. Its transcript shows on a status screen.

### Phase 3: launch — decided 5 December 2026

Decided in a design interview on 2026-12-05. In phase 3 you start Claude Code sessions for a task from the control room.

#### Facts checked before the decisions

- `claude --bg -n "<name>" "<prompt>"` starts a background session in the current folder and prints `backgrounded · <short id> · <name>`.
- `--session-id` has no effect with `--bg`, so Orbit reads the short ID from the output.
- `claude agents --json --all` maps the short ID to the full `sessionId`, the folder, and the state.
- Hooks fire in background sessions. The session uses your default permission mode.
- `claude attach|logs|stop|rm <short id>` work on background sessions.
- `@/absolute/path` in the prompt makes Claude read that file before it answers.
- In a folder you have not trusted, a background launch fails with "Workspace not trusted". Claude Code keeps trust in `~/.claude.json` as `projects["<folder>"].hasTrustDialogAccepted`.
- `claude` is in `/opt/homebrew/bin`, which an app opened from Finder does not search.
- `claude-cli://open?cwd=…&q=…` opens a terminal with interactive Claude and the prompt filled in.

#### Decisions

- **Launch method (Q1).** A setting with two values:
  - **Background** is the default. Orbit runs `claude --bg`, and no window opens.
  - **Terminal** opens the `claude-cli://` deep link. You press Enter in the terminal.
- **Link to the task (Q2).** For a background launch, Orbit reads the short ID and gets the full ID from `claude agents --json`. Then it assigns that session to the task directly. The launched session's own task comes before branch and prompt matching. The session name was `#<id> <task title>`, cut to 60 characters (Q20). Since 2026-12-12 Orbit gives no name, and Claude Code writes a title from the prompt.
- **Repositories (Q3, Q13).**
  - The list holds every repository root where Orbit saw a tracked session, plus the folders in the **Repositories** setting (one per line).
  - The newest are first. The default is the repository last used for this task, or for the same project.
  - **Browse…** opens a folder picker and adds the folder. Orbit refuses a folder that is not in a git repository.
- **Launch console (Q11).**
  - Select the launch screen to open the console.
  - The console is an HTML panel in the terminal style: dark glass, monospace text, amber accents, and a scanline glow. It covers most of the window. The room stays behind it, dimmed and blurred.
  - A setting **Console opening animation** has the values Grow from the screen (default) and None.
- **Task field (Q12, Q22).**
  - A dropdown with a search box. It lists every task Orbit shows. Search matches the ID, title, and project.
  - A filter bar has **Source** chips (All, Redmine, ClickUp), a **Project** dropdown, and **Show completed** (off by default). The console remembers the filters.
  - The default is the planet that TRACK is on. After a launch, TRACK moves to the launched task.
- **Prompt (Q4, Q14).**
  - A multi-line text box. It is filled from a template when the console opens.
  - The **Prompt templates** setting holds the templates. The default is `Work on #{id}: {title}`, then `{url}` on the next line. Placeholders are `{id}`, `{title}`, `{url}`, and `{project}`.
  - If you have more than one template, a row above the box switches the template. If you edited the text, switching asks first.
  - A change of task fills the box again only if you did not edit it.
- **Attachments (Q21).**
  - Drop files on the console, paste an image with Cmd+V, or select **Browse…**. Each file shows as a chip with a remove button.
  - On launch, Orbit adds one line `@/absolute/path` per file at the end of the prompt.
  - Orbit does not copy dropped or browsed files. It saves a pasted image to `agent-attachments/<launch id>/paste-N.png` in the app support folder, and deletes it when the session is removed.
- **Per-launch options (Q15).** A row under the prompt starts from the settings and changes only this launch: method, permission mode, model, and worktree.
  - **Launch permission mode** setting (Q6): Your Claude Code default (default), Plan, Accept edits, or Auto.
  - **Model** setting: Your default (default), Opus, Sonnet, or Haiku. Orbit passes `--model`.
  - **New worktree per launch** setting (Q5): off by default. Orbit passes `--worktree`.
- **Launching from the console (Q16).**
  - The exact command shows under the button and changes as you edit.
  - LAUNCH or Cmd+Enter starts the session at once. Esc closes the console.
  - On success, the console closes and the craft leaves the station.
  - On failure, the console stays open and shows the error.
- **Physical panel (Q17, Q9).**
  - REPO cycles the repositories for the tracked task. PROMPT cycles the templates.
  - LAUNCH starts the tracked task with the current values. The first press arms it: the button blinks and the screen shows the command. A second press within 4 seconds starts the session.
- **Finding `claude` (Q18).** On the first launch, Orbit runs `zsh -lc 'command -v claude'` and keeps the path. The **Claude Code path** setting overrides it. If Orbit cannot find `claude`, the console shows the error and a link to the setting.
- **Terminal launches (Q19).** Orbit stores a pending launch: folder, task, and time. The first new session from that folder within 2 minutes goes to that task. Then the pending launch expires. `#{id}` in the prompt still allows a prompt match.
- **Untrusted folder (Q23).** When the repository changes, Orbit checks the folder and its parents in `~/.claude.json`. If none is trusted, the row shows "not trusted by Claude Code", and this launch changes to the Terminal method. Orbit only reads `~/.claude.json`.
- **Answering a session (Q7).** For a session Orbit launched in the background, select its status screen glass or **Open** in the glass panel. Orbit writes a temporary `.command` file that runs `claude attach <id>` and opens it. The **Terminal app** setting is Terminal (default) or iTerm. Other sessions cannot be attached.
- **Stopping a session (Q8).** **Stop** in the glass panel runs `claude stop <id>` for sessions Orbit launched. The room gets no new key.
- **Demo builds (Q10).** The web demo and demo builds keep the fake launch. The console opens there too and starts a demo session. The screen still says "demo".

- **Changed during implementation (2026-12-05).**
  - The template placeholder `{ref}` was added. It gives `#26430` for Redmine and `CU-abc123` for ClickUp. The default template is now `Work on {ref}: {title}`, then `{url}`, because `#{id}` was wrong for ClickUp.
  - **Launch permission mode** also has **Ask every time** (`--permission-mode manual`). Claude Code lists `manual` as a mode.
  - `--worktree` takes an optional name, so next to the prompt it would take it. Since 2026-12-12 a `--` before the prompt prevents this.
  - A path with a space is written as `@"path"`. A probe confirmed that Claude reads it with its file tools turned off.
  - Terminal launches cannot pass the mode, the model, or `--worktree`. The console turns those options off for the Terminal method.
  - The live app uses the native dialog to ask before a template replaces an edited prompt.
  - If Orbit cannot read the full session ID after a background launch, it takes the newest unclaimed session in that repository since the launch. If there is none, it waits for the first new one.

- **Live test (2026-12-05).** Tested in the release build with Claude Code connected:
  - Background launch: task, repository, plan mode, Haiku, and an attached file. The session was linked to #26430 at once, and Claude replied with the secret word from the file.
  - Status screen glass: opens `claude attach` in Terminal. The background session stays alive after the Terminal window closes.
  - **Stop** in the glass panel: the session ends with the line "Stopped from Orbit".
  - Untrusted folder through **Browse…**: the console shows the warning, changes to the Terminal method, and turns off the options.
  - Terminal launch: Terminal opens interactive Claude with the prompt filled in. Claude shows "Prompt from an external link · review before pressing Enter".
  - The physical LAUNCH guard: one press arms it and shows the command. It disarms after 4 s with no launch.
  - Not tested: a pasted image, because the test would replace the clipboard.
  - **Finding.** An interactive session sends no hook event until you press Enter. So the 2-minute pending window runs from the launch to your first prompt. In the test, Enter came after 79 s, and the session was linked. If you read the prompt for more than 2 minutes, the link is lost.
  - **Finding.** If Orbit itself was started from a Claude Code shell, it passes on `CLAUDE_CODE_CHILD_SESSION`, and Terminal sessions say "Transcript saving is off". Orbit started from Finder does not have this.

- **Added after the live test (2026-12-05): the Claude desktop app.** The user asked for launches that show up as sessions in the desktop app. The desktop app (18.19841) registers `claude://` links. These are not documented, so a later version can change them.
  - `claude://code/new?folder=<path>&q=<prompt>` opens a new Claude Code session with the folder chosen and the prompt filled in. You send it there. The app reads only `folder` and `q`, and cuts `q` at 14,336 characters. Tested: the session EGRET was created after the user sent the prompt.
  - `claude://resume?session=<id>` imports a Claude Code session into the desktop app's sidebar under the same ID and opens it. Tested: a background session imported with its history, and it continued in the desktop app after Orbit stopped its background process.
  - First version: the method opened `code/new`, and you sent the prompt in the desktop app. The user wanted the launch to send at once (2026-12-05), and a link cannot send: any page or app can open `claude://` links.
  - **Launch method "Claude desktop app".** A background launch (`claude --bg`, so mode, model, worktree, and attachments apply) that Orbit opens in the desktop app at once with `claude://resume`. Tested: a session imported while it was still working showed the reply it wrote after the import. When the first turn ends, Orbit hands the session over: it asks `claude agents` whether the background process is idle (Orbit's silence rule can mark a long quiet turn done), then runs `claude stop`, so only the desktop app continues the session. Until then, **Open** attaches the background process in a terminal, for example to answer a permission prompt. An untrusted folder forces Terminal, as for Background.
    - The desktop app checks a session when it opens it. While the background process runs, that check process fails at once and sends `SessionEnd` on the same ID. Orbit ignores `SessionEnd` for a desktop launch until the handover, so the session keeps its task.
    - The desktop app comes to the front when it opens a `claude://` link, even with `open -g`. If Orbit was in front just before it opens the link, Orbit takes the front back at once, so the launch stays in the background (the user asked for this on 2026-12-05). Measured: the desktop app was in front for 0.14 s.
    - Hooks were the only source of session state. When Orbit was disconnected from Claude Code, a launched session stayed "working" until the silence rule, and the handover could not run. Orbit now also asks `claude agents` every 5 s about the working sessions it launched. Without hooks, the screen shows the prompt and, from the transcript, the last reply, but no tool lines; the launch console's note says so.
    - Live test (2026-12-05): the launch imported into the desktop app with its task, the reply arrived, and Orbit wrote "Handed over to the Claude desktop app" and stopped the background process. A follow-up prompt sent in the desktop app ran there, and Orbit tracked it on the same session.
  - **Replaced on 2026-12-08: Remote Control.** The import copies the transcript when the link opens, so a reply written a few seconds later did not show in the desktop app (this contradicts the 5 December test above). The launch method "Claude desktop app" and the handover are removed. The setting **Show background launches in the Claude desktop app** (off by default; a saved "Claude desktop app" method turns it on) adds `--remote-control` to a background launch. The desktop app lists the session without coming to the front, and a message sent there reaches it. The sessions also show on claude.ai and the phone app. **Open** attaches a terminal for these sessions, because an import would add a second copy. Not yet known: what the desktop app shows after the background process stops.
    - Orbit's console no longer shows the `<system-reminder>` blocks that the desktop app puts before a prompt.
  - **Setting "Open sessions in".** A terminal (default) or the Claude desktop app. With the desktop app, **Open** on a done background session stops the background process, so only one process writes the session, then opens the `resume` link. The session keeps its task, and it no longer shows **Open** or **Stop**. A working, waiting, or failed session still opens in the terminal: a working one has a live turn, and Orbit drops a failed one when its process ends.

#### Plan

1. **Rust: `launch.rs` (live build only).**
   - Find `claude` (setting, then login shell, kept in memory).
   - Check trust in `~/.claude.json` for the folder and its parents.
   - Build the repository list from `agent_sessions` and the setting. Check that a folder is in a git repository.
   - Table `agent_launches`: launch ID, task, project, repository, method, short ID, session ID, time. It gives the last repository per task and project, and the pending Terminal launches.
2. **Rust: start, attach, and stop.**
   - Background: run `claude --bg` with the options in the repository folder, read the short ID, get the full ID, and create the session at once as working with its task and a `launched` mark.
   - Terminal: open the deep link with `open` and store the pending launch. The event reader assigns the first new session from that folder within 2 minutes.
   - Attach: write a `.command` file and open it in the chosen terminal app. Stop: `claude stop <id>`.
   - Save pasted images. Delete them when the session is removed.
3. **Preferences in `model.rs`.** Launch method, permission mode, model, worktree, terminal app, Claude Code path, repositories, prompt templates, and console opening animation. Each has a default and checks.
4. **Folder and file picker.** Add `tauri-plugin-dialog` and its permission.
5. **Commands.** `agents_launch_options`, `agents_check_repo`, `agents_launch`, `agents_attach`, `agents_stop`, and `agents_save_paste`.
6. **Launch console (`launch-console.js`, markup, and styles).**
   - Task dropdown with search and filters. Repository dropdown with **Browse…** and the trust warning.
   - Prompt box with templates. Attachment row with drop, paste, and **Browse…**. Per-launch options row.
   - Live command line, LAUNCH, Cmd+Enter, Esc, and the error line.
   - The grow animation from the screen position. The demo build starts a fake session.
7. **`control-room.js`.**
   - Selecting the launch screen opens the console.
   - REPO and PROMPT cycle the real values. LAUNCH has the two-press guard. The launch panel is lit in the live app.
   - A launched session's status screen glass attaches. After a launch, TRACK moves to the task.
8. **`agents-view.js`.** **Open** and **Stop** in the glass panel for launched sessions. Settings tab rows for the new preferences.
9. **Check from end to end in the live app.**
   - Connect. Launch a background session with Haiku on a task in a trusted repository. See the craft leave the station and arrive on the planet. See its lines on a status screen.
   - Attach from the status screen. Stop from the glass panel.
   - Launch with the Terminal method and see the pending match.
   - Select an untrusted folder and see the warning and the method change.
   - Paste an image and drop a file. See the `@` lines in the command.
   - Use the physical LAUNCH guard. Open the console in the web demo.
   - Clean up the test sessions, disconnect, and check that `settings.json` is the same as before.

Acceptance: from the console you pick a task, a repository, and a prompt, and one press starts a real Claude Code session. Its craft is on that task's planet within seconds, and you can open or stop it from Orbit.

### Settings

A new **Agents** tab in settings holds:

- The maximum number of craft on one planet.
- The style of each state.
- What the **Agents** tab opens: the control room or the glass panel.
- How the control room opens (see below).
- The colour of the control room lights.
- **Demo agents**: add a fake craft to a planet, set its state, and remove it. Use these controls to review each state in phase 1.

### Constraints on other work

- The rework of the systems must keep space for craft lanes near planets.
- The rework must keep room at the station for craft to dock.

### Rule for options

If a visual or behaviour has more than one reasonable option, make it a setting with a default. Do not select one option only.

### Sources for the phenomena

- [Hubble images reveal Jupiter's auroras (NASA JPL)](https://www.jpl.nasa.gov/images/hubble-images-reveal-jupiters-auroras)
- [Auroral footprints (NASA Science)](https://science.nasa.gov/resource/auroral-footprints)
- [Io–Jupiter system: moon–planet interaction (arXiv)](https://arxiv.org/pdf/astro-ph/0209070)
- [Highlighting plumes, Enceladus (NASA JPL)](https://jpl.nasa.gov/images/pia12733-highlighting-plumes)
