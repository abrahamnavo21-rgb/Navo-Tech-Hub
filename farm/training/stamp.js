// Writes a new VERSION into sw.js when any file of the app changed, so phones know to update.
const fs = require("node:fs"), path = require("node:path"), crypto = require("node:crypto");
const root = path.join(__dirname, ".."), sw = path.join(root, "sw.js");
function version() {
  const text = fs.readFileSync(sw, "utf8"), hash = crypto.createHash("sha256");
  for (const f of JSON.parse(text.match(/const SMALL = (\[[^\]]*\])/)[1])) hash.update(f).update(fs.readFileSync(path.join(root, f === "./" ? "index.html" : f)));
  return hash.update(text.replace(/const VERSION = "[^"]*"/, "")).digest("hex").slice(0, 10);
}
const stamped = () => fs.readFileSync(sw, "utf8").match(/const VERSION = "([^"]*)"/)[1];
if (require.main === module) {
  const v = version();
  fs.writeFileSync(sw, fs.readFileSync(sw, "utf8").replace(/const VERSION = "[^"]*"/, `const VERSION = "${v}"`));
  console.log("sw.js version", v);
}
module.exports = { version, stamped };
