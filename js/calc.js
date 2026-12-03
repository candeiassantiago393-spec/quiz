/* Calculadora científica. A expressão é interpretada por um analisador próprio
   (não usa eval) e a vírgula decimal é aceite, como no resto da aplicação. */

const FUNCS = ['sin', 'cos', 'tan', 'ln', 'log', 'sqrt'];

let expr = '';
let ghost = '';
let justEval = false;
let degrees = true;
let failed = false;

const $ = id => document.getElementById(id);

const KEYS = [
  { k: 'sin', label: 'sin', cls: 'fn' },
  { k: 'cos', label: 'cos', cls: 'fn' },
  { k: 'tan', label: 'tan', cls: 'fn' },
  { k: 'ln', label: 'ln', cls: 'fn' },
  { k: 'log', label: 'log', cls: 'fn' },
  { k: 'del', label: '⌫', cls: 'op' },
  { k: 'sqrt', label: '√', cls: 'fn' },
  { k: 'sq', label: 'x²', cls: 'fn' },
  { k: 'pow', label: 'xʸ', cls: 'fn' },
  { k: '(', label: '(', cls: 'fn' },
  { k: ')', label: ')', cls: 'fn' },
  { k: '/', label: '÷', cls: 'op' },
  { k: '7', label: '7' },
  { k: '8', label: '8' },
  { k: '9', label: '9' },
  { k: 'pi', label: 'π', cls: 'fn' },
  { k: 'e', label: 'e', cls: 'fn' },
  { k: '*', label: '×', cls: 'op' },
  { k: '4', label: '4' },
  { k: '5', label: '5' },
  { k: '6', label: '6' },
  { k: 'inv', label: '1/x', cls: 'fn' },
  { k: 'pm', label: '±', cls: 'fn' },
  { k: '-', label: '−', cls: 'op' },
  { k: '1', label: '1' },
  { k: '2', label: '2' },
  { k: '3', label: '3' },
  { k: '%', label: '%', cls: 'fn' },
  { k: 'mode', label: 'DEG', cls: 'fn', id: 'calcMode' },
  { k: '+', label: '+', cls: 'op' },
  { k: '0', label: '0', cls: 'zero' },
  { k: '.', label: ',' },
  { k: 'c', label: 'C', cls: 'op' },
  { k: '=', label: '=', cls: 'eq' }
];

export function initCalc() {
  const keys = $('calcKeys');
  for (const key of KEYS) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'calc-key' + (key.cls ? ' ' + key.cls : '');
    b.textContent = key.label;
    b.dataset.k = key.k;
    if (key.id) b.id = key.id;
    keys.appendChild(b);
  }
  keys.addEventListener('click', e => {
    const b = e.target.closest('[data-k]');
    if (b) press(b.dataset.k);
  });
  $('calcClose').addEventListener('click', closeCalc);
  $('calcBackdrop').addEventListener('click', closeCalc);
  document.querySelectorAll('[data-calc]').forEach(b => {
    b.addEventListener('click', () => {
      if ($('calc').hidden) openCalc();
      else closeCalc();
    });
  });
  document.addEventListener('keydown', onKey, true);
  render();
}

export function calcOpen() {
  const node = $('calc');
  return !!node && !node.hidden;
}

function openCalc() {
  $('calc').hidden = false;
  $('calcBackdrop').hidden = false;
  render();
}

function closeCalc() {
  $('calc').hidden = true;
  $('calcBackdrop').hidden = true;
}

function onKey(e) {
  if (!calcOpen()) return;
  if (e.key === 'Escape') {
    e.preventDefault();
    e.stopPropagation();
    closeCalc();
    return;
  }
  const key = /^[0-9]$/.test(e.key) ? e.key
    : e.key === 'Enter' ? '='
    : e.key === 'Backspace' ? 'del'
    : e.key === 'Delete' ? 'c'
    : '0123456789'.includes(e.key) ? e.key
    : { ',': '.', '.': '.', '+': '+', '-': '-', '*': '*', '/': '/', '%': '%', '(': '(', ')': ')', '^': 'pow', e: 'e', E: 'e', p: 'pi', P: 'pi' }[e.key];
  if (!key) return;
  e.preventDefault();
  e.stopPropagation();
  press(key);
}

function press(k) {
  failed = false;
  if (k === 'c') { expr = ''; ghost = ''; justEval = false; }
  else if (k === 'del') backspace();
  else if (k === '=') equals();
  else if (k === 'mode') {
    degrees = !degrees;
    const b = $('calcMode');
    if (b) b.textContent = degrees ? 'DEG' : 'RAD';
  }
  else if (k === 'pm') toggleSign();
  else if (k === 'inv') reciprocal();
  else if (k === 'sq') append('^2');
  else if (k === 'pow') appendOp('^');
  else if (k === '%') append('%');
  else if (FUNCS.includes(k)) insertFn(k);
  else if (k === 'pi' || k === 'e') insertConst(k);
  else if (k === '(') openParen();
  else if (k === ')') append(')');
  else if ('+-*/'.includes(k)) appendOp(k);
  else if (k === '.') dot();
  else if (/^[0-9]$/.test(k)) digit(k);
  render();
}

