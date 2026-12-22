// The page itself: the periodic table, the two 3D stages, the reaction cards
// and the workbench. All the actual chemistry lives in chem.js, molecules.js
// and reactions.js; this file only puts it on the screen.
(function () {
  const C = window.Chem, M = window.Molecules, R = window.Reactions;
  const Model = window.ChemModel, Sketch = window.Sketch;
  const $ = (id) => document.getElementById(id);
  const make = (tag, props) => Object.assign(document.createElement(tag), props || {});
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // =========================================================================
  // Tabs
  // =========================================================================
  const TABS = ["elements", "molecules", "reactions", "bench"];
  function show(which) {
    TABS.forEach((name) => {
      const on = name === which;
      $("tab-" + name).setAttribute("aria-selected", String(on));
      $("view-" + name).hidden = !on;
    });
    if (which === "molecules") molStage.wake();
    if (which === "elements") atomStage.wake();
  }
  TABS.forEach((name) => $("tab-" + name).addEventListener("click", () => show(name)));

  // =========================================================================
  // A small 3D stage. Both canvases use one of these.
  // =========================================================================
  function stage(canvas, opt) {
    let renderer = null, broken = false;
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 400);
    const pivot = new THREE.Group();            // what the user turns
    scene.add(pivot);
    scene.add(new THREE.AmbientLight(0xffffff, 1.5));
    const sun = new THREE.DirectionalLight(0xffffff, 2.1);
    sun.position.set(4, 7, 9);
    scene.add(sun);
    const fill = new THREE.DirectionalLight(0x9fc4ff, 0.8);
    fill.position.set(-6, -3, -5);
    scene.add(fill);

    let current = null, running = !calm, turn = { x: -0.25, y: 0.5 }, zoom = 1, started = 0;

    try {
      renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
      renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    } catch (e) { broken = true; }
    if (!renderer) broken = true;

    function size() {
      if (!renderer) return;
      const w = canvas.clientWidth || 1, h = canvas.clientHeight || 1;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    }
    new ResizeObserver(size).observe(canvas);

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
      pivot.add(built.group);
      started = performance.now();
      place();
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
    const ray = new THREE.Raycaster(), spot = new THREE.Vector2();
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
      if (!renderer || !current || !canvas.clientWidth) return;
      const t = (now - started) / 1000;
      if (current.step) current.step(t, running);
      pivot.rotation.x = turn.x;
      pivot.rotation.y += 0;
      pivot.rotation.y = turn.y;
      renderer.render(scene, camera);
    }
    requestAnimationFrame(frame);

    return {
      set, broken,
      wake() { size(); place(); },
      spin(on) { running = on; },
      spinning: () => running,
      reset() { turn = { x: -0.25, y: 0.5 }; zoom = 1; place(); },
      model: () => current
    };
  }

  // =========================================================================
  // The elements
  // =========================================================================
  const table = $("table");
  const cells = new Map();
  let picked = 1, colourBy = "family";

  const FAMILY_TINT = {
    alkali: "--f-alkali", alkaline: "--f-alkaline", trans: "--f-trans", post: "--f-post",
    metalloid: "--f-metalloid", nonmetal: "--f-nonmetal", halogen: "--f-halogen",
    noble: "--f-noble", lan: "--f-lan", act: "--f-act", unknown: "--f-unknown"
  };
  const STATE_TINT = { solid: "--s-solid", liquid: "--s-liquid", gas: "--s-gas" };

  // Older discoveries are pale, newer ones are deep. Elements known since
  // ancient times get the palest shade of all.
  function foundTint(el) {
    if (!el.year) return "#f3e6cf";
    const far = Math.max(0, Math.min(1, (el.year - 1650) / 370));
    const light = 92 - far * 46;
    return `hsl(${210 - far * 30} 72% ${light}%)`;
  }

  function tintOf(el) {
    if (colourBy === "state") return `var(${STATE_TINT[el.state] || "--f-unknown"})`;
    if (colourBy === "found") return foundTint(el);
    return `var(${FAMILY_TINT[el.family] || "--f-unknown"})`;
  }

  function buildTable() {
    table.textContent = "";
    for (const el of window.ELEMENTS) {
      const at = C.place(el);
      const cell = make("button", { className: "cell", type: "button" });
      cell.style.gridRow = String(at.row);
      cell.style.gridColumn = String(at.col);
      cell.setAttribute("role", "gridcell");
      cell.setAttribute("aria-selected", "false");
      cell.append(
        make("span", { className: "num", textContent: String(el.z) }),
        make("span", { className: "sym", textContent: el.symbol }),
        make("span", { className: "nm", textContent: el.name })
      );
      cell.title = el.name + " — " + el.about;
      cell.addEventListener("click", () => choose(el.z));
      table.append(cell);
      cells.set(el.z, cell);
    }
    // The line that says where the bottom two rows really belong.
    const note = make("div", { className: "note", textContent: "The two rows below belong inside the gaps above, but the table would be far too wide." });
    note.style.gridRow = "8";
    table.append(note);
    paint();
  }

  function paint() {
    for (const el of window.ELEMENTS) cells.get(el.z).style.setProperty("--tint", tintOf(el));
    const key = $("key");
    key.textContent = "";
    const rows = colourBy === "family"
      ? Object.keys(FAMILY_TINT).map((f) => [`var(${FAMILY_TINT[f]})`, window.FAMILIES[f].name])
      : colourBy === "state"
        ? Object.keys(STATE_TINT).map((s) => [`var(${STATE_TINT[s]})`, s[0].toUpperCase() + s.slice(1) + " in a warm room"])
        : [[foundTint({ year: 0 }), "Known since ancient times"], [foundTint({ year: 1700 }), "1700s"],
          [foundTint({ year: 1850 }), "1800s"], [foundTint({ year: 1950 }), "1900s"], [foundTint({ year: 2010 }), "This century"]];
    for (const [colour, label] of rows) {
      const span = make("span");
      const swatch = make("i");
      swatch.style.background = colour;
      span.append(swatch, document.createTextNode(label));
      key.append(span);
    }
  }

  function choose(z) {
    const el = C.element(z);
    if (!el) return;
    cells.get(picked) && cells.get(picked).setAttribute("aria-selected", "false");
    picked = el.z;
    const cell = cells.get(picked);
    cell.setAttribute("aria-selected", "true");

    $("el-symbol").textContent = el.symbol;
    $("el-z").textContent = "number " + el.z;
    $("el-name").textContent = el.name;
    const fam = window.FAMILIES[el.family];
    $("el-family").textContent = fam.name + " — " + fam.about;
    $("el-about").textContent = el.about;

    const shells = C.shells(el.z);
    const many = (n, one) => n + " " + one + (n === 1 ? "" : "s");
    const facts = [
      ["Weighs", el.mass + " (a hydrogen weighs 1)"],
      ["In a warm room", el.state],
      ["Found", el.year ? "in " + el.year : "so long ago nobody knows"],
      ["Inside", [many(el.z, "proton"), many(Math.max(0, Math.round(el.mass) - el.z), "neutron"),
        many(el.z, "electron")].join(", ")],
      ["Rings of electrons", shells.join(" then ")],
      ["Outer ring", C.outer(el.z) + (C.outer(el.z) === 1 ? " electron" : " electrons")]
    ];
    const dl = $("el-facts");
    dl.textContent = "";
    for (const [k, v] of facts) dl.append(make("dt", { textContent: k }), make("dd", { textContent: v }));
    $("el-shells").textContent = "Electron address: " + C.configText(el.z);

    atomStage.set(Model.atom(el.z, C));
    $("atom-notice").textContent = atomStage.broken ? "This device cannot show 3D, but everything else works." : "";
  }

  $("el-next").addEventListener("click", () => choose(picked % 118 + 1));
  $("el-prev").addEventListener("click", () => choose((picked + 116) % 118 + 1));
  $("atom-spin").addEventListener("click", (e) => {
    const on = e.currentTarget.getAttribute("aria-pressed") !== "true";
    e.currentTarget.setAttribute("aria-pressed", String(on));
    e.currentTarget.textContent = on ? "Spinning" : "Still";
    atomStage.spin(on);
  });
  document.querySelectorAll("[data-colour]").forEach((b) => b.addEventListener("click", () => {
    colourBy = b.dataset.colour;
    document.querySelectorAll("[data-colour]").forEach((o) => o.setAttribute("aria-pressed", String(o === b)));
    paint();
  }));
  $("el-search").addEventListener("input", (e) => {
    const hits = new Set(C.search(e.target.value).map((el) => el.z));
    const all = !e.target.value.trim();
    for (const [z, cell] of cells) cell.classList.toggle("dim", !all && !hits.has(z));
  });

  // =========================================================================
  // The molecules
  // =========================================================================
  let molecule = M.MOLECULES[0];

  function buildMolList(filter) {
    const list = $("mol-list");
    list.textContent = "";
    const q = String(filter || "").trim().toLowerCase();
    const hits = M.MOLECULES.filter((m) => !q ||
      m.name.toLowerCase().includes(q) || m.formula.toLowerCase().includes(q) ||
      m.group.toLowerCase().includes(q) || m.shape.toLowerCase().includes(q) ||
      m.about.toLowerCase().includes(q));
    for (const group of M.GROUPS) {
      const mine = hits.filter((m) => m.group === group);
      if (!mine.length) continue;
      list.append(make("p", { className: "group", textContent: group }));
      for (const m of mine) {
        const b = make("button", { type: "button" });
        b.setAttribute("role", "option");
        b.setAttribute("aria-selected", String(m === molecule));
        const thumb = make("span", { className: "thumb" });
        thumb.append(Sketch.draw(m.formula, { labels: false, scale: 9 }));
        b.append(thumb, make("b", { textContent: m.name }), make("span", { textContent: m.formula }));
        b.addEventListener("click", () => pickMolecule(m));
        list.append(b);
      }
    }
    if (!hits.length) list.append(make("p", { className: "group", textContent: "Nothing matches that." }));
  }

  function pickMolecule(m) {
    molecule = m;
    $("mol-name").textContent = m.name;
    $("mol-formula").textContent = m.formula + " — " + m.shape.toLowerCase();
    $("mol-about").textContent = m.about;

    const counts = C.parse(m.formula);
    const kinds = Object.keys(counts).map((s) => counts[s] + " " + C.element(s).name.toLowerCase()).join(", ");
    const facts = [
      ["Atoms", m.atoms.length + " in all: " + kinds],
      ["Bonds", m.bonds.length + (m.bonds.some((b) => b.order > 1) ? ", some of them double or triple" : ", all single")],
      ["Weighs", C.mass(m.formula) + " (a hydrogen weighs 1)"],
      ["Shape", m.shape]
    ];
    const dl = $("mol-facts");
    dl.textContent = "";
    for (const [k, v] of facts) dl.append(make("dt", { textContent: k }), make("dd", { textContent: v }));

    molStage.set(Model.molecule(m));
    applySliders();
    $("mol-notice").textContent = molStage.broken ? "This device cannot show 3D, but everything else works." : "";
    document.querySelectorAll("#mol-list button").forEach((b) =>
      b.setAttribute("aria-selected", String(b.querySelector("b").textContent === m.name)));
  }

  function applySliders() {
    const model = molStage.model();
    if (!model) return;
    const puff = Number($("mol-puff").value) / 100, spread = Number($("mol-spread").value) / 100;
    model.puff(puff);
    model.spread(spread * 1.2);
    $("puff-out").textContent = puff ? Math.round(puff * 100) + "%" : "not yet";
    $("spread-out").textContent = spread ? Math.round(spread * 100) + "%" : "together";
  }
  $("mol-puff").addEventListener("input", applySliders);
  $("mol-spread").addEventListener("input", applySliders);
  $("mol-search").addEventListener("input", (e) => buildMolList(e.target.value));
  $("mol-reset").addEventListener("click", () => molStage.reset());
  $("mol-spin").addEventListener("click", (e) => {
    const on = e.currentTarget.getAttribute("aria-pressed") !== "true";
    e.currentTarget.setAttribute("aria-pressed", String(on));
    e.currentTarget.textContent = on ? "Spinning" : "Still";
    molStage.spin(on);
  });

  // =========================================================================
  // The reactions
  // =========================================================================
  let kindFilter = "";

  // Put the number in front of each formula in bold, so the balancing shows up.
  function equationHtml(equation) {
    const p = make("p", { className: "eq" });
    let balanced;
    try { balanced = C.balance(equation); } catch (e) { balanced = equation; }
    const bits = balanced.split(/(\s->\s|\s\+\s)/);
    for (const bit of bits) {
      const lead = bit.match(/^(\d+)(.+)$/);
      if (lead) {
        p.append(make("b", { textContent: lead[1] }), document.createTextNode(lead[2]));
      } else {
        p.append(document.createTextNode(bit === " -> " ? " → " : bit));
      }
    }
    return p;
  }

  // The same equation again, but drawn: every molecule as a picture, with how
  // many of it you need. This is the part a reader understands before they can
  // read a formula at all.
  function equationPictures(equation) {
    const row = make("div", { className: "react" });
    let amounts, sides;
    try {
      amounts = C.amounts(equation);
      sides = C.readEquation(equation);
    } catch (e) { return row; }

    const terms = [...sides.left, ...sides.right];
    terms.forEach((term, i) => {
      if (i) row.append(make("span", { className: "op", textContent: i === sides.left.length ? "→" : "+" }));
      const one = make("figure", { className: "term" });
      // The amount line is always there, even when it says nothing, so every
      // molecule in the row sits at the same height.
      one.append(make("span", { className: "amt", textContent: amounts[i] === 1 ? "" : amounts[i] + " ×" }));
      const art = make("span", { className: "art" });
      art.append(Sketch.draw(term.formula));
      one.append(art, make("figcaption", { textContent: term.formula }));
      // A molecule we only know the ingredients of gets said so, rather than
      // leaving the reader thinking that lump is its real shape.
      if (!Sketch.known(term.formula)) one.classList.add("loose");
      row.append(one);
    });
    return row;
  }

  function buildReactions() {
    const list = $("rx-list");
    list.textContent = "";
    const found = R.search($("rx-search").value)
      .filter((r) => !kindFilter || r.kind === kindFilter);
    for (const r of found) {
      const card = make("div", { className: "card" });
      card.append(
        make("h3", { textContent: r.name }),
        make("p", { className: "kind", textContent: r.kind }),
        equationPictures(r.equation),
        equationHtml(r.equation),
        make("p", { textContent: r.watch }),
        make("p", { className: "where", textContent: r.where })
      );
      list.append(card);
    }
    if (!found.length) list.append(make("p", { textContent: "Nothing matches that." }));
  }

  function buildKinds() {
    const chips = $("rx-kinds");
    chips.textContent = "";
    const all = make("button", { type: "button", textContent: "All" });
    all.setAttribute("aria-pressed", String(!kindFilter));
    all.addEventListener("click", () => { kindFilter = ""; buildKinds(); buildReactions(); });
    chips.append(all);
    for (const kind of R.KINDS) {
      const b = make("button", { type: "button", textContent: kind });
      b.setAttribute("aria-pressed", String(kindFilter === kind));
      b.addEventListener("click", () => { kindFilter = kind; buildKinds(); buildReactions(); });
      chips.append(b);
    }
  }
  $("rx-search").addEventListener("input", buildReactions);

  // =========================================================================
  // The workbench
  // =========================================================================
  function weigh() {
    const out = $("calc-out");
    out.textContent = "";
    const text = $("calc-in").value.trim();
    if (!text) return;
    let total, parts;
    try { total = C.mass(text); parts = C.percent(text); }
    catch (e) {
      out.append(make("p", { className: "bad", textContent: "I cannot read that: " + e.message }));
      return;
    }
    const drawn = make("div", { className: "react" });
    const one = make("figure", { className: "term" + (Sketch.known(text) ? "" : " loose") });
    const art = make("span", { className: "art big-art" });
    art.append(Sketch.draw(text, { scale: 34 }));
    one.append(art);
    drawn.append(one);
    out.append(drawn);
    out.append(make("p", { className: "big", textContent: total + " grams per mole" }));
    out.append(make("p", { className: "small", textContent: "That is what one mole weighs: 602 billion trillion of these molecules." }));
    const bars = make("div", { className: "bars" });
    for (const p of parts) {
      const row = make("div", { className: "bar" });
      const el = C.element(p.symbol);
      const track = make("div");
      const fill = make("i");
      fill.style.width = Math.max(1, p.share) + "%";
      fill.style.background = "#" + M.colourOf(p.symbol).toString(16).padStart(6, "0");
      track.append(fill);
      row.append(
        make("span", { textContent: el.name }),
        track,
        make("span", { textContent: p.share.toFixed(1) + "%" })
      );
      bars.append(row);
    }
    out.append(bars);
  }

  function balance() {
    const out = $("bal-out");
    out.textContent = "";
    const text = $("bal-in").value.trim();
    if (!text) return;
    if (!/->|=>|→|=/.test(text)) {
      out.append(make("p", { className: "small", textContent: "Put an arrow in, like this: H2 + O2 -> H2O" }));
      return;
    }
    let answer;
    try { answer = C.balance(text); }
    catch (e) {
      out.append(make("p", { className: "bad", textContent: "I cannot balance that: " + e.message }));
      if (/cannot be balanced/.test(e.message)) {
        try {
          const short = C.missing(text);
          if (short.length) {
            out.append(make("p", {
              className: "small",
              textContent: "As written, " + short.map((s) =>
                `${Math.abs(s.extra)} ${C.element(s.symbol).name.toLowerCase()} ${Math.abs(s.extra) === 1 ? "atom is" : "atoms are"} ` +
                (s.extra > 0 ? "left over on the left" : "missing from the left")).join(", ") + "."
            }));
          }
        } catch (ignore) { /* the formulas themselves were unreadable */ }
      }
      return;
    }
    out.append(equationPictures(answer));
    out.append(equationHtml(answer));
    const n = C.amounts(text);
    out.append(make("p", {
      className: "small",
      textContent: n.every((x) => x === 1)
        ? "That one was balanced already."
        : "Count any element on one side and then the other: the totals match."
    }));
  }

  $("calc-in").addEventListener("input", weigh);
  $("bal-in").addEventListener("input", balance);

  function examples(where, list, target, run) {
    const box = $(where);
    box.textContent = "";
    for (const text of list) {
      const b = make("button", { type: "button", textContent: text });
      b.addEventListener("click", () => { $(target).value = text; run(); });
      box.append(b);
    }
  }

  // =========================================================================
  // Start up
  // =========================================================================
  const atomStage = stage($("atom-view"), { turnable: false });
  const molStage = stage($("mol-view"), {
    turnable: true,
    onStop() { $("mol-spin").setAttribute("aria-pressed", "false"); $("mol-spin").textContent = "Still"; },
    onHover(hit) {
      $("mol-hover").textContent = hit && hit.el ? C.element(hit.el).name : "";
    }
  });

  buildTable();
  choose(1);
  buildMolList("");
  pickMolecule(M.MOLECULES[0]);
  buildKinds();
  buildReactions();
  examples("calc-examples", ["H2O", "C6H12O6", "Ca(OH)2", "CuSO4·5H2O", "C8H18", "NaHCO3"], "calc-in", weigh);
  examples("bal-examples", ["H2 + O2 -> H2O", "CH4 + O2 -> CO2 + H2O", "Al + HCl -> AlCl3 + H2",
    "CO2 + H2O -> C6H12O6 + O2"], "bal-in", balance);
  weigh();
  balance();
  if (calm) { atomStage.spin(false); molStage.spin(false); }
})();
