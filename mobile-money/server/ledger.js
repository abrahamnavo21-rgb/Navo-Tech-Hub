// Moves money. This is the only file that changes a balance.
const crypto = require("node:crypto");
const config = require("./config");
const { AppError } = require("./errors");
const { atomic } = require("./db");
const { CURRENCIES } = require("./world");
const { parseAmount, convert, fee } = require("./money");
const { sha } = require("./auth");

const getRates = (db) => Object.fromEntries(db.prepare("SELECT * FROM rates").all().map((r) => [r.currency, r.micros]));
const getUser = (db, id) => db.prepare("SELECT * FROM users WHERE id = ?").get(id);

function wallet(db, owner, currency, create = false) {
  if (create) db.prepare("INSERT OR IGNORE INTO wallets (owner, currency) VALUES (?, ?)").run(String(owner), currency);
  return db.prepare("SELECT * FROM wallets WHERE owner = ? AND currency = ?").get(String(owner), currency);
}

// Works out exactly what a payment would cost, without moving anything.
function quote(db, user, q) {
  const { type, currency } = q;
  if (!(currency in CURRENCIES)) throw new AppError(400, "bad_currency");
  if (!wallet(db, user.id, currency)) throw new AppError(400, "no_wallet");
  const rates = getRates(db);
  let amount, receive, receiveCurrency = currency, percent, toUser = null, request = null;

  if (type === "send" && q.requestId) {
    request = db.prepare("SELECT * FROM requests WHERE id = ? AND to_user = ?").get(Number(q.requestId), user.id);
    if (!request || request.status !== "open") throw new AppError(409, "request_closed");
    toUser = getUser(db, request.from_user);
    receive = request.amount;
    receiveCurrency = request.currency;
    amount = convert(receive, receiveCurrency, currency, rates, true);
  } else {
    amount = parseAmount(q.amount, currency);
    if (type === "send") {
      toUser = db.prepare("SELECT * FROM users WHERE phone = ?").get(String(q.to ?? ""));
      if (!toUser) throw new AppError(404, "no_recipient");
      // No exchange when the other person already holds this currency.
      if (!wallet(db, toUser.id, currency)) receiveCurrency = toUser.currency;
    } else if (type === "convert") {
      receiveCurrency = q.toCurrency;
      if (!(receiveCurrency in CURRENCIES) || receiveCurrency === currency) throw new AppError(400, "bad_currency");
    } else if (type !== "deposit" && type !== "withdraw") throw new AppError(400, "bad_request");
    receive = convert(amount, currency, receiveCurrency, rates);
  }
  if (toUser && toUser.id === user.id) throw new AppError(400, "send_to_self");
  if (toUser && toUser.status !== "active") throw new AppError(409, "recipient_unavailable");
  if (receive <= 0) throw new AppError(400, "too_small");

  percent = type === "send" ? (currency === receiveCurrency ? config.fees.send : config.fees.sendAbroad) : config.fees[type];
  const usdCents = convert(amount, currency, "USD", rates, true);
  if (usdCents > config.limits.perTransaction * 100) throw new AppError(400, "over_limit", { usd: config.limits.perTransaction });
  const charge = fee(amount, percent);
  return {
    type, amount, currency, fee: charge, total: amount + charge, receive, receiveCurrency, usdCents,
    recipient: toUser && { name: shortName(toUser.name), phone: toUser.phone }, toUserId: toUser?.id ?? null, request,
  };
}

// Enough of the name to be sure it is the right person, without giving it all away.
function shortName(name) {
  const parts = name.split(" ");
  return parts.length < 2 ? name : `${parts[0]} ${[...parts.at(-1)][0]}.`;
}

const METHODS = ["mobile", "bank", "card", "cash"];

