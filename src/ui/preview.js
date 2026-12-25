// Inside the editor this page is only a picture of the deck: it gets its data from the editor and controls nothing.
if (!window.api) {
  const hear = {}, wait = {};
  const first = new Promise((r) => { wait.load = r; });
  window.PREVIEW = true;
  window.api = new Proxy({ load: () => first }, { get: (own, name) => own[name] || (name.startsWith('on') ? (fn) => { hear[name] = fn; } : async () => null) });
  addEventListener('message', (e) => {
    if (e.source !== parent) return;
    const { what, data } = e.data || {};
    if (what === 'load') { clearInterval(knock); wait.load(data); } else if (/^on[A-Z]\w+$/.test(what)) hear[what]?.(data);
  });
  // Tells the editor where every button is, so it can put its own handles on top.
  let sent = '';
  window.afterPaint = () => {
    const spots = [...document.querySelectorAll('#stage > .page:last-child .key')].map((k) => ({ slot: Number(k.dataset.slot), x: k.offsetLeft + k.offsetParent.getBoundingClientRect().left, y: k.offsetTop + k.offsetParent.getBoundingClientRect().top, w: k.offsetWidth, h: k.offsetHeight }));
    const tabs = [...document.querySelectorAll('#tabs button')].map((b) => { const r = b.getBoundingClientRect(); return { id: tabPage(b.dataset.id), x: r.x, y: r.y, w: r.width, h: r.height }; });
    const text = JSON.stringify([spots, tabs]);
    if (text !== sent) { sent = text; parent.postMessage({ what: 'spots', spots, tabs }, '*'); }
  };
  // The editor may not be listening yet, so ask until it answers.
  const ask = () => parent.postMessage({ what: 'ready' }, '*'), knock = setInterval(ask, 150);
  ask();
}
