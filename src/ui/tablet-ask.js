// What a tablet sees before the deck has allowed it.
const say = document.querySelector('#say'), code = document.querySelector('#code'), go = document.querySelector('#go');
const post = async (to) => { const r = await fetch(to, { method: 'POST' }); if (!r.ok) throw new Error(String(r.status)); return r.json(); };
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
function stop(text) { code.hidden = true; go.hidden = false; go.textContent = 'Try again'; say.textContent = text; }
go.onclick = async () => {
  go.hidden = true; say.textContent = 'Asking the deck…';
  try {
    const ask = await post('ask');
    if (ask.error) return stop(ask.error);
    code.textContent = ask.code; code.hidden = false;
    say.textContent = 'Look at the deck. If it shows this number, tap Allow there.';
    for (;;) {
      await pause(1000);
      const { state } = await post(`ask/${ask.id}`);
      if (state === 'yes') { location.reload(); return; }
      if (state === 'no') return stop('The deck did not allow this device.');
    }
  } catch { stop('The PC is not answering. Check that the deck is running and that this device is on the same Wi-Fi.'); }
};
