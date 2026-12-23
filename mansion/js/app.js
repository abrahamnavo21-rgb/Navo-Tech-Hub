/* Viewer for the building: camera, light, buttons. The building is in model.js. */
{
  const $ = (id) => document.getElementById(id);
  const canvas = $('view'), stage = $('stage'), notice = $('notice');
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // group: which pieces of the model belong to it. see: camera, then the point it looks at.
  const PARTS = [
    { id: 'screens', name: 'Openwork screens', group: ['front', 'back', 'left', 'right'], see: [-52, 17, 34, -38, 18, 0],
      text: 'Dark openwork panels hang between steel posts about 2 m in front of the glass. They shade the rooms and let the sea breeze through. The top row stands free above the roof, so you can see sky through it.' },
    { id: 'portal', name: 'Entrance portal', group: ['portal'], see: [-24, 12, 58, 0, 15, 5],
      text: 'Tall white columns carry a flat slab that pushes out past the screens to mark the front door. Open landings sit behind it. The plaque is a plain stand-in, not a copy of the official seal.' },
    { id: 'roof', name: 'Rooftop pavilion', group: ['roof'], see: [-46, 50, 58, 0, 30, -12],
      text: 'A long white pavilion set back on the roof. Slim columns hold a thin slab, and the ends of its beams show along the edge.' },
    { id: 'core', name: 'Main block', group: ['core'], see: [-78, 16, 56, -20, 16, -8],
      text: 'Five glazed storeys behind the screens, lifted on columns so the building seems to float. A large blank white wall closes each end.' },
    { id: 'terrace', name: 'Terrace and steps', group: ['terrace'], see: [-46, 26, 78, 0, 3, 14],
      text: 'A curved terrace with a pale teal edge. Drives sweep up from both sides, and wide steps drop to the forecourt, where a white wall carries a row of urns.' },
    { id: 'land', name: 'Grounds', group: ['land'], see: [-112, 30, 132, -20, 2, 30],
      text: 'Sloping lawn, hedges, red bougainvillea, bare flagpoles, street lamps and a hibiscus bed, placed as they appear in the photograph. Beyond the building the land falls to the sea.' },
  ];
  const VIEWS = {
    photo: [-88, 6.6, 125, -14.5, 10, 0],
    front: [0, 14, 190, 0, 15, 0],
    side: [-150, 16, -8, 0, 15, -14],
    back: [90, 34, -170, 0, 14, -14],
    top: [-70, 170, 130, 0, 0, 4],
    door: [-20, 7.5, 58, 1, 12.5, 0],
  };

  let renderer;
  try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true }); } catch (e) { renderer = null; }
  if (!renderer) {
    notice.textContent = 'This device or browser cannot show 3D. Try a newer browser.';
  } else start();

  function start() {
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.shadowMap.autoUpdate = false;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;

    const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(25, 1.5, 1, 3000);
    const { group, parts, mats, explode } = Mansion.buildMansion(THREE);
    scene.add(group);

    const sea = new THREE.Mesh(new THREE.CircleGeometry(2600, 48).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ roughness: 0.35 }));
    sea.position.y = -9;
    scene.add(sea);
    // Sky: a big ball, darker overhead than at the horizon.
    const sky = new THREE.Mesh(new THREE.SphereGeometry(2500, 24, 24), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { high: { value: new THREE.Color() }, low: { value: new THREE.Color() } },
      vertexShader: 'varying float h; void main(){ h = normalize(position).y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'uniform vec3 high; uniform vec3 low; varying float h; void main(){ gl_FragColor = vec4(mix(low, high, smoothstep(-0.02, 0.4, h)), 1.0);\n#include <colorspace_fragment>\n}',
    }));
    scene.add(sky);

    const hemi = new THREE.HemisphereLight(), sun = new THREE.DirectionalLight();
    sun.castShadow = true;
    sun.shadow.mapSize.set(4096, 4096);
    Object.assign(sun.shadow.camera, { left: -130, right: 130, top: 110, bottom: -110, near: 10, far: 500 });
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.12;
    scene.add(hemi, sun);
    scene.fog = new THREE.Fog(0xffffff, 500, 2400);

    function light(evening) {
      sky.material.uniforms.high.value.set(evening ? 0x14203f : 0x2f6cae);
      sky.material.uniforms.low.value.set(evening ? 0xe08a5c : 0x8fbbdc);
      scene.fog.color.set(evening ? 0xb0705a : 0x8fbbdc);
      sea.material.color.set(evening ? 0x27365a : 0x2b6496);
      hemi.color.set(evening ? 0x8f9fd0 : 0xdcebff);
      hemi.groundColor.set(evening ? 0x3a3040 : 0x8d8878);
      hemi.intensity = evening ? 0.9 : 1.5;
      sun.color.set(evening ? 0xff9a5c : 0xfff1d8);
      sun.intensity = evening ? 1.3 : 3.6;
      sun.position.set(...(evening ? [-190, 45, 90] : [-90, 170, 130]));
      mats.glass.emissive.set(evening ? 0xffb347 : 0);
      mats.glass.emissiveIntensity = evening ? 1.1 : 0;
      renderer.shadowMap.needsUpdate = true;
    }

    /* ---- Camera ---- */
    const target = new THREE.Vector3(), orbit = new THREE.Spherical(), v = new THREE.Vector3();
    let flight = null, queued = false, spinning = false, last = 0;

    function place([x, y, z, tx, ty, tz]) {
      target.set(tx, ty, tz);
      orbit.setFromVector3(v.set(x - tx, y - ty, z - tz));
    }
    function update() {
      orbit.radius = Math.min(420, Math.max(14, orbit.radius));
      orbit.phi = Math.min(1.72, Math.max(0.08, orbit.phi));
      target.set(Math.min(110, Math.max(-110, target.x)), Math.min(50, Math.max(0, target.y)), Math.min(110, Math.max(-60, target.z)));
      camera.position.setFromSpherical(orbit).add(target);
      camera.position.y = Math.max(camera.position.y, Mansion.groundHeight(camera.position.x, camera.position.z) + 1.7, 1);
      camera.lookAt(target);
    }
    function draw() { if (!queued) { queued = true; requestAnimationFrame(frame); } }
    function frame(now) {
      queued = false;
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (flight) {
        flight.t = Math.min(1, flight.t + dt / 1.1);
        const e = flight.t * flight.t * (3 - 2 * flight.t);
        target.lerpVectors(flight.a, flight.b, e);
        orbit.set(flight.r0 + (flight.r1 - flight.r0) * e, flight.p0 + (flight.p1 - flight.p0) * e, flight.h0 + (flight.h1 - flight.h0) * e);
        if (flight.t === 1) flight = null;
      } else if (spinning) orbit.theta += dt * 0.15;
      update();
      renderer.render(scene, camera);
      if (flight || spinning) draw();
    }
    function go(to) {
      const from = { a: target.clone(), r0: orbit.radius, p0: orbit.phi, h0: orbit.theta };
      place(to);
      if (!calm) {
        let h1 = orbit.theta;
        h1 += Math.round((from.h0 - h1) / (2 * Math.PI)) * 2 * Math.PI; // the short way round
        flight = { ...from, b: target.clone(), r1: orbit.radius, p1: orbit.phi, h1, t: 0 };
        last = performance.now();
      }
      draw();
    }
    const freed = () => { flight = null; press('[data-view]', null); draw(); };
    const press = (sel, on) => document.querySelectorAll(sel).forEach((b) => b.setAttribute('aria-pressed', b === on));

    const touches = new Map();
    let moved = 0;
    const spread = () => { const [a, b] = [...touches.values()]; return { d: Math.hypot(a.x - b.x, a.y - b.y), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; };
    function pan(dx, dy) {
      const k = (2 * orbit.radius * Math.tan((camera.fov * Math.PI) / 360)) / canvas.clientHeight;
      target.addScaledVector(v.setFromMatrixColumn(camera.matrix, 0), -dx * k).addScaledVector(v.setFromMatrixColumn(camera.matrix, 1), dy * k);
    }
    canvas.addEventListener('pointerdown', (e) => {
      if (!touches.size) moved = 0;
      touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener('pointermove', (e) => {
      const p = touches.get(e.pointerId);
      if (!p) return;
      const before = touches.size === 2 && spread(), dx = e.clientX - p.x, dy = e.clientY - p.y;
      p.x = e.clientX; p.y = e.clientY;
      moved += Math.abs(dx) + Math.abs(dy);
      if (before) {
        const after = spread();
        orbit.radius *= before.d / Math.max(1, after.d);
        pan(after.x - before.x, after.y - before.y);
      } else if (e.buttons & 2 || e.shiftKey) pan(dx, dy);
      else { orbit.theta -= dx * 0.006; orbit.phi -= dy * 0.005; }
      if (moved > 6) freed();
    });
    canvas.addEventListener('pointerup', (e) => {
      if (touches.size === 1 && moved <= 6) pick(e);
      touches.delete(e.pointerId);
    });
    canvas.addEventListener('pointercancel', (e) => touches.delete(e.pointerId));
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('wheel', (e) => { e.preventDefault(); orbit.radius *= Math.exp(Math.sign(e.deltaY) * Math.min(80, Math.abs(e.deltaY)) * 0.0015); freed(); }, { passive: false });
    canvas.addEventListener('keydown', (e) => {
      const act = { ArrowLeft: () => (orbit.theta -= 0.1), ArrowRight: () => (orbit.theta += 0.1), ArrowUp: () => (orbit.phi -= 0.06), ArrowDown: () => (orbit.phi += 0.06),
        '+': () => (orbit.radius *= 0.9), '=': () => (orbit.radius *= 0.9), '-': () => (orbit.radius *= 1.1) }[e.key];
      if (act) { e.preventDefault(); act(); freed(); }
    });

    /* ---- Parts ---- */
    const ray = new THREE.Raycaster();
    function pick(e) {
      const box = canvas.getBoundingClientRect();
      ray.setFromCamera(new THREE.Vector2(((e.clientX - box.left) / box.width) * 2 - 1, 1 - ((e.clientY - box.top) / box.height) * 2), camera);
      const hit = ray.intersectObjects(Object.values(parts).filter((p) => p.visible), true)[0];
      if (!hit) return;
      const key = Object.keys(parts).find((k) => parts[k] === hit.object.parent);
      show(PARTS.find((p) => p.group.includes(key)), false);
    }
    function show(part, fly) {
      $('part-name').textContent = part.name;
      $('part-text').textContent = part.text;
      press('[data-part]', document.querySelector(`[data-part="${part.id}"]`));
      if (!fly) return;
      if (part.id === 'screens') toggle('screens', true);
      if (part.id === 'land') toggle('grounds', true);
      press('[data-view]', null);
      go(part.see);
    }
    $('parts').innerHTML = PARTS.map((p) => `<button data-part="${p.id}" aria-pressed="false">${p.name}</button>`).join('');
    $('parts').addEventListener('click', (e) => {
      const b = e.target.closest('[data-part]');
      if (b) show(PARTS.find((p) => p.id === b.dataset.part), true);
    });

    /* ---- Buttons ---- */
    const changed = () => { renderer.shadowMap.needsUpdate = true; draw(); };
    const switches = {
      screens: (on) => { for (const k of PARTS[0].group) parts[k].visible = on; changed(); },
      grounds: (on) => { parts.land.visible = on; changed(); },
      evening: (on) => { light(on); draw(); },
      spin: (on) => { spinning = on; last = performance.now(); draw(); },
    };
    function toggle(id, on) { $(id).setAttribute('aria-pressed', on); switches[id](on); }
    for (const id of Object.keys(switches)) $(id).addEventListener('click', () => toggle(id, $(id).getAttribute('aria-pressed') !== 'true'));
    $('apart').addEventListener('input', () => { const n = +$('apart').value; $('apart-out').textContent = n + '%'; explode(n / 100); changed(); });
    document.querySelectorAll('[data-view]').forEach((b) => b.addEventListener('click', () => { press('[data-view]', b); go(VIEWS[b.dataset.view]); }));

    const resize = new ResizeObserver(() => {
      const w = stage.clientWidth, h = stage.clientHeight;
      if (!w || !h) return;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      // Keep the whole width of the building in frame on narrow screens.
      camera.fov = Math.max(25, (360 / Math.PI) * Math.atan(0.333 / camera.aspect));
      camera.updateProjectionMatrix();
      draw();
    });
    resize.observe(stage);
    light(false);
    place(VIEWS.photo);
    notice.hidden = true;
    stage.dataset.ready = 'true';
    draw();
  }
}
