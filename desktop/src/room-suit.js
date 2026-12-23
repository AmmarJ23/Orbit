// The space suit on its rack. It takes its shape from two films: the cloth, the hard chest yoke, the wide
// neck ring and the chest module from Interstellar, and the slim fit, the coloured panels, the helmet lamp,
// the sun visor and the wrist computer from The Martian. The trousers and the boots are the ones from Interstellar.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const FRONT = Math.PI / 2; // Angles run round a part: 0 is the suit's right (-x), a quarter turn is its front.
const V = (x, y, z = 0) => new THREE.Vector3(x, y, z);

// A soft part: a smooth path from top to bottom with an oval round it. Each ring is [x, y, z, half width, half depth].
// Returns the surface as a function of the angle, the place along the path (0 to 1), and the height above the cloth.
// `plain` is the same surface without folds, for hard parts.
function soft(rings, folds = () => 0, square = 1) {
  const path = new THREE.CatmullRomCurve3(rings.map(([x, y, z]) => V(x, y, z)));
  const sizes = new THREE.CatmullRomCurve3(rings.map(([, , , wide, deep]) => V(wide, deep)));
  const bend = value => Math.sign(value) * Math.abs(value) ** square;
  const at = (angle, t, off, fold) => {
    const along = path.getTangent(t), front = V(0, 0, 1).addScaledVector(along, -along.z).normalize(), side = along.clone().cross(front);
    const size = sizes.getPoint(t), out = off + fold;
    return path.getPoint(t).addScaledVector(side, bend(Math.cos(angle)) * (size.x + out)).addScaledVector(front, bend(Math.sin(angle)) * (size.y + out));
  };
  const surface = (angle, t, off = 0) => at(angle, t, off, folds(t, angle));
  surface.plain = (angle, t, off = 0) => at(angle, t, off, 0);
  surface.point = t => path.getPoint(t);
  // How far a point is from the part: less than 0 inside it. Good to a few millimetres near the surface.
  const count = rings.length * 2, spine = Array.from({ length: count + 1 }, (_, i) => {
    const t = i / count, along = path.getTangent(t), front = V(0, 0, 1).addScaledVector(along, -along.z).normalize(), size = sizes.getPoint(t);
    return { at: path.getPoint(t), front, side: along.clone().cross(front), wide: size.x, deep: size.y };
  });
  const line = new Float64Array(count * 7);
  for (let i = 0; i < count; i++) { const a = spine[i].at, way = spine[i + 1].at.clone().sub(a); line.set([a.x, a.y, a.z, way.x, way.y, way.z, 1 / way.lengthSq()], i * 7); }
  const power = 2 / square, size = Math.max(...rings.map(ring => Math.max(ring[3], ring[4])));
  surface.box = new THREE.Box3().setFromPoints(spine.map(({ at }) => at)).expandByScalar(size);
  surface.distance = (x, y, z) => {
    let best = Infinity, near = 0, share = 0;
    for (let i = 0; i < count; i++) {
      const n = i * 7, px = x - line[n], py = y - line[n + 1], pz = z - line[n + 2], bx = line[n + 3], by = line[n + 4], bz = line[n + 5];
      const t = Math.min(1, Math.max(0, (px * bx + py * by + pz * bz) * line[n + 6]));
      const dx = px - bx * t, dy = py - by * t, dz = pz - bz * t, d = dx * dx + dy * dy + dz * dz;
      if (d < best) { best = d; near = i; share = t; }
    }
    const a = spine[near], b = spine[near + 1], mix = (p, q) => p + (q - p) * share;
    const dx = x - mix(a.at.x, b.at.x), dy = y - mix(a.at.y, b.at.y), dz = z - mix(a.at.z, b.at.z);
    const u = dx * mix(a.side.x, b.side.x) + dy * mix(a.side.y, b.side.y) + dz * mix(a.side.z, b.side.z);
    const v = dx * mix(a.front.x, b.front.x) + dy * mix(a.front.y, b.front.y) + dz * mix(a.front.z, b.front.z);
    const flat = Math.hypot(u, v), size = (Math.abs(u / mix(a.wide, b.wide)) ** power + Math.abs(v / mix(a.deep, b.deep)) ** power) ** (1 / power);
    const out = size < 1e-3 ? -Math.min(a.wide, a.deep) : flat * (1 - 1 / size), past = Math.sqrt(Math.max(0, best - flat * flat));
    // Only the two ends have a flat cap. At a bend, the same small gap shows on the outer side.
    const end = near === 0 && share === 0 || near === count - 1 && share === 1;
    return !end || past < 1e-4 ? out : out < 0 ? Math.max(out, past) : Math.hypot(out, past);
  };
  return surface;
}

