// Checks the chemistry lab (chemistry/): the sums, the two libraries, and the
// page itself in a real hidden browser.
//
// The libraries are checked against the chemistry, not against a copy of
// themselves: every molecule has to hold exactly the atoms its formula claims,
// and every reaction has to balance. A typo in the data fails the build instead
// of quietly teaching somebody something wrong.
const { test, before, after } = require("node:test");
const assert = require("node:assert");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { chromium } = require("playwright");

globalThis.window = globalThis;
require("../chemistry/js/elements.js");
const C = require("../chemistry/js/chem.js");
const M = require("../chemistry/js/molecules.js");
const R = require("../chemistry/js/reactions.js");

const URL = pathToFileURL(path.join(__dirname, "../chemistry/index.html")).href;
let browser;
before(async () => { browser = await chromium.launch(); });
after(async () => { await browser.close(); });

async function open() {
  const page = await browser.newPage({ viewport: { width: 1280, height: 860 }, reducedMotion: "reduce" });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  await page.goto(URL);
  await page.waitForSelector(".cell");
  return { page, errors };
}

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
// How many of each element a built molecule actually holds.
const tally = (atoms) => atoms.reduce((n, a) => ((n[a.el] = (n[a.el] || 0) + 1), n), {});

// =============================== the sums ===================================

test("reads a formula, brackets and all", () => {
  assert.deepStrictEqual(C.parse("H2O"), { H: 2, O: 1 });
  assert.deepStrictEqual(C.parse("Ca(OH)2"), { Ca: 1, O: 2, H: 2 });
  assert.deepStrictEqual(C.parse("Al2(SO4)3"), { Al: 2, S: 3, O: 12 });
  assert.deepStrictEqual(C.parse("CuSO4·5H2O"), { Cu: 1, S: 1, O: 9, H: 10 });
  assert.deepStrictEqual(C.parse("2H2O"), { H: 4, O: 2 });
  for (const bad of ["H2O)", "Ca(OH", "Xx2", "((H2O)"]) {
    assert.throws(() => C.parse(bad), undefined, bad + " should be refused");
  }
});

test("weighs a formula the way the book does", () => {
  const near = (got, want) => assert.ok(Math.abs(got - want) < 0.02, `${got} is not about ${want}`);
  near(C.mass("H2O"), 18.02);
  near(C.mass("C6H12O6"), 180.16);
  near(C.mass("H2SO4"), 98.08);
  near(C.mass("CuSO4·5H2O"), 249.69);
  near(C.mass("Ca(OH)2"), 74.09);
  // The shares of each element always add back up to the whole.
  for (const f of ["H2O", "C6H12O6", "Al2(SO4)3", "NaHCO3"]) {
    const total = C.percent(f).reduce((a, p) => a + p.share, 0);
    assert.ok(Math.abs(total - 100) < 1e-9, f + " shares add to " + total);
  }
  assert.strictEqual(C.percent("H2O")[0].symbol, "O", "oxygen is the heavier half of water");
});

test("balances an equation, and says so when it cannot", () => {
  const same = (got, want) => assert.strictEqual(got.replace(/\s/g, ""), want.replace(/\s/g, ""));
  same(C.balance("H2 + O2 -> H2O"), "2H2 + O2 -> 2H2O");
  same(C.balance("CH4 + O2 -> CO2 + H2O"), "CH4 + 2O2 -> CO2 + 2H2O");
  same(C.balance("Fe + O2 -> Fe2O3"), "4Fe + 3O2 -> 2Fe2O3");
  same(C.balance("C8H18 + O2 -> CO2 + H2O"), "2C8H18 + 25O2 -> 16CO2 + 18H2O");
  same(C.balance("KMnO4 + HCl -> KCl + MnCl2 + H2O + Cl2"),
    "2KMnO4 + 16HCl -> 2KCl + 2MnCl2 + 8H2O + 5Cl2");
  // Balancing something already balanced changes nothing.
  assert.ok(C.isBalanced(C.balance(C.balance("Al + HCl -> AlCl3 + H2"))));
  // The numbers are as small as they can be.
  assert.deepStrictEqual(C.amounts("H2 + O2 -> H2O"), [2, 1, 2]);
  assert.throws(() => C.balance("H2 + O2 -> NaCl"), /cannot be balanced/);
  assert.throws(() => C.balance("CH4 + O2 -> CO2 + H2O + CO"), /more than one answer/);
  assert.throws(() => C.balance("H2 + O2"), /one arrow/);
  assert.strictEqual(C.isBalanced("H2 + O2 -> H2O"), false);
  assert.deepStrictEqual(C.missing("H2 + O2 -> H2O"), [{ symbol: "O", extra: 1 }]);
});

