// A 3D stage: a canvas with a model on it that you can turn, zoom and spin.
//
// The element view, the molecule view and the lesson studio all use one of
// these. The studio also drives it from a script and copies each finished frame
// into a video, which is why there is an onFrame hook: it fires straight after
// the picture is drawn, while the frame is still there to be copied.
(function (root) {
  const T = root.THREE;
  const calm = root.matchMedia && root.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function stage(canvas, opt) {
    opt = opt || {};
    let renderer = null, broken = false;
    const scene = new T.Scene();
    const camera = new T.PerspectiveCamera(38, 1, 0.1, 400);
    const pivot = new T.Group();            // what the user turns
    scene.add(pivot);
    scene.add(new T.AmbientLight(0xffffff, 1.5));
    const sun = new T.DirectionalLight(0xffffff, 2.1);
    sun.position.set(4, 7, 9);
    scene.add(sun);
    const fill = new T.DirectionalLight(0x9fc4ff, 0.8);
    fill.position.set(-6, -3, -5);
    scene.add(fill);

    const HOME = { x: -0.25, y: 0.5 };
    let current = null, running = !calm, turn = { ...HOME }, zoom = 1, started = 0;
    let fitted = 0;        // the size the camera was last stood back for
    // Where the stage is heading, when a lesson asks it to move somewhere
    // rather than jump. Null means it is not going anywhere.
    let gliding = null;

    try {
      renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true });
      renderer.setPixelRatio(Math.min(2, root.devicePixelRatio || 1));
    } catch (e) { broken = true; }
    if (!renderer) broken = true;

    function size() {
      if (!renderer) return;
      const w = canvas.clientWidth || 1, h = canvas.clientHeight || 1;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    }
    if (root.ResizeObserver) new ResizeObserver(size).observe(canvas);

    // Stand the camera back far enough that the whole thing fits, whatever
    // shape the canvas happens to be. A wide short canvas runs out of room
    // above and below first, a tall narrow one at the sides.
    function place() {
      if (!current) return;
      const up = (camera.fov * Math.PI / 180) / 2;
      const across = Math.atan(Math.tan(up) * camera.aspect);
      const tight = Math.max(0.12, Math.min(up, across));
      camera.position.set(0, 0, current.span / Math.tan(tight) * 1.12 / zoom);
      camera.lookAt(0, 0, 0);
    }

    function set(built) {
      if (current) pivot.remove(current.group);
      current = built;
      fitted = built.span;
      pivot.add(built.group);
      started = performance.now();
      place();
      return built;
    }

    // Dragging turns the model.
    let drag = null;
    canvas.addEventListener("pointerdown", (e) => {
      if (!opt.turnable) return;
      drag = { x: e.clientX, y: e.clientY };
      canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener("pointermove", (e) => {
      if (opt.onHover) opt.onHover(pick(e));
      if (!drag) return;
      turn.y += (e.clientX - drag.x) * 0.01;
      turn.x += (e.clientY - drag.y) * 0.01;
      turn.x = Math.max(-1.5, Math.min(1.5, turn.x));
      drag = { x: e.clientX, y: e.clientY };
      gliding = null;
      running = false;
      if (opt.onStop) opt.onStop();
    });
    const drop = () => { drag = null; };
    canvas.addEventListener("pointerup", drop);
    canvas.addEventListener("pointercancel", drop);
    canvas.addEventListener("keydown", (e) => {
      const step = 0.22;
      if (e.key === "ArrowLeft") turn.y -= step;
      else if (e.key === "ArrowRight") turn.y += step;
      else if (e.key === "ArrowUp") turn.x -= step;
      else if (e.key === "ArrowDown") turn.x += step;
      else if (e.key === "+" || e.key === "=") zoom = Math.min(3, zoom * 1.15);
      else if (e.key === "-") zoom = Math.max(0.4, zoom / 1.15);
      else return;
      e.preventDefault();
      place();
    });

    // Which ball is under the pointer.
    const ray = new T.Raycaster(), spot = new T.Vector2();
    function pick(e) {
      if (!current || !current.picks || !renderer) return null;
      const box = canvas.getBoundingClientRect();
      spot.x = ((e.clientX - box.left) / box.width) * 2 - 1;
      spot.y = -((e.clientY - box.top) / box.height) * 2 + 1;
      ray.setFromCamera(spot, camera);
      const hit = ray.intersectObjects(current.picks, false)[0];
      return hit ? hit.object.userData : null;
    }

    function frame(now) {
      requestAnimationFrame(frame);
      // An empty stage is still drawn, and still reports its frame. A lesson
      // opens on a title card with nothing on the stage yet, and the studio
      // has to be handed that frame to put the title on.
      if (!renderer || !canvas.clientWidth) return;
      if (!current) {
        renderer.render(scene, camera);
        if (opt.onFrame) opt.onFrame(canvas);
        return;
      }
      // Slide towards wherever a lesson pointed us, instead of jumping there.
      if (gliding) {
        const part = Math.min(1, (now - gliding.from) / gliding.ms);
        const ease = part < 0.5 ? 2 * part * part : 1 - Math.pow(-2 * part + 2, 2) / 2;
        turn.x = gliding.x0 + (gliding.x1 - gliding.x0) * ease;
        turn.y = gliding.y0 + (gliding.y1 - gliding.y0) * ease;
        zoom = gliding.z0 + (gliding.z1 - gliding.z0) * ease;
        place();
        if (part >= 1) gliding = null;
      }
      // A model can change size under us: atoms grown to their real size, or
      // pulled apart. When that happens the camera stands back to suit.
      if (current.span !== fitted) { fitted = current.span; place(); }
      const t = (now - started) / 1000;
      if (current.step) current.step(t, running);
      pivot.rotation.x = turn.x;
      pivot.rotation.y = turn.y;
      renderer.render(scene, camera);
      if (opt.onFrame) opt.onFrame(canvas);
    }
    requestAnimationFrame(frame);

    return {
      set, broken,
      wake() { size(); place(); },
      spin(on) { running = on; },
      spinning: () => running,
      reset() { gliding = null; turn = { ...HOME }; zoom = 1; place(); },
      model: () => current,
      // Point the stage somewhere. With ms it slides there; without, it jumps.
      aim(to, ms) {
        const x1 = to.x === undefined ? turn.x : to.x;
        const y1 = to.y === undefined ? turn.y : to.y;
        const z1 = to.zoom === undefined ? zoom : to.zoom;
        if (!ms) { gliding = null; turn.x = x1; turn.y = y1; zoom = z1; place(); return; }
        gliding = { from: performance.now(), ms, x0: turn.x, y0: turn.y, z0: zoom, x1, y1, z1 };
      },
      where: () => ({ x: turn.x, y: turn.y, zoom })
    };
  }

  if (typeof module === "object" && module.exports) module.exports = { stage };
  root.ChemStage = { stage };
})(typeof window === "object" ? window : globalThis);
