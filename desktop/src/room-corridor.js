// The rest of the station, through the hatch's window: a connecting tunnel, a bright module, and one
// more module behind an open hatchway. It is a real model in metres, at its true size and distance.
//
// Nothing is cut out of the back wall. The vertex shader draws each point where the eye would see it
// through the window, but presses the depth into the thickness of the door. Straight lines stay
// straight, and nearer parts still hide the ones behind them. The pressed depth is coarse far away, so
// only the faces towards the eye are drawn, and a large face has a hole where another one covers it.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const HEAD = 0.085; // How far the eye moves sideways when the head turns, so the view shifts behind the rim.

// In this model x is right, y is up from the window's middle, and z is the distance from the eye.
// `glass` is the window's distance, `radius` its size, and `behind` the depth that is free in the door.
export function buildCorridor({ glass, radius, behind }) {
  const WHITE = 0xa6badf, PANEL = 0x7188b8, FRAME = 0x4d6296, DARK = 0x1c2538, RAIL = 0xc79a3f, ORANGE = 0xc8683f, BLUE = 0x3f7ec2;
  const TUNNEL = { half: 0.54, cut: 0.2, end: 15 }, NODE = { half: 1.05, end: 23 }, LAST = { half: 1.05, end: 33 };
  // Lamps: place, strength, and the part of the station that they light.
  const lamps = [];
  for (let z = 4.4; z < TUNNEL.end; z += 2.4) lamps.push({ x: 0, y: 0.44, z, power: 0.34, from: 0, to: TUNNEL.end + 0.3 });
  for (const z of [16.6, 19, 21.4]) for (const x of [-0.6, 0.6]) lamps.push({ x, y: 0.95, z, power: 1.05, from: TUNNEL.end - 1.6, to: NODE.end + 0.1 });
  for (const z of [25, 28, 31]) lamps.push({ x: 0, y: 0.95, z, power: 1.25, from: NODE.end - 0.1, to: LAST.end + 1 });
  const parts = [];
  const place = new THREE.Vector3(), normal = new THREE.Vector3(), toLamp = new THREE.Vector3(), base = new THREE.Color();
  // Bakes the lamps' light into the part. `glow` parts keep their colour.
  function add(geometry, colour, glow = false) {
    const flat = geometry.index ? geometry.toNonIndexed() : geometry;
    const { position, normal: normals } = flat.attributes, colours = new Float32Array(position.count * 3);
    base.set(colour);
    for (let i = 0; i < position.count; i++) {
      let light = 1;
      if (!glow) {
        place.fromBufferAttribute(position, i); normal.fromBufferAttribute(normals, i);
        light = 0.13 + 0.05 * normal.y;
        for (const lamp of lamps) {
          if (place.z < lamp.from || place.z > lamp.to) continue;
          toLamp.set(lamp.x, lamp.y, lamp.z).sub(place);
          const far = toLamp.length();
          light += lamp.power * Math.max(0, normal.dot(toLamp) / far * 0.85 + 0.15) / (0.25 + far * far);
        }
      }
      colours.set([base.r * light, base.g * light, base.b * light], i * 3);
    }
    const plain = new THREE.BufferGeometry();
    plain.setAttribute('position', position); plain.setAttribute('color', new THREE.BufferAttribute(colours, 3));
    parts.push(plain);
  }
  // `z` is the near end. Long parts are divided, so that the light can change along them.
  const box = (w, h, long, x, y, z, colour, glow, turn = 0) => add(new THREE.BoxGeometry(w, h, long, Math.ceil(w / 0.3), Math.ceil(h / 0.3), Math.ceil(long / 0.4)).rotateZ(turn).translate(x, y, z + long / 2), colour, glow);
  const soft = (w, h, long, x, y, z, colour, round = 0.02, turn = 0) => add(new RoundedBoxGeometry(w, h, long, 2, round).rotateZ(turn).translate(x, y, z + long / 2), colour);
  const pipe = (r, x, y, z, long, colour) => add(new THREE.CylinderGeometry(r, r, long, 10, Math.ceil(long / 0.4)).rotateX(Math.PI / 2).translate(x, y, z + long / 2), colour);
  const post = (r, long, x, y, z, colour) => add(new THREE.CylinderGeometry(r, r, long, 10).translate(x, y, z), colour);
  const trace = (path, w, h, r) => { path.moveTo(w - r, -h); for (const [x, y, from] of [[w - r, r - h, -0.5], [w - r, h - r, 0], [r - w, h - r, 0.5], [r - w, r - h, 1]]) path.absarc(x, y, r, from * Math.PI, (from + 0.5) * Math.PI); path.closePath(); return path; };
  // A flat wall or a frame across the way, with a round-cornered opening. Its front faces the eye.
  const across = (w, h, r, hole, z, deep, colour) => {
    const shape = trace(new THREE.Shape(), w, h, r);
    if (hole) shape.holes.push(trace(new THREE.Path(), ...hole));
    add(new THREE.ExtrudeGeometry(shape, { depth: deep, bevelEnabled: false, curveSegments: 10 }).translate(0, 0, z), colour);
  };

  // The door's own thickness: the window is a short metal sleeve with a dark seal by the glass.
  const sleeve = (from, to, near, far, colour) => {
    const geometry = new THREE.CylinderGeometry(far, near, to - from, 64, 4, true).scale(-1, 1, 1).rotateX(Math.PI / 2).translate(0, 0, (from + to) / 2);
    const { normal: normals } = geometry.attributes;
    const shades = new Float32Array(normals.count * 3);
    base.set(colour);
    // Its inside faces the middle. The lower half catches the light.
    for (let i = 0; i < normals.count; i++) { const light = 0.3 - normals.getY(i) * 0.24; shades.set([base.r * light, base.g * light, base.b * light], i * 3); }
    geometry.setAttribute('color', new THREE.BufferAttribute(shades, 3));
    geometry.deleteAttribute('normal'); geometry.deleteAttribute('uv');
    parts.push(geometry.toNonIndexed());
  };
  const wide = radius * 0.92; // Its near edge is just behind the ring round the window.
  sleeve(glass + 0.001, glass + 0.03, wide, wide, DARK);
  sleeve(glass + 0.03, glass + 0.2, wide, wide, WHITE);

  // The tunnel: eight sides, ribs, lamps, handrails and cables.
  const { half, cut } = TUNNEL, start = 2.6, run = TUNNEL.end - start;
  const flat = 2 * (half - cut), slant = cut * Math.SQRT2, inset = half - cut / 2;
  box(flat, 0.04, run, 0, -half - 0.02, start, FRAME); box(flat, 0.04, run, 0, half + 0.02, start, PANEL);
  for (const s of [-1, 1]) {
    box(0.04, flat, run, s * (half + 0.02), 0, start, WHITE);
    for (const v of [-1, 1]) box(slant, 0.04, run, s * (inset + 0.014), v * (inset + 0.014), start, v > 0 ? WHITE : PANEL, false, -s * v * Math.PI / 4);
  }
  for (let z = 3.2; z < TUNNEL.end; z += 1.2) {
    const outline = size => { const [a, b] = [size, size - cut * size / half]; return [[a, -b], [a, b], [b, a], [-b, a], [-a, b], [-a, -b], [-b, -a], [b, -a]].map(([x, y]) => new THREE.Vector2(x, y)); };
    const shape = new THREE.Shape(outline(half + 0.03)); shape.holes.push(new THREE.Path(outline(half - 0.045)));
    add(new THREE.ExtrudeGeometry(shape, { depth: 0.09, bevelEnabled: false }).translate(0, 0, z), FRAME);
    // Between two ribs: a wall panel on each side, a lamp above and a tread below.
    for (const s of [-1, 1]) {
      box(0.012, 0.25, 0.86, s * (half - 0.006), -0.06, z + 0.21, PANEL);
      for (const e of [0.2, 0.98]) box(0.06, 0.03, 0.03, s * (half - 0.03), 0.16, z + e, DARK);
    }
    box(0.4, 0.012, 0.9, 0, 0.006 - half, z + 0.2, DARK);
    box(0.16, 0.03, 0.7, 0, half - 0.015, z + 0.3, 0xe6efff, true);
  }
  for (const s of [-1, 1]) pipe(0.014, s * (half - 0.062), 0.16, 3, TUNNEL.end - 3.1, RAIL);
  pipe(0.02, -0.42, 0.335, start, run + 1.2, ORANGE); pipe(0.016, -0.375, 0.375, start, run + 1.2, DARK); pipe(0.016, 0.4, 0.35, start, run + 1.2, BLUE);

  // The bright module. The tunnel ends in a thick collar.
  across(1.1, 1.1, 0.2, [half - 0.075, half - 0.075, 0.17], TUNNEL.end, 0.22, WHITE);
  function module(from, to, wall) {
    const long = to - from;
    box(2.2, 0.04, long, 0, -wall - 0.02, from, FRAME); box(2.2, 0.04, long, 0, wall + 0.02, from, PANEL);
    for (const s of [-1, 1]) {
      box(0.04, 2.2, long, s * (wall + 0.02), 0, from, DARK);
      for (let z = from + 0.1; z + 1 < to; z += 1.1) {
        box(0.08, 0.92, 1, s * (wall - 0.04), 0.5, z, WHITE); box(0.08, 0.92, 1, s * (wall - 0.04), -0.5, z, PANEL);
        box(0.05, 0.05, 0.6, s * (wall - 0.13), 0.02, z + 0.2, RAIL);
      }
      box(0.24, 0.04, long - 0.6, s * 0.6, wall - 0.02, from + 0.3, 0xf2f7ff, true);
    }
  }
  module(TUNNEL.end + 0.22, NODE.end, NODE.half);
  // On its walls: a laptop on an arm, stowage bags, and the hatch of the next opening, swung aside.
  box(0.32, 0.022, 0.022, 0.78, -0.12, 18.4, DARK); soft(0.36, 0.24, 0.03, 0.5, -0.02, 18.38, DARK, 0.012, -0.08);
  add(new THREE.PlaneGeometry(0.31, 0.185).rotateY(Math.PI).rotateZ(-0.08).translate(0.5, -0.02, 18.34), 0x6fb0f2, true);
  soft(0.34, 0.42, 0.5, -0.78, -0.42, 19.6, WHITE, 0.07, 0.1); box(0.38, 0.05, 0.56, -0.78, -0.4, 19.56, BLUE, false, 0.1);
  soft(0.3, 0.3, 0.4, -0.72, -0.82, 18.3, ORANGE, 0.06, -0.12);
  // Its far wall: a frame round the open hatchway, bolts, and lockers beside it.
  const way = [0.4, 0.5, 0.15];
  across(1.1, 1.1, 0.05, [0.5, 0.6, 0.18], NODE.end, 0.3, WHITE); across(0.432, 0.532, 0.172, way, NODE.end, 0.3, WHITE);
  across(0.52, 0.62, 0.2, [0.43, 0.53, 0.17], NODE.end - 0.1, 0.1, FRAME);
  for (const s of [-1, 1]) for (const y of [-0.4, 0, 0.4]) box(0.05, 0.09, 0.05, s * 0.475, y, NODE.end - 0.15, RAIL);
  soft(0.09, 0.98, 0.72, 0.66, 0, NODE.end - 0.86, PANEL, 0.03); // The open hatch, edge on.
  post(0.02, 1.02, 0.6, 0, NODE.end - 0.1, DARK);
  box(0.2, 0.26, 0.05, -0.72, 0.3, NODE.end - 0.05, DARK); box(0.15, 0.09, 0.01, -0.72, 0.35, NODE.end - 0.2, 0x7fd6a0, true);

  // The last module ends at a closed hatch with a window of its own.
  module(NODE.end + 0.3, LAST.end, LAST.half);
  across(1.1, 1.1, 0.05, [0.48, 0.6, 0.18], LAST.end, 0.05, WHITE);
  across(0.5, 0.62, 0.2, [0.41, 0.53, 0.14], LAST.end - 0.15, 0.15, FRAME); across(0.43, 0.55, 0.16, [0.19, 0.19, 0.189], LAST.end - 0.3, 0.05, PANEL);
  add(new THREE.CylinderGeometry(0.2, 0.2, 0.08, 32).rotateX(Math.PI / 2).translate(0, 0, LAST.end - 0.36), WHITE);
  add(new THREE.CircleGeometry(0.145, 32).rotateY(Math.PI).translate(0, 0, LAST.end - 0.55), 0x1d3566, true);

  const geometry = mergeGeometries(parts);
  // 1 / depth is linear, from the glass (where the depth stays) to far away (`behind` it).
  const slope = (1 / glass - 1 / (glass + behind)) * glass, floor = 1 / (glass + behind);
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide, // The model's z runs away from the eye, which turns its faces round. The hidden sides stay out.
    uniforms: { eye: { value: new THREE.Vector2() }, glass: { value: glass }, radius: { value: radius }, press: { value: new THREE.Vector2(floor, slope) } },
    vertexShader: `
      attribute vec3 color; uniform vec2 eye, press; uniform float glass; varying vec3 tint, spot;
      void main() {
        tint = color;
        vec2 seen = (position.xy - eye) * glass + eye * position.z; // On the window, times the distance.
        spot = vec3(seen, position.z);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(seen / glass, -position.z, press.x * position.z + press.y);
      }`,
    fragmentShader: `
      uniform float radius; varying vec3 tint, spot;
      void main() {
        if (length(spot.xy / spot.z) > radius) discard;
        gl_FragColor = vec4(tint, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false; // The shader moves the points, so their bounds are wrong.
  return { mesh, look(right, up) { material.uniforms.eye.value.set(right * HEAD, up * HEAD); } };
}
