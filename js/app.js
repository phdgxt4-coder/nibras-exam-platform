import * as D from './db.js';
import * as cloud from './cloud.js';
if (cloud.enabled) D.useCloud(() => cloud.flush());
const S = D.load(); S.practice = S.practice || [];
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const me = () => S.users.find(u => u.id === S.session);
const by = (arr, id) => arr.find(x => x.id === id);
const fmt = t => t ? new Date(t).toLocaleString('ar-EG', { dateStyle: 'medium', timeStyle: 'short' }) : '-';
const toast = m => { const t = $('#toast'); t.textContent = m; t.classList.add('on'); setTimeout(() => t.classList.remove('on'), 2600); };
const ROLE = { admin: 'مدير', teacher: 'مدرس', student: 'طالب', parent: 'ولي أمر' };
const QT = { mcq: 'اختيار من متعدد', tf: 'صح / خطأ', short: 'إجابة قصيرة', essay: 'مقالي' };
let taking = null, timer = null, bell = false;

const tabs = {
  admin: [['/', 'الرئيسية'], ['/structure', 'الصفوف والمواد'], ['/teachers', 'المدرسون'], ['/users', 'المستخدمون'], ['/reports', 'التقارير']],
  teacher: [['/', 'الرئيسية'], ['/questions', 'بنك الأسئلة'], ['/exams', 'الامتحانات'], ['/lessons', 'الشرح والفيديوهات'], ['/cards', 'الفلاش كارد']],
  student: [['/', 'الرئيسية'], ['/exams', 'الامتحانات'], ['/revise', 'المراجعة'], ['/practice', 'تدريب'], ['/cards', 'فلاش كارد'], ['/progress', 'تقدمي']],
  parent: [['/', 'أبنائي'], ['/link', 'ربط ابن']]
};

// ---------- shell ----------
function shell(body, path) {
  const u = me(); const my = S.notifs.filter(n => n.userId === u.id).sort((a, b) => b.ts - a.ts);
  const unread = my.filter(n => !n.read).length;
  return `<header class="top"><div class="brand"><i></i>نبراس</div><div class="sp"></div>
  <span class="muted">${esc(u.name)} <span class="tag">${ROLE[u.role]}</span></span>
  <button class="bell" data-act="bell" aria-label="الإشعارات">🔔${unread ? `<b>${unread}</b>` : ''}</button>
  <button class="btn alt sm" data-act="logout">خروج</button></header>
  ${bell ? `<div class="drop">${my.slice(0, 12).map(n => `<p>${esc(n.text)}<br><small class="muted">${fmt(n.ts)}</small></p>`).join('') || '<p class="muted">لا توجد إشعارات</p>'}</div>` : ''}
  <nav class="tabs">${tabs[u.role].map(([p, t]) => `<a href="#${p}" class="${path === p ? 'on' : ''}">${t}</a>`).join('')}</nav>
  <main>${body}</main>`;
}
function pub(body) { return `<header class="top"><a class="brand" href="#/"><i></i>نبراس</a><div class="sp"></div><a class="btn alt sm" href="#/login">دخول</a><a class="btn sm" href="#/register">حساب جديد</a></header><main>${body}</main>`; }

