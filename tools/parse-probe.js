// מריץ את מנוע הפירוש האמיתי מתוך index.html בדפדפן, עם שעון קבוע, ומדפיס
// מה כל משפט בדיקה נותן בפועל. זו הדרך היחידה לדעת מה עובד לפני שנוגעים בקוד.
// שימוש:  node tools/parse-probe.js            (כל המשפטים)
//         node tools/parse-probe.js --json     (פלט מכונה)
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const HTML = fs.readFileSync(path.join(__dirname, '..', 'tasks-app', 'index.html'), 'utf8');
// קבצי השפה האמיתיים, כדי ש-tr יחזיר "Дом" ולא את המפתח העברי
const DICT = {};
for (const l of ['en', 'ar', 'ru', 'fr', 'es']) {
  DICT[l] = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'tasks-app', 'lang', l + '.json'), 'utf8'));
}

// הבלוק של המפענח: מ-HEB_NUMS ועד parseDateTime (כולל), כפי שהוא בקובץ
function block() {
  const a = HTML.indexOf('const DAY_PART={');
  const bMark = 'function parseDateTime(text){';
  const b = HTML.indexOf(bMark);
  if (a < 0 || b < 0) throw new Error('לא נמצא הבלוק של המפענח');
  return HTML.slice(a, HTML.indexOf('\n', b + bMark.length) + 1);
}

// "עכשיו" קבוע לבדיקות: יום שבת 19.12.2026 בשעה 21:00 בישראל
const NOW = '2026-12-19T19:00:00.000Z';

const CASES = [
  // המשפט שהסרטון מבטיח
  { lang: 'he', text: 'היום בשש בערב', want: { date: '2026-12-19', time: '18:00' } },
  { lang: 'he', text: 'מחר בערב', want: { date: '2026-12-20', time: '19:00' } },
  { lang: 'he', text: 'בעוד שעה', want: { date: '2026-12-19', time: '22:00' } },
  { lang: 'he', text: 'בעוד 20 דקות', want: { date: '2026-12-19', time: '21:20' } },
  { lang: 'he', text: 'מחר בבוקר', want: { date: '2026-12-20', time: '08:00' } },
  { lang: 'he', text: 'לקנות ביצים מחר ב-10 לבית', want: { date: '2026-12-20', time: '10:00', cat: 'בית' } },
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
  { lang: 'fr', text: 'appeler le fournisseur demain soir', want: { date: '2026-12-20', time: '19:00' } },
  { lang: 'es', text: 'llamar al proveedor mañana por la tarde', want: { date: '2026-12-20', time: '16:00' } },
  { lang: 'es', text: 'llamar al proveedor mañana por la noche', want: { date: '2026-12-20', time: '19:00' } },
  { lang: 'fr', text: 'appeler le fournisseur demain matin', want: { date: '2026-12-20', time: '08:00' } },
  { lang: 'ru', text: 'позвонить через 20 минут', want: { date: '2026-12-19', time: '21:20' } },
];

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  page.on('pageerror', (e) => console.log('PAGE ERROR:', e.message));
  await page.setContent('<!doctype html><meta charset="utf-8"><div id="x"></div>');

  const out = await page.evaluate(({ code, cases, now, dict }) => {
    // שעון קבוע, אחרת הבדיקה משתנה כל יום
    const Real = Date;
    const fixed = new Real(now).getTime();
    class FakeDate extends Real {
      constructor(...a) { super(...(a.length ? a : [fixed])); }
      static now() { return fixed; }
    }
    window.Date = FakeDate;

    window.curLang = 'he';
    window.tr = (s) => ((dict[window.curLang] || {})[s] || s);
    const res = [];
    try {
      // eslint-disable-next-line no-eval
      eval(code + '\nwindow.__parseDateTime=parseDateTime; window.__intlCat=typeof intlCat==="function"?intlCat:null;'
        + 'window.__heb=parseHebrewDateTime; window.__intl=parseIntl; window.__LANGS=Object.keys(PARSE_LANG);');
    } catch (e) {
      return { fatal: String(e) };
    }
    const key = (d) => {
      if (!d) return null;
      const p = (n) => String(n).padStart(2, '0');
      return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
    };
    for (const c of cases) {
      window.curLang = c.lang;
      let r, cat = null, err = null;
      try {
        r = c.lang === 'he' ? window.__heb(c.text) : window.__intl(c.text, c.lang);
        if (window.__intlCat && c.lang !== 'he') {
          const cc = window.__intlCat(r.cleanText || c.text, c.lang, ['בית', 'עבודה', 'מכירות']) || {};
          cat = cc.cat || null; if (cc.name) r = Object.assign({}, r, { cleanText: cc.name });
        }
      } catch (e) { err = String(e); }
      res.push({
        lang: c.lang, text: c.text, err,
        date: r ? key(r.date) : null, time: r ? r.time : null,
        clean: r ? r.cleanText : null, cat,
        want: c.want,
      });
    }
    return { langs: window.__LANGS, res };
  }, { code: block(), cases: CASES, now: NOW, dict: DICT });

  await browser.close();

  if (out.fatal) { console.log('FATAL', out.fatal); process.exit(1); }
  if (process.argv.includes('--json')) { console.log(JSON.stringify(out, null, 1)); return; }

  console.log('שפות במפענח:', out.langs.join(', '), '\n');
  let bad = 0;
  for (const r of out.res) {
    const okD = r.date === r.want.date;
    const okT = r.time === r.want.time;
    const okC = !r.want.cat || r.cat === r.want.cat || r.lang === 'he';
    const ok = okD && okT && okC && !r.err;
    if (!ok) bad++;
    console.log(
      (ok ? '✅' : '❌') + ' [' + r.lang + '] ' + r.text
      + '\n     got  date=' + r.date + ' time=' + r.time + (r.want.cat ? ' cat=' + r.cat : '')
      + '  clean="' + (r.clean || '') + '"'
      + (ok ? '' : '\n     want date=' + r.want.date + ' time=' + r.want.time + (r.want.cat ? ' cat=' + r.want.cat : ''))
      + (r.err ? '\n     ERROR ' + r.err : '')
    );
  }
  console.log('\n' + (out.res.length - bad) + '/' + out.res.length + ' עוברים');
})();
