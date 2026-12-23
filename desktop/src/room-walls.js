// The control room's side walls: a mission board with the tasks on the right, a notes board on the
// left, lockers and emergency gear round them, and an airlock door at the back
// between a space suit and a chart of the system. The boards are screens: control-room.js redraws
// one only when its key changes, and sends clicks to `hit`.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const BOARD = { w: 0.456, h: 0.912, tex: [400, 800], z: 0.595, y: 1.66 };
const WALL = 1.61; // The walls' inner face, from the middle of the room.
const SECTIONS = [
  { state: 'in-progress', label: 'IN PROGRESS', colour: '#79bfff', most: 8 },
  { state: 'not-started', label: 'NOT STARTED', colour: '#ffc46b', most: 8 },
  { state: 'completed', label: 'COMPLETED', colour: '#9fe3bf', most: 3 },
];
const HEAD = 74, ROW = 42, SECTION = 48, FOOT = 50; // Drawing units.
// The system chart, from above: tasks in progress on their source's orbit, the ones not started on the belt.
const CHART = { w: 0.62, h: 0.7, tex: [560, 632], x: 280, y: 322, inner: 104, outer: 170, belt: 232 };
export function chartDots(tasks) {
  const rings = [
    { r: CHART.inner, size: 13, colour: '#79bfff', tasks: tasks.filter(task => task.state === 'in-progress' && task.source !== 'ClickUp') },
    { r: CHART.outer, size: 13, colour: '#a2d3ff', tasks: tasks.filter(task => task.state === 'in-progress' && task.source === 'ClickUp') },
    { r: CHART.belt, size: 8, colour: '#8095ac', tasks: tasks.filter(task => task.state === 'not-started') },
  ];
  return rings.flatMap(({ r, size, colour, tasks }, ring) => tasks.map((task, i) => {
    const angle = ring * 2.1 - 0.6 + i / tasks.length * Math.PI * 2;
    return { task, colour, x: CHART.x + Math.cos(angle) * r, y: CHART.y + Math.sin(angle) * r, size: Math.min(size, Math.PI * r / tasks.length * 0.8) };
  }));
}
const CARD = { x: 18, y: 88, w: 176, h: 148, gapX: 12, gapY: 18, columns: 2, rows: 4 };

// Which tasks fit, by section. Rows that a short section does not need go to the longer ones.
export function missionRows(tasks, height = BOARD.tex[1]) {
  const groups = SECTIONS.map(section => ({ ...section, all: tasks.filter(task => task.state === section.state) }));
  const filled = groups.filter(group => group.all.length);
  let room = Math.floor((height - HEAD - FOOT - filled.length * SECTION) / ROW);
  for (const group of filled) group.count = 0;
  for (let added = true; added && room > 0;) {
    added = false;
    for (const group of filled) if (room > 0 && group.count < Math.min(group.all.length, group.most)) { group.count += 1; room -= 1; added = true; }
  }
  const rows = [];
  let y = HEAD;
  for (const group of filled) {
    rows.push({ type: 'section', group, y, h: SECTION });
    y += SECTION;
    for (const task of group.all.slice(0, group.count)) { rows.push({ type: 'task', task, group, y, h: ROW }); y += ROW; }
  }
  return { rows, hidden: tasks.length - filled.reduce((sum, group) => sum + group.count, 0) };
}

