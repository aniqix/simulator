// The analyses run here, so the page keeps answering and Stop can end a long run.
import { run } from './run.js';

let last = 0;
onmessage = ({ data }) => {
  try { postMessage({ done: run(data, (part, name) => { const t = performance.now(); if (t - last > 100) { last = t; postMessage({ part, name }); } }) }); }
  catch (e) { postMessage({ done: { notes: [{ line: 0, kind: 'error', text: `This circuit stopped the calculation: ${e.message}.` }] } }); }
};
