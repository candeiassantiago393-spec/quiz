/* Ponto de entrada: arranque, navegação entre ecrãs e desenho de cada vista. */

import {
  state, save, saveNow, syncStreak, dayKey,
  isFavorite, toggleFavorite, getNote, setNote,
  exportBlob, importPayload, resetAll
} from './store.js';
import { loadBank, bank, allTopicIds, topicMeta, levelMeta, poolFor, buildDeck, deckFromIds, dueDeck, dueTotal } from './bank.js';
import { entry } from './srs.js';
import { ACHIEVEMENTS, evaluate, unlockedCount } from './achievements.js';
import { initQuiz, startSession, endSession, currentQuestion, currentSession } from './quiz.js';
import { initCalc } from './calc.js';
import { $, $$, el, esc, icon, STAR, toast, sheet, closeSheet, wireSheets, pct, pctLabel, plural, setAccent } from './ui.js';

const SCREENS = ['home', 'quiz', 'summary', 'library', 'stats'];
let lastSummary = null;
let libTab = 'favorites';

/* ═══════════════════ Arranque ═══════════════════ */
boot();

async function boot() {
  const msg = $('#bootMsg');
  try {
    await loadBank();
  } catch (err) {
    msg.innerHTML = location.protocol === 'file:'
      ? 'Esta aplicação precisa de ser servida por HTTP.<br>Corre <code>python -m http.server</code> na pasta do projeto e abre <code>localhost:8000</code>.'
      : `Não foi possível carregar o banco de perguntas.<br><small>${esc(err.message)}</small>`;
    return;
  }

  if (!bank.all.length) {
    msg.textContent = 'O banco de perguntas está vazio. Verifica os ficheiros em data/.';
    return;
  }
  if (bank.skipped.length) {
    console.warn('Temas ignorados:', bank.skipped);
  }

  const valid = new Set(allTopicIds());
  if (!Array.isArray(state.prefs.topics) || !state.prefs.topics.length) {
    state.prefs.topics = allTopicIds();
  } else {
    state.prefs.topics = state.prefs.topics.filter(t => valid.has(t));
    if (!state.prefs.topics.length) state.prefs.topics = allTopicIds();
  }
  if (!Array.isArray(state.prefs.levels) || !state.prefs.levels.length) state.prefs.levels = [1, 2, 3, 4, 5];

  syncStreak();
  save();

  try {
    wireSheets();
    wireGlobal();
    initCalc();
    initQuiz({ onFinish: showSummary, onExit: () => go('home') });
    renderHome();
  } catch (err) {
    console.error(err);
    msg.innerHTML = `Falha ao iniciar a interface.<br><small>${esc(err.message)}</small>`;
    return;
  }

  const b = $('#boot');
  b.classList.add('out');
  setTimeout(() => { b.hidden = true; }, 360);
  go('home');

  handleLaunchParams();
  registerServiceWorker();
}

/** Atalhos do ecrã principal do telemóvel (manifest.shortcuts) abrem direto num baralho. */
function handleLaunchParams() {
  const want = new URLSearchParams(location.search).get('go');
  if (!want) return;
  history.replaceState(null, '', location.pathname);
  const limit = state.prefs.count || 0;
  if (want === 'srs') {
    const deck = dueDeck(limit);
    if (deck.length) return launch(deck, 'srs', 'Revisão espaçada');
    toast('Nada em atraso de revisão por agora.');
  }
  if (want === 'wrong') {
    const deck = deckFromIds(state.recentWrong, limit || 30);
    if (deck.length) return launch(deck, 'wrong', 'Aprender por erros');
    toast('Sem erros registados para rever.');
  }
}

/* ═══════════════════ Navegação ═══════════════════ */
function go(name) {
  if (name !== 'quiz' && currentSession()) endSession(true);
  for (const s of SCREENS) {
    const node = document.getElementById(`screen-${s}`);
    if (node) node.hidden = s !== name;
  }
  if (name === 'home') { setAccent('#22d3ee'); renderHome(); }
  if (name === 'library') renderLibrary();
  if (name === 'stats') renderStats();
  const scroll = document.querySelector(`#screen-${name} .scroll`);
  if (scroll) scroll.scrollTop = 0;
}

