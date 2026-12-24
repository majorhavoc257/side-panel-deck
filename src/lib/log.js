// Keeps the last few hundred log lines in memory so problems can be looked at later.
const lines = [];
function add(from, args) {
  const text = args.map((a) => (a instanceof Error ? a.stack : typeof a === 'string' ? a : JSON.stringify(a))).join(' ').slice(0, 2000);
  const last = lines.at(-1);
  if (last && last.from === from && last.text === text) { last.times++; last.at = new Date().toISOString(); return; }
  lines.push({ at: new Date().toISOString(), from, text, times: 1 });
  if (lines.length > 400) lines.shift();
}
for (const level of ['log', 'warn', 'error']) {
  const real = console[level];
  console[level] = (...args) => { add(level, args); real(...args); };
}
module.exports = { lines, add };
