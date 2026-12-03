/* Conquistas — avaliadas sobre o estado agregado, sem contadores dedicados
   além dos que já existem em state.counters. */

import { state, save } from './store.js';
import { bank } from './bank.js';

export const ACHIEVEMENTS = [
  { id: 'first',    ico: '◆', name: 'Primeiro cartão',    desc: 'Responder à primeira pergunta',               test: s => s.totals.answered >= 1 },
  { id: 'a50',      ico: '▣', name: 'Meia centena',        desc: '50 perguntas respondidas',                    test: s => s.totals.answered >= 50 },
  { id: 'a250',     ico: '▦', name: 'Duzentas e cinquenta', desc: '250 perguntas respondidas',                  test: s => s.totals.answered >= 250 },
  { id: 'a1000',    ico: '✦', name: 'Milhar',               desc: '1000 perguntas respondidas',                 test: s => s.totals.answered >= 1000 },
  { id: 'streak3',  ico: '▲', name: 'Três dias',            desc: '3 dias consecutivos de estudo',              test: s => s.streak.best >= 3 },
  { id: 'streak7',  ico: '▲', name: 'Uma semana',           desc: '7 dias consecutivos de estudo',              test: s => s.streak.best >= 7 },
  { id: 'streak30', ico: '★', name: 'Um mês inteiro',       desc: '30 dias consecutivos de estudo',             test: s => s.streak.best >= 30 },
  { id: 'perfect',  ico: '◎', name: 'Sem falhas',           desc: 'Sessão de 10+ cartões com 100% de acerto',   test: s => s.counters.perfect >= 1 },
  { id: 'acc80',    ico: '◉', name: 'Mão firme',            desc: '80% de acerto em mais de 100 respostas',     test: s => s.totals.answered >= 100 && s.totals.correct / s.totals.answered >= 0.8 },
  { id: 'marathon', ico: '⬢', name: 'Maratona',             desc: '50 cartões numa única sessão',               test: s => s.counters.bestSession >= 50 },
  { id: 'hardcore', ico: '⬣', name: 'Ultra-aprofundado',    desc: '15 acertos no nível 10',                     test: s => (s.totals.byLevel[10]?.c || 0) >= 15 },
  { id: 'senior',   ico: '⬡', name: 'Engenharia sénior',    desc: '25 acertos nos níveis 8 a 10',               test: s => [8, 9, 10].reduce((n, l) => n + (s.totals.byLevel[l]?.c || 0), 0) >= 25 },
  { id: 'ladder',   ico: '⌁', name: 'Escada completa',      desc: 'Pelo menos um acerto em cada um dos 10 níveis', test: s => Array.from({ length: 10 }, (_, i) => i + 1).every(l => (s.totals.byLevel[l]?.c || 0) >= 1) },
  { id: 'explorer', ico: '◇', name: 'Explorador',           desc: 'Responder em todos os temas disponíveis',    test: s => bank.topics.length > 0 && bank.topics.filter(t => t.count > 0).every(t => (s.totals.byTopic[t.id]?.a || 0) >= 1) },
  { id: 'comeback', ico: '↺', name: 'Volta por cima',       desc: 'Acertar 10 perguntas que antes tinhas errado', test: s => s.counters.recovered >= 10 },
  { id: 'nohint',   ico: '◬', name: 'Sem rede',             desc: '20 acertos nos níveis 7+ sem usar pista',    test: s => s.counters.noHintHigh >= 20 },
  { id: 'curator',  ico: '☆', name: 'Curador',              desc: '10 perguntas marcadas como favoritas',        test: s => s.favorites.length >= 10 },
  { id: 'scholar',  ico: '✎', name: 'Caderno de apontamentos', desc: '5 notas pessoais escritas',               test: s => Object.keys(s.notes).length >= 5 }
];

/** Avalia tudo e devolve as conquistas desbloqueadas agora. */
export function evaluate() {
  const unlocked = [];
  for (const a of ACHIEVEMENTS) {
    if (state.achievements[a.id]) continue;
    let ok = false;
    try { ok = !!a.test(state); } catch { ok = false; }
    if (ok) {
      state.achievements[a.id] = Date.now();
      unlocked.push(a);
    }
  }
  if (unlocked.length) save();
  return unlocked;
}

export const unlockedCount = () => Object.keys(state.achievements).length;
