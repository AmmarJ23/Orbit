// The control room chapter: the app's own control room (control-room.js, built from
// desktop/src/control-room.js) with sample sessions. The sessions are the craft that fly around the
// planets in world.js, so what you do in the room happens outside its windows too.
import * as THREE from 'three';
import { createControlRoom } from './control-room.js';
import { ALL_STEPS, STEP, WORK, sampleSession, transcript } from './sessions.js';

const PROMPTS = [p => `Work on ${p.name}: ${p.task}`, p => `Plan first: ${p.task}`, p => `Write tests: ${p.task}`];
const REPOS = ['api', 'web-app', 'docs', 'billing'];
const DRAG = 6; // Pixels before a press turns into a look around.

export function createRoom({ renderer, scene, stage, glowTexture, grains, agents, planets, launch, remove, assign, visit, say }) {
  const camera = new THREE.PerspectiveCamera(39, 1, 0.005, 220);
  // The room sits just off the station, on the side that faces the core. The site has no station,
  // so this marks its place: the seat is where the page's camera waits for the room.
  const station = new THREE.Object3D();
  station.position.set(0, 5.9, 19.05);
  scene.add(station);
  const targets = () => [...planets.values()].filter(p => p.state === 'active').map(p => ({ id: p.name, title: p.name }));

  // The launch panel: two presses, like the app. The first arms the button for 4 seconds.
  const quick = { repo: null, prompt: 0, armed: 0, last: null };
  let tracked = null; // The planet on the centre screen; the room passes it with each call.
  function send(id) {
    const p = planets.get(id);
    if (p?.state !== 'active') return;
    const { repo, prompt } = panel(id);
    quick.armed = 0;
    quick.last = { ok: true, title: prompt, at: performance.now(), tracked: true, method: 'background' };
    launch(p, sampleSession(p, { title: prompt, repo: repo.name }));
    say(`Agent on its way to ${p.name}: ${p.task}.`);
  }
  function panel(id) {
    tracked = id;
    const p = planets.get(id);
    const repo = p ? quick.repo ?? WORK[p.name][0] : REPOS[0];
    const prompt = p ? PROMPTS[quick.prompt](p) : '';
    return {
      repo: { name: repo, trusted: true }, method: 'background', prompt, templates: PROMPTS.length, command: `cd ${repo} && claude --bg -- '${prompt}'`,
      armed: quick.armed > performance.now(), busy: false, last: quick.last, note: 'Press Launch, then press it again to confirm.', ready: Boolean(p), demo: true,
    };
  }
  function press(id) {
    if (panel(id).armed) { send(id); return; }
    quick.armed = performance.now() + 4000;
    say('Armed. Press Launch again to send the agent.');
  }
  const launcher = {
    panel, press, open: press,
    cycle(kind, id) {
      quick.armed = 0;
      if (kind === 'repo') quick.repo = REPOS[(REPOS.indexOf(panel(id).repo.name) + 1) % REPOS.length];
      else quick.prompt = (quick.prompt + 1) % PROMPTS.length;
    },
  };

  const bySession = id => agents.find(agent => agent.session.id === id);
  const room = createControlRoom({
    scene, camera, station, centre: new THREE.Vector3(), glowTexture, targets, launcher,
    anchorOf(id, out, info) {
      const p = planets.get(id);
      if (!p?.mesh.visible) return null;
      info.radius = p.size;
      out.copy(p.mesh.position);
      return 'active';
    },
    onAck(id) { const agent = bySession(id); say(`Cleared: ${agent.session.title}.`); remove(agent); },
    onAssign(id, name) {
      const agent = bySession(id);
      assign(agent, planets.get(name) ?? null);
      say(name ? `${agent.session.title} moves to ${name}.` : `${agent.session.title} has no task now.`);
    },
  });

  room.setDetail(renderer.domElement.height > 1300 ? 'always' : 'zoom'); // Sharper lettering on large windows.

  let dirty = true;
  function sync() {
    dirty = false;
    room.setSessions(agents.map(agent => {
      const { id, title, repo, branch, started } = agent.session;
      const active = agent.p?.state === 'active';
      return { id, title, repo, branch, started, state: agent.state, lines: transcript(agent), demo: true, taskId: active ? agent.p.name : null, taskLabel: agent.p && !active ? `${agent.p.name}, off its orbit` : null };
    }), id => id);
  }
  // Working sessions make a tool call now and then. The ones you launch finish; the others go on.
  function work(dt) {
    for (const agent of agents) {
      const { session } = agent;
      if (agent.state !== 'working' || agent.flight < 1 || (session.wait -= dt) > 0) continue;
      session.wait = STEP;
      session.steps += 1;
      if (agent.launched && session.steps > ALL_STEPS) { session.steps = ALL_STEPS; agent.state = 'done'; }
      dirty = true;
    }
  }

  // Looking around and pressing keys. A vertical swipe still scrolls the page (touch-action).
  const pointer = new THREE.Vector2();
  const at = event => pointer.set(event.clientX / innerWidth * 2 - 1, -event.clientY / innerHeight * 2 + 1);
  let down = null;
  stage.addEventListener('pointerdown', event => {
    if (event.button) return;
    down = { x: event.clientX, y: event.clientY, looking: false };
    stage.setPointerCapture(event.pointerId);
  });
  stage.addEventListener('pointermove', event => {
    if (!down) { stage.style.cursor = room.visible && room.pick(at(event)) ? 'pointer' : 'grab'; return; }
    const dx = event.clientX - down.x, dy = event.clientY - down.y;
    if (!down.looking && Math.hypot(dx, dy) < DRAG) return;
    room.drag(dx, dy);
    Object.assign(down, { x: event.clientX, y: event.clientY, looking: true });
    stage.style.cursor = 'grabbing';
  });
  stage.addEventListener('pointercancel', () => { down = null; });
  stage.addEventListener('pointerup', event => {
    const press = down && !down.looking;
    down = null;
    stage.style.cursor = 'grab';
    if (!press || !room.visible) return;
    const focus = room.click(at(event));
    if (focus) visit(focus);
  });
  // Pinch on a trackpad zooms the room; a plain wheel scrolls the page.
  stage.addEventListener('wheel', event => {
    if (!event.ctrlKey) return;
    event.preventDefault();
    room.zoomBy(Math.exp(-THREE.MathUtils.clamp(event.deltaY, -60, 60) * 0.01), at(event));
  }, { passive: false });

  function resize() {
    camera.aspect = innerWidth / innerHeight;
    // An upright window sees more of the room's height, so the centre screen still fits its width.
    camera.zoom = Math.min(1, camera.aspect / 0.62);
    camera.updateProjectionMatrix();
  }
  addEventListener('resize', resize);
  resize();

  return {
    camera,
    get visible() { return room.visible; },
    changed() { dirty = true; },
    show(value) { if (value) sync(); else down = null; room.show(value); resize(); },
    work,
    draw(dt, time) {
      if (dirty) sync();
      room.update(dt, time);
      grains.visible = false; // Up close, the page's fine dust would cover the planet screen.
      room.render(renderer);
      grains.visible = true;
      renderer.render(scene, camera);
    },
    send: () => send(tracked),
    step(direction) {
      const all = targets();
      if (!all.length) return;
      const p = all[(all.findIndex(target => target.id === tracked) + direction + all.length) % all.length];
      room.setTarget(p.id);
      say(`The centre screen tracks ${p.title}: ${planets.get(p.id).task}.`);
    },
  };
}
