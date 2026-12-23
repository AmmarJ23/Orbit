// Tasks tab: every task grouped by source, then list/project, nested by parent the way
// ClickUp organises subtasks. Hiding is private to Orbit: hidden tasks leave the scene
// and the side cards but stay here, dimmed, until revealed.
import { statePill, eyeButton } from './task-labels.js';
import redmineLogo from './assets/redmine.svg';
import clickupLogo from './assets/clickup.svg';

const logos = { Redmine: redmineLogo, ClickUp: clickupLogo };

const $ = id => document.getElementById(id);

export function createTasksView({ controller, showTask, leave }) {
  const view = $('tasks-view');
  const collapsed = new Set();
  // Lists longer than this start collapsed; `toggled` records the lists the reader has flipped.
  const LIST_OPEN_MAX = 5;
  const toggled = new Set();
  let tasks = [];
  let byId = new Map();
  let open = false;
  let closing;
  let showHidden = true;
  let filter = 'all';
  let query = '';
  let revealed = null; // The task that `reveal` points out, until the view closes.

  function setOpen(value) {
    if (value === open) return;
    open = value;
    clearTimeout(closing);
    view.classList.remove('closing');
    // Closing plays tasks-out (140ms) first; reopening mid-close just plays tasks-in again.
    // A timer, not animationend, so a hidden window (paused animations) still closes.
    if (value || view.hidden || matchMedia('(prefers-reduced-motion: reduce)').matches) view.hidden = !value;
    else {
      view.classList.add('closing');
      closing = setTimeout(() => { view.classList.remove('closing'); view.hidden = true; }, 140);
    }
    if (value) { draw(); $('tasks-search').focus(); }
    else revealed = null;
  }
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || !open || document.querySelector('dialog[open]')) return;
    event.preventDefault(); // One press closes one thing: the Agents view listens too.
    leave();
  });
  $('tasks-search').oninput = event => { query = event.target.value.trim().toLowerCase(); draw(); };
  $('tasks-show-hidden').onchange = event => { showHidden = event.target.checked; draw(); };
  function setFilter(value) {
    filter = value;
    for (const button of document.querySelectorAll('#tasks-filter [data-filter]')) button.setAttribute('aria-pressed', String(button.dataset.filter === value));
    draw();
  }
  for (const button of document.querySelectorAll('#tasks-filter [data-filter]')) button.onclick = () => setFilter(button.dataset.filter);

  // Subtasks whose parent is not assigned to you have nothing to nest under; they sit at the top.
  function tree(list) {
    const ids = new Set(list.map(task => task.id));
    const children = new Map();
    const roots = [];
    for (const task of list) {
      const parent = task.parentId && task.id.slice(0, task.id.lastIndexOf('|') + 1) + task.parentId;
      if (parent && ids.has(parent) && parent !== task.id) {
        if (!children.has(parent)) children.set(parent, []);
        children.get(parent).push(task);
      } else roots.push(task);
    }
    return { roots, children };
  }
  const branchIds = (task, children) => [task.id, ...(children.get(task.id) ?? []).flatMap(child => branchIds(child, children))];
  const matches = task => !query || task.title.toLowerCase().includes(query) || task.externalId.toLowerCase().includes(query);

  // Bulk actions (a branch, a list) are text buttons that appear on hover or focus.
  function bulk(ids, hidden, text, label) {
    const button = Object.assign(document.createElement('button'), { type: 'button', className: 'quiet bulk', textContent: text });
    button.setAttribute('aria-label', label);
    button.onclick = () => controller().setHidden(ids, !hidden);
    return button;
  }
  const cell = (className, text = '') => Object.assign(document.createElement('span'), { className, textContent: text });
  // `children` is the full nesting (used for counts and branch hiding); `shown` is what
  // survives the search and hidden filters.
  function taskRow(task, children, shown, depth) {
    const kids = children.get(task.id) ?? [];
    const visibleKids = shown.get(task.id) ?? [];
    const li = document.createElement('li');
    const row = Object.assign(document.createElement('div'), { className: 'tree-row' });
    row.style.setProperty('--depth', depth);
    row.dataset.state = task.state;
    row.dataset.hidden = String(!!task.hidden);
    row.classList.toggle('revealed', task.id === revealed);
    const caret = Object.assign(document.createElement('button'), { type: 'button', className: 'caret' });
    caret.hidden = visibleKids.length === 0;
    caret.setAttribute('aria-expanded', String(!collapsed.has(task.id)));
    caret.setAttribute('aria-label', (collapsed.has(task.id) ? 'Expand ' : 'Collapse ') + task.title);
    caret.onclick = () => { collapsed.has(task.id) ? collapsed.delete(task.id) : collapsed.add(task.id); draw(); };
    const title = Object.assign(document.createElement('button'), { type: 'button', className: 'tree-title' });
    title.append(Object.assign(document.createElement('i'), { className: 'dot' }),
      Object.assign(document.createElement('span'), { textContent: (task.source === 'Redmine' ? '#' + task.externalId + ' ' : '') + task.title }));
    title.title = task.hidden ? 'Hidden from the scene' : 'Show in orbit';
    title.disabled = task.hidden;
    title.onclick = () => showTask(task.id);
    const actions = cell('tree-actions');
    // A parent offers its whole branch as well as itself, matching ClickUp's nesting.
    if (kids.length) {
      const ids = branchIds(task, children);
      const allHidden = ids.every(id => byId.get(id)?.hidden);
      actions.append(bulk(ids, allHidden, allHidden ? 'Show all' : 'Hide all', `${allHidden ? 'Show' : 'Hide'} ${task.title} and its subtasks`));
    }
    actions.append(eyeButton(task.hidden, task.title, () => controller().setHidden([task.id], !task.hidden)));
    row.append(caret, title, cell('tree-meta', kids.length ? String(kids.length) : ''), cell('tree-meta', task.priority ?? ''),
      // A column always needs a cell; the default state reads as quiet text instead of a pill.
      task.state === 'not-started' ? cell('tree-meta', 'Not started') : statePill(task.state), actions);
    li.append(row);
    if (visibleKids.length && !collapsed.has(task.id)) {
      const ul = document.createElement('ul');
      ul.append(...visibleKids.map(kid => taskRow(kid, children, shown, depth + 1)));
      li.append(ul);
    }
    return li;
  }
  // Keep a branch when anything inside it survives, so a found subtask keeps its parent and a
  // shown subtask keeps its hidden parent as context.
  function prune(task, children, shown) {
    const kids = (children.get(task.id) ?? []).filter(kid => prune(kid, children, shown));
    shown.set(task.id, kids);
    return kids.length > 0 || ((showHidden || !task.hidden) && matches(task));
  }

  function draw() {
    if (!open) return;
    const sections = [];
    let listed = 0;
    for (const source of ['Redmine', 'ClickUp']) {
      if (filter !== 'all' && filter !== source) continue;
      const own = tasks.filter(task => (task.source ?? 'Redmine') === source);
      if (!own.length) continue;
      const groups = new Map();
      for (const task of own) {
        const key = task.project ?? 'No list';
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(task);
      }
      const section = document.createElement('section');
      section.className = 'tasks-source';
      const hiddenCount = own.filter(task => task.hidden).length;
      const heading = Object.assign(document.createElement('div'), { className: 'source-head' });
      const name = Object.assign(document.createElement('div'), { className: 'source-name' });
      const icon = Object.assign(document.createElement('span'), { className: 'source-icon ' + source.toLowerCase(), ariaHidden: 'true' });
      icon.append(Object.assign(document.createElement('img'), { src: logos[source], alt: '' }));
      name.append(icon,
        Object.assign(document.createElement('h3'), { textContent: source }),
        cell('tree-meta', `${own.length} task${own.length === 1 ? '' : 's'}${hiddenCount ? ` · ${hiddenCount} hidden` : ''}`));
      // Column titles line up with the row cells below (same trailing grid tracks).
      heading.append(name, cell('tree-meta', 'Subtasks'), cell('tree-meta', 'Priority'), cell('tree-meta', 'Status'), cell('tree-meta', 'In scene'));
      section.append(heading);
      for (const [name, list] of [...groups].sort(([a], [b]) => a.localeCompare(b))) {
        const { roots, children } = tree(list);
        const shown = new Map();
        const kept = roots.filter(task => prune(task, children, shown));
        if (!kept.length) continue;
        const key = source + '|' + name;
        const group = Object.assign(document.createElement('div'), { className: 'tasks-group' });
        const head = Object.assign(document.createElement('div'), { className: 'group-head' });
        const caret = Object.assign(document.createElement('button'), { type: 'button', className: 'caret' });
        // A search opens every list so matches are never tucked away.
        const closed = !query && (list.length > LIST_OPEN_MAX) !== toggled.has(key);
        caret.setAttribute('aria-expanded', String(!closed));
        caret.setAttribute('aria-label', (closed ? 'Expand ' : 'Collapse ') + name);
        caret.disabled = !!query;
        caret.onclick = () => { toggled.has(key) ? toggled.delete(key) : toggled.add(key); draw(); };
        const allHidden = list.every(task => task.hidden);
        const listHidden = list.filter(task => task.hidden).length;
        head.append(caret, Object.assign(document.createElement('strong'), { textContent: name }),
          cell('tree-meta', `${list.length} task${list.length === 1 ? '' : 's'}${listHidden ? ` · ${listHidden} hidden` : ''}`),
          bulk(list.map(task => task.id), allHidden, allHidden ? 'Show list' : 'Hide list', `${allHidden ? 'Show' : 'Hide'} every task in ${name}`));
        group.append(head);
        if (!closed) {
          const ul = Object.assign(document.createElement('ul'), { className: 'tree' });
          ul.append(...kept.map(task => taskRow(task, children, shown, 0)));
          group.append(ul);
        }
        listed += kept.length;
        section.append(group);
      }
      sections.push(section);
    }
    const hidden = tasks.filter(task => task.hidden).length;
    $('tasks-summary').textContent = `${tasks.length} task${tasks.length === 1 ? '' : 's'} · ${tasks.length - hidden} in the scene · ${hidden} hidden`;
    $('tasks-empty').hidden = listed > 0;
    $('tasks-empty').textContent = tasks.length ? 'No tasks match.' : 'No tasks yet. Connect Redmine or ClickUp in Settings.';
    // Keep the reader's place across the redraws every sync triggers.
    const body = $('tasks-body');
    const scroll = body.scrollTop;
    body.replaceChildren(...sections);
    body.scrollTop = scroll;
  }
  // Opens every list and branch round one task, points it out and scrolls to it. Call it once the
  // view is open.
  function reveal(id) {
    const task = byId.get(id);
    if (!task) return;
    revealed = id;
    query = ''; $('tasks-search').value = '';
    const source = task.source ?? 'Redmine', name = task.project ?? 'No list', key = source + '|' + name;
    const list = tasks.filter(item => (item.source ?? 'Redmine') === source && (item.project ?? 'No list') === name);
    if (list.length > LIST_OPEN_MAX) toggled.add(key); else toggled.delete(key);
    const { children } = tree(list);
    for (const [parent] of children) if (parent !== id && branchIds(byId.get(parent), children).includes(id)) collapsed.delete(parent);
    if (filter !== 'all' && filter !== source) setFilter('all'); else draw();
    const row = $('tasks-body').querySelector('.tree-row.revealed');
    row?.scrollIntoView({ block: 'center' });
    row?.querySelector('.tree-title').focus({ preventScroll: true });
  }
  return {
    reveal,
    render(snapshot) { tasks = snapshot.tasks; byId = new Map(tasks.map(task => [task.id, task])); draw(); },
    setOpen,
    // Shows the tab filtered to one source; the caller switches views.
    filter: setFilter,
  };
}
