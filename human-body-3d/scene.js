// Inside the Human Body — procedural 3D anatomy scene (Three.js).
// Everything is a pure function of time t, so any frame can be rendered on demand:
// window.renderAt(t) draws the frame for second t of the timeline.
import * as THREE from './node_modules/three/build/three.module.js';

const W = 1280, H = 720;
const TL = await (await fetch('timeline.json')).json();

const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
renderer.setSize(W, H);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.1;
renderer.setClearColor(0x000000, 0);
document.getElementById('stage').appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(35, W / H, 0.01, 60);

scene.add(new THREE.HemisphereLight(0xcfe6ff, 0x141428, 1.1));
const key = new THREE.DirectionalLight(0xffffff, 2.0); key.position.set(2, 3, 3); scene.add(key);
const rim = new THREE.DirectionalLight(0x66ccff, 1.2); rim.position.set(-3, 1.5, -2.5); scene.add(rim);
const fill = new THREE.DirectionalLight(0xffd6c0, 0.5); fill.position.set(-2, -1, 2); scene.add(fill);

// ---------- helpers ----------
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const lerpV = (a, b, t) => a.clone().lerp(b, t);
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const ease = (t) => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
function rng(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

function glowTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'); const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,255,255,.75)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64); const t = new THREE.CanvasTexture(c); return t;
}
const glowTex = glowTexture();

function stripeTexture(base, line) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 32; const g = c.getContext('2d');
  g.fillStyle = base; g.fillRect(0, 0, 256, 32); const r = rng(7);
  for (let x = 0; x < 256; x += 3) { g.fillStyle = line; g.globalAlpha = 0.25 + r() * 0.45; g.fillRect(x, 0, 1 + (r() > 0.6 ? 1 : 0), 32); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(3, 1); t.colorSpace = THREE.SRGBColorSpace; return t;
}

const systems = {};
const updaters = [];
function makeSys(name) { const g = new THREE.Group(); scene.add(g); return (systems[name] = { name, group: g, mats: [], opacity: 0 }); }
function mat(s, p) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.5, metalness: 0.05, transparent: true, ...p });
  m.userData.base = p.opacity ?? 1; s.mats.push(m); return m;
}
function setSysOpacity(s, a) {
  s.opacity = a; s.group.visible = a > 0.004;
  for (const m of s.mats) { m.opacity = m.userData.base * a; m.depthWrite = !m.userData.noDepth && a > 0.85 && m.userData.base > 0.95; }
}
function add(s, geo, m, pos, scale, rot) {
  const me = new THREE.Mesh(geo, m);
  if (pos) me.position.copy(pos); if (scale) me.scale.set(...scale); if (rot) me.rotation.set(...rot);
  s.group.add(me); return me;
}
const SPH = new THREE.SphereGeometry(1, 32, 24);
const SPH_LO = new THREE.SphereGeometry(1, 16, 12);
function ellipsoid(s, m, pos, r, rot) { return add(s, SPH, m, pos, r, rot); }
function tube(s, m, pts, r, seg = 64, radial = 8) {
  const c = new THREE.CatmullRomCurve3(pts); const me = add(s, new THREE.TubeGeometry(c, seg, r, radial, false), m);
  me.userData.curve = c; return me;
}
function orient(me, a, b) { const d = b.clone().sub(a); me.position.copy(a).add(b).multiplyScalar(0.5); me.quaternion.setFromUnitVectors(V(0, 1, 0), d.normalize()); return me; }
function cyl(s, m, a, b, r, r2) { const len = a.distanceTo(b); const me = new THREE.Mesh(new THREE.CylinderGeometry(r2 ?? r, r, len, 10, 1), m); s.group.add(me); return orient(me, a, b); }
function capsule(s, m, a, b, r) { const len = a.distanceTo(b); const me = new THREE.Mesh(new THREE.CapsuleGeometry(r, len, 6, 16), m); s.group.add(me); return orient(me, a, b); }
// ellipsoid stretched along the segment a->b
function segEllipsoid(s, m, a, b, t, off, rx, rz, lenScale = 1) {
  const len = a.distanceTo(b); const me = new THREE.Mesh(SPH, m); s.group.add(me);
  orient(me, a, b); me.position.copy(lerpV(a, b, t)).add(off); me.scale.set(rx, len * lenScale / 2, rz); return me;
}
// glowing particles flowing along curves
function flow(s, curves, per, color, size, speed, opts = {}) {
  const n = curves.length * per; const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(n * 3), col = new Float32Array(n * 3);
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const m = new THREE.PointsMaterial({ size, map: glowTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexColors: true });
  m.userData.base = 1; m.userData.noDepth = true; s.mats.push(m);
  const pts = new THREE.Points(geo, m); pts.frustumCulled = false; s.group.add(pts);
  const c = new THREE.Color(color); const lens = curves.map((cv) => cv.getLength()); const v = new THREE.Vector3();
  updaters.push({ s, fn: (t) => {
    let k = 0;
    curves.forEach((cv, ci) => {
      for (let j = 0; j < per; j++) {
        let u = ((t * speed / lens[ci]) + j / per + ci * 0.1373) % 1; if (opts.reverse) u = 1 - u;
        cv.getPointAt(u, v); pos.set([v.x, v.y, v.z], k * 3);
        const b = Math.pow(Math.sin(u * Math.PI), 0.4) * (opts.flicker ? 0.6 + 0.4 * Math.sin(t * 9 + j * 3.1) : 1);
        col.set([c.r * b, c.g * b, c.b * b], k * 3); k++;
      }
    });
    geo.attributes.position.needsUpdate = true; geo.attributes.color.needsUpdate = true;
  } });
  return pts;
}
function halo(s, pos, color, size) {
  const m = new THREE.SpriteMaterial({ map: glowTex, color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  m.userData.base = 0.9; m.userData.noDepth = true; s.mats.push(m);
  const sp = new THREE.Sprite(m); sp.position.copy(pos); sp.scale.set(size, size, 1); s.group.add(sp); return sp;
}
// sphere with brain-like folds
function noise3(x, y, z) { return Math.sin(x * 1.7 + Math.sin(y * 2.3)) * Math.sin(y * 1.9 + Math.sin(z * 1.3)) * Math.sin(z * 2.1 + Math.sin(x * 2.9)); }
function foldedGeo(rx, ry, rz, freq, amp, side = 0, segs = 96) {
  const g = new THREE.SphereGeometry(1, segs, Math.round(segs * 0.75)); const p = g.attributes.position; const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const n = Math.abs(noise3(v.x * freq, v.y * freq, v.z * freq)) + 0.5 * Math.abs(noise3(v.x * freq * 2.1 + 3, v.y * freq * 2.1, v.z * freq * 2.1));
    v.multiplyScalar(1 + amp * (0.55 - n));
    if (side && v.x * side < -0.6) v.x = side * (-0.6 + (v.x * side + 0.6) * 0.25);
    p.setXYZ(i, v.x * rx, v.y * ry, v.z * rz);
  }
  g.computeVertexNormals(); return g;
}

// ---------- skeleton landmarks (body faces +z, patient's left is +x) ----------
const J = {};
for (const sd of [1, -1]) {
  const k = sd > 0 ? 'L' : 'R';
  J['sh' + k] = V(0.19 * sd, 1.44, -0.005); J['el' + k] = V(0.25 * sd, 1.17, -0.02); J['wr' + k] = V(0.29 * sd, 0.93, 0.02); J['ha' + k] = V(0.305 * sd, 0.84, 0.03);
  J['hip' + k] = V(0.09 * sd, 0.9, 0); J['kn' + k] = V(0.1 * sd, 0.5, 0.01); J['an' + k] = V(0.1 * sd, 0.09, -0.015); J['toe' + k] = V(0.115 * sd, 0.02, 0.12);
}
const SIDES = [[1, 'L'], [-1, 'R']];
const SPINE = new THREE.CatmullRomCurve3([V(0, 1.585, -0.035), V(0, 1.5, -0.05), V(0, 1.38, -0.075), V(0, 1.24, -0.07), V(0, 1.1, -0.05), V(0, 0.98, -0.06), V(0, 0.9, -0.085)]);

// ---------- body shell (hologram that can turn into skin) ----------
const shellMat = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false,
  uniforms: { uHolo: { value: new THREE.Color('#4cc9ff') }, uSkin: { value: new THREE.Color('#e6b294') }, uMix: { value: 0 }, uOpacity: { value: 1 } },
  vertexShader: `varying vec3 vN; varying vec3 vV; varying vec3 vW;
    void main(){ vec4 mv = modelViewMatrix*vec4(position,1.); vN = normalize(normalMatrix*normal); vV = normalize(-mv.xyz);
      vW = (modelMatrix*vec4(position,1.)).xyz; gl_Position = projectionMatrix*mv; }`,
  fragmentShader: `uniform vec3 uHolo; uniform vec3 uSkin; uniform float uMix; uniform float uOpacity;
    varying vec3 vN; varying vec3 vV; varying vec3 vW;
    void main(){ vec3 n = normalize(vN); float f = pow(1.0 - abs(dot(n, normalize(vV))), 2.4);
      float scan = 0.5 + 0.5*sin(vW.y*220.0);
      vec3 hc = uHolo*(0.25 + 1.7*f) * (0.85 + 0.15*scan); float ha = 0.035 + 0.5*f;
      float lam = max(dot(n, normalize(vec3(0.45,0.55,0.7))), 0.0)*0.75 + 0.3;
      vec3 sc = uSkin*lam + vec3(1.0,0.75,0.65)*f*0.35;
      gl_FragColor = vec4(mix(hc, sc, uMix), mix(ha, 0.96, uMix)*uOpacity); }`,
});
const shell = { group: new THREE.Group() }; scene.add(shell.group);
function shellPart(geo, pos, scale) { const me = new THREE.Mesh(geo, shellMat); if (pos) me.position.copy(pos); if (scale) me.scale.set(...scale); me.renderOrder = 10; shell.group.add(me); return me; }
function shellLimb(a, b, r) { const me = new THREE.Mesh(new THREE.CapsuleGeometry(r, a.distanceTo(b), 8, 20), shellMat); me.renderOrder = 10; shell.group.add(me); return orient(me, a, b); }
{
  shellPart(new THREE.SphereGeometry(1, 48, 36), V(0, 1.655, 0.012), [0.092, 0.118, 0.108]);
  shellPart(new THREE.SphereGeometry(1, 24, 16), V(0, 1.585, 0.05), [0.06, 0.05, 0.06]); // jaw
  shellLimb(V(0, 1.47, -0.005), V(0, 1.57, 0.0), 0.048);
  const prof = [[0.001, 0.86], [0.12, 0.865], [0.16, 0.9], [0.17, 0.97], [0.155, 1.06], [0.14, 1.13], [0.155, 1.22], [0.175, 1.32], [0.19, 1.4], [0.17, 1.45], [0.1, 1.49], [0.04, 1.5], [0.001, 1.505]];
  const torso = shellPart(new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), 48), V(0, 0, 0.01), [1, 1, 0.66]);
  torso.position.y = 0;
  for (const [sd, k] of SIDES) {
    shellPart(new THREE.SphereGeometry(1, 24, 18), J['sh' + k], [0.058, 0.06, 0.058]);
    shellLimb(J['sh' + k], J['el' + k], 0.046); shellLimb(J['el' + k], J['wr' + k], 0.036);
    shellPart(new THREE.SphereGeometry(1, 20, 14), lerpV(J['wr' + k], J['ha' + k], 0.6), [0.026, 0.06, 0.042]);
    shellLimb(J['hip' + k].clone().setX(0.085 * sd), J['kn' + k], 0.075); shellLimb(J['kn' + k], J['an' + k], 0.05);
    shellPart(new THREE.SphereGeometry(1, 20, 14), V(0.11 * sd, 0.04, 0.05), [0.042, 0.035, 0.1]);
  }
}

