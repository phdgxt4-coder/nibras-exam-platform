// Firebase (Auth + Firestore, free Spark plan) adapter. Keeps the app's in-memory state S in sync with Firestore.
import cfg from './firebase-config.js';
export const enabled = !!cfg.apiKey;
export const ready = {};
const CDN = 'https://www.gstatic.com/firebasejs/10.14.1/';
const COLS = ['users', 'grades', 'subjects', 'questions', 'exams', 'attempts', 'lessons', 'cards', 'notifs', 'practice'];
let S, hooks, auth, db, A, F, app, subs = [], pubSubs = [], shadow = {}, pending = new Set(), subKey = '', waitTimer = null;
const sj = o => JSON.stringify(o, (k, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map(x => [x, v[x]])) : v));
const clean = o => JSON.parse(JSON.stringify(o));
COLS.concat('cardProg').forEach(c => shadow[c] = new Map());

export async function init(state, h) {
  S = state; hooks = h;
  const [ap, au, fs] = await Promise.all([import(CDN + 'firebase-app.js'), import(CDN + 'firebase-auth.js'), import(CDN + 'firebase-firestore.js')]);
  A = au; F = fs; app = ap.initializeApp(cfg);
  auth = A.getAuth(app); db = F.getFirestore(app);
  if (cfg.emulator) { A.connectAuthEmulator(auth, 'http://127.0.0.1:9199', { disableWarnings: true }); F.connectFirestoreEmulator(db, '127.0.0.1', 8181); }
  watch(F.collection(db, 'grades'), 'grades', pubSubs); watch(F.collection(db, 'subjects'), 'subjects', pubSubs);
  A.onAuthStateChanged(auth, u => onAuth(u));
  window.__ap = ap;
}
function err(e) { console.error(e); hooks.toast(msg(e)); }
function msg(e) {
  const c = e?.code || '';
  if (c.includes('invalid-credential') || c.includes('wrong-password') || c.includes('user-not-found') || c.includes('invalid-email')) return 'البريد أو كلمة المرور غير صحيحة';
  if (c.includes('email-already-in-use')) return 'البريد مستخدم بالفعل';
  if (c.includes('weak-password')) return 'كلمة المرور ضعيفة';
  if (c.includes('permission-denied')) return 'غير مسموح لك بهذه العملية';
  if (c.includes('network')) return 'مشكلة في الاتصال بالإنترنت';
  if (c.includes('too-many-requests')) return 'محاولات كثيرة، جرب بعد قليل';
  return 'حصل خطأ، حاول مرة تانية';
}
function apply(col, snap) {
  ready[col] = true;
  const arr = S[col];
  for (const ch of snap.docChanges()) {
    const id = ch.doc.id; const i = arr.findIndex(x => x.id === id);
    if (ch.type === 'removed') { if (i >= 0) arr.splice(i, 1); shadow[col].delete(id); continue; }
    const item = { ...ch.doc.data(), id }; if (i >= 0) { for (const k of Object.keys(arr[i])) if (!(k in item)) delete arr[i][k]; Object.assign(arr[i], item); } else arr.push(item); shadow[col].set(id, sj(item));
  }
}
function applyProg(snap) {
  ready.cardProg = true;
  for (const ch of snap.docChanges()) { if (ch.type === 'removed') { delete S.cardProg[ch.doc.id]; shadow.cardProg.delete(ch.doc.id); continue; } const { id, ...p } = ch.doc.data(); S.cardProg[ch.doc.id] = p; shadow.cardProg.set(ch.doc.id, sj({ ...p, id: ch.doc.id })); }
}
function watch(q, col, bag, extra) {
  bag.push(F.onSnapshot(q, snap => { if (col === 'cardProg') applyProg(snap); else apply(col, snap); extra?.(snap); if (!snap.metadata.hasPendingWrites || true) hooks.changed(col); }, e => { console.warn(col, e.code); }));
}
function stop(bag) { bag.splice(0).forEach(f => f()); }

