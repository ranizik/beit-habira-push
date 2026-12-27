// בדיקות אוטומטיות לתכל׳ס – רצות ב-GitHub Actions לפני כל העלאה לאתר (ומקומית: node --test tests/)
// אם בדיקה נכשלת – ההעלאה נעצרת והאתר נשאר על הגרסה הקודמת.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const APP = path.join(__dirname, '..', 'tasks-app');
const html = fs.readFileSync(path.join(APP, 'index.html'), 'utf8');
const scripts = [...html.matchAll(/<script(?![^>]*src)[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
const grab = (re, name) => { const m = html.match(re); assert.ok(m, 'לא נמצא בקוד: ' + name); return m[0]; };

// פונקציות הפענוח מתוך הקובץ עצמו (כך שבודקים את הקוד האמיתי)
const parserSrc = grab(/const HEB_NUMS[^\n]*\n/, 'HEB_NUMS')
  + grab(/const DAY_WORDS = \(function\(\)\{[\s\S]*?\n\}\)\(\);\n/, 'DAY_WORDS')
  + grab(/function normalizeHebrewTime[\s\S]*?\n}\n/, 'normalizeHebrewTime')
  + grab(/function parseHebrewDateTime[\s\S]*?\n}\n/, 'parseHebrewDateTime');
const parse = new Function(parserSrc + ';return parseHebrewDateTime;')();
const micSrc = grab(/function micMerge[\s\S]*?\n}\n/, 'micMerge') + grab(/function micDedupe[\s\S]*?\n}\n/, 'micDedupe');
const { micMerge, micDedupe } = new Function(micSrc + ';return {micMerge, micDedupe};')();

const ymd = (d) => d ? d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0') : null;
const plusDays = (n) => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + n); return ymd(d); };

test('תחביר: כל הסקריפטים בקובץ, ה-Service Worker וה-manifest', () => {
  assert.ok(scripts.length >= 1);
  scripts.forEach((s, i) => assert.doesNotThrow(() => new Function(s), 'שגיאת תחביר בסקריפט ' + i));
  assert.doesNotThrow(() => new Function(fs.readFileSync(path.join(APP, 'sw-push.js'), 'utf8')), 'sw-push.js');
  const man = JSON.parse(fs.readFileSync(path.join(APP, 'manifest-v3.json'), 'utf8'));
  assert.equal(man.short_name, 'תכל׳ס');
  man.icons.forEach((i) => assert.ok(fs.existsSync(path.join(APP, i.src)), 'אייקון חסר: ' + i.src));
});

test('גרסה וזכויות יוצרים', () => {
  assert.match(html, /const APP_VERSION='\d{4}-\d{2}-\d{2}[a-z]+'/);
  assert.match(html, /© 2026 רני איציק/);
  assert.match(html, /<link rel="manifest" href="manifest-v3.json"\/>/);
});

test('פונקציות חיוניות קיימות', () => {
  ['addTask', 'render', 'toggle', 'deleteWithUndo', 'editTask', 'saveEdit', 'showHelp', 'listInfo', 'notifSettings',
    'checkAccess', 'gcalConnectGuide', 'trackVisit', 'askPriority', 'parseWho', 'quickDate', 'gcalSettings', 'subscribeTasks']
    // renderAccessAdmin הוסרה: הניהול עבר לדף /admin
    .forEach((f) => assert.match(html, new RegExp('function ' + f + '\\('), 'חסרה הפונקציה ' + f));
});

test('פענוח: תאריכים ושעות', () => {
  const cases = [
    ['לקנות ביצים מחר ב-10', 'לקנות ביצים', plusDays(1), '10:00'],
    ['לשלם חשבון ב-15/11', 'לשלם חשבון', null, null],
    ['לשלם חשבון ב-15/11 ב-10', 'לשלם חשבון', null, '10:00'],
    ['לבדוק מלאי בעוד שבוע', 'לבדוק מלאי', plusDays(7), null],
    ['להתקשר לרו"ח בעוד 3 ימים', 'להתקשר לרו"ח', plusDays(3), null],
    ['לשלם ארנונה בעוד שבועיים', 'לשלם ארנונה', plusDays(14), null],
    ['משימת בדיקה 3:42', 'משימת בדיקה', null, '15:42'],
    ['להתקשר לספק 10:30 בבוקר', 'להתקשר לספק', null, '10:30'],
    ['פגישה בשלוש וחצי', 'פגישה', null, '15:30'],
    ['ספירה ב-6 בבוקר', 'ספירה', null, '06:00'],
    ['לקנות 3 ארגזים', 'לקנות 3 ארגזים', null, null],
    ['התקשר למתתיהו ב-4 09', 'התקשר למתתיהו', null, '16:09'],
    ['התקשר למתתיהו בשעה 409', 'התקשר למתתיהו', null, '16:09'],
    ['התקשר למתתיהו בארבע ותשע דקות', 'התקשר למתתיהו', null, '16:09'],
    ['התקשר למתתיהו ב-4 ו-9 דקות', 'התקשר למתתיהו', null, '16:09'],
    ['פגישה בארבע ועשרים וחמש', 'פגישה', null, '16:25'],
    ['לשלם ב-300 שקל', 'לשלם ב-300 שקל', null, null],
    ['להתקשר לדוד 4:14 דקות', 'להתקשר לדוד', null, '16:14'],
    ['להתקשר לדוד בארבע וארבע עשרה דקות', 'להתקשר לדוד', null, '16:14'],
    ['לקנות 5 דקות הליכה', 'לקנות 5 דקות הליכה', null, null],
  ];
  for (const [text, name, date, time] of cases) {
    const r = parse(text);
    assert.equal(r.cleanText, name, text);
    if (date !== null) assert.equal(ymd(r.date), date, text + ' (תאריך)');
    assert.equal(r.time, time, text + ' (שעה)');
  }
  const nov = parse('לשלם חשבון ב-15 בנובמבר');
  assert.equal(nov.cleanText, 'לשלם חשבון'); assert.equal(nov.date.getMonth(), 10); assert.equal(nov.date.getDate(), 15);
  for (const t of ['לחדש רישיון לאוקטובר 2027', 'לחדש רישיון לאוקטובר2027', 'לחדש רישיון באוקטובר 2027']) {
    const r = parse(t); assert.equal(r.cleanText, 'לחדש רישיון', t);
    assert.equal(r.date.getFullYear(), 2027, t); assert.equal(r.date.getMonth(), 9, t);
  }
  const y = parse('לשלם ביטוח ב-15 במרץ 2027');
  assert.equal(y.cleanText, 'לשלם ביטוח'); assert.equal(y.date.getFullYear(), 2027); assert.equal(y.date.getDate(), 15);
  const n = parse('לשלם ביטוח 15/3/2027');
  assert.equal(n.cleanText, 'לשלם ביטוח'); assert.equal(n.date.getFullYear(), 2027); assert.equal(n.date.getMonth(), 2);
  const dec = parse('לסגור שנה בדצמבר');
  assert.equal(dec.cleanText, 'לסגור שנה'); assert.equal(dec.date.getMonth(), 11);
  assert.equal(parse('לקנות יין מאיציק').cleanText, 'לקנות יין מאיציק');
  assert.equal(parse('להשקות עציצים כל יום').rep, 'daily');
  assert.equal(parse('ישיבה כל שבוע').rep, 'weekly');
});

test('מיקרופון: איחוד תוצאות כפולות מאנדרואיד', () => {
  const run = (arr) => arr.reduce((f, t) => micMerge(f, t), '');
  assert.equal(run(['משימת', 'משימת בדיקה', 'משימת בדיקה']), 'משימת בדיקה');
  assert.equal(run(['לקנות', 'ביצים לבית']), 'לקנות ביצים לבית');
  assert.equal(run(['להכין תיק לפינג-פונג', 'להכין תיק לפינג פונג מחר ב-7']), 'להכין תיק לפינג פונג מחר ב-7');
  assert.equal(micDedupe('להכין תיק לפינג פונג להכין תיק לפינג פונג'), 'להכין תיק לפינג פונג');
  assert.equal(micDedupe('לקנות לחם לקנות חלב'), 'לקנות לחם לקנות חלב');
});

