/* Motor da sessão: baralho de cartões, gestos, cronómetro e painel de explicação. */

import { state, save, tally, touchDay, logDay, pushWrong, clearWrong, isFavorite, toggleFavorite, getNote } from './store.js';
import { record, describeInterval } from './srs.js';
import { topicMeta, levelMeta } from './bank.js';
import { $, el, esc, richText, icon, STAR, toast, buzz, setAccent, pctLabel } from './ui.js';

const REVEAL_DELAY = 480;
const REQUEUE_MIN_DECK = 12;
const REQUEUE_MAX = 4;

let session = null;
let hooks = { onFinish: () => {}, onExit: () => {} };
let timers = { end: null, low: null };

export function initQuiz(h) {
  hooks = { ...hooks, ...h };
  $('#btnQuizExit').addEventListener('click', () => confirmExit());
  $('#deck').addEventListener('click', onDeckClick);
  $('#answerDock').addEventListener('click', onDockClick);
  document.addEventListener('keydown', onKey);
}

export const currentSession = () => session;
export const currentQuestion = () => (session ? session.deck[session.i] : null);

/* ── Arranque da sessão ───────────────────────────────────── */
export function startSession({ deck, source = 'topics', label = '', spec = null }) {
  if (!deck || !deck.length) {
    toast('Não há perguntas para esta seleção.');
    return false;
  }
  session = {
    deck: deck.slice(),
    total: deck.length,
    i: 0,
    answered: 0,
    correct: 0,
    results: [],
    seenIds: new Set(),
    requeued: new Set(),
    requeues: 0,
    hinted: new Set(),
    locked: false,
    startedAt: Date.now(),
    source, label, spec,
    timeAttack: !!state.prefs.timeAttack,
    seconds: state.prefs.seconds || 30
  };
  $('#deckEmpty').hidden = true;
  renderDeck();
  return true;
}

export function endSession(silent = false) {
  stopTimer();
  const s = session;
  session = null;
  $('#deck').innerHTML = '';
  $('#answerDock').innerHTML = '';
  setAccent('#22d3ee');
  if (s && !silent) hooks.onFinish(summarize(s));
  return s;
}

function confirmExit() {
  if (!session) { hooks.onExit(); return; }
  if (session.answered === 0) {
    endSession(true);
    hooks.onExit();
    return;
  }
  const s = endSession(true);
  commitSession(s);
  hooks.onFinish(summarize(s));
}

function summarize(s) {
  return {
    total: s.total,
    answered: s.answered,
    correct: s.correct,
    results: s.results,
    seconds: Math.round((Date.now() - s.startedAt) / 1000),
    source: s.source,
    label: s.label,
    spec: s.spec
  };
}

/* ── Desenho do baralho ───────────────────────────────────── */
function renderDeck() {
  const host = $('#deck');
  host.innerHTML = '';
  if (!session || session.i >= session.deck.length) { finish(); return; }

  for (let k = 2; k >= 0; k--) {
    const q = session.deck[session.i + k];
    if (!q) continue;
    const card = buildCard(q, k);
    host.appendChild(card);
    if (k === 0) attachSwipe(card, q);
  }

  const q = session.deck[session.i];
  setAccent(topicMeta(q.topic)?.accent);
  renderDock(q);
  updateStats();
  startTimer();
}