function wireGlobal() {
  document.addEventListener('click', e => {
    const nav = e.target.closest('[data-goto]');
    if (nav) { closeSheet(); go(nav.dataset.goto); }
  });

  // Início
  $('#btnOpenSettings').addEventListener('click', openSettings);
  $('#btnFactNext').addEventListener('click', () => { state.fact.i++; save(); renderFact(); });
  $('#btnGeneral').addEventListener('click', () => {
    state.prefs.topics = allTopicIds();
    save(); renderTopics(); renderPool();
  });
  $('#btnTopicsAll').addEventListener('click', () => {
    const all = allTopicIds();
    state.prefs.topics = state.prefs.topics.length === all.length ? [all[0]] : all;
    save(); renderTopics(); renderPool();
  });
  $('#btnLevelsAll').addEventListener('click', () => {
    const all = bank.levels.map(l => l.n);
    state.prefs.levels = state.prefs.levels.length === all.length ? [1, 2, 3] : all;
    save(); renderLevels(); renderPool();
  });
  $('#countSeg').addEventListener('click', e => {
    const b = e.target.closest('[data-count]');
    if (!b) return;
    state.prefs.count = Number(b.dataset.count);
    save(); renderCount(); renderPool();
  });
  $('#optTimeAttack').addEventListener('change', e => {
    state.prefs.timeAttack = e.target.checked;
    $('#rowTimePerCard').hidden = !e.target.checked;
    save();
  });
  $('#optSeconds').addEventListener('input', e => {
    state.prefs.seconds = Number(e.target.value);
    $('#timePerCardLabel').textContent = `${state.prefs.seconds} s`;
    save();
  });
  $('#btnStart').addEventListener('click', startFromHome);

  // Quiz
  $('#btnQuizMenu').addEventListener('click', openCardSheet);

  // Resumo
  $('#btnSumAgain').addEventListener('click', () => {
    if (!lastSummary) return go('home');
    if (lastSummary.spec) {
      launch(buildDeck(lastSummary.spec), 'topics', '', lastSummary.spec);
    } else {
      go('home');
    }
  });
  $('#btnSumWrong').addEventListener('click', () => {
    const ids = (lastSummary?.results || []).filter(r => !r.ok).map(r => r.id);
    if (!ids.length) { toast('Não houve erros nesta sessão.'); return; }
    launch(deckFromIds(ids), 'wrong', 'Erros da sessão');
  });

  // Biblioteca
  $('#libTabs').addEventListener('click', e => {
    const b = e.target.closest('[data-lib]');
    if (!b) return;
    libTab = b.dataset.lib;
    renderLibrary();
  });

  // Definições
  $('#setHaptics').addEventListener('change', e => { state.prefs.haptics = e.target.checked; save(); });
  $('#setSwipe').addEventListener('change', e => { state.prefs.swipe = e.target.checked; save(); });
  $('#setSrs').addEventListener('change', e => { state.prefs.srs = e.target.checked; save(); });
  $('#btnExport').addEventListener('click', doExport);
  $('#btnImport').addEventListener('click', () => $('#importFile').click());
  $('#importFile').addEventListener('change', doImport);
  $('#btnReset').addEventListener('click', () => {
    if (!confirm('Apagar todo o progresso, favoritos e notas? Esta ação não pode ser revertida.')) return;
    resetAll();
    state.prefs.topics = allTopicIds();
    saveNow();
    closeSheet();
    toast('Progresso apagado.');
    go('home');
  });

  // Cartão
  $('#btnNoteSave').addEventListener('click', () => {
    const q = currentQuestion();
    if (!q) return;
    setNote(q.id, $('#noteArea').value);
    closeSheet();
    toast('Nota guardada');
    evaluateAchievements();
  });
  $('#btnFavToggle').addEventListener('click', () => {
    const q = currentQuestion();
    if (!q) return;
    const on = toggleFavorite(q.id);
    $('#btnFavToggle').textContent = on ? 'Remover favorito' : 'Favorito';
    const star = document.querySelector('.card:last-child .card-star');
    if (star) star.classList.toggle('on', on);
    toast(on ? 'Guardado nos favoritos' : 'Removido dos favoritos', { ms: 1400 });
    evaluateAchievements();
  });

  window.addEventListener('beforeunload', saveNow);
  document.addEventListener('visibilitychange', () => { if (document.hidden) saveNow(); });
}

