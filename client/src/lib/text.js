// Text helpers (same as server/src/utils/text.js): duplicate-name check and automatic English names.

/** Normalise an item name so near-identical spellings count as duplicates
 *  (hamza forms, taa marbuta, alef maqsura, Arabic digits, tashkeel, spacing, case). */
export const norm = (s) =>
  String(s || '')
    .normalize('NFKC')
    .replace(/[ً-ٰٟـ]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[×x]/gi, 'x')
    .replace(/[^\p{L}\p{N}x]+/gu, ' ')
    .trim()
    .toLowerCase();

/** Same normalisation with the spaces removed too, to compare names written with different spacing («لاب توب» = «لابتوب»). */
export const dupKey = (s) => norm(s).replace(/\s+/g, '');

/** Search match: also found when the spaces differ («لاب توب» finds «لابتوب» and the other way round). */
export const hasText = (hay, needle) => {
  const k = norm(needle);
  if (!k) return true;
  const h = norm(hay);
  return h.includes(k) || h.replace(/\s+/g, '').includes(k.replace(/\s+/g, ''));
};

// Arabic → English glossary. Type: 0 noun, 1 adjective, 3 number/unit, 4 trailing phrase.
// Multi-word entries come first. Add words here to improve automatic English names.
export const GLOSS = [
  ['شاشة عرض بروجكتور', 'Projector Screen', 0], ['شاشة عرض', 'Projection Screen', 0], ['عالي الإضاءة', 'High-Brightness', 1],
  ['ميكسر صوت', 'Audio Mixer', 0], ['كشاف إضاءة', 'Light', 0], ['ستاند مايك', 'Mic Stand', 0], ['مشترك كهرباء', 'Extension Cord', 0],
  ['لاب توب', 'Laptop', 0], ['داتا شو', 'Data Show', 0], ['عروسة قفاز', 'Hand Puppet', 0], ['بابا نويل', 'Santa Claus', 0],
  ['كائن فضائي', 'Alien', 0], ['إكليل شوك', 'Crown of Thorns', 0], ['اواني المذبح', 'Altar Vessels', 0], ['دقن صناعية', 'Fake Beard', 0],
  ['سماعة رأس', 'Headphones', 0], ['تليفون أرضي', 'Landline Phone', 0],
  ['سماعات', 'Speakers', 0], ['سماعة', 'Speaker', 0], ['ميكروفون', 'Microphone', 0], ['مايكات', 'Mics', 0], ['مايك', 'Mic', 0],
  ['بروجكتور', 'Projector', 0], ['شاشة', 'Screen', 0], ['ستاند', 'Stand', 0], ['كابلات', 'Cables', 0], ['كابل', 'Cable', 0],
  ['كشافات', 'Lights', 0], ['كشاف', 'Light', 0], ['إضاءة', 'Lighting', 0], ['ميكسر', 'Mixer', 0], ['صوت', 'Audio', 0],
  ['قنوات', 'Channels', 3], ['قناة', 'Channel', 3], ['مخارج', 'Outlets', 3], ['متر', 'm', 3],
  ['سبورة', 'Whiteboard', 0], ['لوحة', 'Board', 0], ['طابعة', 'Printer', 0], ['كاميرا', 'Camera', 0], ['ترايبود', 'Tripod', 0],
  ['ريموت', 'Remote', 0], ['بطارية', 'Battery', 0], ['شنطة', 'Bag', 0], ['ستارة', 'Curtain', 0], ['خلفية', 'Backdrop', 0],
  ['بانر', 'Banner', 0], ['ماسكات', 'Masks', 0], ['ماسك', 'Mask', 0], ['عباية', 'Abaya', 0], ['جلابية', 'Galabeya', 0],
  ['صديري', 'Vest', 0], ['جاكيت', 'Jacket', 0], ['بالطو', 'Coat', 0], ['روب', 'Robe', 0], ['بدلة', 'Suit', 0], ['زي', 'Costume', 0],
  ['ترابيزة', 'Table', 0], ['كرسي', 'Chair', 0], ['لمبة', 'Bulb', 0], ['زينة', 'Decorations', 0], ['عرض', 'Display', 0],
  ['تاج', 'Crown', 0], ['طاقية', 'Cap', 0], ['قبعة', 'Hat', 0], ['عمامة', 'Turban', 0], ['طربوش', 'Tarboosh', 0], ['باروكة', 'Wig', 0],
  ['دقن', 'Beard', 0], ['صليب', 'Cross', 0], ['سيف', 'Sword', 0], ['سيفين', 'Two Swords', 0], ['جراب', 'Sheath', 0], ['مسدس', 'Pistol', 0],
  ['رشاش', 'Machine Gun', 0], ['سكينة', 'Knife', 0], ['كأس', 'Cup', 0], ['مجسم', 'Model', 0], ['صندوق', 'Box', 0], ['كتاب', 'Book', 0],
  ['لفافة', 'Scroll', 0], ['مرآية', 'Mirror', 0], ['ميزان', 'Scale', 0], ['جرس', 'Bell', 0], ['ختم', 'Stamp', 0], ['تليفون', 'Phone', 0],
  ['أباجورة', 'Lamp', 0], ['فانوس', 'Lantern', 0], ['نضارة', 'Glasses', 0], ['صندل', 'Sandal', 0], ['مشط', 'Comb', 0], ['مطرقة', 'Hammer', 0],
  ['ثعبان', 'Snake', 0], ['فرخة', 'Chicken', 0], ['فلوس', 'Money', 0], ['أسد', 'Lion', 0], ['أسدين', 'Two Lions', 0], ['ديب', 'Wolf', 0],
  ['ديك', 'Rooster', 0], ['باندا', 'Panda', 0], ['بقرة', 'Cow', 0], ['حمار', 'Donkey', 0], ['خروف', 'Sheep', 0], ['زرافة', 'Giraffe', 0],
  ['سنجاب', 'Squirrel', 0], ['فيل', 'Elephant', 0], ['قرد', 'Monkey', 0], ['نمر', 'Tiger', 0], ['كلب', 'Dog', 0], ['جدي', 'Goat', 0],
  ['سمكة', 'Fish', 0], ['سمكتين', 'Two Fish', 0], ['حوت', 'Whale', 0], ['هدهد', 'Hoopoe', 0], ['طائر', 'Bird', 0], ['فراولة', 'Strawberry', 0],
  ['ليمونة', 'Lemon', 0], ['بتنجانة', 'Eggplant', 0], ['فلفل', 'Pepper', 0], ['خيارة', 'Cucumber', 0], ['ملاك', 'Angel', 0], ['مهرج', 'Clown', 0],
  ['راهب', 'Monk', 0], ['جندي', 'Soldier', 0], ['ظابط', 'Officer', 0], ['بنت', 'Girl', 0], ['ولد', 'Boy', 0], ['راجل', 'Man', 0], ['ست', 'Woman', 0],
  ['أبونا', 'Priest', 0], ['جمجمة', 'Skull', 0], ['قرون', 'Horns', 0], ['أجنحة', 'Wings', 0], ['قيثارة', 'Harp', 0], ['خيمة', 'Tent', 0],
  ['أرغفة', 'Loaves', 0], ['سلاسل', 'Chains', 0], ['كلبشات', 'Handcuffs', 0], ['مسامير', 'Nails', 0], ['منشة', 'Fly Whisk', 0], ['بيبيون', 'Bow Tie', 0],
  ['أكورديون', 'Accordion', 0], ['ساكسفون', 'Saxophone', 0], ['كونترباص', 'Double Bass', 0], ['كلاكيت', 'Clapperboard', 0], ['شورية', 'Censer', 0],
  ['لاسلكي', 'Wireless', 1], ['سلكي', 'Wired', 1], ['مزدوج', 'Dual', 1], ['كبيرة', 'Large', 1], ['كبير', 'Large', 1], ['صغيرة', 'Small', 1],
  ['صغير', 'Small', 1], ['طويل', 'Long', 1], ['طويلة', 'Long', 1], ['قصير', 'Short', 1], ['قصيرة', 'Short', 1], ['مسرحي', 'Stage', 1],
  ['أرضي', 'Floor', 1], ['معدن', 'Metal', 1], ['عالي', 'High', 1], ['أبيض', 'White', 1], ['بيضا', 'White', 1], ['بيضاء', 'White', 1],
  ['أسود', 'Black', 1], ['سودا', 'Black', 1], ['سوداء', 'Black', 1], ['أحمر', 'Red', 1], ['حمرا', 'Red', 1], ['أزرق', 'Blue', 1], ['زرقا', 'Blue', 1],
  ['أخضر', 'Green', 1], ['خضرا', 'Green', 1], ['أصفر', 'Yellow', 1], ['صفرا', 'Yellow', 1], ['بني', 'Brown', 1], ['رمادي', 'Grey', 1],
  ['ذهبي', 'Golden', 1], ['فضي', 'Silver', 1], ['لبني', 'Light Blue', 1], ['بنفسجي', 'Purple', 1], ['بيج', 'Beige', 1], ['كحلي', 'Navy', 1],
  ['برتقالي', 'Orange', 1], ['وردي', 'Pink', 1], ['ملون', 'Coloured', 1], ['محمول', 'Portable', 1], ['جديد', 'New', 1], ['خشب', 'Wooden', 1],
  ['جلد', 'Leather', 1], ['قماش', 'Fabric', 1], ['فوم', 'Foam', 1], ['ورق', 'Paper', 1], ['مطاط', 'Rubber', 1], ['صدف', 'Mother-of-Pearl', 1],
  ['ديكور', 'Decor', 1], ['لعبة', 'Toy', 1], ['قديم', 'Old', 1], ['مقلمة', 'Striped', 1], ['مطرز', 'Embroidered', 1], ['مطرزة', 'Embroidered', 1],
  ['لامع', 'Shiny', 1], ['عجوز', 'Old', 1], ['عجوزة', 'Old', 1], ['فضائي', 'Space', 1], ['مفرغ', 'Openwork', 1], ['مزخرف', 'Decorated', 1],
];