// pedestal + ambient dust (always visible)
{
  const ringM = new THREE.MeshBasicMaterial({ color: 0x4cc9ff, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, depthWrite: false });
  for (const [r, w] of [[0.42, 0.008], [0.5, 0.003], [0.62, 0.002]]) { const ring = new THREE.Mesh(new THREE.RingGeometry(r, r + w, 96), ringM); ring.rotation.x = -Math.PI / 2; scene.add(ring); }
  const discT = glowTexture(); const disc = new THREE.Mesh(new THREE.CircleGeometry(0.7, 64), new THREE.MeshBasicMaterial({ map: discT, color: 0x1b6fa8, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending }));
  disc.rotation.x = -Math.PI / 2; disc.position.y = -0.002; scene.add(disc);
  const r = rng(3); const n = 260; const pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) pos.set([(r() - 0.5) * 7, r() * 3.5 - 0.3, (r() - 0.5) * 7], i * 3);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const dust = new THREE.Points(g, new THREE.PointsMaterial({ size: 0.02, map: glowTex, color: 0x5fb8ff, transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending }));
  scene.add(dust); updaters.push({ s: null, fn: (t) => { dust.rotation.y = t * 0.02; dust.position.y = Math.sin(t * 0.3) * 0.05; } });
}

// ================= NERVOUS =================
const nervous = makeSys('nervous');
const brainParts = {};
{
  const bm = mat(nervous, { color: '#f2a6b3', roughness: 0.55, emissive: '#5a1a2a', emissiveIntensity: 0.5 });
  for (const sd of [1, -1]) brainParts['h' + sd] = add(nervous, foldedGeo(0.046, 0.054, 0.088, 9, 0.12, sd), bm, V(0.031 * sd, 1.675, 0.004));
  const cm = mat(nervous, { color: '#e98b9c', roughness: 0.6, emissive: '#4a1424', emissiveIntensity: 0.5 });
  add(nervous, foldedGeo(0.055, 0.026, 0.035, 16, 0.08, 0, 64), cm, V(0, 1.618, -0.058));
  const nm = mat(nervous, { color: '#ffd27a', emissive: '#ff9f1a', emissiveIntensity: 0.9, roughness: 0.4 });
  tube(nervous, nm, [V(0, 1.645, -0.02), V(0, 1.61, -0.03), V(0, 1.585, -0.035)], 0.012, 12);
  const cord = tube(nervous, nm, SPINE.points, 0.0075, 80);
  const nerveM = mat(nervous, { color: '#ffcf6b', emissive: '#ffb020', emissiveIntensity: 1.1, roughness: 0.4 });
  const curves = [cord.userData.curve];
  for (const [sd, k] of SIDES) {
    const arm = tube(nervous, nerveM, [V(0.008 * sd, 1.47, -0.05), V(0.09 * sd, 1.45, -0.03), J['sh' + k].clone().add(V(-0.01 * sd, -0.03, 0.02)), J['el' + k].clone().add(V(0, 0, 0.012)), J['wr' + k], J['ha' + k].clone().add(V(0, -0.03, 0))], 0.0035, 60, 6);
    const leg = tube(nervous, nerveM, [V(0.008 * sd, 0.93, -0.075), V(0.06 * sd, 0.9, -0.06), J['hip' + k].clone().add(V(0, -0.05, -0.03)), J['kn' + k].clone().add(V(0, 0, -0.03)), J['an' + k].clone().add(V(0, 0, -0.02)), J['toe' + k]], 0.0042, 70, 6);
    const face = tube(nervous, nerveM, [V(0.01 * sd, 1.62, -0.02), V(0.05 * sd, 1.62, 0.03), V(0.06 * sd, 1.6, 0.07)], 0.0025, 16, 6);
    curves.push(arm.userData.curve, leg.userData.curve, face.userData.curve);
    for (let i = 0; i < 6; i++) {
      const y = 1.4 - i * 0.05;
      const c = tube(nervous, nerveM, [V(0.008 * sd, y, -0.07), V(0.09 * sd, y - 0.01, -0.05), V(0.14 * sd, y - 0.03, 0.02), V(0.09 * sd, y - 0.05, 0.1)], 0.0018, 20, 5);
      curves.push(c.userData.curve);
    }
    // branches off the limb nerves
    for (const [a, b] of [['sh', 'el'], ['el', 'wr'], ['hip', 'kn'], ['kn', 'an']]) {
      for (let i = 1; i <= 3; i++) {
        const p = lerpV(J[a + k], J[b + k], i / 4); const q = p.clone().add(V(0.03 * sd, -0.04, 0.02 * (i % 2 ? 1 : -1)));
        tube(nervous, nerveM, [p, lerpV(p, q, 0.5).add(V(0, 0.005, 0)), q], 0.0015, 8, 5);
      }
    }
  }
  flow(nervous, curves, 6, '#fff3b0', 0.035, 0.45, { flicker: true });
  // sparks on the brain surface
  const r = rng(11); const n = 90; const pos = new Float32Array(n * 3), col = new Float32Array(n * 3); const phase = [];
  for (let i = 0; i < n; i++) { const th = r() * Math.PI * 2, ph = Math.acos(2 * r() - 1); pos.set([Math.sin(ph) * Math.cos(th) * 0.085, 1.675 + Math.cos(ph) * 0.054, Math.sin(ph) * Math.sin(th) * 0.092], i * 3); phase.push(r() * 10); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const pm = new THREE.PointsMaterial({ size: 0.022, map: glowTex, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }); pm.userData.base = 1; pm.userData.noDepth = true; nervous.mats.push(pm);
  const sp = new THREE.Points(g, pm); sp.frustumCulled = false; nervous.group.add(sp);
  updaters.push({ s: nervous, fn: (t) => { for (let i = 0; i < n; i++) { const b = Math.pow(Math.max(0, Math.sin(t * 3 + phase[i] * 2.3)), 8); col.set([b, b * 0.85, b * 0.5], i * 3); } g.attributes.color.needsUpdate = true; } });
}

// ================= SKELETAL =================
const skeletal = makeSys('skeletal');
{
  const bone = mat(skeletal, { color: '#efe7d2', roughness: 0.55, emissive: '#2a2418', emissiveIntensity: 0.4 });
  const dark = mat(skeletal, { color: '#1a1414', roughness: 0.9 });
  ellipsoid(skeletal, bone, V(0, 1.665, 0.0), [0.083, 0.1, 0.1]);
  for (const sd of [1, -1]) ellipsoid(skeletal, dark, V(0.032 * sd, 1.655, 0.084), [0.019, 0.017, 0.012]);
  ellipsoid(skeletal, bone, V(0, 1.6, 0.045), [0.058, 0.04, 0.05]);
  ellipsoid(skeletal, dark, V(0, 1.625, 0.096), [0.01, 0.014, 0.006]);
  for (const sd of [1, -1]) ellipsoid(skeletal, bone, V(0.05 * sd, 1.625, 0.06), [0.022, 0.016, 0.03]);
  tube(skeletal, bone, [V(-0.06, 1.615, 0.005), V(-0.055, 1.565, 0.04), V(0, 1.55, 0.078), V(0.055, 1.565, 0.04), V(0.06, 1.615, 0.005)], 0.012, 30);
  for (let i = 0; i < 10; i++) { const a = (i / 9 - 0.5) * 1.6; ellipsoid(skeletal, bone, V(Math.sin(a) * 0.04, 1.585, 0.062 + Math.cos(a) * 0.028), [0.005, 0.007, 0.004]); }
  // spine
  for (let i = 0; i < 26; i++) {
    const u = 0.02 + i * 0.96 / 25; const p = SPINE.getPointAt(u); const tg = SPINE.getTangentAt(u);
    const w = 0.014 + u * 0.01;
    const v = new THREE.Mesh(new THREE.CylinderGeometry(w, w, 0.014, 12), bone); v.position.copy(p).add(V(0, 0, 0.012)); v.quaternion.setFromUnitVectors(V(0, 1, 0), tg); skeletal.group.add(v);
    const sp = new THREE.Mesh(SPH_LO, bone); sp.position.copy(p).add(V(0, -0.004, -0.022)); sp.scale.set(0.006, 0.007, 0.016); skeletal.group.add(sp);
  }
  // ribs
  const A = [0.07, 0.09, 0.105, 0.116, 0.124, 0.128, 0.13, 0.13, 0.127, 0.12, 0.108, 0.094];
  for (let i = 0; i < 12; i++) {
    const y = 1.44 - i * 0.026; const a = A[i], b = a * 0.72; const end = i < 7 ? 172 : i < 10 ? 140 : 95;
    for (const sd of [1, -1]) {
      const pts = []; for (let d = 8; d <= end; d += 12) { const th = d * Math.PI / 180; pts.push(V(sd * a * Math.sin(th), y - 0.055 * Math.pow(th / Math.PI, 1.3), b - 0.075 - b * Math.cos(th))); }
      tube(skeletal, bone, pts, 0.0055, 40, 6);
    }
  }
  cyl(skeletal, bone, V(0, 1.45, 0.112), V(0, 1.27, 0.116), 0.013, 0.016);
  for (const [sd, k] of SIDES) {
    tube(skeletal, bone, [V(0.02 * sd, 1.455, 0.11), V(0.1 * sd, 1.47, 0.06), V(0.175 * sd, 1.46, 0.0)], 0.007, 16);
    ellipsoid(skeletal, bone, V(0.1 * sd, 1.37, -0.085), [0.052, 0.065, 0.008], [0, 0.35 * sd, 0.15 * sd]);
    // arm
    cyl(skeletal, bone, J['sh' + k], J['el' + k], 0.011); ellipsoid(skeletal, bone, J['sh' + k], [0.022, 0.022, 0.022]); ellipsoid(skeletal, bone, J['el' + k], [0.02, 0.014, 0.016]);
    cyl(skeletal, bone, J['el' + k].clone().add(V(0, 0, 0.008)), J['wr' + k].clone().add(V(0.006 * sd, 0, 0.008)), 0.007);
    cyl(skeletal, bone, J['el' + k].clone().add(V(0, 0, -0.008)), J['wr' + k].clone().add(V(-0.006 * sd, 0, -0.004)), 0.0065);
    ellipsoid(skeletal, bone, J['wr' + k].clone().add(V(0, -0.012, 0)), [0.017, 0.012, 0.014]);
    const hd = J['ha' + k].clone().sub(J['wr' + k]).normalize();
    for (let f = 0; f < 5; f++) {
      const base = J['wr' + k].clone().add(hd.clone().multiplyScalar(0.035)).add(V(0, 0, -0.016 + f * 0.009));
      const tip = base.clone().add(hd.clone().multiplyScalar(f === 0 ? 0.045 : 0.075)).add(V(f === 0 ? 0.01 * sd : 0, 0, f === 0 ? 0.03 : -0.008 + f * 0.004));
      cyl(skeletal, bone, base, tip, 0.0035);
    }
    // leg
    ellipsoid(skeletal, bone, V(0.075 * sd, 0.985, -0.01), [0.065, 0.06, 0.02], [0, 0.55 * sd, -0.25 * sd]);
    cyl(skeletal, bone, J['hip' + k], J['kn' + k], 0.014); ellipsoid(skeletal, bone, J['hip' + k], [0.022, 0.022, 0.022]);
    ellipsoid(skeletal, bone, J['kn' + k], [0.026, 0.02, 0.022]); ellipsoid(skeletal, bone, J['kn' + k].clone().add(V(0, 0.01, 0.028)), [0.014, 0.017, 0.008]);
    cyl(skeletal, bone, J['kn' + k], J['an' + k], 0.0115); cyl(skeletal, bone, J['kn' + k].clone().add(V(0.018 * sd, -0.02, -0.01)), J['an' + k].clone().add(V(0.018 * sd, 0, -0.005)), 0.005);
    ellipsoid(skeletal, bone, J['an' + k].clone().add(V(0, -0.03, -0.01)), [0.02, 0.022, 0.03]);
    for (let f = 0; f < 5; f++) { const b0 = V((0.095 + f * 0.009) * sd, 0.045, 0.01); cyl(skeletal, bone, b0, V((0.09 + f * 0.012) * sd, 0.018, 0.14 - f * 0.012), 0.0045); }
  }
  ellipsoid(skeletal, bone, V(0, 0.95, -0.075), [0.04, 0.055, 0.02], [0.3, 0, 0]);
  tube(skeletal, bone, [V(-0.075, 0.93, 0.02), V(-0.035, 0.895, 0.055), V(0, 0.89, 0.065), V(0.035, 0.895, 0.055), V(0.075, 0.93, 0.02)], 0.011, 24);
  // marrow glow inside the femurs
  for (const [sd, k] of SIDES) { const m = mat(skeletal, { color: '#ff4d5e', emissive: '#ff2040', emissiveIntensity: 1, opacity: 0.9 }); segEllipsoid(skeletal, m, J['hip' + k], J['kn' + k], 0.5, V(0, 0, 0.0), 0.016, 0.016, 0.55).renderOrder = 2; }
}

// ================= MUSCULAR =================
const muscular = makeSys('muscular');
const biceps = [];
{
  const tex = stripeTexture('#c23b33', '#ff8a7a');
  const mm = mat(muscular, { color: '#ffffff', map: tex, roughness: 0.45, emissive: '#3a0a08', emissiveIntensity: 0.6 });
  const tendon = mat(muscular, { color: '#f3e8dc', roughness: 0.4 });
  for (const [sd, k] of SIDES) {
    ellipsoid(muscular, mm, V(0.075 * sd, 1.375, 0.088), [0.072, 0.048, 0.028], [0, 0, 0.25 * sd]);
    ellipsoid(muscular, mm, J['sh' + k].clone().add(V(0.012 * sd, -0.02, 0)), [0.056, 0.07, 0.058]);
    biceps.push(segEllipsoid(muscular, mm, J['sh' + k], J['el' + k], 0.55, V(0, 0, 0.026), 0.03, 0.032, 0.75));
    segEllipsoid(muscular, mm, J['sh' + k], J['el' + k], 0.5, V(0, 0, -0.026), 0.034, 0.03, 0.85);
    segEllipsoid(muscular, mm, J['el' + k], J['wr' + k], 0.35, V(0, 0, 0.006), 0.034, 0.032, 0.75);
    cyl(muscular, tendon, lerpV(J['el' + k], J['wr' + k], 0.7), J['wr' + k], 0.009);
    ellipsoid(muscular, mm, V(0.122 * sd, 1.15, 0.045), [0.038, 0.09, 0.05], [0, 0, -0.12 * sd]);
    for (let r = 0; r < 4; r++) ellipsoid(muscular, mm, V(0.028 * sd, 1.265 - r * 0.048, 0.1 - r * 0.002), [0.025, 0.021, 0.014]);
    segEllipsoid(muscular, mm, J['hip' + k], J['kn' + k], 0.45, V(0, 0, 0.026), 0.06, 0.055, 0.95);
    segEllipsoid(muscular, mm, J['hip' + k], J['kn' + k], 0.5, V(0, 0, -0.03), 0.055, 0.05, 0.85);
    ellipsoid(muscular, tendon, J['kn' + k].clone().add(V(0, 0, 0.03)), [0.018, 0.024, 0.01]);
    segEllipsoid(muscular, mm, J['kn' + k], J['an' + k], 0.3, V(0, 0, -0.024), 0.043, 0.042, 0.55);
    segEllipsoid(muscular, mm, J['kn' + k], J['an' + k], 0.4, V(0.01 * sd, 0, 0.022), 0.022, 0.02, 0.7);
    cyl(muscular, tendon, lerpV(J['kn' + k], J['an' + k], 0.6).add(V(0, 0, -0.03)), J['an' + k].clone().add(V(0, 0, -0.03)), 0.007);
    ellipsoid(muscular, mm, V(0.072 * sd, 0.95, -0.075), [0.075, 0.08, 0.05]);
    capsule(muscular, mm, V(0.04 * sd, 1.56, -0.015), V(0.02 * sd, 1.46, 0.07), 0.011);
  }
  ellipsoid(muscular, mm, V(0, 1.46, -0.06), [0.16, 0.06, 0.03]);
  ellipsoid(muscular, mm, V(0, 1.3, -0.085), [0.14, 0.16, 0.025]);
}

// ================= CIRCULATORY =================
const circ = makeSys('circulatory');
let heart;
{
  const hp = []; for (let i = 0; i <= 28; i++) { const u = i / 28; const r = Math.pow(Math.sin(Math.PI * Math.min(1, u * 1.04)), 0.75) * (0.55 + 0.45 * u); hp.push(new THREE.Vector2(Math.max(0.001, r * 0.8), -1 + u * 1.6)); }
  const hm = mat(circ, { color: '#c8323a', roughness: 0.38, emissive: '#5a0610', emissiveIntensity: 0.7 });
  heart = new THREE.Group(); heart.position.set(0.022, 1.32, 0.05); circ.group.add(heart);
  const body = new THREE.Mesh(new THREE.LatheGeometry(hp, 40), hm); body.scale.set(0.05, 0.052, 0.042); body.rotation.z = 0.5; heart.add(body);
  for (const [x, y] of [[-0.022, 0.026], [0.02, 0.03]]) { const at = new THREE.Mesh(SPH, hm); at.position.set(x, y, -0.008); at.scale.set(0.024, 0.02, 0.022); heart.add(at); }
  const art = mat(circ, { color: '#e2333b', roughness: 0.35, emissive: '#6a0a10', emissiveIntensity: 0.6 });
  const vein = mat(circ, { color: '#2f6bff', roughness: 0.35, emissive: '#0a1a5a', emissiveIntensity: 0.6 });
  const A = []; const Vn = [];
  const aorta = [V(0.012, 1.35, 0.05), V(0.005, 1.42, 0.04), V(0.02, 1.45, 0.005), V(0.025, 1.42, -0.035), V(0.02, 1.3, -0.045), V(0.015, 1.12, -0.035), V(0.01, 0.99, -0.03)];
  A.push(tube(circ, art, aorta, 0.011, 60).userData.curve);
  Vn.push(tube(circ, vein, aorta.map((p) => p.clone().add(V(-0.026, 0, 0.012))), 0.012, 60).userData.curve);
  for (const [sd, k] of SIDES) {
    const car = [V(0.012 * sd, 1.445, 0.02), V(0.022 * sd, 1.52, 0.03), V(0.03 * sd, 1.58, 0.035), V(0.045 * sd, 1.65, 0.03), V(0.03 * sd, 1.72, 0.0)];
    A.push(tube(circ, art, car, 0.0045, 30).userData.curve);
    Vn.push(tube(circ, vein, car.map((p) => p.clone().add(V(0.014 * sd, 0, 0.006))), 0.005, 30).userData.curve);
    const arm = [V(0.02 * sd, 1.445, 0.01), V(0.12 * sd, 1.455, 0.012), J['sh' + k].clone().add(V(-0.01 * sd, -0.04, 0.02)), J['el' + k].clone().add(V(-0.012 * sd, 0, 0.022)), J['wr' + k].clone().add(V(0, 0, 0.012)), J['ha' + k]];
    A.push(tube(circ, art, arm, 0.004, 60, 6).userData.curve);
    Vn.push(tube(circ, vein, arm.map((p, i) => p.clone().add(V((i ? 0.012 : 0) * sd, 0, -0.012))), 0.0045, 60, 6).userData.curve);
    const leg = [V(0.01, 0.99, -0.03), V(0.06 * sd, 0.93, 0.0), J['hip' + k].clone().add(V(-0.015 * sd, -0.05, 0.03)), J['kn' + k].clone().add(V(-0.01 * sd, 0, -0.02)), J['an' + k].clone().add(V(-0.01 * sd, 0, 0.01)), J['toe' + k]];
    A.push(tube(circ, art, leg, 0.006, 70, 6).userData.curve);
    Vn.push(tube(circ, vein, leg.map((p, i) => p.clone().add(V((i ? 0.014 : -0.02) * sd, 0, 0.01))), 0.0065, 70, 6).userData.curve);
    // smaller branches
    for (const [a, b] of [['sh', 'el'], ['el', 'wr'], ['hip', 'kn'], ['kn', 'an']]) for (let i = 1; i <= 2; i++) {
      const p = lerpV(J[a + k], J[b + k], i / 3).add(V(-0.01 * sd, 0, 0.015)); tube(circ, art, [p, p.clone().add(V(0.02 * sd, -0.03, 0.015)), p.clone().add(V(0.035 * sd, -0.07, 0.01))], 0.0018, 10, 5);
    }
    tube(circ, art, [V(0.016, 1.1, -0.035), V(0.04 * sd, 1.08, -0.04), V(0.06 * sd, 1.07, -0.05)], 0.003, 10, 5);
  }
  flow(circ, A, 14, '#ff5a5a', 0.03, 0.35);
  flow(circ, Vn, 14, '#5aa0ff', 0.03, 0.3, { reverse: true });
}

// ================= RESPIRATORY =================
const resp = makeSys('respiratory');
const lungs = []; let diaphragm;
{
  const lm = mat(resp, { color: '#f28ca2', roughness: 0.65, emissive: '#5a1828', emissiveIntensity: 0.4, opacity: 0.62 });
  for (const [sd] of SIDES) {
    const g = new THREE.SphereGeometry(1, 48, 36); const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      if (y < -0.55) y = -0.55 + (y + 0.55) * 0.25;
      if (x * sd < -0.3) x = sd * (-0.3 + (x * sd + 0.3) * 0.3);
      const tp = y > 0 ? 1 - 0.38 * y : 1; x *= tp; z *= tp; p.setXYZ(i, x, y, z);
    }
    g.computeVertexNormals();
    const lung = add(resp, g, lm, V(0.085 * sd, 1.335, 0.015), [sd > 0 ? 0.06 : 0.066, 0.115, 0.07]);
    lung.renderOrder = 3; lungs.push(lung);
  }
  const tm = mat(resp, { color: '#dfe8f2', roughness: 0.4, emissive: '#203040', emissiveIntensity: 0.4 });
  tube(resp, tm, [V(0, 1.57, 0.05), V(0, 1.49, 0.04), V(0, 1.42, 0.03)], 0.0105, 20);
  for (let i = 0; i < 9; i++) { const r = new THREE.Mesh(new THREE.TorusGeometry(0.0115, 0.0022, 6, 20), tm); r.position.set(0, 1.56 - i * 0.015, 0.048 - i * 0.002); r.rotation.x = Math.PI / 2; resp.group.add(r); }
  // larynx
  ellipsoid(resp, tm, V(0, 1.575, 0.052), [0.017, 0.015, 0.014]);
  const bm = mat(resp, { color: '#f4dfe4', roughness: 0.4, emissive: '#402030', emissiveIntensity: 0.35 });
  const alvM = mat(resp, { color: '#ff9fb4', emissive: '#ff4f7a', emissiveIntensity: 0.6 });
  const R = rng(5); const airCurves = [];
  for (const [sd] of SIDES) {
    const start = V(0, 1.42, 0.03), b1 = V(0.05 * sd, 1.38, 0.022);
    cyl(resp, bm, start, b1, 0.007);
    airCurves.push(new THREE.CatmullRomCurve3([V(0, 1.6, 0.055), V(0, 1.5, 0.04), start, b1, V(0.08 * sd, 1.33, 0.02)]));
    const tips = [];
    const branch = (s0, dir, len, r, d) => {
      const e = s0.clone().addScaledVector(dir, len); cyl(resp, bm, s0, e, r, r * 0.8);
      if (d === 0) { tips.push(e); return; }
      for (const sg of [1, -1]) { const ax = V(R() - 0.5, R() - 0.5, R() - 0.5).normalize(); const nd = dir.clone().applyAxisAngle(ax, (0.5 + R() * 0.3) * sg).normalize(); branch(e, nd, len * 0.72, r * 0.72, d - 1); }
    };
    branch(b1, V(0.6 * sd, -1, 0).normalize(), 0.04, 0.0055, 4);
    const inst = new THREE.InstancedMesh(SPH_LO, alvM, tips.length * 5); const m4 = new THREE.Matrix4(); let n = 0;
    for (const tp of tips) for (let j = 0; j < 5; j++) { m4.compose(tp.clone().add(V((R() - 0.5) * 0.012, (R() - 0.5) * 0.012, (R() - 0.5) * 0.012)), new THREE.Quaternion(), V(0.0045, 0.0045, 0.0045)); inst.setMatrixAt(n++, m4); }
    resp.group.add(inst);
  }
  const dm = mat(resp, { color: '#c95656', roughness: 0.5, emissive: '#401010', emissiveIntensity: 0.4, side: THREE.DoubleSide, opacity: 0.85 });
  diaphragm = add(resp, new THREE.SphereGeometry(1, 40, 20, 0, Math.PI * 2, 0, Math.PI * 0.42), dm, V(0, 1.18, 0.0), [0.165, 0.06, 0.11]);
  flow(resp, airCurves, 10, '#bff3ff', 0.03, 0.2);
}

