import { WORDS } from './words.js';

// Order a screen's options so the most likely one is scanned first.
// Every scan step costs the user time, so moving the right option from
// position 4 to position 0 saves 4 scan steps on every use.
//
// score = prior (designer's guess) + learned count for this screen and previous action.
// Items with `pin: 'first'` or `pin: 'last'` keep their place (Undo, Back).
export function rankItems(items, { counts = {}, screen = '', prev = '' } = {}) {
  const first = items.filter((i) => i.pin === 'first');
  const last = items.filter((i) => i.pin === 'last');
  const middle = items
    .filter((i) => !i.pin)
    .map((item, order) => {
      const learned = counts[`${screen}|${prev}|${item.id}`] || 0;
      const general = counts[`${screen}||${item.id}`] || 0;
      return { item, order, score: (item.prior || 0) + learned * 1.0 + general * 0.25 };
    })
    .sort((a, b) => b.score - a.score || a.order - b.order)
    .map((x) => x.item);
  return [...first, ...middle, ...last];
}

export function learn(counts, { screen, prev, id }) {
  const k1 = `${screen}|${prev}|${id}`;
  const k2 = `${screen}||${id}`;
  counts[k1] = (counts[k1] || 0) + 1;
  counts[k2] = (counts[k2] || 0) + 1;
  return counts;
}

const RANK = new Map(WORDS.map((w, i) => [w, i]));

// Predict up to n words that start with `prefix`.
// Words the user has typed before come first (most used first), then the built-in list.
export function predictWords(prefix, history = {}, n = 4) {
  const p = prefix.toLowerCase();
  const out = [];
  const seen = new Set();
  const mine = Object.entries(history)
    .filter(([w]) => w.startsWith(p) && w !== p)
    .sort((a, b) => b[1] - a[1]);
  for (const [w] of mine) {
    if (out.length >= n) break;
    out.push(w);
    seen.add(w);
  }
  for (const w of WORDS) {
    if (out.length >= n) break;
    if (w.startsWith(p) && w !== p && !seen.has(w)) {
      out.push(w);
      seen.add(w);
    }
  }
  return out.sort((a, b) => {
    const ha = history[a] || 0;
    const hb = history[b] || 0;
    if (ha !== hb) return hb - ha;
    return (RANK.get(a) ?? 1e9) - (RANK.get(b) ?? 1e9);
  });
}

export function rememberWords(history, text) {
  for (const w of text.toLowerCase().split(/[^a-z0-9']+/)) {
    if (w.length >= 2) history[w] = (history[w] || 0) + 1;
  }
  return history;
}