/** Free, offline Arabic → English item name (approximate; editable by the admin). */
export const toEn = (ar) => {
  let t = ' ' + String(ar || '').replace(/[×]/g, 'x').replace(/\s+/g, ' ') + ' ';
  const g = [[], [], [], [], []];
  GLOSS.forEach((x, k) => { if (x[0].includes(' ')) t = t.split(' ' + x[0] + ' ').join(' @' + k + ' '); });
  let prevLatin = false;
  t.trim().split(' ').forEach((w) => {
    if (!w) return;
    let e = null;
    const m = /^@(\d+)$/.exec(w);
    if (m) e = GLOSS[+m[1]];
    else if (/[؀-ۿ]/.test(w)) {
      const k = norm(w), k2 = norm(w.replace(/^(ال|لل|ب|و)/, ''));
      e = GLOSS.find((x) => norm(x[0]) === k) || GLOSS.find((x) => norm(x[0]) === k2);
      if (!e) { prevLatin = false; return; }
    }
    if (e) { g[e[2] === 0 ? 2 : e[2] === 1 ? 1 : e[2]].push(e[1]); prevLatin = false; return; }
    if (/^[\d.,x-]+$/i.test(w) && !prevLatin) { g[3].push(w); return; }
    if (w === '-' || w === '–') return;
    g[0].push(w); prevLatin = true;
  });
  const r = [...g[0], ...g[1], ...g[2], ...g[3], ...g[4]].join(' ').replace(/\s+/g, ' ').trim();
  return r || String(ar || '').trim();
};


export const TITLES = [['أنكل', 'Uncle'], ['ميس', 'Miss']];

/** Bookable times: 07:00 → 23:30 in 30-minute steps (minutes after midnight). */
export const TIME_MIN = 7 * 60, TIME_MAX = 23 * 60 + 30, TIME_STEP = 30;

/** Requests can be made up to 90 days ahead (same rule the server enforces). */
export const MAX_DAYS_AHEAD = 90;
