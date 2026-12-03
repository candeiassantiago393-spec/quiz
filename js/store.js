/* Estado persistente da aplicação — tudo em localStorage, sem servidor. */

const KEY = 'engquiz.v1';
const DAY = 86400000;

function blank() {
  return {
    v: 1,
    createdAt: Date.now(),
    prefs: {
      topics: null,          // null = ainda não escolhido, preenchido no arranque
      levels: [1, 2, 3, 4, 5],
      count: 20,
      timeAttack: false,
      seconds: 30,
      haptics: true,
      swipe: true,
      srs: true
    },
    streak: { current: 0, best: 0, lastDay: null, totalDays: 0 },
    totals: { answered: 0, correct: 0, sessions: 0, byTopic: {}, byLevel: {} },
    counters: { recovered: 0, noHintHigh: 0, bestSession: 0, perfect: 0 },
    srs: {},
    favorites: [],
    notes: {},
    recentWrong: [],
    achievements: {},
    history: [],
    fact: { day: null, i: 0 }
  };
}

function merge(base, saved) {
  if (!saved || typeof saved !== 'object') return base;
  const out = { ...base };
  for (const k of Object.keys(base)) {
    const a = base[k], b = saved[k];
    if (b === undefined || b === null) continue;
    out[k] = (a && typeof a === 'object' && !Array.isArray(a)) ? merge(a, b) : b;
  }
  return out;
}

function read() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return blank();
    return merge(blank(), JSON.parse(raw));
  } catch {
    return blank();
  }
}

export const state = read();

let pending = null;
export function save() {
  if (pending) return;
  pending = setTimeout(() => {
    pending = null;
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
    } catch (e) {
      console.warn('Não foi possível guardar o progresso', e);
    }
  }, 180);
}
export function saveNow() {
  if (pending) { clearTimeout(pending); pending = null; }
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch {}
}

/* ── Datas ────────────────────────────────────────────────── */
export function dayKey(ts = Date.now()) {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Registo da atividade do dia. Devolve o novo valor do streak se tiver mudado. */
export function touchDay() {
  const today = dayKey();
  const s = state.streak;
  if (s.lastDay === today) return null;
  s.current = s.lastDay === dayKey(Date.now() - DAY) ? s.current + 1 : 1;
  s.best = Math.max(s.best, s.current);
  s.lastDay = today;
  s.totalDays = (s.totalDays || 0) + 1;
  save();
  return s.current;
}

/** O streak expira se o último dia de estudo não for hoje nem ontem. */
export function syncStreak() {
  const s = state.streak;
  if (!s.lastDay) return;
  if (s.lastDay !== dayKey() && s.lastDay !== dayKey(Date.now() - DAY)) {
    s.current = 0;
    save();
  }
}

export function logDay(answered, correct) {
  const d = dayKey();
  let row = state.history.find(h => h.d === d);
  if (!row) { row = { d, a: 0, c: 0 }; state.history.push(row); }
  row.a += answered;
  row.c += correct;
  if (state.history.length > 120) state.history = state.history.slice(-120);
  save();
}

/* ── Favoritos ────────────────────────────────────────────── */
export const isFavorite = id => state.favorites.includes(id);
export function toggleFavorite(id) {
  const i = state.favorites.indexOf(id);
  if (i >= 0) state.favorites.splice(i, 1);
  else state.favorites.unshift(id);
  save();
  return i < 0;
}

/* ── Notas ────────────────────────────────────────────────── */
export const getNote = id => state.notes[id] || '';
export function setNote(id, text) {
  const t = (text || '').trim();
  if (t) state.notes[id] = t;
  else delete state.notes[id];
  save();
}

/* ── Erros recentes ───────────────────────────────────────── */
export function pushWrong(id) {
  const i = state.recentWrong.indexOf(id);
  if (i >= 0) state.recentWrong.splice(i, 1);
  state.recentWrong.unshift(id);
  if (state.recentWrong.length > 60) state.recentWrong.length = 60;
}
export function clearWrong(id) {
  const i = state.recentWrong.indexOf(id);
  if (i >= 0) { state.recentWrong.splice(i, 1); save(); }
}

/* ── Agregados ────────────────────────────────────────────── */
export function tally(q, ok) {
  const t = state.totals;
  t.answered++;
  if (ok) t.correct++;
  const bt = t.byTopic[q.topic] || (t.byTopic[q.topic] = { a: 0, c: 0 });
  bt.a++; if (ok) bt.c++;
  const bl = t.byLevel[q.level] || (t.byLevel[q.level] = { a: 0, c: 0 });
  bl.a++; if (ok) bl.c++;
}

/* ── Exportação / importação ──────────────────────────────── */
export function exportBlob() {
  const payload = { app: 'EngQuiz', exportedAt: new Date().toISOString(), data: state };
  return new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
}

export function importPayload(text) {
  const parsed = JSON.parse(text);
  const data = parsed && parsed.data ? parsed.data : parsed;
  if (!data || typeof data !== 'object' || !data.totals) throw new Error('Ficheiro não reconhecido');
  const fresh = merge(blank(), data);
  for (const k of Object.keys(state)) delete state[k];
  Object.assign(state, fresh);
  saveNow();
}

export function resetAll() {
  const fresh = blank();
  for (const k of Object.keys(state)) delete state[k];
  Object.assign(state, fresh);
  saveNow();
}
