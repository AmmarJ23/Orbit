document.documentElement.classList.add('js');
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');

// Each chapter's words rise in as it pins and drift out as the next one arrives. The camera
// move itself lives in world.js; this only stages the type.
const chapters = [...document.querySelectorAll('[data-stop]')];
const parts = chapters.map(chapter => [...chapter.querySelectorAll('.line:not(.chapter--room .line), .sync, .hero > *, .zen > *, .foot, .hint')]);
function stage() {
  const vh = innerHeight;
  chapters.forEach((chapter, i) => {
    const { top, height } = chapter.getBoundingClientRect();
    const f = -top / (height - vh); // 0 when the pin starts, 1 when it ends
    const enter = i === 0 ? 1 : Math.min(1, Math.max(0, (f + 0.35) / 0.35));
    const leave = i === chapters.length - 1 ? 1 : Math.min(1, Math.max(0, (1.15 - f) / 0.35));
    parts[i].forEach((el, n) => {
      const k = Math.min(1, Math.max(0, enter * (1 + n * 0.12) - n * 0.12)) * leave;
      el.style.opacity = k;
      el.style.transform = reduceMotion.matches ? '' : `translateY(${(1 - k) * 28}px)`;
    });
  });
}
// The control room's words lead, then the room opens (world.js). Without WebGL, or if the room
// cannot start, a picture of it leans in instead.
const roomChapter = document.querySelector('[data-room]');
const room = roomChapter.querySelector('.room');
const roomLine = roomChapter.querySelector('.line');
const roomSay = roomChapter.querySelector('.room__say');
const ramp = (f, from, to) => Math.min(1, Math.max(0, (f - from) / (to - from)));
function stageRoom() {
  const { top, height } = roomChapter.getBoundingClientRect();
  const f = -top / (height - innerHeight);
  roomLine.style.opacity = ramp(f, -0.25, 0) * ramp(f, 0.2, 0.12);
  room.style.opacity = ramp(f, 0.2, 0.42) * ramp(f, 1.12, 0.94);
  room.style.scale = reduceMotion.matches ? 1 : 1 + 0.16 * (1 - ramp(f, 0.2, 0.5)) ** 2;
  roomSay.style.opacity = ramp(f, 0.22, 0.28) * ramp(f, 1, 0.95);
}
let queued = false;
addEventListener('scroll', () => {
  if (queued) return;
  queued = true;
  requestAnimationFrame(() => { queued = false; stage(); stageRoom(); });
}, { passive: true });
addEventListener('resize', () => { stage(); stageRoom(); });
stage();
stageRoom();

// The sync card counts down to the next poll, the way the app's worker does: every 20 seconds.
const clock = document.querySelector('[data-sync-clock]');
let next = 20;
setInterval(() => {
  if (document.hidden) return;
  next = next <= 1 ? 20 : next - 1;
  clock.textContent = next === 20 ? 'synced just now' : `next in ${next} s`;
}, 1000);

// Download links default to the latest release page. When GitHub answers, they point straight at
// that release's installers and the note names its version, so a new release needs no edit here.
fetch('https://api.github.com/repos/AmmarJ23/Orbit/releases/latest', { headers: { Accept: 'application/vnd.github+json' } })
  .then(response => response.ok ? response.json() : Promise.reject(response.status))
  .then(release => {
    const dmg = release.assets?.find(asset => asset.name.endsWith('.dmg'));
    const exe = release.assets?.find(asset => asset.name.endsWith('.exe'));
    if (exe) document.querySelectorAll('[data-download-windows]').forEach(link => { link.href = exe.browser_download_url; });
    if (dmg) document.querySelectorAll('[data-download]').forEach(link => { link.href = dmg.browser_download_url; });
    const version = release.tag_name?.replace(/^v/, '');
    if (version) document.querySelectorAll('[data-version]').forEach(el => { el.textContent = version; });
  })
  .catch(() => {}); // the release page links already work
