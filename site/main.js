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
// The control room opens the way the app's Push-in does: the words lead, then the room leans in
// around you and stays until the chapter ends. Its windows are transparent, so the sky shows through.
const roomChapter = document.querySelector('[data-room]');
const room = roomChapter.querySelector('.room');
const roomLine = roomChapter.querySelector('.line');
const roomNote = roomChapter.querySelector('.room__note');
const ramp = (f, from, to) => Math.min(1, Math.max(0, (f - from) / (to - from)));
function stageRoom() {
  const { top, height } = roomChapter.getBoundingClientRect();
  const f = -top / (height - innerHeight);
  const inside = ramp(f, 0.2, 0.42) * ramp(f, 1.12, 0.94);
  roomLine.style.opacity = ramp(f, -0.25, 0) * ramp(f, 0.3, 0.16);
  room.style.opacity = inside;
  room.style.visibility = inside ? 'visible' : 'hidden'; // Keeps Launch out of the tab order until you can see it.
  room.style.scale = reduceMotion.matches ? 1 : 1 + 0.16 * (1 - ramp(f, 0.2, 0.5)) ** 2;
  room.classList.toggle('is-open', inside > 0.6);
  roomNote.style.opacity = ramp(f, 0.42, 0.52) * ramp(f, 1.05, 0.94);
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

// Looking around from the seat: the room shifts a little against the sky outside.
addEventListener('pointermove', event => {
  if (event.pointerType !== 'mouse' || reduceMotion.matches) return;
  room.style.translate = `${(0.5 - event.clientX / innerWidth) * 22}px ${(0.5 - event.clientY / innerHeight) * 12}px`;
}, { passive: true });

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
