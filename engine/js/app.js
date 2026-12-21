// The page: camera, touch and mouse, labels, buttons and sliders.
(function () {
  const $ = (id) => document.getElementById(id);
  const PARTS = window.ENGINE_PARTS, STEPS = window.ENGINE_STEPS, M = window.EngineModel;
  const stage = $("stage"), canvas = $("view"), calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const HOME = { yaw: -0.55, pitch: 0.3 };
  const LOOKS = { front: { yaw: -Math.PI / 2, pitch: 0.12 }, side: { yaw: 0, pitch: 0.08 }, top: { yaw: -0.3, pitch: 1.45 } };

  // Everything the page remembers. "want" values are where things are gliding to.
  const s = { deg: 40, playing: !calm, chosen: "piston", names: true, spin: false, bright: false,
    yaw: HOME.yaw, pitch: HOME.pitch, zoom: 1, apart: 0, clear: 0.85,
    want: { yaw: HOME.yaw, pitch: HOME.pitch, zoom: 1, apart: 0, clear: 0.85 } };
  let dirty = true;

  // --- Start the 3D view ---
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  } catch (e) {
    $("notice").textContent = "This browser can't show 3D pictures. You can still read about every part.";
  }
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(32, 1, 0.1, 120);
  const engine = M.build(THREE);
  scene.add(engine.root);
  engine.ready.then(() => { dirty = true; });
  if (renderer) {
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
    // A tiny bright room for the metal to reflect.
    const room = new THREE.Scene();
    room.add(new THREE.Mesh(new THREE.BoxGeometry(20, 20, 20), new THREE.MeshBasicMaterial({ color: "#4c4e52", side: THREE.BackSide })));
    for (const [x, y, z, w, h, d] of [[0, 9, 0, 12, 0.2, 5], [-9, 3, 4, 0.2, 8, 3], [5, 4, 9, 7, 3, 0.2], [-4, 5, -9, 6, 4, 0.2], [9, 1, -2, 0.2, 5, 4], [0, -9, 0, 14, 0.2, 14]]) {
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.98, 0.94).multiplyScalar(y < -5 ? 0.35 : 7) }));
      lamp.position.set(x, y, z); room.add(lamp);
    }
    const gen = new THREE.PMREMGenerator(renderer);
    scene.environment = gen.fromScene(room, 0.04).texture;
    gen.dispose();
    const sun = new THREE.DirectionalLight("#fff6e8", 2.4);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    // Real shadows on laptops; phones skip them to stay smooth.
    if (!matchMedia("(pointer: coarse)").matches) {
      renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.normalBias = 0.03; sun.shadow.bias = -0.0005;
      Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 10, bottom: -9, near: 1, far: 40 });
    }
    sun.position.set(-7, 14, 11); scene.add(sun);
    canvas.addEventListener("webglcontextlost", (e) => { e.preventDefault(); $("notice").textContent = "The 3D picture stopped. Reload the page to bring it back."; });
    canvas.addEventListener("webglcontextrestored", () => { $("notice").textContent = ""; dirty = true; });
  }
  // A soft shadow on the ground.
  {
    const c = document.createElement("canvas"); c.width = c.height = 128;
    const g = c.getContext("2d"), r = g.createRadialGradient(64, 64, 8, 64, 64, 64);
    r.addColorStop(0, "rgba(20,22,28,.6)"); r.addColorStop(1, "rgba(20,22,28,0)");
    g.fillStyle = r; g.fillRect(0, 0, 128, 128);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(11, 7), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }));
    m.rotation.x = -Math.PI / 2; m.renderOrder = -1; m.raycast = () => {};
    scene.add(m); scene.userData.shadow = m;
  }

  // --- Labels ---
  const NS = "http://www.w3.org/2000/svg";
  const labels = PARTS.map((p) => {
    const b = document.createElement("button");
    b.textContent = p.short; b.dataset.part = p.id;
    b.addEventListener("click", () => choose(p.id));
    $("labels").append(b);
    const g = document.createElementNS(NS, "g"), line = document.createElementNS(NS, "line"), dot = document.createElementNS(NS, "circle");
    dot.setAttribute("r", 4); g.append(line, dot); $("lines").append(g);
    return { id: p.id, b, g, line, dot, side: 0, p: new THREE.Vector3(), y: null, w: 0, h: 0 };
  });
  let W = 1, H = 1;
  function measure() {
    W = stage.clientWidth; H = stage.clientHeight;
    if (renderer) renderer.setSize(W, H, false);
    camera.aspect = W / Math.max(1, H);
    // Slimmer labels when the screen is short.
    $("labels").classList.toggle("slim", (H - 124) / 9 < 40);
    for (const l of labels) { l.w = l.b.offsetWidth; l.h = l.b.offsetHeight; }
    dirty = true;
  }
  new ResizeObserver(measure).observe(stage);
  if (document.fonts) document.fonts.ready.then(measure);

  // Labels sit in two tidy columns, so they never cover each other.
  function placeLabels() {
    $("labels").hidden = !s.names;
    $("lines").style.display = s.names ? "" : "none";
    if (!s.names) return false;
    let moving = false;
    for (const l of labels) {
      engine.parts[l.id].userData.anchor.getWorldPosition(l.p).project(camera);
      l.ax = (l.p.x + 1) / 2 * W; l.ay = (1 - l.p.y) / 2 * H;
    }
    // Keeping a small preference for the current side stops labels flickering across.
    const order = [...labels].sort((a, b) => a.ax + a.side * 40 - b.ax - b.side * 40);
    const half = order.length / 2, top = 58, bottom = H - 66;
    [order.slice(0, half), order.slice(half)].forEach((col, right) => {
      col.sort((a, b) => a.ay + (a.y ?? a.ay) - b.ay - (b.y ?? b.ay));
      const gap = Math.min(42, (bottom - top) / col.length);
      let y = top + gap / 2;
      for (const l of col) { l.ty = Math.max(y, l.ay); y = l.ty + gap; }
      y = bottom - gap / 2;
      for (const l of [...col].reverse()) { l.ty = Math.min(y, l.ty); y = l.ty - gap; }
      for (const l of col) {
        const side = right ? 1 : -1, x = right ? W - l.w - 10 : 10;
        if (l.y === null || calm) { l.y = l.ty; l.x = x; }
        l.side = side; l.y += (l.ty - l.y) * 0.2; l.x += (x - l.x) * 0.2;
        if (Math.abs(l.ty - l.y) + Math.abs(x - l.x) > 0.5) moving = true;
        l.b.style.transform = `translate(${l.x.toFixed(1)}px,${(l.y - l.h / 2).toFixed(1)}px)`;
        const set = (el, o) => { for (const k in o) el.setAttribute(k, o[k].toFixed(1)); };
        set(l.line, { x1: l.x + (right ? 0 : l.w), y1: l.y, x2: l.ax, y2: l.ay });
        set(l.dot, { cx: l.ax, cy: l.ay });
      }
    });
    return moving;
  }

  // --- The words ---
  function choose(id) {
    s.chosen = id; dirty = true;
    const p = PARTS.find((q) => q.id === id);
    $("part-name").textContent = p.name; $("part-what").textContent = p.what; $("part-like").textContent = p.like;
    for (const l of labels) { const on = l.id === id; l.b.classList.toggle("on", on); l.g.setAttribute("class", on ? "on" : ""); l.b.setAttribute("aria-pressed", on); }
    // Inside parts can't be seen through a solid engine, so open it up.
    const inside = !["block", "head", "cover", "pan", "intake", "exhaust", "belt", "flywheel", "alternator", "fuel"].includes(id);
    if (inside && s.want.clear < 0.4 && s.want.apart < 0.4) s.want.clear = 0.85;
    $("panel").scrollTop = 0;
    if ("speechSynthesis" in window) speechSynthesis.cancel();
    sync();
  }
  const hop = (n) => choose(PARTS[(PARTS.findIndex((p) => p.id === s.chosen) + n + PARTS.length) % PARTS.length].id);
  $("prev").onclick = () => hop(-1);
  $("next").onclick = () => hop(1);
  if ("speechSynthesis" in window) {
    $("say").hidden = false;
    $("say").onclick = () => {
      if (speechSynthesis.speaking) return speechSynthesis.cancel();
      const p = PARTS.find((q) => q.id === s.chosen), u = new SpeechSynthesisUtterance(`${p.name}. ${p.what} ${p.like}`);
      u.lang = "en"; u.rate = 0.92; speechSynthesis.speak(u);
    };
  }

  // --- The four steps ---
  const steps = STEPS.map((q, k) => {
    const li = document.createElement("li"), b = document.createElement("button");
    b.style.setProperty("--c", q.color);
    for (const [tag, text] of [["b", q.name], ["span", q.text], ["i", ""]]) { const e = document.createElement(tag); e.textContent = text; b.append(e); }
    b.onclick = () => {
      s.playing = false; s.deg = ((k + 2) % 4) * 180 + (k === 2 ? 15 : 80);
      s.want.apart = 0; s.want.clear = Math.max(s.want.clear, 0.85); dirty = true; sync();
    };
    li.append(b); $("steps").append(li);
    return { b, tag: b.lastChild, cyl: -1 };
  });
  function showSteps() {
    M.CYL.forEach((_, i) => {
      const t = steps[M.step(s.deg, i)];
      if (t.cyl === i) return;
      t.cyl = i; t.tag.textContent = `Cylinder ${i + 1} now`; t.b.classList.toggle("now", i === 0);
    });
  }

  // --- Buttons and sliders ---
  const press = (id, on) => $(id).setAttribute("aria-pressed", on);
  function sync() {
    press("play", s.playing); $("play").textContent = s.playing ? "Running" : "Stopped";
    press("glass", s.want.clear > 0.4); press("burst", s.want.apart > 0.4); press("names", s.names); press("spin", s.spin); press("bright", s.bright);
    $("clear").value = Math.round(s.want.clear * 100); $("apart").value = Math.round(s.want.apart * 100);
    $("clear-out").textContent = $("clear").value + "%"; $("apart-out").textContent = $("apart").value + "%";
    $("speed-out").textContent = $("speed").value + " turns a minute";
  }
  const act = (id, f) => { $(id).addEventListener("click", () => { f(); dirty = true; sync(); }); };
  act("play", () => { s.playing = !s.playing; });
  act("glass", () => { s.want.clear = s.want.clear > 0.4 ? 0 : 0.85; });
  act("burst", () => { s.want.apart = s.want.apart > 0.4 ? 0 : 1; s.want.zoom = 1; });
  act("names", () => { s.names = !s.names; });
  act("spin", () => { s.spin = !s.spin; });
  act("bright", () => { s.bright = !s.bright; });
  act("turn-left", () => { s.want.yaw -= Math.PI / 6; });
  act("turn-right", () => { s.want.yaw += Math.PI / 6; });
  act("zoom-in", () => zoom(1.25));
  act("zoom-out", () => zoom(0.8));
  act("reset", () => { s.spin = false; s.want.apart = 0; s.want.clear = 0.85; goTo(HOME); });
  document.querySelectorAll("[data-look]").forEach((b) => b.addEventListener("click", () => { s.spin = false; goTo(LOOKS[b.dataset.look]); sync(); }));
  $("speed").oninput = () => { s.playing = true; sync(); };
  $("crank").oninput = () => { s.playing = false; s.deg = +$("crank").value; dirty = true; sync(); };
  $("clear").oninput = () => { s.want.clear = $("clear").value / 100; dirty = true; sync(); };
  $("apart").oninput = () => { s.want.apart = $("apart").value / 100; dirty = true; sync(); };

  // Phones: jump between the three parts of the panel.
  document.querySelectorAll("[data-jump]").forEach((b) => b.addEventListener("click", () => {
    const bar = b.parentElement, at = $(b.dataset.jump);
    $("panel").scrollTo({ top: at.offsetTop - $("panel").offsetTop - bar.offsetHeight - 8, behavior: calm ? "auto" : "smooth" });
  }));

  function zoom(f) { s.want.zoom = Math.min(4, Math.max(0.6, s.want.zoom * f)); dirty = true; }
  function goTo(v) {
    const turn = 2 * Math.PI;
    s.want.yaw = v.yaw + Math.round((s.yaw - v.yaw) / turn) * turn; // the short way round
    s.want.pitch = v.pitch; s.want.zoom = 1; dirty = true;
  }
  function turn(dx, dy) {
    s.want.yaw -= dx; s.want.pitch = Math.min(1.5, Math.max(-0.7, s.want.pitch + dy)); dirty = true;
  }

  // --- Touch and mouse: drag to turn, pinch or scroll to zoom, tap to choose ---
  const fingers = new Map();
  let moved = 0, spread = 0;
  canvas.addEventListener("pointerdown", (e) => {
    canvas.setPointerCapture(e.pointerId);
    if (!fingers.size) moved = 0; else moved = 99;
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY }); spread = 0;
  });
  canvas.addEventListener("pointermove", (e) => {
    const f = fingers.get(e.pointerId);
    if (!f) return;
    const dx = e.clientX - f.x, dy = e.clientY - f.y;
    f.x = e.clientX; f.y = e.clientY; moved += Math.abs(dx) + Math.abs(dy);
    if (fingers.size === 1) { if (moved > 6) turn(dx * 0.008, dy * 0.006); }
    else {
      const [a, b] = [...fingers.values()], d = Math.hypot(a.x - b.x, a.y - b.y);
      if (spread) zoom(d / spread);
      spread = d;
    }
  });
  const lift = (e) => {
    if (!fingers.delete(e.pointerId)) return;
    spread = 0;
    if (e.type === "pointerup" && moved <= 6 && !fingers.size) pick(e);
  };
  canvas.addEventListener("pointerup", lift);
  canvas.addEventListener("pointercancel", lift);
  canvas.addEventListener("wheel", (e) => { e.preventDefault(); zoom(Math.exp(-Math.max(-60, Math.min(60, e.deltaY)) * 0.004)); }, { passive: false });
  canvas.addEventListener("keydown", (e) => {
    const k = { ArrowLeft: () => turn(0.2, 0), ArrowRight: () => turn(-0.2, 0), ArrowUp: () => turn(0, 0.15), ArrowDown: () => turn(0, -0.15),
      "+": () => zoom(1.2), "=": () => zoom(1.2), "-": () => zoom(0.83), " ": () => $("play").click() }[e.key];
    if (k) { e.preventDefault(); k(); }
  });
  const ray = new THREE.Raycaster();
  function pick(e) {
    const r = canvas.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2), camera);
    const hits = ray.intersectObject(engine.root, true).filter((h) => h.object.userData.part);
    // Look through the clear outside: a part behind it wins.
    const hit = hits.find((h) => !engine.isGlass(h.object.material)) || hits[0];
    if (hit) choose(hit.object.userData.part);
  }

  // --- Colours that depend on light or dark mode ---
  let edge = "#1c2130";
  const theme = () => { edge = getComputedStyle($("lines")).getPropertyValue("color"); dirty = true; };
  $("lines").style.color = "var(--edge)";
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", theme);
  new MutationObserver(theme).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });

  // --- Draw ---
  function aim() {
    // Stand far enough back that the whole engine fits between the labels.
    const a = s.apart, half = Math.tan(camera.fov * Math.PI / 360), side = Math.abs(Math.cos(s.yaw)), end = Math.abs(Math.sin(s.yaw));
    const wide = (3.9 + 2 * a) * side + (2.7 + 1.7 * a) * end;
    const tall = 3 + 3.8 * a + 1.6 * Math.sin(Math.abs(s.pitch)) * (1 - a * 0.3);
    const useH = Math.max(0.5, 1 - 110 / H);
    const useW = s.names ? 1 - (W > 700 ? 230 : 96) / W : 0.95;
    const d = Math.max(tall / half / useH, wide / half / camera.aspect / useW) + 1.5;
    const dist = d / s.zoom, y = 1.65 + 2.4 * a;
    camera.position.set(Math.sin(s.yaw) * Math.cos(s.pitch) * dist, y + Math.sin(s.pitch) * dist, Math.cos(s.yaw) * Math.cos(s.pitch) * dist);
    camera.lookAt(0, y, 0); camera.updateProjectionMatrix(); camera.updateMatrixWorld();
    scene.userData.shadow.position.y = -1.4 - 1.25 * a;
    scene.userData.shadow.visible = s.pitch > 0;
  }
  let last = 0, shown = false;
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - last) / 1000 || 0); last = now;
    if (s.playing) { s.deg = (s.deg + $("speed").value * 6 * dt) % 720; dirty = true; }
    if (s.spin && !fingers.size) { s.want.yaw += dt * 0.4; dirty = true; }
    if (!dirty) return;
    dirty = false;
    const ease = calm ? 1 : 1 - Math.exp(-dt * 8);
    for (const k in s.want) {
      const gap = s.want[k] - s[k];
      if (Math.abs(gap) < 0.0005) s[k] = s.want[k]; else { s[k] += gap * ease; dirty = true; }
    }
    if (document.activeElement !== $("crank") || s.playing) $("crank").value = s.deg;
    $("crank-out").textContent = `Turn ${s.deg < 360 ? 1 : 2} of 2`;
    aim();
    engine.pose(s.deg, s.apart);
    engine.look(s.clear, s.chosen, edge, s.bright);
    engine.root.updateMatrixWorld();
    if (renderer) { renderer.render(scene, camera); if (!shown) { shown = true; $("notice").textContent = ""; } if (placeLabels()) dirty = true; }
    showSteps();
  }

  window.engineState = s; // handy for the tests
  measure(); theme(); choose("piston");
  requestAnimationFrame(frame);
})();