// The body as one shape: how far a point is from the trunk, the arms and the legs together. They join with a
// smooth fillet at the shoulders and the hips only. Parts that just hang close to each other stay apart.
const fillet = y => 0.06 * (y > 1.2 ? THREE.MathUtils.smoothstep(y, 1.26, 1.37) : THREE.MathUtils.smoothstep(y, 0.7, 0.84) * (1 - THREE.MathUtils.smoothstep(y, 1, 1.06)));
function join(trunk, arms, legs) {
  const all = [trunk, ...arms, ...legs], spot = V();
  const field = (x, y, z) => {
    const reach = Math.max(1e-6, fillet(y));
    spot.set(x, y, z);
    let sum = Infinity;
    for (const part of all) {
      if (sum < Infinity && part.box.distanceToPoint(spot) > sum + reach) continue;
      const d = part.distance(x, y, z);
      if (sum === Infinity) { sum = d; continue; }
      const h = Math.max(0, reach - Math.abs(sum - d)) / reach;
      sum = Math.min(sum, d) - h * h * reach / 4;
    }
    return sum;
  };
  // The way out of the shape. The step is wide, so that the shading stays smooth.
  const out = ({ x, y, z }, e = 0.004) => {
    const a = field(x + e, y - e, z - e), b = field(x - e, y - e, z + e), c = field(x - e, y + e, z - e), d = field(x + e, y + e, z + e);
    return V(a - b - c + d, c + d - a - b, b + d - a - c).normalize();
  };
  return { field, out };
}
// A part's surface, moved out to the joined shape, for the panels that lie across a join.
function joined(own, { field, out }) {
  const surface = (angle, t, off = 0) => {
    const base = own(angle, t);
    if (!fillet(base.y)) return own(angle, t, off);
    let way = V();
    for (let i = 0; i < 2; i++) { way = out(base); base.addScaledVector(way, -field(base.x, base.y, base.z)); }
    return base.addScaledVector(way, off);
  };
  return Object.assign(surface, { plain: own.plain });
}
// One mesh over a joined shape, from a grid of cells: a point in each cell that the surface crosses, moved
// onto the surface. `keep` leaves out the parts of the limbs that have a skin of their own.
function mould({ field, out }, box, cell, keep) {
  const size = box.getSize(V()), [nx, ny, nz] = [size.x, size.y, size.z].map(length => Math.ceil(length / cell) + 1), block = 4;
  const id = (i, j, k) => (i * ny + j) * nz + k, value = new Float32Array(nx * ny * nz).fill(1), near = new Uint8Array(nx * ny * nz);
  const at = (i, j, k) => [box.min.x + i * cell, box.min.y + j * cell, box.min.z + k * cell];
  // Blocks far from the surface need no more than their sign.
  for (let i = 0; i < nx; i += block) for (let j = 0; j < ny; j += block) for (let k = 0; k < nz; k += block) {
    const middle = field(...at(i + 1.5, j + 1.5, k + 1.5)), far = Math.abs(middle) > cell * 6;
    for (let a = i; a < Math.min(nx, i + block); a++) for (let b = j; b < Math.min(ny, j + block); b++) for (let c = k; c < Math.min(nz, k + block); c++) { value[id(a, b, c)] = far ? middle : field(...at(a, b, c)); near[id(a, b, c)] = far ? 0 : 1; }
  }
  const points = [], normals = [], index = [], cells = new Int32Array(nx * ny * nz).fill(-1), kept = [];
  const corners = [0, 1, 2, 3, 4, 5, 6, 7].map(n => [n & 1, n >> 1 & 1, n >> 2]), edges = corners.flatMap((a, m) => corners.map((b, n) => [m, n]).filter(([, n]) => n > m && a.reduce((sum, value, axis) => sum + Math.abs(value - corners[n][axis]), 0) === 1));
  for (let i = 0; i < nx - 1; i++) for (let j = 0; j < ny - 1; j++) for (let k = 0; k < nz - 1; k++) {
    if (!near[id(i, j, k)] && !near[id(i + 1, j + 1, k + 1)]) continue;
    const around = corners.map(([a, b, c]) => value[id(i + a, j + b, k + c)]), sum = V();
    let count = 0;
    for (const [m, n] of edges) if (around[m] < 0 !== around[n] < 0) {
      const share = around[m] / (around[m] - around[n]), [a, b] = [corners[m], corners[n]];
      sum.add(V(...a.map((from, axis) => from + (b[axis] - from) * share))); count++;
    }
    if (!count) continue;
    const point = V(...at(i, j, k)).addScaledVector(sum, cell / count);
    const way = out(point);
    point.addScaledVector(way, -field(point.x, point.y, point.z));
    cells[id(i, j, k)] = kept.length; kept.push(keep(point));
    points.push(point.x, point.y, point.z); normals.push(way.x, way.y, way.z);
  }
  const face = (a, b, c, d, flip) => { if ([a, b, c, d].every(n => n >= 0 && kept[n])) index.push(...(flip ? [a, c, b, a, d, c] : [a, b, c, a, c, d])); };
  for (let i = 1; i < nx - 1; i++) for (let j = 1; j < ny - 1; j++) for (let k = 1; k < nz - 1; k++) {
    const inside = value[id(i, j, k)] < 0, cellAt = (a, b, c) => cells[id(i - a, j - b, k - c)];
    if (inside !== value[id(i + 1, j, k)] < 0) face(cellAt(0, 1, 1), cellAt(0, 0, 1), cellAt(0, 0, 0), cellAt(0, 1, 0), !inside);
    if (inside !== value[id(i, j + 1, k)] < 0) face(cellAt(1, 0, 1), cellAt(1, 0, 0), cellAt(0, 0, 0), cellAt(0, 0, 1), !inside);
    if (inside !== value[id(i, j, k + 1)] < 0) face(cellAt(1, 1, 0), cellAt(0, 1, 0), cellAt(0, 0, 0), cellAt(1, 0, 0), !inside);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(kept.length * 2), 2));
  geometry.setIndex(index);
  return geometry;
}

