// The control room's side walls: a mission board with the tasks on the right, a notes board on the
// left, lockers and emergency gear round them, and an airlock hatch at the back
// between a space suit and a chart of the system. The boards are screens: control-room.js redraws
// one only when its key changes, and sends clicks to `hit`.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createDecals, needleAngle } from './room-decals.js';
import { buildSuit } from './room-suit.js';
import { buildCorridor } from './room-corridor.js';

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
  const { panel, frame, bezel, rail, cable, shell, led } = materials;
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
    const { w, h } = PLATE;
    g.fillStyle = '#8b95a6'; g.fillRect(0, y, w, h);
    // Brushed metal: fine strokes along the plate, the same each time.
    for (let i = 0; i < h; i++) { const shade = Math.sin(i * 12.9898) * 43758.5453 % 1; g.fillStyle = shade > 0 ? `rgba(255,255,255,${shade * 0.09})` : `rgba(0,0,0,${-shade * 0.09})`; g.fillRect(0, y + i, w, 1); }
    g.strokeStyle = '#2a3242'; g.lineWidth = 3; g.beginPath(); g.roundRect(9, y + 9, w - 18, h - 18, 10); g.stroke();
    for (const x of [34, w - 34]) {
      g.fillStyle = '#4a5466'; g.beginPath(); g.arc(x, y + h / 2, 10, 0, Math.PI * 2); g.fill();
      g.strokeStyle = '#c9d1de'; g.lineWidth = 3; g.beginPath(); g.moveTo(x - 6, y + h / 2 - 5); g.lineTo(x + 6, y + h / 2 + 5); g.stroke();
    }
    // Cut letters: a light lower edge under dark paint.
    g.font = 'bold 72px "DIN Alternate", "Avenir Next Condensed", "Helvetica Neue", Arial, sans-serif'; g.letterSpacing = '4px';
    g.fillStyle = 'rgba(255,255,255,0.45)'; g.fillText(text, w / 2, y + h / 2 + 5, w - 110);
    g.fillStyle = '#1b2230'; g.fillText(text, w / 2, y + h / 2 + 3, w - 110);
  }
  function light(g, text, y) {
    const { w, h } = PLATE;
    g.fillStyle = '#232b39'; g.fillRect(0, y, w, h);
    g.fillStyle = '#0b0e14'; g.beginPath(); g.roundRect(10, y + 10, w - 20, h - 20, 8); g.fill();
    g.font = `bold 64px ${FONT}`; g.letterSpacing = '2px';
    g.fillStyle = '#ffb35c'; g.fillText(text, w / 2, y + h / 2 + 3, w - 60);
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
  const green = new THREE.MeshStandardMaterial({ color: 0x2a6b45, roughness: 0.6, metalness: 0.1 });
  const redLeaf = new THREE.MeshStandardMaterial({ color: 0x5c2a3c, roughness: 0.8, metalness: 0, side: THREE.DoubleSide });
  const grow = new THREE.MeshBasicMaterial({ color: 0xe58fd0 });
  const ready = new THREE.MeshBasicMaterial({ color: 0x6fd08c });
  const amber = new THREE.MeshBasicMaterial({ color: 0xffb35c });
  const film = new THREE.MeshBasicMaterial({ color: 0xe9a8dc, transparent: true, opacity: 0.07, depthWrite: false, side: THREE.DoubleSide });
  const decals = createDecals(), { print, material: ink } = decals;

  const reflection = new THREE.MeshBasicMaterial({ color: 0xcfe0ff, transparent: true, opacity: 0.05, depthWrite: false });
  const meshes = {};
  let corridor;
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

    // A locker's handle: a screwed plate and a pull bar with a dark grip. Magnets hold the door shut, so it
    // has no latch.
    const round = (radius, depth, x, y, z, material, sides = 20) => add(new THREE.CylinderGeometry(radius, radius, depth, sides).rotateX(Math.PI / 2), material, x, y, z + depth / 2);
    const pull = new THREE.CatmullRomCurve3([[0.031, 0], [0.031, 0.005], [0.0285, 0.0105], [0.022, 0.012], [-0.022, 0.012], [-0.0285, 0.0105], [-0.031, 0.005], [-0.031, 0]].map(([y, z]) => new THREE.Vector3(0, y, z)), false, 'catmullrom', 0.3);
    const FACE = 0.0205, RIM = 0.0265; // How far a door's inner panel and its frame stand out from the wall.
    const handle = (x, y) => {
      box(0.042, 0.105, 0.0025, x, y, FACE - 0.001, cable);
      add(new RoundedBoxGeometry(0.037, 0.1, 0.005, 2, 0.002), bezel, x, y, FACE + 0.0025);
      for (const dx of [-0.0135, 0.0135]) for (const dy of [-0.044, 0.044]) round(0.003, 0.0015, x + dx, y + dy, FACE + 0.0045, rail, 6);
      for (const dy of [-0.031, 0.031]) round(0.0085, 0.0025, x, y + dy, FACE + 0.004, rail);
      add(new THREE.TubeGeometry(pull, 28, 0.0044, 10), rail, x, y, FACE + 0.005);
      add(new THREE.CylinderGeometry(0.0058, 0.0058, 0.032, 14), cable, x, y, FACE + 0.017);
      for (const dy of [-0.0165, 0.0165]) add(new THREE.CylinderGeometry(0.0064, 0.0064, 0.0025, 14), bezel, x, y + dy, FACE + 0.017);
    };
    // A door's frame: one piece with round corners and bevelled edges, open in the middle.
    const doorFrame = (w, h) => {
      const outline = (path, w, h, r) => {
        path.moveTo(-w / 2 + r, -h / 2); path.lineTo(w / 2 - r, -h / 2); path.quadraticCurveTo(w / 2, -h / 2, w / 2, -h / 2 + r);
        path.lineTo(w / 2, h / 2 - r); path.quadraticCurveTo(w / 2, h / 2, w / 2 - r, h / 2); path.lineTo(-w / 2 + r, h / 2);
        path.quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - r); path.lineTo(-w / 2, -h / 2 + r); path.quadraticCurveTo(-w / 2, -h / 2, -w / 2 + r, -h / 2);
        return path;
      };
      const bevel = 0.0025, shape = outline(new THREE.Shape(), w - bevel * 2, h - bevel * 2, 0.008);
      shape.holes.push(outline(new THREE.Path(), w - 0.06 + bevel * 2, h - 0.06 + bevel * 2, 0.014));
      return new THREE.ExtrudeGeometry(shape, { depth: RIM - 0.002 - bevel, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, curveSegments: 5 });
    };
    // Pressed vents: a dark slot under a small sloping hood.
    const louvres = (x, y, w) => {
      for (let i = 0; i < 4; i++) {
        box(w + 0.004, 0.008, 0.001, x, y - 0.0025 + i * 0.017, FACE - 0.0002, cable);
        add(new RoundedBoxGeometry(w + 0.008, 0.0095, 0.003, 1, 0.0012), panel, x, y + 0.0045 + i * 0.017, FACE + 0.0022).rotation.x = -0.5;
      }
    };
    // Lockers below the seam: two in the front bay and a tall one in each bay behind it.
    const locker = (z, y, w, h, name) => {
      const x = at(z), left = x - w / 2;
      box(w + 0.012, h + 0.012, 0.006, x, y, 0, cable);
      add(doorFrame(w, h), panel, x, y, 0.002);
      box(w - 0.05, h - 0.05, FACE - 0.004, x, y, 0.004, shell);
      for (const dx of [-1, 1]) for (const dy of [-1, 1]) round(0.0035, 0.0018, x + dx * (w / 2 - 0.015), y + dy * (h / 2 - 0.015), RIM - 0.0004, rail, 6);
      // Hinges: a screwed leaf, and a barrel in three parts on the door's edge.
      for (const dy of [-1, 1]) {
        const hinge = y + dy * (h / 2 - 0.075);
        box(0.022, 0.05, 0.002, left + 0.014, hinge, RIM - 0.0004, bezel);
        for (const d of [-0.015, 0.015]) round(0.0028, 0.0015, left + 0.017, hinge + d, RIM + 0.0012, rail, 6);
        add(new THREE.CylinderGeometry(0.0052, 0.0052, 0.056, 14), cable, left + 0.001, hinge, RIM);
        for (const d of [-0.0195, 0, 0.0195]) add(new THREE.CylinderGeometry(0.0062, 0.0062, 0.0175, 14), rail, left + 0.001, hinge + d, RIM);
      }
      handle(x + w / 2 - 0.052, y);
      louvres(x, y - h / 2 + 0.052, w * 0.34);
      if (h > 0.6) louvres(x, y + h / 2 - 0.185, w * 0.34);
      label(wall, name, x, y + h / 2 - 0.08, FACE, w > 0.4 ? 0.19 : 0.16);
    };
    const first = side > 0 ? 1 : 3;
    locker(0.6, 0.78, 0.46, 0.42, `STORAGE ${first}`);
    locker(0.6, 0.31, 0.46, 0.42, `STORAGE ${first + 1}`);
    locker(1.15, 0.545, 0.34, 0.89, side > 0 ? 'TOOLS' : 'SUITS');
    locker(1.73, 0.545, 0.48, 0.89, side > 0 ? 'STORAGE 5' : 'STORAGE 6');

    // A soft bag or a rounded case. `z` is where its back sits.
    const soft = (w, h, d, x, y, z, material, radius = 0.02) => add(new RoundedBoxGeometry(w, h, d, 3, radius), material, x, y, z + d / 2);
    const card = (name, w, h, x, y, z) => add(print(name, new THREE.PlaneGeometry(w, h)), ink, x, y, z);

    // The bay by the back wall: a plant growth unit on the right, shelves with spares on the left.
    const sx = at(1.73);
    if (side > 0) {
      box(0.5, 0.74, 0.01, sx, 1.72, 0, panel);
      box(0.5, 0.11, 0.2, sx, 1.4, 0.01, frame);
      // The lamp head: rows of pink and white lights under a deep hood.
      box(0.5, 0.07, 0.2, sx, 2.055, 0.01, frame);
      box(0.46, 0.006, 0.16, sx, 2.018, 0.03, cable);
      for (let i = 0; i < 9; i++) for (let row = 0; row < 3; row++) box(0.026, 0.004, 0.012, sx - 0.2 + i * 0.05, 2.0135, 0.055 + row * 0.045, (i + row) % 3 ? grow : lit);
      for (const dx of [-0.235, 0.235]) box(0.014, 0.565, 0.014, sx + dx, 1.7375, 0.18, rail);
      // A clear curtain round the plants keeps the air moist.
      add(new THREE.PlaneGeometry(0.455, 0.56), film, sx, 1.738, 0.187);
      for (const y of [1.6, 1.74, 1.88]) box(0.456, 0.004, 0.004, sx, y, 0.185, rail);
      // Each plant grows from a fabric pillow with a slit: green lettuce, and two red ones.
      [[-0.165, 1, leaf], [-0.055, 0.8, redLeaf], [0.055, 1.08, leaf], [0.165, 0.86, redLeaf]].forEach(([dx, size, colour], plant) => {
        soft(0.1, 0.034, 0.13, sx + dx, 1.468, 0.03, white, 0.014);
        for (let ring = 0; ring < 3; ring++) for (let i = 0; i < 7; i++) {
          const length = (0.13 - ring * 0.022) * size, lean = 1.0 - ring * 0.36;
          // A broad leaf with a wavy edge that curls out at the tip.
          const shape = new THREE.PlaneGeometry(0.085 * size, length, 4, 5).translate(0, length / 2, 0), { position } = shape.attributes;
          for (let v = 0; v < position.count; v++) {
            const along = position.getY(v) / length, across = position.getX(v) / (0.0425 * size), wide = Math.sin(Math.PI * (0.12 + along * 0.8)) ** 0.7;
            position.setXYZ(v, position.getX(v) * wide, position.getY(v), along * along * 0.035 * size + across * across * -0.012 + Math.sin(along * 9 + across * 5 + i) * 0.004 * Math.abs(across));
          }
          shape.rotateX(lean).rotateY(i * Math.PI * 2 / 7 + ring * 0.45 + plant);
          shape.computeVertexNormals();
          add(shape, colour, sx + dx, 1.482, 0.095);
        }
      });
      card('planter', 0.1254, 0.0364, sx - 0.165, 1.4, 0.2105);
      // The day counter: two digits of seven bars. A crop takes 28 days, then the next one starts.
      const now = new Date(), day = Math.floor(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 864e5) % 28 + 1;
      box(0.106, 0.05, 0.008, sx - 0.028, 1.4, 0.21, bezel);
      box(0.096, 0.04, 0.002, sx - 0.028, 1.4, 0.2175, dark);
      card('day', 0.036, 0.018, sx - 0.054, 1.4, 0.2205);
      // Bars, in order: top, upper right, lower right, bottom, lower left, upper left, middle.
      const bars = [[0, 1, 0], [1, 0.5, 1], [1, -0.5, 1], [0, -1, 0], [-1, -0.5, 1], [-1, 0.5, 1], [0, 0, 0]];
      const digits = ['1111110', '0110000', '1101101', '1111001', '0110011', '1011011', '1011111', '1110000', '1111111', '1111011'];
      [...String(day).padStart(2, '0')].forEach((digit, i) => bars.forEach(([dx, dy, upright], bar) => {
        const on = digits[digit][bar] === '1', y = dy * 0.0125;
        box(upright ? 0.0026 : 0.0105, upright ? 0.0098 : 0.0026, 0.0015, sx - 0.018 + i * 0.022 + dx * 0.0067 + y * 0.12, 1.4 + y, 0.219, on ? amber : sheen);
      }));
      // Water: a filler cap and a small switch.
      for (const [dx, radius, material] of [[0.1, 0.02, rail], [0.17, 0.012, ready]]) add(new THREE.CylinderGeometry(radius, radius, 0.012, 18).rotateX(Math.PI / 2), material, sx + dx, 1.4, 0.216);
    } else {
      box(0.5, 0.92, 0.01, sx, 1.68, 0, panel);
      for (const shelf of [1.26, 1.68]) {
        box(0.5, 0.018, 0.2, sx, shelf, 0.01, frame);
        // Straps hold the load: one along the front, and buckles at its ends.
        box(0.492, 0.022, 0.003, sx, shelf + 0.085, 0.197, orange);
        for (const dx of [-0.236, 0.236]) { box(0.012, 0.1, 0.01, sx + dx, shelf + 0.059, 0.188, rail); box(0.03, 0.034, 0.006, sx + dx * 0.86, shelf + 0.085, 0.2, bezel); }
      }
      // Transfer bags: soft white bags with webbing, a handle and a tag.
      const bag = (dx, shelf, w, h, name) => {
        soft(w, h, 0.16, sx + dx, shelf + 0.01 + h / 2, 0.025, white, 0.028);
        for (const lx of [-0.34, 0.34]) box(0.016, h - 0.03, 0.003, sx + dx + lx * w, shelf + 0.01 + h / 2, 0.184, bezel);
        card(name, 0.07, 0.08, sx + dx, shelf + 0.01 + h - 0.068, 0.1865);
      };
      bag(-0.12, 1.26, 0.23, 0.25, 'tag1');
      bag(0.12, 1.68, 0.22, 0.23, 'tag2');
      // Hard cases with a lid line, latches and a handle.
      const hard = (dx, base, w, h, material) => {
        soft(w, h, 0.15, sx + dx, base + h / 2, 0.025, material, 0.012);
        box(w - 0.032, 0.005, 0.002, sx + dx, base + h * 0.68, 0.1745, cable);
        for (const lx of [-0.3, 0.3]) box(0.02, 0.03, 0.007, sx + dx + lx * w, base + h * 0.66, 0.1745, rail);
        box(0.06, 0.01, 0.012, sx + dx, base + h * 0.45, 0.1745, cable);
      };
      hard(0.12, 1.27, 0.2, 0.13, bezel); hard(0.12, 1.401, 0.17, 0.1, yellow);
      for (const dx of [-0.185, -0.085]) {
        add(new THREE.CylinderGeometry(0.041, 0.041, 0.2, 24), white, sx + dx, 1.791, 0.095);
        add(new THREE.SphereGeometry(0.041, 24, 8, 0, Math.PI * 2, 0, Math.PI / 2), white, sx + dx, 1.891, 0.095);
        add(print('bottle', new THREE.CylinderGeometry(0.0417, 0.0417, 0.05, 20, 1, true, -0.7, 2.4)), ink, sx + dx, 1.84, 0.095);
        add(new THREE.CylinderGeometry(0.012, 0.014, 0.03, 12), rail, sx + dx, 1.945, 0.095);
        add(new THREE.CylinderGeometry(0.022, 0.022, 0.012, 8), cable, sx + dx, 1.966, 0.095);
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
      const y = 1.68, z = 0.082;
      box(0.17, 0.52, 0.012, gx, y + 0.02, 0, panel);
      add(new THREE.CylinderGeometry(0.058, 0.058, 0.31, 32), red, gx, y - 0.045, z);
      add(new THREE.SphereGeometry(0.058, 32, 10, 0, Math.PI * 2, 0, Math.PI / 2), red, gx, y + 0.11, z);
      add(new THREE.CylinderGeometry(0.06, 0.06, 0.016, 32), cable, gx, y - 0.2, z);
      // The label wraps round the front, turned a little towards the seat.
      add(print('extinguisher', new THREE.CylinderGeometry(0.0587, 0.0587, 0.19, 24, 1, true, -1.6, 2.3)), ink, gx, y - 0.02, z);
      // Valve: a collar, a body with a gauge on the front, two levers and the safety pin with its ring.
      add(new THREE.CylinderGeometry(0.02, 0.024, 0.02, 16), rail, gx, y + 0.17, z);
      box(0.032, 0.04, 0.036, gx, y + 0.198, z - 0.018, rail);
      add(new THREE.CylinderGeometry(0.017, 0.017, 0.012, 20).rotateX(Math.PI / 2), bezel, gx, y + 0.198, z + 0.024);
      add(new THREE.CircleGeometry(0.0145, 20), white, gx, y + 0.198, z + 0.0305);
      add(new THREE.RingGeometry(0.009, 0.0125, 16, 1, 0.5, 1.6), green, gx, y + 0.198, z + 0.031);
      add(new THREE.PlaneGeometry(0.002, 0.012).translate(0, 0.004, 0).rotateZ(-0.2), dark, gx, y + 0.198, z + 0.0315);
      const lever = (height, tilt, length) => add(new THREE.BoxGeometry(0.022, 0.007, length).translate(0, 0, length / 2).rotateX(tilt), cable, gx, y + height, z - 0.022);
      lever(0.222, 0.12, 0.105); lever(0.236, -0.22, 0.12);
      add(new THREE.CylinderGeometry(0.0025, 0.0025, 0.05, 8).rotateZ(Math.PI / 2), rail, gx - 0.012, y + 0.229, z + 0.004);
      add(new THREE.TorusGeometry(0.014, 0.0022, 8, 24).rotateY(0.5), yellow, gx - 0.046, y + 0.22, z + 0.004);
      const hose = new THREE.CatmullRomCurve3([[0.016, 0.198], [0.06, 0.192], [0.09, 0.13], [0.086, 0.02], [0.078, -0.07]].map(([x, dy]) => new THREE.Vector3(gx + x, y + dy, z)));
      add(new THREE.TubeGeometry(hose, 32, 0.0085, 10), cable, 0, 0, 0);
      add(new THREE.CylinderGeometry(0.01, 0.018, 0.07, 14), cable, gx + 0.075, y - 0.105, z);
      for (const dy of [-0.155, 0.095]) {
        add(new THREE.CylinderGeometry(0.0605, 0.0605, 0.018, 32, 1, true), bezel, gx, y + dy, z);
        box(0.05, 0.018, 0.03, gx, y + dy, 0.01, bezel);
        box(0.03, 0.026, 0.01, gx - 0.03, y + dy, z + 0.048, rail);
      }
    } else {
      // Emergency oxygen: a bottle and a mask in an open tray, so that one hand can take both.
      const y = 1.93;
      box(0.3, 0.3, 0.012, gx, y, 0, cable);
      for (const [w, h, dx, dy] of [[0.31, 0.014, 0, 0.15], [0.31, 0.014, 0, -0.15], [0.014, 0.286, -0.148, 0], [0.014, 0.286, 0.148, 0]]) box(w, h, 0.085, gx + dx, y + dy, 0, panel);
      add(print('stripes', new THREE.PlaneGeometry(0.28, 0.022)), ink, gx, y + 0.128, 0.0135);
      const bx = gx - 0.095;
      add(new THREE.CylinderGeometry(0.034, 0.034, 0.13, 24), white, bx, y - 0.03, 0.05);
      add(new THREE.CylinderGeometry(0.0345, 0.0345, 0.03, 24), green, bx, y + 0.02, 0.05);
      add(new THREE.SphereGeometry(0.034, 24, 8, 0, Math.PI * 2, 0, Math.PI / 2), green, bx, y + 0.035, 0.05);
      add(new THREE.CylinderGeometry(0.009, 0.011, 0.022, 12), rail, bx, y + 0.077, 0.05);
      add(new THREE.CylinderGeometry(0.018, 0.018, 0.01, 8), green, bx, y + 0.092, 0.05);
      box(0.08, 0.014, 0.05, bx, y - 0.02, 0.0125, bezel);
      // The mask: a soft cup with a clear valve, straps, and a hose from the bottle.
      const mx = gx + 0.035, my = y + 0.02;
      add(new THREE.SphereGeometry(0.046, 28, 12, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI / 2).scale(0.92, 1.12, 0.95), yellow, mx, my, 0.024);
      add(new THREE.TorusGeometry(0.044, 0.007, 10, 36).scale(0.96, 1.18, 1), cable, mx, my, 0.024);
      add(new THREE.CylinderGeometry(0.014, 0.016, 0.014, 18).rotateX(Math.PI / 2), rail, mx, my - 0.006, 0.071);
      for (const lean of [-0.35, 0.35]) box(0.15, 0.009, 0.003, mx, my, 0.014, orange).rotation.z = lean;
      const tube = new THREE.CatmullRomCurve3([[bx + 0.01, y + 0.077, 0.052], [bx + 0.045, y + 0.09, 0.07], [gx - 0.01, y - 0.02, 0.074], [gx + 0.02, y - 0.065, 0.07], [mx, my - 0.045, 0.078], [mx, my - 0.012, 0.08]].map(point => new THREE.Vector3(...point)));
      add(new THREE.TubeGeometry(tube, 48, 0.0055, 8), rail, 0, 0, 0);
      card('mask', 0.13, 0.036, gx + 0.035, y - 0.088, 0.0135);
      label(wall, 'OXYGEN', gx, y - 0.185, 0, 0.17);

      // The medical kit: a white case in a bracket, with two latches and a carrying handle.
      const ky = 1.58;
      box(0.33, 0.02, 0.1, gx, ky - 0.113, 0, bezel);
      for (const dx of [-0.158, 0.158]) box(0.012, 0.07, 0.1, gx + dx, ky - 0.068, 0, bezel);
      soft(0.3, 0.2, 0.08, gx, ky, 0.01, white, 0.018);
      box(0.262, 0.004, 0.003, gx, ky + 0.062, 0.0885, cable);
      card('medkit', 0.2, 0.157, gx, ky - 0.012, 0.0908);
      for (const dx of [-0.122, 0.122]) { box(0.024, 0.036, 0.008, gx + dx, ky + 0.056, 0.0885, green); box(0.014, 0.01, 0.004, gx + dx, ky + 0.044, 0.0965, rail); }
      const grip = new THREE.CatmullRomCurve3([[-0.055, 0.098], [-0.05, 0.122], [0, 0.126], [0.05, 0.122], [0.055, 0.098]].map(([x, dy]) => new THREE.Vector3(gx + x, ky + dy, 0.05)));
      add(new THREE.TubeGeometry(grip, 24, 0.007, 8), cable, 0, 0, 0);

      // A torch in two clips.
      const ty = 1.37;
      add(new THREE.CylinderGeometry(0.017, 0.017, 0.17, 18).rotateZ(Math.PI / 2), cable, gx + 0.02, ty, 0.04);
      add(new THREE.CylinderGeometry(0.026, 0.018, 0.045, 18).rotateZ(Math.PI / 2), yellow, gx - 0.087, ty, 0.04);
      add(new THREE.CylinderGeometry(0.022, 0.022, 0.004, 18).rotateZ(Math.PI / 2), lens, gx - 0.111, ty, 0.04);
      for (const dx of [0, 0.085]) add(new THREE.CylinderGeometry(0.0185, 0.0185, 0.008, 18).rotateZ(Math.PI / 2), yellow, gx + dx, ty, 0.04);
      for (const dx of [-0.03, 0.055]) box(0.016, 0.046, 0.05, gx + dx, ty, 0, bezel);
    }
  }

  // The airlock hatch in the middle of the back wall, closed. In this group z points into the room.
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
    // The hatch works like the station's, in the shape of a tall door with round corners. A hand crank
    // turns the ring gear round the window. The gear pushes eight rods, and each drives a latch at the rim.
    {
      const middle = 1.1, W = 0.42, H = 0.88, R = 0.17; // Half width, half height, corner radius.
      const cy = 1.3; // The window and the gear are at eye level, above the middle.
      const trace = (Kind, w, h, r) => { const path = new Kind(); path.moveTo(w - r, -h); for (const [x, y, from] of [[w - r, r - h, -0.5], [w - r, h - r, 0], [r - w, h - r, 0.5], [r - w, r - h, 1]]) path.absarc(x, y, r, from * Math.PI, (from + 0.5) * Math.PI); path.closePath(); return path; };
      const slab = (grow, depth, z, material, hole) => {
        const shape = trace(THREE.Shape, W + grow, H + grow, R + grow), bevel = 0.006;
        if (hole !== undefined) shape.holes.push(trace(THREE.Path, W + hole, H + hole, R + hole));
        return add(new THREE.ExtrudeGeometry(shape, { depth: depth - bevel, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 2, curveSegments: 14 }), material, 0, middle, z);
      };
      // The distance from a place (from the gear's middle) to the rim: less than 0 inside.
      const outside = (x, y) => { const [dx, dy] = [Math.abs(x) - W + R, Math.abs(y + cy - middle) - H + R]; return Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0) - R; };
      // How far the rim is from the gear's middle in a direction.
      const reach = angle => { let [near, far] = [0, 2]; for (let i = 0; i < 24; i++) { const half = (near + far) / 2; if (outside(Math.cos(angle) * half, Math.sin(angle) * half) < 0) near = half; else far = half; } return near; };
      // A part that lies along a ray from the middle: `from` and `to` are distances on it.
      const ray = (angle, from, to, make, material, z) => {
        const mesh = add(make(to - from), material, Math.cos(angle) * (from + to) / 2, cy + Math.sin(angle) * (from + to) / 2, z);
        mesh.rotation.z = angle;
        return mesh;
      };
      const rod = radius => length => new THREE.CylinderGeometry(radius, radius, length, 14).rotateZ(Math.PI / 2);
      const bar = (width, depth) => length => new THREE.BoxGeometry(length, width, depth);
      slab(0.12, 0.062, 0, frame, 0.03);
      slab(0.045, 0.014, 0, cable);
      slab(0.022, 0.03, 0, orange, 0.008); // The seal.
      slab(0, 0.036, 0, panel);
      slab(0, 0.05, 0.004, bezel, -0.03);
      for (const { x, y } of trace(THREE.Path, W + 0.092, H + 0.092, R + 0.092).getSpacedPoints(34).slice(1)) disc(0.007, 0.006, x, middle + y, 0.062, rail, 6);

      // Ribs from the gear's edge to the rim, with the rods between them. They must not show in its holes.
      const rods = [22, 62, 118, 158, 200, 240, 300, 340].map(angle => angle * Math.PI / 180);
      for (let i = 0; i < 24; i++) { const a = (i + 0.5) * Math.PI / 12; ray(a, 0.221, reach(a) - 0.034, bar(0.009, 0.013), shell, 0.0415); }
      for (const a of rods) {
        // The latch stands square to the rim. `u` runs out over the frame (0 is the rim), `v` along the rim.
        const rim = reach(a), [x, y, e] = [Math.cos(a) * rim, Math.sin(a) * rim, 1e-4];
        const out = Math.atan2(outside(x, y + e) - outside(x, y - e), outside(x + e, y) - outside(x - e, y));
        const place = (u, v) => [x + Math.cos(out) * u - Math.sin(out) * v, cy + y + Math.sin(out) * u + Math.cos(out) * v];
        const fit = (geometry, material, u, v, z) => { const mesh = add(geometry, material, ...place(u, v), z); mesh.rotation.z = out; };
        const block = (long, wide, deep, u, v, z, material) => fit(new THREE.BoxGeometry(long, wide, deep), material, u, v, z + deep / 2);
        const pin = (radius, long, u, z, material, sides = 16) => fit(new THREE.CylinderGeometry(radius, radius, long, sides), material, u, 0, z);
        const bolt = (u, v, z) => disc(0.0045, 0.004, ...place(u, v), z, rail, 6);
        // On the hatch: a base with two cheeks, and the pin that the claw turns on.
        block(0.084, 0.07, 0.01, -0.05, 0, 0.052, frame);
        for (const v of [-1, 1]) {
          block(0.05, 0.007, 0.034, -0.048, v * 0.0155, 0.061, bezel);
          for (const u of [-0.083, -0.017]) bolt(u, v * 0.0275, 0.062);
        }
        pin(0.0065, 0.052, -0.042, 0.083, cable); pin(0.0095, 0.046, -0.042, 0.083, rail, 6);
        // On the frame: a keeper with a roller, which the claw hooks over.
        block(0.04, 0.074, 0.007, 0.05, 0, 0.061, bezel);
        for (const v of [-1, 1]) { block(0.022, 0.007, 0.02, 0.044, v * 0.0195, 0.067, bezel); bolt(0.05, v * 0.03, 0.068); }
        pin(0.0065, 0.05, 0.043, 0.078, orange);
        // The claw, from the side: a tail that the rod pushes, the pivot, and the hook.
        const claw = new THREE.Shape([[-0.09, 0.068], [-0.058, 0.068], [-0.03, 0.074], [-0.008, 0.086], [0.05, 0.0865], [0.0525, 0.071], [0.064, 0.071], [0.068, 0.088], [0.06, 0.098], [-0.03, 0.1], [-0.056, 0.094], [-0.066, 0.08], [-0.09, 0.08]].map(([u, z]) => new THREE.Vector2(u, z)));
        fit(new THREE.ExtrudeGeometry(claw, { depth: 0.018, bevelThickness: 0.002, bevelSize: 0.002, bevelOffset: -0.002, bevelSegments: 1 }).translate(0, 0, -0.009).rotateX(Math.PI / 2), rail, 0, 0, 0);
        block(0.022, 0.008, 0.0015, 0.018, 0, 0.0985, green); // A mark that shows it is home.
        // The rod: a fork on the gear, a sleeve, a lock nut, and a fork on the claw's tail.
        const [ex, ey] = place(-0.098, 0), way = Math.atan2(ey - cy, ex), long = Math.hypot(ex, ey - cy);
        const fork = at => {
          ray(way, at - 0.017, at + 0.017, bar(0.026, 0.022), bezel, 0.07);
          disc(0.0075, 0.005, Math.cos(way) * at, cy + Math.sin(way) * at, 0.081, rail, 18);
          disc(0.0035, 0.002, Math.cos(way) * at, cy + Math.sin(way) * at, 0.086, cable, 6);
        };
        fork(0.226); fork(long);
        ray(way, 0.24, long - 0.014, rod(0.0065), rail, 0.07);
        if (long > 0.38) ray(way, 0.28, long - 0.055, rod(0.0125), white, 0.07);
        ray(way, long - 0.034, long - 0.025, length => new THREE.CylinderGeometry(0.0115, 0.0115, length, 6).rotateZ(Math.PI / 2), cable, 0.07);
      }

      // The ring gear, with teeth outside and holes through its web.
      const gear = new THREE.Shape(), teeth = 64;
      for (let i = 0; i < teeth * 4; i++) { const a = i / (teeth * 4) * Math.PI * 2, d = i % 4 < 2 ? 0.233 : 0.224; gear[i ? 'lineTo' : 'moveTo'](Math.cos(a) * d, Math.sin(a) * d); }
      gear.closePath();
      gear.holes.push(new THREE.Path().absarc(0, 0, 0.166, 0, Math.PI * 2));
      for (let i = 0; i < 16; i++) { const a = (i + 0.5) * Math.PI / 8; gear.holes.push(new THREE.Path().absarc(Math.cos(a) * 0.194, Math.sin(a) * 0.194, 0.0135, 0, Math.PI * 2)); }
      add(new THREE.ExtrudeGeometry(gear, { depth: 0.01, bevelEnabled: false, curveSegments: 10 }), cable, 0, cy, 0.05);

      // The window, in a bolted ring. The rest of the station is behind it.
      disc(0.162, 0.004, 0, cy, 0.0325, cable, 56);
      const collar = new THREE.Shape().absarc(0, 0, 0.162, 0, Math.PI * 2);
      collar.holes.push(new THREE.Path().absarc(0, 0, 0.1195, 0, Math.PI * 2));
      add(new THREE.ExtrudeGeometry(collar, { depth: 0.05, bevelEnabled: false, curveSegments: 28 }), bezel, 0, cy, 0.03);
      corridor = buildCorridor({ glass: back - 0.083, radius: 0.121, behind: 0.0455 });
      corridor.mesh.position.set(0, cy, back);
      wall.add(corridor.mesh);
      for (const [x, long, wide] of [[-0.03, 0.17, 0.02], [0.006, 0.185, 0.007]]) add(new THREE.PlaneGeometry(wide, long).rotateZ(-0.6), reflection, x, cy, 0.0838);
      add(new THREE.TorusGeometry(0.122, 0.012, 12, 56), rail, 0, cy, 0.08);
      for (let i = 0; i < 12; i++) { const a = (i + 0.5) * Math.PI / 6; disc(0.006, 0.005, Math.cos(a) * 0.147, cy + Math.sin(a) * 0.147, 0.08, rail, 6); }

      // The crank: a shaft to the gear, a dial that says which way to turn, a folded arm, and a grip.
      const [kx, ky] = [0.262, cy - 0.262];
      ray(-Math.PI / 4, 0.226, 0.33, rod(0.012), rail, 0.057);
      const screws = (x, y, z, radius, angles) => { for (const a of angles) disc(0.0034, 0.0025, x + Math.cos(a * Math.PI / 180) * radius, y + Math.sin(a * Math.PI / 180) * radius, z, rail, 6); };
      const solid = (shape, depth, bevel) => new THREE.ExtrudeGeometry(shape, { depth, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 2, curveSegments: 20 });
      disc(0.07, 0.034, kx, ky, 0.036, bezel, 56);
      add(new THREE.TorusGeometry(0.0662, 0.0035, 10, 56), rail, kx, ky, 0.0705);
      add(print('crank', new THREE.CircleGeometry(0.0645, 56)), ink, kx, ky, 0.0712);
      screws(kx, ky, 0.0705, 0.051, [35, 145, 215, 325]);
      disc(0.0195, 0.027, kx, ky, 0.0705, bezel, 32);
      const ax = 0.105; // Folded flat towards the rim.
      add(solid(new THREE.Shape().absarc(0, 0, 0.0175, Math.PI / 2, Math.PI * 1.5).lineTo(ax, -0.0125).absarc(ax, 0, 0.0125, -Math.PI / 2, Math.PI / 2).closePath(), 0.008, 0.002), rail, kx, ky, 0.0985);
      disc(0.0115, 0.0025, kx, ky, 0.1078, bezel, 28);
      disc(0.0075, 0.007, kx, ky, 0.1095, rail, 6);
      // The grip turns on a pin, with a cap at the end.
      disc(0.0065, 0.012, kx + ax, ky, 0.1075, rail, 20);
      add(new THREE.LatheGeometry([[0, 0], [0.0105, 0], [0.0128, 0.004], [0.0118, 0.018], [0.0142, 0.042], [0.0136, 0.058], [0.0095, 0.066], [0, 0.066]].map(([x, y]) => new THREE.Vector2(x, y)), 28).rotateX(Math.PI / 2), cable, kx + ax, ky, 0.1155);
      disc(0.0055, 0.0025, kx + ax, ky, 0.1805, rail, 20);

      // Labels stand on thin plates above the ribs.
      const notice = (name, w, h, x, y) => { box(w + 0.008, h + 0.008, 0.02, x, y, 0.036, cable); add(print(name, new THREE.PlaneGeometry(w, h)), ink, x, y, 0.0572); };
      notice('warning', 0.18, 0.0855, 0, cy - 0.6);
      notice('stripes', 0.42, 0.045, 0, cy - 0.98);
      // The pressure equalisation valve, closed.
      const [vx, vy] = [-0.262, cy - 0.262];
      disc(0.066, 0.02, vx, vy, 0.036, bezel, 56);
      add(new THREE.TorusGeometry(0.0625, 0.0032, 10, 56), rail, vx, vy, 0.0565);
      add(print('valve', new THREE.CircleGeometry(0.061, 56)), ink, vx, vy, 0.0572);
      screws(vx, vy, 0.0565, 0.0482, [90, 205, 335]);
      disc(0.0235, 0.024, vx, vy, 0.0565, bezel, 36);
      // A knob that comes to a point, so it can only be read one way.
      const knob = new THREE.Shape(); knob.moveTo(0.034, -0.0042); knob.lineTo(0.034, 0.0042); knob.lineTo(0.007, 0.0121); knob.absarc(0, 0, 0.014, Math.PI / 3, Math.PI * 5 / 3); knob.closePath();
      add(solid(knob, 0.012, 0.002).rotateZ(Math.PI / 4), yellow, vx, vy, 0.0815);
      add(new THREE.BoxGeometry(0.017, 0.0024, 0.002).translate(0.0225, 0, 0).rotateZ(Math.PI / 4), cable, vx, vy, 0.0956);
      disc(0.006, 0.004, vx, vy, 0.0945, rail, 6);
      // Wiring: the valve and the crank report to a junction box under the gear, next to a sensor that
      // counts the teeth. The cables pass under the rods. A flexible lead crosses to the frame by a hinge.
      const wire = (radius, material, ...points) => add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map(([x, y, z = 0.052]) => new THREE.Vector3(x, cy + y, z))), points.length * 14, radius, 10), material, 0, 0, 0);
      const plug = (x, y, turn) => { for (const [long, radius, shift] of [[0.026, 0.0095, 0], [0.012, 0.0115, 0.012]]) add(new THREE.CylinderGeometry(radius, radius, long, 12).translate(0, shift, 0).rotateZ(turn), long > 0.02 ? rail : cable, x, cy + y, 0.052); };
      box(0.1, 0.05, 0.026, 0, cy - 0.318, 0.036, bezel);
      box(0.086, 0.036, 0.003, 0, cy - 0.318, 0.062, shell);
      for (const x of [-0.036, 0.036]) disc(0.004, 0.003, x, cy - 0.318, 0.065, rail, 6);
      disc(0.005, 0.004, 0, cy - 0.318, 0.065, ready, 16);
      box(0.044, 0.026, 0.034, 0, cy - 0.247, 0.036, cable);
      wire(0.004, orange, [0, -0.255], [0.004, -0.275], [0, -0.298]);
      for (const side of [-1, 1]) {
        wire(0.0055, orange, [side * 0.045, -0.309], [side * 0.09, -0.306], [side * 0.145, -0.312], [side * 0.19, -0.304], [side * 0.222, -0.288, 0.043]);
        wire(0.0055, cable, [side * 0.045, -0.327], [side * 0.09, -0.329], [side * 0.15, -0.34], [side * 0.205, -0.338], [side * 0.242, -0.31, 0.043]);
        plug(side * 0.057, -0.309, side * Math.PI / 2); plug(side * 0.057, -0.327, side * Math.PI / 2);
        box(0.012, 0.044, 0.026, side * 0.118, cy - 0.32, 0.036, rail);
      }
      wire(0.0085, cable, [-0.28, -0.31, 0.04], [-0.302, -0.35, 0.049], [-0.345, -0.378], [-0.385, -0.372, 0.066], [-0.435, -0.362, 0.088], [-0.475, -0.37, 0.078], [-0.492, -0.385, 0.066]);
      disc(0.019, 0.012, -0.494, cy - 0.388, 0.0615, rail, 6);
      box(0.03, 0.034, 0.03, -0.33, cy - 0.37, 0.036, rail);
      // Grab handles by the edge that opens, across from the hinges. They fit between the rods, the
      // latches and the crank.
      for (const y of [0.355, -0.45]) {
        const hx = 0.345, points = [[-0.085, 0.045], [-0.085, 0.085], [-0.068, 0.104], [0, 0.104], [0.068, 0.104], [0.085, 0.085], [0.085, 0.045]].map(([along, z]) => new THREE.Vector3(hx, cy + y + along, z));
        add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 48, 0.011, 10), yellow, 0, 0, 0);
        for (const along of [-0.085, 0.085]) box(0.036, 0.036, 0.014, hx, cy + y + along, 0.036, bezel);
      }
      // Hinges on the left.
      for (const y of [1.7, 0.85, 0.34]) {
        box(0.16, 0.05, 0.016, -0.45, y, 0.0625, bezel);
        add(new THREE.CylinderGeometry(0.017, 0.017, 0.075, 18), rail, -0.485, y, 0.086);
      }

      // Above the hatch: lights that say closed, latched and equal pressure.
      box(0.36, 0.1, 0.03, 0, 2.23, 0, frame);
      add(print('status', new THREE.PlaneGeometry(0.34, 0.079)), ink, 0, 2.23, 0.0305);
      for (const x of [-0.113, 0, 0.113]) { disc(0.013, 0.006, x, 2.243, 0.0315, bezel, 20); disc(0.0095, 0.009, x, 2.243, 0.0315, ready, 20); }
      // Below it: a step with a warning edge.
      box(0.9, 0.09, 0.2, 0, 0.046, 0, frame);
      box(0.86, 0.006, 0.16, 0, 0.0935, 0.02, cable);
      add(print('stripes', new THREE.PlaneGeometry(0.44, 0.047)), ink, -0.22, 0.05, 0.2008);
      add(print('stripes', new THREE.PlaneGeometry(0.44, 0.047)), ink, 0.22, 0.05, 0.2008);
    }

    // In both corners: a power box, where the cables from the overhead panel end.
    for (const side of [-1, 1]) {
      const x = side * 1.48, y = 0.172, face = 0.0775;
      const hex = (radius, tall, dx, at) => add(new THREE.CylinderGeometry(radius, radius, tall, 6), rail, x + dx, at, 0.025);
      // A bracket on the wall, the case, and a lid with a dark joint round it.
      box(0.11, 0.3, 0.007, x, y, 0, bezel);
      for (const dx of [-0.038, 0.038]) disc(0.0065, 0.005, x + dx, y - 0.133, 0.007, rail, 6);
      box(0.15, 0.23, 0.07, x, y, 0.005, panel);
      box(0.141, 0.221, 0.004, x, y, 0.0735, cable);
      box(0.135, 0.215, 0.007, x, y, 0.0755, bezel);
      const lid = face + 0.005;
      for (const dx of [-0.0585, 0.0585]) for (const dy of [-0.0985, 0.0985]) disc(0.0048, 0.0035, x + dx, y + dy, lid, rail, 6);
      // Each cable goes through a gland: a nut, and a sleeve that grips it.
      for (const dx of [-0.026, 0.026]) {
        const gx = side * 0.02 + dx;
        hex(0.0245, 0.013, gx, y + 0.1205);
        add(new THREE.CylinderGeometry(0.0195, 0.0225, 0.026, 18), bezel, x + gx, y + 0.139, 0.025);
      }
      // The light strip in its slot, then the label.
      box(0.1, 0.017, 0.003, x, y + 0.079, lid - 0.001, cable);
      box(0.09, 0.008, 0.003, x, y + 0.079, lid + 0.0005, led);
      box(0.106, 0.036, 0.003, x, y + 0.045, lid - 0.001, rail);
      add(print(side < 0 ? 'busA' : 'busB', new THREE.PlaneGeometry(0.1, 0.032)), ink, x, y + 0.045, lid + 0.0032);
      // The isolator switch, turned to on, and a connector under a cap.
      const sy = y - 0.014;
      disc(0.0235, 0.004, x - 0.032, sy, lid - 0.001, yellow, 32);
      disc(0.0165, 0.012, x - 0.032, sy, lid + 0.001, cable, 28);
      box(0.009, 0.035, 0.013, x - 0.032, sy, lid + 0.0105, red);
      box(0.0025, 0.01, 0.0015, x - 0.032, sy + 0.011, lid + 0.023, white);
      box(0.044, 0.044, 0.004, x + 0.032, sy, lid - 0.001, rail);
      disc(0.0175, 0.014, x + 0.032, sy, lid + 0.001, bezel, 24);
      disc(0.0195, 0.007, x + 0.032, sy, lid + 0.0135, cable, 12);
      add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[0.0445, 0, 0.018], [0.053, -0.018, 0.012], [0.05, -0.036, 0.007], [0.044, -0.042, 0.002]].map(([dx, dy, dz]) => new THREE.Vector3(x + dx, sy + dy, lid + dz))), 14, 0.0014, 6), rail, 0, 0, 0);
      // Vent slots in the lid, and cooling fins on the side that faces the room.
      for (let i = 0; i < 4; i++) box(0.062, 0.0042, 0.002, x - 0.012, y - 0.058 - i * 0.0095, lid - 0.001, cable);
      for (let i = 0; i < 9; i++) box(0.012, 0.005, 0.052, x - side * 0.08, y - 0.08 + i * 0.02, 0.014, rail);
    }

    // Left of the hatch: a space suit on its rack.
    {
      const x = -0.99, front = 0.2;
      plate(0.68, 1.98, 0.1, 0.014, 1.08, 0, panel).position.x = x;
      box(0.05, 1.5, 0.03, x, 0.95, 0.014, bezel);
      for (const dx of [-0.315, 0.315]) for (const y of [0.13, 0.75, 1.35, 1.935]) disc(0.0055, 0.004, x + dx, y, 0.014, rail, 6);
      // Behind the helmet: a padded rest. Above it: a hood with a lamp that shines down on the suit.
      box(0.59, 0.405, 0.004, x, 1.705, 0.014, cable);
      for (let i = 0; i < 5; i++) add(new RoundedBoxGeometry(0.57, 0.074, 0.026, 3, 0.012), bezel, x, 1.549 + i * 0.078, 0.027);
      add(new RoundedBoxGeometry(0.57, 0.05, 0.13, 3, 0.012), frame, x, 1.975, 0.075);
      box(0.51, 0.004, 0.034, x, 1.9495, 0.084, cable);
      box(0.49, 0.004, 0.02, x, 1.9475, 0.091, lit);
      // Service hoses for air and power, from a socket on the board to the pack on the suit's back.
      const [sx, sy] = [0.252, 1.415];
      add(new RoundedBoxGeometry(0.1, 0.135, 0.016, 2, 0.004), bezel, x + sx, sy, 0.021);
      for (const dx of [-0.038, 0.038]) for (const dy of [-0.055, 0.055]) disc(0.0032, 0.002, x + sx + dx, sy + dy, 0.0285, rail, 6);
      disc(0.005, 0.003, x + sx, sy + 0.052, 0.0285, green, 16);
      for (const [dx, y, low, end, radius, material] of [[sx - 0.021, sy + 0.01, 1.2, 1.27, 0.0095, cable], [sx + 0.022, sy - 0.012, 1.1, 1.19, 0.0075, orange]]) {
        const hose = new THREE.CatmullRomCurve3([[dx, y, 0.045], [dx, y - 0.004, 0.066], [dx + 0.003, y - 0.035, 0.078], [dx + 0.006, low + 0.07, 0.072], [dx - 0.018, low + 0.012, 0.064], [dx - 0.05, low + 0.012, 0.062], [0.18, end - 0.008, 0.064], [0.155, end, 0.065]].map(([across, up, z]) => new THREE.Vector3(x + across, up, z)));
        add(new THREE.TubeGeometry(hose, 56, radius, 10), material, 0, 0, 0);
        disc(radius + 0.0065, 0.006, x + dx, y, 0.0285, rail, 24);
        disc(radius + 0.004, 0.018, x + dx, y, 0.034, dark, 20);
        add(new THREE.CylinderGeometry(radius + 0.004, radius + 0.004, 0.024, 20).rotateZ(Math.PI / 2), rail, x + 0.16, end, 0.065);
      }
      buildSuit((geometry, material) => add(geometry, material, x, 0, front), { rail, bezel, cable, dark, sheen, lit, amber, ink, print });
      // The stand, with a plate under each boot.
      box(0.5, 0.03, 0.36, x, 0.1, 0.01, frame);
      for (const side of [-1, 1]) box(0.15, 0.03, 0.3, x + side * 0.112, 0.13, front - 0.11, cable);
    }

    // Right of the hatch: the chart, with the cabin air panel and an air vent below.
    {
      const x = 0.99, y = 1.68;
      box(CHART.w + 0.05, CHART.h + 0.05, 0.022, x, y, 0, frame);
      box(CHART.w + 0.014, CHART.h + 0.014, 0.004, x, y, 0.022, cable);
      for (const dx of [-1, 1]) for (const dy of [-1, 1]) disc(0.006, 0.005, x + dx * (CHART.w / 2 + 0.016), y + dy * (CHART.h / 2 + 0.016), 0.022, rail, 6);
      const surface = screenCanvas(CHART.tex);
      const glass = add(new THREE.PlaneGeometry(CHART.w, CHART.h), new THREE.MeshBasicMaterial({ map: surface.texture, toneMapped: false }), x, y, 0.028);
      glass.userData.action = { type: 'chart' };
      meshes.chart = { glass, surface };

      // Cabin air: a large pressure gauge, four small ones, and the alarm lights.
      const py = 0.97, face = 0.03;
      box(0.58, 0.49, face, x, py, 0, panel);
      box(0.552, 0.462, 0.003, x, py, face, shell);
      for (const dx of [-0.278, 0.278]) for (const dy of [-0.233, 0.233]) disc(0.006, 0.006, x + dx, py + dy, face, rail, 6);
      label(wall, 'CABIN AIR', x, py + 0.197, face + 0.003, 0.18);
      for (const [name, dx, dy, radius] of [['pressure', -0.145, 0.03, 0.115], ['oxygen', 0.065, 0.094, 0.056], ['carbon', 0.198, 0.094, 0.056], ['temperature', 0.065, -0.037, 0.056], ['humidity', 0.198, -0.037, 0.056]]) {
        const [cx, cy, z] = [x + dx, py + dy, face + 0.003], thick = radius > 0.1 ? 0.004 : 0.0028;
        disc(radius + 0.008, 0.012, cx, cy, z, bezel, 48);
        add(new THREE.TorusGeometry(radius + 0.001, 0.0045, 10, 48), rail, cx, cy, z + 0.012);
        add(print(name, new THREE.CircleGeometry(radius - 0.002, 48)), ink, cx, cy, z + 0.0128);
        add(new THREE.PlaneGeometry(radius * 0.86, thick).translate(radius * 0.28, 0, 0).rotateZ(needleAngle(name)), lit, cx, cy, z + 0.0145);
        disc(radius * 0.09, 0.006, cx, cy, z + 0.0128, rail, 20);
      }
      for (let i = 0; i < 5; i++) {
        const cx = x + (i - 2) * 0.105;
        box(0.1, 0.056, 0.006, cx, py - 0.17, face + 0.003, cable);
        box(0.088, 0.044, 0.014, cx, py - 0.17, face + 0.003, bezel);
        add(print('alarms', new THREE.PlaneGeometry(0.084, 0.0425), [i / 5, (i + 1) / 5]), ink, cx, py - 0.17, face + 0.0177);
      }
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
    apart: [labelPlates, labelFaces, corridor.mesh], // The labels change material and the corridor places its own points, so they stay out of the merged parts.
    look: corridor.look,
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
