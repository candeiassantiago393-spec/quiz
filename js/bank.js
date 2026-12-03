/* Carregamento do banco de perguntas e construção de baralhos.
   Cada tema é um ficheiro JSON independente, listado em data/index.json. */

import { state } from './store.js';
import { entry, isDue } from './srs.js';

export const bank = {
  index: null,
  topics: [],
  levels: [],
  facts: [],
  all: [],
  byId: new Map(),
  byTopic: new Map(),
  skipped: []
};

async function getJSON(url) {
  const res = await fetch(url, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`${res.status} em ${url}`);
  return res.json();
}

function valid(q) {
  if (!q || typeof q.id !== 'string' || !q.question || !q.explanation) return false;
  if (!Number.isInteger(q.level) || q.level < 1 || q.level > 10) return false;
  if (q.type === 'tf') return typeof q.answer === 'boolean';
  if (q.type === 'mc') return Array.isArray(q.options) && q.options.length === 4
    && Number.isInteger(q.answer) && q.answer >= 0 && q.answer < 4;
  return false;
}

export async function loadBank() {
  const index = await getJSON('./data/index.json');
  bank.index = index;
  bank.topics = [];
  bank.all = [];
  bank.byId.clear();
  bank.byTopic.clear();
  bank.skipped = [];
  bank.levels = index.levels || [];
  bank.facts = index.facts || [];

  const packs = await Promise.all(
    (index.topics || []).map(async t => {
      try {
        const pack = await getJSON(`./data/${t.file}`);
        return { topic: t, questions: Array.isArray(pack.questions) ? pack.questions : [] };
      } catch (err) {
        bank.skipped.push({ id: t.id, reason: err.message });
        return { topic: t, questions: [] };
      }
    })
  );

  for (const { topic, questions } of packs) {
    const good = [];
    for (const q of questions) {
      if (!valid(q)) continue;
      if (bank.byId.has(q.id)) continue;      // defesa contra IDs repetidos entre packs
      q.topic = topic.id;                      // o ficheiro é a fonte de verdade do tema
      bank.byId.set(q.id, q);
      bank.all.push(q);
      good.push(q);
    }
    bank.byTopic.set(topic.id, good);
    bank.topics.push({ ...topic, count: good.length, byLevel: histogram(good) });
  }
  return bank;
}

function histogram(list) {
  const h = {};
  for (const q of list) h[q.level] = (h[q.level] || 0) + 1;
  return h;
}

/** Apenas os temas que têm perguntas carregadas — um pack ausente não deve ser selecionável. */
export const allTopicIds = () => bank.topics.filter(t => t.count > 0).map(t => t.id);
export const topicMeta = id => bank.topics.find(t => t.id === id);
export const levelMeta = n => bank.levels.find(l => l.n === n) || { n, name: `Nível ${n}`, desc: '' };
export const question = id => bank.byId.get(id);

export function poolFor(topics, levels) {
  const ts = new Set(topics && topics.length ? topics : allTopicIds());
  const ls = new Set(levels && levels.length ? levels : bank.levels.map(l => l.n));
  return bank.all.filter(q => ts.has(q.topic) && ls.has(q.level));
}

/* ── Utilitários ──────────────────────────────────────────── */
function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Intercala cartões com e sem diagrama para os visuais não se agruparem. */
function interleaveVisuals(list) {
  const v = list.filter(q => q.visual);
  const n = list.filter(q => !q.visual);
  if (!v.length || !n.length) return list;
  const out = [];
  let i = 0, j = 0;
  while (i < v.length || j < n.length) {
    const takeV = j >= n.length || (i < v.length && (i + 0.5) / v.length <= (j + 0.5) / n.length);
    out.push(takeV ? v[i++] : n[j++]);
  }
  return out;
}

/** Rampa suave de dificuldade: ordena por nível com ruído, mantendo variedade. */
function softRamp(list) {
  return list
    .map(q => ({ q, k: q.level + Math.random() * 2.6 }))
    .sort((a, b) => a.k - b.k)
    .map(o => o.q);
}

/**
 * Constrói um baralho a partir de temas e níveis.
 * Prioriza perguntas em atraso de revisão, depois as nunca vistas, depois as mais antigas.
 */
export function buildDeck({ topics, levels, count }) {
  const pool = poolFor(topics, levels);
  if (!pool.length) return [];

  const now = Date.now();
  const useSrs = state.prefs.srs !== false;
  const due = [], fresh = [], rest = [];

  for (const q of pool) {
    const e = entry(q.id);
    if (!e || !e.n) fresh.push(q);
    else if (useSrs && isDue(q.id, now)) due.push(q);
    else rest.push(q);
  }

  shuffle(due);
  shuffle(fresh);
  rest.sort((a, b) => (entry(a.id)?.t || 0) - (entry(b.id)?.t || 0));

  const target = count > 0 ? Math.min(count, pool.length) : pool.length;
  const picked = [];
  const quota = Math.min(due.length, Math.max(1, Math.round(target * 0.4)));

  const take = (src, n) => { for (const q of src) { if (n-- <= 0) break; picked.push(q); } };
  take(due, quota);
  take(fresh, target - picked.length);
  take(rest, target - picked.length);
  take(due.slice(quota), target - picked.length);

  return interleaveVisuals(softRamp(picked));
}

/** Baralho a partir de uma lista explícita de IDs (favoritos, erros, revisão). */
export function deckFromIds(ids, limit = 0) {
  const seen = new Set();
  const out = [];
  for (const id of ids) {
    if (seen.has(id)) continue;
    const q = bank.byId.get(id);
    if (!q) continue;
    seen.add(id);
    out.push(q);
    if (limit && out.length >= limit) break;
  }
  return out;
}

/** Perguntas em atraso de revisão, ordenadas pelas mais atrasadas. */
export function dueDeck(limit = 0) {
  const now = Date.now();
  const list = bank.all.filter(q => isDue(q.id, now));
  list.sort((a, b) => (entry(a.id).due || 0) - (entry(b.id).due || 0));
  return interleaveVisuals(limit ? list.slice(0, limit) : list);
}

export function dueTotal() {
  const now = Date.now();
  let n = 0;
  for (const q of bank.all) if (isDue(q.id, now)) n++;
  return n;
}
