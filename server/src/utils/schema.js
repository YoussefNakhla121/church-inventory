/**
 * Which optional columns from sql/2026-12-v2-interface.sql exist in the database.
 * The site works without them (those features are simply switched off) and picks them up
 * by itself within a minute of the SQL file being run.
 */
const supabase = require('../config/supabase');

const COLUMNS = {
  title: ['users', 'title'],
  coord: ['users', 'is_coordinator'],
  nameEn: ['items', 'name_en'],
  morePhotos: ['items', 'more_photos'],
  paid: ['requests', 'paid'],
  userActive: ['users', 'is_active'],
  payments: ['ministry_payments', 'id'],
  unitPrice: ['request_items', 'unit_price'],
  userGroups: ['users', 'gradegroups'],
  lessons: ['item_lessons', 'id'],
  orderLessons: ['request_items', 'lesson_ids'],
  coordGroups: ['users', 'coordinator_groups'],
  contactHidden: ['users', 'contact_hidden'],
  toolRequests: ['tool_requests', 'id'],
  ideas: ['request_items', 'ideas'],
  contactTitle: ['users', 'contact_title'],
  charges: ['ministry_charges', 'id'],
};
const FULL = Object.fromEntries(Object.keys(COLUMNS).map((k) => [k, true]));

let cache = null;
let checkedAt = 0;
const RECHECK_MS = 60 * 1000;

const hasColumn = async (table, column) => {
  try {
    const { error } = await supabase.from(table).select(column).limit(1);
    return !error;
  } catch {
    return false;
  }
};

async function schema() {
  // Unit tests mock the database query by query; they run against the full schema.
  if (process.env.VITEST && !process.env.SCHEMA_PROBE) return { ...FULL, ready: true };
  if (cache && (cache.ready || Date.now() - checkedAt < RECHECK_MS)) return cache;
  const keys = Object.keys(COLUMNS);
  const found = await Promise.all(keys.map((k) => hasColumn(...COLUMNS[k])));
  cache = Object.fromEntries(keys.map((k, i) => [k, found[i]]));
  cache.ready = found.every(Boolean);
  checkedAt = Date.now();
  if (!cache.ready) console.warn('v2 columns missing — run server/sql/2026-12-v2-interface.sql in Supabase:', keys.filter((_, i) => !found[i]).join(', '));
  return cache;
}

const MIGRATION_MESSAGE = 'Run server/sql/2026-12-v2-interface.sql in Supabase to turn this on';

module.exports = { schema, MIGRATION_MESSAGE };