async function onAuth(u) {
  stop(subs); subKey = ''; clearTimeout(waitTimer);
  if (!u) { for (const k of Object.keys(ready)) delete ready[k]; S.session = null; for (const c of COLS) if (c !== 'grades' && c !== 'subjects') { S[c].length = 0; shadow[c].clear(); } S.cardProg = {}; shadow.cardProg.clear(); hooks.session(null); return; }
  const uid = u.uid;
  waitTimer = setTimeout(async () => { if (!S.users.find(x => x.id === uid)) { hooks.toast('الحساب غير موجود أو تم حذفه'); await A.signOut(auth); } }, 7000);
  subs.push(F.onSnapshot(F.doc(db, 'users', uid), { includeMetadataChanges: true }, async snap => {
    if (!snap.exists() || snap.metadata.hasPendingWrites) return; // wait for the server to confirm the profile
    const item = { ...snap.data(), id: uid }; const i = S.users.findIndex(x => x.id === uid); if (i >= 0) Object.assign(S.users[i], item); else S.users.push(item); shadow.users.set(uid, sj(item));
    if (item.status !== 'active') { clearTimeout(waitTimer); hooks.toast(item.role === 'teacher' ? 'حسابك ينتظر موافقة المدير' : 'الحساب غير مفعل'); await A.signOut(auth); return; }
    clearTimeout(waitTimer);
    const key = [item.role, item.gradeId, (item.childIds || []).join(',')].join('|');
    if (key !== subKey) { subKey = key; subscribeRole(item); }
    if (S.session !== uid) { S.session = uid; hooks.session(uid); } else hooks.changed('users');
  }, e => console.warn('self', e.code)));
}
function subscribeRole(u) {
  const keep = subs.slice(0, 1); subs.splice(1).forEach(f => f()); // keep own-doc listener
  const q = (c, ...w) => F.query(F.collection(db, c), ...w);
  const W = F.where, uid = u.id;
  watch(q('exams'), 'exams', subs); watch(q('lessons'), 'lessons', subs); watch(q('cards'), 'cards', subs); watch(q('notifs', W('userId', '==', uid)), 'notifs', subs);
  if (u.role === 'admin') { for (const c of ['users', 'questions', 'attempts', 'practice']) watch(q(c), c, subs); }
  if (u.role === 'teacher') { watch(q('users', W('role', '==', 'student')), 'users', subs); watch(q('questions', W('teacherId', '==', uid)), 'questions', subs); watch(q('attempts', W('teacherId', '==', uid)), 'attempts', subs); }
  if (u.role === 'student') { watch(q('questions', W('gradeId', '==', u.gradeId)), 'questions', subs); watch(q('attempts', W('studentId', '==', uid)), 'attempts', subs); watch(q('practice', W('studentId', '==', uid)), 'practice', subs); watch(q('cardProg', W('studentId', '==', uid)), 'cardProg', subs); }
  if (u.role === 'parent') for (const k of u.childIds || []) {
    subs.push(F.onSnapshot(F.doc(db, 'users', k), s => { if (s.exists()) { const it = { ...s.data(), id: k }; const i = S.users.findIndex(x => x.id === k); if (i >= 0) S.users[i] = it; else S.users.push(it); shadow.users.set(k, sj(it)); hooks.changed('users'); } }, e => console.warn(e.code)));
    watch(q('attempts', W('studentId', '==', k)), 'attempts', subs); watch(q('practice', W('studentId', '==', k)), 'practice', subs);
  }
}

// ---- writes: push whatever changed in S since the last snapshot ----
let flushing = Promise.resolve();
export function flush() {
  if (!enabled || !db || !S.session) return;
  const ops = [];
  for (const c of COLS) {
    const local = new Map(S[c].map(x => [x.id, x]));
    for (const [id, it] of local) { const s = sj(it); if (shadow[c].get(id) !== s) { shadow[c].set(id, s); if (c === 'users' && id !== S.session && !isAdminUser()) { continue; } ops.push(['set', c, id, clean(it)]); } }
    for (const id of [...shadow[c].keys()]) if (!local.has(id)) { shadow[c].delete(id); ops.push(['del', c, id]); }
  }
  for (const [k, p] of Object.entries(S.cardProg || {})) { const it = { ...p, id: k }; const s = sj(it); if (shadow.cardProg.get(k) !== s) { shadow.cardProg.set(k, s); ops.push(['set', 'cardProg', k, clean(it)]); } }
  for (const id of [...shadow.cardProg.keys()]) if (!(id in (S.cardProg || {}))) { shadow.cardProg.delete(id); ops.push(['del', 'cardProg', id]); }
  if (!ops.length) return;
  flushing = flushing.then(async () => { for (const [t, c, id, data] of ops) { try { if (t === 'set') await F.setDoc(F.doc(db, c, id), data); else await F.deleteDoc(F.doc(db, c, id)); } catch (e) { err(e); shadow[c]?.delete(id); } } });
}
const isAdminUser = () => S.users.find(x => x.id === S.session)?.role === 'admin';
export const idle = () => flushing;

// ---- auth ----
export async function login(email, pass) { try { await A.signInWithEmailAndPassword(auth, email, pass); } catch (e) { err(e); } }
export async function logout() { await A.signOut(auth); }
export async function lookupCode(code) { try { const s = await F.getDoc(F.doc(db, 'codes', String(code))); return s.exists() ? s.data() : null; } catch (e) { return null; } }
// Creates an Auth account plus its profile (and student code). secondary=true keeps the current admin signed in (CSV import).
export async function createAccount(email, pass, u, opts = {}) {
  let a = auth, d = db, sec = null;
  if (opts.secondary) { sec = window.__ap.initializeApp(cfg, 'sec' + Date.now()); a = A.getAuth(sec); d = F.getFirestore(sec); if (cfg.emulator) { A.connectAuthEmulator(a, 'http://127.0.0.1:9199', { disableWarnings: true }); F.connectFirestoreEmulator(d, '127.0.0.1', 8181); } }
  try {
    const cred = await A.createUserWithEmailAndPassword(a, email, pass); const uid = cred.user.uid; u.id = uid;
    if (u.role === 'student') {
      let ok = false;
      for (let i = 0; i < 6 && !ok; i++) { u.code = String(Math.floor(100000 + Math.random() * 900000)); try { await F.setDoc(F.doc(d, 'codes', u.code), { uid, gradeId: u.gradeId }); ok = true; } catch (e) { if (!String(e.code).includes('permission')) throw e; } }
      if (!ok) throw new Error('code');
    }
    if (u.role === 'parent' && u.linkCode) {
      const k = await F.getDoc(F.doc(d, 'codes', u.linkCode)).catch(() => null);
      if (!k || !k.exists()) { await cred.user.delete().catch(() => {}); hooks.toast('كود الطالب غير صحيح'); return null; }
      u.childIds = [k.data().uid];
    }
    await F.setDoc(F.doc(d, 'users', uid), clean(u));
    if (opts.secondary) { await A.signOut(a); await sec.delete?.(); }
    return u;
  } catch (e) { err(e); if (opts.secondary) try { await A.signOut(a); } catch {} return null; }
}
export const hasUser = id => S.users.some(u => u.id === id);
