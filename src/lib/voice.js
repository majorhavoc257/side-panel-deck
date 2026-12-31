const { spawn } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

// Turns lines into sound, with Windows' own voices or, when the person gives a key, with ElevenLabs.
// Every line is kept on disk, so it is made (and paid for) once.
const API = 'https://api.elevenlabs.io';
const MODELS = { eleven_flash_v2_5: 'Quick, half the credits', eleven_multilingual_v2: 'Best sound' };
const GENDER = { cabin: 'Female', pilot: 'Male' };
const ID = /^[A-Za-z0-9]{10,40}$/;
const FULL = 250e6; // bytes of saved lines before the oldest go

const runWindows = (job) => new Promise((done, fail) => {
  const p = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, 'speak.ps1')], { windowsHide: true, timeout: 90000 });
  let out = '', err = '';
  p.stdout.setEncoding('utf8').on('data', (d) => { out += d; }); p.stderr.setEncoding('utf8').on('data', (d) => { err += d; });
  p.on('error', fail); p.stdin.on('error', () => {});
  p.on('close', (code) => (code === 0 ? done(out.trim()) : fail(new Error(err.trim().split('\n')[0] || 'Windows could not speak'))));
  p.stdin.end(JSON.stringify(job));
});

class Voice {
  constructor({ dir, fetchImpl = globalThis.fetch, windows = runWindows, warn = console.warn }) {
    Object.assign(this, { dir: path.join(dir, 'voices'), fetch: fetchImpl, windows, warn, key: '', config: { engine: 'windows', model: 'eleven_flash_v2_5', cabin: '', pilot: '', winCabin: '', winPilot: '' }, busy: Promise.resolve(), making: new Map(), problem: '' });
  }
  configure(config) { this.config = { ...this.config, ...config }; }
  setKey(key) { this.key = key || ''; this.problem = ''; }
  eleven(who) { return this.config.engine === 'eleven' && !!this.key && ID.test(this.config[who]); }

  file(who, text, eleven) {
    const c = this.config, how = eleven ? ['eleven', c.model, c[who]] : ['windows', who === 'pilot' ? c.winPilot : c.winCabin, GENDER[who]];
    return path.join(this.dir, `${crypto.createHash('sha1').update(JSON.stringify([...how, text])).digest('hex')}.${eleven ? 'mp3' : 'wav'}`);
  }
  // The sound of one line. If ElevenLabs can't make it, Windows does, so nobody goes quiet in the middle of a flight.
  async say(who, text) {
    who = who === 'pilot' ? 'pilot' : 'cabin'; text = String(text).slice(0, 1200);
    if (!text.trim()) throw new Error('Nothing to say');
    if (this.eleven(who)) {
      try { return await this.get(this.file(who, text, true), () => this.askEleven(who, text)); } catch (e) { this.problem = e.message; this.warn('voice:', e.message); }
    }
    const file = this.file(who, text, false);
    return this.get(file, () => this.askWindows(who, [{ text, file }]));
  }
  async get(file, make) {
    const read = () => { const b = fs.readFileSync(file); const t = new Date(); fs.utimes(file, t, t, () => {}); return b; };
    try { return read(); } catch { /* not made yet */ }
    if (!this.making.has(file)) this.making.set(file, this.next(async () => { if (!fs.existsSync(file)) { fs.mkdirSync(this.dir, { recursive: true }); const b = await make(); if (b) { fs.writeFileSync(`${file}.part`, b); fs.renameSync(`${file}.part`, file); } } }).finally(() => this.making.delete(file)));
    await this.making.get(file);
    return read();
  }
  next(job) { const p = this.busy.then(job); this.busy = p.catch(() => {}); return p; } // one at a time
  // Makes lines ahead of time. Windows makes them all in one go.
  async prepare(who, texts) {
    if (this.eleven(who)) { for (const t of texts) { await this.say(who, t); if (this.problem) break; } return; }
    const lines = texts.map((text) => ({ text, file: this.file(who, text, false) })).filter((l) => !fs.existsSync(l.file));
    if (lines.length) await this.next(() => { fs.mkdirSync(this.dir, { recursive: true }); return this.askWindows(who, lines); });
  }

  async askWindows(who, lines) { await this.windows({ voice: who === 'pilot' ? this.config.winPilot : this.config.winCabin, gender: GENDER[who], lines }); }
  async askEleven(who, text) {
    const r = await this.api(`/v1/text-to-speech/${this.config[who]}?output_format=mp3_44100_128`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text, model_id: this.config.model }) });
    this.problem = '';
    return Buffer.from(await r.arrayBuffer());
  }
  async api(where, options = {}, key = this.key) {
    let r;
    try { r = await this.fetch(API + where, { ...options, headers: { ...options.headers, 'xi-api-key': key }, signal: AbortSignal.timeout(30000) }); } catch { throw new Error('ElevenLabs did not answer. Check the internet connection.'); }
    if (r.ok) return r;
    let code = '';
    try { const d = (await r.json()).detail; code = String(d?.status || d?.code || ''); } catch { /* no reason given */ }
    if (/quota/i.test(code)) throw new Error('Your ElevenLabs credits are used up. Windows voices fill in.');
    if (/missing_permissions/i.test(code)) throw new Error('That key may not do this. In ElevenLabs, let it use Text to Speech and read Voices.');
    if (r.status === 401) throw new Error('ElevenLabs does not accept that key.');
    if (r.status === 402 || /paid|subscription/i.test(code)) throw new Error('That voice needs a paid ElevenLabs plan. Pick another one.');
    if (r.status === 404 || /voice_not_found/i.test(code)) throw new Error('That ElevenLabs voice is gone. Pick another one.');
    if (r.status === 429) throw new Error('ElevenLabs is busy right now. Windows voices fill in.');
    throw new Error(`ElevenLabs answered with error ${r.status}.`);
  }
  // The voices to choose from. Fails when a new key is no good, so a bad one is never kept.
  async elevenVoices(key = this.key) {
    if (!key) return [];
    const { voices = [] } = await (await this.api('/v2/voices?page_size=100', {}, key)).json();
    return voices.filter((v) => ID.test(v.voice_id)).map((v) => ({ id: v.voice_id, name: String(v.name).slice(0, 80), gender: String(v.labels?.gender || ''), about: [v.labels?.accent, v.labels?.age].filter(Boolean).join(', ').slice(0, 60) })).sort((a, b) => a.name.localeCompare(b.name));
  }
  async windowsVoices() { const list = JSON.parse(await this.windows({}) || '[]'); return [list].flat().filter((v) => v?.id); }

  tidy() {
    try {
      const all = fs.readdirSync(this.dir).map((f) => { const p = path.join(this.dir, f), s = fs.statSync(p); return { p, size: s.size, at: s.mtimeMs }; }).sort((a, b) => b.at - a.at);
      let sum = 0; for (const f of all) { sum += f.size; if (sum > FULL || f.p.endsWith('.part')) fs.rmSync(f.p, { force: true }); }
    } catch { /* nothing saved yet */ }
  }
}
module.exports = { Voice, MODELS, ID };