// ================= DIGESTIVE =================
const dig = makeSys('digestive');
{
  const em = mat(dig, { color: '#e79a7d', roughness: 0.5, emissive: '#3a140a', emissiveIntensity: 0.4 });
  const eso = tube(dig, em, [V(0, 1.58, 0.03), V(0, 1.5, 0.01), V(0.004, 1.38, 0.0), V(0.012, 1.26, 0.005), V(0.03, 1.2, 0.025), V(0.05, 1.19, 0.035)], 0.008, 40).userData.curve;
  const sm = mat(dig, { color: '#f0a07e', roughness: 0.45, emissive: '#4a1a0a', emissiveIntensity: 0.45, opacity: 0.88 });
  const sto = tube(dig, sm, [V(0.05, 1.19, 0.035), V(0.09, 1.19, 0.045), V(0.105, 1.14, 0.055), V(0.08, 1.1, 0.065), V(0.035, 1.1, 0.065), V(-0.005, 1.115, 0.055)], 0.03, 40, 16).userData.curve;
  ellipsoid(dig, sm, V(0.078, 1.2, 0.04), [0.036, 0.034, 0.034]);
  const liv = mat(dig, { color: '#8e3424', roughness: 0.4, emissive: '#2a0804', emissiveIntensity: 0.5 });
  ellipsoid(dig, liv, V(-0.055, 1.185, 0.035), [0.105, 0.05, 0.07], [0, 0, -0.25]);
  ellipsoid(dig, liv, V(0.02, 1.2, 0.05), [0.05, 0.025, 0.05], [0, 0, -0.1]);
  ellipsoid(dig, mat(dig, { color: '#4caf50', emissive: '#103a10', emissiveIntensity: 0.5 }), V(-0.04, 1.14, 0.078), [0.011, 0.016, 0.011]);
  const pm = mat(dig, { color: '#f2c27a', roughness: 0.6, emissive: '#3a2008', emissiveIntensity: 0.4 });
  capsule(dig, pm, V(-0.02, 1.115, 0.0), V(0.09, 1.13, -0.01), 0.013);
  const si = [V(-0.005, 1.115, 0.055), V(-0.03, 1.09, 0.06)];
  for (let r = 0; r < 6; r++) { const y = 1.075 - r * 0.026; const dir = r % 2 ? -1 : 1; for (let k = 0; k <= 6; k++) si.push(V(dir * (-0.075 + k * 0.025), y + 0.007 * Math.sin(k * 1.7 + r), 0.055 + 0.022 * Math.sin(k * 2.1 + r * 1.3))); }
  si.push(V(-0.09, 0.93, 0.045));
  const sic = tube(dig, mat(dig, { color: '#f1b08e', roughness: 0.5, emissive: '#3a1408', emissiveIntensity: 0.45 }), si, 0.0115, 420, 8).userData.curve;
  const lim = mat(dig, { color: '#c97a58', roughness: 0.55, emissive: '#2a0c04', emissiveIntensity: 0.4, opacity: 0.9 });
  const li = [V(-0.095, 0.925, 0.045), V(-0.11, 1.0, 0.045), V(-0.11, 1.09, 0.045), V(-0.07, 1.13, 0.075), V(0.04, 1.13, 0.08), V(0.11, 1.1, 0.045), V(0.115, 1.0, 0.035), V(0.085, 0.935, 0.035), V(0.03, 0.915, 0.0), V(0, 0.88, -0.035)];
  const lic = tube(dig, lim, li, 0.02, 120, 14).userData.curve;
  for (let i = 1; i < 30; i++) { const p = lic.getPointAt(i / 30); const t = lic.getTangentAt(i / 30); const r = new THREE.Mesh(new THREE.TorusGeometry(0.02, 0.003, 6, 18), lim); r.position.copy(p); r.quaternion.setFromUnitVectors(V(0, 0, 1), t); dig.group.add(r); }
  flow(dig, [eso, sto], 6, '#ffe08a', 0.032, 0.08);
  flow(dig, [sic], 40, '#ffd27a', 0.022, 0.06);
  flow(dig, [lic], 12, '#c8a070', 0.026, 0.04);
}

