// Desktop scene baseline copied from the approved planetary study on 2026-10-15.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createCompletionSystem } from './completion.js';
import { createSystemTravel, travelStyles } from './travel.js';
import { createRenderLoop } from './render-loop.js';
import { createFramePacer } from './frame-pacer.js';
import { connectVisibility, isFullscreen, toggleFullscreen, reportRendering, desktop, onOpenSettings } from './platform.js';
import { createAppController } from './app-controller.js';
import { createAppUI, setupSettingsTabs } from './app-ui.js';
import { createTasksView } from './tasks-view.js';
import { createNotesView } from './notes-view.js';
import { noteColor, noteTitle } from './notes-model.js';
import { createProbes } from './probes.js';
import { createProbeCallout } from './probe-callout.js';
import { createPlanetNotes } from './planet-notes.js';
import { createAgents } from './agents.js';
import { radialFade } from './canvas-paint.js';
import { createControlRoom } from './control-room.js';
import { formSettings } from './room-settings.js';
import { createRoomPassage, roomOpenings } from './room-passage.js';
import { createAgentsView, stateNames as agentStateNames } from './agents-view.js';
import { createLaunchConsole } from './launch-console.js';

const DEMO = import.meta.env.VITE_ORBIT_DEMO === 'true';
document.body.dataset.mode = DEMO ? 'demo' : 'live';
let controller;
let ui;
let tasksView;
let notesView;
const taskPlanets = new Map();
const busyTasks = new Set();

const $ = (id) => document.getElementById(id);
const canvas = $('space');
let renderer;
// WebGL fixes antialiasing when the canvas starts, before the saved preferences arrive, so the
// last choice is kept here for the next start.
let smoothEdges = true;
try { smoothEdges = localStorage.getItem('orbit:smooth-edges') !== '0'; } catch {}
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: smoothEdges, powerPreference: 'default' });
} catch (error) {
  $('error').hidden = false;
  $('error').textContent = `Orbit needs WebGL 2. ${error.message}`;
  throw error;
}
// Navy by default; the Black sky setting swaps it for pure black.
const skyColors = { navy: 0x0c1222, black: 0x000000 };
renderer.setClearColor(skyColors.navy);
renderer.setPixelRatio(1.5);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.25;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(39, 1, 0.1, 200);
camera.position.set(0, 16, 25);
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.dampingFactor = 0.065;
controls.enablePan = false;
controls.minDistance = 21; // Keeps the settings station inside the default framing.
controls.maxDistance = 48;
controls.minPolarAngle = 0.2;
controls.maxPolarAngle = Math.PI / 2.05;
controls.rotateSpeed = 0.55;
controls.target.set(0, 0, 0);
controls.update();
controls.saveState();
camera.layers.enable(1); // Layer 1 is the backdrop, which the completed-system glimpse leaves out.
scene.add(new THREE.AmbientLight(0xa6c9e8, 1.4));
const key = new THREE.DirectionalLight(0xe3f3ff, 4);
key.position.set(-6, 9, 5);
scene.add(key);
const rim = new THREE.DirectionalLight(0x79bfff, 3.5);
rim.position.set(5, 2, -5);
scene.add(rim);
const coreLight = new THREE.PointLight(0x79cfff, 28, 18, 2);
coreLight.position.set(0, 1, 0);
scene.add(coreLight);

// Seeded geometry keeps the scene identical between reloads and comparisons.
let seed = 19;
function random() { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }
function rock(radius, color, detail = 1, rng = random) {
  const geometry = new THREE.IcosahedronGeometry(radius, detail);
  const position = geometry.attributes.position;
  const colors = [];
  for (let i = 0; i < position.count; i += 3) {
    const shade = new THREE.Color(color).multiplyScalar(0.72 + rng() * 0.4);
    for (let j = 0; j < 3; j++) colors.push(shade.r, shade.g, shade.b);
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  return new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.88, metalness: 0.12 }));
}
function ring(radius, color, opacity = 0.6, dashed = false) {
  const points = Array.from({length: 241}, (_, i) => {
    const angle = i / 240 * Math.PI * 2;
    return new THREE.Vector3(Math.cos(angle) * radius, 0, Math.sin(angle) * radius);
  });
  const material = dashed
    ? new THREE.LineDashedMaterial({ color, transparent: true, opacity, dashSize: 0.12, gapSize: 0.16 })
    : new THREE.LineBasicMaterial({ color, transparent: true, opacity });
  const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(points), material);
  line.computeLineDistances();
  scene.add(line);
  return line;
}
// Soft additive annuli under each orbit line read as a glow without a bloom pass.
function glow(radius, color, width, opacity, parent = scene) {
  const mesh = new THREE.Mesh(new THREE.RingGeometry(radius - width, radius + width, 200, 1), new THREE.MeshBasicMaterial({ color, transparent: true, opacity, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }));
  mesh.rotation.x = -Math.PI / 2;
  parent.add(mesh);
  return mesh;
}
ring(4.2, 0x79bfff, 0.9);
glow(4.2, 0x79bfff, 0.05, 0.28); glow(4.2, 0x79bfff, 0.2, 0.06);
ring(7.1, 0x9de5f5, 0.8);
glow(7.1, 0x79bfff, 0.05, 0.22); glow(7.1, 0x79bfff, 0.22, 0.05);
ring(9.5, 0x64789b, 0.22, true);
const core = rock(1.45, 0x1e3554, 2);
core.rotation.z = 0.22;
scene.add(core);
function canvasTexture(size, draw) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}
// Accretion disc: seeded streaks on a radial falloff, spun slowly around the core.
const accretion = new THREE.Mesh(new THREE.RingGeometry(1.55, 3.3, 128, 1), new THREE.MeshBasicMaterial({
  map: canvasTexture(512, (g, s) => {
    const c = s / 2;
    radialFade(g, { x: c, y: c, from: s * 0.23, to: s / 2, stops: [[0, 'rgba(162,211,255,0.75)'], [0.35, 'rgba(121,191,255,0.32)'], [1, 'rgba(121,191,255,0)']], w: s, h: s });
    g.lineCap = 'round';
    for (let i = 0; i < 70; i++) {
      const r = s * (0.25 + random() * 0.24);
      const start = random() * Math.PI * 2;
      g.strokeStyle = `rgba(${random() < 0.3 ? '157,229,245' : '162,211,255'},${0.08 + random() * 0.3 * (1 - (r / s - 0.25) * 3)})`;
      g.lineWidth = 0.6 + random() * 2.2;
      g.beginPath(); g.arc(c, c, r, start, start + 0.4 + random() * 1.6); g.stroke();
    }
  }),
  transparent: true, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending,
}));
// RingGeometry UVs are planar, so the square texture maps straight onto the disc.
accretion.rotation.x = -Math.PI / 2 + 0.12;
scene.add(accretion);
const radialSprite = (inner, outer) => canvasTexture(128, (g, s) => {
  radialFade(g, { x: s / 2, y: s / 2, to: s / 2, stops: [[0, inner], [1, outer]], w: s, h: s });
});
const coreGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: radialSprite('rgba(121,191,255,0.45)', 'rgba(121,191,255,0)'), depthWrite: false, blending: THREE.AdditiveBlending }));
coreGlow.scale.setScalar(6.5);
scene.add(coreGlow);
const planets = [];
const arrivals = new Map();
const tagLayer = document.createElement('div');
tagLayer.className = 'arrival-tags';
tagLayer.setAttribute('aria-hidden', 'true');
document.body.append(tagLayer);
const projected = new THREE.Vector3();

function fitArrivalTag(tag) {
  const label = tag.querySelector('.tag-name');
  label.style.width = 'max-content';
  const measuredWidth = label.getBoundingClientRect().width;
  const limit = Math.min(190, Math.max(24, innerWidth / 2 - 95));
  const width = Math.ceil(Math.min(limit, measuredWidth));
  label.style.removeProperty('width');
  tag.style.setProperty('--name-width', `${width}px`);
  tag.querySelector('.tag-brackets').setAttribute('d', `M 66 9 H 56 V 41 H 66 M ${width + 62} 9 H ${width + 72} V 41 H ${width + 62}`);
}

function beginFormation(planet) {
  const count = 72;
  const particles = new THREE.InstancedMesh(
    new THREE.IcosahedronGeometry(0.055, 0),
    new THREE.MeshStandardMaterial({ color: 0x79bfff, roughness: 1, flatShading: true, transparent: true, opacity: 0, depthWrite: false }),
    count,
  );
  particles.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  particles.frustumCulled = false;
  const grains = Array.from({ length: count }, () => ({
    angle: random() * Math.PI * 2, radius: 0.8 + random() * 1.25,
    height: (random() - 0.5) * 0.65, size: 0.35 + random() * 1.1,
    delay: random() * 0.22,
  }));
  scene.add(particles);
  const tag = document.createElement('div');
  tag.className = 'arrival-tag';
  tag.style.opacity = '0';
  // Only fixed markup goes through innerHTML; task names are always plain text.
  tag.innerHTML = '<svg width="300" height="80" viewBox="0 0 300 80"><path class="tag-leader" d="M 0 70 L 38 25 L 55 25" pathLength="1"/><path class="tag-brackets"/></svg><span class="tag-name"></span>';
  const label = tag.querySelector('.tag-name');
  label.textContent = planet.userData.name;
  tagLayer.append(tag);
  fitArrivalTag(tag);
  planet.scale.setScalar(0.001);
  planet.userData.forming = true;
  arrivals.set(planet, { elapsed: 0, duration: 3.5, tagDuration: 3, particles, grains, tag });
}

function updateFormations(delta) {
  for (const [planet, arrival] of arrivals) {
    if (!paused) arrival.elapsed += delta * speed;
    const t = Math.min(arrival.elapsed / arrival.duration, 1);
    if (t === 1) {
      if (arrival.particles) {
        planet.scale.setScalar(1);
        scene.remove(arrival.particles);
        arrival.particles.geometry.dispose();
        arrival.particles.material.dispose();
        arrival.particles = null;
        planet.userData.forming = false;
        if (planet === selected) refreshSelection();
      }
      if (arrival.elapsed >= arrival.duration + arrival.tagDuration) {
        arrival.tag.remove();
        arrivals.delete(planet);
      }
      continue;
    }
    const growth = THREE.MathUtils.smoothstep(t, 0.12, 0.86);
    planet.scale.setScalar(Math.max(0.001, growth));
    arrival.particles.position.copy(planet.position);
    arrival.grains.forEach((grain, i) => {
      const capture = THREE.MathUtils.smoothstep(t, grain.delay, 0.82 + grain.delay * 0.6);
      const angle = grain.angle + arrival.elapsed * (0.65 + capture * 0.8);
      const radius = grain.radius * (1 - capture) + planet.userData.radius * growth * 0.65;
      dummy.position.set(Math.cos(angle) * radius, grain.height * (1 - capture), Math.sin(angle) * radius);
      dummy.rotation.set(angle, angle * 0.7, grain.angle);
      dummy.scale.setScalar(grain.size * Math.sin(Math.PI * Math.min(t / 0.15, 1) / 2) * (1 - capture));
      dummy.updateMatrix();
      arrival.particles.setMatrixAt(i, dummy.matrix);
    });
    arrival.particles.instanceMatrix.needsUpdate = true;
    const fadeIn = THREE.MathUtils.smoothstep(arrival.elapsed, 0, 0.6);
    arrival.particles.material.opacity = 0.8 * fadeIn * (1 - THREE.MathUtils.smoothstep(t, 0.75, 1));
  }
}

