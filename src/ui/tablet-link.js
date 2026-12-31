// On a tablet the deck's pages talk to the PC over a web socket instead of Electron. preload.js runs here unchanged, on top of this.
(() => {
  const kind = document.currentScript.dataset.kind, first = new URLSearchParams(location.search).get('page') || '', ears = new Map(), waiting = new Map(), line = [];
  window.TABLET = kind;
  let ws = null, number = 0, wait = 500, lost = false, last = 0;
  const say = (m) => { if (ws?.readyState === 1) ws.send(JSON.stringify(m)); else if (m[2]) line.push(m); }; // a touch made while the line is down must not happen later
  const hear = (channel, data) => { for (const fn of ears.get(channel) || []) fn(null, data); };
  const bytes = (text) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
  function open() {
    ws = new WebSocket(`ws://${location.host}/line?page=${encodeURIComponent(first)}`);
    const mine = ws;
    ws.onopen = () => {
      wait = 500; last = Date.now();
      if (lost) { location.reload(); return; } // everything may have changed since
      for (const m of line.splice(0)) say(m);
    };
    ws.onmessage = (e) => {
      last = Date.now();
      const [channel, data] = JSON.parse(e.data);
      if (channel !== '~') { hear(channel, data); return; }
      const w = waiting.get(data.number); waiting.delete(data.number);
      if (data.error) w?.[1](new Error(data.error)); else { const v = data.value; if (v?.bytes) { v.data = bytes(v.bytes); delete v.bytes; } w?.[0](v); }
    };
    ws.onclose = async () => {
      if (ws !== mine) return;
      lost = true; window.deckLost?.(true);
      for (const [, no] of waiting.values()) no(new Error('The PC is not answering.')); waiting.clear();
      // Told to leave, or just out of reach? The page itself knows.
      const r = await fetch('preload.js', { cache: 'no-store' }).catch(() => null);
      if (r?.status === 403) { if (kind === 'tablet') location.reload(); return; }
      setTimeout(open, wait); wait = Math.min(5000, wait * 1.6);
    };
  }
  window.deckLink = {
    contextBridge: { exposeInMainWorld: (name, value) => { window[name] = value; } },
    ipcRenderer: {
      on: (channel, fn) => { ears.set(channel, [...(ears.get(channel) || []), fn]); },
      send: (channel, value) => { say([channel, value]); if (channel === 'page' && kind === 'column') parent.columnTurned?.(window.frameElement, value); },
      invoke: (channel, value) => new Promise((yes, no) => { waiting.set(++number, [yes, no]); say([channel, value, number]); }),
    },
  };
  // Trouble on the tablet ends up in the deck's own log, where it can be read.
  for (const what of ['error', 'unhandledrejection']) addEventListener(what, (e) => say(['log', `${kind}: ${e.reason?.message || e.message || what}${e.lineno ? ` (${String(e.filename).split('/').pop()}:${e.lineno})` : ''}`]));
  open();
  // A tablet that slept may think it is still connected.
  document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - last > 15000 && ws?.readyState === 1) { const at = Date.now(); say(['ping', null, ++number]); setTimeout(() => { if (last < at) ws.close(); }, 2500); } });
})();
