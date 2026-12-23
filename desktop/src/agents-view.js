// The Agents glass panel and the Agents settings tab. Sessions come from two places:
// - Real Claude Code sessions (live app only). Hooks feed them to the native side
//   (src-tauri/src/agents.rs), which sends the list as `orbit://agents`.
// - Demo sessions: fake ones you add in settings, kept on this machine (localStorage), marked "demo".
// See DISCUSSION.md, "Agents" and "Phase 2: tracking".
import { invoke, isTauri } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { AGENT_STATES, agentStyleOptions } from './agents.js';

const $ = id => document.getElementById(id);
const STORE = 'orbit.demoAgents';
const SHOW_DEMO = 'orbit.showDemoAgents';
const LIVE = import.meta.env.VITE_ORBIT_DEMO !== 'true' && isTauri();
export const stateNames = { working: 'Working', waiting: 'Waiting on you', done: 'Done', failed: 'Failed' };
const sampleTitles = ['Investigate the timeout', 'Draft a fix', 'Write the migration', 'Review the diff', 'Plan the rollout', 'Trace the sync bug'];
const sampleRepos = ['mypatil-web', 'orbit', 'gates-tradie-online', 'mypatil-api'];

function load() {
  try { return JSON.parse(localStorage.getItem(STORE)) ?? []; } catch { return []; }
}