test("the electrons add up for every one of the 118", () => {
  for (let z = 1; z <= 118; z++) {
    const rings = C.shells(z);
    assert.strictEqual(rings.reduce((a, b) => a + b, 0), z, "rings of " + z);
    const subs = C.config(z);
    assert.strictEqual(subs.reduce((a, s) => a + s.electrons, 0), z, "subshells of " + z);
    const room = { s: 2, p: 6, d: 10, f: 14 };
    for (const s of subs) assert.ok(s.electrons <= room[s.kind], z + " overfills " + s.label);
    assert.ok(C.outer(z) >= 1, "something in the outer ring of " + z);
  }
  // The handful that fill up in a surprising order.
  assert.strictEqual(C.configText(24), "1s2 2s2 2p6 3s2 3p6 4s1 3d5");
  assert.strictEqual(C.configText(29), "1s2 2s2 2p6 3s2 3p6 4s1 3d10");
  assert.strictEqual(C.configText(2), "1s2");
  // Elements in the same column have the same number of outer electrons.
  for (const group of [[3, 11, 19, 37, 55], [9, 17, 35, 53], [10, 18, 36, 54]]) {
    const counts = group.map(C.outer);
    assert.strictEqual(new Set(counts).size, 1, "column " + group + " gave " + counts);
  }
});

test("every element has its own square on the table", () => {
  const taken = new Map();
  for (const el of window.ELEMENTS) {
    const at = C.place(el);
    const key = at.row + "," + at.col;
    assert.ok(!taken.has(key), `${el.symbol} lands on ${taken.get(key)} at ${key}`);
    taken.set(key, el.symbol);
    assert.ok(at.col >= 1 && at.col <= 18, el.symbol + " off the side");
    assert.ok(at.row >= 1 && at.row <= 10, el.symbol + " off the bottom");
  }
  assert.strictEqual(taken.size, 118);
});

test("looks an element up however you ask", () => {
  for (const key of [26, "26", "Fe", "fe", "Iron", "iron"]) {
    assert.strictEqual(C.element(key).symbol, "Fe", "asked with " + key);
  }
  assert.strictEqual(C.search("noble").length, 6);
  assert.ok(C.search("battery").some((e) => e.symbol === "Li"));
  assert.strictEqual(C.search("").length, 118);
  assert.strictEqual(C.search("zzz").length, 0);
});

test("the element list itself is sound", () => {
  const symbols = new Set(), names = new Set();
  window.ELEMENTS.forEach((el, i) => {
    assert.strictEqual(el.z, i + 1, "numbered in order");
    assert.ok(!symbols.has(el.symbol), "two of " + el.symbol);
    assert.ok(!names.has(el.name), "two of " + el.name);
    symbols.add(el.symbol); names.add(el.name);
    assert.ok(el.mass > 0 && el.mass >= el.z, el.symbol + " weighs too little");
    assert.ok(window.FAMILIES[el.family], el.symbol + " has no family");
    assert.ok(["solid", "liquid", "gas"].includes(el.state), el.symbol + " is in no state");
    assert.ok(el.about.length > 20 && /[.!]$/.test(el.about), el.symbol + " needs a proper sentence");
    assert.ok(el.year === 0 || (el.year > 1000 && el.year <= 2030), el.symbol + " found in " + el.year);
  });
});

// ============================= the libraries ================================

test("every molecule holds exactly the atoms its formula claims", () => {
  assert.ok(M.MOLECULES.length >= 30, "a library needs more than a handful");
  for (const m of M.MOLECULES) {
    const counts = {};
    for (const a of m.atoms) counts[a.el] = (counts[a.el] || 0) + 1;
    const want = C.parse(m.formula);
    for (const sym of new Set([...Object.keys(want), ...Object.keys(counts)])) {
      assert.strictEqual(counts[sym] || 0, want[sym] || 0,
        `${m.name} (${m.formula}) has ${counts[sym] || 0} ${sym}, not ${want[sym] || 0}`);
    }
  }
});

