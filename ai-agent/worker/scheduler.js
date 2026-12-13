// =========================================================================
// SCHEDULER — works out which consultation times are free
// =========================================================================
// You don't need to edit this file: change your hours in booking.js.
//
// Every time slot has an ID: its start time in UTC, like "2026-12-15T09:00:00Z".
// Using one worldwide time format means a visitor in Tokyo and you in Monrovia
// always mean the same moment.

import { BOOKING } from "./booking.js";

// ---- Time zone helpers ----------------------------------------------------

// Is this a real time zone name, like "Asia/Tokyo"?
export function isValidTimeZone(timeZone) {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone });
    return true;
  } catch {
    return false;
  }
}

// How far a time zone is ahead of UTC (in milliseconds) at a given moment.
function zoneOffsetMs(instantMs, timeZone) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone, hourCycle: "h23",
    year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit",
  }).formatToParts(new Date(instantMs));
  const get = (type) => Number(parts.find((p) => p.type === type).value);
  const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
  return asUtc - Math.floor(instantMs / 1000) * 1000;
}

// Converts a local clock time in a time zone (e.g. 09:00 in Monrovia) to UTC.
function localTimeToUtc(year, month, day, hour, minute, timeZone) {
  const guess = Date.UTC(year, month - 1, day, hour, minute);
  const first = guess - zoneOffsetMs(guess, timeZone);
  return guess - zoneOffsetMs(first, timeZone); // second pass handles daylight saving
}

// The calendar date ("YYYY-MM-DD") of a moment, as seen in a time zone.
export function dateIn(instantMs, timeZone) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone, year: "numeric", month: "2-digit", day: "2-digit",
  }).format(new Date(instantMs));
}

// A friendly label for a slot, e.g. "Tue, Dec 15, 9:00 AM GMT".
export function formatSlot(slotId, timeZone) {
  return new Intl.DateTimeFormat("en-US", {
    timeZone, weekday: "short", month: "short", day: "numeric",
    hour: "numeric", minute: "2-digit", timeZoneName: "short",
  }).format(new Date(slotId));
}

const toSlotId = (ms) => new Date(ms).toISOString().replace(".000Z", "Z");

// ---- Free slots -------------------------------------------------------------

// Lists every free slot from `now` until `daysAhead` days later.
// `taken` is a Set of slot IDs that are already booked.
export function generateSlots({ now = Date.now(), settings = BOOKING, taken = new Set() } = {}) {
  const tz = settings.timezone;
  const [y, m, d] = dateIn(now, tz).split("-").map(Number);
  const earliest = now + settings.minNoticeHours * 3600 * 1000;
  const length = settings.meetingMinutes;
  const slots = [];

  for (let i = 0; i < settings.daysAhead; i++) {
    const day = new Date(Date.UTC(y, m - 1, d + i));
    const date = day.toISOString().slice(0, 10);
    if (settings.blockedDates.includes(date)) continue;

    for (const range of settings.weeklyHours[day.getUTCDay()] || []) {
      const [start, end] = range.split("-").map((t) => {
        const [h, min] = t.split(":").map(Number);
        return h * 60 + min;
      });
      for (let t = start; t + length <= end; t += length) {
        const utc = localTimeToUtc(
          day.getUTCFullYear(), day.getUTCMonth() + 1, day.getUTCDate(),
          Math.floor(t / 60), t % 60, tz
        );
        const id = toSlotId(utc);
        if (utc >= earliest && !taken.has(id)) slots.push(id);
      }
    }
  }
  return slots;
}

// ---- Bookings storage (Cloudflare KV) ----------------------------------------
// If the BOOKINGS storage is connected (see README), booked slots are saved
// there so nobody else can take them. Without it, bookings are requests that
// you confirm by email.

export async function takenSlots(env) {
  if (!env.BOOKINGS) return new Set();
  const taken = new Set();
  let cursor;
  do {
    const page = await env.BOOKINGS.list({ prefix: "slot:", cursor });
    page.keys.forEach((k) => taken.add(k.name.slice("slot:".length)));
    cursor = page.list_complete ? undefined : page.cursor;
  } while (cursor);
  return taken;
}

export async function reserveSlot(env, slotId, details) {
  if (!env.BOOKINGS) return false;
  // Forget the booking one day after the meeting, so storage stays small.
  const secondsLeft = Math.floor((Date.parse(slotId) - Date.now()) / 1000) + 86400;
  await env.BOOKINGS.put(`slot:${slotId}`, JSON.stringify(details), {
    expirationTtl: Math.max(secondsLeft, 60),
  });
  return true;
}
