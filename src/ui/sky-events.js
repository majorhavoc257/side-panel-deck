// What really happens in the sky: the moon's phase and place, meteor showers and New Year's Eve.
const SkyEvents = (() => {
  const RAD = Math.PI / 180;
  // How far the moon is from the sun, in degrees: 0 new, 90 first quarter, 180 full, 270 last quarter. Good to about a quarter of a degree (after Meeus).
  function moonAngle(date) {
    const d = date / 864e5 - 10957.5, D = 297.8502 + 12.19074912 * d, M = 357.5291 + 0.98560028 * d, L = 134.9634 + 13.06499295 * d, s = (x) => Math.sin(x * RAD);
    return (((D + 6.289 * s(L) - 2.1 * s(M) + 1.274 * s(2 * D - L) + 0.658 * s(2 * D) + 0.214 * s(2 * L) + 0.11 * s(D)) % 360) + 360) % 360;
  }
  const lit = (angle) => (1 - Math.cos(angle * RAD)) / 2;
  const moonName = (angle) => (angle < 7 || angle > 353 ? 'New moon' : Math.abs(angle - 90) < 7 ? 'First quarter moon' : Math.abs(angle - 180) < 7 ? 'Full moon' : Math.abs(angle - 270) < 7 ? 'Last quarter moon' : '');
  // The moon follows the sun's path, later by its angle. along runs from 0 (rising) to 1 (setting).
  function moonAt(date) {
    const angle = moonAngle(date), summer = (new Date(date.getFullYear(), 0, 1).getTimezoneOffset() - date.getTimezoneOffset()) / 60, hour = date.getHours() + date.getMinutes() / 60;
    const past = ((hour - 12 - Math.max(0, summer) - (angle / 360) * 24.84 + 36) % 24) - 12, along = (past + 6.2) / 12.4, up = along > 0 && along < 1;
    return { angle, lit: lit(angle), up, x: 8 + 84 * Math.min(1, Math.max(0, along)), y: 52 - 44 * Math.sin(Math.PI * Math.min(1, Math.max(0, along))) };
  }
  // The yearly showers: the night of the peak (the evening it starts) and how many an hour at best.
  const SHOWERS = [[1, 3, 'Quadrantids', 110], [4, 21, 'Lyrids', 18], [5, 5, 'Eta Aquariids', 50], [7, 30, 'Delta Aquariids', 25], [8, 12, 'Perseids', 100], [10, 21, 'Orionids', 20], [11, 17, 'Leonids', 15], [12, 13, 'Geminids', 150], [12, 21, 'Ursids', 10]];
  function shower(date) {
    const evening = new Date(date - 12 * 36e5), at = (y, m, d) => Date.UTC(y, m - 1, d), day = at(evening.getFullYear(), evening.getMonth() + 1, evening.getDate());
    for (const [m, d, name, rate] of SHOWERS) {
      const off = Math.round((day - at(evening.getFullYear(), m, d)) / 864e5);
      if (Math.abs(off) <= 1) return { name, rate: off ? rate / 2 : rate, peak: !off };
    }
    return null;
  }
  // The last minute of the year and the first quarter of an hour of the next one.
  function newYear(date) {
    if (date.getMonth() === 11 && date.getDate() === 31 && date.getHours() === 23 && date.getMinutes() === 59) return { left: 60 - date.getSeconds(), year: date.getFullYear() + 1 };
    if (date.getMonth() === 0 && date.getDate() === 1 && date.getHours() === 0 && date.getMinutes() < 15) return { left: 0, since: date.getMinutes() * 60 + date.getSeconds(), year: date.getFullYear() };
    return null;
  }
  return { moonAngle, moonAt, moonName, lit, shower, newYear, SHOWERS };
})();
if (typeof module !== 'undefined') module.exports = SkyEvents;