function buildCard(q, depth) {
  const card = el('div', `card${depth ? ' peek-' + depth : ''}`);
  card.dataset.id = q.id;

  const t = topicMeta(q.topic);
  const lvl = levelMeta(q.level);
  const fav = isFavorite(q.id);

  const tags = q.type === 'tf'
    ? `<div class="swipe-tag t">VERDADE</div><div class="swipe-tag f">FALSO</div>`
    : '';

  const visual = q.visual
    ? `<div class="q-visual">${q.visual.kind === 'img'
        ? `<img src="${esc(q.visual.src)}" alt="${esc(q.visual.alt || '')}" loading="lazy">`
        : (q.visual.svg || '')}</div>`
    : '';

  const body = q.type === 'mc'
    ? `<div class="opts">${q.options.map((o, i) =>
        `<button class="opt" data-opt="${i}" type="button"><span class="opt-key">${'ABCD'[i]}</span><span class="opt-txt">${esc(o)}</span></button>`
      ).join('')}</div>`
    : (state.prefs.swipe === false ? '' :
        `<div class="swipe-hint"><span>← Falso</span><span>·</span><span>arrasta o cartão</span><span>·</span><span>Verdade →</span></div>`);

  card.innerHTML = `
    ${tags}
    <div class="card-top">
      <span class="chip chip-topic">${t ? esc(t.short) : esc(q.topic)}</span>
      <span class="chip chip-lvl">N${q.level} · ${esc(lvl.name)}</span>
      ${q.mode === 'pratico' ? '<span class="chip chip-mode pratico">prático</span>' : '<span class="chip chip-mode">teórico</span>'}
      <span class="card-top-spacer"></span>
      <button class="card-star${fav ? ' on' : ''}" data-star type="button" aria-label="Marcar como favorito" aria-pressed="${fav}">${STAR}</button>
    </div>
    <div class="card-body">
      ${visual}
      <p class="q-sub">${esc(q.subtopic || '')}</p>
      <p class="q-text">${richText(q.question)}</p>
      ${body}
    </div>`;

  if (depth === 0 && session.requeued.has(q.id)) {
    card.querySelector('.card-top').insertBefore(
      el('span', 'chip chip-mode', 'revisão'),
      card.querySelector('.card-top-spacer')
    );
  }
  return card;
}

function topCard() {
  const cards = $('#deck').children;
  return cards.length ? cards[cards.length - 1] : null;
}

/* ── Dock de resposta ─────────────────────────────────────── */
function renderDock(q) {
  const dock = $('#answerDock');
  const bits = [];
  if (q.type === 'tf') {
    bits.push(`<div class="tf-row">
      <button class="tf-btn tf-false" data-tf="0" type="button">Falso<small>← DESLIZAR</small></button>
      <button class="tf-btn tf-true" data-tf="1" type="button">Verdade<small>DESLIZAR →</small></button>
    </div>`);
  }
  if (q.level >= 7 && q.hint) {
    bits.push(`<div class="dock-aux"><button class="aux-btn hint-btn" data-hint type="button">Pedir pista</button></div>`);
  }
  dock.innerHTML = bits.join('');
}

function renderDockNext() {
  $('#answerDock').innerHTML = `<button class="btn-primary btn-next" data-next type="button">Continuar</button>`;
}

/* ── Interação ────────────────────────────────────────────── */
function onDeckClick(e) {
  if (!session) return;
  const card = e.target.closest('.card');
  if (!card || card !== topCard()) return;

  const star = e.target.closest('[data-star]');
  if (star) {
    const on = toggleFavorite(session.deck[session.i].id);
    star.classList.toggle('on', on);
    star.setAttribute('aria-pressed', String(on));
    buzz(8);
    toast(on ? 'Guardado nos favoritos' : 'Removido dos favoritos', { ms: 1400 });
    return;
  }

  const opt = e.target.closest('[data-opt]');
  if (opt && !session.locked) answer(Number(opt.dataset.opt));
}

function onDockClick(e) {
  if (!session) return;
  if (e.target.closest('[data-next]')) { advance(); return; }
  if (e.target.closest('[data-hint]')) { showHint(); return; }
  const tf = e.target.closest('[data-tf]');
  if (tf && !session.locked) answer(tf.dataset.tf === '1');
}

function onKey(e) {
  if (!session || $('#screen-quiz').hidden) return;
  if (e.target.matches('textarea, input')) return;
  const calc = document.getElementById('calc');
  if (calc && !calc.hidden) return;
  const q = session.deck[session.i];
  if (session.locked) {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); advance(); }
    return;
  }
  if (q.type === 'tf') {
    if (e.key === 'ArrowRight' || e.key === 'v' || e.key === 'V') answer(true);
    if (e.key === 'ArrowLeft' || e.key === 'f' || e.key === 'F') answer(false);
  } else {
    const i = ['1', '2', '3', '4'].indexOf(e.key);
    const j = ['a', 'b', 'c', 'd'].indexOf(e.key.toLowerCase());
    if (i >= 0) answer(i);
    else if (j >= 0) answer(j);
  }
  if (e.key === 'h' || e.key === 'H') showHint();
}

function showHint() {
  const q = session.deck[session.i];
  if (!q.hint || session.locked) return;
  const card = topCard();
  if (!card || card.querySelector('.q-hint')) return;
  session.hinted.add(q.id);
  card.querySelector('.card-body').appendChild(el('div', 'q-hint', `<strong>Pista.</strong> ${esc(q.hint)}`));
  const btn = $('[data-hint]');
  if (btn) { btn.disabled = true; btn.textContent = 'Pista revelada'; }
  buzz(6);
}

