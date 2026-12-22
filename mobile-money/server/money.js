// Money sums. Amounts are always whole numbers of the smallest unit
// (cents), never decimals, so nothing is lost to rounding errors.
const { CURRENCIES, asciiDigits } = require("./world");
const { AppError } = require("./errors");

// "12.50" -> 1250. Refuses anything unclear rather than guessing.
function parseAmount(input, currency) {
  const decimals = CURRENCIES[currency];
  if (decimals === undefined) throw new AppError(400, "bad_currency");
  let s = asciiDigits(String(input ?? "")).replace(/[\s\u00a0\u202f]/g, "");
  if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) s = s.replace(/,/g, "");
  else if (/^\d+,\d{1,2}$/.test(s)) s = s.replace(",", ".");
  const m = s.match(/^(\d{1,15})(?:\.(\d+))?$/);
  if (!m || (m[2] || "").length > decimals) throw new AppError(400, "bad_amount");
  const minor = Number(m[1] + (m[2] || "").padEnd(decimals, "0"));
  if (!Number.isSafeInteger(minor) || minor <= 0) throw new AppError(400, "bad_amount");
  return minor;
}

// rates: how many millionths of each currency one US dollar buys.
// Rounds down when paying out and up when collecting, so that converting
// back and forth can never create money.
function convert(amount, from, to, rates, roundUp = false) {
  if (from === to) return amount;
  const top = BigInt(amount) * BigInt(rates[to]) * 10n ** BigInt(CURRENCIES[to]);
  const bottom = BigInt(rates[from]) * 10n ** BigInt(CURRENCIES[from]);
  const result = Number((top + (roundUp ? bottom - 1n : 0n)) / bottom);
  if (!Number.isSafeInteger(result)) throw new AppError(400, "bad_amount");
  return result;
}

const fee = (amount, hundredthsOfPercent) =>
  Number((BigInt(amount) * BigInt(hundredthsOfPercent) + 9999n) / 10000n);

module.exports = { parseAmount, convert, fee };
