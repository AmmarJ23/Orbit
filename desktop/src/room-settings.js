// The settings on the control room's panels. PANELS says which setting sits where. formSettings()
// reads and changes them through the Settings card's own inputs, so both always agree and saving
// stays in one place. Without a settings source (the website), the controls keep local values.

// Hardware for a setting: `knob` turns through options, `toggle` switches, `lever` slides over a
// range, `key` opens the Settings card for a setting that needs typing or a confirmation, and `lamp`
// shows the agents' state. `short` holds the readout for options whose names do not fit.
const knob = (id, label, name, short = {}) => ({ kind: 'knob', id, label, name, short });
const toggle = (id, label, name) => ({ kind: 'toggle', id, label, name });
const minutes = (id, label, name, stops) => ({ kind: 'knob', id, label, name, short: {}, stops, unit: ' min' });
const key = (id, label, name, tab, more = {}) => ({ kind: 'key', id, label, name, tab, ...more });
const lamp = (label, name, state, colour) => ({ kind: 'lamp', id: `lamp-${state}`, label, name, state, colour });

export const PANELS = {
  overhead: [
    { name: 'SKY', controls: [
      toggle('stars', 'STARS', 'Star field'), toggle('black-sky', 'BLACK SKY', 'Black sky'), toggle('nebula', 'NEBULA', 'Nebula'),
      toggle('rocks', 'ROCKS', 'Foreground rocks'), toggle('completion-preview', 'PREVIEW', 'Completed system preview'), knob('transition', 'WARP', 'System transition', { core: 'CORE' }),
    ] },
    { name: 'CARDS', controls: [
      knob('planet-card', 'PLANET', 'Planet card', { hinted: 'HINTS' }), knob('collapsed-cards', 'SIDE', 'Collapsed side cards', { icon: 'ICON', label: 'ICON+NAME' }), knob('planet-notes-style', 'NOTES', 'Notes on planets', { chips: 'CHIPS', dots: 'DOTS', list: 'LIST', tabs: 'TABS' }),
      toggle('labels-toggle', 'LABELS', 'Planet labels'), toggle('legend', 'KEY', 'Status key'), knob('note-colors', 'COLOURS', 'Note colours'),
    ] },
    { name: 'DISPLAY', controls: [
      knob('frame-limit', 'FRAMES', 'Frame limit', { 0: 'UNCAPPED' }), knob('resolution', 'RES', 'Resolution'), knob('agent-room-detail', 'SCREENS', 'Screen detail', { zoom: 'ON ZOOM', always: 'SHARP', standard: 'STANDARD' }),
      toggle('smooth-edges', 'EDGES', 'Smooth edges'), toggle('debug', 'FPS', 'Show frame rate'), toggle('pause', 'MOTION', 'Motion'),
    ] },
    { name: 'PROBES', controls: [
      knob('probe-style', 'STYLE', 'Probe style', { dish: 'DISH' }), knob('dock-style', 'DOCKS', 'Station docks', { ring: 'RING', rack: 'MAST', tug: 'TUG', pier: 'PIER', urchin: 'URCHIN', carrier: 'CARRIER' }), knob('tender-tether', 'LINE', 'Tender line'),
      knob('probe-return', 'RETURN', 'Probe return'), toggle('probe-blink', 'BLINK', 'Probe blink'),
    ] },
    { name: 'ROOM', controls: [
      knob('agent-centre', 'CENTRE', 'Centre screen', { auto: 'AUTO', both: 'BOTH' }), knob('agent-finished', 'FINISHED', 'Finished sessions', { shared: 'SHARED', single: 'SINGLE' }), knob('agent-room-lights', 'LIGHTS', 'Control room lights'),
      knob('agent-room-opening', 'OPENING', 'Control room opening', { flight: 'FLIGHT' }), knob('agent-console-animation', 'CONSOLE', 'Console opening', { grow: 'GROW' }), knob('agent-room', 'TAB', 'Agents tab', { room: 'ROOM', panel: 'PANEL' }),
    ] },
    { name: 'AGENTS', controls: [
      knob('agent-style-working', 'WORKING', 'Working craft', { flux: 'FLUX TUBE', beam: 'BEAM' }), knob('agent-style-waiting', 'WAITING', 'Waiting craft', { aurora: 'AURORA', plume: 'PLUME' }), lamp('ASK', 'Waiting on you', 'waiting', 'amber'),
      knob('agent-style-done', 'DONE', 'Done craft', { trace: 'RING TRACE', light: 'LIGHT' }), knob('agent-style-failed', 'FAILED', 'Failed craft', { storm: 'STORM', light: 'RED LIGHT' }), lamp('FAIL', 'Failed', 'failed', 'red'),
    ] },
  ],
  pedestal: [
    { name: 'LAUNCH', controls: [
      knob('agent-launch-method', 'METHOD', 'Launch method', { background: 'BACKGRND' }), knob('agent-launch-mode', 'MODE', 'Permission mode', { default: 'DEFAULT', manual: 'ASK', 'accept-edits': 'EDITS' }), knob('agent-launch-model', 'MODEL', 'Model', { default: 'DEFAULT' }), toggle('agent-launch-worktree', 'WORKTREE', 'New worktree per launch'),
      toggle('agent-desktop-remote', 'IN APP', 'Show background launches in the Claude desktop app'), knob('agent-open-in', 'OPEN IN', 'Open sessions in', { terminal: 'TERMINAL', desktop: 'CLAUDE' }), knob('agent-terminal-app', 'TERM', 'Terminal app'), key('agent-templates', 'PROMPTS', 'Prompt templates', 'agents-settings-tab'),
    ] },
    { name: 'LEVERS', controls: [
      { kind: 'lever', id: 'speed', label: 'SPEED', name: 'Orbit speed', unit: '×' }, { kind: 'lever', id: 'agent-cap', label: 'CRAFT', name: 'Craft per planet', unit: '' },
    ] },
  ],
  left: [
    { name: 'SETUP', controls: [
      key('edit-connection', 'REDMINE', 'Redmine connection', 'connection-tab', { source: 'Redmine' }), key('clickup-edit-connection', 'CLICKUP', 'ClickUp connection', 'clickup-tab', { source: 'ClickUp' }),
      key('claude-code-connect', 'CLAUDE', 'Claude Code connection', 'agents-settings-tab', { source: 'Claude' }), key('agent-claude-path', 'PATH', 'Claude Code path', 'agents-settings-tab'),
      key('agent-repositories', 'REPOS', 'Repositories', 'agents-settings-tab'), key('agent-ignored', 'IGNORE', 'Ignored folders', 'agents-settings-tab'),
    ] },
  ],
  right: [
    { name: 'TRACKING', controls: [
      knob('agent-detail', 'LOG', 'Transcript detail', { tools: 'TOOLS' }), knob('redmine-vpn', 'VPN', 'Redmine VPN'),
      minutes('agent-done-minutes', 'DONE', 'Done stays', [1, 5, 10, 15, 30, 60, 120, 240, 480, 1440]), minutes('agent-gone-minutes', 'REMOVE', 'Remove quiet after', [10, 30, 60, 120, 240, 480, 1440, 10080]),
      minutes('agent-silence-minutes', 'QUIET', 'Quiet working session is done after', [1, 5, 10, 15, 30, 60, 120, 240]), toggle('show-demo-agents', 'DEMO', 'Show demo agents'),
    ] },
    { name: 'WALLS', controls: [knob('agent-room-labels', 'SIGNS', 'Wall labels', { plaque: 'PLAQUE', display: 'DISPLAY' })] },
  ],
};