function updateArrivalTags() {
  for (const [planet, arrival] of arrivals) {
    const t = THREE.MathUtils.clamp((arrival.elapsed - arrival.duration) / arrival.tagDuration, 0, 1);
    projected.copy(planet.position).project(camera);
    const x = (projected.x * 0.5 + 0.5) * innerWidth;
    const y = (-projected.y * 0.5 + 0.5) * innerHeight;
    const left = x > innerWidth / 2;
    arrival.tag.classList.toggle('tag-left', left);
    arrival.tag.style.transform = `translate(${x - (left ? 300 : 0)}px, ${y - 70}px)`;
    arrival.tag.style.visibility = projected.z < -1 || projected.z > 1 ? 'hidden' : 'visible';
    // Fold the timeline so departure exactly reverses the opening choreography.
    // The middle holds the full name; opacity stays constant during retraction.
    const reveal = Math.min(t, 1 - t) * 2;
    arrival.tag.style.opacity = t > 0 && t < 1 ? '1' : '0';
    arrival.tag.style.setProperty('--line', 1 - THREE.MathUtils.smoothstep(reveal, 0.08, 0.3));
    arrival.tag.style.setProperty('--bracket', THREE.MathUtils.smoothstep(reveal, 0.25, 0.42));
    arrival.tag.style.setProperty('--reveal', `${100 * (1 - THREE.MathUtils.smoothstep(reveal, 0.34, 0.56))}%`);
  }
}
const labelLayer = document.createElement('div');
labelLayer.className = 'planet-labels';
labelLayer.setAttribute('aria-hidden', 'true');
canvas.after(labelLayer); // Below panels and menus in paint order.
function createPlanet({ name, orbit, radius, color, angle, speed, source, phase = angle, visualSeed = 19 }) {
  let localSeed = visualSeed;
  const rng = () => { localSeed = (Math.imul(localSeed, 1664525) + 1013904223) >>> 0; return localSeed / 4294967296; };
  const mesh = rock(radius, color, 1, rng);
  // Persistent label: name plus source/state line, positioned every frame.
  const label = document.createElement('div');
  label.className = 'planet-label';
  label.hidden = true;
  const leader = document.createElement('i');
  leader.className = 'leader';
  label.append(document.createElement('span'), document.createElement('small'), leader);
  label.firstChild.textContent = name;
  labelLayer.append(label);
  mesh.userData = {
    name, orbit, radius, angle, speed, source, label,
    spinAngle: angle, baseColor: new THREE.Color(color),
    status: speed ? 'in-progress' : 'not-started', transfer: null,
  };
  mesh.rotation.set(rng(), rng(), rng());
  mesh.position.set(Math.cos(phase) * orbit, Math.sin(phase * 2) * 0.08, Math.sin(phase) * orbit);
  planets.push(mesh);
  scene.add(mesh);
  return mesh;
}
const dustGeometry = new THREE.IcosahedronGeometry(0.08, 0);
const dustMesh = new THREE.InstancedMesh(dustGeometry, new THREE.MeshStandardMaterial({color: 0x354563, roughness: 1, flatShading: true}), 110);
const dummy = new THREE.Object3D();
for (let i = 0; i < 110; i++) {
  const angle = random() * Math.PI * 2;
  const radius = 8.1 + random() * 0.65;
  dummy.position.set(Math.cos(angle)*radius, (random()-0.5)*0.35, Math.sin(angle)*radius);
  dummy.rotation.set(random()*3, random()*3, random()*3);
  dummy.scale.setScalar(0.4+random()*1.7);
  dummy.updateMatrix();
  dustMesh.setMatrixAt(i, dummy.matrix);
}
scene.add(dustMesh);
const starPositions = [];
const starColors = [];
for (let i = 0; i < 1600; i++) {
  const theta = random() * Math.PI * 2;
  const y = random() * 2 - 1;
  const horizontal = Math.sqrt(1-y*y);
  const distance = 65 + random() * 35;
  starPositions.push(horizontal*Math.cos(theta)*distance, y*distance, horizontal*Math.sin(theta)*distance);
  const color = new THREE.Color().setHSL(0.55 + random()*0.07, 0.3, 0.3 + random()*0.5).multiplyScalar(0.95);
  starColors.push(color.r,color.g,color.b);
}
// The backdrop (stars, streaks, nebula) is drawn first and without depth, so either system paints
// over it wherever the camera travels. Its centre follows the view (see updateBackdrop).
const backdrop = (object, order) => { object.renderOrder = order; object.layers.set(1); object.frustumCulled = false; return object; };
const starGeometry = new THREE.BufferGeometry();
starGeometry.setAttribute('position', new THREE.Float32BufferAttribute(starPositions,3));
starGeometry.setAttribute('color', new THREE.Float32BufferAttribute(starColors,3));
const stars = backdrop(new THREE.Points(starGeometry, new THREE.PointsMaterial({size: 0.12, vertexColors: true, depthTest: false, depthWrite: false})), -9);
scene.add(stars);
// Warp streaks: each star stretched back along the direction of travel, bright head to dark tail.
const streakPositions = new THREE.Float32BufferAttribute(new Float32Array(starPositions.length * 2), 3).setUsage(THREE.DynamicDrawUsage);
const streakColors = new Float32Array(starPositions.length * 2);
const streakLengths = Array.from({ length: starPositions.length / 3 }, (_, i) => 10 + 18 * (Math.sin(i * 12.9898) * 43758.5453 % 1 + 1) % 1);
for (let i = 0; i < starPositions.length; i += 3) streakColors.set([starColors[i] * 1.6, starColors[i + 1] * 1.6, starColors[i + 2] * 1.6, 0, 0, 0], i * 2);
const streakGeometry = new THREE.BufferGeometry();
streakGeometry.setAttribute('position', streakPositions);
streakGeometry.setAttribute('color', new THREE.Float32BufferAttribute(streakColors, 3));
const streaks = backdrop(new THREE.LineSegments(streakGeometry, new THREE.LineBasicMaterial({ vertexColors: true, blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false })), -8);
streaks.visible = false;
scene.add(streaks);
function updateStreaks(strength, direction) {
  streaks.visible = strength > 0.01;
  if (!streaks.visible) return;
  for (let i = 0; i < streakLengths.length; i++) {
    const x = starPositions[i * 3], y = starPositions[i * 3 + 1], z = starPositions[i * 3 + 2];
    const length = strength * streakLengths[i];
    streakPositions.setXYZ(i * 2, x, y, z);
    streakPositions.setXYZ(i * 2 + 1, x - direction.x * length, y - direction.y * length, z - direction.z * length);
  }
  streakPositions.needsUpdate = true;
}

// Depth layers (quality settings): far nebula sprites, and dark rocks fixed near the camera.
const depthLayer = new THREE.Group();
const nebulaTexture = canvasTexture(256, (g, s) => {
  for (let i = 0; i < 14; i++) {
    const x = s * (0.2 + random() * 0.6), y = s * (0.3 + random() * 0.4), r = s * (0.12 + random() * 0.2);
    radialFade(g, { x, y, to: r, stops: [[0, random() < 0.4 ? 'rgba(157,229,245,0.16)' : 'rgba(72,152,217,0.2)'], [1, 'rgba(30,42,67,0)']], w: s, h: s });
  }
});
for (const [x, y, z, size, turn] of [[-38, 14, -52, 70, 0.3], [30, 6, -58, 60, -0.5], [52, -4, 10, 54, 1.1], [-50, 2, 26, 48, 2]]) {
  const cloud = backdrop(new THREE.Sprite(new THREE.SpriteMaterial({ map: nebulaTexture, transparent: false, opacity: 0.85, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending, rotation: turn })), -10);
  cloud.position.set(x, y, z); cloud.scale.set(size, size * 0.55, 1);
  depthLayer.add(cloud);
}
const foreground = new THREE.Group();
let showRocks = true;
for (const [x, y, z, size] of [[-5.6, -3.9, -10, 1.5], [-3.9, -4.1, -9, 0.7], [5.8, -3.8, -10.5, 1.3], [4.1, -4.0, -8.5, 0.6]]) {
  const boulder = rock(size, 0x111a2c, 1);
  boulder.material.roughness = 1;
  boulder.material.transparent = true; boulder.material.opacity = 0.8;
  boulder.position.set(x, y, z);
  boulder.rotation.set(random() * 3, random() * 3, random() * 3);
  boulder.layers.set(1);
  foreground.add(boulder);
}
camera.add(foreground);
scene.add(camera, depthLayer);

// Settings live on a station parked outside the outer ring. It spins in place and never orbits.
const station = new THREE.Group();
const stationMaterial = new THREE.MeshStandardMaterial({ color: 0x79bfff, flatShading: true, roughness: 0.6, metalness: 0.3, emissive: 0x79bfff, emissiveIntensity: 0.05 });
const panelMaterial = new THREE.MeshStandardMaterial({ color: 0x2c5f99, flatShading: true, roughness: 0.4, metalness: 0.5, emissive: 0x79bfff, emissiveIntensity: 0.03 });
const stationBody = new THREE.Group();
stationBody.add(new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.9, 6), stationMaterial));
const habitat = new THREE.Mesh(new THREE.TorusGeometry(0.85, 0.13, 5, 12), stationMaterial);
habitat.rotation.x = Math.PI / 2;
stationBody.add(habitat);
for (let i = 0; i < 3; i++) {
  const spoke = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.06, 0.06), stationMaterial);
  spoke.rotation.y = i * Math.PI / 3;
  stationBody.add(spoke);
}
const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.4, 5), stationMaterial);
mast.position.y = 0.2;
station.add(mast);
for (const side of [-1, 1]) {
  const wing = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.03, 0.42), panelMaterial);
  wing.position.set(0, 1.25 * side + 0.2, 0);
  wing.scale.set(1.6, 1, 1);
  station.add(wing);
}
station.add(stationBody);
station.position.set(12, 3.2, -7);
station.rotation.set(0.35, 0, -0.25);
station.scale.setScalar(0.85);
scene.add(station);
let stationHover = false;
let stationNeedsSetup = false;
const selectionRing = new THREE.Mesh(new THREE.RingGeometry(1.2,1.23,64),new THREE.MeshBasicMaterial({color:0xe0f4ff,side:THREE.DoubleSide,transparent:true,opacity:0.65,depthWrite:false}));
selectionRing.visible = false;
scene.add(selectionRing);

