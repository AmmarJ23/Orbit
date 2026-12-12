import * as THREE from 'three';

// The way in and out of the control room, chosen in the Agents settings tab. A still of the last
// frame dissolves over the new place, so the room takes clicks while the picture still fades.
export const roomOpenings = [
  ['push', 'Push-in', 'The view moves towards the station and fades into the room.'],
  ['power', 'Power-on', 'The room starts dark, then the lights and screens turn on.'],
  ['cut', 'Cut', 'The view fades to dark for a moment. Orbit always uses this when reduced motion is on.'],
  ['flight', 'Full flight', 'The camera flies to the station. To skip, click or press a key.'],
];
const DIP = 130; // Matches the .room-veil transition.
const easeIn = t => t * t;
const easeOut = t => 1 - (1 - t) ** 3;
// Under way at once, so the flight never looks stuck at the start.
const easeFlight = t => { const p = t ** 0.75; return p * p * (3 - 2 * p); };

export function createRoomPassage({ renderer, scene, camera, controls, canvas, room, station, system, setSystem, homePose }) {
  const veil = Object.assign(document.createElement('div'), { className: 'room-veil' });
  const still = Object.assign(document.createElement('canvas'), { className: 'room-still', hidden: true });
  document.body.append(veil, still);
  const ink = still.getContext('2d');
  const at = new THREE.Vector3();
  let inside = false;
  let flight = null;
  let dip = null;
  let fade = null;
  let back = null; // Where the camera was before the station: { system, target, position, style }.

  const pose = () => ({ target: controls.target.clone(), position: camera.position.clone() });
  function setPose({ target, position }) {
    controls.target.copy(target);
    camera.position.copy(position);
    camera.lookAt(controls.target);
  }
  function fly(to, duration, ease, then) {
    flight = { from: pose(), to, duration, ease, elapsed: 0, then };
    controls.enabled = false;
  }
  function land() {
    const { to, then } = flight;
    flight = null;
    setPose(to);
    controls.enabled = true;
    then?.();
  }
  function update(delta) {
    if (!flight) return false;
    // Cap the step so a hitch does not swallow a short move.
    flight.elapsed += Math.min(delta, 1 / 20);
    const u = flight.elapsed / flight.duration;
    if (u >= 1) { land(); return true; }
    const t = flight.ease(u);
    controls.target.lerpVectors(flight.from.target, flight.to.target, t);
    camera.position.lerpVectors(flight.from.position, flight.to.position, t);
    camera.lookAt(controls.target);
    return true;
  }
  function dipTo(run) {
    veil.classList.add('dark');
    dip = { run, timer: setTimeout(endDip, DIP) };
  }
  function endDip() {
    const { run, timer } = dip;
    clearTimeout(timer);
    dip = null;
    run();
    requestAnimationFrame(() => { if (!dip) veil.classList.remove('dark'); });
  }
  // Drops whatever is under way and leaves the camera where it is.
  function cancel() {
    flight = null;
    if (dip) { clearTimeout(dip.timer); dip = null; veil.classList.remove('dark'); }
  }
  // Holds the current frame over the scene while `change` swaps the place behind it.
  function dissolve(change, duration, zoom = 1) {
    renderer.render(scene, camera);
    still.width = canvas.width; still.height = canvas.height;
    ink.drawImage(canvas, 0, 0);
    if (zoom !== 1) {
      station.getWorldPosition(at).project(camera);
      still.style.transformOrigin = `${(at.x * 0.5 + 0.5) * 100}% ${(-at.y * 0.5 + 0.5) * 100}%`;
    }
    still.hidden = false;
    change();
    fade?.cancel();
    const current = fade = still.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: `scale(${zoom})` }], { duration, easing: 'ease-out', fill: 'forwards' });
    current.onfinish = () => { if (fade === current) { still.hidden = true; still.width = still.height = 0; current.cancel(); fade = null; } };
  }

  function stepIn() {
    if (system() !== 'active') setSystem('active');
    inside = true;
    controls.target.copy(room.eye(at)); // The sky centres on this.
    controls.enabled = false;
    camera.near = 0.005;
    room.show(true);
    room.update(0, performance.now() / 1000);
    document.body.classList.add('in-room');
    canvas.style.cursor = 'grab';
  }
  function stepOut(to) {
    inside = false;
    camera.near = 0.1;
    room.show(false);
    camera.up.set(0, 1, 0);
    document.body.classList.remove('in-room');
    canvas.style.cursor = '';
    if (system() !== back.system) setSystem(back.system);
    setPose(to);
  }
  const doorPose = () => ({ target: room.eye(new THREE.Vector3()), position: room.doorway(new THREE.Vector3()) });
  // Part of the way to the station: far enough to say where you are going.
  function leanPose(from) {
    station.getWorldPosition(at);
    const towards = (point, share, most) => point.clone().add(at.clone().sub(point).multiplyScalar(share).clampLength(0, most));
    return { target: towards(from.target, 0.4, 5), position: towards(from.position, 0.4, 9) };
  }
  const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Panel mode stays outside: the camera flies to `panelPose` and the glass list does the rest.
  function enter(opening, panelPose) {
    cancel();
    back ??= { ...pose(), system: system() };
    if (inside) return; // Came back before the dip out went dark.
    if (panelPose) {
      back.style = 'flight';
      controls.minDistance = 4;
      fly(panelPose, reduced() ? 0.01 : 1.2, easeFlight);
      return;
    }
    // There is no flight between the systems here, so the completed one leans in instead.
    const style = back.style = reduced() ? 'cut' : opening === 'flight' && system() !== 'active' ? 'push' : opening;
    if (style === 'cut') dipTo(stepIn);
    else if (style === 'power') dissolve(() => { stepIn(); room.powerOn(); }, 140);
    else if (style === 'flight') fly(doorPose(), 1.2, easeFlight, () => dissolve(stepIn, 280, 1.12));
    else fly(leanPose(pose()), 0.3, easeIn, () => dissolve(stepIn, 280, 1.16));
  }
  // `toActive` goes back to the active system even when you came from the completed one.
  function leave({ toActive = false, then } = {}) {
    if (!back) { then?.(); return; }
    cancel();
    if (toActive && back.system !== 'active') Object.assign(back, homePose('active'), { system: 'active' });
    const home = { target: back.target, position: back.position };
    const done = () => { back = null; controls.minDistance = 21; controls.enabled = true; then?.(); };
    const long = back.style === 'flight';
    if (reduced()) back.style = 'cut';
    if (!inside) fly(home, reduced() ? 0.01 : long ? 1 : 0.3, easeOut, done);
    else if (back.style === 'cut') dipTo(() => { stepOut(home); done(); });
    else if (back.style === 'power') dissolve(() => { stepOut(home); done(); }, 160);
    else dissolve(() => { stepOut(long ? doorPose() : leanPose(home)); fly(home, long ? 1 : 0.36, easeOut, done); }, 220);
  }

  return {
    enter, leave, update,
    get inside() { return inside; },
    get moving() { return Boolean(flight || dip); },
    // Lands now: a click or key during a flight, or a system trip that needs the camera.
    finish() { if (flight) land(); else if (dip) endDip(); },
    // Draws the room once, unseen, so its first real opening does not stall on shaders and textures.
    warm() {
      if (inside || flight || dip || room.visible) return;
      const { position, quaternion, up, near } = camera.clone();
      camera.near = 0.005;
      room.show(true);
      room.update(0, performance.now() / 1000);
      room.render(renderer); room.render(renderer); // The planet feed draws every other call.
      renderer.render(scene, camera);
      camera.near = near;
      room.show(false);
      camera.position.copy(position); camera.quaternion.copy(quaternion); camera.up.copy(up);
      camera.updateMatrixWorld();
      renderer.render(scene, camera);
    },
  };
}
