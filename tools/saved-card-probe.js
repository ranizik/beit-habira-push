// מריץ את savedCard האמיתי מ-index.html ב-Node (בלי דפדפן), ובודק מה הכרטיס
// *אומר* בכל מצב - ובעיקר שמשימה בלי זמן מסומנת ולא נשמרת בשקט.
// אזור זמן קבוע: בלי זה הבדיקה נותנת תוצאה אחרת על שרת ה-CI (UTC)
process.env.TZ = 'Asia/Jerusalem';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const HTML = fs.readFileSync(path.join(__dirname, '..', 'tasks-app', 'index.html'), 'utf8');
const i = HTML.indexOf('function savedCard(task, id, listId){');
if (i < 0) throw new Error('savedCard לא נמצאה ב-index.html');
const code = HTML.slice(i, HTML.indexOf('\n}\n', i) + 3);

const NOW = new Date('2026-12-19T19:00:00.000Z').getTime();

const CASES = [
  { name: 'עם תאריך ושעה', task: { name: 'לקנות ביצים', date: '2026-12-20', time: '10:00', cat: 'בית' },
    want: ['✓ נרשם', 'מחר · 10:00', 'בית', 'תקן'], not: ['בלי תזכורת'], autoClose: true },
  { name: 'בלי שעה', task: { name: 'לשלם ארנונה', date: '2026-12-25', time: '' },
    want: ['בלי תזכורת', 'אין שעה - לא תישלח התראה', '25.12', 'הוסף זמן'], not: [], autoClose: false },
  { name: 'בלי תאריך בכלל', task: { name: 'להחליף נורה', date: '', time: '' },
    want: ['בלי תזכורת', 'אין תאריך - לא תישלח התראה', 'הוסף זמן'], not: [], autoClose: false },
  { name: 'דחוף היום', task: { name: 'להתקשר לספק', date: '2026-12-19', time: '18:00', pri: 'high' },
    want: ['היום · 18:00', 'דחוף'], not: ['בלי תזכורת'], autoClose: true },
  { name: 'שם עם תו HTML', task: { name: 'לקנות <b>חלב</b>', date: '2026-12-20', time: '09:00' },
    want: ['&lt;b&gt;'], not: ['<b>חלב</b>'], autoClose: true },
];

function makeDoc() {
  const nodes = {};
  const mk = () => {
    const el = { id: '', innerHTML: '', style: { cssText: '' }, onclick: null };
    el.remove = () => { if (el.id) delete nodes[el.id]; };
    return el;
  };
  return {
    nodes,
    createElement: mk,
    // הכפתורים קיימים רק בתוך ה-HTML של הכרטיס, אז מחזירים להם בובה
    getElementById: (id) => {
      if (nodes[id]) return nodes[id];
      const card = nodes['saved-card'];
      if (card && new RegExp('id="' + id + '"').test(card.innerHTML)) return { id, onclick: null };
      return null;
    },
    body: { appendChild: (el) => { if (el.id) nodes[el.id] = el; } },
  };
}

function run() {
  const Real = Date;
  class FakeDate extends Real {
    constructor(...a) { super(...(a.length ? a : [NOW])); }
    static now() { return NOW; }
  }
  const out = [];
  for (const c of CASES) {
    const doc = makeDoc();
    let scheduled = null;
    const ctx = {
      Date: FakeDate, document: doc, console,
      tr: (s) => s,
      escA: (s) => String(s).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch])),
      allView: false,
      rowClick: () => { ctx.__fixClicked = true; },
      showToast: () => {},
      setTimeout: (fn, ms) => { scheduled = ms; return 1; },
    };
    ctx.window = ctx;
    vm.createContext(ctx);
    vm.runInContext(code, ctx, { filename: 'index.html:savedCard' });
    let err = null;
    try { ctx.savedCard(c.task, 'task_1', ''); } catch (e) { err = String((e && e.stack) || e); }
    const el = doc.nodes['saved-card'];
    // הכפתורים נרשמים רק אם getElementById מצא אותם - כאן אין DOM אמיתי,
    // אז בודקים שה-HTML מכיל אותם ושהכרטיס נוצר
    out.push({
      name: c.name, err,
      html: el ? el.innerHTML : null,
      border: el ? (el.style.cssText.match(/border:2px solid (#\w+)/) || [])[1] : null,
      autoClose: scheduled !== null,
      want: c.want, not: c.not, wantAuto: c.autoClose,
    });
  }
  return out;
}

const res = run();
let bad = 0;
for (const r of res) {
  const text = (r.html || '').replace(/<[^>]+>/g, ' ');
  const miss = r.want.filter((w) => !(r.html || '').includes(w) && !text.includes(w));
  const extra = r.not.filter((w) => (r.html || '').includes(w));
  const autoOk = r.autoClose === r.wantAuto;
  const ok = !r.err && !miss.length && !extra.length && autoOk;
  if (!ok) bad++;
  console.log((ok ? '✅' : '❌') + ' ' + r.name
    + '\n     ' + JSON.stringify(text.replace(/\s+/g, ' ').trim())
    + '\n     מסגרת=' + r.border + ' נסגר לבד=' + r.autoClose
    + (miss.length ? '\n     חסר: ' + miss.join(' | ') : '')
    + (extra.length ? '\n     לא אמור להופיע: ' + extra.join(' | ') : '')
    + (autoOk ? '' : '\n     סגירה אוטומטית לא כמצופה (רצוי ' + r.wantAuto + ')')
    + (r.err ? '\n     ERROR ' + r.err : ''));
}
console.log('\n' + (res.length - bad) + '/' + res.length + ' עוברים');
if (bad) process.exit(1);
