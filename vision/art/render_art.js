// Turns torso.svg and heart.svg into transparent PNGs. Needs Playwright.
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");
(async () => {
  const browser = await chromium.launch();
  for (const [name, size] of [["torso", 1400], ["heart", 500]]) {
    const page = await browser.newPage({ viewport: { width: size, height: size } });
    const svg = fs.readFileSync(path.join(__dirname, name + ".svg"), "utf8");
    await page.setContent(`<style>body{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${svg}`);
    await page.screenshot({ path: path.join(__dirname, name + ".png"), omitBackground: true });
  }
  await browser.close();
})();