// A piece of a surface. With `off` it is a panel that stands on the surface and has its own edge.
function skin(surface, { from = -FRONT, to = FRONT * 3, top = 0, bottom = 1, off = 0, across = 22, down = 40, shade = () => 1 }) {
  const edge = off ? [[0, -0.002], [0, off * 0.55], [0.012, off * 0.88], [0.03, off]] : [[0, 0]];
  const steps = count => [...edge, ...Array.from({ length: count - 1 }, (_, i) => [(i + 1) / count, off]).filter(([at]) => !off || (at > 0.03 && at < 0.97)), ...edge.map(([at, height]) => [1 - at, height]).reverse()];
  const columns = steps(across), rows = steps(down), points = [], index = [], shades = [];
  const limit = (value, angle) => typeof value === 'function' ? value(angle) : value;
  for (const [u, high] of columns) {
    const angle = from + (to - from) * u, a = limit(top, angle), b = limit(bottom, angle);
    for (const [v, height] of rows) {
      const t = a + (b - a) * v, point = surface(angle, t, Math.min(high, height));
      points.push(point.x, point.y, point.z); shades.push(shade(angle, t));
    }
  }
  for (let i = 0; i < columns.length - 1; i++) for (let j = 0; j < rows.length - 1; j++) {
    const p = i * rows.length + j, next = p + rows.length;
    index.push(p, p + 1, next, next, p + 1, next + 1);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(points.length / 3 * 2), 2));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  geometry.userData.shades = shades;
  return geometry;
}

// A foot as a surface: outlines stacked from the floor to the ankle. Each row is [height, toe, heel, widest place,
// half width, roundness]. `far` is the way along the outline from the tip of the toe, for the teeth of the sole.
function boot(s) {
  const rows = [
    [0.145, 0.182, -0.08, 0.055, 0.0535, 0.8], [0.175, 0.184, -0.081, 0.055, 0.055, 0.8], [0.197, 0.18, -0.08, 0.05, 0.055, 0.82], [0.212, 0.167, -0.078, 0.04, 0.054, 0.85],
    [0.222, 0.146, -0.0755, 0.028, 0.0525, 0.88], [0.231, 0.118, -0.073, 0.014, 0.0515, 0.92], [0.241, 0.088, -0.071, 0.002, 0.0505, 0.96], [0.253, 0.064, -0.0705, -0.007, 0.0505, 1], [0.27, 0.052, -0.07, -0.01, 0.0512, 1], [0.32, 0.049, -0.069, -0.01, 0.051, 1],
  ];
  const row = y => {
    let i = 0; while (i < rows.length - 2 && y > rows[i + 1][0]) i++;
    const [p, a, b, q] = [rows[Math.max(0, i - 1)], rows[i], rows[i + 1], rows[Math.min(rows.length - 1, i + 2)]], t = THREE.MathUtils.clamp((y - a[0]) / (b[0] - a[0]), 0, 1), wide = b[0] - a[0];
    return a.map((from, n) => {
      const m = i ? (b[n] - p[n]) / (b[0] - p[0]) * wide : b[n] - from, k = q === b ? b[n] - from : (q[n] - from) / (q[0] - a[0]) * wide;
      return from + t * (m + t * (3 * (b[n] - from) - 2 * m - k + t * (m + k - 2 * (b[n] - from))));
    });
  };
  const turn = s * 0.12, smooth = THREE.MathUtils.smoothstep;
  const surface = (angle, t, off = 0) => {
    const [, toe, heel, middle, wide, power] = row(-t), c = -Math.cos(angle), f = Math.sin(angle), low = 1 - smooth(-t, 0.21, 0.255);
    const z = middle + Math.sign(f) * Math.abs(f) ** power * ((f > 0 ? toe - middle : middle - heel) + off);
    // The heel is narrower than the ball, and the toes lean to the inside.
    const x = Math.sign(c) * Math.abs(c) ** power * (wide * (1 - 0.13 * low * (1 - smooth(z, -0.05, 0.055))) + off) - s * 0.007 * low * smooth(z, 0.04, 0.17);
    return V(s * 0.106 + x * Math.cos(turn) + z * Math.sin(turn), -t, z * Math.cos(turn) - x * Math.sin(turn));
  };
  const count = 400, along = [0], spot = i => surface(FRONT + Math.PI * i / count, -0.16);
  for (let i = 1; i <= count; i++) along.push(along[i - 1] + spot(i).distanceTo(spot(i - 1)));
  const far = angle => along[Math.min(count, Math.round(Math.abs(angle - FRONT) / Math.PI * count))];
  return Object.assign(surface, { far });
}