/* ═══════════════════ INÍCIO ═══════════════════ */
function renderHome() {
  renderFact();
  renderQuick();
  renderTopics();
  renderLevels();
  renderCount();
  $('#optTimeAttack').checked = !!state.prefs.timeAttack;
  $('#rowTimePerCard').hidden = !state.prefs.timeAttack;
  $('#optSeconds').value = state.prefs.seconds || 30;
  $('#timePerCardLabel').textContent = `${state.prefs.seconds || 30} s`;
  renderStreakPill();
  renderPool();
}

function renderStreakPill() {
  const s = state.streak;
  $('#streakCount').textContent = s.current;
  $('#streakPill').classList.toggle('hot', s.current >= 3);
  $('#streakPill').title = `Sequência atual: ${plural(s.current, 'dia', 'dias')} · recorde: ${s.best}`;
}

function renderFact() {
  const facts = bank.facts;
  if (!facts.length) { $('#factCard').hidden = true; return; }
  const today = dayKey();
  if (state.fact.day !== today) {
    state.fact.day = today;
    state.fact.i = Math.floor(Math.random() * facts.length);
    save();
  }
  $('#factBody').textContent = facts[((state.fact.i % facts.length) + facts.length) % facts.length];
}

function renderQuick() {
  const host = $('#quickRow');
  const due = dueTotal();
  const wrong = state.recentWrong.filter(id => bank.byId.has(id)).length;
  const favs = state.favorites.filter(id => bank.byId.has(id)).length;

  const items = [];
  if (due) items.push({ kind: 'srs', n: due, title: 'Revisão', sub: 'Repetição espaçada' });
  if (wrong) items.push({ kind: 'wrong', n: wrong, title: 'Aprender por erros', sub: 'Só o que falhaste' });
  if (favs) items.push({ kind: 'fav', n: favs, title: 'Favoritos', sub: 'A tua lista' });

  host.hidden = !items.length;
  host.innerHTML = items.map(i =>
    `<button class="quick-btn" data-kind="${i.kind}" type="button">
       <span class="qb-n">${i.n}</span>
       <strong>${i.title}</strong>
       <small>${i.sub}</small>
     </button>`).join('');

  host.onclick = e => {
    const b = e.target.closest('.quick-btn');
    if (!b) return;
    const kind = b.dataset.kind;
    const limit = state.prefs.count || 0;
    if (kind === 'srs') launch(dueDeck(limit), 'srs', 'Revisão espaçada');
    if (kind === 'wrong') launch(deckFromIds(state.recentWrong, limit || 30), 'wrong', 'Aprender por erros');
    if (kind === 'fav') launch(deckFromIds(state.favorites, limit), 'fav', 'Favoritos');
  };
}

function renderTopics() {
  const host = $('#topicGrid');
  const sel = new Set(state.prefs.topics);
  host.innerHTML = bank.topics.map(t => `
    <button class="topic${sel.has(t.id) ? ' on' : ''}${t.count ? '' : ' empty'}" data-topic="${esc(t.id)}" type="button" style="--tc:${esc(t.accent)}">
      <span class="topic-check" aria-hidden="true">✓</span>
      <span class="topic-ico">${icon(t.icon)}</span>
      <span class="topic-name">${esc(t.short)}</span>
      <span class="topic-n">${t.count ? `${t.count} ${t.count === 1 ? 'pergunta' : 'perguntas'}` : 'em breve'}</span>
    </button>`).join('');

  host.onclick = e => {
    const b = e.target.closest('[data-topic]');
    if (!b) return;
    if (b.classList.contains('empty')) { toast('Este tema ainda não tem perguntas.', { ms: 1800 }); return; }
    const id = b.dataset.topic;
    const list = state.prefs.topics;
    const i = list.indexOf(id);
    if (i >= 0) { if (list.length > 1) list.splice(i, 1); }
    else list.push(id);
    save(); renderTopics(); renderPool();
  };

  const available = allTopicIds().length;
  $('#btnGeneral').classList.toggle('on', state.prefs.topics.length === available);
  $('#btnTopicsAll').textContent = state.prefs.topics.length === available ? 'Limpar seleção' : 'Selecionar todos';
}

