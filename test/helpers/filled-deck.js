// A deck with a few filled pages, for the tests. The app itself starts blank.
const { defaults: blank } = require('../../src/lib/defaults');
const { byEvent } = require('../../src/ui/sim-catalog');

const key = (label, icon, action, extra = {}) => ({ label, icon, action, ...extra });
const media = (label, icon, code) => key(label, icon, { type: 'media', key: code });
const keys = (label, icon, ...codes) => key(label, icon, { type: 'hotkey', keys: codes });
const sim = (event) => {
  const e = byEvent[event];
  return key(e.label, e.icon, { type: 'sim', event }, e.repeat ? { press: 'repeat' } : {});
};
const lay = (list) => Object.fromEntries(list.map((k, i) => [i, k]).filter(([, k]) => k));

function defaults() {
  return {
    ...blank(),
    added: [],
    pages: [
      { id: 'media', name: 'Media', icon: 'headphones', header: 'media', columns: 3, rows: 4, fader: { type: 'volume' }, keys: lay([
        media('Previous', 'skip-back', 'MediaPrev'), media('Play', 'play', 'MediaPlay'), media('Next', 'skip-forward', 'MediaNext'),
        key('Mute sound', 'volume-x', { type: 'mute', target: 'output' }), key('Mute mic', 'mic-off', { type: 'mute', target: 'input' }),
        keys('Screenshot', 'scissors', 'MetaLeft', 'ShiftLeft', 'KeyS'),
      ]) },
      { id: 'lights', name: 'Lights', icon: 'lightbulb', header: 'clock', columns: 3, rows: 6, fader: { type: 'volume' }, keys: {} },
      { id: 'flight', name: 'Flight', icon: 'plane', header: 'sim', columns: 4, rows: 6, fader: { type: 'volume' }, openWith: 'FlightSimulator2024.exe', keys: lay([
        'AP_MASTER', 'TOGGLE_FLIGHT_DIRECTOR', 'AUTO_THROTTLE_ARM', 'AP_VS_HOLD',
        'AP_HDG_HOLD', 'AP_NAV1_HOLD', 'AP_APR_HOLD', 'AP_ALT_HOLD',
        'HEADING_BUG_DEC', 'HEADING_BUG_INC', 'AP_ALT_VAR_DEC', 'AP_ALT_VAR_INC',
        'AP_SPD_VAR_DEC', 'AP_SPD_VAR_INC', 'AP_VS_VAR_DEC', 'AP_VS_VAR_INC',
        'GEAR_TOGGLE', 'FLAPS_DECR', 'FLAPS_INCR', 'PARKING_BRAKES',
        'LANDING_LIGHTS_TOGGLE', 'TOGGLE_TAXI_LIGHTS', 'STROBES_TOGGLE', 'TOGGLE_BEACON_LIGHTS',
      ].map(sim)) },
    ],
  };
}
module.exports = { defaults };
