// Makes an existing account an admin. Run on the server only:
//   npm run money:admin -- +231886000000
const { openDb } = require("./db");
const { DEFAULT_DB } = require("./index");

const phone = "+" + String(process.argv[2] || "").replace(/\D/g, "");
const { changes } = openDb(DEFAULT_DB).prepare("UPDATE users SET role = 'admin' WHERE phone = ?").run(phone);
console.log(changes ? `${phone} is now an admin. Open the app and look in Profile.` : `No account has the number ${phone}. Register it in the app first.`);
process.exitCode = changes ? 0 : 1;