// ---------- router ----------
function route() {
  const path = location.hash.replace(/^#/, '') || '/';
  const u = me();
  clearInterval(timer); if (!path.startsWith('/take/')) taking = null;
  let html;
  const adminExists = cloud.enabled || S.users.some(x => x.role === 'admin');
  if (!adminExists && path !== '/setup') return location.hash = '#/setup';
  if (path === '/setup') html = pub(vSetup());
  else if (!u) html = pub(path === '/login' ? vLogin() : path === '/register' ? vRegister() : vLanding());
  else if (path === '/login' || path === '/register') return location.hash = '#/';
  else html = shell(viewFor(u, path), path.split('/').slice(0, 2).join('/') || '/');
  $('#app').innerHTML = html;
  if (taking) startTimer();
  window.scrollTo(0, 0);
}
function viewFor(u, path) {
  const [, a, b, c] = path.split('/');
  const r = '/' + (a || '');
  try {
    if (u.role === 'admin') return ({ '/': vAdminHome, '/structure': vStructure, '/teachers': vTeachers, '/users': vUsers, '/reports': vReports })[r]?.() ?? nf();
    if (u.role === 'teacher') {
      if (a === 'exam' && c === 'results') return vExamResults(b);
      return ({ '/': vTeacherHome, '/questions': vQuestions, '/exams': vTExams, '/lessons': vLessons, '/cards': vCards })[r]?.() ?? nf();
    }
    if (u.role === 'student') {
      if (a === 'take') return vTake(b);
      if (a === 'result') return vResult(b);
      if (a === 'practice' && b) return vPracticeRun(b);
      if (a === 'cards' && b) return vCardRun(b);
      return ({ '/': vStudentHome, '/exams': vSExams, '/revise': vRevise, '/practice': vPracticePick, '/cards': vCardPick, '/progress': vProgress })[r]?.() ?? nf();
    }
    if (u.role === 'parent') return ({ '/': vParentHome, '/link': vLink })[r]?.() ?? nf();
  } catch (e) { console.error(e); return `<div class="card">حصل خطأ في عرض الصفحة.</div>`; }
}
const nf = () => `<div class="card empty">الصفحة غير موجودة</div>`;
const empty = t => `<div class="card empty">${t}</div>`;
const subjName = id => { const s = by(S.subjects, id); return s ? s.name : '-'; };
const gradeName = id => by(S.grades, id)?.name || '-';
const subjOpts = (list, sel) => list.map(s => `<option value="${s.id}" ${s.id === sel ? 'selected' : ''}>${esc(s.name)} - ${esc(gradeName(s.gradeId))}</option>`).join('');

// ---------- public ----------
function vLanding() {
  return `<section class="hero"><h1>امتحانات ومراجعة المدرسة في مكان واحد</h1>
  <p>امتحانات إلكترونية بتصحيح فوري، شرح بالفيديو، تدريب على الأسئلة وفلاش كارد، ومتابعة لولي الأمر.</p>
  <a class="btn" href="#/register">ابدأ الآن</a> <a class="btn alt" href="#/login">عندي حساب</a></section>
  <div class="grid">${[['📝', 'امتحانات بوقت محدد', 'ترتيب عشوائي، مؤقت، وتسليم تلقائي عند انتهاء الوقت.'], ['⚡', 'تصحيح فوري', 'الاختيار من متعدد والصح والخطأ والإجابات القصيرة تتصحح لوحدها.'], ['🎬', 'شرح وفيديوهات', 'المدرس يرفع روابط فيديو وملخصات لكل مادة.'], ['🧠', 'فلاش كارد', 'مراجعة بنظام التكرار المتباعد.'], ['👨‍👩‍👧', 'ولي الأمر', 'يتابع نتائج ابنه وتقدمه.'], ['🏫', 'إدارة المدرسة', 'الصفوف والمواد والمدرسين والتقارير.']].map(([i, t, d]) => `<div class="card"><div style="font-size:1.8rem">${i}</div><b>${t}</b><p class="muted">${d}</p></div>`).join('')}</div>`;
}
function vSetup() {
  if (cloud.enabled) return `<div class="card auth"><h1>إنشاء حساب المدير</h1><p>أول حساب مدير يتم إنشاؤه من Firebase Console (الخطوات في ملف DEPLOY.md). بعدها يدخل المدير من صفحة الدخول.</p><a class="btn" href="#/login">تسجيل الدخول</a></div>`;
  if (S.users.some(x => x.role === 'admin')) { location.hash = '#/'; return ''; }
  return `<div class="card auth"><h1>إنشاء حساب المدير</h1><p class="muted">أول حساب يتم إنشاؤه هو المدير. اختر كلمة مرور قوية.</p>
  <form data-form="setup"><label>الاسم</label><input name="name" required><label>البريد الإلكتروني</label><input name="email" type="email" required>
  <label>كلمة المرور (8 أحرف على الأقل)</label><input name="pass" type="password" minlength="8" required><br><br><button class="btn">إنشاء</button></form></div>`;
}
function vLogin() {
  return `<div class="card auth"><h1>تسجيل الدخول</h1><form data-form="login"><label>البريد الإلكتروني</label><input name="email" type="email" required>
  <label>كلمة المرور</label><input name="pass" type="password" required><br><br><button class="btn">دخول</button> <a href="#/register">حساب جديد</a></form></div>`;
}
function vRegister() {
  return `<div class="card auth"><h1>حساب جديد</h1><form data-form="register">
  <label>أنا</label><select name="role" data-chg="regrole"><option value="student">طالب</option><option value="parent">ولي أمر</option><option value="teacher">مدرس</option></select>
  <label>الاسم</label><input name="name" required><label>البريد الإلكتروني</label><input name="email" type="email" required>
  <label>كلمة المرور (8 أحرف على الأقل)</label><input name="pass" type="password" minlength="8" required>
  <div id="r-student"><label>الصف</label><select name="gradeId">${S.grades.map(g => `<option value="${g.id}">${esc(g.name)}</option>`).join('')}</select></div>
  <div id="r-parent" hidden><label>كود الطالب (6 أرقام)</label><input name="code" inputmode="numeric" maxlength="6"></div>
  <div id="r-teacher" hidden><label>المواد التي تدرسها</label>${S.subjects.map(s => `<label class="opt"><input type="checkbox" name="subj" value="${s.id}"> ${esc(s.name)} - ${esc(gradeName(s.gradeId))}</label>`).join('') || '<p class="muted">لم يضف المدير مواد بعد.</p>'}<p class="muted">حساب المدرس يحتاج موافقة المدير.</p></div>
  <br><button class="btn">إنشاء الحساب</button></form></div>`;
}

// ---------- admin ----------
function vAdminHome() {
  const c = r => S.users.filter(u => u.role === r && u.status === 'active').length;
  const pend = S.users.filter(u => u.role === 'teacher' && u.status === 'pending').length;
  return `<h1>لوحة المدير</h1><div class="grid">${[['الطلاب', c('student')], ['المدرسون', c('teacher')], ['أولياء الأمور', c('parent')], ['الامتحانات', S.exams.length], ['الأسئلة', S.questions.length], ['طلبات مدرسين', pend]].map(([t, n]) => `<div class="card stat"><span class="muted">${t}</span><b>${n}</b></div>`).join('')}</div>
  ${pend ? `<div class="card">فيه ${pend} مدرس منتظر الموافقة. <a href="#/teachers">مراجعة</a></div>` : ''}
  ${!S.grades.length ? `<div class="card">ابدأ بإضافة الصفوف والمواد من <a href="#/structure">هنا</a>.</div>` : ''}`;
}
function vStructure() {
  return `<h1>الصفوف والمواد</h1><div class="grid"><div class="card"><h2>صف جديد</h2><form data-form="grade" class="row"><input name="name" placeholder="مثال: الصف الثاني الثانوي" required><button class="btn">إضافة</button></form>
  ${S.grades.map(g => `<p>${esc(g.name)} <button class="btn bad sm" data-act="delgrade" data-id="${g.id}">حذف</button></p>`).join('')}</div>
  <div class="card"><h2>مادة جديدة</h2><form data-form="subject"><label>الصف</label><select name="gradeId" required>${S.grades.map(g => `<option value="${g.id}">${esc(g.name)}</option>`).join('')}</select>
  <label>اسم المادة</label><input name="name" required><br><br><button class="btn">إضافة</button></form>
  ${S.subjects.map(s => `<p>${esc(s.name)} <span class="tag">${esc(gradeName(s.gradeId))}</span> <button class="btn bad sm" data-act="delsubj" data-id="${s.id}">حذف</button></p>`).join('')}</div></div>
  <div class="card"><h2>استيراد طلاب (CSV)</h2><p class="muted">كل سطر: الاسم,البريد,كلمة المرور,اسم الصف (مطابق للصف المضاف). يمكن لصق من Excel بعد حفظه CSV.</p>
  <form data-form="import"><textarea name="csv" placeholder="أحمد علي,ahmed@example.com,Pass12345,الصف الأول الثانوي"></textarea><br><button class="btn">استيراد</button></form></div>`;
}
function vTeachers() {
  const t = S.users.filter(u => u.role === 'teacher');
  return `<h1>المدرسون</h1><div class="card tbl"><table><tr><th>الاسم</th><th>البريد</th><th>المواد</th><th>الحالة</th><th></th></tr>
  ${t.map(u => `<tr><td>${esc(u.name)}</td><td>${esc(u.email)}</td><td>${(u.subjectIds || []).map(subjName).map(esc).join('، ') || '-'}</td><td><span class="tag ${u.status === 'active' ? 'g' : 'w'}">${u.status === 'active' ? 'مفعل' : 'منتظر'}</span></td>
  <td>${u.status === 'pending' ? `<button class="btn sm" data-act="approve" data-id="${u.id}">قبول</button> ` : ''}<button class="btn bad sm" data-act="deluser" data-id="${u.id}">حذف</button></td></tr>`).join('') || '<tr><td colspan=5 class="empty">لا يوجد مدرسون</td></tr>'}</table></div>`;
}
function vUsers() {
  return `<h1>المستخدمون</h1><div class="card tbl"><table><tr><th>الاسم</th><th>الدور</th><th>البريد</th><th>الصف / الكود</th><th></th></tr>
  ${S.users.filter(u => u.role !== 'admin').map(u => `<tr><td>${esc(u.name)}</td><td>${ROLE[u.role]}</td><td>${esc(u.email)}</td><td>${u.role === 'student' ? `${esc(gradeName(u.gradeId))} / ${u.code}` : ''}</td><td><button class="btn bad sm" data-act="deluser" data-id="${u.id}">حذف</button></td></tr>`).join('') || '<tr><td colspan=5 class="empty">لا يوجد مستخدمون</td></tr>'}</table></div>`;
}
function vReports() {
  const rows = S.exams.map(e => { const a = S.attempts.filter(x => x.examId === e.id && x.status !== 'inprogress'); const avg = a.length ? Math.round(a.reduce((s, x) => s + D.pct(x), 0) / a.length) : null; return `<tr><td>${esc(e.title)}</td><td>${esc(subjName(e.subjectId))}</td><td>${a.length}</td><td>${avg === null ? '-' : avg + '%'}</td></tr>`; });
  return `<h1>التقارير</h1><div class="card tbl"><table><tr><th>الامتحان</th><th>المادة</th><th>عدد المسلمين</th><th>المتوسط</th></tr>${rows.join('') || '<tr><td colspan=4 class="empty">لا توجد امتحانات</td></tr>'}</table></div><button class="btn alt" data-act="print">طباعة</button>`;
}

// ---------- teacher ----------
const mySubjects = () => { const u = me(); return S.subjects.filter(s => (u.subjectIds || []).includes(s.id)); };
function noSubj() { return empty('لم يتم ربط مواد بحسابك. تواصل مع المدير.'); }
function vTeacherHome() {
  const u = me(); const ex = S.exams.filter(e => e.teacherId === u.id);
  const pend = S.attempts.filter(a => a.status === 'submitted' && ex.some(e => e.id === a.examId)).length;
  return `<h1>أهلا ${esc(u.name)}</h1><div class="grid">${[['أسئلتي', S.questions.filter(q => q.teacherId === u.id).length], ['امتحاناتي', ex.length], ['دروس وفيديوهات', S.lessons.filter(l => l.teacherId === u.id).length], ['مقالي منتظر التصحيح', pend]].map(([t, n]) => `<div class="card stat"><span class="muted">${t}</span><b>${n}</b></div>`).join('')}</div>`;
}
function vQuestions() {
  const subs = mySubjects(); if (!subs.length) return noSubj();
  const qs = S.questions.filter(q => q.teacherId === me().id);
  return `<h1>بنك الأسئلة</h1><div class="card"><form data-form="question"><div class="row"><div><label>المادة</label><select name="subjectId">${subjOpts(subs)}</select></div>
  <div><label>النوع</label><select name="type" data-chg="qtype">${Object.entries(QT).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></div>
  <div><label>الدرجة</label><input name="points" type="number" min="1" value="1"></div></div>
  <label>الموضوع / الدرس (اختياري)</label><input name="topic"><label>نص السؤال</label><textarea name="text" required></textarea>
  <div id="q-mcq">${[0, 1, 2, 3].map(i => `<label>الاختيار ${i + 1}</label><input name="o${i}">`).join('')}<label>الإجابة الصحيحة</label><select name="mcqAns">${[1, 2, 3, 4].map((n, i) => `<option value="${i}">الاختيار ${n}</option>`).join('')}</select></div>
  <div id="q-tf" hidden><label>الإجابة الصحيحة</label><select name="tfAns"><option value="true">صح</option><option value="false">خطأ</option></select></div>
  <div id="q-short" hidden><label>الإجابة الصحيحة (يمكن أكثر من إجابة مقبولة تفصلها |)</label><input name="shortAns"></div>
  <br><button class="btn">حفظ السؤال</button></form></div>
  <div class="card tbl"><table><tr><th>السؤال</th><th>النوع</th><th>المادة</th><th>درجة</th><th></th></tr>${qs.map(q => `<tr><td>${esc(q.text.slice(0, 90))}</td><td>${QT[q.type]}</td><td>${esc(subjName(q.subjectId))}</td><td>${q.points}</td><td><button class="btn bad sm" data-act="delq" data-id="${q.id}">حذف</button></td></tr>`).join('') || '<tr><td colspan=5 class="empty">لا توجد أسئلة بعد</td></tr>'}</table></div>`;
}
function vTExams() {
  const subs = mySubjects(); if (!subs.length) return noSubj();
  const me_ = me(); const ex = S.exams.filter(e => e.teacherId === me_.id);
  const q = S.questions.filter(x => x.teacherId === me_.id);
  return `<h1>الامتحانات</h1><div class="card"><h2>امتحان جديد</h2><form data-form="exam"><div class="row"><div><label>العنوان</label><input name="title" required></div>
  <div><label>المادة</label><select name="subjectId" data-chg="examsubj">${subjOpts(subs)}</select></div></div>
  <div class="row"><div><label>المدة (دقيقة)</label><input name="duration" type="number" min="1" value="30"></div><div><label>يبدأ</label><input name="start" type="datetime-local" required></div><div><label>ينتهي</label><input name="end" type="datetime-local" required></div></div>
  <label class="opt"><input type="checkbox" name="shuffle" checked> ترتيب عشوائي للأسئلة</label>
  <label class="opt"><input type="checkbox" name="showAns" checked> إظهار الإجابات الصحيحة بعد التسليم</label>
  <label>اختر الأسئلة</label><div id="exam-q">${examQList(q, subs[0].id)}</div><br><button class="btn">نشر الامتحان</button></form></div>
  <div class="card tbl"><table><tr><th>الامتحان</th><th>المادة</th><th>الوقت</th><th>مسلّم</th><th></th></tr>${ex.map(e => `<tr><td>${esc(e.title)}</td><td>${esc(subjName(e.subjectId))}</td><td>${fmt(e.start)}<br>${fmt(e.end)}</td><td>${S.attempts.filter(a => a.examId === e.id && a.status !== 'inprogress').length}</td><td><a class="btn alt sm" href="#/exam/${e.id}/results">النتائج</a> <button class="btn bad sm" data-act="delexam" data-id="${e.id}">حذف</button></td></tr>`).join('') || '<tr><td colspan=5 class="empty">لا توجد امتحانات</td></tr>'}</table></div>`;
}
const examQList = (qs, sid) => { const l = qs.filter(q => q.subjectId === sid); return l.map(q => `<label class="opt"><input type="checkbox" name="qids" value="${q.id}"> ${esc(q.text.slice(0, 80))} <span class="tag">${QT[q.type]}</span> <span class="muted">${q.points} د</span></label>`).join('') || '<p class="muted">لا توجد أسئلة لهذه المادة. أضفها من بنك الأسئلة.</p>'; };
function vExamResults(id) {
  const e = by(S.exams, id); if (!e || e.teacherId !== me().id) return nf();
  const at = S.attempts.filter(a => a.examId === id && a.status !== 'inprogress');
  const manual = at.filter(a => a.status === 'submitted');
  return `<h1>نتائج: ${esc(e.title)}</h1><div class="card tbl"><table><tr><th>الطالب</th><th>الدرجة</th><th>النسبة</th><th>الحالة</th></tr>${at.map(a => `<tr><td>${esc(by(S.users, a.studentId)?.name)}</td><td>${a.total}/${a.max}</td><td>${D.pct(a)}%</td><td>${a.status === 'graded' ? '<span class="tag g">مصحح</span>' : '<span class="tag w">ينتظر تصحيح</span>'}</td></tr>`).join('') || '<tr><td colspan=4 class="empty">لم يسلم أحد</td></tr>'}</table></div>
  ${manual.map(a => `<div class="card"><h2>تصحيح: ${esc(by(S.users, a.studentId)?.name)}</h2><form data-form="manual" data-id="${a.id}">${e.questionIds.map(qid => by(S.questions, qid)).filter(q => q && q.type === 'essay').map(q => `<p><b>${esc(q.text)}</b></p><p class="card">${esc(a.answers[q.id] || '(لم يجب)')}</p><label>الدرجة (من ${q.points})</label><input type="number" name="s_${q.id}" min="0" max="${q.points}" value="0" required>`).join('')}<br><button class="btn">اعتماد الدرجات</button></form></div>`).join('')}`;
}
const ytId = u => { const m = String(u).match(/(?:youtu\.be\/|v=|embed\/|shorts\/)([\w-]{11})/); return m && m[1]; };
function videoHtml(u) {
  if (!u) return ''; const y = ytId(u);
  if (y) return `<div style="position:relative;padding-top:56%;margin:10px 0"><iframe src="https://www.youtube-nocookie.com/embed/${y}" style="position:absolute;inset:0;width:100%;height:100%;border:0;border-radius:12px" allowfullscreen loading="lazy" title="فيديو الشرح"></iframe></div>`;
  if (/\.(mp4|webm)(\?|$)/i.test(u)) return `<video controls style="width:100%;border-radius:12px" src="${esc(u)}"></video>`;
  return `<p><a class="btn alt sm" target="_blank" rel="noopener noreferrer" href="${esc(u)}">فتح الفيديو</a></p>`;
}
const safeUrl = u => { try { const x = new URL(u); return /^https?:$/.test(x.protocol) ? x.href : ''; } catch { return ''; } };
function vLessons() {
  const subs = mySubjects(); if (!subs.length) return noSubj();
  const ls = S.lessons.filter(l => l.teacherId === me().id);
  return `<h1>الشرح والفيديوهات</h1><div class="card"><form data-form="lesson"><div class="row"><div><label>المادة</label><select name="subjectId">${subjOpts(subs)}</select></div><div><label>العنوان</label><input name="title" required></div></div>
  <label>رابط فيديو (يوتيوب أو mp4، اختياري)</label><input name="video" type="url" placeholder="https://youtu.be/..."><label>ملخص / شرح</label><textarea name="body"></textarea><br><button class="btn">نشر</button></form></div>
  ${ls.map(l => `<div class="card"><b>${esc(l.title)}</b> <span class="tag">${esc(subjName(l.subjectId))}</span> <button class="btn bad sm" data-act="dellesson" data-id="${l.id}">حذف</button></div>`).join('')}`;
}
function vCards() {
  const u = me();
  if (u.role === 'teacher') {
    const subs = mySubjects(); if (!subs.length) return noSubj();
    const cs = S.cards.filter(c => c.teacherId === u.id);
    return `<h1>الفلاش كارد</h1><div class="card"><form data-form="card"><label>المادة</label><select name="subjectId">${subjOpts(subs)}</select><label>الوجه الأمامي (سؤال)</label><input name="front" required><label>الوجه الخلفي (إجابة)</label><input name="back" required><br><br><button class="btn">إضافة</button></form></div>
    <div class="card tbl"><table>${cs.map(c => `<tr><td>${esc(c.front)}</td><td>${esc(c.back)}</td><td>${esc(subjName(c.subjectId))}</td><td><button class="btn bad sm" data-act="delcard" data-id="${c.id}">حذف</button></td></tr>`).join('') || '<tr><td class="empty">لا توجد كروت</td></tr>'}</table></div>`;
  }
}

// ---------- student ----------
const mySubs = () => S.subjects.filter(s => s.gradeId === me().gradeId);
const myExams = () => S.exams.filter(e => e.gradeId === me().gradeId);
const attemptOf = (eid, sid) => S.attempts.find(a => a.examId === eid && a.studentId === sid);
function examState(e, u) {
  const a = attemptOf(e.id, u.id), now = Date.now();
  if (a && a.status !== 'inprogress') return { k: 'done', a };
  if (now < e.start) return { k: 'soon' }; if (now > e.end && !(a && a.status === 'inprogress')) return { k: 'closed' };
  return { k: a ? 'resume' : 'open', a };
}
function vStudentHome() {
  const u = me(); const ex = myExams(); const done = S.attempts.filter(a => a.studentId === u.id && a.status !== 'inprogress');
  const avg = done.length ? Math.round(done.reduce((s, a) => s + D.pct(a), 0) / done.length) : 0;
  const open = ex.filter(e => ['open', 'resume'].includes(examState(e, u).k));
  return `<h1>أهلا ${esc(u.name)}</h1><div class="grid"><div class="card stat"><span class="muted">امتحانات متاحة</span><b>${open.length}</b></div><div class="card stat"><span class="muted">امتحانات سلّمتها</span><b>${done.length}</b></div><div class="card stat"><span class="muted">متوسطي</span><b>${avg}%</b></div></div>
  <div class="card"><b>كودي لولي الأمر:</b> <span class="tag" style="font-size:1.1rem">${u.code}</span></div>
  <h2>امتحانات متاحة الآن</h2>${open.map(e => `<div class="card row"><div><b>${esc(e.title)}</b><br><span class="muted">${esc(subjName(e.subjectId))} - ${e.duration} دقيقة - ينتهي ${fmt(e.end)}</span></div><a class="btn" href="#/take/${e.id}">${examState(e, u).k === 'resume' ? 'أكمل' : 'ابدأ'}</a></div>`).join('') || empty('لا توجد امتحانات متاحة')}`;
}
function vSExams() {
  const u = me(); const L = { soon: ['w', 'لم يبدأ'], closed: ['b', 'انتهى'], open: ['g', 'متاح'], resume: ['g', 'جاري'], done: ['', 'تم'] };
  return `<h1>الامتحانات</h1>${myExams().map(e => { const s = examState(e, u); const [c, t] = L[s.k]; return `<div class="card row"><div><b>${esc(e.title)}</b> <span class="tag ${c}">${t}</span><br><span class="muted">${esc(subjName(e.subjectId))} - ${e.duration} دقيقة<br>${fmt(e.start)} إلى ${fmt(e.end)}</span></div>
  ${['open', 'resume'].includes(s.k) ? `<a class="btn" href="#/take/${e.id}">${s.k === 'open' ? 'ابدأ' : 'أكمل'}</a>` : s.k === 'done' ? `<a class="btn alt" href="#/result/${s.a.id}">النتيجة ${D.pct(s.a)}%</a>` : ''}</div>`; }).join('') || empty('لا توجد امتحانات لصفك')}`;
}
function vTake(eid) {
  const u = me(); if (cloud.enabled && !(cloud.ready.attempts && cloud.ready.exams && cloud.ready.questions)) return empty('جاري التحميل...');
  const e = by(S.exams, eid); if (!e || e.gradeId !== u.gradeId) return nf();
  const st = examState(e, u); if (!['open', 'resume'].includes(st.k)) return empty('الامتحان غير متاح الآن.');
  let a = st.a;
  if (!a) { const order = e.shuffle ? D.shuffle(e.questionIds) : e.questionIds; a = { id: e.id + '_' + u.id, examId: e.id, studentId: u.id, teacherId: e.teacherId, startedAt: Date.now(), order, answers: {}, scores: {}, status: 'inprogress' }; S.attempts.push(a); D.save(); }
  const endAt = Math.min(a.startedAt + e.duration * 60000, Math.max(e.end, a.startedAt + e.duration * 60000));
  taking = { a, e, endAt };
  const qs = a.order.map(id => by(S.questions, id)).filter(Boolean);
  return `<div class="timer" id="timer"><span>${esc(e.title)}</span><span id="tleft">--:--</span></div>
  <form data-form="submitexam">${qs.map((q, i) => `<div class="card"><b>${i + 1}. ${esc(q.text)}</b> <span class="muted">(${q.points} د)</span>${qInput(q, a.answers[q.id])}</div>`).join('')}
  <button class="btn">تسليم الامتحان</button></form>`;
}
function qInput(q, v) {
  if (q.type === 'mcq') return q.options.map((o, i) => `<label class="opt ${String(v) === String(i) ? 'sel' : ''}"><input type="radio" name="q_${q.id}" value="${i}" ${String(v) === String(i) ? 'checked' : ''} data-chg="ans"> ${esc(o)}</label>`).join('');
  if (q.type === 'tf') return ['true', 'false'].map(x => `<label class="opt ${String(v) === x ? 'sel' : ''}"><input type="radio" name="q_${q.id}" value="${x}" ${String(v) === x ? 'checked' : ''} data-chg="ans"> ${x === 'true' ? 'صح' : 'خطأ'}</label>`).join('');
  return q.type === 'short' ? `<input name="q_${q.id}" value="${esc(v || '')}" data-chg="ans">` : `<textarea name="q_${q.id}" data-chg="ans">${esc(v || '')}</textarea>`;
}
function startTimer() {
  const tick = () => { const left = taking.endAt - Date.now(); const el = $('#tleft'); if (!el) return; const s = Math.max(0, Math.floor(left / 1000)); el.textContent = String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); $('#timer').classList.toggle('low', s < 60); if (left <= 0) { clearInterval(timer); finishExam(true); } };
  tick(); timer = setInterval(tick, 1000);
}
function finishExam(auto) {
  if (!taking) return; const { a } = taking; collect(a); D.gradeAttempt(a); a.submittedAt = Date.now();
  const e = taking.e; const u = me();
  D.notify(u.id, `تم تسليم امتحان ${e.title}${a.status === 'graded' ? ` - نتيجتك ${D.pct(a)}%` : ' - في انتظار تصحيح الأسئلة المقالية'}`);
  if (a.status === 'submitted') D.notify(e.teacherId, `${u.name} سلّم ${e.title} وفيه أسئلة مقالية تنتظر التصحيح`);
  D.save(); taking = null; clearInterval(timer);
  for (const p of S.users.filter(x => x.role === 'parent' && (x.childIds || []).includes(u.id))) { D.notify(p.id, `${u.name} سلّم امتحان ${e.title}`); } D.save();
  toast(auto ? 'انتهى الوقت وتم التسليم تلقائيا' : 'تم التسليم'); location.hash = '#/result/' + a.id;
}
function collect(a) { const f = document.querySelector('form[data-form=submitexam]'); if (!f) return; const fd = new FormData(f); for (const q of a.order) { const v = fd.get('q_' + q); if (v !== null) a.answers[q] = v; } D.save(); }
function vResult(id) {
  const a = by(S.attempts, id); const u = me(); if (!a || (a.studentId !== u.id)) return nf();
  return resultView(a);
}
function resultView(a) {
  const e = by(S.exams, a.examId); const done = a.status === 'graded';
  return `<h1>${esc(e.title)}</h1><div class="card stat"><span class="muted">${done ? 'درجتك' : 'درجة مبدئية (المقالي لم يصحح بعد)'}</span><b>${a.total}/${a.max} (${D.pct(a)}%)</b><div class="bar"><i style="width:${D.pct(a)}%"></i></div></div>
  ${e.questionIds.map((id, i) => { const q = by(S.questions, id); if (!q) return ''; const ans = a.answers[id]; const sc = a.scores[id] ?? 0; const ok = sc >= q.points;
    let body = '';
    if (q.type === 'mcq') body = q.options.map((o, j) => `<div class="opt ${j == q.answer ? 'right' : String(ans) === String(j) ? 'wrong' : ''}">${esc(o)}</div>`).join('');
    else if (q.type === 'tf') body = `<p>إجابتك: ${ans === undefined ? '-' : ans === 'true' ? 'صح' : 'خطأ'}</p>${e.showAns ? `<p>الصحيح: ${String(q.answer) === 'true' ? 'صح' : 'خطأ'}</p>` : ''}`;
    else body = `<p>إجابتك: ${esc(ans || '-')}</p>${q.type === 'short' && e.showAns ? `<p>الصحيح: ${esc(String(q.answer).split('|')[0])}</p>` : ''}`;
    return `<div class="card"><b>${i + 1}. ${esc(q.text)}</b> <span class="tag ${ok ? 'g' : sc > 0 ? 'w' : 'b'}">${sc}/${q.points}</span>${body}</div>`; }).join('')}
  <a class="btn alt" href="#/exams">رجوع</a>`;
}
function vRevise() {
  const subs = mySubs(); const ls = S.lessons.filter(l => subs.some(s => s.id === l.subjectId));
  return `<h1>المراجعة</h1>${subs.map(s => { const l = ls.filter(x => x.subjectId === s.id); return `<h2>${esc(s.name)}</h2>${l.map(x => `<div class="card"><b>${esc(x.title)}</b> <small class="muted">${esc(by(S.users, x.teacherId)?.name || '')}</small>${videoHtml(safeUrl(x.video))}<p style="white-space:pre-wrap">${esc(x.body)}</p></div>`).join('') || '<p class="muted">لا يوجد شرح بعد</p>'}`; }).join('') || empty('لا توجد مواد لصفك بعد')}`;
}
function vPracticePick() {
  prac = null;
  return `<h1>تدريب</h1><p class="muted">10 أسئلة عشوائية من بنك الأسئلة مع تصحيح فوري.</p>${mySubs().map(s => `<div class="card row"><b>${esc(s.name)}</b><span class="muted">${S.questions.filter(q => q.subjectId === s.id && q.type !== 'essay').length} سؤال</span><a class="btn" href="#/practice/${s.id}">ابدأ</a></div>`).join('') || empty('لا توجد مواد')}`;
}
let prac = null;
function vPracticeRun(sid) {
  if (cloud.enabled && !cloud.ready.questions) return empty('جاري التحميل...');
  if (!prac || prac.sid !== sid) { const pool = S.questions.filter(q => q.subjectId === sid && q.type !== 'essay'); prac = { sid, qs: D.shuffle(pool).slice(0, 10), i: 0, right: 0, shown: false, pick: null }; }
  if (!prac.done && !prac.qs.length) { prac = null; return empty('لا توجد أسئلة تدريب لهذه المادة بعد.'); }
  if (prac.done) return `<div class="card stat"><h1>خلصت التدريب</h1><b>${prac.right}/${prac.total}</b><br><button class="btn" data-act="pagain">مرة تانية</button> <a class="btn alt" href="#/practice">رجوع</a></div>`;
  if (prac.i >= prac.qs.length) { S.practice.push({ id: D.uid('p'), studentId: me().id, subjectId: sid, right: prac.right, total: prac.qs.length, ts: Date.now() }); D.save(); prac = { sid, done: true, right: prac.right, total: prac.qs.length }; return vPracticeRun(sid); }
  const q = prac.qs[prac.i];
  let opts;
  if (q.type === 'tf' || q.type === 'mcq') { const list = q.type === 'tf' ? [['true', 'صح'], ['false', 'خطأ']] : q.options.map((o, i) => [String(i), o]); opts = list.map(([v, t]) => `<button type="button" class="opt ${prac.shown ? (String(q.answer) === v ? 'right' : prac.pick === v ? 'wrong' : '') : ''}" style="width:100%;text-align:right" data-act="pans" data-id="${v}" ${prac.shown ? 'disabled' : ''}>${esc(t)}</button>`).join(''); }
  else opts = `<form data-form="pshort"><input name="a" required ${prac.shown ? 'disabled' : ''}><br><br>${prac.shown ? `<p>الصحيح: ${esc(String(q.answer).split('|')[0])}</p>` : '<button class="btn">تأكيد</button>'}</form>`;
  return `<div class="bar"><i style="width:${(prac.i / prac.qs.length) * 100}%"></i></div><div class="card"><b>${prac.i + 1}/${prac.qs.length}. ${esc(q.text)}</b>${opts}${prac.shown ? `<br><button class="btn" data-act="pnext">التالي</button>` : ''}</div>`;
}
function vCardPick() {
  return `<h1>فلاش كارد</h1>${mySubs().map(s => { const n = S.cards.filter(c => c.subjectId === s.id); const due = n.filter(isDue).length; return `<div class="card row"><b>${esc(s.name)}</b><span class="muted">${n.length} كارت - ${due} مستحق</span><a class="btn" href="#/cards/${s.id}">راجع</a></div>`; }).join('') || empty('لا توجد مواد')}`;
}
const INTERVAL = [0, 1, 2, 4, 8, 16];
const cpKey = c => me().id + '_' + c.id;
const isDue = c => { const p = S.cardProg[cpKey(c)]; return !p || p.due <= Date.now(); };
let cardUI = { flip: false };
function vCardRun(sid) {
  const due = S.cards.filter(c => c.subjectId === sid && isDue(c)); if (!due.length) return `<div class="card empty">خلصت كل كروت اليوم. ارجع بكرة.<br><br><a class="btn alt" href="#/cards">رجوع</a></div>`;
  const c = due[0];
  return `<p class="muted">باقي ${due.length}</p><div class="card flip" data-act="flip">${esc(cardUI.flip ? c.back : c.front)}</div>
  ${cardUI.flip ? `<div class="row"><button class="btn bad" data-act="cknow" data-id="${c.id}" data-v="0">مش فاكرها</button><button class="btn" data-act="cknow" data-id="${c.id}" data-v="1">فاكرها</button></div>` : '<p class="muted" style="text-align:center">اضغط على الكارت لقلبه</p>'}`;
}
function vProgress() {
  const u = me(); const at = S.attempts.filter(a => a.studentId === u.id && a.status !== 'inprogress');
  return progressTable(u, at);
}
function progressTable(u, at) {
  const subs = S.subjects.filter(s => s.gradeId === u.gradeId);
  const rows = subs.map(s => { const a = at.filter(x => by(S.exams, x.examId)?.subjectId === s.id); const avg = a.length ? Math.round(a.reduce((t, x) => t + D.pct(x), 0) / a.length) : null; const p = S.practice.filter(x => x.studentId === u.id && x.subjectId === s.id); const pr = p.reduce((t, x) => t + x.right, 0), pt = p.reduce((t, x) => t + x.total, 0);
    return `<tr><td>${esc(s.name)}</td><td>${a.length}</td><td>${avg === null ? '-' : `<div class="bar"><i style="width:${avg}%"></i></div>${avg}%`}</td><td>${pt ? Math.round((pr / pt) * 100) + '%' : '-'}</td><td>${avg !== null && avg < 60 ? '<span class="tag b">محتاج مراجعة</span>' : ''}</td></tr>`; });
  return `<h1>${esc(u.name)}: التقدم</h1><div class="card tbl"><table><tr><th>المادة</th><th>امتحانات</th><th>متوسط الامتحانات</th><th>التدريب</th><th></th></tr>${rows.join('') || '<tr><td colspan=5 class="empty">لا توجد بيانات</td></tr>'}</table></div>
  <div class="card tbl"><table><tr><th>الامتحان</th><th>الدرجة</th><th></th></tr>${at.map(a => `<tr><td>${esc(by(S.exams, a.examId)?.title)}</td><td>${a.total}/${a.max} (${D.pct(a)}%)</td><td>${u.id === me().id ? `<a href="#/result/${a.id}">تفاصيل</a>` : ''}</td></tr>`).join('') || '<tr><td colspan=3 class="empty">لم يسلّم امتحانات</td></tr>'}</table></div>`;
}

