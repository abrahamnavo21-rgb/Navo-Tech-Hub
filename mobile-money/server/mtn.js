// Connection to MTN MoMo's free TEST area (the "sandbox"). No real money.
// It only ever talks to the test address: there is no switch for the live one.
const crypto = require("node:crypto");
const { CURRENCIES } = require("./world");
const { sha } = require("./auth");

const SANDBOX = "https://sandbox.momodeveloper.mtn.com";
const PRODUCTS = {
  deposit: { name: "collection", action: "requesttopay", person: "payer" },
  withdraw: { name: "disbursement", action: "transfer", person: "payee" },
};

// keys: { deposit, withdraw }, one subscription key for each MTN product.
function createMtn(db, { keys, url = SANDBOX }) {
  const tokens = {};

  async function call(product, path, { method = "GET", headers = {}, body } = {}) {
    const res = await fetch(url + path, {
      method, signal: AbortSignal.timeout(20000),
      headers: { "Ocp-Apim-Subscription-Key": keys[product], ...(body ? { "Content-Type": "application/json" } : {}), ...headers },
      body: body && JSON.stringify(body),
    });
    const text = await res.text();
    let data = {};
    try { data = JSON.parse(text); } catch { /* MTN often answers with nothing */ }
    return { status: res.status, data };
  }
  const must = (res, status, step) => {
    if (res.status !== status) throw new Error(`MTN ${step} answered ${res.status}`);
    return res.data;
  };

  // In the test area we create our own user and password once, and keep them.
  async function login(product) {
    const setting = `mtn:${product}:${sha(keys[product]).slice(0, 16)}`;
    const saved = db.prepare("SELECT value FROM settings WHERE name = ?").get(setting);
    if (saved) return saved.value;
    const user = crypto.randomUUID();
    must(await call(product, "/v1_0/apiuser", { method: "POST", headers: { "X-Reference-Id": user }, body: { providerCallbackHost: "example.com" } }), 201, "create user");
    const { apiKey } = must(await call(product, `/v1_0/apiuser/${user}/apikey`, { method: "POST" }), 201, "create password");
    const value = Buffer.from(`${user}:${apiKey}`).toString("base64");
    db.prepare("INSERT OR REPLACE INTO settings VALUES (?, ?)").run(setting, value);
    return value;
  }

  // One token per product, shared by requests that arrive together.
  function token(product) {
    const t = tokens[product];
    if (t && t.until > Date.now()) return t.value;
    const fresh = { until: Date.now() + 30000 };
    fresh.value = (async () => {
      const data = must(await call(product, `/${PRODUCTS[product].name}/token/`, { method: "POST", headers: { Authorization: `Basic ${await login(product)}` } }), 200, "sign in");
      fresh.until = Date.now() + (Number(data.expires_in) - 60) * 1000;
      return data.access_token;
    })();
    fresh.value.catch(() => { if (tokens[product] === fresh) delete tokens[product]; });
    tokens[product] = fresh;
    return fresh.value;
  }
  const signed = async (product, extra) => ({ Authorization: `Bearer ${await token(product)}`, "X-Target-Environment": "sandbox", ...extra });

  const amountText = (tx) => {
    const digits = CURRENCIES[tx.currency];
    const minor = tx.type === "deposit" ? tx.amount + tx.fee : tx.receive;
    return (minor / 10 ** digits).toFixed(digits).replace(/\.0+$/, "");
  };

  return {
    supports: (type, method) => method === "mobile" && Boolean(keys[type]),

    // Asks MTN to move the money. The same reference is used on every try, so
    // MTN refuses a repeat instead of paying twice.
    // Returns "sent", "refused" (certainly nothing moved) or "unsure".
    async start(tx, phone) {
      const { name, action, person } = PRODUCTS[tx.type];
      let headers;
      try { headers = await signed(tx.type, { "X-Reference-Id": tx.provider_ref }); }
      catch (e) { console.error(e.message); return "unsure"; }
      try {
        const { status, data } = await call(tx.type, `/${name}/v1_0/${action}`, { method: "POST", headers, body: {
          // MTN's test area accepts only EUR, so the same number is sent as EUR.
          amount: amountText(tx), currency: "EUR", externalId: tx.ref,
          [person]: { partyIdType: "MSISDN", partyId: phone.slice(1) },
          payerMessage: `Navo Pay ${tx.ref}`, payeeNote: `Navo Pay ${tx.ref}`,
        } });
        if (status === 202 || status === 409) return "sent";
        console.error(`MTN ${action} answered ${status} ${data.code || ""}`);
        return status === 400 ? "refused" : "unsure";
      } catch (e) { console.error(`MTN ${action}: ${e.message}`); return "unsure"; }
    },

    // Returns { state: "done" | "failed" | "waiting" | "unknown", reason }.
    // "unknown" means MTN has never heard of this payment.
    async check(tx) {
      const { name, action } = PRODUCTS[tx.type];
      const { status, data } = await call(tx.type, `/${name}/v1_0/${action}/${tx.provider_ref}`, { headers: await signed(tx.type) });
      if (status === 404) return { state: "unknown" };
      if (status !== 200) throw new Error(`MTN status check answered ${status}`);
      if (data.status === "SUCCESSFUL") {
        if (Number(data.amount) !== Number(amountText(tx))) throw new Error(`MTN amount does not match for ${tx.ref}: check it by hand`);
        return { state: "done" };
      }
      if (["FAILED", "REJECTED", "TIMEOUT"].includes(data.status)) return { state: "failed", reason: String(data.reason?.code || data.reason || data.status).slice(0, 80) };
      return { state: "waiting" };
    },
  };
}

module.exports = { createMtn, SANDBOX };