function renderLevels() {
  const host = $('#levelStrip');
  const sel = new Set(state.prefs.levels);
  const counts = {};
  for (const q of poolFor(state.prefs.topics, null)) counts[q.level] = (counts[q.level] || 0) + 1;

  host.innerHTML = bank.levels.map(l => `
    <button class="lvl${sel.has(l.n) ? ' on' : ''}${counts[l.n] ? '' : ' empty'}" data-level="${l.n}" type="button" title="${esc(l.name)} — ${esc(l.desc)}">
      <b>${l.n}</b><span>${esc(l.name.split(' ')[0].slice(0, 7))}</span>
    </button>`).join('');

  host.onclick = e => {
    const b = e.target.closest('[data-level]');
    if (!b) return;
    const n = Number(b.dataset.level);
    const list = state.prefs.levels;
    const i = list.indexOf(n);
    if (i >= 0) { if (list.length > 1) list.splice(i, 1); }
    else list.push(n);
    list.sort((a, c) => a - c);
    save();
    renderLevels(); renderPool();
    const m = levelMeta(n);
    $('#levelDesc').innerHTML = `<strong style="color:var(--txt)">Nível ${n} · ${esc(m.name)}</strong> — ${esc(m.desc)}`;
  };

  const ls = state.prefs.levels;
  if (ls.length === 1) {
    const m = levelMeta(ls[0]);
    $('#levelDesc').innerHTML = `<strong style="color:var(--txt)">Nível ${ls[0]} · ${esc(m.name)}</strong> — ${esc(m.desc)}`;
  } else {
    $('#levelDesc').textContent = `${ls.length} patamares selecionados: do ${levelMeta(ls[0]).name.toLowerCase()} ao ${levelMeta(ls[ls.length - 1]).name.toLowerCase()}.`;
  }
  $('#btnLevelsAll').textContent = ls.length === bank.levels.length ? 'Reduzir' : 'Todos';
}

function renderCount() {
  $$('#countSeg button').forEach(b => b.classList.toggle('on', Number(b.dataset.count) === (state.prefs.count || 0)));
}

function renderPool() {
  const pool = poolFor(state.prefs.topics, state.prefs.levels);
  const withVisual = pool.filter(q => q.visual).length;
  const n = state.prefs.count ? Math.min(state.prefs.count, pool.length) : pool.length;
  $('#poolNote').textContent = pool.length
    ? `${pool.length} perguntas disponíveis · ${withVisual} com diagrama`
    : 'Nenhuma pergunta nesta combinação de temas e níveis.';
  $('#btnStart').disabled = !pool.length;
  $('#startMeta').textContent = pool.length
    ? `${n} ${n === 1 ? 'cartão' : 'cartões'}${state.prefs.timeAttack ? ` · ${state.prefs.seconds} s cada` : ''}`
    : 'ajusta a seleção';
}

function startFromHome() {
  const spec = { topics: state.prefs.topics.slice(), levels: state.prefs.levels.slice(), count: state.prefs.count };
  launch(buildDeck(spec), 'topics', '', spec);
}

function launch(deck, source, label, spec = null) {
  if (!deck || !deck.length) { toast('Não há perguntas para esta seleção.'); return; }
  go('quiz');
  if (!startSession({ deck, source, label, spec })) go('home');
}