// ================= URINARY =================
const uri = makeSys('urinary');
{
  const km = mat(uri, { color: '#9b2c3c', roughness: 0.4, emissive: '#3a0610', emissiveIntensity: 0.6 });
  const curves = [];
  for (const [sd] of SIDES) {
    const g = new THREE.SphereGeometry(1, 40, 30); const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { let x = p.getX(i); const y = p.getY(i); if (x * sd < 0) x *= 1 - 0.55 * Math.exp(-y * y * 6); p.setX(i, x); }
    g.computeVertexNormals();
    const pos = V(0.068 * sd, sd > 0 ? 1.08 : 1.065, -0.05);
    add(uri, g, km, pos, [0.03, 0.052, 0.022], [0, 0, 0.12 * sd]);
    const hilum = pos.clone().add(V(-0.018 * sd, -0.005, 0.005));
    const um = mat(uri, { color: '#f7e08a', emissive: '#5a4808', emissiveIntensity: 0.5 });
    const c = tube(uri, um, [hilum, V(0.05 * sd, 1.0, -0.03), V(0.04 * sd, 0.93, 0.0), V(0.015 * sd, 0.905, 0.035)], 0.004, 30, 6).userData.curve; curves.push(c);
    const am = mat(uri, { color: '#e2333b', emissive: '#5a0a10', emissiveIntensity: 0.6 });
    tube(uri, am, [V(0.01 * sd, 1.07, -0.035), hilum.clone().add(V(0, 0.008, 0))], 0.004, 8, 6);
    tube(uri, mat(uri, { color: '#2f6bff', emissive: '#0a1a5a', emissiveIntensity: 0.6 }), [V(-0.012, 1.06, -0.03), hilum.clone().add(V(0, -0.006, 0.004))], 0.0045, 8, 6);
    // adrenal caps belong to endocrine; inner cortex glow:
    const inner = mat(uri, { color: '#ffb0b8', emissive: '#ff5070', emissiveIntensity: 0.5, opacity: 0.6 });
    ellipsoid(uri, inner, pos.clone().add(V(0.004 * sd, 0, 0.008)), [0.016, 0.034, 0.012]);
  }
  ellipsoid(uri, mat(uri, { color: '#e9c45a', emissive: '#4a3404', emissiveIntensity: 0.5, opacity: 0.85 }), V(0, 0.905, 0.045), [0.03, 0.026, 0.026]);
  tube(uri, mat(uri, { color: '#e9c45a' }), [V(0, 0.88, 0.045), V(0, 0.85, 0.045)], 0.003, 4);
  cyl(uri, mat(uri, { color: '#c03040', emissive: '#4a0810', emissiveIntensity: 0.5, opacity: 0.5 }), V(0.012, 1.15, -0.035), V(0.01, 0.98, -0.03), 0.009);
  flow(uri, curves, 8, '#fff07a', 0.026, 0.05);
}