// `waits` says whether an outside network must approve this kind of payment.
// Returns { tx, created }; created is false when this is a repeat.
function pay(db, user, body, waits = () => false) {
  const { onceKey } = body;
  if (typeof onceKey !== "string" || !/^[\w-]{16,64}$/.test(onceKey)) throw new AppError(400, "bad_request");
  const hash = sha(JSON.stringify([body.type, body.currency, body.amount, body.to, body.toCurrency, body.requestId, body.method, body.note]));

  return atomic(db, () => {
    // The same payment sent twice (bad signal, double tap) is made only once.
    const before = db.prepare("SELECT * FROM transactions WHERE user_id = ? AND once_key = ?").get(user.id, onceKey);
    if (before) {
      if (before.request_hash !== hash) throw new AppError(409, "bad_request");
      return { tx: before, created: false };
    }
    if (getUser(db, user.id).status !== "active") throw new AppError(403, "frozen");
    const q = quote(db, user, body);
    // The person must get exactly what they saw and agreed to.
    if (body.total !== q.total || body.receive !== q.receive) throw new AppError(409, "price_changed");

    const outside = q.type === "deposit" || q.type === "withdraw";
    if (outside && !METHODS.includes(body.method)) throw new AppError(400, "bad_request");
    if (q.type !== "convert") {
      // Money in and money out each have their own daily limit.
      const types = q.type === "deposit" ? "('deposit')" : "('send','withdraw')";
      const used = db.prepare(`SELECT COALESCE(SUM(usd_cents), 0) AS n FROM transactions
        WHERE user_id = ? AND created > ? AND status <> 'failed' AND type IN ${types}`).get(user.id, Date.now() - 86400000).n;
      if (used + q.usdCents > config.limits.perDay * 100) throw new AppError(400, "over_day_limit", { usd: config.limits.perDay });
    }

    const mine = wallet(db, user.id, q.currency);
    const waiting = outside && waits(q.type, body.method);
    const lines = [];
    const add = (w, amount) => { if (amount) lines.push({ w, amount }); };
    const system = (name, currency) => wallet(db, name, currency, true);
    if (q.type !== "deposit" && mine.balance < q.total) throw new AppError(400, "not_enough");
    if (waiting) {
      // Money in: nothing moves until the network says yes. Money out: set it
      // aside now, so it cannot be spent twice.
      if (q.type === "withdraw") { add(mine, -q.total); add(system("hold", q.currency), q.total); }
    } else if (q.type === "deposit") {
      add(system("cash", q.currency), -q.total);
      add(mine, q.amount);
    } else {
      add(mine, -q.total);
      const target = q.type === "withdraw" ? system("cash", q.currency)
        : wallet(db, q.type === "send" ? q.toUserId : user.id, q.receiveCurrency, true);
      if (q.currency !== q.receiveCurrency) {
        add(system("fx", q.currency), q.amount);
        add(system("fx", q.receiveCurrency), -q.receive);
      }
      add(target, q.receive);
    }
    if (!waiting) add(system("fees", q.currency), q.fee);

    const note = String(body.note ?? "").replace(/\p{C}/gu, " ").trim().slice(0, 100) || null;
    const { lastInsertRowid } = db.prepare(`INSERT INTO transactions
      (ref, type, user_id, to_user, amount, currency, fee, receive, receive_currency, usd_cents, method, note, created, once_key, request_hash, status, provider_ref)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run("NP" + crypto.randomBytes(6).toString("hex").toUpperCase(), q.type, user.id, q.toUserId, q.amount, q.currency, q.fee,
        q.receive, q.receiveCurrency, q.usdCents, outside ? body.method : null, note, Date.now(), onceKey, hash,
        waiting ? "waiting" : "done", waiting ? crypto.randomUUID() : null);
    post(db, lastInsertRowid, lines);
    if (q.request) db.prepare("UPDATE requests SET status = 'paid' WHERE id = ?").run(q.request.id);
    return { tx: getTx(db, lastInsertRowid), created: true };
  });
}

const getTx = (db, id) => db.prepare("SELECT * FROM transactions WHERE id = ?").get(id);

// The network answered. Finishes a waiting payment, once only.
function settle(db, txId, success, reason = null) {
  return atomic(db, () => {
    const tx = getTx(db, txId);
    if (tx.status !== "waiting") return;
    const total = tx.amount + tx.fee;
    const w = (owner) => wallet(db, owner, tx.currency, true);
    const fees = tx.fee ? [{ w: w("fees"), amount: tx.fee }] : [];
    let lines = [];
    if (tx.type === "deposit" && success) lines = [{ w: w("cash"), amount: -total }, { w: w(tx.user_id), amount: tx.amount }, ...fees];
    if (tx.type === "withdraw") {
      lines = [{ w: w("hold"), amount: -total }, ...(success ? [{ w: w("cash"), amount: tx.receive }, ...fees] : [{ w: w(tx.user_id), amount: total }])];
    }
    post(db, txId, lines);
    db.prepare("UPDATE transactions SET status = ?, reason = ? WHERE id = ?").run(success ? "done" : "failed", reason, txId);
  });
}

function post(db, txId, lines) {
  const sums = {};
  for (const { w, amount } of lines) sums[w.currency] = (sums[w.currency] || 0) + amount;
  if (Object.values(sums).some((n) => n !== 0)) throw new Error("Ledger lines do not add up to zero");
  for (const { w, amount } of lines) {
    db.prepare("INSERT INTO entries (tx_id, wallet_id, amount) VALUES (?, ?, ?)").run(txId, w.id, amount);
    db.prepare("UPDATE wallets SET balance = balance + ? WHERE id = ?").run(amount, w.id);
  }
}

// A transaction as one person should see it: the receiver of a payment is
// not shown the sender's fee or what currency it was paid from.
function view(db, tx, userId) {
  const incoming = tx.type === "send" && tx.user_id !== userId;
  const other = tx.type === "send" ? getUser(db, incoming ? tx.user_id : tx.to_user) : null;
  const base = {
    id: tx.id, ref: tx.ref, type: incoming ? "received" : tx.type, created: tx.created, note: tx.note, method: tx.method, status: tx.status,
    other: other && { name: incoming ? other.name : shortName(other.name), phone: other.phone },
    receive: tx.receive, receiveCurrency: tx.receive_currency,
  };
  return incoming ? base : { ...base, amount: tx.amount, currency: tx.currency, fee: tx.fee, total: tx.amount + tx.fee };
}

function history(db, userId, before) {
  return db.prepare(`SELECT * FROM transactions WHERE (user_id = ? OR to_user = ?) AND id < ? ORDER BY id DESC LIMIT 20`)
    .all(userId, userId, Number(before) || Number.MAX_SAFE_INTEGER).map((t) => view(db, t, userId));
}

// Recounts everything from the ledger lines and compares it with the balances.
function audit(db) {
  const wrongWallets = db.prepare(`SELECT COUNT(*) AS n FROM wallets w
    WHERE w.balance <> (SELECT COALESCE(SUM(amount), 0) FROM entries WHERE wallet_id = w.id)`).get().n;
  const wrongTotals = db.prepare("SELECT COUNT(*) AS n FROM (SELECT currency FROM wallets GROUP BY currency HAVING SUM(balance) <> 0)").get().n;
  return wrongWallets === 0 && wrongTotals === 0;
}

module.exports = { quote, pay, settle, getTx, view, history, audit, getRates, getUser, wallet, shortName };
