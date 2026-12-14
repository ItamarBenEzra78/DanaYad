/*
 * Writing layout: how handwritten text sits on the page, as opposed to how
 * a word processor sets it. Applied by scrambleText() and undone by
 * unscrambleText(); every change is recorded on the element it touches so
 * the original markup comes back exactly.
 *
 *   grids      consecutive "label: n, n, n" lines (a matrix written row by
 *              row) become a hand-drawn table
 *   equations  a run of equations on one line ("A = 1, B = 3 + 1 = 4, ...")
 *              gets one line per equation
 *   headings   "שאלה 3" / "סעיף 2" get a line under them (no circles: Itamar
 *              found them distracting)
 *   rhythm     uneven vertical space between blocks, more before a heading
 *   formulas   x_j, x^2, sum_{j}, frac{a}{b}, sqrt{x} drawn as handwritten math
 *              (js/handwriting/Formulas.js)
 *   clauses    a line ends after a comma or full stop once it has run
 *              55–85% of the width, instead of at the margin (applied after
 *              scrambling, when words are measurable)
 */

import { renderFormulas, mathToHtml } from './Formulas.js';

const ORIG = 'hwOrig';          // dataset key: innerHTML before this module touched the block
const BLOCKS = 'div, p, li, h1, h2, h3, h4';
// A grid row: "label: cell, cell, ..." where a cell is a number, "-" (left empty), ∞ or a short symbol (y, F).
const CELL = String.raw`(?:-?\d+(?:\.\d+)?|-|∞|[A-Za-z]\w{0,3})`;
const RE_GRID = new RegExp(String.raw`^([^:,]{1,24}):\s*(${CELL}(?:\s*,\s*${CELL})+)\s*$`);
const WIDE_GRID = 10;            // columns from which cells get tighter
const RE_HEADING = /^(חלק|שאלה|תרגיל|סעיף)\s+(\d+)\b(.*)$/;
// (\b is ASCII-only in JS, so Hebrew words are bounded with a lookahead instead)
const RE_RESULT = /^(→|=>|<=|⇐|לכן(?=\s)|ולכן(?=\s)|סה"כ(?=\s))/;
const RE_MARK = /^(הוכחה|בדיקה)(?=[\s:])/;
const RE_EQ = /(^|[,;]\s*)([A-Za-z][\w'^]{0,5}\s*=)/g;
const RE_HEBREW = /[א-ת]/;

function blocksOf(ed) {
  return Array.from(ed.querySelectorAll(BLOCKS)).filter(b => !b.querySelector(BLOCKS) || b.tagName === 'LI');
}

function remember(block) {
  if (!(ORIG in block.dataset)) block.dataset[ORIG] = block.innerHTML;
}

function esc(s) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/* ── before scrambling: structure from the text ─────────────────────── */

function convertGrids(ed) {
  const blocks = blocksOf(ed);
  let i = 0;
  while (i < blocks.length) {
    const run = [];
    let cols = -1;
    for (let j = i; j < blocks.length; j++) {
      const b = blocks[j];
      if (b.children.length > 0 && b.textContent !== b.innerText) break;
      const m = RE_GRID.exec(b.textContent.trim());
      if (!m) break;
      const cells = m[2].split(/\s*,\s*/);
      if (cols >= 0 && cells.length !== cols) break;
      if (j > i && blocks[j].previousElementSibling !== blocks[j - 1]) break;
      cols = cells.length;
      run.push({ block: b, label: m[1].trim(), cells });
    }
    // a matrix written row by row; a single long row (5+ cells) is a matrix too
    if (run.length >= 2 || (run.length === 1 && run[0].cells.length >= 5)) {
      const first = run[0].block;
      const wrap = document.createElement('div');
      wrap.className = 'hw-grid-wrap';
      wrap.dataset[ORIG] = run.map(r => r.block.outerHTML).join('');
      // a label such as "V_t = Q_t" is a formula and reads left to right
      const th = label => `<th${RE_HEBREW.test(label) ? '' : ' dir="ltr"'}>${mathToHtml(label)}</th>`;
      const rows = run.map(r => `<tr>${th(r.label)}${r.cells.map(c => c === '-' ? '<td></td>' : `<td${/[\u05D0-\u05EA]/.test(c) ? '' : ' dir="ltr"'}>${esc(c)}</td>`).join('')}</tr>`).join('');
      // a matrix with named rows and columns (P^1: A, D, E ...) is written left to right, as in the course
      const matrix = run.length >= 2 && run[0].cells.every(c => /^[A-Za-z]/.test(c)) && run.every(r => !RE_HEBREW.test(r.label));
      wrap.innerHTML = `<table class="hw-grid${cols >= WIDE_GRID ? ' hw-grid-wide' : ''}" dir="${matrix ? 'ltr' : 'rtl'}">${rows}</table>`;
      first.replaceWith(wrap);
      run.slice(1).forEach(r => r.block.remove());
      i += run.length;
    } else {
      i++;
    }
  }
}

function splitEquations(ed) {
  for (const b of blocksOf(ed)) {
    if (b.children.length > 0) continue;
    const text = b.textContent;
    const starts = [];
    for (const m of text.matchAll(RE_EQ)) starts.push(m.index + m[1].length);
    if (starts.length < 2) continue;
    // keep the lead-in ("כלומר:") on the first line, then one equation per line
    const parts = [];
    let prev = 0;
    for (const s of starts) {
      const piece = text.slice(prev, s).replace(/[,;]\s*$/, '').trim();
      if (piece) parts.push(piece);
      prev = s;
    }
    parts.push(text.slice(prev).trim());
    remember(b);
    b.innerHTML = parts.map((p, k) => `<span class="hw-eqline${k === 0 && RE_HEBREW.test(p) && !/=/.test(p) ? ' hw-eqlead' : ''}">${esc(p)}</span>`).join('');
  }
}

function markHeadings(ed) {
  for (const b of blocksOf(ed)) {
    const m = RE_HEADING.exec(b.textContent.trim());
    if (!m || b.children.length > 1) continue;
    remember(b);
    const color = b.firstElementChild && b.firstElementChild.style ? b.firstElementChild.style.color : '';
    b.innerHTML = `<span class="hw-heading"${color ? ` style="color:${color}"` : ''}>${esc(m[1])} ${m[2]}${esc(m[3])}</span>`;
  }
}

/** The first text node of a block, or null. */
function firstText(block) {
  const w = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
  let t;
  while ((t = w.nextNode())) if (/\S/.test(t.data)) return t;
  return null;
}

/** A result line gets a drawn arrow; a proof / check line gets a ⊗ mark, like a grader's pen. */
function markLines(ed) {
  for (const b of blocksOf(ed)) {
    const t = firstText(b);
    if (!t) continue;
    const text = t.data;
    let m;
    if ((m = RE_RESULT.exec(text))) {
      remember(b);
      const arrow = document.createElement('span');
      arrow.className = 'hw-arrow';
      const keep = /^[→⇐]|^=>|^<=/.test(m[1]) ? text.slice(m[0].length).trimStart() : text;
      t.replaceWith(arrow, document.createTextNode(keep));
      b.classList.add('hw-result');
    } else if ((m = RE_MARK.exec(text))) {
      remember(b);
      const mark = document.createElement('span');
      mark.className = 'hw-mark';
      t.replaceWith(mark, document.createTextNode(text));
    }
  }
}

/* Nothing on a handwritten page lines up: the right margin wanders down the
 * page, each block sits at its own slight angle, a formula is indented by eye
 * and the ink goes lighter as the pen runs. These wander slowly (a random walk,
 * one step per block, bounded) rather than jumping, because a hand drifts. */
const SLANT_STEP = 0.35, SLANT_MAX = 1.0;    // degrees, the line's angle
const MARGIN_STEP = 0.8, MARGIN_MAX = 2.2;   // em, how far the margin creeps in
const MATH_INDENT = 0.5, MATH_SPREAD = 2.4;  // em, a formula is placed by eye
const SIZE_STEP = 0.02, SIZE_MAX = 0.04;     // em, the writing grows and shrinks
const BLOCK_INK = 0.1;                       // how much lighter a whole block can go

function rhythm(ed, rand) {
  let prevMath = false, slant = 0, margin = 0.4, size = 0;
  const walk = (v, step, max, min = -max) =>
    Math.max(min, Math.min(max, v + (rand() - 0.5) * 2 * step));
  for (const b of blocksOf(ed)) {
    if (b.closest('table')) continue;
    const heading = !!b.querySelector('.hw-heading');
    const mathEl = b.classList.contains('hw-math') ? b : b.querySelector('.hw-math');
    const math = !!mathEl || b.classList.contains('hw-grid-wrap') ||
                 !!b.querySelector('.hw-grid-wrap');
    // A hand gives the working room: a wide gap where the Hebrew stops and the
    // maths starts, and again where it goes back to words. Equations that follow
    // one another stay close, because they are one thought.
    let mt;
    if (heading) mt = 1.0 + rand() * 0.9;
    else if (math && prevMath) mt = 0.05 + rand() * 0.45;
    else if (math !== prevMath) mt = 1.5 + rand() * 0.8;
    else mt = 0.15 + rand() * 0.75;
    b.dataset.hwMt = '1';
    b.style.marginTop = `${mt.toFixed(2)}em`;
    slant = walk(slant, SLANT_STEP, SLANT_MAX);
    margin = walk(margin, MARGIN_STEP, MARGIN_MAX, 0);
    size = walk(size, SIZE_STEP, SIZE_MAX);
    b.style.transform = `rotate(${slant.toFixed(2)}deg)`;
    b.style.fontSize = `${(1 + size).toFixed(3)}em`;
    if (mathEl) mathEl.style.paddingLeft = `${(MATH_INDENT + rand() * MATH_SPREAD).toFixed(2)}em`;
    else if (!math) b.style.paddingInlineStart = `${margin.toFixed(2)}em`;
    if (BLOCK_INK) b.style.opacity = (1 - rand() * BLOCK_INK).toFixed(3);
    prevMath = math;
  }
}

/* ── a hand-drawn table: no two columns, rows or lines are the same ───
 * A ruled table drawn by hand is never square. The columns come out at
 * slightly different widths and stay at that width down the page, the rows
 * are not equally tall, and the ruling is heavier where the pen slowed.
 * Without this a matrix is the one thing on the page that reads as printed.
 */
const GRID_ROT = 1.1;        // degrees, total, over the whole table
const GRID_SHIFT = 2.4;      // em, total, how far off centre the table is drawn
const GRID_COL = 0.34;       // em, total, on a column's width
const GRID_ROW = 0.11;       // em, total, on a row's height
const GRID_RULE = 0.8;       // px, total, around the 1.5px ruling

function handwriteGrids(ed, rand) {
  for (const table of ed.querySelectorAll('table.hw-grid')) {
    const wide = table.classList.contains('hw-grid-wide');
    const padTd = wide ? 0.28 : 0.6, padTh = wide ? 0.4 : 0.7, minTd = wide ? 1.7 : 2.2;
    // and it is not centred on the page either: a hand starts it where the pen is
    const shift = (rand() - 0.5) * (wide ? GRID_SHIFT / 3 : GRID_SHIFT);
    table.style.transform =
      `translateX(${shift.toFixed(2)}em) rotate(${((rand() - 0.5) * GRID_ROT).toFixed(2)}deg)`;
    const rows = Array.from(table.rows);
    const cols = Math.max(...rows.map(r => r.cells.length));
    // the hand holds a column roughly steady down the table, so the jitter is
    // drawn once per column, not once per cell
    const col = Array.from({ length: cols }, () => (rand() - 0.5) * GRID_COL);
    for (const row of rows) {
      const tall = (rand() - 0.5) * GRID_ROW;
      Array.from(row.cells).forEach((cell, c) => {
        const base = cell.tagName === 'TH' ? padTh : padTd;
        cell.style.paddingInline = `${Math.max(0.15, base + col[c] / 2).toFixed(3)}em`;
        cell.style.paddingBlock = `${Math.max(0.08, 0.2 + tall).toFixed(3)}em`;
        if (cell.tagName === 'TD') cell.style.minWidth = `${Math.max(1.2, minTd + col[c]).toFixed(3)}em`;
        // each side of each cell is ruled with its own pressure; with
        // border-collapse this breaks every line into uneven segments
        cell.style.borderWidth = [0, 0, 0, 0]
          .map(() => `${(1.5 + (rand() - 0.5) * GRID_RULE).toFixed(2)}px`).join(' ');
      });
    }
  }
}

export function layoutBeforeScramble(ed, rand) {
  convertGrids(ed);
  handwriteGrids(ed, rand);
  splitEquations(ed);
  markHeadings(ed);
  markLines(ed);
  renderFormulas(ed, remember);
  rhythm(ed, rand);
}

/* ── after scrambling: lines end where a hand would stop ─────────────── */

const CLAUSE_END = /[,.;:!?)׃]$/;

export function wrapClauses(ed, rand) {
  for (const b of blocksOf(ed)) {
    if (b.closest('table') || b.querySelector('.hw-eqline')) continue;
    const words = Array.from(b.querySelectorAll('.hw-w'));
    if (words.length < 6) continue;
    const width = b.clientWidth;
    if (!width) continue;
    const rtl = getComputedStyle(b).direction === 'rtl';
    let target = (0.55 + rand() * 0.3) * width;
    let lineStart = null;
    for (const w of words) {
      const r = w.getBoundingClientRect();
      if (lineStart === null || (rtl ? r.right > lineStart.edge + 2 : r.left < lineStart.edge - 2) ||
          Math.abs(r.top - lineStart.top) > r.height) {
        lineStart = { edge: rtl ? r.right : r.left, top: r.top };
      }
      const used = rtl ? lineStart.edge - r.left : r.right - lineStart.edge;
      // never inside a list of numbers ("1, 3, 5"): a clause continues with a word
      const next = words[words.indexOf(w) + 1];
      const intoNumber = next && /^[\d(]/.test(next.textContent);
      if (used >= target && CLAUSE_END.test(w.textContent) && next && !intoNumber) {
        const br = document.createElement('br');
        br.className = 'hw-br';
        w.after(br);
        lineStart = null;
        target = (0.55 + rand() * 0.3) * width;
      }
    }
  }
}

/* ── undo ──────────────────────────────────────────────────────────── */

export function undoLayout(ed) {
  ed.querySelectorAll('br.hw-br').forEach(br => br.remove());
  ed.querySelectorAll('[data-hw-mt]').forEach(b => {
    b.style.marginTop = '';
    b.style.transform = '';
    b.style.fontSize = '';
    b.style.paddingInlineStart = '';
    b.style.opacity = '';
    delete b.dataset.hwMt;
    if (!b.getAttribute('style')) b.removeAttribute('style');
  });
  ed.querySelectorAll('.hw-grid-wrap').forEach(wrap => {
    const tpl = document.createElement('template');
    tpl.innerHTML = wrap.dataset[ORIG];
    wrap.replaceWith(tpl.content);
  });
  ed.querySelectorAll(`[data-hw-orig]`).forEach(b => {
    b.innerHTML = b.dataset[ORIG];
    delete b.dataset[ORIG];
    b.classList.remove('hw-result');
    if (!b.getAttribute('class')) b.removeAttribute('class');
  });
  ed.querySelectorAll('.hw-math').forEach(b => {
    b.classList.remove('hw-math');
    b.style.paddingLeft = '';
    if (!b.getAttribute('style')) b.removeAttribute('style');
    if (!b.getAttribute('class')) b.removeAttribute('class');
  });
}