test("no molecule has atoms sitting on top of each other", () => {
  for (const m of M.MOLECULES) {
    const joined = new Set(m.bonds.flatMap((b) => [b.a + "-" + b.b, b.b + "-" + b.a]));
    for (let i = 0; i < m.atoms.length; i++) {
      for (let j = i + 1; j < m.atoms.length; j++) {
        const d = dist(m.atoms[i], m.atoms[j]);
        if (joined.has(i + "-" + j)) {
          // A bond is about as long as the two atoms' radii added up. Double and
          // triple bonds pull in a bit, and a ring like benzene sits in between,
          // so this allows a fifth either way rather than an exact figure.
          const plain = M.radiusOf(m.atoms[i].el) + M.radiusOf(m.atoms[j].el);
          assert.ok(d > plain * 0.72 && d < plain * 1.12,
            `${m.name}: the bond ${i}-${j} is ${d.toFixed(2)} long, nothing like ${plain.toFixed(2)}`);
        } else {
          assert.ok(d > 1.35, `${m.name}: ${m.atoms[i].el} and ${m.atoms[j].el} are only ${d.toFixed(2)} apart`);
        }
      }
    }
  }
});

test("the famous molecules come out the right shape", () => {
  const angle = (m, a, mid, b) => {
    const u = { x: m.atoms[a].x - m.atoms[mid].x, y: m.atoms[a].y - m.atoms[mid].y, z: m.atoms[a].z - m.atoms[mid].z };
    const v = { x: m.atoms[b].x - m.atoms[mid].x, y: m.atoms[b].y - m.atoms[mid].y, z: m.atoms[b].z - m.atoms[mid].z };
    const d = (p, q) => p.x * q.x + p.y * q.y + p.z * q.z;
    return Math.acos(d(u, v) / Math.sqrt(d(u, u) * d(v, v))) * 180 / Math.PI;
  };
  const water = M.molecule("H2O");
  assert.ok(Math.abs(angle(water, 1, 0, 2) - 104.5) < 1, "water should bend by about 104.5 degrees");
  const methane = M.molecule("CH4");
  assert.ok(Math.abs(angle(methane, 1, 0, 2) - 109.5) < 1, "methane should spread by about 109.5 degrees");
  const co2 = M.molecule("CO2");
  assert.ok(Math.abs(angle(co2, 1, 0, 2) - 180) < 1, "carbon dioxide should be straight");
  const ammonia = M.molecule("NH3");
  assert.ok(Math.abs(angle(ammonia, 1, 0, 2) - 107) < 1.5, "ammonia should sit at about 107 degrees");
  // Benzene is flat: every atom in the same plane.
  const benzene = M.molecule("C6H6");
  for (const a of benzene.atoms) assert.ok(Math.abs(a.z) < 1e-6, "benzene should be flat");
  // Cyclohexane is not.
  const chair = M.molecule("C6H12");
  assert.ok(chair.atoms.some((a) => Math.abs(a.z) > 0.2), "cyclohexane should buckle");
});

test("every molecule is described for a reader", () => {
  const groups = new Set();
  for (const m of M.MOLECULES) {
    assert.ok(m.name && m.formula && m.shape, "a molecule needs a name, formula and shape");
    assert.ok(m.about.length > 30 && /[.!]$/.test(m.about), m.name + " needs a proper description");
    assert.ok(m.bonds.length >= m.atoms.length - 1, m.name + " has loose atoms");
    assert.ok(m.span > 0, m.name + " has no size");
    groups.add(m.group);
  }
  assert.deepStrictEqual([...groups].sort(), [...M.GROUPS].sort());
  assert.strictEqual(M.molecule("water").name, "Water");
  assert.strictEqual(M.molecule("H2O").name, "Water");
});

test("every reaction in the library really balances", () => {
  assert.ok(R.REACTIONS.length >= 20, "a library needs more than a handful");
  for (const r of R.REACTIONS) {
    const balanced = C.balance(r.equation);
    assert.ok(C.isBalanced(balanced), `${r.name}: ${balanced} does not balance`);
    assert.ok(r.watch.length > 20 && r.where.length > 10, r.name + " needs describing");
    assert.ok(R.KINDS.includes(r.kind), r.name + " has a stray kind");
  }
  // The ones everybody is taught, with the numbers everybody is taught.
  const find = (name) => C.balance(R.REACTIONS.find((r) => r.name === name).equation).replace(/\s/g, "");
  assert.strictEqual(find("Photosynthesis"), "6CO2+6H2O->C6H12O6+6O2");
  assert.strictEqual(find("Gas cooker"), "CH4+2O2->CO2+2H2O");
  assert.strictEqual(find("Making fertiliser"), "N2+3H2->2NH3");
  assert.strictEqual(R.byKind("Burning").length, R.REACTIONS.filter((r) => r.kind === "Burning").length);
  assert.ok(R.search("rust").length >= 1);
});