// ================= ENDOCRINE =================
const endo = makeSys('endocrine');
const glands = [];
{
  const gm = mat(endo, { color: '#ffcf5a', emissive: '#ff9f10', emissiveIntensity: 1.1, roughness: 0.3 });
  const G = (pos, r, rot, haloSize = 0.09) => { ellipsoid(endo, gm, pos, r, rot); glands.push(halo(endo, pos, '#ffbf40', haloSize)); };
  G(V(0, 1.632, 0.012), [0.008, 0.007, 0.008], null, 0.07); // pituitary
  G(V(0, 1.665, -0.03), [0.005, 0.005, 0.006], null, 0.05); // pineal
  ellipsoid(endo, mat(endo, { color: '#ffb36b', emissive: '#a05a10', emissiveIntensity: 0.6, opacity: 0.6 }), V(0, 1.646, 0.006), [0.014, 0.01, 0.014]); // hypothalamus
  for (const sd of [1, -1]) {
    ellipsoid(endo, gm, V(0.014 * sd, 1.5, 0.046), [0.011, 0.02, 0.008], [0, 0, -0.25 * sd]);
    ellipsoid(endo, gm, V(0.068 * sd, 1.118, -0.05), [0.018, 0.012, 0.012], [0, 0, 0.4 * sd]);
    glands.push(halo(endo, V(0.068 * sd, 1.12, -0.05), '#ffbf40', 0.08));
  }
  cyl(endo, gm, V(-0.004, 1.5, 0.05), V(0.004, 1.5, 0.05), 0.006);
  glands.push(halo(endo, V(0, 1.5, 0.046), '#ffbf40', 0.11));
  G(V(0, 1.41, 0.06), [0.022, 0.03, 0.01], null, 0.08); // thymus
  capsule(endo, gm, V(-0.02, 1.115, 0.0), V(0.09, 1.13, -0.01), 0.012);
  glands.push(halo(endo, V(0.035, 1.12, 0.0), '#ffbf40', 0.14));
  // hormones drift from glands into the body
  const R = rng(21); const curves = [];
  const srcs = [V(0, 1.632, 0.012), V(0, 1.5, 0.046), V(0.068, 1.118, -0.05), V(-0.068, 1.118, -0.05), V(0.035, 1.12, 0.0)];
  for (const s0 of srcs) for (let i = 0; i < 6; i++) { const d = V(R() - 0.5, R() - 0.65, R() - 0.5).normalize(); curves.push(new THREE.CatmullRomCurve3([s0, s0.clone().addScaledVector(d, 0.08).add(V(0, 0.02, 0)), s0.clone().addScaledVector(d, 0.2 + R() * 0.25)])); }
  flow(endo, curves, 3, '#ffe9a0', 0.024, 0.06);
}