test('קטגוריה ודחיפות מהמשפט', () => {
  const catBlock = grab(/    const cats=allCats\(\)[\s\S]*?\n    }\n  }\n/, 'זיהוי קטגוריה').replace(/\n  }\n$/, '\n');
  const cat = new Function('allCats', 'name', 'let autoCat="";' + catBlock + ';return [name,autoCat];');
  const cats = () => ['בית', 'עבודה', 'מכירות'];
  assert.deepEqual(cat(cats, 'לקנות ביצים לבית'), ['לקנות ביצים', 'בית']);
  assert.deepEqual(cat(cats, 'לבית לקנות ביצים'), ['לקנות ביצים', 'בית']);
  assert.deepEqual(cat(cats, 'קטגוריה עבודה להזמין קולה'), ['להזמין קולה', 'עבודה']);
  assert.deepEqual(cat(cats, 'לקנות מתנה לבית של אמא'), ['לקנות מתנה לבית של אמא', '']);
  const priBlock = grab(/  const PRI_RULES=[\s\S]*?break; } }\n/, 'דחיפות');
  const pri = new Function('name', 'let autoPri="";const plang="he";' + priBlock + ';return [name.replace(/\\s+/g," ").trim(),autoPri];');
  assert.deepEqual(pri('להזמין קולה דחוף'), ['להזמין קולה', 'high']);
  assert.deepEqual(pri('לסדר מחסן לא דחוף'), ['לסדר מחסן', 'low']);
  assert.deepEqual(pri('לסדר מחסן בינוני'), ['לסדר מחסן', 'med']);
  assert.deepEqual(pri('לתקן את המדף הנמוך'), ['לתקן את המדף הנמוך', '']);
});

test('טווח תאריכים בדיבור: "מ... עד ..." נשמר כתאריך התחלה וסיום', () => {
  const r1 = parse('ספירת מלאי מ-20 עד 24 בנובמבר');
  assert.ok(r1.date && r1.date2, 'לא זוהה טווח');
  assert.equal(r1.cleanText, 'ספירת מלאי', 'שם המשימה נשאר נקי');
  assert.equal(r1.date.getDate(), 20);
  assert.equal(r1.date2.getDate(), 24);
  assert.equal(r1.date.getMonth(), 10, 'החודש מושלם מהצד השני');
  assert.equal(r1.date2.getMonth(), 10);

  const r2 = parse('מהיום עד מחר לסדר את המחסן');
  assert.equal(ymd(r2.date), plusDays(0));
  assert.equal(ymd(r2.date2), plusDays(1));
  assert.equal(r2.cleanText, 'לסדר את המחסן');

  const r3 = parse('חופשה מ-1.12 עד 5.12');
  assert.equal(r3.date.getDate(), 1);
  assert.equal(r3.date2.getDate(), 5);
  assert.equal(r3.cleanText, 'חופשה');

  const r4 = parse('שיפוצים מיום ראשון עד רביעי');
  assert.ok(r4.date && r4.date2 && r4.date2 > r4.date, 'ימי שבוע: הסוף אחרי ההתחלה');
  assert.equal(r4.cleanText, 'שיפוצים');

  const r5 = parse('ספירה מ-20 עד 24 בנובמבר בשעה 8');
  assert.equal(r5.time, '08:00', 'השעה נשמרת גם כשיש טווח');
  assert.equal(r5.cleanText, 'ספירה');

  // לא טווח: שמות מקומות ומשפטים רגילים לא נפגעים
  const p1 = parse('לנסוע מתל אביב עד חיפה');
  assert.equal(p1.date, null); assert.equal(p1.date2, null);
  assert.equal(p1.cleanText, 'לנסוע מתל אביב עד חיפה');
  const p2 = parse('להזמין יין מחר ב-10');
  assert.equal(p2.date2, null); assert.equal(p2.time, '10:00');
  assert.equal(parse('לקנות מלפפונים').date2, null, 'מילה שמתחילה ב-מ לא מבלבלת');
});

test('טווח תאריכים בדיבור: ה"א הידיעה, "תאריך", "בין ... ל..." וימים בלי חודש', () => {
  const inMonth = (d, day) => { assert.equal(d.getDate(), day); };

  // ה"א הידיעה - כך הכתיב מופיע בפועל בהכתבה בעברית
  const a = parse('ספירת מלאי מה-20 עד ה-24 בנובמבר');
  assert.ok(a.date && a.date2, '"מה-20 עד ה-24" לא זוהה');
  assert.equal(a.cleanText, 'ספירת מלאי');
  inMonth(a.date, 20); inMonth(a.date2, 24);

  // המילה "תאריך" באמצע
  const b = parse('ספירת מלאי מתאריך 20 עד תאריך 24 בנובמבר');
  assert.ok(b.date && b.date2, '"מתאריך ... עד תאריך ..." לא זוהה');
  assert.equal(b.cleanText, 'ספירת מלאי');

  // "בין ... ל..."
  const c = parse('ספירת מלאי בין 20 ל-24 בנובמבר');
  assert.ok(c.date && c.date2, '"בין 20 ל-24" לא זוהה');
  assert.equal(c.cleanText, 'ספירת מלאי');
  const d = parse('חופשה בין יום ראשון ליום רביעי');
  assert.ok(d.date && d.date2 && d.date2 > d.date, '"בין יום ראשון ליום רביעי" לא זוהה');
  assert.equal(d.cleanText, 'חופשה');

  // ימים בלי חודש, כשצד אחד מסומן כתאריך
  const e = parse('חוג מ-23 עד ה-27');
  assert.ok(e.date && e.date2, '"מ-23 עד ה-27" לא זוהה');
  inMonth(e.date, 23); inMonth(e.date2, 27);
  assert.equal(e.cleanText, 'חוג');
  assert.ok(e.date >= new Date(new Date().setHours(0, 0, 0, 0)), 'תאריך עתידי, לא בעבר');

  // בלי סימון תאריך - כמות, לא טווח
  assert.equal(parse('להזמין מ-6 עד 12 בקבוקים').date2, null, 'כמות לא הופכת לטווח');
  assert.equal(parse('חוג מ-23 עד 27').date2, null, 'בלי סימון תאריך אין טווח');
  assert.equal(parse('לעבוד בין הערביים').date2, null, '"בין" לבדה לא יוצרת טווח');
});

test('"עד ה-23 לחודש": ה"א הידיעה, שם נקי בלי "עד", והתחלה שהמיקרופון בלע', () => {
  const today = new Date(); today.setHours(0, 0, 0, 0);

  // ה"א הידיעה לפני "לחודש" - לא זוהה בכלל עד 19k
  const a = parse('לשלם ה-23 לחודש');
  assert.equal(a.date && a.date.getDate(), 23);
  assert.equal(a.cleanText, 'לשלם');

  // מילת "עד" לא נשארת בשם המשימה
  assert.equal(parse('לנסוע לחו"ל עד 23 בנובמבר').cleanText, 'לנסוע לחו"ל');
  assert.equal(parse('להגיש דוח עד מחר').cleanText, 'להגיש דוח');
  assert.equal(parse('לנסוע לחו"ל עד יום ראשון').cleanText, 'לנסוע לחו"ל');

  // "מה עד ה-23" - ההכתבה בלעה את תאריך ההתחלה, הכוונה מהיום
  const b = parse('לנסוע לחול מה עד ה-23 לחודש');
  assert.ok(b.date && b.date2, 'לא זוהה טווח');
  assert.equal(ymd(b.date), ymd(today), 'ההתחלה היא היום');
  assert.equal(b.date2.getDate(), 23);
  assert.equal(b.cleanText, 'לנסוע לחול');

  // ההכתבה מפצלת "מהיום" ל-"מה היום"
  const c = parse('לנסוע לחול מה היום עד ה-23 לחודש');
  assert.ok(c.date && c.date2, '"מה היום עד ..." לא זוהה כטווח');
  assert.equal(ymd(c.date), ymd(today));
  assert.equal(c.date2.getDate(), 23);
  assert.equal(c.cleanText, 'לנסוע לחול');

  // "מה" כמילה רגילה לא הופכת לטווח
  assert.equal(parse('לבדוק מה קרה').date, null);
  assert.equal(parse('לבדוק מה קרה').cleanText, 'לבדוק מה קרה');
  assert.equal(parse('לשאול מה הלקוח רוצה').date, null);
  assert.equal(parse('לשאול מה הלקוח רוצה').cleanText, 'לשאול מה הלקוח רוצה');
});