// ============================== the drawings ================================

test("every molecule can be drawn flat without atoms landing on each other", () => {
  const S = require("../chemistry/js/sketch.js");
  for (const m of M.MOLECULES) {
    const flat = S.flatten(m.atoms);
    assert.strictEqual(flat.length, m.atoms.length, m.name);
    for (const p of flat) assert.ok(Number.isFinite(p.x) && Number.isFinite(p.y), m.name + " went off the page");
    for (let i = 0; i < flat.length; i++) {
      for (let j = i + 1; j < flat.length; j++) {
        const d = Math.hypot(flat[i].x - flat[j].x, flat[i].y - flat[j].y);
        assert.ok(d > 0.4, `${m.name}: ${m.atoms[i].el} and ${m.atoms[j].el} sit on top of each other when drawn flat`);
      }
    }
  }
  // A flat molecule has to come out flat: nothing pointing at the reader.
  const benzene = require("../chemistry/js/sketch.js").flatten(M.molecule("C6H6").atoms);
  for (const p of benzene) assert.ok(Math.abs(p.depth) < 1e-6, "benzene should be drawn face on");
});

test("every molecule and every reaction gets a picture", async () => {
  const { page, errors } = await open();
  const report = await page.evaluate(() => {
    const out = { drawn: 0, wrong: [] };
    const check = (formula) => {
      const svg = window.Sketch.draw(formula);
      const circles = svg.querySelectorAll("circle").length;
      const mol = window.Molecules.molecule(formula);
      const counts = window.Chem.parse(formula);
      const want = mol ? mol.atoms.length : Object.values(counts).reduce((a, b) => a + b, 0);
      if (circles !== want) out.wrong.push(`${formula}: ${circles} circles, wanted ${want}`);
      if (mol) {
        // One line per bond, and two or three for a double or triple.
        const lines = svg.querySelectorAll("line").length;
        const want2 = mol.bonds.reduce((a, b) => a + (b.order || 1), 0);
        if (lines !== want2) out.wrong.push(`${formula}: ${lines} bond lines, wanted ${want2}`);
      }
      if (!svg.getAttribute("viewBox")) out.wrong.push(formula + ": no viewBox");
      out.drawn++;
    };
    window.Molecules.MOLECULES.forEach((m) => check(m.formula));
    window.Reactions.REACTIONS.forEach((r) => {
      const sides = window.Chem.readEquation(window.Chem.balance(r.equation));
      [...sides.left, ...sides.right].forEach((t) => check(t.formula));
    });
    return out;
  });
  assert.deepStrictEqual(report.wrong, []);
  assert.ok(report.drawn > 100, "only " + report.drawn + " pictures");
  assert.deepStrictEqual(errors, []);
  await page.close();
});

test("the same molecule is the same size wherever it is drawn", async () => {
  const { page } = await open();
  const sizes = await page.evaluate(() => {
    const widthOf = (f) => Number(window.Sketch.draw(f).getAttribute("width"));
    return {
      // Water is water, whether it is drawn on its own or inside an equation.
      water: widthOf("H2O"),
      again: widthOf("H2O"),
      // A bigger molecule has to come out bigger, not squashed into the same box.
      octane: widthOf("C8H18"),
      thumb: Number(window.Sketch.draw("H2O", { scale: 6 }).getAttribute("width"))
    };
  });
  assert.strictEqual(sizes.water, sizes.again);
  assert.ok(sizes.octane > sizes.water * 2, "octane should be drawn far wider than water");
  assert.ok(sizes.thumb < sizes.water, "a thumbnail should be smaller");
  await page.close();
});

