// Turns the numbers into something you can look at: a single atom with its
// electron shells, and a molecule as balls and sticks.
//
// Nothing here knows anything about the page. Each builder hands back a group
// to drop into the scene and a step() to call on every frame.
(function (root) {
  const T = root.THREE;
  const M = root.Molecules;

  // Three.js draws a cylinder standing up the y axis, so every stick has to be
  // turned to point from one atom to the other.
  const UP = new T.Vector3(0, 1, 0);
  function aimAt(mesh, from, to) {
    const dir = new T.Vector3().subVectors(to, from);
    mesh.position.copy(from).addScaledVector(dir, 0.5);
    mesh.quaternion.setFromUnitVectors(UP, dir.clone().normalize());
    mesh.scale.y = dir.length();
    return mesh;
  }

  function shiny(colour, opt) {
    return new T.MeshStandardMaterial({ color: colour, metalness: 0.1, roughness: 0.35, ...opt });
  }

  // --- One atom -------------------------------------------------------------

  // The middle, then a ring of electrons for each shell. Real atoms are nothing
  // like this - the electrons are a fuzzy cloud, not dots on a wire - but this
  // is the picture everybody is taught first, and it does get the counting right.
  function atom(z, chem) {
    const group = new T.Group();
    const el = chem.element(z);
    const rings = chem.shells(z);
    const protons = z;
    const neutrons = Math.max(0, Math.round(el.mass) - z);

    // --- the middle
    const core = new T.Group();
    group.add(core);
    const balls = protons + neutrons;
    // Drawing 250 little balls for uranium would be a mess, so big nuclei get
    // shown as one lump instead.
    if (balls <= 60) {
      const geo = new T.SphereGeometry(0.26, 16, 12);
      const red = shiny(0xe8503a), grey = shiny(0xb9c0d0);
      // Spread them over a sphere so none sit exactly on top of another.
      const golden = Math.PI * (3 - Math.sqrt(5));
      const r = 0.2 + Math.cbrt(balls) * 0.22;
      for (let i = 0; i < balls; i++) {
        const y = balls === 1 ? 0 : 1 - (i / (balls - 1)) * 2;
        const ring = Math.sqrt(Math.max(0, 1 - y * y)), a = i * golden;
        const b = new T.Mesh(geo, i < protons ? red : grey);
        b.position.set(Math.cos(a) * ring * r, y * r, Math.sin(a) * ring * r);
        core.add(b);
      }
    } else {
      const lump = new T.Mesh(new T.SphereGeometry(0.2 + Math.cbrt(balls) * 0.2, 24, 18), shiny(0xd4604a));
      core.add(lump);
    }

    // --- the shells
    const shells = [];
    rings.forEach((count, i) => {
      const spin = new T.Group();
      const radius = 1.5 + i * 0.95;
      // Each shell is tipped over a bit more than the last, so they do not all
      // lie flat on top of each other.
      spin.rotation.x = (i % 2 ? 1 : -1) * (0.3 + i * 0.16);
      spin.rotation.z = i * 0.5;
      const wire = new T.Mesh(new T.TorusGeometry(radius, 0.012, 6, 90),
        new T.MeshBasicMaterial({ color: 0x8fa2c8, transparent: true, opacity: 0.55 }));
      spin.add(wire);
      const dot = new T.SphereGeometry(0.15, 12, 10);
      const blue = shiny(0x47b7ff, { emissive: 0x18384f });
      for (let k = 0; k < count; k++) {
        const a = k * 2 * Math.PI / count;
        const e = new T.Mesh(dot, blue);
        e.position.set(Math.cos(a) * radius, Math.sin(a) * radius, 0);
        spin.add(e);
      }
      group.add(spin);
      shells.push({ spin, count, radius, speed: 0.5 / (i + 1) });
    });

    const span = 1.5 + Math.max(0, rings.length - 1) * 0.95 + 0.5;
    return {
      group, span, shells: rings, protons, neutrons,
      step(t, running) {
        if (!running) return;
        core.rotation.y = t * 0.25;
        for (const s of shells) s.spin.rotation.y = t * s.speed;
      }
    };
  }

  // --- A molecule -----------------------------------------------------------

  // Balls for atoms, sticks for bonds. The balls are drawn much smaller than
  // real atoms really are, because at the real size they swallow the sticks and
  // you cannot see the shape any more.
  function molecule(mol) {
    const group = new T.Group();
    // Everything goes in an inner group that never moves, so the molecule can
    // be laid the right way round once and then spun as a whole.
    const inner = new T.Group();
    group.add(inner);
    const picks = [];                       // the balls, for tapping on
    const geoBall = new T.SphereGeometry(1, 24, 18);
    const geoStick = new T.CylinderGeometry(1, 1, 1, 14, 1, true);

    mol.atoms.forEach((a, i) => {
      const ball = new T.Mesh(geoBall, shiny(M.colourOf(a.el), { roughness: 0.28 }));
      const size = 0.12 + M.radiusOf(a.el) * 0.25;
      ball.scale.setScalar(size);
      ball.position.set(a.x, a.y, a.z);
      ball.userData = { atom: i, el: a.el, size };
      inner.add(ball);
      picks.push(ball);
    });

    // A double bond is drawn as two sticks side by side, a triple as three.
    // They have to be pushed apart along a direction that is square to the bond.
    const sticks = new T.Group();
    inner.add(sticks);
    mol.bonds.forEach((b) => {
      const from = new T.Vector3(mol.atoms[b.a].x, mol.atoms[b.a].y, mol.atoms[b.a].z);
      const to = new T.Vector3(mol.atoms[b.b].x, mol.atoms[b.b].y, mol.atoms[b.b].z);
      const dir = new T.Vector3().subVectors(to, from).normalize();
      let side = new T.Vector3(0, 0, 1).cross(dir);
      if (side.lengthSq() < 1e-6) side = new T.Vector3(0, 1, 0).cross(dir);
      side.normalize();
      const n = b.order || 1;
      const gap = n === 1 ? 0 : 0.12;
      for (let k = 0; k < n; k++) {
        const off = side.clone().multiplyScalar((k - (n - 1) / 2) * gap * 2);
        // Half the stick in each atom's own colour, so you can see what joins what.
        [[mol.atoms[b.a].el, from, to], [mol.atoms[b.b].el, to, from]].forEach(([el, s, e]) => {
          const mid = new T.Vector3().addVectors(s, e).multiplyScalar(0.5);
          const rod = new T.Mesh(geoStick, shiny(M.colourOf(el), { roughness: 0.5 }));
          rod.scale.x = rod.scale.z = n === 1 ? 0.085 : 0.055;
          aimAt(rod, s.clone().add(off), mid.add(off));
          rod.userData = { bond: true };
          sticks.add(rod);
        });
      }
    });

    // Lay the molecule down so its longest direction goes across the screen.
    // Without this a long chain can end up pointing at the camera, where it
    // looks like a blob instead of a chain.
    let far = 0, axis = null;
    for (let i = 0; i < mol.atoms.length; i++) {
      for (let j = i + 1; j < mol.atoms.length; j++) {
        const a = mol.atoms[i], b = mol.atoms[j];
        const d = (a.x - b.x) ** 2 + (a.y - b.y) ** 2 + (a.z - b.z) ** 2;
        if (d > far) { far = d; axis = new T.Vector3(a.x - b.x, a.y - b.y, a.z - b.z); }
      }
    }
    if (axis && far > 1e-6) {
      inner.quaternion.setFromUnitVectors(axis.normalize(), new T.Vector3(1, 0, 0));
    }

    // How much room the molecule needs on screen. Growing the balls or
    // pulling them apart makes it bigger, and a stage watches this so the
    // camera stands back far enough to keep the whole thing in frame.
    let out = 0, fat = 0;
    const measure = () => {
      made.span = Math.max(1.4, ...mol.atoms.map((p) =>
        Math.hypot(p.x, p.y, p.z) * (1 + out) + M.radiusOf(p.el) * (1 + fat * 1.9)));
    };

    const made = {
      group, picks, span: mol.span,
      // Pull the atoms apart so you can see inside a crowded molecule.
      spread(amount) {
        out = amount;
        picks.forEach((ball, i) => {
          const a = mol.atoms[i];
          ball.position.set(a.x * (1 + amount), a.y * (1 + amount), a.z * (1 + amount));
        });
        sticks.visible = amount < 0.02;
        measure();
      },
      // Show the balls at something closer to their real size.
      puff(amount) {
        fat = amount;
        picks.forEach((ball) => {
          ball.scale.setScalar(ball.userData.size * (1 + amount * 1.9));
        });
        measure();
      },
      step(t, running) { if (running) group.rotation.y = t * 0.3; }
    };
    return made;
  }

  const API = { atom, molecule, aimAt };
  if (typeof module === "object" && module.exports) module.exports = API;
  root.ChemModel = API;
})(typeof window === "object" ? window : globalThis);
