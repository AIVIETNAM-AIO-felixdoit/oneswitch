import { predictWords } from './predict.js';
import { Scanner } from './scanner.js';

// Row-column scanning keyboard. The highlight moves down rows; one press picks a row,
// then the highlight moves across that row; a second press picks the key.
// Letters are placed by how often they appear in English, so common letters are reached
// in fewer scan steps than on a QWERTY layout.
export const LETTER_ROWS = [
  ['space', 'e', 't', 'a', 'o', 'i'],
  ['n', 's', 'h', 'r', 'd', 'l'],
  ['c', 'u', 'm', 'w', 'f', 'g'],
  ['y', 'p', 'b', 'v', 'k', 'delete'],
  ['done', 'j', 'x', 'q', 'z', 'cancel'],
  ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'],
];

export const QWERTY_ROWS = [
  ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'],
  ['q', 'w', 'e', 'r', 't', 'y', 'u', 'i', 'o', 'p'],
  ['a', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l'],
  ['z', 'x', 'c', 'v', 'b', 'n', 'm'],
  ['space', 'delete', 'enter'],
];

export function currentWord(text) {
  const m = text.match(/([a-z0-9']*)$/i);
  return m ? m[1] : '';
}

// Rows shown right now: a prediction row first when the user has started a word.
export function buildRows(text, history = {}) {
  const prefix = currentWord(text);
  const preds = prefix.length >= 1 ? predictWords(prefix, history, 4) : [];
  const rows = preds.length ? [preds.map((w) => `word:${w}`)] : [];
  return rows.concat(LETTER_ROWS);
}

export function applyKey(text, key) {
  if (key === 'space') return text.endsWith(' ') || text === '' ? text : text + ' ';
  if (key === 'delete') return text.slice(0, -1);
  if (key.startsWith('word:')) {
    const w = key.slice(5);
    const prefix = currentWord(text);
    return text.slice(0, text.length - prefix.length) + w + ' ';
  }
  if (key.length === 1) return text + key;
  return text;
}

function findKey(rows, key) {
  for (let r = 0; r < rows.length; r++) {
    const c = rows[r].indexOf(key);
    if (c !== -1) return { r, c };
  }
  return null;
}

// Cost model for typing `phrase`. Each pick of row r then key c costs the time for the
// highlight to reach r, then to reach c (Scanner.timeToSelect), and 2 presses.
// With `predict: true` the typist takes a predicted word as soon as it is offered.
export function typingCost(phrase, { layout = 'oneswitch', interval = 1000, history = {}, predict = true } = {}) {
  const target = phrase.toLowerCase();
  let text = '';
  let presses = 0;
  let time = 0;
  const pick = (r, c) => {
    presses += 2;
    time += Scanner.timeToSelect(r, interval) + Scanner.timeToSelect(c, interval);
  };
  let guard = 0;
  while (text.trimEnd() !== target.trimEnd() && guard++ < 500) {
    const rows = layout === 'qwerty' ? QWERTY_ROWS : buildRows(text, predict ? history : {});
    const usePred = layout !== 'qwerty' && predict;
    // the next word the typist wants
    const done = text.length;
    const rest = target.slice(done);
    if (usePred && rows[0][0]?.startsWith('word:')) {
      const word = (target.slice(0, done).match(/([a-z0-9']*)$/)[1] + rest).match(/^([a-z0-9']+)/)?.[1];
      const c = rows[0].indexOf(`word:${word}`);
      if (word && c !== -1) {
        pick(0, c);
        text = applyKey(text, `word:${word}`);
        continue;
      }
    }
    const ch = rest[0];
    const key = ch === ' ' ? 'space' : ch;
    const pos = findKey(rows, key);
    if (!pos) throw new Error(`No key for "${ch}"`);
    pick(pos.r, pos.c);
    text = applyKey(text, key);
  }
  // finish: pick "done" (or "enter" on QWERTY)
  const rows = layout === 'qwerty' ? QWERTY_ROWS : buildRows(text, history);
  const fin = findKey(rows, layout === 'qwerty' ? 'enter' : 'done');
  pick(fin.r, fin.c);
  return { presses, seconds: time / 1000 };
}

export function keyLabel(key) {
  if (key.startsWith('word:')) return key.slice(5);
  return { space: 'Space', delete: 'Delete', done: 'Done', cancel: 'Cancel', enter: 'Enter' }[key] || key.toUpperCase();
}
