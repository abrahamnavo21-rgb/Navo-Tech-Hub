// The molecule library. Every molecule here is written as a short recipe, and
// the builder at the bottom works out where each atom actually sits in space.
//
// A recipe is a list of atoms. The first one is the middle of the molecule.
// Every other one says which atom it hangs off (`to`).
//
//   { el: "O", geom: "bent", h: 2 }   an oxygen with a bent shape and 2 hydrogens
//   { el: "C", to: 0, order: 2 }      a carbon double bonded to atom 0
//
// `h` is how many hydrogens to hang off that atom; the builder puts them in
// whatever directions are still free. To add a molecule, copy a line and change
// it. You never have to type any coordinates.
(function (root) {
  const RAD = Math.PI / 180;

  // How far the middle of one atom sits from the middle of the next, in
  // ten-millionths of a millimetre (ångströms). Two radii added together give
  // the length of the bond between them, which is close enough to draw.
  const RADIUS = {
    H: 0.31, He: 0.28, Li: 1.28, Be: 0.96, B: 0.84, C: 0.76, N: 0.71, O: 0.66,
    F: 0.57, Ne: 0.58, Na: 1.66, Mg: 1.41, Al: 1.21, Si: 1.11, P: 1.07, S: 1.05,
    Cl: 1.02, Ar: 1.06, K: 2.03, Ca: 1.76, Ti: 1.60, Cr: 1.39, Mn: 1.39,
    Fe: 1.32, Co: 1.26, Ni: 1.24, Cu: 1.32, Zn: 1.22, Br: 1.20, Ag: 1.45,
    Sn: 1.39, I: 1.39, Ba: 2.15, Pt: 1.36, Au: 1.36, Hg: 1.32, Pb: 1.46
  };

  // The colours chemists have used for atom models since the 1950s, so a model
  // here looks like one in a textbook. Anything not listed comes out pink.
  const COLOUR = {
    H: 0xffffff, C: 0x2b2b33, N: 0x2f68d8, O: 0xe03b2f, F: 0x4ed34e,
    Cl: 0x3fc23f, Br: 0x9a4a1e, I: 0x7b3fa8, He: 0x49e3d6, Ne: 0x49e3d6,
    Ar: 0x49e3d6, Kr: 0x49e3d6, Xe: 0x49e3d6, P: 0xff9933, S: 0xf2d13c,
    B: 0xd9a0a0, Li: 0x9b59d0, Na: 0x9b59d0, K: 0x9b59d0, Mg: 0x3fa34a,
    Ca: 0x3fa34a, Ba: 0x3fa34a, Ti: 0x9a9a9a, Fe: 0xd4761a, Cu: 0xc8731f,
    Zn: 0x7d80b0, Ag: 0xc0c4cc, Au: 0xffd24a, Hg: 0xa0a0b4, Pb: 0x5a6070,
    Al: 0xbfa6a6, Si: 0xc8a06e, Pt: 0xd0d4dc
  };

  const colourOf = (el) => (el in COLOUR ? COLOUR[el] : 0xff6fb3);
  const radiusOf = (el) => RADIUS[el] || 1.2;

  // A single bond is the two radii added up. Double and triple bonds pull the
  // atoms closer, which is why a C=C is shorter than a C-C.
  const SQUEEZE = { 1: 1, 2: 0.87, 3: 0.78 };
  function bondLength(a, b, order) {
    return (radiusOf(a) + radiusOf(b)) * (SQUEEZE[order] || 1);
  }

  // --- Vector odds and ends -------------------------------------------------

  const v = (x, y, z) => ({ x, y, z });
  const addV = (a, b) => v(a.x + b.x, a.y + b.y, a.z + b.z);
  const subV = (a, b) => v(a.x - b.x, a.y - b.y, a.z - b.z);
  const scale = (a, k) => v(a.x * k, a.y * k, a.z * k);
  const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
  const cross = (a, b) => v(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x);
  const len = (a) => Math.sqrt(dot(a, a));
  function unit(a) { const l = len(a); return l < 1e-9 ? v(1, 0, 0) : scale(a, 1 / l); }

  // Turn a vector around an axis by an angle. Everything that aims an atom in
  // the right direction is built out of this.
  function spin(point, axis, angle) {
    const k = unit(axis), c = Math.cos(angle), s = Math.sin(angle);
    return addV(addV(scale(point, c), scale(cross(k, point), s)),
      scale(k, dot(k, point) * (1 - c)));
  }

  // The turn that swings direction `from` onto direction `to`.
  function swing(dirs, from, to) {
    const a = unit(from), b = unit(to);
    const d = Math.max(-1, Math.min(1, dot(a, b)));
    if (d > 0.999999) return dirs.slice();
    // Facing exactly backwards: any sideways axis will do.
    const axis = d < -0.999999
      ? unit(cross(a, Math.abs(a.x) < 0.9 ? v(1, 0, 0) : v(0, 1, 0)))
      : cross(a, b);
    const angle = Math.acos(d);
    return dirs.map((p) => spin(p, axis, angle));
  }

  // --- The shapes atoms arrange themselves in -------------------------------

  // Electrons push each other as far apart as they can get. That is the whole
  // reason molecules have shapes, and these are the shapes it produces.
  function cone(count, tilt) {
    const out = [];
    for (let i = 0; i < count; i++) {
      const a = i * 2 * Math.PI / count;
      out.push(v(Math.sin(tilt) * Math.cos(a), Math.sin(tilt) * Math.sin(a), Math.cos(tilt)));
    }
    return out;
  }

  const SHAPES = {
    lin: [v(0, 0, 1), v(0, 0, -1)],                                 // 180°
    bent: [v(0, 0, 1), v(Math.sin(104.5 * RAD), 0, Math.cos(104.5 * RAD))],
    bent120: [v(0, 0, 1), v(Math.sin(120 * RAD), 0, Math.cos(120 * RAD))],
    trig: [v(0, 0, 1), v(Math.sin(120 * RAD), 0, Math.cos(120 * RAD)),
      v(Math.sin(240 * RAD), 0, Math.cos(240 * RAD))],
    pyr: cone(3, 68.2 * RAD),                                        // 107°, like ammonia
    tetra: [v(0, 0, 1), ...cone(3, 109.47 * RAD).map((p) => v(p.x, p.y, -Math.abs(p.z)))],
    // Five cannot be spread evenly over a sphere, so they split into two
    // groups: three round the waist, one straight up, one straight down.
    // Those two sorts of position are not equivalent, which is the point.
    bipyr: [v(0, 0, 1), v(0, 0, -1), ...cone(3, Math.PI / 2)],
    // Four in a square, left over when six positions lose two to spare pairs.
    square: [v(1, 0, 0), v(-1, 0, 0), v(0, 1, 0), v(0, -1, 0)],
    oct: [v(0, 0, 1), v(0, 0, -1), v(1, 0, 0), v(-1, 0, 0), v(0, 1, 0), v(0, -1, 0)]
  };
  // One atom on its own still needs a list to take a slot from.
  SHAPES.one = [v(0, 0, 1), v(0, 0, -1)];

  function shapeOf(spec) {
    if (spec.geom && SHAPES[spec.geom]) return SHAPES[spec.geom];
    return SHAPES.tetra;
  }

  // --- Building a molecule from its recipe ----------------------------------

  function build(recipe) {
    const atoms = [], bonds = [];
    const slots = [];   // the directions still free on each atom

    // Put an atom down and work out which way its own bonds will point.
    function put(el, pos, dirs) {
      atoms.push({ el, x: pos.x, y: pos.y, z: pos.z });
      slots.push(dirs.slice());
      return atoms.length - 1;
    }

    // Aim a shape so its first arm points back at the atom we came from, then
    // roll it so the next arm sits as far from the grandparent as it can. That
    // roll is what gives a chain of carbons its zig-zag.
    function aim(spec, back, grand) {
      let dirs = swing(shapeOf(spec), SHAPES.lin[0], back);
      if (!grand) return dirs;
      const axis = back;
      const side = (p) => subV(p, scale(axis, dot(p, axis)));   // flatten against the axis
      const want = scale(unit(side(scale(grand, -1))), 1);
      const have = dirs[1] ? side(dirs[1]) : null;
      if (!have || len(have) < 1e-6) return dirs;
      const h = unit(have);
      let angle = Math.acos(Math.max(-1, Math.min(1, dot(h, want))));
      if (dot(cross(h, want), unit(axis)) < 0) angle = -angle;
      return dirs.map((p) => spin(p, axis, angle));
    }

    recipe.forEach((spec, i) => {
      if (i === 0) { put(spec.el, v(0, 0, 0), shapeOf(spec)); return; }
      const p = spec.to === undefined ? i - 1 : spec.to;
      const order = spec.order || 1;
      const out = slots[p].shift();
      if (!out) throw new Error("no room left on atom " + p + " for " + spec.el);
      const from = atoms[p];
      const pos = addV(v(from.x, from.y, from.z), scale(out, bondLength(from.el, spec.el, order)));
      // Which way the grandparent lies, so the new atom can turn away from it.
      const grandIdx = recipe[p] && recipe[p].to !== undefined ? recipe[p].to : (p > 0 ? 0 : -1);
      const grand = p > 0 && grandIdx >= 0 && grandIdx !== p
        ? subV(atoms[grandIdx], from) : null;
      const me = put(spec.el, pos, aim(spec, scale(out, -1), grand));
      slots[me].shift();                       // the first arm points back at the parent
      bonds.push({ a: p, b: me, order });
    });

    // Hydrogens last, so they take whatever room the heavy atoms left.
    recipe.forEach((spec, i) => {
      for (let n = 0; n < (spec.h || 0); n++) {
        const out = slots[i].shift();
        if (!out) throw new Error("no room left for a hydrogen on atom " + i);
        const from = atoms[i];
        const pos = addV(v(from.x, from.y, from.z), scale(out, bondLength(from.el, "H", 1)));
        const h = put("H", pos, []);
        bonds.push({ a: i, b: h, order: 1 });
      }
    });

    return centre({ atoms, bonds });
  }

  // A ring cannot be grown atom by atom, because the last bond has to meet back
  // up with the first. So a ring is laid out as a ring: the heavy atoms on a
  // circle, and whatever hangs off them pointing outwards.
  //
  // With a double bond in it, like benzene, the ring is flat. With only single
  // bonds the atoms cannot keep their angles while staying flat, so the ring
  // buckles up and down into the shape chemists call a chair.
  function ring(count, el, bondOrders, outer) {
    const atoms = [], bonds = [];
    const flat = !!bondOrders;
    const side = bondLength(el, el, 1) * (flat ? 0.92 : 1);
    const r = side / (2 * Math.sin(Math.PI / count));

    // How far each atom sits out of the ring's plane.
    //
    // Three atoms always lie in a plane, so a three-ring cannot buckle at all:
    // its angles are stuck at 60 degrees, which is what makes it so strained.
    // An even ring can alternate up and down the whole way round, which is the
    // chair. An odd ring larger than three cannot alternate evenly, so it
    // lifts a single atom instead: the shape chemists call an envelope.
    const pucker = count === 3 ? () => 0
      : count % 2 === 0 ? (i) => (i % 2 ? 0.25 : -0.25)
        : (i) => (i === count - 1 ? 0.35 : 0);
    const lifts = [];
    for (let i = 0; i < count; i++) {
      const a = i * 2 * Math.PI / count;
      const lift = flat ? 0 : pucker(i);
      lifts.push(lift);
      atoms.push({ el, x: Math.cos(a) * r, y: Math.sin(a) * r, z: lift });
      bonds.push({ a: i, b: (i + 1) % count, order: bondOrders ? bondOrders[i % bondOrders.length] : 1 });
    }
    for (let i = 0; i < count; i++) {
      const a = i * 2 * Math.PI / count;
      const out = v(Math.cos(a), Math.sin(a), 0);
      // One entry means every position round the ring carries the same thing,
      // as in benzene. Otherwise each position is spelled out, so a ring with
      // something hanging off it cannot quietly repeat that something.
      const extras = (outer.length === 1 ? outer[0] : outer[i]) || [];
      // Two of them on a buckled ring: one straight up or down (chemists call
      // that one axial), one pushed outwards (equatorial). On a flat ring there
      // is only one, and it lies in the plane.
      const up = lifts[i] >= 0 ? 1 : -1;
      extras.forEach((spec, k) => {
        const d = bondLength(el, spec.el, 1);
        const dir = unit(extras.length > 1
          ? (k === 0 ? v(out.x * 0.3, out.y * 0.3, up) : v(out.x, out.y, -up * 0.35))
          : v(out.x, out.y, flat ? 0 : up * 0.3));
        const at = v(atoms[i].x + dir.x * d, atoms[i].y + dir.y * d, atoms[i].z + dir.z * d);
        atoms.push({ el: spec.el, x: at.x, y: at.y, z: at.z });
        const mine = atoms.length - 1;
        bonds.push({ a: i, b: mine, order: 1 });

        // Something hanging off the ring can carry hydrogens of its own: the
        // O of an alcohol, the N of an amine, the carbon of a methyl group.
        // They take up the room the ring is not using, pointing outwards.
        for (let n = 0; n < (spec.h || 0); n++) {
          const arms = shapeOf(spec);
          // Swing the atom's own shape so its first arm points back at the
          // ring, then take the arms after that for the hydrogens.
          const own = swing(arms, arms[0], scale(dir, -1))[n + 1] || scale(dir, 1);
          const hd = bondLength(spec.el, "H", 1);
          atoms.push({ el: "H", x: at.x + own.x * hd, y: at.y + own.y * hd, z: at.z + own.z * hd });
          bonds.push({ a: mine, b: atoms.length - 1, order: 1 });
        }
      });
    }
    return centre({ atoms, bonds });
  }

  // Slide the whole thing so the middle sits at the origin and it spins nicely.
  function centre(m) {
    const n = m.atoms.length;
    const mid = m.atoms.reduce((a, p) => addV(a, p), v(0, 0, 0));
    const c = scale(mid, 1 / n);
    m.atoms = m.atoms.map((p) => ({ el: p.el, x: p.x - c.x, y: p.y - c.y, z: p.z - c.z }));
    m.span = Math.max(1.4, ...m.atoms.map((p) => len(p) + radiusOf(p.el)));
    return m;
  }

  // --- The library ----------------------------------------------------------

  const LIBRARY = [
    // --- The air and the sea
    { name: "Water", formula: "H2O", group: "Everyday", shape: "Bent",
      about: "Two hydrogens hang off one oxygen at a wonky angle. That bend is why water sticks to itself, climbs up plants and freezes into six-sided snowflakes.",
      recipe: [{ el: "O", geom: "bent", h: 2 }] },
    { name: "Oxygen", formula: "O2", group: "Everyday", shape: "Straight",
      about: "The gas you breathe. Two oxygens hold hands twice over, which is called a double bond.",
      recipe: [{ el: "O", geom: "lin" }, { el: "O", to: 0, order: 2, geom: "lin" }] },
    { name: "Nitrogen", formula: "N2", group: "Everyday", shape: "Straight",
      about: "Four out of five breaths. The two atoms grip each other three times over, so tightly that almost nothing can pull them apart.",
      recipe: [{ el: "N", geom: "lin" }, { el: "N", to: 0, order: 3, geom: "lin" }] },
    { name: "Carbon dioxide", formula: "CO2", group: "Everyday", shape: "Straight",
      about: "What you breathe out, and the bubbles in fizzy drinks. Perfectly straight, with the carbon in the middle.",
      recipe: [{ el: "C", geom: "lin" }, { el: "O", to: 0, order: 2, geom: "lin" }, { el: "O", to: 0, order: 2, geom: "lin" }] },
    { name: "Ozone", formula: "O3", group: "Everyday", shape: "Bent",
      about: "Three oxygens in a bend. High in the sky it soaks up the sunburn part of sunlight and keeps it off us.",
      recipe: [{ el: "O", geom: "bent120" }, { el: "O", to: 0, order: 2, geom: "bent120" }, { el: "O", to: 0, geom: "bent120" }] },
    { name: "Hydrogen", formula: "H2", group: "Everyday", shape: "Straight",
      about: "The smallest molecule there is. Lighter than air, and it burns into pure water.",
      recipe: [{ el: "H", geom: "lin" }, { el: "H", to: 0, geom: "lin" }] },
    { name: "Carbon monoxide", formula: "CO", group: "Everyday", shape: "Straight",
      about: "Made when something burns without enough air. It has no smell at all, which is exactly what makes it so dangerous.",
      recipe: [{ el: "C", geom: "lin" }, { el: "O", to: 0, order: 3, geom: "lin" }] },
    { name: "Laughing gas", formula: "N2O", group: "Everyday", shape: "Straight",
      about: "Nitrous oxide. A dentist's painkiller, a racing car's extra kick, and the gas that puffs up squirty cream.",
      recipe: [{ el: "N", geom: "lin" }, { el: "N", to: 0, order: 2, geom: "lin" },
        { el: "O", to: 1, order: 2, geom: "lin" }] },

    // --- Around the house
    { name: "Ammonia", formula: "NH3", group: "House", shape: "Pyramid",
      about: "The sharp smell in floor cleaner. Three hydrogens sit under a nitrogen like the legs of a stool.",
      recipe: [{ el: "N", geom: "pyr", h: 3 }] },
    { name: "Methane", formula: "CH4", group: "House", shape: "Tetrahedron",
      about: "Natural gas, the flame on a cooker. Four hydrogens spread out as far from each other as they can get.",
      recipe: [{ el: "C", geom: "tetra", h: 4 }] },
    { name: "Table salt", formula: "NaCl", group: "House", shape: "Pair",
      about: "Sodium gives an electron to chlorine and they stick. In the salt pot they stack into cubes, which is why a salt grain has flat sides.",
      recipe: [{ el: "Na", geom: "lin" }, { el: "Cl", to: 0, geom: "lin" }] },
    { name: "Hydrogen peroxide", formula: "H2O2", group: "House", shape: "Twist",
      about: "Water with one extra oxygen, and that extra one makes it bleach hair and fizz on a cut.",
      recipe: [{ el: "O", geom: "bent", h: 1 }, { el: "O", to: 0, geom: "bent", h: 1 }] },
    { name: "Rubbing alcohol", formula: "C3H8O", group: "House", shape: "Branch",
      about: "Isopropyl alcohol, the wipe that cleans a cut or a screen. The chain forks, with the oxygen on the middle carbon rather than the end.",
      recipe: [{ el: "C", geom: "tetra", h: 3 }, { el: "C", to: 0, geom: "tetra", h: 1 },
        { el: "C", to: 1, geom: "tetra", h: 3 }, { el: "O", to: 1, geom: "bent", h: 1 }] },
    { name: "Antifreeze", formula: "C2H6O2", group: "House", shape: "Chain",
      about: "Ethylene glycol. An oxygen on each end of a short chain, which lets it grip water so well that the mixture will not freeze.",
      recipe: [{ el: "C", geom: "tetra", h: 2 }, { el: "C", to: 0, geom: "tetra", h: 2 },
        { el: "O", to: 0, geom: "bent", h: 1 }, { el: "O", to: 1, geom: "bent", h: 1 }] },
    { name: "Glycerol", formula: "C3H8O3", group: "House", shape: "Chain",
      about: "Three carbons, each with an oxygen. It is the sweet, syrupy part of soap, moisturiser and icing.",
      recipe: [{ el: "C", geom: "tetra", h: 2 }, { el: "C", to: 0, geom: "tetra", h: 1 },
        { el: "C", to: 1, geom: "tetra", h: 2 }, { el: "O", to: 0, geom: "bent", h: 1 },
        { el: "O", to: 1, geom: "bent", h: 1 }, { el: "O", to: 2, geom: "bent", h: 1 }] },
    { name: "Baking soda", formula: "NaHCO3", group: "House", shape: "Flat middle",
      about: "Meet it with vinegar and it lets go of its carbon dioxide at once. That is the fizz, and it is what makes cakes rise.",
      recipe: [{ el: "C", geom: "trig" }, { el: "O", to: 0, order: 2, geom: "bent" },
        { el: "O", to: 0, geom: "bent", h: 1 }, { el: "O", to: 0, geom: "bent" },
        { el: "Na", to: 3, geom: "lin" }] },
    { name: "Vinegar", formula: "CH3COOH", group: "Acids and bases", shape: "Chain",
      about: "Acetic acid. The sour taste and the smell of a chip shop. The right-hand end lets go of one hydrogen, and that is what makes it an acid.",
      recipe: [{ el: "C", geom: "tetra", h: 3 }, { el: "C", to: 0, geom: "trig" },
        { el: "O", to: 1, order: 2, geom: "bent" }, { el: "O", to: 1, geom: "bent", h: 1 }] },
    { name: "Sulfuric acid", formula: "H2SO4", group: "Acids and bases", shape: "Tetrahedron",
      about: "The acid in a car battery. One of the most useful and most dangerous liquids ever made.",
      recipe: [{ el: "S", geom: "tetra" }, { el: "O", to: 0, order: 2, geom: "bent" },
        { el: "O", to: 0, order: 2, geom: "bent" }, { el: "O", to: 0, geom: "bent", h: 1 },
        { el: "O", to: 0, geom: "bent", h: 1 }] },
    { name: "Hydrochloric acid", formula: "HCl", group: "Acids and bases", shape: "Pair",
      about: "The acid in your own stomach, strong enough to dissolve dinner. In water the chlorine keeps both electrons and lets the hydrogen go, and that loose hydrogen is what makes it an acid.",
      recipe: [{ el: "Cl", geom: "lin", h: 1 }] },
    { name: "Nitric acid", formula: "HNO3", group: "Acids and bases", shape: "Flat middle",
      about: "Fierce enough to dissolve copper. Lightning makes a little of it in the air, and rain carries it down to feed plants.",
      recipe: [{ el: "N", geom: "trig" }, { el: "O", to: 0, order: 2, geom: "bent" },
        { el: "O", to: 0, order: 2, geom: "bent" }, { el: "O", to: 0, geom: "bent", h: 1 }] },
    { name: "Phosphoric acid", formula: "H3PO4", group: "Acids and bases", shape: "Tetrahedron",
      about: "The tang in a cola. A phosphorus in the middle, holding four oxygens at the corners of a pyramid.",
      recipe: [{ el: "P", geom: "tetra" }, { el: "O", to: 0, order: 2, geom: "bent" },
        { el: "O", to: 0, geom: "bent", h: 1 }, { el: "O", to: 0, geom: "bent", h: 1 },
        { el: "O", to: 0, geom: "bent", h: 1 }] },
    { name: "Carbonic acid", formula: "H2CO3", group: "Acids and bases", shape: "Flat middle",
      about: "What carbon dioxide turns into when it dissolves in water. It is the prickle in fizzy water, and it is slowly turning the sea sour.",
      recipe: [{ el: "C", geom: "trig" }, { el: "O", to: 0, order: 2, geom: "bent" },
        { el: "O", to: 0, geom: "bent", h: 1 }, { el: "O", to: 0, geom: "bent", h: 1 }] },
    { name: "Formic acid", formula: "CH2O2", group: "Acids and bases", shape: "Flat",
      about: "The sting in an ant bite and in a nettle. The simplest acid a carbon can make.",
      recipe: [{ el: "C", geom: "trig", h: 1 }, { el: "O", to: 0, order: 2, geom: "bent" },
        { el: "O", to: 0, geom: "bent", h: 1 }] },
    { name: "Caustic soda", formula: "NaOH", group: "Acids and bases", shape: "Pair",
      about: "Sodium hydroxide, the opposite of an acid. It unblocks drains by turning fat into soap, and it will do the same to skin.",
      recipe: [{ el: "O", geom: "bent", h: 1 }, { el: "Na", to: 0, geom: "lin" }] },

    // --- Carbon chains
    { name: "Ethane", formula: "C2H6", group: "Carbon chains", shape: "Chain",
      about: "Two carbons holding six hydrogens. The hydrogens on one end sit in the gaps left by the other end.",
      recipe: [{ el: "C", geom: "tetra", h: 3 }, { el: "C", to: 0, geom: "tetra", h: 3 }] },
    { name: "Ethene", formula: "C2H4", group: "Carbon chains", shape: "Flat",
      about: "A double bond locks the two carbons flat, so the whole molecule lies in one plane. Fruit gives it off to tell other fruit to ripen.",
      recipe: [{ el: "C", geom: "trig", h: 2 }, { el: "C", to: 0, order: 2, geom: "trig", h: 2 }] },
    { name: "Ethyne", formula: "C2H2", group: "Carbon chains", shape: "Straight",
      about: "A triple bond pulls everything into one straight line. Burnt with oxygen it cuts through steel.",
      recipe: [{ el: "C", geom: "lin", h: 1 }, { el: "C", to: 0, order: 3, geom: "lin", h: 1 }] },
    { name: "Propane", formula: "C3H8", group: "Carbon chains", shape: "Zig-zag",
      about: "Camping gas. Three carbons in a zig-zag, because every carbon wants its four arms spread apart.",
      recipe: [{ el: "C", geom: "tetra", h: 3 }, { el: "C", to: 0, geom: "tetra", h: 2 },
        { el: "C", to: 1, geom: "tetra", h: 3 }] },
    { name: "Butane", formula: "C4H10", group: "Carbon chains", shape: "Zig-zag",
      about: "The gas in a lighter. Squeezed hard enough it turns into the liquid you can see sloshing inside.",
      recipe: [{ el: "C", geom: "tetra", h: 3 }, { el: "C", to: 0, geom: "tetra", h: 2 },
        { el: "C", to: 1, geom: "tetra", h: 2 }, { el: "C", to: 2, geom: "tetra", h: 3 }] },
    { name: "Octane", formula: "C8H18", group: "Carbon chains", shape: "Long zig-zag",
      about: "Petrol is mostly chains about this long. Longer chains make diesel, then candle wax, then tar.",
      recipe: Array.from({ length: 8 }, (_, i) => ({
        el: "C", geom: "tetra", h: i === 0 || i === 7 ? 3 : 2, ...(i ? { to: i - 1 } : {})
      })) },
    { name: "Methanol", formula: "CH3OH", group: "Carbon chains", shape: "Chain",
      about: "Wood alcohol. It looks and smells like drinking alcohol but it is a poison, and it blinds people.",
      recipe: [{ el: "C", geom: "tetra", h: 3 }, { el: "O", to: 0, geom: "bent", h: 1 }] },
    { name: "Ethanol", formula: "C2H5OH", group: "Carbon chains", shape: "Chain",
      about: "The alcohol in beer and wine, and the stuff in hand gel. Yeast makes it out of sugar.",
      recipe: [{ el: "C", geom: "tetra", h: 3 }, { el: "C", to: 0, geom: "tetra", h: 2 },
        { el: "O", to: 1, geom: "bent", h: 1 }] },
    { name: "Formaldehyde", formula: "CH2O", group: "Carbon chains", shape: "Flat",
      about: "Flat as a sheet of paper. It preserves things, and it drifts around in space between the stars.",
      recipe: [{ el: "C", geom: "trig", h: 2 }, { el: "O", to: 0, order: 2, geom: "bent" }] },
    { name: "Acetone", formula: "C3H6O", group: "Carbon chains", shape: "Flat middle",
      about: "Nail polish remover. Your own body makes a little of it when it burns fat.",
      recipe: [{ el: "C", geom: "trig" }, { el: "O", to: 0, order: 2, geom: "bent" },
        { el: "C", to: 0, geom: "tetra", h: 3 }, { el: "C", to: 0, geom: "tetra", h: 3 }] },

    { name: "Propene", formula: "C3H6", group: "Carbon chains", shape: "Flat end",
      about: "A three-carbon chain with one double bond. Millions of these are joined end to end to make polypropylene, the plastic of bottle caps and chairs.",
      recipe: [{ el: "C", geom: "trig", h: 2 }, { el: "C", to: 0, order: 2, geom: "trig", h: 1 },
        { el: "C", to: 1, geom: "tetra", h: 3 }] },
    { name: "Acetaldehyde", formula: "C2H4O", group: "Carbon chains", shape: "Flat end",
      about: "What your body turns alcohol into before it can get rid of it. It is also the smell of a very ripe apple.",
      recipe: [{ el: "C", geom: "tetra", h: 3 }, { el: "C", to: 0, geom: "trig", h: 1 },
        { el: "O", to: 1, order: 2, geom: "bent" }] },
    { name: "Methylamine", formula: "CH5N", group: "Carbon chains", shape: "Chain",
      about: "Methane with a nitrogen in place of one hydrogen. It is the smell of old fish, and the first step towards every protein there is.",
      recipe: [{ el: "C", geom: "tetra", h: 3 }, { el: "N", to: 0, geom: "pyr", h: 2 }] },
    { name: "Hydrogen cyanide", formula: "HCN", group: "Carbon chains", shape: "Straight",
      about: "A carbon gripping a nitrogen three times over, with one hydrogen on the end. Famously deadly, and it smells faintly of almonds.",
      recipe: [{ el: "C", geom: "lin", h: 1 }, { el: "N", to: 0, order: 3, geom: "lin" }] },

    // --- Rings
    { name: "Benzene", formula: "C6H6", group: "Rings", shape: "Flat ring",
      about: "Six carbons in a perfect flat hexagon. The spare electrons are not stuck in one place: they smear right around the ring like a doughnut.",
      ring: { count: 6, el: "C", orders: [2, 1], outer: [[{ el: "H" }]] } },
    { name: "Cyclohexane", formula: "C6H12", group: "Rings", shape: "Chair",
      about: "The same six carbons, but with no double bonds the ring cannot stay flat. It buckles into a shape chemists call a chair.",
      ring: { count: 6, el: "C", orders: null, outer: [[{ el: "H" }, { el: "H" }]] } },
    { name: "Cyclopentane", formula: "C5H10", group: "Rings", shape: "Envelope",
      about: "A ring of five. It very nearly lies flat, with one carbon lifted out of line like the flap of an envelope.",
      ring: { count: 5, el: "C", orders: null, outer: [[{ el: "H" }, { el: "H" }]] } },
    { name: "Cyclopropane", formula: "C3H6", group: "Rings", shape: "Triangle",
      about: "Three carbons forced into a triangle. Carbon wants its bonds about 109 degrees apart and here they are bent to 60, so the ring is under strain and springs open easily.",
      ring: { count: 3, el: "C", orders: null, outer: [[{ el: "H" }, { el: "H" }]] } },
    { name: "Phenol", formula: "C6H6O", group: "Rings", shape: "Ring and tail",
      about: "Benzene with one hydrogen swapped for an oxygen and a hydrogen. The first antiseptic ever used in surgery, and it still smells of old hospitals.",
      ring: { count: 6, el: "C", orders: [2, 1], outer: [[{ el: "O", geom: "bent", h: 1 }],
        [{ el: "H" }], [{ el: "H" }], [{ el: "H" }], [{ el: "H" }], [{ el: "H" }]] } },
    { name: "Toluene", formula: "C7H8", group: "Rings", shape: "Ring and tail",
      about: "Benzene wearing one carbon like a hat. It is the smell of paint stripper and permanent markers.",
      ring: { count: 6, el: "C", orders: [2, 1], outer: [[{ el: "C", geom: "tetra", h: 3 }],
        [{ el: "H" }], [{ el: "H" }], [{ el: "H" }], [{ el: "H" }], [{ el: "H" }]] } },
    { name: "Aniline", formula: "C6H7N", group: "Rings", shape: "Ring and tail",
      about: "Benzene with a nitrogen on it. Nearly every bright dye in your clothes was built starting from this one molecule.",
      ring: { count: 6, el: "C", orders: [2, 1], outer: [[{ el: "N", geom: "pyr", h: 2 }],
        [{ el: "H" }], [{ el: "H" }], [{ el: "H" }], [{ el: "H" }], [{ el: "H" }]] } },

    // --- Life
    { name: "Glucose", formula: "C6H12O6", group: "Life", shape: "Chain",
      about: "Sugar. Plants build it out of air and water using sunlight, and almost every living thing burns it for energy. Shown here as the open chain; in water most of it curls round into a ring.",
      recipe: [{ el: "C", geom: "trig", h: 1 }, { el: "O", to: 0, order: 2, geom: "bent" },
        { el: "C", to: 0, geom: "tetra", h: 1 }, { el: "C", to: 2, geom: "tetra", h: 1 },
        { el: "C", to: 3, geom: "tetra", h: 1 }, { el: "C", to: 4, geom: "tetra", h: 1 },
        { el: "C", to: 5, geom: "tetra", h: 2 },
        { el: "O", to: 2, geom: "bent", h: 1 }, { el: "O", to: 3, geom: "bent", h: 1 },
        { el: "O", to: 4, geom: "bent", h: 1 }, { el: "O", to: 5, geom: "bent", h: 1 },
        { el: "O", to: 6, geom: "bent", h: 1 }] },
    { name: "Glycine", formula: "C2H5NO2", group: "Life", shape: "Chain",
      about: "The smallest of the twenty amino acids. String hundreds of amino acids together and you have a protein: hair, muscle, or the stuff that digests your dinner.",
      recipe: [{ el: "C", geom: "trig" }, { el: "O", to: 0, order: 2, geom: "bent" },
        { el: "O", to: 0, geom: "bent", h: 1 },
        { el: "C", to: 0, geom: "tetra", h: 2 }, { el: "N", to: 3, geom: "pyr", h: 2 }] },
    { name: "Lactic acid", formula: "C3H6O3", group: "Life", shape: "Chain",
      about: "Your muscles make it when they run out of air, and it is what makes them ache the next day. It also sours milk into yoghurt.",
      recipe: [{ el: "C", geom: "trig" }, { el: "O", to: 0, order: 2, geom: "bent" },
        { el: "O", to: 0, geom: "bent", h: 1 },
        { el: "C", to: 0, geom: "tetra", h: 1 }, { el: "O", to: 3, geom: "bent", h: 1 },
        { el: "C", to: 3, geom: "tetra", h: 3 }] },
    { name: "Urea", formula: "CH4N2O", group: "Life", shape: "Flat middle",
      about: "How your body throws away spare nitrogen, in wee. Making it in a laboratory in 1828 proved that life runs on ordinary chemistry.",
      recipe: [{ el: "C", geom: "trig" }, { el: "O", to: 0, order: 2, geom: "bent" },
        { el: "N", to: 0, geom: "pyr", h: 2 }, { el: "N", to: 0, geom: "pyr", h: 2 }] },

    // --- Odd shapes
    { name: "Sulfur hexafluoride", formula: "SF6", group: "Odd shapes", shape: "Octahedron",
      about: "Six fluorines wrapped right round the sulfur, like the corners of a diamond shape. So heavy that a paper boat floats on it.",
      recipe: [{ el: "S", geom: "oct" }, ...Array.from({ length: 6 }, () => ({ el: "F", to: 0, geom: "lin" }))] },
    { name: "Boron trifluoride", formula: "BF3", group: "Odd shapes", shape: "Flat triangle",
      about: "Boron is happy with only three bonds, so this one lies completely flat, like a road sign.",
      recipe: [{ el: "B", geom: "trig" }, { el: "F", to: 0, geom: "lin" },
        { el: "F", to: 0, geom: "lin" }, { el: "F", to: 0, geom: "lin" }] },
    { name: "Carbon tetrachloride", formula: "CCl4", group: "Odd shapes", shape: "Tetrahedron",
      about: "Methane with every hydrogen swapped for a big chlorine. It used to fill fire extinguishers until people found out how poisonous it is.",
      recipe: [{ el: "C", geom: "tetra" }, ...Array.from({ length: 4 }, () => ({ el: "Cl", to: 0, geom: "lin" }))] },
    { name: "Phosphine", formula: "PH3", group: "Odd shapes", shape: "Pyramid",
      about: "Ammonia's heavier cousin. It smells of rotting fish and catches fire in air all by itself.",
      recipe: [{ el: "P", geom: "pyr", h: 3 }] },
    { name: "Hydrogen sulfide", formula: "H2S", group: "Odd shapes", shape: "Bent",
      about: "Water's smelly relation: the same shape, but sulfur instead of oxygen. It is the smell of rotten eggs.",
      recipe: [{ el: "S", geom: "bent", h: 2 }] },
    { name: "Sulfur dioxide", formula: "SO2", group: "Odd shapes", shape: "Bent",
      about: "Volcanoes breathe it out. In the air it turns rain sour enough to eat into stone statues.",
      recipe: [{ el: "S", geom: "bent120" }, { el: "O", to: 0, order: 2, geom: "bent" },
        { el: "O", to: 0, order: 2, geom: "bent" }] },
    { name: "Silicon dioxide", formula: "SiO2", group: "Odd shapes", shape: "Straight unit",
      about: "Sand, quartz and glass. In real sand each silicon shares its oxygens with its neighbours, on and on, which is why a grain is so hard.",
      recipe: [{ el: "Si", geom: "lin" }, { el: "O", to: 0, order: 2, geom: "lin" },
        { el: "O", to: 0, order: 2, geom: "lin" }] },
    { name: "Phosphorus pentachloride", formula: "PCl5", group: "Odd shapes", shape: "Two pyramids",
      about: "Five is an awkward number. Three chlorines sit round the waist and two more go straight up and down, so not every corner of this molecule is the same.",
      recipe: [{ el: "P", geom: "bipyr" }, { el: "Cl", to: 0, geom: "lin" }, { el: "Cl", to: 0, geom: "lin" },
        { el: "Cl", to: 0, geom: "lin" }, { el: "Cl", to: 0, geom: "lin" }, { el: "Cl", to: 0, geom: "lin" }] },
    { name: "Xenon tetrafluoride", formula: "XeF4", group: "Odd shapes", shape: "Flat square",
      about: "Xenon was supposed to react with nothing at all. It holds six positions, two of them taken by spare pairs above and below, which leaves the four fluorines in a flat square.",
      recipe: [{ el: "Xe", geom: "square" }, { el: "F", to: 0, geom: "lin" }, { el: "F", to: 0, geom: "lin" },
        { el: "F", to: 0, geom: "lin" }, { el: "F", to: 0, geom: "lin" }] },
    { name: "Sulfur trioxide", formula: "SO3", group: "Odd shapes", shape: "Flat triangle",
      about: "Three oxygens in a flat triangle round a sulfur. Meet it with water and it becomes sulfuric acid, which is how acid rain is made.",
      recipe: [{ el: "S", geom: "trig" }, { el: "O", to: 0, order: 2, geom: "bent" },
        { el: "O", to: 0, order: 2, geom: "bent" }, { el: "O", to: 0, order: 2, geom: "bent" }] },
    { name: "Chloroform", formula: "CHCl3", group: "Odd shapes", shape: "Tetrahedron",
      about: "Methane with three of its hydrogens swapped for chlorine. The anaesthetic of Victorian operating theatres, long since replaced by safer ones.",
      recipe: [{ el: "C", geom: "tetra", h: 1 }, { el: "Cl", to: 0, geom: "lin" },
        { el: "Cl", to: 0, geom: "lin" }, { el: "Cl", to: 0, geom: "lin" }] },
    { name: "Chloromethane", formula: "CH3Cl", group: "Odd shapes", shape: "Tetrahedron",
      about: "Methane with one hydrogen swapped for a chlorine. Sea plants make millions of tonnes of it every year.",
      recipe: [{ el: "C", geom: "tetra", h: 3 }, { el: "Cl", to: 0, geom: "lin" }] }
  ];

  // Work every recipe out once, now, so the page never has to wait.
  const MOLECULES = LIBRARY.map((m) => {
    const built = m.ring
      ? ring(m.ring.count, m.ring.el, m.ring.orders, m.ring.outer)
      : build(m.recipe);
    return Object.assign({}, m, built);
  });

  const GROUPS = [...new Set(MOLECULES.map((m) => m.group))];

  // A name always means exactly one molecule. A formula need not: propene and
  // cyclopropane are both C3H6, built from the same atoms in a different
  // arrangement. So a name is tried first, and a formula gives the first
  // molecule in the library that is made of those atoms.
  function molecule(key) {
    const k = String(key).trim().toLowerCase();
    return MOLECULES.find((m) => m.name.toLowerCase() === k)
      || MOLECULES.find((m) => m.formula.toLowerCase() === k);
  }

  const API = { MOLECULES, GROUPS, molecule, colourOf, radiusOf, bondLength, build, ring, SHAPES };
  if (typeof module === "object" && module.exports) module.exports = API;
  root.Molecules = API;
  root.MOLECULES = MOLECULES;
})(typeof window === "object" ? window : globalThis);