export function createAgentsView({ onSessions, onPreferences, focusTask, setView, leave }) {
  let demo = load();
  let real = [];
  let connected = false;
  let sessions = [];
  let tasks = [];
  let open = false;
  let listShown = false; // The glass list is on screen; the control room hides it.
  let highlighted = null;
  // Demo agents show until you connect Claude Code, unless you set the switch yourself.
  const showDemo = () => {
    const chosen = localStorage.getItem(SHOW_DEMO);
    return chosen === null ? !LIVE || !connected : chosen === 'true';
  };
  const taskOf = id => tasks.find(task => task.id === id) ?? null;
  const taskName = id => taskOf(id)?.title ?? null;
  const elapsed = started => {
    const minutes = Math.max(0, Math.round((Date.now() - started) / 60000));
    return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
  };

  // One list for the scene and the room. A session on a hidden task, or on a task Orbit no longer
  // has, waits at the station beacon with the task's ID as its label.
  function rebuild() {
    const placed = real.map(session => {
      const task = taskOf(session.taskId);
      if (!session.taskId || (task && !task.hidden)) return { ...session, assignedId: session.taskId };
      const label = task ? `${task.source === 'ClickUp' ? 'CU-' : '#'}${task.externalId} · hidden` : 'Task not in Orbit';
      return { ...session, assignedId: session.taskId, taskId: null, taskLabel: label };
    });
    sessions = [...placed, ...(showDemo() ? demo.map(session => ({ ...session, demo: true, assignedId: session.taskId })) : [])];
    draw();
  }
  // A change in the sessions themselves: the scene and the room hear about it.
  function combine() {
    rebuild();
    onSessions(sessions);
  }
  const saveDemo = () => {
    try { localStorage.setItem(STORE, JSON.stringify(demo)); } catch {}
    combine();
  };
  const stateSelect = (value, label) => {
    const select = document.createElement('select');
    select.setAttribute('aria-label', label);
    for (const state of AGENT_STATES) select.add(new Option(stateNames[state], state, false, state === value));
    return select;
  };
  const taskChoices = (select, chosen) => {
    select.add(new Option('No task', ''));
    for (const task of tasks.filter(task => !task.hidden && task.state !== 'completed')) select.add(new Option(task.title, task.id, false, task.id === chosen));
    if (chosen && ![...select.options].some(option => option.value === chosen)) select.add(new Option(taskName(chosen) ?? chosen, chosen, false, true));
  };

  // ACK: a done or failed session leaves. Assign: a session's repository and branch go to a task.
  async function ack(id) {
    if (demo.some(session => session.id === id)) { demo = demo.filter(session => session.id !== id); saveDemo(); return; }
    if (LIVE) { real = await invoke('agents_ack', { id }).catch(() => real); combine(); }
  }
  // Sessions Orbit launched in the background can be opened (in a terminal or the desktop app) and stopped.
  // Both reject with the reason; the glass panel shows it, and the room shows it on its launch screen.
  const panelError = error => { $('agents-error').hidden = !error; $('agents-error').textContent = error ? String(error) : ''; };
  async function attach(id) {
    if (!LIVE) return;
    try { await invoke('agents_attach', { id }); panelError(null); } catch (error) { panelError(error); throw error; }
  }
  async function stop(id) {
    if (!LIVE) return;
    try { real = await invoke('agents_stop', { id }); panelError(null); combine(); } catch (error) { panelError(error); throw error; }
  }
  async function assign(id, taskId) {
    const fake = demo.find(session => session.id === id);
    if (fake) { fake.taskId = taskId; saveDemo(); return; }
    if (LIVE) { real = await invoke('agents_assign', { id, taskId }).catch(() => real); combine(); }
  }

  // Glass panel: one row per session, waiting sessions first.
  function drawRoom() {
    if (!listShown) return;
    const list = $('agents-list');
    list.replaceChildren();
    const order = { waiting: 0, failed: 1, working: 2, done: 3 };
    const recent = session => session.updated ?? session.started;
    const sorted = [...sessions].sort((a, b) => order[a.state] - order[b.state] || recent(b) - recent(a));
    $('agents-empty').hidden = sessions.length > 0;
    const counts = AGENT_STATES.map(state => [state, sessions.filter(session => session.state === state).length]).filter(([, n]) => n);
    $('agents-summary').textContent = counts.length ? counts.map(([state, n]) => `${n} ${stateNames[state].toLowerCase()}`).join(' · ') : 'No sessions';
    for (const session of sorted) {
      const row = document.createElement('li');
      row.className = 'agent-row';
      row.dataset.state = session.state;
      if (session.id === highlighted) row.classList.add('highlighted');
      const state = document.createElement('span');
      state.className = 'agent-state';
      state.innerHTML = '<i class="dot"></i>';
      state.append(stateNames[session.state]);
      const main = document.createElement('div');
      main.className = 'agent-main';
      const title = document.createElement('strong');
      title.textContent = session.title;
      if (session.demo) title.append(Object.assign(document.createElement('span'), { className: 'demo-mark', textContent: 'demo' }));
      const meta = document.createElement('small');
      const where = session.branch ? `${session.repo} ⎇ ${session.branch}` : session.repo;
      meta.textContent = [session.taskLabel ?? taskName(session.taskId) ?? 'No task', where, elapsed(session.started)].join(' · ');
      const last = session.lines?.at(-1);
      if (last) meta.title = last.text;
      main.append(title, meta);
      const actions = document.createElement('div');
      actions.className = 'agent-actions';
      const pick = document.createElement('select');
      pick.setAttribute('aria-label', `Task for ${session.title}`);
      taskChoices(pick, session.assignedId);
      pick.onchange = () => assign(session.id, pick.value || null);
      actions.append(pick);
      if (session.taskId && taskName(session.taskId)) {
        const show = document.createElement('button');
        show.type = 'button';
        show.className = 'quiet';
        show.textContent = 'Show planet';
        show.onclick = () => { setView('overview'); focusTask(session.taskId); };
        actions.append(show);
      }
      if (session.shortId) {
        // Open moves a done session to the desktop app when Settings → Agents says so (agents.rs `attach`).
        const toDesktop = session.state === 'done' && !session.remote && $('agent-open-in')?.value === 'desktop';
        const openTip = toDesktop ? 'Move this session to the Claude desktop app' : 'Open this session in a terminal';
        for (const [label, run, tip] of [['Open', attach, openTip], ['Stop', stop, 'Stop this background session']]) {
          const button = document.createElement('button');
          button.type = 'button';
          button.className = 'quiet';
          button.textContent = label;
          button.title = tip;
          button.onclick = () => run(session.id).catch(() => {});
          actions.append(button);
        }
      }
      if (session.state !== 'working') {
        const dismiss = document.createElement('button');
        dismiss.type = 'button';
        dismiss.className = 'quiet';
        dismiss.textContent = 'ACK';
        dismiss.title = 'Dismiss this session';
        dismiss.onclick = () => ack(session.id);
        actions.append(dismiss);
      }
      row.append(state, main, actions);
      list.append(row);
    }
  }

  // Settings tab: the demo list, each session with its own state control.
  function drawDemo() {
    const pick = $('demo-agent-task');
    const chosen = pick.value;
    pick.replaceChildren(new Option('No task', ''));
    for (const task of tasks.filter(task => !task.hidden && task.state !== 'completed')) pick.add(new Option(task.title, task.id));
    if ([...pick.options].some(option => option.value === chosen)) pick.value = chosen;
    $('show-demo-agents').checked = showDemo();
    const list = $('demo-agents');
    list.replaceChildren();
    for (const session of demo) {
      const row = document.createElement('li');
      const name = document.createElement('span');
      name.textContent = taskName(session.taskId) ?? 'No task';
      name.title = session.title;
      const select = stateSelect(session.state, `State of ${session.title}`);
      select.onchange = () => { session.state = select.value; session.updated = Date.now(); saveDemo(); };
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'quiet';
      remove.textContent = 'Remove';
      remove.onclick = () => { demo = demo.filter(item => item !== session); saveDemo(); };
      row.append(name, select, remove);
      list.append(row);
    }
    $('demo-agents-clear').hidden = demo.length === 0;
  }
  function draw() { drawRoom(); drawDemo(); }

  $('demo-agent-add').onclick = () => {
    const n = demo.length;
    demo.push({
      id: `demo-agent-${Date.now().toString(36)}`, taskId: $('demo-agent-task').value || null, state: $('demo-agent-state').value,
      title: sampleTitles[n % sampleTitles.length], repo: sampleRepos[n % sampleRepos.length], started: Date.now() - (5 + n * 7) * 60000,
    });
    if (!showDemo()) localStorage.setItem(SHOW_DEMO, 'true');
    saveDemo();
  };
  // The control room's launch panel. In demo builds it adds a demo session; phase 3 starts real ones.
  function launch({ taskId, title, repo }) {
    demo.push({ id: `demo-agent-${Date.now().toString(36)}`, taskId, state: 'working', title, repo, started: Date.now() });
    saveDemo();
  }
  $('demo-agents-clear').onclick = () => { demo = []; saveDemo(); };
  $('show-demo-agents').onchange = event => { localStorage.setItem(SHOW_DEMO, String(event.target.checked)); combine(); };
  for (const state of AGENT_STATES) $('demo-agent-state').add(new Option(stateNames[state], state));

  // Style settings: one select per state, built from the options the scene knows.
  for (const state of AGENT_STATES) {
    const select = $(`agent-style-${state}`);
    for (const [value, label] of agentStyleOptions[state]) select.add(new Option(label, value));
    select.onchange = () => onPreferences({ [`agent${state[0].toUpperCase()}${state.slice(1)}`]: select.value });
  }
  $('agent-cap').onchange = event => onPreferences({ agentCap: Math.min(8, Math.max(1, Number(event.target.value) || 3)) });
  $('agent-room').onchange = event => onPreferences({ agentRoom: event.target.value });
  $('agent-room-opening').onchange = event => onPreferences({ agentRoomOpening: event.target.value });
  $('agent-centre').onchange = event => onPreferences({ agentCentre: event.target.value });
  $('agent-finished').onchange = event => onPreferences({ agentFinished: event.target.value });
  $('agent-room-labels').onchange = event => onPreferences({ agentRoomLabels: event.target.value });
  $('agent-room-lights').onchange = event => onPreferences({ agentRoomLights: event.target.value });
  $('agent-room-detail').onchange = event => onPreferences({ agentRoomDetail: event.target.value });
  const minutes = (id, key, low, high, fallback) => {
    $(id).onchange = event => onPreferences({ [key]: Math.min(high, Math.max(low, Math.round(Number(event.target.value)) || fallback)) });
  };
  minutes('agent-done-minutes', 'agentDoneMinutes', 1, 1440, 30);
  minutes('agent-gone-minutes', 'agentGoneMinutes', 10, 10080, 120);
  minutes('agent-silence-minutes', 'agentSilenceMinutes', 1, 240, 10);
  $('agent-detail').onchange = event => onPreferences({ agentDetail: event.target.value });
  $('agent-ignored').onchange = event => onPreferences({
    agentIgnored: event.target.value.split('\n').map(line => line.trim()).filter(Boolean).slice(0, 50).map(line => line.slice(0, 1024)),
  });
  // Launch settings (phase 3).
  for (const [id, key] of [['agent-launch-method', 'agentLaunchMethod'], ['agent-launch-mode', 'agentLaunchMode'], ['agent-launch-model', 'agentLaunchModel'], ['agent-console-animation', 'agentConsoleAnimation'], ['agent-terminal-app', 'agentTerminalApp'], ['agent-open-in', 'agentOpenIn']]) {
    $(id).onchange = event => onPreferences({ [key]: event.target.value });
  }
  $('agent-desktop-remote').onchange = event => onPreferences({ agentDesktopRemote: event.target.checked });
  $('agent-launch-worktree').onchange = event => onPreferences({ agentLaunchWorktree: event.target.checked });
  $('agent-claude-path').onchange = event => onPreferences({ agentClaudePath: event.target.value.trim().slice(0, 1024) });
  $('agent-repositories').onchange = event => onPreferences({
    agentRepositories: event.target.value.split('\n').map(line => line.trim()).filter(Boolean).slice(0, 50).map(line => line.slice(0, 1024)),
  });
  const splitTemplates = text => text.split(/\n---[ \t]*(?:\n|$)/).map(t => t.trim()).filter(Boolean).slice(0, 20).map(t => t.slice(0, 8000));
  $('agent-templates').onchange = event => {
    const list = splitTemplates(event.target.value);
    if (list.length) onPreferences({ agentTemplates: list });
  };
  $('agent-launch-live').hidden = !LIVE;

  // Claude Code connection: Orbit shows the settings.json change before it writes it.
  function showStatus(status) {
    connected = status.connected;
    $('claude-code-status').textContent = status.connected
      ? `Connected. The Orbit hooks are in ${status.settingsPath}.`
      : `Not connected. If you connect, Orbit adds its hooks to ${status.settingsPath}.`;
    $('claude-code-error').hidden = !status.settingsError;
    $('claude-code-error').textContent = status.settingsError ?? '';
    $('claude-code-connect').textContent = status.connected ? 'Disconnect Claude Code' : 'Connect Claude Code';
    $('claude-code-connect').classList.toggle('primary', !status.connected);
    real = status.sessions;
    combine();
  }
  const showError = error => { $('claude-code-error').hidden = false; $('claude-code-error').textContent = String(error); };
  let pending = null;
  // The preview dialog is live-only markup; demo builds leave it out.
  if (LIVE) $('claude-code-connect').onclick = async () => {
    const connect = !connected;
    try {
      const preview = await invoke('agents_preview', { connect });
      pending = connect;
      $('claude-code-title').textContent = connect ? 'Connect Claude Code' : 'Disconnect Claude Code';
      $('claude-code-confirm').textContent = connect ? 'Connect' : 'Disconnect';
      $('claude-code-summary').textContent = connect
        ? `Orbit adds these hooks to ${preview.path}. Your other settings and hooks stay as they are. Before the first change, Orbit copies the file to ${preview.backup}.`
        : `Orbit removes its ${preview.entries} hook entries from ${preview.path}. Your other settings and hooks stay as they are.`;
      $('claude-code-change').textContent = preview.change || 'No Orbit hooks found.';
      $('claude-code-dialog').showModal();
    } catch (error) { showError(error); }
  };
  if (LIVE) {
    $('claude-code-cancel').onclick = () => $('claude-code-dialog').close();
    $('claude-code-form').onsubmit = async event => {
      event.preventDefault();
      $('claude-code-dialog').close();
      try { showStatus(await invoke(pending ? 'agents_connect' : 'agents_disconnect')); } catch (error) { showError(error); }
    };
  }

  document.addEventListener('keydown', event => { if (event.key === 'Escape' && !event.defaultPrevented && open && !document.querySelector('dialog[open]')) leave(); });
  setInterval(() => { if (open) drawRoom(); }, 30000);
  $('claude-code-settings').hidden = !LIVE;
  combine();
  if (LIVE) {
    listen('orbit://agents', event => { real = event.payload; combine(); });
    invoke('agents_status').then(showStatus).catch(showError);
  }

  return {
    get connected() { return connected; },
    render(snapshot) {
      tasks = snapshot.tasks;
      const preferences = snapshot.preferences;
      for (const state of AGENT_STATES) $(`agent-style-${state}`).value = preferences[`agent${state[0].toUpperCase()}${state.slice(1)}`];
      $('agent-cap').value = preferences.agentCap;
      $('agent-room').value = preferences.agentRoom;
      $('agent-room-labels').value = preferences.agentRoomLabels ?? 'plaque';
      $('agent-room-lights').value = preferences.agentRoomLights ?? 'amber';
      $('agent-room-detail').value = preferences.agentRoomDetail ?? 'zoom';
      $('agent-centre').value = preferences.agentCentre ?? 'auto';
      $('agent-finished').value = preferences.agentFinished ?? 'shared';
      $('agent-detail').value = preferences.agentDetail ?? 'full';
      $('agent-done-minutes').value = preferences.agentDoneMinutes ?? 30;
      $('agent-gone-minutes').value = preferences.agentGoneMinutes ?? 120;
      $('agent-silence-minutes').value = preferences.agentSilenceMinutes ?? 10;
      if (document.activeElement !== $('agent-ignored')) $('agent-ignored').value = (preferences.agentIgnored ?? []).join('\n');
      $('agent-launch-method').value = preferences.agentLaunchMethod ?? 'background';
      $('agent-launch-mode').value = preferences.agentLaunchMode ?? 'default';
      $('agent-launch-model').value = preferences.agentLaunchModel ?? 'default';
      $('agent-console-animation').value = preferences.agentConsoleAnimation ?? 'grow';
      $('agent-terminal-app').value = preferences.agentTerminalApp ?? 'terminal';
      $('agent-open-in').value = preferences.agentOpenIn ?? 'terminal';
      $('agent-desktop-remote').checked = Boolean(preferences.agentDesktopRemote);
      $('agent-launch-worktree').checked = Boolean(preferences.agentLaunchWorktree);
      if (document.activeElement !== $('agent-claude-path')) $('agent-claude-path').value = preferences.agentClaudePath ?? '';
      if (document.activeElement !== $('agent-repositories')) $('agent-repositories').value = (preferences.agentRepositories ?? []).join('\n');
      if (document.activeElement !== $('agent-templates')) $('agent-templates').value = (preferences.agentTemplates ?? []).join('\n---\n');
      rebuild();
    },
    setOpen(value, panel = true) {
      open = value;
      listShown = value && panel;
      $('agents-view').hidden = !listShown;
      if (value) drawRoom(); else highlighted = null;
    },
    highlight(id) { highlighted = id; drawRoom(); },
    launch, ack, assign, attach, stop,
    // Sessions returned by a launch, before the next `orbit://agents` event.
    receive(list) { if (Array.isArray(list)) { real = list; combine(); } },
    // Every stored line of a real session, for the room's LOG key; demo sessions use their own.
    transcript: id => LIVE && real.some(session => session.id === id) ? invoke('agents_transcript', { id }).catch(() => null) : Promise.resolve(null),
    live: LIVE,
    get sessions() { return sessions; },
  };
}
