// The launch console and the launch panel's quick path (DISCUSSION.md, "Phase 3: launch").
// Selecting the control room's launch screen opens the console: pick a task, a repository, and a
// prompt with attachments, then start a Claude Code session. The panel's REPO and PROMPT knobs and
// its LAUNCH button use the same values without the console. Demo builds start a demo session.
import { invoke, isTauri } from '@tauri-apps/api/core';
import redmineLogo from './assets/redmine.svg';
import clickupLogo from './assets/clickup.svg';

const $ = id => document.getElementById(id);
const LIVE = import.meta.env.VITE_ORBIT_DEMO !== 'true' && isTauri();
const FILTERS = 'orbit.launchFilters';
const SAMPLE_REPOS = ['mypatil-web', 'orbit', 'gates-tradie-online', 'mypatil-api'].map(name => ({ name, path: name, trusted: true, last: 0 }));
const MODE_FLAGS = { manual: 'manual', plan: 'plan', 'accept-edits': 'acceptEdits', auto: 'auto' };
const IMAGE_TYPES = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp' };

const taskRef = task => task.source === 'ClickUp' ? `CU-${task.externalId}` : `#${task.externalId}`;
export const fillTemplate = (template, task) => template
  .replaceAll('{ref}', task ? taskRef(task) : '')
  .replaceAll('{id}', task?.externalId ?? '')
  .replaceAll('{title}', task?.title ?? '')
  .replaceAll('{url}', task?.url ?? '')
  .replaceAll('{project}', task?.project ?? '')
  .trimEnd();
