// Agent sessions in the scene. Each session is a small craft that leaves the station, flies a
// close orbit around its task's planet (inside the note probes' orbits) and shows its state as
// a planetary phenomenon. Sessions with no task wait as one beacon beside the station.
// See DISCUSSION.md, "Agents".
import * as THREE from 'three';

export const AGENT_STATES = ['working', 'waiting', 'done', 'failed'];
export const agentStyleOptions = {
  working: [['flux', 'Flux tube and footprint'], ['beam', 'Plain beam'], ['none', 'None']],
  waiting: [['aurora', 'Aurora at the pole'], ['halo', 'Halo'], ['plume', 'Plume burst']],
  done: [['trace', 'Fading ring trace'], ['light', 'Craft light only']],
  failed: [['storm', 'Storm spot and lightning'], ['light', 'Red craft light']],
};
export const defaultAgentStyles = { working: 'flux', waiting: 'aurora', done: 'trace', failed: 'storm' };

const LIGHT = { working: 0x79bfff, waiting: 0xffc46b, done: 0xb8f0d0, failed: 0xff6b6b };
const SIZE = 1.15;
const FLIGHT = 3.2; // Seconds from the station to the planet, and back.
const TRACE_LIFE = 90; // Seconds for a done ring trace to fade out.
const smoother = t => t * t * t * (t * (6 * t - 15) + 10);
const up = new THREE.Vector3(0, 1, 0);
const aim = new THREE.Matrix4();
function face(quaternion, from, to) {
  if (from.distanceToSquared(to) < 1e-8) return quaternion;
  return quaternion.setFromRotationMatrix(aim.lookAt(to, from, up));
}
function hash(text) {
  let value = 2166136261;
  for (let i = 0; i < text.length; i++) value = Math.imul(value ^ text.charCodeAt(i), 16777619);
  return value >>> 0;
}

