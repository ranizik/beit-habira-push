// מריץ את מנוע הפירוש האמיתי מתוך index.html, עם שעון קבוע, ומדפיס מה כל
// משפט בדיקה נותן בפועל. רץ ב-Node נטו (בלי דפדפן) כדי שגם ה-CI יריץ אותו.
// שימוש:  node tools/parse-probe.js  [--json]
// אזור זמן קבוע: בלי זה הבדיקה נותנת תוצאה אחרת על שרת ה-CI (UTC)
process.env.TZ = 'Asia/Jerusalem';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const APP = path.join(__dirname, '..', 'tasks-app');
const HTML = fs.readFileSync(path.join(APP, 'index.html'), 'utf8');
const DICT = {};
for (const l of ['en', 'ar', 'ru', 'fr', 'es']) {
  DICT[l] = JSON.parse(fs.readFileSync(path.join(APP, 'lang', l + '.json'), 'utf8'));
}

// הבלוק של המפענח: מ-DAY_PART ועד סוף parseDateTime, בדיוק כפי שהוא בקובץ
function block() {
  const a = HTML.indexOf('const DAY_PART={');
  const mark = 'function parseDateTime(text){';
  const b = HTML.indexOf(mark);
  if (a < 0 || b < 0) throw new Error('לא נמצא הבלוק של המפענח ב-index.html');
  return HTML.slice(a, HTML.indexOf('\n', b + mark.length) + 1);
}

// "עכשיו" קבוע: שבת 19.12.2026, 21:00 בישראל
const NOW = new Date('2026-12-19T19:00:00.000Z').getTime();

const CASES = [
  { lang: 'he', text: 'היום בשש בערב', want: { date: '2026-12-19', time: '18:00' } },
  { lang: 'he', text: 'מחר בערב', want: { date: '2026-12-20', time: '19:00' } },
  { lang: 'he', text: 'בעוד שעה', want: { date: '2026-12-19', time: '22:00' } },
  { lang: 'he', text: 'בעוד 20 דקות', want: { date: '2026-12-19', time: '21:20' } },
  { lang: 'he', text: 'מחר בבוקר', want: { date: '2026-12-20', time: '08:00' } },
  { lang: 'he', text: 'מחר בצהריים', want: { date: '2026-12-20', time: '12:00' } },
  { lang: 'he', text: 'לקנות ביצים מחר ב-10 לבית', want: { date: '2026-12-20', time: '10:00' } },
  // לא לשבור: ביטויים שעבדו קודם
  { lang: 'he', text: 'להתקשר לספק ביום חמישי בשלוש וחצי', want: { date: '2026-12-24', time: '15:30' } },
  { lang: 'he', text: 'לבדוק מלאי בעוד 3 ימים', want: { date: '2026-12-22', time: null } },
  { lang: 'he', text: 'לשלם חשבון ב-15 בינואר', want: { date: '2027-01-15', time: null } },
  // אותו משפט בכל שפה
  { lang: 'en', text: 'buy eggs tomorrow at 10 for home', want: { date: '2026-12-20', time: '10:00', cat: 'בית' } },
  { lang: 'ar', text: 'شراء البيض غدا الساعة 10 للبيت', want: { date: '2026-12-20', time: '10:00', cat: 'בית' } },
  { lang: 'ru', text: 'купить яйца завтра в 10 домой', want: { date: '2026-12-20', time: '10:00', cat: 'בית' } },
  { lang: 'fr', text: 'acheter des oeufs demain à 10h pour la maison', want: { date: '2026-12-20', time: '10:00', cat: 'בית' } },
  { lang: 'es', text: 'comprar huevos mañana a las 10 para casa', want: { date: '2026-12-20', time: '10:00', cat: 'בית' } },
  // זמנים מעורפלים בשאר השפות
  { lang: 'en', text: 'call the supplier tomorrow evening', want: { date: '2026-12-20', time: '19:00' } },
  { lang: 'en', text: 'call the supplier in an hour', want: { date: '2026-12-19', time: '22:00' } },
  { lang: 'ar', text: 'اتصل بالمورد غدا مساء', want: { date: '2026-12-20', time: '19:00' } },
  { lang: 'ru', text: 'позвонить поставщику завтра вечером', want: { date: '2026-12-20', time: '19:00' } },
  { lang: 'ru', text: 'позвонить через 20 минут', want: { date: '2026-12-19', time: '21:20' } },
  { lang: 'fr', text: 'appeler le fournisseur demain soir', want: { date: '2026-12-20', time: '19:00' } },
  { lang: 'fr', text: 'appeler le fournisseur demain matin', want: { date: '2026-12-20', time: '08:00' } },
  { lang: 'es', text: 'llamar al proveedor mañana por la tarde', want: { date: '2026-12-20', time: '16:00' } },
  { lang: 'es', text: 'llamar al proveedor mañana por la noche', want: { date: '2026-12-20', time: '19:00' } },
  // שעה שנאמרת בדיבור: "שתיים אפס שמונה" - ההכתבה מחזירה בדיוק את זה
  { lang: 'he', text: 'לקנות לסוזי מחר בשעה שתיים אפס שמונה', want: { date: '2026-12-20', time: '14:08', title: 'לקנות לסוזי' } },
  { lang: 'he', text: 'פגישה מחר בשעה שלוש אפס חמש', want: { date: '2026-12-20', time: '15:05', title: 'פגישה' } },
  { lang: 'he', text: 'פגישה מחר בשעה שלוש 05', want: { date: '2026-12-20', time: '15:05', title: 'פגישה' } },
];

