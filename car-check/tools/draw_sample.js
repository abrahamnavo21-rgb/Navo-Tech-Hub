// Draws the pictures of the sample car into carcheck/sample/. Run from the repository's top folder: node car-check/tools/draw_sample.js
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const out = path.join(__dirname, '..', 'carcheck', 'sample');
const BODY = '#8fa3b8', DARK = '#5d7084', GLASS = '#26313d';
const scene = (inner) => `<rect width="1200" height="800" fill="#d9e2ea"/><rect y="560" width="1200" height="240" fill="#a9aeb3"/>${inner}`;
const wheel = (x, y, r) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#1b1d20"/><circle cx="${x}" cy="${y}" r="${r * 0.62}" fill="#b9c0c7"/>${[0, 72, 144, 216, 288].map((a) => `<rect x="${x - r * 0.07}" y="${y - r * 0.58}" width="${r * 0.14}" height="${r * 0.5}" fill="#6d757d" transform="rotate(${a} ${x} ${y})"/>`).join('')}<circle cx="${x}" cy="${y}" r="${r * 0.13}" fill="#444"/>`;
const side = (extra) => scene(`<ellipse cx="600" cy="610" rx="500" ry="24" fill="#7b8086"/>
<path d="M110 560 Q95 450 180 425 L330 400 Q440 275 560 268 L760 268 Q880 275 960 395 L1050 415 Q1105 440 1095 560 Z" fill="${BODY}" stroke="${DARK}" stroke-width="5"/>
<path d="M370 398 Q460 305 565 300 L615 300 L615 398 Z" fill="${GLASS}"/><path d="M640 300 L750 300 Q840 308 905 398 L640 398 Z" fill="${GLASS}"/>
<path d="M350 405 L365 555 M628 300 L628 555 M880 405 L850 520" stroke="${DARK}" stroke-width="4" fill="none"/>
<rect x="545" y="435" width="58" height="13" rx="6" fill="${DARK}"/><rect x="765" y="435" width="58" height="13" rx="6" fill="${DARK}"/>
<path d="M118 470 L185 445 L195 475 L118 495 Z" fill="#f3f0d8"/><path d="M1094 450 L1055 445 L1055 490 L1097 495 Z" fill="#b3352c"/>
${wheel(270, 560, 80)}${wheel(945, 560, 80)}${extra}`);
const end = (rear, extra) => scene(`<ellipse cx="600" cy="655" rx="360" ry="22" fill="#7b8086"/>
<rect x="300" y="560" width="90" height="100" rx="14" fill="#1b1d20"/><rect x="810" y="560" width="90" height="100" rx="14" fill="#1b1d20"/>
<path d="M270 610 L262 430 Q270 390 330 375 L400 225 Q420 200 600 198 Q780 200 800 225 L870 375 Q930 390 938 430 L930 610 Z" fill="${BODY}" stroke="${DARK}" stroke-width="5"/>
<path d="M352 370 L415 240 Q600 220 785 240 L848 370 Z" fill="${GLASS}"/>
<path d="M285 425 L410 435 L395 485 L285 475 Z" fill="${rear ? '#b3352c' : '#f3f0d8'}"/><path d="M915 425 L790 435 L805 485 L915 475 Z" fill="${rear ? '#b3352c' : '#f3f0d8'}"/>
<rect x="430" y="${rear ? 400 : 445}" width="340" height="${rear ? 8 : 40}" rx="6" fill="${rear ? DARK : '#2c333a'}"/>
<rect x="500" y="520" width="200" height="46" rx="5" fill="#fff" stroke="#333" stroke-width="3"/><text x="600" y="554" font-size="32" font-weight="700" text-anchor="middle" fill="#222">SAMPLE</text>${extra}`);
const tyre = (worn) => `<rect width="1200" height="800" fill="#6f757b"/><rect y="640" width="1200" height="160" fill="#8f9499"/><rect x="380" y="60" width="440" height="640" rx="90" fill="#17181a"/>
${Array.from({ length: 14 }, (_, i) => [420, 520, 620, 720].map((x, c) => `<rect x="${x}" y="${95 + i * 42}" width="62" height="30" rx="4" fill="${worn && c === 3 ? '#1d1e20' : '#3a3d41'}"/>`).join('')).join('')}
${worn ? '<path d="M708 95 Q792 380 712 680" stroke="#27292c" stroke-width="30" fill="none"/>' : ''}`;