const wrap = (value, count) => ((value % count) + count) % count;

// A control's state: { off, text, index, count } for a knob, { off, on } for a toggle,
// { off, ratio, text } for a lever and { off, lit } for a key. `off` means it does nothing now.
const OFF = { off: true, text: '—', index: 0, count: 1, on: false, ratio: 0, lit: false };

// `status(source)` says whether a source is connected; `open(tab, field)` opens the Settings card.
export function formSettings({ status, open }) {
  const field = id => document.getElementById(id);
  // A field in a hidden block does not apply now. A tab that is not selected is hidden too, and that
  // does not count.
  const usable = input => input && !input.disabled && !input.closest('[hidden]:not([role=tabpanel]):not(#settings)');
  const changed = (input, type = 'change') => input.dispatchEvent(new Event(type, { bubbles: true }));
  // The two switches that are buttons: pressed means labels on, and motion runs while not paused.
  const BUTTONS = { 'labels-toggle': input => input.getAttribute('aria-pressed') === 'true', pause: input => !input.textContent.startsWith('Resume') };
  const optionName = (control, option) => (control.short[option.value] ?? option.text).toUpperCase();

  function read(control) {
    const input = field(control.id);
    if (!usable(input)) return OFF;
    if (control.kind === 'key') return { off: false, lit: control.source ? status(control.source) : true };
    if (control.kind === 'toggle') return { off: false, on: BUTTONS[control.id]?.(input) ?? input.checked };
    if (control.kind === 'lever') {
      const [low, high, value] = [Number(input.min), Number(input.max), Number(input.value)];
      return { off: false, ratio: (value - low) / (high - low), text: `${control.unit ? value.toFixed(1) : value}${control.unit}` };
    }
    if (control.stops) {
      const value = Number(input.value);
      const above = control.stops.findIndex(stop => stop >= value);
      return { off: false, index: above < 0 ? control.stops.length - 1 : above, count: control.stops.length, text: `${value}${control.unit.toUpperCase()}`, full: `${value}${control.unit}` };
    }
    const option = input.selectedOptions[0];
    if (!option) return OFF;
    return { off: false, index: input.selectedIndex, count: input.options.length, text: optionName(control, option), full: option.text };
  }
  // The option a step away. A saved time between two stops goes to the stop on that side.
  function next(control, by, around) {
    const input = field(control.id);
    const values = control.stops ?? [...input.options];
    let from = control.stops ? values.indexOf(Number(input.value)) : input.selectedIndex;
    if (from < 0) { const above = values.findIndex(stop => stop > Number(input.value)); from = (above < 0 ? values.length : above) - (by > 0 ? 1 : 0); }
    const index = around ? wrap(from + by, values.length) : Math.min(values.length - 1, Math.max(0, from + by));
    return control.stops ? { value: String(values[index]), name: `${values[index]}${control.unit}` } : { value: values[index].value, name: values[index].text };
  }
  return {
    read,
    peek: (control, by) => next(control, by, true).name,
    // Turns a knob. `commit: false` leaves the change unsaved until commit().
    turn(control, by, { around = false, commit = true } = {}) {
      const input = field(control.id);
      if (!usable(input)) return;
      const { value } = next(control, by, around);
      if (input.value === value) return;
      input.value = value;
      if (commit) changed(input);
    },
    flip(control) { const input = field(control.id); if (usable(input)) input.click(); },
    slide(control, ratio) {
      const input = field(control.id);
      if (!usable(input)) return;
      const [low, high, step] = [Number(input.min), Number(input.max), Number(input.step) || 1];
      input.value = String(Number((low + Math.round(Math.min(1, Math.max(0, ratio)) * (high - low) / step) * step).toFixed(2)));
      changed(input, 'input');
    },
    commit(control) { const input = field(control.id); if (usable(input)) changed(input); },
    value: control => field(control.id)?.value,
    open(control) { if (usable(field(control.id))) open(control.tab, control.id); },
  };
}

// Values that live only on the panels, for a page with no settings.
export function localSettings() {
  const values = new Map();
  const get = control => values.get(control.id) ?? (control.kind === 'toggle' ? 1 : control.kind === 'lever' ? 1 / 3 : 0);
  const names = control => control.stops?.map(stop => `${stop} min`) ?? (Object.keys(control.short).length > 1 ? Object.values(control.short) : ['A', 'B', 'C']);
  const step = (control, by) => wrap(get(control) + by, names(control).length);
  return {
    read(control) {
      const value = get(control);
      if (control.kind === 'toggle') return { off: false, on: Boolean(value) };
      if (control.kind === 'lever') return { off: false, ratio: value, text: `${Math.round(value * 100)}%` };
      if (control.kind === 'key') return { off: false, lit: true };
      const all = names(control);
      return { off: false, index: value, count: all.length, text: all[value].toUpperCase(), full: all[value] };
    },
    peek: (control, by) => names(control)[step(control, by)],
    turn(control, by) { values.set(control.id, step(control, by)); },
    flip(control) { values.set(control.id, get(control) ? 0 : 1); },
    slide(control, ratio) { values.set(control.id, Math.min(1, Math.max(0, ratio))); },
    commit() {}, open() {}, value: get,
  };
}
