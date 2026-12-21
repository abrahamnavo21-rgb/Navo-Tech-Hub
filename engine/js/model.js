// Builds the engine from simple shapes and moves it like a real one.
// Directions: the crankshaft lies along x (belt end is -x), y is up, z is sideways.
// The four-step cycle takes two turns of the crankshaft, so angles run 0 to 720 degrees.
(function () {
  const PI = Math.PI, RAD = PI / 180;
  const CYL = [-1.95, -0.65, 0.65, 1.95];     // where each cylinder sits
  const FIRE = [0, 540, 180, 360];            // when each one goes bang: order 1-3-4-2
  const R = 0.5, L = 1.7, DECK = 2.6;         // crank throw, rod length, top of block
  const TILT = 22 * RAD, SEAT = { y: 2.74, z: 0.22 }, STEM = 1.1, BASE = 0.15, LIFT = 0.15, HALF = 55;
  const mod = (a, n) => ((a % n) + n) % n;

  // --- The sums behind the movement (also used by the tests) ---
  // Where a cylinder is in its cycle: 0 bang, 180 blow, 360 suck, 540 squeeze.
  const local = (deg, i) => mod(deg - FIRE[i], 720);
  // Step number as shown on the page: 0 suck, 1 squeeze, 2 bang, 3 blow.
  const step = (deg, i) => (Math.floor(local(deg, i) / 180) + 2) % 4;
  const pinHeight = (deg) => R * Math.cos(deg * RAD) + Math.sqrt(L * L - (R * Math.sin(deg * RAD)) ** 2);
  const bump = (d) => (Math.abs(d) < HALF ? LIFT * Math.cos(d / HALF * PI / 2) ** 2 : 0);
  // How far a valve is open. The camshaft turns at half speed.
  function lift(deg, i, intake) {
    const d = mod((local(deg, i) - (intake ? 450 : 270)) / 2 + 180, 360) - 180;
    return bump(d);
  }

  function build(THREE) {
    const root = new THREE.Group(), parts = {}, glass = [], edges = [];
    const V = (x, y, z) => new THREE.Vector3(x, y, z);

    // How far each part moves when the engine is pulled apart.
    const APART = {
      piston: [0, 0, 0], rod: [0, 0, 0], crank: [0, 0, 0], flywheel: [1.5, 0, 0], belt: [-1.6, 0, 0],
      pan: [0, -1.2, 0], block: [0, 1.95, 0], head: [0, 2.6, 0], valve: [0, 3.4, 0], cam: [0, 4, 0],
      cover: [0, 4.6, 0], plug: [0, 6.2, 0], intake: [0, 2.6, 1.9], exhaust: [0, 1.2, -1.9]
    };
    for (const id in APART) {
      const g = new THREE.Group();
      g.userData = { id, away: V(...APART[id]), mats: [], anchor: new THREE.Object3D() };
      g.add(g.userData.anchor);
      parts[id] = g; root.add(g);
    }
    const anchor = (id, x, y, z) => parts[id].userData.anchor.position.set(x, y, z);

    function mat(id, color, opt = {}) {
      const m = new THREE.MeshStandardMaterial({ color, metalness: 0.35, roughness: 0.38, ...opt });
      parts[id].userData.mats.push(m);
      return m;
    }
    function shell(id, color, clearest = 0.13) {
      const m = mat(id, color, { transparent: true, side: THREE.DoubleSide, metalness: 0.15 });
      m.userData.clearest = clearest;
      glass.push(m);
      return m;
    }
    function add(parent, geo, m, x = 0, y = 0, z = 0) {
      const o = new THREE.Mesh(geo, m);
      o.position.set(x, y, z);
      parent.add(o);
      return o;
    }
    function outline(mesh) {
      const m = new THREE.LineBasicMaterial({ transparent: true, opacity: 0.5 });
      edges.push(m);
      const l = new THREE.LineSegments(new THREE.EdgesGeometry(mesh.geometry, 35), m);
      l.raycast = () => {};
      mesh.add(l);
      return mesh;
    }

    // Shape helpers. "bar" is a cylinder along x; "slab" is a flat shape with thickness along x.
    const bar = (r, len, seg = 28) => new THREE.CylinderGeometry(r, r, len, seg).rotateZ(PI / 2);
    const rod = (r, len, seg = 20) => new THREE.CylinderGeometry(r, r, len, seg);
    const slab = (shape, w, seg = 20) => new THREE.ExtrudeGeometry(shape, { depth: w, bevelEnabled: false, curveSegments: seg }).translate(0, 0, -w / 2).rotateY(PI / 2);
    // The same with softly rounded edges, like metal that was cast in a mould.
    const cast = (shape, w) => new THREE.ExtrudeGeometry(shape, { depth: w - 0.05, bevelThickness: 0.025, bevelSize: 0.025, bevelSegments: 3, curveSegments: 24 }).translate(0, 0, 0.025 - w / 2).rotateY(PI / 2);
    const plate = (shape, h) => new THREE.ExtrudeGeometry(shape, { depth: h, bevelEnabled: false, curveSegments: 28 }).rotateX(-PI / 2);
    const rect = (w, h) => new THREE.Shape([[-w, -h], [w, -h], [w, h], [-w, h]].map((p) => new THREE.Vector2(...p)));
    const hole = (s, x, y, r) => { s.holes.push(new THREE.Path().absarc(x, y, r, 0, PI * 2, true)); return s; };
    const hoop = (R1, r1, w) => slab(hole(new THREE.Shape().absarc(0, 0, R1, 0, PI * 2), 0, 0, r1), w);
    // Cuts curved, windmill-style openings: the Navo look for every wheel.
    function swirl(s, n, r0, r1, twist, half) {
      for (let i = 0; i < n; i++) {
        const side = (sign) => Array.from({ length: 13 }, (_, k) => {
          const u = k / 12, q = r0 + (r1 - r0) * u, a = i / n * PI * 2 + twist * u + sign * half * Math.sin(PI * (0.12 + 0.76 * u));
          return new THREE.Vector2(Math.cos(a) * q, Math.sin(a) * q);
        });
        s.holes.push(new THREE.Path([...side(-1), ...side(1).reverse()]));
      }
      return s;
    }
    // Words and numbers painted on the metal. Redrawn once the page's font has loaded.
    const signs = [];
    function sign(text, w, h, color) {
      const c = document.createElement("canvas"); c.height = 128; c.width = Math.round(128 * w / h);
      const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
      const draw = () => {
        const g = c.getContext("2d"); g.clearRect(0, 0, c.width, c.height);
        g.font = "700 112px Fredoka, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillStyle = color;
        g.fillText(text, c.width / 2, 70, c.width - 8); tex.needsUpdate = true;
      };
      draw(); signs.push(draw);
      return { geo: new THREE.PlaneGeometry(w, h), opt: { map: tex, transparent: true, metalness: 0, side: THREE.FrontSide } };
    }
    const pipe = (pts, r, seg = 28) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), seg, r, 16);

    // --- Crankshaft ---
    const crank = new THREE.Group(); parts.crank.add(crank);
    {
      const steel = mat("crank", "#7d879e", { metalness: 0.6 });
      const web = new THREE.Shape();
      web.moveTo(0.25, 0.5); web.absarc(0, 0.5, 0.25, 0, PI);
      web.lineTo(-0.3, 0); web.lineTo(-0.6, -0.18);
      web.absarc(0, 0, 0.63, PI + 0.29, -0.29); web.lineTo(0.3, 0);
      const webGeo = cast(web, 0.15), pinGeo = bar(0.19, 0.4);
      let from = -3.35;
      CYL.forEach((x, i) => {
        const g = new THREE.Group();
        g.position.x = x; g.rotation.x = -FIRE[i] * RAD;
        add(g, webGeo, steel, -0.26); add(g, webGeo, steel, 0.26); add(g, pinGeo, steel, 0, R);
        crank.add(g);
        add(crank, bar(0.22, x - 0.3 - from), steel, (from + x - 0.3) / 2);
        from = x + 0.3;
      });
      add(crank, bar(0.22, 3.05 - from), steel, (from + 3.05) / 2);
      anchor("crank", 1.3, 0, 0.2);
    }

    // --- Flywheel ---
    const fly = new THREE.Group(); parts.flywheel.add(fly); fly.position.x = 3.05;
    {
      const m = mat("flywheel", "#59637a", { metalness: 0.6 });
      const s = new THREE.Shape(), n = 60;
      for (let i = 0; i < n * 4; i++) {
        const r = i % 4 < 2 ? 1.08 : 1.02, a = i / (n * 4) * PI * 2;
        s[i ? "lineTo" : "moveTo"](Math.cos(a) * r, Math.sin(a) * r);
      }
      swirl(s, 7, 0.42, 0.86, 0.75, 0.24);
      add(fly, slab(s, 0.2), m);
      add(fly, bar(0.3, 0.32), mat("flywheel", "#22c3de", { metalness: 0.6 }));
      anchor("flywheel", 3.1, 0.75, 0.6);
    }

    // --- Pistons and rods ---
    const pistons = [], rods = [], gases = [];
    {
      const alu = mat("piston", "#eef2f7", { metalness: 0.4, side: THREE.DoubleSide });
      const ring = mat("piston", "#3b4254"), pinM = mat("piston", "#98a2b5", { metalness: 0.6 });
      const blue = mat("rod", "#2f6fde");
      const beam = new THREE.Shape([[-0.15, 0.2], [0.15, 0.2], [0.09, L - 0.13], [-0.09, L - 0.13]].map((p) => new THREE.Vector2(...p)));
      const gRod = [hoop(0.29, 0.19, 0.26), cast(beam, 0.14), hoop(0.17, 0.09, 0.24)];
      const gCrown = rod(0.485, 0.26, 40), gRing = rod(0.497, 0.035, 40), gPin = bar(0.09, 0.8);
      const gSkirt = new THREE.CylinderGeometry(0.485, 0.485, 0.42, 40, 1, true), gGas = rod(0.47, 1, 32);
      CYL.forEach((x) => {
        const p = new THREE.Group(); p.position.x = x;
        add(p, gCrown, alu, 0, 0.22); add(p, gSkirt, alu, 0, -0.11); add(p, gPin, pinM);
        for (const y of [0.27, 0.2, 0.13]) add(p, gRing, ring, 0, y);
        parts.piston.add(p); pistons.push(p);
        const c = new THREE.Group(); c.position.x = x;
        add(c, gRod[0], blue); add(c, gRod[1], blue); add(c, gRod[2], blue, 0, L);
        parts.rod.add(c); rods.push(c);
        const gas = new THREE.Mesh(gGas, new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }));
        gas.position.x = x; gas.raycast = () => {}; root.add(gas); gases.push(gas);
      });
      pistons[1].add(parts.piston.userData.anchor); anchor("piston", 0, 0.1, 0.48);
      rods[2].add(parts.rod.userData.anchor); anchor("rod", 0, 0.8, 0.1);
    }

    // --- Block: solid top with four tunnels, open box below for the crankshaft ---
    {
      const m = shell("block", "#c3cad6");
      const top = rect(2.75, 0.94);
      CYL.forEach((x) => hole(top, x, 0, 0.5));
      outline(add(parts.block, plate(top, DECK - 0.8), m, 0, 0.8));
      const box = rect(2.75, 1.02);
      box.holes.push(new THREE.Path(rect(2.6, 0.9).getPoints().reverse()));
      outline(add(parts.block, plate(box, 1.05), m, 0, -0.25));
      const wall = hole(rect(0.9, 0.35), 0, 0, 0.23), gw = slab(wall, 0.1);
      for (const x of [-1.3, 0, 1.3]) add(parts.block, gw, m, x, 0, 0);
      // Strengthening ribs, brass plugs, bolts and the engine's name.
      const trim = shell("block", "#aeb8c8", 0.2), brass = shell("block", "#d9a033", 0.35), dark = shell("block", "#4a5268", 0.35);
      const rib = new THREE.BoxGeometry(0.09, 1.5, 0.1), bolt = new THREE.CylinderGeometry(0.06, 0.06, 0.08, 6);
      const plug = rod(0.15, 0.06).rotateX(PI / 2);
      for (const z of [0.96, -0.96]) {
        for (const x of [-2.65, -1.3, 0, 1.3, 2.65]) if (x || z < 0) add(parts.block, rib, trim, x, 1.72, z);
        for (const x of CYL) add(parts.block, plug, brass, x, 1.15, z);
        for (let x = -2.6; x < 2.7; x += 0.65) add(parts.block, bolt, dark, x, -0.12, z * 1.1);
      }
      const rim = rect(2.8, 1.12);
      rim.holes.push(new THREE.Path(rect(2.6, 0.9).getPoints().reverse()));
      add(parts.block, plate(rim, 0.08), trim, 0, -0.24);
      const name = sign("NAVO N4", 2.5, 0.62, "#1746b8"), nm = shell("block", "#ffffff", 0.25);
      nm.setValues(name.opt);
      add(parts.block, name.geo, nm, 0, 1.85, 1.02);
      anchor("block", 2.4, 1.5, 0.8);
    }

    // --- Oil pan ---
    {
      const m = shell("pan", "#8d97ab", 0.1);
      const box = rect(2.75, 1.02);
      box.holes.push(new THREE.Path(rect(2.65, 0.92).getPoints().reverse()));
      outline(add(parts.pan, plate(box, 0.95), m, 0, -1.22));
      add(parts.pan, new THREE.BoxGeometry(5.5, 0.08, 2.04), m, 0, -1.26);
      const oil = mat("pan", "#b5610a", { metalness: 0, roughness: 0.15 });
      add(parts.pan, new THREE.BoxGeometry(5.28, 0.3, 1.82), oil, 0, -1.06);
      // The oil filter (orange can) and the dipstick (yellow loop).
      const can = mat("pan", "#f0762b", { metalness: 0.1 }), wire = mat("pan", "#ffe14d", { metalness: 0 }), tube = mat("pan", "#8d97ab");
      add(parts.pan, rod(0.24, 0.5, 28).rotateX(PI / 2), can, 2.2, 0.25, 1.3);
      add(parts.pan, rod(0.17, 0.08, 6).rotateX(PI / 2), tube, 2.2, 0.25, 1.58);
      add(parts.pan, pipe([V(-2.35, -0.7, 1.05), V(-2.35, 0.2, 1.22), V(-2.35, 1.3, 1.2), V(-2.35, 2.2, 1.3)], 0.035), tube);
      add(parts.pan, new THREE.TorusGeometry(0.11, 0.03, 8, 24), wire, -2.35, 2.33, 1.31);
      anchor("pan", 0.6, -1, 1.02);
    }

    // --- Cylinder head, with a tinted tunnel for each side of each cylinder ---
    {
      const m = shell("head", "#d5dae3");
      const b = add(parts.head, new THREE.BoxGeometry(5.5, 0.7, 2.04), m, 0, DECK + 0.37);
      outline(b);
      const tin = mat("head", "#1674b8", { transparent: true, opacity: 0.35, depthWrite: false });
      const tout = mat("head", "#c2511f", { transparent: true, opacity: 0.35, depthWrite: false });
      for (const s of [1, -1]) {
        const g = pipe([V(0, 2.76, s * 0.27), V(0, 2.95, s * 0.5), V(0, 3, s * 1.01)], 0.17, 14);
        CYL.forEach((x) => add(parts.head, g, s > 0 ? tin : tout, x));
      }
      anchor("head", 2.6, 3, 0.9);
    }

    // --- Valves and springs ---
    const valves = [];
    {
      const cols = [mat("valve", "#1f8fd6"), mat("valve", "#d9601f")], sp = mat("valve", "#39404f", { metalness: 0.6 });
      const disc = new THREE.CylinderGeometry(0.06, 0.18, 0.1, 24).translate(0, 0.05, 0);
      const stem = rod(0.035, STEM, 10).translate(0, STEM / 2, 0), cap = rod(0.12, 0.06, 20);
      const coil = [];
      for (let i = 0; i <= 90; i++) { const a = i / 90 * PI * 10; coil.push(V(Math.cos(a) * 0.1, i / 90, Math.sin(a) * 0.1)); }
      // Drawn at unit height, then squashed as the valve opens.
      const spring = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(coil), 110, 0.018, 5);
      CYL.forEach((x, i) => [1, -1].forEach((s) => [-0.2, 0.2].forEach((dx) => {
        const g = new THREE.Group(), v = new THREE.Group(), m = cols[s > 0 ? 0 : 1];
        g.position.set(x + dx, SEAT.y, s * SEAT.z); g.rotation.x = s * TILT;
        add(v, disc, m); add(v, stem, m); add(v, cap, m, 0, STEM - 0.06);
        const c = add(g, spring, sp, 0, 0.64);
        g.add(v); parts.valve.add(g);
        valves.push({ v, c, i, intake: s > 0 });
      })));
      anchor("valve", CYL[2], 3.5, 0.55);
    }

    // --- Camshafts. The bumps are shaped to give exactly the valve movement above. ---
    const cams = [], camY = SEAT.y + (STEM + BASE) * Math.cos(TILT), camZ = SEAT.z + (STEM + BASE) * Math.sin(TILT);
    {
      const m = mat("cam", "#8450d6"), steel = mat("cam", "#a9b2c4", { metalness: 0.6 });
      const s = new THREE.Shape();
      for (let a = 0; a < 360; a += 5) {
        const r = BASE + bump(mod(a + 180, 360) - 180);
        s[a ? "lineTo" : "moveTo"](Math.sin(a * RAD) * r, Math.cos(a * RAD) * r);
      }
      const egg = slab(s, 0.17);
      for (const side of [1, -1]) {
        const g = new THREE.Group(); g.position.set(0, camY, side * camZ);
        add(g, bar(0.09, 5.9), steel, -0.2);
        CYL.forEach((x, i) => [-0.2, 0.2].forEach((dx) => {
          add(g, egg, m, x + dx).rotation.x = side * TILT + PI - (FIRE[i] + (side > 0 ? 450 : 270)) / 2 * RAD;
        }));
        parts.cam.add(g); cams.push(g);
      }
      anchor("cam", 2.6, camY, camZ);
    }

    // --- Timing belt and its three toothed wheels ---
    const wheels = [], belt = {};
    {
      const dark = mat("belt", "#22c3de", { metalness: 0.45 }), mark = mat("belt", "#ffffff"), rub = mat("belt", "#20242e", { metalness: 0, roughness: 0.8 });
      const list = [[0, 0, 0.31], [camY, camZ, 0.62], [camY, -camZ, 0.62]];
      list.forEach(([y, z, r], k) => {
        const g = new THREE.Group(); g.position.set(-3.15, y, z);
        const s = new THREE.Shape().absarc(0, 0, r - 0.03, 0, PI * 2);
        if (k) swirl(s, 5, 0.2, 0.5, 0.75, 0.33);
        add(g, slab(s, 0.26), dark); add(g, bar(0.1, 0.36), mark);
        add(g, new THREE.BoxGeometry(0.03, r * 0.3, 0.05), mark, -0.14, r * 0.8);
        parts.belt.add(g); wheels.push(g);
      });
      // The belt's path is the tight loop round all three wheels.
      const pts = [];
      for (let i = 0; i < 720; i++) {
        const a = i / 720 * PI * 2, c = Math.cos(a), s = Math.sin(a);
        const w = list.reduce((b, q) => (q[0] * c + q[1] * s + q[2] > b[0] * c + b[1] * s + b[2] ? q : b));
        pts.push({ y: w[0] + c * w[2], z: w[1] + s * w[2], a });
      }
      let len = 0;
      pts.forEach((p, i) => { p.d = len; const q = pts[(i + 1) % 720]; len += Math.hypot(q.y - p.y, q.z - p.z); });
      const outer = new THREE.Shape(), inner = new THREE.Path();
      pts.forEach((p, i) => {
        const f = i ? "lineTo" : "moveTo";
        outer[f](-p.z - Math.sin(p.a) * 0.05, p.y + Math.cos(p.a) * 0.05); inner[f](-p.z, p.y);
      });
      outer.holes.push(inner);
      add(parts.belt, slab(outer, 0.24), rub, -3.15);
      const n = Math.round(len / 0.13);
      // Little ridges on the belt show that it is moving.
      belt.mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.2, 0.035, 0.05), mat("belt", "#8d96aa", { metalness: 0 }), n);
      belt.mesh.frustumCulled = false; belt.mesh.raycast = () => {};
      Object.assign(belt, { pts, len, n, r: 0.31 });
      parts.belt.add(belt.mesh);
      anchor("belt", -3.2, 2.1, 0.55);
    }
    const dummy = new THREE.Object3D();
    function moveBelt(deg) {
      const gap = belt.len / belt.n, off = mod(deg * RAD * belt.r, gap);
      let k = 0;
      for (let i = 0; i < belt.n; i++) {
        const d = i * gap + off;
        while (k < 719 && belt.pts[k + 1].d <= d) k++;
        const p = belt.pts[k], q = belt.pts[(k + 1) % 720], end = k < 719 ? q.d : belt.len;
        const t = end > p.d ? (d - p.d) / (end - p.d) : 0;
        dummy.position.set(-3.15, p.y + (q.y - p.y) * t + Math.cos(p.a) * 0.055, p.z + (q.z - p.z) * t + Math.sin(p.a) * 0.055);
        dummy.rotation.x = p.a; dummy.updateMatrix();
        belt.mesh.setMatrixAt(i, dummy.matrix);
      }
      belt.mesh.instanceMatrix.needsUpdate = true;
    }

    // --- Spark plugs, with their black power caps ---
    const sparks = [];
    {
      const metal = mat("plug", "#b4bccb", { metalness: 0.7 }), white = mat("plug", "#ffffff", { metalness: 0 }), cap = mat("plug", "#262b38", { metalness: 0.1 });
      CYL.forEach((x, i) => {
        const g = new THREE.Group(); g.position.set(x, 2.62, 0);
        add(g, rod(0.018, 0.1, 8), metal, 0, -0.03); add(g, rod(0.075, 0.3), metal, 0, 0.17);
        add(g, rod(0.13, 0.13, 6), metal, 0, 0.38); add(g, rod(0.075, 0.42), white, 0, 0.65);
        add(g, rod(0.12, 0.75), cap, 0, 1.2); add(g, new THREE.BoxGeometry(0.42, 0.18, 0.34), cap, 0, 1.66);
        const n = sign(String(i + 1), 0.3, 0.3, "#ffcf33"), nm = mat("plug", "#ffffff", n.opt);
        add(g, n.geo.rotateX(-PI / 2), nm, 0, 1.755);
        const s = new THREE.Mesh(new THREE.SphereGeometry(0.12, 12, 8), new THREE.MeshBasicMaterial({ color: "#fffbe0" }));
        s.position.y = -0.06; s.raycast = () => {}; g.add(s); sparks.push(s);
        parts.plug.add(g);
      });
      anchor("plug", CYL[1], 4.3, 0.15);
    }

    // --- Valve cover: two tunnels, one over each camshaft, with a valley for the spark plugs ---
    {
      const m = shell("cover", "#2358dc", 0.14), fin = shell("cover", "#22c3de", 0.3);
      const Z = 0.69, Y = 0.56, P = (x, y) => new THREE.Vector2(x, y);
      const arc = (z, q, from, to) => Array.from({ length: 17 }, (_, k) => { const a = from + (to - from) * k / 16; return P(z + Math.cos(a) * q, Y + Math.sin(a) * q); });
      const out = [P(1.06, 0), ...arc(Z, 0.37, 0, PI), P(0.32, 0.41), P(-0.32, 0.41), ...arc(-Z, 0.37, 0, PI), P(-1.06, 0)];
      const inn = [P(-1.01, 0), ...arc(-Z, 0.32, PI, 0), P(-0.37, 0.36), P(0.37, 0.36), ...arc(Z, 0.32, PI, 0), P(1.01, 0)];
      outline(add(parts.cover, slab(new THREE.Shape([...out, ...inn]), 5.3), m, 0, 3.34));
      const end = slab(new THREE.Shape(out), 0.08);
      add(parts.cover, end, m, 2.69, 3.34); add(parts.cover, end, m, -2.69, 3.34);
      for (const z of [Z, -Z]) {
        const g = slab(new THREE.Shape([...arc(z, 0.41, 0, PI), ...arc(z, 0.37, PI, 0)]), 0.07);
        for (let x = -2.4; x < 2.5; x += 0.4) if (z < 0 || x < 1.9) add(parts.cover, g, fin, x, 3.34);
      }
      add(parts.cover, rod(0.19, 0.16, 8), mat("cover", "#ffffff", { metalness: 0 }), 2.25, 4.33, Z);
      add(parts.cover, new THREE.BoxGeometry(0.3, 0.08, 0.07), mat("cover", "#262b38"), 2.25, 4.44, Z);
      anchor("cover", 1.3, 4.25, Z);
    }

    // --- Pipes: air in on one side, smoke out on the other ---
    const flows = [];
    {
      const m = shell("intake", "#2b9bd8", 0.5), n = shell("exhaust", "#ffffff", 0.5), lip = mat("intake", "#ffffff", { metalness: 0.1 });
      n.vertexColors = true; n.metalness = 0.5;
      // Heat stains the metal: blue near the engine, then purple, then gold.
      const HEAT = ["#3f74d8", "#8c4fb8", "#d0893a", "#b9a58c"].map((c) => new THREE.Color(c)), tone = new THREE.Color();
      function stain(g, from, to) {
        const uv = g.attributes.uv, c = [];
        for (let i = 0; i < uv.count; i++) {
          const h = Math.min(2.999, (from + (to - from) * uv.getX(i)) * 3), k = Math.floor(h);
          tone.copy(HEAT[k]).lerp(HEAT[k + 1], h - k); c.push(tone.r, tone.g, tone.b);
        }
        g.setAttribute("color", new THREE.Float32BufferAttribute(c, 3));
        return g;
      }
      // Each cylinder breathes through its own trumpet.
      const horn = new THREE.LatheGeometry(Array.from({ length: 12 }, (_, k) => new THREE.Vector2(0.2 + 0.19 * (k / 11) ** 2.4, k / 11 * 0.42)), 32);
      const rim = new THREE.TorusGeometry(0.39, 0.03, 10, 36).rotateX(PI / 2), collar = rod(0.26, 0.16, 28);
      add(parts.intake, bar(0.045, 4.7), lip, 0, 3.32, 1.38);
      add(parts.exhaust, stain(pipe([V(0, 1.1, -2), V(0.1, 0.5, -2), V(0.8, 0.15, -2), V(2.9, 0.1, -2)], 0.27), 0.65, 1), n);
      CYL.forEach((x, i) => {
        const a = [V(x, 3.95, 2.02), V(x, 3.55, 1.83), V(x, 3.12, 1.45), V(x, 3, 1.02)];
        const b = [V(x, 3, -1.02), V(x, 2.95, -1.5), V(x * 0.7, 2.2, -1.95), V(x * 0.2, 1.4, -2), V(0, 0.9, -2)];
        add(parts.intake, pipe(a, 0.2), m); add(parts.exhaust, stain(pipe(b, 0.19), 0, 0.68), n);
        const g = new THREE.Group(); g.position.copy(a[0]);
        g.quaternion.setFromUnitVectors(V(0, 1, 0), a[0].clone().sub(a[1]).normalize());
        add(g, horn, m); add(g, rim, lip, 0, 0.42); add(g, collar, lip, 0, -0.06);
        parts.intake.add(g);
        flows.push({ i, at: 360, curve: new THREE.CatmullRomCurve3([V(x, 4.75, 2.4), ...a, V(x, 2.93, 0.5), V(x, 2.5, 0.2)]) });
        flows.push({ i, at: 180, curve: new THREE.CatmullRomCurve3([V(x, 2.5, -0.2), V(x, 2.93, -0.5), ...b]) });
      });
      anchor("intake", CYL[2], 3.6, 2.05); anchor("exhaust", -0.6, 2, -2);
    }
    const DOTS = 7;
    const dots = new THREE.InstancedMesh(new THREE.SphereGeometry(0.06, 8, 6), new THREE.MeshBasicMaterial(), flows.length * DOTS);
    dots.frustumCulled = false; dots.raycast = () => {};
    flows.forEach((f, k) => { for (let j = 0; j < DOTS; j++) dots.setColorAt(k * DOTS + j, new THREE.Color(f.at === 360 ? "#0f6fc0" : "#3b3f4a")); });
    root.add(dots);

    for (const id in parts) parts[id].traverse((o) => { o.userData.part = id; });

    // --- Move everything to a crankshaft angle (0 to 720) and a pulled-apart amount (0 to 1) ---
    const GAS = ["#2f9fe8", "#8450d6", "#ff5a1f", "#6b7080"].map((c) => new THREE.Color(c)), FLASH = new THREE.Color("#fff3b0");
    function pose(deg, apart) {
      for (const id in parts) parts[id].position.copy(parts[id].userData.away).multiplyScalar(apart);
      crank.rotation.x = fly.rotation.x = wheels[0].rotation.x = deg * RAD;
      for (const g of [cams[0], cams[1], wheels[1], wheels[2]]) g.rotation.x = deg / 2 * RAD;
      moveBelt(deg);
      const together = Math.max(0, 1 - apart * 12);
      CYL.forEach((x, i) => {
        const l = local(deg, i), a = l * RAD, y = pinHeight(l), k = step(deg, i);
        pistons[i].position.y = y;
        rods[i].position.set(x, R * Math.cos(a), R * Math.sin(a));
        rods[i].rotation.x = -Math.asin(R * Math.sin(a) / L);
        const top = y + 0.35, h = DECK + 0.06 - top, g = gases[i];
        g.position.y = top + h / 2; g.scale.y = h;
        g.visible = together > 0;
        g.material.color.copy(GAS[k]);
        if (k === 2) g.material.color.lerp(FLASH, Math.max(0, 1 - l / 70));
        g.material.opacity = together * [0.45, 0.45 + 0.35 * mod(l, 180) / 180, 0.9 - l / 450, 0.5][k];
        sparks[i].visible = l < 25 || l > 712;
      });
      for (const v of valves) {
        const up = lift(deg, v.i, v.intake);
        v.v.position.y = -up;
        v.c.scale.y = STEM - 0.09 - 0.64 - up;
      }
      flows.forEach((f, k) => {
        const l = (local(deg, f.i) - f.at) / 180, on = together > 0 && l >= 0 && l < 1;
        for (let j = 0; j < DOTS; j++) {
          const t = (j / DOTS + l * 1.5) % 1;
          if (on) dummy.position.copy(f.curve.getPoint(t));
          dummy.rotation.x = 0;
          dummy.scale.setScalar(on ? together * Math.min(1, l * 8, (1 - l) * 8) : 0);
          dummy.updateMatrix(); dots.setMatrixAt(k * DOTS + j, dummy.matrix);
        }
      });
      dummy.scale.setScalar(1);
      dots.instanceMatrix.needsUpdate = true;
    }

    // clear: 0 solid, 1 almost invisible. A chosen outer part stays easier to see.
    function look(clear, chosen, edgeColor) {
      for (const id in parts) for (const m of parts[id].userData.mats) {
        const on = id === chosen;
        m.emissive.set(on ? "#d5301c" : "#000"); m.emissiveIntensity = on ? 0.8 : 0;
        if (m.userData.clearest) {
          m.opacity = Math.max(1 - clear * (1 - m.userData.clearest), on ? 0.45 : 0);
          m.depthWrite = m.opacity > 0.97;
        }
      }
      for (const m of edges) m.color.set(edgeColor);
    }
    // Repaint the words when the page's own font is ready.
    const ready = document.fonts ? document.fonts.load("700 112px Fredoka").then(() => signs.forEach((d) => d()), () => {}) : Promise.resolve();
    return { ready, root, parts, pose, look, isGlass: (m) => glass.includes(m) && !m.depthWrite };
  }

  window.EngineModel = { build, local, step, lift, pinHeight, CYL, FIRE };
})();
