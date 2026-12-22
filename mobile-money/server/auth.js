// Accounts, PINs and sign-in sessions.
const crypto = require("node:crypto");
const { promisify } = require("node:util");
const scrypt = promisify(crypto.scrypt);
const config = require("./config");
const { AppError } = require("./errors");
const { atomic } = require("./db");
const { byCode, normalizePhone } = require("./world");

const sha = (s) => crypto.createHash("sha256").update(s).digest("hex");

function checkNewPin(pin) {
  if (typeof pin !== "string" || !/^\d{6}$/.test(pin)) throw new AppError(400, "bad_pin");
  const easy = /^(\d)\1+$/.test(pin) || "01234567890".includes(pin) || "09876543210".includes(pin)
    || /^(\d\d)\1\1$/.test(pin) || /^(\d{3})\1$/.test(pin);
  if (easy) throw new AppError(400, "easy_pin");
}

async function hashPin(pin) {
  const salt = crypto.randomBytes(16).toString("hex");
  return `${salt}:${(await scrypt(pin, salt, 32)).toString("hex")}`;
}

// The try is counted BEFORE checking, so sending many guesses at the same
// moment cannot get around the lock.
async function verifyPin(db, user, pin) {
  const now = Date.now();
  const u = db.prepare("SELECT * FROM users WHERE id = ?").get(user.id);
  if (u.locked_until > now) throw new AppError(429, "pin_locked", { minutes: Math.ceil((u.locked_until - now) / 60000) });
  const attempts = u.pin_attempts + 1;
  const lock = attempts >= config.pin.maxAttempts;
  db.prepare("UPDATE users SET pin_attempts = ?, locked_until = ? WHERE id = ?")
    .run(lock ? 0 : attempts, lock ? now + config.pin.lockMinutes * 60000 : 0, u.id);
  const [salt, hash] = u.pin.split(":");
  const given = await scrypt(typeof pin === "string" ? pin.slice(0, 20) : "", salt, 32);
  if (!crypto.timingSafeEqual(given, Buffer.from(hash, "hex"))) throw new AppError(401, "wrong_pin");
  db.prepare("UPDATE users SET pin_attempts = 0, locked_until = 0 WHERE id = ?").run(u.id);
}

function startSession(db, userId) {
  const token = crypto.randomBytes(32).toString("base64url");
  db.prepare("DELETE FROM sessions WHERE created < ?").run(Date.now() - config.session.maxHours * 3600000);
  db.prepare("INSERT INTO sessions VALUES (?, ?, ?, ?)").run(sha(token), userId, Date.now(), Date.now());
  return token;
}

function sessionUser(db, token) {
  if (!token) return null;
  const now = Date.now();
  const s = db.prepare("SELECT * FROM sessions WHERE token = ?").get(sha(token));
  if (!s) return null;
  if (now - s.seen > config.session.idleMinutes * 60000 || now - s.created > config.session.maxHours * 3600000) {
    endSession(db, token);
    return null;
  }
  db.prepare("UPDATE sessions SET seen = ? WHERE token = ?").run(now, s.token);
  return db.prepare("SELECT * FROM users WHERE id = ?").get(s.user_id);
}

function endSession(db, token) { db.prepare("DELETE FROM sessions WHERE token = ?").run(sha(token)); }

async function register(db, { name, phone, country, pin }) {
  const place = byCode.get(country);
  if (!place || config.blockedCountries.includes(country)) throw new AppError(400, "bad_country");
  const cleanName = String(name ?? "").normalize("NFC").replace(/[\p{C}]/gu, "").replace(/\s+/g, " ").trim();
  if (cleanName.length < 2 || cleanName.length > 60) throw new AppError(400, "bad_name");
  const number = normalizePhone(phone, country);
  if (!number) throw new AppError(400, "bad_phone");
  checkNewPin(pin);
  const hash = await hashPin(pin);
  return atomic(db, () => {
    if (db.prepare("SELECT 1 FROM users WHERE phone = ?").get(number)) throw new AppError(409, "phone_taken");
    const { lastInsertRowid: id } = db.prepare(
      "INSERT INTO users (phone, name, country, currency, pin, created) VALUES (?, ?, ?, ?, ?, ?)")
      .run(number, cleanName, country, place.currency, hash, Date.now());
    for (const currency of new Set([place.currency, config.secondCurrency[country] || place.currency]))
      db.prepare("INSERT INTO wallets (owner, currency) VALUES (?, ?)").run(String(id), currency);
    return Number(id);
  });
}

async function login(db, { phone, country, pin }) {
  const number = normalizePhone(phone, country);
  const user = number && db.prepare("SELECT * FROM users WHERE phone = ?").get(number);
  if (!user) { await scrypt("x", "same-time-either-way", 32); throw new AppError(401, "wrong_login"); }
  try { await verifyPin(db, user, pin); }
  catch (e) { throw e.code === "wrong_pin" ? new AppError(401, "wrong_login") : e; }
  if (db.prepare("SELECT status FROM users WHERE id = ?").get(user.id).status !== "active") throw new AppError(403, "frozen");
  return user.id;
}

async function changePin(db, user, oldPin, newPin, token) {
  await verifyPin(db, user, oldPin);
  checkNewPin(newPin);
  db.prepare("UPDATE users SET pin = ? WHERE id = ?").run(await hashPin(newPin), user.id);
  db.prepare("DELETE FROM sessions WHERE user_id = ? AND token <> ?").run(user.id, sha(token));
}

module.exports = { register, login, changePin, verifyPin, startSession, sessionUser, endSession, sha };