/* ═══════════════════ RESUMO ═══════════════════ */
function showSummary(sum) {
  lastSummary = sum;
  const acc = pct(sum.correct, sum.answered);
  $('#sumAcc').textContent = sum.answered ? `${acc}%` : '—';

  const ring = $('#ringFg');
  const C = 2 * Math.PI * 52;
  ring.style.strokeDasharray = C;
  ring.style.strokeDashoffset = C;
  ring.style.stroke = acc >= 70 ? 'var(--ok)' : acc >= 45 ? 'var(--warn)' : 'var(--bad)';
  requestAnimationFrame(() => { ring.style.strokeDashoffset = C * (1 - acc / 100); });

  $('#sumVerdict').textContent =
    !sum.answered ? 'Sessão terminada sem respostas.'
    : acc === 100 ? 'Perfeito. Sessão sem um único erro.'
    : acc >= 85 ? 'Excelente domínio do material desta sessão.'
    : acc >= 70 ? 'Bom resultado. Revê os pontos em falha e consolida.'
    : acc >= 50 ? 'Base razoável, mas há conceitos a firmar.'
    : 'Material exigente. A repetição espaçada vai trazer estas perguntas de volta.';

  const wrong = sum.answered - sum.correct;
  const hints = sum.results.filter(r => r.hinted).length;
  const avg = sum.answered ? Math.round(sum.seconds / sum.answered) : 0;
  const cells = [
    { v: sum.answered, l: 'respondidas' },
    { v: sum.correct, l: 'acertos' },
    { v: wrong, l: wrong === 1 ? 'erro' : 'erros' },
    { v: `${Math.floor(sum.seconds / 60)}:${String(sum.seconds % 60).padStart(2, '0')}`, l: 'duração' },
    { v: `${avg}s`, l: 'por cartão' }
  ];
  if (hints) cells.push({ v: hints, l: hints === 1 ? 'pista usada' : 'pistas usadas' });
  $('#sumGrid').innerHTML = cells.map(c => `<div class="sum-cell"><b>${esc(c.v)}</b><span>${c.l}</span></div>`).join('');

  const wrongIds = sum.results.filter(r => !r.ok).map(r => r.id);
  $('#sumWrongWrap').hidden = !wrongIds.length;
  $('#sumWrong').innerHTML = wrongIds.map(id => {
    const q = bank.byId.get(id);
    if (!q) return '';
    const t = topicMeta(q.topic);
    return `<div class="sum-wrong-item"><b>${esc(t ? t.short : q.topic)} · N${q.level}</b>${esc(q.question.split('\n')[0])}</div>`;
  }).join('');
  $('#btnSumAgain').hidden = !sum.spec;

  go('summary');
  evaluateAchievements();
}

function evaluateAchievements() {
  for (const a of evaluate()) {
    toast(`<strong>${a.ico} ${esc(a.name)}</strong><br><small>${esc(a.desc)}</small>`, { kind: 'ach', ms: 3600 });
  }
}

