// ================================================================
// APP SETTINGS: the file to edit for fees, limits and countries.
// ================================================================
module.exports = {
  appName: "Navo Pay",

  // The app only has a test mode: all money in it is pretend money.
  // See "Before real money" in mobile-money/README.md.
  mode: "test",

  // Fees in hundredths of a percent (100 = 1%). Paid by the sender, on top.
  fees: { send: 100, sendAbroad: 150, withdraw: 100, convert: 50, deposit: 0 },

  // Limits in whole US dollars. Other currencies are converted to compare.
  limits: { perTransaction: 1000, perDay: 2500 },

  // Country codes that may not register, for example ["XX"]. Get legal
  // advice on sanctions and licences before launch, then fill this in.
  blockedCountries: [],

  // Countries where people use a second currency every day. New accounts
  // there start with both wallets. Liberia uses Liberian and US dollars.
  secondCurrency: { LR: "USD" },

  pin: { maxAttempts: 5, lockMinutes: 15 },
  session: { idleMinutes: 30, maxHours: 12 },
};
