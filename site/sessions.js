// Sample Claude Code sessions for the page's craft and for the control room's screens.
// What a sample session works on, for each task: repository, branch, file, and its last words.
export const WORK = {
  Lyra: ['web-app', 'fix/login-redirect', 'src/auth/redirect.ts', 'Signing in now returns you to the page you came from.'],
  Vega: ['api', 'feat/export-limit', 'src/export/limit.ts', 'Exports are now limited to 10 a minute.'],
  Elara: ['api', 'chore/cron-queue', 'jobs/schedule.ts', 'All 6 cron jobs now run from the queue.'],
  Orion: ['billing', 'review/totals', 'src/invoice/totals.ts', 'Totals match. One rounding error is fixed.'],
  Mira: ['web-app', 'feat/dashboard', 'src/dashboard/layout.tsx', 'The dashboard layout is ready to review.'],
  Atlas: ['web-app', 'copy/onboarding', 'content/onboarding.md', 'The 4 onboarding steps are rewritten.'],
  Nova: ['docs', 'notes/retro', 'retro/sprint-14.md', 'The retro notes are grouped into 5 actions.'],
  Juno: ['web-app', 'feat/settings-icons', 'src/icons/settings.svg', 'The settings page has its 12 icons.'],
  Halo: ['web-app', 'feat/empty-states', 'src/ui/empty-state.tsx', 'Every list now has an empty state.'],
  Echo: ['docs', 'docs/api', 'reference/exports.md', 'The API docs match the current routes.'],
  Solace: ['docs', 'audit/pricing', 'audits/pricing.md', 'The audit found 3 things to fix.'],
  Cinder: ['web-app', 'fix/flaky-upload', 'test/upload.test.ts', 'The upload test passed 50 times in a row.'],
  Iris: ['docs', 'notes/interviews', 'research/interviews.md', 'The interviews are sorted into 4 themes.'],
  Rhea: ['api', 'chore/postgres', 'db/compose.yml', 'The new Postgres runs and every migration passes.'],
  Talos: ['docs', 'docs/release', 'release/checklist.md', 'The release checklist has 9 steps.'],
};
export const STEP = 3.2; // Seconds between two tool calls of a working session.
export const ALL_STEPS = 5;

function toolCall(name, i) {
  const [, , file] = WORK[name];
  const n = name.length + i;
  return [
    [`Read(${file})`, `Read ${n * 17} lines`],
    ['Bash(git log --oneline -5)', '5 commits'],
    [`Edit(${file})`, `Updated with ${n} additions`],
    ['Bash(npm test)', `${n * 6} passed`],
    ['Bash(git diff --stat)', '2 files changed'],
  ][i % ALL_STEPS];
}
export function transcript({ session, state }) {
  const { name, title, steps } = session;
  const lines = [{ kind: 'prompt', text: title }];
  for (let i = 0; i < steps; i++) {
    const [call, result] = toolCall(name, i);
    lines.push({ kind: 'tool', text: call }, { kind: 'result', text: result });
  }
  const [, , file, last] = WORK[name];
  if (state === 'waiting') lines.push({ kind: 'ask', text: `Do you want to make this edit to ${file.split('/').at(-1)}?` }, { kind: 'choice', text: '❯ 1. Yes   2. Yes, and don’t ask again   3. No' });
  if (state === 'done') lines.push({ kind: 'done', text: last });
  if (state === 'failed') lines.push({ kind: 'tool', text: 'Bash(npm run build)' }, { kind: 'error', text: `Error: Cannot find module './${file.split('/').at(-1).split('.')[0]}'` }, { kind: 'error', text: 'Stopped: the build failed twice.' });
  return lines.slice(-40);
}

let count = 0;
// The session behind a craft. `minutes` is how long ago it started, `steps` its tool calls so far.
export function sampleSession(p, { title = p.task, repo, minutes = 0, steps = 0 } = {}) {
  const [home, branch] = WORK[p.name];
  return { id: `sample-${++count}`, name: p.name, title, repo: repo ?? home, branch, started: Date.now() - minutes * 60000, steps, wait: STEP };
}
