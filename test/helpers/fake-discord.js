// Stands in for the Discord app: same pipe framing, a made-up call, and a memory of what it was asked.
const net = require('net');
const fs = require('fs');

const voice = (id, name, more = {}) => ({ user: { id, username: name, avatar: null }, nick: name, volume: 100, mute: false, voice_state: { mute: false, deaf: false, self_mute: false, self_deaf: false, suppress: false }, ...more });
class FakeDiscord {
  constructor(pipe) {
    this.pipe = pipe; this.asked = []; this.good = 'access-1'; this.sockets = new Set();
    this.settings = { mute: false, deaf: false, noise_suppression: true, echo_cancellation: true, automatic_gain_control: true, input: { device_id: 'mic-1', volume: 100, available_devices: [{ id: 'default', name: 'Default' }, { id: 'mic-1', name: 'Microphone (Desk Mic)' }, { id: 'cable-1', name: 'CABLE Output (VB-Audio Virtual Cable)' }] } };
    this.call = { id: '300000000000000001', guild_id: '300000000000000009', name: 'Flight deck', type: 2, voice_states: [voice('100000000000000001', 'Pilot'), voice('100000000000000002', 'Copilot', { volume: 80 }), voice('100000000000000003', 'Tower')] };
    this.guilds = [{ id: '300000000000000009', name: 'Hangar', icon_url: null }];
    this.rooms = [{ ...this.call, position: 2 }, { id: '300000000000000002', name: 'general', type: 0 }, { id: '300000000000000003', guild_id: '300000000000000009', name: 'Lounge', type: 2, position: 1, voice_states: [] }];
  }
  start() {
    if (process.platform !== 'win32') fs.rmSync(this.pipe, { force: true });
    this.server = net.createServer((s) => {
      this.sockets.add(s); s.on('close', () => this.sockets.delete(s)); s.on('error', () => {});
      let data = Buffer.alloc(0), signedIn = false;
      s.on('data', (c) => {
        data = Buffer.concat([data, c]);
        while (data.length >= 8 && data.length >= 8 + data.readInt32LE(4)) {
          const op = data.readInt32LE(0), size = data.readInt32LE(4), m = JSON.parse(data.subarray(8, 8 + size)); data = data.subarray(8 + size);
          if (op === 0) { this.client = m.client_id; this.send(s, { cmd: 'DISPATCH', evt: 'READY', data: {} }); continue; }
          this.asked.push(m);
          const say = (d) => this.send(s, { cmd: m.cmd, nonce: m.nonce, data: d }), no = (code, message) => this.send(s, { cmd: m.cmd, nonce: m.nonce, evt: 'ERROR', data: { code, message } });
          if (m.cmd === 'AUTHORIZE') { if (this.refuseNotes && m.args.scopes.includes('rpc.notifications.read')) no(5000, 'OAuth2 Error: invalid_scope'); else say({ code: 'the-code' }); }
          else if (m.cmd === 'AUTHENTICATE') { if (m.args.access_token !== this.good) no(4009, 'Invalid token'); else { signedIn = true; say({ user: { id: '100000000000000001' } }); } }
          else if (!signedIn) no(4006, 'Not authenticated');
          else if (m.cmd === 'GET_VOICE_SETTINGS') say(this.settings);
          else if (m.cmd === 'SET_VOICE_SETTINGS') { Object.assign(this.settings, m.args, m.args.input ? { input: { ...this.settings.input, ...m.args.input } } : {}); say(this.settings); this.tell('VOICE_SETTINGS_UPDATE', this.settings); }
          else if (m.cmd === 'GET_SELECTED_VOICE_CHANNEL') say(this.call);
          else if (m.cmd === 'SELECT_VOICE_CHANNEL') { this.call = this.rooms.find((r) => r.id === m.args.channel_id) || null; say(this.call); this.tell('VOICE_CHANNEL_SELECT', { channel_id: m.args.channel_id }); }
          else if (m.cmd === 'GET_GUILDS') say({ guilds: this.guilds });
          else if (m.cmd === 'GET_CHANNELS') say({ channels: this.rooms.map(({ id, name, type }) => ({ id, name, type })) });
          else if (m.cmd === 'GET_CHANNEL') say(this.rooms.find((r) => r.id === m.args.channel_id));
          else say({});
        }
      });
    });
    return new Promise((r) => this.server.listen(this.pipe, r));
  }
  send(s, m) { const b = Buffer.from(JSON.stringify(m)), h = Buffer.alloc(8); h.writeInt32LE(1, 0); h.writeInt32LE(b.length, 4); const all = Buffer.concat([h, b]); s.write(all.subarray(0, 5)); s.write(all.subarray(5)); }
  tell(evt, data) { for (const s of this.sockets) this.send(s, { cmd: 'DISPATCH', evt, data }); }
  stop() { for (const s of this.sockets) s.destroy(); return new Promise((r) => this.server.close(r)); }
}
module.exports = { FakeDiscord, voice };
