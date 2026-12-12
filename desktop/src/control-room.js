// The agent control room: a cockpit module beside the station that you sit in. A wide faceted
// canopy wraps the front and climbs to the ceiling, so the system fills the view. Below it, a
// curved dash holds the terminals: status screens for the sessions, a planet screen fed by a
// camera that tracks one planet, and a launch terminal for that planet. The type and colours
// follow the Claude Code CLI. Drag to look around, scroll or pinch to zoom. See DISCUSSION.md, "Agents".
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { arrange, boardLayout, byUrgency, centreMode, listMode } from './session-board.js';

const deg = THREE.MathUtils.degToRad;
const S = 0.1; // Room units are metres; one metre is a tenth of a scene unit.
const EYE = new THREE.Vector3(0, 1.3, 0);
const FOV = 66; // Wider than the overview, so the cockpit feels like a cockpit.
const MAX_ZOOM = 4;
const REST_PITCH = deg(-4); // Seated view: screens low, canopy above.
const CORE_ELEVATION = deg(15); // The core sits this far above the horizon, in the canopy.
const CEILING = 2.45;
const SILL = { r: 1.6, y: 1.32 };
// The console: one curved band of screens on the dash, edge to edge. The planet screen is the
// centre facet; status screens fill the facets either side, nearest the centre first.
const CONSOLE = { r: 1.32, y: 1.16, h: 0.46, tilt: deg(-10), facet: deg(25) };
const PLANET = { w: 0.82, h: CONSOLE.h, tex: [1024, 574] };
const STATUS = { h: CONSOLE.h, tex: [700, 540], order: [-1, 1, -2, 2, -3, 3] };
const LAUNCH = { w: 0.44, h: 0.22, tex: [800, 400] };
// The planet screen's reticle, in HUD pixels: its centre, and the square its turning ring fills.
const RETICLE = { x: PLANET.tex[0] / 2, y: PLANET.tex[1] / 2 + 20, ring: 264, colour: 'rgba(156,200,255,0.75)' };
const LIVE = { h: 64 }; // The strip of a status screen that moves, in screen pixels.
const SPLIT = 0.36; // The planet's share of the centre screen when the session board is beside it.
const BOARD = { top: 74, footer: 44, margin: 16 }; // HUD pixels.
const REDRAW = 0.12; // Seconds between redraws of a screen that animates.
const SLOTS = STATUS.order.length;
const LOG_ROWS = Math.floor((STATUS.tex[1] - 70) / 28);
const STATE = {
  working: { colour: '#79bfff', label: 'WORKING' },
  waiting: { colour: '#ffc46b', label: 'WAITING ON YOU' },
  done: { colour: '#9fe3bf', label: 'DONE' },
  failed: { colour: '#ff8a8a', label: 'FAILED' },
};
const CLAUDE = '#d97757'; // The CLI's accent.
const LIGHTS = { amber: CLAUDE, blue: '#79bfff' };
const SPINNER = ['·', '✢', '✳', '✶', '✻', '✽', '✻', '✶', '✳', '✢'];
const VERBS = ['Thinking', 'Reading', 'Pondering', 'Tracing', 'Weighing', 'Drafting'];
const FONT = '"SF Mono", Menlo, "JetBrains Mono", ui-monospace, monospace';
const INK = { text: '#eef1f6', dim: '#a9b3c4', faint: '#7f8aa0', rule: '#34405a', panel: '#141c29', prompt: '#202a3a' };

