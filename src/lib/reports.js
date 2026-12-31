// Airport weather reports from the US Aviation Weather Center, which covers the whole world and needs no key.
const PLACES = ['https://aviationweather.gov/api/data/metar', 'https://aviationweather.gov/api/site/metar'];
const FRESH = 4 * 60000; // most airports report once or twice an hour

class Reports {
  constructor({ fetchImpl = (...a) => fetch(...a), now = Date.now } = {}) { this.fetch = fetchImpl; this.now = now; this.kept = new Map(); this.busy = new Map(); this.place = 0; this.problem = ''; }
  // The latest report of each airport, as written. Airports without one are left out.
  async get(ids) {
    const list = [...new Set((Array.isArray(ids) ? ids : []).filter((id) => typeof id === 'string' && /^[A-Z][A-Z0-9]{3}$/.test(id)))].slice(0, 16).sort();
    const old = list.filter((id) => !(this.now() - this.kept.get(id)?.at < FRESH));
    if (old.length) {
      const key = old.join();
      if (!this.busy.has(key)) this.busy.set(key, this.load(old).finally(() => this.busy.delete(key)));
      try { await this.busy.get(key); this.problem = ''; } catch (e) { this.problem = e.message; if (!list.some((id) => this.kept.get(id)?.raw)) throw e; }
    }
    return { reports: Object.fromEntries(list.map((id) => [id, this.kept.get(id)?.raw]).filter(([, raw]) => raw)), problem: this.problem };
  }
  async load(ids) {
    let r;
    for (let tries = 0; tries < PLACES.length; tries++) {
      try { r = await this.fetch(`${PLACES[this.place]}?ids=${ids.join(',')}&format=raw`, { headers: { 'User-Agent': 'side-panel-deck' }, signal: AbortSignal.timeout(15000) }); } catch { throw new Error('The weather service could not be reached.'); }
      if (r.status !== 404) break;
      this.place = (this.place + 1) % PLACES.length;
    }
    if (r.status === 429) throw new Error('The weather service asks to wait a moment.');
    if (!r.ok) throw new Error(`The weather service answered with error ${r.status}.`);
    const found = {};
    if (r.status !== 204) for (const line of (await r.text()).slice(0, 60000).split('\n')) {
      const id = /^(?:METAR |SPECI )?(?:COR )?([A-Z][A-Z0-9]{3}) \d{6}Z /.exec(line.trim())?.[1];
      if (id && !found[id]) found[id] = line.trim().slice(0, 600); // newest first
    }
    for (const id of ids) this.kept.set(id, { raw: found[id] || '', at: this.now() });
    if (this.kept.size > 300) for (const id of [...this.kept.keys()].slice(0, 100)) this.kept.delete(id);
  }
}
module.exports = { Reports };