// ---------- parent ----------
function vParentHome() {
  const u = me(); const kids = (u.childIds || []).map(id => by(S.users, id)).filter(Boolean);
  if (!kids.length) return empty('اربط ابنك بالكود الذي يظهر في حسابه. <br><br><a class="btn" href="#/link">ربط ابن</a>');
  return kids.map(k => progressTable(k, S.attempts.filter(a => a.studentId === k.id && a.status !== 'inprogress'))).join('');
}
function vLink() {
  return `<h1>ربط ابن</h1><div class="card"><form data-form="link"><label>كود الطالب (6 أرقام)</label><input name="code" inputmode="numeric" maxlength="6" required><br><br><button class="btn">ربط</button></form></div>`;
}

// ---------- events ----------
const fdv = f => Object.fromEntries(new FormData(f));
const forms = {
  async setup(f) { const d = fdv(f); if (S.users.some(u => u.role === 'admin')) return; const salt = D.uid('s'); const u = { id: D.uid('u'), role: 'admin', name: d.name.trim(), email: d.email.trim().toLowerCase(), salt, pass: await D.hash(d.pass, salt), status: 'active' }; S.users.push(u); S.session = u.id; D.save(); location.hash = '#/'; route(); },
  async login(f) { const d = fdv(f); if (cloud.enabled) return cloud.login(d.email.trim().toLowerCase(), d.pass); const u = S.users.find(x => x.email === d.email.trim().toLowerCase()); if (!u || u.pass !== await D.hash(d.pass, u.salt)) return toast('البريد أو كلمة المرور غير صحيحة'); if (u.status !== 'active') return toast('حسابك ينتظر موافقة المدير'); S.session = u.id; D.save(); location.hash = '#/'; route(); },
  async register(f) {
    const d = fdv(f); const email = d.email.trim().toLowerCase();
    if (cloud.enabled) {
      const u = { role: d.role, name: d.name.trim(), email, status: d.role === 'teacher' ? 'pending' : 'active' };
      if (d.role === 'student') { if (!d.gradeId) return toast('لا توجد صفوف بعد، تواصل مع المدرسة'); u.gradeId = d.gradeId; }
      if (d.role === 'parent') { const c = String(d.code || '').trim(); if (!/^\d{6}$/.test(c)) return toast('كود الطالب غير صحيح'); u.linkCode = c; }
      if (d.role === 'teacher') u.subjectIds = new FormData(f).getAll('subj');
      const made = await cloud.createAccount(email, d.pass, u); if (!made) return;
      if (d.role === 'parent') D.notify(made.childIds[0], `تم ربط ولي أمر (${u.name}) بحسابك`);
      if (d.role === 'teacher') toast('تم التسجيل. بانتظار موافقة المدير');
      D.save(); return;
    }
    if (S.users.some(u => u.email === email)) return toast('البريد مستخدم بالفعل');
    const salt = D.uid('s'); const u = { id: D.uid('u'), role: d.role, name: d.name.trim(), email, salt, pass: await D.hash(d.pass, salt), status: 'active' };
    if (d.role === 'student') { if (!d.gradeId) return toast('لا توجد صفوف بعد، تواصل مع المدرسة'); u.gradeId = d.gradeId; do { u.code = D.studentCode(); } while (S.users.some(x => x.code === u.code)); }
    if (d.role === 'parent') { const kid = S.users.find(x => x.role === 'student' && x.code === String(d.code || '').trim()); if (!kid) return toast('كود الطالب غير صحيح'); u.childIds = [kid.id]; D.notify(kid.id, `تم ربط ولي أمر (${u.name}) بحسابك`); }
    if (d.role === 'teacher') { u.subjectIds = new FormData(f).getAll('subj'); u.status = 'pending'; for (const a of S.users.filter(x => x.role === 'admin')) D.notify(a.id, `مدرس جديد ينتظر الموافقة: ${u.name}`); }
    S.users.push(u); D.save();
    if (u.status === 'pending') { toast('تم التسجيل. بانتظار موافقة المدير'); location.hash = '#/login'; } else { S.session = u.id; D.save(); location.hash = '#/'; route(); }
  },
  grade(f) { S.grades.push({ id: D.uid('g'), name: fdv(f).name.trim() }); D.save(); route(); },
  subject(f) { const d = fdv(f); S.subjects.push({ id: D.uid('s'), name: d.name.trim(), gradeId: d.gradeId }); D.save(); route(); },
  async import(f) {
    let n = 0, bad = 0; for (const line of fdv(f).csv.split(/\r?\n/)) { const [name, email, pass, gname] = line.split(',').map(x => x?.trim()); if (!name || !email || !pass) continue; const g = S.grades.find(x => x.name === gname); if (!g || pass.length < 8 || S.users.some(u => u.email === email.toLowerCase())) { bad++; continue; } if (cloud.enabled) { const made = await cloud.createAccount(email.toLowerCase(), pass, { role: 'student', name, email: email.toLowerCase(), status: 'active', gradeId: g.id }, { secondary: true }); if (made) n++; else bad++; continue; }
      const salt = D.uid('s'); let code; do { code = D.studentCode(); } while (S.users.some(x => x.code === code)); S.users.push({ id: D.uid('u'), role: 'student', name, email: email.toLowerCase(), salt, pass: await D.hash(pass, salt), status: 'active', gradeId: g.id, code }); n++; }
    D.save(); toast(`تم استيراد ${n}${bad ? `، تخطي ${bad}` : ''}`); route();
  },
  question(f) {
    const d = fdv(f); const q = { id: D.uid('q'), teacherId: me().id, subjectId: d.subjectId, gradeId: by(S.subjects, d.subjectId).gradeId, type: d.type, text: d.text.trim(), points: Math.max(1, +d.points || 1), topic: d.topic };
    if (d.type === 'mcq') { q.options = [0, 1, 2, 3].map(i => d['o' + i]?.trim()).filter(Boolean); q.answer = +d.mcqAns; if (q.options.length < 2 || q.answer >= q.options.length || !d['o' + q.answer]?.trim()) return toast('اكتب اختيارين على الأقل واختر إجابة صحيحة موجودة'); q.answer = q.options.indexOf(d['o' + q.answer].trim()); }
    if (d.type === 'tf') q.answer = d.tfAns; if (d.type === 'short') { if (!d.shortAns.trim()) return toast('اكتب الإجابة الصحيحة'); q.answer = d.shortAns.trim(); }
    S.questions.push(q); D.save(); toast('تم حفظ السؤال'); route();
  },
  exam(f) {
    const fd = new FormData(f); const d = fdv(f); const qids = fd.getAll('qids'); if (!qids.length) return toast('اختر سؤالا واحدا على الأقل');
    const start = new Date(d.start).getTime(), end = new Date(d.end).getTime(); if (!(end > start)) return toast('وقت الانتهاء لازم يكون بعد البدء');
    const sub = by(S.subjects, d.subjectId); const e = { id: D.uid('e'), title: d.title.trim(), subjectId: d.subjectId, gradeId: sub.gradeId, teacherId: me().id, questionIds: qids, duration: Math.max(1, +d.duration || 30), start, end, shuffle: !!d.shuffle, showAns: !!d.showAns };
    S.exams.push(e); for (const s of S.users.filter(x => x.role === 'student' && x.gradeId === sub.gradeId)) D.notify(s.id, `امتحان جديد: ${e.title} (${sub.name}) يبدأ ${fmt(start)}`); D.save(); toast('تم نشر الامتحان'); route();
  },
  manual(f) { const a = by(S.attempts, f.dataset.id); const d = fdv(f); const e = by(S.exams, a.examId); a.manual = a.manual || {}; for (const [k, v] of Object.entries(d)) { const qid = k.slice(2); const q = by(S.questions, qid); a.scores[qid] = Math.min(q.points, Math.max(0, +v || 0)); a.manual[qid] = true; } a.essayDone = true; D.gradeAttempt(a); D.notify(a.studentId, `تم تصحيح امتحان ${e.title}: ${D.pct(a)}%`); for (const p of S.users.filter(x => x.role === 'parent' && (x.childIds || []).includes(a.studentId))) D.notify(p.id, `تم تصحيح امتحان ${e.title}`); D.save(); toast('تم الاعتماد'); route(); },
  lesson(f) { const d = fdv(f); const v = d.video ? safeUrl(d.video) : ''; if (d.video && !v) return toast('رابط الفيديو غير صحيح'); S.lessons.push({ id: D.uid('l'), teacherId: me().id, subjectId: d.subjectId, title: d.title.trim(), video: v, body: d.body }); const sub = by(S.subjects, d.subjectId); for (const s of S.users.filter(x => x.role === 'student' && x.gradeId === sub.gradeId)) D.notify(s.id, `شرح جديد في ${sub.name}: ${d.title}`); D.save(); toast('تم النشر'); route(); },
  card(f) { const d = fdv(f); S.cards.push({ id: D.uid('c'), teacherId: me().id, subjectId: d.subjectId, front: d.front.trim(), back: d.back.trim() }); D.save(); route(); },
  submitexam() { if (confirm('تسليم الامتحان؟ لا يمكن التعديل بعد التسليم.')) finishExam(false); },
  pshort(f) { const q = prac.qs[prac.i]; prac.shown = true; prac.pick = fdv(f).a; if (D.autoScore(q, prac.pick) > 0) prac.right++; route(); },
  async link(f) { const c = fdv(f).code.trim(); const kid = cloud.enabled ? await cloud.lookupCode(c).then(k => k && { id: k.uid }) : S.users.find(x => x.role === 'student' && x.code === c); if (!kid) return toast('كود غير صحيح'); const u = me(); u.childIds = [...new Set([...(u.childIds || []), kid.id])]; u.linkCode = c; D.notify(kid.id, `تم ربط ولي أمر (${u.name}) بحسابك`); D.save(); location.hash = '#/'; route(); }
};
const rm = (arr, id) => { const i = arr.findIndex(x => x.id === id); if (i >= 0) arr.splice(i, 1); };
const acts = {
  bell() { bell = !bell; if (!bell) { S.notifs.filter(n => n.userId === me().id).forEach(n => n.read = true); D.save(); } route(); },
  logout() { bell = false; if (cloud.enabled) { cloud.logout(); location.hash = '#/'; return; } S.session = null; D.save(); location.hash = '#/'; route(); },
  print() { print(); },
  delgrade(id) { if (S.subjects.some(s => s.gradeId === id) || S.users.some(u => u.gradeId === id)) return toast('الصف عليه مواد أو طلاب، لا يمكن حذفه'); rm(S.grades, id); D.save(); route(); },
  delsubj(id) { if (S.questions.some(q => q.subjectId === id) || S.exams.some(e => e.subjectId === id)) return toast('المادة عليها أسئلة أو امتحانات'); rm(S.subjects, id); D.save(); route(); },
  approve(id) { const u = by(S.users, id); u.status = 'active'; D.notify(id, 'تمت الموافقة على حسابك، تقدر تسجل دخول'); D.save(); route(); },
  deluser(id) { if (confirm('حذف المستخدم؟')) { rm(S.users, id); S.attempts = S.attempts.filter(a => a.studentId !== id); D.save(); route(); } },
  delq(id) { if (S.exams.some(e => e.questionIds.includes(id))) return toast('السؤال مستخدم في امتحان'); rm(S.questions, id); D.save(); route(); },
  delexam(id) { if (confirm('حذف الامتحان ونتائجه؟')) { rm(S.exams, id); S.attempts = S.attempts.filter(a => a.examId !== id); D.save(); route(); } },
  dellesson(id) { rm(S.lessons, id); D.save(); route(); }, delcard(id) { rm(S.cards, id); D.save(); route(); },
  pans(v) { const q = prac.qs[prac.i]; prac.shown = true; prac.pick = v; if (String(q.answer) === v) prac.right++; route(); },
  pagain() { prac = null; route(); },
  pnext() { prac.i++; prac.shown = false; prac.pick = null; route(); },
  flip() { cardUI.flip = true; route(); },
  cknow(id, el) { const c = by(S.cards, id); const k = cpKey(c); const p = S.cardProg[k] || { box: 0 }; p.studentId = me().id; p.box = el.dataset.v === '1' ? Math.min(5, p.box + 1) : 0; p.due = el.dataset.v === '1' ? Date.now() + INTERVAL[p.box] * 86400000 : Date.now() + 60000; S.cardProg[k] = p; D.save(); cardUI.flip = false; route(); }
};
document.addEventListener('click', e => { const el = e.target.closest('[data-act]'); if (!el) return; const fn = acts[el.dataset.act]; if (fn) { e.preventDefault(); fn(el.dataset.id, el); } });
document.addEventListener('submit', e => { const f = e.target.closest('form[data-form]'); if (!f) return; e.preventDefault(); const fn = forms[f.dataset.form]; if (fn) fn(f); });
document.addEventListener('change', e => {
  const k = e.target.dataset.chg; if (!k) return;
  if (k === 'regrole') for (const r of ['student', 'parent', 'teacher']) $('#r-' + r).hidden = r !== e.target.value;
  if (k === 'qtype') for (const t of ['mcq', 'tf', 'short']) $('#q-' + t).hidden = t !== e.target.value;
  if (k === 'examsubj') $('#exam-q').innerHTML = examQList(S.questions.filter(q => q.teacherId === me().id), e.target.value);
  if (k === 'ans' && taking) { collect(taking.a); const lab = e.target.closest('.opt'); if (lab) { lab.parentElement.querySelectorAll('.opt').forEach(x => x.classList.remove('sel')); lab.classList.add('sel'); } }
});
addEventListener('hashchange', route);
let rt = null;
const hooks = {
  toast,
  session(uid) { if (!uid || /^#\/(login|register|setup)?$/.test(location.hash) || !location.hash) { if (location.hash !== '#/') { location.hash = '#/'; return; } } route(); },
  changed() {
    clearTimeout(rt);
    rt = setTimeout(() => {
      const ae = document.activeElement; if (taking || (ae && /INPUT|TEXTAREA|SELECT/.test(ae.tagName)) || !$('#app')) return;
      const dirty = [...document.querySelectorAll('form[data-form] input:not([type=checkbox]):not([type=radio]),form[data-form] textarea')].some(i => i.value && i.type !== 'number' && i.type !== 'datetime-local');
      const sel = document.querySelector('form[data-form=register] select[name=gradeId]');
      if (/^#\/(login|register)$/.test(location.hash) && !(sel && !sel.options.length && S.grades.length)) return;
      if (dirty) return; route();
    }, 150);
  }
};
if (cloud.enabled) { $('#app').innerHTML = '<main><p class="empty">جاري التحميل...</p></main>'; cloud.init(S, hooks).then(() => route()).catch(e => { console.error(e); $('#app').innerHTML = '<main><p class="empty">تعذر الاتصال بالخادم</p></main>'; }); }
else route();