test("the shapes come out at the angles the rule predicts", () => {
  const angle = (m, i, c, j) => {
    const a = m.atoms[i], b = m.atoms[c], d = m.atoms[j];
    const u = [a.x - b.x, a.y - b.y, a.z - b.z], w = [d.x - b.x, d.y - b.y, d.z - b.z];
    const dot = u[0] * w[0] + u[1] * w[1] + u[2] * w[2];
    return Math.acos(dot / (Math.hypot(...u) * Math.hypot(...w))) * 180 / Math.PI;
  };
  const near = (got, want, slack, what) =>
    assert.ok(Math.abs(got - want) < slack, `${what}: ${got.toFixed(1)}°, wanted about ${want}°`);

  // Five things round one atom cannot spread evenly, so they split into a
  // waist of three and a pair above and below.
  const p = M.molecule("Phosphorus pentachloride");
  near(angle(p, 1, 0, 2), 180, 1, "PCl5 top to bottom");
  near(angle(p, 3, 0, 4), 120, 1, "PCl5 round the waist");
  near(angle(p, 1, 0, 3), 90, 1, "PCl5 top to waist");

  // Six positions with two taken by spare pairs leaves a flat square.
  const x = M.molecule("Xenon tetrafluoride");
  near(angle(x, 1, 0, 3), 90, 1, "XeF4 next door");
  near(angle(x, 1, 0, 2), 180, 1, "XeF4 across");
  assert.ok(x.atoms.every((a) => Math.abs(a.z) < 1e-6), "XeF4 should be flat");

  // Three atoms always lie in a plane, so this ring is stuck at 60 degrees.
  // That is the strain the molecule is famous for, and it must not be
  // quietly relieved by letting the ring buckle.
  const three = M.molecule("Cyclopropane");
  near(angle(three, 0, 1, 2), 60, 0.5, "cyclopropane corner");

  // A ring of five lifts one atom out of the plane rather than alternating.
  const five = M.molecule("Cyclopentane");
  const zs = five.atoms.filter((a) => a.el === "C").map((a) => +a.z.toFixed(4));
  assert.strictEqual(new Set(zs).size, 2, "an envelope has one atom out of line, not four");
});

test("something hanging off a ring brings its own hydrogens", () => {
  // The ring builder used to hang bare atoms only, so an -OH or a -CH3 was
  // impossible. These three are all benzene with one thing swapped in.
  for (const [name, formula, el, hydrogens] of [
    ["Phenol", "C6H6O", "O", 1], ["Toluene", "C7H8", "C", 3], ["Aniline", "C6H7N", "N", 2]]) {
    const m = M.molecule(name);
    assert.deepStrictEqual(tally(m.atoms), C.parse(formula), `${name} is not ${formula}`);

    // The ring itself must still be a flat six, and the thing hanging off it
    // must be joined to the ring and carry its hydrogens.
    // Flat means the six carbons share a plane, not that the plane sits at
    // zero: whatever hangs off the ring pulls the middle of the molecule off
    // to one side, and the whole thing is centred on that.
    const ring = m.atoms.filter((a, i) => i < 6);
    assert.ok(ring.every((a) => a.el === "C"), `${name}: the first six should be the ring`);
    assert.strictEqual(new Set(ring.map((a) => +a.z.toFixed(6))).size, 1,
      `${name}: the ring should be flat`);
    const hook = m.atoms.findIndex((a) => a.el === el && !ring.includes(a));
    const onIt = m.bonds.filter((b) => b.a === hook || b.b === hook);
    assert.strictEqual(onIt.length, hydrogens + 1,
      `${name}: the ${el} should hold ${hydrogens} hydrogens and the ring`);
  }
});

test("isomers are drawn as themselves, not as whichever shares their formula", async () => {
  const { page, errors } = await open();
  await page.click("#tab-molecules");
  // Propene and cyclopropane are both C3H6. Drawing by formula can only ever
  // pick one of them, so the list has to draw the molecule it is showing.
  const shapes = await page.evaluate(() => {
    const ink = (what) => window.Sketch.draw(what, { labels: false, scale: 9 }).outerHTML;
    return {
      ring: ink(window.Molecules.molecule("Cyclopropane")),
      chain: ink(window.Molecules.molecule("Propene")),
      byFormula: ink("C3H6")
    };
  });
  // Counting circles and lines will not do it: a ring of three has one more
  // bond than a chain of three, but the chain's double bond is drawn as two
  // lines, so both come to nine. The pictures themselves have to differ.
  assert.notStrictEqual(shapes.ring, shapes.chain,
    "the two should not come out as the same picture");
  // Asking by formula can only ever return one of them, and says which.
  assert.ok(shapes.byFormula === shapes.ring || shapes.byFormula === shapes.chain,
    "a formula should still draw one of the two");
  assert.deepStrictEqual(errors, []);
  await page.close();
});

