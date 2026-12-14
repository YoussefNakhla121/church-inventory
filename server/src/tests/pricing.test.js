import { describe, it, expect } from 'vitest';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const { calculateTotalPrice, billableHours } = require('../utils/pricing');

const at = (t) => new Date(`2024-01-01T${t}:00Z`);
const price = (qty, start, end, prices = { projector: 45 }) =>
  calculateTotalPrice([{ item_id: 'projector', quantity_requested: qty }], prices, start, end);

// Prices are per hour with a daily cap of 2 hours; several days cost 2 hours per day.
describe('calculateTotalPrice (hourly, capped at 2 hours a day)', () => {
  it('charges one hour for a one-hour booking', () => {
    expect(price(1, at('07:00'), at('08:00'))).toBe(45);
  });

  it('charges two hours for a two-hour booking', () => {
    expect(price(1, at('07:00'), at('09:00'))).toBe(90);
  });

  it('counts a started hour as a full hour', () => {
    expect(price(1, at('07:00'), at('08:30'))).toBe(90);
    expect(price(1, at('07:00'), at('07:30'))).toBe(45);
  });

  it('never charges more than 2 hours within one day', () => {
    expect(price(1, at('07:00'), at('15:00'))).toBe(90);
    expect(price(1, new Date('2024-01-01T00:00:00Z'), new Date('2024-01-02T00:00:00Z'))).toBe(90);
  });

  it('charges 2 hours per day when the booking is longer than a day', () => {
    expect(price(1, new Date('2024-01-01T00:00:00Z'), new Date('2024-01-02T00:01:00Z'))).toBe(180);
    expect(price(1, new Date('2024-01-01T10:00:00Z'), new Date('2024-01-04T10:00:00Z'))).toBe(270);
  });

  it('multiplies by quantity and sums several items', () => {
    const total = calculateTotalPrice(
      [{ item_id: 'chair', quantity_requested: 2 }, { item_id: 'table', quantity_requested: 1 }],
      { chair: 10, table: 25 },
      at('10:00'), at('11:00'),
    );
    expect(total).toBe(45);
  });

  it('treats an item missing from the price map as price 0', () => {
    expect(calculateTotalPrice([{ item_id: 'unknown', quantity_requested: 4 }], {}, at('10:00'), at('18:00'))).toBe(0);
  });

  it('returns 0 for an empty items array', () => {
    expect(calculateTotalPrice([], {}, at('10:00'), at('18:00'))).toBe(0);
  });

  it('rounds the result to two decimal places', () => {
    expect(calculateTotalPrice(
      [{ item_id: 'one', quantity_requested: 1 }, { item_id: 'two', quantity_requested: 1 }],
      { one: 0.1, two: 0.2 }, at('10:00'), at('11:00'),
    )).toBe(0.3);
  });

  it('exposes the billable hours', () => {
    expect(billableHours(at('07:00'), at('07:01'))).toBe(1);
    expect(billableHours(at('07:00'), at('07:00'))).toBe(0);
  });
});
