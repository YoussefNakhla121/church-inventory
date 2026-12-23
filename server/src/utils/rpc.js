/**
 * Helpers for calling the atomic v2 Postgres RPCs (sql/2026-12-p0-atomic-rpcs.sql)
 * with graceful fallback to the legacy paths if the SQL file has not been run yet.
 */
const useAtomicRpcs = () => !process.env.VITEST || process.env.ATOMIC_RPCS === '1';

const isMissingRpc = (error) => {
  if (!error) return false;
  if (error.code === 'PGRST202' || error.code === '42883') return true;
  return /could not find the function|does not exist/i.test(String(error.message || ''));
};

module.exports = { useAtomicRpcs, isMissingRpc };
