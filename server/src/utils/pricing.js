/**
 * Item prices are per hour, with a daily cap of 2 hours:
 * - up to one day: price × hours (partial hours count as a full hour), never more than 2 hours
 *   (projector 45/hour: 1 h = 45, 2 h = 90, 5 h = 90)
 * - more than one day: every day costs 2 hours (projector for 3 days = 45 × 2 × 3 = 270)
 * The client shows the same estimate (client/src/lib/price.js).
 */
const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const DAILY_CAP_HOURS = 2;

function billableHours(start, end) {
  const durationMs = Math.max(0, end - start);
  if (durationMs === 0) return 0;
  const numDays = Math.ceil(durationMs / DAY_MS);
  if (numDays > 1) return DAILY_CAP_HOURS * numDays;
  return Math.min(Math.ceil(durationMs / HOUR_MS), DAILY_CAP_HOURS);
}

function calculateTotalPrice(items, priceMap, start, end) {
  const hours = billableHours(start, end);
  let totalPrice = 0;
  for (const item of items) {
    const unitPrice = priceMap[item.item_id] ?? 0;
    totalPrice += unitPrice * hours * item.quantity_requested;
  }
  return Math.round(totalPrice * 100) / 100;
}

module.exports = { calculateTotalPrice, billableHours, DAILY_CAP_HOURS };
