// Generated from desktop/src/control-room.js by desktop/scripts/build-site-room.mjs. Do not edit.
import * as e from "three";
import { BufferAttribute as t, BufferGeometry as n } from "three";
//#region node_modules/three/examples/jsm/utils/BufferGeometryUtils.js
function r(e, t = !1) {
	let r = e[0].index !== null, a = new Set(Object.keys(e[0].attributes)), o = new Set(Object.keys(e[0].morphAttributes)), s = {}, c = {}, l = e[0].morphTargetsRelative, u = new n(), d = 0;
	for (let n = 0; n < e.length; ++n) {
		let i = e[n], f = 0;
		if (r !== (i.index !== null)) return console.error("THREE.BufferGeometryUtils: .mergeGeometries() failed with geometry at index " + n + ". All geometries must have compatible attributes; make sure index attribute exists among all geometries, or in none of them."), null;
		for (let e in i.attributes) {
			if (!a.has(e)) return console.error("THREE.BufferGeometryUtils: .mergeGeometries() failed with geometry at index " + n + ". All geometries must have compatible attributes; make sure \"" + e + "\" attribute exists among all geometries, or in none of them."), null;
			s[e] === void 0 && (s[e] = []), s[e].push(i.attributes[e]), f++;
		}
		if (f !== a.size) return console.error("THREE.BufferGeometryUtils: .mergeGeometries() failed with geometry at index " + n + ". Make sure all geometries have the same number of attributes."), null;
		if (l !== i.morphTargetsRelative) return console.error("THREE.BufferGeometryUtils: .mergeGeometries() failed with geometry at index " + n + ". .morphTargetsRelative must be consistent throughout all geometries."), null;
		for (let e in i.morphAttributes) {
			if (!o.has(e)) return console.error("THREE.BufferGeometryUtils: .mergeGeometries() failed with geometry at index " + n + ".  .morphAttributes must be consistent throughout all geometries."), null;
			c[e] === void 0 && (c[e] = []), c[e].push(i.morphAttributes[e]);
		}
		if (t) {
			let e;
			if (r) e = i.index.count;
			else if (i.attributes.position !== void 0) e = i.attributes.position.count;
			else return console.error("THREE.BufferGeometryUtils: .mergeGeometries() failed with geometry at index " + n + ". The geometry must have either an index or a position attribute"), null;
			u.addGroup(d, e, n), d += e;
		}
	}
	if (r) {
		let t = 0, n = [];
		for (let r = 0; r < e.length; ++r) {
			let i = e[r].index;
			for (let e = 0; e < i.count; ++e) n.push(i.getX(e) + t);
			t += e[r].attributes.position.count;
		}
		u.setIndex(n);
	}
	for (let e in s) {
		let t = i(s[e]);
		if (!t) return console.error("THREE.BufferGeometryUtils: .mergeGeometries() failed while trying to merge the " + e + " attribute."), null;
		u.setAttribute(e, t);
	}
	for (let e in c) {
		let t = c[e][0].length;
		if (t !== 0) {
			u.morphAttributes = u.morphAttributes || {}, u.morphAttributes[e] = [];
			for (let n = 0; n < t; ++n) {
				let t = [];
				for (let r = 0; r < c[e].length; ++r) t.push(c[e][r][n]);
				let r = i(t);
				if (!r) return console.error("THREE.BufferGeometryUtils: .mergeGeometries() failed while trying to merge the " + e + " morphAttribute."), null;
				u.morphAttributes[e].push(r);
			}
		}
	}
	return u;
}
function i(e) {
	let n, r, i, a = -1, o = 0;
	for (let t = 0; t < e.length; ++t) {
		let s = e[t];
		if (n === void 0 && (n = s.array.constructor), n !== s.array.constructor) return console.error("THREE.BufferGeometryUtils: .mergeAttributes() failed. BufferAttribute.array must be of consistent array types across matching attributes."), null;
		if (r === void 0 && (r = s.itemSize), r !== s.itemSize) return console.error("THREE.BufferGeometryUtils: .mergeAttributes() failed. BufferAttribute.itemSize must be consistent across matching attributes."), null;
		if (i === void 0 && (i = s.normalized), i !== s.normalized) return console.error("THREE.BufferGeometryUtils: .mergeAttributes() failed. BufferAttribute.normalized must be consistent across matching attributes."), null;
		if (a === -1 && (a = s.gpuType), a !== s.gpuType) return console.error("THREE.BufferGeometryUtils: .mergeAttributes() failed. BufferAttribute.gpuType must be consistent across matching attributes."), null;
		o += s.count * r;
	}
	let s = new n(o), c = new t(s, r, i), l = 0;
	for (let t = 0; t < e.length; ++t) {
		let n = e[t];
		if (n.isInterleavedBufferAttribute) {
			let e = l / r;
			for (let t = 0, i = n.count; t < i; t++) for (let i = 0; i < r; i++) {
				let r = n.getComponent(t, i);
				c.setComponent(t + e, i, r);
			}
		} else s.set(n.array, l);
		l += n.count * r;
	}
	return a !== void 0 && (c.gpuType = a), c;
}
//#endregion
//#region src/agent-mark.js
var a = [..."<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 256 256\" stroke-width=\"2\" stroke-linejoin=\"round\">\n  <path fill=\"#79bfff\" stroke=\"#79bfff\" d=\"M109.0 78.4 L42.7 107.9 L20.0 158.9 L76.8 150.7 Z\"/>\n  <path fill=\"#67a2d9\" stroke=\"#67a2d9\" d=\"M133.0 55.5 L163.9 96.8 L129.4 174.1 L99.3 131.2 Z\"/>\n  <path fill=\"#79bfff\" stroke=\"#79bfff\" d=\"M202.7 9.7 L133.0 55.5 L163.9 96.8 Z\"/>\n  <path fill=\"#67a2d9\" stroke=\"#67a2d9\" d=\"M202.7 9.7 L215.2 92.1 L163.9 96.8 Z\"/>\n  <path fill=\"#517ba6\" stroke=\"#517ba6\" d=\"M215.2 92.1 L163.9 96.8 L129.4 174.1 L181.5 167.8 Z\"/>\n  <path fill=\"#517ba6\" stroke=\"#517ba6\" d=\"M214.3 125.2 L236.7 194.3 L214.0 245.3 L182.1 197.6 Z\"/>\n</svg>\n".matchAll(/<path fill="([^"]+)"[^>]* d="([^"]+)"/g)].map(([, e, t]) => ({
	colour: e,
	path: new Path2D(t)
})), o = a.length;
function s(e, t, n, r, { tone: i, lit: o } = {}) {
	e.save(), e.translate(t, n - r / 2), e.scale(r / 256, r / 256), e.lineWidth = 2, e.lineJoin = "round", a.forEach(({ colour: t, path: n }, r) => {
		e.fillStyle = e.strokeStyle = i ?? (r === o ? "#e4f2ff" : t), e.fill(n), e.stroke(n);
	}), e.restore();
}
//#endregion
//#region src/canvas-paint.js
var c = (e) => e.startsWith("#") ? [
	1,
	3,
	5
].map((t) => parseInt(e.slice(t, t + 2), 16)) : e.match(/[\d.]+/g).map(Number);
function l(e, t, n, r, i, a, o) {
	let s = c(a), l = c(o), u = Math.max(1, ...s.map((e, t) => Math.abs(l[t] - e)));
	for (let a = 0; a <= u; a++) {
		let o = Math.round(i * a / (u + 1)), c = Math.round(i * (a + 1) / (u + 1));
		e.fillStyle = `rgb(${s.map((e, t) => Math.round(e + (l[t] - e) * a / u)).join()})`, e.fillRect(t, n + o, r, c - o);
	}
}
function u(e, { x: t, y: n, from: r = 0, to: i, stops: a, w: o, h: s }) {
	let l = Math.max(0, Math.floor(t - i)), u = Math.max(0, Math.floor(n - i)), d = c(a.at(-1)[1])[3] > 0, f = d ? 0 : l, ee = d ? 0 : u, p = (d ? o : Math.min(o, Math.ceil(t + i))) - f, m = (d ? s : Math.min(s, Math.ceil(n + i))) - ee;
	if (p <= 0 || m <= 0) return;
	let te = a.map(([e, t]) => [e, c(t)]), ne = new ImageData(p, m);
	for (let e = 0, a = 0; e < m; e++) for (let o = 0; o < p; o++, a += 4) {
		let s = Math.min(1, Math.max(0, (Math.hypot(f + o + .5 - t, ee + e + .5 - n) - r) / (i - r))), c = 1;
		for (; c < te.length - 1 && s > te[c][0];) c++;
		let [l, u] = te[c - 1], [d, p] = te[c], m = (s - l) / (d - l), re = u[3] + (p[3] - u[3]) * m;
		for (let e = 0; e < 3; e++) ne.data[a + e] = Math.round(u[e] + (p[e] - u[e]) * m);
		ne.data[a + 3] = Math.round(re * 255);
	}
	let re = Object.assign(document.createElement("canvas"), {
		width: p,
		height: m
	});
	re.getContext("2d").putImageData(ne, 0, 0), e.drawImage(re, f, ee);
}
//#endregion
//#region src/session-board.js
var d = {
	waiting: 0,
	failed: 1,
	working: 2,
	done: 3
}, f = (e) => e.updated ?? e.started, ee = (e, t) => d[e.state] - d[t.state] || f(t) - f(e), p = 4, m = 14;
function te({ sessions: e, shown: t, pins: n, share: r }) {
	let i = new Map(e.map((e) => [e.id, e])), a = n.map((e) => i.has(e) ? [i.get(e)] : null), o = e.filter((e) => !n.includes(e.id)), s = a.filter((e) => !e).length, c = o.slice(0, s), l = [];
	if (r && e.length > n.length) {
		let t = o.filter((e) => e.state === "done"), r = e.filter((e) => e.state !== "done").length, i = t.length && r < n.length ? 1 : 0;
		c = o.filter((e) => e.state !== "done").slice(0, Math.max(0, s - i));
		for (let e = s - c.length; e > 0 && t.length; e--) {
			let n = t.splice(0, Math.min(p, Math.ceil(t.length / e)));
			n.length > 1 ? l.push(n) : c.push(...n);
		}
	}
	let u = c.filter((e) => {
		let n = t.findIndex((t, n) => !a[n] && t.length === 1 && t[0] === e.id);
		return n >= 0 && (a[n] = [e]), n < 0;
	}), d = a.flatMap((e, t) => e ? [] : [t]);
	d.sort((e, n) => (t[e].length > 1) - (t[n].length > 1) || e - n);
	for (let e of u) a[d.shift()] = [e];
	d.sort((e, t) => e - t);
	for (let e of l) a[d.shift()] = e;
	return a.map((e) => e ?? []);
}
function ne(e, t, n) {
	return e === "auto" ? t <= n ? "planet" : re(e, t) : e;
}
var re = (e, t) => e === "board" || e !== "both" && t > m ? "board" : "both";
function ie({ x: e, width: t, top: n, height: r, count: i, page: a, wide: o }) {
	let s = o ? 28 : m, c = Math.max(1, Math.ceil(i / s)), l = Math.min(a, c - 1), u = o && i > m ? 2 : 1, d = Math.min(44, r / Math.min(m, Math.max(1, i))), f = t / u;
	return {
		pages: c,
		page: l,
		columns: u,
		row: d,
		columnWidth: f,
		first: l * s,
		per: s,
		place: (t) => ({
			x: e + Math.floor(t / m) * f,
			y: n + t % m * d
		}),
		find(t, r) {
			let a = Math.floor((t - e) / f), o = Math.floor((r - n) / d);
			if (a < 0 || a >= u || o < 0 || o >= m) return -1;
			let c = l * s + a * m + o;
			return c < i ? c : -1;
		}
	};
}
//#endregion
//#region src/control-room.js
var h = e.MathUtils.degToRad, ae = .1, oe = new e.Vector3(0, 1.3, 0), se = 66, ce = 4, le = h(-4), ue = h(15), de = 2.45, fe = {
	r: 1.6,
	y: 1.32
}, g = {
	r: 1.32,
	y: 1.16,
	h: .46,
	tilt: h(-10),
	facet: h(25)
}, _ = {
	w: .82,
	h: g.h,
	tex: [1024, 574]
}, v = {
	h: g.h,
	tex: [700, 540],
	order: [
		-1,
		1,
		-2,
		2,
		-3,
		3
	]
}, pe = {
	w: .44,
	h: .22,
	tex: [800, 400]
}, y = {
	x: _.tex[0] / 2,
	y: _.tex[1] / 2 + 20,
	ring: 264,
	colour: "rgba(156,200,255,0.75)"
}, me = { h: 64 }, he = .36, ge = {
	top: 74,
	footer: 44,
	margin: 16
}, _e = .12, ve = v.order.length, ye = Math.floor((v.tex[1] - 70) / 28), b = {
	working: {
		colour: "#79bfff",
		label: "WORKING"
	},
	waiting: {
		colour: "#ffc46b",
		label: "WAITING ON YOU"
	},
	done: {
		colour: "#9fe3bf",
		label: "DONE"
	},
	failed: {
		colour: "#ff8a8a",
		label: "FAILED"
	}
}, x = "#d97757", be = {
	amber: x,
	blue: "#79bfff"
}, xe = [
	"Thinking",
	"Reading",
	"Pondering",
	"Tracing",
	"Weighing",
	"Drafting"
], S = "\"SF Mono\", Menlo, \"JetBrains Mono\", ui-monospace, monospace", C = {
	text: "#eef1f6",
	dim: "#a9b3c4",
	faint: "#7f8aa0",
	rule: "#34405a",
	panel: "#141c29",
	prompt: "#202a3a"
}, Se = [
	["Read(src/session.ts)", "Read 214 lines"],
	["Grep(\"ttl\", src/)", "Found 6 matches"],
	["Bash(npm test -- session)", "14 passed, 2 failed"],
	["Read(config/proxy.yml)", "Read 38 lines"],
	["Edit(src/session.ts)", "Updated with 4 additions"],
	["Bash(git diff --stat)", "2 files changed"],
	["Glob(\"**/*.sql\")", "Found 11 files"],
	["Read(app/Http/Kernel.php)", "Read 96 lines"],
	["Bash(php artisan test)", "Tests: 41 passed"]
];
function Ce(e) {
	let t = 2166136261;
	for (let n = 0; n < e.length; n++) t = Math.imul(t ^ e.charCodeAt(n), 16777619);
	return t >>> 0;
}
function we(e) {
	let t = Ce(e.id), n = [{
		kind: "prompt",
		text: e.title
	}];
	for (let e = 0; e < 3; e++) {
		let [r, i] = Se[(t + e * 5) % Se.length];
		n.push({
			kind: "tool",
			text: r
		}, {
			kind: "result",
			text: i
		});
	}
	return e.state === "waiting" && n.push({
		kind: "ask",
		text: "Do you want to make this edit to session.ts?"
	}, {
		kind: "choice",
		text: "❯ 1. Yes   2. Yes, and don’t ask again   3. No"
	}), e.state === "done" && n.push({
		kind: "done",
		text: "Done. The session TTL now follows the proxy timeout."
	}), e.state === "failed" && n.push({
		kind: "tool",
		text: "Bash(npm run build)"
	}, {
		kind: "error",
		text: "Error: Cannot find module './ttl'"
	}, {
		kind: "error",
		text: "Stopped: the build failed twice."
	}), n;
}
function w(e, t, n) {
	if (e.measureText(t).width <= n) return t;
	let r = 1, i = t.length;
	for (; i - r > 1;) {
		let a = r + i >> 1;
		e.measureText(t.slice(0, a) + "…").width > n ? i = a : r = a;
	}
	return t.slice(0, r) + "…";
}
var Te = (e) => [
	e.taskName ?? "No task",
	e.branch ? `${e.repo} ⎇ ${e.branch}` : e.repo,
	e.elapsed,
	e.demo ? "demo" : null
].filter(Boolean).join(" · "), Ee = (e) => {
	let t = Math.max(0, Math.round((Date.now() - e) / 6e4));
	return t < 60 ? `${t}m` : `${Math.floor(t / 60)}h ${t % 60}m`;
}, De = (t, n, r) => new e.Vector3(Math.sin(t) * n, r, -Math.cos(t) * n);
function T(t, n, r, { repeat: i, detail: a = 1 } = {}) {
	let o = Object.assign(document.createElement("canvas"), {
		width: t * a,
		height: n * a
	}), s = o.getContext("2d");
	s.scale(a, a), r(s, t, n);
	let c = new e.CanvasTexture(o);
	return c.anisotropy = 4, c.colorSpace = e.SRGBColorSpace, i && (c.wrapS = c.wrapT = e.RepeatWrapping, c.repeat.set(...i)), c;
}
function Oe({ scene: t, camera: n, station: i, centre: a, glowTexture: c, targets: d, anchorOf: f, launcher: p, onAck: m, onAssign: Oe, onAttach: ke, transcript: Ae }) {
	let E = new e.Group();
	E.visible = !1, t.add(E);
	let D = new e.Group();
	D.scale.setScalar(ae), E.add(D);
	let je = T(64, 64, (e, t) => {
		for (let t = 0; t < 8; t++) for (let n = 0; n < 8; n++) {
			let r = (n + t) % 2 == 0 ? e.createLinearGradient(n * 8, 0, n * 8 + 8, 0) : e.createLinearGradient(0, t * 8, 0, t * 8 + 8);
			r.addColorStop(0, "#161b23"), r.addColorStop(.5, "#2a313d"), r.addColorStop(1, "#161b23"), e.fillStyle = r, e.fillRect(n * 8, t * 8, 8, 8);
		}
	}, { repeat: [6, 2] }), Me = T(128, 128, (e, t) => {
		e.fillStyle = "#121822", e.fillRect(0, 0, t, t), e.strokeStyle = "#2b3546", e.lineWidth = 4;
		for (let n = 0; n <= t; n += 16) e.beginPath(), e.moveTo(n, 0), e.lineTo(n, t), e.moveTo(0, n), e.lineTo(t, n), e.stroke();
	}, { repeat: [10, 9] }), Ne = new e.MeshStandardMaterial({
		color: 1844275,
		roughness: .75,
		metalness: .55,
		flatShading: !0
	}), Pe = new e.MeshStandardMaterial({
		color: 2765636,
		roughness: .6,
		metalness: .5,
		flatShading: !0
	}), O = new e.MeshStandardMaterial({
		color: 2304825,
		roughness: .5,
		metalness: .75,
		flatShading: !0
	}), Fe = new e.MeshStandardMaterial({
		color: 16777215,
		map: je,
		roughness: .45,
		metalness: .4
	}), Ie = new e.MeshStandardMaterial({
		color: 16777215,
		map: Me,
		roughness: .9,
		metalness: .4
	}), Le = new e.MeshStandardMaterial({
		color: 3818324,
		roughness: .5,
		metalness: .6
	}), k = new e.MeshStandardMaterial({
		color: 9345194,
		roughness: .4,
		metalness: .8
	}), Re = new e.MeshStandardMaterial({
		color: 1382946,
		roughness: .9
	}), ze = new e.MeshBasicMaterial({ color: 16777215 }), A = new e.MeshBasicMaterial({
		color: x,
		toneMapped: !1
	}), Be = new e.MeshBasicMaterial({
		color: x,
		transparent: !0,
		opacity: .45,
		toneMapped: !1
	}), j = (t, n, r, i, a, o, s = Ne, c = D) => {
		let l = new e.Mesh(new e.BoxGeometry(t, n, r), s);
		return l.position.set(i, a, o), c.add(l), l;
	}, Ve = new e.Vector3(0, 0, 1), M = (t, n, r, i = O) => {
		let a = n.clone().sub(t), o = new e.Mesh(new e.BoxGeometry(r, r, a.length()), i);
		return o.position.copy(t).add(n).multiplyScalar(.5), o.quaternion.setFromUnitVectors(Ve, a.normalize()), D.add(o), o;
	}, He = (e, t, n, r, i, a, o) => {
		let s = j(r, i, a, 0, 0, 0, o);
		return s.position.copy(De(e, t, n)), s.rotation.y = -e, s;
	};
	j(3.8, .04, 3.3, 0, -.02, -.15, Ie), j(3.5, .06, 1.95, 0, 2.48, .5), j(3.5, de, .06, 0, de / 2, 1.45);
	for (let e of [-1, 1]) {
		j(.06, de, 1.25, e * 1.64, de / 2, .83);
		for (let t of [
			.35,
			.9,
			1.4
		]) j(.08, de, .08, e * 1.6, de / 2, t, O);
		j(.02, .02, 1.1, e * 1.6, 1.05, .85, O), j(.04, .04, .9, e * 1.5, 1.72, .85, k);
		for (let t of [.45, 1.25]) j(.12, .025, .025, e * 1.56, 1.72, t, k);
		j(.02, .015, 1.1, e * 1.6, .03, .85, A);
	}
	for (let e of [-.9, .9]) j(.02, .012, 1.7, e, 2.4400000000000004, .55, Be);
	let Ue = [
		-100,
		-60,
		-20,
		20,
		60,
		100
	].map(h), We = (e) => De(e, fe.r, fe.y), Ge = (t) => Math.abs(t) > h(80) ? new e.Vector3(Math.sign(t) * 1.56, de, .32) : new e.Vector3(.95 * t / h(60), de, -.45), Ke = (t) => We(t).lerp(Ge(t), .5).add(new e.Vector3(Math.sin(t), .1, -Math.cos(t)).multiplyScalar(.24)), qe = Ue.map((e) => [
		We(e),
		Ke(e),
		Ge(e)
	]), Je = [], Ye = (e, t, n, r) => Je.push(...e.toArray(), ...t.toArray(), ...n.toArray(), ...e.toArray(), ...n.toArray(), ...r.toArray());
	qe.forEach(([e, t, n], r) => {
		M(e, t, .07), M(t, n, .07);
		let i = qe[r + 1];
		if (!i) return;
		M(e, i[0], .06), M(t, i[1], .045), M(n, i[2], .08), Ye(e, i[0], i[1], t), Ye(t, i[1], i[2], n);
		let a = e.clone().multiplyScalar(.985), o = i[0].clone().multiplyScalar(.985);
		a.y = o.y = fe.y + .035, M(a, o, .018, A);
	});
	let Xe = new e.BufferGeometry();
	Xe.setAttribute("position", new e.Float32BufferAttribute(Je, 3)), D.add(new e.Mesh(Xe, new e.MeshBasicMaterial({
		color: 10275071,
		transparent: !0,
		opacity: .05,
		side: e.DoubleSide,
		depthWrite: !1
	})));
	for (let e = -95; e <= 95; e += 10) {
		let t = h(e);
		He(t, 1.33, .82, 3.32 * Math.sin(h(5)) + .02, .05, .66, Fe), He(t, 1.63, 1.07, 3.26 * Math.sin(h(5)) + .02, .5, .05, Ne), He(t, 1, .4, 2 * Math.sin(h(5)) + .02, .8, .05, Ne), He(t, .985, .785, 2 * Math.sin(h(5)) + .02, .014, .014, A);
	}
	let N = new e.Group();
	N.position.set(0, 2.37, -.05), N.rotation.x = h(8), D.add(N), j(1.06, .06, .74, 0, 0, 0, Pe, N);
	let Ze = {
		w: 1.02,
		d: .72,
		px: [1024, 720]
	}, Qe = (t, n, r = 0) => new e.Vector3((t / Ze.px[0] - .5) * Ze.w, -.031 - r, (.5 - n / Ze.px[1]) * Ze.d), $e = {
		blue: "#79bfff",
		amber: "#ffc46b",
		green: "#9fe3bf",
		red: "#ff8a8a"
	}, et = [
		{
			name: "POWER",
			buttons: [
				[
					"BAT",
					"ON",
					"blue",
					"steady"
				],
				[
					"GEN",
					"FAULT",
					"amber",
					"off"
				],
				[
					"APU",
					"AVAIL",
					"green",
					"steady"
				]
			],
			toggles: [
				"BAT",
				"GEN 1",
				"GEN 2"
			],
			knob: "BUS"
		},
		{
			name: "COMMS",
			buttons: [
				[
					"VHF",
					"1",
					"green",
					"steady"
				],
				[
					"CALL",
					"",
					"amber",
					"blink"
				],
				[
					"SAT",
					"LINK",
					"blue",
					"steady"
				]
			],
			toggles: [
				"VHF 1",
				"VHF 2",
				"SAT"
			],
			knob: "VOL"
		},
		{
			name: "AGENTS",
			buttons: [
				[
					"RUN",
					"",
					"blue",
					"working"
				],
				[
					"ASK",
					"",
					"amber",
					"waiting"
				],
				[
					"FAIL",
					"",
					"red",
					"failed"
				]
			],
			toggles: [
				"AUTO",
				"LOG",
				"HOOKS"
			],
			guard: "STOP ALL"
		},
		{
			name: "SYNC",
			buttons: [
				[
					"RED",
					"MINE",
					"green",
					"steady"
				],
				[
					"CLICK",
					"UP",
					"green",
					"steady"
				],
				[
					"SYNC",
					"BUSY",
					"blue",
					"blink"
				]
			],
			toggles: [
				"AUTO",
				"VPN",
				"PUSH"
			],
			knob: "RATE"
		},
		{
			name: "TELEMETRY",
			buttons: [
				[
					"TLM",
					"",
					"green",
					"steady"
				],
				[
					"REC",
					"",
					"red",
					"blink"
				],
				[
					"GPS",
					"",
					"blue",
					"steady"
				]
			],
			toggles: [
				"TLM",
				"REC",
				"XPDR"
			],
			knob: "MODE"
		},
		{
			name: "CANOPY",
			buttons: [
				[
					"DE",
					"FOG",
					"amber",
					"off"
				],
				[
					"DOME",
					"",
					"green",
					"steady"
				],
				[
					"SEAL",
					"OK",
					"green",
					"steady"
				]
			],
			toggles: [
				"DEFOG",
				"DOME",
				"STRIP"
			],
			knob: "DIM"
		}
	], tt = (e) => ({
		x: 36 + e % 3 * 328,
		y: 36 + Math.floor(e / 3) * 336,
		w: 296,
		h: 312
	}), nt = (e, t) => e.x + 58 + t * 90, rt = {
		button: 70,
		toggle: 168,
		knob: 266
	}, P = "#dfe4ec", it = T(...Ze.px, (e, t, n) => {
		l(e, 0, 0, t, n, "#2c333f", "#232934");
		let r = (t, n) => {
			e.fillStyle = "#1a1f28", e.beginPath(), e.arc(t, n, 9, 0, Math.PI * 2), e.fill(), e.fillStyle = "#4a5363", e.beginPath(), e.arc(t, n, 7, 0, Math.PI * 2), e.fill(), e.strokeStyle = "#1a1f28", e.lineWidth = 2, e.beginPath(), e.moveTo(t - 4, n - 4), e.lineTo(t + 4, n + 4), e.stroke();
		};
		for (let e of [
			16,
			t / 2,
			t - 16
		]) for (let t of [
			16,
			n / 2,
			n - 16
		]) r(e, t);
		et.forEach((t, n) => {
			let r = tt(n);
			e.strokeStyle = P, e.lineWidth = 3, e.strokeRect(r.x, r.y, r.w, r.h), e.font = `bold 24px ${S}`, e.textAlign = "center";
			let i = e.measureText(t.name).width + 20;
			e.fillStyle = "#29303b", e.fillRect(r.x + r.w / 2 - i / 2, r.y - 14, i, 28), e.fillStyle = P, e.fillText(t.name, r.x + r.w / 2, r.y + 9), t.toggles.forEach((t, n) => {
				let i = nt(r, n), a = r.y + rt.toggle;
				e.font = `13px ${S}`, e.fillStyle = "#aab3c2", e.fillText("ON", i, a - 34), e.font = `bold 15px ${S}`, e.fillStyle = P, e.fillText(t, i, a + 50), e.strokeStyle = "#aab3c2", e.lineWidth = 2, e.beginPath(), e.moveTo(i - 18, a - 28), e.lineTo(i + 18, a - 28), e.stroke();
			});
			let a = r.y + rt.knob, o = nt(r, 0);
			if (t.knob) {
				e.strokeStyle = "#aab3c2", e.lineWidth = 2;
				for (let t = 0; t <= 6; t++) {
					let n = Math.PI * .8 + t / 6 * Math.PI * 1.4;
					e.beginPath(), e.moveTo(o + Math.cos(n) * 28, a + Math.sin(n) * 28), e.lineTo(o + Math.cos(n) * 34, a + Math.sin(n) * 34), e.stroke();
				}
				e.font = `bold 15px ${S}`, e.fillStyle = P, e.textAlign = "left", e.fillText(t.knob, o + 46, a + 6), e.strokeStyle = "#5b6576", e.strokeRect(r.x + 170, a - 18, 108, 36), e.font = `12px ${S}`, e.fillStyle = "#aab3c2", e.fillText(n % 2 ? "NORM  ALT" : "AUTO  MAN", r.x + 180, a + 5);
			} else {
				e.save(), e.beginPath(), e.rect(o - 38, a - 30, 76, 60), e.rect(o - 28, a - 22, 56, 44), e.clip("evenodd");
				for (let t = -80; t < 80; t += 14) e.fillStyle = t / 14 % 2 ? "#e8c547" : "#1a1f28", e.beginPath(), e.moveTo(o + t, a - 30), e.lineTo(o + t + 14, a - 30), e.lineTo(o + t - 46, a + 30), e.lineTo(o + t - 60, a + 30), e.fill();
				e.restore(), e.font = `bold 16px ${S}`, e.fillStyle = "#ff8a8a", e.textAlign = "left", e.fillText(t.guard, o + 50, a + 6);
			}
			e.textAlign = "left";
		});
	}, { detail: 2 }), at = new e.Mesh(new e.PlaneGeometry(Ze.w, Ze.d), new e.MeshStandardMaterial({
		map: it,
		roughness: .75,
		metalness: .25
	}));
	at.rotation.x = Math.PI / 2, at.position.y = -.031, N.add(at);
	for (let [e, t, n, r] of [
		[
			1.06,
			.02,
			0,
			.36
		],
		[
			1.06,
			.02,
			0,
			-.36
		],
		[
			.02,
			.74,
			.52,
			0
		],
		[
			.02,
			.74,
			-.52,
			0
		]
	]) j(e, .016, t, n, -.036, r, O, N);
	let ot = (e, t) => T(128, 128, (n, r) => {
		n.fillStyle = "#06080c", n.fillRect(0, 0, r, r), n.strokeStyle = "#2a303a", n.lineWidth = 6, n.strokeRect(3, 3, r - 6, r - 6), n.fillStyle = "#ffffff", n.textAlign = "center", n.font = `bold ${t ? 30 : 36}px ${S}`, t ? (n.fillText(e, r / 2, 56), n.fillText(t, r / 2, 96)) : n.fillText(e, r / 2, 76);
	}, { detail: 2 }), st = [], ct = new e.CylinderGeometry(.011, .013, .012, 12), lt = new e.CylinderGeometry(.0032, .0052, .03, 8).translate(0, -.015, 0), ut = new e.SphereGeometry(.0058, 8, 6), dt = new e.CylinderGeometry(.019, .022, .018, 16), ft = new e.MeshStandardMaterial({
		color: 13120811,
		roughness: .4,
		metalness: .1,
		transparent: !0,
		opacity: .85
	});
	et.forEach((t, n) => {
		let r = tt(n);
		t.buttons.forEach(([t, i, a, o], s) => {
			let c = Qe(nt(r, s), r.y + rt.button);
			j(.066, .014, .066, c.x, c.y - .007, c.z, O, N);
			let l = new e.MeshBasicMaterial({
				map: ot(t, i),
				color: $e[a],
				toneMapped: !1
			}), u = new e.Mesh(new e.PlaneGeometry(.056, .056), l);
			u.rotation.x = Math.PI / 2, u.position.set(c.x, c.y - .0145, c.z), N.add(u), st.push({
				material: l,
				colour: new e.Color($e[a]),
				mode: o,
				phase: Ce(`${n}:${s}`) % 100 / 16
			});
		}), t.toggles.forEach((n, i) => {
			let a = Qe(nt(r, i), r.y + rt.toggle), o = new e.Mesh(ct, Le);
			o.position.set(a.x, a.y - .006, a.z);
			let s = new e.Mesh(lt, k);
			s.position.set(a.x, a.y - .012, a.z), s.rotation.x = Ce(`${t.name}${n}`) % 3 ? .5 : -.5;
			let c = new e.Mesh(ut, k);
			c.position.y = -.03, s.add(c), N.add(o, s);
		});
		let i = Qe(nt(r, 0), r.y + rt.knob);
		if (t.knob) {
			let n = new e.Group();
			n.position.set(i.x, i.y - .009, i.z), n.rotation.y = Ce(t.name) % 5 * .5, n.add(new e.Mesh(dt, Le));
			let r = new e.Mesh(new e.BoxGeometry(.004, .003, .018), ze);
			r.position.set(0, -.009, .009), n.add(r), N.add(n);
		} else {
			let t = new e.Mesh(lt, k);
			t.position.set(i.x, i.y - .008, i.z);
			let n = j(.05, .028, .05, i.x, i.y - .016, i.z, ft, N);
			n.rotation.x = .12, N.add(t);
		}
	});
	for (let t of [-1, 1]) {
		let n = new e.Mesh(new e.CylinderGeometry(.03, .034, .02, 14), O);
		n.position.set(t * .44, -.04, -.33);
		let r = new e.Mesh(new e.CircleGeometry(.024, 14), new e.MeshBasicMaterial({
			color: 16773590,
			toneMapped: !1
		}));
		r.rotation.x = Math.PI / 2, r.position.set(t * .44, -.0505, -.33), N.add(n, r);
	}
	let pt = new e.MeshStandardMaterial({
		color: 1777705,
		roughness: .95,
		metalness: .05
	}), mt = new e.MeshStandardMaterial({
		color: 1316894,
		roughness: .9
	}), ht = (e) => T(64, 64, (t, n) => {
		t.fillStyle = "#2a303b", t.fillRect(0, 0, n, n), t.fillStyle = "#e6eaf0", t.textAlign = "center", t.font = `bold ${e.length > 1 ? 18 : 30}px ${S}`, t.fillText(e, n / 2, e.length > 1 ? 39 : 43);
	}, { detail: 2 });
	function F(e, t, n, r, i, a) {
		if (e.strokeStyle = P, e.lineWidth = 3, e.strokeRect(t, n, r, i), !a) return;
		e.font = `bold 22px ${S}`, e.textAlign = "center";
		let o = e.measureText(a).width + 18;
		e.fillStyle = "#29303b", e.fillRect(t + r / 2 - o / 2, n - 13, o, 26), e.fillStyle = P, e.fillText(a, t + r / 2, n + 8), e.textAlign = "left";
	}
	function gt({ w: t, d: n, px: r, centre: i, draw: a }) {
		let o = T(r[0], r[1], (e, t, n) => {
			l(e, 0, 0, t, n, "#2c333f", "#232934");
			for (let r of [14, t - 14]) for (let t of [14, n - 14]) e.fillStyle = "#1a1f28", e.beginPath(), e.arc(r, t, 8, 0, Math.PI * 2), e.fill(), e.fillStyle = "#4a5363", e.beginPath(), e.arc(r, t, 6, 0, Math.PI * 2), e.fill();
			a(e, t, n);
		}, { detail: 2 }), s = new e.Mesh(new e.PlaneGeometry(t, n), new e.MeshStandardMaterial({
			map: o,
			roughness: .75,
			metalness: .25
		}));
		return s.rotation.x = -Math.PI / 2, s.position.copy(i), D.add(s), (a, o, s = 0) => new e.Vector3(i.x + (a / r[0] - .5) * t, i.y + s, i.z + (o / r[1] - .5) * n);
	}
	let _t = (t, [n, r, i, a]) => {
		j(.05, .012, .05, t.x, t.y + .006, t.z, O);
		let o = new e.MeshBasicMaterial({
			map: ot(n, r),
			color: $e[i],
			toneMapped: !1
		}), s = new e.Mesh(new e.PlaneGeometry(.042, .042), o);
		s.rotation.x = -Math.PI / 2, s.position.set(t.x, t.y + .0125, t.z), D.add(s), st.push({
			material: o,
			colour: new e.Color($e[i]),
			mode: a,
			phase: Ce(`${n}${t.x}`) % 100 / 16
		});
	}, vt = (t, n) => {
		let r = new e.Mesh(ct, Le);
		r.position.set(t.x, t.y + .006, t.z);
		let i = new e.Mesh(lt, k);
		i.position.set(t.x, t.y + .012, t.z), i.rotation.x = Math.PI + n;
		let a = new e.Mesh(ut, k);
		a.position.y = -.03, i.add(a), D.add(r, i);
	}, yt = (t, n, r = 1) => {
		let i = new e.Group();
		i.position.set(t.x, t.y + .009 * r, t.z), i.scale.setScalar(r), i.rotation.y = n, i.add(new e.Mesh(dt, Le));
		let a = new e.Mesh(new e.BoxGeometry(.004, .003, .018), ze);
		a.position.set(0, .009, -.009), i.add(a), D.add(i);
	}, bt = (e, t, n, r, i, a, o, s = []) => {
		e.strokeStyle = "#aab3c2", e.lineWidth = 2;
		for (let s = 0; s <= o; s++) {
			let c = i + s / o * (a - i);
			e.beginPath(), e.moveTo(t + Math.cos(c) * r, n + Math.sin(c) * r), e.lineTo(t + Math.cos(c) * (r + 7), n + Math.sin(c) * (r + 7)), e.stroke();
		}
		e.font = `bold 13px ${S}`, e.fillStyle = P, e.textAlign = "center", s.forEach((o, c) => {
			let l = i + c / (s.length - 1) * (a - i);
			e.fillText(o, t + Math.cos(l) * (r + 26), n + Math.sin(l) * (r + 26) + 5);
		}), e.textAlign = "left";
	}, I = {
		w: .72,
		d: .4,
		px: [1040, 580],
		top: .5,
		z: -.68
	};
	j(I.w + .02, I.top, I.d + .02, 0, I.top / 2, I.z, Fe);
	for (let e of [-1, 1]) j(.012, .012, I.d + .02, e * (I.w / 2 + .01), I.top, I.z, k);
	j(I.w + .02, .012, .012, 0, I.top, I.z + I.d / 2 + .01, k), j(I.w, .01, .006, 0, .03, I.z + I.d / 2 + .011, A);
	let L = {
		x: [470, 590],
		from: 120,
		to: 450
	}, xt = gt({
		...I,
		centre: new e.Vector3(0, I.top + .001, I.z),
		draw: (e, t, n) => {
			F(e, 30, 40, 300, 500, "MODE"), bt(e, 180, 210, 78, Math.PI * .8, Math.PI * 2.2, 8, [
				"SAFE",
				"AUTO",
				"MAN"
			]), e.font = `bold 15px ${S}`, e.fillStyle = P, e.textAlign = "center", e.fillText("PARK", 120, 500), e.fillText("BRAKE", 240, 500), e.font = `12px ${S}`, e.fillStyle = "#aab3c2", e.fillText("ON", 120, 400), e.fillText("ON", 240, 400), F(e, 360, 40, 340, 500, "THRUST");
			for (let [t, n] of L.x.entries()) {
				e.fillStyle = "#0d1016", e.fillRect(n - 14, L.from, 28, L.to - L.from), e.strokeStyle = "#596274", e.lineWidth = 2, e.strokeRect(n - 14, L.from, 28, L.to - L.from);
				for (let t = 0; t <= 6; t++) {
					let r = L.from + 12 + t * (L.to - L.from - 24) / 6;
					e.beginPath(), e.moveTo(n + 20, r), e.lineTo(n + (t % 3 ? 28 : 36), r), e.stroke();
				}
				e.font = `bold 18px ${S}`, e.fillStyle = P, e.textAlign = "center", e.fillText(String(t + 1), n, L.to + 40);
			}
			e.font = `bold 14px ${S}`, e.fillStyle = "#aab3c2", e.textAlign = "left", e.fillText("MAX", 380, L.from + 14), e.fillText("IDLE", 380, L.to - 4), F(e, 730, 40, 280, 250, "SYSTEMS"), F(e, 730, 320, 280, 220, null), s(e, 752, 435, 38), e.font = `bold 30px ${S}`, e.fillStyle = P, e.fillText("ORBIT", 798, 446), e.font = `13px ${S}`, e.fillStyle = "#aab3c2", e.textAlign = "center", e.fillText("SCROLL", 960, 520), e.textAlign = "left";
		}
	});
	yt(xt(180, 210), .7, 2), vt(xt(120, 450), .45), vt(xt(240, 450), -.45);
	for (let [t, n] of L.x.entries()) {
		let r = new e.Group();
		r.position.copy(xt(n, t ? 300 : 250)), r.rotation.x = .3;
		let i = new e.Mesh(new e.BoxGeometry(.012, .11, .016), k);
		i.position.y = .055;
		let a = new e.Mesh(new e.CylinderGeometry(.016, .016, .075, 12), mt);
		a.rotation.z = Math.PI / 2, a.position.y = .115;
		let o = new e.Mesh(new e.CylinderGeometry(.0165, .0165, .008, 12), A);
		o.rotation.z = Math.PI / 2, o.position.set((t ? 1 : -1) * .04, .115, 0), r.add(i, a, o), D.add(r);
	}
	[
		[
			"DOCK",
			"",
			"green",
			"steady"
		],
		[
			"HOLD",
			"",
			"amber",
			"off"
		],
		[
			"LNCH",
			"ARM",
			"blue",
			"blink"
		]
	].forEach((e, t) => _t(xt(785 + t * 85, 170), e));
	let St = new e.Mesh(new e.CylinderGeometry(.028, .028, .02, 18), mt);
	St.rotation.z = Math.PI / 2, St.position.copy(xt(960, 440, .012)), D.add(St);
	let Ct = {
		w: .21,
		d: .56,
		px: [300, 800],
		top: .65,
		z: -.17
	};
	for (let e of [-1, 1]) j(.22, .62, .8, e * .5, .31, -.05, Ne), j(.23, .03, .81, e * .5, .635, -.05, Fe), j(.2, .05, .22, e * .5, .675, .22, pt), j(.19, .01, .21, e * .5, .702, .22, pt), j(.006, .008, .8, e * .389, .03, -.05, A);
	let wt = gt({
		...Ct,
		centre: new e.Vector3(-.5, Ct.top + .001, Ct.z),
		draw: (e, t) => {
			F(e, 22, 36, t - 44, 200, "STATUS"), F(e, 22, 270, t - 44, 330, "ENTRY"), F(e, 22, 636, t - 44, 140, "LIGHTS"), e.font = `bold 14px ${S}`, e.fillStyle = P, e.textAlign = "center", e.fillText("NAV", 100, 752), e.fillText("STROBE", 200, 752), e.fillStyle = "#aab3c2", e.font = `12px ${S}`, e.fillText("ON", 100, 666), e.fillText("ON", 200, 666), e.textAlign = "left";
		}
	}), Tt = Object.assign(document.createElement("canvas"), {
		width: 256,
		height: 192
	}), Et = {
		canvas: Tt,
		ctx: Tt.getContext("2d"),
		texture: new e.CanvasTexture(Tt)
	};
	Et.texture.colorSpace = e.SRGBColorSpace;
	let Dt = wt(150, 140, .012);
	j(.16, .012, .125, Dt.x, Dt.y - .006, Dt.z, O);
	let Ot = new e.Mesh(new e.PlaneGeometry(.145, .108), new e.MeshBasicMaterial({
		map: Et.texture,
		toneMapped: !1
	}));
	Ot.rotation.x = -Math.PI / 2, Ot.position.copy(Dt).setY(Dt.y + 5e-4), D.add(Ot), [
		"1",
		"2",
		"3",
		"4",
		"5",
		"6",
		"7",
		"8",
		"9",
		"CLR",
		"0",
		"ENT"
	].forEach((t, n) => {
		let r = wt(80 + n % 3 * 70, 320 + Math.floor(n / 3) * 72);
		j(.042, .012, .042, r.x, r.y + .006, r.z, O);
		let i = new e.Mesh(new e.PlaneGeometry(.038, .038), new e.MeshStandardMaterial({
			map: ht(t),
			roughness: .6
		}));
		i.rotation.x = -Math.PI / 2, i.position.set(r.x, r.y + .0125, r.z), D.add(i);
	}), vt(wt(100, 705), .45), vt(wt(200, 705), -.45);
	let kt = gt({
		...Ct,
		centre: new e.Vector3(.5, Ct.top + .001, Ct.z),
		draw: (e, t) => {
			F(e, 22, 36, t - 44, 330, "STICK"), e.strokeStyle = "#596274", e.lineWidth = 2, e.beginPath(), e.arc(150, 220, 70, 0, Math.PI * 2), e.stroke(), e.beginPath(), e.moveTo(150, 140), e.lineTo(150, 300), e.moveTo(70, 220), e.lineTo(230, 220), e.stroke(), F(e, 22, 400, t - 44, 200, "TRIM"), e.fillStyle = "#0d1016", e.fillRect(120, 440, 60, 130), e.font = `bold 13px ${S}`, e.fillStyle = "#aab3c2", e.textAlign = "center", e.fillText("NOSE DN", 150, 434), e.fillText("NOSE UP", 150, 590), F(e, 22, 636, t - 44, 140, "AUTO"), e.textAlign = "left";
		}
	}), At = kt(150, 220), jt = new e.Mesh(new e.CylinderGeometry(.03, .045, .03, 14), mt);
	jt.position.copy(At).setY(At.y + .015);
	let Mt = new e.Group();
	Mt.position.copy(At).setY(At.y + .03), Mt.rotation.x = .12;
	let Nt = new e.Mesh(new e.CylinderGeometry(.017, .02, .12, 12), mt);
	Nt.position.y = .06;
	let Pt = new e.Mesh(new e.SphereGeometry(.021, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), mt);
	Pt.position.y = .12;
	let Ft = new e.Mesh(new e.CylinderGeometry(.007, .007, .006, 10), new e.MeshStandardMaterial({
		color: 13120811,
		roughness: .4
	}));
	Ft.position.set(.004, .14, 0);
	let It = new e.Mesh(new e.BoxGeometry(.012, .025, .01), Le);
	It.position.set(0, .09, -.02), Mt.add(Nt, Pt, Ft, It), D.add(jt, Mt);
	let Lt = kt(150, 505, .012), Rt = new e.Mesh(new e.CylinderGeometry(.05, .05, .026, 24), mt);
	Rt.rotation.z = Math.PI / 2, Rt.position.copy(Lt).setY(Lt.y - .03);
	let zt = new e.Mesh(new e.BoxGeometry(.027, .004, .006), ze);
	zt.position.set(0, .05, 0), Rt.add(zt), D.add(Rt), [[
		"AP",
		"ON",
		"green",
		"steady"
	], [
		"A/THR",
		"",
		"blue",
		"steady"
	]].forEach((e, t) => _t(kt(100 + t * 100, 710), e));
	for (let t of [-1, 1]) for (let n of [0, .05]) {
		let r = new e.CatmullRomCurve3([
			new e.Vector3(t * (.5 + n), 2.4000000000000004, .3),
			new e.Vector3(t * (1.2 + n), 2.3800000000000003, .9),
			new e.Vector3(t * (1.55 - n), 2.1500000000000004, 1.38),
			new e.Vector3(t * (1.55 - n), .05, 1.38)
		]);
		D.add(new e.Mesh(new e.TubeGeometry(r, 24, .018, 5), Re));
	}
	let Bt = (t) => {
		let n = new e.Sprite(new e.SpriteMaterial({
			map: c,
			color: t,
			transparent: !0,
			opacity: 0,
			depthWrite: !1,
			blending: e.AdditiveBlending
		}));
		return n.scale.set(1.2, .7, 1), n;
	}, Vt = 1;
	function Ht({ canvas: e, ctx: t, texture: n }, r, i) {
		e.width !== r * Vt && (e.width = r * Vt, e.height = i * Vt, n.dispose()), t.setTransform(Vt, 0, 0, Vt, 0, 0);
	}
	let Ut = ([t, n]) => {
		let r = Object.assign(document.createElement("canvas"), {
			width: t,
			height: n
		}), i = new e.CanvasTexture(r);
		return i.colorSpace = e.SRGBColorSpace, i.anisotropy = 4, {
			canvas: r,
			ctx: r.getContext("2d"),
			texture: i
		};
	}, R = Math.asin(_.w / 2 / g.r), Wt = Math.tan(-g.tilt) * g.h, Gt = {
		h: .07,
		ppm: 900
	}, Kt = Math.tan(-g.tilt) * Gt.h, z = (e, t = 0) => De(e, g.r - Wt / 2 - t, g.y - g.h / 2), B = (e, t = 0) => De(e, g.r + Wt / 2 - t, g.y + g.h / 2), V = (e, t = 0) => De(e, g.r - Wt / 2 - Kt - t, g.y - g.h / 2 - Gt.h), H = (e) => R + e * g.facet, qt = [
		-H(3),
		-H(2),
		-H(1),
		-R,
		R,
		H(1),
		H(2),
		H(3)
	];
	function Jt(t, n, r = 0, i = z, a = B, o = [0, 1], s = [0, 1]) {
		let c = new e.PlaneGeometry(1, 1, 16, 8), l = c.attributes.position, u = new e.Vector3(), d = new e.Vector3();
		for (let c = 0; c < l.count; c++) {
			let f = e.MathUtils.lerp(...o, l.getX(c) + .5), ee = e.MathUtils.lerp(...s, l.getY(c) + .5);
			u.lerpVectors(i(t, r), i(n, r), f), d.lerpVectors(a(t, r), a(n, r), f), l.setXYZ(c, ...u.lerp(d, ee).toArray());
		}
		return c.computeBoundingSphere(), c;
	}
	function Yt(t, n, r, i) {
		let a = new e.Group(), o = new e.Vector3().lerpVectors(V(t), V(n), r), s = new e.Vector3().lerpVectors(z(t), z(n), r);
		a.position.copy(o.lerp(s, i));
		let c = z(n).sub(z(t)).normalize(), l = z((t + n) / 2).sub(V((t + n) / 2)).normalize();
		return a.quaternion.setFromRotationMatrix(new e.Matrix4().makeBasis(c, l, new e.Vector3().crossVectors(c, l))), D.add(a), a;
	}
	let Xt = (e, t = "#e6eaf0", n = "#2a303b") => T(128, 72, (r, i, a) => {
		r.fillStyle = n, r.fillRect(0, 0, i, a), r.strokeStyle = "#151a22", r.lineWidth = 4, r.strokeRect(2, 2, i - 4, a - 4), r.fillStyle = t, r.textAlign = "center", r.font = `bold ${e.length > 3 ? 26 : 32}px ${S}`, r.fillText(e, i / 2, a / 2 + 11);
	}, { detail: 2 }), Zt = [];
	function Qt(t, n, r, i) {
		let a = new e.Mesh(new e.BoxGeometry(.046, .03, .01), O);
		a.position.set(n, 0, .005);
		let o = new e.Mesh(new e.PlaneGeometry(.04, .024), new e.MeshStandardMaterial({
			map: Xt(r),
			roughness: .6
		}));
		return o.position.set(n, 0, .0105), o.userData.action = {
			type: "key",
			...i
		}, Zt.push(o), t.add(a, o), o;
	}
	function $t(t, n, r, i) {
		let a = new e.Mesh(new e.BoxGeometry(.05, .032, .008), O);
		a.position.set(n, 0, .004);
		let o = new e.MeshBasicMaterial({
			map: r,
			color: i,
			toneMapped: !1
		}), s = new e.Mesh(new e.PlaneGeometry(.044, .026), o);
		return s.position.set(n, 0, .0085), t.add(a, s), o;
	}
	function en(t, n, r) {
		let i = 2 * g.r * Math.sin((n - t) / 2), a = T(Math.round(i * Gt.ppm), Math.round(Gt.h * Gt.ppm), (e, t, n) => {
			l(e, 0, 0, t, n, "#2c333f", "#232934"), e.fillStyle = "#4a5363", e.fillRect(0, 0, t, 2);
			for (let r of [14, t - 14]) e.fillStyle = "#1a1f28", e.beginPath(), e.arc(r, n / 2, 7, 0, Math.PI * 2), e.fill(), e.fillStyle = "#4a5363", e.beginPath(), e.arc(r, n / 2, 5, 0, Math.PI * 2), e.fill();
			e.font = `bold 20px ${S}`, e.fillStyle = P, e.fillText(r, 32, n / 2 + 7), e.strokeStyle = "#5b6576", e.lineWidth = 2;
			let i = 32 + e.measureText(r).width + 12;
			e.beginPath(), e.moveTo(i, n / 2), e.lineTo(i + 24, n / 2), e.stroke();
		}, { detail: 3 });
		return D.add(new e.Mesh(Jt(t, n, 0, V, z), new e.MeshStandardMaterial({
			map: a,
			roughness: .75,
			metalness: .25,
			side: e.DoubleSide
		}))), i;
	}
	function tn(t, n, { map: r = null, tex: i } = {}) {
		let a = r ? {
			canvas: null,
			ctx: null,
			texture: r
		} : Ut(i), o = new e.Mesh(Jt(t, n), new e.MeshBasicMaterial({
			map: a.texture,
			toneMapped: !!r,
			side: e.DoubleSide
		}));
		D.add(o);
		let s = Bt(7979007);
		return s.position.copy(V((t + n) / 2, .12)).setY(g.y - g.h / 2 - Gt.h - .03), D.add(s), {
			glass: o,
			...a,
			spill: s
		};
	}
	let nn = O.clone();
	nn.side = e.DoubleSide;
	let rn = [], an = (e, t, n, r) => rn.push(...e.toArray(), ...t.toArray(), ...n.toArray(), ...e.toArray(), ...n.toArray(), ...r.toArray()), on = (e) => De(e, g.r + Wt / 2 - .13, g.y + g.h / 2 + .03), sn = (e) => De(e, g.r - Wt / 2 - Kt - .1, g.y - g.h / 2 - Gt.h - .012), cn = (e) => B(e, -.05), ln = (e) => V(e, -.05);
	for (let t = 0; t < qt.length - 1; t++) {
		let n = qt[t], r = qt[t + 1];
		an(B(n), B(r), on(r), on(n)), an(V(n), V(r), sn(r), sn(n)), an(ln(n), ln(r), cn(r), cn(n)), an(B(n), B(r), cn(r), cn(n)), an(V(n), V(r), ln(r), ln(n)), M(on(n), on(r), .022), M(sn(n), sn(r), .022), M(sn(n).add(new e.Vector3(0, -.016, 0)), sn(r).add(new e.Vector3(0, -.016, 0)), .008, A), M(z(n, .002), z(r, .002), .006, O);
	}
	for (let e of [qt[0], qt.at(-1)]) an(sn(e), V(e), B(e), on(e));
	let un = new e.BufferGeometry();
	un.setAttribute("position", new e.Float32BufferAttribute(rn, 3)), un.computeVertexNormals(), D.add(new e.Mesh(un, nn));
	for (let e of qt.slice(1, -1)) M(V(e, .004), B(e, .004), .01, O);
	let dn = (e) => e < 0 ? [-H(-e), -H(-e - 1)] : [H(e - 1), H(e)], fn = {
		working: "RUN",
		waiting: "ASK",
		done: "DONE",
		failed: "FAIL"
	}, pn = Object.fromEntries([...Object.keys(b), "idle"].map((e) => [e, Xt(fn[e] ?? "IDLE", "#ffffff", "#06080c")])), mn = [Xt("PIN"), Xt("PIN", "#10151f", x)], U = v.order.map((t, n) => {
		let [r, i] = dn(t), a = tn(r, i, { tex: v.tex });
		a.glass.userData.action = {
			type: "session",
			slot: n
		};
		let o = en(r, i, `MFD ${n + 1}`), s = Yt(r, i, .5, .5), [, , , , c] = [
			["TRK", "track"],
			["LOG", "log"],
			["ACK", "ack"],
			["ASN", "assign"],
			["PIN", "pin"]
		].map(([e, t], r) => Qt(s, -o / 2 + .21 + r * .052, e, {
			key: t,
			slot: n
		})), l = $t(s, o / 2 - .06, pn.idle, "#ffffff"), u = Ut([v.tex[0], me.h]), d = new e.Mesh(Jt(r, i, .003), new e.MeshBasicMaterial({
			map: u.texture,
			transparent: !0,
			toneMapped: !1,
			depthWrite: !1,
			side: e.DoubleSide
		}));
		d.visible = !1, D.add(d);
		let f = {
			...u,
			mesh: d,
			y: null,
			mode: null,
			moveTo(e) {
				f.y !== e && (f.y = e, d.geometry.dispose(), d.geometry = Jt(r, i, .003, z, B, [0, 1], [1 - (e + me.h) / v.tex[1], 1 - e / v.tex[1]]));
			}
		};
		return Object.assign(a, {
			live: f,
			slot: n,
			group: [],
			session: null,
			chosen: null,
			pinKey: c,
			key: "",
			content: "",
			log: [],
			full: !1,
			nextLine: 2 + n * .7,
			lampMaterial: l,
			phase: n * .9
		});
	}), hn = [640, 358], gn = new e.WebGLRenderTarget(...hn, {
		samples: 2,
		colorSpace: e.SRGBColorSpace
	}), _n = tn(-R, R, { map: gn.texture });
	_n.glass.userData.action = { type: "planet" };
	let vn = Ut(_.tex), yn = new e.Mesh(Jt(-R, R, .003), new e.MeshBasicMaterial({
		map: vn.texture,
		transparent: !0,
		toneMapped: !1,
		depthWrite: !1,
		side: e.DoubleSide
	})), bn = T(y.ring, y.ring, (e, t) => {
		e.strokeStyle = y.colour, e.lineWidth = 2;
		for (let n = 0; n < 24; n++) {
			let r = n / 24 * Math.PI * 2, i = n % 6 == 0 ? 112 : 122;
			e.beginPath(), e.moveTo(t / 2 + Math.cos(r) * i, t / 2 + Math.sin(r) * i), e.lineTo(t / 2 + Math.cos(r) * 130, t / 2 + Math.sin(r) * 130), e.stroke();
		}
	}, { detail: 2 });
	bn.center.set(.5, .5);
	let xn = (e) => [e - y.ring / 2, e + y.ring / 2].map((e) => e / _.tex[0]), Sn = [y.y + y.ring / 2, y.y - y.ring / 2].map((e) => 1 - e / _.tex[1]), Cn = Object.fromEntries([["planet", y.x], ["both", _.tex[0] * he / 2]].map(([e, t]) => [e, Jt(-R, R, .0035, z, B, xn(t), Sn)])), wn = new e.Mesh(Cn.planet, new e.MeshBasicMaterial({
		map: bn,
		transparent: !0,
		toneMapped: !1,
		depthWrite: !1,
		side: e.DoubleSide
	}));
	wn.renderOrder = 1, D.add(yn, wn);
	{
		en(-R, R, "TRACK");
		let t = Yt(-R, R, .5, .5);
		Qt(t, -.07, "◀", {
			key: "step",
			direction: -1
		}), Qt(t, 0, "FLY", { key: "focus" }), Qt(t, .07, "▶", {
			key: "step",
			direction: 1
		}), Qt(t, .16, "BOARD", { key: "board" });
		let n = $t(t, .33, Xt("CAM", "#ffffff", "#06080c"), $e.green);
		st.push({
			material: n,
			colour: new e.Color($e.green),
			mode: "steady",
			phase: 0
		});
	}
	let Tn = new e.PerspectiveCamera(32, _.w / _.h, .01, 200), En = new e.Vector3(), W = {
		w: .72,
		h: .3,
		px: [1152, 480]
	}, Dn = new e.Group(), On = h(70), kn = {
		r: .99,
		y: .9
	};
	Dn.position.copy(De(0, kn.r - W.h / 2 * Math.sin(On), kn.y - W.h / 2 * Math.cos(On))), Dn.rotateX(-On);
	for (let e of [-.25, .25]) j(.05, .1, .05, e, .82, -.93, O);
	D.add(Dn);
	let An = (t, n, r = 0) => new e.Vector3((t / W.px[0] - .5) * W.w, (.5 - n / W.px[1]) * W.h, r), jn = new e.Mesh(new e.BoxGeometry(W.w + .02, W.h + .02, .03), O);
	jn.position.z = -.016;
	let Mn = new e.Mesh(new e.PlaneGeometry(W.w, W.h), new e.MeshStandardMaterial({
		roughness: .75,
		metalness: .25,
		map: T(...W.px, (e, t, n) => {
			l(e, 0, 0, t, n, "#2c333f", "#232934");
			for (let r of [16, t - 16]) for (let t of [16, n - 16]) e.fillStyle = "#1a1f28", e.beginPath(), e.arc(r, t, 9, 0, Math.PI * 2), e.fill(), e.fillStyle = "#4a5363", e.beginPath(), e.arc(r, t, 7, 0, Math.PI * 2), e.fill();
			s(e, 36, 53, 32), e.font = `bold 26px ${S}`, e.fillStyle = P, e.fillText("LAUNCH CONTROL", 76, 62), e.strokeStyle = P, e.lineWidth = 3, e.strokeRect(26, 86, 652, 340), e.strokeRect(706, 86, 160, 340), e.font = `bold 18px ${S}`, e.textAlign = "center", e.fillText("REPO", 786, 228), e.fillText("PROMPT", 786, 410);
			let r = 1e3;
			e.save(), e.beginPath(), e.rect(918, 166, 164, 164), e.rect(934, 182, 132, 132), e.clip("evenodd");
			for (let t = -200; t < 200; t += 22) e.fillStyle = t / 22 % 2 ? "#e8c547" : "#1a1f28", e.beginPath(), e.moveTo(r + t, 166), e.lineTo(r + t + 22, 166), e.lineTo(r + t - 142, 330), e.lineTo(r + t - 164, 330), e.fill();
			e.restore(), e.fillStyle = P, e.fillText("LAUNCH", r, 360), e.textAlign = "left";
		}, { detail: 2 })
	}));
	Dn.add(jn, Mn);
	let Nn = Ut(pe.tex), Pn = new e.Mesh(new e.PlaneGeometry(.4, .2), new e.MeshBasicMaterial({
		map: Nn.texture,
		toneMapped: !1
	}));
	Pn.position.copy(An(352, 256, .004)), Pn.userData.action = { type: "launch" };
	let Fn = Bt(7979007);
	Fn.position.copy(An(352, 470, .1)), Dn.add(Pn, Fn);
	let In = {
		glass: Pn,
		...Nn,
		spill: Fn
	}, Ln = {};
	for (let [t, n] of [["repo", 152], ["prompt", 336]]) {
		let r = new e.Group();
		r.position.copy(An(786, n, .009));
		let i = new e.Mesh(dt, Le);
		i.rotation.x = Math.PI / 2, i.scale.setScalar(1.3), i.userData.action = {
			type: "key",
			key: t
		};
		let a = new e.Mesh(new e.BoxGeometry(.004, .022, .003), ze);
		a.position.set(0, .011, .013), r.add(i, a), Zt.push(i), Dn.add(r), Ln[t] = r;
	}
	let Rn = new e.Mesh(new e.BoxGeometry(.075, .075, .016), O);
	Rn.position.copy(An(1e3, 248, .008));
	let zn = new e.MeshBasicMaterial({
		map: ot("LAUNCH", ""),
		color: x,
		toneMapped: !1
	}), Bn = new e.Mesh(new e.PlaneGeometry(.066, .066), zn);
	Bn.position.copy(An(1e3, 248, .0165)), Bn.userData.action = {
		type: "key",
		key: "launch"
	}, Zt.push(Bn), Dn.add(Rn, Bn);
	let G = {
		flash: 0,
		notice: null
	}, Vn = new e.PointLight(12900607, 1.6, .42, 1);
	Vn.position.set(0, 2.1 * ae, .3 * ae);
	let Hn = new e.PointLight(x, .18, .16, 1);
	Hn.position.set(0, .6 * ae, -.7 * ae), E.add(Vn, Hn);
	let Un = new e.Vector3();
	function Wn() {
		i.getWorldPosition(Un);
		let e = a.clone().sub(Un).normalize();
		E.position.copy(Un).addScaledVector(e, 1.6), E.lookAt(E.position.clone().multiplyScalar(2).sub(a)), E.rotateX(-ue), E.updateMatrixWorld(!0);
	}
	let K = {
		yaw: 0,
		pitch: le,
		yawTo: 0,
		pitchTo: le,
		zoom: 1,
		zoomTo: 1
	}, Gn = new e.Vector3(), Kn = new e.Vector3(), qn = new e.Vector3();
	function Jn(e) {
		let t = 1 - Math.exp(-e * 8);
		K.yaw += (K.yawTo - K.yaw) * t, K.pitch += (K.pitchTo - K.pitch) * t, K.zoom !== K.zoomTo && (K.zoom += (K.zoomTo - K.zoom) * t, Math.abs(K.zoomTo - K.zoom) < .002 && (K.zoom = K.zoomTo), n.fov = Qn(K.zoom), n.updateProjectionMatrix()), Gn.copy(oe).multiplyScalar(ae), E.localToWorld(Gn), Kn.set(Math.sin(K.yaw) * Math.cos(K.pitch), Math.sin(K.pitch), -Math.cos(K.yaw) * Math.cos(K.pitch)).add(oe).multiplyScalar(ae), E.localToWorld(Kn), qn.set(0, 1, 0).applyQuaternion(E.quaternion), n.position.copy(Gn), n.up.copy(qn), n.lookAt(Kn);
	}
	function Yn(t, n) {
		K.yawTo = e.MathUtils.clamp(K.yawTo + t, -1.35, 1.35), K.pitchTo = e.MathUtils.clamp(K.pitchTo + n, -.85, 1.4);
	}
	let Xn = (e, t) => Yn(-e * .004 / K.zoom, t * .003 / K.zoom), Zn = (e) => Math.tan(h(se / 2)) / e, Qn = (t) => e.MathUtils.radToDeg(2 * Math.atan(Zn(t)));
	function $n(t, r) {
		let i = Zn(K.zoomTo) / n.zoom;
		K.zoomTo = e.MathUtils.clamp(K.zoomTo * t, 1, ce);
		let a = Zn(K.zoomTo) / n.zoom;
		if (a === i || (rr = er, !r)) return;
		let o = (e) => Math.atan(e * i) - Math.atan(e * a);
		Yn(o(r.x * n.aspect) / Math.max(.3, Math.cos(K.pitchTo)), o(r.y));
	}
	let er = .15, tr = {
		zoom: [1, 3],
		always: [2, 3],
		standard: [1, 1]
	}, nr = tr.zoom, rr = 0;
	function ir(t, r) {
		if (rr > 0 && (rr -= t) > 0) return;
		let [i, a] = nr, o = r.domElement.height * n.zoom / (2 * Zn(K.zoomTo)) / g.r, s = K.zoomTo > 1.1 ? Math.ceil(o / (_.tex[0] / _.w) - .1) : 1;
		Vt = e.MathUtils.clamp(s, i, a);
	}
	function ar(e, t) {
		let { ctx: n, session: r, live: i } = e;
		i.mode = null;
		let [a, o] = v.tex;
		if (Ht(e, a, o), l(n, 0, 0, a, o, "#18212f", "#111824"), !r) n.fillStyle = C.faint, n.font = `24px ${S}`, s(n, 40, o / 2 - 8, 30, { tone: C.faint }), n.fillText("standing by", 80, o / 2);
		else if (!e.full && e.group.length > 1) lr(n, e, a, o);
		else if (e.full) {
			let { lines: t, page: i } = e.full, o = Math.max(1, Math.ceil(t.length / ye));
			n.fillStyle = b[r.state].colour, n.fillRect(0, 0, a, 10), n.font = `bold 19px ${S}`, n.fillText(`LOG ${i + 1}/${o}`, 28, 44), n.fillStyle = C.dim, n.font = `17px ${S}`, n.fillText(w(n, `${r.title} · ${r.branch ?? r.repo}`, a - 200), 150, 44), n.strokeStyle = C.rule, n.beginPath(), n.moveTo(28, 58), n.lineTo(a - 28, 58), n.stroke(), n.font = `18px ${S}`;
			let s = 92, c = t.length - i * ye, l = t.length ? t.slice(Math.max(0, c - ye), c) : [{
				kind: "result",
				text: "No transcript lines (Transcript detail is off)."
			}];
			for (let e of l) fr(n, e, s, a), s += 28;
		} else {
			let t = b[r.state];
			r.state === "waiting" ? (i.mode = "waiting", i.moveTo(0)) : or(n, t, a), n.font = `bold 24px ${S}`, s(n, 26, 45, 30), n.fillStyle = C.text, n.fillText(w(n, r.title, a - 330), 62, 54), n.font = `17px ${S}`, n.fillStyle = C.dim, n.fillText(w(n, Te(r), a - 56), 28, 86), n.strokeStyle = C.rule, n.beginPath(), n.moveTo(28, 102), n.lineTo(a - 28, 102), n.stroke();
			let c = r.state === "working" ? 2 : 0, l = Math.floor((o - 132) / 28) - c, u = 138;
			n.font = `18px ${S}`;
			for (let t of e.log.slice(-l)) fr(n, t, u, a), u += 28;
			r.state === "working" && (i.mode = "working", i.moveTo(u + 8 - 40));
		}
		r?.taskId && r.taskId === J && (e.full || e.group.length === 1) && (n.strokeStyle = x, n.lineWidth = 14, n.strokeRect(7, 7, a - 14, o - 14)), Y && (n.fillStyle = x, n.fillRect(0, o - 52, a, 52), n.fillStyle = "#10151f", n.font = `bold 22px ${S}`, n.fillText(r?.id === Y && e.group.length === 1 ? "Keep it here" : "Show it here", 28, o - 18)), dr(n, a, o), e.texture.needsUpdate = !0, i.mesh.visible = !!i.mode, i.mode && sr(e, t);
	}
	function or(e, t, n) {
		e.fillStyle = t.colour, e.fillRect(0, 0, n, 10), e.beginPath(), e.arc(n - 36, 46, 10, 0, Math.PI * 2), e.fill(), e.font = `bold 19px ${S}`, e.textAlign = "right", e.fillText(t.label, n - 56, 53), e.textAlign = "left";
	}
	function sr({ live: e, session: t }, n) {
		let { ctx: r } = e, [i, a] = v.tex;
		if (Ht(e, i, me.h), r.clearRect(0, 0, i, me.h), e.mode === "waiting") or(r, b.waiting, i), t.taskId && t.taskId === J && r.clearRect(0, 0, i, 14);
		else {
			let e = xe[(Ce(t.id) + Math.floor(n / 6)) % xe.length];
			r.font = `18px ${S}`, s(r, 26, 34, 24, { lit: Math.floor(n * 8) % o }), r.fillStyle = x, r.fillText(`${e}…`, 58, 40), r.fillStyle = C.faint, r.fillText(`(${Math.floor(n % 60 + 4)}s · esc to interrupt)`, 58 + r.measureText(`${e}… `).width, 40);
		}
		r.globalCompositeOperation = "source-atop", r.translate(0, -e.y), dr(r, i, a), r.translate(0, e.y), r.globalCompositeOperation = "source-over", e.texture.needsUpdate = !0;
	}
	let cr = (e) => (v.tex[1] - 10) / e;
	function lr(e, t, n, r) {
		e.fillStyle = b.done.colour, e.fillRect(0, 0, n, 10);
		let i = cr(t.group.length);
		t.group.forEach((r, a) => {
			let o = 10 + a * i, s = o + i / 2;
			r.id === t.session.id && (e.fillStyle = "#283650", e.fillRect(0, o, n, i)), a && (e.fillStyle = C.rule, e.fillRect(0, o, n, 2)), e.fillStyle = b.done.colour, e.beginPath(), e.arc(38, s - 33, 8, 0, Math.PI * 2), e.fill(), e.font = `18px ${S}`, e.fillText(w(e, r.last ?? "", n - 90), 62, s + 38), e.fillStyle = C.dim, e.fillText(w(e, Te(r), n - 90), 62, s + 6), e.font = `bold 22px ${S}`, e.fillStyle = C.text, e.fillText(w(e, r.title, n - 90), 62, s - 25), r.taskId && r.taskId === J && (e.fillStyle = x, e.fillRect(0, o, 10, i));
		});
	}
	let ur = /* @__PURE__ */ new Map();
	function dr(e, t, n) {
		let r = `${t}x${n}`;
		if (!ur.has(r)) {
			let e = Object.assign(document.createElement("canvas"), {
				width: t,
				height: n
			}), i = e.getContext("2d");
			i.fillStyle = "rgba(0,0,0,0.07)";
			for (let e = 0; e < n; e += 3) i.fillRect(0, e, t, 1);
			u(i, {
				x: t / 2,
				y: n / 2,
				from: n * .45,
				to: n,
				stops: [[0, "rgba(0,0,0,0)"], [1, "rgba(0,0,0,0.28)"]],
				w: t,
				h: n
			}), ur.set(r, e);
		}
		e.drawImage(ur.get(r), 0, 0);
	}
	function fr(e, t, n, r) {
		let i = r - 70;
		if (t.kind === "prompt") e.fillStyle = C.prompt, e.fillRect(22, n - 20, r - 44, 28), e.fillStyle = C.dim, e.fillText(w(e, `> ${t.text}`, i), 32, n);
		else if (t.kind === "tool" || t.kind === "sub") {
			e.fillStyle = C.text, e.fillText("⏺", 28, n);
			let r = t.text.indexOf("("), a = r > 0 ? t.text.slice(0, r) : t.text;
			e.font = `bold 18px ${S}`, e.fillText(a, 54, n);
			let o = e.measureText(a).width;
			e.font = `18px ${S}`, e.fillStyle = C.dim, r > 0 && e.fillText(w(e, t.text.slice(r), i - o - 30), 54 + o, n);
		} else t.kind === "result" ? (e.fillStyle = C.faint, e.fillText(w(e, `  ⎿  ${t.text}`, i), 28, n)) : t.kind === "ask" ? (e.fillStyle = b.waiting.colour, e.fillText(w(e, t.text, i), 28, n)) : t.kind === "choice" ? (e.fillStyle = C.text, e.fillText(w(e, t.text, i), 28, n)) : t.kind === "done" ? (e.fillStyle = b.done.colour, e.fillText("⏺", 28, n), e.fillText(w(e, t.text, i - 30), 54, n)) : t.kind === "error" && (e.fillStyle = b.failed.colour, e.fillText(w(e, `  ⎿  ${t.text}`, i), 28, n));
	}
	async function pr(e) {
		let t = e.session?.id;
		if (t) {
			if (e.full) (e.full.page + 1) * ye < e.full.lines.length ? e.full.page += 1 : e.full = !1;
			else {
				let n = await Ae?.(t) ?? e.log;
				e.session?.id === t && (e.full = {
					lines: n,
					page: 0
				});
			}
		}
	}
	let q = [], mr = () => null, J = null, hr = "auto", gr = !0, _r = null, Y = null, vr = 0, X = U.map(() => null), yr = () => _r ?? ne(hr, q.length, ve), Z = () => d(), br = () => Z().find((e) => e.id === J) ?? null;
	function xr() {
		let e = Z().map((e) => e.id);
		if (e.includes(J)) return;
		let t = q.find((t) => t.state === "waiting" && e.includes(t.taskId)), n = q.find((t) => e.includes(t.taskId));
		J = t?.taskId ?? n?.taskId ?? e[0] ?? null;
	}
	function Sr(e) {
		let t = Z();
		t.length && (J = t[(t.findIndex((e) => e.id === J) + e + t.length) % t.length].id);
	}
	function Cr() {
		let { ctx: e } = vn, [t, n] = _.tex, r = yr();
		Ht(vn, t, n), e.clearRect(0, 0, t, n), r !== "board" && wr(e, r === "both" ? Math.round(t * he) : t, n), r !== "planet" && Dr(e, Tr(r), t, n), e.fillStyle = "rgba(0,0,0,0.06)";
		for (let r = 0; r < n; r += 3) e.fillRect(0, r, t, 1);
		vn.texture.needsUpdate = !0;
	}
	function wr(e, t, n) {
		let r = t < _.tex[0], i = Z(), a = br();
		e.fillStyle = "rgba(10,15,24,0.72)", e.fillRect(0, 0, t, 70), e.font = `bold ${r ? 20 : 26}px ${S}`, s(e, r ? 12 : 24, r ? 38 : 36, r ? 26 : 32);
		let o = r ? 42 : 62;
		r || (e.fillStyle = C.faint, e.fillText("TRACKING", o, 45), o += e.measureText("TRACKING  ").width), e.fillStyle = C.text, e.fillText(w(e, a?.title ?? "No planets in the system", t - o - (r ? 84 : 120)), o, 45), e.textAlign = "right", e.fillStyle = C.faint, a && e.fillText(`${i.findIndex((e) => e.id === a.id) + 1}/${i.length}`, t - (r ? 14 : 26), 45), e.textAlign = "left", e.strokeStyle = y.colour, e.lineWidth = 3;
		let c = t / 2, l = y.y;
		for (let [t, n] of [
			[-1, -1],
			[1, -1],
			[-1, 1],
			[1, 1]
		]) e.beginPath(), e.moveTo(c + t * 150, l + n * 110), e.lineTo(c + t * 150, l + n * 150), e.lineTo(c + t * 110, l + n * 150), e.stroke();
		if (i.length > 1 && !r) for (let [n, r] of [[60, "◀"], [t - 60, "▶"]]) e.fillStyle = "rgba(10,15,24,0.6)", e.beginPath(), e.arc(n, l, 38, 0, Math.PI * 2), e.fill(), e.fillStyle = C.text, e.font = `30px ${S}`, e.textAlign = "center", e.fillText(r, n, l + 11), e.textAlign = "left";
		e.fillStyle = "rgba(10,15,24,0.72)", e.fillRect(0, n - 62, t, 62), e.font = `${r ? 17 : 21}px ${S}`;
		let u = a ? q.filter((e) => e.taskId === a.id) : [], d = r ? 16 : 26;
		u.length || (e.fillStyle = C.faint, e.fillText(a ? r ? "No agents here" : "No agents here · launch one below" : "", d, n - 24));
		for (let t of Object.keys(b)) {
			let i = u.filter((e) => e.state === t).length;
			if (!i) continue;
			e.fillStyle = b[t].colour, r || (e.beginPath(), e.arc(d + 8, n - 31, 8, 0, Math.PI * 2), e.fill(), d += 24);
			let a = `${i} ${r ? fn[t] : b[t].label.toLowerCase()}`;
			e.fillText(a, d, n - 24), d += e.measureText(a).width + (r ? 18 : 30);
		}
		a && !r && (e.textAlign = "right", e.fillStyle = C.faint, e.fillText("click to fly there", t - 44, n - 24), e.textAlign = "left");
	}
	function Tr(e) {
		let [t, n] = _.tex, r = e === "both" ? Math.round(t * he) : 0;
		return {
			left: r,
			...ie({
				x: r + ge.margin,
				width: t - r - ge.margin * 2,
				top: ge.top,
				height: n - ge.top - ge.footer,
				count: q.length,
				page: vr,
				wide: e === "board"
			})
		};
	}
	let Er = (e) => U.findIndex((t) => t.group.some((t) => t.id === e));
	function Dr(e, t, n, r) {
		let { left: i } = t, a = i > 0;
		l(e, i, 0, n - i, r, "#18212f", "#111824"), a && (e.fillStyle = C.rule, e.fillRect(i, 0, 2, r)), e.font = `bold ${a ? 21 : 26}px ${S}`, e.fillStyle = C.text, e.fillText(`${q.length} ${q.length === 1 ? "SESSION" : "SESSIONS"}`, i + 26, 45), e.font = `${a ? 16 : 20}px ${S}`, e.textAlign = "right";
		let o = n - 26;
		for (let t of [
			"done",
			"working",
			"failed",
			"waiting"
		]) {
			let n = q.filter((e) => e.state === t).length;
			if (!n) continue;
			let r = `${n} ${t}`;
			e.fillStyle = b[t].colour, e.fillText(r, o, 44), o -= e.measureText(r).width + 18;
		}
		e.textAlign = "left", e.fillStyle = C.rule, e.fillRect(i + 26, 62, n - i - 52, 1);
		let s = Math.min(23, Math.round(t.row * .6)), c = !a && t.columns === 1;
		q.slice(t.first, t.first + t.per).forEach((n, r) => {
			let { x: i, y: a } = t.place(r), o = a + t.row / 2 + s * .36, l = i + t.columnWidth - (t.columns > 1 ? 24 : 10), u = Er(n.id);
			n.id === Y && (e.fillStyle = "rgba(217,119,87,0.32)", e.fillRect(i, a + 1, t.columnWidth, t.row - 2)), e.font = `bold ${s - 4}px ${S}`, e.fillStyle = b[n.state].colour, e.fillText(fn[n.state], i + 10, o), e.textAlign = "right", u >= 0 && (e.fillStyle = X[u] === n.id ? x : C.faint, e.fillText(`MFD ${u + 1}`, l, o)), e.font = `${s - 3}px ${S}`, e.fillStyle = C.dim, c && e.fillText(Ee(n.started), l - 90, o), e.textAlign = "left";
			let d = i + 70, f = i + t.columnWidth * .54;
			c && e.fillText(w(e, `${n.taskLabel ?? mr(n.taskId) ?? "No task"} · ${n.repo}`, l - 170 - f), f, o), e.font = `${n.state === "waiting" ? "bold " : ""}${s}px ${S}`, e.fillStyle = C.text, e.fillText(w(e, n.title, (c ? f - 20 : l - 76) - d), d, o);
		}), e.font = `18px ${S}`, e.textAlign = "right", e.fillStyle = C.text;
		let u = t.pages > 1 ? `${t.page + 1}/${t.pages} ▶` : "";
		e.fillText(u, n - 26, r - 16), e.textAlign = "left";
		let d = q.find((e) => e.id === Y);
		e.fillStyle = d ? x : C.faint;
		let f = d ? "Now select the screen to show it on" : q.length ? "Select a session to put it on a screen" : "No sessions yet";
		e.fillText(w(e, f, n - i - 60 - (u ? 90 : 0)), i + 26, r - 16);
	}
	function Or(e) {
		let t = e.last, n = G.notice && performance.now() - G.notice.at < 8e3 ? G.notice.text : null, r = t ? Math.round((performance.now() - t.at) / 1e3) : 0;
		return e.armed ? { text: e.command } : n ? {
			text: n,
			failed: !0
		} : t && !t.ok && r < 30 ? {
			text: `✗ ${t.error}`,
			failed: !0
		} : t?.ok && t.notice && r < 30 ? { text: `! ${t.notice}` } : t?.ok && r < 120 ? { text: `✓ Launched “${t.title}” · ${r}s ago${t.tracked === !1 ? " · not tracked" : t.method === "terminal" ? " · press Enter in the terminal" : ""}` } : { text: e.note || "Select this screen to open the launch console." };
	}
	function kr(e) {
		let { ctx: t } = In, [n, r] = pe.tex;
		Ht(In, n, r), l(t, 0, 0, n, r, "#1a2332", "#121a26");
		let i = br();
		t.font = `bold 28px ${S}`, s(t, 28, 40, 34), t.fillStyle = C.text, t.fillText("Launch an agent", 68, 50), t.font = `18px ${S}`, t.textAlign = "right", t.fillStyle = C.faint;
		let a = p.panel(J);
		t.fillText(a.demo ? "demo" : a.method, n - 30, 48), t.textAlign = "left", t.strokeStyle = C.rule, t.beginPath(), t.moveTo(30, 72), t.lineTo(n - 30, 72), t.stroke();
		let o = a.repo ? `${a.repo.name}${a.repo.trusted ? "" : " · not trusted"}  ↻` : "No repository", c = `> ${a.prompt || "…"}${a.templates > 1 ? "  ↻" : ""}${Math.floor(e * 2) % 2 ? "▌" : " "}`, u = [
			["planet", i ? `◆ ${i.title}` : "Choose a planet above"],
			["repo", o],
			["prompt", c]
		];
		t.font = `22px ${S}`, u.forEach(([e, r], i) => {
			let a = 118 + i * 46;
			t.fillStyle = C.faint, t.fillText(e, 30, a), t.fillStyle = i === 2 ? C.text : C.dim, t.fillText(w(t, r, n - 180), 150, a);
		});
		let d = a.armed && Math.floor(e * 4) % 2 == 0, f = G.flash > 0 || d;
		t.globalAlpha = a.ready || a.busy ? 1 : .4, t.fillStyle = f ? x : "rgba(217,119,87,0.16)", t.strokeStyle = x, t.lineWidth = 3, t.beginPath(), t.roundRect(30, 262, n - 60, 64, 12), t.fill(), t.stroke(), t.fillStyle = f ? "#1a1310" : x, t.font = `bold 26px ${S}`, t.textAlign = "center", t.fillText(a.busy ? "STARTING…" : a.armed ? "PRESS AGAIN TO LAUNCH" : "⏎  LAUNCH", n / 2, 303), t.textAlign = "left", t.globalAlpha = 1, t.font = `18px ${S}`, t.fillStyle = C.faint;
		let ee = Or(a);
		ee.failed && (t.fillStyle = b.failed.colour), t.fillText(w(t, ee.text, n - 60), 30, 366), dr(t, n, r), In.texture.needsUpdate = !0;
	}
	let Ar = () => q.filter((e) => Er(e.id) < 0).length;
	function jr(e) {
		let { ctx: t } = Et;
		Ht(Et, 256, 192), t.fillStyle = "#121a26", t.fillRect(0, 0, 256, 192), t.font = `bold 20px ${S}`, s(t, 10, 23, 25), t.fillStyle = C.text, t.fillText("AGENTS", 40, 30), t.textAlign = "right", t.fillStyle = C.faint, t.fillText(String(q.length), 242, 30), t.textAlign = "left", t.font = `17px ${S}`;
		let n = Ar();
		n && (t.fillStyle = x, t.fillText(`+${n}`, 150, 30)), Object.keys(b).forEach((n, r) => {
			let i = q.filter((e) => e.state === n).length, a = 64 + r * 32;
			t.globalAlpha = i ? n === "waiting" ? .6 + .4 * Math.sin(e * 3) : 1 : .35, t.fillStyle = b[n].colour, t.beginPath(), t.arc(22, a - 6, 6, 0, Math.PI * 2), t.fill(), t.fillText(b[n].label.toLowerCase(), 38, a), t.textAlign = "right", t.fillText(String(i), 242, a), t.textAlign = "left";
		}), t.globalAlpha = 1, dr(t, 256, 192), Et.texture.needsUpdate = !0;
	}
	let Mr = (e) => Math.floor(e / _e), Nr = ({ session: e, group: t, log: n }) => JSON.stringify([
		e.id,
		t.map((e) => [
			e.id,
			e.state,
			e.title,
			e.taskName,
			e.branch,
			e.repo,
			e.elapsed,
			e.demo,
			e.last
		]),
		n
	]);
	function Pr(e) {
		let { session: t, full: n } = e;
		return t ? `${n ? `${n.page}/${n.lines.length}` : ""}|${e.group.map((e) => !!e.taskId && e.taskId === J)}|${Y}|${e.content}` : `idle|${Y}`;
	}
	function Fr() {
		let e = Z(), t = e.findIndex((e) => e.id === J), n = t < 0 ? [] : q.filter((e) => e.taskId === J).map((e) => e.state).sort(), r = yr(), i = r === "planet" ? null : q.map((e) => [
			e.id,
			e.state,
			e.title,
			e.taskLabel ?? mr(e.taskId),
			e.repo,
			Ee(e.started),
			Er(e.id),
			X.includes(e.id)
		]);
		return JSON.stringify([
			r,
			r === "board" ? null : [
				J,
				e[t]?.title,
				t,
				e.length,
				n
			],
			i,
			i && [Y, vr]
		]);
	}
	function Ir(e) {
		let t = p.panel(J);
		return JSON.stringify([
			J,
			br()?.title,
			t.demo,
			t.method,
			t.repo?.name,
			t.repo?.trusted,
			t.prompt,
			t.templates,
			t.ready,
			t.busy,
			t.armed,
			G.flash > 0,
			Math.floor(e * 2) % 2,
			t.armed && Math.floor(e * 4) % 2,
			Or(t)
		]);
	}
	function Lr(e) {
		let t = q.map((e) => e.state).sort();
		return `${t}|${Ar()}|${t.includes("waiting") ? Mr(e) : ""}`;
	}
	let Rr = [
		...U.map((e) => ({
			mesh: e.glass,
			key: () => Pr(e),
			draw: (t) => ar(e, t)
		})),
		...U.map((e) => ({
			mesh: e.live.mesh,
			key: (t) => e.live.mode === "working" ? Mr(t) : "still",
			draw: (t) => {
				e.live.mode === "working" && sr(e, t);
			}
		})),
		{
			mesh: yn,
			key: Fr,
			draw: Cr
		},
		{
			mesh: Pn,
			key: Ir,
			draw: kr
		},
		{
			mesh: Ot,
			key: Lr,
			draw: jr
		}
	].map((e) => ({
		...e,
		drawn: null
	}));
	function zr(e, t) {
		let n = `${Vt}|${e.key(t)}`;
		return n !== e.drawn && (e.drawn = n, e.draw(t), !0);
	}
	let Br = new e.Frustum(), Vr = new e.Matrix4();
	function Hr() {
		n.updateMatrixWorld(), Br.setFromProjectionMatrix(Vr.multiplyMatrices(n.projectionMatrix, n.matrixWorldInverse));
	}
	let Ur = 0;
	function Wr(e, t) {
		let n = Math.max(1, Math.round(e * 60));
		for (let e = 0; e < Rr.length && n > 0; e++) {
			let e = Rr[Ur];
			Ur = (Ur + 1) % Rr.length, Br.intersectsObject(e.mesh) && zr(e, t) && --n;
		}
	}
	function Gr(e, t) {
		q = [...e].sort(ee), mr = t;
		let n = new Set(e.map((e) => e.id));
		X = X.map((e) => n.has(e) ? e : null), n.has(Y) || (Y = null), qr();
	}
	let Kr = () => U.map((e) => e.group.map((e) => e.id));
	function qr(e = Kr()) {
		let t = te({
			sessions: q,
			shown: e,
			pins: X,
			share: gr
		});
		for (let e of U) {
			let n = e.session?.id;
			e.group = t[e.slot].map((e) => ({
				...e,
				taskName: e.taskLabel ?? mr(e.taskId),
				elapsed: Ee(e.started),
				last: (e.lines ?? we(e)).at(-1)?.text
			}));
			let r = e.session = e.group.find((t) => t.id === e.chosen) ?? e.group[0] ?? null;
			if (e.pinKey.material.map = mn[r && X[e.slot] === r.id ? 1 : 0], r?.id !== n && (e.full = !1), !r) e.key = e.content = "";
			else {
				if (r.lines) e.log = r.lines;
				else {
					let t = `${r.id}:${r.state}`;
					e.key !== t && (e.key = t, e.log = we(r));
				}
				e.content = Nr(e);
			}
		}
	}
	function Jr(e, t) {
		let n = Kr(), r = n.findIndex((e) => e.length === 1 && e[0] === t);
		r >= 0 && r !== e && (n[r] = n[e], X[r] = X[e]), n[e] = [t], X[e] = t, qr(n);
	}
	function Yr({ centre: e, finished: t }) {
		hr = [
			"planet",
			"board",
			"both"
		].includes(e) ? e : "auto", gr = t !== "single", qr();
	}
	let Xr = new e.Vector3(), Zr = { radius: .5 }, Qr = new e.Vector3(), $r = new e.Vector3(), ei = !0, ti = "planet";
	function ni() {
		let e = yr();
		if (e === ti || (ti = e, ei = !0, wn.visible = e !== "board", e === "board")) return;
		wn.geometry = Cn[e];
		let { width: t, height: n } = gn;
		e === "both" ? Tn.setViewOffset(t, n, t * .64 / 2, 0, t, n) : Tn.clearViewOffset();
	}
	function ri(t, n) {
		if (!J || !f(J, Xr, Zr)) return;
		Qr.copy(a).sub(Xr).setY(0), Qr.lengthSq() < 1e-6 && Qr.set(0, 0, 1), Qr.normalize().applyAxisAngle(e.Object3D.DEFAULT_UP, .6 + Math.sin(n * .12) * .45), $r.copy(Qr).multiplyScalar(Math.cos(.35)).setY(Math.sin(.35)).multiplyScalar((Zr.radius * 4 + .9) * (ti === "both" ? 1.35 : 1)).add(Xr);
		let r = ei ? 1 : 1 - Math.exp(-t * 2.5);
		Tn.position.lerp($r, r), En.lerp(Xr, ei ? 1 : 1 - Math.exp(-t * 4)), Tn.lookAt(En), ei = !1;
	}
	let Q = {
		wait: .09,
		strips: .16,
		mains: .1,
		screens: .3,
		gap: .07,
		rise: .18,
		dark: .035
	}, ii = [
		[0, 0],
		[.05, .5],
		[.1, .16],
		[.28, 1.12],
		[.42, 1]
	], ai = [
		{
			panel: _n,
			order: 0
		},
		{
			panel: In,
			order: 1
		},
		...U.map((e, t) => ({
			panel: e,
			order: Math.abs(v.order[t])
		}))
	], oi = Vn.intensity, si = Hn.intensity, ci = new e.Color(x), li = /* @__PURE__ */ new Set([
		A,
		Be,
		zn,
		...st.map((e) => e.material),
		...U.map((e) => e.lampMaterial),
		...ai.map(({ panel: e }) => e.glass.material)
	]), ui = /* @__PURE__ */ new Map();
	D.traverse((e) => {
		let t = e.isMesh ? e.material : null;
		t && !t.transparent && !li.has(t) && ui.set(t, t.color.clone());
	});
	let $ = Infinity, di = 1, fi = (t, n) => e.MathUtils.clamp(($ - t) / n, 0, 1);
	function pi(t) {
		if (t <= 0) return 0;
		let n = ii.findIndex(([e]) => e > t);
		if (n < 0) return 1;
		let [r, i] = ii[n - 1], [a, o] = ii[n];
		return e.MathUtils.lerp(i, o, (t - r) / (a - r));
	}
	function mi() {
		let e = fi(0, Q.strips);
		di = pi($ - Q.mains), A.color.copy(ci).multiplyScalar(e), Be.color.copy(A.color), Hn.intensity = si * e, Vn.intensity = oi * di;
		let t = Q.dark + (1 - Q.dark) * di;
		for (let [e, n] of ui) e.color.copy(n).multiplyScalar(t);
		for (let { panel: e, order: t } of ai) {
			let n = fi(Q.screens + t * Q.gap, Q.rise);
			e.glass.material.color.setScalar(n < 1 ? n * (1 + 1.2 * (1 - n)) : 1), e.live?.mesh.material.color.copy(e.glass.material.color), e.spill.material.opacity *= n, e === _n && (yn.material.opacity = wn.material.opacity = n);
		}
	}
	let hi = Q.screens + 3 * Q.gap + Q.rise;
	function gi(e) {
		$ !== Infinity && ($ = $ + e >= hi ? Infinity : $ + e, mi());
	}
	let _i = 0, vi = 0;
	function yi(e, t) {
		if (!E.visible) return;
		_i = t, vi = e, Jn(e), xr(), ni(), ri(e, t);
		for (let n of U) {
			let r = n.session?.state;
			if (n.spill.material.opacity = r ? .14 : .04, n.spill.material.color.set(r ? b[r].colour : "#79bfff"), n.live.mesh.material.opacity = n.live.mode === "waiting" ? .75 + .25 * Math.sin(t * 3) : 1, r === "working" && !n.session.lines && (n.nextLine -= e, n.nextLine <= 0)) {
				let [e, t] = Se[Math.floor(Math.random() * Se.length)];
				n.log.push({
					kind: "tool",
					text: e
				}, {
					kind: "result",
					text: t
				}), n.log = n.log.slice(-40), n.content = Nr(n), n.nextLine = 3 + Math.random() * 4;
			}
		}
		_n.spill.material.opacity = .1, In.spill.material.opacity = .08, gi(e);
		for (let e of U) {
			let n = e.session?.state ?? "idle";
			e.lampMaterial.map = pn[n];
			let r = n === "idle" ? .15 : n === "waiting" ? Math.sin(t * 3 + e.phase) > 0 ? 1 : .2 : 1;
			e.lampMaterial.color.set(b[n]?.colour ?? "#ffffff").multiplyScalar(r * di);
		}
		let n = p.panel(J).armed;
		zn.color.set(x).multiplyScalar(G.flash > 0 ? 1.6 : n ? Math.floor(t * 4) % 2 ? 1.6 : .3 : J ? .9 + .1 * Math.sin(t * 2) : .15).multiplyScalar(di), G.flash -= e;
		for (let { material: e, colour: n, mode: r, phase: i } of st) {
			let a = Math.sin(t * 2.2 + i) > 0, o = (e) => q.some((t) => t.state === e), s = r === "steady" || r === "blink" && a || (r === "waiting" ? o("waiting") && a : b[r] && o(r));
			e.color.copy(n).multiplyScalar((s ? 1 : .12) * di);
		}
		bn.rotation = -t * .2, Hr(), Wr(e, t);
	}
	let bi = !1;
	function xi(e) {
		if (E.visible && ir(vi, e), !E.visible || !J || ti === "board" || !Br.intersectsObject(_n.glass) || (bi = !bi, !bi)) return;
		let n = Math.min(Vt, 2);
		gn.width !== hn[0] * n && gn.setSize(hn[0] * n, hn[1] * n), _n.glass.visible = !1;
		let r = e.getRenderTarget();
		e.setRenderTarget(gn), e.render(t, Tn), e.setRenderTarget(r), _n.glass.visible = !0;
	}
	function Si(e) {
		let t = e === "off";
		A.visible = Be.visible = !t, Hn.visible = !t;
		let n = be[e] ?? be.amber;
		ci.set(n), Hn.color.set(n), $ === Infinity && (A.color.copy(ci), Be.color.copy(ci));
	}
	let Ci = new e.Raycaster(), wi = [
		...U.map((e) => e.glass),
		_n.glass,
		In.glass,
		...Zt
	];
	function Ti(e) {
		Ci.setFromCamera(e, n);
		let t = Ci.intersectObjects(wi, !1)[0];
		if (!t) return null;
		let r = t.object.userData.action, [i, a] = [t.uv.x, 1 - t.uv.y];
		if (r.type === "key") {
			if (r.key === "track") return Ti.track(U[r.slot].session?.taskId);
			if (r.key === "step") return Z().length > 1 ? {
				type: "step",
				direction: r.direction
			} : null;
			if (r.key === "focus") return J ? {
				type: "focus",
				taskId: J
			} : null;
			if (r.key === "board") return { type: "board" };
			let e = U[r.slot]?.session;
			return r.key === "pin" ? e ? {
				type: "pin",
				slot: r.slot
			} : null : r.key === "log" ? e ? {
				type: "log",
				slot: r.slot
			} : null : r.key === "ack" ? e && e.state !== "working" ? {
				type: "ack",
				id: e.id
			} : null : r.key === "assign" ? e && J ? {
				type: "assign",
				id: e.id,
				taskId: e.taskId === J ? null : J
			} : null : r.key === "launch" ? J ? { type: "launch" } : null : r.key === "repo" || r.key === "prompt" ? { type: r.key } : null;
		}
		if (r.type === "session") {
			if (Y) return {
				type: "put",
				slot: r.slot
			};
			let { session: e, group: t, full: n } = U[r.slot];
			if (t.length > 1 && !n) {
				let n = t[Math.floor((a * v.tex[1] - 10) / cr(t.length))];
				if (n && n.id !== e.id) return {
					type: "choose",
					slot: r.slot,
					id: n.id
				};
			}
			return e?.shortId ? {
				type: "attach",
				id: e.id
			} : Ti.track(e?.taskId);
		}
		if (r.type === "planet") {
			let e = yr();
			if (e === "board" || e === "both" && i > he) {
				let t = Tr(e), n = i * _.tex[0], r = a * _.tex[1], o = q[t.find(n, r)];
				return o ? {
					type: "pick",
					id: o.id
				} : t.pages > 1 && n > _.tex[0] - 130 && r > _.tex[1] - ge.footer ? {
					type: "page",
					page: (t.page + 1) % t.pages
				} : null;
			}
			return e === "both" ? J ? {
				type: "focus",
				taskId: J
			} : null : Z().length > 1 && i < .14 ? {
				type: "step",
				direction: -1
			} : Z().length > 1 && i > .86 ? {
				type: "step",
				direction: 1
			} : J ? {
				type: "focus",
				taskId: J
			} : null;
		}
		return { type: "console" };
	}
	Ti.track = (e) => e && e !== J && Z().some((t) => t.id === e) ? {
		type: "track",
		taskId: e
	} : null;
	function Ei() {
		let t = /* @__PURE__ */ new Set([
			...wi,
			yn,
			wn,
			...U.map((e) => e.live.mesh)
		]);
		for (let e of Object.values(Ln)) e.traverse((e) => t.add(e));
		let n = /* @__PURE__ */ new Map();
		D.updateWorldMatrix(!0, !0);
		let i = D.matrixWorld.clone().invert();
		D.traverse((e) => {
			if (!e.isMesh || t.has(e)) return;
			let { index: r, attributes: a } = e.geometry, o = [
				e.material.uuid,
				!!r,
				...Object.keys(a).sort()
			].join();
			n.has(o) || n.set(o, []), n.get(o).push({
				part: e,
				matrix: i.clone().multiply(e.matrixWorld)
			});
		});
		for (let e of n.values()) for (let { part: t } of e) t.removeFromParent();
		for (let t of n.values()) {
			let n = r(t.map(({ part: e, matrix: t }) => e.geometry.clone().applyMatrix4(t)));
			D.add(new e.Mesh(n, t[0].part.material));
		}
	}
	Ei();
	let Di = n.fov;
	return {
		place: Wn,
		update: yi,
		render: xi,
		drag: Xn,
		zoomBy: $n,
		setSessions: Gr,
		setLights: Si,
		setScreens: Yr,
		setDetail(e) {
			nr = tr[e] ?? tr.zoom;
		},
		get visible() {
			return E.visible;
		},
		powerOn() {
			$ = -Q.wait, yi(0, _i);
		},
		show(e) {
			if (e) {
				Wn(), K.yaw = K.yawTo = 0, K.pitch = K.pitchTo = le, K.zoom = K.zoomTo = 1, Vt = nr[0], rr = 0, _r = Y = null, vr = 0, xr(), ni(), ei = !0, ri(0, 0);
				for (let e of Rr) zr(e, _i);
				Jn(0), Hr();
			}
			$ = Infinity, mi(), n.fov = e ? se : Di, n.updateProjectionMatrix(), E.visible = e;
		},
		doorway(t) {
			return Wn(), t.copy(oe).multiplyScalar(ae).add(new e.Vector3(0, .6, 9)).applyMatrix4(E.matrixWorld);
		},
		eye(e) {
			return Wn(), e.copy(oe).multiplyScalar(ae).applyMatrix4(E.matrixWorld);
		},
		setTarget(e) {
			e && Z().some((t) => t.id === e) && (J = e);
		},
		launchRect() {
			if (!E.visible) return null;
			let t = new e.Box2(new e.Vector2(Infinity, Infinity), new e.Vector2(-Infinity, -Infinity)), r = new e.Vector3();
			Pn.updateWorldMatrix(!0, !1);
			for (let [i, a] of [
				[-.2, -.1],
				[.2, -.1],
				[.2, .1],
				[-.2, .1]
			]) r.set(i, a, 0).applyMatrix4(Pn.matrixWorld).project(n), t.expandByPoint(new e.Vector2((r.x * .5 + .5) * innerWidth, (-r.y * .5 + .5) * innerHeight));
			return {
				x: t.min.x,
				y: t.min.y,
				width: t.max.x - t.min.x,
				height: t.max.y - t.min.y
			};
		},
		pick(e) {
			return !!Ti(e);
		},
		click(e) {
			let t = Ti(e);
			if (!t) return null;
			if (t.type === "track" && (J = t.taskId), t.type === "focus") return t.taskId;
			if (t.type === "log" && pr(U[t.slot]), t.type === "board" && (_r = yr() === "planet" ? re(hr, q.length) : "planet", Y = null), t.type === "page" && (vr = t.page), t.type === "pick" && (Y = Y === t.id ? null : t.id), t.type === "put" && (Jr(t.slot, Y), Y = null), t.type === "choose" && (U[t.slot].chosen = t.id, qr()), t.type === "pin" && (X[t.slot] = X[t.slot] ? null : U[t.slot].session.id, qr()), t.type === "ack" && m?.(t.id), t.type === "assign" && Oe?.(t.id, t.taskId), t.type === "step" && Sr(t.direction), (t.type === "repo" || t.type === "prompt") && (p.cycle(t.type, J), Ln[t.type].rotation.z -= .6), t.type === "console" && p.open(J), t.type === "attach" && ke?.(t.id).catch((e) => {
				G.notice = {
					text: `✗ ${e}`,
					at: performance.now()
				};
			}), t.type === "launch") {
				let e = p.panel(J).armed;
				p.press(J), e && (G.flash = .35);
			}
			return null;
		}
	};
}
//#endregion
export { Oe as createControlRoom };