// `place` adds a geometry in the suit's own space: x from its middle, y from the floor, z from its middle.
export function buildSuit(put, { rail, bezel, cable, dark, sheen, lit, amber, ink, print }) {
  const cloth = new THREE.MeshStandardMaterial({ color: 0x74767a, roughness: 0.95, metalness: 0, vertexColors: true });
  const hard = new THREE.MeshStandardMaterial({ color: 0x85878c, roughness: 0.6, metalness: 0.05, vertexColors: true });
  const rubber = new THREE.MeshStandardMaterial({ color: 0x262b34, roughness: 0.85, metalness: 0, vertexColors: true });
  const blue = new THREE.MeshStandardMaterial({ color: 0x3f7ec2, roughness: 0.7, metalness: 0.05, vertexColors: true });
  const edging = new THREE.MeshStandardMaterial({ color: 0x3d424c, roughness: 0.85, metalness: 0, vertexColors: true });
  const waiting = [], place = (geometry, material) => { material.vertexColors ? waiting.push([geometry, material]) : put(geometry, material); };
  const gold = new THREE.MeshBasicMaterial({ color: 0x5e3f17 });
  const glint = new THREE.MeshBasicMaterial({ color: 0x8f6a35 });

  const block = (w, h, d, x, y, z, material, radius = 0.006) => place(new RoundedBoxGeometry(w, h, d, 2, radius).translate(x, y, z), material);
  const between = (from, to, make, material) => {
    const way = to.clone().sub(from), middle = from.clone().add(to).multiplyScalar(0.5);
    place(make(way.length()).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), way.normalize())).translate(...middle.toArray()), material);
  };
  const hose = (radius, material, ...points) => place(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map(point => V(...point))), points.length * 10, radius, 10), material);
  // A flat part that sits on a surface and faces the way the surface does.
  // `plumb` keeps its sides upright where the surface leans to one side.
  const mount = (surface, angle, t, off, geometry, material, plumb = false) => {
    const e = 0.004, at = surface(angle, t, off);
    const down = surface(angle, t + e, off).sub(surface(angle, t - e, off)), out = down.clone().cross(surface(angle + e, t, off).sub(surface(angle - e, t, off))).normalize();
    const right = plumb ? V(0, 1, 0).cross(out).normalize() : down.negate().normalize().cross(out), up = out.clone().cross(right);
    place(geometry.applyMatrix4(new THREE.Matrix4().makeBasis(right, up, out).setPosition(at)), material);
  };
  const pad = (w, h, d, radius = 0.005) => new RoundedBoxGeometry(w, h, d, 2, radius);
  const ribs = (t, from, to, count, height) => t < from || t > to ? 0 : Math.sin((t - from) / (to - from) * Math.PI) ** 0.5 * height * Math.cos((t - from) / (to - from) * count * Math.PI * 2);

  // The body, from the neck to the hips, then the arms and the legs. The arms hang with a slight bend, and
  // the cloth has ribs at the elbows and the knees, so that it can fold. All five parts join into one skin.
  const away = a => Math.abs(a - FRONT);
  const step = (value, from, to) => THREE.MathUtils.smoothstep(value, from, to);
  const trunk = soft([
    [0, 1.545, 0, 0.09, 0.088], [0, 1.5, 0, 0.112, 0.096], [0, 1.45, 0, 0.15, 0.106], [0, 1.38, 0, 0.172, 0.116], [0, 1.29, 0, 0.169, 0.115],
    [0, 1.2, 0, 0.156, 0.107], [0, 1.11, 0, 0.146, 0.1], [0, 1.03, 0, 0.15, 0.103], [0, 0.96, 0, 0.142, 0.094], [0, 0.89, 0, 0.108, 0.072], [0, 0.835, 0, 0.066, 0.046], [0, 0.8, 0, 0.004, 0.004],
  ], (t, a) => 0.0022 * Math.sin(t * 46 + Math.sin(a * 2) * 2) * step(t, 0.4, 0.5) * (1 - step(t, 0.6, 0.7)), 0.86);
  const arms = [-1, 1].map(s => soft([
    [s * 0.12, 1.445, 0, 0.05, 0.056], [s * 0.165, 1.435, 0, 0.059, 0.063], [s * 0.204, 1.392, 0, 0.061, 0.064], [s * 0.226, 1.32, 0, 0.055, 0.059], [s * 0.237, 1.24, 0.002, 0.05, 0.054],
    [s * 0.243, 1.165, 0.008, 0.047, 0.05], [s * 0.246, 1.09, 0.022, 0.047, 0.05], [s * 0.246, 1.02, 0.042, 0.042, 0.045], [s * 0.244, 0.955, 0.062, 0.035, 0.038],
  ], (t, a) => ribs(t, 0.5, 0.72, 6, 0.0032) + 0.0016 * Math.sin(t * 60 + Math.sin(a + s) * 2.4)));
  const legs = [-1, 1].map(s => soft([
    [s * 0.068, 1.02, 0, 0.074, 0.09], [s * 0.08, 0.91, 0, 0.082, 0.096], [s * 0.089, 0.8, 0.002, 0.077, 0.088], [s * 0.096, 0.7, 0.006, 0.068, 0.077], [s * 0.1, 0.61, 0.01, 0.06, 0.066],
    [s * 0.101, 0.53, 0.004, 0.058, 0.063], [s * 0.102, 0.44, -0.006, 0.059, 0.066], [s * 0.103, 0.35, -0.01, 0.052, 0.058], [s * 0.104, 0.25, -0.01, 0.046, 0.054],
  ], (t, a) => ribs(t, 0.4, 0.68, 7, 0.0034) + 0.002 * Math.sin(t * 52 + Math.sin(a - s) * 2.6)));
  const whole = join(trunk, arms, legs);
  const level = y => { let low = 0, high = 1; for (let i = 0; i < 24; i++) { const middle = (low + high) / 2; if (trunk(FRONT, middle).y > y) low = middle; else high = middle; } return low; };
  const levels = { yoke: [level(1.325), level(1.37), level(1.4)], reach: level(1.28) - level(1.325) };
  const yokeEdge = a => levels.yoke[0] + (levels.yoke[1] - levels.yoke[0]) * step(away(a), 0.32, 0.52) + (levels.yoke[2] - levels.yoke[1]) * step(away(a), 0.85, 1.1);
  // A soft shadow under an edge: dark at the edge, gone after `reach`.
  const under = (t, edge, reach, depth = 0.5) => t < edge ? 1 : 1 - depth * (1 - step(t, edge, edge + reach));
  // One mesh for the trunk, the shoulders and the hips. It ends under the blue bands on the arms and the
  // ribbed bands above the knees, where the skins of the limbs start.
  const CUT = { arm: 0.45, leg: 0.437 };
  const ends = [...arms.map(limb => [limb, CUT.arm]), ...legs.map(limb => [limb, CUT.leg])].map(([limb, t]) => ({ limb, from: limb.point(t), way: limb.point(t + 0.01).sub(limb.point(t)).normalize() }));
  const middle = mould(whole, new THREE.Box3(V(-0.33, 0.6, -0.15), V(0.33, 1.55, 0.15)), 0.0105, point => ends.every(({ limb, from, way }) => point.clone().sub(from).dot(way) < 0 || limb.distance(point.x, point.y, point.z) > 0.008));
  const { position } = middle.attributes;
  middle.userData.shades = Array.from({ length: position.count }, (_, i) => {
    const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)];
    if (y < 1.24 || y > 1.42 || z < 0) return 1;
    const a = Math.atan2(z / 0.116, -x / 0.172), strength = 0.5 * (1 - step(away(a), 0.95, 1.2));
    return strength ? under(level(y), yokeEdge(a), levels.reach, strength) : 1;
  });
  place(middle, cloth);

  // The chest yoke: a hard shell with a step in its lower edge, a dark trim under it, and two slots.
  const yoke = { from: FRONT - 1.06, to: FRONT + 1.06, top: level(1.51) };
  place(skin(trunk, { from: FRONT - 1.09, to: FRONT + 1.09, top: level(1.5), bottom: a => yokeEdge(a) + 0.007, off: 0.0075, across: 40, down: 10 }), rubber);
  place(skin(trunk, { ...yoke, bottom: yokeEdge, off: 0.014, across: 44, down: 16 }), hard);
  place(skin(trunk, { from: FRONT - 0.36, to: FRONT + 0.36, top: level(1.306), bottom: level(1.165), off: 0.007, across: 16, down: 10 }), hard);
  for (const s of [-1, 1]) {
    const span = (near, far) => s < 0 ? { from: FRONT - far, to: FRONT - near } : { from: FRONT + near, to: FRONT + far };
    // Straps over the shoulders, with a buckle on each. The collar holds their upper ends.
    place(skin(trunk, { ...span(0.66, 0.86), top: level(1.507), bottom: level(1.412), off: 0.0175, across: 8, down: 12 }), blue);
    mount(trunk, FRONT + s * 0.76, level(1.426), 0.0205, pad(0.04, 0.015, 0.007, 0.003), rail);
    for (const y of [1.352, 1.343]) mount(trunk, FRONT + s * 0.17, level(y), 0.0145, pad(0.034, 0.004, 0.003, 0.001), cable);
    // Blue panels down the sides of the body.
    place(skin(trunk, { ...span(0.56, 0.76), top: a => yokeEdge(a) + 0.02, bottom: level(1.112), off: 0.005, across: 8, down: 18, shade: (a, t) => under(t, yokeEdge(a), levels.reach, 0.4) }), blue);
    // Hoses from the chest to the pack on the back.
    hose(0.0085, rubber, [s * 0.052, 1.225, 0.128], [s * 0.088, 1.205, 0.142], [s * 0.135, 1.185, 0.122], [s * 0.172, 1.2, 0.05], [s * 0.15, 1.23, -0.06]);
    between(V(s * 0.04, 1.23, 0.124), V(s * 0.064, 1.219, 0.133), long => new THREE.CylinderGeometry(0.0125, 0.0125, long, 14), rail);
  }
  // The chest module: valves, a gauge and a switch.
  const module = (dx, dy, off, geometry, material) => mount(trunk.plain, FRONT, level(1.236), off, geometry.translate(dx, dy, 0), material);
  const button = (radius, deep) => new THREE.CylinderGeometry(radius, radius, deep, 18).rotateX(FRONT);
  module(0, 0, 0.014, pad(0.082, 0.098, 0.022), rail);
  module(0, 0, 0.0255, pad(0.066, 0.082, 0.006, 0.002), cable);
  module(0.015, 0.02, 0.031, button(0.0125, 0.01), rail);
  module(0.015, 0.02, 0.0368, button(0.0095, 0.003), dark);
  module(-0.017, 0.02, 0.031, button(0.009, 0.012), blue);
  for (const [dx, colour] of [[-0.018, amber], [0, rail], [0.018, rail]]) module(dx, -0.02, 0.03, pad(0.011, 0.02, 0.008, 0.002), colour);
  // A mission patch and a name tag on the yoke.
  mount(trunk, FRONT + 0.33, level(1.425), 0.0145, print('patch', new THREE.CircleGeometry(0.023, 36)), ink);
  mount(trunk, FRONT - 0.34, level(1.42), 0.0145, print('name', new THREE.PlaneGeometry(0.056, 0.0168)), ink);
  // The belt: a wide band, two buckles, and a pouch on the hip. It follows the cloth where the hips start.
  // Points move straight out only, so its edges stay level.
  const waist = (angle, t, off = 0) => {
    const point = trunk.plain(angle, t), out = V(point.x / 0.15 ** 2, 0, point.z / 0.103 ** 2).normalize();
    for (let i = 0; i < 4; i++) point.addScaledVector(out, -whole.field(point.x, point.y, point.z));
    return point.addScaledVector(out, off);
  };
  place(skin(waist, { top: level(1.1), bottom: level(1.03), off: 0.009, across: 44, down: 6 }), hard);
  place(skin(waist, { top: level(1.076), bottom: level(1.054), off: 0.0125, across: 44, down: 4 }), rubber);
  for (const s of [-1, 1]) mount(waist, FRONT + s * 0.42, level(1.065), 0.0145, pad(0.034, 0.04, 0.01, 0.003), rail);
  mount(trunk, FRONT + 1.12, level(1.03), 0.02, pad(0.07, 0.085, 0.034, 0.01), cloth);
  mount(trunk, FRONT + 1.12, level(1.055), 0.0395, pad(0.07, 0.03, 0.005, 0.002), bezel);

  // The pack on the back.
  block(0.3, 0.41, 0.075, 0, 1.265, -0.135, hard, 0.02);
  block(0.2, 0.05, 0.06, 0, 1.54, -0.13, bezel, 0.01);

  // The neck ring, and the helmet that locks into it.
  const ring = (radius, height, y, material) => place(new THREE.CylinderGeometry(radius, radius, height, 48).scale(1, 1, 1.05).translate(0, y, 0), material);
  // A collar slopes from the ring down to the yoke.
  place(new THREE.LatheGeometry([[0.112, 1.493], [0.132, 1.489], [0.1385, 1.494], [0.1385, 1.499], [0.128, 1.517], [0.121, 1.531], [0.112, 1.533]].map(([x, y]) => new THREE.Vector2(x, y)), 56).scale(1, 1, 0.94), rubber);
  ring(0.119, 0.016, 1.528, bezel); ring(0.1235, 0.013, 1.5435, rail); ring(0.116, 0.012, 1.5555, bezel);
  for (const angle of [0.35, Math.PI - 0.35]) block(0.024, 0.026, 0.014, Math.cos(angle) * 0.123, 1.541, Math.sin(angle) * 0.13, rail, 0.003);
  const helmet = (angle, t, off = 0) => {
    const dome = t < 0.55, q = dome ? t / 0.55 * FRONT : (t - 0.55) / 0.45, size = dome ? Math.sin(q) : 1 - 0.19 * q * q;
    return V(-Math.cos(angle) * (0.13 * size + off * (dome ? size : 1)), 1.675 + (dome ? Math.cos(q) * (0.142 + off) : -0.122 * q), Math.sin(angle) * (0.14 * size + off * (dome ? size : 1)));
  };
  place(skin(helmet, { across: 44, down: 36 }), hard);
  // An opening with round corners: the rim, the glass, and a sun visor pulled halfway down.
  const opening = (half, top, bottom, off, material, cut = 1) => {
    const curve = a => (1 - Math.min(1, Math.abs((a - FRONT) / half)) ** 3.4) ** (1 / 3.4), middle = (top + bottom) / 2;
    place(skin(helmet, { from: FRONT - half, to: FRONT + half, top: a => middle + (top - middle) * curve(a), bottom: a => middle + (bottom - middle) * curve(a) * cut, off, across: 36, down: 12 }), material);
  };
  opening(1.2, 0.27, 0.9, 0.006, bezel); opening(1.11, 0.305, 0.865, 0.0085, dark); opening(1.09, 0.315, 0.855, 0.0115, gold, -0.35);
  place(skin(helmet, { from: FRONT + 0.36, to: FRONT + 0.62, top: a => 0.4 + (a - FRONT - 0.36) * 0.06, bottom: a => 0.422 + (a - FRONT - 0.36) * 0.06, off: 0.013, across: 6, down: 4 }), glint);
  place(skin(helmet, { from: FRONT - 0.62, to: FRONT - 0.5, top: a => 0.57 + (a - FRONT + 0.56) * 0.2, bottom: 0.78, off: 0.0105, across: 5, down: 10 }), sheen);
  // The blue line over the crown, and the pivots.
  for (const s of [-1, 1]) {
    place(skin(helmet, { from: FRONT + s * 0.06 - 0.05, to: FRONT + s * 0.06 + 0.05, top: 0.02, bottom: 0.255, off: 0.0025, across: 4, down: 14 }), blue);
    between(V(s * 0.12, 1.682, 0.008), V(s * 0.1365, 1.682, 0.008), long => new THREE.CylinderGeometry(s > 0 ? 0.03 : 0.0255, s > 0 ? 0.034 : 0.029, long, 32), bezel);
    between(V(s * 0.134, 1.682, 0.008), V(s * 0.139, 1.682, 0.008), long => new THREE.CylinderGeometry(0.0125, 0.0135, long, 24), rail);
  }
  // One pod with a camera above a lamp, on the pivot at the suit's left side. That pivot is wider, and a short
  // neck with a tilt ring holds the pod against it.
  {
    const seat = new THREE.Matrix4().makeTranslation(0.16, 1.684, 0);
    const pod = (geometry, material) => place(geometry.applyMatrix4(seat), material);
    const plate = (w, h, d, z, material, radius) => pod(new RoundedBoxGeometry(w, h, d, 2, radius).translate(0, 0, z), material);
    const neck = (radius, from, to, material) => pod(new THREE.CylinderGeometry(radius, radius, to - from, 32).rotateZ(FRONT).translate((from + to) / 2, -0.002, 0.008), material);
    neck(0.0185, -0.0255, -0.016, rubber); neck(0.0215, -0.0222, -0.0194, rail);
    plate(0.036, 0.058, 0.086, 0.028, hard, 0.011);
    plate(0.029, 0.05, 0.006, 0.0705, rubber, 0.0028);
    const round = (front, back, long, y, z, material, x = 0) => pod(new THREE.CylinderGeometry(front, back, long, 28).rotateX(FRONT).translate(x, y, z), material);
    round(0.0118, 0.0126, 0.008, 0.0105, 0.0765, rail); round(0.0098, 0.0098, 0.002, 0.0105, 0.0802, dark); round(0.0045, 0.0045, 0.001, 0.0105, 0.0814, sheen);
    round(0.0082, 0.0088, 0.004, -0.0142, 0.0745, rail); round(0.0066, 0.0066, 0.002, -0.0142, 0.0762, lit);
    round(0.0014, 0.0014, 0.002, -0.0045, 0.0738, amber, 0.0112);
  }

  for (const s of [-1, 1]) {
    const outer = s < 0 ? 0 : Math.PI, facing = (centre, half) => ({ from: centre - half, to: centre + half });
    const side = s < 0 ? 0 : 1, arm = joined(arms[side], whole);
    place(skin(arms[side], { top: 0.425, across: 26, down: 48, shade: (a, t) => under(t, 0.465, 0.035, 0.35) * under(1 - t, 0.075, 0.04, 0.45) }), cloth);
    place(skin(arm, { ...facing(outer, 2), top: 0.168, bottom: 0.186, off: 0.0045, across: 36, down: 3 }), rubber);
    place(skin(arm, { ...facing(outer, 1.15), top: 0.2, bottom: a => 0.37 - 0.05 * (Math.abs(a - outer) / 1.15) ** 2, off: 0.009, across: 14, down: 12 }), hard);
    place(skin(arm, { top: 0.418, bottom: 0.465, off: 0.004, across: 36, down: 4 }), blue);
    place(skin(arm.plain, { ...facing(outer - s * 0.5, 0.75), top: 0.565, bottom: 0.665, off: 0.011, across: 12, down: 8 }), hard);
    place(skin(arm, { top: 0.925, bottom: 0.965, off: 0.008, across: 30, down: 3 }), rail);
    place(skin(arm, { top: 0.965, bottom: 0.995, off: 0.005, across: 30, down: 3 }), blue);
    if (s > 0) {
      // The wrist computer.
      place(skin(arm, { top: 0.79, bottom: 0.84, off: 0.004, across: 24, down: 3 }), rubber);
      mount(arm, FRONT + 0.75, 0.815, 0.011, pad(0.05, 0.066, 0.018), rubber);
      mount(arm, FRONT + 0.75, 0.815, 0.0205, pad(0.038, 0.05, 0.003, 0.001), dark);
      for (const [dt, wide] of [[-0.018, 0.026], [-0.004, 0.018], [0.01, 0.022]]) mount(arm, FRONT + 0.75, 0.815 + dt, 0.0225, new THREE.PlaneGeometry(wide, 0.0035), amber);
    } else mount(arm, FRONT - 0.7, 0.81, 0.008, pad(0.044, 0.07, 0.014), cloth);

    // The glove: a palm, four fingers a little curled, and a thumb to the front.
    const wrist = V(s * 0.244, 0.952, 0.063), hand = (x, y, z) => V(x, y, z).applyAxisAngle(V(1, 0, 0), -0.22).add(wrist);
    const finger = (radius, ...points) => points.slice(1).forEach((point, i) => between(hand(...points[i]), hand(...point), long => new THREE.CapsuleGeometry(radius - i * 0.0008, long, 4, 10), rubber));
    place(new THREE.SphereGeometry(1, 20, 14).scale(0.0335, 0.03, 0.0365).translate(wrist.x, 0.958, 0.0615), rubber);
    place(new RoundedBoxGeometry(0.037, 0.086, 0.076, 3, 0.014).translate(0, -0.042, 0).rotateX(-0.22).translate(...wrist.toArray()), rubber);
    place(new RoundedBoxGeometry(0.008, 0.046, 0.054, 2, 0.003).translate(s * 0.0185, -0.044, 0).rotateX(-0.22).translate(...wrist.toArray()), bezel);
    [[-0.029, 0.8], [-0.0097, 0.95], [0.0097, 1], [0.029, 0.92]].forEach(([z, long]) => finger(0.0098, [0, -0.076, z], [-s * 0.003, -0.076 - 0.036 * long, z], [-s * 0.014, -0.076 - 0.063 * long, z], [-s * 0.03, -0.076 - 0.08 * long, z]));
    finger(0.0112, [0, -0.026, 0.032], [-s * 0.007, -0.056, 0.05], [-s * 0.014, -0.088, 0.052]);

    // The leg: soft cloth, with a panel from the hip to the knee on the outer side and blue piping on
    // the panel's seams.
    const leg = joined(legs[side], whole);
    // The same surface goes on above the leg's end, so that the seams run in under the belt.
    const hip = joined((angle, t, off) => t < 0 ? legs[side](angle, 0, off).add(V(0, -t * 0.77, 0)) : legs[side](angle, t, off), whole);
    const ribbed = (surface, pitch, height) => (angle, t, off = 0) => surface(angle, t, off + (off > 0 ? height * Math.cos(t / pitch * Math.PI * 2) : 0));
    place(skin(legs[side], { top: 0.415, across: 28, down: 52, shade: (a, t) => under(t, 0.47, 0.03, 0.35) * under(t, 0.67, 0.03, 0.35) * under(1 - t, 0.2, 0.05, 0.5) }), cloth);
    place(skin(hip, { ...facing(outer, 1.22), top: -0.034, bottom: 0.43, off: 0.0035, across: 26, down: 40 }), cloth);
    for (const edge of [-1.22, 1.22]) place(skin(hip, { ...facing(outer + edge, 0.034), top: -0.035, bottom: 0.43, off: 0.0056, across: 6, down: 40 }), blue);
    // The knee: a domed cap between two ribbed bands.
    for (const [top, bottom] of [[0.4, 0.484], [0.602, 0.678]]) place(skin(ribbed(leg.plain, 0.0105, 0.0009), { top, bottom, off: 0.0072, across: 36, down: 64 }), cloth);
    const [low, high] = [0.542, 0.068], round = a => high * (1 - Math.min(1, Math.abs((a - FRONT) / 1.08)) ** 3.2) ** (1 / 3.2);
    const dome = (angle, t, off = 0) => leg.plain(angle, t, off + (off > 0 ? 0.011 * Math.max(0, 1 - ((angle - FRONT) / 1.08) ** 2) * Math.max(0, 1 - ((t - low) / high) ** 2) : 0));
    place(skin(dome, { ...facing(FRONT, 1.08), top: a => low - round(a), bottom: a => low + round(a), off: 0.0125, across: 30, down: 24 }), hard);
    // A pocket on the thigh, and one on the calf over the gaiter. Each has a flap that wraps its top, and a clip.
    const thigh = (geometry, material) => mount(leg, outer - s * 0.45, 0.245, 0.006, geometry, material, true), calf = (geometry, material) => mount(leg, outer - s * 0.1, 0.785, 0.011, geometry, material, true);
    thigh(pad(0.078, 0.112, 0.022, 0.008), cloth);
    thigh(pad(0.0815, 0.038, 0.0255, 0.007).translate(0, 0.0388, 0), hard);
    thigh(pad(0.014, 0.014, 0.004, 0.0015).translate(0, 0.0285, 0.0137), rail);
    calf(pad(0.062, 0.108, 0.034, 0.009), cloth);
    calf(pad(0.0655, 0.038, 0.0375, 0.008).translate(0, 0.0368, 0), hard);
    calf(button(0.0085, 0.006).translate(0, 0.0285, 0.0205), rubber);
    // The leg ends in a quilted gaiter with a dark band at each end. It covers the top of the boot.
    place(skin(ribbed(leg, 0.0105, 0.0009), { top: a => 0.79 + 0.012 * Math.cos(a - FRONT), bottom: 0.945, off: 0.009, across: 32, down: 90 }), cloth);
    for (const t of [0.822, 0.914]) {
      place(skin(leg, { top: t, bottom: t + 0.026, off: 0.0145, across: 32, down: 4 }), rubber);
      mount(leg, FRONT + s * 0.6, t + 0.013, 0.0155, pad(0.026, 0.014, 0.005, 0.002), edging);
    }
    // The boot: a soft upper with a toe cap and a heel cap, a strap over the instep, a rubber edge, and a thick
    // sole with teeth. Its place along the surface is the height, counted down from the floor.
    const foot = boot(s), rim = a => 0.183 + 0.008 * (1 - step(away(a), 0.6, 1.3)) + 0.006 * step(away(a), 2.1, 2.8);
    const strap = a => 0.256 - 0.05 * step(away(a), 0.35, 2.7), tooth = a => step(Math.cos(foot.far(a) / 0.019 * Math.PI * 2), -0.45, 0.35);
    place(skin(foot, { top: -0.31, bottom: -0.165, across: 60, down: 40, shade: (a, t) => 1 - 0.4 * (1 - step(-t - rim(a), 0, 0.015)) }), cloth);
    place(skin(foot, { ...facing(FRONT, 1.12), top: a => -0.2255 + 0.022 * step(away(a), 0.55, 1.12), bottom: -0.175, off: 0.0035, across: 40, down: 18 }), hard);
    place(skin(foot, { ...facing(-FRONT, 0.95), top: a => -0.236 + 0.03 * step(Math.abs(a + FRONT), 0.35, 0.95), bottom: -0.175, off: 0.0035, across: 24, down: 14 }), hard);
    place(skin(foot, { ...facing(FRONT, 0.5), top: -0.3, bottom: -0.2325, off: 0.0045, across: 14, down: 24 }), hard);
    place(skin(foot, { top: a => -strap(a) - 0.0065, bottom: a => -strap(a) + 0.0065, off: 0.0082, across: 72, down: 4 }), rubber);
    mount(foot, FRONT + (outer - FRONT) * 0.72, -strap(FRONT + 0.72 * (outer - FRONT)), 0.0092, pad(0.022, 0.018, 0.005, 0.002), rail);
    place(skin(foot, { top: a => -rim(a), bottom: -0.166, off: 0.0062, across: 80, down: 8 }), edging);
    place(skin(foot, { top: a => -0.1715, bottom: a => -0.158 + 0.0115 * tooth(a), off: 0.0105, across: 360, down: 5 }), rubber);
    place(skin(foot, { top: -0.165, bottom: -0.1475, off: 0.002, across: 60, down: 3 }), rubber);
  }

  // The room's lamps cast no shadows, so the suit carries its own: each point is darker where the other
  // parts close it in, and a little darker underneath. This is worked out once, when the room is built.
  const closest = (x, y, z) => {
    const d = Math.min(Math.hypot(x, (y - 1.675) * 0.96, z * 0.95) - 0.134, Math.max(Math.hypot(x, z) - 0.121, Math.abs(y - 1.54) - 0.02), Math.max(Math.abs(x) - 0.15, Math.abs(y - 1.265) - 0.205, Math.abs(z + 0.135) - 0.037));
    return Math.min(d, whole.field(x, y, z));
  };
  for (const [geometry, material] of waiting) {
    if (!geometry.attributes.normal) geometry.computeVertexNormals();
    const { position, normal } = geometry.attributes, { shades } = geometry.userData, colours = new Float32Array(position.count * 3), known = new Map();
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i), y = position.getY(i), z = position.getZ(i), nx = normal.getX(i), ny = normal.getY(i), nz = normal.getZ(i);
      const key = `${Math.round(x * 2e3)},${Math.round(y * 2e3)},${Math.round(z * 2e3)},${Math.round(nx * 4)},${Math.round(ny * 4)},${Math.round(nz * 4)}`;
      let light = known.get(key);
      if (light === undefined) {
        const start = closest(x, y, z);
        let shut = 0;
        for (const [reach, weight] of [[0.03, 0.4], [0.08, 0.36], [0.16, 0.24]]) shut += weight * Math.min(1, Math.max(0, 1 - (closest(x + nx * reach, y + ny * reach, z + nz * reach) - start) / reach));
        light = (1 - 0.8 * Math.min(1, shut)) * (0.87 + 0.13 * Math.min(1, ny + 0.7));
        known.set(key, light);
      }
      // The belt's shadow starts behind the belt and fades out below it, so its edge never shows.
      if (geometry === middle && Math.abs(x) < 0.18) light *= 1 - 0.42 * step(y, 0.975, 1.035) * (1 - step(y, 1.05, 1.075));
      light = Math.max(0.14, light * (shades?.[i] ?? 1));
      colours.set([light ** 1.15, light ** 1.07, light], i * 3);
    }
    geometry.setAttribute('color', new THREE.BufferAttribute(colours, 3));
    put(geometry, material);
  }
}
