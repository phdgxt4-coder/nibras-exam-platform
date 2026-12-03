import puppeteer from 'puppeteer-core';
const B = 'http://localhost:8098/';
const br = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'], headless: 'new' });
const page = await br.newPage(); await page.setViewport({ width: 1100, height: 800 });
const errs = []; page.on('pageerror', e => errs.push(e.message)); page.on('console', m => true && errs.push(m.text().slice(0,200)));
page.on('dialog', d => d.accept());
const sleep = ms => new Promise(r => setTimeout(r, ms));
const go = async h => { await page.evaluate(h => location.hash = h, h); await sleep(600); };
const fill = async (form, vals) => { for (const [n, v] of Object.entries(vals)) { const sel = `form[data-form=${form}] [name=${n}]`; const t = await page.$eval(sel, e => e.tagName + (e.type || '')); if (t.startsWith('SELECT')) await page.select(sel, v); else if (t.includes('datetime')) await page.$eval(sel, (e, v) => { e.value = v; }, v); else { await page.$eval(sel, e => e.value = ''); await page.type(sel, v); } } };
const submit = async f => { await page.click(`form[data-form=${f}] button.btn`); await sleep(1300); };
const text = () => page.$eval('body', b => b.innerText);
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
const shot = n => page.screenshot({ path: `shots/${n}.png` });
const logout = async () => { await page.click('[data-act=logout]'); await sleep(300); };


const post = async (u, b, h = {}) => (await fetch(u, { method: 'POST', headers: { 'content-type': 'application/json', ...h }, body: JSON.stringify(b) })).json();
const su = await post('http://127.0.0.1:9199/identitytoolkit.googleapis.com/v1/accounts:signUp?key=x', { email: 'admin@t.eg', password: 'AdminPass1', returnSecureToken: true });
await fetch(`http://127.0.0.1:8181/v1/projects/nibras-test/databases/(default)/documents/users/${su.localId}`, { method: 'PATCH', headers: { 'content-type': 'application/json', Authorization: 'Bearer owner' }, body: JSON.stringify({ fields: { id: { stringValue: su.localId }, role: { stringValue: 'admin' }, name: { stringValue: 'المدير' }, email: { stringValue: 'admin@t.eg' }, status: { stringValue: 'active' } } }) });
await page.goto(B); await sleep(1500);
await go('#/login'); await fill('login', { email: 'admin@t.eg', pass: 'AdminPass1' }); await submit('login'); await sleep(1500);
ok((await text()).includes('لوحة المدير'), 'admin (seeded via emulator) logs in');
await go('#/structure');
await fill('grade', { name: 'الصف الثاني الثانوي' }); await submit('grade');
const gid = await page.$eval('form[data-form=subject] [name=gradeId]', e => e.value);
await fill('subject', { gradeId: gid, name: 'الفيزياء' }); await submit('subject');
await go('#/structure'); ok((await text()).includes('الفيزياء'), 'grade+subject added');
await shot('1-admin-structure'); await logout();

// teacher registers
await go('#/register');
await fill('register', { role: 'teacher', name: 'أ. محمود', email: 't@t.eg', pass: 'TeachPass1' });
await page.click('input[name=subj]'); await submit('register');
await go('#/login'); await fill('login', { email: 't@t.eg', pass: 'TeachPass1' }); await submit('login');
ok(!(await text()).includes('أهلا') && !(await text()).includes('خروج'), 'pending teacher cannot log in');
await go('#/login'); await fill('login', { email: 'admin@t.eg', pass: 'AdminPass1' }); await submit('login'); await sleep(1500);
await go('#/teachers'); await sleep(1500); await page.click('[data-act=approve]'); await sleep(300); await shot('2-admin-teachers'); await logout();

// teacher content
await go('#/login'); await fill('login', { email: 't@t.eg', pass: 'TeachPass1' }); await submit('login');
ok((await text()).includes('أهلا'), 'teacher logs in after approval');
await go('#/questions');
const addQ = async (v, extra) => { await fill('question', v); if (extra) await extra(); await submit('question'); };
await addQ({ type: 'mcq', text: 'وحدة قياس القوة؟', o0: 'جول', o1: 'نيوتن', o2: 'واط', o3: 'باسكال', mcqAns: '1' });
await addQ({ type: 'tf', text: 'السرعة كمية متجهة', tfAns: 'false' });
await addQ({ type: 'short', text: 'رمز التسارع؟', shortAns: 'a|ت' });
await addQ({ type: 'essay', text: 'اشرح قانون نيوتن الثاني', points: '4' });
await go('#/questions'); ok((await page.$$('table tr')).length >= 5, '4 questions saved');
await shot('3-teacher-questions');
await go('#/exams');
const dt = d => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
await fill('exam', { title: 'اختبار الفصل الأول', duration: '20', start: dt(new Date(Date.now() - 3600e3)), end: dt(new Date(Date.now() + 86400e3)) });
for (const c of await page.$$('input[name=qids]')) await c.click();
await submit('exam'); await go('#/exams'); ok((await text()).includes('اختبار الفصل الأول'), 'exam published');
await go('#/lessons'); await fill('lesson', { title: 'مراجعة الحركة', video: 'https://youtu.be/dQw4w9WgXcQ', body: 'ملخص' }); await submit('lesson');
await go('#/cards'); await fill('card', { front: 'قانون نيوتن الأول؟', back: 'القصور الذاتي' }); await submit('card');
await shot('4-teacher-exams'); await logout();

