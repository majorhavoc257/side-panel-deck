// Flight Simulator controls. `on` names the value that lights the button, `show` a value printed on it.
(function (root) {
  const b = (v) => ({ sim: v, unit: 'Bool' });
  const VARS = {
    ap: b('AUTOPILOT MASTER'), fd: b('AUTOPILOT FLIGHT DIRECTOR ACTIVE'), athr: b('AUTOPILOT THROTTLE ARM'), yd: b('AUTOPILOT YAW DAMPER'),
    hdgHold: b('AUTOPILOT HEADING LOCK'), navHold: b('AUTOPILOT NAV1 LOCK'), aprHold: b('AUTOPILOT APPROACH HOLD'),
    altHold: b('AUTOPILOT ALTITUDE LOCK'), vsHold: b('AUTOPILOT VERTICAL HOLD'),
    hdgSel: { sim: 'AUTOPILOT HEADING LOCK DIR', unit: 'degrees', format: 'hdg' },
    altSel: { sim: 'AUTOPILOT ALTITUDE LOCK VAR', unit: 'feet', format: 'int' },
    vsSel: { sim: 'AUTOPILOT VERTICAL HOLD VAR', unit: 'feet/minute', format: 'signed' },
    spdSel: { sim: 'AUTOPILOT AIRSPEED HOLD VAR', unit: 'knots', format: 'int' },
    gear: b('GEAR HANDLE POSITION'), brake: b('BRAKE PARKING POSITION'), spoilers: b('SPOILERS ARMED'), pitot: b('PITOT HEAT'),
    flaps: { sim: 'FLAPS HANDLE INDEX', unit: 'number', format: 'int' },
    landing: b('LIGHT LANDING'), taxi: b('LIGHT TAXI'), strobe: b('LIGHT STROBE'), beacon: b('LIGHT BEACON'), nav: b('LIGHT NAV'),
    ias: { sim: 'AIRSPEED INDICATED', unit: 'knots', format: 'int' },
    hdg: { sim: 'PLANE HEADING DEGREES MAGNETIC', unit: 'degrees', format: 'hdg' },
    alt: { sim: 'INDICATED ALTITUDE', unit: 'feet', format: 'int' },
    vs: { sim: 'VERTICAL SPEED', unit: 'feet/minute', format: 'signed' },
  };
  const EVENTS = [
    ['AP_MASTER', 'Autopilot', 'plane', { on: 'ap' }],
    ['TOGGLE_FLIGHT_DIRECTOR', 'Flight dir', 'crosshair', { on: 'fd' }],
    ['AUTO_THROTTLE_ARM', 'Autothrottle', 'gauge', { on: 'athr' }],
    ['YAW_DAMPER_TOGGLE', 'Yaw damper', 'wind', { on: 'yd' }],
    ['AP_HDG_HOLD', 'HDG', 'compass', { on: 'hdgHold' }],
    ['AP_NAV1_HOLD', 'NAV', 'route', { on: 'navHold' }],
    ['AP_APR_HOLD', 'APR', 'plane-landing', { on: 'aprHold' }],
    ['AP_ALT_HOLD', 'ALT', 'mountain', { on: 'altHold' }],
    ['AP_VS_HOLD', 'V/S', 'chevrons-up', { on: 'vsHold' }],
    ['HEADING_BUG_DEC', 'HDG −', 'rotate-ccw', { show: 'hdgSel', repeat: true }],
    ['HEADING_BUG_INC', 'HDG +', 'rotate-cw', { show: 'hdgSel', repeat: true }],
    ['AP_ALT_VAR_DEC', 'ALT −', 'chevron-down', { show: 'altSel', repeat: true }],
    ['AP_ALT_VAR_INC', 'ALT +', 'chevron-up', { show: 'altSel', repeat: true }],
    ['AP_VS_VAR_DEC', 'V/S −', 'chevron-down', { show: 'vsSel', repeat: true }],
    ['AP_VS_VAR_INC', 'V/S +', 'chevron-up', { show: 'vsSel', repeat: true }],
    ['AP_SPD_VAR_DEC', 'SPD −', 'chevron-down', { show: 'spdSel', repeat: true }],
    ['AP_SPD_VAR_INC', 'SPD +', 'chevron-up', { show: 'spdSel', repeat: true }],
    ['GEAR_TOGGLE', 'Gear', 'circle-dot', { on: 'gear' }],
    ['FLAPS_DECR', 'Flaps up', 'arrow-up', { show: 'flaps' }],
    ['FLAPS_INCR', 'Flaps down', 'arrow-down', { show: 'flaps' }],
    ['PARKING_BRAKES', 'Park brake', 'parking', { on: 'brake', caution: true }],
    ['SPOILERS_ARM_TOGGLE', 'Arm spoilers', 'chevrons-up', { on: 'spoilers' }],
    ['PITOT_HEAT_TOGGLE', 'Pitot heat', 'thermometer', { on: 'pitot' }],
    ['LANDING_LIGHTS_TOGGLE', 'Landing', 'lightbulb', { on: 'landing' }],
    ['TOGGLE_TAXI_LIGHTS', 'Taxi', 'lamp', { on: 'taxi' }],
    ['STROBES_TOGGLE', 'Strobe', 'zap', { on: 'strobe' }],
    ['TOGGLE_BEACON_LIGHTS', 'Beacon', 'radio', { on: 'beacon' }],
    ['TOGGLE_NAV_LIGHTS', 'Nav lights', 'navigation', { on: 'nav' }],
    ['TOGGLE_PUSHBACK', 'Pushback', 'log-out', {}],
    ['PAUSE_TOGGLE', 'Pause sim', 'pause', {}],
  ].map(([event, label, icon, extra]) => ({ event, label, icon, ...extra }));
  const format = (id, v) => {
    if (v === undefined || v === null) return '–';
    const n = Math.round(v);
    const f = VARS[id].format;
    if (f === 'hdg') return String(((n % 360) + 360) % 360 || 360).padStart(3, '0');
    if (f === 'signed') return (n > 0 ? '+' : n < 0 ? '−' : '') + Math.abs(n);
    return String(n);
  };
  const api = { VARS, EVENTS, byEvent: Object.fromEntries(EVENTS.map((e) => [e.event, e])), format };
  if (typeof module !== 'undefined') module.exports = api; else root.SIM = api;
})(globalThis);
