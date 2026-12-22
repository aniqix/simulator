// A programmable logic array with three inputs and two outputs.
import { truthFromExpr } from '../shared/boolean.js';

export const VARS = ['A', 'B', 'C'];
// A term: and[i] joins it to line A, A', B, B', C or C'; or[j] joins it to output j. A term joined to no input is unused and gives 0.
export const literals = (inp) => inp.flatMap(v => [v, 1 - v]);
export const productOf = (t, inp) => +(t.and.some(Boolean) && t.and.every((on, i) => !on || literals(inp)[i]));
export const outputOf = (terms, j, inp) => +terms.some(t => t.or[j] && productOf(t, inp));
export const nameOf = (t) => t.and.map((on, i) => (on ? VARS[i >> 1] + (i & 1 ? '′' : '') : '')).join('');
export const equation = (terms, j) => [...new Set(terms.filter(t => t.or[j] && nameOf(t)).map(nameOf))].join(' + ') || '0';

/** The minterms of an expression in A, B and C. Throws an error with a readable message. */
export function minterms(src) { return truthFromExpr(src.toUpperCase().replace(/[′’]/g, "'"), VARS).values.flatMap((v, m) => (v ? [m] : [])); }

/** Connections for two functions with the fewest product terms, then the fewest inputs. A term may feed both outputs. */
export function program(f, g) {
  const all = [];
  for (let mask = 0; mask < 7; mask++) for (let value = 0; value < 8; value++) if (!(value & mask)) {
    const covers = [0, 1, 2, 3, 4, 5, 6, 7].filter(m => (m & ~mask) === value), feeds = [f, g].map(ones => covers.every(m => ones.includes(m)));
    if (feeds.some(Boolean)) all.push({ covers, feeds, and: VARS.flatMap((_, i) => { const bit = 4 >> i; return mask & bit ? [false, false] : [!!(value & bit), !(value & bit)]; }) });
  }
  const useful = all.filter(c => !all.some(d => d.covers.length > c.covers.length && c.covers.every(m => d.covers.includes(m)) && c.feeds.every((on, j) => !on || d.feeds[j])));
  const need = [f, g].flatMap((ones, j) => ones.map(m => [j, m])), size = (picked) => 100 * picked.length + picked.flatMap(c => c.and).filter(Boolean).length; let best = null;
  (function search(picked) {
    const miss = need.find(([j, m]) => !picked.some(c => c.feeds[j] && c.covers.includes(m)));
    if (!miss) { if (!best || size(picked) < size(best)) best = picked; } else if (!best || picked.length < best.length) for (const c of useful) if (c.feeds[miss[0]] && c.covers.includes(miss[1])) search([...picked, c]);
  })([]);
  const terms = best.map(c => ({ covers: c.covers, and: c.and, or: [...c.feeds] })).sort((a, b) => b.covers.length - a.covers.length);
  [f, g].forEach((ones, j) => [...terms].reverse().forEach(t => { if (t.or[j] && ones.every(m => terms.some(o => o !== t && o.or[j] && o.covers.includes(m)))) t.or[j] = false; })); // leave out joints that add nothing
  return terms.map(({ and, or }) => ({ and, or }));
}
