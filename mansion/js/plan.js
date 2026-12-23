/* Drawing set for the building, in metres. Main sizes come from SIZE in
 * model.js; portal, terrace and pavilion sizes repeat the numbers used there. */
{
  const S = Mansion.SIZE, H = S.length / 2, D = S.depth, bay = S.length / S.bays, end = D / S.endBays;
  const ROOF = S.under + S.storeys * S.storey, TOP = S.under + S.rows * S.storey, DECK = 4.5, PAV = ROOF + 9.25, PT = 21;
  const range = (n, f) => Array.from({ length: n }, (_, i) => f(i)).join('');
  const f = (n) => +n.toFixed(3);

  // Line weights: cut (heavy), seen, fine, hidden (dashed).
  const W = { cut: 'stroke="#1b1b1a" stroke-width=".35"', seen: 'stroke="#1b1b1a" stroke-width=".16"', fine: 'stroke="#77776f" stroke-width=".08"',
    hid: 'stroke="#55554f" stroke-width=".13" stroke-dasharray="1 .7"', grid: 'stroke="#a5a59d" stroke-width=".08" stroke-dasharray="2.4 .6 .4 .6"' };
  const line = (x1, y1, x2, y2, w = 'seen') => `<line x1="${f(x1)}" y1="${f(y1)}" x2="${f(x2)}" y2="${f(y2)}" ${W[w]}/>`;
  const box = (x0, y0, x1, y1, w = 'seen', fill = 'none') => `<rect x="${f(Math.min(x0, x1))}" y="${f(Math.min(y0, y1))}" width="${f(Math.abs(x1 - x0))}" height="${f(Math.abs(y1 - y0))}" ${W[w]} fill="${fill}"/>`;
  const dot = (x, y, r, w = 'seen', fill = '#fff') => `<circle cx="${f(x)}" cy="${f(y)}" r="${r}" ${W[w]} fill="${fill}"/>`;
  const path = (d, w = 'seen', fill = 'none') => `<path d="${d}" ${W[w]} fill="${fill}"/>`;
  const text = (x, y, t, a = 'middle', more = '') => `<text x="${f(x)}" y="${f(y)}" text-anchor="${a}" ${more}>${t}</text>`;
  const tick = (x, y) => `<line x1="${f(x - 0.6)}" y1="${f(y + 0.6)}" x2="${f(x + 0.6)}" y2="${f(y - 0.6)}" ${W.seen}/>`;
  const num = (n) => String(+n.toFixed(2));
  const dimX = (x0, x1, y, t = num(x1 - x0)) => line(x0, y, x1, y, 'fine') + tick(x0, y) + tick(x1, y) + text((x0 + x1) / 2, y - 0.7, t);
  const dimY = (x, y0, y1, t = num(Math.abs(y1 - y0))) => { const m = (y0 + y1) / 2; return line(x, y0, x, y1, 'fine') + tick(x, y0) + tick(x, y1) + text(x - 0.7, m, t, 'middle', `transform="rotate(-90 ${f(x - 0.7)} ${f(m)})"`); };
  const note = (x, y, tx, ty, t, a = 'start') => line(x, y, tx, ty, 'fine') + dot(x, y, 0.28, 'fine', '#1b1b1a') + text(tx + (a === 'start' ? 0.6 : -0.6), ty + 0.7, t, a);
  const bar = (x, y) => range(4, (i) => box(x + i * 5, y, x + i * 5 + 5, y + 0.8, 'fine', i % 2 ? '#fff' : '#1b1b1a')) + text(x, y + 3, '0') + text(x + 10, y + 3, '10') + text(x + 20, y + 3, '20 m');
  const GREY = '#d8d8d4', BLACK = '#1b1b1a';

  // Column grid: numbers along the front, letters through the depth.
  const grid = (top, bottom) =>
    range(S.bays / 2 + 1, (i) => { const x = -H + i * 2 * bay; return line(x, -top + 1.5, x, bottom, 'grid') + dot(x, -top, 1.6) + text(x, -top + 0.7, 2 * i + 1); }) +
    range(S.endBays / 2 + 1, (i) => { const z = -D + i * 2 * end; return line(-H - 7.4, z, H + 2, z, 'grid') + dot(-H - 9, z, 1.6) + text(-H - 9, z + 0.7, 'ABCDEFG'[2 * i]); });
  const arc = (rx, rz) => `M${-rx} -6 A${rx} ${rz} 0 0 0 ${rx} -6`;
  const portalColumns = (fill) => [-8.6, -3.1, 3.1, 8.6].map((x) => box(x - 0.65, 7.3, x + 0.65, 8.6, 'cut', fill) + (Math.abs(x) > 5 ? box(x - 0.5, -1.5, x + 0.5, -0.4, 'cut', fill) : '')).join('');

  function terracePlan() {
    let s = path(arc(64, 39), 'seen') + path(arc(63.2, 38.4), 'fine') + path(arc(66, 26), 'cut', '#f4f4f1') + path(arc(65.2, 25.2), 'fine');
    s += line(-66, -6, -43, -6) + line(43, -6, 66, -6);
    s += range(45, (i) => { const a = ((i + 3) / 51) * Math.PI; return dot(63.2 * Math.cos(a), -6 + 38.2 * Math.sin(a), 0.5, 'fine'); });
    for (const k of [-1, 1]) s += path(`M${k * 63} -2 C${k * 68} -4.5 ${k * 74} -5 ${k * 80} -5 M${k * 62} 6 C${k * 68} 4 ${k * 74} 3 ${k * 80} 3`);
    s += box(-43, -23, 43, -5, 'cut', GREY);
    s += box(-H, -D, H, 0, 'hid') + grid(33, 0);
    s += range(S.bays - 1, (i) => { const x = -H + (i + 1) * bay; return dot(x, -D + 2.5, 0.42, 'seen', BLACK) + (Math.abs(x) > 10.6 ? dot(x, -2.5, 0.42, 'seen', BLACK) : ''); });
    for (const k of [-1, 1]) s += range(4, (i) => dot(k * (H - 2.5), -3 - (i * (D - 6)) / 3, 0.45, 'seen', BLACK));
    s += box(-10.6, -1.6, 10.6, 10.2, 'seen', '#fff') + portalColumns(BLACK);
    s += box(-9.6, 10.2, 9.6, 13.08, 'seen', '#fff') + range(7, (i) => line(-9.6, 10.2 + (i + 1) * 0.36, 9.6, 10.2 + (i + 1) * 0.36, 'fine'));
    s += box(-8.8, 19.4, 8.8, 29, 'seen', '#fff') + range(24, (i) => line(-8, 19.6 + i * 0.38, 8, 19.6 + i * 0.38, 'fine')) + line(-8, 19.4, -8, 29) + line(8, 19.4, 8, 29);
    s += range(10, (i) => dot(-45 + i * 2.7, 17 + i * 1.05, 0.22, 'fine', BLACK));
    s += text(0, -13, 'Lower level, layout not known') + text(0, 3.6, 'Entrance') + text(-30, 9, 'Terrace, level 4.5') + text(30, 9, 'Terrace, level 4.5') + text(28, 24, 'Forecourt, level 0.4') + text(0, 25, 'Steps down', 'middle', 'class="halo"');
    s += text(-73, 0, 'Drive') + text(73, 0, 'Drive') + note(-30, 23, -46, 33, 'Flagpoles', 'end') + note(38.4, 24.3, 52, 32, 'Urns on wall') + note(18, 0, 24, 3.5, 'Building edge above');
    return s + bar(-78, 37);
  }

  function floorPlan() {
    const g = 1.7; let s = grid(33, 0);
    s += box(-H + 0.5, -D + 0.4, H - 0.5, -0.4, 'seen', '#fff') + box(-H + g, -D + g, H - g, -g, 'seen', '#f4f4f1') + box(-H + g + 0.25, -D + g + 0.25, H - g - 0.25, -g - 0.25, 'fine');
    s += range(S.bays * 2 + 1, (i) => { const x = -H + g + (i * (S.length - 2 * g)) / (S.bays * 2); return line(x, -g - 0.35, x, -g + 0.15) + line(x, -D + g - 0.15, x, -D + g + 0.35); });
    for (const k of [-1, 1]) s += box(k * (H - 0.3), -D + 0.6, k * (H + 0.25), -0.6, 'seen', BLACK);
    // Screens stop either side of the portal.
    const open = 2 * bay;
    for (const [a, b, z] of [[-H, -open, 0], [open, H, 0], [-H, H, -D]]) s += `<line x1="${a}" y1="${z}" x2="${b}" y2="${z}" stroke="#1b1b1a" stroke-width=".3" stroke-dasharray=".5 .3"/>`;
    s += range(S.bays + 1, (i) => { const x = -H + i * bay; return box(x - 0.2, -D - 0.45, x + 0.2, -D + 0.25, 'fine', BLACK) + (Math.abs(x) >= open - 0.01 ? box(x - 0.2, -0.25, x + 0.2, 0.45, 'fine', BLACK) : ''); });
    s += box(-9, -1.6, 9, 2.6, 'seen', '#fff') + line(-9, 2.45, 9, 2.45, 'fine') + portalColumns(BLACK) + box(-12, -0.4, 12, 11.2, 'hid') + box(-8.6, 8.5, 8.6, 9.1, 'fine', GREY);
    s += text(0, -14, 'Room layout not known') + text(0, -11, 'The photograph shows only the outside', 'middle', 'style="font-weight:400"') + text(0, 1.3, 'Landing');
    s += note(-30, 0, -36, 6, 'Openwork screen on steel posts', 'end') + note(-20, -1.7, -28, 10, 'Glazed wall', 'end') + note(H, -8, H + 4, -8, 'Blank wall') + note(12, 6, 18, 8, 'Portal roof above');
    return s + dimX(-H, H, 17) + dimX(20 * bay - H - bay, H, 5, num(bay)) + dimX(-12, 12, 14) + dimY(-H - 13, -D, 0) + bar(-62, 19);
  }

  function roofPlan() {
    let s = grid(33, 0) + box(-H, -D, H, 0, 'cut', '#f4f4f1') + box(-H + 0.5, -D + 0.4, H - 0.5, -0.4, 'fine');
    s += box(-36, -19, -31, -12, 'seen', '#fff') + box(31, -19, 36, -12, 'seen', '#fff');
    s += range(29, (i) => box(-28.28 + i * 2, -24.3, -27.72 + i * 2, -3.7, 'fine', '#fff')) + box(-28.6, -23.8, 28.6, -4.2, 'seen', '#fff') + box(-21, -20, 21, -7);
    s += box(-12, -0.4, 12, 11.2, 'seen', '#fff') + box(-10.2, -0.4, 10.2, 9.6, 'fine') + dot(3.2, 8, 0.3, 'seen', BLACK);
    s += text(0, -13, 'Rooftop pavilion, level 35.25') + text(0, 5, 'Portal roof, level 22.7') + note(-33.5, -15.5, -40, -5, 'Roof box', 'middle') + note(3.2, 8, 16, 8, 'Flagpole') + text(39.5, -4, 'Roof, level 26');
    return s + dimX(-28.6, 28.6, 17) + dimX(-H, H, 21) + dimY(-H - 13, -D, 0) + dimY(30, -0.4, 11.2) + bar(-62, 23);
  }

  // The screen drawn as the same cut-corner blocks as the model.
  const defs = (id, w) => { const a = w / 5, b = S.storey / 3, c = 0.27, m = 0.17, k = 0.42;
    return `<defs><pattern id="${id}" width="${f(a)}" height="${f(b)}" patternUnits="userSpaceOnUse"><path fill="#6e665d" fill-rule="evenodd" d="M${c} 0H${f(a - c)}L${f(a)} ${c}V${f(b - c)}L${f(a - c)} ${f(b)}H${c}L0 ${f(b - c)}V${c}ZM${f(a / 2)} ${m}L${m} ${k}V${f(b - k)}L${f(a / 2)} ${f(b - m)}L${f(a - m)} ${f(b - k)}V${k}Z"/></pattern></defs>`; };
  const level = (x, y, t) => line(x - 3, -y, x + 1, -y, 'fine') + path(`M${x} ${f(-y)}l-.7 -1h1.4z`, 'fine', BLACK) + text(x + 1.6, -y + 0.7, `${num(y)}  ${t}`, 'start');
  const levels = (x, terrace = true) => [[0, 'Datum'], ...(terrace ? [[DECK, 'Terrace']] : []), [10, 'Floor'], [14, 'Floor'], [18, 'Floor'], [22, 'Floor'], [ROOF, 'Roof'], [TOP, 'Screen top'], [PAV, 'Pavilion top']].map(([y, t]) => level(x, y, t)).join('');

  function frontElevation() {
    let s = defs('scrF', bay) + box(-28.6, -34.55, 28.6, -34, 'seen', '#fff') + box(-21, -PAV, 21, -34.55, 'seen', '#fff') + box(-25.4, -34, 25.4, -29, 'fine', '#eef0f0');
    s += range(15, (i) => { const x = -26.4 + i * (52.8 / 14); return box(x - 0.22, -34, x + 0.22, -29, 'fine', '#fff'); }) + range(29, (i) => box(-28.28 + i * 2, -34.2, -27.72 + i * 2, -33.45, 'fine', '#fff'));
    s += box(-43, 0, 43, -S.under, 'fine', GREY) + box(-H, -S.under, H, -TOP, 'seen', '#fff') + box(-2 * bay, -S.under, 2 * bay, -22, 'fine', '#eef0f0') + box(-H, -S.under, H, -TOP, 'seen', 'url(#scrF)').replace('<rect', '<rect clip-path="url(#noDoor)"');
    s = `<clipPath id="noDoor"><path clip-rule="evenodd" d="M-48 -30H48V-6H-48ZM-9.6 -22V-6H9.6V-22Z"/></clipPath>` + s;
    s += range(S.rows + 1, (r) => line(-H, -S.under - r * S.storey, r > 0 && r < 4 ? -2 * bay : H, -S.under - r * S.storey) + (r > 0 && r < 4 ? line(2 * bay, -S.under - r * S.storey, H, -S.under - r * S.storey) : ''));
    s += range(S.bays + 1, (i) => { const x = -H + i * bay, low = Math.abs(x) < 2 * bay - 0.01 ? 22 : S.under - 0.5; return box(x - 0.2, -low, x + 0.2, -TOP - 0.7, 'fine', BLACK); });
    s += [10, 14, 18].map((y) => box(-9, -y, 9, -y + 0.35, 'seen', '#fff') + line(-9, -y - 1, 9, -y - 1, 'fine')).join('');
    s += [-8.6, -3.1, 3.1, 8.6].map((x) => box(x - 0.65, -S.under, x + 0.65, -PT, 'cut', '#fff')).join('');
    s += box(-9.6, -19.9, 9.6, -PT, 'seen', '#fff') + box(-12, -PT, 12, -PT - 1.15, 'cut', '#fff') + box(-10.2, -PT - 1.15, 10.2, -22.7, 'seen', '#fff');
    s += box(-8.6, -14.2, 8.6, -15.6, 'seen', '#fff') + box(-5.4, -13.6, 5.4, -16.2, 'seen', '#fff') + box(-2.5, -12.4, 2.5, -17.4, 'cut', '#fff') + dot(0, -14.9, 1.95) + dot(0, -14.9, 1.25);
    s += line(3.2, -22.7, 3.2, -34.7) + range(12, (i) => line(3.2, -34.2 + (i * 3.1) / 11, 8.6, -34.2 + (i * 3.1) / 11, 'fine')) + box(3.2, -34.2, 8.6, -31.1) + box(3.2, -34.2, 4.7, -34.2 + 15.5 / 11, 'seen', '#fff');
    s += range(27, (i) => { const x = 63 * Math.cos(((i + 1) / 28) * Math.PI); return Math.abs(x) > 9 ? box(x - 0.32, 0, x + 0.32, -3.5, 'fine', '#fff') : ''; });
    s += box(-66, -3.5, 66, -DECK, 'cut', '#fff') + line(-65, -DECK - 1, -8.8, -DECK - 1, 'fine') + line(8.8, -DECK - 1, 65, -DECK - 1, 'fine') + box(-10.6, -DECK, 10.6, -S.under, 'seen', '#fff');
    s += box(-8.8, 0, 8.8, -DECK, 'seen', '#fff') + range(23, (i) => line(-8, -DECK + (i + 1) * (4.1 / 24), 8, -DECK + (i + 1) * (4.1 / 24), 'fine')) + line(-8, 0, -8, -DECK) + line(8, 0, 8, -DECK) + line(-72, 0, 76, 0, 'cut');
    return s + levels(72) + dimX(-H, H, 5) + dimX(-12, 12, -39) + dimY(-54, -S.under, -TOP) + dimY(-60, 0, -PAV) + bar(-70, 7);
  }

  function endElevation() {
    const X = (z) => z; // front of the building is to the right
    let s = defs('scrE', end) + box(X(-23.8), -34.55, X(-4.2), -34, 'seen', '#fff') + box(X(-20), -PAV, X(-7), -34.55, 'seen', '#fff') + box(X(-20.4), -34, X(-7.6), -29, 'fine', '#eef0f0') + box(-24.3, -34, -3.7, -33.45, 'fine', '#fff');
    s += box(-23, 3, -5, -S.under, 'fine', GREY) + `<g transform="translate(${-D} 0)">${box(0, -22, D, -TOP, 'seen', 'url(#scrE)')}</g>` + box(-D, -S.under, 0, -22, 'cut', '#fff') + line(-D, -ROOF, 0, -ROOF);
    s += range(S.endBays + 1, (i) => { const z = -D + i * end, low = i % S.endBays ? 22 : S.under - 0.5; return box(z - 0.2, -low, z + 0.2, -TOP - 0.7, 'fine', BLACK); });
    s += range(4, (i) => { const z = -3 - (i * (D - 6)) / 3; return box(z - 0.45, 3, z + 0.45, -S.under + 0.45, 'seen', '#fff'); });
    s += box(7.3, -S.under, 8.6, -PT, 'cut', '#fff') + box(0.5, -19.9, 9, -PT, 'seen', '#fff') + box(0.5, -PT, 11.2, -PT - 1.15, 'cut', '#fff') + box(0.5, -PT - 1.15, 9.6, -22.7, 'seen', '#fff') + box(9, -12.4, 9.95, -17.4, 'seen', '#fff') + line(8, -22.7, 8, -34.7);
    s += [10, 14, 18].map((y) => box(0.5, -y, 2.6, -y + 0.35)).join('');
    s += box(0.4, -DECK, 10.2, -S.under, 'seen', '#fff') + box(-6, -3.5, 20, -DECK, 'cut', '#fff') + path(`M19.4 0V-5.7H19.7L29 -1.4V0Z`, 'seen', '#fff') + box(32.4, 3, 33, -0.35, 'seen', '#fff');
    s += line(13, 0, 32.4, 0) + path('M-40 6 C-34 4 -30 3 -24 2.8 L46 2.8', 'cut');
    s += text(-14, -13.5, 'Blank white wall') + note(-20, -27.5, -34, -33, 'Openwork screen', 'end');
    return s + levels(50) + dimX(-D, 0, 9) + dimX(0, 11.2, 9) + dimY(-33, -S.under, -TOP) + bar(-50, 11);
  }

  function section() {
    let s = path('M-40 6 C-34 4 -30 3 -24 2.8 L46 2.8 V7 H-40Z', 'fine', '#ecece8') + path('M-40 6 C-34 4 -30 3 -24 2.8 L46 2.8', 'cut');
    s += box(-23, 2.8, -5, -5.5, 'cut', '#f4f4f1');
    s += range(S.storeys + 1, (i) => { const y = S.under + i * S.storey; return box(-D + 0.4, -y, -0.4, -y + 0.45, 'seen', BLACK); });
    s += range(S.storeys, (i) => { const y = S.under + i * S.storey; return [-1.7, -D + 1.7].map((z) => box(z - 0.1, -y, z + 0.1, -y - 3.55, 'fine', '#fff')).join('') + text(-14, -y - 1.3, `Level ${i + 1}`); });
    s += box(-D - 0.15, -5.5, -D + 0.15, -TOP - 0.7, 'seen', GREY) + box(-0.15, -22, 0.15, -TOP - 0.7, 'seen', GREY);
    s += box(-22, -ROOF, -21.6, -34, 'seen', '#fff') + box(-6.6, -ROOF, -6.2, -34, 'seen', '#fff') + box(-23.8, -34, -4.2, -34.55, 'seen', BLACK) + box(-20, -34.55, -7, -PAV, 'seen', BLACK) + text(-14, -29.4, 'Pavilion');
    s += box(7.3, -S.under, 8.6, -19.9, 'seen', '#fff') + box(-1.6, -19.9, 9, -PT, 'seen', BLACK) + box(-0.4, -PT, 11.2, -22.7, 'seen', BLACK) + box(9.2, -12.4, 9.95, -17.4, 'seen', BLACK) + line(8, -22.7, 8, -34.7);
    s += [10, 14, 18].map((y) => box(-1.6, -y, 2.6, -y + 0.35, 'seen', BLACK) + line(2.45, -y, 2.45, -y - 1)).join('');
    s += box(-1.6, -DECK, 10.2, -S.under, 'seen', BLACK) + box(-5, -3.5, 20, -DECK, 'seen', BLACK);
    const stair = (z, y0, y1, n, t) => { let d = `M${z} ${f(-y1)}V${f(-y0)}`; for (let i = 0; i < n; i++) d += `H${f(z + (i + 1) * t)}V${f(-y0 + ((i + 1) * (y0 - y1)) / n)}`; return path(d + 'Z', 'seen', BLACK); };
    s += stair(10.2, S.under, DECK, 8, 0.36) + stair(19.6, DECK, 0.4, 24, 0.38) + box(3, 2.8, 33, -0.4, 'seen', '#cfcfca') + box(32.4, 2.8, 33, -0.35, 'seen', BLACK);
    s += text(-14, 0, 'Lower level') + note(-D, -25, -36, -33, 'Screen', 'end') + note(-26.3, -16, -36, -16, 'Glazed wall', 'end') + text(26, -5.6, 'Steps');
    return s + levels(50) + dimY(-46, -10, -14) + dimX(-D, 0, 10.5) + bar(-50, 12);
  }

  const SHEETS = [
    ['terrace', 'Terrace level plan', 'Looking down with the upper floors lifted off. The front of the building is at the bottom of the sheet.', [-84, -37, 168, 79], terracePlan],
    ['floor', 'Typical upper floor plan', 'Drawn for levels 2 to 4, which open onto landings behind the portal. Levels 1 and 5 have no landing.', [-66, -37, 132, 61], floorPlan],
    ['roof', 'Roof plan', 'The top row of screen stands 4 m above the roof as an open parapet.', [-66, -37, 132, 65], roofPlan],
    ['front', 'Front elevation', 'The face shown in the photograph, drawn square on.', [-76, -44, 174, 56], frontElevation],
    ['end', 'End elevation', 'Left end, with the front of the building to the right.', [-54, -39, 126, 54], endElevation],
    ['section', 'Cross section', 'Cut through the middle of the entrance. Solid black is what the cut passes through. Floor heights are assumed to be equal.', [-54, -39, 126, 56], section],
  ];
  document.querySelector('nav').innerHTML = SHEETS.map(([id, name]) => `<a href="#${id}">${name}</a>`).join('');
  document.querySelector('main').innerHTML = SHEETS.map(([id, name, about, view, draw]) =>
    `<figure id="${id}"><figcaption><h2>${name}</h2><p>${about}</p></figcaption><div class="scroll" tabindex="0" role="region" aria-label="${name}"><svg viewBox="${view.join(' ')}" role="img" aria-label="${name}">${draw()}</svg></div></figure>`).join('');
}
