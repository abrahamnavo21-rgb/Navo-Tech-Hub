// Follows payments that are waiting for an outside network, until the network
// says yes or no. It carries on after a restart, because the waiting list is
// in the database. We always ask the network ourselves, so nobody can fake a
// "payment succeeded" message.
const ledger = require("./ledger");

const MINUTE = 60000;

function createWaiting(db, provider, { every = 5000 } = {}) {
  const nextCheck = new Map();
  let busy = false;

  async function start(tx) {
    const phone = ledger.getUser(db, tx.user_id).phone;
    if (await provider.start(tx, phone) === "refused") ledger.settle(db, tx.id, false, "REFUSED");
  }

  async function follow(tx) {
    const age = Date.now() - tx.created;
    nextCheck.set(tx.id, Date.now() + (age < 2 * MINUTE ? 0 : MINUTE));
    const { state, reason } = await provider.check(tx);
    if (state === "done") ledger.settle(db, tx.id, true);
    else if (state === "failed") ledger.settle(db, tx.id, false, reason);
    else if (state === "unknown") {
      // Our request never arrived. Send it again for 10 minutes, then stop.
      // Give up only well after the last try, so it cannot still be on its way.
      if (age < 10 * MINUTE) await start(tx);
      else if (age > 15 * MINUTE) ledger.settle(db, tx.id, false, "NOT_RECEIVED");
    }
  }

  async function run() {
    if (busy) return;
    busy = true;
    try {
      const all = db.prepare("SELECT * FROM transactions WHERE status = 'waiting' ORDER BY id").all();
      // Give a brand new payment a moment, so its first request is not sent twice.
      const due = all.filter((tx) => provider.supports(tx.type, tx.method) && Date.now() - tx.created >= Math.min(every, 5000) && (nextCheck.get(tx.id) || 0) <= Date.now());
      for (let i = 0; i < due.length; i += 5) {
        await Promise.all(due.slice(i, i + 5).map((tx) => follow(tx).catch((e) => console.error(`${tx.ref}: ${e.message}`))));
      }
      const open = new Set(all.map((tx) => tx.id));
      for (const id of nextCheck.keys()) if (!open.has(id)) nextCheck.delete(id);
    } catch (e) { if (db.isOpen) console.error(e); }
    finally { busy = false; }
  }

  const timer = setInterval(run, every);
  timer.unref();
  return { start, run, nextCheck, stop: () => clearInterval(timer) };
}

module.exports = { createWaiting };
