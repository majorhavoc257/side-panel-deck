// A stand-in for ChasePlane's remote control: a tiny WebSocket class that answers like the real one.
const V = (guid, name, mode, index, position, more) => ({ guid, name, mode, index, position: position && { x: position[0], y: 0, z: position[1], yaw: position[2] || 0, pitch: position[3] || 0, roll: 0, zoom: 1 }, profile_theme: 'ONBOARD_PIC', ...more });
const L = { has_left_suffix: true }, R = { has_right_suffix: true }, OUT = { profile_theme: 'OUTSIDE_AIRFRAME' }, CAB = { profile_theme: 'ONBOARD_CABIN' };
const VIEWS = [V('c1', 'Captain', 0, 0, [0, 0]), V('c2', 'CoPilot', 0, 1, [1.06, 0]), V('c3', 'Overhead', 0, 2, [.5, .1, 0, 60]), V('c4', 'Overhead|Aft', 0, 3, [.5, -.3, 0, 70]), V('c5', 'FCU', 0, 4, [.5, .3]), V('c6', 'Pedestal', 0, 5, [.5, 0, 0, -50]), V('c7', 'EFB', 0, 6, [-.4, .2, -60], L), V('c8', 'EFB', 0, 7, [1.4, .2, 60], R), V('c9', 'MCDU', 0, 8, [.4, .2, 0, -40]), V('c10', 'ECAM', 0, 9, [.5, .3]), V('c11', 'PFD', 0, 10, [0, .4]), V('c12', 'Something', 0, 11, [1.2, .2, 20, 5], { skip_cycle: true }),
  V('s1', 'Seat 12A', 0, 12, [-1, -12, -90], CAB), V('s2', 'Seat 24F', 0, 13, [2, -22, 90], CAB), V('o1', 'Wing', 1, 0, [-14, -4, 40], { ...L, ...OUT }), V('o2', 'Wing', 1, 1, [14, -4, -40], { ...R, ...OUT }), V('o3', 'Engine', 1, 2, [-8, 6, 160], { ...L, ...OUT }), V('o4', 'Tail', 1, 3, [0, -17, 0], OUT), V('o5', 'Chase', 1, 4, [0, -60, 0], OUT), V('o6', 'Gear', 1, 5, null, OUT),
  V('w1', 'Tower', 2, 0, [8, 47, 0]), V('w2', 'Flyby', 2, 1, null)];

function fake({ views = VIEWS, open = true } = {}) {
  const f = { open, views, sent: [], sockets: new Set(), mode: 0, view: 'c1', cinematic: false, torch: false };
  f.push = (m) => { for (const s of f.sockets) s.give(m); };
  const now = () => f.push({ message: 'cam_mode_set', payload: { mode: f.mode, preset_guid: f.view, cinematic_enabled: f.cinematic, views_loaded: true } });
  const reply = {
    get_views: () => ({ message: 'x', payload: { metadata: { aircraft_readable: 'FNX320' }, views: f.views } }),
    set_view_by_guid: ({ guid }) => { const v = f.views.find((x) => x.guid === guid); if (v) { f.view = guid; f.mode = v.mode; now(); } return { success: true }; },
    set_camera_mode: ({ mode }) => { f.mode = mode; f.view = null; now(); return { success: true }; },
    cam_cinematic_toggle: () => { f.cinematic = !f.cinematic; now(); return { success: true }; },
    cam_flashlight_toggle: () => { f.torch = !f.torch; f.push({ message: 'sim_state', payload: { flashlight_enabled: f.torch } }); return { success: true }; },
    cam_go_to_nearest: () => ({ success: true }),
  };
  f.hear = (give, raw) => {
    const m = JSON.parse(raw); f.sent.push(m);
    if (m.message === 'api_connect') { give('CP_PING::'); give({ message: 'initialized', payload: {} }); now(); return; }
    const act = reply[m.command];
    give(act ? { message: 'api_reply', request_id: m.request_id, status: 200, payload: act(m.payload) } : { message: 'api_reply', request_id: m.request_id, status: 404, error: 'Unsupported command' });
  };
  f.Socket = class {
    constructor() { setImmediate(() => { if (!f.open) return this.onclose?.(); f.sockets.add(this); this.onopen?.(); }); }
    give(m) { setImmediate(() => this.onmessage?.({ data: typeof m === 'string' ? m : JSON.stringify(m) })); }
    send(raw) { f.hear((m) => this.give(m), raw); }
    close() { f.sockets.delete(this); setImmediate(() => this.onclose?.()); }
  };
  return f;
}
module.exports = { fake, VIEWS };