// student
await go('#/register'); await fill('register', { role: 'student', name: 'أحمد', email: 's@t.eg', pass: 'StudPass12' }); await submit('register');
ok((await text()).includes('كودي لولي الأمر'), 'student registered + dashboard');
const code6 = (await text()).match(/\b\d{6}\b/)[0];
await shot('5-student-home');
await go('#/exams'); await shot('6-student-exams');
const eid = await page.$eval('a.btn[href^="#/take/"]', a => a.getAttribute('href'));
await go(eid); await sleep(500);
ok((await text()).includes('وحدة قياس القوة'), 'exam renders');
await page.click('input[name^=q_][value="1"]'); // mcq newton (first radio set with value 1) 
const radios = await page.$$eval('input[type=radio]', r => r.map(x => x.name + ':' + x.value));
await page.evaluate(() => { const f = document.querySelector('form[data-form=submitexam]'); const g = n => [...f.querySelectorAll('[name^=q_]')]; const tf = g().filter(x => x.value === 'false')[0]; if (tf) tf.click(); const sh = f.querySelector('input[type=text],input:not([type])'); if (sh) { sh.value = 'ت'; sh.dispatchEvent(new Event('change', { bubbles: true })); } const ta = f.querySelector('textarea'); ta.value = 'القوة = الكتلة × التسارع'; ta.dispatchEvent(new Event('change', { bubbles: true })); });
await sleep(1200); await shot('7-student-taking');
await page.reload(); await sleep(3500); // refresh mid-exam keeps answers + timer
ok((await text()).match(/\d\d:\d\d/) !== null, 'timer survives reload');
const kept = await page.$$eval('input:checked', x => x.length); ok(kept >= 2, 'answers persisted across reload (' + kept + ')');
await page.click('form[data-form=submitexam] button.btn'); await sleep(600);
let t = await text(); ok(t.includes('درجة مبدئية'), 'result shows provisional (essay pending)');
const m = t.match(/(\d+)\/(\d+) \((\d+)%\)/); ok(m && +m[1] === 3 && +m[2] === 7, 'auto score 3/7 (got ' + (m && m[0]) + ')');
await shot('8-student-result');
await go('#/exams'); ok(!(await text()).includes('ابدأ'), 'no second attempt offered');
await go('#/revise'); await sleep(300); ok(await page.$('iframe') !== null, 'video embed present'); await shot('9-student-revise');
await go('#/practice'); await go(await page.$eval('a[href^="#/practice/"]', a => a.getAttribute('href'))); await sleep(300); await shot('10-practice');
for (let i = 0; i < 6; i++) { const b = await page.$('[data-act=pans]'); if (b) { await b.click(); await sleep(150); await page.click('[data-act=pnext]').catch(() => {}); await sleep(150); } else { const inp = await page.$('form[data-form=pshort] input'); if (inp) { await inp.type('a'); await page.click('form[data-form=pshort] button'); await sleep(150); await page.click('[data-act=pnext]'); await sleep(150); } } }
ok((await text()).includes('خلصت التدريب'), 'practice completes');
await go('#/cards'); await go(await page.$eval('a[href^="#/cards/"]', a => a.getAttribute('href'))); await page.click('[data-act=flip]'); await sleep(200); await page.click('[data-act=cknow][data-v="1"]'); await sleep(300);
ok((await text()).includes('خلصت كل كروت'), 'flashcard spaced repetition schedules');
await go('#/progress'); await shot('11-progress'); await logout();

// parent
await go('#/register'); await fill('register', { role: 'parent', name: 'والد أحمد', email: 'p@t.eg', pass: 'ParentPass1', code: code6 }); await submit('register');
t = await text(); ok(t.includes('أحمد') && t.includes('الفيزياء'), 'parent sees child progress'); await shot('12-parent'); await logout();
await go('#/register'); await fill('register', { role: 'parent', name: 'x', email: 'p2@t.eg', pass: 'ParentPass1', code: '000000' }); await submit('register'); ok(!(await text()).includes('خروج'), 'bad child code rejected (not logged in)');

// teacher grades essay
await go('#/login'); await fill('login', { email: 't@t.eg', pass: 'TeachPass1' }); await submit('login');
await go('#/exams'); await go(await page.$eval('a[href$="/results"]', a => a.getAttribute('href'))); await sleep(300); await shot('13-teacher-grading');
await page.$eval('form[data-form=manual] input[type=number]', e => e.value = 3); await page.click('form[data-form=manual] button'); await sleep(400);
ok((await text()).includes('مصحح') && (await text()).includes('6/7'), 'manual grading -> 6/7');
await logout();
// XSS check
await go('#/login'); await fill('login', { email: 't@t.eg', pass: 'TeachPass1' }); await submit('login'); await go('#/questions');
await fill('question', { type: 'essay', text: '<img src=x onerror=window.__x=1>' }); await submit('question'); await go('#/questions');
ok(!(await page.evaluate(() => window.__x)), 'XSS escaped');
// mobile
await page.setViewport({ width: 390, height: 800, isMobile: true }); await go('#/exams'); await sleep(300); await shot('14-mobile-teacher');
ok(!(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 2)), 'no horizontal overflow on 390px');
console.log('JS errors:', errs.length ? errs : 'none');
await br.close();
