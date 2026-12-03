// Data layer. Demo mode stores everything in this browser (localStorage).
// A Firebase adapter can replace load()/save() later without touching the views.
const KEY = 'nibras.v1';
const empty = () => ({ users: [], grades: [], subjects: [], questions: [], exams: [], attempts: [], lessons: [], cards: [], cardProg: {}, notifs: [], session: null });
let S = null;
let cloudSave = null;
export const useCloud = fn => { cloudSave = fn; };
export function load() {
  if (S) return S;
  if (cloudSave) { S = empty(); return S; }
  try { S = Object.assign(empty(), JSON.parse(localStorage.getItem(KEY) || '{}')); } catch { S = empty(); }
  return S;
}
export function save() { if (cloudSave) cloudSave(); else localStorage.setItem(KEY, JSON.stringify(S)); }
export function reset() { S = empty(); save(); }
export const uid = (p = 'x') => p + Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);

export async function hash(pass, salt) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(salt + ':' + pass));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
}
export function studentCode() { return String(Math.floor(100000 + Math.random() * 900000)); }
export function notify(userId, text) { load().notifs.push({ id: uid('n'), userId, text, ts: Date.now(), read: false }); }

// ---- grading ----
const norm = s => String(s ?? '').trim().toLowerCase().replace(/[\u064B-\u0652\u0640]/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/\s+/g, ' ');
export function autoScore(q, ans) {
  if (ans === undefined || ans === null || ans === '') return 0;
  if (q.type === 'mcq') return Number(ans) === Number(q.answer) ? q.points : 0;
  if (q.type === 'tf') return String(ans) === String(q.answer) ? q.points : 0;
  if (q.type === 'short') return String(q.answer).split('|').some(a => norm(a) === norm(ans)) ? q.points : 0;
  return null; // essay: manual
}
export function gradeAttempt(att) {
  const s = load(); const ex = s.exams.find(e => e.id === att.examId);
  let pending = false; att.scores = att.scores || {};
  for (const qid of ex.questionIds) {
    const q = s.questions.find(x => x.id === qid); if (!q) continue;
    if (att.manual && att.manual[qid]) continue;
    const sc = autoScore(q, att.answers[qid]);
    if (sc === null) { pending = true; if (att.scores[qid] === undefined) att.scores[qid] = 0; } else att.scores[qid] = sc;
  }
  att.status = pending && !att.essayDone ? 'submitted' : 'graded';
  att.total = Object.values(att.scores).reduce((a, b) => a + b, 0);
  att.max = ex.questionIds.reduce((a, id) => a + (s.questions.find(x => x.id === id)?.points || 0), 0);
  return att;
}
export const pct = a => (a.max ? Math.round((a.total / a.max) * 100) : 0);
export function shuffle(arr) { const a = [...arr]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
