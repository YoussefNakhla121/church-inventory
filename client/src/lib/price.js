/**
 * Same rule as server/src/utils/pricing.js (the server stores the real total):
 * one day or less → price × quantity; several days → price × 2 × days × quantity.
 */
export function estimatePrice(lines, start, end) {
  const numDays = Math.ceil((new Date(end) - new Date(start)) / (1000 * 60 * 60 * 24));
  const multi = numDays > 1;
  const total = lines.reduce((s, l) => s + Number(l.price || 0) * (multi ? 2 * numDays : 1) * l.qty, 0);
  return { total: Math.round(total * 100) / 100, numDays, multi };
}