let paused = false;
let simulationTime = 0;
let selected = null;
let speed = 1;
let frameLimit = 60;
// Two systems share the scene: the active one at the origin and the completed one off to the side,
// out of the default framing. The switch at the bottom left flies the camera between them.
const systemCentres = { active: new THREE.Vector3(0, 0, 0), completed: new THREE.Vector3(70, -6, 10) };
const homeOffset = camera.position.clone().sub(controls.target);
let view = 'active';
const completionSystem = createCompletionSystem({ antialias: smoothEdges, scene, rock, random, centre: systemCentres.completed, core: { glow: coreGlow, light: coreLight, disc: accretion }, onChange: planet => {
  if (planet === selected) refreshSelection();
} });
// The completed system's pale core: a calm glow where finished work comes back together.
const completedGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: radialSprite('rgba(162,211,255,0.4)', 'rgba(162,211,255,0)'), depthWrite: false, blending: THREE.AdditiveBlending }));
completedGlow.scale.setScalar(5.5);
const completedLight = new THREE.PointLight(0xa2d3ff, 16, 16, 2);
completedLight.position.y = 1;
completionSystem.world.add(completedGlow, completedLight);
glow(4.2, 0x79bfff, 0.05, 0.2, completionSystem.world); glow(4.2, 0x79bfff, 0.2, 0.045, completionSystem.world);
glow(7.1, 0x79bfff, 0.05, 0.16, completionSystem.world); glow(7.1, 0x79bfff, 0.22, 0.04, completionSystem.world);
const homeOf = planet => planet.userData.status === 'completed' ? 'completed' : 'active';
// Notes as probes: moons of their tasks' planets, or resting at the station and on the belt.
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
// Where a task's planet is now and how big it is, for the moons that orbit it.
function taskAnchor(id, out, info) {
  const planet = taskPlanets.get(id);
  if (!planet) return null;
  info.radius = planet.userData.radius * planet.scale.x;
  if (planet.userData.completion || planet.userData.status === 'completed') return completionSystem.anchorOf(planet, out);
  out.copy(planet.position);
  return 'active';
}
const probes = createProbes({ scene, station, stationBody, stationMaterial, panelMaterial, radialSprite, centres: systemCentres, reducedMotion, anchorOf: taskAnchor });
// Agent sessions: craft in close orbit, with their state shown as planetary phenomena.
const agents = createAgents({ scene, camera, station, stationMaterial, panelMaterial, radialSprite, reducedMotion, anchorOf: taskAnchor });
let hoveredAgent = null;
let beaconHover = false;
// The control room: a module beside the station that you stand in, one terminal per session.
const controlRoom = createControlRoom({
  scene, camera, station, centre: systemCentres.active, glowTexture: radialSprite('rgba(255,255,255,1)', 'rgba(255,255,255,0)'), anchorOf: taskAnchor,
  // The planets the planet screen can track: active tasks that have a planet in the system.
  targets: () => latestTasks.filter(task => taskPlanets.get(task.id)?.visible && taskPlanets.get(task.id).userData.status !== 'completed').map(task => ({ id: task.id, title: task.title })),
  // The launch console is created with the agents view, below; the room asks it only once shown.
  launcher: {
    panel: id => launchConsole?.panel(id) ?? { ready: false, demo: DEMO || !desktop, templates: 1 },
    cycle: (kind, id) => launchConsole?.cycle(kind, id),
    press: id => launchConsole?.press(id) ?? Promise.resolve(),
    open: id => launchConsole?.open(id),
  },
  onAck: id => agentsView.ack(id),
  onAssign: (id, taskId) => agentsView.assign(id, taskId),
  onAttach: id => agentsView.attach(id),
  transcript: id => agentsView.transcript(id),
  // The boards on the side walls.
  boards: {
    // A hidden task has no planet to fly to.
    tasks: () => latestTasks.filter(task => !task.hidden).map(({ id, title, state, source }) => ({ id, title, state, source })),
    notes: () => latestNotes.map(note => ({ id: note.id, title: noteTitle(note), body: note.body.replace(/^\s*[-+]\s+/gm, '').replace(/[#*`>[\]]/g, '').slice(0, 160), colour: noteColor(note, notesPreferences.colors), pinned: note.pinned, edited: note.edited })),
  },
  onTask: id => { openOverRoom('tasks'); tasksView.reveal(id); },
  onNote: id => notesView.openNote(id, () => openOverRoom('notes')),
  onView: name => openOverRoom(name),
  // The panels work the Settings card's own inputs. Settings that need typing open the card.
  settings: formSettings({
    status: source => source === 'Claude' ? agentsView.connected : Boolean(controller.snapshot?.sources?.[source]?.connection?.connected),
    open(tab, field) { openSettings(); $(tab).click(); $(field).scrollIntoView({ block: 'center' }); $(field).focus({ preventScroll: true }); },
  }),
});
let launchConsole = null;
let agentRoom = 'room';
let roomOpening = 'push';
const homePose = system => ({ target: systemCentres[system].clone(), position: systemCentres[system].clone().add(homeOffset) });
// Where Reset view returns to.
function setHome(system) {
  const home = homePose(system);
  controls.target0.copy(home.target);
  controls.position0.copy(home.position);
}
const passage = createRoomPassage({
  renderer, scene, camera, controls, canvas, room: controlRoom, station, homePose, system: () => view,
  // Changes system with no trip; the passage hides the cut.
  setSystem(target) {
    view = target;
    setHome(target);
    completionSystem.setPreview(target === 'active');
    ui.showSystem(target);
    ui.pressSystem(target, false);
  },
});
$('agent-room-opening').append(...roomOpenings.map(([id, name]) => new Option(name, id)));
const taskTitle = id => latestTasks.find(task => task.id === id)?.title ?? null;
let hoveredProbe = null;
let hoveredNote = null; // A note hovered in the planet callout.
let latestNotes = [];
let latestTasks = [];
let notesPreferences = { style: 'chips', colors: 'palette' };
// The planet callout lists its moons; picking one hands the selection to that probe.
const planetNotes = createPlanetNotes({
  onPick(noteId) {
    const probe = selected && probes.find(noteId, selected.userData.task.id);
    if (!probe) return;
    hoveredNote = null;
    select(null);
    probeCallout.show(probe);
  },
  onHover(noteId) { hoveredNote = noteId; },
  onCreate: taskId => notesView.createFor(taskId),
  onLink: (note, taskId) => controller.setNoteLinks(note.id, [...note.links, taskId]),
});
const shownAt = new THREE.Vector3();
// Settled completed planets are drawn by their copy in the completed system while it is on screen.
const displayPosition = planet => (view === 'completed' && homeOf(planet) === 'completed' && completionSystem.positionOf(planet, shownAt)) || planet.position;

const veil = Object.assign(document.createElement('div'), { className: 'travel-veil', hidden: true });
const markers = Object.assign(document.createElement('div'), { className: 'travel-markers', hidden: true });
markers.setAttribute('aria-hidden', 'true');
for (const [system, text] of [['active', 'Active system'], ['completed', 'Completed system']]) {
  const marker = Object.assign(document.createElement('span'), { textContent: text });
  marker.dataset.view = system;
  markers.append(marker);
}
document.body.append(veil, markers);
const travel = createSystemTravel({ camera, veil, markers });
let travelStyle = 'glide';
$('transition').append(...travelStyles.map(([id, name]) => new Option(name, id)));
function showTravelStyle() {
  $('transition').value = travelStyle;
  $('transition-note').textContent = travelStyles.find(([id]) => id === travelStyle)[2];
}
$('transition').onchange = event => controller.savePreferences({ transition: event.target.value });
showTravelStyle();
function switchSystem(target, then) {
  if (target === view) { then?.(); return; }
  if (travel.active) return;
  passage.finish(); // A trip starts from where the camera belongs, not from the way out of the room.
  select(null); closeSettings(); probeCallout.hide();
  hovered = null; hoveredProbe = null; stationHover = false; canvas.style.cursor = '';
  controls.enabled = false;
  completionSystem.setPreview(false);
  ui.pressSystem(target, true);
  const from = view;
  travel.start({
    style: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'dip' : travelStyle,
    from: systemCentres[from], to: systemCentres[target], fromView: from, toView: target,
    target: controls.target, centres: systemCentres,
    onCut() { view = target; ui.showSystem(target); },
    onDone() {
      controls.target.copy(systemCentres[target]);
      setHome(target);
      controls.enabled = true;
      completionSystem.setPreview(target === 'active');
      ui.pressSystem(target, false);
      then?.();
    },
  });
}
// Selecting a task from the cards travels to whichever system it lives in.
function focusTask(id) {
  const planet = taskPlanets.get(id);
  if (!planet) return;
  if (homeOf(planet) === view) select(planet);
  else switchSystem(homeOf(planet), () => select(planet));
}
function findOpenPhase(orbit) {
  const fullCircle = Math.PI * 2;
  const angles = planets
    .filter(planet => !planet.userData.completion && planet.userData.status !== 'completed' && (planet.userData.transfer?.targetOrbit ?? planet.userData.orbit) === orbit)
    .map(planet => (Math.atan2(planet.position.z, planet.position.x) + fullCircle) % fullCircle)
    .sort((a, b) => a - b);
  if (!angles.length) return random() * fullCircle;
  let widestGap = -1;
  let phase = 0;
  for (let i = 0; i < angles.length; i++) {
    const next = i + 1 < angles.length ? angles[i + 1] : angles[0] + fullCircle;
    const gap = next - angles[i];
    if (gap > widestGap) {
      widestGap = gap;
      phase = angles[i] + gap / 2;
    }
  }
  return phase % fullCircle;
}
function select(planet) {
  if (planet) probeCallout.hide();
  hoveredNote = null;
  selected = planet;
  $('selection').hidden = !planet;
  selectionRing.visible = !!planet;
  ui?.selected();
  if (planet) {
    refreshSelection();
    closeSettings();
  }
}
// Planet card layouts (a Scenery preference). Classic gives every detail its own line; the others group them,
// lead with the next step, and put De-orbit second. Compact caps the title, moves the task link beside the
// status and drops the orbit hint; Hinted is Compact with the hint on each button's tooltip.
let planetCard = 'compact';
const planetCardNotes = {
  compact: 'The card shows a short title, the status, the task link, and the next step. It has no orbit hint.',
  hinted: 'This is Compact, with a hint when you point to a button.',
  tidy: 'The card shows the full title, two lines of details, the next step, and the orbit hint.',
  classic: 'The card shows each detail on its own line, then the orbit hint.',
};
function setPlanetCard(layout) {
  planetCard = planetCardNotes[layout] ? layout : 'compact';
  $('selection').dataset.card = planetCard;
  const compact = planetCard === 'compact' || planetCard === 'hinted';
  (compact ? $('selection').querySelector('.callout-meta') : $('ticket-line')).append($('open-source'));
  $('planet-card').value = planetCard; $('planet-card-note').textContent = planetCardNotes[planetCard];
}
function refreshSelection() {
  if (!selected) return;
  planetNotes.render(selected.userData.task, latestNotes, latestTasks, notesPreferences);
  const { name, source, status, transfer, forming, completion, task } = selected.userData;
  const isWaiting = status === 'not-started';
  const isLeaving = transfer?.kind === 'out';
  const destination = source === 'Redmine' ? 'inner' : 'outer';
  const classic = planetCard === 'classic', compact = planetCard === 'compact' || planetCard === 'hinted';
  $('planet-name').textContent = name;
  $('planet-name').title = compact ? name : '';
  $('planet-source').textContent = source;
  const saving = busyTasks.has(task?.id);
  const linked = !DEMO && !!task.url, project = [task?.project, task?.priority].filter(Boolean).join(' · ');
  $('ticket-details').textContent = DEMO ? ''
    : classic ? '#' + task.externalId + (task.project ? '\n' + task.project : '') + (task.priority ? ' · ' + task.priority : '')
    : compact || linked ? project : [project, '#' + task.externalId].filter(Boolean).join(' · ');
  $('open-source').hidden = !linked;
  $('open-source').textContent = classic ? 'Open task ↗' : compact ? source + ' ↗' : '#' + task.externalId + ' ↗';
  $('planet-source').hidden = compact && linked;
  // A settled planet can be reopened: the primary action returns it to Not started, the other straight to In progress.
  const settled = status === 'completed' && !completion;
  $('complete-planet').disabled = saving || !!forming || !!transfer || !!completion;
  $('complete-planet').textContent = completion ? 'Completing…' : settled ? 'In progress →' : 'Complete ✓';
  $('enter-orbit').hidden = !!completion;
  $('enter-orbit').disabled = saving;
  $('enter-orbit').textContent = 'Reopen ↺';
  const hinted = planetCard === 'hinted';
  const tip = (id, text) => { if (hinted) $(id).dataset.tip = text; else delete $(id).dataset.tip; };
  // Outside Classic, Complete leads once a task is under way.
  const leadComplete = !classic && !isWaiting && status !== 'completed' && !completion;
  $('complete-planet').classList.toggle('primary', leadComplete);
  $('enter-orbit').classList.toggle('primary', !leadComplete);
  tip('complete-planet', settled ? 'Return this task to In progress.' : 'Send this task through the black hole to the completed system.');
  tip('enter-orbit', status === 'completed' ? 'Return this task to Not started.'
    : isWaiting ? `Start this task and join the ${destination} orbit.` : 'Return this task to Not started and coast into the outer waiting ring.');
  if (completion || status === 'completed') {
    $('planet-status').textContent = completion ? 'Completing' : 'Completed';
    $('planet-description').textContent = `${completion ? 'Travelling to' : 'Settled in'} the completed system`;
    const stageLabel = { approaching: 'Captured by the black hole', circling: 'Spiralling in', breaking: 'Crumbling under tidal forces', absorbing: 'Crossing the event horizon', emerging: 'Reassembling in the completed system' };
    $('orbit-hint').textContent = completion ? `${stageLabel[completion.stage] ?? 'Captured by the black hole'}${paused ? ' · motion paused' : '…'}` : `Reassembled in the ${destination} ${source} orbit. Reopen returns it to Not started.`;
    return;
  }
  $('planet-status').textContent = forming ? 'Forming' : transfer ? isLeaving ? 'De-orbiting' : 'Entering orbit' : isWaiting ? 'Not started' : 'In progress';
  $('planet-status').classList.toggle('active', !isWaiting);
  $('planet-description').textContent = isLeaving ? 'Returning to the waiting ring' : isWaiting ? 'Awaiting orbital insertion' : `${destination[0].toUpperCase() + destination.slice(1)} orbit`;
  $('enter-orbit').disabled = saving || !!transfer || !!forming;
  $('enter-orbit').textContent = forming ? 'Forming…' : transfer ? isLeaving ? 'De-orbiting…' : 'Entering…' : isWaiting ? 'Enter orbit →' : 'De-orbit ←';
  $('orbit-hint').textContent = forming
    ? `Dust is gathering into a new world${paused ? ' · motion paused' : '…'}`
    : transfer
    ? `${isLeaving ? 'Slowing into the outer waiting ring' : `Moving into the ${source} orbit`}${paused ? ' · motion paused' : '…'}`
    : isWaiting
      ? `Start this task and join the ${destination} orbit.`
      : 'Return this task to not started and coast into the outer waiting ring.';
}
function transferPlanet(selected, targetStatus) {
  if (!selected || selected.userData.transfer || selected.userData.forming || selected.userData.completion || selected.userData.status === 'completed') return;
  const data = selected.userData;
  const leaving = targetStatus === 'not-started';
  const targetOrbit = leaving ? 9.5 : data.source === 'Redmine' ? 4.2 : 7.1;
  const orbitalSpeed = leaving ? 0 : data.source === 'Redmine' ? 0.048 : 0.03;
  const targetColor = new THREE.Color(leaving ? 0x64789b : data.activeColor);
  const fromPhase = data.angle + simulationTime * data.speed;
  const fromSpeed = data.speed;
  data.speed = orbitalSpeed;
  data.status = 'in-progress';
  data.transfer = {
    fromOrbit: data.orbit, targetOrbit, fromPhase, fromSpeed,
    kind: leaving ? 'out' : 'in', targetStatus: leaving ? 'not-started' : 'in-progress',
    sweep: Math.PI / 2.5, elapsed: 0, duration: 6,
    fromTint: selected.material.color.clone(),
    targetTint: new THREE.Color().setRGB(
      targetColor.r / data.baseColor.r,
      targetColor.g / data.baseColor.g,
      targetColor.b / data.baseColor.b,
    ),
  };
  refreshSelection();
}
$('enter-orbit').onclick = () => {
  if (!selected || busyTasks.has(selected.userData.task.id)) return;
  const { id, state } = selected.userData.task;
  controller.setState(id, state === 'in-progress' || state === 'completed' ? 'not-started' : 'in-progress');
};
$('complete-planet').onclick = () => {
  if (!selected) return;
  controller.setState(selected.userData.task.id, selected.userData.task.state === 'completed' ? 'in-progress' : 'completed');
};
$('open-source').onclick = () => { if (selected) controller.openSource(selected.userData.task.id); };
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
let down = null;
let hovered = null;
let showLabels = true; // Off: labels appear only on hover or selection.
const pickable = () => view === 'completed'
  ? completionSystem.settledMeshes()
  : planets.filter(planet => planet.visible && !planet.userData.completion && planet.userData.status !== 'completed');
// Completed copies stand in for their planet.
const pick = () => { const object = raycaster.intersectObjects(pickable())[0]?.object; return object?.userData.owner ?? object ?? null; };
const pickStation = () => view === 'active' && raycaster.intersectObject(station, true).length > 0;
// In the control room, a tag beside the pointer names the setting there and its value.
let roomGrip = null; // The knob or lever being dragged: { moved }.
const roomTag = $('room-tag');
function showRoomTag(info, e) {
  roomTag.classList.toggle('on', Boolean(info));
  if (!info) return;
  for (const part of ['name', 'value', 'hint']) roomTag.querySelector(`.${part}`).textContent = info[part];
  const left = Math.min(e.clientX + 16, innerWidth - roomTag.offsetWidth - 12), top = e.clientY + 22 + roomTag.offsetHeight > innerHeight ? e.clientY - roomTag.offsetHeight - 14 : e.clientY + 22;
  roomTag.style.transform = `translate(${left}px, ${top}px)`;
}
function letGo() { controlRoom.release(); roomGrip = null; }
// Hover reveals a label for waiting planets, or for any planet while labels are off.
canvas.addEventListener('pointermove', e => {
  if (passage.inside) {
    if (overRoom) { canvas.style.cursor = ''; return; }
    pointer.set(e.clientX/innerWidth*2-1,-e.clientY/innerHeight*2+1);
    if (roomGrip) {
      // A small slip of the hand is still a click.
      if (!roomGrip.moved && down && Math.hypot(e.clientX - down.x, e.clientY - down.y) <= 5) return;
      roomGrip.moved = true;
      controlRoom.turnHeld(e.movementX, e.movementY, pointer);
    } else if (e.buttons) controlRoom.drag(e.movementX, e.movementY);
    else canvas.style.cursor = controlRoom.pick(pointer) ? 'pointer' : 'grab';
    showRoomTag(e.buttons && !roomGrip ? null : controlRoom.describe(pointer), e);
    return;
  }
  if (e.buttons || travel.active || passage.moving) return;
  pointer.set(e.clientX/innerWidth*2-1,-e.clientY/innerHeight*2+1);
  raycaster.setFromCamera(pointer,camera);
  // Probes are small and sit in front of their planets, so they are tried first.
  // Agent craft are smaller still and fly inside the probes' orbits, so they come first.
  hoveredAgent = view === 'active' ? agents.pick(raycaster) : null;
  beaconHover = !hoveredAgent && view === 'active' && agents.pickBeacon(raycaster);
  hoveredProbe = hoveredAgent || beaconHover ? null : probes.pick(raycaster, view);
  hovered = hoveredProbe || hoveredAgent || beaconHover ? null : pick();
  stationHover = !hoveredProbe && !hovered && !hoveredAgent && !beaconHover && pickStation();
  canvas.style.cursor = hoveredAgent || beaconHover || hoveredProbe || hovered || stationHover ? 'pointer' : '';
});
// Zoom in the control room. WebKit reports a trackpad pinch as gesture events; Chromium reports it
// as a wheel with Ctrl.
const zoomRoom = (factor, e) => {
  e.preventDefault();
  if (passage.inside && !overRoom) controlRoom.zoomBy(factor, { x: e.clientX / innerWidth * 2 - 1, y: -e.clientY / innerHeight * 2 + 1 });
};
canvas.addEventListener('wheel', e => {
  if (!passage.inside) return;
  const pixels = e.deltaY * (e.deltaMode === 1 ? 16 : 1);
  zoomRoom(Math.exp(-THREE.MathUtils.clamp(pixels, -60, 60) * (e.ctrlKey ? 0.01 : 0.004)), e);
}, { passive: false });
let pinch = 1;
canvas.addEventListener('gesturestart', e => { pinch = 1; e.preventDefault(); });
canvas.addEventListener('gesturechange', e => { zoomRoom(e.scale / pinch, e); pinch = e.scale; });
canvas.addEventListener('pointerleave', () => { showRoomTag(null); hovered = null; hoveredProbe = null; hoveredAgent = null; beaconHover = false; stationHover = false; });
canvas.addEventListener('pointerdown', e => {
  if (passage.moving) { down = null; passage.finish(); return; }
  down = {x:e.clientX, y:e.clientY};
  if (!passage.inside || overRoom || e.button !== 0) return;
  pointer.set(e.clientX/innerWidth*2-1,-e.clientY/innerHeight*2+1);
  if (controlRoom.grab(pointer)) { roomGrip = { moved: false }; canvas.setPointerCapture(e.pointerId); }
});
canvas.addEventListener('pointercancel', () => { if (roomGrip) letGo(); down = null; });
canvas.addEventListener('pointerup', e => {
  if (roomGrip) { const { moved } = roomGrip; letGo(); if (moved) { down = null; return; } }
  if (!down || travel.active || Math.hypot(e.clientX-down.x,e.clientY-down.y)>5) return;
  if (passage.inside) {
    down = null;
    if (overRoom) { closeOverRoom(); return; } // A click beside the panel goes back to the room.
    pointer.set(e.clientX/innerWidth*2-1,-e.clientY/innerHeight*2+1);
    const focus = controlRoom.click(pointer);
    if (overRoom) { showRoomTag(null); return; }
    // Labels and Motion change only once they are saved, so the tag is read again then.
    const retag = () => { if (passage.inside && roomTag.classList.contains('on')) showRoomTag(controlRoom.describe(pointer), e); };
    showRoomTag(controlRoom.describe(pointer), e);
    setTimeout(retag, 300);
    if (focus && taskPlanets.has(focus)) { pendingFocus = focus; setView('overview'); }
    return;
  }
  pointer.set(e.clientX/innerWidth*2-1,-e.clientY/innerHeight*2+1);
  raycaster.setFromCamera(pointer,camera);
  const agent = view === 'active' ? agents.pick(raycaster) : null;
  if (agent || (view === 'active' && agents.pickBeacon(raycaster))) {
    closeSettings(); select(null); probeCallout.hide();
    setView('agents');
    if (agent) agentsView.highlight(agent.id);
    down = null;
    return;
  }
  const probe = probes.pick(raycaster, view);
  const planet = probe ? null : pick();
  if (probe) { closeSettings(); select(null); probeCallout.show(probe); }
  else if (!planet && pickStation()) { select(null); probeCallout.hide(); openSettings(); }
  else { closeSettings(); probeCallout.hide(); select(planet); }
  down = null;
});
$('clear').onclick = () => select(null);
const overlaps = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
// Panels are translucent, so labels must not slide underneath them. Re-read a few times a second.
let panelRects = [];
let placedLabels = [];
let panelRectsAt = -Infinity;
function readPanelRects() {
  panelRects = [...document.querySelectorAll('header > *, .intro, .sources, .system-switch, .scene-controls, #selection:not([hidden]), #probe-callout:not([hidden]), #settings:not([hidden]), #completed-preview:not([hidden])')]
    .map(el => { const r = el.getBoundingClientRect(); return { x: r.left - 8, y: r.top - 8, w: r.width + 16, h: r.height + 16 }; });
  panelRectsAt = performance.now();
}
function updateLabels() {
  if (performance.now() - panelRectsAt > 250) readPanelRects();
  camera.updateMatrixWorld(); // Projection must not depend on a frame having rendered (e.g. toggled while hidden).
  const pixelsPerUnit = innerHeight / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2)) * camera.zoom;
  const candidates = [];
  for (const planet of planets) {
    const data = planet.userData;
    const focus = planet === selected || planet === hovered;
    const waiting = data.status === 'not-started' || data.transfer?.kind === 'out';
    const hidden = travel.active || homeOf(planet) !== view || data.completion || data.forming || arrivals.has(planet);
    if (hidden || (!showLabels && !focus)) { data.label.hidden = true; continue; }
    const position = displayPosition(planet);
    const distance = camera.position.distanceTo(position);
    projected.copy(position).project(camera);
    if (projected.z > 1) { data.label.hidden = true; continue; }
    // Waiting exoplanets sit further out on a dashed leader, as in the concept.
    candidates.push({ planet, focus, waiting, x: (projected.x * 0.5 + 0.5) * innerWidth, y: (-projected.y * 0.5 + 0.5) * innerHeight, offset: data.radius * pixelsPerUnit / distance + (waiting ? 36 : 8), lead: waiting ? 30 : 0 });
  }
  // Greedy placement: focused planets first; labels that would overlap another are dropped.
  candidates.sort((a, b) => b.focus - a.focus);
  const placed = placedLabels = [];
  for (const { planet, focus, waiting, x, y, offset, lead } of candidates) {
    const data = planet.userData;
    const meta = waiting ? 'Not started' : data.source;
    if (data.label.children[1].textContent !== meta) data.label.children[1].textContent = meta;
    data.label.dataset.source = data.source.toLowerCase();
    data.label.classList.toggle('focus', focus);
    data.label.classList.toggle('waiting', waiting);
    data.label.lastChild.style.cssText = lead ? `left:${-lead - 4}px;width:${lead}px` : 'display:none';
    data.label.hidden = false;
    // Measure only when the text changes; reading layout every frame is wasteful.
    if (data.labelKey !== meta) { data.labelKey = meta; data.labelWidth = data.label.offsetWidth; }
    const rect = { x: x + offset, y: y - 15, w: data.labelWidth, h: 32 };
    if (panelRects.some(r => overlaps(rect, r)) || (!focus && placed.some(r => overlaps(rect, r)))) { data.label.hidden = true; continue; }
    placed.push(rect);
    data.label.style.transform = `translate(${rect.x}px, ${rect.y}px)`;
  }
}
$('labels-toggle').onclick = () => controller.savePreferences({ labels: !showLabels });
$('pause').onclick = () => controller.savePreferences({ paused: !paused });
$('reset').onclick = () => { if (!travel.active) { controls.reset(); select(null); } };
function zoom(factor) {
  if (travel.active) return;
  const offset = camera.position.clone().sub(controls.target);
  offset.setLength(THREE.MathUtils.clamp(offset.length() * factor, controls.minDistance, controls.maxDistance));
  camera.position.copy(controls.target).add(offset);
}
$('zoom-in').onclick = () => zoom(0.85);
$('zoom-out').onclick = () => zoom(1.18);
// Frame-rate readout is a local debugging aid, not a synced preference.
let debug = false;
try { debug = localStorage.getItem('orbit:debug') === '1'; } catch {}
function setDebug(value) {
  debug = value;
  $('debug').checked = value; $('fps').hidden = !value; $('stats').hidden = !value;
  try { localStorage.setItem('orbit:debug', value ? '1' : '0'); } catch {}
}
$('debug').onchange = e => setDebug(e.target.checked);
setDebug(debug);
$('nebula').onchange = e => controller.savePreferences({ nebula: e.target.checked });
$('rocks').onchange = e => controller.savePreferences({ rocks: e.target.checked });
$('legend').onchange = e => controller.savePreferences({ legend: e.target.checked });
$('black-sky').onchange = e => controller.savePreferences({ blackSky: e.target.checked });
$('collapsed-cards').onchange = e => controller.savePreferences({ collapsedCards: e.target.value });
$('planet-card').onchange = e => controller.savePreferences({ planetCard: e.target.value });
$('completion-preview').onchange = e => controller.savePreferences({ completionPreview: e.target.checked });

// Station settings card: anchored beside the station, closed by Esc or an outside click.
const settingsCard = $('settings');
const tabs = setupSettingsTabs();
function openSettings() {
  if (!settingsCard.hidden) return;
  select(null); probeCallout.hide();
  tabs.showFirst();
  settingsCard.hidden = false;
  positionSettings();
  settingsCard.querySelector('[role=tab][aria-selected=true]')?.focus();
}
function closeSettings() {
  if (settingsCard.hidden) return;
  settingsCard.hidden = true;
}
function positionSettings() {
  if (settingsCard.hidden) return;
  station.getWorldPosition(projected).project(camera);
  const x = (projected.x * 0.5 + 0.5) * innerWidth;
  const y = (-projected.y * 0.5 + 0.5) * innerHeight;
  const w = settingsCard.offsetWidth, h = settingsCard.offsetHeight;
  const left = x + 40 + w < innerWidth - 16 ? x + 40 : x - 40 - w;
  settingsCard.style.transform = `translate(${THREE.MathUtils.clamp(left, 16, innerWidth - w - 16)}px, ${THREE.MathUtils.clamp(y - 60, 16, innerHeight - h - 16)}px)`;
}
$('close-settings').onclick = closeSettings;
addEventListener('keydown', event => {
  if (event.key !== 'Escape' || document.querySelector('dialog[open]')) return;
  if (planetNotes.escape() || probeCallout.escape()) return;
  if (!settingsCard.hidden) closeSettings();
  else if (selected) select(null);
});
document.addEventListener('pointerdown', event => {
  // Canvas clicks are resolved on pointerup so a click on the station toggles cleanly.
  if (!settingsCard.hidden && !event.target.closest('#settings, dialog, #space')) closeSettings();
});
onOpenSettings(openSettings).catch(console.error);

// Ring labels follow the near side of each orbit as the view turns.
const ringLayer = document.createElement('div');
ringLayer.className = 'ring-labels';
ringLayer.setAttribute('aria-hidden', 'true');
labelLayer.after(ringLayer);
const ringLabels = [[4.2, '01', 'Redmine', 0.55], [7.1, '02', 'ClickUp', 0.32]].map(([radius, number, name, lean]) => {
  const el = document.createElement('div');
  el.className = 'ring-label';
  el.hidden = true; // Shown once the first frame projects it.
  el.append(Object.assign(document.createElement('b'), { textContent: number }), name);
  ringLayer.append(el);
  return { el, radius, lean };
});
const ringPoint = new THREE.Vector3();
function updateOverlays(now) {
  const centre = systemCentres[view];
  const facing = Math.atan2(camera.position.z - centre.z, camera.position.x - centre.x);
  for (const { el, radius, lean } of ringLabels) {
    ringPoint.set(centre.x + Math.cos(facing + lean) * radius, centre.y, centre.z + Math.sin(facing + lean) * radius).project(camera);
    // Task titles win: a ring label steps aside when it would cover one.
    const rect = { x: (ringPoint.x * 0.5 + 0.5) * innerWidth, y: (-ringPoint.y * 0.5 + 0.5) * innerHeight + 6, w: 96, h: 18 };
    el.hidden = !showLabels || travel.active || placedLabels.some(r => overlaps(rect, r)) || panelRects.some(r => overlaps(rect, r));
    el.style.transform = `translate(${rect.x}px, ${rect.y}px)`;
  }
  // Station: hover brightens it; an unconfigured Redmine connection makes it pulse softly.
  const pulse = stationNeedsSetup ? 0.5 + 0.5 * Math.sin(now / 1000 * 2.4) : 0;
  stationMaterial.emissiveIntensity = stationHover || !settingsCard.hidden ? 0.55 : 0.05 + pulse * 0.35;
  station.getWorldPosition(projected).project(camera);
  const label = $('station-label');
  label.classList.toggle('visible', stationHover && settingsCard.hidden);
  label.style.transform = `translate(${(projected.x * 0.5 + 0.5) * innerWidth - 30}px, ${(-projected.y * 0.5 + 0.5) * innerHeight - 70}px)`;
  positionSettings();
  if (selected) positionCallout($('selection'), displayPosition(selected));
  updateProbeOverlays();
  updateAgentOverlays();
}
const calloutPoint = new THREE.Vector3();
const probePoint = new THREE.Vector3();
// The probe callout follows its probe; it closes when the probe is destroyed or settles in the
// other system. The hover tag names the note under the pointer.
function updateProbeOverlays() {
  const chosen = probeCallout.probe;
  if (chosen && (!probes.alive(chosen) || (probes.settled(chosen) && probes.systemOf(chosen) !== view))) probeCallout.hide();
  if (probeCallout.probe) positionCallout($('probe-callout'), probes.lightOf(probeCallout.probe, probePoint));
  probes.setFocus(hoveredProbe?.noteId ?? hoveredNote ?? probeCallout.probe?.noteId ?? null);
  const tag = $('probe-tag');
  const show = hoveredProbe && probes.alive(hoveredProbe) && hoveredProbe !== probeCallout.probe && !travel.active;
  tag.classList.toggle('visible', !!show);
  if (!show) return;
  if (tag.dataset.note !== hoveredProbe.noteId || tag.textContent !== probeCallout.titleOf(hoveredProbe)) {
    tag.dataset.note = hoveredProbe.noteId;
    tag.textContent = probeCallout.titleOf(hoveredProbe);
    tag.style.setProperty('--note', '#' + hoveredProbe.colour.getHexString());
  }
  probes.lightOf(hoveredProbe, probePoint).project(camera);
  tag.style.transform = `translate(${(probePoint.x * 0.5 + 0.5) * innerWidth + 12}px, ${(-probePoint.y * 0.5 + 0.5) * innerHeight - 30}px)`;
}
// Agent overlays: the hover tag that names a session, and the counts (a planet past its craft
// limit, and the station beacon for sessions with no task).
const agentPoint = new THREE.Vector3();
const agentTags = [];
const agentCountEls = new Map();
function updateAgentOverlays() {
  const tag = $('agent-tag');
  const show = hoveredAgent && !travel.active && agents.positionOf(hoveredAgent.id, agentPoint);
  tag.classList.toggle('visible', !!show);
  if (show) {
    const text = `${hoveredAgent.title} · ${agentStateNames[hoveredAgent.state]}`;
    if (tag.textContent !== text) tag.textContent = text;
    tag.style.setProperty('--note', { working: '#79bfff', waiting: '#ffc46b', done: '#b8f0d0', failed: '#ff91a4' }[hoveredAgent.state]);
    agentPoint.project(camera);
    tag.style.transform = `translate(${(agentPoint.x * 0.5 + 0.5) * innerWidth + 12}px, ${(-agentPoint.y * 0.5 + 0.5) * innerHeight - 30}px)`;
  }
  const layer = $('agent-counts');
  const seen = new Set();
  for (const item of view === 'active' && !travel.active ? agents.tags(agentTags) : []) {
    seen.add(item.key);
    let el = agentCountEls.get(item.key);
    if (!el) { el = Object.assign(document.createElement('span'), { className: 'agent-count' }); layer.append(el); agentCountEls.set(item.key, el); }
    if (el.textContent !== item.text) el.textContent = item.text;
    item.position.project(camera);
    el.hidden = item.position.z > 1;
    el.style.transform = `translate(${(item.position.x * 0.5 + 0.5) * innerWidth - 10}px, ${(-item.position.y * 0.5 + 0.5) * innerHeight - 8}px)`;
  }
  for (const [key, el] of agentCountEls) if (!seen.has(key)) { el.remove(); agentCountEls.delete(key); }
}
// The Agents tab opens the control room (room-passage.js has the ways in and out) or, in panel
// mode, flies to the station beside the glass list.
let pendingFocus = null;
function enterControlRoom() {
  launchConsole.refresh();
  pendingFocus = null;
  closeSettings(); select(null); probeCallout.hide();
  hovered = null; hoveredProbe = null; hoveredAgent = null; beaconHover = false; stationHover = false;
  travel.finish();
  if (agentRoom === 'room') { passage.enter(roomOpening); return; }
  const go = () => {
    if (currentView !== 'agents') return; // Left during the trip between systems.
    const at = station.getWorldPosition(new THREE.Vector3());
    const outward = new THREE.Vector3(at.x, 0, at.z).normalize();
    // Behind and above the station, looking in across it at the system; the panel sits on the right.
    const position = at.clone().addScaledVector(outward, 9.5).add(new THREE.Vector3(0, 3.6, 0));
    const side = new THREE.Vector3().crossVectors(outward, new THREE.Vector3(0, 1, 0));
    const target = at.clone().lerp(systemCentres.active, 0.25).addScaledVector(side, -2.4);
    passage.enter('flight', { target, position });
  };
  switchSystem('active', go);
}
function leaveControlRoom() {
  passage.leave({ toActive: Boolean(pendingFocus), then() {
    const id = pendingFocus;
    pendingFocus = null;
    if (id) focusTask(id);
  } });
}
// Any click or key skips a flight, and does nothing else.
addEventListener('keydown', event => {
  if (!passage.moving || event.repeat || event.metaKey || event.ctrlKey || event.altKey || event.key === 'Escape') return;
  event.preventDefault();
  event.stopPropagation(); // Otherwise Z would skip and also switch to Zen.
  passage.finish();
}, true);
function positionCallout(card, point) {
  calloutPoint.copy(point).project(camera);
  const x = (calloutPoint.x * 0.5 + 0.5) * innerWidth;
  const y = (-calloutPoint.y * 0.5 + 0.5) * innerHeight;
  const w = card.offsetWidth, h = card.offsetHeight;
  const gap = 34;
  const left = x + gap + w < innerWidth - 16 && x < innerWidth * 0.62 ? x + gap : x - gap - w;
  card.style.transform = `translate(${THREE.MathUtils.clamp(left, 16, innerWidth - w - 16)}px, ${THREE.MathUtils.clamp(y - h - 12, 70, innerHeight - h - 76)}px)`;
}
$('speed').oninput = e => { speed = Number(e.target.value); $('speed-value').textContent = speed.toFixed(1) + '×'; };
$('speed').onchange = e => controller.savePreferences({ speed: Number(e.target.value) });
$('frame-limit').onchange = e => controller.savePreferences({ frameLimit: Number(e.target.value) });
$('smooth-edges').onchange = e => controller.savePreferences({ smoothEdges: e.target.checked });
$('resolution').onchange = e => controller.savePreferences({ resolution: Number(e.target.value) });
$('stars').onchange = e => controller.savePreferences({ stars: e.target.checked });
const probeReturnNotes = {
  flight: 'When you unlink a probe from a done task, it flies back to the station. Reduced motion uses Jump.',
  jump: 'When you unlink a probe from a done task, it disappears and appears again at the station.',
  core: 'When you unlink a probe from a done task, it returns through the two cores. Reduced motion uses Jump.',
};
$('probe-style').onchange = e => controller.savePreferences({ probeStyle: e.target.value });
const dockStyleNotes = {
  ring: 'Unlinked probes stay around the turning ring of the station.',
  rack: 'Unlinked probes stay along the station mast.',
  tug: 'A small tug below the station holds the probes on a turning collar.',
  pier: 'A long barge below the station holds the probes along both sides.',
  urchin: 'A hub below the station holds one probe on each arm. It turns slowly.',
  carrier: 'A flat carrier below the station holds the probes on its deck. It does not turn.',
};
$('dock-style').onchange = e => controller.savePreferences({ dockStyle: e.target.value });
$('tender-tether').onchange = e => controller.savePreferences({ tenderTether: e.target.value });
$('probe-return').onchange = e => controller.savePreferences({ probeReturn: e.target.value });
$('probe-blink').onchange = e => controller.savePreferences({ probeBlink: e.target.checked });
const planetNotesNotes = {
  chips: 'Notes show as coloured chips above the actions. Click a chip to select its probe.',
  dots: 'Notes show as coloured dots beside the planet name. Point to a dot for its title. Click it to select its probe.',
  list: 'Notes show as rows with their first line. Click a row to select its probe.',
  tabs: 'The planet card gets a Notes tab that shows the notes as chips.',
};
$('planet-notes-style').onchange = e => controller.savePreferences({ planetNotes: e.target.value });
$('fullscreen').onclick = async () => {
  try {
    await toggleFullscreen();
    await updateFullscreenLabel();
  } catch (error) { console.error('Could not toggle fullscreen', error); }
};
async function updateFullscreenLabel() {
  const full = await isFullscreen(), label = full ? 'Exit fullscreen' : 'Fullscreen';
  $('fullscreen').setAttribute('aria-pressed', String(full)); $('fullscreen').setAttribute('aria-label', label); $('fullscreen').title = label;
}
// Zen mode hides every panel and control, leaving the scene, its labels and planet selection.
// It is a temporary view, so it is never saved.
let zen = false;
let zenShiftTimer = 0;
function setZen(value) {
  zen = value;
  if (zen) setView('overview');
  // The fade runs only while switching, so other ways of hiding these panels stay instant.
  document.body.classList.add('zen-shift');
  clearTimeout(zenShiftTimer);
  zenShiftTimer = setTimeout(() => document.body.classList.remove('zen-shift'), 300);
  document.body.classList.toggle('zen', zen);
  $('zen').setAttribute('aria-pressed', String(zen));
  $('zen').title = zen ? 'Exit Zen mode (Z)' : 'Zen mode (Z)';
}
$('zen').onclick = () => setZen(!zen);
addEventListener('keydown', event => {
  if (event.metaKey || event.ctrlKey || event.altKey || event.repeat || document.querySelector('dialog[open]')) return;
  if (event.target.closest?.('input, textarea, select, [contenteditable]')) return;
  if (event.key === 'z' || event.key === 'Z') { event.preventDefault(); setZen(!zen); }
});
// Escape closes the selection or settings first; with nothing open it leaves Zen. Capture runs
// before the closing handler above, so one press never does both.
addEventListener('keydown', event => {
  if (event.key === 'Escape' && zen && !selected && !probeCallout.open && settingsCard.hidden && !document.querySelector('dialog[open]')) setZen(false);
}, true);
document.addEventListener('fullscreenchange', updateFullscreenLabel);
addEventListener('resize', updateFullscreenLabel);
updateFullscreenLabel().catch(console.error);
function resize() {
  for (const { tag } of arrivals.values()) fitArrivalTag(tag);
  camera.aspect = innerWidth/innerHeight;
  camera.zoom = Math.min(1, camera.aspect / 1.1);
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth,innerHeight);
}
addEventListener('resize',resize);
resize();
function updateScene(delta) {
  if (!paused) simulationTime += delta*speed;
  core.rotation.y = simulationTime*0.035;
  accretion.rotation.z = -simulationTime*0.06;
  stationBody.rotation.y = simulationTime*0.25;
  foreground.rotation.z = Math.sin(simulationTime*0.05)*0.01;
  dustMesh.rotation.y = simulationTime*0.009;
  for (const planet of planets) {
    const data = planet.userData;
    if (data.completion || data.status === 'completed') continue;
    let phase = data.angle + simulationTime * data.speed;
    if (data.transfer) {
      const transfer = data.transfer;
      if (!paused) transfer.elapsed += delta * speed;
      const progress = Math.min(transfer.elapsed / transfer.duration, 1);
      // Curved transfers meet either ring tangentially, with zero radial velocity at the ends.
      const eased = progress ** 3 * (10 - 15 * progress + 6 * progress ** 2);
      const angularEase = progress * progress * (3 - 2 * progress);
      const departureTangent = progress ** 3 - 2 * progress ** 2 + progress;
      const arrivalTangent = progress ** 3 - progress ** 2;
      phase = transfer.fromPhase + transfer.sweep * angularEase
        + transfer.duration * transfer.fromSpeed * departureTangent
        + transfer.duration * data.speed * arrivalTangent;
      data.orbit = THREE.MathUtils.lerp(transfer.fromOrbit, transfer.targetOrbit, eased);
      planet.material.color.lerpColors(transfer.fromTint, transfer.targetTint, eased);
      if (progress === 1) {
        // Preserve position and angular speed when ordinary orbiting takes over.
        data.angle = phase - simulationTime * data.speed;
        data.status = transfer.targetStatus;
        data.transfer = null;
        if (planet === selected) refreshSelection();
      }
    }
    const { orbit } = data;
    planet.position.set(Math.cos(phase)*orbit,Math.sin(phase*2)*0.08,Math.sin(phase)*orbit);
    // Waiting exoplanets stay still; only worlds in motion spin.
    if (data.status !== 'not-started' || data.transfer) planet.rotation.y = data.spinAngle + simulationTime*0.09;
  }
  // A planet that leaves the completed system (reopened upstream) takes its selection with it.
  if (selected && view === 'completed' && !travel.active && homeOf(selected) !== 'completed') select(null);
  if (selected) {
    selectionRing.visible = homeOf(selected) === view && (view === 'completed' || selected.visible);
    selectionRing.position.copy(displayPosition(selected));
    selectionRing.quaternion.copy(camera.quaternion);
    selectionRing.scale.setScalar(selected.userData.radius * selected.scale.x);
  }
}
// The backdrop centres on whatever the camera orbits, so both systems get the same sky.
function updateBackdrop() {
  // The rocks are fixed to the camera to frame the system; in the control room they would follow your gaze.
  foreground.visible = showRocks && !passage.inside;
  const { sky, streak, direction, energy } = travel.out;
  const anchor = travel.active ? sky : controls.target;
  stars.position.copy(anchor); streaks.position.copy(anchor); depthLayer.position.copy(anchor);
  updateStreaks(streak, direction);
  completionSystem.setTravelEnergy(1.5 * energy.active);
  completedGlow.scale.setScalar(5.5 * (1 + 0.8 * energy.completed));
  completedGlow.material.color.setScalar(1 + energy.completed);
  completedLight.intensity = 16 * (1 + 1.5 * energy.completed);
}
const framePacer = createFramePacer(performance.now());
let statsStart = performance.now();
let frames = 0;
let totalFrames = 0;
function animate(now) {
  const delta = framePacer.advance(now, frameLimit);
  if (delta === null) return;
  updateScene(delta);
  updateFormations(delta);
  if (passage.inside) controlRoom.update(delta, now / 1000);
  else if (!travel.update(delta) && !passage.update(delta)) controls.update();
  updateBackdrop();
  completionSystem.update(delta, paused, speed);
  probes.update(delta, paused ? 0 : delta * speed, simulationTime);
  agents.update(delta, paused ? 0 : delta * speed, simulationTime);
  if (!passage.inside) { updateArrivalTags(); updateLabels(); } // Hidden in the control room.
  updateOverlays(now);
  controlRoom.render(renderer);
  renderer.render(scene,camera);
  completionSystem.render(renderer.getPixelRatio());
  frames++;
  totalFrames++;
  if (now-statsStart >= 1000) {
    $('fps').textContent = `${Math.round(frames*1000/(now-statsStart))} fps`;
    $('stats').textContent = `${renderer.info.render.calls} draw calls · ${renderer.info.render.triangles.toLocaleString()} triangles`;
    frames = 0;
    statsStart = now;
  }
}
updateScene(0);
const renderLoop = createRenderLoop({
  render: animate,
  reset(now) {
    framePacer.reset(now);
    statsStart = now;
    frames = 0;
  },
  requestFrame: callback => requestAnimationFrame(callback),
  cancelFrame: id => cancelAnimationFrame(id),
  now: () => performance.now(),
});
function reportSample() {
  reportRendering({ frames: totalFrames, seconds: performance.now() / 1000,
    documentVisible: !document.hidden, frameLimit, resolution: renderer.getPixelRatio() });
}

function clearArrival(planet) {
  const arrival = arrivals.get(planet);
  if (arrival) {
    arrival.tag.remove();
    if (arrival.particles) {
      scene.remove(arrival.particles);
      arrival.particles.geometry.dispose();
      arrival.particles.material.dispose();
    }
    arrivals.delete(planet);
  }
  planet.scale.setScalar(1);
  planet.userData.forming = false;
}
function posePlanet(planet, state) {
  const data = planet.userData;
  const active = state === 'in-progress';
  const phase = Math.atan2(planet.position.z, planet.position.x);
  data.orbit = active ? data.source === 'Redmine' ? 4.2 : 7.1 : 9.5;
  data.speed = active ? data.source === 'Redmine' ? 0.048 : 0.03 : 0;
  data.angle = phase - simulationTime * data.speed;
  data.status = state;
  const color = new THREE.Color(active ? data.activeColor : 0x64789b);
  planet.material.color.setRGB(color.r / data.baseColor.r, color.g / data.baseColor.g, color.b / data.baseColor.b);
  planet.position.set(Math.cos(phase) * data.orbit, Math.sin(phase * 2) * 0.08, Math.sin(phase) * data.orbit);
}
function settlePlanet(planet) {
  clearArrival(planet);
  planet.userData.transfer = null;
  const task = planet.userData.task;
  if (task.state === 'completed') {
    if (planet.userData.status !== 'completed' || planet.userData.completion) {
      posePlanet(planet, task.completedFrom ?? 'in-progress');
      completionSystem.restore(planet);
    }
  } else {
    completionSystem.remove(planet);
    planet.visible = true;
    posePlanet(planet, task.state);
  }
}
function settleAll() {
  travel.finish();
  for (const planet of taskPlanets.values()) settlePlanet(planet);
  completionSystem.settleAll();
  probes.settle();
  agents.settle();
  selectionRing.visible = false;
  refreshSelection();
}
function spawnTask(task, animate) {
  const source = task.source ?? 'Redmine';
  const initialState = task.state === 'completed' ? task.completedFrom ?? 'in-progress' : task.state;
  const active = initialState === 'in-progress';
  const orbit = active ? source === 'Redmine' ? 4.2 : 7.1 : 9.5;
  const phase = task.appearance?.angle ?? findOpenPhase(orbit);
  const activeColor = task.appearance?.speed ? task.appearance.color : source === 'Redmine' ? 0x79bfff : 0xa2d3ff;
  const planet = createPlanet({
    name: task.title, source, orbit, phase, visualSeed: task.seed,
    radius: task.appearance?.radius ?? 0.38 + (task.seed % 1000) / 1000 * 0.2,
    color: task.appearance?.color ?? (active ? activeColor : 0x64789b),
    angle: phase - simulationTime * (active ? source === 'Redmine' ? 0.048 : 0.03 : 0),
    speed: active ? task.appearance?.speed || (source === 'Redmine' ? 0.048 : 0.03) : 0,
  });
  planet.userData.task = task;
  planet.userData.targetState = task.state;
  planet.userData.activeColor = activeColor;
  taskPlanets.set(task.id, planet);
  if (task.state === 'completed') completionSystem.restore(planet);
  else if (animate) beginFormation(planet);
  return planet;
}
function applySnapshot(snapshot, { settle, animate }) {
  // Hidden tasks have no planet; revealing one forms it again like a new arrival.
  const sceneTasks = snapshot.tasks.filter(task => !task.hidden);
  const ids = new Set(sceneTasks.map(task => task.id));
  for (const [id, planet] of taskPlanets) {
    if (ids.has(id)) continue;
    if (selected === planet) select(null);
    if (hovered === planet) hovered = null;
    clearArrival(planet); completionSystem.remove(planet); scene.remove(planet);
    planet.userData.label.remove(); planet.geometry.dispose(); planet.material.dispose();
    planets.splice(planets.indexOf(planet), 1); taskPlanets.delete(id);
  }
  for (const task of sceneTasks) {
    let planet = taskPlanets.get(task.id);
    if (!planet) { spawnTask(task, animate && !settle); continue; }
    const data = planet.userData;
    const previousTarget = data.targetState;
    data.task = task; data.name = task.title;
    data.label.firstChild.textContent = task.title;
    data.targetState = task.state;
    const tag = arrivals.get(planet)?.tag;
    if (tag) { tag.querySelector('.tag-name').textContent = task.title; fitArrivalTag(tag); }
    if (settle) { settlePlanet(planet); continue; }
    if (previousTarget === task.state) continue;
    if (!animate) { settlePlanet(planet); continue; }
    clearArrival(planet);
    if (data.transfer) { data.transfer = null; posePlanet(planet, previousTarget); }
    if (task.state === 'completed') {
      completionSystem.complete([planet]);
    } else if (previousTarget === 'completed') {
      // Reopened: it re-forms in the active system, so a selection made from the completed view no longer points anywhere visible.
      if (selected === planet && view === 'completed') select(null);
      completionSystem.remove(planet); planet.visible = true; posePlanet(planet, task.state); beginFormation(planet);
    } else {
      transferPlanet(planet, task.state);
    }
  }
  probes.apply(snapshot, { animate: animate && !settle, settle });
  latestNotes = snapshot.notes ?? [];
  latestTasks = snapshot.tasks;
  notesPreferences = { style: snapshot.preferences.planetNotes ?? 'chips', colors: snapshot.preferences.noteColors };
  const preferences = snapshot.preferences;
  paused = preferences.paused; speed = preferences.speed; frameLimit = preferences.frameLimit; showLabels = preferences.labels;
  travelStyle = travelStyles.some(([id]) => id === preferences.transition) ? preferences.transition : 'glide';
  showTravelStyle();
  stars.visible = preferences.stars;
  depthLayer.visible = preferences.nebula; $('nebula').checked = preferences.nebula;
  showRocks = preferences.rocks; $('rocks').checked = preferences.rocks;
  const sky = preferences.blackSky ? skyColors.black : skyColors.navy;
  renderer.setClearColor(sky); completionSystem.setSky(sky); $('black-sky').checked = preferences.blackSky;
  document.body.classList.toggle('black-sky', preferences.blackSky);
  $('status-key').classList.toggle('off', preferences.legend === false); $('legend').checked = preferences.legend !== false;
  const collapsedCards = preferences.collapsedCards === 'label' ? 'label' : 'icon';
  document.querySelector('.sources').dataset.collapsed = collapsedCards; $('collapsed-cards').value = collapsedCards;
  setPlanetCard(preferences.planetCard);
  completionSystem.allowPreview(preferences.completionPreview); $('completion-preview').checked = preferences.completionPreview;
  // Pulse the station until at least one source is connected.
  stationNeedsSetup = !DEMO && !Object.values(snapshot.sources ?? {}).some(info => info.connection?.connected);
  if (renderer.getPixelRatio() !== preferences.resolution) { renderer.setPixelRatio(preferences.resolution); resize(); }
  const wantsSmooth = preferences.smoothEdges !== false;
  try { localStorage.setItem('orbit:smooth-edges', wantsSmooth ? '1' : '0'); } catch {}
  $('smooth-edges').checked = wantsSmooth;
  $('smooth-edges-note').textContent = wantsSmooth === smoothEdges
    ? 'Turn this off to use much less graphics power. Thin lines look slightly rougher.'
    : 'Quit and reopen Orbit to apply this.';
  $('labels-toggle').setAttribute('aria-pressed', String(showLabels));
  $('pause').textContent = paused ? 'Resume motion' : 'Pause motion';
  $('speed').value = speed; $('speed-value').textContent = speed.toFixed(1) + '×';
  $('frame-limit').value = frameLimit; $('resolution').value = preferences.resolution; $('stars').checked = preferences.stars;
  $('probe-style').value = preferences.probeStyle ?? 'dish'; $('dock-style').value = preferences.dockStyle ?? 'ring';
  $('dock-style-note').textContent = dockStyleNotes[$('dock-style').value] ?? '';
  $('tender-tether-field').hidden = ['ring', 'rack'].includes($('dock-style').value); $('tender-tether').value = preferences.tenderTether ?? 'slack';
  $('probe-return').value = preferences.probeReturn ?? 'flight'; $('probe-blink').checked = preferences.probeBlink !== false;
  $('probe-return-note').textContent = probeReturnNotes[$('probe-return').value];
  $('planet-notes-style').value = notesPreferences.style;
  $('planet-notes-note').textContent = planetNotesNotes[notesPreferences.style] ?? '';
  agents.setStyles({ working: preferences.agentWorking, waiting: preferences.agentWaiting, done: preferences.agentDone, failed: preferences.agentFailed });
  agents.setCap(preferences.agentCap ?? 3);
  agentRoom = preferences.agentRoom === 'panel' ? 'panel' : 'room';
  controlRoom.setLights(preferences.agentRoomLights ?? 'blue');
  controlRoom.setLabels(preferences.agentRoomLabels ?? 'plaque');
  controlRoom.setDetail(preferences.agentRoomDetail);
  controlRoom.setScreens({ centre: preferences.agentCentre, finished: preferences.agentFinished });
  roomOpening = roomOpenings.some(([id]) => id === preferences.agentRoomOpening) ? preferences.agentRoomOpening : 'push';
  $('agent-room-opening').value = roomOpening;
  $('agent-room-opening-note').textContent = roomOpenings.find(([id]) => id === roomOpening)[2];
  agentsView.render(snapshot);
  launchConsole.render(snapshot);
  agents.apply(agentsView.sessions, { settle });
  controlRoom.setSessions(agentsView.sessions, taskTitle);
  probeCallout.render(snapshot);
  ui.render(snapshot); tasksView.render(snapshot); notesView.render(snapshot); refreshSelection(); updateLabels();
}
// Overview, Tasks and Notes are the header's views; Tasks and Notes float over the scene.
let currentView = 'overview';
// Tasks or Notes, opened from a board in the control room. It lies over the room: the view stays
// Agents, and closing it leaves you in your seat.
let overRoom = null;
function openOverRoom(name) {
  overRoom = name;
  tasksView.setOpen(name === 'tasks');
  notesView.setOpen(name === 'notes');
}
const closeOverRoom = () => openOverRoom(null);
// Closes the Tasks or Notes view: back to the room when it lies over it, or else to the overview.
const leaveView = () => { if (overRoom) closeOverRoom(); else setView('overview'); };
// Goes to a task's planet, out of the control room if need be.
function showTask(id) {
  const inRoom = currentView === 'agents' && agentRoom === 'room';
  if (inRoom) pendingFocus = taskPlanets.has(id) ? id : null;
  setView('overview');
  if (!inRoom) focusTask(id);
}
function setView(name) {
  const leaving = currentView;
  overRoom = null;
  currentView = name;
  tasksView.setOpen(name === 'tasks');
  notesView.setOpen(name === 'notes');
  agentsView.setOpen(name === 'agents', agentRoom === 'panel');
  document.body.classList.toggle('panel-open', name !== 'overview');
  document.body.classList.toggle('agents-open', name === 'agents');
  if (name === 'agents' && leaving !== 'agents') enterControlRoom();
  else if (name !== 'agents' && leaving === 'agents') leaveControlRoom();
  for (const button of document.querySelectorAll('.nav-tabs [data-view]')) {
    if (button.dataset.view === name) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  }
}
for (const button of document.querySelectorAll('.nav-tabs [data-view]')) button.onclick = () => setView(button.dataset.view);
tasksView = createTasksView({ controller: () => controller, showTask, leave: leaveView });
const agentsView = createAgentsView({
  onSessions: sessions => { agents.apply(sessions); controlRoom.setSessions(sessions, taskTitle); },
  onPreferences: patch => controller.savePreferences(patch),
  focusTask, setView,
  leave: () => { if (!overRoom) setView('overview'); }, // The view over the room closes itself.
});
launchConsole = createLaunchConsole({
  agentsView,
  track: id => controlRoom.setTarget(id),
  launchRect: () => controlRoom.launchRect(),
  openAgentSettings: () => { openSettings(); $('agents-settings-tab').click(); $('agent-claude-path').focus(); },
});
notesView = createNotesView({ controller: () => controller, showTask, setView, leave: leaveView });
const probeCallout = createProbeCallout({ controller: () => controller, focusTask, openNote: id => notesView.openNote(id) });
ui = createAppUI({ controller: () => controller, selectTask: focusTask, selectedId: () => selected?.userData.task.id, switchSystem, openTasks: source => { tasksView.filter(source); setView('tasks'); } });
for (const input of document.querySelectorAll('.prefs-panel input, .prefs-panel select, #pause, #labels-toggle')) input.disabled = true;
async function boot() {
  let repository;
  if (DEMO) {
    if (desktop) {
      const { invoke } = await import('@tauri-apps/api/core');
      if (await invoke('get_app_mode') !== 'demo') throw new Error('Frontend and native build modes do not match. Rebuild Orbit.');
    }
    const demo = await import('./demo.js');
    repository = demo.createDemoRepository();
    controller = createAppController({ repository, view: {
      applySnapshot, settle: settleAll, setVisible: visible => renderLoop.setVisible('application', visible),
      error: message => ui.error(message), busy: (id, value) => { ui.busy(id, value); value ? busyTasks.add(id) : busyTasks.delete(id); refreshSelection(); },
    } });
    demo.setupDemoTools({ repository, controller, selectTask: focusTask });
  } else {
    const { createNativeRepository } = await import('./native-repository.js');
    repository = await createNativeRepository();
    controller = createAppController({ repository, view: {
      applySnapshot, settle: settleAll, setVisible: visible => renderLoop.setVisible('application', visible),
      error: message => ui.error(message), busy: (id, value) => { ui.busy(id, value); value ? busyTasks.add(id) : busyTasks.delete(id); refreshSelection(); },
    } });
  }
  await controller.start();
  await controller.setVisibility('document', !document.hidden);
  document.addEventListener('visibilitychange', () => { controller.setVisibility('document', !document.hidden); reportSample(); });
  await connectVisibility(visible => { controller.setVisibility('native', visible); reportSample(); });
  ui.busy('preferences', false);
  setTimeout(passage.warm, 1500);
}
renderLoop.setVisible('application', false);
boot().catch(error => ui.error(String(error.message ?? error)));
setInterval(reportSample, 5000);
