// The control room's side walls: a mission board with the tasks on the right, a notes board on the
// left, lockers and emergency gear round them, and an airlock door at the back. The boards are screens: control-room.js redraws
// one only when its key changes, and sends clicks to `hit`.
import * as THREE from 'three';

const BOARD = { w: 0.456, h: 0.912, tex: [400, 800], z: 0.595, y: 1.66 };
const WALL = 1.61; // The walls' inner face, from the middle of the room.
const SECTIONS = [
  { state: 'in-progress', label: 'IN PROGRESS', colour: '#79bfff', most: 8 },
  { state: 'not-started', label: 'NOT STARTED', colour: '#ffc46b', most: 8 },
  { state: 'completed', label: 'COMPLETED', colour: '#9fe3bf', most: 3 },
];
const HEAD = 74, ROW = 42, SECTION = 48, FOOT = 50; // Drawing units.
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

  // Stencilled labels share one sheet, so they merge into one mesh.
  const LABELS = ['STORAGE 1', 'STORAGE 2', 'STORAGE 3', 'STORAGE 4', 'SUITS', 'TOOLS', 'FIRE', 'OXYGEN', 'AIRLOCK', 'STORAGE 5', 'STORAGE 6'];
  const SHEET_ROWS = 16; // Room for more labels; the sheet is 64 units a row.
  const sheet = Object.assign(document.createElement('canvas'), { width: 512, height: SHEET_ROWS * 64 });
  const g = sheet.getContext('2d');
  g.font = `bold 44px ${FONT}`; g.fillStyle = '#ffffff'; g.textAlign = 'center'; g.textBaseline = 'middle';
  LABELS.forEach((label, i) => g.fillText(label, 256, i * 64 + 33));
  const sheetTexture = new THREE.CanvasTexture(sheet);
  sheetTexture.colorSpace = THREE.SRGBColorSpace;
  sheetTexture.anisotropy = 4;
  const ink = new THREE.MeshBasicMaterial({ map: sheetTexture, color: 0xb9c6de, transparent: true, depthWrite: false });
  const red = new THREE.MeshStandardMaterial({ color: 0x9c1f1a, roughness: 0.5, metalness: 0.1 });
  const yellow = new THREE.MeshStandardMaterial({ color: 0xe0a83a, roughness: 0.6, metalness: 0.1 });
  const lens = new THREE.MeshStandardMaterial({ color: 0xdfe9ff, roughness: 0.2, metalness: 0.1 });

  const labelShape = (text, width) => {
    const geometry = new THREE.PlaneGeometry(width, width / 8), row = LABELS.indexOf(text), uv = geometry.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - (row + 1 - uv.getY(i)) / SHEET_ROWS);
    return geometry;
  };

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
    const label = (text, x, y, z, width) => {
      return add(labelShape(text, width), ink, x, y, z);
    };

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
      label(name, x - 0.02, y + h / 2 - 0.075, 0.0295, Math.min(0.26, w * 0.62));
    };
    const first = side > 0 ? 1 : 3;
    locker(0.6, 0.78, 0.46, 0.42, `STORAGE ${first}`);
    locker(0.6, 0.31, 0.46, 0.42, `STORAGE ${first + 1}`);
    locker(1.15, 0.545, 0.34, 0.89, side > 0 ? 'TOOLS' : 'SUITS');
    locker(1.73, 0.545, 0.48, 0.89, side > 0 ? 'STORAGE 5' : 'STORAGE 6');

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
      label('FIRE', gx, y + 0.31, 0.001, 0.22);
    } else {
      const y = 1.86;
      box(0.26, 0.28, 0.07, gx, y, 0, panel);
      box(0.24, 0.26, 0.008, gx, y, 0.07, bezel);
      box(0.24, 0.03, 0.002, gx, y + 0.075, 0.078, yellow);
      box(0.24, 0.03, 0.002, gx, y - 0.075, 0.078, yellow);
      label('OXYGEN', gx, y, 0.0795, 0.2);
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
    // Its glass is unlit: the lamp by the seat would wash it out. Two streaks stand for a reflection.
    disc(0.19, 0.014, 0, 1.6, 0.046, bezel);
    add(new THREE.TorusGeometry(0.145, 0.014, 10, 48), frame, 0, 1.6, 0.06);
    disc(0.14, 0.003, 0, 1.6, 0.06, new THREE.MeshBasicMaterial({ color: 0x0a101c }));
    const sheen = new THREE.MeshBasicMaterial({ color: 0x1a2740 });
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
    add(labelShape('AIRLOCK', 0.34), ink, 0, 2.2, 0.002);
  }

  function header(ctx, title, count) {
    ctx.fillStyle = '#121a26'; ctx.fillRect(0, 0, W, H);
    ctx.font = `bold 28px ${FONT}`; ctx.fillStyle = INK.text; ctx.fillText(title, 20, 46);
    ctx.textAlign = 'right'; ctx.fillStyle = INK.faint; ctx.fillText(String(count), W - 20, 46); ctx.textAlign = 'left';
    ctx.fillStyle = INK.rule; ctx.fillRect(20, 62, W - 40, 2);
  }
  function footer(ctx, text) {
    ctx.font = `19px ${FONT}`; ctx.fillStyle = INK.faint; ctx.fillText(text, 20, H - 18);
  }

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
    glass: [meshes.missions.glass, meshes.notes.glass],
    displays: [
      { mesh: meshes.missions.glass, key: () => JSON.stringify([boards.tasks(), tracked()]), draw: drawMissions },
      { mesh: meshes.notes.glass, key: () => JSON.stringify([boards.notes().length, shown()]), draw: drawNotes },
    ],
    // What a click on a board does. `u` and `v` run from its top left corner.
    hit(kind, u, v) {
      const x = u * W, y = v * H;
      if (y < HEAD - 8 || y > H - FOOT) return { type: 'view', name: kind === 'missions' ? 'tasks' : 'notes' };
      if (kind === 'missions') {
        const row = missionRows(boards.tasks()).rows.find(item => item.type === 'task' && y >= item.y && y < item.y + item.h);
        return row ? { type: 'task', taskId: row.task.id, tag: { name: row.task.title, value: row.group.label[0] + row.group.label.slice(1).toLowerCase(), hint: 'Click to open' } } : null;
      }
      const note = shown().find((item, i) => { const [cx, cy] = place(i); return x >= cx && x < cx + CARD.w && y >= cy - 6 && y < cy + CARD.h; });
      return note ? { type: 'note', id: note.id, tag: { name: note.title, value: note.pinned ? 'Pinned note' : 'Note', hint: 'Click to open' } } : null;
    },
  };
}
