// The web server: serves the app and answers its /api requests.
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const config = require("./config");
const auth = require("./auth");
const ledger = require("./ledger");
const { openDb } = require("./db");
const { createMtn } = require("./mtn");
const { createWaiting } = require("./waiting");
const { AppError } = require("./errors");
const { COUNTRIES, CURRENCIES, normalizePhone } = require("./world");
const { parseAmount } = require("./money");

const PUBLIC = path.join(__dirname, "..", "public");
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".webmanifest": "application/manifest+json", ".png": "image/png", ".svg": "image/svg+xml" };

function createApp({ dbFile, trustProxy = false, mtn = null, checkEvery } = {}) {
  const db = openDb(dbFile);
  const provider = mtn && createMtn(db, mtn);
  const waiting = provider && createWaiting(db, provider, { every: checkEvery });
  const hits = new Map();

  // At most `max` tries per `minutes` for each key.
  function slowDown(key, max, minutes) {
    const now = Date.now();
    if (hits.size > 50000) for (const [k, h] of hits) if (h.until < now) hits.delete(k);
    let h = hits.get(key);
    if (!h || h.until < now) hits.set(key, h = { n: 0, until: now + minutes * 60000 });
    if (++h.n > max) throw new AppError(429, "slow_down");
  }

  const publicUser = (u) => ({ name: u.name, phone: u.phone, country: u.country, currency: u.currency, role: u.role });

  const publicQuote = ({ usdCents, toUserId, request, ...q }) => q;

  // "open" routes work without signing in. All others need a session.
  const open = {
    "GET /api/config": () => ({
      appName: config.appName, mode: config.mode, fees: config.fees, limits: config.limits, currencies: CURRENCIES,
      countries: COUNTRIES.filter((c) => !config.blockedCountries.includes(c.code)),
    }),
    "POST /api/register": async ({ body, ip, signIn }) => {
      slowDown(`register:${ip}`, 20, 60);
      signIn(await auth.register(db, body));
      return {};
    },
    "POST /api/login": async ({ body, ip, signIn }) => {
      slowDown(`login:${ip}`, 30, 15);
      signIn(await auth.login(db, body));
      return {};
    },
  };

  const signedIn = {
    "POST /api/logout": ({ token, signOut }) => { auth.endSession(db, token); signOut(); return {}; },
    "GET /api/me": ({ user }) => ({
      user: publicUser(user),
      wallets: db.prepare("SELECT currency, balance FROM wallets WHERE owner = ? ORDER BY id").all(String(user.id)),
      requests: db.prepare(`SELECT r.id, r.amount, r.currency, r.note, r.created, u.name, u.phone FROM requests r
        JOIN users u ON u.id = r.from_user WHERE r.to_user = ? AND r.status = 'open' ORDER BY r.id DESC LIMIT 20`).all(user.id),
      recent: ledger.history(db, user.id).slice(0, 5),
    }),
    "POST /api/wallets": ({ user, body }) => {
      if (!Object.hasOwn(CURRENCIES, body.currency)) throw new AppError(400, "bad_currency");
      ledger.wallet(db, user.id, body.currency, true);
      return {};
    },
    "POST /api/lookup": ({ user, body }) => {
      slowDown(`lookup:${user.id}`, 40, 60);
      const phone = normalizePhone(body.phone, body.country);
      if (!phone) throw new AppError(400, "bad_phone");
      const found = db.prepare("SELECT * FROM users WHERE phone = ?").get(phone);
      if (!found) throw new AppError(404, "no_recipient");
      if (found.id === user.id) throw new AppError(400, "send_to_self");
      return { name: ledger.shortName(found.name), phone, currency: found.currency };
    },
    "POST /api/quote": ({ user, body }) => publicQuote(ledger.quote(db, user, body)),
    "POST /api/pay": async ({ user, body }) => {
      if (body.type === "send" || body.type === "withdraw") await auth.verifyPin(db, user, body.pin);
      const { tx, created } = ledger.pay(db, user, body, provider?.supports);
      if (created && tx.status === "waiting") await waiting.start(tx);
      return ledger.view(db, ledger.getTx(db, tx.id), user.id);
    },
    "GET /api/transaction": ({ user, query }) => {
      const tx = ledger.getTx(db, Number(query.get("id")) || 0);
      if (!tx || (tx.user_id !== user.id && tx.to_user !== user.id)) throw new AppError(404, "not_found");
      return ledger.view(db, tx, user.id);
    },
    "GET /api/history": ({ user, query }) => ({ items: ledger.history(db, user.id, query.get("before")) }),
    "POST /api/requests": ({ user, body }) => {
      slowDown(`request:${user.id}`, 20, 60);
      const to = db.prepare("SELECT * FROM users WHERE phone = ?").get(String(body.to ?? ""));
      if (!to) throw new AppError(404, "no_recipient");
      if (to.id === user.id) throw new AppError(400, "send_to_self");
      const currency = body.currency ?? user.currency;
      if (!ledger.wallet(db, user.id, String(currency))) throw new AppError(400, "no_wallet");
      const amount = parseAmount(body.amount, currency);
      const note = String(body.note ?? "").replace(/\p{C}/gu, " ").trim().slice(0, 100) || null;
      db.prepare("INSERT INTO requests (from_user, to_user, amount, currency, note, created) VALUES (?, ?, ?, ?, ?, ?)")
        .run(user.id, to.id, amount, currency, note, Date.now());
      return {};
    },
    "POST /api/decline": ({ user, body }) => {
      db.prepare("UPDATE requests SET status = 'declined' WHERE id = ? AND to_user = ? AND status = 'open'").run(Number(body.id) || 0, user.id);
      return {};
    },
    "POST /api/pin": async ({ user, body, token }) => { await auth.changePin(db, user, body.oldPin, body.newPin, token); return {}; },
  };

  const log = (user, action) => db.prepare("INSERT INTO admin_log (admin_id, action, created) VALUES (?, ?, ?)").run(user.id, action, Date.now());
  const admin = {
    "GET /api/admin/summary": ({ query }) => {
      const like = `%${(query.get("q") || "").replace(/[%_\\]/g, "\\$&")}%`;
      return {
        ledgerOk: ledger.audit(db),
        users: db.prepare("SELECT COUNT(*) AS n FROM users").get().n,
        payments: db.prepare("SELECT COUNT(*) AS n FROM transactions").get().n,
        waiting: db.prepare("SELECT COUNT(*) AS n FROM transactions WHERE status = 'waiting'").get().n,
        mtn: { deposit: Boolean(mtn?.keys.deposit), withdraw: Boolean(mtn?.keys.withdraw) },
        failures: db.prepare("SELECT ref, type, reason FROM transactions WHERE status = 'failed' ORDER BY id DESC LIMIT 5").all(),
        totals: db.prepare(`SELECT currency, SUM(CASE WHEN owner NOT IN ('cash','fx','fees') THEN balance ELSE 0 END) AS held,
          SUM(CASE WHEN owner = 'fees' THEN balance ELSE 0 END) AS fees FROM wallets GROUP BY currency HAVING held > 0 OR fees > 0`).all(),
        people: db.prepare(`SELECT id, name, phone, country, status, role FROM users
          WHERE name LIKE ? ESCAPE '\\' OR phone LIKE ? ESCAPE '\\' ORDER BY id DESC LIMIT 50`).all(like, like),
        rates: Object.fromEntries(Object.entries(ledger.getRates(db)).map(([c, m]) => [c, m / 1e6])),
      };
    },
    "POST /api/admin/status": ({ user, body }) => {
      const target = ledger.getUser(db, Number(body.id) || 0);
      if (!target || target.role === "admin" || !["active", "frozen"].includes(body.status)) throw new AppError(400, "bad_request");
      db.prepare("UPDATE users SET status = ? WHERE id = ?").run(body.status, target.id);
      if (body.status === "frozen") db.prepare("DELETE FROM sessions WHERE user_id = ?").run(target.id);
      log(user, `${body.status} user ${target.id}`);
      return {};
    },
    "POST /api/admin/rate": ({ user, body }) => {
      const micros = Math.round(Number(body.rate) * 1e6);
      if (!Object.hasOwn(CURRENCIES, body.currency) || body.currency === "USD" || !(micros > 0) || micros > 1e13) throw new AppError(400, "bad_request");
      db.prepare("UPDATE rates SET micros = ? WHERE currency = ?").run(micros, body.currency);
      log(user, `rate ${body.currency} = ${micros / 1e6}`);
      return {};
    },
  };

  async function api(req, res, url) {
    const route = `${req.method} ${url.pathname}`;
    const token = /(?:^|;\s*)session=([\w-]+)/.exec(req.headers.cookie || "")?.[1];
    const secure = req.headers["x-forwarded-proto"] === "https" ? "; Secure" : "";
    const cookie = (value, age) => res.setHeader("Set-Cookie", `session=${value}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${age}${secure}`);
    const ctx = {
      token, query: url.searchParams, body: {},
      ip: (trustProxy && req.headers["x-forwarded-for"]?.split(",").at(-1).trim()) || req.socket.remoteAddress,
      signIn: (id) => cookie(auth.startSession(db, id), config.session.maxHours * 3600),
      signOut: () => cookie("", 0),
    };
    const pick = (routes) => (Object.hasOwn(routes, route) ? routes[route] : null);
    let handler = pick(open);
    if (!handler) {
      ctx.user = auth.sessionUser(db, token);
      if (!ctx.user) throw new AppError(401, "signed_out");
      if (ctx.user.status !== "active") throw new AppError(403, "frozen");
      handler = pick(signedIn) || (ctx.user.role === "admin" && pick(admin));
    }
    if (!handler) throw new AppError(404, "not_found");
    if (req.method === "POST") {
      // Other websites cannot send this header, so they cannot act for the user.
      if (req.headers["x-app"] !== "1") throw new AppError(403, "bad_request");
      ctx.body = await readJson(req);
    }
    return handler(ctx);
  }

  const server = http.createServer(async (req, res) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("Content-Security-Policy", "default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'");
    try {
      const url = new URL(req.url, "http://app");
      if (!url.pathname.startsWith("/api/")) return serveFile(req, res, url.pathname);
      res.setHeader("Cache-Control", "no-store");
      const result = await api(req, res, url);
      res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify(result));
    } catch (e) {
      const known = e instanceof AppError;
      if (!known) console.error(e);
      if (res.headersSent) return res.end();
      res.writeHead(known ? e.status : 500, { "Content-Type": "application/json" })
        .end(JSON.stringify({ error: known ? e.code : "server", info: known ? e.info : undefined }));
    }
  });
  server.on("close", () => { waiting?.stop(); db.close(); });
  server.waiting = waiting;
  server.db = db;
  return server;
}