/* ── Gestos ───────────────────────────────────────────────── */
function attachSwipe(card, q) {
  if (q.type !== 'tf' || state.prefs.swipe === false) return;
  const tagT = card.querySelector('.swipe-tag.t');
  const tagF = card.querySelector('.swipe-tag.f');
  let st = null;

  const reset = () => {
    card.classList.add('anim');
    card.style.transform = '';
    if (tagT) tagT.style.opacity = 0;
    if (tagF) tagF.style.opacity = 0;
    setTimeout(() => card.classList.remove('anim'), 320);
  };

  card.addEventListener('pointerdown', e => {
    if (session?.locked || e.target.closest('button')) return;
    st = { x: e.clientX, y: e.clientY, id: e.pointerId, on: false };
  });

  card.addEventListener('pointermove', e => {
    if (!st || e.pointerId !== st.id) return;
    const dx = e.clientX - st.x;
    const dy = e.clientY - st.y;
    if (!st.on) {
      if (Math.abs(dx) < 12) return;
      if (Math.abs(dx) <= Math.abs(dy)) { st = null; return; }
      st.on = true;
      card.classList.remove('anim');
      try { card.setPointerCapture(st.id); } catch {}
    }
    if (e.cancelable) e.preventDefault();
    card.style.transform = `translateX(${dx}px) rotate(${dx * 0.04}deg)`;
    const k = Math.min(1, Math.abs(dx) / 100);
    if (tagT) tagT.style.opacity = dx > 0 ? k : 0;
    if (tagF) tagF.style.opacity = dx < 0 ? k : 0;
  });

  const up = e => {
    if (!st || (e.pointerId != null && e.pointerId !== st.id)) return;
    const dx = e.clientX - st.x;
    const engaged = st.on;
    st = null;
    if (!engaged) return;
    const threshold = Math.min(108, card.offsetWidth * 0.26);
    if (Math.abs(dx) >= threshold) { answer(dx > 0); return; }
    reset();
  };
  card.addEventListener('pointerup', up);
  card.addEventListener('pointercancel', up);
}

/* ── Cronómetro ───────────────────────────────────────────── */
function startTimer() {
  stopTimer();
  const rail = $('#timerRail');
  const fill = $('#timerFill');
  if (!session?.timeAttack) { rail.hidden = true; return; }
  rail.hidden = false;
  fill.classList.remove('low');
  fill.style.transition = 'none';
  fill.style.transform = 'scaleX(1)';
  void fill.offsetWidth;
  fill.style.transition = `transform ${session.seconds}s linear`;
  fill.style.transform = 'scaleX(0)';
  timers.end = setTimeout(() => answer(null), session.seconds * 1000);
  timers.low = setTimeout(() => fill.classList.add('low'), Math.max(0, session.seconds - 5) * 1000);
}

function stopTimer() {
  clearTimeout(timers.end);
  clearTimeout(timers.low);
  timers.end = timers.low = null;
  const fill = $('#timerFill');
  if (fill) {
    const now = getComputedStyle(fill).transform;
    fill.style.transition = 'none';
    fill.style.transform = now === 'none' ? 'scaleX(1)' : now;
  }
}

/* ── Resposta ─────────────────────────────────────────────── */
function answer(value) {
  if (!session || session.locked) return;
  session.locked = true;
  stopTimer();

  const q = session.deck[session.i];
  const timedOut = value === null;
  const ok = !timedOut && (q.type === 'tf' ? value === q.answer : value === q.answer);
  const firstTry = !session.seenIds.has(q.id);
  session.seenIds.add(q.id);

  // Feedback imediato nas opções / botões
  const card = topCard();
  if (card) {
    card.classList.add('anim');
    card.style.transform = '';
    if (q.type === 'mc') {
      card.querySelectorAll('.opt').forEach((b, i) => {
        b.disabled = true;
        if (i === q.answer) b.classList.add('correct');
        else if (i === value) b.classList.add('chosen-bad');
        else b.classList.add('muted');
      });
    }
  }
  if (q.type === 'tf') {
    const want = q.answer ? '[data-tf="1"]' : '[data-tf="0"]';
    $(want)?.style.setProperty('filter', 'brightness(1.35)');
    if (!ok && !timedOut) $(`[data-tf="${value ? 1 : 0}"]`)?.style.setProperty('opacity', '.4');
  }

  buzz(ok ? 14 : [22, 50, 22]);

  // Persistência
  const srs = record(q.id, ok);
  if (firstTry) {
    tally(q, ok);
    session.answered++;
    if (ok) session.correct++;
    session.results.push({ id: q.id, ok, timedOut, level: q.level, topic: q.topic, hinted: session.hinted.has(q.id) });
    logDay(1, ok ? 1 : 0);
    const newStreak = touchDay();
    if (newStreak) toast(`Dia ${newStreak} seguido de estudo`, { kind: 'ach', ms: 2600 });
  }
  if (ok) {
    clearWrong(q.id);
    if (srs.recovered) state.counters.recovered++;
    if (q.level >= 7 && !session.hinted.has(q.id)) state.counters.noHintHigh++;
  } else {
    pushWrong(q.id);
    maybeRequeue(q);
  }
  save();

  setTimeout(() => reveal(q, value, ok, timedOut, srs), REVEAL_DELAY);
  updateStats();
}