// ================= IMMUNE / LYMPHATIC =================
const imm = makeSys('immune');
const germs = [];
{
  const nm = mat(imm, { color: '#5cf09a', emissive: '#10a050', emissiveIntensity: 1.0, roughness: 0.35 });
  const vm = mat(imm, { color: '#7ff5b2', emissive: '#0f7a3a', emissiveIntensity: 0.8, opacity: 0.85 });
  const R = rng(9); const curves = [];
  const cluster = (c, n, spread) => { for (let i = 0; i < n; i++) ellipsoid(imm, nm, c.clone().add(V((R() - 0.5) * spread, (R() - 0.5) * spread, (R() - 0.5) * spread)), [0.008, 0.007, 0.007]); };
  const duct = [V(0.0, 1.0, -0.04), V(0.005, 1.2, -0.045), V(0.01, 1.38, -0.04), V(0.03, 1.45, 0.0), V(0.06, 1.45, 0.02)];
  curves.push(tube(imm, vm, duct, 0.0035, 40, 6).userData.curve);
  for (const [sd, k] of SIDES) {
    cluster(V(0.04 * sd, 1.52, 0.02), 5, 0.03); cluster(V(0.15 * sd, 1.36, 0.0), 6, 0.035); cluster(V(0.07 * sd, 0.88, 0.05), 6, 0.035); cluster(V(0.025 * sd, 1.0, 0.02), 4, 0.04);
    ellipsoid(imm, nm, V(0.022 * sd, 1.565, 0.055), [0.008, 0.012, 0.006]);
    curves.push(tube(imm, vm, [J['ha' + k], J['wr' + k].clone().add(V(0, 0, 0.02)), J['el' + k].clone().add(V(0, 0, 0.025)), V(0.15 * sd, 1.36, 0.0), V(0.06 * sd, 1.45, 0.02)], 0.0025, 50, 6).userData.curve);
    curves.push(tube(imm, vm, [J['toe' + k], J['an' + k].clone().add(V(0, 0, 0.03)), J['kn' + k].clone().add(V(0, 0, 0.035)), V(0.07 * sd, 0.88, 0.05), V(0.0, 1.0, -0.04)], 0.003, 60, 6).userData.curve);
    curves.push(tube(imm, vm, [V(0.05 * sd, 1.66, 0.06), V(0.05 * sd, 1.58, 0.04), V(0.04 * sd, 1.52, 0.02), V(0.03 * sd, 1.46, 0.02)], 0.0022, 20, 6).userData.curve);
  }
  ellipsoid(imm, mat(imm, { color: '#8e44ad', emissive: '#3a0a5a', emissiveIntensity: 0.6 }), V(0.105, 1.14, -0.035), [0.028, 0.05, 0.02], [0, 0, 0.3]);
  ellipsoid(imm, mat(imm, { color: '#f5a3c0', emissive: '#5a1a3a', emissiveIntensity: 0.5 }), V(0, 1.41, 0.06), [0.022, 0.03, 0.01]);
  flow(imm, curves, 8, '#ffffff', 0.028, 0.12);
  // germs drifting into an armpit node and getting destroyed
  const gmM = mat(imm, { color: '#b03cff', emissive: '#6a10c0', emissiveIntensity: 1.0 });
  const spikeGeo = new THREE.IcosahedronGeometry(1, 0);
  for (let i = 0; i < 6; i++) { const g = add(imm, spikeGeo, gmM, V(0, 0, 0), [0.008, 0.008, 0.008]); g.userData.phase = i / 6; g.userData.side = i % 2 ? 1 : -1; germs.push(g); }
  updaters.push({ s: imm, fn: (t) => {
    for (const g of germs) {
      const u = (t * 0.18 + g.userData.phase) % 1; const sd = g.userData.side;
      const from = V(0.32 * sd, 1.5 + g.userData.phase * 0.1, 0.15), to = V(0.15 * sd, 1.36, 0.0);
      g.position.copy(lerpV(from, to, Math.min(1, u * 1.4))); const s = u < 0.7 ? 0.009 : 0.009 * (1 - (u - 0.7) / 0.3);
      g.scale.setScalar(Math.max(0.0001, s)); g.rotation.set(t * 2 + u * 5, t * 3, 0);
    }
  } });
}

// ================= SKIN (cross-section block) =================
const skin = makeSys('skin');
const SKIN_POS = V(0.62, 1.02, 0.0);
{
  const grp = new THREE.Group(); grp.position.copy(SKIN_POS); grp.rotation.y = -0.45; skin.group.add(grp);
  const local = { group: grp, mats: skin.mats };
  const w = 0.3, d = 0.2;
  const layer = (h, y, color, emi, op) => { const m = mat(skin, { color, emissive: emi, emissiveIntensity: 0.35, roughness: 0.6, opacity: op }); add(local, new THREE.BoxGeometry(w, h, d), m, V(0, y, 0)).renderOrder = 4; return m; };
  layer(0.09, 0.045, '#f6d37e', '#4a3a08', 0.55);
  layer(0.085, 0.1325, '#ea9a90', '#4a1810', 0.5);
  layer(0.018, 0.184, '#f1c3a0', '#4a2a18', 0.85);
  const R = rng(4);
  const fat = mat(skin, { color: '#ffe08a', emissive: '#6a5010', emissiveIntensity: 0.4 });
  for (let i = 0; i < 28; i++) ellipsoid(local, fat, V((R() - 0.5) * 0.27, 0.015 + R() * 0.06, (R() - 0.5) * 0.17), [0.017, 0.014, 0.017]);
  const hair = mat(skin, { color: '#3a2418', roughness: 0.5 });
  const bulb = mat(skin, { color: '#b5651d', emissive: '#3a1a05', emissiveIntensity: 0.4 });
  for (let i = 0; i < 5; i++) { const x = -0.11 + i * 0.055, z = (R() - 0.5) * 0.1; cyl(local, hair, V(x, 0.1, z), V(x + 0.03, 0.29, z), 0.0025, 0.0012); ellipsoid(local, bulb, V(x, 0.098, z), [0.008, 0.012, 0.008]); }
  const sw = mat(skin, { color: '#7fd8ff', emissive: '#2080c0', emissiveIntensity: 0.7 });
  const coil = []; for (let i = 0; i <= 40; i++) { const a = i * 0.6; coil.push(V(0.09 + Math.cos(a) * 0.012, 0.1 + i * 0.0006, 0.04 + Math.sin(a) * 0.012)); }
  coil.push(V(0.1, 0.15, 0.04), V(0.1, 0.195, 0.04)); tube(local, sw, coil, 0.0028, 160, 6);
  tube(local, mat(skin, { color: '#e2333b', emissive: '#6a0a10', emissiveIntensity: 0.6 }), [V(-0.15, 0.095, 0.03), V(-0.05, 0.1, 0.035), V(0.05, 0.092, 0.028), V(0.15, 0.097, 0.03)], 0.006, 30);
  tube(local, mat(skin, { color: '#2f6bff', emissive: '#0a1a5a', emissiveIntensity: 0.6 }), [V(-0.15, 0.088, -0.035), V(-0.05, 0.093, -0.03), V(0.05, 0.086, -0.035), V(0.15, 0.09, -0.032)], 0.0065, 30);
  tube(local, mat(skin, { color: '#ffcf6b', emissive: '#ffb020', emissiveIntensity: 1 }), [V(-0.15, 0.07, 0.0), V(-0.06, 0.12, 0.0), V(-0.03, 0.17, 0.01)], 0.0028, 30);
  ellipsoid(local, mat(skin, { color: '#ffcf6b', emissive: '#ffb020', emissiveIntensity: 1 }), V(-0.03, 0.172, 0.01), [0.007, 0.006, 0.007]);
  const sweat = halo(local, V(0.1, 0.205, 0.04), '#9fe8ff', 0.04);
  updaters.push({ s: skin, fn: (t) => { const u = (t * 0.5) % 1; sweat.position.y = 0.2 + u * 0.03; sweat.material.opacity = (1 - u) * skin.opacity; } });
}

