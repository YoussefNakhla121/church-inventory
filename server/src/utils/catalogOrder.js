/**
 * Catalogue order: every category stays together; the category holding the dearest item comes first
 * (devices before masks before backdrops…), and inside a category the dearest item comes first.
 * Categories with equal prices are ordered by name; items without a category go last.
 */
const byAr = (a, b) => String(a || '').localeCompare(String(b || ''), 'ar');

function sortCatalog(rows) {
  const top = new Map();
  for (const r of rows) {
    const k = r.category || '';
    top.set(k, Math.max(top.get(k) ?? 0, Number(r.price || 0)));
  }
  const cats = [...top.keys()].sort((a, b) => (!a) - (!b) || top.get(b) - top.get(a) || byAr(a, b));
  const pos = new Map(cats.map((c, i) => [c, i]));
  return [...rows].sort((a, b) =>
    pos.get(a.category || '') - pos.get(b.category || '')
    || Number(b.price || 0) - Number(a.price || 0)
    || byAr(a.name, b.name));
}

module.exports = { sortCatalog };
