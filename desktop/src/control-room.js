// The agent control room: a small mission-control module beside the station that you stand in.
// A bank of chunky terminals curves around you, one per agent session, written like the Claude
// Code CLI. A wide window above them looks out on the real system. Drag to look around.
// See DISCUSSION.md, "Agents".
import * as THREE from 'three';

const S = 0.1; // Room units are metres; one metre is a tenth of a scene unit.
const EYE = new THREE.Vector3(0, 1.5, 2.3);
const WINDOW = { x: 2.3, bottom: 2.05, top: 3.45, z: -2.6 };
const SLOTS = 7;
const FOV = 62; // Wider than the overview, so the room feels like a room.
const REST_AIM = THREE.MathUtils.degToRad(3); // Seated view: screens below, window above.
const SCREEN = { w: 0.6, h: 0.45 };
const TEX = { w: 640, h: 480 };
const STATE = {
  working: { colour: '#79bfff', label: 'WORKING' },
  waiting: { colour: '#ffc46b', label: 'WAITING ON YOU' },
  done: { colour: '#9fe3bf', label: 'DONE' },
  failed: { colour: '#ff8a8a', label: 'FAILED' },
};
const CLAUDE = '#d97757'; // The CLI's accent.
const SPINNER = ['·', '✢', '✳', '✶', '✻', '✽', '✻', '✶', '✳', '✢'];
const VERBS = ['Thinking', 'Reading', 'Pondering', 'Tracing', 'Weighing', 'Drafting'];
const FONT = '"SF Mono", Menlo, "JetBrains Mono", ui-monospace, monospace';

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