test('תאריכים שנאמרים במילים: "בעשרים בנובמבר", "מחמישה עשר לדצמבר"', () => {
  const day = (r) => r.date && r.date.getDate();

  assert.equal(day(parse('ספירת מלאי בעשרים בנובמבר')), 20);
  assert.equal(parse('ספירת מלאי בעשרים בנובמבר').cleanText, 'ספירת מלאי');
  assert.equal(day(parse('פגישה בחמישה עשר בדצמבר')), 15);
  assert.equal(day(parse('פגישה בחמש עשרה בדצמבר')), 15, 'צורת נקבה לא נקלטת כשעה 5:00');
  assert.equal(parse('פגישה בחמש עשרה בדצמבר').time, null);
  assert.equal(day(parse('לשלם בשלושים ואחד בדצמבר')), 31);
  assert.equal(day(parse('לשלם בעשרים ואחד בנובמבר')), 21);
  assert.equal(day(parse('לשלם בשלושה לחודש')), 3);

  const r = parse('ספירת מלאי מעשרים עד עשרים וארבעה בנובמבר');
  assert.ok(r.date && r.date2, 'טווח במילים לא זוהה');
  assert.equal(r.date.getDate(), 20);
  assert.equal(r.date2.getDate(), 24);
  assert.equal(r.cleanText, 'ספירת מלאי');

  const r2 = parse('חופשה מעשרים בנובמבר עד שלושה בדצמבר');
  assert.equal(r2.date.getMonth(), 10);
  assert.equal(r2.date2.getMonth(), 11);
  assert.equal(r2.date2.getDate(), 3);

  // מספר במילים בלי חודש = כמות, לא תאריך
  assert.equal(parse('לקנות שלושה בקבוקים').date, null);
  assert.equal(parse('לקנות שלושה בקבוקים').cleanText, 'לקנות שלושה בקבוקים');
  assert.equal(parse('להזמין עשרים ארגזים').date, null);

  // שעות ממשיכות לעבוד כרגיל
  assert.equal(parse('פגישה בשתים עשרה').time, '12:00');
  assert.equal(parse('להתקשר ביום חמישי בשלוש וחצי').time, '15:30');
  assert.equal(parse('לקנות ביצים מחר בעשר').time, '10:00');
});

// ── מסלול הדיבור עצמו, לא רק המפענח ──
// applyParsed הוא מה שהמיקרופון מפעיל. אין במסך ההוספה שדה "עד תאריך",
// ולכן תאריך הסיום חייב לעבור דרך pendingDate2 ל-addTask. בלי זה הטווח נעלם בדיבור
// גם כשהמפענח זיהה אותו נכון (קרה בפועל ב-19c..19l).
test('מסלול הדיבור: טווח שנאמר בקול מגיע עד המשימה השמורה', () => {
  const fake = {};
  const getEl = (id) => fake[id] || (fake[id] = { value: '', textContent: '', style: {} });
  ['f-name', 'f-date', 'f-time', 'parsed-hint'].forEach(getEl);

  const src = grab(/const HEB_NUMS[^\n]*\n/, 'HEB_NUMS')
    + grab(/const DAY_WORDS = \(function\(\)\{[\s\S]*?\n\}\)\(\);\n/, 'DAY_WORDS')
    + grab(/function normalizeHebrewTime[\s\S]*?\n}\n/, 'normalizeHebrewTime')
    + grab(/let pendingRep[^\n]*\n/, 'pendingRep')
    + grab(/function parseHebrewDateTime[\s\S]*?\n}\n/, 'parseHebrewDateTime')
    + grab(/function applyParsed[\s\S]*?\n}\n/, 'applyParsed');
  const api = new Function('document', 'LOC',
    src + ';return {applyParsed, parseHebrewDateTime, get d2(){return pendingDate2}, get d2for(){return pendingDate2For}};'
  )({ getElementById: getEl }, () => 'he-IL');

  api.applyParsed(api.parseHebrewDateTime('לנסוע לחול מה-19 לחודש עד ה-23 לחודש'));
  assert.equal(getEl('f-name').value, 'לנסוע לחול', 'שם המשימה נקי');
  assert.match(getEl('f-date').value, /^\d{4}-\d{2}-19$/, 'תאריך ההתחלה נכנס לשדה');
  assert.match(api.d2, /^\d{4}-\d{2}-23$/, 'תאריך הסיום נשמר להעברה ל-addTask');
  assert.equal(api.d2for, getEl('f-date').value, 'הסיום משויך לתאריך ההתחלה הזה');
  assert.match(getEl('parsed-hint').textContent, /–/, 'הרמז על המסך מציג טווח');

  // addTask חייב לקרוא את pendingDate2, אחרת הסיום נזרק
  const add = grab(/function addTask\(auto\)\{[\s\S]*?\n\}\n/, 'addTask');
  assert.match(add, /pendingDate2For===date/, 'addTask לוקח את "עד תאריך" מהדיבור');

  // בלי טווח - לא נשאר זכר מהקודם
  api.applyParsed(api.parseHebrewDateTime('לקנות חלב מחר'));
  assert.equal(api.d2, '', 'משימה בלי טווח מנקה את הסיום');
});

// "מה-22" נשמע בהכתבה כמו "מאה עשרים ושתיים" וההכתבה כותבת 122. קרה בפועל פעמיים.
test('הכתבה: "מה-22 לדצמבר" שנשמע כ-122', () => {
  const a = parse('לנסוע לחול 122 לדצמבר עד ה-30 לדצמבר');
  assert.ok(a.date && a.date2, '122 לפני שם חודש לא פוענח כ-"מה-22"');
  assert.equal(a.date.getDate(), 22);
  assert.equal(a.date.getMonth(), 11);
  assert.equal(a.date2.getDate(), 30);
  assert.equal(a.cleanText, 'לנסוע לחול');

  const b = parse('חוג ל-123 עד ה-27');
  assert.ok(b.date && b.date2, '123 לפני "עד" לא פוענח כ-"מה-23"');
  assert.equal(b.date.getDate(), 23);
  assert.equal(b.date2.getDate(), 27);
  assert.equal(b.cleanText, 'חוג');

  // מספרים תלת-ספרתיים שהם כמות - לא נוגעים בהם
  assert.equal(parse('להזמין 122 בקבוקים').date, null);
  assert.equal(parse('להזמין 122 בקבוקים').cleanText, 'להזמין 122 בקבוקים');
  assert.equal(parse('לשלם 199 שקל').date, null);
  assert.equal(parse('לספור 150 ארגזים').date, null);
});

// העדכון האוטומטי משווה גרסאות ע"י חיפוש השורה בקובץ שמגיע מהשרת. הטקסט הזה מופיע
// בקובץ גם בתוך הקוד שמחפש אותו, ולכן ביטוי לא מעוגן מוצא את עצמו ומדווח לנצח
// על "גרסה חדשה". קרה בפועל ב-2026-12-01.
test('בדיקת גרסה: הביטוי מוצא את הגרסה האמיתית ולא את עצמו', () => {
  const declared = html.match(/^const APP_VERSION='([^']+)'/m);
  assert.ok(declared, 'לא נמצאה הצהרת APP_VERSION בתחילת שורה');

  // כל ביטוי שהקוד משתמש בו לבדיקת עדכון חייב להחזיר בדיוק את הגרסה המוצהרת
  const used = [...html.matchAll(/t\.match\((\/[^\n]*APP_VERSION[^\n]*?\/[a-z]*)\)/g)].map((m) => m[1]);
  assert.ok(used.length >= 1, 'לא נמצאה בדיקת גרסה בקוד');
  for (const src of used) {
    const body = src.replace(/^\//, '').replace(/\/[a-z]*$/, '');
    const flags = (src.match(/\/([a-z]*)$/) || [, ''])[1];
    const found = html.match(new RegExp(body, flags));
    assert.ok(found, 'הביטוי ' + src + ' לא מצא כלום');
    assert.equal(found[1], declared[1], 'הביטוי ' + src + ' מצא "' + found[1] + '" במקום את הגרסה');
  }
});

// ---------- פאנל הניהול (דף נפרד) ----------
const ADMIN = fs.readFileSync(path.join(__dirname, '..', 'tasks-app', 'admin.html'), 'utf8');

