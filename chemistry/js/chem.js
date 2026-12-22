// The chemistry sums. No page, no 3D: just numbers, so the tests can check them.
// Everything here also runs in Node, which is how tests/chemistry.test.js uses it.
(function (root) {
  const ELEMENTS = root.ELEMENTS, ODD = root.ODD_SHELLS;
  const BY_SYMBOL = new Map(ELEMENTS.map((e) => [e.symbol, e]));
  const BY_NAME = new Map(ELEMENTS.map((e) => [e.name.toLowerCase(), e]));

  // --- Formulas -------------------------------------------------------------

  // "Ca(OH)2" -> { Ca: 1, O: 2, H: 2 }. Also understands water of crystallisation
  // written with a dot, as in "CuSO4·5H2O", and a number in front, as in "2H2O".
  function parse(formula) {
    const out = {};
    for (const piece of String(formula).split(/[·.*]/)) {
      const lead = piece.match(/^\s*(\d+)/);
      const times = lead ? Number(lead[1]) : 1;
      add(out, chunk(lead ? piece.slice(lead[0].length) : piece), times);
    }
    return out;
  }

  function chunk(text) {
    const counts = {};
    let i = 0;
    // top is true outside every bracket, false while reading inside one.
    const read = (top) => {
      const got = {};
      while (i < text.length) {
        const c = text[i];
        if (c === ")" || c === "]") { if (top) throw new Error("extra bracket in " + text); i++; return got; }
        if (c === "(" || c === "[") { i++; const inner = read(false); add(got, inner, number()); continue; }
        if (/\s/.test(c)) { i++; continue; }
        const sym = text.slice(i).match(/^[A-Z][a-z]?/);
        if (!sym) throw new Error("cannot read " + text);
        i += sym[0].length;
        if (!BY_SYMBOL.has(sym[0])) throw new Error("no element called " + sym[0]);
        add(got, { [sym[0]]: 1 }, number());
      }
      if (!top) throw new Error("missing bracket in " + text);
      return got;
    };
    const number = () => {
      const d = text.slice(i).match(/^\d+/);
      if (!d) return 1;
      i += d[0].length;
      return Number(d[0]);
    };
    add(counts, read(true), 1);
    return counts;
  }

  function add(into, counts, times) {
    for (const k in counts) into[k] = (into[k] || 0) + counts[k] * times;
    return into;
  }

  // How heavy one mole is, in grams.
  function mass(formula) {
    const counts = parse(formula);
    let total = 0;
    for (const sym in counts) total += BY_SYMBOL.get(sym).mass * counts[sym];
    return Math.round(total * 1000) / 1000;
  }

  // How much of the weight each element makes up, biggest first.
  function percent(formula) {
    const counts = parse(formula), whole = mass(formula);
    return Object.keys(counts)
      .map((sym) => ({ symbol: sym, count: counts[sym], share: BY_SYMBOL.get(sym).mass * counts[sym] / whole * 100 }))
      .sort((a, b) => b.share - a.share);
  }

  // --- Equations ------------------------------------------------------------

  // "2H2 + O2 -> 2H2O" -> { left: [...], right: [...] }, each side a list of
  // { amount, formula }.
  function readEquation(text) {
    const parts = String(text).split(/->|=>|→|=/);
    if (parts.length !== 2) throw new Error("an equation needs one arrow");
    const side = (s) => s.split("+").map((t) => {
      const m = t.trim().match(/^(\d*)\s*(.+)$/);
      return { amount: m[1] ? Number(m[1]) : 1, formula: m[2].trim() };
    });
    return { left: side(parts[0]), right: side(parts[1]) };
  }

  function tally(side) {
    const out = {};
    for (const term of side) add(out, parse(term.formula), term.amount);
    return out;
  }

  // Does every atom that goes in come back out again?
  function isBalanced(text) {
    const { left, right } = readEquation(text);
    const a = tally(left), b = tally(right);
    const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
    for (const k of keys) if ((a[k] || 0) !== (b[k] || 0)) return false;
    return true;
  }

  // Which atoms are missing from which side, for the hint in the lab.
  function missing(text) {
    const { left, right } = readEquation(text);
    const a = tally(left), b = tally(right), out = [];
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
      const d = (a[k] || 0) - (b[k] || 0);
      if (d) out.push({ symbol: k, extra: d });
    }
    return out.sort((x, y) => x.symbol.localeCompare(y.symbol));
  }

  // --- Electron shells ------------------------------------------------------

  // The order subshells fill up in.
  const ORDER = ["1s", "2s", "2p", "3s", "3p", "4s", "3d", "4p", "5s", "4d", "5p",
    "6s", "4f", "5d", "6p", "7s", "5f", "6d", "7p"];
  const ROOM = { s: 2, p: 6, d: 10, f: 14 };

  // The subshells of one atom: [{ label: "3d", n: 3, kind: "d", electrons: 6 }, ...]
  function config(z) {
    const got = {};
    let left = z;
    for (const label of ORDER) {
      if (left <= 0) break;
      const take = Math.min(ROOM[label[1]], left);
      got[label] = take;
      left -= take;
    }
    const odd = ODD && ODD[z];
    if (odd) {
      // Put back whatever the swap frees up, so the electrons still add up to z.
      let spare = 0;
      for (const label in odd) { spare += (got[label] || 0) - odd[label]; got[label] = odd[label]; }
      for (const label of ORDER) {
        if (spare <= 0) break;
        if (label in odd) continue;
        const space = ROOM[label[1]] - (got[label] || 0);
        const take = Math.min(space, spare);
        if (take > 0) { got[label] = (got[label] || 0) + take; spare -= take; }
      }
    }
    return ORDER.filter((l) => got[l] > 0)
      .map((l) => ({ label: l, n: Number(l[0]), kind: l[1], electrons: got[l] }));
  }

  // How many electrons sit in each ring, from the middle outwards.
  function shells(z) {
    const rings = [];
    for (const sub of config(z)) rings[sub.n - 1] = (rings[sub.n - 1] || 0) + sub.electrons;
    for (let i = 0; i < rings.length; i++) rings[i] = rings[i] || 0;
    return rings;
  }

  // The electrons in the outermost ring: the ones that do the joining.
  function outer(z) {
    const rings = shells(z);
    return rings[rings.length - 1];
  }

  function configText(z) {
    return config(z).map((s) => s.label + s.electrons).join(" ");
  }

  // --- Where an element sits on the table -----------------------------------

  // Row and column on an 18-wide grid. The lanthanides and actinides get their
  // own two rows underneath, which is how printed tables draw them too.
  function place(el) {
    if (el.family === "lan") return { row: 9, col: el.z - 57 + 3 };
    if (el.family === "act") return { row: 10, col: el.z - 89 + 3 };
    return { row: el.period, col: el.group };
  }

  // --- Looking things up ----------------------------------------------------

  function element(key) {
    if (typeof key === "number") return ELEMENTS[key - 1];
    const k = String(key).trim();
    return BY_SYMBOL.get(k) || BY_SYMBOL.get(k[0].toUpperCase() + k.slice(1).toLowerCase()) ||
      BY_NAME.get(k.toLowerCase()) || (/^\d+$/.test(k) ? ELEMENTS[Number(k) - 1] : undefined);
  }

  // Free text search over the whole table.
  function search(text) {
    const q = String(text).trim().toLowerCase();
    if (!q) return ELEMENTS.slice();
    return ELEMENTS.filter((e) =>
      e.name.toLowerCase().includes(q) || e.symbol.toLowerCase() === q ||
      String(e.z) === q || e.family === q || e.state === q ||
      e.about.toLowerCase().includes(q) ||
      (root.FAMILIES[e.family] || {}).name.toLowerCase().includes(q));
  }

  // --- Balancing ------------------------------------------------------------

  // Balancing is just arithmetic with whole numbers, so these keep the sums
  // exact. A fraction is [top, bottom] and the bottom is never negative.
  function gcd(a, b) { a = Math.abs(a); b = Math.abs(b); while (b) { [a, b] = [b, a % b]; } return a || 1; }
  function fr(n, d = 1) { if (d < 0) { n = -n; d = -d; } const g = gcd(n, d); return [n / g, d / g]; }
  const sub = (a, b) => fr(a[0] * b[1] - b[0] * a[1], a[1] * b[1]);
  const mul = (a, b) => fr(a[0] * b[0], a[1] * b[1]);
  const div = (a, b) => fr(a[0] * b[1], a[1] * b[0]);

  // Work out the numbers in front of each formula, so that nothing is lost or
  // made. "H2 + O2 -> H2O" comes back as [2, 1, 2].
  //
  // Each element gives one equation: how many of that atom go in must equal how
  // many come out. That is a grid of numbers, and the answer is the one row of
  // amounts the grid cannot rule out. Gaussian elimination finds it.
  function amounts(text) {
    const { left, right } = readEquation(text);
    const terms = [...left, ...right].map((t) => t.formula);
    if (terms.length < 2) throw new Error("an equation needs something on both sides");
    const counts = terms.map(parse);
    const symbols = [...new Set(counts.flatMap((c) => Object.keys(c)))];
    // One row per element. A formula on the right counts as a minus, because
    // those atoms are leaving.
    const rows = symbols.map((s) => counts.map((c, i) =>
      fr((c[s] || 0) * (i < left.length ? 1 : -1))));

    // Tidy the grid: get a single 1 in each column it can reach.
    const pivots = [];
    let r = 0;
    for (let c = 0; c < terms.length && r < rows.length; c++) {
      let pick = -1;
      for (let i = r; i < rows.length; i++) if (rows[i][c][0] !== 0) { pick = i; break; }
      if (pick < 0) continue;
      [rows[r], rows[pick]] = [rows[pick], rows[r]];
      const lead = rows[r][c];
      rows[r] = rows[r].map((v) => div(v, lead));
      for (let i = 0; i < rows.length; i++) {
        if (i === r || rows[i][c][0] === 0) continue;
        const f = rows[i][c];
        rows[i] = rows[i].map((v, j) => sub(v, mul(f, rows[r][j])));
      }
      pivots.push(c);
      r++;
    }

    const free = [...terms.keys()].filter((c) => !pivots.includes(c));
    if (free.length === 0) throw new Error("these formulas cannot be balanced");
    if (free.length > 1) throw new Error("this equation has more than one answer; write fewer formulas");

    // Set the one free amount to 1, read off the rest, then scale everything up
    // to whole numbers.
    const out = terms.map(() => fr(0));
    out[free[0]] = fr(1);
    pivots.forEach((c, i) => { out[c] = fr(-rows[i][free[0]][0], rows[i][free[0]][1]); });
    let lcm = 1;
    for (const v of out) lcm = lcm / gcd(lcm, v[1]) * v[1];
    const whole = out.map((v) => v[0] * lcm / v[1]);
    let by = whole.reduce((a, b) => gcd(a, b));
    if (whole.some((n) => n < 0) && whole.every((n) => n <= 0)) by = -by;
    const final = whole.map((n) => n / by);
    if (final.some((n) => n <= 0)) throw new Error("these formulas cannot be balanced");
    return final;
  }

  // The balanced equation as text: "2H2 + O2 -> 2H2O".
  function balance(text) {
    const { left, right } = readEquation(text);
    const n = amounts(text);
    const show = (terms, from) => terms
      .map((t, i) => (n[from + i] === 1 ? "" : n[from + i]) + t.formula)
      .join(" + ");
    return show(left, 0) + " -> " + show(right, left.length);
  }

  const API = { parse, mass, percent, readEquation, tally, isBalanced, missing,
    amounts, balance, config, configText, shells, outer, place, element, search, ORDER };

  if (typeof module === "object" && module.exports) module.exports = API;
  root.Chem = API;
})(typeof window === "object" ? window : globalThis);