const pictures = {
  left: side('<path d="M655 480 L835 462 M668 492 L800 482 M700 470 L820 455" stroke="#f4f6f8" stroke-width="4" fill="none"/>'),
  right: `<g transform="translate(1200 0) scale(-1 1)">${side('')}</g>`,
  front: end(false, '<path d="M835 440 L860 462 L848 480 M860 462 L890 455 M860 462 L872 476" stroke="#333" stroke-width="4" fill="none"/>'),
  rear: end(true, ''),
  tyre: tyre(false),
  tyre_worn: tyre(true),
  engine: `<rect width="1200" height="800" fill="#33383e"/><path d="M60 740 L120 90 H1080 L1140 740 Z" fill="#474e56" stroke="${BODY}" stroke-width="22"/>
<rect x="400" y="230" width="390" height="260" rx="22" fill="#24282d"/><text x="595" y="375" font-size="44" font-weight="700" fill="#8a939c" text-anchor="middle">1.6</text>
<rect x="850" y="210" width="190" height="140" rx="8" fill="#17191b"/><circle cx="890" cy="215" r="15" fill="#c33"/><circle cx="1000" cy="215" r="15" fill="#777"/>
<rect x="180" y="210" width="150" height="180" rx="20" fill="#dfe6e8" opacity=".9"/><rect x="180" y="310" width="150" height="80" rx="16" fill="#d36d9a"/><circle cx="255" cy="205" r="28" fill="#222"/>
<path d="M330 300 Q370 300 400 330 M790 330 Q830 420 960 440" stroke="#111" stroke-width="26" fill="none"/><rect x="170" y="570" width="860" height="90" rx="10" fill="#2a2f35"/>
<circle cx="480" cy="262" r="20" fill="#e0b52c"/>`,
  interior: `<rect width="1200" height="800" fill="#c9ced3"/><path d="M0 0 H1200 V250 Q600 190 0 250 Z" fill="#30363c"/>
${[250, 700].map((x) => `<rect x="${x + 70}" y="170" width="120" height="90" rx="26" fill="#4b545d"/><path d="M${x} 300 Q${x + 130} 230 ${x + 260} 300 L${x + 275} 560 H${x - 15} Z" fill="#56606a"/><rect x="${x - 30}" y="550" width="320" height="130" rx="40" fill="#4b545d"/>`).join('')}
<rect x="565" y="430" width="80" height="300" rx="16" fill="#23282d"/><circle cx="605" cy="470" r="24" fill="#111"/><rect x="598" y="470" width="14" height="80" fill="#888"/>`,
  dashboard: `<rect width="1200" height="800" fill="#15181b"/><rect x="60" y="110" width="1080" height="560" rx="150" fill="#0a0c0e" stroke="#30363c" stroke-width="8"/>
${[330, 870].map((x, i) => `<circle cx="${x}" cy="380" r="195" fill="#111418" stroke="#59636d" stroke-width="6"/>${Array.from({ length: 9 }, (_, n) => `<rect x="${x - 4}" y="200" width="8" height="30" fill="#e8ecf0" transform="rotate(${-120 + n * 30} ${x} 380)"/>`).join('')}<rect x="${x - 4}" y="225" width="8" height="165" fill="#e2462f" transform="rotate(${i ? -120 : -95} ${x} 380)"/><circle cx="${x}" cy="380" r="20" fill="#333"/>`).join('')}
<text x="330" y="500" font-size="26" fill="#9aa4ae" text-anchor="middle">x1000/min</text><text x="870" y="500" font-size="26" fill="#9aa4ae" text-anchor="middle">km/h</text>
<rect x="490" y="560" width="220" height="60" rx="8" fill="#0f2a24"/><text x="600" y="602" font-size="38" font-family="monospace" fill="#8fe3c4" text-anchor="middle">142380 km</text>
<g transform="translate(565 300)" fill="none" stroke="#ffb020" stroke-width="7"><path d="M0 20 H14 V8 H52 V20 H64 V52 H52 V60 H14 V46 H0 Z M24 8 V-4 H44"/></g>`,
  vin: `<rect width="1200" height="800" fill="#6c7a88"/><rect x="180" y="250" width="840" height="300" rx="14" fill="#d9dde0" stroke="#777" stroke-width="6"/>${[215, 985].map((x) => `<circle cx="${x}" cy="400" r="14" fill="#777"/>`).join('')}
<text x="600" y="345" font-size="32" fill="#333" text-anchor="middle">SAMPLE PLATE</text><text x="600" y="440" font-size="62" font-weight="700" font-family="monospace" fill="#222" text-anchor="middle">NAV120-0045871</text>`,
};

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
  for (const [name, inner] of Object.entries(pictures)) {
    await page.setContent(`<style>body{margin:0}</style><svg xmlns="http://www.w3.org/2000/svg" width="1200" height="800" font-family="Arial, sans-serif">${inner}</svg>`);
    await page.screenshot({ path: path.join(out, `${name}.jpg`), type: 'jpeg', quality: 80 });
  }
  await browser.close();
})();