async function readJson(req) {
  const parts = [];
  let size = 0;
  for await (const part of req) {
    if ((size += part.length) > 10000) throw new AppError(413, "bad_request");
    parts.push(part);
  }
  try {
    const body = JSON.parse(Buffer.concat(parts).toString() || "{}");
    if (body && typeof body === "object" && !Array.isArray(body)) return body;
  } catch { /* falls through */ }
  throw new AppError(400, "bad_request");
}

function serveFile(req, res, pathname) {
  let name;
  try { name = decodeURIComponent(pathname); } catch { throw new AppError(400, "bad_request"); }
  const file = path.join(PUBLIC, name === "/" ? "index.html" : name);
  if (!["GET", "HEAD"].includes(req.method) || name.includes("\0") || !file.startsWith(PUBLIC + path.sep)
    || !TYPES[path.extname(file)] || !fs.existsSync(file)) throw new AppError(404, "not_found");
  res.writeHead(200, { "Content-Type": TYPES[path.extname(file)], "Cache-Control": "no-cache" });
  res.end(req.method === "HEAD" ? undefined : fs.readFileSync(file));
}

const DEFAULT_DB = process.env.DB_FILE || path.join(__dirname, "..", "data", "money.db");

if (require.main === module) {
  const port = Number(process.env.PORT) || 3000;
  const keys = { deposit: process.env.MTN_COLLECTION_KEY?.trim(), withdraw: process.env.MTN_DISBURSEMENT_KEY?.trim() };
  const mtn = keys.deposit || keys.withdraw ? { keys } : null;
  createApp({ dbFile: DEFAULT_DB, trustProxy: process.env.TRUST_PROXY === "1", mtn }).listen(port, () => {
    console.log(`${config.appName} is running (TEST MODE, pretend money only): http://localhost:${port}`);
    console.log(`MTN MoMo test area: add money ${keys.deposit ? "connected" : "simulated"}, withdraw ${keys.withdraw ? "connected" : "simulated"}`);
  });
}

module.exports = { createApp, DEFAULT_DB };
