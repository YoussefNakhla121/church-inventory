/**
 * After every booking the item stays locked for RETURN_BUFFER_MIN minutes, so it can come back
 * and be checked before the next pick-up (a 07:00–08:00 booking keeps the item until 08:30).
 * The same rule is enforced inside the database functions (sql/2026-12-return-buffer.sql).
 */
const RETURN_BUFFER_MIN = 30;
const BUFFER_MS = RETURN_BUFFER_MIN * 60 * 1000;

/**
 * Bounds for "which bookings collide with [start, end)": a booking collides when
 * booking.start_time < end + buffer AND booking.end_time > start - buffer.
 */
const collisionBounds = (start, end) => ({
  startBefore: new Date(new Date(end).getTime() + BUFFER_MS).toISOString(),
  endAfter: new Date(new Date(start).getTime() - BUFFER_MS).toISOString(),
});

module.exports = { RETURN_BUFFER_MIN, collisionBounds };
