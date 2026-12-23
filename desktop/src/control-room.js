// The agent control room: a cockpit module beside the station that you sit in. A wide faceted
// canopy wraps the front and climbs to the ceiling, so the system fills the view. Below it, a
// curved deck holds the terminals: status screens for the sessions, a planet screen fed by a
// camera that tracks one planet, and a launch terminal for that planet. The type and colours
// follow the Claude Code CLI. Drag to look around, scroll or pinch to zoom. See DISCUSSION.md, "Agents".
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { drawAgentMark, MARK_FACETS } from './agent-mark.js';
import { radialFade, verticalFade } from './canvas-paint.js';
import { createRoomControls } from './room-controls.js';
import { PANELS, localSettings } from './room-settings.js';
import { createRoomWalls, doorFrame } from './room-walls.js';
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
// The console: one curved band of screens on a deck, edge to edge. The planet screen is the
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
const LIGHTS = { blue: '#79bfff', amber: CLAUDE };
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

export function createControlRoom({ scene, camera, station, centre, glowTexture, targets, anchorOf, launcher, onAck, onAssign, onAttach, transcript, onTask, onNote, onView, settings = localSettings(),
  boards = { tasks: () => targets().map(target => ({ ...target, state: 'in-progress' })), notes: () => [] } }) {
  const room = new THREE.Group();
  room.visible = false;
  scene.add(room);
  const body = new THREE.Group();
  body.scale.setScalar(S);
  room.add(body);

  // Materials: dark gunmetal shell, lighter panel trim, grating underfoot.
  const grating = canvasTexture(128, 128, (g, w) => {
    g.fillStyle = '#121822'; g.fillRect(0, 0, w, w);
    g.strokeStyle = '#2b3546'; g.lineWidth = 4;
    for (let i = 0; i <= w; i += 16) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, w); g.moveTo(0, i); g.lineTo(w, i); g.stroke(); }
  }, { repeat: [10, 9] });
  const shell = new THREE.MeshStandardMaterial({ color: 0x1c2433, roughness: 0.75, metalness: 0.55, flatShading: true });
  const panel = new THREE.MeshStandardMaterial({ color: 0x2a3344, roughness: 0.6, metalness: 0.5, flatShading: true });
  const frame = new THREE.MeshStandardMaterial({ color: 0x232b39, roughness: 0.5, metalness: 0.75, flatShading: true });
  const floor = new THREE.MeshStandardMaterial({ color: 0xffffff, map: grating, roughness: 0.9, metalness: 0.4 });
  const bezel = new THREE.MeshStandardMaterial({ color: 0x3a4354, roughness: 0.5, metalness: 0.6 });
  const rail = new THREE.MeshStandardMaterial({ color: 0x8e98aa, roughness: 0.4, metalness: 0.8 });
  const cable = new THREE.MeshStandardMaterial({ color: 0x151a22, roughness: 0.9 });
  const white = new THREE.MeshBasicMaterial({ color: 0xffffff }); // Knob pointers and marks.
  // Ambient strips take the Room lights setting; toneMapped off keeps them vivid.
  const led = new THREE.MeshBasicMaterial({ color: CLAUDE, toneMapped: false });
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
  // One bar along a bent line, mitred at each bend. The line must lie in the plane that `normal` faces.
  // `wide` is the size along that normal and `deep` the size towards the seat, where the edges are bevelled.
  // A `closed` line joins its last point to its first, and its bevel faces the middle of the loop.
  const bar = (line, normal, wide, deep, material = frame, bevel = 0, closed = false) => {
    const facing = normal.clone().normalize();
    const count = line.length;
    const along = line.slice(closed ? 0 : 1).map((point, i) => (closed ? line[(i + 1) % count] : point).clone().sub(line[i]).normalize());
    const middle = line[count >> 1];
    const target = closed ? line.reduce((sum, point) => sum.add(point), new THREE.Vector3()).divideScalar(count) : EYE.clone();
    if (facing.clone().cross(along[along.length >> 1]).dot(target.sub(middle)) < 0) facing.negate();
    const w = wide / 2, d = deep / 2;
    const profile = bevel ? [[-d, -w], [d - bevel, -w], [d, bevel - w], [d, w - bevel], [d - bevel, w], [-d, w]] : [[-d, -w], [d, -w], [d, w], [-d, w]];
    const n = profile.length, position = [], index = [];
    line.forEach((point, i) => {
      const before = facing.clone().cross(along[i - 1] ?? along[closed ? count - 1 : i]), after = facing.clone().cross(along[i] ?? along[i - 1]);
      const inward = before.clone().add(after).normalize();
      inward.divideScalar(inward.dot(before)); // Keeps the bar's depth through the bend.
      for (const [u, v] of profile) position.push(...point.clone().addScaledVector(inward, u).addScaledVector(facing, v).toArray());
      if (i || closed) for (let k = 0; k < n; k++) {
        const from = (i + count - 1) % count * n, to = i * n, next = (k + 1) % n;
        index.push(from + k, from + next, to + next, from + k, to + next, to + k);
      }
    });
    const last = (count - 1) * n;
    if (!closed) for (let k = 1; k < n - 1; k++) index.push(0, k + 1, k, last, last + k, last + k + 1);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(position.length / 3 * 2), 2)); // Merging needs it.
    geometry.setIndex(index);
    geometry.computeVertexNormals();
    const mesh = new THREE.Mesh(geometry, material);
    body.add(mesh);
    return mesh;
  };
  const arcBox = (az, r, y, w, h, d, material) => { const mesh = box(w, h, d, 0, 0, 0, material); mesh.position.copy(at(az, r, y)); mesh.rotation.y = -az; return mesh; };

  const REAR = { x: 1.59, z: 0.29 }; // The canopy's last rib on each side: a straight post where the wall starts.
  const BACK = 2.12; // The back wall's inner face. The door, floor, ceiling, skylight and cables follow it.
  const FLANK = { length: BACK - REAR.z, z: (BACK + REAR.z) / 2 };
  // Shell behind the canopy: floor grating, ceiling, back and side walls.
  box(3.8, 0.04, BACK + 1.88, 0, -0.02, (BACK - 1.72) / 2, floor);
  box(3.5, CEILING, 0.06, 0, CEILING / 2, BACK + 0.03);
  for (const side of [-1, 1]) {
    box(0.06, CEILING, FLANK.length, side * 1.64, CEILING / 2, FLANK.z);
    // Wall ribs, a seam, a strip where the wall meets the floor and a cove under the ceiling. The
    // canopy's rear post closes the front edge.
    for (const z of [0.9, 1.4, BACK - 0.02]) box(0.08, CEILING, 0.08, side * 1.6, CEILING / 2, z, frame);
    box(0.02, 0.02, FLANK.length, side * 1.6, 1.05, FLANK.z, frame);
    box(0.02, 0.015, FLANK.length, side * 1.6, 0.03, FLANK.z, led);
    box(0.04, 0.04, FLANK.length, side * 1.59, CEILING - 0.02, FLANK.z, frame);
  }
  box(3.16, 0.03, 0.03, 0, CEILING - 0.015, BACK - 0.015, frame);
  // The back wall has the side walls' trim.
  for (const x of [-0.55, 0.55]) box(0.08, CEILING, 0.05, x, CEILING / 2, BACK - 0.02, frame);
  box(3.12, 0.02, 0.02, 0, 1.05, BACK - 0.005, frame);
  box(3.12, 0.015, 0.02, 0, 0.03, BACK - 0.005, led);
  // Canopy: six ribs from the sill to the ceiling, bowed out at mid height, so the panes are facets.
  const ribs = [-100, -60, -20, 20, 60, 100].map(deg);
  const sill = az => at(az, SILL.r, SILL.y);
  const top = az => new THREE.Vector3(0.95 * az / deg(60), CEILING, -0.45);
  const mid = az => sill(az).lerp(top(az), 0.5).add(new THREE.Vector3(Math.sin(az), 0.1, -Math.cos(az)).multiplyScalar(0.24));
  const post = az => [SILL.y, mid(0).y, CEILING].map(y => new THREE.Vector3(Math.sign(az) * REAR.x, y, REAR.z));
  const isPost = az => Math.abs(az) > deg(80);
  const points = ribs.map(az => isPost(az) ? post(az) : [sill(az), mid(az), top(az)]);
  const glass = [];
  const quad = (a, b, c, d) => glass.push(...a.toArray(), ...b.toArray(), ...c.toArray(), ...a.toArray(), ...c.toArray(), ...d.toArray());
  // Each rib and each level rail is one mitred bar in a dark seal that holds the panes. The ribs are
  // the deepest, so the rails end inside them.
  const UP = new THREE.Vector3(0, 1, 0);
  const seal = (line, normal, wide) => bar(line, normal, wide, 0.02, cable);
  const [sills, mids, tops] = [0, 1, 2].map(level => points.map(rib => rib[level]));
  bar(sills, UP, 0.06, 0.1, frame, 0.012);
  bar(mids, UP, 0.045, 0.05, frame, 0.01);
  bar(tops, UP, 0.08, 0.09, frame, 0.012);
  seal(sills, UP, 0.1); seal(mids, UP, 0.075); seal(tops, UP, 0.12);
  const toward = (from, to, distance) => from.clone().addScaledVector(to.clone().sub(from).normalize(), distance);
  const boltShape = new THREE.CylinderGeometry(0.006, 0.006, 0.006, 6).rotateX(Math.PI / 2);
  const bolt = (point, facing) => {
    const mesh = new THREE.Mesh(boltShape, rail);
    mesh.position.copy(point);
    mesh.quaternion.setFromUnitVectors(Z, facing);
    body.add(mesh);
  };
  points.forEach(([s, m, t], i) => {
    const upright = isPost(ribs[i]);
    const across = upright ? Z : m.clone().sub(s).cross(t.clone().sub(m)).normalize();
    bar([upright ? s.clone().setY(0) : s, m, t], across, 0.07, 0.09, frame, 0.014);
    seal([s, m, t], across, 0.1);
    // Joints: a sleeve over the bend, a foot on the sill and a cap under the ceiling, each bolted.
    const sleeve = (line, bolts) => {
      bar(line, across, 0.088, 0.108, panel, 0.014);
      for (const [from, to, distance] of bolts) {
        const inward = across.clone().cross(to.clone().sub(from)).normalize();
        const spot = toward(from, to, distance);
        if (inward.dot(EYE.clone().sub(spot)) < 0) inward.negate();
        for (const side of [-0.02, 0.02]) bolt(spot.clone().addScaledVector(inward, 0.055).addScaledVector(across, side), inward);
      }
    };
    sleeve([toward(m, s, 0.08), m, toward(m, t, 0.08)], [[m, s, 0.06], [m, t, 0.06]]);
    sleeve([toward(s, m, 0.02), toward(s, m, 0.12)], [[s, m, 0.095]]);
    sleeve([toward(t, m, 0.02), toward(t, m, 0.12)], [[t, m, 0.095]]);
    const next = points[i + 1];
    if (!next) return;
    // Sockets where the middle rail meets the ribs.
    for (const [from, to] of [[m, next[1]], [next[1], m]]) bar([from, toward(from, to, 0.1)], UP, 0.058, 0.064, panel, 0.01);
    quad(s, next[0], next[1], m); quad(m, next[1], next[2], t);
  });
  // A lit strip along the inside of the sill.
  bar(sills.map(point => new THREE.Vector3(point.x * 0.985, SILL.y + 0.035, point.z * 0.985)), UP, 0.018, 0.018, led);
  // Skylight: one long eight-sided pane in a slim frame.
  const near = 0.3, far = BACK - 0.12;
  const skylight = [[-1, near], [1, near], [1.3, near + 0.26], [1.3, far - 0.26], [1, far], [-1, far], [-1.3, far - 0.26], [-1.3, near + 0.26]].map(([x, z]) => new THREE.Vector3(x, CEILING, z));
  bar(skylight, UP, 0.05, 0.05, frame, 0.014, true);
  bar(skylight, UP, 0.02, 0.075, cable, 0, true);
  for (const [a, b, c, d] of [[0, 1, 4, 5], [1, 2, 3, 4], [5, 6, 7, 0]]) quad(skylight[a], skylight[b], skylight[c], skylight[d]);
  // The ceiling follows the canopy's top rail, so no corner of it shows outside the panes.
  const flat = ({ x, z }) => new THREE.Vector2(x, z);
  const outline = new THREE.Shape([...tops, { x: 1.7, z: REAR.z }, { x: 1.7, z: BACK + 0.06 }, { x: -1.7, z: BACK + 0.06 }, { x: -1.7, z: REAR.z }].map(flat));
  outline.holes.push(new THREE.Path(skylight.map(flat)));
  const ceiling = new THREE.Mesh(new THREE.ShapeGeometry(outline).rotateX(Math.PI / 2), shell);
  ceiling.position.y = CEILING;
  body.add(ceiling);
  const glassGeometry = new THREE.BufferGeometry();
  glassGeometry.setAttribute('position', new THREE.Float32BufferAttribute(glass, 3));
  body.add(new THREE.Mesh(glassGeometry, new THREE.MeshBasicMaterial({ color: 0x9cc8ff, transparent: true, opacity: 0.05, side: THREE.DoubleSide, depthWrite: false })));

  // A glare shield behind the console, up to the sill. The deck in front of it comes with the console.
  for (let az = -95; az <= 95; az += 10) arcBox(deg(az), 1.63, 1.055, 2 * 1.63 * Math.sin(deg(5)) + 0.02, 0.53, 0.05, shell);

  // The settings panels, airliner style: room-controls.js builds the hardware and room-settings.js
  // says which setting is where. The overhead panel hangs in front of the seat and leans towards it,
  // so its rear row stays in reach when you zoom in.
  const LAMP = { blue: '#79bfff', amber: '#ffc46b', green: '#9fe3bf', red: '#ff8a8a' };
  const stencil = '#dfe4ec';
  const leather = new THREE.MeshStandardMaterial({ color: 0x1b2029, roughness: 0.95, metalness: 0.05 });
  const rubber = new THREE.MeshStandardMaterial({ color: 0x14181e, roughness: 0.9 });
  const knobGeometry = new THREE.CylinderGeometry(0.019, 0.022, 0.018, 16);
  // Lit push buttons: a legend that glows in its colour when on.
  const legendTexture = (top, bottom) => canvasTexture(128, 128, (g, w) => {
    g.fillStyle = '#06080c'; g.fillRect(0, 0, w, w);
    g.strokeStyle = '#2a303a'; g.lineWidth = 6; g.strokeRect(3, 3, w - 6, w - 6);
    g.fillStyle = '#ffffff'; g.textAlign = 'center';
    let size = bottom ? 30 : 36;
    g.font = `bold ${size}px ${FONT}`;
    const wide = Math.max(g.measureText(top).width, g.measureText(bottom).width);
    if (wide > w - 20) { size *= (w - 20) / wide; g.font = `bold ${size}px ${FONT}`; }
    if (bottom) { g.fillText(top, w / 2, 56); g.fillText(bottom, w / 2, 96); } else g.fillText(top, w / 2, 64 + size * 0.36);
  }, { detail: 2 });
  const buttons = [];
  const roomControls = createRoomControls({
    settings, font: FONT, stencil, canvasTexture, legendTexture, lamps: LAMP, buttons,
    materials: { frame, bezel, rail, rubber, white, led },
    agentState: state => sessions.filter(session => session.state === state).length,
  });
  const overhead = new THREE.Group();
  overhead.position.set(0, CEILING - 0.15, -0.26);
  overhead.rotation.x = deg(-10);
  body.add(overhead);
  box(1.34, 0.06, 0.84, 0, 0, 0, panel, overhead);
  roomControls.build({
    px: [1040, 640], width: 1.3, parent: overhead, position: new THREE.Vector3(0, -0.031, 0), tilt: Math.PI / 2,
    groups: PANELS.overhead.map((group, i) => ({ ...group, x: 28 + (i % 3) * 334, y: 30 + Math.floor(i / 3) * 304, w: 316, h: 276, columns: 3, scale: 1 })),
  });
  // A raised rim round the face, and hangers up to the ceiling.
  for (const [w, d, x, z] of [[1.34, 0.02, 0, 0.41], [1.34, 0.02, 0, -0.41], [0.02, 0.84, 0.66, 0], [0.02, 0.84, -0.66, 0]]) box(w, 0.016, d, x, -0.036, z, frame, overhead);
  for (const x of [-0.5, 0.5]) box(0.05, 0.08, 0.05, x, CEILING - 0.04, 0, frame);
  // Two reading lights at the front corners of the panel.
  for (const side of [-1, 1]) {
    const lampHousing = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.034, 0.02, 14), frame);
    lampHousing.position.set(side * 0.7, -0.02, -0.36);
    const lens = new THREE.Mesh(new THREE.CircleGeometry(0.024, 14), new THREE.MeshBasicMaterial({ color: 0xfff1d6, toneMapped: false }));
    lens.rotation.x = Math.PI / 2;
    lens.position.set(side * 0.7, -0.0305, -0.36);
    overhead.add(lampHousing, lens);
  }

  // The desk: one band round the seat in five flat sections, like the console and the canopy. The
  // centre has the launch settings with launch control standing behind them, the corners have the
  // status display and the levers, and the sides have the other settings and an armrest. The band has
  // the same depth and slope all round, so neighbours share their edges exactly.
  const DESK = { z: -0.5, x: 0.57, corner: 0.38, end: 0.36, y: 0.625, depth: 0.27, slope: 0.45, unit: 0.00075 };
  const mitre = Math.tan(deg(22.5)); // The corners stand at 45 degrees.
  // The inner edge on the right, from the middle to the seat end, moved `out` from the seat.
  const inner = (out, y) => [[DESK.corner + out * mitre, DESK.z - out], [DESK.x + out, DESK.z + DESK.x - DESK.corner - out * mitre], [DESK.x + out, DESK.end]].map(([x, z]) => new THREE.Vector3(x, y, z));
  const mirrored = ({ x, y, z }) => new THREE.Vector3(-x, y, z);
  // Both sides in one line, from the left seat end round to the right one.
  const round = line => [...[...line].reverse().map(mirrored), ...line];
  const [front, rear] = [round(inner(0, DESK.y)), round(inner(DESK.depth, DESK.y + DESK.depth * DESK.slope))];
  // One section: `place(x, up, w, h)` turns metres on its face into canvas pixels. x is from the middle
  // of the edge by the seat, and up is the way up the slope from that edge.
  const section = (index, groups) => {
    const [a, b, c, d] = [front[index], front[index + 1], rear[index + 1], rear[index]];
    const right = b.clone().sub(a).normalize();
    const normal = right.clone().cross(d.clone().sub(a)).normalize();
    const up = normal.clone().cross(right);
    const middle = a.clone().add(b).multiplyScalar(0.5);
    const corners = [a, b, c, d].map(point => { const way = point.clone().sub(middle); return [way.dot(right), way.dot(up)]; });
    const [xs, ys] = [0, 1].map(axis => corners.map(corner => corner[axis]));
    const [left, wide, high] = [Math.min(...xs), Math.max(...xs) - Math.min(...xs), Math.max(...ys)];
    const px = ([x, y]) => [(x - left) / DESK.unit, (high - y) / DESK.unit];
    const place = (x, y, w, h) => { const [cx, cy] = px([x, y]); return { x: cx - w / DESK.unit / 2, y: cy - h / DESK.unit / 2, w: w / DESK.unit, h: h / DESK.unit }; };
    const size = [Math.round(wide / DESK.unit), Math.round(high / DESK.unit)];
    const built = roomControls.build({
      px: size, width: size[0] * DESK.unit, parent: body,
      position: middle.clone().addScaledVector(right, left + wide / 2).addScaledVector(up, high / 2),
      turn: new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(right, up, normal)),
      outline: corners.map(px), groups: groups(place),
    });
    // A mesh or a group on the face, at the same places as the lettering.
    const put = (object, x, y, z) => { object.position.copy(built.point(...px([x, y]), z)); built.group.add(object); return object; };
    return { put };
  };
  // A flat piece with its front towards `seen`. The weave has the same size on every piece.
  const sheet = (corners, seen, material) => {
    const [a, b, , d] = corners;
    const facing = b.clone().sub(a).cross(d.clone().sub(a)).dot(seen.clone().sub(a)) > 0;
    const [wide, high] = [a.distanceTo(b) / 0.74, a.distanceTo(d) / 0.3];
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(corners.flatMap(corner => corner.toArray()), 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute([0, high, wide, high, wide, 0, 0, 0], 2));
    geometry.setIndex(facing ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]);
    geometry.computeVertexNormals();
    body.add(new THREE.Mesh(geometry, material));
  };
  // A wall between two points on the floor, seen from the seat: x runs along it to the right, y goes up
  // and z comes towards the seat.
  const wallBetween = (a, b) => {
    const wall = new THREE.Group(), along = b.clone().sub(a).normalize();
    wall.position.copy(a).add(b).multiplyScalar(0.5);
    wall.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(along, UP, along.clone().cross(UP)));
    body.add(wall);
    return wall;
  };
  // A metal cover in the style of the lockers, on such a wall: a bevelled frame, screws and vents.
  const hollow = new THREE.MeshBasicMaterial({ color: 0x070b14 }); // The slots stay dark in any light.
  const cover = (parent, x, w, vents, y = 0.345, h = 0.505) => {
    box(w + 0.01, h + 0.01, 0.003, x, y, 0.0015, cable, parent);
    const rim = new THREE.Mesh(doorFrame(w, h, 0.0155), panel);
    rim.position.set(x, y, 0.002);
    parent.add(rim);
    box(w - 0.05, h - 0.05, 0.008, x, y, 0.007, shell, parent);
    for (const dx of [-1, 1]) for (const dy of [-1, 0, 1]) {
      const screw = new THREE.Mesh(new THREE.CylinderGeometry(0.0036, 0.0036, 0.002, 6).rotateX(Math.PI / 2), rail);
      screw.position.set(x + dx * (w / 2 - 0.015), y + dy * (h / 2 - 0.015), 0.0183);
      parent.add(screw);
    }
    // Vents have upright slots: the seat looks down on them, and a hood would hide a level slot.
    const slots = Math.round(w * 0.55 / 0.02);
    for (const up of vents) {
      box(slots * 0.02 + 0.012, 0.092, 0.003, x, y + up, 0.0125, panel, parent);
      for (let i = 0; i < slots; i++) box(0.009, 0.072, 0.001, x + (i - (slots - 1) / 2) * 0.02, y + up, 0.0145, hollow, parent);
    }
  };
  {
    // The front under the edge by the seat, in the style of the lockers: covers with bevelled frames,
    // screws and vents, over a dark strip at the floor. It is set back to leave room for the covers.
    const BACKSET = 0.035;
    const [wall, foot] = [round(inner(BACKSET, DESK.y - 0.004)), round(inner(BACKSET, 0))];
    const seat = new THREE.Vector3(0, 0.3, 0), away = point => point.clone().multiplyScalar(3).setY(0.3);
    for (let i = 0; i < 5; i++) {
      sheet([wall[i], wall[i + 1], foot[i + 1], foot[i]], seat, shell);
      const side = wallBetween(foot[i], foot[i + 1]), wide = foot[i].distanceTo(foot[i + 1]);
      box(wide - 0.006, 0.076, 0.006, 0, 0.038, 0.003, cable, side);
      if (i === 2) for (const x of [-1, 1]) cover(side, x * 0.19, 0.366, [-0.155]);
      else if (i === 1 || i === 3) cover(side, 0, 0.262, [-0.155, 0.155]);
      else {
        const inwards = i ? -1 : 1; // Towards the corner.
        cover(side, inwards * (wide / 2 - 0.02 - 0.19), 0.38, [-0.155]);
        cover(side, inwards * (wide / 2 - 0.42 - 0.1), 0.2, []);
      }
      const [a, b] = [rear[i], rear[i + 1]];
      sheet([a, b, b.clone().setY(0), a.clone().setY(0)], away(a.clone().add(b)), shell);
      beam(a, b, 0.016, frame);
    }
    for (const i of [0, 5]) sheet([front[i], rear[i], rear[i].clone().setY(0), front[i].clone().setY(0)], new THREE.Vector3(0, 0.3, 5), shell);
    // A post closes each end of the front.
    for (const end of [-1, 1]) box(BACKSET, DESK.y - 0.01, 0.03, end * (DESK.x + BACKSET / 2), (DESK.y - 0.01) / 2, DESK.end - 0.017, frame);
    // Trim: chrome along the edge by the seat, dark strips over the seams, and light at the floor.
    bar(front.map(point => point.clone().setY(DESK.y - 0.004)), UP, 0.018, 0.018, rail);
    bar(round(inner(0.022, 0.03)), UP, 0.01, 0.008, led);
    for (let i = 0; i < 6; i++) beam(front[i], rear[i], 0.01, frame);
  }
  section(2, place => [{ ...PANELS.desk[0], ...place(0, 0.105, 0.74, 0.16), columns: 8, scale: 1.15 }]);
  const statusDesk = section(1, place => [{ name: 'STATUS', controls: [], ...place(0, 0.146, 0.25, 0.225), columns: 1, scale: 1.2 }]);
  section(3, place => [{ ...PANELS.desk[1], ...place(0, 0.146, 0.24, 0.225), columns: 2, scale: 1.1 }]);
  // Left: keys for the settings that need typing or a confirmation. Right: what Orbit keeps of a Claude
  // Code session and for how long, and the walls' labels.
  const REST = 0.24; // The armrest's length, at the seat end.
  const leftDesk = section(0, place => [{ ...PANELS.left[0], ...place(REST / 2, 0.146, 0.36, 0.225), columns: 3, scale: 1.3 }]);
  const rightDesk = section(4, place => [
    { ...PANELS.right[0], ...place(-REST / 2 - 0.055, 0.146, 0.285, 0.235), columns: 3, scale: 1.05 },
    { ...PANELS.right[1], ...place(-REST / 2 + 0.15, 0.146, 0.1, 0.235), columns: 1, scale: 1.05 },
  ]);
  for (const [desk, end] of [[leftDesk, -1], [rightDesk, 1]]) for (const [grow, thick, lift] of [[0, 0.03, 0.015], [-0.014, 0.012, 0.034]]) desk.put(new THREE.Mesh(new THREE.BoxGeometry(REST - 0.03 + grow, 0.24 + grow, thick), leather), end * (0.335 - REST / 2), 0.146, lift);
  const miniCanvas = Object.assign(document.createElement('canvas'), { width: 256, height: 192 });
  const mini = { canvas: miniCanvas, ctx: miniCanvas.getContext('2d'), texture: new THREE.CanvasTexture(miniCanvas) };
  mini.texture.colorSpace = THREE.SRGBColorSpace;
  statusDesk.put(new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.156, 0.012), frame), 0, 0.142, 0.006);
  const miniGlass = statusDesk.put(new THREE.Mesh(new THREE.PlaneGeometry(0.184, 0.138), new THREE.MeshBasicMaterial({ map: mini.texture, toneMapped: false })), 0, 0.142, 0.0135);

  // Cable pairs from a plug on each side of the overhead panel, clipped along the ceiling and down the
  // back corners into the power boxes, which are in room-walls.js.
  for (const side of [-1, 1]) {
    // Along the canopy edge and the wall, so the middle of the ceiling stays clear. Each point has the
    // direction in which the pair lies side by side.
    const run = shift => new THREE.CatmullRomCurve3([
      [0.67, 2.29, -0.34, 0, -1], [0.77, 2.306, -0.33, 0.203, -0.979], [0.861, 2.343, -0.301, 0.415, -0.91], [0.943, 2.379, -0.251, 0.607, -0.794], [1.016, 2.395, -0.182, 0.756, -0.654], [1.186, 2.395, 0.007, 0.756, -0.654], [1.39, 2.395, 0.245, 0.756, -0.654], [1.452, 2.395, 0.37, 0.93, -0.36], [1.47, 2.395, 0.54, 1, 0], [1.47, 2.395, BACK - 0.22, 1, 0],
      [1.48, 2.37, BACK - 0.09, 1, 0], [1.5, 2.25, BACK - 0.03, 1, 0], [1.5, 2.1, BACK - 0.025, 1, 0], [1.5, 1.1, BACK - 0.025, 1, 0], [1.5, 0.2, BACK - 0.025, 1, 0],
    ].map(([x, y, z, nx, nz]) => new THREE.Vector3(side * (x + nx * shift), y, z + nz * shift)));
    for (const shift of [-0.026, 0.026]) body.add(new THREE.Mesh(new THREE.TubeGeometry(run(shift), 160, 0.018, 8), cable));
    box(0.06, 0.046, 0.13, side * 0.69, 2.288, -0.34, bezel).rotation.x = deg(-10);
    for (const [x, z] of [[1.08, -0.112], [1.3, 0.14]]) box(0.1, 0.055, 0.03, side * x, CEILING - 0.05, z, bezel).rotation.y = side * 0.713;
    for (const z of [0.72, 1.2, 1.7]) box(0.1, 0.055, 0.03, side * 1.47, CEILING - 0.05, z, bezel);
    for (const y of [2.0, 1.3, 0.6]) box(0.112, 0.03, 0.055, side * 1.5, y, BACK - 0.026, bezel);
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
  // The console: one continuous band of glass round the deck. Every screen edge lies on shared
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
      verticalFade(g, 0, 0, W, H, '#2c333f', '#232934');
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
    // The screen's glow lies on the deck: a sprite would be cut off where it meets the deck.
    const spill = new THREE.Mesh(new THREE.PlaneGeometry(0.52, 0.32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: glowTexture, color: 0x79bfff, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
    spill.position.copy(at((a + b) / 2, 1.19, 0.8005));
    spill.rotation.y = -(a + b) / 2;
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

  // The deck that carries the console, down to the floor. It has the console's facets, so everything
  // that holds a screen is at the screen's edges: a clamp on the deck, and a rib under it. The screens
  // stand a little above the deck, and their cables run along it.
  {
    const DECK = { y: 0.8, front: 1.05, back: 1.66, wall: 1.15, thick: 0.045 };
    const ends = [edges[0] - deg(8), ...edges, edges.at(-1) + deg(8)];
    const line = (radius, y) => ends.map(az => at(az, radius, y));
    const [front, back, top, floorLine] = [line(DECK.front, DECK.y - 0.0025), line(DECK.back, DECK.y - 0.0025), line(DECK.wall, DECK.y - 0.03), line(DECK.wall, 0)];
    bar(line(DECK.front, DECK.y - DECK.thick / 2), UP, DECK.thick, 0.024, bezel, 0.006);
    bar(line(DECK.front, DECK.y - DECK.thick - 0.008), UP, 0.01, 0.008, led);
    const above = new THREE.Vector3(0, 5, 0), seat = new THREE.Vector3(0, 0.4, 0);
    // A rib: a post up the wall and an arm out to the deck's front edge, with a hole to save weight.
    const under = DECK.y - DECK.thick;
    const profile = new THREE.Shape([[-0.02, 0], [0.028, 0], [0.028, under - 0.18], [0.086, under - 0.03], [0.086, under], [-0.02, under]].map(([x, y]) => new THREE.Vector2(x, y)));
    profile.holes.push(new THREE.Path().absarc(0.036, under - 0.045, 0.016, 0, Math.PI * 2, true));
    const rib = new THREE.ExtrudeGeometry(profile, { depth: 0.024, bevelThickness: 0.002, bevelSize: 0.002, bevelSegments: 1, curveSegments: 10 }).rotateY(-Math.PI / 2).translate(0.012, 0, 0);
    // The screens' cables run along the deck from clamp to clamp, straight and strapped down. They lie
    // across the view: a cable that goes in under a screen shows only its end from the seat.
    const signal = new THREE.MeshStandardMaterial({ color: 0x0c2c66, roughness: 0.95 }); // Dark, or it looks like a light strip.
    const power = new THREE.MeshStandardMaterial({ color: 0x090c11, roughness: 0.8 });
    const LOOM = [[1.147, 0.0085, power], [1.122, 0.006, signal]]; // Radius round the seat, thickness, material.
    // A block with its long top edges cut at an angle, for the junction boxes and the clamps.
    const block = (w, h, d, cut, y, z, parent) => {
      const outline = new THREE.Shape([[-d / 2, 0], [d / 2, 0], [d / 2, h - cut], [d / 2 - cut, h], [cut - d / 2, h], [-d / 2, h - cut]].map(point => new THREE.Vector2(...point)));
      const mesh = new THREE.Mesh(new THREE.ExtrudeGeometry(outline, { depth: w, bevelEnabled: false }).translate(0, 0, -w / 2).rotateY(Math.PI / 2), bezel);
      mesh.position.set(0, y, z);
      parent.add(mesh);
    };
    // Data: a flat ribbon of thin strands with one coloured edge. Its shape sets it apart from the round cables.
    const data = new THREE.MeshStandardMaterial({ color: 0x3a414c, roughness: 0.9 });
    const RIBBON = { radius: 1.097, thick: 0.0021, strands: [0, 1, 2, 3, 4, 5].map(n => [(n - 2.5) * 0.0038, n ? data : signal]) };
    for (let i = 0; i < ends.length - 1; i++) {
      sheet([front[i], front[i + 1], back[i + 1], back[i]], above, panel);
      sheet([top[i], top[i + 1], floorLine[i + 1], floorLine[i]], seat, shell);
      if (!i || i === ends.length - 2) continue; // No screen stands on the end pieces.
      const wall = wallBetween(floorLine[i], floorLine[i + 1]), wide = floorLine[i].distanceTo(floorLine[i + 1]);
      cover(wall, 0, wide - 0.09, [0.12], 0.515, 0.42);
      for (const [radius, thick, material] of LOOM) {
        const [a, b] = [at(ends[i], radius, 0), at(ends[i + 1], radius, 0)];
        const run = wallBetween(a, b), long = a.distanceTo(b), y = DECK.y + 0.0055 + thick;
        const along = (radius, length, x, material) => {
          const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, length, 14).rotateZ(Math.PI / 2), material);
          mesh.position.set(x, y, 0);
          run.add(mesh);
        };
        along(thick, long - 0.05, 0, material);
        for (const end of [-1, 1]) along(thick + 0.0035, 0.016, end * (long / 2 - 0.037), bezel); // The nut where it enters the clamp.
        for (const side of [-1, 1]) along(thick + 0.003, 0.012, side * 0.064, frame); // The gland where it enters the junction box.
      }
      const flat = wallBetween(at(ends[i], RIBBON.radius, 0), at(ends[i + 1], RIBBON.radius, 0));
      const reach = at(ends[i], RIBBON.radius, 0).distanceTo(at(ends[i + 1], RIBBON.radius, 0));
      for (const [z, material] of RIBBON.strands) {
        const strand = new THREE.Mesh(new THREE.CylinderGeometry(RIBBON.thick, RIBBON.thick, reach - 0.07, 8).rotateZ(Math.PI / 2), material);
        strand.position.set(0, DECK.y + 0.0085, -z);
        flat.add(strand);
      }
      for (const end of [-1, 1]) box(0.027, 0.009, 0.0275, end * (reach / 2 - 0.0315), DECK.y + 0.0095, 0, bezel, flat);
      for (const side of [-1, 1]) box(0.012, 0.0085, 0.0265, side * 0.064, DECK.y + 0.0092, 0, frame, flat);
      // Straps over the cables.
      const [a, b] = [at(ends[i], 1.1345, 0), at(ends[i + 1], 1.1345, 0)], straps = wallBetween(a, b);
      for (const x of [-0.25, 0.25].map(part => part * a.distanceTo(b))) {
        box(0.016, 0.0265, 0.078, x, DECK.y + 0.0108, 0.0135, bezel, straps);
        box(0.016, 0.005, 0.107, x, DECK.y, 0.0147, bezel, straps);
        const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.0045, 0.0045, 0.004, 6), rail);
        bolt.position.set(x, DECK.y + 0.0045, 0.0605);
        straps.add(bolt);
      }
      // The screen's own leads: from a junction box on the run, over the console's lip, into a socket
      // at the foot of the screen. In this frame z is 0 at the lip.
      const link = wallBetween(lip(ends[i]).setY(0), lip(ends[i + 1]).setY(0));
      block(0.12, 0.031, 0.073, 0.006, DECK.y - 0.002, 0.0495, link);
      box(0.128, 0.006, 0.022, 0, DECK.y, 0.0835, frame, link); // Its foot.
      box(0.108, 0.003, 0.056, 0, DECK.y + 0.0302, 0.0495, frame, link);
      // Link lights on the front, one for each data cable.
      box(0.034, 0.011, 0.003, 0, DECK.y + 0.0125, 0.0865, frame, link);
      for (const x of [-0.008, 0.008]) box(0.007, 0.004, 0.002, x, DECK.y + 0.0125, 0.0885, led, link);
      box(0.12, 0.02, 0.035, 0, 0.8625, -0.0775, bezel, link); // Low, to keep clear of the soft keys.
      const round = (radius, length, x, y, z, material, lying = false, sides = 18) => {
        const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, length, sides), material);
        mesh.position.set(x, y, z);
        if (lying) mesh.rotation.x = Math.PI / 2;
        link.add(mesh);
      };
      const lead = (x, thick, material, sides = 12) => {
        const path = [[0.83, 0.042], [0.846, 0.043], [0.869, 0.034], [0.876, 0.01], [0.868, -0.018], [0.8635, -0.036], [0.8635, -0.052]];
        link.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(path.map(([y, z]) => new THREE.Vector3(x, y, z))), 32, thick, sides), material));
      };
      for (const [x, thick, material] of [[-0.034, LOOM[0][1], power], [-0.007, LOOM[1][1], signal]]) {
        lead(x, thick, material);
        round(thick + 0.004, 0.008, x, DECK.y + 0.0345, 0.042, bezel); // Where it leaves the box.
        round(thick + 0.002, 0.018, x, 0.8635, -0.052, frame, true); // The plug, and its nut.
        round(thick + 0.003, 0.006, x, 0.8635, -0.0585, rail, true, 6);
      }
      for (const x of [-0.049, 0.049]) {
        for (const z of [0.0275, 0.0715]) round(0.0032, 0.0025, x, DECK.y + 0.0327, z, rail, false, 6); // The lid's screws.
        round(0.0036, 0.004, x, DECK.y + 0.0045, 0.0902, rail, false, 6);
      }
      for (const [x, material] of RIBBON.strands) lead(0.027 + x, RIBBON.thick, material, 8);
      box(0.03, 0.007, 0.013, 0.027, DECK.y + 0.0335, 0.042, bezel, link); // The ribbon's two connectors.
      box(0.029, 0.0115, 0.02, 0.027, 0.8632, -0.0525, frame, link);
      for (const x of [-0.053, 0.053]) round(0.0035, 0.003, x, 0.8635, -0.0595, rail, true, 6);
    }
    for (const az of edges) {
      const post = new THREE.Group();
      post.position.copy(at(az, DECK.wall, 0));
      post.rotation.y = -az;
      body.add(post);
      post.add(new THREE.Mesh(rib, frame));
      // The clamp: a screwed foot, and a block that holds the console's lip. z comes towards the seat.
      box(0.104, 0.007, 0.1605, 0, DECK.y + 0.001, 0.00525, frame, post);
      block(0.06, 0.041, 0.1485, 0.008, DECK.y + 0.003, -0.00575, post);
      box(0.0612, 0.0018, 0.1497, 0, DECK.y + 0.0225, -0.00575, cable, post); // The split between its two halves.
      for (const x of [-0.019, 0.019]) {
        const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.0048, 0.0048, 0.004, 6), rail);
        bolt.position.set(x, DECK.y + 0.0458, 0.042);
        post.add(bolt);
      }
      for (const [x, z] of [[-0.021, 0.078], [0.021, 0.078]]) {
        const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.0062, 0.0062, 0.005, 6), rail);
        bolt.position.set(x, DECK.y + 0.007, z);
        post.add(bolt);
      }
    }
  }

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
  // Stored as sRGB: 8 linear bits are too coarse for the dark sky and show steps and specks.
  const feed = new THREE.WebGLRenderTarget(...FEED, { samples: 2, colorSpace: THREE.SRGBColorSpace });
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

  // Launch control: a panel with cut corners that stands on the back of the desk's centre and leans
  // away from the seat, with the launch screen, a REPO knob, a PROMPT knob and a lit LAUNCH button.
  // Knobs and button are clickable. Its far edge stays under the line of sight to the planet screen.
  const LAUNCHER = { w: 0.76, px: [1216, 500], cut: 56, margin: [32, 14], z: -0.7025, far: { z: -0.955, y: 0.9 } };
  const launcherFoot = new THREE.Vector3(0, DESK.y + (DESK.z - LAUNCHER.z) * DESK.slope + 0.004, LAUNCHER.z);
  const launcherUp = new THREE.Vector3(0, LAUNCHER.far.y, LAUNCHER.far.z).sub(launcherFoot).normalize();
  const launcherShape = (() => { const [[w, h], c] = [LAUNCHER.px, LAUNCHER.cut]; return [[c, 0], [w - c, 0], [w, c], [w, h], [0, h], [0, c]]; })();
  const { group: launchUnit, point: launcherPoint } = roomControls.build({
    px: LAUNCHER.px, width: LAUNCHER.w, parent: body, groups: [], outline: launcherShape,
    position: launcherFoot.addScaledVector(launcherUp, LAUNCHER.w * LAUNCHER.px[1] / LAUNCHER.px[0] / 2),
    tilt: Math.atan2(launcherUp.z, launcherUp.y),
    // The frames for the screen and the knobs, and a hatched surround for the button.
    decorate: g => {
      g.save();
      g.translate(...LAUNCHER.margin);
      g.textAlign = 'left';
      drawAgentMark(g, 36, 53, 32); g.font = `bold 26px ${FONT}`;
      g.fillStyle = stencil; g.fillText('LAUNCH CONTROL', 76, 62);
      g.strokeStyle = stencil; g.lineWidth = 3; g.strokeRect(26, 86, 652, 340);
      g.strokeRect(706, 86, 160, 340);
      g.font = `bold 18px ${FONT}`; g.textAlign = 'center';
      g.fillText('REPO', 786, 228); g.fillText('PROMPT', 786, 410);
      const bx = 1000, by = 248;
      g.save(); g.beginPath(); g.rect(bx - 82, by - 82, 164, 164); g.rect(bx - 66, by - 66, 132, 132); g.clip('evenodd');
      for (let i = -200; i < 200; i += 22) { g.fillStyle = (i / 22) % 2 ? '#e8c547' : '#1a1f28'; g.beginPath(); g.moveTo(bx + i, by - 82); g.lineTo(bx + i + 22, by - 82); g.lineTo(bx + i - 142, by + 82); g.lineTo(bx + i - 164, by + 82); g.fill(); }
      g.restore();
      g.fillStyle = stencil; g.fillText('LAUNCH', bx, by + 112);
      g.restore();
    },
  });
  const onPanel = (x, y, z = 0) => launcherPoint(x + LAUNCHER.margin[0], y + LAUNCHER.margin[1], z);
  {
    // The panel's body, a little larger than its face so that a dark rim shows all round.
    const shape = new THREE.Shape(launcherShape.map(([x, y]) => { const at = launcherPoint(x, y); return new THREE.Vector2(at.x, at.y); }));
    const plate = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 0.026, bevelThickness: 0.004, bevelSize: 0.008, bevelSegments: 1 }), frame);
    plate.position.z = -0.0315;
    launchUnit.add(plate);
  }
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

  // Room light. Neither lamp is modelled, so both stay well away from every surface: up close, a point
  // light leaves a bright spot that seems to come from nowhere.
  const fill = new THREE.PointLight(0xc4d8ff, 1.4, 0.46, 1);
  fill.position.set(0, 1.45 * S, 0.55 * S);
  const glow = new THREE.PointLight(CLAUDE, 0.2, 0.2, 1);
  glow.position.set(0, 1.15 * S, -0.35 * S);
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

  // Free look from the seat: yaw and pitch in the room's own frame, eased. The view never rolls.
  const look = { yaw: 0, pitch: REST_PITCH, yawTo: 0, pitchTo: REST_PITCH };
  // Zoom enlarges a part of that view and leaves the head still: turning towards the pointer would
  // spin the picture when you look up or down. `size` is the part's share of the whole view (1 is all
  // of it), and x and y are its centre, from -1 to 1 across the whole view.
  const crop = { size: 1, x: 0, y: 0, sizeTo: 1, xTo: 0, yTo: 0 };
  let viewSize = [1, 1]; // CSS pixels.
  const eyeWorld = new THREE.Vector3();
  const lookAt = new THREE.Vector3();
  const roomUp = new THREE.Vector3();
  function pose(delta) {
    const k = 1 - Math.exp(-delta * 8);
    look.yaw += (look.yawTo - look.yaw) * k;
    look.pitch += (look.pitchTo - look.pitch) * k;
    if (crop.size !== crop.sizeTo || crop.x !== crop.xTo || crop.y !== crop.yTo) {
      // One pace for all three keeps the point under the pointer in place on the way.
      const left = Math.max(...['size', 'x', 'y'].map(part => Math.abs(crop[`${part}To`] - crop[part])));
      for (const part of ['size', 'x', 'y']) crop[part] = left < 0.0005 ? crop[`${part}To`] : crop[part] + (crop[`${part}To`] - crop[part]) * k;
      showCrop();
    }
    eyeWorld.copy(EYE).multiplyScalar(S);
    room.localToWorld(eyeWorld);
    lookAt.set(Math.sin(look.yaw) * Math.cos(look.pitch), Math.sin(look.pitch), -Math.cos(look.yaw) * Math.cos(look.pitch)).add(EYE).multiplyScalar(S);
    room.localToWorld(lookAt);
    roomUp.set(0, 1, 0).applyQuaternion(room.quaternion);
    camera.position.copy(eyeWorld);
    camera.up.copy(roomUp);
    camera.lookAt(lookAt);
    walls.look(-Math.sin(look.yaw) * Math.cos(look.pitch), Math.sin(look.pitch));
  }
  function lookBy(yaw, pitch) {
    look.yawTo += yaw; // All the way round.
    look.pitchTo = THREE.MathUtils.clamp(look.pitchTo + pitch, -1.53, 1.53); // Past straight up or down, the view would flip.
  }
  const slope = size => Math.tan(deg(FOV / 2)) * size;
  function showCrop() {
    camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(slope(crop.size)));
    camera.setViewOffset(camera.aspect, 1, crop.x / crop.size / 2 * camera.aspect, -crop.y / crop.size / 2, camera.aspect, 1);
  }
  // Moves the crop, and gives back what would take it past the edge of the whole view.
  function moveCrop(x, y) {
    const most = 1 - crop.sizeTo;
    crop.xTo = THREE.MathUtils.clamp(x, -most, most);
    crop.yTo = THREE.MathUtils.clamp(y, -most, most);
    return [x - crop.xTo, y - crop.yTo];
  }
  // While zoomed in, a drag slides the crop with the hand; at its edge the head turns.
  function drag(dx, dy) {
    const [w, h] = viewSize;
    const [x, y] = moveCrop(crop.xTo - dx * 2 / w * crop.sizeTo, crop.yTo + dy * 2 / h * crop.sizeTo);
    lookBy(x * w / 2 * 0.004, y * h / 2 * 0.003);
  }
  function zoomBy(factor, pointer) {
    const before = crop.sizeTo;
    crop.sizeTo = THREE.MathUtils.clamp(before / factor, 1 / MAX_ZOOM, 1);
    const change = before - crop.sizeTo;
    if (!change) return;
    settle = DETAIL_WAIT;
    moveCrop(crop.xTo + (pointer?.x ?? 0) * change, crop.yTo + (pointer?.y ?? 0) * change);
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
    const shown = renderer.domElement.height * camera.zoom / (2 * slope(crop.sizeTo)) / CONSOLE.r; // Pixels a metre.
    const needed = crop.sizeTo < 1 / 1.1 ? Math.ceil(shown / (PLANET.tex[0] / PLANET.w) - 0.1) : 1;
    detail = THREE.MathUtils.clamp(needed, least, most);
  }

  // Status screens: Claude Code CLI type on a lit dark-blue panel, with faint scanlines.
  function drawScreen(screen, time) {
    const { ctx, session, live } = screen;
    live.mode = null;
    const [W, H] = STATUS.tex;
    sharpen(screen, W, H);
    verticalFade(ctx, 0, 0, W, H, '#18212f', '#111824');
    if (!session) {
      ctx.fillStyle = INK.faint;
      ctx.font = `24px ${FONT}`;
      drawAgentMark(ctx, 40, H / 2 - 8, 30, { tone: INK.faint });
      ctx.fillText('standing by', 80, H / 2);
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
      drawAgentMark(ctx, 26, 45, 30);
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
      const verb = VERBS[(hash(session.id) + Math.floor(time / 6)) % VERBS.length];
      ctx.font = `18px ${FONT}`;
      drawAgentMark(ctx, 26, 34, 24, { lit: Math.floor(time * 8) % MARK_FACETS });
      ctx.fillStyle = CLAUDE;
      ctx.fillText(`${verb}…`, 58, 40);
      ctx.fillStyle = INK.faint;
      ctx.fillText(`(${Math.floor(time % 60 + 4)}s · esc to interrupt)`, 58 + ctx.measureText(`${verb}… `).width, 40);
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
      radialFade(g, { x: W / 2, y: H / 2, from: H * 0.45, to: H, stops: [[0, 'rgba(0,0,0,0)'], [1, 'rgba(0,0,0,0.28)']], w: W, h: H });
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
    // Top bar: the agent icon, what is tracked, and its place in the list.
    ctx.fillStyle = 'rgba(10,15,24,0.72)';
    ctx.fillRect(0, 0, W, 70);
    ctx.font = `bold ${narrow ? 20 : 26}px ${FONT}`;
    drawAgentMark(ctx, narrow ? 12 : 24, narrow ? 38 : 36, narrow ? 26 : 32);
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
    verticalFade(ctx, left, 0, W - left, H, '#18212f', '#111824');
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
    verticalFade(ctx, 0, 0, W, H, '#1a2332', '#121a26');
    const target = current();
    ctx.font = `bold 28px ${FONT}`;
    drawAgentMark(ctx, 28, 40, 34);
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
  // The desk's status display: sessions by state, in the CLI's type.
  function drawMini(time) {
    const { ctx } = mini;
    const W = 256, H = 192;
    sharpen(mini, W, H);
    ctx.fillStyle = '#121a26'; ctx.fillRect(0, 0, W, H);
    ctx.font = `bold 20px ${FONT}`;
    drawAgentMark(ctx, 10, 23, 25);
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
  const walls = createRoomWalls({
    body, boards, back: BACK, materials: { panel, frame, bezel, rail, cable, shell, led }, tracked: () => targetId,
    tools: { INK, FONT, clip, sharpen, screenCanvas, scanlines },
  });
  const displays = [
    ...walls.displays,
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

  // Sessions: session-board.js chooses the screens. The board and the desk's status display cover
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
  // Parts that set their own colour elsewhere (strips, lamps, screens) are left out. So is the corridor
  // behind the hatch: the rest of the station has its own power.
  const ownColour = new Set([led, launchButtonMaterial, ...buttons.map(button => button.material), ...screens.map(screen => screen.lampMaterial), ...circuits.map(({ panel }) => panel.glass.material)]);
  const surfaces = new Map();
  body.traverse(object => {
    const material = object.isMesh ? object.material : null;
    if (material?.color && !material.transparent && !ownColour.has(material)) surfaces.set(material, material.color.clone());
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
    roomControls.update(delta);
    for (const { material, colour, mode, phase, lit, level } of buttons) {
      const blink = Math.sin(time * 2.2 + phase) > 0;
      const count = state => sessions.some(session => session.state === state);
      const on = lit ? lit() : mode === 'steady' || (mode === 'blink' && blink) || (mode === 'waiting' ? count('waiting') && blink : STATE[mode] && count(mode));
      material.color.copy(colour).multiplyScalar((on ? 1 : level?.() ?? 0.12) * mains);
    }
    ringTexture.rotation = -time * 0.2;
    aimFrustum();
    refreshDisplays(delta, time);
  }
  // Draws the planet feed. The screen it lands on is hidden for that pass.
  let odd = false;
  function render(renderer) {
    if (room.visible) {
      const { width, height } = renderer.domElement, ratio = renderer.getPixelRatio();
      viewSize = [width / ratio, height / ratio];
      fitDetail(frameTime, renderer);
    }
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
    led.visible = !off;
    glow.visible = !off;
    const colour = LIGHTS[mode] ?? LIGHTS.blue;
    stripColour.set(colour); glow.color.set(colour);
    if (power === Infinity) led.color.copy(stripColour);
  }

  const raycaster = new THREE.Raycaster();
  const pickable = [...screens.map(screen => screen.glass), planetScreen.glass, launch.glass, ...walls.glass, ...keys, ...roomControls.plates];
  function hit(pointer) {
    raycaster.setFromCamera(pointer, camera);
    const found = raycaster.intersectObjects(pickable, false)[0];
    if (!found) return null;
    const action = found.object.userData.action;
    if (action.type === 'setting') return { ...action, uv: found.uv };
    const [u, v] = [found.uv.x, 1 - found.uv.y];
    if (['missions', 'notes', 'chart'].includes(action.type)) return walls.hit(action.type, u, v);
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
    // The displays stay too: a merged one loses its place, and the check for what is in view needs that.
    const apart = new Set([...screens.map(screen => screen.spill), planetScreen.spill, ...pickable, ...walls.apart, ...roomControls.moving, ringMesh, ...displays.map(display => display.mesh)]);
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
    place, update, render, drag, zoomBy, setSessions, setLights, setLabels: walls.setLabels, setScreens,
    setDetail(choice) { detailRange = DETAILS[choice] ?? DETAILS.zoom; },
    get visible() { return room.visible; },
    powerOn() { power = -POWER.wait; update(0, clock); },
    show(value) {
      if (value) {
        place();
        look.yaw = look.yawTo = 0; look.pitch = look.pitchTo = REST_PITCH;
        Object.assign(crop, { size: 1, x: 0, y: 0, sizeTo: 1, xTo: 0, yTo: 0 });
        detail = detailRange[0]; settle = 0;
        override = picked = null; page = 0;
        roomControls.sync();
        chooseDefault(); fitCentre(); snap = true; track(0, 0);
        for (const display of displays) refresh(display, clock);
        pose(0); aimFrustum();
      }
      // Leaving mid power-on must not keep the room dark for the next visit.
      power = Infinity;
      energise();
      camera.fov = value ? FOV : savedFov;
      camera.clearViewOffset(); // Also updates the projection.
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
    pick(pointer) { const action = hit(pointer); return action?.type === 'setting' ? roomControls.active(action) : Boolean(action); },
    // The setting, task or note under the pointer, or the setting being turned: { name, value, hint }.
    describe(pointer) {
      const { held } = roomControls;
      if (held) return roomControls.describe({ cell: held }, { x: 1 });
      const action = hit(pointer);
      return action?.type === 'setting' ? roomControls.describe(action, action.uv) : action?.tag ?? null;
    },
    // Takes hold of the knob or lever under the pointer. While it is held, drags go to turnHeld().
    grab(pointer) { const action = hit(pointer); return action?.type === 'setting' && roomControls.grab(action, action.uv); },
    turnHeld(dx, dy, pointer) { raycaster.setFromCamera(pointer, camera); roomControls.dragHeld(dx, dy, raycaster.ray); },
    release() { roomControls.release(); },
    // Runs a click. Returns the task to show when the click leaves the room for a planet.
    click(pointer) {
      const action = hit(pointer);
      if (!action) return null;
      if (action.type === 'setting') { roomControls.press(action, action.uv, raycaster.ray); return null; }
      if (action.type === 'track') targetId = action.taskId;
      if (action.type === 'focus') return action.taskId;
      if (action.type === 'task') { if (!onTask) return action.taskId; onTask(action.taskId); }
      if (action.type === 'note') onNote?.(action.id);
      if (action.type === 'view') onView?.(action.name);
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
