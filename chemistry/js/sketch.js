// Draws a molecule flat, as a picture, so an equation can be shown as the
// things themselves instead of as writing.
//
// The 3D library already knows where every atom sits. To get a drawing, this
// finds the flattest view of the molecule - the one that hides the least - and
// draws it from there. Anything the library does not have, like a lump of rust,
// is drawn instead as the atoms it is made of, one circle each.
//
// Everything is drawn in ångströms and left to the SVG viewBox to scale, so the
// same picture works at thumbnail size and at full size.
(function (root) {
  const M = root.Molecules, C = root.Chem;
  const NS = "http://www.w3.org/2000/svg";
  const el = (name, attrs) => {
    const node = document.createElementNS(NS, name);
    for (const k in attrs) node.setAttribute(k, attrs[k]);
    return node;
  };
  const hex = (n) => "#" + n.toString(16).padStart(6, "0");

  // White and pale atoms need an outline or they vanish on a white page.
  const edgeFor = (colour) => {
    const r = (colour >> 16) & 255, g = (colour >> 8) & 255, b = colour & 255;
    return (r * 0.299 + g * 0.587 + b * 0.114) > 190 ? "#6b7488" : "rgba(0,0,0,.35)";
  };
  const inkFor = (colour) => {
    const r = (colour >> 16) & 255, g = (colour >> 8) & 255, b = colour & 255;
    return (r * 0.299 + g * 0.587 + b * 0.114) > 150 ? "#1c2130" : "#fff";
  };

  // --- Finding the flattest view --------------------------------------------

  const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
  const minus = (a, b) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
  const norm = (a) => {
    const l = Math.sqrt(dot(a, a)) || 1;
    return { x: a.x / l, y: a.y / l, z: a.z / l };
  };

  // Across the page goes the molecule's longest direction. Up the page goes
  // whatever sticks out furthest from that line. Everything left over points at
  // the reader, which is the bit we lose, and for a flat molecule there is none.
  function flatten(atoms) {
    if (atoms.length < 2) return atoms.map(() => ({ x: 0, y: 0 }));
    let far = -1, across = { x: 1, y: 0, z: 0 };
    for (let i = 0; i < atoms.length; i++) {
      for (let j = i + 1; j < atoms.length; j++) {
        const d = minus(atoms[i], atoms[j]), l = dot(d, d);
        if (l > far) { far = l; across = d; }
      }
    }
    across = norm(across);
    let best = -1, up = null;
    for (const a of atoms) {
      const side = minus(a, { x: across.x * dot(a, across), y: across.y * dot(a, across), z: across.z * dot(a, across) });
      const l = dot(side, side);
      if (l > best) { best = l; up = side; }
    }
    // A perfectly straight molecule has no sideways at all; any will do.
    up = best < 1e-9 ? norm({ x: -across.y, y: across.x, z: 0 }) : norm(up);
    // The direction we are throwing away points at the reader. Keeping how far
    // along it each atom lies is what lets the drawing put the near ones on top.
    const cross = (a, b) => ({
      x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x
    });
    const at = cross(across, up);

    // Keeping the long way of the molecule across the page, there is still a
    // whole circle of views to choose from: we can walk round it. Some of those
    // hide an atom behind another one. So try them and keep the clearest.
    const size = atoms.map((a) => 0.2 + M.radiusOf(a.el) * 0.26);
    const shot = (angle) => {
      const c = Math.cos(angle), s = Math.sin(angle);
      const u = norm({ x: up.x * c + at.x * s, y: up.y * c + at.y * s, z: up.z * c + at.z * s });
      const seen = cross(across, u);
      return atoms.map((a) => ({ x: dot(a, across), y: -dot(a, u), depth: dot(a, seen) }));
    };
    let bestShot = null, least = Infinity;
    for (let step = 0; step < 18; step++) {
      const view = shot(step * Math.PI / 18);
      let cost = 0;
      for (let i = 0; i < view.length; i++) {
        for (let j = i + 1; j < view.length; j++) {
          const over = (size[i] + size[j]) * 0.92 - Math.hypot(view[i].x - view[j].x, view[i].y - view[j].y);
          if (over > 0) cost += over * over;
        }
      }
      if (cost < least - 1e-9) { least = cost; bestShot = view; }
    }
    return bestShot;
  }

  // --- The drawings ---------------------------------------------------------

  // How many screen pixels one ångström is worth. Every drawing on the page
  // uses the same figure, so an oxygen is the same size in every one of them
  // and an equation reads as one picture rather than a row of odd sizes.
  const SCALE = 17;

  function structure(mol, opts) {
    const scale = (opts && opts.scale) || SCALE;
    const flat = flatten(mol.atoms);
    const svg = el("svg", { xmlns: NS, class: "sketch", "aria-hidden": "true" });
    const bonds = el("g", {});
    svg.append(bonds);

    for (const b of mol.bonds) {
      const a = flat[b.a], z = flat[b.b];
      const dx = z.x - a.x, dy = z.y - a.y;
      const l = Math.hypot(dx, dy) || 1;
      const sx = -dy / l, sy = dx / l;            // square to the bond
      const n = b.order || 1;
      const gap = 0.14;
      for (let k = 0; k < n; k++) {
        const off = (k - (n - 1) / 2) * gap * 2;
        bonds.append(el("line", {
          x1: a.x + sx * off, y1: a.y + sy * off, x2: z.x + sx * off, y2: z.y + sy * off,
          stroke: "currentColor", "stroke-width": n === 1 ? 0.13 : 0.1, "stroke-linecap": "round"
        }));
      }
    }

    // Atoms last, so the circles cover the ends of the sticks, and furthest
    // away first, so where two atoms land on the same spot the nearer one is
    // drawn on top instead of the two of them muddling together.
    const order = mol.atoms.map((a, i) => i).sort((i, j) => flat[i].depth - flat[j].depth);
    order.forEach((i) => {
      const a = mol.atoms[i];
      const colour = M.colourOf(a.el);
      const r = 0.2 + M.radiusOf(a.el) * 0.26;
      const g = el("g", {});
      g.append(el("circle", {
        cx: flat[i].x, cy: flat[i].y, r,
        fill: hex(colour), stroke: edgeFor(colour), "stroke-width": 0.045
      }));
      // Only label a circle big enough to read the letter in. At the usual
      // size that means the heavy atoms get their symbol and hydrogen does not,
      // which is how chemists draw them anyway; on a thumbnail, none do.
      if ((!opts || opts.labels !== false) && r * scale >= 5.5) {
        const text = el("text", {
          x: flat[i].x, y: flat[i].y + r * 0.35, "text-anchor": "middle",
          "font-size": r * 1.05, fill: inkFor(colour), "font-family": "inherit"
        });
        text.textContent = a.el;
        g.append(text);
      }
      svg.append(g);                       // after the bonds, so circles cap them
    });

    fit(svg, flat.map((p, i) => ({ x: p.x, y: p.y, r: 0.2 + M.radiusOf(mol.atoms[i].el) * 0.26 })), scale);
    return svg;
  }

  // For anything the molecule library does not hold: one circle per atom, in a
  // tidy block. It is not a structure, but it does show what the stuff is made
  // of, and the colours match the models.
  function tile(formula, opts) {
    const scale = (opts && opts.scale) || SCALE;
    const counts = C.parse(formula);
    const list = [];
    for (const sym in counts) for (let i = 0; i < counts[sym]; i++) list.push(sym);
    const wide = Math.ceil(Math.sqrt(list.length * 1.6));
    // Space them on the biggest atom present, so nothing ever overlaps.
    const step = Math.max(...list.map((s) => 0.2 + M.radiusOf(s) * 0.26)) * 2 + 0.12;
    const svg = el("svg", { xmlns: NS, class: "sketch tile", "aria-hidden": "true" });
    const spots = [];
    list.forEach((sym, i) => {
      const colour = M.colourOf(sym);
      const r = 0.2 + M.radiusOf(sym) * 0.26;
      const x = (i % wide) * step, y = Math.floor(i / wide) * step;
      svg.append(el("circle", { cx: x, cy: y, r, fill: hex(colour), stroke: edgeFor(colour), "stroke-width": 0.045 }));
      if (r * scale >= 5.5) {
        const text = el("text", {
          x, y: y + r * 0.35, "text-anchor": "middle",
          "font-size": r * 1.05, fill: inkFor(colour), "font-family": "inherit"
        });
        text.textContent = sym;
        svg.append(text);
      }
      spots.push({ x, y, r });
    });
    fit(svg, spots, scale);
    return svg;
  }

  // Set the viewBox round whatever was drawn, with a little air, then give the
  // picture a real size in pixels at the shared scale. Asking for the size here
  // rather than letting it stretch to its box is what keeps every molecule on
  // the page drawn to the same scale.
  function fit(svg, spots, scale) {
    if (!spots.length) { svg.setAttribute("viewBox", "0 0 1 1"); return; }
    const pad = 0.14;
    const x1 = Math.min(...spots.map((s) => s.x - s.r)) - pad;
    const x2 = Math.max(...spots.map((s) => s.x + s.r)) + pad;
    const y1 = Math.min(...spots.map((s) => s.y - s.r)) - pad;
    const y2 = Math.max(...spots.map((s) => s.y + s.r)) + pad;
    svg.setAttribute("viewBox", `${x1} ${y1} ${x2 - x1} ${y2 - y1}`);
    svg.setAttribute("width", ((x2 - x1) * scale).toFixed(1));
    svg.setAttribute("height", ((y2 - y1) * scale).toFixed(1));
  }

  // Draw whatever you have. Hand it a molecule and that exact molecule is
  // drawn, which matters where two of them share a formula: propene and
  // cyclopropane are both C3H6, and only the caller knows which one it means.
  // Hand it a formula and the library is asked; if it has no such structure,
  // the atoms are laid out as loose circles instead of a shape being invented.
  function draw(what, opts) {
    if (what && what.atoms) return structure(what, opts);
    const mol = M.molecule(what);
    if (mol) return structure(mol, opts);
    try { return tile(what, opts); } catch (e) { return el("svg", { xmlns: NS, class: "sketch", viewBox: "0 0 1 1" }); }
  }

  // Is this formula one we can draw properly, rather than as loose atoms?
  const known = (formula) => !!M.molecule(formula);

  const API = { draw, structure, tile, flatten, known };
  if (typeof module === "object" && module.exports) module.exports = API;
  root.Sketch = API;
})(typeof window === "object" ? window : globalThis);