/* ═══════════════════ BIBLIOTECA ═══════════════════ */
function renderLibrary() {
  $$('#libTabs button').forEach(b => b.classList.toggle('on', b.dataset.lib === libTab));

  let ids = [];
  if (libTab === 'favorites') ids = state.favorites.slice();
  if (libTab === 'wrong') ids = state.recentWrong.slice();
  if (libTab === 'notes') ids = Object.keys(state.notes);
  ids = ids.filter(id => bank.byId.has(id));

  const cta = $('#libCta');
  if (ids.length >= 2) {
    const labels = { favorites: 'favoritos', wrong: 'erros', notes: 'perguntas com nota' };
    cta.innerHTML = `<button class="btn-primary" type="button">Estudar estes ${ids.length} ${labels[libTab]}</button>`;
    cta.firstElementChild.onclick = () => launch(deckFromIds(ids), libTab, labels[libTab]);
  } else {
    cta.innerHTML = '';
  }

  const host = $('#libList');
  if (!ids.length) {
    const empty = {
      favorites: ['Sem favoritos', 'Toca na estrela de um cartão durante a sessão para o guardares aqui.'],
      wrong: ['Sem erros registados', 'As perguntas que falhares aparecem aqui, prontas para um baralho de recuperação.'],
      notes: ['Sem notas', 'Abre o menu de um cartão durante a sessão para escreveres um apontamento próprio.']
    }[libTab];
    host.innerHTML = `<div class="empty-state"><strong>${empty[0]}</strong><p>${empty[1]}</p></div>`;
    return;
  }

  host.innerHTML = ids.map(id => {
    const q = bank.byId.get(id);
    const t = topicMeta(q.topic);
    const note = getNote(id);
    const e = entry(id);
    const stat = e ? `${e.c}/${e.n} acertos` : 'ainda não respondida';
    return `<div class="lib-item" data-id="${esc(id)}">
      <div class="lib-item-top">
        <span class="chip chip-topic" style="background:color-mix(in srgb,${esc(t?.accent || '#22d3ee')} 15%,transparent);color:${esc(t?.accent || '#22d3ee')}">${esc(t ? t.short : q.topic)}</span>
        <span class="chip chip-lvl">N${q.level}</span>
        <span class="card-top-spacer"></span>
        <span class="topic-n">${stat}</span>
      </div>
      <p class="lib-q">${esc(q.question.split('\n')[0])}</p>
      ${note ? `<div class="lib-note">${esc(note)}</div>` : ''}
      <div class="lib-actions">
        <button data-act="study">Estudar</button>
        <button data-act="peek">Ver explicação</button>
        ${libTab === 'favorites' ? '<button data-act="unfav">Remover</button>' : ''}
        ${libTab === 'notes' ? '<button data-act="delnote">Apagar nota</button>' : ''}
      </div>
    </div>`;
  }).join('');

  host.onclick = e => {
    const btn = e.target.closest('[data-act]');
    if (!btn) return;
    const id = btn.closest('.lib-item').dataset.id;
    const q = bank.byId.get(id);
    const act = btn.dataset.act;
    if (act === 'study') launch(deckFromIds([id]), 'single', 'Revisão pontual');
    if (act === 'peek') {
      const correct = q.type === 'tf' ? (q.answer ? 'Verdadeiro' : 'Falso') : `${'ABCD'[q.answer]}) ${q.options[q.answer]}`;
      alert(`${q.question}\n\nResposta: ${correct}\n\n${q.explanation}`);
    }
    if (act === 'unfav') { toggleFavorite(id); renderLibrary(); }
    if (act === 'delnote') { setNote(id, ''); renderLibrary(); }
  };
}

/* ═══════════════════ PROGRESSO ═══════════════════ */
function renderStats() {
  const t = state.totals;
  const mastered = Object.keys(state.srs).filter(id => (state.srs[id].r || 0) >= 3).length;
  $('#statCards').innerHTML = [
    { v: t.answered, l: 'cartões respondidos' },
    { v: pctLabel(t.correct, t.answered), l: 'taxa de acerto' },
    { v: state.streak.current, l: 'dias seguidos' },
    { v: state.streak.best, l: 'melhor sequência' },
    { v: mastered, l: 'perguntas consolidadas' },
    { v: `${unlockedCount()}/${ACHIEVEMENTS.length}`, l: 'conquistas' }
  ].map(c => `<div class="stat-cell"><b>${esc(c.v)}</b><span>${c.l}</span></div>`).join('');

  // Mapa de calor dos últimos 14 dias
  const byDay = Object.fromEntries(state.history.map(h => [h.d, h.a]));
  const cells = [];
  for (let i = 13; i >= 0; i--) {
    const k = dayKey(Date.now() - i * 86400000);
    const n = byDay[k] || 0;
    const l = n === 0 ? 0 : n < 5 ? 1 : n < 15 ? 2 : n < 30 ? 3 : 4;
    cells.push(`<div class="heat-cell" data-l="${l}" title="${k}: ${plural(n, 'cartão', 'cartões')}"></div>`);
  }
  $('#heat').innerHTML = cells.join('');

  const rows = (list) => list.length
    ? list.map(r => `<div class="bar-row">
        <span class="bar-lbl" title="${esc(r.label)}">${esc(r.label)}</span>
        <span class="bar-track"><span class="bar-fill" style="width:${r.p}%;--bc:${esc(r.color)}"></span></span>
        <span class="bar-val">${r.p}%</span>
      </div>`).join('')
    : '<p class="empty-state" style="padding:18px 0">Ainda sem dados. Responde a alguns cartões.</p>';

  $('#topicBars').innerHTML = rows(
    bank.topics
      .map(tp => ({ tp, s: state.totals.byTopic[tp.id] }))
      .filter(o => o.s && o.s.a)
      .sort((a, b) => pct(b.s.c, b.s.a) - pct(a.s.c, a.s.a))
      .map(o => ({ label: o.tp.short, p: pct(o.s.c, o.s.a), color: o.tp.accent }))
  );

  $('#levelBars').innerHTML = rows(
    bank.levels
      .map(l => ({ l, s: state.totals.byLevel[l.n] }))
      .filter(o => o.s && o.s.a)
      .map(o => ({ label: `N${o.l.n} ${o.l.name}`, p: pct(o.s.c, o.s.a), color: '#22d3ee' }))
  );

  $('#achGrid').innerHTML = ACHIEVEMENTS.map(a => {
    const got = !!state.achievements[a.id];
    return `<div class="ach${got ? ' got' : ''}">
      <span class="ach-ico">${a.ico}</span>
      <strong>${esc(a.name)}</strong>
      <small>${esc(a.desc)}</small>
    </div>`;
  }).join('');
}