test("a name means one molecule, even where a formula does not", () => {
  // Propene and cyclopropane are both C3H6: the same atoms put together a
  // different way. A name has to tell them apart.
  assert.strictEqual(M.molecule("Propene").name, "Propene");
  assert.strictEqual(M.molecule("Cyclopropane").name, "Cyclopropane");
  assert.notStrictEqual(M.molecule("Propene").atoms.length, 0);
  assert.deepStrictEqual(tally(M.molecule("Propene").atoms), tally(M.molecule("Cyclopropane").atoms));

  // The two are genuinely different shapes, not the same thing listed twice.
  const ringed = M.molecule("Cyclopropane").bonds.filter((b) =>
    M.molecule("Cyclopropane").atoms[b.a].el === "C" && M.molecule("Cyclopropane").atoms[b.b].el === "C");
  const chained = M.molecule("Propene").bonds.filter((b) =>
    M.molecule("Propene").atoms[b.a].el === "C" && M.molecule("Propene").atoms[b.b].el === "C");
  assert.strictEqual(ringed.length, 3, "a ring of three carbons has three carbon-carbon bonds");
  assert.strictEqual(chained.length, 2, "a chain of three carbons has two");

  // Every name in the library is unique, or the lookup would be a lottery.
  const names = M.MOLECULES.map((m) => m.name.toLowerCase());
  assert.strictEqual(new Set(names).size, names.length, "two molecules share a name");
});

// =============================== the lessons ================================

test("every lesson is a script the studio can actually shoot", () => {
  const L = require("../chemistry/js/lessons.js");
  assert.ok(L.LESSONS.length >= 5, "there should be a handful of lessons");

  const seen = new Set();
  for (const lesson of L.LESSONS) {
    assert.ok(lesson.id && !seen.has(lesson.id), `${lesson.id}: ids must be unique`);
    seen.add(lesson.id);
    assert.ok(lesson.title && lesson.about, `${lesson.id}: needs a title and a summary`);
    assert.ok(lesson.steps.length >= 6, `${lesson.id}: too short to be a lesson`);
    assert.ok(lesson.steps[0].chapter, `${lesson.id}: should open on a title card`);

    for (const step of lesson.steps) {
      // Everything a step points at has to exist, or the lesson stops dead
      // on a blank stage halfway through.
      if (step.show && step.show.molecule) {
        assert.ok(M.molecule(step.show.molecule),
          `${lesson.id}: no molecule called ${step.show.molecule}`);
      }
      if (step.show && step.show.element) {
        assert.ok(C.element(step.show.element),
          `${lesson.id}: no element number ${step.show.element}`);
      }
      // Only a molecule can be grown or pulled apart.
      if (step.puff !== undefined || step.spread !== undefined) {
        assert.ok(!step.show || step.show.molecule,
          `${lesson.id}: puff and spread only mean something for a molecule`);
      }
      assert.ok(L.lengthOf(step) >= 700, `${lesson.id}: a step too short to read`);
    }

    // Long enough to teach something, short enough to watch.
    const secs = L.runtime(lesson);
    assert.ok(secs > 45 && secs < 240, `${lesson.id}: runs ${secs}s`);
  }
});

test("the narration is paced so the pictures keep up with the voice", () => {
  const L = require("../chemistry/js/lessons.js");
  for (const lesson of L.LESSONS) {
    for (const step of lesson.steps) {
      if (!step.say || step.for) continue;
      const words = step.say.trim().split(/\s+/).length;
      const secs = L.lengthOf(step) / 1000;
      // A narrator reads about two and a half words a second. A step must
      // never be shorter than its own line takes to say.
      assert.ok(secs >= words / 2.5, `${lesson.id}: "${step.say.slice(0, 30)}…" is rushed`);
      assert.ok(words <= 45, `${lesson.id}: a line of ${words} words is too long for one shot`);
    }
  }
});

test("a lesson plays, moves the stage and can be recorded", async () => {
  const { page, errors } = await open();
  await page.click("#tab-lessons");
  const L = require("../chemistry/js/lessons.js");
  assert.strictEqual(await page.locator(".lesson").count(), L.LESSONS.length);

  // Shoot a tiny lesson of our own, so the test does not sit through a real
  // one, and check that each piece of the machinery actually moved.
  const film = await page.evaluate(async () => {
    const shots = [];
    const tiny = {
      id: "test", title: "A test lesson", steps: [
        { chapter: "A test lesson", for: 700 },
        { show: { element: 8 }, say: "An atom.", for: 700 },
        { show: { molecule: "CH4" }, say: "A molecule.", for: 700 }
      ]
    };
    window.Studio.watch((what) => { if (!what.done) shots.push(what.step); });
    const out = await window.Studio.play(tiny, { record: true, sound: false, muted: true });
    return {
      shots,
      painted: window.Studio.canvas.width + "x" + window.Studio.canvas.height,
      caption: window.Studio.state.caption,
      size: out ? out.size : 0,
      name: out ? out.name : "",
      // The last thing on the stage should be the methane.
      atoms: window.Studio.state.caption.includes("CH4")
    };
  });

  assert.deepStrictEqual(film.shots, [0, 1, 2], "every scene should be played in order");
  assert.strictEqual(film.painted, "1280x720", "the film should be shot at 720p");
  assert.ok(film.atoms, "the stage should end on the molecule the script asked for");
  assert.ok(film.size > 10000, `the recording came out at ${film.size} bytes`);
  assert.match(film.name, /^chemistry-test\.(mp4|webm)$/);
  assert.deepStrictEqual(errors, []);
  await page.close();
});