// ================= REPRODUCTIVE =================
const repro = makeSys('reproductive');
{
  const gm = mat(repro, { color: '#e3a1ff', emissive: '#9a30d0', emissiveIntensity: 0.9, roughness: 0.35 });
  const R = rng(31); const curves = [];
  for (const sd of [1, -1]) {
    const p = V(0.055 * sd, 0.92, 0.03); ellipsoid(repro, gm, p, [0.015, 0.011, 0.011]); halo(repro, p, '#d070ff', 0.1);
    tube(repro, mat(repro, { color: '#f0c4ff', emissive: '#6a2090', emissiveIntensity: 0.5, opacity: 0.8 }), [p, V(0.04 * sd, 0.95, 0.04), V(0.015 * sd, 0.94, 0.04)], 0.003, 16, 6);
    for (let i = 0; i < 8; i++) { const d = V((R() - 0.5) * 0.8, 0.6 + R(), (R() - 0.5) * 0.6).normalize(); curves.push(new THREE.CatmullRomCurve3([p, p.clone().addScaledVector(d, 0.12), p.clone().addScaledVector(d, 0.3 + R() * 0.3).add(V(0, 0.15, 0))])); }
  }
  flow(repro, curves, 3, '#f0b0ff', 0.026, 0.07);
}

// ---------- chapter configuration ----------
// opacity of every system per chapter
const VIS = {
  intro: { shell: 1, skeletal: 0.35, nervous: 0.9, circulatory: 0.55, respiratory: 0.45, digestive: 0.45 },
  nervous: { shell: 1, nervous: 1, skeletal: 0.1 },
  skeletal: { shell: 0.7, skeletal: 1 },
  muscular: { shell: 0.6, muscular: 1, skeletal: 0.3 },
  circulatory: { shell: 1, circulatory: 1, skeletal: 0.08 },
  respiratory: { shell: 1, respiratory: 1, skeletal: 0.12 },
  digestive: { shell: 1, digestive: 1, skeletal: 0.08 },
  urinary: { shell: 1, urinary: 1, skeletal: 0.15 },
  endocrine: { shell: 1, endocrine: 1, nervous: 0.18 },
  immune: { shell: 1, immune: 1, skeletal: 0.08 },
  skin: { shell: 1, skin: 1, skinMix: 1 },
  reproductive: { shell: 1, reproductive: 1, skeletal: 0.15 },
  outro: { shell: 1, nervous: 0.85, skeletal: 0.25, circulatory: 0.6, respiratory: 0.45, digestive: 0.45, urinary: 0.6, endocrine: 0.8, immune: 0.55 },
};
// camera: from/to = [tx, ty, tz, distance, elevationDeg]; az0 in degrees; azs = degrees per second
const CAM = {
  intro: { from: [0, 1.0, 0, 3.6, 4], to: [0, 1.05, 0, 3.0, 8], az0: -40, azs: 14 },
  nervous: { from: [0, 1.65, 0, 0.55, 12], to: [0, 1.15, 0, 2.7, 6], az0: 30, azs: -9 },
  skeletal: { from: [0, 1.0, 0, 3.0, 5], to: [0, 1.38, 0, 1.15, 8], az0: -30, azs: 8 },
  muscular: { from: [0, 1.1, 0, 2.6, 5], to: [0.2, 1.22, 0, 1.05, 6], az0: 25, azs: 5 },
  circulatory: { from: [0.025, 1.32, 0.05, 0.55, 8], to: [0, 1.0, 0, 2.9, 5], az0: -25, azs: 8 },
  respiratory: { from: [0, 1.4, 0, 1.0, 8], to: [0, 1.34, 0, 0.72, 10], az0: 20, azs: -6 },
  digestive: { from: [0, 1.25, 0, 1.25, 6], to: [0, 1.06, 0.03, 0.85, 12], az0: -20, azs: 5 },
  urinary: { from: [0, 1.0, -0.02, 1.15, 8], to: [0, 1.0, -0.02, 0.8, 10], az0: 150, azs: 6 },
  endocrine: { from: [0, 1.62, 0, 0.5, 8], to: [0, 1.3, 0, 1.6, 5], az0: 40, azs: -8 },
  immune: { from: [0, 1.15, 0, 2.4, 5], to: [0.06, 1.3, 0, 1.35, 6], az0: -30, azs: 7 },
  skin: { from: [0.25, 1.15, 0, 1.6, 5], to: [0.6, 1.12, 0.0, 0.7, 14], az0: 10, azs: 2 },
  reproductive: { from: [0, 1.0, 0, 1.3, 6], to: [0, 0.98, 0, 0.9, 8], az0: -15, azs: 6 },
  outro: { from: [0, 1.0, 0, 1.8, 6], to: [0, 1.0, 0, 3.6, 8], az0: 0, azs: 12 },
};
// labels: [text, sub, x, y, z, appearAt(seconds into chapter)]
const LABELS = {
  nervous: [['Cerebrum', 'thinking · memory · movement', 0.04, 1.71, 0.05, 2.5], ['Cerebellum', 'balance', 0, 1.6, -0.09, 6.5], ['Brain stem', 'breathing · heartbeat', 0, 1.6, -0.03, 10], ['Spinal cord', '', 0, 1.25, -0.07, 14.5], ['Nerves', 'signals up to 120 m/s', 0.27, 1.06, 0, 17]],
  skeletal: [['Skull', 'protects the brain', 0.06, 1.7, 0.06, 4], ['Rib cage', 'guards heart & lungs', 0.12, 1.33, 0.07, 6], ['Spine', '33 vertebrae', 0, 1.15, -0.07, 8.5], ['Femur', 'longest bone · makes blood cells', 0.095, 0.7, 0.01, 11.5]],
  muscular: [['Biceps', 'contracts to bend the arm', 0.23, 1.3, 0.04, 6], ['Triceps', 'relaxes as its partner', 0.24, 1.25, -0.04, 7.5], ['Pectorals', '', -0.08, 1.38, 0.11, 3], ['Quadriceps', '', -0.1, 0.72, 0.06, 4]],
  circulatory: [['Heart', '~100,000 beats a day', 0.025, 1.32, 0.09, 1.5], ['Arteries', 'oxygen-rich blood', 0.12, 1.455, 0.012, 7], ['Veins', 'return blood to the heart', -0.13, 0.7, 0.03, 10.5], ['Aorta', 'largest artery', 0.02, 1.2, -0.04, 5]],
  respiratory: [['Trachea', 'windpipe', 0, 1.5, 0.05, 3], ['Lungs', '', -0.11, 1.38, 0.04, 5], ['Diaphragm', 'pulls air in', 0.1, 1.2, 0.08, 8], ['Alveoli', 'oxygen ↔ CO₂ exchange', 0.1, 1.27, 0.03, 11.5]],
  digestive: [['Esophagus', '', 0.004, 1.42, 0.01, 2.5], ['Stomach', 'acid + enzymes', 0.1, 1.17, 0.07, 4.5], ['Small intestine', 'absorbs nutrients', -0.05, 1.0, 0.08, 8], ['Liver', 'bile · filters toxins', -0.1, 1.2, 0.06, 11], ['Large intestine', 'absorbs water', 0.11, 1.03, 0.05, 14]],
  urinary: [['Kidneys', 'filter 180 L of blood a day', -0.07, 1.08, -0.07, 2.5], ['Ureters', '', 0.045, 0.97, -0.02, 8], ['Bladder', 'stores urine', 0, 0.9, 0.06, 10]],
  endocrine: [['Pituitary gland', 'releases growth hormone', 0, 1.632, 0.015, 6], ['Thyroid', 'metabolism', 0.015, 1.5, 0.05, 12.5], ['Adrenal glands', 'fight or flight', -0.068, 1.12, -0.05, 15], ['Pancreas', 'blood sugar', 0.07, 1.125, 0.0, 18]],
  immune: [['Lymph nodes', 'filter & trap germs', 0.15, 1.36, 0.0, 6], ['Spleen', '', 0.11, 1.14, -0.03, 9.5], ['Thymus', 'trains T-cells', 0, 1.42, 0.06, 11], ['Germs', 'caught in the nodes', 0.28, 1.49, 0.14, 4]],
  skin: [['Epidermis', 'waterproof barrier', 0.56, 1.205, 0.06, 4.5], ['Dermis', 'nerves · sweat glands · hair roots', 0.66, 1.15, 0.08, 8], ['Hypodermis', 'fat keeps you warm', 0.62, 1.06, 0.09, 12], ['Sweat gland', 'cools the body', 0.68, 1.12, 0.06, 16]],
  reproductive: [['Ovaries / Testes', 'make reproductive cells', 0.055, 0.92, 0.03, 3], ['Hormones', 'estrogen · testosterone', -0.12, 1.1, 0.04, 7]],
};
const FACTS = {
  nervous: [['86 billion', 'neurons in the brain'], ['120 m/s', 'top speed of nerve signals']],
  skeletal: [['206', 'bones in the adult body'], ['~0.5 trillion', 'blood cells made by marrow each day']],
  muscular: [['600+', 'muscles in the body'], ['~40%', 'of body weight is muscle']],
  circulatory: [['100,000', 'heartbeats every day'], ['100,000 km', 'of blood vessels']],
  respiratory: [['~20,000', 'breaths a day'], ['~480 million', 'alveoli in the lungs']],
  digestive: [['~7 m', 'long small intestine'], ['24–72 h', 'for food to pass through']],
  urinary: [['180 L', 'of blood filtered daily'], ['~1.5 L', 'of urine made per day']],
  endocrine: [['50+', 'different hormones'], ['Pituitary', 'the "master gland"']],
  immune: [['~600', 'lymph nodes'], ['Billions', 'of white blood cells on patrol']],
  skin: [['~2 m²', 'of skin on an adult'], ['Every ~4 weeks', 'the epidermis renews']],
  reproductive: [['Puberty', 'typically ages 8–14'], ['Hormones', 'guide growth & maturity']],
};