function digit(d) {
  if (justEval) { expr = ''; justEval = false; }
  if (expr.length > 180) return;
  expr += d;
}

function dot() {
  if (justEval) { expr = '0.'; justEval = false; return; }
  const m = expr.match(/(?:^|[+\-*/^(])(\d*\.?\d*)$/);
  if (!m || m[1].includes('.')) return;
  expr += m[1] ? '.' : '0.';
}

function appendOp(sym) {
  justEval = false;
  if (!expr) {
    if (sym === '-') expr = '-';
    return;
  }
  if (/[+\-*/^]$/.test(expr)) {
    if (expr === '-' ) return;
    expr = expr.slice(0, -1) + sym;
    return;
  }
  expr += sym;
}

function append(text) {
  if (justEval && text === ')') { justEval = false; }
  if (!expr || /[+\-*/^(]$/.test(expr)) return;
  if (expr.length > 180) return;
  justEval = false;
  expr += text;
}

function openParen() {
  if (justEval) justEval = false;
  if (expr.length > 180) return;
  if (needsMul()) expr += '*';
  expr += '(';
}

function insertFn(name) {
  if (expr.length > 160) return;
  if (justEval && expr) {
    expr = `${name}(${expr})`;
    justEval = false;
    return;
  }
  justEval = false;
  if (needsMul()) expr += '*';
  expr += name + '(';
}

function insertConst(name) {
  if (justEval) justEval = false;
  if (expr.length > 180) return;
  if (needsMul()) expr += '*';
  expr += name;
}

function reciprocal() {
  if (!expr || /[+\-*/^(]$/.test(expr)) return;
  expr = `1/(${expr})`;
  justEval = false;
}

function toggleSign() {
  justEval = false;
  const m = expr.match(/^(.*?)(-?)(\d+(?:\.\d+)?(?:e[+\-]?\d+)?)$/i);
  if (!m) {
    if (expr && !/[+\-*/^(]$/.test(expr)) expr = `-(${expr})`;
    else if (!expr) expr = '-';
    return;
  }
  const pre = m[1];
  const sign = m[2];
  const num = m[3];
  if (pre !== '' && !/[+\-*/^(]$/.test(pre)) return;
  expr = sign === '-' ? pre + num : pre + '-' + num;
}

function backspace() {
  justEval = false;
  failed = false;
  const fn = expr.match(/(?:sin|cos|tan|ln|log|sqrt)\($/);
  expr = fn ? expr.slice(0, -fn[0].length) : expr.slice(0, -1);
}

function needsMul() {
  return /[\d)]$/.test(expr) || /(pi|e)$/.test(expr);
}

function equals() {
  if (!expr) return;
  try {
    const value = evaluate(expr, degrees);
    ghost = expr;
    expr = canonical(value);
    justEval = true;
    failed = false;
  } catch {
    failed = true;
  }
}

function render() {
  const exprEl = $('calcExpr');
  const valEl = $('calcValue');
  if (!exprEl || !valEl) return;
  exprEl.textContent = pretty(justEval ? ghost : expr);
  if (failed) {
    valEl.textContent = 'Erro';
    valEl.classList.add('err');
    return;
  }
  const preview = previewOf(expr);
  valEl.classList.toggle('err', preview.err);
  valEl.textContent = preview.text;
}

function previewOf(src) {
  if (!src) return { text: '0', err: false };
  if (incomplete(src)) return { text: justEval ? format(Number(src)) : '', err: false };
  try {
    return { text: format(evaluate(src, degrees)), err: false };
  } catch {
    return { text: 'Erro', err: true };
  }
}

function incomplete(src) {
  if (/[+\-*/^(]$/.test(src)) return true;
  let depth = 0;
  for (const c of src) {
    if (c === '(') depth++;
    else if (c === ')') depth--;
  }
  return depth !== 0;
}

function pretty(src) {
  return src
    .replace(/sqrt/g, '√')
    .replace(/\*/g, '×')
    .replace(/\//g, '÷')
    .replace(/pi/g, 'π')
    .replace(/\./g, ',');
}

function format(n) {
  if (!Number.isFinite(n)) return 'Erro';
  const abs = Math.abs(n);
  let s;
  if (n !== 0 && (abs >= 1e10 || abs < 1e-6)) {
    s = n.toExponential(6).replace(/(\.\d*?)0+e/, '$1e').replace(/\.e/, 'e');
  } else {
    s = String(Number(n.toPrecision(10)));
  }
  return s.replace('.', ',');
}

function canonical(n) {
  if (!Number.isFinite(n)) throw new Error('nan');
  const abs = Math.abs(n);
  if (n !== 0 && (abs >= 1e10 || abs < 1e-6)) {
    return n.toExponential(10).replace(/(\.\d*?)0+e/, '$1e').replace(/\.e/, 'e');
  }
  return String(Number(n.toPrecision(12)));
}

export function evaluate(src, useDegrees = true) {
  const tokens = tokenize(src);
  let i = 0;
  const peek = () => tokens[i];
  const eat = () => tokens[i++];
  const rad = x => (useDegrees ? x * Math.PI / 180 : x);
  const table = {
    sin: x => Math.sin(rad(x)),
    cos: x => Math.cos(rad(x)),
    tan: x => Math.tan(rad(x)),
    ln: Math.log,
    log: Math.log10,
    sqrt: Math.sqrt
  };

  const value = parseExpr();
  if (peek()) throw new Error('sobra');
  if (!Number.isFinite(value)) throw new Error('nan');
  return value;

  function parseExpr() {
    let left = parseTerm();
    while (peek()?.t === 'op' && (peek().v === '+' || peek().v === '-')) {
      const op = eat().v;
      const right = parseTerm();
      left = op === '+' ? left + right : left - right;
    }
    return left;
  }

  function parseTerm() {
    let left = parseUnary();
    while (peek()?.t === 'op' && (peek().v === '*' || peek().v === '/')) {
      const op = eat().v;
      const right = parseUnary();
      left = op === '*' ? left * right : left / right;
    }
    return left;
  }

  function parseUnary() {
    if (peek()?.t === 'op' && (peek().v === '-' || peek().v === '+')) {
      const op = eat().v;
      const v = parseUnary();
      return op === '-' ? -v : v;
    }
    return parsePow();
  }

  function parsePow() {
    const left = parsePost();
    if (peek()?.t === 'op' && peek().v === '^') {
      eat();
      return left ** parseUnary();
    }
    return left;
  }

  function parsePost() {
    let v = parsePrimary();
    while (peek()?.t === 'op' && peek().v === '%') {
      eat();
      v /= 100;
    }
    return v;
  }

  function parsePrimary() {
    const tok = peek();
    if (!tok) throw new Error('fim');
    if (tok.t === 'num') { eat(); return tok.v; }
    if (tok.t === 'id') {
      eat();
      if (tok.v === 'pi') return Math.PI;
      if (tok.v === 'e') return Math.E;
      const fn = table[tok.v];
      if (!fn) throw new Error('fn');
      if (peek()?.v !== '(') throw new Error('paren');
      eat();
      const arg = parseExpr();
      if (peek()?.v !== ')') throw new Error('paren');
      eat();
      return fn(arg);
    }
    if (tok.t === 'op' && tok.v === '(') {
      eat();
      const v = parseExpr();
      if (peek()?.v !== ')') throw new Error('paren');
      eat();
      return v;
    }
    throw new Error('tok');
  }
}

function tokenize(src) {
  const s = String(src).replace(/,/g, '.').replace(/π/g, 'pi').replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-').replace(/√/g, 'sqrt');
  const raw = [];
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (c === ' ') { i++; continue; }
    if (/[0-9.]/.test(c)) {
      const m = s.slice(i).match(/^(?:\d+\.?\d*|\.\d+)(?:e[+\-]?\d+)?/i);
      if (!m) throw new Error('num');
      raw.push({ t: 'num', v: Number(m[0]) });
      i += m[0].length;
      continue;
    }
    if (/[a-z]/i.test(c)) {
      const m = s.slice(i).match(/^[a-z]+/i);
      raw.push({ t: 'id', v: m[0].toLowerCase() });
      i += m[0].length;
      continue;
    }
    if ('+-*/^()%'.includes(c)) {
      raw.push({ t: 'op', v: c });
      i++;
      continue;
    }
    throw new Error('char');
  }

  const tokens = [];
  for (const tok of raw) {
    const prev = tokens[tokens.length - 1];
    const prevValue = prev && (prev.t === 'num' || (prev.t === 'op' && prev.v === ')') || (prev.t === 'id' && (prev.v === 'pi' || prev.v === 'e')));
    const nextValue = tok.t === 'num' || tok.t === 'id' || (tok.t === 'op' && tok.v === '(');
    if (prevValue && nextValue) tokens.push({ t: 'op', v: '*' });
    tokens.push(tok);
  }
  return tokens;
}
