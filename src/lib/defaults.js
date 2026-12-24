// The deck as it looks on first run. Everything here can be changed in the editor.
const { byEvent } = require('../ui/sim-catalog');

const key = (label, icon, action, extra = {}) => ({ label, icon, action, ...extra });
const media = (label, icon, code) => key(label, icon, { type: 'media', key: code });
const keys = (label, icon, ...codes) => key(label, icon, { type: 'hotkey', keys: codes });
const sim = (event) => {
  const e = byEvent[event];
  return key(e.label, e.icon, { type: 'sim', event }, e.repeat ? { press: 'repeat' } : {});
};
const lay = (list) => Object.fromEntries(list.map((k, i) => [i, k]).filter(([, k]) => k));

const THEME = { bg: '#06080b', active: '#38a8ff', sim: '#35e08a', light: '#ffb224' };
// Music visualizer and general look.
const VISUAL = { style: 'bars', place: 'panel', color: 'album', custom: '#ff4fa3', bars: 40, boost: 100, bright: 100, smooth: 60, peaks: false, sim: true };
const LOOK = { skin: 'glass', blur: 60, shade: 45, frost: 11, round: 18, glow: 100, albumTint: true, clock24: false, findCovers: true };
const UPDATE = { repo: require('../../package.json').updateFrom || '', auto: true };

// First of these found in the Start menu fill the bottom of the Media page.
const APP_PICKS = ['Spotify', 'Google Chrome', 'Discord', 'Steam', 'Microsoft Flight Simulator 2024', 'DaVinci Resolve', 'Navigraph Charts', 'File Explorer', 'Calculator'];

function defaults() {
  return {
    version: 1,
    display: null,
    onTop: true,
    motion: 'full',
    theme: { ...THEME },
    visual: { ...VISUAL },
    look: { ...LOOK },
    update: { ...UPDATE },
    ha: { url: '' },
    groups: [],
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
// The Fenix A320 pages draw themselves, so there are no buttons to lay out.
const A320_PAGE = { id: 'a320', name: 'A320', icon: 'plane', header: 'a320', columns: 3, rows: 6, fader: { type: 'volume' }, keys: {} };

module.exports = { A320_PAGE, defaults, THEME, VISUAL, LOOK, UPDATE, APP_PICKS };
