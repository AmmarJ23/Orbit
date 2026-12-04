// The Agents control room and the Agents settings tab. Phase 1 runs on fake sessions only: the
// Demo agents controls add, change and remove them, and they stay on this machine (localStorage).
// Real sessions from Claude Code hooks replace this store in phase 2. See DISCUSSION.md, "Agents".
import { AGENT_STATES, agentStyleOptions } from './agents.js';

const $ = id => document.getElementById(id);
const STORE = 'orbit.demoAgents';
export const stateNames = { working: 'Working', waiting: 'Waiting on you', done: 'Done', failed: 'Failed' };
const sampleTitles = ['Investigate the timeout', 'Draft a fix', 'Write the migration', 'Review the diff', 'Plan the rollout', 'Trace the sync bug'];
const sampleRepos = ['mypatil-web', 'orbit', 'gates-tradie-online', 'mypatil-api'];

function load() {
  try { return JSON.parse(localStorage.getItem(STORE)) ?? []; } catch { return []; }
}

export function createAgentsView({ onSessions, onPreferences, focusTask, setView }) {
  let sessions = load();
  let tasks = [];
  let open = false;
  let highlighted = null;
  const save = () => {
    try { localStorage.setItem(STORE, JSON.stringify(sessions)); } catch {}
    onSessions(sessions);
    draw();
  };
  const taskName = id => tasks.find(task => task.id === id)?.title ?? null;
  const elapsed = started => {
    const minutes = Math.max(0, Math.round((Date.now() - started) / 60000));
    return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
  };
  const stateSelect = (value, label) => {
    const select = document.createElement('select');
    select.setAttribute('aria-label', label);
    for (const state of AGENT_STATES) select.add(new Option(stateNames[state], state, false, state === value));
    return select;
  };

  // Control room: one row per session, waiting sessions first.
  function drawRoom() {
    const list = $('agents-list');
    list.replaceChildren();
    const order = { waiting: 0, failed: 1, working: 2, done: 3 };
    const sorted = [...sessions].sort((a, b) => order[a.state] - order[b.state] || b.started - a.started);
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
      const meta = document.createElement('small');
      meta.textContent = [taskName(session.taskId) ?? 'No task', session.repo, elapsed(session.started)].join(' · ');
      main.append(title, meta);
      row.append(state, main);
      if (session.taskId && taskName(session.taskId)) {
        const show = document.createElement('button');
        show.type = 'button';
        show.className = 'quiet';
        show.textContent = 'Show planet';
        show.onclick = () => { setView('overview'); focusTask(session.taskId); };
        row.append(show);
      }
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
    const list = $('demo-agents');
    list.replaceChildren();
    for (const session of sessions) {
      const row = document.createElement('li');
      const name = document.createElement('span');
      name.textContent = taskName(session.taskId) ?? 'No task';
      name.title = session.title;
      const select = stateSelect(session.state, `State of ${session.title}`);
      select.onchange = () => { session.state = select.value; save(); };
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'quiet';
      remove.textContent = 'Remove';
      remove.onclick = () => { sessions = sessions.filter(item => item !== session); save(); };
      row.append(name, select, remove);
      list.append(row);
    }
    $('demo-agents-clear').hidden = sessions.length === 0;
  }
  function draw() { drawRoom(); drawDemo(); }

  $('demo-agent-add').onclick = () => {
    const n = sessions.length;
    sessions.push({
      id: `demo-agent-${Date.now().toString(36)}`, taskId: $('demo-agent-task').value || null, state: $('demo-agent-state').value,
      title: sampleTitles[n % sampleTitles.length], repo: sampleRepos[n % sampleRepos.length], started: Date.now() - (5 + n * 7) * 60000,
    });
    save();
  };
  // The control room's launch terminal. Phase 1 adds a demo session; phase 3 starts a real one.
  function launch({ taskId, title, repo }) {
    sessions.push({ id: `demo-agent-${Date.now().toString(36)}`, taskId, state: 'working', title, repo, started: Date.now() });
    save();
  }
  $('demo-agents-clear').onclick = () => { sessions = []; save(); };
  for (const state of AGENT_STATES) $('demo-agent-state').add(new Option(stateNames[state], state));

  // Style settings: one select per state, built from the options the scene knows.
  for (const state of AGENT_STATES) {
    const select = $(`agent-style-${state}`);
    for (const [value, label] of agentStyleOptions[state]) select.add(new Option(label, value));
    select.onchange = () => onPreferences({ [`agent${state[0].toUpperCase()}${state.slice(1)}`]: select.value });
  }
  $('agent-cap').onchange = event => onPreferences({ agentCap: Math.min(8, Math.max(1, Number(event.target.value) || 3)) });
  $('agent-room').onchange = event => onPreferences({ agentRoom: event.target.value });
  $('agent-room-lights').onchange = event => onPreferences({ agentRoomLights: event.target.value });

  document.addEventListener('keydown', event => { if (event.key === 'Escape' && open && !document.querySelector('dialog[open]')) setView('overview'); });
  setInterval(() => { if (open) drawRoom(); }, 30000);
  onSessions(sessions);

  return {
    render(snapshot) {
      tasks = snapshot.tasks;
      const preferences = snapshot.preferences;
      for (const state of AGENT_STATES) $(`agent-style-${state}`).value = preferences[`agent${state[0].toUpperCase()}${state.slice(1)}`];
      $('agent-cap').value = preferences.agentCap;
      $('agent-room').value = preferences.agentRoom;
      $('agent-room-lights').value = preferences.agentRoomLights ?? 'amber';
      draw();
    },
    setOpen(value, panel = true) {
      open = value;
      $('agents-view').hidden = !(value && panel);
      if (value) drawRoom(); else highlighted = null;
    },
    highlight(id) { highlighted = id; drawRoom(); },
    launch,
    get sessions() { return sessions; },
  };
}