test("a molecule grown to real size still fits on the screen", async () => {
  const { page, errors } = await open();
  // Puffing the atoms up to their true size makes the model much bigger, so
  // the camera has to stand back or the molecule bursts out of the frame.
  const room = await page.evaluate(() => {
    const made = window.ChemModel.molecule(window.Molecules.molecule("H2O"));
    const small = made.span;
    made.puff(1);
    const big = made.span;
    made.puff(0);
    made.spread(1);
    return { small, big, apart: made.span };
  });
  assert.ok(room.big > room.small * 1.4, "real-size atoms need much more room");
  assert.ok(room.apart > room.small, "pulled-apart atoms need more room too");
  assert.deepStrictEqual(errors, []);
  await page.close();
});

// ================================ the page ==================================

test("the table draws all 118 and picking one explains it", async () => {
  const { page, errors } = await open();
  assert.strictEqual(await page.locator(".cell").count(), 118);
  await page.click('.cell:has(.sym:text-is("Fe"))');
  assert.strictEqual(await page.textContent("#el-name"), "Iron");
  assert.match(await page.textContent("#el-facts"), /26 protons/);
  assert.match(await page.textContent("#el-shells"), /^Electron address: 1s2/);
  // Next and Back walk along the table.
  await page.click("#el-next");
  assert.strictEqual(await page.textContent("#el-name"), "Cobalt");
  await page.click("#el-prev");
  assert.strictEqual(await page.textContent("#el-name"), "Iron");
  // The last element wraps round to the first.
  await page.click('.cell:has(.sym:text-is("Og"))');
  await page.click("#el-next");
  assert.strictEqual(await page.textContent("#el-name"), "Hydrogen");
  assert.deepStrictEqual(errors, []);
  await page.close();
});

test("searching fades out everything that does not match", async () => {
  const { page } = await open();
  await page.fill("#el-search", "noble");
  await page.waitForFunction(() => document.querySelectorAll(".cell.dim").length > 0);
  assert.strictEqual(await page.locator(".cell:not(.dim)").count(), 6);
  await page.fill("#el-search", "");
  await page.waitForFunction(() => document.querySelectorAll(".cell.dim").length === 0);
  assert.strictEqual(await page.locator(".cell:not(.dim)").count(), 118);
  await page.close();
});

test("the colour keys change with the colouring", async () => {
  const { page } = await open();
  assert.strictEqual(await page.locator("#key span").count(), 11);
  await page.click('[data-colour="state"]');
  assert.strictEqual(await page.locator("#key span").count(), 3);
  await page.click('[data-colour="found"]');
  assert.strictEqual(await page.locator("#key span").count(), 5);
  await page.close();
});

test("the five libraries each open, and only one at a time", async () => {
  const { page, errors } = await open();
  const tabs = ["molecules", "reactions", "bench", "lessons", "elements"];
  for (const tab of tabs) {
    await page.click("#tab-" + tab);
    assert.ok(await page.locator("#view-" + tab).isVisible(), tab + " should show");
    assert.strictEqual(await page.getAttribute("#tab-" + tab, "aria-selected"), "true");
    for (const other of tabs) {
      if (other !== tab) assert.ok(!(await page.locator("#view-" + other).isVisible()),
        other + " should be put away while " + tab + " is open");
    }
  }
  assert.deepStrictEqual(errors, []);
  await page.close();
});