test('ניהול: הקוד תקין ואין בו תוכן של האפליקציה', () => {
  const scripts = [...ADMIN.matchAll(/<script(?![^>]*src)[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  assert.ok(scripts.length, 'יש סקריפט בדף');
  scripts.forEach((code, i) => { assert.doesNotThrow(() => new Function(code), 'שגיאת תחביר בסקריפט ' + i); });
  assert.ok(/noindex/.test(ADMIN), 'הדף לא נכנס למנועי חיפוש');
});

test('ניהול: הדף נפתח רק למנהל, ולא מסתמך על הסתרה', () => {
  // התנאי חייב להיות זהה לזה שבשרת: uid של בעל העסק + הרשאת gadmin
  assert.ok(/u\.uid==='staff-tasks'\s*&&\s*c\.gadmin===true/.test(ADMIN), 'בדיקת ההרשאה בצד הלקוח קיימת');
  // התוכן מוסתר עד שהאימות עבר
  assert.ok(/#gate,#app\{display:none\}/.test(ADMIN), 'המסכים מוסתרים עד האימות');
  // 401/403 מהשרת מחזיר מיד למסך נעול
  assert.ok(/r\.status===401\|\|r\.status===403/.test(ADMIN) && /lock\(/.test(ADMIN), 'דחייה מהשרת נועלת את הדף');
});

test('ניהול: כל קריאה לשרת נושאת טוקן, חוץ מההתחברות עצמה', () => {
  const calls = [...ADMIN.matchAll(/fetch\(STAFF_API\s*\+\s*([^,]+),\s*\{([\s\S]*?)\}\)/g)];
  assert.ok(calls.length >= 2, 'נמצאו קריאות לשרת');
  for (const [, url, opts] of calls) {
    if (/admin\/google/.test(url)) continue;           // ההתחברות עצמה - עוד אין טוקן
    assert.ok(/Authorization/.test(opts), 'קריאה בלי טוקן: ' + url.trim());
  }
});

test('ניהול: הכתובת /admin מנותבת לדף', () => {
  const ht = fs.readFileSync(path.join(__dirname, '..', 'tasks-app', '.htaccess'), 'utf8');
  assert.ok(/RewriteRule \^admin\/\?\$ \/admin\.html/.test(ht), 'יש ניתוב ל-/admin');
});

// הסימון gadmin חי בכרטיס הכניסה ולא בחשבון, ולכן הוא נעלם מכרטיס ישן או מכניסה
// עם קוד מנהל בלבד. אם הכפתור מוסתר במקרה כזה, בעל העסק נשאר בלי דרך להיכנס לניהול.
test('אפליקציה: קיצור הניהול מוצג לבעל העסק גם כשההרשאה פגה', () => {
  assert.ok(/id="stats-btn"[^>]*onclick="location\.href='\/admin'"/.test(html), 'הכפתור מוביל לפאנל המלא');
  assert.ok(/id="stats-btn"[^>]*style="display:none"/.test(html), 'מוסתר כברירת מחדל');
  assert.ok(!/id="adm-btn"/.test(html), 'אין שני כפתורי ניהול');
  const blk = html.slice(html.indexOf("const sb=document.getElementById('stats-btn')"),
                         html.indexOf("const sb=document.getElementById('stats-btn')") + 1100);
  assert.match(blk, /u\.uid==='staff-tasks'/, 'רק חשבון בעל העסק בכלל נבדק');
  assert.match(blk, /gadmin===true/, 'ההרשאה מהשרת היא שקובעת את התווית');
  assert.match(blk, /getIdTokenResult\(true\)/, 'כרטיס ישן מרוענן פעם אחת לפני שמחליטים');
  assert.match(blk, /ניהול – התחבר/, 'בלי הרשאה הכפתור עדיין מוצג, עם הזמנה להתחבר');
  assert.match(blk, /sb\.style\.display\s*=\s*'';/, 'ההצגה אינה מותנית בהרשאה - אחרת אין דרך חזרה לניהול');
  const out = html.slice(html.indexOf('function stopTasks('), html.indexOf('function stopTasks(') + 900);
  assert.ok(/stats-btn/.test(out), 'מוסתר שוב כשמתנתקים');
});

test('אפליקציה: פאנל הניהול הישן הוסר – הלקוחות לא מורידים אותו', () => {
  // הניהול עבר לדף נפרד (/admin). אסור שהקוד יחזור לקובץ שכל לקוח מוריד.
  for (const n of ['function showStats', 'function renderAccessAdmin', 'function admTickets',
    'function dependHtml', 'function retentionHtml', 'function activityHtml', 'function admSummary']) {
    assert.ok(!html.includes(n), 'קוד ניהול חזר לאפליקציה: ' + n);
  }
  assert.ok(!/admPrefetch/.test(html), 'אין טעינה מראש של נתוני ניהול');
  // והכניסה לניהול היא קישור בלבד
  assert.ok(/id="stats-btn"[^>]*onclick="location\.href='\/admin'"/.test(html));
});

// לופ ההזמנות: אם מי שהוזמן נתקע במסך "ממתין לאישור", ההזמנה מתבזבזת.
// הבדיקה שומרת על שני החוטים בצד הלקוח: הסרת המסך מיד, וספירת ההזמנה.
test('אפליקציה: הזמנה פותחת את החשבון מיד ונספרת', () => {
  const join = grab(/async function handleJoinLink\(\)[\s\S]*?\n}\n/, 'handleJoinLink');
  assert.match(join, /j\.access\s*===\s*'opened'/, 'הלקוח מזהה שהשרת פתח את החשבון');
  assert.match(join, /checkAccess\(\)/, 'ומסיר מיד את מסך ההמתנה בלי רענון');

  const share = grab(/async function shareList\(\)[\s\S]*?\n}\n/, 'shareList');
  const paths = share.match(/countInvite\(/g) || [];
  assert.ok(paths.length >= 3, 'ההזמנה נספרת בכל מסלול שליחה (שיתוף נייטיב, העתקה, גיבוי) – נמצאו ' + paths.length);
  assert.ok(share.indexOf('countInvite') > share.indexOf('navigator.share'), 'סופרים רק אחרי שהשיתוף הצליח, לא לפני');
  assert.match(grab(/function countInvite\([\s\S]*?\n}\n/, 'countInvite'), /listsApi\('invited'/, 'הספירה נשלחת לשרת');
});

// קוד ההזמנה נתפס פעם אחת בטעינה. אם בדיקת ההרשאה לא מקבלת אותו, השרת לא יודע
// שמדובר במוזמן ושולח לבעל העסק בקשת אישור על מישהו שנכנס ממילא שנייה אחר כך.
test('אפליקציה: קוד ההזמנה מגיע גם לבדיקת ההרשאה', () => {
  assert.match(html, /const JOIN_CODE=\(\(\)=>\{/, 'הקוד נתפס פעם אחת בטעינה');
  const cap = html.slice(html.indexOf('const JOIN_CODE='), html.indexOf('const JOIN_CODE=') + 320);
  assert.match(cap, /URLSearchParams\(location\.search\)\.get\('join'\)/, 'מהכתובת');
  assert.match(cap, /localStorage\.getItem\('tasks_pending_join'\)/, 'או מהאחסון, אחרי התחברות');
  assert.match(html, /accessApi\('me',\s*JOIN_CODE\?\{join:JOIN_CODE\}:null\)/, 'ונשלח לבדיקת ההרשאה');
  const hj = html.slice(html.indexOf('async function handleJoinLink()'), html.indexOf('async function handleJoinLink()') + 260);
  assert.match(hj, /let p=JOIN_CODE;/, 'ההצטרפות משתמשת באותו קוד שנתפס, ולא קוראת מחדש אחרי שנוקה');
});

// מסך "ממתין לאישור" הפנה כל נרשם חדש לשלוח הודעת וואטסאפ אישית לבעל העסק.
// הבקשה ממילא מגיעה אליו כהתראה ומופיעה בפאנל, אז זו הייתה הצפה בלי תועלת.
test('אפליקציה: ממתין לאישור לא שולח לוואטסאפ, וחידוש מנוי כן', () => {
  const f = html.slice(html.indexOf('function showLocked('), html.indexOf('function showLocked(') + 3000);
  assert.match(f, /j\.orgReq\|\|j\.pending\?''/, 'אין כפתור וואטסאפ למי שממתין לאישור');
  assert.match(f, /לחידוש בוואטסאפ/, 'בחידוש מנוי הכפתור נשאר - שם באמת צריך לדבר');
  assert.ok(!/שלח\/י הודעה בוואטסאפ/.test(f), 'הטקסט שהפנה את הממתינים לוואטסאפ הוסר');
  assert.match(f, /ולבדוק כאן שוב בכל רגע/, 'ובמקומו הסבר שהבקשה התקבלה');
});

// מספר שנשכח קשיח בקוד ממשיך לקבל פניות גם אחרי שמחליפים אותו בהגדרות.
test('אפליקציה: מספר הקשר מגיע מההגדרות בלבד', () => {
  assert.ok(!/0559800017/.test(html), 'אין מספר טלפון קשיח בקוד');
  assert.ok(!/\|\|'05\d{8}'/.test(html), 'ואין שום מספר אחר כברירת מחדל');
});

// /admin הוא דף נפרד. באפליקציה מותקנת אין כפתור "חזור" של דפדפן, ובלי קישור
// בתוך הפאנל אין ממנו שום דרך חזרה לתכל׳ס.
test('ניהול: יש חזרה לאפליקציה, והיומן לא מגלש את העמוד בנייד', () => {
  assert.match(ADMIN, /<a class="tbtn back" href="\/"/, 'קישור חזרה לתכל׳ס בשורה העליונה');
  assert.match(ADMIN, /\.tbtn\.back\{[^}]*width:auto/, 'ומעוצב כקישור ולא כריבוע אייקון');
  assert.match(ADMIN, /\.card:has\(table\.tb\)\{overflow-x:auto\}/, 'טבלה רחבה גוללת בתוך הכרטיס ולא מזיזה את העמוד');
  assert.match(ADMIN, /table\.tb\.lg thead\{display:none\}/, 'יומן הפעולות הופך לכרטיסים בנייד');
  assert.match(ADMIN, /<table class="tb lg">/, 'והטבלה באמת נושאת את הסימון');
});

// "כניסות ביום" הוא מספר מוחלט - הוא עולה כשנרשמים עוד אנשים גם אם איש לא
// משתמש יותר. האחוז מהרשומים הוא המדד האמיתי, והוא אבד כשהוסר הפאנל הישן.
test('ניהול: אחוז מהרשומים שנכנסו חזר למסך הפעילות', () => {
  assert.match(ADMIN, /function usageRate\(P, D\)/, 'יש פונקציה שמציגה את האחוז');
  assert.match(ADMIN, /\+usageRate\(s\.pct\|\|\[\], dep\)/, 'והיא מחוברת למסך הפעילות');
  const f = ADMIN.slice(ADMIN.indexOf('function usageRate(P, D)'), ADMIN.indexOf("function usageRate(P, D)") + 3400);
  assert.match(f, /x\.active\+' מתוך '\+x\.registered/, 'כל עמודה אומרת כמה נכנסו מתוך כמה רשומים');
  assert.match(f, /stroke-dasharray/, 'קו 50% מקווקו, כמו בתצוגה הישנה');
  assert.match(f, /D\.habit/, 'וכמה נכנסו 3+ ימים השבוע');
  assert.match(f, /D\.stickiness/, 'ומדד הדביקות');
  assert.match(f, /text-anchor="end"/, 'תוויות הציר בפנים ולא נחתכות בקצה');
});

// Mobile First בפאנל. כל השינויים חיים בתוך @media (max-width:760px) בלבד,
// כדי שתצוגת המחשב לא תיגע. הבדיקה שומרת גם על זה.
test('ניהול בנייד: מגירה במקום פס תחתון, וסדר אחר במסך הבית', () => {
  const m = ADMIN.slice(ADMIN.indexOf('@media (max-width:760px)'));
  assert.match(ADMIN, /<button class="tbtn burger" id="burger"/, 'יש כפתור תפריט');
  assert.match(ADMIN, /<div id="scrim" hidden><\/div>/, 'ורקע כהה שסוגר בלחיצה');
  assert.match(m, /body\.drawer \.side\{transform:none\}/, 'המגירה נפתחת רק בנייד');
  assert.match(m, /\.side\{[^}]*transform:translateX\(102%\)/, 'וסגורה כברירת מחדל מחוץ למסך');
  assert.match(ADMIN, /\.burger\{display:none\}/, 'ובדסקטופ אין בכלל כפתור תפריט');
  assert.match(ADMIN, /function openDrawer\(\)/, 'יש פתיחה');
  assert.match(ADMIN, /function closeDrawer\(\)/, 'וסגירה');
  assert.match(ADMIN, /if\(e\.key==='Escape'\) closeDrawer\(\)/, 'Escape סוגר');
  assert.match(ADMIN, /function go\(k\)\{[\s\S]{0,220}closeDrawer\(\)/, 'ומעבר מסך סוגר את המגירה');

  // סדר מסך הבית: התראות קודם, אחר כך הנתונים, אחר כך פעולות מהירות
  assert.match(m, /#dash-row3\{display:contents\}/, 'שלושת הכרטיסים משתחררים כדי שאפשר יהיה לסדר אותם');
  assert.match(m, /#dash-alerts\{order:1\}/, 'התראות למעלה');
  assert.match(m, /#dash-kpi\{order:2;grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/, 'ארבעה כרטיסים בשני טורים');
  assert.match(m, /#dash-quick\{order:3;display:block\}/, 'פעולות מהירות אחריהם');
  assert.match(ADMIN, /#dash-quick,#dash-more\{display:none\}/, 'ובדסקטופ הן מוסתרות');
  assert.match(m, /#dash-recent tbody tr:nth-child\(n\+4\)\{display:none\}/, 'רשימות התקציר מקוצרות');
});

test('ניהול בנייד: יעדי מגע גדולים וכרטיסי משתמש', () => {
  const m = ADMIN.slice(ADMIN.indexOf('@media (max-width:760px)'));
  assert.match(m, /\.tbtn\{width:44px;height:44px/, 'כפתורי השורה העליונה 44 פיקסל');
  assert.match(m, /\.body \.btn\{min-height:44px\}/, 'וכל כפתור בגוף העמוד');
  assert.match(m, /\.nav button\{min-height:50px/, 'שורות התפריט 50');
  assert.match(m, /table\.ut td:nth-child\(6\) \.btn\{min-height:48px\}/, 'כפתור "כרטיס" במשתמשים 48');
  assert.match(m, /#pgbody input\[type="checkbox"\]\{width:22px!important/, 'ותיבות סימון גדולות מספיק');
  assert.match(m, /table\.ut thead\{display:none\}/, 'טבלת המשתמשים היא כרטיסים');
  assert.match(ADMIN, /onclick="openUser\(/, 'ולכל כרטיס יש פתיחת פרטים מלאים');
  // שורת התשובה בפנייה גלשה מהמסך
  assert.match(ADMIN, /display:flex;flex-wrap:wrap;gap:7px;margin-top:8px/, 'שורת התשובה בתמיכה נשברת במקום לגלוש');
});

// מסך הבית כמסך תפעולי: מי צריך טיפול עכשיו, וכמה נכנסו היום - לא דוח אנליטי.
test('ניהול: טיפול מהיר בפניות, פעילים היום, ודשבורד קליל', () => {
  const m = ADMIN.slice(ADMIN.indexOf('@media (max-width:760px)'));
  // הפניות עצמן, בשמן, ישר ממסך הבית
  assert.match(ADMIN, /function todoRows\(\)/, 'יש איסוף של הפניות והתקלות עצמן');
  assert.match(ADMIN, /function goTicket\(uid,id\)/, 'ולחיצה מובילה לפנייה הספציפית');
  assert.match(ADMIN, /function focusTicket\(\)/, 'עם נחיתה עליה במסך התמיכה');
  assert.match(ADMIN, /drawSup\(\);\s*\n\s*focusTicket\(\)/, 'שרצה אחרי שהמסך צויר');
  assert.match(ADMIN, /id="tk-'\+esc\(x\.uid\)\+'-'\+esc\(x\.id\)\+'"/, 'לכל פנייה יש עוגן בדף');
  assert.match(ADMIN, /const PI=TD\.length\?P\.items\.filter/, 'ומה שמופיע בשמו לא חוזר גם כמספר מצטבר');
  // פעילים היום ואתמול
  assert.match(ADMIN, /kpi\('פעילים היום'/, 'הכרטיס מראה את היום, לא רק את השבוע');
  assert.match(ADMIN, /אתמול '\+nf\(ydayAct\)\+' · השבוע/, 'ולידו אתמול והשבוע');
  assert.match(ADMIN, /const todayAct=actOn\(dayKey\(Date\.now\(\)\)\)/, 'המספר מחושב מהיום בפועל');
  // דשבורד קליל: הגרפים מאחורי כפתור, בנייד בלבד
  assert.match(m, /#dash-charts,#dash-mini\{display:none\}/, 'הגרפים לא פותחים את מסך הבית בנייד');
  assert.match(m, /body\.more #dash-charts,body\.more #dash-mini\{display:grid\}/, 'אבל נפתחים בלחיצה - שום דבר לא אבד');
  assert.match(ADMIN, /#dash-quick,#dash-more\{display:none\}/, 'ובדסקטופ אין בכלל כפתור כזה');
});

// צ'אט פרטי: הכפתור קיים באפליקציה אבל מוסתר, ונחשף רק למי שהשרת אישר.
test('אפליקציה: כפתור ההודעות מוצג רק למי שהשרת אישר', () => {
  assert.match(html, /id="chat-btn"[^>]*style="display:none"/, 'מוסתר כברירת מחדל');
  assert.match(html, /if\(cb\)\{ if\(j\.chat\)\{ cb\.style\.display=''; chatBadge\(\); \} else cb\.style\.display='none'; \}/,
    'ונחשף רק לפי התשובה של השרת');
  assert.match(html, /async function chatApi\(path, body\)/, 'יש גישה לשרת');
  assert.match(html, /async function showChat\(\)/, 'וחלון שיחה');
  // אותן דרכי יציאה כמו בחלון התמיכה
  const f = html.slice(html.indexOf('async function showChat()'), html.indexOf('async function showChat()') + 2200);
  assert.match(f, /onclick="chatClose\(\)"/, 'יש כפתור סגירה');
  assert.match(f, /history\.pushState\(\{chatModal:1\}/, 'וכפתור "חזור" סוגר את החלון');
  assert.match(html, /function chatKey\(e\)\{ if\(e\.key==='Escape'\) chatClose\(\); \}/, 'ו-Escape');
  assert.match(html, /async function chatBadge\(\)/, 'ויש ציון להודעות שלא נקראו');
  // תקלת רשת במונה ההודעות לא אמורה להעלים כפתור שהשרת אישר
  const bd = html.slice(html.indexOf('async function chatBadge()'), html.indexOf('async function chatBadge()') + 620);
  assert.match(bd, /if\(!j\|\|!j\.ok\) return;/, 'כישלון בבדיקה משאיר את הכפתור כמו שהוא');
  assert.match(bd, /if\(j\.on===false\)\{ b\.style\.display='none'/, 'ורק "סגור" מפורש מהשרת מסתיר');
  assert.ok(!/if\(!j\|\|!j\.ok\|\|!j\.on\)\{ b\.style\.display='none'/.test(bd), 'לא מסתירים על כל כישלון');
  assert.match(html, /if\(open && typeof chatBadge==='function'\) chatBadge\(\);/, 'והמונה מתרענן בכל פתיחת תפריט');
});

// "האם היא ראתה?" ו"איך אדע שהיא כתבה?" - שתי השאלות שהצ'אט לא ענה עליהן.
test('אפליקציה: סימון נקראה, וציון על כפתור התפריט', () => {
  const f = html.slice(html.indexOf('function chatBubbles(j)'), html.indexOf('function chatBubbles(j)') + 1800);
  assert.match(f, /j\.mateRead/, 'הבועות יודעות עד איפה הצד השני קרא');
  assert.match(f, /נקראה ✓✓/, 'וההודעה האחרונה שנקראה מסומנת');
  assert.match(f, /נשלחה ✓/, 'ומה שעוד לא נקרא מסומן כנשלח בלבד');
  // הציון על ☰ משתמש בנקודה הקיימת, שלא יופיעו שתיים
  assert.match(html, /window\.chatUnreadN=j\.unread\|\|0;/, 'מספר ההודעות שלא נקראו נשמר');
  assert.match(html, /window\.orgReqN\|\|window\.chatUnreadN/, 'והנקודה הקיימת על ☰ מתחשבת בו');
  assert.ok(!/id=['"]chat-dot['"]/.test(html), 'בלי נקודה שנייה נפרדת');
});

// "נשלחה ✓" לבד לא מבדיל בין הודעה שמחכה בשקט לבין כזו שצלצלה ולא נפתחה.
test('אפליקציה: מסמנים הודעה שיצאה בלי התראה', () => {
  const f = html.slice(html.indexOf('function chatBubbles(j)'), html.indexOf('function chatBubbles(j)') + 1800);
  assert.match(f, /j\.matePush===false\?' · נשלחה ✓ · בלי התראה'/, 'אין מכשיר רשום - אומרים את זה ליד ההודעה');
  assert.ok(!/j\.matePush\?/.test(f), 'ורק false מפורש מהשרת מסמן - לא שרת ישן שלא מחזיר את השדה');
  assert.match(f, /mark\.includes\('בלי התראה'\)\?'#B45309'/, 'והסימון בולט בצבע נפרד');
});

// הודעה נכנסה בשקט מוחלט כל עוד האפליקציה פתוחה - הצ'אט לא התרענן מעצמו.
test('אפליקציה: צליל והתרעננות להודעה חדשה - רק בצ׳אט', () => {
  assert.match(html, /setInterval\(chatPoll,20000\)/, 'בדיקה תקופתית כל עוד האפליקציה פתוחה');
  assert.match(html, /visibilityState==='visible'\) chatPoll\(\)/, 'וגם מיד בחזרה לאפליקציה');
  assert.match(html, /if\(document\.getElementById\('chat-list'\)\) await chatLoad\(\);/, 'צ׳אט פתוח - ההודעה נכנסת לבד');
  // רק הודעה חדשה *ממנה* מצלצלת, ורק עלייה אמיתית
  assert.match(html, /const grew=chatSeenN!==null && theirs>chatSeenN;/, 'לא מצלצלים על הודעה שלי');
  assert.match(html, /if\(prevN!==undefined && window\.chatUnreadN>prevN\) chatPing\(\);/, 'ולא על ישנות בטעינה ראשונה');
  assert.match(html, /chatSoundBtn\(\); chatSeenN=null;/, 'ופתיחת החלון אינה "הודעה חדשה"');
  // הצליל שייך לצ'אט בלבד - תזכורות משימה נשארות שקטות באפליקציה
  assert.equal((html.match(/chatPing\(\)/g)||[]).length, 5,
    'ההגדרה + ארבע קריאות בלבד (chatLoad, chatBadge, ושתיים בכפתור) - לא מכל מקום אחר');
  // לחיצה על הפעמון כשהצליל פועל משמיעה אותו; רק לחיצה שנייה מכבה
  assert.match(html, /if\(Date\.now\(\)-chatSndArm<5000\)\{ chatSndArm=0; chatSoundSet\(false\)/, 'כיבוי רק בלחיצה שנייה ברצף');
  assert.match(html, /chatSndArm=Date\.now\(\); chatPing\(\);/, 'ולחיצה ראשונה רק משמיעה');
  assert.ok(!/remindPing|taskPing/.test(html), 'אין צליל לתזכורות משימה');
  // אפשר לכבות, וההעדפה נשמרת
  assert.match(html, /localStorage\.getItem\('chatSound'\)!=='0'/, 'ברירת מחדל: פועל');
  assert.match(html, /id="chat-snd" onclick="chatSoundToggle\(\)"/, 'וכפתור כיבוי בכותרת הצ׳אט');
  assert.match(html, /addEventListener\('pointerdown',chatSoundUnlock/, 'האודיו נפתח במגע ראשון, כמו שדפדפן דורש');
  // הצליל שנבחר: שני סינוסים רכים + זכר קל של גל. בלי קובץ להוריד.
  assert.match(html, /\[\[440,0\.5483,0\.05,1\.5,0\.14\],\[659\.25,0\.3472,0\.26,1\.6,0\.16\]\]/, 'שני הצלילים שנבחרו');
  assert.match(html, /o\.type='sine'/, 'סינוס נקי - בלי הרמוניות, זה מה שמרכך');
  assert.match(html, /linearRampToValueAtTime\(580,t0\+0\.45\)/, 'והגל מתקרב ונסוג');
  assert.ok(!/new Audio\(|\.mp3|\.wav/.test(html), 'בלי קובץ שמע - נוצר בקוד');
});

// רטט שונה להודעה אישית - הצליל עצמו הוא של מערכת ההפעלה ואי אפשר לבחור אותו
test('Service Worker: רטט כפול להודעה אישית', () => {
  const sw = fs.readFileSync(path.join(APP, 'sw-push.js'), 'utf8');
  assert.match(sw, /data\.kind === 'chat' \? \[120, 60, 120, 60, 240\] : \[200, 100, 200\]/, 'צ׳אט מרטט אחרת מתזכורת');
});

// כשל רגעי אחד בהקלטה השאיר משתמשים במסלול המקלדת לתמיד. בודקים את הלוגיקה
// עצמה, לא את הטקסט: זו השאלה אם מישהו נתקע או לא.
test('אפליקציה: מצב המקלדת מתאפס - לא נתקעים בו לנצח', () => {
  const src = grab(/const MIC_KBD_DAYS[\s\S]*?\nfunction micKbdClear[^\n]*\n/, 'micKbd');
  const mk = (store, ver) => {
    const ls = {
      getItem: (k) => (k in store ? store[k] : null),
      setItem: (k, v) => { store[k] = String(v); },
      removeItem: (k) => { delete store[k]; },
    };
    return new Function('localStorage', 'APP_VERSION', 'showToast',
      src + ';return {micKbdMode, micKbdSet, micKbdClear};')(ls, ver, () => {});
  };

  let s = {};
  let f = mk(s, 'v1');
  assert.equal(f.micKbdMode(), false, 'ברירת מחדל: הקלטה רגילה');
  f.micKbdSet();
  assert.equal(f.micKbdMode(), true, 'אחרי כשל - עוברים למקלדת');

  // אותה רשומה, שבוע וחצי אחורה
  s['tk_mic_kbd'] = JSON.stringify({ at: Date.now() - 10 * 864e5, ver: 'v1' });
  assert.equal(mk(s, 'v1').micKbdMode(), false, 'אחרי שבוע מנסים שוב הקלטה רגילה');

  // טרי, אבל האפליקציה עודכנה מאז
  s['tk_mic_kbd'] = JSON.stringify({ at: Date.now(), ver: 'v1' });
  assert.equal(mk(s, 'v1').micKbdMode(), true, 'באותה גרסה לא מטרידים שוב');
  assert.equal(mk(s, 'v2').micKbdMode(), false, 'אבל גרסה חדשה מצדיקה ניסיון נוסף');

  // רשומה ישנה מהפורמט הקודם - לא נשארת לנצח
  s = { tk_mic_kbd: '1' };
  f = mk(s, 'v1');
  assert.equal(f.micKbdMode(), true, 'רשומה ישנה עדיין תקפה כרגע');
  assert.notEqual(s['tk_mic_kbd'], '1', 'אבל מומרת לפורמט עם תאריך, כדי שתפוג בבוא היום');

  f.micKbdClear();
  assert.equal(f.micKbdMode(), false, 'והכפתור באבחון עדיין מאפס מיד');
});

// "המשימות שלי נעלמו" הוא כמעט תמיד עמידה על הרשימה הלא נכונה
test('אפליקציה: רשימה ריקה מפנה למשימות שבמקום אחר', () => {
  assert.match(html, /function countElsewhere\(\)/, 'סופרים כמה פתוחות יש ברשימות האחרות');
  assert.match(html, /if\(elseN!==null && Date\.now\(\)-elseAt<60000\) return elseN;/, 'עם מטמון - לא קוראים בכל רינדור');
  assert.match(html, /\.filter\(t=>t&&!t\.done\)\.length/, 'וסופרים רק פתוחות');
  assert.match(html, /if\(allView \|\| !\(curList\|\|Object\.keys\(myLists\|\|\{\}\)\.length\)\) return base;/,
    'בלי רשימה אחרת, ובתצוגת הכול - לא מציגים כלום');
  assert.match(html, /onclick="showAllTasks\(\)"[^>]*>📋 הצג את כל המשימות/, 'ותיקון בלחיצה אחת');
  assert.match(html, /const box=document\.getElementById\('tk-else'\); if\(!box\) return;/, 'והמסך אולי התחלף בינתיים');
});

// רשימה שנראית ריקה כי סינון ישן נשאר דבוק - קרה באמת: משימה שנוספה
// ל"קניות בום" לא נראתה, כי קטגוריה "עבודה" נבחרה פעם אחת ונשמרה במכשיר.
test('אפליקציה: מסבירים כשסינון מסתיר את כל המשימות', () => {
  assert.match(html, /function filterReasons\(\)/, 'אומרים *איזה* סינון חוסם');
  assert.match(html, /if\(curCat\) r\.push\('קטגוריה: '\+curCat\);/, 'קטגוריה');
  assert.match(html, /if\(curList&&whoFilter==='me'\) r\.push\('רק מה שעליי'\);/, 'סינון אחריות');
  assert.match(html, /if\(q\) r\.push\('חיפוש: "'\+q\+'"'\);/, 'וגם חיפוש פתוח');
  assert.match(html, /const hidden=Object\.keys\(tasks\|\|\{\}\)\.length, why=filterReasons\(\);/, 'סופרים מה מוסתר');
  assert.match(html, /if\(hidden && why\.length\)\{/, 'ורק כששניהם מתקיימים - אחרת זו באמת רשימה ריקה');
  assert.match(html, /onclick="clearFilters\(\)"/, 'ותיקון בלחיצה אחת');
  // שם קטגוריה מגיע מהמשתמש ונכנס ל-HTML
  const f = html.slice(html.indexOf('function emptyStateHtml()'), html.indexOf('function tryFirstTask()'));
  assert.match(f, /esc\(why\.join\(' · '\)\)/, 'ושם הקטגוריה מנוקה לפני הצגה');
  // clearFilters חייב לנקות את שלושתם, אחרת המסך יישאר ריק אחרי הלחיצה
  const cf = html.slice(html.indexOf('function clearFilters()'), html.indexOf('function emptyStateHtml()'));
  assert.match(cf, /whoFilter='';/, 'מנקה אחריות');
  assert.match(cf, /if\(s\) s\.value='';/, 'מנקה חיפוש');
  assert.match(cf, /setCat\(''\);/, 'ומנקה קטגוריה - וזה גם מרנדר מחדש');
});

// "כל המשימות" הראה רק את הפתוחות, והבחירה להציג בוצעו נשכחה בכל טעינה
test('אפליקציה: "כל המשימות" פותח באמת הכול', () => {
  const f = html.slice(html.indexOf('function showAllTasks()'), html.indexOf('function subscribeTasks()'));
  assert.match(f, /allView=true;/, 'כל הרשימות, לא רק הנוכחית');
  assert.match(f, /whoFilter='';/, 'בלי סינון אחריות');
  assert.match(f, /curCat='';/, 'בלי סינון קטגוריה');
  assert.match(f, /if\(fs\) fs\.value='';/, 'ובלי חיפוש שנשאר מקודם');
  assert.match(f, /showDone=true;/, 'וגם מה שכבר בוצע');
  assert.ok(!/setCat\(|setShowDone\(/.test(f), 'בלי רינדור כפול לפני שהנתונים נטענו');
  // הבחירה נשמרת, אחרת "בוצעו" נסגר שוב בכל פתיחה של האפליקציה
  assert.match(html, /showDone=localStorage\.getItem\('tk_show_done'\)==='1'/, 'נטען מהמכשיר');
  assert.match(html, /function setShowDone\(v\)\{/, 'ונשמר בכל החלפה');
  assert.ok(!/onclick="showDone=(true|false);render\(\)"/.test(html), 'אף כפתור לא משנה את זה בלי לשמור');
});

// בתצוגת שבוע נראו 2 משימות בזמן שלמטה היה כתוב "פתוחות: 6" - הארבע הנותרות
// היו בתאריכים מחוץ לטווח, ושתיים מהן באיחור של חודש.
test('אפליקציה: תצוגת לוח לא מעלימה משימות מחוץ לטווח', () => {
  const f = html.slice(html.indexOf('const on=list.filter(t=>calCovers(t,calPick));'), html.indexOf('function render(){'));
  assert.match(f, /const late=open\.filter\(t=>t\.date&&c\.isLate\(t\)&&!inRange\(t\.date\)\)/, 'מה שבאיחור ומחוץ לטווח מוצג במפורש');
  assert.match(f, /'<div class="sec late">באיחור \('\+late\.length\+'\)<\/div>'/, 'עם מונה');
  assert.match(f, /const nod=open\.filter\(t=>!t\.date\);/, 'וגם מה שבלי תאריך');
  assert.match(f, /const far=open\.filter\(t=>t\.date&&!shown\.has\(t\.id\)&&!inRange\(t\.date\)\)/, 'והעתידיים');
  assert.match(f, /\+far\.length\+' משימות בתאריכים אחרים · הצג ברשימה ←<\/button>'/, 'בשורה אחת, בלי להציף');
  // בלי זה משימה שכבר מוצגת בתא של השבוע הייתה מופיעה שוב למטה
  assert.match(f, /calView==='month'\s*\?\s*\(d\)=>d\.slice\(0,7\)===calCursor/, 'טווח החודש');
  assert.match(f, /return \(d\)=>d>=a&&d<=z;/, 'וטווח השבוע');
  assert.match(f, /const shown=new Set\(late\.concat\(nod\)\.map\(t=>t\.id\)\);/, 'ואין כפילות בין הקטעים');
});

// זמנים מעורפלים בשש השפות. הבדיקה מריצה את המפענח האמיתי מ-index.html
// בדפדפן עם שעון קבוע (tools/parse-probe.js) - לא בודקת טקסט בקוד.
test('אפליקציה: "בערב", "בבוקר", "בעוד שעה" נותנים תאריך ושעה בכל השפות', { timeout: 120000 }, () => {
  const out = execFileSync('node', [path.join(APP, '..', 'tools', 'parse-probe.js')], { encoding: 'utf8' });
  const m = out.match(/(\d+)\/(\d+) עוברים/);
  assert.ok(m, 'הבדיקה רצה והדפיסה סיכום');
  assert.equal(m[1], m[2], 'כל משפטי הבדיקה עוברים:\n' + out);
  // המשפט שהסרטון מבטיח
  assert.match(out, /✅ \[he\] היום בשש בערב/, '"היום בשש בערב" = היום 18:00');
  assert.match(out, /✅ \[he\] מחר בערב/, 'ערב בלי שעה = 19:00');
  assert.match(out, /✅ \[he\] מחר בבוקר/, 'בוקר בלי שעה = 08:00');
  assert.match(out, /✅ \[he\] בעוד שעה/, 'זמן יחסי');
  assert.match(out, /✅ \[ru\] купить яйца завтра в 10 домой/, 'домой נכנס לקטגוריה ולא נשאר בכותרת');
});

// "משימה נוספה!" לא אמר מה נרשם, ומשימה בלי זמן נשמרה בלי שאיש ידע
// שלא תהיה עליה תזכורת. הבדיקה מריצה את הכרטיס האמיתי בדפדפן ברוחב טלפון.
test('אפליקציה: כרטיס "נרשם" אומר מה נשמר ומתריע כשאין תזכורת', { timeout: 120000 }, () => {
  const out = execFileSync('node', [path.join(APP, '..', 'tools', 'saved-card-probe.js')], { encoding: 'utf8' });
  const m = out.match(/(\d+)\/(\d+) עוברים/);
  assert.ok(m, 'הבדיקה רצה');
  assert.equal(m[1], m[2], 'כל המצבים נכונים:\n' + out);
});

// ההצעה לחבר Google קפצה לאורח 4 שניות אחרי הכניסה - בדיוק על המשימה הראשונה
test('אפליקציה: הצעת Google לאורח לא קופצת על המשימה הראשונה', () => {
  assert.ok(!/setTimeout\(maybeGuestNudge,\s*4000\)/.test(html), 'לא רצה על טיימר מהכניסה');
  assert.match(html, /if\(Object\.keys\(tasks\|\|\{\}\)\.length<GUEST_NUDGE_MIN\) return;/, 'אלא רק אחרי כמה משימות');
  assert.match(html, /const GUEST_NUDGE_MIN=3;/, 'הסף מוגדר במפורש');
  assert.match(html, /onclick="showGuestLink\(\)"/, 'והחיבור זמין תמיד מהתפריט');
});

// null<=3 הוא true ב-JS, אז במצב חינם (daysLeft=null) כולם ראו
// "⏳ הניסיון נגמר מחר" בלי שום ניסיון שנגמר
test('אפליקציה: אין אזהרת "הניסיון נגמר" כשאין ספירה בכלל', () => {
  assert.match(html, /typeof A\.daysLeft==='number'&&A\.daysLeft<=3/, 'דורשים מספר אמיתי, לא null');
  const line = html.slice(html.indexOf('const A=accessInfo'), html.indexOf('const A=accessInfo') + 500);
  assert.ok(!/A&&A\.allowed&&A\.until!=null&&A\.daysLeft<=3/.test(line), 'הבדיקה הישנה הוסרה');
});

// יצירת משימה פתחה חלון הרשאות של Google לאורח כבר על המשימה הראשונה
test('אפליקציה: הוספת משימה לא פותחת חלון Google', () => {
  const add = html.slice(html.indexOf('savedCard(task, id, tl);'), html.indexOf('savedCard(task, id, tl);') + 600);
  assert.match(add, /if \(task\.date && isGcalConnected\(\)\) \{/, 'מסנכרנים רק למי שכבר מחובר');
  assert.ok(!/!\(auto===true && !isGcalConnected\(\)\)/.test(add), 'התנאי הישן הוסר');
  // ensureGcalToken פותח הרשאה כשאין חיבור - מותר רק מלחיצה של המשתמש
  const autoCalls = [...html.matchAll(/ensureGcalToken\(/g)].length;
  assert.equal(autoCalls, 3, 'הגדרה + כפתור 📅 + הקריאה המוגנת בהוספה');
});

// הבדיקה של הטווח למעלה רצה על השעון האמיתי, ולכן עברה ב-19.12 ונשברה ב-21.12:
// התקלה קיימת רק ב-20 עד 23 בחודש. כאן מריצים את כל ימי השנה.
test('אפליקציה: טווח "מה-19 לחודש עד ה-23 לחודש" נכון בכל יום בחודש', { timeout: 120000 }, () => {
  const out = execFileSync('node', [path.join(APP, '..', 'tools', 'range-probe.js')], { encoding: 'utf8' });
  assert.match(out, /✅ 365\/365/, out);
});

// כפתור "חבר וואטסאפ": בלי זה אין מאיפה לקבל את קוד החיבור
test('אפליקציה: כפתור חיבור וואטסאפ מופיע רק כשהפיצ׳ר פתוח', () => {
  assert.match(html, /id="wa-btn"[^>]*onclick="hdrGo\(showWhatsapp\)"[^>]*style="display:none"/, 'מוסתר כברירת מחדל');
  const f = html.slice(html.indexOf('async function waBadge()'), html.indexOf('async function showWhatsapp()'));
  assert.match(f, /if\(!j\|\|!j\.ok\|\|!j\.on\)\{ b\.style\.display='none'; return; \}/, 'שרת ישן או פיצ׳ר כבוי - לא מציגים');
  assert.match(f, /j\.linked \? '🟢 וואטסאפ מחובר' : '🟢 חבר וואטסאפ'/, 'הכפתור משקף את המצב');
  assert.match(html, /if\(open && typeof waBadge==='function'\) waBadge\(\)/, 'מתעדכן בכל פתיחת תפריט');
  // הקוד נשלח דרך wa.me עם הודעה מוכנה
  const w = html.slice(html.indexOf('async function showWhatsapp()'), html.indexOf('function showQr()'));
  assert.match(w, /'חבר אותי לתכל׳ס: '\+c\.code/, 'ההודעה מכילה את הקוד');
  assert.match(w, /https:\/\/wa\.me\/'\+WA_NUMBER/, 'נפתח וואטסאפ למספר של תכל׳ס');
  assert.match(w, /escA\(c\.code\)/, 'והקוד מוצג גם כטקסט, למקרה שוואטסאפ לא נפתח');
  assert.match(w, /wa-unlink/, 'ואפשר לנתק');
});
