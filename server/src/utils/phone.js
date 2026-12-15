/**
 * Egyptian mobile numbers in one form: 01xxxxxxxxx.
 * "+20 10 1234 5678", "00201012345678", "201012345678", "1012345678" and Arabic digits all become "01012345678".
 */
const cleanPhone = (p) => {
  let s = String(p || '')
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[^\d+]/g, '');
  s = s.replace(/^(?:\+|00)?20(?=1\d{9}$)/, '0');
  if (/^1\d{9}$/.test(s)) s = '0' + s;
  return s.replace(/\+/g, '');
};

/** The last 10 digits, used to find a number however it was stored (with or without +20). */
const phoneTail = (p) => cleanPhone(p).slice(-10);

const isValidPhone = (p) => cleanPhone(p).length >= 8;

module.exports = { cleanPhone, phoneTail, isValidPhone };
