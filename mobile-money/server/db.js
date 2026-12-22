// The database: one SQLite file, built into Node.
const fs = require("node:fs");
const path = require("node:path");
const { DatabaseSync } = require("node:sqlite");
const { SAMPLE_RATES } = require("./world");

function openDb(file) {
  if (file !== ":memory:") fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = FULL;
    PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 5000;

    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY, phone TEXT NOT NULL UNIQUE, name TEXT NOT NULL,
      country TEXT NOT NULL, currency TEXT NOT NULL, pin TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'customer' CHECK (role IN ('customer','admin')),
      status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','frozen')),
      pin_attempts INTEGER NOT NULL DEFAULT 0, locked_until INTEGER NOT NULL DEFAULT 0,
      created INTEGER NOT NULL);

    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id),
      created INTEGER NOT NULL, seen INTEGER NOT NULL);

    -- owner is a user id, or 'cash' (outside world), 'fees', 'fx' (exchange),
    -- or 'hold' (withdrawals waiting for an answer from the network).
    -- The database itself refuses to let a person's balance go below zero.
    CREATE TABLE IF NOT EXISTS wallets (
      id INTEGER PRIMARY KEY, owner TEXT NOT NULL, currency TEXT NOT NULL,
      balance INTEGER NOT NULL DEFAULT 0,
      UNIQUE (owner, currency), CHECK (balance >= 0 OR owner IN ('cash','fx')));

    CREATE TABLE IF NOT EXISTS transactions (
      id INTEGER PRIMARY KEY, ref TEXT NOT NULL UNIQUE,
      type TEXT NOT NULL CHECK (type IN ('deposit','withdraw','send','convert')),
      user_id INTEGER NOT NULL REFERENCES users(id), to_user INTEGER REFERENCES users(id),
      amount INTEGER NOT NULL, currency TEXT NOT NULL, fee INTEGER NOT NULL,
      receive INTEGER NOT NULL, receive_currency TEXT NOT NULL,
      usd_cents INTEGER NOT NULL, method TEXT, note TEXT, created INTEGER NOT NULL,
      once_key TEXT NOT NULL, request_hash TEXT NOT NULL,
      UNIQUE (user_id, once_key));
    CREATE INDEX IF NOT EXISTS tx_user ON transactions (user_id, created);
    CREATE INDEX IF NOT EXISTS tx_to ON transactions (to_user, created);

    -- Every movement of money. The lines of one transaction add up to zero.
    CREATE TABLE IF NOT EXISTS entries (
      id INTEGER PRIMARY KEY, tx_id INTEGER NOT NULL REFERENCES transactions(id),
      wallet_id INTEGER NOT NULL REFERENCES wallets(id), amount INTEGER NOT NULL);
    CREATE TRIGGER IF NOT EXISTS entries_no_edit BEFORE UPDATE ON entries
      BEGIN SELECT RAISE(ABORT, 'ledger entries cannot be changed'); END;
    CREATE TRIGGER IF NOT EXISTS entries_no_delete BEFORE DELETE ON entries
      BEGIN SELECT RAISE(ABORT, 'ledger entries cannot be deleted'); END;

    CREATE TABLE IF NOT EXISTS requests (
      id INTEGER PRIMARY KEY, from_user INTEGER NOT NULL REFERENCES users(id),
      to_user INTEGER NOT NULL REFERENCES users(id), amount INTEGER NOT NULL,
      currency TEXT NOT NULL, note TEXT, created INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','paid','declined')));

    CREATE TABLE IF NOT EXISTS rates (currency TEXT PRIMARY KEY, micros INTEGER NOT NULL CHECK (micros > 0));

    CREATE TABLE IF NOT EXISTS admin_log (
      id INTEGER PRIMARY KEY, admin_id INTEGER NOT NULL, action TEXT NOT NULL, created INTEGER NOT NULL);

    CREATE TABLE IF NOT EXISTS settings (name TEXT PRIMARY KEY, value TEXT NOT NULL);
  `);
  // Databases made before networks were connected get the new columns here.
  if (!db.prepare("PRAGMA table_info(transactions)").all().some((c) => c.name === "status")) {
    db.exec(`
      ALTER TABLE transactions ADD COLUMN status TEXT NOT NULL DEFAULT 'done' CHECK (status IN ('waiting','done','failed'));
      ALTER TABLE transactions ADD COLUMN provider_ref TEXT;
      ALTER TABLE transactions ADD COLUMN reason TEXT;`);
  }
  db.exec("CREATE INDEX IF NOT EXISTS tx_waiting ON transactions (id) WHERE status = 'waiting'");
  const seed = db.prepare("INSERT OR IGNORE INTO rates VALUES (?, ?)");
  for (const [c, r] of Object.entries(SAMPLE_RATES)) seed.run(c, Math.round(r * 1e6));
  return db;
}

// All or nothing: if any step fails, every step is undone.
function atomic(db, work) {
  db.exec("BEGIN IMMEDIATE");
  try { const result = work(); db.exec("COMMIT"); return result; }
  catch (e) { db.exec("ROLLBACK"); throw e; }
}

module.exports = { openDb, atomic };
