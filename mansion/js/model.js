/* The building itself, as real geometry. No textures, no downloads.
 *
 * Units are metres. x runs along the front, y is up, z points out of the front
 * door towards the lawn. Sizes were estimated from one photograph, so change
 * the numbers in SIZE if you have measured drawings.
 *
 * Works in the browser (buildMansion) and in Node (tools/export-mansion.js). */
(function (root) {
  'use strict';

  const SIZE = {
    length: 96,      // along the front
    depth: 28,
    bays: 20,        // screen bays along the front
    endBays: 6,
    under: 6,        // underside of the screens
    storey: 4,
    storeys: 5,      // glazed storeys behind the screen
    rows: 6,         // screen rows; the top one stands free above the roof
    portal: 9.6,     // half the width of the entrance portal
  };

  const COLOURS = {
    white:   [0xf3f0e8, 0.75],
    screen:  [0x4a3426, 0.7],
    steel:   [0x2b2c33, 0.5],
    glass:   [0x26343d, 0.18],
    slab:    [0xb9b1a2, 0.85],
    recess:  [0x57524b, 0.9],
    teal:    [0x7fb3ae, 0.7],
    paving:  [0xc7a592, 0.95],
    asphalt: [0x8b8782, 0.95],
    lawn:    [0x7f8f3c, 1],
    leaf:    [0x2f4a22, 0.95],
    leaf2:   [0x4c6a2c, 0.95],
    red:     [0xc8203a, 0.8],
    pink:    [0xe8799a, 0.8],
    orange:  [0xf0764a, 0.8],
    metal:   [0xc9ccd0, 0.4],
    seal:    [0x24324f, 0.6],
    flagred: [0xbf0a30, 0.8],
    flagblue:[0x002868, 0.8],
    soil:    [0x7a4a33, 1],
  };

  // Height of the lawn: a dip in front of the forecourt, rising to the viewer,
  // and falling away to the sea behind.
  function groundHeight(x, z) {
    const s = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
    return -2.6 + 6 * s(55, 118, z) - 22 * s(-45, -110, z) - 3 * s(95, 170, Math.abs(x)) + 0.25 * Math.sin(x * 0.07) * Math.cos(z * 0.09);
  }

  function buildMansion(THREE) {
    const S = SIZE, HX = S.length / 2, BACK = -S.depth, TOP = S.under + S.rows * S.storey;
    const bay = S.length / S.bays, endBay = S.depth / S.endBays, ROOF = S.under + S.storeys * S.storey;

    const mats = {};
    for (const [name, [color, roughness]] of Object.entries(COLOURS)) {
      mats[name] = new THREE.MeshStandardMaterial({ color, roughness, metalness: name === 'glass' ? 0.3 : 0 });
      mats[name].name = name;
    }

    // Same random numbers every time, so the planting never changes.
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

    /* Collects shapes and merges them into one mesh per colour. */
    class Part {
      constructor(name) { this.group = new THREE.Group(); this.group.name = name; this.bins = {}; }
      add(geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
        const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z),
          new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));
        const g = geo.index ? geo.toNonIndexed() : geo.clone();
        (this.bins[mat] = this.bins[mat] || []).push(g.applyMatrix4(m));
        return this;
      }
      // A box given by its limits, which is how a building is easiest to describe.
      box(mat, x0, x1, y0, y1, z0, z1) {
        return this.add(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), mat, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
      }
      rod(mat, x, y0, y1, z, r0, r1 = r0, n = 8) {
        return this.add(new THREE.CylinderGeometry(r1, r0, y1 - y0, n), mat, x, (y0 + y1) / 2, z);
      }
      done() {
        for (const [mat, list] of Object.entries(this.bins)) {
          const mesh = new THREE.Mesh(merge(list), mats[mat]);
          mesh.name = this.group.name + ' ' + mat;
          mesh.castShadow = mat !== 'lawn' && mat !== 'glass';
          mesh.receiveShadow = true;
          this.group.add(mesh);
        }
        return this.group;
      }
    }

    function merge(list) {
      const out = new THREE.BufferGeometry();
      for (const key of ['position', 'normal']) {
        const total = list.reduce((n, g) => n + g.attributes[key].array.length, 0);
        const a = new Float32Array(total);
        let at = 0;
        for (const g of list) { a.set(g.attributes[key].array, at); at += g.attributes[key].array.length; }
        out.setAttribute(key, new THREE.BufferAttribute(a, 3));
      }
      return out;
    }

    const parts = {};

    /* ---- Openwork screens ------------------------------------------------ */

    // One storey-high panel: a grid of cut-corner blocks, each with a tall slot.
    // Neighbouring cut corners leave a second set of diamond openings.
    function panelGeometry(width) {
      const cols = 5, rows = 3, w = width / cols, h = S.storey / rows, c = 0.27;
      const s = new THREE.Shape();
      s.moveTo(c, 0); s.lineTo(w - c, 0); s.lineTo(w, c); s.lineTo(w, h - c);
      s.lineTo(w - c, h); s.lineTo(c, h); s.lineTo(0, h - c); s.lineTo(0, c);
      const hole = new THREE.Path();
      const m = 0.17, k = 0.42;
      hole.moveTo(w / 2, m); hole.lineTo(m, k); hole.lineTo(m, h - k); hole.lineTo(w / 2, h - m);
      hole.lineTo(w - m, h - k); hole.lineTo(w - m, k);
      s.holes.push(hole);
      const unit = new THREE.ExtrudeGeometry(s, { depth: 0.2, bevelEnabled: false });
      const list = [];
      for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) list.push(unit.clone().translate(i * w, j * h, -0.1));
      return merge(list);
    }

    // Builds a run of screen in its own flat space, starting at x = 0.
    function screen(name, bays, width, firstRow, postSkip) {
      const p = new Part(name), panel = panelGeometry(width);
      for (let i = 0; i < bays; i++) {
        for (let r = firstRow(i); r < S.rows; r++) {
          const mesh = new THREE.Mesh(panel, mats.screen);
          mesh.name = 'screen panel';
          mesh.castShadow = mesh.receiveShadow = true;
          mesh.position.set(i * width, S.under + r * S.storey, 0);
          p.group.add(mesh);
          p.box('steel', i * width, (i + 1) * width, S.under + r * S.storey - 0.09, S.under + r * S.storey + 0.09, -0.18, 0.06);
        }
        p.box('steel', i * width, (i + 1) * width, TOP - 0.1, TOP + 0.1, -0.18, 0.06);
      }
      for (let i = 0; i <= bays; i++) {
        const low = S.under + (postSkip && postSkip(i) ? 4 * S.storey : -0.5);
        p.box('steel', i * width - 0.2, i * width + 0.2, low, TOP + 0.7, -0.25, 0.45);
      }
      return p.done();
    }

    const mid = S.bays / 2;
    const front = screen('Front screen', S.bays, bay, (i) => (i >= mid - 2 && i < mid + 2 ? 4 : 0), (i) => i > mid - 2 && i < mid + 2);
    front.position.set(-HX, 0, 0);
    const back = screen('Back screen', S.bays, bay, () => 0);
    back.position.set(HX, 0, BACK); back.rotation.y = Math.PI;
    const endPost = (i) => i > 0 && i < S.endBays; // keep posts off the blank end walls
    const left = screen('Left end screen', S.endBays, endBay, () => 4, endPost);
    left.position.set(-HX, 0, BACK); left.rotation.y = -Math.PI / 2;
    const right = screen('Right end screen', S.endBays, endBay, () => 4, endPost);
    right.position.set(HX, 0, 0); right.rotation.y = Math.PI / 2;
    Object.assign(parts, { front, back, left, right });

    /* ---- Main block behind the screens ----------------------------------- */

    const core = new Part('Main block');
    const inset = 1.7;
    core.box('recess', -HX + 5, HX - 5, -3, S.under - 0.5, BACK + 5, -5);
    core.box('glass', -HX + inset, HX - inset, S.under - 0.2, ROOF - 0.2, BACK + inset, -inset);
    for (let f = 0; f <= S.storeys; f++) {
      const y = S.under + f * S.storey;
      core.box('slab', -HX + 0.5, HX - 0.5, y - 0.45, y, BACK + 0.4, -0.4);
    }
    for (let i = 0; i <= S.bays * 2; i++) {
      const x = -HX + inset + (i * (S.length - 2 * inset)) / (S.bays * 2);
      core.box('metal', x - 0.06, x + 0.06, S.under, ROOF - 0.45, -inset, -inset + 0.12);
      core.box('metal', x - 0.06, x + 0.06, S.under, ROOF - 0.45, BACK + inset - 0.12, BACK + inset);
    }
    for (const side of [-1, 1]) {
      // The large blank white wall that closes each end.
      const a = side * (HX - 0.3), b = side * (HX + 0.25);
      core.box('white', Math.min(a, b), Math.max(a, b), S.under, S.under + 4 * S.storey, BACK + 0.6, -0.6);
      // Short columns carrying the overhanging ends.
      for (let k = 0; k < 4; k++) core.rod('white', side * (HX - 2.5), -3, S.under - 0.45, -3 - (k * (S.depth - 6)) / 3, 0.45, 0.45, 14);
    }
    for (let i = 1; i < S.bays; i++) {
      const x = -HX + i * bay;
      core.rod('white', x, -3, S.under - 0.45, BACK + 2.5, 0.4, 0.4, 12);
      if (Math.abs(x) > S.portal + 1) core.rod('white', x, 0, S.under - 0.45, -2.5, 0.4, 0.4, 12);
    }
    parts.core = core.done();

    /* ---- Rooftop pavilion ------------------------------------------------ */

    const roof = new Part('Rooftop pavilion');
    const PX = 27, PF = -6, PB = BACK + 6, PY = ROOF + 8;
    roof.box('glass', -PX + 1.6, PX - 1.6, ROOF, PY, PB + 1.6, PF - 1.6);
    roof.box('white', -PX, PX, ROOF, ROOF + 0.5, PB, PF);
    roof.box('white', -PX + 1.4, PX - 1.4, ROOF + 0.5, ROOF + 3.6, PB + 1.4, PF - 1.4);
    for (let x = -PX + 0.6; x <= PX; x += (2 * PX - 1.2) / 14) {
      for (const z of [PF - 0.5, PB + 0.5]) roof.box('white', x - 0.22, x + 0.22, ROOF, PY, z - 0.3, z + 0.3);
    }
    roof.box('white', -PX - 1.6, PX + 1.6, PY, PY + 0.55, PB - 1.8, PF + 1.8);
    for (let x = -PX - 1; x <= PX + 1.01; x += 2) roof.box('white', x - 0.28, x + 0.28, PY - 0.55, PY + 0.2, PB - 2.3, PF + 2.3);
    roof.box('white', -PX + 6, PX - 6, PY + 0.55, PY + 1.25, PB + 2, PF - 1);
    roof.box('slab', -PX - 9, -PX - 4, ROOF, ROOF + 2.6, -19, -12);
    roof.box('slab', PX + 4, PX + 9, ROOF, ROOF + 2.6, -19, -12);
    parts.roof = roof.done();

    /* ---- Entrance portal ------------------------------------------------- */

    const portal = new Part('Entrance portal');
    const W = S.portal, PZ = 9, PT = 21;
    portal.box('white', -W - 1, W + 1, S.under - 1.5, S.under, -1.6, PZ + 1.2);
    portal.box('white', -W, W, PT - 1.1, PT, -1.6, PZ);
    portal.box('white', -W - 2.4, W + 2.4, PT, PT + 1.15, -0.4, PZ + 2.2);
    portal.box('white', -W - 0.6, W + 0.6, PT + 1.15, PT + 1.7, -0.4, PZ + 0.6);
    for (const x of [-8.6, -3.1, 3.1, 8.6]) {
      portal.box('white', x - 0.65, x + 0.65, S.under, PT, PZ - 1.7, PZ - 0.4);
      if (Math.abs(x) > 5) portal.box('white', x - 0.5, x + 0.5, S.under, PT, -1.5, -0.4);
    }
    for (const y of [10, 14, 18]) {
      portal.box('slab', -W + 0.6, W - 0.6, y - 0.35, y, -1.6, 2.6);
      portal.box('metal', -W + 0.6, W - 0.6, y + 0.95, y + 1.05, 2.4, 2.5);
      for (let x = -W + 0.8; x < W - 0.6; x += 0.8) portal.box('metal', x, x + 0.06, y, y + 1, 2.42, 2.48);
    }
    for (let x = -6; x <= 6; x += 2.4) portal.box('metal', x - 0.08, x + 0.08, S.under, S.under + 3.6, -1.65, -1.5);
    // The cross beam and the square plaque with a round seal, blank on purpose.
    portal.box('white', -W + 1, W - 1, 14.2, 15.6, PZ - 0.5, PZ + 0.1);
    portal.box('white', -5.4, 5.4, 13.6, 16.2, PZ + 0.05, PZ + 0.5);
    portal.box('white', -2.5, 2.5, 12.4, 17.4, PZ + 0.2, PZ + 0.95);
    const disc = (mat, r, z) => portal.add(new THREE.CylinderGeometry(r, r, 0.12, 40), mat, 0, 14.9, z, Math.PI / 2);
    disc('seal', 1.95, PZ + 0.98); disc('white', 1.6, PZ + 1.02); disc('seal', 1.25, PZ + 1.06);
    star(portal, 'white', 0.85, 0, 14.9, PZ + 1.1);

    // Flag on the portal roof: eleven stripes, one star.
    const FX = 3.2, FZ = PZ - 1, FT = PT + 13.2;
    portal.rod('metal', FX, PT + 1.7, FT + 0.5, FZ, 0.11, 0.06);
    const wave = (u) => 0.35 * Math.sin(u * 1.5) * Math.min(1, u);
    const cloth = (mat, u0, u1, y0, y1, off = 0) => {
      for (let u = u0; u < u1 - 1e-6; u += 0.3) {
        const e = Math.min(u + 0.3, u1), dz = wave(e) - wave(u), du = e - u;
        portal.add(new THREE.BoxGeometry(Math.hypot(du, dz) + 0.01, y1 - y0, 0.04 + off), mat, FX + 0.1 + (u + e) / 2, (y0 + y1) / 2, FZ + (wave(u) + wave(e)) / 2, 0, -Math.atan2(dz, du), 0);
      }
    };
    const st = 3.1 / 11;
    for (let i = 0; i < 11; i++) cloth(i % 2 ? 'white' : 'flagred', i < 5 ? 1.5 : 0, 5.4, FT - (i + 1) * st, FT - i * st);
    cloth('flagblue', 0, 1.5, FT - 5 * st, FT);
    star(portal, 'white', 0.5, FX + 0.85, FT - 2.5 * st, FZ + wave(0.75) + 0.04, 0, -0.2);
    star(portal, 'white', 0.5, FX + 0.85, FT - 2.5 * st, FZ + wave(0.75) - 0.12, 0, -0.2);
    parts.portal = portal.done();

    function star(part, mat, r, x, y, z, rx = 0, ry = 0) {
      const s = new THREE.Shape();
      for (let i = 0; i < 10; i++) {
        const a = Math.PI / 2 + (i * Math.PI) / 5, q = i % 2 ? r * 0.382 : r;
        s[i ? 'lineTo' : 'moveTo'](q * Math.cos(a), q * Math.sin(a));
      }
      part.add(new THREE.ExtrudeGeometry(s, { depth: 0.06, bevelEnabled: false }), mat, x, y, z, rx, ry);
    }

    /* ---- Curved terrace, steps and forecourt ----------------------------- */

    const terrace = new Part('Terrace and steps');
    // Half-ellipse plan centred on z = -6, as a slab from y0 to y1.
    const oval = (mat, rx, rz, y0, y1) => {
      const s = new THREE.Shape();
      for (let i = 0; i <= 72; i++) {
        const a = (i / 72) * Math.PI;
        s[i ? 'lineTo' : 'moveTo'](rx * Math.cos(a), -rz * Math.sin(a) + 6);
      }
      terrace.add(new THREE.ExtrudeGeometry(s, { depth: y1 - y0, bevelEnabled: false }), mat, 0, y0, 0, -Math.PI / 2);
    };
    const onOval = (rx, rz, a) => [rx * Math.cos(a), -6 + rz * Math.sin(a)];
    const DECK = 4.5;
    oval('recess', 55, 19, 0, DECK - 0.9);
    oval('teal', 66, 26, DECK - 1.0, DECK - 0.05);
    oval('paving', 65.6, 25.6, DECK - 0.05, DECK);
    oval('white', 64, 39, -5, 0.35);
    oval('asphalt', 63.4, 38.4, 0.35, 0.4);
    for (let i = 1; i < 28; i++) {
      const a = (i / 28) * Math.PI, [x, z] = onOval(63, 23.4, a);
      if (Math.abs(x) > 9) terrace.rod('white', x, 0.4, DECK - 1, z, 0.32, 0.32, 12);
    }
    // Low rail on the terrace edge.
    for (let i = 0; i < 120; i++) {
      const [x, z] = onOval(65.2, 25.2, (i / 120) * Math.PI), [x2, z2] = onOval(65.2, 25.2, ((i + 1) / 120) * Math.PI);
      if (Math.abs(x) < 9 || Math.abs(x2) < 9 || Math.abs(x) > 58) continue; // gaps for steps and drives
      terrace.rod('metal', x, DECK, DECK + 0.95, z, 0.04, 0.04, 5);
      terrace.add(new THREE.BoxGeometry(Math.hypot(x2 - x, z2 - z), 0.08, 0.08), 'metal', (x + x2) / 2, DECK + 0.97, (z + z2) / 2, 0, -Math.atan2(z2 - z, x2 - x));
    }
    // Urns with plants along the white forecourt wall.
    for (let i = 3; i < 48; i++) {
      const [x, z] = onOval(63.2, 38.2, (i / 51) * Math.PI);
      terrace.rod('white', x, 0.4, 0.75, z, 0.28, 0.28, 10).rod('white', x, 0.75, 1.35, z, 0.25, 0.52, 12);
      terrace.add(new THREE.IcosahedronGeometry(0.42, 0), 'leaf2', x, 1.55, z);
    }
    // Steps: a short flight at the doors, a wide one to the forecourt.
    const flight = (w, z0, y0, y1, n, tread) => {
      for (let i = 0; i < n; i++) terrace.box('white', -w, w, y1 - 0.3, y0 - (i * (y0 - y1)) / n, z0 + i * tread, z0 + (i + 1) * tread + 0.02);
    };
    flight(W, PZ + 1.2, S.under, DECK, 8, 0.36);
    flight(8, 19.6, DECK, 0.4, 24, 0.38);
    for (const side of [-1, 1]) {
      const s = new THREE.Shape();
      s.moveTo(0, 0); s.lineTo(9.6, 0); s.lineTo(9.6, 1); s.lineTo(0.3, 5.3); s.lineTo(0, 5.3);
      terrace.add(new THREE.ExtrudeGeometry(s, { depth: 0.8, bevelEnabled: false }), 'white', side * 8.4 + 0.4, 0.4, 19.4, 0, -Math.PI / 2);
      terrace.box('metal', side * 3 - 0.04, side * 3 + 0.04, DECK, DECK + 1, 19.6, 19.7);
      // Drive curving up to the terrace.
      ribbon([[61, DECK, 2], [70, 4.1, 0], [80, 2.6, -1], [92, 0, 0], [106, -2.6, 5], [122, -4.2, 16]].map(([x, y, z]) => [side * x, y, z]), 8);
    }
    function ribbon(points, width) {
      const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
      const n = 40, p = curve.getPoints(n);
      for (let i = 0; i < n; i++) {
        const d = p[i + 1].clone().sub(p[i]), flat = Math.hypot(d.x, d.z), mx = p[i].clone().add(p[i + 1]).multiplyScalar(0.5);
        const yaw = -Math.atan2(d.z, d.x), pitch = Math.atan2(d.y, flat), len = d.length() + 0.02;
        const seg = (mat, w, h, drop, off) => {
          const g = new THREE.BoxGeometry(len, h, w); g.translate(0, -drop, off); g.rotateZ(pitch);
          terrace.add(g, mat, mx.x, mx.y, mx.z, 0, yaw);
        };
        seg('paving', width, 0.3, 0.15, 0); seg('teal', 0.5, 1, 0.52, width / 2); seg('teal', 0.5, 1, 0.52, -width / 2);
        if (mx.y > -2) terrace.box('recess', mx.x - 1, mx.x + 1, -5, mx.y - 0.5, mx.z - 3, mx.z + 3);
      }
    }
    parts.terrace = terrace.done();

    /* ---- Grounds --------------------------------------------------------- */

    const land = new Part('Grounds');
    const field = new THREE.PlaneGeometry(420, 400, 84, 80).rotateX(-Math.PI / 2).translate(0, 0, 60);
    const fp = field.attributes.position;
    for (let i = 0; i < fp.count; i++) fp.setY(i, groundHeight(fp.getX(i), fp.getZ(i)));
    field.computeVertexNormals();
    land.add(field, 'lawn');

    const bush = (x, z, r, mat = 'leaf', flower, count = 6) => {
      const y = groundHeight(x, z);
      for (let i = 0; i < 4; i++) {
        const q = r * (0.6 + 0.4 * rnd());
        land.add(new THREE.IcosahedronGeometry(q, 1), i % 3 ? mat : 'leaf2', x + (rnd() - 0.5) * r * 1.5, y + q * 0.6, z + (rnd() - 0.5) * r * 1.2, rnd() * 3, rnd() * 3, 0, 1, 0.85, 1);
      }
      if (flower) for (let i = 0; i < count; i++) {
        const a = rnd() * 6.3, e = 0.3 + rnd() * 1.1;
        land.add(new THREE.IcosahedronGeometry(0.2 + r * 0.07, 0), flower, x + 1.25 * r * Math.cos(a) * Math.cos(e), y + 0.4 * r + r * Math.sin(e), z + 1.2 * r * Math.sin(a) * Math.cos(e));
      }
    };
    // Hedge that follows the forecourt wall, with bougainvillea on the left.
    for (let i = 0; i <= 64; i++) {
      const a = (0.06 + (0.88 * i) / 64) * Math.PI, [x, z] = onOval(69, 45, a);
      const bloom = x < -22 && x > -48;
      bush(x, z, bloom ? 1.7 : 1.15, i % 4 ? 'leaf' : 'leaf2', bloom ? 'red' : i % 5 === 0 ? 'pink' : null, bloom ? 26 : 5);
    }
    for (const [x, z, r] of [[-46, 48, 1.6], [-41, 51, 1.7], [-37, 53, 1.3]]) bush(x, z, r, 'leaf', 'red', 34);
    for (let i = 0; i < 9; i++) bush(-88 - i * 2.6, 24 + i * 3, 1.9 + rnd());

    // Hibiscus in the corner of the photograph.
    const hx = -71, hz = 109, hy = groundHeight(hx, hz);
    land.rod('soil', hx, hy - 0.2, hy + 0.12, hz, 2.6, 2.4, 24);
    land.add(new THREE.TorusGeometry(2.6, 0.13, 6, 32), 'white', hx, hy + 0.12, hz, Math.PI / 2);
    for (let i = 0; i < 9; i++) {
      const lean = 0.12 + rnd() * 0.3, dir = rnd() * 6.3, len = 2.6 + rnd() * 1.8;
      const g = new THREE.CylinderGeometry(0.03, 0.06, len, 5).translate(0, len / 2, 0);
      land.add(g, 'soil', hx, hy, hz, lean * Math.cos(dir), 0, lean * Math.sin(dir));
      const end = new THREE.Vector3(0, 1, 0).applyEuler(new THREE.Euler(lean * Math.cos(dir), 0, lean * Math.sin(dir)));
      for (let k = 0; k < 42; k++) {
        const t = len * (0.3 + 0.75 * rnd()), s = 0.13 + rnd() * 0.12;
        const at = [hx + end.x * t + (rnd() - 0.5) * 1.3, hy + end.y * t + (rnd() - 0.5) * 0.7, hz + end.z * t + (rnd() - 0.5) * 1.3];
        const flower = k % 14 === 0;
        land.add(new THREE.IcosahedronGeometry(s, 0), flower ? ['orange', 'pink', 'white'][i % 3] : k % 3 ? 'leaf' : 'leaf2', ...at, rnd() * 3, rnd() * 3, 0, 1, flower ? 0.8 : 0.35, 1);
      }
    }

    // Trees at the edges of the site.
    for (const [x, z, h] of [[-112, 30, 13], [-118, 12, 15], [-108, -30, 12], [104, 34, 11], [112, 8, 14], [100, -34, 12], [122, 40, 12]]) {
      const y = groundHeight(x, z);
      land.rod('soil', x, y - 1, y + h * 0.6, z, 0.45, 0.25);
      for (let i = 0; i < 9; i++) {
        const r = h * (0.16 + 0.1 * rnd());
        land.add(new THREE.IcosahedronGeometry(r, 1), i % 2 ? 'leaf' : 'leaf2', x + (rnd() - 0.5) * h * 0.6, y + h * (0.6 + 0.32 * rnd()), z + (rnd() - 0.5) * h * 0.6);
      }
    }
    // Empty flagpoles on the forecourt, and street lamps.
    for (let i = 0; i < 10; i++) land.rod('metal', -45 + i * 2.7, 0.4, 9, 17 + i * 1.05, 0.08, 0.05);
    for (const [x, z, face] of [[-57, 44, 1], [-82, 28, 1], [-101, 22, 1], [57, 44, -1], [82, 28, -1]]) {
      const y = groundHeight(x, z);
      land.rod('metal', x, y, y + 12, z, 0.14, 0.08);
      land.add(new THREE.CylinderGeometry(0.06, 0.07, 2.2, 6), 'metal', x + face, y + 12.2, z, 0, 0, face * -1.35);
      land.box('white', x + face * 2 - 0.55, x + face * 2 + 0.55, y + 12.3, y + 12.55, z - 0.25, z + 0.25);
    }
    parts.land = land.done();

    const group = new THREE.Group();
    group.name = 'Executive Mansion';
    for (const p of Object.values(parts)) { p.userData.home = p.position.clone(); group.add(p); }

    // Pull the layers apart: 0 is built, 1 is fully separated.
    const away = { front: [0, 0, 20], back: [0, 0, -26], left: [-22, 0, 0], right: [22, 0, 0], roof: [0, 17, 0], portal: [0, 0, 42] };
    function explode(t) {
      for (const [k, [x, y, z]] of Object.entries(away)) {
        const h = parts[k].userData.home;
        parts[k].position.set(h.x + x * t, h.y + y * t, h.z + z * t);
      }
    }
    return { group, parts, mats, explode };
  }

  const api = { buildMansion, groundHeight, SIZE };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.Mansion = api;
})(typeof self !== 'undefined' ? self : this);
