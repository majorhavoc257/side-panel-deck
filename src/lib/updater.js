const { EventEmitter } = require('events');
const { execFile } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { newer } = require('./versions');

const REPO = /^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/;
const MAX_SIZE = 60e6;

// Follows GitHub releases. Each release carries update.json (version, Electron version, file name, SHA-256)
// and the app files it describes. Emits 'state' whenever something changes.
class Updater extends EventEmitter {
  constructor({ dir, version, electron, api = 'https://api.github.com', fetch = globalThis.fetch }) {
    super();
    Object.assign(this, { dir: path.join(dir, 'updates'), version, electron, api, fetch, state: { status: 'idle', message: '' } });
    this.stateFile = path.join(this.dir, 'state.json');
  }

  set(status, message = '', extra = {}) { this.state = { status, message, ...extra }; this.emit('state', this.state); }
  saved() { try { return JSON.parse(fs.readFileSync(this.stateFile, 'utf8')); } catch { return {}; } }

  // Called after the running copy has proved it works.
  confirm() {
    const s = this.saved();
    if (s.version === this.version && !s.good) fs.writeFileSync(this.stateFile, JSON.stringify({ ...s, good: true }));
    if (s.version !== this.version) return;
    for (const d of fs.readdirSync(this.dir, { withFileTypes: true })) if (d.isDirectory() && d.name !== this.version) fs.rmSync(path.join(this.dir, d.name), { recursive: true, force: true });
  }

  async get(url, type) {
    const r = await this.fetch(url, { headers: { Accept: type, 'User-Agent': 'side-panel-deck' }, signal: AbortSignal.timeout(120000) });
    if (!r.ok) throw Object.assign(new Error(`GitHub answered ${r.status}`), { code: r.status });
    return r;
  }

  async check(repo) {
    if (this.busy) return this.state;
    const waiting = this.state.status === 'ready' ? this.state : null; // stays on offer unless something newer arrives
    if (!REPO.test(repo || '')) { this.set('off', 'Enter the GitHub repository as owner/name.'); return this.state; }
    this.busy = true;
    try {
      if (!waiting) this.set('checking', 'Checking for updates…');
      const release = await (await this.get(`${this.api}/repos/${repo}/releases/latest`, 'application/vnd.github+json')).json();
      const latest = String(release.tag_name || '').replace(/^v/, '');
      if (waiting && !(/^\d+\.\d+\.\d+$/.test(latest) && newer(latest, waiting.version) && !(this.saved().bad || []).includes(latest))) return this.state;
      if (!/^\d+\.\d+\.\d+$/.test(latest) || !newer(latest, this.version)) { this.set('current', `Up to date (${this.version}).`); return this.state; }
      if ((this.saved().bad || []).includes(latest)) { this.set('error', `Version ${latest} did not start properly on this PC, so it was skipped.`); return this.state; }
      const asset = (name) => {
        const a = (release.assets || []).find((x) => x.name === name);
        if (!a) throw new Error(`Release ${latest} has no ${name}`);
        return a;
      };
      const info = await (await this.get(asset('update.json').browser_download_url, 'application/octet-stream')).json();
      if (info.version !== latest) throw new Error('The release files do not match its version');
      if (info.electron !== this.electron) { this.set('manual', `Version ${latest} needs a full download this time.`, { page: `https://github.com/${repo}/releases/latest` }); return this.state; }
      this.set('downloading', `Downloading ${latest}…`);
      await this.install(latest, info, asset(info.file));
      this.set('ready', `Version ${latest} is ready.`, { version: latest });
    } catch (e) {
      if (waiting) this.set('ready', waiting.message, { version: waiting.version });
      else this.set('error', e.code === 404 ? `No releases found at github.com/${repo}.` : `Update check failed: ${e.message}`);
      console.warn('update:', e.message);
    } finally { this.busy = false; }
    return this.state;
  }

  async install(version, info, asset) {
    if (asset.size > MAX_SIZE) throw new Error('The update is larger than expected');
    const data = Buffer.from(await (await this.get(asset.browser_download_url, 'application/octet-stream')).arrayBuffer());
    const sum = crypto.createHash('sha256').update(data).digest('hex');
    if (sum !== info.sha256 || (asset.digest && asset.digest !== `sha256:${sum}`)) throw new Error('The download was damaged, so it was thrown away');
    fs.mkdirSync(this.dir, { recursive: true });
    const work = fs.mkdtempSync(path.join(this.dir, 'new-')), file = path.join(this.dir, 'download.tgz'), final = path.join(this.dir, version);
    try {
      fs.writeFileSync(file, data);
      const tar = process.platform === 'win32' ? path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe') : 'tar';
      await new Promise((ok, no) => execFile(tar, ['-xzf', file, '-C', work], { windowsHide: true }, (e) => (e ? no(new Error('The update could not be unpacked')) : ok())));
      if (JSON.parse(fs.readFileSync(path.join(work, 'package.json'), 'utf8')).version !== version || !fs.existsSync(path.join(work, 'src/main.js'))) throw new Error('The update is incomplete');
      fs.rmSync(final, { recursive: true, force: true });
      fs.renameSync(work, final);
    } finally { fs.rmSync(work, { recursive: true, force: true }); fs.rmSync(file, { force: true }); }
    fs.writeFileSync(this.stateFile, JSON.stringify({ version, electron: info.electron, tries: 0, good: false, bad: this.saved().bad || [] }));
  }
}
module.exports = { Updater, REPO };
