// Turns the text read off a card into a card number and expiry date.
// No camera or page code here, so the tests can run it on its own.
(function (root) {
  "use strict";

  // [name, how the number starts, allowed lengths]. Order matters: narrow ranges first.
  const BRANDS = [
    ["Verve", /^(506(099|1[0-8]\d|19[0-8])|5078(6[5-9]|[7-9]\d)|5079([0-5]\d|6[0-4])|6500(0[2-9]|1\d|2[0-7]))/, [16, 18, 19]],
    ["Visa", /^4/, [13, 16, 19]],
    ["Mastercard", /^(5[1-5]|222[1-9]|22[3-9]|2[3-6]|27[01]|2720)/, [16]],
    ["American Express", /^3[47]/, [15]],
    ["Discover", /^(6011|65|64[4-9])/, [16, 17, 18, 19]],
    ["Diners Club", /^(30[0-5]|36|38)/, [14]],
    ["JCB", /^35(2[89]|[3-8]\d)/, [16, 17, 18, 19]],
    ["UnionPay", /^62/, [16, 17, 18, 19]],
    ["Maestro", /^(50|5[6-9]|6)/, [12, 13, 14, 15, 16, 17, 18, 19]],
  ];

  // The check digit sum (Luhn) that real card numbers pass.
  function luhn(number) {
    let sum = 0;
    for (let i = 0; i < number.length; i++) {
      let d = Number(number[number.length - 1 - i]);
      if (i % 2) d = d > 4 ? d * 2 - 9 : d * 2;
      sum += d;
    }
    return number.length > 0 && sum % 10 === 0;
  }

  function brand(number) {
    const found = BRANDS.find(([, start, sizes]) => start.test(number) && sizes.includes(number.length));
    return found ? found[0] : "";
  }

  const valid = (number) => /^\d{12,19}$/.test(number) && luhn(number) && brand(number) !== "";

  function format(number) {
    if (brand(number) === "American Express") return number.replace(/^(\d{4})(\d{6})(\d+)$/, "$1 $2 $3");
    return number.replace(/(\d{4})(?=\d)/g, "$1 ");
  }

  const mask = (number) => format(number).replace(/\d(?=(?: ?\d){4})/g, "•");

  // Looks along each line for groups of digits that together make a real number.
  function findNumber(text) {
    for (const line of text.split("\n")) {
      const groups = line.match(/\d+/g) || [];
      for (let size = groups.length; size > 0; size--) {
        for (let at = 0; at + size <= groups.length; at++) {
          const number = groups.slice(at, at + size).join("");
          if (valid(number)) return number;
        }
      }
    }
    return "";
  }

  // Cards may show "valid from" and "valid thru": the later date is the expiry.
  function findExpiry(text) {
    const dates = [...text.matchAll(/(?<!\d)(0[1-9]|1[0-2]) ?\/ ?(20\d\d|\d\d)(?!\d)/g)]
      .map((m) => ({ month: m[1], year: m[2].slice(-2) }))
      .sort((a, b) => (b.year + b.month).localeCompare(a.year + a.month));
    return dates.length ? dates[0].month + "/" + dates[0].year : "";
  }

  // A card works until the end of the month printed on it.
  function expired(expiry, now = new Date()) {
    const m = /^(0[1-9]|1[0-2])\/(\d\d)$/.exec(expiry);
    return !!m && new Date(2000 + Number(m[2]), Number(m[1]), 1) <= now;
  }

  root.Card = { luhn, brand, valid, format, mask, findNumber, findExpiry, expired };
})(typeof window === "undefined" ? globalThis : window);
