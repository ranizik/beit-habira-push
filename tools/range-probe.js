// הבדיקה של טווח תאריכים נפלה רק בימים מסוימים בחודש, ולכן עברה ב-19.12
// ונשברה ב-21.12. כאן מריצים את אותו משפט על כל יום בשנה הקרובה.
process.env.TZ = 'Asia/Jerusalem';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const APP = path.join(__dirname, '..', 'tasks-app');
const HTML = fs.readFileSync(path.join(APP, 'index.html'), 'utf8');

function block() {
  const a = HTML.indexOf('const DAY_PART={');
  const mark = 'function parseDateTime(text){';
  const b = HTML.indexOf(mark);
  if (a < 0 || b < 0) throw new Error('לא נמצא הבלוק של המפענח');
  return HTML.slice(a, HTML.indexOf('\n', b + mark.length) + 1);
}
const CODE = block();

function parseAt(nowMs, text) {
  const Real = Date;
  class FakeDate extends Real {
    constructor(...a) { super(...(a.length ? a : [nowMs])); }
    static now() { return nowMs; }
  }
  const ctx = { Date: FakeDate, HEB_CH: /[֐-׿]/, curLang: 'he', tr: (s) => s, console };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(CODE, ctx, { filename: 'index.html:parser' });
  return ctx.parseHebrewDateTime(text);
}

const key = (d) => {
  if (!d) return null;
  const p = (n) => String(n).padStart(2, '0');
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
};
const days = (a, b) => Math.round((b - a) / 864e5);

const SENTENCE = 'לנסוע לחול מה-19 לחודש עד ה-23 לחודש';
const WANT_NAME = 'לנסוע לחול';
const WANT_SPAN = 4;        // 19 עד 23

let bad = [];
const start = new Date(2026, 11, 1, 12, 0);   // 1.12.2026, בצהריים
for (let i = 0; i < 365; i++) {
  const now = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i, 12, 0);
  let r;
  try { r = parseAt(now.getTime(), SENTENCE); } catch (e) { bad.push([key(now), 'ERROR ' + e.message]); continue; }
  const name = (r.cleanText || '').trim();
  const problems = [];
  if (name !== WANT_NAME) problems.push('שם="' + name + '"');
  if (!r.date || !r.date2) problems.push('אין טווח');
  else {
    if (r.date.getDate() !== 19) problems.push('התחלה ' + key(r.date));
    if (r.date2.getDate() !== 23) problems.push('סיום ' + key(r.date2));
    if (days(r.date, r.date2) !== WANT_SPAN) problems.push('אורך ' + days(r.date, r.date2));
    if (r.date2 < r.date) problems.push('סיום לפני התחלה');
  }
  if (problems.length) bad.push([key(now), problems.join(' · ')]);
}

if (bad.length) {
  console.log('❌ ' + bad.length + ' ימים מתוך 365 נכשלים. דוגמאות:');
  for (const [d, why] of bad.slice(0, 12)) console.log('   ' + d + ' → ' + why);
  process.exit(1);
}
console.log('✅ 365/365 ימים: "' + SENTENCE + '" → "' + WANT_NAME + '", טווח של ' + (WANT_SPAN + 1) + ' ימים מה-19 עד ה-23');
