// A QR code as a small drawing, for the camera of a phone or tablet.
const make = require('qrcode-generator');
function drawQr(text) {
  const q = (make.default || make)(0, 'M'); q.addData(text); q.make();
  const n = q.getModuleCount(); let d = '';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) d += `M${x + 4} ${y + 4}h1v1h-1z`;
  return `<svg viewBox="0 0 ${n + 8} ${n + 8}" role="img" aria-label="QR code"><path fill="#fff" d="M0 0h${n + 8}v${n + 8}H0z"/><path fill="#000" shape-rendering="crispEdges" d="${d}"/></svg>`;
}
module.exports = { drawQr };