// Demo transcripts. Phase 2 replaces these with real hook events.
const TOOL_POOL = [
  ['Read(src/session.ts)', 'Read 214 lines'], ['Grep("ttl", src/)', 'Found 6 matches'], ['Bash(npm test -- session)', '14 passed, 2 failed'],
  ['Read(config/proxy.yml)', 'Read 38 lines'], ['Edit(src/session.ts)', 'Updated with 4 additions'], ['Bash(git diff --stat)', '2 files changed'],
  ['Glob("**/*.sql")', 'Found 11 files'], ['Read(app/Http/Kernel.php)', 'Read 96 lines'], ['Bash(php artisan test)', 'Tests: 41 passed'],
];
function hash(text) {
  let value = 2166136261;
  for (let i = 0; i < text.length; i++) value = Math.imul(value ^ text.charCodeAt(i), 16777619);
  return value >>> 0;
}
function demoLog(session) {
  const seed = hash(session.id);
  const lines = [{ kind: 'prompt', text: session.title }];
  for (let i = 0; i < 3; i++) {
    const [call, result] = TOOL_POOL[(seed + i * 5) % TOOL_POOL.length];
    lines.push({ kind: 'tool', text: call }, { kind: 'result', text: result });
  }
  if (session.state === 'waiting') lines.push({ kind: 'ask', text: 'Do you want to make this edit to session.ts?' }, { kind: 'choice', text: '❯ 1. Yes   2. Yes, and don’t ask again   3. No' });
  if (session.state === 'done') lines.push({ kind: 'done', text: 'Done. The session TTL now follows the proxy timeout.' });
  if (session.state === 'failed') lines.push({ kind: 'tool', text: 'Bash(npm run build)' }, { kind: 'error', text: 'Error: Cannot find module \'./ttl\'' }, { kind: 'error', text: 'Stopped: the build failed twice.' });
  return lines;
}
function clip(ctx, text, width) {
  if (ctx.measureText(text).width <= width) return text;
  // The longest start that fits. Transcript lines can be long, so halve instead of stepping.
  let fits = 1, over = text.length;
  while (over - fits > 1) {
    const middle = (fits + over) >> 1;
    if (ctx.measureText(text.slice(0, middle) + '…').width > width) over = middle; else fits = middle;
  }
  return text.slice(0, fits) + '…';
}
const whereText = session => [session.taskName ?? 'No task', session.branch ? `${session.repo} ⎇ ${session.branch}` : session.repo, session.elapsed, session.demo ? 'demo' : null].filter(Boolean).join(' · ');
const elapsedText = started => {
  const minutes = Math.max(0, Math.round((Date.now() - started) / 60000));
  return minutes < 60 ? `${minutes}m` : `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
};
// A point on the dash or canopy, by angle round the seat (0 is straight ahead) and distance.
const at = (az, r, y) => new THREE.Vector3(Math.sin(az) * r, y, -Math.cos(az) * r);
// Drawn once, so `detail` can stay high for lettering that you zoom in on. `draw` works in width by
// height units at any detail.
function canvasTexture(width, height, draw, { repeat, detail = 1 } = {}) {
  const canvas = Object.assign(document.createElement('canvas'), { width: width * detail, height: height * detail });
  const g = canvas.getContext('2d');
  g.scale(detail, detail);
  draw(g, width, height);
  const texture = new THREE.CanvasTexture(canvas);
  texture.anisotropy = 4;
  texture.colorSpace = THREE.SRGBColorSpace;
  if (repeat) { texture.wrapS = texture.wrapT = THREE.RepeatWrapping; texture.repeat.set(...repeat); }
  return texture;
}

export function createControlRoom({ scene, camera, station, centre, glowTexture, targets, anchorOf, launcher, onAck, onAssign, onAttach, transcript }) {
  const room = new THREE.Group();
  room.visible = false;
  scene.add(room);
  const body = new THREE.Group();
  body.scale.setScalar(S);
  room.add(body);

  // Materials: dark gunmetal shell, lighter panel trim, carbon weave on the dash, grating underfoot.
  const carbon = canvasTexture(64, 64, (g, w) => {
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
      const across = (x + y) % 2 === 0;
      const gradient = across ? g.createLinearGradient(x * 8, 0, x * 8 + 8, 0) : g.createLinearGradient(0, y * 8, 0, y * 8 + 8);
      gradient.addColorStop(0, '#161b23'); gradient.addColorStop(0.5, '#2a313d'); gradient.addColorStop(1, '#161b23');
      g.fillStyle = gradient; g.fillRect(x * 8, y * 8, 8, 8);
    }
  }, { repeat: [6, 2] });
  const grating = canvasTexture(128, 128, (g, w) => {
    g.fillStyle = '#121822'; g.fillRect(0, 0, w, w);
    g.strokeStyle = '#2b3546'; g.lineWidth = 4;
    for (let i = 0; i <= w; i += 16) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, w); g.moveTo(0, i); g.lineTo(w, i); g.stroke(); }
  }, { repeat: [10, 9] });
  const shell = new THREE.MeshStandardMaterial({ color: 0x1c2433, roughness: 0.75, metalness: 0.55, flatShading: true });
  const panel = new THREE.MeshStandardMaterial({ color: 0x2a3344, roughness: 0.6, metalness: 0.5, flatShading: true });
  const frame = new THREE.MeshStandardMaterial({ color: 0x232b39, roughness: 0.5, metalness: 0.75, flatShading: true });
  const dash = new THREE.MeshStandardMaterial({ color: 0xffffff, map: carbon, roughness: 0.45, metalness: 0.4 });
  const floor = new THREE.MeshStandardMaterial({ color: 0xffffff, map: grating, roughness: 0.9, metalness: 0.4 });
  const bezel = new THREE.MeshStandardMaterial({ color: 0x3a4354, roughness: 0.5, metalness: 0.6 });
  const rail = new THREE.MeshStandardMaterial({ color: 0x8e98aa, roughness: 0.4, metalness: 0.8 });
  const cable = new THREE.MeshStandardMaterial({ color: 0x151a22, roughness: 0.9 });
  const white = new THREE.MeshBasicMaterial({ color: 0xffffff }); // Knob pointers and marks.
  // Ambient strips take the Room lights setting; toneMapped off keeps them vivid.
  const led = new THREE.MeshBasicMaterial({ color: CLAUDE, toneMapped: false });
  const ledSoft = new THREE.MeshBasicMaterial({ color: CLAUDE, transparent: true, opacity: 0.45, toneMapped: false });
  const box = (w, h, d, x, y, z, material = shell, parent = body) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  };
  const Z = new THREE.Vector3(0, 0, 1);
  const beam = (a, b, t, material = frame) => {
    const dir = b.clone().sub(a);
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(t, t, dir.length()), material);
    mesh.position.copy(a).add(b).multiplyScalar(0.5);
    mesh.quaternion.setFromUnitVectors(Z, dir.normalize());
    body.add(mesh);
    return mesh;
  };
  const arcBox = (az, r, y, w, h, d, material) => { const mesh = box(w, h, d, 0, 0, 0, material); mesh.position.copy(at(az, r, y)); mesh.rotation.y = -az; return mesh; };

  // Shell behind the canopy: floor grating, ceiling, back and side walls.
  box(3.8, 0.04, 3.3, 0, -0.02, -0.15, floor);
  box(3.5, 0.06, 1.95, 0, CEILING + 0.03, 0.5);
  box(3.5, CEILING, 0.06, 0, CEILING / 2, 1.45);
  for (const side of [-1, 1]) {
    box(0.06, CEILING, 1.25, side * 1.64, CEILING / 2, 0.83);
    // Wall ribs, a seam, a handrail on standoffs, and a strip where the wall meets the floor.
    for (const z of [0.35, 0.9, 1.4]) box(0.08, CEILING, 0.08, side * 1.6, CEILING / 2, z, frame);
    box(0.02, 0.02, 1.1, side * 1.6, 1.05, 0.85, frame);
    box(0.04, 0.04, 0.9, side * 1.5, 1.72, 0.85, rail);
    for (const z of [0.45, 1.25]) box(0.12, 0.025, 0.025, side * 1.56, 1.72, z, rail);
    box(0.02, 0.015, 1.1, side * 1.6, 0.03, 0.85, led);
  }
  for (const x of [-0.9, 0.9]) box(0.02, 0.012, 1.7, x, CEILING - 0.01, 0.55, ledSoft);

  // Canopy: six ribs from the sill to the ceiling, bowed out at mid height, so the panes are facets.
  const ribs = [-100, -60, -20, 20, 60, 100].map(deg);
  const sill = az => at(az, SILL.r, SILL.y);
  const top = az => Math.abs(az) > deg(80) ? new THREE.Vector3(Math.sign(az) * 1.56, CEILING, 0.32) : new THREE.Vector3(0.95 * az / deg(60), CEILING, -0.45);
  const mid = az => sill(az).lerp(top(az), 0.5).add(new THREE.Vector3(Math.sin(az), 0.1, -Math.cos(az)).multiplyScalar(0.24));
  const points = ribs.map(az => [sill(az), mid(az), top(az)]);
  const glass = [];
  const quad = (a, b, c, d) => glass.push(...a.toArray(), ...b.toArray(), ...c.toArray(), ...a.toArray(), ...c.toArray(), ...d.toArray());
  points.forEach(([s, m, t], i) => {
    beam(s, m, 0.07); beam(m, t, 0.07);
    const next = points[i + 1];
    if (!next) return;
    beam(s, next[0], 0.06); beam(m, next[1], 0.045); beam(t, next[2], 0.08);
    quad(s, next[0], next[1], m); quad(m, next[1], next[2], t);
    // A lit strip along the inside of the sill.
    const a = s.clone().multiplyScalar(0.985), b = next[0].clone().multiplyScalar(0.985);
    a.y = b.y = SILL.y + 0.035;
    beam(a, b, 0.018, led);
  });
  const glassGeometry = new THREE.BufferGeometry();
  glassGeometry.setAttribute('position', new THREE.Float32BufferAttribute(glass, 3));
  body.add(new THREE.Mesh(glassGeometry, new THREE.MeshBasicMaterial({ color: 0x9cc8ff, transparent: true, opacity: 0.05, side: THREE.DoubleSide, depthWrite: false })));

  // Dash: a carbon top, a glare shield up to the sill and a fascia down to the floor, with an
  // ambient strip under the front lip.
  for (let az = -95; az <= 95; az += 10) {
    const a = deg(az);
    arcBox(a, 1.33, 0.82, 2 * 1.66 * Math.sin(deg(5)) + 0.02, 0.05, 0.66, dash);
    arcBox(a, 1.63, 1.07, 2 * 1.63 * Math.sin(deg(5)) + 0.02, 0.5, 0.05, shell);
    arcBox(a, 1.0, 0.4, 2 * 1.0 * Math.sin(deg(5)) + 0.02, 0.8, 0.05, shell);
    arcBox(a, 0.985, 0.785, 2 * 1.0 * Math.sin(deg(5)) + 0.02, 0.014, 0.014, led);
  }

  // Overhead panel, airliner style: six switch groups, each with a row of lit push buttons, three
  // toggles with their markings and a knob. The canvas face carries the stencilling; parts are
  // placed by the same canvas coordinates, so labels and hardware line up. The AGENTS buttons show
  // the real session states.
  const overhead = new THREE.Group();
  overhead.position.set(0, CEILING - 0.08, -0.05);
  overhead.rotation.x = deg(8);
  body.add(overhead);
  box(1.06, 0.06, 0.74, 0, 0, 0, panel, overhead);
  const FACE = { w: 1.02, d: 0.72, px: [1024, 720] };
  const toPanel = (cx, cy, depth = 0) => new THREE.Vector3((cx / FACE.px[0] - 0.5) * FACE.w, -0.031 - depth, (0.5 - cy / FACE.px[1]) * FACE.d);
  const LAMP = { blue: '#79bfff', amber: '#ffc46b', green: '#9fe3bf', red: '#ff8a8a' };
  const GROUPS = [
    { name: 'POWER', buttons: [['BAT', 'ON', 'blue', 'steady'], ['GEN', 'FAULT', 'amber', 'off'], ['APU', 'AVAIL', 'green', 'steady']], toggles: ['BAT', 'GEN 1', 'GEN 2'], knob: 'BUS' },
    { name: 'COMMS', buttons: [['VHF', '1', 'green', 'steady'], ['CALL', '', 'amber', 'blink'], ['SAT', 'LINK', 'blue', 'steady']], toggles: ['VHF 1', 'VHF 2', 'SAT'], knob: 'VOL' },
    { name: 'AGENTS', buttons: [['RUN', '', 'blue', 'working'], ['ASK', '', 'amber', 'waiting'], ['FAIL', '', 'red', 'failed']], toggles: ['AUTO', 'LOG', 'HOOKS'], guard: 'STOP ALL' },
    { name: 'SYNC', buttons: [['RED', 'MINE', 'green', 'steady'], ['CLICK', 'UP', 'green', 'steady'], ['SYNC', 'BUSY', 'blue', 'blink']], toggles: ['AUTO', 'VPN', 'PUSH'], knob: 'RATE' },
    { name: 'TELEMETRY', buttons: [['TLM', '', 'green', 'steady'], ['REC', '', 'red', 'blink'], ['GPS', '', 'blue', 'steady']], toggles: ['TLM', 'REC', 'XPDR'], knob: 'MODE' },
    { name: 'CANOPY', buttons: [['DE', 'FOG', 'amber', 'off'], ['DOME', '', 'green', 'steady'], ['SEAL', 'OK', 'green', 'steady']], toggles: ['DEFOG', 'DOME', 'STRIP'], knob: 'DIM' },
  ];
  const groupBox = index => ({ x: 36 + (index % 3) * 328, y: 36 + Math.floor(index / 3) * 336, w: 296, h: 312 });
  const column = (g, i) => g.x + 58 + i * 90;
  const ROW = { button: 70, toggle: 168, knob: 266 };
  const stencil = '#dfe4ec';
  const faceTexture = canvasTexture(...FACE.px, (g, w, h) => {
    const base = g.createLinearGradient(0, 0, 0, h);
    base.addColorStop(0, '#2c333f'); base.addColorStop(1, '#232934');
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    // Screws at the corners and between the groups.
    const screw = (x, y) => {
      g.fillStyle = '#1a1f28'; g.beginPath(); g.arc(x, y, 9, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#4a5363'; g.beginPath(); g.arc(x, y, 7, 0, Math.PI * 2); g.fill();
      g.strokeStyle = '#1a1f28'; g.lineWidth = 2; g.beginPath(); g.moveTo(x - 4, y - 4); g.lineTo(x + 4, y + 4); g.stroke();
    };
    for (const x of [16, w / 2, w - 16]) for (const y of [16, h / 2, h - 16]) screw(x, y);
    GROUPS.forEach((group, index) => {
      const box = groupBox(index);
      // Group frame with its name set into the top line.
      g.strokeStyle = stencil; g.lineWidth = 3;
      g.strokeRect(box.x, box.y, box.w, box.h);
      g.font = `bold 24px ${FONT}`; g.textAlign = 'center';
      const width = g.measureText(group.name).width + 20;
      g.fillStyle = '#29303b'; g.fillRect(box.x + box.w / 2 - width / 2, box.y - 14, width, 28);
      g.fillStyle = stencil; g.fillText(group.name, box.x + box.w / 2, box.y + 9);
      // Toggle markings: ON above, the name below, a tick between.
      group.toggles.forEach((name, i) => {
        const x = column(box, i), y = box.y + ROW.toggle;
        g.font = `13px ${FONT}`; g.fillStyle = '#aab3c2'; g.fillText('ON', x, y - 34);
        g.font = `bold 15px ${FONT}`; g.fillStyle = stencil; g.fillText(name, x, y + 50);
        g.strokeStyle = '#aab3c2'; g.lineWidth = 2; g.beginPath(); g.moveTo(x - 18, y - 28); g.lineTo(x + 18, y - 28); g.stroke();
      });
      const y = box.y + ROW.knob, x = column(box, 0);
      if (group.knob) {
        // Knob scale: ticks round the lower arc and the name beside it.
        g.strokeStyle = '#aab3c2'; g.lineWidth = 2;
        for (let t = 0; t <= 6; t++) {
          const a = Math.PI * 0.8 + t / 6 * Math.PI * 1.4;
          g.beginPath(); g.moveTo(x + Math.cos(a) * 28, y + Math.sin(a) * 28); g.lineTo(x + Math.cos(a) * 34, y + Math.sin(a) * 34); g.stroke();
        }
        g.font = `bold 15px ${FONT}`; g.fillStyle = stencil; g.textAlign = 'left'; g.fillText(group.knob, x + 46, y + 6);
        // A small placard on the right.
        g.strokeStyle = '#5b6576'; g.strokeRect(box.x + 170, y - 18, 108, 36);
        g.font = `12px ${FONT}`; g.fillStyle = '#aab3c2'; g.fillText(index % 2 ? 'NORM  ALT' : 'AUTO  MAN', box.x + 180, y + 5);
      } else {
        // Guarded switch: hatched surround in yellow and black.
        g.save(); g.beginPath(); g.rect(x - 38, y - 30, 76, 60); g.rect(x - 28, y - 22, 56, 44); g.clip('evenodd');
        for (let i = -80; i < 80; i += 14) { g.fillStyle = (i / 14) % 2 ? '#e8c547' : '#1a1f28'; g.beginPath(); g.moveTo(x + i, y - 30); g.lineTo(x + i + 14, y - 30); g.lineTo(x + i - 46, y + 30); g.lineTo(x + i - 60, y + 30); g.fill(); }
        g.restore();
        g.font = `bold 16px ${FONT}`; g.fillStyle = '#ff8a8a'; g.textAlign = 'left'; g.fillText(group.guard, x + 50, y + 6);
      }
      g.textAlign = 'left';
    });
  }, { detail: 2 });
  const face = new THREE.Mesh(new THREE.PlaneGeometry(FACE.w, FACE.d), new THREE.MeshStandardMaterial({ map: faceTexture, roughness: 0.75, metalness: 0.25 }));
  face.rotation.x = Math.PI / 2;
  face.position.y = -0.031;
  overhead.add(face);
  // A raised rim round the face.
  for (const [w, d, x, z] of [[1.06, 0.02, 0, 0.36], [1.06, 0.02, 0, -0.36], [0.02, 0.74, 0.52, 0], [0.02, 0.74, -0.52, 0]]) box(w, 0.016, d, x, -0.036, z, frame, overhead);
  // Lit push buttons: a two-line legend that glows in its colour when on.
  const legendTexture = (top, bottom) => canvasTexture(128, 128, (g, w) => {
    g.fillStyle = '#06080c'; g.fillRect(0, 0, w, w);
    g.strokeStyle = '#2a303a'; g.lineWidth = 6; g.strokeRect(3, 3, w - 6, w - 6);
    g.fillStyle = '#ffffff'; g.textAlign = 'center'; g.font = `bold ${bottom ? 30 : 36}px ${FONT}`;
    if (bottom) { g.fillText(top, w / 2, 56); g.fillText(bottom, w / 2, 96); } else g.fillText(top, w / 2, 76);
  }, { detail: 2 });
  const buttons = [];
  const collar = new THREE.CylinderGeometry(0.011, 0.013, 0.012, 12);
  const bat = new THREE.CylinderGeometry(0.0032, 0.0052, 0.03, 8).translate(0, -0.015, 0);
  const tip = new THREE.SphereGeometry(0.0058, 8, 6);
  const knobGeometry = new THREE.CylinderGeometry(0.019, 0.022, 0.018, 16);
  const guardMaterial = new THREE.MeshStandardMaterial({ color: 0xc8352b, roughness: 0.4, metalness: 0.1, transparent: true, opacity: 0.85 });
  GROUPS.forEach((group, index) => {
    const boxAt = groupBox(index);
    group.buttons.forEach(([top, bottom, colour, mode], i) => {
      const at = toPanel(column(boxAt, i), boxAt.y + ROW.button);
      box(0.066, 0.014, 0.066, at.x, at.y - 0.007, at.z, frame, overhead);
      const material = new THREE.MeshBasicMaterial({ map: legendTexture(top, bottom), color: LAMP[colour], toneMapped: false });
      const cap = new THREE.Mesh(new THREE.PlaneGeometry(0.056, 0.056), material);
      cap.rotation.x = Math.PI / 2;
      cap.position.set(at.x, at.y - 0.0145, at.z);
      overhead.add(cap);
      buttons.push({ material, colour: new THREE.Color(LAMP[colour]), mode, phase: hash(`${index}:${i}`) % 100 / 16 });
    });
    group.toggles.forEach((name, i) => {
      const at = toPanel(column(boxAt, i), boxAt.y + ROW.toggle);
      const base = new THREE.Mesh(collar, bezel);
      base.position.set(at.x, at.y - 0.006, at.z);
      const lever = new THREE.Mesh(bat, rail);
      lever.position.set(at.x, at.y - 0.012, at.z);
      lever.rotation.x = hash(`${group.name}${name}`) % 3 ? 0.5 : -0.5;
      const ball = new THREE.Mesh(tip, rail);
      ball.position.y = -0.03;
      lever.add(ball);
      overhead.add(base, lever);
    });
    const at = toPanel(column(boxAt, 0), boxAt.y + ROW.knob);
    if (group.knob) {
      const knob = new THREE.Group();
      knob.position.set(at.x, at.y - 0.009, at.z);
      knob.rotation.y = (hash(group.name) % 5) * 0.5;
      knob.add(new THREE.Mesh(knobGeometry, bezel));
      const pointer = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.003, 0.018), white);
      pointer.position.set(0, -0.009, 0.009);
      knob.add(pointer);
      overhead.add(knob);
    } else {
      // The guarded switch: a toggle under a red hinged cover.
      const lever = new THREE.Mesh(bat, rail);
      lever.position.set(at.x, at.y - 0.008, at.z);
      const cover = box(0.05, 0.028, 0.05, at.x, at.y - 0.016, at.z, guardMaterial, overhead);
      cover.rotation.x = 0.12;
      overhead.add(lever);
    }
  });
  // Two reading lights at the front corners of the panel.
  for (const side of [-1, 1]) {
    const lampHousing = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.034, 0.02, 14), frame);
    lampHousing.position.set(side * 0.44, -0.04, -0.33);
    const lens = new THREE.Mesh(new THREE.CircleGeometry(0.024, 14), new THREE.MeshBasicMaterial({ color: 0xfff1d6, toneMapped: false }));
    lens.rotation.x = Math.PI / 2;
    lens.position.set(side * 0.44, -0.0505, -0.33);
    overhead.add(lampHousing, lens);
  }

  // Lower consoles, in the overhead panel's style: a canvas face with the stencilling, and hardware
  // placed by the same canvas coordinates. A centre pedestal between the knees, and a console on
  // each side of the seat.
  const leather = new THREE.MeshStandardMaterial({ color: 0x1b2029, roughness: 0.95, metalness: 0.05 });
  const rubber = new THREE.MeshStandardMaterial({ color: 0x14181e, roughness: 0.9 });
  const keyTexture = label => canvasTexture(64, 64, (g, w) => {
    g.fillStyle = '#2a303b'; g.fillRect(0, 0, w, w);
    g.fillStyle = '#e6eaf0'; g.textAlign = 'center'; g.font = `bold ${label.length > 1 ? 18 : 30}px ${FONT}`;
    g.fillText(label, w / 2, label.length > 1 ? 39 : 43);
  }, { detail: 2 });
  function frameGroup(g, x, y, w, h, name) {
    g.strokeStyle = stencil; g.lineWidth = 3;
    g.strokeRect(x, y, w, h);
    if (!name) return;
    g.font = `bold 22px ${FONT}`; g.textAlign = 'center';
    const width = g.measureText(name).width + 18;
    g.fillStyle = '#29303b'; g.fillRect(x + w / 2 - width / 2, y - 13, width, 26);
    g.fillStyle = stencil; g.fillText(name, x + w / 2, y + 8);
    g.textAlign = 'left';
  }
  // A horizontal face on top of a console. Returns a mapping from canvas pixels to room points.
  function consoleFace({ w, d, px, centre, draw }) {
    const texture = canvasTexture(px[0], px[1], (g, W, H) => {
      const base = g.createLinearGradient(0, 0, 0, H);
      base.addColorStop(0, '#2c333f'); base.addColorStop(1, '#232934');
      g.fillStyle = base; g.fillRect(0, 0, W, H);
      for (const x of [14, W - 14]) for (const y of [14, H - 14]) {
        g.fillStyle = '#1a1f28'; g.beginPath(); g.arc(x, y, 8, 0, Math.PI * 2); g.fill();
        g.fillStyle = '#4a5363'; g.beginPath(); g.arc(x, y, 6, 0, Math.PI * 2); g.fill();
      }
      draw(g, W, H);
    }, { detail: 2 });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshStandardMaterial({ map: texture, roughness: 0.75, metalness: 0.25 }));
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.copy(centre);
    body.add(mesh);
    return (cx, cy, lift = 0) => new THREE.Vector3(centre.x + (cx / px[0] - 0.5) * w, centre.y + lift, centre.z + (cy / px[1] - 0.5) * d);
  }
  const litButton = (p, [top, bottom, colour, mode]) => {
    box(0.05, 0.012, 0.05, p.x, p.y + 0.006, p.z, frame);
    const material = new THREE.MeshBasicMaterial({ map: legendTexture(top, bottom), color: LAMP[colour], toneMapped: false });
    const cap = new THREE.Mesh(new THREE.PlaneGeometry(0.042, 0.042), material);
    cap.rotation.x = -Math.PI / 2;
    cap.position.set(p.x, p.y + 0.0125, p.z);
    body.add(cap);
    buttons.push({ material, colour: new THREE.Color(LAMP[colour]), mode, phase: hash(`${top}${p.x}`) % 100 / 16 });
  };
  const upToggle = (p, tilt) => {
    const base = new THREE.Mesh(collar, bezel);
    base.position.set(p.x, p.y + 0.006, p.z);
    const lever = new THREE.Mesh(bat, rail);
    lever.position.set(p.x, p.y + 0.012, p.z);
    lever.rotation.x = Math.PI + tilt;
    const ball = new THREE.Mesh(tip, rail);
    ball.position.y = -0.03;
    lever.add(ball);
    body.add(base, lever);
  };
  const upKnob = (p, turn, size = 1) => {
    const knob = new THREE.Group();
    knob.position.set(p.x, p.y + 0.009 * size, p.z);
    knob.scale.setScalar(size);
    knob.rotation.y = turn;
    knob.add(new THREE.Mesh(knobGeometry, bezel));
    const pointer = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.003, 0.018), white);
    pointer.position.set(0, 0.009, -0.009);
    knob.add(pointer);
    body.add(knob);
  };
  const scale = (g, x, y, r, from, to, ticks, labels = []) => {
    g.strokeStyle = '#aab3c2'; g.lineWidth = 2;
    for (let t = 0; t <= ticks; t++) {
      const a = from + t / ticks * (to - from);
      g.beginPath(); g.moveTo(x + Math.cos(a) * r, y + Math.sin(a) * r); g.lineTo(x + Math.cos(a) * (r + 7), y + Math.sin(a) * (r + 7)); g.stroke();
    }
    g.font = `bold 13px ${FONT}`; g.fillStyle = stencil; g.textAlign = 'center';
    labels.forEach((label, i) => {
      const a = from + i / (labels.length - 1) * (to - from);
      g.fillText(label, x + Math.cos(a) * (r + 26), y + Math.sin(a) * (r + 26) + 5);
    });
    g.textAlign = 'left';
  };

  // Centre pedestal: a wide, shallow console against the dash, laid out left to right: a mode dial
  // with two toggles, two thrust levers in slotted tracks, and the systems buttons over a nameplate
  // and scroll wheel. Carbon sides with chrome edges. Top of the canvas is the dash end.
  const PED = { w: 0.72, d: 0.4, px: [1040, 580], top: 0.5, z: -0.68 }; // Back corners clear the curved fascia.
  box(PED.w + 0.02, PED.top, PED.d + 0.02, 0, PED.top / 2, PED.z, dash);
  for (const x of [-1, 1]) box(0.012, 0.012, PED.d + 0.02, x * (PED.w / 2 + 0.01), PED.top, PED.z, rail);
  box(PED.w + 0.02, 0.012, 0.012, 0, PED.top, PED.z + PED.d / 2 + 0.01, rail);
  box(PED.w, 0.01, 0.006, 0, 0.03, PED.z + PED.d / 2 + 0.011, led);
  const SLOT = { x: [470, 590], from: 120, to: 450 };
  const ped = consoleFace({ ...PED, centre: new THREE.Vector3(0, PED.top + 0.001, PED.z), draw: (g, W, H) => {
    frameGroup(g, 30, 40, 300, 500, 'MODE');
    scale(g, 180, 210, 78, Math.PI * 0.8, Math.PI * 2.2, 8, ['SAFE', 'AUTO', 'MAN']);
    g.font = `bold 15px ${FONT}`; g.fillStyle = stencil; g.textAlign = 'center';
    g.fillText('PARK', 120, 500); g.fillText('BRAKE', 240, 500);
    g.font = `12px ${FONT}`; g.fillStyle = '#aab3c2'; g.fillText('ON', 120, 400); g.fillText('ON', 240, 400);
    frameGroup(g, 360, 40, 340, 500, 'THRUST');
    for (const [i, x] of SLOT.x.entries()) {
      g.fillStyle = '#0d1016'; g.fillRect(x - 14, SLOT.from, 28, SLOT.to - SLOT.from);
      g.strokeStyle = '#596274'; g.lineWidth = 2; g.strokeRect(x - 14, SLOT.from, 28, SLOT.to - SLOT.from);
      for (let t = 0; t <= 6; t++) { const y = SLOT.from + 12 + t * (SLOT.to - SLOT.from - 24) / 6; g.beginPath(); g.moveTo(x + 20, y); g.lineTo(x + (t % 3 ? 28 : 36), y); g.stroke(); }
      g.font = `bold 18px ${FONT}`; g.fillStyle = stencil; g.textAlign = 'center'; g.fillText(String(i + 1), x, SLOT.to + 40);
    }
    g.font = `bold 14px ${FONT}`; g.fillStyle = '#aab3c2'; g.textAlign = 'left';
    g.fillText('MAX', 380, SLOT.from + 14); g.fillText('IDLE', 380, SLOT.to - 4);
    frameGroup(g, 730, 40, 280, 250, 'SYSTEMS');
    frameGroup(g, 730, 320, 280, 220, null);
    g.font = `bold 30px ${FONT}`; g.fillStyle = CLAUDE; g.fillText('✻', 756, 446);
    g.fillStyle = stencil; g.fillText('ORBIT', 798, 446);
    g.font = `13px ${FONT}`; g.fillStyle = '#aab3c2'; g.textAlign = 'center'; g.fillText('SCROLL', 960, 520);
    g.textAlign = 'left';
  } });
  upKnob(ped(180, 210), 0.7, 2);
  upToggle(ped(120, 450), 0.45);
  upToggle(ped(240, 450), -0.45);
  for (const [i, x] of SLOT.x.entries()) {
    // A thrust lever: a shaft from the slot and a grip across its top, tipped towards the seat.
    const lever = new THREE.Group();
    lever.position.copy(ped(x, i ? 300 : 250));
    lever.rotation.x = 0.3;
    const shaft = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.11, 0.016), rail);
    shaft.position.y = 0.055;
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.075, 12), rubber);
    grip.rotation.z = Math.PI / 2;
    grip.position.y = 0.115;
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.0165, 0.0165, 0.008, 12), led);
    cap.rotation.z = Math.PI / 2;
    cap.position.set((i ? 1 : -1) * 0.04, 0.115, 0);
    lever.add(shaft, grip, cap);
    body.add(lever);
  }
  [['DOCK', '', 'green', 'steady'], ['HOLD', '', 'amber', 'off'], ['LNCH', 'ARM', 'blue', 'blink']].forEach((legend, i) => litButton(ped(785 + i * 85, 170), legend));
  const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.02, 18), rubber);
  wheel.rotation.z = Math.PI / 2;
  wheel.position.copy(ped(960, 440, 0.012));
  body.add(wheel);

  // Side consoles: a sloped front, a stencilled face, and an armrest pad at the seat end.
  const SIDE = { w: 0.21, d: 0.56, px: [300, 800], top: 0.65, z: -0.17 };
  for (const side of [-1, 1]) {
    box(0.22, 0.62, 0.8, side * 0.5, 0.31, -0.05, shell);
    box(0.23, 0.03, 0.81, side * 0.5, 0.635, -0.05, dash);
    box(0.2, 0.05, 0.22, side * 0.5, 0.675, 0.22, leather);
    box(0.19, 0.01, 0.21, side * 0.5, 0.702, 0.22, leather);
    box(0.006, 0.008, 0.8, side * 0.389, 0.03, -0.05, led);
  }
  // Left: a status display, a keypad and two toggles.
  const left = consoleFace({ ...SIDE, centre: new THREE.Vector3(-0.5, SIDE.top + 0.001, SIDE.z), draw: (g, W) => {
    frameGroup(g, 22, 36, W - 44, 200, 'STATUS');
    frameGroup(g, 22, 270, W - 44, 330, 'ENTRY');
    frameGroup(g, 22, 636, W - 44, 140, 'LIGHTS');
    g.font = `bold 14px ${FONT}`; g.fillStyle = stencil; g.textAlign = 'center';
    g.fillText('NAV', 100, 752); g.fillText('STROBE', 200, 752);
    g.fillStyle = '#aab3c2'; g.font = `12px ${FONT}`; g.fillText('ON', 100, 666); g.fillText('ON', 200, 666);
    g.textAlign = 'left';
  } });
  const miniCanvas = Object.assign(document.createElement('canvas'), { width: 256, height: 192 });
  const mini = { canvas: miniCanvas, ctx: miniCanvas.getContext('2d'), texture: new THREE.CanvasTexture(miniCanvas) };
  mini.texture.colorSpace = THREE.SRGBColorSpace;
  const miniCentre = left(150, 140, 0.012);
  box(0.16, 0.012, 0.125, miniCentre.x, miniCentre.y - 0.006, miniCentre.z, frame);
  const miniGlass = new THREE.Mesh(new THREE.PlaneGeometry(0.145, 0.108), new THREE.MeshBasicMaterial({ map: mini.texture, toneMapped: false }));
  miniGlass.rotation.x = -Math.PI / 2;
  miniGlass.position.copy(miniCentre).setY(miniCentre.y + 0.0005);
  body.add(miniGlass);
  ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'CLR', '0', 'ENT'].forEach((label, i) => {
    const p = left(80 + (i % 3) * 70, 320 + Math.floor(i / 3) * 72);
    box(0.042, 0.012, 0.042, p.x, p.y + 0.006, p.z, frame);
    const cap = new THREE.Mesh(new THREE.PlaneGeometry(0.038, 0.038), new THREE.MeshStandardMaterial({ map: keyTexture(label), roughness: 0.6 }));
    cap.rotation.x = -Math.PI / 2;
    cap.position.set(p.x, p.y + 0.0125, p.z);
    body.add(cap);
  });
  upToggle(left(100, 705), 0.45);
  upToggle(left(200, 705), -0.45);
  // Right: a side stick, a trim wheel and the autopilot buttons.
  const right = consoleFace({ ...SIDE, centre: new THREE.Vector3(0.5, SIDE.top + 0.001, SIDE.z), draw: (g, W) => {
    frameGroup(g, 22, 36, W - 44, 330, 'STICK');
    g.strokeStyle = '#596274'; g.lineWidth = 2;
    g.beginPath(); g.arc(150, 220, 70, 0, Math.PI * 2); g.stroke();
    g.beginPath(); g.moveTo(150, 140); g.lineTo(150, 300); g.moveTo(70, 220); g.lineTo(230, 220); g.stroke();
    frameGroup(g, 22, 400, W - 44, 200, 'TRIM');
    g.fillStyle = '#0d1016'; g.fillRect(120, 440, 60, 130);
    g.font = `bold 13px ${FONT}`; g.fillStyle = '#aab3c2'; g.textAlign = 'center';
    g.fillText('NOSE DN', 150, 434 + 0); g.fillText('NOSE UP', 150, 590);
    frameGroup(g, 22, 636, W - 44, 140, 'AUTO');
    g.textAlign = 'left';
  } });
  const stickBase = right(150, 220);
  const boot = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.045, 0.03, 14), rubber);
  boot.position.copy(stickBase).setY(stickBase.y + 0.015);
  const stick = new THREE.Group();
  stick.position.copy(stickBase).setY(stickBase.y + 0.03);
  stick.rotation.x = 0.12;
  const gripMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.02, 0.12, 12), rubber);
  gripMesh.position.y = 0.06;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.021, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), rubber);
  head.position.y = 0.12;
  const press = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.006, 10), new THREE.MeshStandardMaterial({ color: 0xc8352b, roughness: 0.4 }));
  press.position.set(0.004, 0.14, 0);
  const trigger = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.025, 0.01), bezel);
  trigger.position.set(0, 0.09, -0.02);
  stick.add(gripMesh, head, press, trigger);
  body.add(boot, stick);
  const trimAt = right(150, 505, 0.012);
  const trim = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.026, 24), rubber);
  trim.rotation.z = Math.PI / 2;
  trim.position.copy(trimAt).setY(trimAt.y - 0.03);
  const mark = new THREE.Mesh(new THREE.BoxGeometry(0.027, 0.004, 0.006), white);
  mark.position.set(0, 0.05, 0);
  trim.add(mark);
  body.add(trim);
  [['AP', 'ON', 'green', 'steady'], ['A/THR', '', 'blue', 'steady']].forEach((legend, i) => litButton(right(100 + i * 100, 710), legend));

  // Cable bundles from the overhead panel across the ceiling and down the back corners.
  for (const side of [-1, 1]) for (const offset of [0, 0.05]) {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * (0.5 + offset), CEILING - 0.05, 0.3), new THREE.Vector3(side * (1.2 + offset), CEILING - 0.07, 0.9),
      new THREE.Vector3(side * (1.55 - offset), CEILING - 0.3, 1.38), new THREE.Vector3(side * (1.55 - offset), 0.05, 1.38),
    ]);
    body.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 24, 0.018, 5), cable));
  }

  // Terminals. Console screens sit in one shared housing: a back panel, a top cap and a bottom lip
  // with a lit edge, and a thin divider where two screens meet. The launch terminal stands alone.
  const glowSpill = colour => {
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture, color: colour, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
    sprite.scale.set(1.2, 0.7, 1);
    return sprite;
  };
  // Canvas pixels for each drawing unit of the screens. It goes up while you zoom in (see sharpen).
  let detail = 1;
  // Sizes a screen's canvas for the detail. The drawing code keeps its own units.
  function sharpen({ canvas, ctx, texture }, W, H) {
    if (canvas.width !== W * detail) {
      canvas.width = W * detail; canvas.height = H * detail;
      texture.dispose(); // The texture's storage on the GPU cannot change size.
    }
    ctx.setTransform(detail, 0, 0, detail, 0, 0);
  }
  const screenCanvas = ([tw, th]) => {
    const canvas = Object.assign(document.createElement('canvas'), { width: tw, height: th });
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 4;
    return { canvas, ctx: canvas.getContext('2d'), texture };
  };
  // The console: one continuous band of glass round the dash. Every screen edge lies on shared
  // circles, a lower one and a higher one set further back (the tilt), so neighbours share their
  // edges exactly. Under the glass, in the same tilted plane, runs a bezel strip in the panels'
  // style: a stencilled name, soft keys and a state lamp for each screen. One hood above and one
  // lip below run the full span, with flush seams between.
  const half = Math.asin(PLANET.w / 2 / CONSOLE.r);
  const lean = Math.tan(-CONSOLE.tilt) * CONSOLE.h;
  const STRIP = { h: 0.07, ppm: 900 };
  const stripLean = Math.tan(-CONSOLE.tilt) * STRIP.h;
  const low = (az, inset = 0) => at(az, CONSOLE.r - lean / 2 - inset, CONSOLE.y - CONSOLE.h / 2);
  const high = (az, inset = 0) => at(az, CONSOLE.r + lean / 2 - inset, CONSOLE.y + CONSOLE.h / 2);
  const foot = (az, inset = 0) => at(az, CONSOLE.r - lean / 2 - stripLean - inset, CONSOLE.y - CONSOLE.h / 2 - STRIP.h);
  // Edge angles, left to right: three status facets, the planet screen, three status facets.
  const outward = n => half + n * CONSOLE.facet;
  const edges = [-outward(3), -outward(2), -outward(1), -half, half, outward(1), outward(2), outward(3)];
  // The surface between two edge angles and two edge curves, finely divided so a texture maps
  // without a kink. `across` and `up` pick a part of it.
  function span(a, b, inset = 0, bottomEdge = low, topEdge = high, across = [0, 1], up = [0, 1]) {
    const geometry = new THREE.PlaneGeometry(1, 1, 16, 8);
    const position = geometry.attributes.position;
    const bottom = new THREE.Vector3(), top = new THREE.Vector3();
    for (let i = 0; i < position.count; i++) {
      const u = THREE.MathUtils.lerp(...across, position.getX(i) + 0.5), v = THREE.MathUtils.lerp(...up, position.getY(i) + 0.5);
      bottom.lerpVectors(bottomEdge(a, inset), bottomEdge(b, inset), u);
      top.lerpVectors(topEdge(a, inset), topEdge(b, inset), u);
      position.setXYZ(i, ...bottom.lerp(top, v).toArray());
    }
    geometry.computeBoundingSphere();
    return geometry;
  }
  // A frame on a facet's bezel strip at (u across, v up), its +z out of the panel.
  function mount(a, b, u, v) {
    const group = new THREE.Group();
    const bottom = new THREE.Vector3().lerpVectors(foot(a), foot(b), u);
    const top = new THREE.Vector3().lerpVectors(low(a), low(b), u);
    group.position.copy(bottom.lerp(top, v));
    const x = low(b).sub(low(a)).normalize();
    const y = low((a + b) / 2).sub(foot((a + b) / 2)).normalize();
    group.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, new THREE.Vector3().crossVectors(x, y)));
    body.add(group);
    return group;
  }
  const wideLegend = (text, colour = '#e6eaf0', background = '#2a303b') => canvasTexture(128, 72, (g, w, h) => {
    g.fillStyle = background; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#151a22'; g.lineWidth = 4; g.strokeRect(2, 2, w - 4, h - 4);
    g.fillStyle = colour; g.textAlign = 'center'; g.font = `bold ${text.length > 3 ? 26 : 32}px ${FONT}`;
    g.fillText(text, w / 2, h / 2 + 11);
  }, { detail: 2 });
  // Soft keys: clickable, labelled caps on the bezel strip.
  const keys = [];
  function softKey(group, x, label, action) {
    const housingBox = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.03, 0.01), frame);
    housingBox.position.set(x, 0, 0.005);
    const cap = new THREE.Mesh(new THREE.PlaneGeometry(0.04, 0.024), new THREE.MeshStandardMaterial({ map: wideLegend(label), roughness: 0.6 }));
    cap.position.set(x, 0, 0.0105);
    cap.userData.action = { type: 'key', ...action };
    keys.push(cap);
    group.add(housingBox, cap);
    return cap;
  }
  function lamp(group, x, map, colour) {
    const housingBox = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.032, 0.008), frame);
    housingBox.position.set(x, 0, 0.004);
    const material = new THREE.MeshBasicMaterial({ map, color: colour, toneMapped: false });
    const cap = new THREE.Mesh(new THREE.PlaneGeometry(0.044, 0.026), material);
    cap.position.set(x, 0, 0.0085);
    group.add(housingBox, cap);
    return material;
  }
  // The bezel strip's face: the panels' grey with screws at the ends and the screen's name.
  function strip(a, b, name) {
    const width = 2 * CONSOLE.r * Math.sin((b - a) / 2);
    const px = [Math.round(width * STRIP.ppm), Math.round(STRIP.h * STRIP.ppm)];
    const texture = canvasTexture(...px, (g, W, H) => {
      const base = g.createLinearGradient(0, 0, 0, H);
      base.addColorStop(0, '#2c333f'); base.addColorStop(1, '#232934');
      g.fillStyle = base; g.fillRect(0, 0, W, H);
      g.fillStyle = '#4a5363'; g.fillRect(0, 0, W, 2);
      for (const x of [14, W - 14]) {
        g.fillStyle = '#1a1f28'; g.beginPath(); g.arc(x, H / 2, 7, 0, Math.PI * 2); g.fill();
        g.fillStyle = '#4a5363'; g.beginPath(); g.arc(x, H / 2, 5, 0, Math.PI * 2); g.fill();
      }
      g.font = `bold 20px ${FONT}`; g.fillStyle = stencil; g.fillText(name, 32, H / 2 + 7);
      g.strokeStyle = '#5b6576'; g.lineWidth = 2;
      const after = 32 + g.measureText(name).width + 12;
      g.beginPath(); g.moveTo(after, H / 2); g.lineTo(after + 24, H / 2); g.stroke();
    }, { detail: 3 });
    body.add(new THREE.Mesh(span(a, b, 0, foot, low), new THREE.MeshStandardMaterial({ map: texture, roughness: 0.75, metalness: 0.25, side: THREE.DoubleSide })));
    return width;
  }
  function consoleScreen(a, b, { map = null, tex } = {}) {
    const drawn = map ? { canvas: null, ctx: null, texture: map } : screenCanvas(tex);
    // Canvas screens skip tone mapping so the text stays bright; the planet feed keeps it.
    const glassMesh = new THREE.Mesh(span(a, b), new THREE.MeshBasicMaterial({ map: drawn.texture, toneMapped: Boolean(map), side: THREE.DoubleSide }));
    body.add(glassMesh);
    const spill = glowSpill(0x79bfff);
    spill.position.copy(foot((a + b) / 2, 0.12)).setY(CONSOLE.y - CONSOLE.h / 2 - STRIP.h - 0.03);
    body.add(spill);
    return { glass: glassMesh, ...drawn, spill };
  }
  // Housing: a hood that shades the glass, a lip with a lit front edge, end cheeks and seams.
  const housing = frame.clone();
  housing.side = THREE.DoubleSide;
  const shellParts = [];
  const housingQuad = (a, b, c, d) => shellParts.push(...a.toArray(), ...b.toArray(), ...c.toArray(), ...a.toArray(), ...c.toArray(), ...d.toArray());
  const hood = az => at(az, CONSOLE.r + lean / 2 - 0.13, CONSOLE.y + CONSOLE.h / 2 + 0.03);
  const lip = az => at(az, CONSOLE.r - lean / 2 - stripLean - 0.1, CONSOLE.y - CONSOLE.h / 2 - STRIP.h - 0.012);
  const backHigh = az => high(az, -0.05), backFoot = az => foot(az, -0.05);
  for (let i = 0; i < edges.length - 1; i++) {
    const a = edges[i], b = edges[i + 1];
    housingQuad(high(a), high(b), hood(b), hood(a));
    housingQuad(foot(a), foot(b), lip(b), lip(a));
    housingQuad(backFoot(a), backFoot(b), backHigh(b), backHigh(a));
    housingQuad(high(a), high(b), backHigh(b), backHigh(a));
    housingQuad(foot(a), foot(b), backFoot(b), backFoot(a));
    beam(hood(a), hood(b), 0.022);
    beam(lip(a), lip(b), 0.022);
    const ledA = lip(a).add(new THREE.Vector3(0, -0.016, 0)), ledB = lip(b).add(new THREE.Vector3(0, -0.016, 0));
    beam(ledA, ledB, 0.008, led);
    // A thin rule between the glass and its bezel strip.
    beam(low(a, 0.002), low(b, 0.002), 0.006, frame);
  }
  for (const az of [edges[0], edges.at(-1)]) housingQuad(lip(az), foot(az), high(az), hood(az));
  const shellGeometry = new THREE.BufferGeometry();
  shellGeometry.setAttribute('position', new THREE.Float32BufferAttribute(shellParts, 3));
  shellGeometry.computeVertexNormals();
  body.add(new THREE.Mesh(shellGeometry, housing));
  for (const az of edges.slice(1, -1)) beam(foot(az, 0.004), high(az, 0.004), 0.01, frame);

  // Status screens. Each strip has TRK (track this session's planet), LOG (the full transcript on
  // this screen), ACK (dismiss a done or failed session), ASN (assign the session to the tracked
  // planet; again to unassign), PIN (keep this session on this screen; again to release it) and a
  // lamp that shows the session's state.
  const range = place => place < 0 ? [-outward(-place), -outward(-place - 1)] : [outward(place - 1), outward(place)];
  const stateLegend = { working: 'RUN', waiting: 'ASK', done: 'DONE', failed: 'FAIL' };
  const stateLamps = Object.fromEntries([...Object.keys(STATE), 'idle'].map(state => [state, wideLegend(stateLegend[state] ?? 'IDLE', '#ffffff', '#06080c')]));
  const pinLegends = [wideLegend('PIN'), wideLegend('PIN', '#10151f', CLAUDE)];
  const screens = STATUS.order.map((place, slot) => {
    const [a, b] = range(place);
    const screen = consoleScreen(a, b, { tex: STATUS.tex });
    screen.glass.userData.action = { type: 'session', slot };
    const width = strip(a, b, `MFD ${slot + 1}`);
    const bar = mount(a, b, 0.5, 0.5);
    const [, , , , pinKey] = [['TRK', 'track'], ['LOG', 'log'], ['ACK', 'ack'], ['ASN', 'assign'], ['PIN', 'pin']]
      .map(([label, key], i) => softKey(bar, -width / 2 + 0.21 + i * 0.052, label, { key, slot }));
    const lampMaterial = lamp(bar, width / 2 - 0.06, stateLamps.idle, '#ffffff');
    // What moves on the screen (the spinner, the waiting light) sits on its own thin strip, so the
    // full screen uploads only when its text changes.
    const liveCanvas = screenCanvas([STATUS.tex[0], LIVE.h]);
    const liveMesh = new THREE.Mesh(span(a, b, 0.003), new THREE.MeshBasicMaterial({ map: liveCanvas.texture, transparent: true, toneMapped: false, depthWrite: false, side: THREE.DoubleSide }));
    liveMesh.visible = false;
    body.add(liveMesh);
    const live = { ...liveCanvas, mesh: liveMesh, y: null, mode: null,
      // Lays the strip over the screen from pixel row `y` down.
      moveTo(y) {
        if (live.y === y) return;
        live.y = y;
        liveMesh.geometry.dispose();
        liveMesh.geometry = span(a, b, 0.003, low, high, [0, 1], [1 - (y + LIVE.h) / STATUS.tex[1], 1 - y / STATUS.tex[1]]);
      } };
    return Object.assign(screen, { live, slot, group: [], session: null, chosen: null, pinKey, key: '', content: '', log: [], full: false, nextLine: 2 + slot * 0.7, lampMaterial, phase: slot * 0.9 });
  });

  // Planet screen: a render target fed by a camera that tracks the chosen planet, with a HUD over
  // it. Its strip has the step and fly keys, BOARD (swap the planet and the session board) and a
  // camera lamp.
  const FEED = [640, 358];
  const feed = new THREE.WebGLRenderTarget(...FEED, { samples: 2 });
  const planetScreen = consoleScreen(-half, half, { map: feed.texture });
  planetScreen.glass.userData.action = { type: 'planet' };
  const hud = screenCanvas(PLANET.tex);
  const hudMesh = new THREE.Mesh(span(-half, half, 0.003), new THREE.MeshBasicMaterial({ map: hud.texture, transparent: true, toneMapped: false, depthWrite: false, side: THREE.DoubleSide }));
  // The reticle's ring of ticks turns all the time, so it has its own small texture that spins. The
  // HUD canvas then changes only when its words do.
  const ringTexture = canvasTexture(RETICLE.ring, RETICLE.ring, (g, w) => {
    g.strokeStyle = RETICLE.colour; g.lineWidth = 2;
    for (let i = 0; i < 24; i++) {
      const a = i / 24 * Math.PI * 2, inner = i % 6 === 0 ? 112 : 122;
      g.beginPath(); g.moveTo(w / 2 + Math.cos(a) * inner, w / 2 + Math.sin(a) * inner); g.lineTo(w / 2 + Math.cos(a) * 130, w / 2 + Math.sin(a) * 130); g.stroke();
    }
  }, { detail: 2 });
  ringTexture.center.set(0.5, 0.5);
  const ringSpan = centre => [centre - RETICLE.ring / 2, centre + RETICLE.ring / 2].map(x => x / PLANET.tex[0]);
  const ringRise = [RETICLE.y + RETICLE.ring / 2, RETICLE.y - RETICLE.ring / 2].map(y => 1 - y / PLANET.tex[1]);
  const ringGeometry = Object.fromEntries([['planet', RETICLE.x], ['both', PLANET.tex[0] * SPLIT / 2]].map(([mode, x]) => [mode, span(-half, half, 0.0035, low, high, ringSpan(x), ringRise)]));
  const ringMesh = new THREE.Mesh(ringGeometry.planet, new THREE.MeshBasicMaterial({ map: ringTexture, transparent: true, toneMapped: false, depthWrite: false, side: THREE.DoubleSide }));
  ringMesh.renderOrder = 1; // Over the HUD.
  body.add(hudMesh, ringMesh);
  {
    strip(-half, half, 'TRACK');
    const bar = mount(-half, half, 0.5, 0.5);
    softKey(bar, -0.07, '◀', { key: 'step', direction: -1 });
    softKey(bar, 0, 'FLY', { key: 'focus' });
    softKey(bar, 0.07, '▶', { key: 'step', direction: 1 });
    softKey(bar, 0.16, 'BOARD', { key: 'board' });
    const material = lamp(bar, 0.33, wideLegend('CAM', '#ffffff', '#06080c'), LAMP.green);
    buttons.push({ material, colour: new THREE.Color(LAMP.green), mode: 'steady', phase: 0 });
  }
  const tracker = new THREE.PerspectiveCamera(32, PLANET.w / PLANET.h, 0.01, 200);
  const trackerAim = new THREE.Vector3();

  // Launch control: a reclined panel in front of the console with the launch screen, a REPO knob,
  // a PROMPT knob and a lit LAUNCH button in a hatched surround. Knobs and button are clickable.
  const PANEL = { w: 0.72, h: 0.3, px: [1152, 480] };
  const launchUnit = new THREE.Group();
  // It lies back at 70 degrees on two brackets above the fascia. Its far edge stays under the
  // sightline to the planet screen's strip, and its whole back clears the carbon dash top.
  const RECLINE = deg(70);
  const FAR = { r: 0.99, y: 0.9 };
  launchUnit.position.copy(at(0, FAR.r - PANEL.h / 2 * Math.sin(RECLINE), FAR.y - PANEL.h / 2 * Math.cos(RECLINE)));
  launchUnit.rotateX(-RECLINE);
  for (const x of [-0.25, 0.25]) box(0.05, 0.1, 0.05, x, 0.82, -0.93, frame);
  body.add(launchUnit);
  const onPanel = (cx, cy, z = 0) => new THREE.Vector3((cx / PANEL.px[0] - 0.5) * PANEL.w, (0.5 - cy / PANEL.px[1]) * PANEL.h, z);
  const panelBack = new THREE.Mesh(new THREE.BoxGeometry(PANEL.w + 0.02, PANEL.h + 0.02, 0.03), frame);
  panelBack.position.z = -0.016;
  const panelFace = new THREE.Mesh(new THREE.PlaneGeometry(PANEL.w, PANEL.h), new THREE.MeshStandardMaterial({ roughness: 0.75, metalness: 0.25, map: canvasTexture(...PANEL.px, (g, W, H) => {
    const base = g.createLinearGradient(0, 0, 0, H);
    base.addColorStop(0, '#2c333f'); base.addColorStop(1, '#232934');
    g.fillStyle = base; g.fillRect(0, 0, W, H);
    for (const x of [16, W - 16]) for (const y of [16, H - 16]) {
      g.fillStyle = '#1a1f28'; g.beginPath(); g.arc(x, y, 9, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#4a5363'; g.beginPath(); g.arc(x, y, 7, 0, Math.PI * 2); g.fill();
    }
    g.font = `bold 26px ${FONT}`; g.fillStyle = CLAUDE; g.fillText('✻', 40, 62);
    g.fillStyle = stencil; g.fillText('LAUNCH CONTROL', 76, 62);
    g.strokeStyle = stencil; g.lineWidth = 3; g.strokeRect(26, 86, 652, 340);
    g.strokeRect(706, 86, 160, 340);
    g.font = `bold 18px ${FONT}`; g.textAlign = 'center';
    g.fillText('REPO', 786, 228); g.fillText('PROMPT', 786, 410);
    // Hatched surround for the launch button.
    const bx = 1000, by = 248;
    g.save(); g.beginPath(); g.rect(bx - 82, by - 82, 164, 164); g.rect(bx - 66, by - 66, 132, 132); g.clip('evenodd');
    for (let i = -200; i < 200; i += 22) { g.fillStyle = (i / 22) % 2 ? '#e8c547' : '#1a1f28'; g.beginPath(); g.moveTo(bx + i, by - 82); g.lineTo(bx + i + 22, by - 82); g.lineTo(bx + i - 142, by + 82); g.lineTo(bx + i - 164, by + 82); g.fill(); }
    g.restore();
    g.fillStyle = stencil; g.fillText('LAUNCH', bx, by + 112);
    g.textAlign = 'left';
  }, { detail: 2 }) }));
  launchUnit.add(panelBack, panelFace);
  const launchCanvas = screenCanvas(LAUNCH.tex);
  const launchGlass = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.2), new THREE.MeshBasicMaterial({ map: launchCanvas.texture, toneMapped: false }));
  launchGlass.position.copy(onPanel(352, 256, 0.004)); // Far enough off the face to avoid depth fighting.
  launchGlass.userData.action = { type: 'launch' };
  const launchSpill = glowSpill(0x79bfff);
  launchSpill.position.copy(onPanel(352, 470, 0.1));
  launchUnit.add(launchGlass, launchSpill);
  const launch = { glass: launchGlass, ...launchCanvas, spill: launchSpill };
  const launchKnobs = {};
  for (const [name, cy] of [['repo', 152], ['prompt', 336]]) {
    const knob = new THREE.Group();
    knob.position.copy(onPanel(786, cy, 0.009));
    const cap = new THREE.Mesh(knobGeometry, bezel);
    cap.rotation.x = Math.PI / 2;
    cap.scale.setScalar(1.3);
    cap.userData.action = { type: 'key', key: name };
    const pointer = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.022, 0.003), white);
    pointer.position.set(0, 0.011, 0.013);
    knob.add(cap, pointer);
    keys.push(cap);
    launchUnit.add(knob);
    launchKnobs[name] = knob;
  }
  const launchButtonBox = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.075, 0.016), frame);
  launchButtonBox.position.copy(onPanel(1000, 248, 0.008));
  const launchButtonMaterial = new THREE.MeshBasicMaterial({ map: legendTexture('LAUNCH', ''), color: CLAUDE, toneMapped: false });
  const launchButton = new THREE.Mesh(new THREE.PlaneGeometry(0.066, 0.066), launchButtonMaterial);
  launchButton.position.copy(onPanel(1000, 248, 0.0165));
  launchButton.userData.action = { type: 'key', key: 'launch' };
  keys.push(launchButton);
  launchUnit.add(launchButtonBox, launchButton);
  const launchState = { flash: 0, notice: null };

  const fill = new THREE.PointLight(0xc4d8ff, 1.6, 0.42, 1);
  fill.position.set(0, 2.1 * S, 0.3 * S);
  const glow = new THREE.PointLight(CLAUDE, 0.18, 0.16, 1);
  glow.position.set(0, 0.6 * S, -0.7 * S);
  room.add(fill, glow);

  // Place the module just off the station on the side that faces the system, the canopy aimed at
  // the core. The room tips so the core sits above the horizon, in the canopy.
  const stationAt = new THREE.Vector3();
  function place() {
    station.getWorldPosition(stationAt);
    const toCentre = centre.clone().sub(stationAt).normalize();
    room.position.copy(stationAt).addScaledVector(toCentre, 1.6);
    room.lookAt(room.position.clone().multiplyScalar(2).sub(centre));
    room.rotateX(-CORE_ELEVATION);
    room.updateMatrixWorld(true);
  }

  // Free look from the seat: yaw and pitch in the room's own frame, eased.
  const look = { yaw: 0, pitch: REST_PITCH, yawTo: 0, pitchTo: REST_PITCH, zoom: 1, zoomTo: 1 };
  const eyeWorld = new THREE.Vector3();
  const lookAt = new THREE.Vector3();
  const roomUp = new THREE.Vector3();
  function pose(delta) {
    const k = 1 - Math.exp(-delta * 8);
    look.yaw += (look.yawTo - look.yaw) * k;
    look.pitch += (look.pitchTo - look.pitch) * k;
    if (look.zoom !== look.zoomTo) {
      look.zoom += (look.zoomTo - look.zoom) * k;
      if (Math.abs(look.zoomTo - look.zoom) < 0.002) look.zoom = look.zoomTo;
      camera.fov = fovAt(look.zoom);
      camera.updateProjectionMatrix();
    }
    eyeWorld.copy(EYE).multiplyScalar(S);
    room.localToWorld(eyeWorld);
    lookAt.set(Math.sin(look.yaw) * Math.cos(look.pitch), Math.sin(look.pitch), -Math.cos(look.yaw) * Math.cos(look.pitch)).add(EYE).multiplyScalar(S);
    room.localToWorld(lookAt);
    roomUp.set(0, 1, 0).applyQuaternion(room.quaternion);
    camera.position.copy(eyeWorld);
    camera.up.copy(roomUp);
    camera.lookAt(lookAt);
  }
  function lookBy(yaw, pitch) {
    look.yawTo = THREE.MathUtils.clamp(look.yawTo + yaw, -1.35, 1.35);
    look.pitchTo = THREE.MathUtils.clamp(look.pitchTo + pitch, -0.85, 1.4);
  }
  const drag = (dx, dy) => lookBy(-dx * 0.004 / look.zoom, dy * 0.003 / look.zoom);
  // Zoom narrows the view, so the room is drawn larger and not only enlarged. The view turns with it
  // to keep the point under the pointer in place.
  const slope = zoom => Math.tan(deg(FOV / 2)) / zoom;
  const fovAt = zoom => THREE.MathUtils.radToDeg(2 * Math.atan(slope(zoom)));
  function zoomBy(factor, pointer) {
    const before = slope(look.zoomTo) / camera.zoom;
    look.zoomTo = THREE.MathUtils.clamp(look.zoomTo * factor, 1, MAX_ZOOM);
    const after = slope(look.zoomTo) / camera.zoom;
    if (after === before) return;
    settle = DETAIL_WAIT;
    if (!pointer) return;
    const shift = at => Math.atan(at * before) - Math.atan(at * after);
    lookBy(shift(pointer.x * camera.aspect) / Math.max(0.3, Math.cos(look.pitchTo)), shift(pointer.y));
  }
  // Screen detail follows the zoom: as many canvas pixels as the window shows, up to three for each
  // drawing unit. It changes once the zoom stops, because each larger upload stalls WebKit.
  const DETAIL_WAIT = 0.15;
  const DETAILS = { zoom: [1, 3], always: [2, 3], standard: [1, 1] };
  let detailRange = DETAILS.zoom;
  let settle = 0;
  function fitDetail(delta, renderer) {
    if (settle > 0 && (settle -= delta) > 0) return;
    const [least, most] = detailRange;
    const shown = renderer.domElement.height * camera.zoom / (2 * slope(look.zoomTo)) / CONSOLE.r; // Pixels a metre.
    const needed = look.zoomTo > 1.1 ? Math.ceil(shown / (PLANET.tex[0] / PLANET.w) - 0.1) : 1;
    detail = THREE.MathUtils.clamp(needed, least, most);
  }

  // Status screens: Claude Code CLI type on a lit dark-blue panel, with faint scanlines.
  function drawScreen(screen, time) {
    const { ctx, session, live } = screen;
    live.mode = null;
    const [W, H] = STATUS.tex;
    sharpen(screen, W, H);
    const background = ctx.createLinearGradient(0, 0, 0, H);
    background.addColorStop(0, '#18212f'); background.addColorStop(1, '#111824');
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, W, H);
    if (!session) {
      ctx.fillStyle = INK.faint;
      ctx.font = `24px ${FONT}`;
      ctx.fillText('✻ standing by', 40, H / 2);
    } else if (!screen.full && screen.group.length > 1) {
      drawShared(ctx, screen, W, H);
    } else if (screen.full) {
      // LOG: the stored transcript a page at a time, newest page first. Each LOG press shows the
      // page before; after the oldest page it goes back to the normal view.
      const { lines, page } = screen.full;
      const pages = Math.max(1, Math.ceil(lines.length / LOG_ROWS));
      ctx.fillStyle = STATE[session.state].colour;
      ctx.fillRect(0, 0, W, 10);
      ctx.font = `bold 19px ${FONT}`;
      ctx.fillText(`LOG ${page + 1}/${pages}`, 28, 44);
      ctx.fillStyle = INK.dim;
      ctx.font = `17px ${FONT}`;
      ctx.fillText(clip(ctx, `${session.title} · ${session.branch ?? session.repo}`, W - 200), 150, 44);
      ctx.strokeStyle = INK.rule;
      ctx.beginPath(); ctx.moveTo(28, 58); ctx.lineTo(W - 28, 58); ctx.stroke();
      ctx.font = `18px ${FONT}`;
      let y = 92;
      const end = lines.length - page * LOG_ROWS;
      const shown = lines.length ? lines.slice(Math.max(0, end - LOG_ROWS), end) : [{ kind: 'result', text: 'No transcript lines (Transcript detail is off).' }];
      for (const line of shown) { drawLine(ctx, line, y, W); y += 28; }
    } else {
      const state = STATE[session.state];
      // The state band. While a session waits it pulses, so the live strip has it instead.
      if (session.state === 'waiting') { live.mode = 'waiting'; live.moveTo(0); } else drawState(ctx, state, W);
      ctx.font = `bold 24px ${FONT}`;
      ctx.fillStyle = CLAUDE;
      ctx.fillText('✻', 28, 54);
      ctx.fillStyle = INK.text;
      ctx.fillText(clip(ctx, session.title, W - 330), 62, 54);
      ctx.font = `17px ${FONT}`;
      ctx.fillStyle = INK.dim;
      ctx.fillText(clip(ctx, whereText(session), W - 56), 28, 86);
      ctx.strokeStyle = INK.rule;
      ctx.beginPath(); ctx.moveTo(28, 102); ctx.lineTo(W - 28, 102); ctx.stroke();
      // Transcript: the last lines that fit, newest at the bottom.
      const lineHeight = 28;
      const spare = session.state === 'working' ? 2 : 0;
      const rows = Math.floor((H - 132) / lineHeight) - spare;
      let y = 138;
      ctx.font = `18px ${FONT}`;
      for (const line of screen.log.slice(-rows)) { drawLine(ctx, line, y, W); y += lineHeight; }
      if (session.state === 'working') {
        live.mode = 'working';
        live.moveTo(y + 8 - 40); // The spinner's baseline is 40 pixels down the strip.
      }
    }
    // Screens whose session is on the tracked planet get an accent frame.
    if (session?.taskId && session.taskId === targetId && (screen.full || screen.group.length === 1)) {
      ctx.strokeStyle = CLAUDE;
      ctx.lineWidth = 14;
      ctx.strokeRect(7, 7, W - 14, H - 14);
    }
    // A session picked on the board goes to the screen you select next.
    if (picked) {
      ctx.fillStyle = CLAUDE;
      ctx.fillRect(0, H - 52, W, 52);
      ctx.fillStyle = '#10151f';
      ctx.font = `bold 22px ${FONT}`;
      ctx.fillText(session?.id === picked && screen.group.length === 1 ? 'Keep it here' : 'Show it here', 28, H - 18);
    }
    scanlines(ctx, W, H);
    screen.texture.needsUpdate = true;
    live.mesh.visible = Boolean(live.mode);
    if (live.mode) drawLive(screen, time);
  }
  // A band in the state's colour along the top, and its name: the screen's state from across the room.
  function drawState(ctx, state, W) {
    ctx.fillStyle = state.colour;
    ctx.fillRect(0, 0, W, 10);
    ctx.beginPath(); ctx.arc(W - 36, 46, 10, 0, Math.PI * 2); ctx.fill();
    ctx.font = `bold 19px ${FONT}`;
    ctx.textAlign = 'right';
    ctx.fillText(state.label, W - 56, 53);
    ctx.textAlign = 'left';
  }
  // The waiting light pulses through the strip's opacity (see update), so it needs no redraw.
  function drawLive({ live, session }, time) {
    const { ctx } = live;
    const [W, H] = STATUS.tex;
    sharpen(live, W, LIVE.h);
    ctx.clearRect(0, 0, W, LIVE.h);
    if (live.mode === 'waiting') {
      drawState(ctx, STATE.waiting, W);
      // The accent frame of a tracked session covers the band.
      if (session.taskId && session.taskId === targetId) ctx.clearRect(0, 0, W, 14);
    } else {
      const glyph = SPINNER[Math.floor(time * 8) % SPINNER.length];
      const verb = VERBS[(hash(session.id) + Math.floor(time / 6)) % VERBS.length];
      ctx.font = `18px ${FONT}`;
      ctx.fillStyle = CLAUDE;
      ctx.fillText(`${glyph} ${verb}…`, 28, 40);
      ctx.fillStyle = INK.faint;
      ctx.fillText(`(${Math.floor(time % 60 + 4)}s · esc to interrupt)`, 28 + ctx.measureText(`${glyph} ${verb}… `).width, 40);
    }
    // The screen's scanlines, only over what is drawn here.
    ctx.globalCompositeOperation = 'source-atop';
    ctx.translate(0, -live.y);
    scanlines(ctx, W, H);
    ctx.translate(0, live.y);
    ctx.globalCompositeOperation = 'source-over';
    live.texture.needsUpdate = true;
  }
  // Finished sessions on one screen: a tile each, with its last line. The soft keys act on the chosen
  // tile, which has a lighter background.
  const tileHeight = count => (STATUS.tex[1] - 10) / count;
  function drawShared(ctx, screen, W, H) {
    ctx.fillStyle = STATE.done.colour;
    ctx.fillRect(0, 0, W, 10);
    const height = tileHeight(screen.group.length);
    screen.group.forEach((session, i) => {
      const top = 10 + i * height, y = top + height / 2;
      if (session.id === screen.session.id) { ctx.fillStyle = '#283650'; ctx.fillRect(0, top, W, height); }
      if (i) { ctx.fillStyle = INK.rule; ctx.fillRect(0, top, W, 2); }
      ctx.fillStyle = STATE.done.colour;
      ctx.beginPath(); ctx.arc(38, y - 33, 8, 0, Math.PI * 2); ctx.fill();
      ctx.font = `18px ${FONT}`;
      ctx.fillText(clip(ctx, session.last ?? '', W - 90), 62, y + 38);
      ctx.fillStyle = INK.dim;
      ctx.fillText(clip(ctx, whereText(session), W - 90), 62, y + 6);
      ctx.font = `bold 22px ${FONT}`;
      ctx.fillStyle = INK.text;
      ctx.fillText(clip(ctx, session.title, W - 90), 62, y - 25);
      if (session.taskId && session.taskId === targetId) { ctx.fillStyle = CLAUDE; ctx.fillRect(0, top, 10, height); }
    });
  }
  const overlays = new Map(); // Scanlines and vignette, drawn once for each screen size.
  function scanlines(ctx, W, H) {
    const size = `${W}x${H}`;
    if (!overlays.has(size)) {
      const canvas = Object.assign(document.createElement('canvas'), { width: W, height: H });
      const g = canvas.getContext('2d');
      g.fillStyle = 'rgba(0,0,0,0.07)';
      for (let line = 0; line < H; line += 3) g.fillRect(0, line, W, 1);
      const vignette = g.createRadialGradient(W / 2, H / 2, H * 0.45, W / 2, H / 2, H);
      vignette.addColorStop(0, 'rgba(0,0,0,0)');
      vignette.addColorStop(1, 'rgba(0,0,0,0.28)');
      g.fillStyle = vignette;
      g.fillRect(0, 0, W, H);
      overlays.set(size, canvas);
    }
    ctx.drawImage(overlays.get(size), 0, 0);
  }
  function drawLine(ctx, line, y, W) {
    const max = W - 70;
    if (line.kind === 'prompt') {
      ctx.fillStyle = INK.prompt;
      ctx.fillRect(22, y - 20, W - 44, 28);
      ctx.fillStyle = INK.dim;
      ctx.fillText(clip(ctx, `> ${line.text}`, max), 32, y);
    } else if (line.kind === 'tool' || line.kind === 'sub') {
      ctx.fillStyle = INK.text;
      ctx.fillText('⏺', 28, y);
      const paren = line.text.indexOf('(');
      const name = paren > 0 ? line.text.slice(0, paren) : line.text;
      ctx.font = `bold 18px ${FONT}`;
      ctx.fillText(name, 54, y);
      const nameWidth = ctx.measureText(name).width;
      ctx.font = `18px ${FONT}`;
      ctx.fillStyle = INK.dim;
      if (paren > 0) ctx.fillText(clip(ctx, line.text.slice(paren), max - nameWidth - 30), 54 + nameWidth, y);
    } else if (line.kind === 'result') {
      ctx.fillStyle = INK.faint;
      ctx.fillText(clip(ctx, `  ⎿  ${line.text}`, max), 28, y);
    } else if (line.kind === 'ask') {
      ctx.fillStyle = STATE.waiting.colour;
      ctx.fillText(clip(ctx, line.text, max), 28, y);
    } else if (line.kind === 'choice') {
      ctx.fillStyle = INK.text;
      ctx.fillText(clip(ctx, line.text, max), 28, y);
    } else if (line.kind === 'done') {
      ctx.fillStyle = STATE.done.colour;
      ctx.fillText('⏺', 28, y);
      ctx.fillText(clip(ctx, line.text, max - 30), 54, y);
    } else if (line.kind === 'error') {
      ctx.fillStyle = STATE.failed.colour;
      ctx.fillText(clip(ctx, `  ⎿  ${line.text}`, max), 28, y);
    }
  }

  async function pageLog(screen) {
    const id = screen.session?.id;
    if (!id) return;
    if (!screen.full) {
      const lines = (await transcript?.(id)) ?? screen.log;
      if (screen.session?.id === id) screen.full = { lines, page: 0 };
    } else if ((screen.full.page + 1) * LOG_ROWS < screen.full.lines.length) screen.full.page += 1;
    else screen.full = false;
  }

  // The tracked planet: chosen with the arrows on the planet screen, shared with the launch terminal.
  let sessions = [];
  let taskName = () => null;
  let targetId = null;
  // The centre screen and the status screens' choices. Pins last until you quit Orbit,
  // the BOARD key's choice until you leave the room.
  let centreChoice = 'auto';
  let share = true;
  let override = null; // The BOARD key's choice, over the setting.
  let picked = null; // A session selected on the board, waiting for a screen.
  let page = 0;
  let pins = screens.map(() => null);
  const mode = () => override ?? centreMode(centreChoice, sessions.length, SLOTS);
  const list = () => targets();
  const current = () => list().find(target => target.id === targetId) ?? null;
  function chooseDefault() {
    const ids = list().map(target => target.id);
    if (ids.includes(targetId)) return;
    const waiting = sessions.find(session => session.state === 'waiting' && ids.includes(session.taskId));
    const any = sessions.find(session => ids.includes(session.taskId));
    targetId = waiting?.taskId ?? any?.taskId ?? ids[0] ?? null;
  }
  function step(direction) {
    const all = list();
    if (!all.length) return;
    const index = all.findIndex(target => target.id === targetId);
    targetId = all[(index + direction + all.length) % all.length].id;
  }

  function drawHud() {
    const { ctx } = hud;
    const [W, H] = PLANET.tex;
    const now = mode();
    sharpen(hud, W, H);
    ctx.clearRect(0, 0, W, H);
    if (now !== 'board') drawTracking(ctx, now === 'both' ? Math.round(W * SPLIT) : W, H);
    if (now !== 'planet') drawBoard(ctx, boardBox(now), W, H);
    ctx.fillStyle = 'rgba(0,0,0,0.06)';
    for (let line = 0; line < H; line += 3) ctx.fillRect(0, line, W, 1);
    hud.texture.needsUpdate = true;
  }
  // The planet's part of the HUD: the full screen, or a narrow part with the board beside it.
  function drawTracking(ctx, W, H) {
    const narrow = W < PLANET.tex[0];
    const all = list();
    const target = current();
    // Top bar: the CLI mark, what is tracked, and its place in the list.
    ctx.fillStyle = 'rgba(10,15,24,0.72)';
    ctx.fillRect(0, 0, W, 70);
    ctx.font = `bold ${narrow ? 20 : 26}px ${FONT}`;
    ctx.fillStyle = CLAUDE;
    ctx.fillText('✻', narrow ? 16 : 26, 45);
    let offset = narrow ? 42 : 62;
    if (!narrow) {
      ctx.fillStyle = INK.faint;
      ctx.fillText('TRACKING', offset, 45);
      offset += ctx.measureText('TRACKING  ').width;
    }
    ctx.fillStyle = INK.text;
    ctx.fillText(clip(ctx, target?.title ?? 'No planets in the system', W - offset - (narrow ? 84 : 120)), offset, 45);
    ctx.textAlign = 'right';
    ctx.fillStyle = INK.faint;
    if (target) ctx.fillText(`${all.findIndex(item => item.id === target.id) + 1}/${all.length}`, W - (narrow ? 14 : 26), 45);
    ctx.textAlign = 'left';
    // Reticle: corner brackets. The ring of ticks inside them is its own mesh.
    ctx.strokeStyle = RETICLE.colour;
    ctx.lineWidth = 3;
    const cx = W / 2, cy = RETICLE.y, r = 150;
    for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      ctx.beginPath();
      ctx.moveTo(cx + sx * r, cy + sy * (r - 40)); ctx.lineTo(cx + sx * r, cy + sy * r); ctx.lineTo(cx + sx * (r - 40), cy + sy * r);
      ctx.stroke();
    }
    // Arrows to step through the planets. The narrow view leaves them to the keys on the strip.
    if (all.length > 1 && !narrow) for (const [x, glyph] of [[60, '◀'], [W - 60, '▶']]) {
      ctx.fillStyle = 'rgba(10,15,24,0.6)';
      ctx.beginPath(); ctx.arc(x, cy, 38, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = INK.text;
      ctx.font = `30px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.fillText(glyph, x, cy + 11);
      ctx.textAlign = 'left';
    }
    // Bottom bar: the sessions on this planet, by state.
    ctx.fillStyle = 'rgba(10,15,24,0.72)';
    ctx.fillRect(0, H - 62, W, 62);
    ctx.font = `${narrow ? 17 : 21}px ${FONT}`;
    const here = target ? sessions.filter(session => session.taskId === target.id) : [];
    let x = narrow ? 16 : 26;
    if (!here.length) { ctx.fillStyle = INK.faint; ctx.fillText(!target ? '' : narrow ? 'No agents here' : 'No agents here · launch one below', x, H - 24); }
    for (const state of Object.keys(STATE)) {
      const n = here.filter(session => session.state === state).length;
      if (!n) continue;
      ctx.fillStyle = STATE[state].colour;
      if (!narrow) { ctx.beginPath(); ctx.arc(x + 8, H - 31, 8, 0, Math.PI * 2); ctx.fill(); x += 24; }
      const text = `${n} ${narrow ? stateLegend[state] : STATE[state].label.toLowerCase()}`;
      ctx.fillText(text, x, H - 24);
      x += ctx.measureText(text).width + (narrow ? 18 : 30);
    }
    if (target && !narrow) { ctx.textAlign = 'right'; ctx.fillStyle = INK.faint; ctx.fillText('click to fly there', W - 44, H - 24); ctx.textAlign = 'left'; }
  }

  // The session board: every session in one list, the most urgent first. Select a row, then the
  // screen that should show it.
  function boardBox(now) {
    const [W, H] = PLANET.tex;
    const left = now === 'both' ? Math.round(W * SPLIT) : 0;
    return { left, ...boardLayout({ x: left + BOARD.margin, width: W - left - BOARD.margin * 2, top: BOARD.top, height: H - BOARD.top - BOARD.footer, count: sessions.length, page, wide: now === 'board' }) };
  }
  const slotOf = id => screens.findIndex(screen => screen.group.some(session => session.id === id));
  function drawBoard(ctx, box, W, H) {
    const { left } = box;
    const narrow = left > 0;
    const background = ctx.createLinearGradient(0, 0, 0, H);
    background.addColorStop(0, '#18212f'); background.addColorStop(1, '#111824');
    ctx.fillStyle = background;
    ctx.fillRect(left, 0, W - left, H);
    if (narrow) { ctx.fillStyle = INK.rule; ctx.fillRect(left, 0, 2, H); }
    ctx.font = `bold ${narrow ? 21 : 26}px ${FONT}`;
    ctx.fillStyle = INK.text;
    ctx.fillText(`${sessions.length} ${sessions.length === 1 ? 'SESSION' : 'SESSIONS'}`, left + 26, 45);
    ctx.font = `${narrow ? 16 : 20}px ${FONT}`;
    ctx.textAlign = 'right';
    let right = W - 26;
    for (const state of ['done', 'working', 'failed', 'waiting']) {
      const n = sessions.filter(session => session.state === state).length;
      if (!n) continue;
      const text = `${n} ${state}`;
      ctx.fillStyle = STATE[state].colour;
      ctx.fillText(text, right, 44);
      right -= ctx.measureText(text).width + 18;
    }
    ctx.textAlign = 'left';
    ctx.fillStyle = INK.rule;
    ctx.fillRect(left + 26, 62, W - left - 52, 1);

    const size = Math.min(23, Math.round(box.row * 0.6));
    const detailed = !narrow && box.columns === 1;
    sessions.slice(box.first, box.first + box.per).forEach((session, i) => {
      const { x, y } = box.place(i);
      const base = y + box.row / 2 + size * 0.36, end = x + box.columnWidth - (box.columns > 1 ? 24 : 10);
      const slot = slotOf(session.id);
      if (session.id === picked) { ctx.fillStyle = 'rgba(217,119,87,0.32)'; ctx.fillRect(x, y + 1, box.columnWidth, box.row - 2); }
      ctx.font = `bold ${size - 4}px ${FONT}`;
      ctx.fillStyle = STATE[session.state].colour;
      ctx.fillText(stateLegend[session.state], x + 10, base);
      ctx.textAlign = 'right';
      if (slot >= 0) { ctx.fillStyle = pins[slot] === session.id ? CLAUDE : INK.faint; ctx.fillText(`MFD ${slot + 1}`, end, base); }
      ctx.font = `${size - 3}px ${FONT}`;
      ctx.fillStyle = INK.dim;
      if (detailed) ctx.fillText(elapsedText(session.started), end - 90, base);
      ctx.textAlign = 'left';
      const start = x + 70, middle = x + box.columnWidth * 0.54;
      if (detailed) ctx.fillText(clip(ctx, `${session.taskLabel ?? taskName(session.taskId) ?? 'No task'} · ${session.repo}`, end - 170 - middle), middle, base);
      ctx.font = `${session.state === 'waiting' ? 'bold ' : ''}${size}px ${FONT}`;
      ctx.fillStyle = INK.text;
      ctx.fillText(clip(ctx, session.title, (detailed ? middle - 20 : end - 76) - start), start, base);
    });

    ctx.font = `18px ${FONT}`;
    ctx.textAlign = 'right';
    ctx.fillStyle = INK.text;
    const pages = box.pages > 1 ? `${box.page + 1}/${box.pages} ▶` : '';
    ctx.fillText(pages, W - 26, H - 16);
    ctx.textAlign = 'left';
    const chosen = sessions.find(session => session.id === picked);
    ctx.fillStyle = chosen ? CLAUDE : INK.faint;
    const hint = chosen ? 'Now select the screen to show it on' : sessions.length ? 'Select a session to put it on a screen' : 'No sessions yet';
    ctx.fillText(clip(ctx, hint, W - left - 60 - (pages ? 90 : 0)), left + 26, H - 16);
  }

  // The line under the button: what the next press does, or how the last launch went.
  function launchFooter(state) {
    const last = state.last;
    const notice = launchState.notice && performance.now() - launchState.notice.at < 8000 ? launchState.notice.text : null;
    const ago = last ? Math.round((performance.now() - last.at) / 1000) : 0;
    if (state.armed) return { text: state.command };
    if (notice) return { text: notice, failed: true };
    if (last && !last.ok && ago < 30) return { text: `✗ ${last.error}`, failed: true };
    if (last?.ok && last.notice && ago < 30) return { text: `! ${last.notice}` };
    if (last?.ok && ago < 120) return { text: `✓ Launched “${last.title}” · ${ago}s ago${last.tracked === false ? ' · not tracked' : last.method === 'terminal' ? ' · press Enter in the terminal' : ''}` };
    return { text: state.note || 'Select this screen to open the launch console.' };
  }
  function drawLaunch(time) {
    const { ctx } = launch;
    const [W, H] = LAUNCH.tex;
    sharpen(launch, W, H);
    const background = ctx.createLinearGradient(0, 0, 0, H);
    background.addColorStop(0, '#1a2332'); background.addColorStop(1, '#121a26');
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, W, H);
    const target = current();
    ctx.font = `bold 28px ${FONT}`;
    ctx.fillStyle = CLAUDE;
    ctx.fillText('✻', 30, 50);
    ctx.fillStyle = INK.text;
    ctx.fillText('Launch an agent', 68, 50);
    ctx.font = `18px ${FONT}`;
    ctx.textAlign = 'right';
    ctx.fillStyle = INK.faint;
    const state = launcher.panel(targetId);
    ctx.fillText(state.demo ? 'demo' : state.method, W - 30, 48);
    ctx.textAlign = 'left';
    ctx.strokeStyle = INK.rule;
    ctx.beginPath(); ctx.moveTo(30, 72); ctx.lineTo(W - 30, 72); ctx.stroke();
    const repo = state.repo ? `${state.repo.name}${state.repo.trusted ? '' : ' · not trusted'}  ↻` : 'No repository';
    const prompt = `> ${state.prompt || '…'}${state.templates > 1 ? '  ↻' : ''}${Math.floor(time * 2) % 2 ? '▌' : ' '}`;
    const rows = [['planet', target ? `◆ ${target.title}` : 'Choose a planet above'], ['repo', repo], ['prompt', prompt]];
    ctx.font = `22px ${FONT}`;
    rows.forEach(([label, value], i) => {
      const y = 118 + i * 46;
      ctx.fillStyle = INK.faint;
      ctx.fillText(label, 30, y);
      ctx.fillStyle = i === 2 ? INK.text : INK.dim;
      ctx.fillText(clip(ctx, value, W - 180), 150, y);
    });
    // The button: an outlined key. Armed, it blinks and asks for the second press.
    const blink = state.armed && Math.floor(time * 4) % 2 === 0;
    const lit = launchState.flash > 0 || blink;
    ctx.globalAlpha = state.ready || state.busy ? 1 : 0.4;
    ctx.fillStyle = lit ? CLAUDE : 'rgba(217,119,87,0.16)';
    ctx.strokeStyle = CLAUDE;
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.roundRect(30, 262, W - 60, 64, 12); ctx.fill(); ctx.stroke();
    ctx.fillStyle = lit ? '#1a1310' : CLAUDE;
    ctx.font = `bold 26px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText(state.busy ? 'STARTING…' : state.armed ? 'PRESS AGAIN TO LAUNCH' : '⏎  LAUNCH', W / 2, 303);
    ctx.textAlign = 'left';
    ctx.globalAlpha = 1;
    ctx.font = `18px ${FONT}`;
    ctx.fillStyle = INK.faint;
    const footer = launchFooter(state);
    if (footer.failed) ctx.fillStyle = STATE.failed.colour;
    ctx.fillText(clip(ctx, footer.text, W - 60), 30, 366);
    scanlines(ctx, W, H);
    launch.texture.needsUpdate = true;
  }

  const offScreen = () => sessions.filter(session => slotOf(session.id) < 0).length;
  // The left console's small display: sessions by state, in the CLI's type.
  function drawMini(time) {
    const { ctx } = mini;
    const W = 256, H = 192;
    sharpen(mini, W, H);
    ctx.fillStyle = '#121a26'; ctx.fillRect(0, 0, W, H);
    ctx.font = `bold 20px ${FONT}`;
    ctx.fillStyle = CLAUDE; ctx.fillText('✻', 14, 30);
    ctx.fillStyle = INK.text; ctx.fillText('AGENTS', 40, 30);
    ctx.textAlign = 'right'; ctx.fillStyle = INK.faint; ctx.fillText(String(sessions.length), W - 14, 30); ctx.textAlign = 'left';
    ctx.font = `17px ${FONT}`;
    // Sessions that no screen shows.
    const extra = offScreen();
    if (extra) { ctx.fillStyle = CLAUDE; ctx.fillText(`+${extra}`, 150, 30); }
    Object.keys(STATE).forEach((state, i) => {
      const n = sessions.filter(session => session.state === state).length;
      const y = 64 + i * 32;
      ctx.globalAlpha = n ? (state === 'waiting' ? 0.6 + 0.4 * Math.sin(time * 3) : 1) : 0.35;
      ctx.fillStyle = STATE[state].colour;
      ctx.beginPath(); ctx.arc(22, y - 6, 6, 0, Math.PI * 2); ctx.fill();
      ctx.fillText(STATE[state].label.toLowerCase(), 38, y);
      ctx.textAlign = 'right'; ctx.fillText(String(n), W - 14, y); ctx.textAlign = 'left';
    });
    ctx.globalAlpha = 1;
    scanlines(ctx, W, H);
    mini.texture.needsUpdate = true;
  }

  // Each display has a key made of everything it shows. The display is drawn again only when its key
  // changes: uploading a canvas to the GPU stalls WebKit for about 3 ms, so all of them at once drop
  // frames. `beat` counts the steps of the parts that animate.
  const beat = time => Math.floor(time / REDRAW);
  const contentOf = ({ session, group, log }) => JSON.stringify([session.id, group.map(item => [item.id, item.state, item.title, item.taskName, item.branch, item.repo, item.elapsed, item.demo, item.last]), log]);
  function screenKey(screen) {
    const { session, full } = screen;
    if (!session) return `idle|${picked}`;
    return `${full ? `${full.page}/${full.lines.length}` : ''}|${screen.group.map(item => Boolean(item.taskId) && item.taskId === targetId)}|${picked}|${screen.content}`;
  }
  function hudKey() {
    const all = list();
    const index = all.findIndex(target => target.id === targetId);
    const here = index < 0 ? [] : sessions.filter(session => session.taskId === targetId).map(session => session.state).sort();
    const now = mode();
    const rows = now === 'planet' ? null : sessions.map(session => [session.id, session.state, session.title, session.taskLabel ?? taskName(session.taskId), session.repo, elapsedText(session.started), slotOf(session.id), pins.includes(session.id)]);
    return JSON.stringify([now, now === 'board' ? null : [targetId, all[index]?.title, index, all.length, here], rows, rows && [picked, page]]);
  }
  function launchKey(time) {
    const state = launcher.panel(targetId);
    return JSON.stringify([targetId, current()?.title, state.demo, state.method, state.repo?.name, state.repo?.trusted, state.prompt, state.templates, state.ready, state.busy, state.armed,
      launchState.flash > 0, Math.floor(time * 2) % 2, state.armed && Math.floor(time * 4) % 2, launchFooter(state)]);
  }
  function miniKey(time) {
    const states = sessions.map(session => session.state).sort();
    return `${states}|${offScreen()}|${states.includes('waiting') ? beat(time) : ''}`;
  }
  const displays = [
    ...screens.map(screen => ({ mesh: screen.glass, key: () => screenKey(screen), draw: time => drawScreen(screen, time) })),
    ...screens.map(screen => ({ mesh: screen.live.mesh, key: time => screen.live.mode === 'working' ? beat(time) : 'still', draw: time => { if (screen.live.mode === 'working') drawLive(screen, time); } })),
    { mesh: hudMesh, key: hudKey, draw: drawHud },
    { mesh: launchGlass, key: launchKey, draw: drawLaunch },
    { mesh: miniGlass, key: miniKey, draw: drawMini },
  ].map(display => ({ ...display, drawn: null }));
  function refresh(display, time) {
    const key = `${detail}|${display.key(time)}`;
    if (key === display.drawn) return false;
    display.drawn = key;
    display.draw(time);
    return true;
  }
  const frustum = new THREE.Frustum();
  const viewProjection = new THREE.Matrix4();
  // What the seat sees now, for work that only matters on a screen in view.
  function aimFrustum() {
    camera.updateMatrixWorld();
    frustum.setFromProjectionMatrix(viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
  }
  // Takes turns: one display a frame at 60 fps, more at slower frame limits, so the pace stays the same.
  let turn = 0;
  function refreshDisplays(delta, time) {
    let left = Math.max(1, Math.round(delta * 60));
    for (let i = 0; i < displays.length && left > 0; i++) {
      const display = displays[turn];
      turn = (turn + 1) % displays.length;
      if (frustum.intersectsObject(display.mesh) && refresh(display, time)) left -= 1;
    }
  }

  // Sessions: session-board.js chooses the screens. The board and the side console's display cover
  // the ones that no screen shows.
  function setSessions(next, nameOf) {
    sessions = [...next].sort(byUrgency);
    taskName = nameOf;
    const here = new Set(next.map(session => session.id));
    pins = pins.map(id => here.has(id) ? id : null);
    if (!here.has(picked)) picked = null;
    fillScreens();
  }
  const shownNow = () => screens.map(screen => screen.group.map(session => session.id));
  function fillScreens(shown = shownNow()) {
    const groups = arrange({ sessions, shown, pins, share });
    for (const screen of screens) {
      const before = screen.session?.id;
      screen.group = groups[screen.slot].map(session => ({
        ...session, taskName: session.taskLabel ?? taskName(session.taskId), elapsed: elapsedText(session.started), last: (session.lines ?? demoLog(session)).at(-1)?.text,
      }));
      const session = screen.session = screen.group.find(item => item.id === screen.chosen) ?? screen.group[0] ?? null;
      screen.pinKey.material.map = pinLegends[session && pins[screen.slot] === session.id ? 1 : 0];
      if (session?.id !== before) screen.full = false;
      if (!session) { screen.key = screen.content = ''; continue; }
      if (session.lines) screen.log = session.lines;
      else {
        const key = `${session.id}:${session.state}`;
        if (screen.key !== key) { screen.key = key; screen.log = demoLog(session); }
      }
      screen.content = contentOf(screen);
    }
  }
  // Puts a session on a screen and keeps it there. If it already had a screen of its own, the two
  // screens swap.
  function putOn(slot, id) {
    const shown = shownNow();
    const from = shown.findIndex(ids => ids.length === 1 && ids[0] === id);
    if (from >= 0 && from !== slot) { shown[from] = shown[slot]; pins[from] = pins[slot]; }
    shown[slot] = [id];
    pins[slot] = id;
    fillScreens(shown);
  }
  function setScreens({ centre: choice, finished }) {
    centreChoice = ['planet', 'board', 'both'].includes(choice) ? choice : 'auto';
    share = finished !== 'single';
    fillScreens();
  }

  // The tracking camera swings slowly round the planet on its lit side and eases between targets.
  const aim = new THREE.Vector3();
  const info = { radius: 0.5 };
  const toCore = new THREE.Vector3();
  const wanted = new THREE.Vector3();
  let snap = true;
  // Fits the planet feed and the reticle to what the centre screen shows.
  let fitted = 'planet';
  function fitCentre() {
    const now = mode();
    if (now === fitted) return;
    fitted = now;
    snap = true;
    ringMesh.visible = now !== 'board';
    if (now === 'board') return;
    ringMesh.geometry = ringGeometry[now];
    const { width, height } = feed;
    if (now === 'both') tracker.setViewOffset(width, height, width * (1 - SPLIT) / 2, 0, width, height);
    else tracker.clearViewOffset();
  }
  function track(delta, time) {
    if (!targetId || !anchorOf(targetId, aim, info)) return;
    toCore.copy(centre).sub(aim).setY(0);
    if (toCore.lengthSq() < 1e-6) toCore.set(0, 0, 1);
    toCore.normalize().applyAxisAngle(THREE.Object3D.DEFAULT_UP, 0.6 + Math.sin(time * 0.12) * 0.45);
    wanted.copy(toCore).multiplyScalar(Math.cos(0.35)).setY(Math.sin(0.35)).multiplyScalar((info.radius * 4 + 0.9) * (fitted === 'both' ? 1.35 : 1)).add(aim);
    const k = snap ? 1 : 1 - Math.exp(-delta * 2.5);
    tracker.position.lerp(wanted, k);
    trackerAim.lerp(aim, snap ? 1 : 1 - Math.exp(-delta * 4));
    tracker.lookAt(trackerAim);
    snap = false;
  }

  // Power-on: the whole room starts dark. The ambient strips come up first, the main lights catch
  // with one flicker, then the switches and screens strike outwards from the planet screen.
  const POWER = { wait: 0.09, strips: 0.16, mains: 0.1, screens: 0.3, gap: 0.07, rise: 0.18, dark: 0.035 };
  // The main lights, as [seconds after they start, level].
  const CATCH = [[0, 0], [0.05, 0.5], [0.1, 0.16], [0.28, 1.12], [0.42, 1]];
  const circuits = [
    { panel: planetScreen, order: 0 }, { panel: launch, order: 1 },
    ...screens.map((screen, slot) => ({ panel: screen, order: Math.abs(STATUS.order[slot]) })),
  ];
  const fillFull = fill.intensity, glowFull = glow.intensity;
  const stripColour = new THREE.Color(CLAUDE);
  // Sunlight from the scene also reaches the shell, so the dark comes from the surfaces themselves.
  // Parts that set their own colour elsewhere (strips, lamps, screens) are left out.
  const ownColour = new Set([led, ledSoft, launchButtonMaterial, ...buttons.map(button => button.material), ...screens.map(screen => screen.lampMaterial), ...circuits.map(({ panel }) => panel.glass.material)]);
  const surfaces = new Map();
  body.traverse(object => {
    const material = object.isMesh ? object.material : null;
    if (material && !material.transparent && !ownColour.has(material)) surfaces.set(material, material.color.clone());
  });
  let power = Infinity; // Seconds since power-on.
  let mains = 1; // The main lights' level; the lamps follow it.
  const ramp = (from, length) => THREE.MathUtils.clamp((power - from) / length, 0, 1);
  function catchLevel(t) {
    if (t <= 0) return 0;
    const next = CATCH.findIndex(([time]) => time > t);
    if (next < 0) return 1;
    const [t0, a] = CATCH[next - 1], [t1, b] = CATCH[next];
    return THREE.MathUtils.lerp(a, b, (t - t0) / (t1 - t0));
  }
  function energise() {
    const strips = ramp(0, POWER.strips);
    mains = catchLevel(power - POWER.mains);
    led.color.copy(stripColour).multiplyScalar(strips);
    ledSoft.color.copy(led.color);
    glow.intensity = glowFull * strips;
    fill.intensity = fillFull * mains;
    const lit = POWER.dark + (1 - POWER.dark) * mains;
    for (const [material, colour] of surfaces) material.color.copy(colour).multiplyScalar(lit);
    for (const { panel, order } of circuits) {
      const t = ramp(POWER.screens + order * POWER.gap, POWER.rise);
      // A little over-bright before it settles.
      panel.glass.material.color.setScalar(t < 1 ? t * (1 + 1.2 * (1 - t)) : 1);
      panel.live?.mesh.material.color.copy(panel.glass.material.color);
      panel.spill.material.opacity *= t;
      if (panel === planetScreen) hudMesh.material.opacity = ringMesh.material.opacity = t;
    }
  }
  const powered = POWER.screens + 3 * POWER.gap + POWER.rise;
  function powerUp(delta) {
    if (power === Infinity) return;
    power = power + delta >= powered ? Infinity : power + delta;
    energise();
  }

  let clock = 0, frameTime = 0;
  function update(delta, time) {
    if (!room.visible) return;
    clock = time; frameTime = delta;
    pose(delta);
    chooseDefault();
    fitCentre();
    track(delta, time);
    for (const screen of screens) {
      const state = screen.session?.state;
      screen.spill.material.opacity = state ? 0.14 : 0.04;
      screen.spill.material.color.set(state ? STATE[state].colour : '#79bfff');
      screen.live.mesh.material.opacity = screen.live.mode === 'waiting' ? 0.75 + 0.25 * Math.sin(time * 3) : 1;
      // Demo sessions that are working keep writing: a new tool call now and then.
      if (state === 'working' && !screen.session.lines) {
        screen.nextLine -= delta;
        if (screen.nextLine <= 0) {
          const [call, result] = TOOL_POOL[Math.floor(Math.random() * TOOL_POOL.length)];
          screen.log.push({ kind: 'tool', text: call }, { kind: 'result', text: result });
          screen.log = screen.log.slice(-40);
          screen.content = contentOf(screen);
          screen.nextLine = 3 + Math.random() * 4;
        }
      }
    }
    planetScreen.spill.material.opacity = 0.1;
    launch.spill.material.opacity = 0.08;
    powerUp(delta);
    // Strip lamps follow each screen's session; the launch button glows when a planet is tracked.
    for (const screen of screens) {
      const state = screen.session?.state ?? 'idle';
      screen.lampMaterial.map = stateLamps[state];
      const on = state === 'idle' ? 0.15 : state === 'waiting' ? (Math.sin(time * 3 + screen.phase) > 0 ? 1 : 0.2) : 1;
      screen.lampMaterial.color.set(STATE[state]?.colour ?? '#ffffff').multiplyScalar(on * mains);
    }
    const armed = launcher.panel(targetId).armed;
    launchButtonMaterial.color.set(CLAUDE).multiplyScalar(launchState.flash > 0 ? 1.6 : armed ? (Math.floor(time * 4) % 2 ? 1.6 : 0.3) : targetId ? 0.9 + 0.1 * Math.sin(time * 2) : 0.15).multiplyScalar(mains);
    launchState.flash -= delta;
    for (const { material, colour, mode, phase } of buttons) {
      const blink = Math.sin(time * 2.2 + phase) > 0;
      const count = state => sessions.some(session => session.state === state);
      const on = mode === 'steady' || (mode === 'blink' && blink) || (mode === 'waiting' ? count('waiting') && blink : STATE[mode] && count(mode));
      material.color.copy(colour).multiplyScalar((on ? 1 : 0.12) * mains);
    }
    ringTexture.rotation = -time * 0.2;
    aimFrustum();
    refreshDisplays(delta, time);
  }
  // Draws the planet feed. The screen it lands on is hidden for that pass.
  let odd = false;
  function render(renderer) {
    if (room.visible) fitDetail(frameTime, renderer);
    if (!room.visible || !targetId || fitted === 'board' || !frustum.intersectsObject(planetScreen.glass)) return;
    odd = !odd;
    if (!odd) return;
    const scale = Math.min(detail, 2);
    if (feed.width !== FEED[0] * scale) feed.setSize(FEED[0] * scale, FEED[1] * scale);
    planetScreen.glass.visible = false;
    const previous = renderer.getRenderTarget();
    renderer.setRenderTarget(feed);
    renderer.render(scene, tracker);
    renderer.setRenderTarget(previous);
    planetScreen.glass.visible = true;
  }

  function setLights(mode) {
    const off = mode === 'off';
    led.visible = ledSoft.visible = !off;
    glow.visible = !off;
    const colour = LIGHTS[mode] ?? LIGHTS.amber;
    stripColour.set(colour); glow.color.set(colour);
    if (power === Infinity) { led.color.copy(stripColour); ledSoft.color.copy(stripColour); }
  }

  const raycaster = new THREE.Raycaster();
  const pickable = [...screens.map(screen => screen.glass), planetScreen.glass, launch.glass, ...keys];
  function hit(pointer) {
    raycaster.setFromCamera(pointer, camera);
    const found = raycaster.intersectObjects(pickable, false)[0];
    if (!found) return null;
    const action = found.object.userData.action;
    const [u, v] = [found.uv.x, 1 - found.uv.y];
    // Physical keys: soft keys on the bezel strips and the launch panel's knobs and button.
    if (action.type === 'key') {
      if (action.key === 'track') return hit.track(screens[action.slot].session?.taskId);
      if (action.key === 'step') return list().length > 1 ? { type: 'step', direction: action.direction } : null;
      if (action.key === 'focus') return targetId ? { type: 'focus', taskId: targetId } : null;
      if (action.key === 'board') return { type: 'board' };
      const session = screens[action.slot]?.session;
      if (action.key === 'pin') return session ? { type: 'pin', slot: action.slot } : null;
      if (action.key === 'log') return session ? { type: 'log', slot: action.slot } : null;
      if (action.key === 'ack') return session && session.state !== 'working' ? { type: 'ack', id: session.id } : null;
      if (action.key === 'assign') return session && targetId ? { type: 'assign', id: session.id, taskId: session.taskId === targetId ? null : targetId } : null;
      if (action.key === 'launch') return targetId ? { type: 'launch' } : null;
      if (action.key === 'repo' || action.key === 'prompt') return { type: action.key };
      return null;
    }
    if (action.type === 'session') {
      if (picked) return { type: 'put', slot: action.slot };
      const { session, group, full } = screens[action.slot];
      // On a shared screen, the first click chooses a tile.
      if (group.length > 1 && !full) {
        const tile = group[Math.floor((v * STATUS.tex[1] - 10) / tileHeight(group.length))];
        if (tile && tile.id !== session.id) return { type: 'choose', slot: action.slot, id: tile.id };
      }
      // A background session Orbit started opens in a terminal; other screens track their planet.
      if (session?.shortId) return { type: 'attach', id: session.id };
      return hit.track(session?.taskId);
    }
    if (action.type === 'planet') {
      const now = mode();
      if (now === 'board' || (now === 'both' && u > SPLIT)) {
        const box = boardBox(now), x = u * PLANET.tex[0], y = v * PLANET.tex[1];
        const session = sessions[box.find(x, y)];
        if (session) return { type: 'pick', id: session.id };
        return box.pages > 1 && x > PLANET.tex[0] - 130 && y > PLANET.tex[1] - BOARD.footer ? { type: 'page', page: (box.page + 1) % box.pages } : null;
      }
      if (now === 'both') return targetId ? { type: 'focus', taskId: targetId } : null;
      if (list().length > 1 && u < 0.14) return { type: 'step', direction: -1 };
      if (list().length > 1 && u > 0.86) return { type: 'step', direction: 1 };
      return targetId ? { type: 'focus', taskId: targetId } : null;
    }
    // The launch screen opens the console.
    return { type: 'console' };
  }

  hit.track = taskId => taskId && taskId !== targetId && list().some(target => target.id === taskId) ? { type: 'track', taskId } : null;

  // The shell, panels and switches never move, so each material's parts become one mesh: hundreds of
  // draw calls fewer. Parts that react, move or light up on their own stay as they are.
  function mergeFixedParts() {
    const apart = new Set([...pickable, hudMesh, ringMesh, ...screens.map(screen => screen.live.mesh)]);
    for (const knob of Object.values(launchKnobs)) knob.traverse(part => apart.add(part));
    const groups = new Map();
    body.updateWorldMatrix(true, true);
    const toBody = body.matrixWorld.clone().invert();
    body.traverse(part => {
      if (!part.isMesh || apart.has(part)) return;
      const { index, attributes } = part.geometry;
      const kind = [part.material.uuid, Boolean(index), ...Object.keys(attributes).sort()].join();
      if (!groups.has(kind)) groups.set(kind, []);
      groups.get(kind).push({ part, matrix: toBody.clone().multiply(part.matrixWorld) });
    });
    for (const parts of groups.values()) for (const { part } of parts) part.removeFromParent();
    for (const parts of groups.values()) {
      const geometry = mergeGeometries(parts.map(({ part, matrix }) => part.geometry.clone().applyMatrix4(matrix)));
      body.add(new THREE.Mesh(geometry, parts[0].part.material));
    }
  }
  mergeFixedParts();

  const savedFov = camera.fov;
  return {
    place, update, render, drag, zoomBy, setSessions, setLights, setScreens,
    setDetail(choice) { detailRange = DETAILS[choice] ?? DETAILS.zoom; },
    get visible() { return room.visible; },
    powerOn() { power = -POWER.wait; update(0, clock); },
    show(value) {
      if (value) {
        place();
        look.yaw = look.yawTo = 0; look.pitch = look.pitchTo = REST_PITCH; look.zoom = look.zoomTo = 1;
        detail = detailRange[0]; settle = 0;
        override = picked = null; page = 0;
        chooseDefault(); fitCentre(); snap = true; track(0, 0);
        for (const display of displays) refresh(display, clock);
        pose(0); aimFrustum();
      }
      // Leaving mid power-on must not keep the room dark for the next visit.
      power = Infinity;
      energise();
      camera.fov = value ? FOV : savedFov;
      camera.updateProjectionMatrix();
      room.visible = value;
    },
    // The world point just outside the room, for the camera to fly to before stepping in.
    doorway(out) {
      place();
      return out.copy(EYE).multiplyScalar(S).add(new THREE.Vector3(0, 0.6, 9)).applyMatrix4(room.matrixWorld);
    },
    eye(out) { place(); return out.copy(EYE).multiplyScalar(S).applyMatrix4(room.matrixWorld); },
    // Points the planet screen and the launch panel at a task, for example after a launch.
    setTarget(id) {
      if (!id || !list().some(target => target.id === id)) return;
      targetId = id;
    },
    // The launch screen's rectangle on the window, for the console to grow from.
    launchRect() {
      if (!room.visible) return null;
      const box = new THREE.Box2(new THREE.Vector2(Infinity, Infinity), new THREE.Vector2(-Infinity, -Infinity));
      const corner = new THREE.Vector3();
      launchGlass.updateWorldMatrix(true, false);
      for (const [x, y] of [[-0.2, -0.1], [0.2, -0.1], [0.2, 0.1], [-0.2, 0.1]]) {
        corner.set(x, y, 0).applyMatrix4(launchGlass.matrixWorld).project(camera);
        box.expandByPoint(new THREE.Vector2((corner.x * 0.5 + 0.5) * innerWidth, (-corner.y * 0.5 + 0.5) * innerHeight));
      }
      return { x: box.min.x, y: box.min.y, width: box.max.x - box.min.x, height: box.max.y - box.min.y };
    },
    // True when the pointer is over something that reacts to a click.
    pick(pointer) { return Boolean(hit(pointer)); },
    // Runs a click. Returns the task to show when the click leaves the room for a planet.
    click(pointer) {
      const action = hit(pointer);
      if (!action) return null;
      if (action.type === 'track') targetId = action.taskId;
      if (action.type === 'focus') return action.taskId;
      if (action.type === 'log') pageLog(screens[action.slot]);
      if (action.type === 'board') { override = mode() === 'planet' ? listMode(centreChoice, sessions.length) : 'planet'; picked = null; }
      if (action.type === 'page') page = action.page;
      if (action.type === 'pick') picked = picked === action.id ? null : action.id;
      if (action.type === 'put') { putOn(action.slot, picked); picked = null; }
      if (action.type === 'choose') { screens[action.slot].chosen = action.id; fillScreens(); }
      if (action.type === 'pin') { pins[action.slot] = pins[action.slot] ? null : screens[action.slot].session.id; fillScreens(); }
      if (action.type === 'ack') onAck?.(action.id);
      if (action.type === 'assign') onAssign?.(action.id, action.taskId);
      if (action.type === 'step') step(action.direction);
      if (action.type === 'repo' || action.type === 'prompt') { launcher.cycle(action.type, targetId); launchKnobs[action.type].rotation.z -= 0.6; }
      if (action.type === 'console') launcher.open(targetId);
      if (action.type === 'attach') onAttach?.(action.id).catch(error => { launchState.notice = { text: `✗ ${error}`, at: performance.now() }; });
      if (action.type === 'launch') {
        const wasArmed = launcher.panel(targetId).armed;
        launcher.press(targetId);
        if (wasArmed) launchState.flash = 0.35;
      }
      return null;
    },
  };
}
