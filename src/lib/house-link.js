const { EventEmitter } = require('events');
const fs = require('fs');
const path = require('path');
const { DAY, plainName, isCamera, findDoor, atDoor, readEvents, readTodos, Morning } = require('./house');

const COUNTS = /^sensor\.(seventeentrack|17track|mail)_\w*(package|deliver|transit|pick_?up)/; // package counts from 17TRACK or Mail and Packages

// Follows the front door, the calendars and one to-do list in Home Assistant.
// Emits 'day' (events, to-dos and package news), 'door', 'found' (a doorbell it recognised) and 'stream' (news for a live picture).
class House extends EventEmitter {
  constructor(ha, dir) {
    super();
    this.ha = ha; this.file = path.join(dir, 'morning.json');
    this.door = {}; this.today = { todo: '', skip: [] };
    this.day = { events: [], todos: [], calendars: 0, sensors: [], dropped: 0 };
    let shown = ''; try { shown = JSON.parse(fs.readFileSync(this.file, 'utf8')).shown; } catch { /* first time */ }
    this.sitting = new Morning(shown);
    ha.on('status', ({ status }) => (status === 'connected' ? this.connected() : this.lost()));
    ha.on('extra', (id, now, old) => this.changed(id, now, old));
    this.timer = setInterval(() => this.refresh(), 5 * 60000);
  }
  stop() { clearInterval(this.timer); clearTimeout(this.soon); }

  configure(door, today) {
    const before = JSON.stringify([this.door, this.today]);
    this.door = door; this.today = today;
    if (before !== JSON.stringify([door, today]) && this.ha.status === 'connected') { this.followTodo(); this.refresh(); }
  }
  connected() {
    const door = findDoor(this.ha.list('camera', 'event'));
    if (door) this.emit('found', door);
    this.followTodo(); this.refresh();
  }
  lost() { this.list = null; this.followed = null; }
  tell(patch) {
    const next = { ...this.day, ...patch };
    if (JSON.stringify(next) === JSON.stringify(this.day)) return;
    this.day = next; this.emit('day', next);
  }

  changed(id, now, old) {
    const why = atDoor(this.door, id, now, old);
    if (why) this.emit('door', { camera: this.door.camera, why });
    if (id.startsWith('calendar.') || COUNTS.test(id) || id === this.dropper()) { clearTimeout(this.soon); this.soon = setTimeout(() => this.refresh(), 1500); }
  }
  // The doorbell's own package event, if it has one: event.<bell>_package next to event.<bell>_doorbell.
  dropper() { const id = String(this.door.ring || '').replace(/_(doorbell|ring|ringing|button)$/, '_package'); return id.startsWith('event.') && id !== this.door.ring ? id : ''; }

  async refresh() {
    if (this.ha.status !== 'connected') return;
    const calendars = this.ha.list('calendar').filter((c) => !c.gone && !this.today.skip.includes(c.id));
    const now = new Date(), end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 2);
    const got = await Promise.allSettled(calendars.map((c) => this.ha.events(c.id, now, end))), ok = got.filter((r) => r.status === 'fulfilled');
    const dropped = Date.parse(this.ha.extras[this.dropper()]?.state) || 0;
    this.tell({
      calendars: calendars.length,
      ...(ok.length || !calendars.length ? { events: readEvents(Object.assign({}, ...ok.map((r) => r.value))) } : {}), // a hiccup keeps the last answer
      sensors: this.ha.list('sensor').filter((s) => COUNTS.test(s.id) && Number(s.state) > 0).slice(0, 6).map((s) => ({ name: plainName(s.name).slice(0, 60), value: s.state })),
      dropped: Date.now() - dropped < 2 * DAY ? dropped : 0,
    });
  }

  /* To-dos: Home Assistant sends the list again after every change. */
  followTodo() {
    const id = this.today.todo;
    if (this.followed === id) return;
    if (this.list) this.ha.unfollow(this.list);
    this.followed = id; this.list = null;
    this.tell({ todos: [] });
    if (!id) return;
    this.ha.follow({ type: 'todo/item/subscribe', entity_id: id }, (e) => { if (this.followed === id) this.tell({ todos: readTodos(e.items) }); })
      .then((sub) => { if (this.followed === id) this.list = sub; else this.ha.unfollow(sub); }, (e) => { if (this.followed === id) this.followed = null; console.warn('to-do list:', e.message); });
  }
  async done(uid) {
    if (!this.day.todos.some((t) => t.uid === uid)) return;
    await this.ha.send(this.today.todo, 'update_item', { item: uid, status: 'completed' });
  }

  sources() {
    const seen = {}, count = (n) => { seen[n] = (seen[n] || 0) + 1; return seen[n] > 1 ? `${n} ${seen[n]}` : n; }; // two cameras can carry one name
    const named = (list) => list.map((e) => ({ ...e, name: count(plainName(e.name) || e.name) })), sensors = this.ha.list('binary_sensor');
    return {
      cameras: named(this.ha.list('camera')), calendars: this.ha.list('calendar'), todos: this.ha.list('todo'),
      bells: [...this.ha.list('event').filter((e) => e.kind === 'doorbell' || /_(doorbell|ring)$/.test(e.id)), ...sensors.filter((e) => /doorbell|_ring(ing)?$/.test(e.id) && !/person|motion|package|vehicle|animal/.test(e.id))],
      people: sensors.filter((e) => /person|occupancy|motion/.test(e.id) || ['motion', 'occupancy'].includes(e.kind)),
    };
  }

  /* Live pictures. The deck talks to the camera's stream directly; Home Assistant only introduces them. */
  async streaming(entity) {
    if (!isCamera(entity)) return {};
    const can = await this.ha.request({ type: 'camera/capabilities', entity_id: entity });
    if (!can?.frontend_stream_types?.includes('web_rtc')) return {};
    const c = await this.ha.request({ type: 'camera/webrtc/get_client_config', entity_id: entity });
    return { config: c?.configuration || {}, channel: c?.dataChannel };
  }
  async offer({ entity, sdp }) {
    let id = null; const early = [];
    const send = (news) => this.emit('stream', { ...news, id });
    id = await this.ha.follow({ type: 'camera/webrtc/offer', entity_id: entity, offer: String(sdp) }, (e) => (id === null ? early.push(e) : send(e)));
    setImmediate(() => early.forEach(send)); // after the deck has learned the number
    return { id };
  }
  candidate({ entity, session, candidate }) { return this.ha.request({ type: 'camera/webrtc/candidate', entity_id: entity, session_id: session, candidate }).then(() => ({})); }
  hang(id) { this.ha.unfollow(id); }

  morning(idle) {
    if (!this.sitting.look(idle)) return false;
    try { fs.writeFileSync(this.file, JSON.stringify({ shown: this.sitting.shown })); } catch (e) { console.warn('morning:', e.message); }
    return true;
  }
}
module.exports = { House };
