// The control room's panels: switches, knobs, levers and keys for the settings in room-settings.js.
// Every panel is a group whose x runs to the canvas's right, y up the canvas and z out of the face,
// so the stencilling and the hardware share one set of canvas coordinates. Moving parts are
// instanced and all the readouts of a panel share one texture, which keeps the draw calls low.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { verticalFade } from './canvas-paint.js';

const SWEEP = THREE.MathUtils.degToRad(270); // A knob's travel, centred on straight up.
const CELL = { knob: -4, readout: 46, label: -46 }; // Canvas offsets from a cell's centre.
const WINDOW = { w: 92, h: 24, detail: 3 };
const LEVER = { grip: 0.034, travel: 0.55 }; // Short enough that a raised lever does not cover its label.
const DRAG_STEP = 26; // Pixels of drag for one knob position.
const INK = { on: '#9fe3bf', value: '#ffb898', off: '#5d687b' };

export function createRoomControls({ settings, materials, font, stencil, canvasTexture, legendTexture, lamps, buttons, agentState }) {
  const { frame, bezel, rail, rubber, white, led } = materials;
  const panels = [];
  const controls = [];
  const plates = []; // What the pointer hits: one invisible plate for each control.
  const moving = new Set(); // Parts that must not be merged with the fixed ones.

  const knobCap = new THREE.CylinderGeometry(0.019, 0.022, 0.018, 20).rotateX(Math.PI / 2).translate(0, 0, 0.009);
  const pointerMark = new THREE.BoxGeometry(0.004, 0.018, 0.003).translate(0, 0.009, 0.0185);
  const collar = new THREE.CylinderGeometry(0.011, 0.013, 0.012, 12).rotateX(Math.PI / 2).translate(0, 0, 0.006);
  const bat = mergeGeometries([
    new THREE.CylinderGeometry(0.0052, 0.0032, 0.03, 8).rotateX(Math.PI / 2).translate(0, 0, 0.015),
    new THREE.SphereGeometry(0.0062, 10, 8).translate(0, 0, 0.03),
  ]);
  const angleOf = state => state.count > 1 ? (0.5 - state.index / (state.count - 1)) * SWEEP : SWEEP / 2;

  // The corners of a shape, moved inside it so that a screw keeps the same distance to both edges.
  function insetCorners(corners, distance) {
    const count = corners.length;
    return corners.map(([x, y], i) => {
      const toward = ([px, py]) => { const long = Math.hypot(px - x, py - y); return [(px - x) / long, (py - y) / long]; };
      const [a, b] = [toward(corners[(i + 1) % count]), toward(corners[(i + count - 1) % count])];
      const across = Math.abs(a[0] * b[1] - a[1] * b[0]);
      return [x + (a[0] + b[0]) * distance / across, y + (a[1] + b[1]) * distance / across];
    });
  }
  // A flat face with these corners. The canvas keeps its size and place on it.
  function cutFace(corners, width, height) {
    const geometry = new THREE.ShapeGeometry(new THREE.Shape(corners.map(({ x, y }) => new THREE.Vector2(x, y))));
    const { position, uv } = geometry.attributes;
    for (let i = 0; i < position.count; i++) uv.setXY(i, position.getX(i) / width + 0.5, position.getY(i) / height + 0.5);
    return geometry;
  }

  // Draws a panel's groups and adds their hardware. `groups` holds { name, x, y, w, h, columns, scale,
  // controls } in canvas pixels; a group with no controls is only a frame. `outline` gives the face
  // another shape than the whole canvas, as corners in canvas pixels.
  function build({ px, width, parent, position, tilt = 0, turn, outline, groups, decorate }) {
    const unit = width / px[0]; // Metres for each canvas pixel.
    const group = new THREE.Group();
    group.position.copy(position);
    if (turn) group.quaternion.copy(turn); else group.rotation.x = tilt;
    parent.add(group);
    const point = (x, y, z = 0) => new THREE.Vector3((x - px[0] / 2) * unit, (px[1] / 2 - y) * unit, z);
    const own = [];
    for (const box of groups) {
      const rows = Math.ceil(box.controls.length / box.columns);
      const [cw, ch] = [box.w / box.columns, box.h / rows];
      box.controls.forEach((control, i) => {
        own.push({
          control, scale: box.scale, w: cw, h: ch,
          x: box.x + cw * (i % box.columns + 0.5), y: box.y + ch * (Math.floor(i / box.columns) + 0.5) + 7 * box.scale,
          state: null, at: null, to: 0,
        });
      });
    }
    const face = canvasTexture(...px, (g, W, H) => {
      verticalFade(g, 0, 0, W, H, '#2c333f', '#232934');
      for (const [x, y] of outline ? insetCorners(outline, 24) : [[14, 14], [14, H - 14], [W - 14, 14], [W - 14, H - 14]]) {
        g.fillStyle = '#1a1f28'; g.beginPath(); g.arc(x, y, 8, 0, Math.PI * 2); g.fill();
        g.fillStyle = '#4a5363'; g.beginPath(); g.arc(x, y, 6, 0, Math.PI * 2); g.fill();
      }
      for (const box of groups) {
        const size = 21 * Math.min(box.scale, 1.3);
        g.strokeStyle = stencil; g.lineWidth = 3; g.strokeRect(box.x, box.y, box.w, box.h);
        g.font = `bold ${size}px ${font}`; g.textAlign = 'center';
        const across = g.measureText(box.name).width + 18;
        g.fillStyle = '#29303b'; g.fillRect(box.x + box.w / 2 - across / 2, box.y - size * 0.6, across, size * 1.2);
        g.fillStyle = stencil; g.fillText(box.name, box.x + box.w / 2, box.y + size * 0.36);
      }
      for (const cell of own) stencilCell(g, cell);
      decorate?.(g, W, H);
    }, { detail: 2 });
    const plane = new THREE.Mesh(outline ? cutFace(outline.map(([x, y]) => point(x, y)), width, px[1] * unit) : new THREE.PlaneGeometry(width, px[1] * unit), new THREE.MeshStandardMaterial({ map: face, roughness: 0.75, metalness: 0.25 }));
    group.add(plane);

    const panel = { group, unit, px, point, cells: own, atlas: null, knobs: null, bats: null };
    const add = (geometry, material, x, y, scale = 1, z = 0) => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.copy(point(x, y, z)); mesh.scale.setScalar(scale);
      group.add(mesh);
      return mesh;
    };
    for (const cell of own) {
      const { control, x, y, scale } = cell;
      cell.size = scale * unit / 0.00125; // Hardware follows the lettering; 1.25 mm a pixel is full size.
      const plate = add(new THREE.PlaneGeometry(cell.w * unit, cell.h * unit), white, x, y, 1, 0.02);
      plate.visible = false; // The raycaster still finds it.
      plate.userData.action = { type: 'setting', cell };
      plates.push(plate);
      cell.panel = panel;
      controls.push(cell);
      if (control.kind === 'knob') add(knobCap, bezel, x, y + CELL.knob * scale, cell.size);
      if (control.kind === 'toggle') add(collar, bezel, x, y + CELL.knob * scale, cell.size);
      if (control.kind === 'key' || control.kind === 'lamp') {
        const side = 0.062 * cell.size;
        add(new THREE.BoxGeometry(side * 1.18, side * 1.18, 0.012), frame, x, y, 1, 0.006);
        const colour = new THREE.Color(control.kind === 'lamp' ? lamps[control.colour] : lamps.green);
        const material = new THREE.MeshBasicMaterial({ map: legendTexture(control.label, ''), color: colour, toneMapped: false });
        moving.add(add(new THREE.PlaneGeometry(side, side), material, x, y, 1, 0.0125));
        const phase = (x * 7 + y) % 6;
        if (control.kind === 'lamp') buttons.push({ material, colour, mode: control.state, phase });
        else buttons.push({ material, colour, phase, lit: () => cell.state?.lit, level: () => cell.state?.off ? 0.06 : 0.3 });
      }
      if (control.kind === 'lever') {
        const lever = new THREE.Group();
        const shaft = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.016, LEVER.grip), rail);
        shaft.position.z = LEVER.grip / 2;
        const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.075, 14).rotateZ(Math.PI / 2), rubber);
        const band = new THREE.Mesh(new THREE.CylinderGeometry(0.0165, 0.0165, 0.008, 14).rotateZ(Math.PI / 2), led);
        grip.position.z = band.position.z = LEVER.grip;
        lever.add(shaft, grip, band);
        for (const part of lever.children) moving.add(part);
        group.add(lever);
        cell.lever = lever;
      }
    }
    const instances = (kind, geometry, material) => {
      const list = own.filter(cell => cell.control.kind === kind);
      if (!list.length) return;
      const mesh = new THREE.InstancedMesh(geometry, material, list.length);
      mesh.frustumCulled = false;
      list.forEach((cell, i) => { cell.mesh = mesh; cell.instance = i; });
      moving.add(mesh);
      group.add(mesh);
    };
    instances('knob', pointerMark, white);
    instances('toggle', bat, rail);
    addReadouts(panel);
    panels.push(panel);
    return panel;
  }

  const slotOf = cell => { const h = cell.h - 96 * cell.scale; return { top: cell.y - h / 2 - 6 * cell.scale, h }; };
  function stencilCell(g, { control, x, y, scale, w, h }) {
    const cell = { y, h, scale };
    g.textAlign = 'center';
    if (control.kind === 'key' || control.kind === 'lamp') return; // The cap carries the legend.
    const labelY = control.kind === 'lever' ? y - h / 2 + 32 * scale : y + CELL.label * scale;
    g.font = `bold ${15 * scale}px ${font}`; g.fillStyle = stencil; g.fillText(control.label, x, labelY);
    g.strokeStyle = '#aab3c2'; g.lineWidth = 2 * scale;
    const ky = y + CELL.knob * scale;
    if (control.kind === 'knob') {
      for (let t = 0; t <= 8; t++) {
        const a = -SWEEP / 2 + t / 8 * SWEEP;
        g.beginPath(); g.moveTo(x + Math.sin(a) * 23 * scale, ky - Math.cos(a) * 23 * scale); g.lineTo(x + Math.sin(a) * 28 * scale, ky - Math.cos(a) * 28 * scale); g.stroke();
      }
    }
    if (control.kind === 'toggle') {
      g.beginPath(); g.moveTo(x - 24 * scale, ky - 14 * scale); g.lineTo(x - 14 * scale, ky - 14 * scale); g.moveTo(x + 14 * scale, ky - 14 * scale); g.lineTo(x + 24 * scale, ky - 14 * scale); g.stroke();
    }
    if (control.kind === 'lever') {
      const slot = slotOf(cell);
      g.fillStyle = '#0d1016'; g.fillRect(x - 13 * scale, slot.top, 26 * scale, slot.h);
      g.strokeStyle = '#596274'; g.strokeRect(x - 13 * scale, slot.top, 26 * scale, slot.h);
      for (let t = 0; t <= 6; t++) {
        const ty = slot.top + slot.h * (0.5 + LEVER.travel * (t / 6 - 0.5));
        g.beginPath(); g.moveTo(x + 18 * scale, ty); g.lineTo(x + (t % 3 ? 25 : 32) * scale, ty); g.stroke();
      }
    }
  }

  // The value windows: one canvas for the panel and one mesh with a quad for each control.
  function addReadouts(panel) {
    const shown = panel.cells.filter(cell => ['knob', 'toggle', 'lever'].includes(cell.control.kind));
    if (!shown.length) return;
    const [columns, W, H] = [4, WINDOW.w * WINDOW.detail, WINDOW.h * WINDOW.detail];
    const rows = Math.ceil(shown.length / columns);
    const canvas = Object.assign(document.createElement('canvas'), { width: columns * W, height: rows * H });
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 4;
    const quads = shown.map((cell, i) => {
      const { x, y, scale, h, control } = cell;
      const [column, row] = [i % columns, Math.floor(i / columns)];
      cell.window = { x: column * W, y: row * H };
      const quad = new THREE.PlaneGeometry(WINDOW.w * scale * panel.unit, WINDOW.h * scale * panel.unit);
      const uv = quad.attributes.uv;
      for (let v = 0; v < uv.count; v++) uv.setXY(v, (column + uv.getX(v)) / columns, 1 - (row + 1 - uv.getY(v)) / rows);
      const at = panel.point(x, control.kind === 'lever' ? y + h / 2 - 30 * scale : y + CELL.readout * scale, 0.004);
      return quad.translate(at.x, at.y, at.z);
    });
    const mesh = new THREE.Mesh(mergeGeometries(quads), new THREE.MeshBasicMaterial({ map: texture, toneMapped: false }));
    moving.add(mesh);
    panel.group.add(mesh);
    panel.atlas = { ctx: canvas.getContext('2d'), texture, W, H };
  }
  function drawReadout({ panel, window, state, control }) {
    const { ctx: g, texture, W, H } = panel.atlas;
    const text = control.kind === 'toggle' && !state.off ? (state.on ? 'ON' : 'OFF') : state.text;
    g.save();
    g.beginPath(); g.rect(window.x, window.y, W, H); g.clip();
    g.fillStyle = '#080b11'; g.fillRect(window.x, window.y, W, H);
    g.strokeStyle = '#3a4354'; g.lineWidth = 4; g.strokeRect(window.x + 2, window.y + 2, W - 4, H - 4);
    g.fillStyle = state.off || (control.kind === 'toggle' && !state.on) ? INK.off : control.kind === 'toggle' ? INK.on : INK.value;
    g.textAlign = 'center';
    let size = 46;
    g.font = `bold ${size}px ${font}`;
    const wide = g.measureText(text).width;
    if (wide > W - 20) { size = Math.max(28, size * (W - 20) / wide); g.font = `bold ${size}px ${font}`; }
    g.fillText(text, window.x + W / 2, window.y + H / 2 + size * 0.36);
    g.restore();
    texture.needsUpdate = true;
  }

  const matrix = new THREE.Matrix4(), turnBy = new THREE.Quaternion(), size = new THREE.Vector3();
  const axis = { x: new THREE.Vector3(1, 0, 0), z: new THREE.Vector3(0, 0, 1) };
  function placePart(cell) {
    const { panel, control, x, y, scale } = cell;
    if (cell.lever) {
      const slot = slotOf(cell);
      cell.lever.position.copy(panel.point(x, slot.top + slot.h * (0.5 - LEVER.travel * (cell.at - 0.5))));
      return;
    }
    if (control.kind === 'knob') turnBy.setFromAxisAngle(axis.z, cell.at); else turnBy.setFromAxisAngle(axis.x, cell.at);
    const lift = control.kind === 'toggle' ? 0.011 * cell.size : 0;
    cell.mesh.setMatrixAt(cell.instance, matrix.compose(panel.point(x, y + CELL.knob * scale, lift), turnBy, size.setScalar(cell.size)));
    cell.mesh.instanceMatrix.needsUpdate = true;
  }
  // Reads the settings again and redraws only what changed.
  function sync() {
    for (const cell of controls) {
      if (cell.control.kind === 'lamp') continue;
      const state = settings.read(cell.control);
      const key = JSON.stringify(state);
      if (key === cell.key) continue;
      cell.key = key; cell.state = state;
      const { kind } = cell.control;
      if (kind === 'knob') cell.to = angleOf(state);
      if (kind === 'toggle') cell.to = state.on ? -0.62 : 0.62;
      if (kind === 'lever') cell.to = state.ratio;
      if (cell.at === null && kind !== 'key') { cell.at = cell.to; placePart(cell); }
      if (cell.window) drawReadout(cell);
    }
  }
  let wait = 0;
  function update(delta) {
    if ((wait -= delta) <= 0) { wait = 0.2; sync(); }
    const k = 1 - Math.exp(-delta * 22);
    for (const cell of controls) {
      if (cell.at === null || cell.at === cell.to) continue;
      cell.at += (cell.to - cell.at) * k;
      if (Math.abs(cell.to - cell.at) < 0.002) cell.at = cell.to;
      placePart(cell);
    }
  }

  // A lever follows the pointer: the point on the plane of its grip, along the slot.
  const plane = new THREE.Plane(), spot = new THREE.Vector3(), normal = new THREE.Vector3();
  function slideTo(cell, ray) {
    const { group, unit, px } = cell.panel;
    const height = LEVER.grip;
    normal.set(0, 0, 1).transformDirection(group.matrixWorld);
    plane.setFromNormalAndCoplanarPoint(normal, group.localToWorld(spot.set(0, 0, height)));
    if (!ray.intersectPlane(plane, spot)) return;
    group.worldToLocal(spot);
    const slot = slotOf(cell);
    const ratio = 0.5 + (0.5 - (px[1] / 2 - spot.y / unit - slot.top) / slot.h) / LEVER.travel;
    settings.slide(cell.control, ratio);
    sync();
  }

  let held = null;
  return {
    build, sync, update, plates, moving, controls,
    // Takes hold of a knob or a lever, so a drag moves it and not the view.
    grab({ cell }, uv) {
      const { kind } = cell.control;
      if (cell.state?.off || (kind !== 'lever' && (kind !== 'knob' || Math.abs(uv.x - 0.5) > 0.32 || Math.abs(uv.y - 0.5) > 0.28))) return false;
      held = { cell, travel: 0, steps: 0, before: settings.value(cell.control) };
      return true;
    },
    dragHeld(dx, dy, ray) {
      if (!held) return;
      if (held.cell.control.kind === 'lever') { slideTo(held.cell, ray); return; }
      held.travel += dx - dy;
      const steps = Math.trunc(held.travel / DRAG_STEP);
      if (steps === held.steps) return;
      settings.turn(held.cell.control, steps - held.steps, { commit: false });
      held.steps = steps;
      sync();
    },
    release() {
      if (held && settings.value(held.cell.control) !== held.before) settings.commit(held.cell.control);
      held = null;
    },
    get held() { return held?.cell ?? null; },
    // A click: the left half of a knob goes back and the right half goes on.
    press({ cell }, uv, ray) {
      const { control, state } = cell;
      if (state?.off) return;
      if (control.kind === 'toggle') settings.flip(control);
      if (control.kind === 'knob') settings.turn(control, uv.x < 0.5 ? -1 : 1, { around: true });
      if (control.kind === 'lever') { slideTo(cell, ray); settings.commit(control); }
      if (control.kind === 'key') settings.open(control);
      sync();
    },
    active: ({ cell }) => cell.control.kind !== 'lamp' && !cell.state?.off,
    // The tag beside the pointer: the setting's name, its value, and what a click does.
    describe({ cell }, uv) {
      const { control, state } = cell;
      const { name, kind } = control;
      if (kind === 'lamp') { const n = agentState(control.state); return { name, value: `${n} ${n === 1 ? 'session' : 'sessions'}`, hint: '' }; }
      if (!state || state.off) return { name, value: 'Not available now', hint: '' };
      if (kind === 'toggle') return { name, value: state.on ? 'On' : 'Off', hint: `Click to turn ${state.on ? 'off' : 'on'}` };
      if (kind === 'lever') return { name, value: state.text, hint: 'Drag to change' };
      if (kind === 'key') return { name, value: control.source ? (state.lit ? 'Connected' : 'Not connected') : '', hint: 'Click to open in Settings' };
      if (state.count < 2) return { name, value: state.full, hint: 'No other option' };
      if (held) return { name, value: state.full, hint: '' };
      return { name, value: state.full, hint: uv.x < 0.5 ? `◀ ${settings.peek(control, -1)}` : `${settings.peek(control, 1)} ▶` };
    },
  };
}
