/* Repetição espaçada — variante simplificada do SM-2, com intervalos em dias.
   Uma pergunta errada volta a estar devida de imediato; uma acertada afasta-se
   progressivamente no tempo, modulada pelo fator de facilidade. */

import { state, save } from './store.js';

const DAY = 86400000;
const STEPS = [0, 1, 3, 7, 16, 35, 75, 150];

export const entry = id => state.srs[id];

export function isDue(id, now = Date.now()) {
  const e = state.srs[id];
  return !!e && e.due <= now;
}

export function dueIds(now = Date.now()) {
  return Object.keys(state.srs).filter(id => state.srs[id].due <= now);
}

export function countDue(ids, now = Date.now()) {
  let n = 0;
  for (const id of ids) if (isDue(id, now)) n++;
  return n;
}

/** Atualiza o agendamento de uma pergunta. Devolve metadados para o painel de explicação. */
export function record(id, ok, now = Date.now()) {
  const e = state.srs[id] || (state.srs[id] = { r: 0, ef: 2.5, iv: 0, due: now, lp: 0, n: 0, c: 0, t: 0 });
  const wasLapsed = e.lp > 0;
  e.n++;
  e.t = now;

  if (ok) {
    e.c++;
    e.r = Math.min(e.r + 1, STEPS.length - 1);
    e.ef = Math.min(2.8, e.ef + 0.06);
    e.iv = Math.max(1, Math.round(STEPS[e.r] * (e.ef / 2.5)));
    e.due = now + e.iv * DAY;
  } else {
    e.r = 0;
    e.ef = Math.max(1.3, e.ef - 0.22);
    e.iv = 0;
    e.due = now;
    e.lp++;
  }
  save();
  return { interval: e.iv, reps: e.r, recovered: ok && wasLapsed, lapses: e.lp };
}

export function describeInterval(days) {
  if (!days) return 'Volta a aparecer na próxima sessão';
  if (days === 1) return 'Revisão agendada para amanhã';
  if (days < 30) return `Revisão agendada para dentro de ${days} dias`;
  const m = Math.round(days / 30);
  return `Revisão agendada para dentro de ${m} ${m === 1 ? 'mês' : 'meses'}`;
}

/** Fração de domínio de uma pergunta, usada nas estatísticas. */
export function strength(id) {
  const e = state.srs[id];
  if (!e || !e.n) return 0;
  return Math.min(1, (e.c / e.n) * Math.min(1, (e.r + 1) / 5));
}
