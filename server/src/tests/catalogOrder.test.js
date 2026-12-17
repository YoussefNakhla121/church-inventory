import { describe, expect, it } from 'vitest';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const { sortCatalog } = require('../utils/catalogOrder');

const it_ = (name, category, price) => ({ name, category, price });

describe('catalogue order', () => {
  // Devices first, then masks, then the free categories; the dearest item first inside each category.
  it('keeps categories together, dearest category and item first', () => {
    const rows = [
      it_('ماسك أسد', 'ماسكات', 50),
      it_('خلفية', 'خلفيات', 0),
      it_('بروجكتور', 'أجهزة', 85),
      it_('ماسك قماش', 'ماسكات', 10),
      it_('سماعة', 'أجهزة', 150),
      it_('ماسك فيل', 'ماسكات', 50),
      it_('بدون فئة', null, 500),
      it_('خلفية 2', 'خلفيات', 0),
    ];
    expect(sortCatalog(rows).map((r) => r.name)).toEqual([
      'سماعة', 'بروجكتور', 'ماسك أسد', 'ماسك فيل', 'ماسك قماش', 'خلفية', 'خلفية 2', 'بدون فئة',
    ]);
  });

  it('does not change the list it is given', () => {
    const rows = [it_('b', 'x', 1), it_('a', 'x', 2)];
    sortCatalog(rows);
    expect(rows[0].name).toBe('b');
  });
});
