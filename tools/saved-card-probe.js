// מריץ את savedCard האמיתי מ-index.html בדפדפן ברוחב טלפון, ומצלם את שלושת
// המצבים: עם זמן, בלי שעה, בלי תאריך. מוודא גם מה הכרטיס *אומר*, לא רק שהוא נוצר.
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const HTML = fs.readFileSync(path.join(__dirname, '..', 'tasks-app', 'index.html'), 'utf8');
const i = HTML.indexOf('function savedCard(task, id, listId){');
if (i < 0) throw new Error('savedCard לא נמצאה');
const code = HTML.slice(i, HTML.indexOf('\n}\n', i) + 3);

const CASES = [
  { name: 'עם תאריך ושעה', task: { name: 'לקנות ביצים', date: '2026-12-20', time: '10:00', cat: 'בית' }, want: ['✓ נרשם', 'מחר · 10:00', 'בית'], not: ['בלי תזכורת'] },
  { name: 'בלי שעה', task: { name: 'לשלם ארנונה', date: '2026-12-25', time: '' }, want: ['בלי תזכורת', 'אין שעה'], not: [] },
  { name: 'בלי תאריך בכלל', task: { name: 'להחליף נורה', date: '', time: '' }, want: ['בלי תזכורת', 'אין תאריך'], not: [] },
  { name: 'דחוף', task: { name: 'להתקשר לספק', date: '2026-12-19', time: '18:00', pri: 'high' }, want: ['היום · 18:00', 'דחוף'], not: ['בלי תזכורת'] },
];

(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 390, height: 844 } });
  p.on('pageerror', (e) => console.log('PAGE ERROR:', e.message));
  await p.setContent('<!doctype html><meta charset="utf-8"><body style="font-family:system-ui;background:#F4F3FB"></body>');

  const res = await p.evaluate(({ code, cases, now }) => {
    const Real = Date; const fixed = new Real(now).getTime();
    class F extends Real { constructor(...a) { super(...(a.length ? a : [fixed])); } static now() { return fixed; } }
    window.Date = F;
    window.tr = (s) => s;
    window.escA = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    window.allView = false; window.rowClick = () => { window.__fixed = true; };
    window.showToast = () => {};
    // eslint-disable-next-line no-eval
    eval(code + '\nwindow.__savedCard=savedCard;');
    const out = [];
    for (const c of cases) {
      document.getElementById('saved-card')?.remove();
      window.__savedCard(c.task, 'task_1', '');
      const el = document.getElementById('saved-card');
      out.push({ name: c.name, text: el ? el.innerText : null, want: c.want, not: c.not });
    }
    return out;
  }, { code, cases: CASES, now: '2026-12-19T19:00:00.000Z' });

  let bad = 0;
  for (const r of res) {
    const miss = r.want.filter((w) => !(r.text || '').includes(w));
    const extra = r.not.filter((w) => (r.text || '').includes(w));
    const ok = !miss.length && !extra.length;
    if (!ok) bad++;
    console.log((ok ? '✅' : '❌') + ' ' + r.name + '\n     ' + JSON.stringify(r.text)
      + (miss.length ? '\n     חסר: ' + miss.join(', ') : '')
      + (extra.length ? '\n     לא אמור להופיע: ' + extra.join(', ') : ''));
  }
  // צילום של המצב הבעייתי, לראות שהוא קריא ברוחב טלפון
  await p.evaluate(() => { document.getElementById('saved-card')?.remove(); window.__savedCard({ name: 'להחליף נורה במקלחת של הילדים', date: '', time: '' }, 't', ''); });
  await p.screenshot({ path: path.join(__dirname, '..', 'saved-card.png') });
  await b.close();
  console.log('\n' + (res.length - bad) + '/' + res.length + ' עוברים');
  if (bad) process.exit(1);
})();