function run() {
  const Real = Date;
  class FakeDate extends Real {
    constructor(...a) { super(...(a.length ? a : [NOW])); }
    static now() { return NOW; }
  }
  const ctx = { Date: FakeDate, HEB_CH: /[֐-׿]/, curLang: 'he', tr: (s) => s, console };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(block(), ctx, { filename: 'index.html:parser' });

  const key = (d) => {
    if (!d) return null;
    const p = (n) => String(n).padStart(2, '0');
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
  };
  const out = [];
  for (const c of CASES) {
    ctx.curLang = c.lang;
    ctx.tr = (s) => ((DICT[c.lang] || {})[s] || s);
    let r = null, cat = null, err = null, title = null;
    try {
      r = c.lang === 'he' ? ctx.parseHebrewDateTime(c.text) : ctx.parseIntl(c.text, c.lang);
      title = r.cleanText;
      if (c.lang !== 'he') {
        const cc = ctx.intlCat(r.cleanText || c.text, c.lang, ['בית', 'עבודה', 'מכירות']) || {};
        cat = cc.cat || null; if (cc.name) title = cc.name;
      }
    } catch (e) { err = String((e && e.stack) || e); }
    out.push({
      lang: c.lang, text: c.text, err, want: c.want,
      date: r ? key(r.date) : null, time: r ? r.time : null, title, cat,
    });
  }
  return out;
}

const res = run();
if (process.argv.includes('--json')) { console.log(JSON.stringify(res, null, 1)); process.exit(0); }
let bad = 0;
for (const r of res) {
  const ok = !r.err && r.date === r.want.date && r.time === r.want.time
    && (!r.want.cat || r.cat === r.want.cat);
  if (!ok) bad++;
  console.log((ok ? '✅' : '❌') + ' [' + r.lang + '] ' + r.text
    + '\n     got  date=' + r.date + ' time=' + r.time + (r.want.cat ? ' cat=' + r.cat : '') + '  title="' + (r.title || '') + '"'
    + (ok ? '' : '\n     want date=' + r.want.date + ' time=' + r.want.time + (r.want.cat ? ' cat=' + r.want.cat : ''))
    + (r.err ? '\n     ERROR ' + r.err : ''));
}
console.log('\n' + (res.length - bad) + '/' + res.length + ' עוברים');
if (bad) process.exit(1);