// ---------- DOM ----------
const $ = (id) => document.getElementById(id);
const labelEls = []; let curChapter = -1;
function setupChapter(i) {
  const ch = TL.chapters[i]; curChapter = i;
  document.body.style.setProperty('--accent', ch.color);
  $('num').textContent = ch.num ? `SYSTEM ${ch.num} / 11` : '';
  $('title').textContent = ch.num ? ch.title : '';
  $('bar').style.display = ch.num ? '' : 'none';
  $('facts').innerHTML = (FACTS[ch.id] || []).map(([b, s]) => `<div class="fact"><b>${b}</b><span>${s}</span></div>`).join('');
  $('labels').innerHTML = ''; labelEls.length = 0;
  for (const L of LABELS[ch.id] || []) {
    const el = document.createElement('div'); el.className = 'label';
    el.innerHTML = `<div class="dot"></div><div class="line"></div><div class="txt">${L[0]}${L[1] ? `<small>${L[1]}</small>` : ''}</div>`;
    $('labels').appendChild(el); labelEls.push({ el, def: L });
  }
}

// ---------- per-frame ----------
const ALL = ['nervous', 'skeletal', 'muscular', 'circulatory', 'respiratory', 'digestive', 'urinary', 'endocrine', 'immune', 'skin', 'reproductive'];
function camState(i, lt) {
  const ch = TL.chapters[i]; const c = CAM[ch.id]; const p = ease(clamp(lt / ch.dur));
  const v = c.from.map((a, k) => a + (c.to[k] - a) * p);
  return { tx: v[0], ty: v[1], tz: v[2], d: v[3], e: v[4], az: c.az0 + c.azs * lt };
}
const proj = new THREE.Vector3();
window.renderAt = (t) => {
  let i = TL.chapters.findIndex((c) => t < c.start + c.dur); if (i < 0) i = TL.chapters.length - 1;
  const ch = TL.chapters[i]; const lt = t - ch.start;
  if (i !== curChapter) setupChapter(i);
  const prevId = i > 0 ? TL.chapters[i - 1].id : ch.id; const k = i > 0 ? smooth(0, 1.4, lt) : 1;
  const vis = (id, key) => (VIS[id][key] ?? 0);
  for (const s of ALL) setSysOpacity(systems[s], vis(prevId, s) + (vis(ch.id, s) - vis(prevId, s)) * k);
  const shellO = vis(prevId, 'shell') + (vis(ch.id, 'shell') - vis(prevId, 'shell')) * k;
  shellMat.uniforms.uOpacity.value = shellO; shell.group.visible = shellO > 0.01;
  const mix = vis(prevId, 'skinMix') + (vis(ch.id, 'skinMix') - vis(prevId, 'skinMix')) * k;
  shellMat.uniforms.uMix.value = mix * 0.92; shellMat.depthWrite = mix > 0.7;

  // camera with smooth hand-over from the previous chapter
  let cs = camState(i, lt);
  if (i > 0 && lt < 1.8) {
    const ps = camState(i - 1, TL.chapters[i - 1].dur); const b = smooth(0, 1.8, lt);
    const dAz = ((cs.az - ps.az) % 360 + 540) % 360 - 180;
    cs = { tx: ps.tx + (cs.tx - ps.tx) * b, ty: ps.ty + (cs.ty - ps.ty) * b, tz: ps.tz + (cs.tz - ps.tz) * b, d: ps.d + (cs.d - ps.d) * b, e: ps.e + (cs.e - ps.e) * b, az: ps.az + dAz * b };
  }
  const az = cs.az * Math.PI / 180, el = cs.e * Math.PI / 180;
  camera.position.set(cs.tx + cs.d * Math.cos(el) * Math.sin(az), cs.ty + cs.d * Math.sin(el), cs.tz + cs.d * Math.cos(el) * Math.cos(az));
  camera.lookAt(cs.tx, cs.ty, cs.tz);
  const shift = ch.id === 'intro' ? 230 * (1 - smooth(5.6, 7.2, lt)) : ch.id === 'outro' ? 260 * smooth(ch.dur - 6, ch.dur - 4.5, lt) : 0;
  camera.setViewOffset(W, H, -shift, 0, W, H);
  camera.updateMatrixWorld();

  // physiology animations
  const beat = Math.pow(Math.max(0, Math.sin(t * Math.PI * 2 * 1.15)), 6);
  heart.scale.setScalar(1 + 0.12 * beat);
  const breath = 0.5 - 0.5 * Math.cos(t * Math.PI * 2 / 4.2);
  for (const l of lungs) { l.scale.x = (l.position.x > 0 ? 0.06 : 0.066) * (1 + 0.1 * breath); l.scale.y = 0.115 * (1 + 0.07 * breath); l.scale.z = 0.07 * (1 + 0.1 * breath); }
  diaphragm.position.y = 1.18 - 0.02 * breath;
  const flex = 0.5 - 0.5 * Math.cos(t * Math.PI * 2 / 2.4);
  for (const b of biceps) { b.scale.x = 0.03 * (1 + 0.45 * flex); b.scale.z = 0.032 * (1 + 0.45 * flex); }
  muscular.mats[0].emissiveIntensity = 0.5 + 0.6 * flex;
  glands.forEach((g, j) => { const s = 1 + 0.35 * Math.sin(t * 3 + j); g.scale.set(g.userData.s0 ??= g.scale.x, g.userData.s0, 1); g.scale.multiplyScalar(s); });
  for (const u of updaters) if (!u.s || u.s.group.visible) u.fn(t);

  // labels
  for (const { el, def } of labelEls) {
    const a = smooth(def[5], def[5] + 0.6, lt) * (1 - smooth(ch.dur - 0.9, ch.dur - 0.2, lt));
    proj.set(def[2], def[3], def[4]).project(camera);
    const sx = (proj.x + 1) / 2 * W, sy = (1 - proj.y) / 2 * H;
    const vis2 = a > 0.01 && proj.z < 1 && sx > 30 && sx < W - 30 && sy > 30 && sy < H - 30;
    el.style.display = vis2 ? 'flex' : 'none';
    if (!vis2) continue;
    const left = sx < W / 2; el.classList.toggle('left', left);
    el.style.opacity = a;
    el.style.transform = `translate(${left ? `calc(${sx + 5}px - 100%)` : `${sx - 5}px`}, calc(${sy}px - 50%))`;
  }
  // HUD
  const hudA = ch.num ? smooth(0.3, 1.2, lt) * (1 - smooth(ch.dur - 0.7, ch.dur - 0.1, lt)) : 0;
  $('chap').style.opacity = hudA; $('facts').style.opacity = ch.num ? smooth(2, 3, lt) * (1 - smooth(ch.dur - 0.7, ch.dur - 0.1, lt)) : 0;
  $('chap').style.transform = `translateX(${(1 - hudA) * -20}px)`;
  const s = ch.sentences.find((x) => t >= x.s && t < x.e);
  const subText = s ? s.text : '';
  if ($('sub').textContent !== subText) $('sub').textContent = subText;
  $('progfill').style.width = `${(t / TL.total) * 100}%`;
  const tc = $('titlecard'); tc.style.opacity = ch.id === 'intro' ? smooth(0.2, 1.0, lt) * (1 - smooth(5.6, 6.6, lt)) : 0;
  tc.style.transform = `translateY(${(1 - smooth(0.2, 1.2, lt)) * 20}px)`;
  const ec = $('endcard'); ec.style.opacity = ch.id === 'outro' ? smooth(ch.dur - 5.5, ch.dur - 4.5, lt) : 0;
  $('brand').style.opacity = (ch.id === 'intro' ? smooth(6, 7, lt) : 1) * (ch.id === 'outro' ? 1 - smooth(ch.dur - 5.5, ch.dur - 4.5, lt) : 1);
  $('sub').style.opacity = ch.id === 'intro' && lt < 6.2 ? 0 : 1;

  renderer.render(scene, camera);
};
await document.fonts.ready;
window.sceneReady = true;
