// Runs in a hidden window: captures a window of the simulator and sends it to a tablet. One capture serves every tablet that watches it.
const films = new Map(); // window id -> { stream, users }
const users = new Map(); // key -> { film, id, peer, stop }
let line = Promise.resolve();

async function filmOf(id) {
  const had = films.get(id);
  if (had) return had;
  await cast.want(id);
  const stream = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: { max: 24 }, width: { max: 1280 }, height: { max: 1280 } }, audio: false });
  const film = { stream, users: new Set() }, [track] = stream.getVideoTracks();
  track.contentHint = 'detail'; // sharp letters matter more than smooth motion
  track.onended = () => { for (const key of [...film.users]) { cast.out(key, { ended: true }); stop(key); } films.delete(id); };
  films.set(id, film);
  return film;
}

function start(key, id, stills) { line = line.then(() => begin(key, id, stills)).catch((e) => { stop(key); cast.out(key, { error: e.message || e.name }); }); }
async function begin(key, id, stills) {
  stop(key);
  const film = await filmOf(id), user = { film, id };
  users.set(key, user); film.users.add(key);
  if (stills) return pictures(key, user);
  const peer = user.peer = new RTCPeerConnection(), [track] = film.stream.getVideoTracks();
  const sender = peer.addTransceiver(track, { direction: 'sendonly', streams: [film.stream], sendEncodings: [{ maxBitrate: 5e6, maxFramerate: 24 }] });
  const all = RTCRtpSender.getCapabilities('video').codecs, h264 = all.filter((c) => /h264/i.test(c.mimeType)); // the graphics card can do this one by itself
  try { sender.setCodecPreferences([...h264, ...all.filter((c) => !h264.includes(c))]); } catch { /* the browser's own order then */ }
  const p = sender.sender.getParameters(); p.degradationPreference = 'maintain-resolution'; sender.sender.setParameters(p).catch(() => {});
  peer.onconnectionstatechange = () => { if (peer.connectionState === 'failed') { cast.out(key, { error: 'The video did not get through.' }); stop(key); } };
  await peer.setLocalDescription(await peer.createOffer());
  if (peer.iceGatheringState !== 'complete') await new Promise((done) => { const late = setTimeout(done, 1500); peer.addEventListener('icegatheringstatechange', () => { if (peer.iceGatheringState === 'complete') { clearTimeout(late); done(); } }); });
  if (users.get(key) === user) cast.out(key, { offer: peer.localDescription.sdp });
}
// Plain pictures, for a tablet that did not get the video.
async function pictures(key, user) {
  const film = document.createElement('video'); film.muted = true; film.srcObject = user.film.stream; await film.play();
  const c = document.createElement('canvas'), g = c.getContext('2d'); let timer = 0, over = false;
  user.stop = () => { over = true; clearTimeout(timer); film.srcObject = null; };
  const shoot = async () => {
    const k = Math.min(1, 900 / Math.max(film.videoWidth, film.videoHeight, 1));
    c.width = Math.round(film.videoWidth * k); c.height = Math.round(film.videoHeight * k);
    if (c.width && c.height) { g.drawImage(film, 0, 0, c.width, c.height); if (!over) cast.out(key, { still: c.toDataURL('image/jpeg', 0.7) }); }
    if (!over) timer = setTimeout(shoot, 130);
  };
  shoot();
}
function stop(key) {
  const user = users.get(key);
  if (!user) return;
  users.delete(key); user.stop?.(); user.peer?.close(); user.film.users.delete(key);
  if (!user.film.users.size) { films.delete(user.id); for (const t of user.film.stream.getTracks()) t.stop(); }
}
cast.onNews(({ key, stop: end, answer }) => { if (end) stop(key); else if (answer) users.get(key)?.peer?.setRemoteDescription({ type: 'answer', sdp: answer }).catch((e) => cast.out(key, { error: e.message })); });