/* ═══════════════════ Folhas ═══════════════════ */
function openSettings() {
  $('#setHaptics').checked = state.prefs.haptics !== false;
  $('#setSwipe').checked = state.prefs.swipe !== false;
  $('#setSrs').checked = state.prefs.srs !== false;
  $('#verLabel').textContent = `v${bank.index?.appVersion || '1.0.0'}`;
  $('#bankLabel').textContent = `${bank.all.length} perguntas em ${bank.topics.filter(t => t.count).length} temas`;
  sheet('sheetSettings');
}

function openCardSheet() {
  const q = currentQuestion();
  if (!q) { toast('Sem cartão ativo.'); return; }
  const t = topicMeta(q.topic);
  const m = levelMeta(q.level);
  $('#cardMeta').innerHTML = `
    <span class="chip chip-topic">${esc(t ? t.title : q.topic)}</span>
    <span class="chip chip-lvl">N${q.level} · ${esc(m.name)}</span>
    <span class="chip chip-mode${q.mode === 'pratico' ? ' pratico' : ''}">${q.mode === 'pratico' ? 'prático' : 'teórico'}</span>
    ${q.subtopic ? `<span class="chip chip-mode">${esc(q.subtopic)}</span>` : ''}`;
  $('#noteArea').value = getNote(q.id);
  $('#btnFavToggle').textContent = isFavorite(q.id) ? 'Remover favorito' : 'Favorito';
  sheet('sheetCard');
}

/* ═══════════════════ Dados ═══════════════════ */
async function doExport() {
  saveNow();
  const name = `engquiz-progresso-${dayKey()}.json`;
  const blob = exportBlob();
  const file = new File([blob], name, { type: 'application/json' });

  // No iPhone o atributo download é ignorado. A folha de partilha guarda o ficheiro.
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: 'Progresso EngQuiz' });
      return;
    } catch (err) {
      if (err && err.name === 'AbortError') return;
    }
  }

  const url = URL.createObjectURL(blob);
  const a = el('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  toast('Ficheiro de backup gerado');
}

function doImport(e) {
  const file = e.target.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      importPayload(String(reader.result));
      const valid = new Set(allTopicIds());
      state.prefs.topics = (state.prefs.topics || []).filter(t => valid.has(t));
      if (!state.prefs.topics.length) state.prefs.topics = allTopicIds();
      saveNow();
      closeSheet();
      toast('Progresso importado');
      go('home');
    } catch (err) {
      toast(`Importação falhou: ${esc(err.message)}`, { ms: 4000 });
    }
  };
  reader.readAsText(file);
  e.target.value = '';
}

/* ═══════════════════ PWA ═══════════════════ */
function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  if (location.protocol === 'file:') return;
  navigator.serviceWorker.register('./sw.js').then(reg => {
    reg.addEventListener('updatefound', () => {
      const sw = reg.installing;
      if (!sw) return;
      sw.addEventListener('statechange', () => {
        if (sw.state === 'installed' && navigator.serviceWorker.controller) {
          toast('Nova versão instalada. Fecha e volta a abrir para atualizar.', { ms: 4200 });
        }
      });
    });
  }).catch(err => console.warn('Service worker não registado:', err));
}