const quote = arg => arg && /^[\w\-./:=@]+$/.test(arg) ? arg : `'${arg.replaceAll("'", "'\\''")}'`;
const fullPrompt = (prompt, files) => {
  let text = prompt.trimEnd();
  if (files.length) text += `\n\n${files.map(file => /\s/.test(file.path) ? `@"${file.path}"` : `@${file.path}`).join('\n')}`;
  return text.startsWith('-') ? ` ${text}` : text;
};
const newId = () => (crypto.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`);
const logos = { Redmine: redmineLogo, ClickUp: clickupLogo };
const sourceLogo = task => Object.assign(document.createElement('img'), { className: 'lc-src', src: logos[task.source], alt: task.source });

const stateOrder = { 'in-progress': 0, 'not-started': 1, completed: 2 };
const priorityOrder = ['immediate', 'urgent', 'high', 'normal', 'low'];
const priorityRank = task => {
  const rank = priorityOrder.indexOf(task.priority?.toLowerCase());
  return rank < 0 ? priorityOrder.length : rank;
};
// Highest ID first, Redmine before ClickUp. A longer ID is a higher one, which holds for Redmine's
// numbers and for ClickUp's letters and digits.
const byId = (a, b) => (a.source === 'ClickUp') - (b.source === 'ClickUp')
  || b.externalId.length - a.externalId.length
  || (a.externalId < b.externalId) - (a.externalId > b.externalId);
const byState = (a, b) => stateOrder[a.state] - stateOrder[b.state];
// `launched` maps a task ID to the time of its last launch.
const taskSorts = {
  suggested: launched => (a, b) => byState(a, b) || (launched.get(b.id) ?? 0) - (launched.get(a.id) ?? 0) || byId(a, b),
  id: () => byId,
  priority: () => (a, b) => priorityRank(a) - priorityRank(b) || byState(a, b) || byId(a, b),
  title: () => (a, b) => a.title.localeCompare(b.title, undefined, { numeric: true }) || byId(a, b),
};

export function createLaunchConsole({ agentsView, track, openAgentSettings, launchRect }) {
  let tasks = [];
  let preferences = {};
  let options = { claude: null, claudeError: null, connected: false, repos: LIVE ? [] : SAMPLE_REPOS, launches: [] };
  let loading = null;
  // Quick path state: which repository and template the knobs point at.
  const quick = { repo: 0, template: 0, armed: 0, busy: false, last: null };
  // Console state.
  const form = { launchId: newId(), taskId: null, repo: null, template: 0, edited: false, files: [], busy: false };
  let filters = { source: 'all', project: '', completed: false, sort: 'suggested' };
  try { filters = { ...filters, ...JSON.parse(localStorage.getItem(FILTERS)) }; } catch {}
  if (!Object.hasOwn(taskSorts, filters.sort)) filters.sort = 'suggested';
  const taskOf = id => tasks.find(task => task.id === id) ?? null;
  const templates = () => (preferences.agentTemplates?.length ? preferences.agentTemplates : ['Work on {ref}: {title}\n{url}']);

  function refresh() {
    if (!LIVE) return Promise.resolve(options);
    loading ??= invoke('agents_launch_options')
      .then(next => { options = next; return next; })
      .catch(error => { options = { ...options, claudeError: String(error) }; return options; })
      .finally(() => { loading = null; });
    return loading;
  }

  // Repositories for a task: the last one used for this task, then for its project, then by recency.
  function reposFor(taskId) {
    const all = options.repos;
    const task = taskOf(taskId);
    const known = path => all.find(repo => repo.path === path);
    const pick = options.launches.find(l => l.taskId === taskId && known(l.repo))
      ?? (task?.project ? options.launches.find(l => l.project === task.project && known(l.repo)) : null);
    if (!pick) return all;
    const first = known(pick.repo);
    return [first, ...all.filter(repo => repo !== first)];
  }

  // What a launch will run, for the console's command line and the panel's armed state.
  function plan({ task, repo, prompt, files, method, mode, model, worktree }) {
    const text = fullPrompt(prompt, files);
    if (!task || !repo) return { text, command: '' };
    if (method === 'terminal') {
      const q = encodeURIComponent(text), cwd = encodeURIComponent(repo.path);
      return { text, command: `open 'claude-cli://open?cwd=${cwd}&q=${q}'` };
    }
    // Same as launch.rs: `--` keeps the prompt from being read as the value of an optional-value flag.
    const args = ['--bg', ...(worktree ? ['--worktree'] : []), ...(preferences.agentDesktopRemote ? ['--remote-control'] : [])];
    if (MODE_FLAGS[mode]) args.push('--permission-mode', MODE_FLAGS[mode]);
    if (model && model !== 'default') args.push('--model', model);
    args.push('--', text);
    return { text, command: `cd ${quote(repo.path)} && claude ${args.map(quote).join(' ')}` };
  }

  async function start(request, task) {
    if (!LIVE) {
      const title = request.prompt.split('\n').find(line => line.trim())?.trim() || task.title;
      agentsView.launch({ taskId: task.id, title, repo: request.repoName });
      options.launches = [{ taskId: task.id, project: task.project, repo: request.repo, at: Date.now() }, ...options.launches];
      return { tracked: true, method: 'background' };
    }
    const result = await invoke('agents_launch', { request: {
      launchId: request.launchId, taskId: task.id, repo: request.repo, prompt: request.prompt, attachments: request.attachments,
      method: request.method, mode: request.mode, model: request.model, worktree: request.worktree,
    } });
    agentsView.receive(result.sessions);
    refresh();
    return result;
  }

  // ---- The panel's quick path ----
  function panel(taskId) {
    const task = taskOf(taskId);
    const repos = reposFor(taskId);
    const repo = repos.length ? repos[quick.repo % repos.length] : null;
    const list = templates();
    const template = list[quick.template % list.length];
    const preferred = preferences.agentLaunchMethod ?? 'background';
    const method = repo && !repo.trusted ? 'terminal' : preferred;
    const { command } = plan({ task, repo, prompt: fillTemplate(template, task), files: [], method, mode: preferences.agentLaunchMode, model: preferences.agentLaunchModel, worktree: preferences.agentLaunchWorktree });
    const armed = quick.armed > performance.now();
    let note = null;
    if (LIVE && options.claudeError && method === 'background') note = options.claudeError;
    else if (LIVE && !repos.length) note = 'No repositories yet. Select the screen and use Browse….';
    return {
      task, repo, method, prompt: fillTemplate(template, task).split('\n').find(line => line.trim()) ?? '', templates: list.length,
      command, armed, busy: quick.busy, last: quick.last, note, ready: Boolean(task && repo && !quick.busy), demo: !LIVE,
    };
  }
  function cycle(kind, taskId) {
    if (kind === 'repo') quick.repo = (quick.repo + 1) % Math.max(1, reposFor(taskId).length);
    else quick.template = (quick.template + 1) % templates().length;
    quick.armed = 0;
  }
  // First press arms the button for 4 seconds; the second press starts the session.
  async function press(taskId) {
    const state = panel(taskId);
    if (!state.ready) return;
    if (!state.armed) { quick.armed = performance.now() + 4000; return; }
    quick.armed = 0;
    quick.busy = true;
    const list = templates();
    try {
      const result = await start({
        launchId: newId(), repo: state.repo.path, repoName: state.repo.name, prompt: fillTemplate(list[quick.template % list.length], state.task), attachments: [],
        method: state.method, mode: preferences.agentLaunchMode ?? 'default', model: preferences.agentLaunchModel ?? 'default', worktree: Boolean(preferences.agentLaunchWorktree),
      }, state.task);
      quick.last = { ok: true, title: state.task.title, at: performance.now(), tracked: result.tracked, method: result.method, notice: result.notice };
    } catch (error) {
      quick.last = { ok: false, error: String(error), at: performance.now() };
    } finally { quick.busy = false; }
  }

  // ---- The console ----
  const dialog = $('launch-console');
  const els = {
    task: $('launch-task'), taskPop: $('launch-task-pop'), taskSearch: $('launch-task-search'), taskList: $('launch-task-list'),
    source: $('launch-source'), project: $('launch-project'), sort: $('launch-sort'), completed: $('launch-completed'),
    repo: $('launch-repo'), repoPop: $('launch-repo-pop'), repoSearch: $('launch-repo-search'), repoList: $('launch-repo-list'), trust: $('launch-trust'),
    templates: $('launch-templates'), prompt: $('launch-prompt'), files: $('launch-files'), browse: $('launch-browse-files'),
    method: $('launch-method'), mode: $('launch-perm'), model: $('launch-model'), worktree: $('launch-worktree'), note: $('launch-note'),
    go: $('launch-go'), command: $('launch-command'), error: $('launch-error'), tag: $('launch-tag'),
  };
  els.tag.textContent = LIVE ? '' : 'demo';
  els.browse.hidden = !LIVE;
  let methodForced = false;

  const current = () => ({
    task: taskOf(form.taskId), repo: form.repo, prompt: els.prompt.value, files: form.files,
    method: els.method.value, mode: els.mode.value, model: els.model.value, worktree: els.worktree.checked,
  });
  function showError(message, settings = false) {
    els.error.hidden = !message;
    els.error.replaceChildren(message ?? '');
    if (message && settings) {
      const link = Object.assign(document.createElement('button'), { type: 'button', className: 'lc-link', textContent: 'Open Settings → Agents' });
      link.onclick = () => { dialog.close(); openAgentSettings(); };
      els.error.append(' ', link);
    }
  }
  function update() {
    const state = current();
    // A Terminal launch only fills in the prompt, so the options do not apply.
    for (const control of [els.mode, els.model, els.worktree]) control.disabled = state.method === 'terminal';
    const notes = [];
    if (state.method === 'terminal') notes.push('Terminal launches open interactive Claude with your own defaults. You press Enter there.');
    if (state.method === 'background' && preferences.agentDesktopRemote) notes.push('Uses Remote Control, so the Claude desktop app lists this session.');
    if (methodForced) notes.push('Claude Code does not trust this folder yet, so this launch uses Terminal. Accept the trust prompt there once.');
    // Without hooks, Orbit asks Claude Code about the background sessions it launched (agents.rs, poll_launched).
    if (LIVE && !options.connected) notes.push(state.method === 'terminal'
      ? 'Orbit is not connected to Claude Code, so it cannot follow this session. Connect in Settings → Agents.'
      : 'Orbit is not connected to Claude Code, so it shows only the prompt, the last reply, and when the turn ends. Connect in Settings → Agents for live tool lines.');
    els.note.textContent = notes.join(' ');
    els.note.hidden = !notes.length;
    els.command.textContent = plan(state).command || 'Choose a task and a repository.';
    els.go.disabled = form.busy || !state.task || !state.repo || (!state.prompt.trim() && !state.files.length);
    els.go.textContent = form.busy ? 'Starting…' : '⏎  LAUNCH';
  }

  // Task field.
  function drawTaskField() {
    const task = taskOf(form.taskId);
    els.task.replaceChildren();
    if (!task) { els.task.textContent = 'Choose a task'; return; }
    els.task.append(sourceLogo(task),
      Object.assign(document.createElement('span'), { className: 'lc-ref', textContent: taskRef(task) }),
      Object.assign(document.createElement('span'), { className: 'lc-title', textContent: task.title }),
      Object.assign(document.createElement('span'), { className: 'lc-faint', textContent: task.project ? ` · ${task.project}` : '' }));
  }
  function visibleTasks() {
    const query = els.taskSearch.value.trim().toLowerCase();
    const launched = new Map();
    for (const { taskId, at } of options.launches) launched.set(taskId, Math.max(at, launched.get(taskId) ?? 0));
    return tasks.filter(task => !task.hidden
      && (filters.completed || task.state !== 'completed')
      && (filters.source === 'all' || task.source === filters.source)
      && (!filters.project || task.project === filters.project)
      && (!query || [task.externalId, taskRef(task), task.title, task.project ?? ''].some(text => text.toLowerCase().includes(query))))
      .sort(taskSorts[filters.sort](launched));
  }
  function drawFilters() {
    for (const chip of els.source.querySelectorAll('button')) chip.setAttribute('aria-pressed', String(chip.dataset.source === filters.source));
    const projects = [...new Set(tasks.filter(task => !task.hidden && (filters.source === 'all' || task.source === filters.source)).map(task => task.project).filter(Boolean))].sort();
    els.project.replaceChildren(new Option('All projects', ''), ...projects.map(project => new Option(project, project, false, project === filters.project)));
    if (filters.project && !projects.includes(filters.project)) filters.project = '';
    els.completed.checked = filters.completed;
    els.sort.value = filters.sort;
  }
  function saveFilters() { try { localStorage.setItem(FILTERS, JSON.stringify(filters)); } catch {} }
  function drawTaskList() {
    const list = visibleTasks();
    els.taskList.replaceChildren();
    for (const task of list.slice(0, 300)) {
      const row = document.createElement('li');
      row.setAttribute('role', 'option');
      row.dataset.id = task.id;
      row.setAttribute('aria-selected', String(task.id === form.taskId));
      row.append(sourceLogo(task),
        Object.assign(document.createElement('span'), { className: 'lc-ref', textContent: taskRef(task) }),
        Object.assign(document.createElement('span'), { className: 'lc-title', textContent: task.title }),
        Object.assign(document.createElement('span'), { className: 'lc-faint', textContent: [task.project, task.state === 'completed' ? 'done' : null].filter(Boolean).join(' · ') }));
      row.onclick = () => chooseTask(task.id);
      els.taskList.append(row);
    }
    if (!list.length) els.taskList.append(Object.assign(document.createElement('li'), { className: 'lc-empty', textContent: 'No tasks match.' }));
    activate(els.taskList, 0);
  }
  function chooseTask(id) {
    const changed = id !== form.taskId;
    form.taskId = id;
    closePop();
    drawTaskField();
    if (changed) {
      form.repo = reposFor(id)[0] ?? form.repo;
      drawRepoField();
      if (!form.edited) fillPrompt();
    }
    update();
    els.prompt.focus();
  }

  // Repository field.
  function drawRepoField() {
    els.repo.replaceChildren();
    if (!form.repo) { els.repo.textContent = LIVE ? 'Choose a repository' : 'Choose a repository'; }
    else {
      els.repo.append(Object.assign(document.createElement('span'), { className: 'lc-title', textContent: form.repo.name }),
        Object.assign(document.createElement('span'), { className: 'lc-faint', textContent: form.repo.path !== form.repo.name ? ` ${form.repo.path}` : '' }));
    }
    const untrusted = form.repo && !form.repo.trusted;
    els.trust.hidden = !untrusted;
    els.trust.textContent = untrusted ? 'not trusted by Claude Code' : '';
    // Q23: background launches need a trusted folder, so an untrusted one
    // launches through Terminal, where Claude asks you to trust it.
    if (untrusted && els.method.value !== 'terminal') { els.method.value = 'terminal'; methodForced = true; }
    else if (!untrusted && methodForced) { els.method.value = preferences.agentLaunchMethod ?? 'background'; methodForced = false; }
  }
  function drawRepoList() {
    const query = els.repoSearch.value.trim().toLowerCase();
    const list = reposFor(form.taskId).filter(repo => !query || repo.name.toLowerCase().includes(query) || repo.path.toLowerCase().includes(query));
    els.repoList.replaceChildren();
    for (const repo of list) {
      const row = document.createElement('li');
      row.setAttribute('role', 'option');
      row.setAttribute('aria-selected', String(repo.path === form.repo?.path));
      row.append(Object.assign(document.createElement('span'), { className: 'lc-title', textContent: repo.name }),
        Object.assign(document.createElement('span'), { className: 'lc-faint', textContent: repo.path !== repo.name ? repo.path : '' }));
      if (!repo.trusted) row.append(Object.assign(document.createElement('span'), { className: 'lc-warn-mark', textContent: 'not trusted' }));
      row.onclick = () => chooseRepo(repo);
      els.repoList.append(row);
    }
    if (LIVE) {
      const browse = document.createElement('li');
      browse.setAttribute('role', 'option');
      browse.className = 'lc-browse';
      browse.textContent = 'Browse…';
      browse.onclick = browseRepo;
      els.repoList.append(browse);
    } else if (!list.length) els.repoList.append(Object.assign(document.createElement('li'), { className: 'lc-empty', textContent: 'No repositories match.' }));
    activate(els.repoList, 0);
  }
  function chooseRepo(repo) {
    form.repo = repo;
    closePop();
    drawRepoField();
    update();
  }
  async function browseRepo() {
    closePop();
    try {
      const { open } = await import('@tauri-apps/plugin-dialog');
      const folder = await open({ directory: true, multiple: false, title: 'Choose a repository' });
      if (!folder) return;
      const repo = await invoke('agents_check_repo', { path: folder });
      if (!options.repos.some(known => known.path === repo.path)) options.repos = [repo, ...options.repos];
      chooseRepo(options.repos.find(known => known.path === repo.path));
      showError(null);
    } catch (error) { showError(String(error)); }
  }

  // Prompt and templates. The webview may not show `confirm`, so the live app asks natively.
  async function askReplace() {
    const message = 'Replace your edited prompt with this template?';
    if (!LIVE) return confirm(message);
    const { ask } = await import('@tauri-apps/plugin-dialog');
    return ask(message, { title: 'Orbit', kind: 'warning', okLabel: 'Replace', cancelLabel: 'Keep my prompt' });
  }
  function fillPrompt() {
    const list = templates();
    form.template = Math.min(form.template, list.length - 1);
    els.prompt.value = fillTemplate(list[form.template], taskOf(form.taskId));
    form.edited = false;
  }
  function drawTemplates() {
    const list = templates();
    els.templates.hidden = list.length < 2;
    els.templates.replaceChildren(...list.map((template, index) => {
      const chip = Object.assign(document.createElement('button'), { type: 'button', textContent: template.split('\n')[0].slice(0, 32) || `Template ${index + 1}` });
      chip.title = template;
      chip.setAttribute('aria-pressed', String(index === form.template));
      chip.onclick = async () => {
        if (index === form.template) return;
        if (form.edited && !(await askReplace())) return;
        form.template = index;
        fillPrompt();
        drawTemplates();
        update();
      };
      return chip;
    }));
  }

  // Attachments: dropped files, pasted images and Browse….
  function drawFiles() {
    els.files.replaceChildren(...form.files.map(file => {
      const chip = document.createElement('li');
      chip.title = file.path;
      chip.append(Object.assign(document.createElement('span'), { textContent: file.name }));
      const remove = Object.assign(document.createElement('button'), { type: 'button', textContent: '✕', className: 'lc-x' });
      remove.setAttribute('aria-label', `Remove ${file.name}`);
      remove.onclick = () => { form.files = form.files.filter(item => item !== file); drawFiles(); update(); };
      chip.append(remove);
      return chip;
    }));
  }
  function addFiles(paths) {
    for (const path of paths) {
      if (form.files.length >= 20 || form.files.some(file => file.path === path)) continue;
      form.files.push({ path, name: path.split('/').filter(Boolean).at(-1) ?? path });
    }
    drawFiles();
    update();
  }
  els.browse.onclick = async () => {
    try {
      const { open } = await import('@tauri-apps/plugin-dialog');
      const picked = await open({ multiple: true, directory: false, title: 'Attach files' });
      if (picked) addFiles(Array.isArray(picked) ? picked : [picked]);
    } catch (error) { showError(String(error)); }
  };
  dialog.addEventListener('paste', async event => {
    const items = [...(event.clipboardData?.items ?? [])].filter(item => item.kind === 'file' && IMAGE_TYPES[item.type]);
    if (!items.length) return;
    event.preventDefault();
    for (const item of items) {
      const blob = item.getAsFile();
      if (!blob) continue;
      const extension = IMAGE_TYPES[item.type];
      if (!LIVE) { addFiles([`paste-${form.files.length + 1}.${extension}`]); continue; }
      try {
        const data = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
          reader.onerror = reject;
          reader.readAsDataURL(blob);
        });
        addFiles([await invoke('agents_save_paste', { launchId: form.launchId, data, extension })]);
      } catch (error) { showError(String(error)); }
    }
  });
  // Tauri delivers dropped files with their paths; the web demo only knows their names.
  let unlistenDrop = null;
  async function listenDrop() {
    if (!LIVE || unlistenDrop) return;
    const { getCurrentWebview } = await import('@tauri-apps/api/webview');
    unlistenDrop = await getCurrentWebview().onDragDropEvent(event => {
      if (!dialog.open) return;
      const type = event.payload.type;
      dialog.classList.toggle('lc-dropping', type === 'over' || type === 'enter');
      if (type === 'drop') addFiles(event.payload.paths ?? []);
    });
  }
  if (!LIVE) {
    dialog.addEventListener('dragover', event => { event.preventDefault(); dialog.classList.add('lc-dropping'); });
    dialog.addEventListener('dragleave', () => dialog.classList.remove('lc-dropping'));
    dialog.addEventListener('drop', event => {
      event.preventDefault();
      dialog.classList.remove('lc-dropping');
      addFiles([...(event.dataTransfer?.files ?? [])].map(file => file.name));
    });
  }

  // Pop-up lists: one open at a time; arrows move, Enter picks, Esc closes the list first.
  let openPop = null;
  function activate(list, index) {
    const rows = [...list.querySelectorAll('[role=option]')];
    rows.forEach((row, i) => row.classList.toggle('lc-active', i === index));
    rows[index]?.scrollIntoView({ block: 'nearest' });
  }
  function moveActive(list, step) {
    const rows = [...list.querySelectorAll('[role=option]')];
    if (!rows.length) return;
    const index = rows.findIndex(row => row.classList.contains('lc-active'));
    activate(list, Math.max(0, Math.min(rows.length - 1, index + step)));
  }
  function showPop(kind) {
    closePop();
    openPop = kind;
    const [pop, field, search] = kind === 'task' ? [els.taskPop, els.task, els.taskSearch] : [els.repoPop, els.repo, els.repoSearch];
    pop.hidden = false;
    field.setAttribute('aria-expanded', 'true');
    search.value = '';
    if (kind === 'task') { drawFilters(); drawTaskList(); } else drawRepoList();
    search.focus();
  }
  function closePop() {
    if (!openPop) return;
    els.taskPop.hidden = els.repoPop.hidden = true;
    els.task.setAttribute('aria-expanded', 'false');
    els.repo.setAttribute('aria-expanded', 'false');
    openPop = null;
  }
  for (const [search, list] of [[els.taskSearch, els.taskList], [els.repoSearch, els.repoList]]) {
    search.addEventListener('keydown', event => {
      if (event.key === 'ArrowDown') { event.preventDefault(); moveActive(list, 1); }
      if (event.key === 'ArrowUp') { event.preventDefault(); moveActive(list, -1); }
      if (event.key === 'Enter') { event.preventDefault(); list.querySelector('.lc-active')?.click(); }
    });
  }
  els.task.onclick = () => openPop === 'task' ? closePop() : showPop('task');
  els.repo.onclick = () => openPop === 'repo' ? closePop() : showPop('repo');
  els.taskSearch.oninput = drawTaskList;
  els.repoSearch.oninput = drawRepoList;
  els.source.onclick = event => {
    const chip = event.target.closest('button[data-source]');
    if (!chip) return;
    filters.source = chip.dataset.source;
    saveFilters(); drawFilters(); drawTaskList();
  };
  els.project.onchange = () => { filters.project = els.project.value; saveFilters(); drawTaskList(); };
  els.sort.onchange = () => { filters.sort = els.sort.value; saveFilters(); drawTaskList(); };
  els.completed.onchange = () => { filters.completed = els.completed.checked; saveFilters(); drawTaskList(); };
  dialog.addEventListener('pointerdown', event => {
    if (openPop && !event.target.closest('.lc-combo')) closePop();
  });
  dialog.addEventListener('cancel', event => { if (openPop) { event.preventDefault(); closePop(); } });
  els.prompt.oninput = () => { form.edited = true; update(); };
  els.method.onchange = () => { methodForced = false; update(); };
  for (const control of [els.mode, els.model, els.worktree]) control.onchange = update;
  dialog.addEventListener('keydown', event => {
    if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) { event.preventDefault(); submit(); }
  });
  $('launch-close').onclick = () => dialog.close();
  $('launch-form').onsubmit = event => { event.preventDefault(); submit(); };

  async function submit() {
    const state = current();
    if (els.go.disabled) return;
    form.busy = true;
    showError(null);
    update();
    try {
      const result = await start({
        launchId: form.launchId, repo: state.repo.path, repoName: state.repo.name, prompt: state.prompt, attachments: state.files.map(file => file.path),
        method: state.method, mode: state.mode, model: state.model, worktree: state.worktree,
      }, state.task);
      quick.last = { ok: true, title: state.task.title, at: performance.now(), tracked: result.tracked, method: result.method, notice: result.notice };
      form.launchId = newId();
      form.files = [];
      form.edited = false;
      dialog.close();
      track(state.task.id);
    } catch (error) {
      const message = String(error);
      showError(message, /Claude Code path|could not find Claude Code/i.test(message));
      if (/Workspace not trusted|does not trust/i.test(message) && form.repo) { form.repo.trusted = false; drawRepoField(); }
    } finally {
      form.busy = false;
      update();
    }
  }

  // Opens from the launch screen. The console grows out of the screen's position on the window.
  async function open(taskId) {
    listenDrop().catch(() => {});
    form.taskId = taskOf(taskId) ? taskId : form.taskId;
    els.method.value = preferences.agentLaunchMethod ?? 'background';
    els.mode.value = preferences.agentLaunchMode ?? 'default';
    els.model.value = preferences.agentLaunchModel ?? 'default';
    els.worktree.checked = Boolean(preferences.agentLaunchWorktree);
    methodForced = false;
    showError(null);
    drawTaskField();
    form.repo = reposFor(form.taskId)[0] ?? null;
    drawRepoField();
    if (!form.edited) fillPrompt();
    drawTemplates();
    drawFiles();
    update();
    dialog.showModal();
    els.prompt.focus();
    const rect = launchRect?.();
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (rect && !reduce && (preferences.agentConsoleAnimation ?? 'grow') === 'grow') {
      const end = dialog.getBoundingClientRect();
      const dx = rect.x + rect.width / 2 - (end.x + end.width / 2), dy = rect.y + rect.height / 2 - (end.y + end.height / 2);
      dialog.animate([
        { transform: `translate(${dx}px, ${dy}px) scale(${rect.width / end.width}, ${rect.height / end.height})`, opacity: 0.5 },
        { transform: 'none', opacity: 1 },
      ], { duration: 280, easing: 'cubic-bezier(.2,.8,.2,1)' });
    }
    // Repositories can change while the console is closed; redraw when the list arrives.
    if (LIVE) {
      await refresh();
      if (!dialog.open) return;
      if (!form.repo || !options.repos.some(repo => repo.path === form.repo.path)) form.repo = reposFor(form.taskId)[0] ?? null;
      else form.repo = options.repos.find(repo => repo.path === form.repo.path);
      drawRepoField();
      if (options.claudeError && els.method.value === 'background') showError(options.claudeError, true);
      update();
    }
  }
  dialog.addEventListener('close', () => { closePop(); dialog.classList.remove('lc-dropping'); });

  return {
    open, panel, cycle, press, refresh,
    render(snapshot) {
      tasks = snapshot.tasks;
      const before = templates().join('\u0000');
      preferences = snapshot.preferences;
      if (templates().join('\u0000') !== before) { quick.template = 0; form.template = 0; }
      if (dialog.open) { drawTaskField(); drawTemplates(); update(); }
    },
    get isOpen() { return dialog.open; },
  };
}
