// =========================================================================
// NAVO TECH HUB — CONSULTATION BOOKING SETTINGS
// =========================================================================
// The agent only offers free consultation times inside these hours.
// Edit them to match when YOU are available, then run `npx wrangler deploy`.

export const BOOKING = {
  // Your time zone. Monrovia, Liberia. Find others at
  // https://en.wikipedia.org/wiki/List_of_tz_database_time_zones
  timezone: "Africa/Monrovia",

  // How long one free consultation lasts, in minutes.
  meetingMinutes: 30,

  // When you take meetings, in YOUR time zone.
  // Days: 0 = Sunday, 1 = Monday ... 6 = Saturday. Leave a day out to close it.
  weeklyHours: {
    1: ["09:00-12:00", "14:00-17:00"], // Monday
    2: ["09:00-12:00", "14:00-17:00"], // Tuesday
    3: ["09:00-12:00", "14:00-17:00"], // Wednesday
    4: ["09:00-12:00", "14:00-17:00"], // Thursday
    5: ["09:00-12:00"],                // Friday
  },

  // How far ahead people can book, in days.
  daysAhead: 14,

  // The earliest a meeting can be booked, in hours from now.
  minNoticeHours: 12,

  // Days you're NOT available (holidays, travel), as "YYYY-MM-DD".
  blockedDates: ["2026-12-25", "2027-01-01"],
};
