/**
 * Same rule as server/src/utils/pricing.js (the server stores the real total).
 * Prices are per hour, never more than 2 hours a day:
 * up to one day → price × hours (a started hour counts), capped at 2 hours;
 * longer than a day → every day costs 2 hours.
 */
export const DAILY_CAP_HOURS = 2;

export function billableHours(start, end) {
  const ms = Math.max(0, new Date(end) - new Date(start));
  if (!ms) return { hours: 0, numDays: 0, multi: false };
  const numDays = Math.ceil(ms / (24 * 3600 * 1000));
  if (numDays > 1) return { hours: DAILY_CAP_HOURS * numDays, numDays, multi: true };
  return { hours: Math.min(Math.ceil(ms / 3600000), DAILY_CAP_HOURS), numDays: 1, multi: false, capped: Math.ceil(ms / 3600000) > DAILY_CAP_HOURS };
}

export function estimatePrice(lines, start, end) {
  const b = billableHours(start, end);
  const total = lines.reduce((s, l) => s + Number(l.price || 0) * b.hours * l.qty, 0);
  return { total: Math.round(total * 100) / 100, ...b };
}