export function createControlRoom({ scene, camera, station, centre, glowTexture }) {
  const room = new THREE.Group();
  room.visible = false;
  scene.add(room);
  const body = new THREE.Group();
  body.scale.setScalar(S);
  room.add(body);
  const hull = new THREE.MeshStandardMaterial({ color: 0x0a0f18, roughness: 0.8, metalness: 0.7, flatShading: true });
  const trim = new THREE.MeshStandardMaterial({ color: 0x161d2a, roughness: 0.6, metalness: 0.7, flatShading: true });
  const bezel = new THREE.MeshStandardMaterial({ color: 0x262b36, roughness: 0.75, metalness: 0.3, flatShading: true });
  const glowLine = new THREE.MeshBasicMaterial({ color: 0x79bfff, transparent: true, opacity: 0.55 });
  const box = (w, h, d, x, y, z, material = hull) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
    mesh.position.set(x, y, z);
    body.add(mesh);
    return mesh;
  };
  // Shell: floor, ceiling, back and side walls, and a front wall framed round the window.
  box(6.4, 0.1, 6, 0, -0.05, 0.2);
  box(6.4, 0.1, 6, 0, 3.95, 0.2);
  box(6.4, 4, 0.1, 0, 1.95, 3.2);
  for (const side of [-1, 1]) box(0.1, 4, 6, side * 3.2, 1.95, 0.2);
  box(6.4, WINDOW.bottom, 0.12, 0, WINDOW.bottom / 2, WINDOW.z);
  box(6.4, 4 - WINDOW.top, 0.12, 0, (4 + WINDOW.top) / 2, WINDOW.z);
  for (const side of [-1, 1]) box(3.2 - WINDOW.x, WINDOW.top - WINDOW.bottom, 0.12, side * (3.2 + WINDOW.x) / 2, (WINDOW.top + WINDOW.bottom) / 2, WINDOW.z);
  // Window frame: a lit strip along the sill and struts, mission-control style.
  box(WINDOW.x * 2, 0.04, 0.05, 0, WINDOW.bottom + 0.02, WINDOW.z + 0.08, glowLine);
  for (const x of [-WINDOW.x, -WINDOW.x / 3, WINDOW.x / 3, WINDOW.x]) box(0.07, WINDOW.top - WINDOW.bottom, 0.1, x, (WINDOW.top + WINDOW.bottom) / 2, WINDOW.z + 0.04, trim);
  // Ceiling light strips and wall ribs.
  for (const x of [-1.6, 0, 1.6]) box(0.08, 0.03, 4.6, x, 3.88, 0.4, new THREE.MeshBasicMaterial({ color: 0x9cc8ff, transparent: true, opacity: 0.35 }));
  for (const z of [-1.2, 0.4, 2]) for (const side of [-1, 1]) box(0.14, 3.9, 0.14, side * 3.12, 1.95, z, trim);

  // A curved desk around you, with one terminal per slot standing on it.
  const arc = i => THREE.MathUtils.degToRad(-66 + i * (132 / (SLOTS - 1)));
  const deskRadius = 1.95;
  for (let i = 0; i < SLOTS; i++) {
    const a = arc(i);
    const desk = box(0.92, 0.08, 0.62, EYE.x + Math.sin(a) * deskRadius, 0.92, EYE.z - Math.cos(a) * deskRadius, trim);
    desk.rotation.y = -a;
    const leg = box(0.9, 0.9, 0.06, EYE.x + Math.sin(a) * (deskRadius + 0.26), 0.45, EYE.z - Math.cos(a) * (deskRadius + 0.26));
    leg.rotation.y = -a;
  }
  const canvasFor = () => Object.assign(document.createElement('canvas'), { width: TEX.w, height: TEX.h });
  const screens = [];
  for (let i = 0; i < SLOTS; i++) {
    const a = arc(i);
    const unit = new THREE.Group();
    unit.position.set(EYE.x + Math.sin(a) * (deskRadius + 0.12), 1.3, EYE.z - Math.cos(a) * (deskRadius + 0.12));
    unit.rotation.y = -a;
    // A chunky CRT case: deeper at the back, a thick bezel round the glass.
    const caseMesh = new THREE.Mesh(new THREE.BoxGeometry(SCREEN.w + 0.12, SCREEN.h + 0.12, 0.34), bezel);
    // The unit's +z faces you; the case runs back from the glass.
    caseMesh.position.z = -0.17;
    const back = new THREE.Mesh(new THREE.BoxGeometry(SCREEN.w * 0.7, SCREEN.h * 0.7, 0.2), bezel);
    back.position.z = -0.42;
    const canvas = canvasFor();
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 4;
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(SCREEN.w, SCREEN.h), new THREE.MeshBasicMaterial({ map: texture }));
    glass.position.z = 0.005;
    // Screen glow spills onto the desk.
    const spill = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture, color: 0x79bfff, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
    spill.scale.set(1.3, 0.9, 1);
    spill.position.set(0, -0.32, 0.05);
    unit.add(caseMesh, back, glass, spill);
    unit.rotateX(THREE.MathUtils.degToRad(-8));
    body.add(unit);
    glass.userData.slot = i;
    screens.push({ unit, glass, canvas, ctx: canvas.getContext('2d'), texture, spill, session: null, key: '', log: [], nextLine: 2 + i * 0.7 });
  }
  const light = new THREE.PointLight(0x9cc8ff, 0.6, 0.9, 2);
  light.position.set(0, 3.2 * S, 0.6 * S);
  room.add(light);

  // Place the module just off the station on the side that faces the system, its window aimed at
  // the core. The eye looks up a little at the window, so the room tips to put the core in it.
  const stationAt = new THREE.Vector3();
  function place() {
    station.getWorldPosition(stationAt);
    const toCentre = centre.clone().sub(stationAt).normalize();
    room.position.copy(stationAt).addScaledVector(toCentre, 1.6);
    room.lookAt(room.position.clone().multiplyScalar(2).sub(centre));
    const windowMid = new THREE.Vector3(0, (WINDOW.top + WINDOW.bottom) / 2, WINDOW.z);
    const toWindow = windowMid.sub(EYE);
    room.rotateX(-Math.atan2(toWindow.y, -toWindow.z));
    room.updateMatrixWorld(true);
  }

  // Free look from a fixed seat: yaw and pitch, eased, within the room.
  const look = { yaw: 0, pitch: 0, yawTo: 0, pitchTo: 0 };
  const eyeWorld = new THREE.Vector3();
  const lookAt = new THREE.Vector3();
  const roomUp = new THREE.Vector3();
  const baseTilt = () => { const toWindow = new THREE.Vector3(0, (WINDOW.top + WINDOW.bottom) / 2, WINDOW.z).sub(EYE); return Math.atan2(toWindow.y, -toWindow.z); };
  function pose(delta) {
    const k = 1 - Math.exp(-delta * 8);
    look.yaw += (look.yawTo - look.yaw) * k;
    look.pitch += (look.pitchTo - look.pitch) * k;
    eyeWorld.copy(EYE).multiplyScalar(S);
    room.localToWorld(eyeWorld);
    const pitch = baseTilt() + look.pitch;
    lookAt.set(Math.sin(look.yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(look.yaw) * Math.cos(pitch)).multiplyScalar(S).add(EYE.clone().multiplyScalar(S));
    room.localToWorld(lookAt);
    roomUp.set(0, 1, 0).applyQuaternion(room.quaternion);
    camera.position.copy(eyeWorld);
    camera.up.copy(roomUp);
    camera.lookAt(lookAt);
  }
  function drag(dx, dy) {
    look.yawTo = THREE.MathUtils.clamp(look.yawTo - dx * 0.004, -1.25, 1.25);
    look.pitchTo = THREE.MathUtils.clamp(look.pitchTo + dy * 0.003, -0.8, 0.25);
  }

  // Terminals: Claude Code CLI style, on a dark CRT with scanlines and a soft vignette.
  function drawScreen(screen, time) {
    const { ctx, session } = screen;
    const W = TEX.w, H = TEX.h;
    ctx.fillStyle = '#0a0e14';
    ctx.fillRect(0, 0, W, H);
    if (!session) {
      ctx.fillStyle = '#2a3446';
      ctx.font = `22px ${FONT}`;
      ctx.fillText(screen.overflow ? `+${screen.overflow} more sessions` : 'NO SIGNAL', 40, H / 2);
    } else {
      const state = STATE[session.state];
      // Header: the CLI mark, the session, and a state lamp.
      ctx.font = `bold 22px ${FONT}`;
      ctx.fillStyle = CLAUDE;
      ctx.fillText('✻', 28, 46);
      ctx.fillStyle = '#e6e8ee';
      ctx.fillText(clip(ctx, session.title, W - 300), 60, 46);
      const blink = session.state === 'waiting' ? 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(time * 3)) : 1;
      ctx.globalAlpha = blink;
      ctx.fillStyle = state.colour;
      ctx.beginPath(); ctx.arc(W - 36, 38, 9, 0, Math.PI * 2); ctx.fill();
      ctx.font = `bold 18px ${FONT}`;
      ctx.textAlign = 'right';
      ctx.fillText(state.label, W - 56, 44);
      ctx.textAlign = 'left';
      // A band in the state's colour along the top: the screen's state from across the room.
      ctx.fillRect(0, 0, W, 8);
      ctx.globalAlpha = 1;
      ctx.font = `15px ${FONT}`;
      ctx.fillStyle = '#7d8799';
      ctx.fillText(clip(ctx, `${session.taskName ?? 'No task'} · ${session.repo} · ${session.elapsed}`, W - 56), 28, 76);
      ctx.strokeStyle = '#2a3446';
      ctx.beginPath(); ctx.moveTo(28, 92); ctx.lineTo(W - 28, 92); ctx.stroke();
      // Transcript: the last lines that fit, newest at the bottom.
      const lineHeight = 26;
      const spare = session.state === 'working' ? 2 : 0;
      const rows = Math.floor((H - 120) / lineHeight) - spare;
      const shown = screen.log.slice(-rows);
      let y = 124;
      ctx.font = `17px ${FONT}`;
      for (const line of shown) {
        drawLine(ctx, line, y, W);
        y += lineHeight;
      }
      if (session.state === 'working') {
        const glyph = SPINNER[Math.floor(time * 8) % SPINNER.length];
        const verb = VERBS[(hash(session.id) + Math.floor(time / 6)) % VERBS.length];
        ctx.fillStyle = CLAUDE;
        ctx.fillText(`${glyph} ${verb}…`, 28, y + 8);
        ctx.fillStyle = '#7d8799';
        ctx.fillText(`(${Math.floor(time % 60 + 4)}s · esc to interrupt)`, 28 + ctx.measureText(`${glyph} ${verb}… `).width, y + 8);
      }
    }
    // CRT: scanlines, a vignette and a faint curved sheen.
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    for (let line = 0; line < H; line += 3) ctx.fillRect(0, line, W, 1);
    const vignette = ctx.createRadialGradient(W / 2, H / 2, H * 0.3, W / 2, H / 2, H * 0.85);
    vignette.addColorStop(0, 'rgba(0,0,0,0)');
    vignette.addColorStop(1, 'rgba(0,0,0,0.6)');
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, W, H);
    screen.texture.needsUpdate = true;
  }
  function clip(ctx, text, width) {
    if (ctx.measureText(text).width <= width) return text;
    while (text.length > 1 && ctx.measureText(text + '…').width > width) text = text.slice(0, -1);
    return text + '…';
  }
  function drawLine(ctx, line, y, W) {
    const max = W - 70;
    if (line.kind === 'prompt') {
      ctx.fillStyle = '#1c2330';
      ctx.fillRect(22, y - 19, W - 44, 26);
      ctx.fillStyle = '#9aa3b5';
      ctx.fillText(clip(ctx, `> ${line.text}`, max), 32, y);
    } else if (line.kind === 'tool') {
      ctx.fillStyle = '#e6e8ee';
      ctx.fillText('⏺', 28, y);
      const paren = line.text.indexOf('(');
      ctx.font = `bold 17px ${FONT}`;
      const name = paren > 0 ? line.text.slice(0, paren) : line.text;
      ctx.fillText(name, 54, y);
      const nameWidth = ctx.measureText(name).width;
      ctx.font = `17px ${FONT}`;
      ctx.fillStyle = '#9aa3b5';
      if (paren > 0) ctx.fillText(clip(ctx, line.text.slice(paren), max - nameWidth - 30), 54 + nameWidth, y);
    } else if (line.kind === 'result') {
      ctx.fillStyle = '#7d8799';
      ctx.fillText(clip(ctx, `  ⎿  ${line.text}`, max), 28, y);
    } else if (line.kind === 'ask') {
      ctx.fillStyle = STATE.waiting.colour;
      ctx.fillText(clip(ctx, line.text, max), 28, y);
    } else if (line.kind === 'choice') {
      ctx.fillStyle = '#e6e8ee';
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

  // Sessions: waiting first, so the screens straight ahead hold what needs you.
  function setSessions(sessions, taskName) {
    const order = { waiting: 0, failed: 1, working: 2, done: 3 };
    const sorted = [...sessions].sort((a, b) => order[a.state] - order[b.state] || a.started - b.started);
    // Centre-out seat order: the middle screen first, then alternating either side.
    const seats = [3, 2, 4, 1, 5, 0, 6];
    const overflow = Math.max(0, sorted.length - SLOTS);
    for (const screen of screens) { screen.session = null; screen.overflow = 0; }
    sorted.slice(0, overflow ? SLOTS - 1 : SLOTS).forEach((session, i) => {
      const screen = screens[seats[i]];
      const minutes = Math.max(0, Math.round((Date.now() - session.started) / 60000));
      screen.session = { ...session, taskName: taskName(session.taskId), elapsed: minutes < 60 ? `${minutes}m` : `${Math.floor(minutes / 60)}h ${minutes % 60}m` };
      const key = `${session.id}:${session.state}`;
      if (screen.key !== key) { screen.key = key; screen.log = demoLog(session); }
    });
    if (overflow) screens[seats[SLOTS - 1]].overflow = overflow + 1;
    for (const screen of screens) if (!screen.session) screen.key = '';
  }

  let redraw = 0;
  function update(delta, time) {
    if (!room.visible) return;
    pose(delta);
    for (const screen of screens) {
      const state = screen.session?.state;
      screen.spill.material.opacity = state ? 0.16 : 0.03;
      screen.spill.material.color.set(state ? STATE[state].colour : '#79bfff');
      // Working sessions keep writing: a new tool call now and then.
      if (state === 'working') {
        screen.nextLine -= delta;
        if (screen.nextLine <= 0) {
          const [call, result] = TOOL_POOL[Math.floor(Math.random() * TOOL_POOL.length)];
          screen.log.push({ kind: 'tool', text: call }, { kind: 'result', text: result });
          screen.log = screen.log.slice(-40);
          screen.nextLine = 3 + Math.random() * 4;
        }
      }
    }
    // Screens redraw a few times a second: enough for the spinner, cheap on the GPU.
    redraw -= delta;
    if (redraw <= 0) { redraw = 0.12; for (const screen of screens) drawScreen(screen, time); }
  }

  const raycaster = new THREE.Raycaster();
  const savedFov = camera.fov;
  return {
    place, update, drag, setSessions,
    get visible() { return room.visible; },
    show(value) {
      if (value) { place(); look.yaw = look.yawTo = 0; look.pitch = look.pitchTo = REST_AIM - baseTilt(); for (const screen of screens) drawScreen(screen, 0); }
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
    pick(pointer) {
      raycaster.setFromCamera(pointer, camera);
      const slot = raycaster.intersectObjects(screens.map(screen => screen.glass), false)[0]?.object.userData.slot;
      return slot === undefined ? null : screens[slot].session;
    },
  };
}
