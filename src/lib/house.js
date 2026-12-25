// The front door, the day ahead and packages: what they mean, apart from any window or network.
const DAY = 864e5;

const plainName = (name) => String(name || '').replace(/\s*(High|Medium|Low) resolution channel$/i, '').trim();
const isCamera = (id) => /^camera\.\w+$/.test(id);

// Finds the doorbell among Home Assistant's entities, which are { id, name, kind }. Null unless exactly one has both a bell and a camera.
function findDoor(all) {
  const cameras = all.filter((e) => isCamera(e.id)), found = [];
  for (const bell of all.filter((e) => e.id.startsWith('event.') && (e.kind === 'doorbell' || /_doorbell$/.test(e.id)))) {
    const start = bell.id.slice(6).replace(/_(doorbell|ring|ringing|button)$/, ''), near = cameras.filter((c) => c.id === `camera.${start}` || c.id.startsWith(`camera.${start}_`));
    const camera = near.find((c) => !/package/.test(c.id)) || near[0];
    if (camera) found.push({ camera: camera.id, ring: bell.id });
  }
  return found.length === 1 ? found[0] : null;
}
// Why the deck should show the door, given a state that just changed. Null for everything else.
function atDoor(door, id, now, old) {
  if (!door.on || !door.camera || !now || !old || ['unavailable', 'unknown'].includes(now.state) || old.state === 'unavailable' || now.state === old.state) return null;
  if (id === door.ring) return id.startsWith('event.') ? (Math.abs(Date.now() - Date.parse(now.state)) < 60000 ? 'ring' : null) : now.state === 'on' ? 'ring' : null;
  return id === door.person && now.state === 'on' ? 'person' : null;
}

/* ---- The day ---- */

const when = (v) => (typeof v === 'string' ? v : v?.dateTime || v?.date || '');
// Events from Home Assistant's answer, in order. All-day ones come first, and their dates mean local days.
function readEvents(response, now = Date.now()) {
  const list = Object.values(response || {}).flatMap((c) => c?.events || []).map((e) => {
    const from = when(e.start), to = when(e.end), allDay = /^\d{4}-\d{2}-\d{2}$/.test(from), at = (s) => Date.parse(allDay ? `${s}T00:00:00` : s);
    return { title: String(e.summary || 'Busy').slice(0, 120), where: String(e.location || '').slice(0, 120), allDay, from: at(from), to: at(to) };
  }).filter((e) => Number.isFinite(e.from) && !(e.to <= now));
  return list.sort((a, b) => b.allDay - a.allDay || a.from - b.from).slice(0, 30);
}
const readTodos = (items) => (items || []).filter((i) => i.status !== 'completed' && i.uid && i.summary).map((i) => ({ uid: i.uid, title: String(i.summary).slice(0, 160), due: i.due || '' })).slice(0, 50);

// Decides when somebody has just sat down for the first time today: the PC is in use again after two quiet hours, between 4 AM and 3 PM.
class Morning {
  constructor(shown = '') { this.shown = shown; this.away = true; this.last = Date.now(); }
  // idle: seconds since the last key or mouse move
  look(idle, now = new Date()) {
    const at = now.getTime(), today = now.toDateString();
    if (idle >= 7200 || at - this.last > 7200e3) this.away = true; // a long gap between looks means the PC was asleep
    this.last = at;
    if (idle > 30 || !this.away) return false;
    this.away = false;
    if (now.getHours() < 4 || now.getHours() >= 15 || this.shown === today) return false;
    this.shown = today;
    return true;
  }
}

/* ---- Packages ---- */

const CARRIERS = [
  ['UPS', /^1Z[0-9A-Z]{16}$/, 'https://www.ups.com/track?tracknum='],
  ['Amazon', /^TB[ACM]\d{10,15}$/, null],
  ['USPS', /^(9[1-5]\d{18,20}|[A-Z]{2}\d{9}US)$/, 'https://tools.usps.com/go/TrackConfirmAction?tLabels='],
  ['FedEx', /^(\d{12}|\d{15})$/, 'https://www.fedex.com/fedextrack/?trknbr='],
];
const tidy = (n) => String(n || '').replace(/[\s-]/g, '').toUpperCase();
function carrier(number) {
  const n = tidy(number), hit = CARRIERS.find(([, test]) => test.test(n));
  if (!/^[0-9A-Z]{6,40}$/.test(n)) return { name: '', url: '' };
  if (hit) return { name: hit[0], url: hit[2] ? hit[2] + n : 'https://www.amazon.com/gp/css/order-history' };
  return { name: '', url: `https://t.17track.net/en#nums=${n}` };
}
const cleanPackages = (list) => (Array.isArray(list) ? list : []).filter((p) => p && typeof p === 'object' && /^\w{1,20}$/.test(p.id)).slice(0, 40)
  .map((p) => ({ id: p.id, name: String(p.name || '').slice(0, 60), number: tidy(p.number).slice(0, 40), due: /^\d{4}-\d{2}-\d{2}$/.test(p.due) ? p.due : '', carrier: carrier(p.number).name }));

module.exports = { DAY, plainName, isCamera, findDoor, atDoor, readEvents, readTodos, Morning, carrier, cleanPackages };