function maybeRequeue(q) {
  if (session.total < REQUEUE_MIN_DECK) return;
  if (session.requeues >= REQUEUE_MAX || session.requeued.has(q.id)) return;
  session.requeued.add(q.id);
  session.requeues++;
  session.deck.push(q);
  toast('Vais rever esta pergunta antes do fim', { ms: 2000 });
}

function reveal(q, value, ok, timedOut, srs) {
  const card = topCard();
  if (!card) return;

  const note = getNote(q.id);
  const given = q.type === 'tf'
    ? `Resposta correta: ${q.answer ? 'Verdadeiro' : 'Falso'}`
    : `Resposta correta: ${'ABCD'[q.answer]}) ${q.options[q.answer]}`;

  const head = timedOut ? 'Tempo esgotado' : (ok ? 'Correto' : 'Incorreto');
  const panel = el('div', `reveal ${ok ? 'ok' : 'bad'}`);
  panel.innerHTML = `
    <div class="reveal-head">
      <div class="reveal-badge">${ok ? '✓' : '✕'}</div>
      <div class="reveal-head-txt">
        <strong>${head}</strong>
        <small>${esc(given)}</small>
      </div>
    </div>
    <div class="reveal-body">
      <p class="reveal-kicker">Porque é que é assim</p>
      <p class="reveal-text">${esc(q.explanation)}</p>
      ${note ? `<div class="reveal-note"><strong>A tua nota:</strong>\n${esc(note)}</div>` : ''}
      ${q.ref ? `<p class="reveal-ref">Referência: ${esc(q.ref)}</p>` : ''}
      ${q.tags?.length ? `<div class="reveal-tags">${q.tags.map(t => `<span>${esc(t)}</span>`).join('')}</div>` : ''}
      <p class="reveal-srs">${esc(describeInterval(srs.interval))}</p>
    </div>`;
  card.appendChild(panel);
  renderDockNext();
}

function advance() {
  if (!session) return;
  const card = topCard();
  const last = session.results[session.results.length - 1];
  const dir = last && last.ok ? 1 : -1;
  session.i++;

  if (card) {
    card.classList.remove('anim');
    card.classList.add('gone');
    card.style.transform = `translateX(${dir * 135}%) rotate(${dir * 16}deg)`;
    setTimeout(() => { session && (session.locked = false, renderDeck()); }, 280);
  } else {
    session.locked = false;
    renderDeck();
  }
}

function finish() {
  const s = session;
  if (!s) return;
  commitSession(s);
  endSession();
}

function commitSession(s) {
  if (!s || !s.answered) return;
  state.totals.sessions++;
  state.counters.bestSession = Math.max(state.counters.bestSession || 0, s.answered);
  if (s.answered >= 10 && s.correct === s.answered) state.counters.perfect = (state.counters.perfect || 0) + 1;
  save();
}

/* ── Barra de estatísticas ────────────────────────────────── */
function updateStats() {
  if (!session) return;
  const done = session.answered;
  const total = session.deck.length;
  const q = session.deck[Math.min(session.i, session.deck.length - 1)];
  $('#qsProgress').textContent = `${Math.min(session.i + 1, total)}/${total}`;
  $('#qsCorrect').textContent = `${session.correct} ✓`;
  $('#qsAcc').textContent = pctLabel(session.correct, done);
  $('#qsLevel').textContent = q ? `N${q.level}` : 'N—';
  $('#progressFill').style.width = `${(done / Math.max(1, total)) * 100}%`;
}