export function createAgents({ scene, camera, station, stationMaterial, panelMaterial, radialSprite, anchorOf, reducedMotion }) {
  const glow = radialSprite('rgba(255,255,255,1)', 'rgba(255,255,255,0)');
  const additive = (color, opacity) => ({ color, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending });
  // A dart with swept fins and an engine glow: a different outline from the round note probes.
  const hull = new THREE.ConeGeometry(0.05, 0.2, 5).rotateX(Math.PI / 2);
  const fin = new THREE.BoxGeometry(0.17, 0.006, 0.06).translate(0, 0, -0.055);
  const hitGeometry = new THREE.SphereGeometry(0.22, 6, 4);
  const hitMaterial = new THREE.MeshBasicMaterial({ visible: false });
  // A soft-edged dark oval, like a storm seen from orbit, not a cut-out hole.
  const stormMaterial = new THREE.MeshBasicMaterial({ map: radialSprite('rgba(6,9,20,0.95)', 'rgba(6,9,20,0)'), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });

  let styles = { ...defaultAgentStyles };
  let cap = 3;
  const crafts = new Map(); // session id → craft
  const traces = []; // Done ring traces fade on their own, after the craft has gone.
  const anchor = new THREE.Vector3();
  const info = {};
  const target = new THREE.Vector3();
  const targetQuaternion = new THREE.Quaternion();
  const temp = new THREE.Vector3();
  const home = new THREE.Vector3();

  // One beacon beside the station for sessions with no task; the count is a DOM tag (see tags()).
  const beacon = new THREE.Group();
  const beaconLamp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, ...additive(0x79bfff, 0.9) }));
  beaconLamp.scale.setScalar(0.32);
  beacon.add(new THREE.Mesh(new THREE.OctahedronGeometry(0.09, 0), stationMaterial), beaconLamp);
  beacon.position.set(1.5, 1.1, 0.4);
  beacon.visible = false;
  station.add(beacon);
  let unlinked = [];

  function buildCraft(session) {
    const group = new THREE.Group();
    group.add(new THREE.Mesh(hull, stationMaterial));
    group.add(new THREE.Mesh(fin, panelMaterial));
    const lamp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, ...additive(LIGHT[session.state], 0.95) }));
    lamp.scale.setScalar(0.34);
    lamp.position.set(0, 0, -0.12);
    group.add(lamp);
    const hit = new THREE.Mesh(hitGeometry, hitMaterial);
    group.add(hit);
    group.scale.setScalar(0.001);
    scene.add(group);
    // Phenomena: a flux tube and its footprint, an aurora ring, a halo, a plume and a storm.
    const tube = new THREE.Line(new THREE.BufferGeometry().setFromPoints(Array.from({ length: 24 }, () => new THREE.Vector3())), new THREE.LineBasicMaterial(additive(0x9de5f5, 0)));
    tube.frustumCulled = false;
    const footprint = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, ...additive(0x9de5f5, 0) }));
    const aurora = new THREE.Mesh(new THREE.TorusGeometry(1, 0.16, 6, 48), new THREE.MeshBasicMaterial(additive(0xffc46b, 0)));
    // A soft glow over the pole under the ring, so the aurora reads from across the room.
    const auroraGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, ...additive(0xffc46b, 0) }));
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, ...additive(0xffc46b, 0) }));
    const plume = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(30 * 3), 3)), new THREE.PointsMaterial({ size: 0.075, ...additive(0xffe2a8, 0) }));
    plume.frustumCulled = false;
    const flash = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, ...additive(0xdfe8ff, 0) }));
    for (const part of [tube, footprint, aurora, auroraGlow, halo, plume, flash]) { part.visible = false; scene.add(part); }
    const random = hash(session.id);
    const craft = {
      id: session.id, session, group, lamp, hit, tube, footprint, aurora, auroraGlow, halo, plume, flash, storm: null,
      phase: (random % 1000) / 1000 * Math.PI * 2,
      tilt: new THREE.Quaternion().setFromEuler(new THREE.Euler(((random >> 10) % 100 / 100 - 0.5) * 0.7, 0, ((random >> 17) % 100 / 100 - 0.5) * 0.7)),
      mode: 'outbound', elapsed: 0, from: new THREE.Vector3(), fade: 0, lane: 0, angle: 0, drift: 0,
      stateAge: 0, nextFlash: 2, plumeAge: 0, traced: false,
    };
    hit.userData.agent = craft;
    station.getWorldPosition(craft.from);
    craft.angle = craft.phase;
    return craft;
  }
  function dispose(craft) {
    for (const part of [craft.group, craft.tube, craft.footprint, craft.aurora, craft.auroraGlow, craft.halo, craft.plume, craft.flash]) scene.remove(part);
    for (const part of [craft.tube, craft.aurora, craft.plume]) { part.geometry.dispose(); part.material.dispose(); }
    for (const part of [craft.lamp, craft.footprint, craft.auroraGlow, craft.halo, craft.flash]) part.material.dispose();
    removeStorm(craft);
    crafts.delete(craft.id);
  }
  function removeStorm(craft) {
    if (!craft.storm) return;
    scene.remove(craft.storm);
    craft.storm.geometry.dispose();
    craft.storm = null;
  }

  // Sessions arrive as a full list; the cap decides how many crafts a planet shows.
  function apply(sessions, { settle = false } = {}) {
    // A session whose task has no planet (a completed task outside the completed system, say)
    // waits at the station beacon with the sessions that have no task.
    const placed = session => session.taskId && anchorOf(session.taskId, anchor, info) != null;
    const linked = sessions.filter(placed);
    unlinked = sessions.filter(session => !placed(session));
    const lanes = new Map();
    const shown = new Set();
    for (const session of linked) {
      const lane = lanes.get(session.taskId) ?? 0;
      lanes.set(session.taskId, lane + 1);
      if (lane >= cap) continue;
      shown.add(session.id);
      let craft = crafts.get(session.id);
      if (!craft) { craft = buildCraft(session); crafts.set(session.id, craft); if (settle) craft.mode = 'snap'; }
      if (craft.mode === 'returning') { craft.mode = 'outbound'; craft.elapsed = 0; craft.from.copy(craft.group.position); }
      if (craft.session.state !== session.state) enterState(craft, session.state);
      craft.session = session;
      craft.lane = lane;
    }
    overflow = new Map([...lanes].filter(([, count]) => count > cap).map(([taskId, count]) => [taskId, count - cap]));
    for (const craft of crafts.values()) {
      if (shown.has(craft.id) || craft.mode === 'returning') continue;
      if (reducedMotion.matches || settle) { dispose(craft); continue; }
      craft.mode = 'returning'; craft.elapsed = 0; craft.from.copy(craft.group.position);
      hidePhenomena(craft);
    }
  }
  let overflow = new Map();
  function enterState(craft, state) {
    craft.session = { ...craft.session, state };
    craft.stateAge = 0;
    craft.traced = false;
    if (state !== 'failed') removeStorm(craft);
    if (state === 'failed') craft.drift = 0;
  }
  // A done session leaves a faint ring along its orbit that fades over TRACE_LIFE seconds.
  function leaveTrace(craft) {
    if (craft.session.state !== 'done' || styles.done !== 'trace' || craft.traced || craft.mode !== 'orbit') return;
    craft.traced = true;
    const radius = craft.orbitRadius ?? 0.5;
    const points = Array.from({ length: 65 }, (_, i) => {
      const a = i / 64 * Math.PI * 2;
      return new THREE.Vector3(Math.cos(a) * radius, 0, Math.sin(a) * radius).applyQuaternion(craft.tilt);
    });
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(points), new THREE.LineBasicMaterial(additive(0xb8f0d0, 0.5)));
    line.frustumCulled = false;
    scene.add(line);
    traces.push({ line, taskId: craft.session.taskId, age: 0 });
  }
  function hidePhenomena(craft) {
    for (const part of [craft.tube, craft.footprint, craft.aurora, craft.auroraGlow, craft.halo, craft.plume, craft.flash]) part.visible = false;
    removeStorm(craft);
  }

  // Where the craft sits on its orbit lane around the planet.
  function orbitPoint(craft, step) {
    const state = anchorOf(craft.session.taskId, anchor, info);
    if (!state || state === 'dark') return false;
    const radius = info.radius + 0.17 + craft.lane * 0.07;
    craft.orbitRadius = radius;
    const s = craft.session.state;
    // Working orbits steadily, done slowly, waiting holds still and failed has lost its orbit.
    const rate = s === 'working' ? 0.75 : s === 'done' ? 0.22 : 0;
    craft.angle += step * rate / (1 + craft.lane * 0.3);
    if (s === 'failed') craft.drift = Math.min(craft.drift + step * 0.05, 0.3);
    const r = radius + craft.drift;
    target.set(Math.cos(craft.angle) * r, s === 'failed' ? craft.drift * 0.4 : 0, Math.sin(craft.angle) * r).applyQuaternion(craft.tilt).add(anchor);
    // Nose along the orbit; a failed craft tumbles.
    temp.set(-Math.sin(craft.angle), 0, Math.cos(craft.angle)).applyQuaternion(craft.tilt).add(target);
    face(targetQuaternion, target, temp);
    return true;
  }

  function updatePhenomena(craft, delta, time) {
    const state = craft.session.state;
    const pole = temp.copy(anchor).addScaledVector(up, info.radius);
    const pulse = 0.5 + 0.5 * Math.sin(time * 1.6);
    // Working: a flux tube curving from the craft down to the pole, with a faint footprint there.
    const working = state === 'working' && styles.working !== 'none';
    craft.tube.visible = working;
    craft.footprint.visible = working && styles.working === 'flux';
    if (working) {
      const positions = craft.tube.geometry.attributes.position;
      const flux = styles.working === 'flux';
      const end = flux ? pole : anchor.clone().addScaledVector(temp.clone().subVectors(craft.group.position, anchor).normalize(), info.radius);
      const bend = craft.group.position.clone().lerp(end, 0.5).addScaledVector(up, flux ? info.radius * 0.9 : 0);
      const curve = new THREE.QuadraticBezierCurve3(craft.group.position, bend, end);
      for (let i = 0; i < positions.count; i++) positions.setXYZ(i, ...curve.getPoint(i / (positions.count - 1)).toArray());
      positions.needsUpdate = true;
      craft.tube.material.opacity = (flux ? 0.55 + 0.2 * pulse : 0.6) * craft.fade;
      craft.footprint.position.copy(pole);
      craft.footprint.scale.setScalar(info.radius * 0.9);
      craft.footprint.material.opacity = (0.5 + 0.25 * pulse) * craft.fade;
    }
    // Waiting on you: the strongest signal in the scene, readable from across the room.
    const waiting = state === 'waiting';
    const slow = 0.5 + 0.5 * Math.sin(time * 1.1);
    craft.aurora.visible = waiting && styles.waiting === 'aurora';
    craft.halo.visible = waiting && styles.waiting === 'halo';
    craft.plume.visible = waiting && styles.waiting === 'plume';
    craft.auroraGlow.visible = craft.aurora.visible;
    if (craft.aurora.visible) {
      craft.aurora.position.copy(anchor).addScaledVector(up, info.radius * 0.85);
      craft.aurora.rotation.set(Math.PI / 2, 0, time * 0.3);
      craft.aurora.scale.setScalar(info.radius * (0.6 + 0.08 * slow));
      craft.aurora.material.opacity = (0.55 + 0.45 * slow) * craft.fade;
      craft.auroraGlow.position.copy(anchor).addScaledVector(up, info.radius * 1.05);
      craft.auroraGlow.scale.setScalar(info.radius * (2.6 + 0.6 * slow));
      craft.auroraGlow.material.opacity = (0.4 + 0.45 * slow) * craft.fade;
    }
    if (craft.halo.visible) {
      craft.halo.position.copy(anchor);
      craft.halo.scale.setScalar(info.radius * (4.6 + 0.6 * slow));
      craft.halo.material.opacity = (0.6 + 0.4 * slow) * craft.fade;
    }
    if (craft.plume.visible) {
      // Ice jets thrown off the craft, lit as they spread: like the plumes of Enceladus.
      craft.plumeAge = (craft.plumeAge + delta) % 2.4;
      const positions = craft.plume.geometry.attributes.position;
      const outward = craft.group.position.clone().sub(anchor).normalize().add(up).normalize();
      for (let i = 0; i < positions.count; i++) {
        const t = ((craft.plumeAge / 2.4) + i / positions.count) % 1;
        const spread = (Math.sin(i * 12.9898) * 43758.5453 % 1) - 0.5;
        const side = (Math.sin(i * 78.233) * 12345.678 % 1) - 0.5;
        positions.setXYZ(i, craft.group.position.x + outward.x * t * 1.1 + spread * t * 0.35, craft.group.position.y + outward.y * t * 1.1, craft.group.position.z + outward.z * t * 1.1 + side * t * 0.35);
      }
      positions.needsUpdate = true;
      craft.plume.material.opacity = (0.55 + 0.4 * slow) * craft.fade;
    }
    // Failed: a dark storm on the surface, lit now and then by lightning.
    const storm = state === 'failed' && styles.failed === 'storm';
    if (storm && !craft.storm) {
      craft.storm = new THREE.Mesh(new THREE.CircleGeometry(1, 16).scale(1, 0.62, 1), stormMaterial);
      scene.add(craft.storm);
    } else if (!storm) removeStorm(craft);
    if (craft.storm) {
      // Planets turn slowly, so a fixed spot would hide for half of each turn. The storm stays on
      // the lit side you look at, a little above the planet's middle, like a banded storm.
      const at = camera.position.clone().sub(anchor).normalize().addScaledVector(up, 0.35).normalize();
      craft.storm.position.copy(anchor).addScaledVector(at, info.radius * 1.02);
      face(craft.storm.quaternion, anchor, craft.storm.position);
      craft.storm.scale.setScalar(info.radius * 0.5);
    }
    craft.flash.visible = storm && !!craft.storm;
    if (craft.flash.visible) {
      craft.nextFlash -= delta;
      if (craft.nextFlash <= 0) { craft.flashAge = 0; craft.nextFlash = 2.5 + Math.random() * 4; }
      craft.flashAge = (craft.flashAge ?? 9) + delta;
      craft.flash.position.copy(craft.storm.position);
      craft.flash.scale.setScalar(info.radius * 0.9);
      const strike = craft.flashAge < 0.25 ? (1 - craft.flashAge / 0.25) * (craft.flashAge < 0.08 || craft.flashAge > 0.14 ? 1 : 0.3) : 0;
      craft.flash.material.opacity = strike * craft.fade;
    }
  }

  function updateCraft(craft, delta, step, time) {
    craft.stateAge += delta;
    const state = craft.session.state;
    // Lamp: a steady light while working, a slow warm pulse while waiting, calm when done.
    // With a storm on the planet, the craft's own light only dims to grey; red is the light-only style.
    const colour = state === 'failed' && styles.failed === 'storm' ? 0x8a96ad : LIGHT[state];
    craft.lamp.material.color.lerp(new THREE.Color(colour), 1 - Math.exp(-delta * 4));
    const lampPulse = state === 'waiting' ? 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(time * 2.2)) : state === 'failed' ? 0.4 + 0.3 * Math.random() : 0.95;
    craft.lamp.material.opacity = lampPulse;
    if (craft.mode === 'returning') {
      station.getWorldPosition(home);
      craft.elapsed += delta;
      const t = reducedMotion.matches ? 1 : Math.min(craft.elapsed / FLIGHT, 1);
      craft.group.position.lerpVectors(craft.from, home, smoother(t)).addScaledVector(up, Math.sin(t * Math.PI) * 0.8);
      face(craft.group.quaternion, craft.group.position, home);
      craft.fade = 1 - smoother(Math.max(0, t - 0.7) / 0.3);
      craft.group.scale.setScalar(SIZE * Math.max(craft.fade, 0.001));
      if (t >= 1) dispose(craft);
      return;
    }
    const placed = orbitPoint(craft, step);
    if (!placed) { craft.group.visible = false; hidePhenomena(craft); return; }
    craft.group.visible = true;
    if (craft.mode === 'snap' || reducedMotion.matches && craft.mode === 'outbound') {
      craft.mode = 'orbit';
      craft.group.position.copy(target);
      craft.group.quaternion.copy(targetQuaternion);
      craft.fade = 1;
    } else if (craft.mode === 'outbound') {
      craft.elapsed += delta;
      const t = Math.min(craft.elapsed / FLIGHT, 1);
      const eased = smoother(t);
      // An arc out of the station that settles into the orbit lane.
      const position = temp.copy(craft.from).lerp(target, eased).addScaledVector(up, Math.sin(t * Math.PI) * 1.2);
      face(craft.group.quaternion, craft.group.position, position);
      craft.group.position.copy(position);
      craft.fade = Math.min(1, t / 0.15);
      if (t >= 1) craft.mode = 'orbit';
    } else {
      craft.group.position.lerp(target, 1 - Math.exp(-delta * 6));
      craft.group.quaternion.slerp(targetQuaternion, 1 - Math.exp(-delta * 5));
      if (state === 'failed') craft.group.rotateZ(delta * 0.6);
    }
    craft.group.scale.setScalar(SIZE * Math.max(craft.fade, 0.001));
    if (craft.mode === 'orbit') { leaveTrace(craft); updatePhenomena(craft, delta, time); }
    else hidePhenomena(craft);
  }

  function update(delta, step, time) {
    for (const craft of [...crafts.values()]) updateCraft(craft, delta, step, time);
    for (const trace of [...traces]) {
      trace.age += delta;
      const state = anchorOf(trace.taskId, anchor, info);
      trace.line.visible = !!state && state !== 'dark';
      trace.line.position.copy(anchor);
      trace.line.material.opacity = 0.5 * (1 - trace.age / TRACE_LIFE);
      if (trace.age >= TRACE_LIFE) { scene.remove(trace.line); trace.line.geometry.dispose(); trace.line.material.dispose(); traces.splice(traces.indexOf(trace), 1); }
    }
    beacon.visible = unlinked.length > 0;
    if (beacon.visible) {
      const waiting = unlinked.some(session => session.state === 'waiting');
      beaconLamp.material.color.set(waiting ? LIGHT.waiting : LIGHT.working);
      beaconLamp.material.opacity = waiting ? 0.5 + 0.5 * (0.5 + 0.5 * Math.sin(time * 2.2)) : 0.85;
      beacon.rotation.y = time * 0.6;
    }
  }

  return {
    apply, update,
    setStyles(next) { styles = { ...defaultAgentStyles, ...next }; },
    setCap(value) { cap = Math.max(1, Math.round(value) || 3); },
    settle() { for (const craft of crafts.values()) if (craft.mode === 'outbound') craft.mode = 'snap'; },
    pick(raycaster) {
      const hits = [...crafts.values()].filter(craft => craft.group.visible && craft.fade > 0.5 && craft.mode !== 'returning').map(craft => craft.hit);
      return raycaster.intersectObjects(hits, false)[0]?.object.userData.agent?.session ?? null;
    },
    pickBeacon: raycaster => beacon.visible && raycaster.intersectObject(beacon, true).length > 0,
    // Screen tags: "+N" beside a planet past the cap, and the count on the station beacon.
    tags(out) {
      out.length = 0;
      for (const [taskId, count] of overflow) {
        const state = anchorOf(taskId, anchor, info);
        if (state && state !== 'dark') out.push({ key: `over:${taskId}`, text: `+${count}`, position: anchor.clone().addScaledVector(up, -info.radius - 0.25) });
      }
      if (beacon.visible) out.push({ key: 'beacon', text: String(unlinked.length), position: beacon.getWorldPosition(new THREE.Vector3()).addScaledVector(up, 0.3) });
      return out;
    },
    positionOf(id, out) { const craft = crafts.get(id); return craft ? out.copy(craft.group.position) : null; },
  };
}