export function createRoomWalls({ body, back, materials, boards, tools, tracked }) {
  const { panel, frame, bezel, rail, cable, shell } = materials;
  const { INK, FONT, clip, sharpen, screenCanvas, scanlines } = tools;
  const [W, H] = BOARD.tex;

  // Labels: small raised plates, either engraved metal or a lit display (the Wall labels setting).
  // All of them share one sheet for each style, one mesh for the plates and one for their faces.
  const PLATE = { w: 512, h: 112, ratio: 512 / 112, depth: 0.005 };
  const labels = [], plates = [], faces = [];
  // `z` is the surface that the plate sits on.
  function label(wall, text, x, y, z, width) {
    const height = width / PLATE.ratio;
    wall.updateMatrix();
    plates.push(new THREE.BoxGeometry(width, height, PLATE.depth + 0.002).translate(x, y, z + PLATE.depth / 2 - 0.001).applyMatrix4(wall.matrix));
    faces.push(new THREE.PlaneGeometry(width, height).translate(x, y, z + PLATE.depth + 0.0005).applyMatrix4(wall.matrix));
    labels.push(text);
  }
  function engrave(g, text, y) {
    const { w, h } = PLATE, alarm = text === 'FIRE';
    g.fillStyle = alarm ? '#8e2620' : '#8b95a6'; g.fillRect(0, y, w, h);
    // Brushed metal: fine strokes along the plate, the same each time.
    for (let i = 0; i < h; i++) { const shade = Math.sin(i * 12.9898) * 43758.5453 % 1; g.fillStyle = shade > 0 ? `rgba(255,255,255,${shade * 0.09})` : `rgba(0,0,0,${-shade * 0.09})`; g.fillRect(0, y + i, w, 1); }
    g.strokeStyle = alarm ? '#e9d9d6' : '#2a3242'; g.lineWidth = 3; g.beginPath(); g.roundRect(9, y + 9, w - 18, h - 18, 10); g.stroke();
    for (const x of [34, w - 34]) {
      g.fillStyle = '#4a5466'; g.beginPath(); g.arc(x, y + h / 2, 10, 0, Math.PI * 2); g.fill();
      g.strokeStyle = '#c9d1de'; g.lineWidth = 3; g.beginPath(); g.moveTo(x - 6, y + h / 2 - 5); g.lineTo(x + 6, y + h / 2 + 5); g.stroke();
    }
    // Cut letters: a light lower edge under dark paint.
    g.font = 'bold 72px "DIN Alternate", "Avenir Next Condensed", "Helvetica Neue", Arial, sans-serif'; g.letterSpacing = '4px';
    if (!alarm) { g.fillStyle = 'rgba(255,255,255,0.45)'; g.fillText(text, w / 2, y + h / 2 + 5, w - 110); }
    g.fillStyle = alarm ? '#f6ecea' : '#1b2230'; g.fillText(text, w / 2, y + h / 2 + 3, w - 110);
  }
  function light(g, text, y) {
    const { w, h } = PLATE;
    g.fillStyle = '#232b39'; g.fillRect(0, y, w, h);
    g.fillStyle = '#0b0e14'; g.beginPath(); g.roundRect(10, y + 10, w - 20, h - 20, 8); g.fill();
    g.font = `bold 64px ${FONT}`; g.letterSpacing = '2px';
    g.fillStyle = text === 'FIRE' ? '#ff7a6b' : '#ffb35c'; g.fillText(text, w / 2, y + h / 2 + 3, w - 60);
    g.fillStyle = 'rgba(11,14,20,0.35)'; for (let i = 12; i < h - 12; i += 6) g.fillRect(10, y + i, w - 20, 2);
  }
  const STYLES = {
    plaque: { draw: engrave, plate: bezel, face: map => new THREE.MeshStandardMaterial({ map, roughness: 0.55, metalness: 0.35 }) },
    display: { draw: light, plate: cable, face: map => new THREE.MeshBasicMaterial({ map, toneMapped: false }) },
  };
  let labelPlates, labelFaces;
  function setLabels(name) {
    const style = STYLES[name] ?? STYLES.plaque;
    if (!style.material) {
      const sheet = Object.assign(document.createElement('canvas'), { width: PLATE.w, height: PLATE.h * labels.length });
      const g = sheet.getContext('2d');
      g.textAlign = 'center'; g.textBaseline = 'middle';
      labels.forEach((text, i) => style.draw(g, text, i * PLATE.h));
      const texture = new THREE.CanvasTexture(sheet);
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.anisotropy = 8;
      style.material = style.face(texture);
    }
    labelPlates.material = style.plate;
    labelFaces.material = style.material;
  }
  const red = new THREE.MeshStandardMaterial({ color: 0x9c1f1a, roughness: 0.5, metalness: 0.1 });
  const yellow = new THREE.MeshStandardMaterial({ color: 0xe0a83a, roughness: 0.6, metalness: 0.1 });
  const lens = new THREE.MeshStandardMaterial({ color: 0xdfe9ff, roughness: 0.2, metalness: 0.1 });

  const white = new THREE.MeshStandardMaterial({ color: 0x737e93, roughness: 0.85, metalness: 0.05 });
  const orange = new THREE.MeshStandardMaterial({ color: 0xc4643f, roughness: 0.7, metalness: 0.05 });
  const leaf = new THREE.MeshStandardMaterial({ color: 0x2c6b3d, roughness: 0.8, metalness: 0, side: THREE.DoubleSide });
  const lit = new THREE.MeshBasicMaterial({ color: 0xf3e3cf });
  // Glass is unlit: the lamp by the seat would wash it out. Streaks on it stand for a reflection.
  const dark = new THREE.MeshBasicMaterial({ color: 0x0a101c });
  const sheen = new THREE.MeshBasicMaterial({ color: 0x1a2740 });

  const meshes = {};
  for (const [side, kind] of [[1, 'missions'], [-1, 'notes']]) {
    // In this group x runs along the wall, y is up, and z points into the room. `at` gives the x of
    // a place on the wall from its z in the room.
    const wall = new THREE.Group();
    wall.position.x = side * WALL;
    wall.rotation.y = -side * Math.PI / 2;
    body.add(wall);
    const at = z => side * z;
    const add = (geometry, material, x, y, z) => { const mesh = new THREE.Mesh(geometry, material); mesh.position.set(x, y, z); wall.add(mesh); return mesh; };
    // `z` is where the box's back sits.
    const box = (w, h, d, x, y, z, material) => add(new THREE.BoxGeometry(w, h, d), material, x, y, z + d / 2);
    const stud = (x, y, z) => add(new THREE.CylinderGeometry(0.006, 0.006, 0.005, 6).rotateX(Math.PI / 2), rail, x, y, z);

    // The board: a frame with a screen just proud of it.
    const bx = at(BOARD.z);
    box(BOARD.w + 0.05, BOARD.h + 0.05, 0.022, bx, BOARD.y, 0, frame);
    box(BOARD.w + 0.014, BOARD.h + 0.014, 0.004, bx, BOARD.y, 0.022, cable);
    for (const dx of [-1, 1]) for (const dy of [-1, 1]) stud(bx + dx * (BOARD.w / 2 + 0.016), BOARD.y + dy * (BOARD.h / 2 + 0.016), 0.024);
    const surface = screenCanvas(BOARD.tex);
    const glass = add(new THREE.PlaneGeometry(BOARD.w, BOARD.h), new THREE.MeshBasicMaterial({ map: surface.texture, toneMapped: false }), bx, BOARD.y, 0.028);
    glass.userData.action = { type: kind };
    meshes[kind] = { glass, surface };

    // Lockers below the seam: two in the front bay and a tall one in each bay behind it.
    const locker = (z, y, w, h, name) => {
      const x = at(z), latch = x + w / 2 - 0.045;
      box(w + 0.012, h + 0.012, 0.006, x, y, 0, cable);
      box(w, h, 0.022, x, y, 0.002, panel);
      box(w - 0.06, h - 0.06, 0.004, x, y, 0.024, shell);
      for (const dy of [-1, 1]) box(0.014, 0.05, 0.012, x - w / 2 + 0.004, y + dy * (h / 2 - 0.07), 0.018, rail);
      box(0.034, 0.08, 0.004, latch, y, 0.028, bezel);
      box(0.012, 0.056, 0.014, latch, y, 0.03, rail);
      for (let i = 0; i < 3; i++) box(w * 0.34, 0.006, 0.003, x, y - h / 2 + 0.06 + i * 0.016, 0.028, cable);
      label(wall, name, x, y + h / 2 - 0.08, 0.028, w > 0.4 ? 0.19 : 0.16);
    };
    const first = side > 0 ? 1 : 3;
    locker(0.6, 0.78, 0.46, 0.42, `STORAGE ${first}`);
    locker(0.6, 0.31, 0.46, 0.42, `STORAGE ${first + 1}`);
    locker(1.15, 0.545, 0.34, 0.89, side > 0 ? 'TOOLS' : 'SUITS');
    locker(1.73, 0.545, 0.48, 0.89, side > 0 ? 'STORAGE 5' : 'STORAGE 6');

    // The bay by the back wall: a greenhouse on the right, shelves with spares on the left.
    const sx = at(1.73);
    if (side > 0) {
      box(0.5, 0.74, 0.01, sx, 1.72, 0, panel);
      box(0.5, 0.11, 0.17, sx, 1.4, 0.01, frame);
      box(0.46, 0.012, 0.13, sx, 1.456, 0.03, cable);
      box(0.5, 0.05, 0.17, sx, 2.065, 0.01, frame);
      box(0.42, 0.006, 0.05, sx, 2.038, 0.07, lit);
      for (const dx of [-0.24, 0.24]) box(0.014, 0.6, 0.014, sx + dx, 1.75, 0.16, rail);
      // Each plant is a ring of leaves that lean out, with a few upright ones in the middle.
      [[-0.17, 1], [-0.055, 0.72], [0.06, 1.12], [0.175, 0.85]].forEach(([dx, size], plant) => {
        for (let i = 0; i < 9; i++) {
          const inner = i > 5, length = (inner ? 0.2 : 0.15) * size;
          const shape = new THREE.SphereGeometry(1, 7, 5).scale(0.024 * size, length / 2, 0.005).translate(0, length / 2, 0);
          shape.rotateX(inner ? 0.18 : 0.75).rotateY(i * 2.4 + plant);
          add(shape, leaf, sx + dx, 1.46, 0.095);
        }
      });
      label(wall, 'GREENHOUSE', sx, 1.4, 0.18, 0.19);
    } else {
      box(0.5, 0.92, 0.01, sx, 1.68, 0, panel);
      for (const shelf of [1.26, 1.68]) {
        box(0.5, 0.018, 0.18, sx, shelf, 0.01, frame);
        box(0.492, 0.012, 0.012, sx, shelf + 0.075, 0.174, rail); // Set in from the shelf's edges: flush faces flicker.
        for (const dx of [-0.24, 0.24]) box(0.012, 0.072, 0.012, sx + dx, shelf + 0.045, 0.174, rail);
      }
      const spare = (dx, shelf, w, h, material) => {
        box(w, h, 0.13, sx + dx, shelf + 0.009 + h / 2, 0.025, material);
        box(w + 0.004, 0.008, 0.134, sx + dx, shelf + h * 0.72, 0.024, cable);
        for (const lx of [-0.28, 0.28]) box(0.018, 0.026, 0.006, sx + dx + lx * w, shelf + h * 0.72, 0.156, rail);
      };
      spare(-0.13, 1.26, 0.2, 0.2, bezel); spare(0.1, 1.26, 0.2, 0.15, shell);
      spare(0.1, 1.42, 0.17, 0.11, white);
      spare(-0.1, 1.68, 0.27, 0.17, shell);
      for (const dx of [0.1, 0.19]) {
        add(new THREE.CylinderGeometry(0.038, 0.038, 0.2, 16), white, sx + dx, 1.79, 0.09);
        add(new THREE.CylinderGeometry(0.039, 0.039, 0.025, 16), orange, sx + dx, 1.84, 0.09);
        add(new THREE.CylinderGeometry(0.016, 0.022, 0.03, 12), rail, sx + dx, 1.905, 0.09);
      }
      label(wall, 'SPARES', sx, 2.075, 0.01, 0.17);
    }

    // A short handrail in the back bay.
    const gx = at(1.15);
    const hold = [[-0.14, 0], [-0.14, 0.06], [-0.115, 0.085], [0, 0.085], [0.115, 0.085], [0.14, 0.06], [0.14, 0]].map(([x, z]) => new THREE.Vector3(gx + x, 1.2, z));
    add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(hold), 48, 0.014, 10), rail, 0, 0, 0);
    for (const dx of [-0.14, 0.14]) add(new THREE.CylinderGeometry(0.028, 0.028, 0.01, 16).rotateX(Math.PI / 2), bezel, gx + dx, 1.2, 0.005);

    // Emergency gear above it.
    if (side > 0) {
      const y = 1.68, z = 0.075;
      box(0.17, 0.5, 0.012, gx, y + 0.02, 0, panel);
      add(new THREE.CylinderGeometry(0.052, 0.052, 0.3, 20), red, gx, y - 0.04, z);
      add(new THREE.SphereGeometry(0.052, 20, 8, 0, Math.PI * 2, 0, Math.PI / 2), red, gx, y + 0.11, z);
      add(new THREE.CylinderGeometry(0.054, 0.054, 0.014, 20), cable, gx, y - 0.19, z);
      add(new THREE.CylinderGeometry(0.014, 0.018, 0.05, 10), rail, gx, y + 0.18, z);
      box(0.02, 0.012, 0.1, gx, y + 0.215, z - 0.03, cable);
      box(0.02, 0.01, 0.08, gx, y + 0.19, z + 0.005, rail);
      const hose = new THREE.CatmullRomCurve3([[0.012, 0.185], [0.06, 0.18], [0.082, 0.12], [0.076, 0], [0.068, -0.1]].map(([x, dy]) => new THREE.Vector3(gx + x, y + dy, z)));
      add(new THREE.TubeGeometry(hose, 24, 0.008, 8), cable, 0, 0, 0);
      add(new THREE.CylinderGeometry(0.009, 0.015, 0.05, 10), cable, gx + 0.067, y - 0.12, z);
      for (const dy of [-0.12, 0.05]) {
        add(new THREE.CylinderGeometry(0.055, 0.055, 0.018, 20, 1, true), bezel, gx, y + dy, z);
        box(0.05, 0.018, 0.03, gx, y + dy, 0.008, bezel);
      }
      label(wall, 'FIRE', gx, y + 0.32, 0, 0.16);
    } else {
      const y = 1.86;
      box(0.26, 0.28, 0.07, gx, y, 0, panel);
      box(0.24, 0.26, 0.008, gx, y, 0.07, bezel);
      box(0.24, 0.03, 0.002, gx, y + 0.075, 0.078, yellow);
      box(0.24, 0.03, 0.002, gx, y - 0.075, 0.078, yellow);
      label(wall, 'OXYGEN', gx, y, 0.078, 0.17);
      box(0.07, 0.014, 0.014, gx, y - 0.112, 0.078, rail);
      // A torch in two clips.
      const ty = 1.5;
      add(new THREE.CylinderGeometry(0.017, 0.017, 0.17, 14).rotateZ(Math.PI / 2), cable, gx + 0.02, ty, 0.04);
      add(new THREE.CylinderGeometry(0.026, 0.018, 0.045, 14).rotateZ(Math.PI / 2), yellow, gx - 0.087, ty, 0.04);
      add(new THREE.CylinderGeometry(0.022, 0.022, 0.004, 14).rotateZ(Math.PI / 2), lens, gx - 0.111, ty, 0.04);
      for (const dx of [-0.03, 0.07]) box(0.016, 0.046, 0.05, gx + dx, ty, 0, bezel);
    }
  }

  // The airlock door in the middle of the back wall, closed. In this group z points into the room.
  {
    const wall = new THREE.Group();
    wall.position.z = back;
    wall.rotation.y = Math.PI;
    body.add(wall);
    const add = (geometry, material, x, y, z) => { const mesh = new THREE.Mesh(geometry, material); mesh.position.set(x, y, z); wall.add(mesh); return mesh; };
    const box = (w, h, d, x, y, z, material) => add(new THREE.BoxGeometry(w, h, d), material, x, y, z + d / 2);
    const disc = (radius, depth, x, y, z, material, sides = 40) => add(new THREE.CylinderGeometry(radius, radius, depth, sides).rotateX(Math.PI / 2), material, x, y, z + depth / 2);
    // An upright plate with cut corners.
    const outline = (Kind, w, h, cut) => new Kind([[-w, cut - h], [cut - w, -h], [w - cut, -h], [w, cut - h], [w, h - cut], [w - cut, h], [cut - w, h], [-w, h - cut]].map(([x, y]) => new THREE.Vector2(x, y)));
    const plate = (w, h, cut, depth, y, z, material, hole) => {
      const shape = outline(THREE.Shape, w / 2, h / 2, cut);
      if (hole) shape.holes.push(outline(THREE.Path, hole.w / 2, hole.h / 2, hole.cut));
      const bevel = 0.008;
      return add(new THREE.ExtrudeGeometry(shape, { depth: depth - bevel, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 1 }), material, 0, y, z);
    };
    const y = 1.07;
    plate(0.98, 2.1, 0.16, 0.06, y, 0, frame, { w: 0.82, h: 1.94, cut: 0.12 });
    plate(0.84, 1.96, 0.12, 0.018, y, 0, cable);
    plate(0.796, 1.916, 0.112, 0.036, y, 0, panel);
    // Raised panels above and below the handle.
    plate(0.62, 0.72, 0.07, 0.012, 1.58, 0.036, shell);
    plate(0.62, 0.62, 0.07, 0.012, 0.5, 0.036, shell);
    for (let i = 0; i < 4; i++) box(0.3, 0.008, 0.003, 0, 0.32 + i * 0.022, 0.048, cable);
    // The porthole.
    disc(0.19, 0.014, 0, 1.6, 0.046, bezel);
    add(new THREE.TorusGeometry(0.145, 0.014, 10, 48), frame, 0, 1.6, 0.06);
    disc(0.14, 0.003, 0, 1.6, 0.06, dark);
    for (const [x, long, wide] of [[-0.035, 0.2, 0.022], [0.005, 0.22, 0.008]]) add(new THREE.PlaneGeometry(wide, long).rotateZ(-0.6), sheen, x, 1.6, 0.0635);
    for (let i = 0; i < 8; i++) { const a = (i + 0.5) * Math.PI / 4; disc(0.006, 0.005, Math.cos(a) * 0.174, 1.6 + Math.sin(a) * 0.174, 0.06, rail, 6); }
    // Lever handle, hinges, and bolts in the frame.
    box(0.17, 0.11, 0.01, 0.27, 1.02, 0.036, bezel);
    disc(0.03, 0.035, 0.32, 1.02, 0.046, rail, 20);
    add(new THREE.CapsuleGeometry(0.012, 0.15, 6, 12).rotateZ(Math.PI / 2), rail, 0.25, 1.02, 0.084);
    for (const hinge of [0.4, 1.07, 1.74]) {
      box(0.09, 0.1, 0.012, -0.375, hinge, 0.036, bezel);
      add(new THREE.CylinderGeometry(0.014, 0.014, 0.13, 14), rail, -0.41, hinge, 0.062);
    }
    for (const x of [-0.45, 0.45]) for (const at of [0.3, 0.8, 1.34, 1.84]) disc(0.007, 0.005, x, at, 0.06, rail, 6);
    box(0.7, 0.012, 0.06, 0, 0, 0.06, rail);
    label(wall, 'AIRLOCK', 0, 2.23, 0, 0.3);

    // Left of the door: a space suit on its rack.
    {
      const x = -0.99, front = 0.17;
      const at = (dx, y, dz = 0) => new THREE.Vector3(x + dx, y, front + dz);
      const limb = (from, to, radius, material) => {
        const way = to.clone().sub(from), shape = new THREE.CapsuleGeometry(radius, way.length(), 6, 16);
        const mesh = add(shape, material, 0, 0, 0);
        mesh.position.copy(from).add(to).multiplyScalar(0.5);
        mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), way.normalize());
      };
      const cuff = (from, to, radius, material, share) => {
        const way = to.clone().sub(from), mesh = add(new THREE.CylinderGeometry(radius, radius, 0.03, 20), material, 0, 0, 0);
        mesh.position.copy(from).addScaledVector(way, share);
        mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), way.normalize());
      };
      plate(0.68, 1.98, 0.1, 0.014, 1.08, 0, panel).position.x = x;
      box(0.05, 1.5, 0.03, x, 0.95, 0.014, bezel);
      box(0.36, 0.52, 0.09, x, 1.32, 0.04, bezel); // Life support, on the back.
      const round = (radius, sx, sy, sz, y, z, material) => add(new THREE.SphereGeometry(radius, 24, 16).scale(sx, sy, sz), material, x, y, z);
      round(0.2, 1, 1.2, 0.68, 1.32, front, white);
      round(0.17, 1, 0.85, 0.75, 1.04, front, white);
      add(new THREE.CylinderGeometry(0.168, 0.168, 0.035, 28).scale(1, 1, 0.76), bezel, x, 1.12, front);
      add(new THREE.CylinderGeometry(0.115, 0.125, 0.035, 28), rail, x, 1.565, front);
      round(0.15, 1, 1, 1, 1.69, front, white);
      // The visor is a cap of a slightly larger sphere, with a rim along its edge.
      const visor = (radius, edge, ...part) => new THREE.SphereGeometry(radius, 40, 16, ...part, edge).rotateX(Math.PI / 2 + 0.08);
      add(visor(0.154, 0.92, 0, Math.PI * 2, 0), dark, x, 1.69, front);
      add(visor(0.1555, 0.16, 3.6, 1.1, 0.56), sheen, x, 1.69, front);
      add(new THREE.TorusGeometry(Math.sin(0.92) * 0.154, 0.009, 10, 48).translate(0, 0, Math.cos(0.92) * 0.154).rotateX(0.08), bezel, x, 1.69, front);
      box(0.17, 0.12, 0.045, x, 1.33, front + 0.115, bezel);
      for (const dx of [-0.05, 0, 0.05]) disc(0.013, 0.012, x + dx, 1.35, front + 0.16, dx ? rail : orange, 14);
      box(0.11, 0.012, 0.004, x, 1.305, front + 0.16, cable);
      for (const side of [-1, 1]) {
        const shoulder = at(side * 0.185, 1.44), elbow = at(side * 0.255, 1.19, 0.015), wrist = at(side * 0.245, 0.97, 0.05);
        limb(shoulder, elbow, 0.066, white); limb(elbow, wrist, 0.056, white);
        cuff(shoulder, elbow, 0.07, orange, 0.42); cuff(elbow, wrist, 0.062, rail, 0.95);
        limb(at(side * 0.245, 0.92, 0.055), at(side * 0.24, 0.87, 0.06), 0.045, bezel);
        const hip = at(side * 0.09, 0.92), knee = at(side * 0.1, 0.6, 0.015), ankle = at(side * 0.1, 0.3);
        limb(hip, knee, 0.086, white); limb(knee, ankle, 0.074, white);
        cuff(hip, knee, 0.09, orange, 0.45); cuff(knee, ankle, 0.082, rail, 0.93);
        limb(at(side * 0.1, 0.2, -0.02), at(side * 0.1, 0.19, 0.07), 0.062, bezel);
        box(0.13, 0.03, 0.24, x + side * 0.1, 0.13, front - 0.1, cable);
        // Rack arms under the shoulders.
        box(0.03, 0.03, 0.13, x + side * 0.13, 1.52, 0.014, rail);
      }
      box(0.5, 0.03, 0.3, x, 0.1, 0.01, frame);
      label(wall, 'SUIT 1', x, 1.965, 0.014, 0.18);
    }

    // Right of the door: the chart, with the airlock's pressure panel and an air vent below.
    {
      const x = 0.99, y = 1.68;
      box(CHART.w + 0.05, CHART.h + 0.05, 0.022, x, y, 0, frame);
      box(CHART.w + 0.014, CHART.h + 0.014, 0.004, x, y, 0.022, cable);
      for (const dx of [-1, 1]) for (const dy of [-1, 1]) disc(0.006, 0.005, x + dx * (CHART.w / 2 + 0.016), y + dy * (CHART.h / 2 + 0.016), 0.022, rail, 6);
      const surface = screenCanvas(CHART.tex);
      const glass = add(new THREE.PlaneGeometry(CHART.w, CHART.h), new THREE.MeshBasicMaterial({ map: surface.texture, toneMapped: false }), x, y, 0.028);
      glass.userData.action = { type: 'chart' };
      meshes.chart = { glass, surface };

      box(0.56, 0.26, 0.03, x, 0.84, 0, panel);
      label(wall, 'PRESSURE', x + 0.1, 0.905, 0.03, 0.18);
      disc(0.085, 0.014, x - 0.16, 0.84, 0.03, bezel);
      disc(0.072, 0.002, x - 0.16, 0.84, 0.044, dark);
      for (let i = 0; i < 9; i++) { const a = -0.7 + i * 0.57; add(new THREE.PlaneGeometry(0.004, 0.014).translate(0, 0.06, 0).rotateZ(Math.PI / 2 - a), i > 6 ? orange : white, x - 0.16, 0.84, 0.0465); }
      add(new THREE.PlaneGeometry(0.005, 0.055).translate(0, 0.024, 0).rotateZ(-0.35), lit, x - 0.16, 0.84, 0.047);
      disc(0.01, 0.006, x - 0.16, 0.84, 0.046, rail, 16);
      for (const dx of [0.02, 0.1, 0.18]) { disc(0.024, 0.01, x + dx, 0.815, 0.03, bezel, 20); disc(0.016, 0.016, x + dx, 0.815, 0.03, dx > 0.15 ? red : rail, 20); }
      box(0.56, 0.42, 0.02, x, 0.42, 0, frame);
      box(0.5, 0.36, 0.004, x, 0.42, 0.02, cable);
      for (let i = 0; i < 9; i++) { const mesh = box(0.49, 0.026, 0.006, x, 0.26 + i * 0.04, 0.026, panel); mesh.rotation.x = 0.5; }
    }
  }

  const taskAction = task => {
    const { label } = SECTIONS.find(section => section.state === task.state);
    return { type: 'task', taskId: task.id, tag: { name: task.title, value: label[0] + label.slice(1).toLowerCase(), hint: 'Click to open' } };
  };
  function header(ctx, title, count) {
    ctx.fillStyle = '#121a26'; ctx.fillRect(0, 0, W, H);
    ctx.font = `bold 28px ${FONT}`; ctx.fillStyle = INK.text; ctx.fillText(title, 20, 46);
    ctx.textAlign = 'right'; ctx.fillStyle = INK.faint; ctx.fillText(String(count), W - 20, 46); ctx.textAlign = 'left';
    ctx.fillStyle = INK.rule; ctx.fillRect(20, 62, W - 40, 2);
  }
  function footer(ctx, text) {
    ctx.font = `19px ${FONT}`; ctx.fillStyle = INK.faint; ctx.fillText(text, 20, H - 18);
  }

  labelPlates = new THREE.Mesh(mergeGeometries(plates));
  // Each face shows its own row of the sheet.
  faces.forEach(({ attributes: { uv } }, row) => { for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - (row + 1 - uv.getY(i)) / labels.length); });
  labelFaces = new THREE.Mesh(mergeGeometries(faces));
  body.add(labelPlates, labelFaces);
  setLabels('plaque');

  function drawMissions() {
    const { surface } = meshes.missions, { ctx } = surface;
    sharpen(surface, W, H);
    const tasks = boards.tasks(), { rows, hidden } = missionRows(tasks), here = tracked();
    header(ctx, 'MISSIONS', tasks.length);
    for (const { type, group, task, y } of rows) {
      if (type === 'section') {
        ctx.font = `bold 19px ${FONT}`; ctx.fillStyle = group.colour;
        ctx.fillText(group.label, 20, y + 34);
        ctx.textAlign = 'right'; ctx.fillText(String(group.all.length), W - 20, y + 34); ctx.textAlign = 'left';
        continue;
      }
      if (task.id === here) { ctx.fillStyle = 'rgba(121,191,255,0.14)'; ctx.fillRect(12, y + 2, W - 24, ROW - 4); }
      ctx.fillStyle = group.colour; ctx.fillRect(20, y + 9, 4, ROW - 18);
      ctx.font = `23px ${FONT}`; ctx.fillStyle = group.state === 'completed' ? INK.dim : INK.text;
      ctx.fillText(clip(ctx, task.title, W - 58), 36, y + 29);
    }
    if (!tasks.length) { ctx.font = `23px ${FONT}`; ctx.fillStyle = INK.dim; ctx.fillText('No tasks yet', 20, 120); }
    footer(ctx, hidden ? `+${hidden} more in Tasks` : 'Open Tasks');
    scanlines(ctx, W, H);
    surface.texture.needsUpdate = true;
  }

  function drawChart() {
    const { surface } = meshes.chart, { ctx } = surface, [w, h] = CHART.tex;
    sharpen(surface, w, h);
    const tasks = boards.tasks(), here = tracked(), dots = chartDots(tasks);
    ctx.fillStyle = '#0f1622'; ctx.fillRect(0, 0, w, h);
    ctx.font = `bold 26px ${FONT}`; ctx.fillStyle = INK.text; ctx.fillText('SYSTEM CHART', 22, 44);
    ctx.lineWidth = 2; ctx.strokeStyle = INK.rule;
    for (const radius of [CHART.inner, CHART.outer]) { ctx.beginPath(); ctx.arc(CHART.x, CHART.y, radius, 0, Math.PI * 2); ctx.stroke(); }
    ctx.setLineDash([3, 9]); ctx.beginPath(); ctx.arc(CHART.x, CHART.y, CHART.belt, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = '#24467c'; ctx.beginPath(); ctx.arc(CHART.x, CHART.y, 42, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#b6d4ff'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(CHART.x, CHART.y, 52, 0, Math.PI * 2); ctx.stroke();
    for (const { task, colour, x, y, size } of dots) {
      ctx.fillStyle = colour; ctx.beginPath(); ctx.arc(x, y, size, 0, Math.PI * 2); ctx.fill();
      if (task.id === here) { ctx.strokeStyle = '#ffb898'; ctx.beginPath(); ctx.arc(x, y, size + 8, 0, Math.PI * 2); ctx.stroke(); }
    }
    ctx.font = `19px ${FONT}`;
    const current = tasks.find(task => task.id === here);
    ctx.fillStyle = current ? '#ffb898' : INK.faint;
    ctx.fillText(clip(ctx, current ? `Tracking ${current.title}` : `${dots.length} planets`, w - 44), 22, h - 22);
    scanlines(ctx, w, h);
    surface.texture.needsUpdate = true;
  }

  // Pinned notes first, then the latest edits. With more notes than places, the footer says so.
  const shown = () => [...boards.notes()].sort((a, b) => b.pinned - a.pinned || b.edited - a.edited).slice(0, CARD.columns * CARD.rows);
  const place = i => [CARD.x + (i % CARD.columns) * (CARD.w + CARD.gapX), CARD.y + Math.floor(i / CARD.columns) * (CARD.h + CARD.gapY)];
  function lines(ctx, text, width, most) {
    const out = [];
    let line = '';
    for (const word of text.split(/\s+/).filter(Boolean)) {
      const longer = line ? `${line} ${word}` : word;
      if (line && ctx.measureText(longer).width > width) { out.push(line); line = word; } else line = longer;
      if (out.length === most) break;
    }
    if (line && out.length < most) out.push(line);
    else if (out.length === most && line) out[most - 1] += '…';
    return out.map(item => clip(ctx, item, width));
  }
  function drawNotes() {
    const { surface } = meshes.notes, { ctx } = surface;
    sharpen(surface, W, H);
    const total = boards.notes().length, notes = shown();
    header(ctx, 'NOTES', total);
    for (let i = 0; i < CARD.columns * CARD.rows; i++) {
      const [x, y] = place(i), note = notes[i];
      if (note) {
        ctx.fillStyle = '#202b3f'; ctx.beginPath(); ctx.roundRect(x, y, CARD.w, CARD.h, 6); ctx.fill();
        ctx.fillStyle = note.colour; ctx.fillRect(x, y + 6, 5, CARD.h - 12);
        ctx.font = `bold 19px ${FONT}`; ctx.fillStyle = INK.text;
        const title = lines(ctx, note.title, CARD.w - 30, 2);
        title.forEach((line, n) => ctx.fillText(line, x + 17, y + 38 + n * 23));
        ctx.font = `16px ${FONT}`; ctx.fillStyle = INK.dim;
        lines(ctx, note.body, CARD.w - 30, 4 - title.length).forEach((line, n) => ctx.fillText(line, x + 17, y + 42 + title.length * 23 + n * 20));
      } else {
        ctx.strokeStyle = INK.rule; ctx.lineWidth = 2; ctx.setLineDash([7, 7]);
        ctx.beginPath(); ctx.roundRect(x + 1, y + 1, CARD.w - 2, CARD.h - 2, 6); ctx.stroke(); ctx.setLineDash([]);
      }
      // The clip that holds the card. A pinned note's clip has the note's colour.
      ctx.fillStyle = note ? (note.pinned ? note.colour : '#8e98aa') : INK.rule;
      ctx.beginPath(); ctx.roundRect(x + CARD.w / 2 - 20, y - 6, 40, 13, 4); ctx.fill();
    }
    footer(ctx, total > notes.length ? `+${total - notes.length} more in Notes` : total ? 'Open Notes' : 'No notes yet. Open Notes');
    scanlines(ctx, W, H);
    surface.texture.needsUpdate = true;
  }

  return {
    setLabels,
    apart: [labelPlates, labelFaces], // Their material changes, so they stay out of the merged parts.
    glass: [meshes.missions.glass, meshes.notes.glass, meshes.chart.glass],
    displays: [
      { mesh: meshes.missions.glass, key: () => JSON.stringify([boards.tasks(), tracked()]), draw: drawMissions },
      { mesh: meshes.chart.glass, key: () => JSON.stringify([boards.tasks(), tracked()]), draw: drawChart },
      { mesh: meshes.notes.glass, key: () => JSON.stringify([boards.notes().length, shown()]), draw: drawNotes },
    ],
    // What a click on a board does. `u` and `v` run from its top left corner.
    hit(kind, u, v) {
      if (kind === 'chart') {
        const x = u * CHART.tex[0], y = v * CHART.tex[1];
        const near = chartDots(boards.tasks()).map(dot => ({ dot, away: Math.hypot(dot.x - x, dot.y - y) })).sort((a, b) => a.away - b.away)[0];
        return near && near.away < near.dot.size + 10 ? taskAction(near.dot.task) : null;
      }
      const x = u * W, y = v * H;
      if (y < HEAD - 8 || y > H - FOOT) return { type: 'view', name: kind === 'missions' ? 'tasks' : 'notes' };
      if (kind === 'missions') {
        const row = missionRows(boards.tasks()).rows.find(item => item.type === 'task' && y >= item.y && y < item.y + item.h);
        return row ? taskAction(row.task) : null;
      }
      const note = shown().find((item, i) => { const [cx, cy] = place(i); return x >= cx && x < cx + CARD.w && y >= cy - 6 && y < cy + CARD.h; });
      return note ? { type: 'note', id: note.id, tag: { name: note.title, value: note.pinned ? 'Pinned note' : 'Note', hint: 'Click to open' } } : null;
    },
  };
}