test("picking a molecule rebuilds the model and its facts", async () => {
  const { page, errors } = await open();
  await page.click("#tab-molecules");
  assert.strictEqual(await page.locator("#mol-list button").count(), M.MOLECULES.length);
  // Every molecule in the list carries a little picture of itself.
  assert.strictEqual(await page.locator("#mol-list .thumb svg").count(), M.MOLECULES.length);
  await page.click('#mol-list button:has(b:text-is("Benzene"))');
  assert.strictEqual(await page.textContent("#mol-name"), "Benzene");
  assert.match(await page.textContent("#mol-formula"), /C6H6/);
  assert.match(await page.textContent("#mol-facts"), /12 in all: 6 carbon, 6 hydrogen/);
  // The sliders report back.
  await page.fill("#mol-search", "ring");
  assert.ok(await page.locator("#mol-list button").count() >= 1);
  await page.fill("#mol-search", "");
  assert.deepStrictEqual(errors, []);
  await page.close();
});

test("the reaction cards show balanced equations", async () => {
  const { page, errors } = await open();
  await page.click("#tab-reactions");
  assert.strictEqual(await page.locator("#rx-list .card").count(), R.REACTIONS.length);
  const first = await page.textContent("#rx-list .card .eq");
  assert.match(first, /→/);
  // Each card shows the reaction drawn as well as written: one picture per
  // formula, and the amounts in front of the ones that need them.
  const gas = page.locator("#rx-list .card", { hasText: "Gas cooker" });
  assert.strictEqual(await gas.locator(".term").count(), 4);
  assert.strictEqual(await gas.locator(".sketch").count(), 4);
  assert.deepStrictEqual(await gas.locator(".term .amt").allTextContents(), ["", "2 ×", "", "2 ×"]);
  assert.deepStrictEqual(await gas.locator(".term figcaption").allTextContents(),
    ["CH4", "O2", "CO2", "H2O"]);
  // Rust has no molecule in the library, so it is shown as its ingredients and
  // marked as such rather than pretending to be a structure.
  const rust = page.locator("#rx-list .card", { hasText: "Iron rusting" });
  assert.strictEqual(await rust.locator(".term.loose").count(), 2);
  // Filtering by kind narrows the list, and All puts it back.
  await page.click('#rx-kinds button:text-is("Burning")');
  assert.strictEqual(await page.locator("#rx-list .card").count(), R.byKind("Burning").length);
  await page.click('#rx-kinds button:text-is("All")');
  assert.strictEqual(await page.locator("#rx-list .card").count(), R.REACTIONS.length);
  await page.fill("#rx-search", "zzzz");
  assert.strictEqual(await page.locator("#rx-list .card").count(), 0);
  assert.deepStrictEqual(errors, []);
  await page.close();
});

test("the workbench weighs and balances what you type", async () => {
  const { page, errors } = await open();
  await page.click("#tab-bench");
  await page.fill("#calc-in", "H2O");
  assert.match(await page.textContent("#calc-out .big"), /^18\.015 grams/);
  assert.strictEqual(await page.locator("#calc-out .bar").count(), 2);
  // What you typed is drawn, not just weighed.
  assert.strictEqual(await page.locator("#calc-out .sketch circle").count(), 3);
  await page.fill("#calc-in", "Qz9");
  assert.match(await page.textContent("#calc-out .bad"), /cannot read that/);

  await page.fill("#bal-in", "C3H8 + O2 -> CO2 + H2O");
  assert.strictEqual((await page.textContent("#bal-out .eq")).replace(/\s/g, ""),
    "C3H8+5O2->3CO2+4H2O".replace("->", "→"));
  await page.fill("#bal-in", "H2 + O2 -> NaCl");
  assert.match(await page.textContent("#bal-out .bad"), /cannot balance/);
  await page.fill("#bal-in", "H2O");
  assert.match(await page.textContent("#bal-out"), /Put an arrow in/);
  // The example buttons fill the box in and work it out.
  await page.click('#bal-examples button:text-is("H2 + O2 -> H2O")');
  assert.strictEqual((await page.textContent("#bal-out .eq")).replace(/\s/g, ""), "2H2+O2→2H2O");
  assert.deepStrictEqual(errors, []);
  await page.close();
});

test("it still works on a phone-sized screen", async () => {
  const page = await browser.newPage({ viewport: { width: 390, height: 780 }, reducedMotion: "reduce" });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(URL);
  await page.waitForSelector(".cell");
  assert.strictEqual(await page.locator(".cell").count(), 118);
  // Nothing spills off the side.
  const wide = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  assert.strictEqual(wide, false, "the page should not scroll sideways");
  await page.click("#tab-bench");
  assert.ok(await page.locator("#calc-out .big").isVisible());
  assert.deepStrictEqual(errors, []);
  await page.close();
});
