const test = require('node:test');
const assert = require('node:assert');
const { EventEmitter } = require('events');
const { execFileSync, spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { Spotify, upcoming } = require('../src/lib/spotify');
const { AppleQueue, row, from } = require('../src/lib/apple-queue');
const { UpNext } = require('../src/lib/up-next');

const ID = '0123456789abcdef0123456789abcdef';
const track = (n, album = 'Al') => ({ name: n, uri: `spotify:track:${n}`, artists: [{ name: 'A' }, { name: 'B' }], album: { name: album, images: [{ url: 'https://i.scdn.co/image/big', width: 640 }, { url: `https://i.scdn.co/image/${n}`, width: 64 }] } });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (ok, ms = 3000) => { for (const end = Date.now() + ms; !ok(); await wait(10)) if (Date.now() > end) throw new Error('waited too long'); };

// A Spotify that only exists here.
function fake() {
  const s = { asked: [], playing: track('One'), queue: [track('Two'), track('Three')], context: { type: 'playlist', uri: 'spotify:playlist:abc' }, names: { '/playlists/abc': 'Road trip' }, tokens: 0, fail: {} };
  s.fetch = async (url, o = {}) => {
    const u = new URL(url), json = (x, status = 200, headers = {}) => new Response(JSON.stringify(x), { status, headers });
    if (u.hostname === 'i.scdn.co') return new Response(Buffer.from('x'), { headers: { 'content-type': 'image/jpeg' } });
    if (u.pathname === '/api/token') {
      s.body = Object.fromEntries(new URLSearchParams(o.body)); s.tokens++;
      return s.fail.token ? json(s.fail.token, 400) : json({ access_token: `t${s.tokens}`, expires_in: 3600, refresh_token: `r${s.tokens}` });
    }
    const p = u.pathname.replace('/v1', ''); s.asked.push(p); if (o.method === 'PUT') { s.put = JSON.parse(o.body); if (s.fail.put) return json({}, 404); s.onPut?.(s.put); return new Response(null, { status: 204 }); } s.auth = o.headers.authorization;
    if (s.fail[p]) { const [status, body, headers] = s.fail[p]; if (status === 401) delete s.fail[p]; return json(body || {}, status, headers); }
    if (p === '/me/player') return s.playing ? json({ item: s.playing, context: s.context }) : new Response(null, { status: 204 });
    if (p === '/me/player/queue') return json({ currently_playing: s.playing, queue: s.queue });
    return s.names[p] ? json({ name: s.names[p] }) : json({ error: { message: 'Resource not found' } }, 404);
  };
  return s;
}
const signedIn = (s) => { const c = new Spotify({ fetchImpl: s.fetch }); c.configure(ID, { access: 'a', refresh: 'r', until: Date.now() + 3600e3 }); return c; };

test('Spotify sign-in goes through the browser, checks who answers and needs no secret', async () => {
  const s = fake(), c = new Spotify({ fetchImpl: s.fetch, port: 0 }), saved = [];
  c.on('tokens', (t) => saved.push(t));
  await assert.rejects(c.login(() => {}), /Client ID/);
  c.configure(ID); assert.strictEqual(c.state.status, 'signin');
  await c.login(async (url) => {
    const u = new URL(url), back = u.searchParams.get('redirect_uri');
    assert.match(back, /^http:\/\/127\.0\.0\.1:\d+\/callback$/); assert.strictEqual(u.searchParams.get('code_challenge_method'), 'S256');
    assert.ok(!/(playlist|library|follow)-modify/.test(u.searchParams.get('scope')));
    assert.strictEqual((await fetch(`${back}?code=evil&state=wrong`)).status, 404);
    assert.strictEqual((await fetch(`${back}?code=good&state=${u.searchParams.get('state')}`)).status, 200);
  });
  assert.strictEqual(c.state.status, 'ready'); assert.strictEqual(s.body.code, 'good'); assert.ok(s.body.code_verifier); assert.ok(!('client_secret' in s.body));
  assert.strictEqual(saved[0].refresh, 'r1');
  await assert.rejects(c.login(async (url) => { const u = new URL(url); await fetch(`${u.searchParams.get('redirect_uri')}?error=access_denied&state=${u.searchParams.get('state')}`); }), /declined/);
});
test('Spotify tells the playlist and the queue', async () => {
  const s = fake(), c = signedIn(s);
  const got = await c.read();
  assert.deepStrictEqual([got.song, got.kind, got.name, got.next.map((x) => x.title)], ['One', 'playlist', 'Road trip', ['Two', 'Three']]);
  assert.strictEqual(got.next[0].artist, 'A, B'); assert.strictEqual(got.next[0].cover, 'https://i.scdn.co/image/Two');
  await c.read(); assert.strictEqual(s.asked.filter((p) => p.startsWith('/playlists')).length, 1, 'the name is asked once');
  s.context = { type: 'playlist', uri: 'spotify:playlist:37i9' }; assert.strictEqual((await c.read()).name, 'A Spotify mix');
  s.context = { type: 'collection', uri: 'spotify:user:x:collection' }; assert.strictEqual((await c.read()).name, 'Liked Songs');
  s.context = { type: 'album', uri: 'spotify:album:q' }; assert.strictEqual((await c.read()).name, 'Al');
  s.context = null; assert.strictEqual((await c.read()).name, '');
  assert.deepStrictEqual(upcoming({ uri: 'spotify:track:One' }, Array(20).fill(track('One'))), [], 'the end of a list');
});
test('Spotify renews its sign-in, waits when told to, and explains a refusal', async () => {
  const s = fake(), c = signedIn(s);
  s.fail['/me/player'] = [401]; assert.ok(await c.read()); assert.strictEqual(s.tokens, 1); assert.strictEqual(c.tokens.refresh, 'r1');
  c.tokens.until = 0; await c.read(); assert.strictEqual(s.tokens, 2, 'both questions share one renewal');
  s.fail['/me/player'] = [429, { error: { message: 'Too many requests' } }, { 'retry-after': '600' }];
  await assert.rejects(c.read(), /10 minutes/); const n = s.asked.length;
  assert.strictEqual(await c.read(), null); assert.strictEqual(s.asked.length, n, 'nothing is asked while waiting');
  c.quiet = 0; s.fail['/me/player'] = [403, { error: { message: 'Premium required' } }]; await assert.rejects(c.read(), /Premium/); assert.strictEqual(c.state.status, 'error');
  delete s.fail['/me/player']; await c.read(); assert.strictEqual(c.state.status, 'ready');
  c.tokens.until = 0; s.fail.token = { error: 'invalid_grant' }; await assert.rejects(c.read()); assert.strictEqual(c.tokens, null); assert.strictEqual(c.state.status, 'signin'); assert.match(c.state.message, /ran out/);
});

const quietApple = () => Object.assign(new EventEmitter(), { watch(on) { this.on_ = on; }, stop() {}, report: () => null, seen: null });
test('the Media page follows the song, and nothing is asked while it is not shown', async () => {
  const s = fake(), spotify = signedIn(s), apple = quietApple(), up = new UpNext({ spotify, apple, fetchImpl: s.fetch, settle: 5 });
  let told = 0; up.on('change', () => { told++; });
  const media = (title, more) => ({ title, app: 'Spotify.exe', playing: true, ...more });
  up.see({ media: media('One'), shown: false }); await wait(30); assert.strictEqual(s.asked.length, 0);
  up.see({ shown: true }); await until(() => up.now?.next[0]?.art);
  assert.strictEqual(up.now.name, 'Road trip'); assert.match(up.now.next[0].art, /^data:image\/jpeg/); assert.ok(!('cover' in up.now.next[0]));
  up.see({ media: media('Two') }); assert.deepStrictEqual(up.now.next.map((x) => x.title), ['Three'], 'moves up at once');
  s.playing = track('Two'); s.queue = [track('Three'), track('Four')]; await until(() => up.now.next.length === 2);
  up.see({ media: { title: 'A video', app: 'chrome.exe', playing: true } }); assert.strictEqual(up.now, null);
  up.see({ media: media('Two'), enabled: false }); assert.strictEqual(up.now, null);
  up.see({ enabled: true }); spotify.forget(); assert.strictEqual(up.now.ask, 'spotify'); assert.ok(told > 3);
  up.stop();
});
test('an answer about another song is not shown', async () => {
  const s = fake(), spotify = signedIn(s), up = new UpNext({ spotify, apple: quietApple(), fetchImpl: s.fetch, settle: 5 });
  up.see({ media: { title: 'Else', app: 'Spotify.exe', playing: true }, shown: true });
  await until(() => s.asked.filter((p) => p === '/me/player').length === 2); await wait(30);
  assert.strictEqual(up.now, null); up.stop();
});
test('signing in again right away uses the same address, and a taken one is said', async () => {
  const s = fake(), http = require('http'), free = http.createServer(); await new Promise((r) => free.listen(0, '127.0.0.1', r)); const { port } = free.address();
  const c = new Spotify({ fetchImpl: s.fetch, port }), asked = []; c.configure(ID);
  await assert.rejects(c.login(() => {}), /using port/); await new Promise((r) => free.close(r));
  const answer = async (url) => { const u = new URL(url), back = u.searchParams.get('redirect_uri'); asked.push(back); if (asked.length > 1) await fetch(`${back}?code=ok&state=${u.searchParams.get('state')}`); };
  const first = c.login(answer); first.catch(() => {}); await until(() => asked.length === 1);
  const skipped = c.login(answer), last = c.login(answer);
  await assert.rejects(first, /cancelled/); await assert.rejects(skipped, /cancelled/); await last;
  assert.deepStrictEqual(asked, Array(2).fill(`http://127.0.0.1:${port}/callback`)); assert.strictEqual(c.state.status, 'ready');
});
test('a song in the list is reached by skipping, or in one jump when Spotify allows it', async () => {
  const s = fake(), spotify = signedIn(s), line = ['One', 'Two', 'Three', 'Four', 'Five', 'Six']; s.queue = line.slice(1).map((n) => track(n));
  let at = 0, skips = 0, stuck = false;
  const go = (n, more) => { at = n; s.playing = track(line[n]); s.queue = line.slice(n + 1).map((x) => track(x)); up.see({ media: { title: line[n], app: 'Spotify.exe', playing: true, shuffle: false, ...more } }); };
  const up = new UpNext({ spotify, apple: quietApple(), fetchImpl: s.fetch, settle: 5, patience: 200, skip: () => { skips++; if (!stuck) setTimeout(() => go(at + 1), 5); } });
  const start = async () => { go(0); skips = 0; s.put = null; await until(() => up.now?.next.length === 5); };
  up.see({ shown: true }); await start();
  assert.strictEqual(await up.play(4, 'Six'), true); assert.deepStrictEqual([line[at], skips, s.put], ['Six', 5, null], 'not allowed to jump: skip');
  spotify.tokens.scope = 'user-read-playback-state user-modify-playback-state'; s.onPut = (b) => go(line.indexOf(b.offset.uri.split(':').pop())); await start();
  assert.strictEqual(await up.play(3, 'Five'), true); assert.deepStrictEqual([line[at], skips, s.put], ['Five', 0, { context_uri: 'spotify:playlist:abc', offset: { uri: 'spotify:track:Five' } }]);
  assert.deepStrictEqual(up.now.next.map((x) => x.title), ['Six'], 'the list moves up at once');
  await start(); assert.strictEqual(await up.play(1, 'Three'), true); assert.deepStrictEqual([skips, s.put], [2, null], 'close by: skip');
  await start(); s.fail.put = true; assert.strictEqual(await up.play(3, 'Five'), true); assert.strictEqual(skips, 4, 'a refused jump falls back');
  await start(); assert.strictEqual(await up.play(0, 'Three'), true, 'the list moved since it was drawn'); assert.strictEqual(line[at], 'Three');
  await start(); assert.strictEqual(await up.play(0, 'Gone'), false); stuck = true; assert.strictEqual(await up.play(1, 'Three'), false); assert.strictEqual(skips, 1, 'no blind skipping');
  up.stop();
});
test('Apple Music rows and states', () => {
  assert.deepStrictEqual(row(['Song', 'Band — Record', '3:21']), { title: 'Song', artist: 'Band', cover: '' });
  assert.strictEqual(from([['Playing Next', 'From: Gym']]), 'Gym'); assert.strictEqual(from([['History'], ['Playing Next']]), '');
  const apple = new AppleQueue({ on: false }), up = new UpNext({ spotify: new Spotify(), apple });
  up.see({ media: { title: 'Now', app: 'AppleInc.AppleMusicWin_x!App', playing: true }, shown: true });
  assert.strictEqual(up.now, null);
  apple.hear({ state: 'shut', button: true }); assert.strictEqual(up.now.ask, 'apple');
  apple.hear({ state: 'open', rows: [['Now', 'X'], ['Song', 'Band — Record']], heads: [] }); assert.deepStrictEqual(up.now.next.map((x) => x.title), ['Song']);
  apple.hear({ state: 'shut', button: true }); assert.strictEqual(up.now.next.length, 1, 'what was read stays');
  up.stop();
});

// A stand-in for the Apple Music window, built with the compiler that comes with Windows.
const APP = `using System; using System.Windows; using System.Windows.Automation; using System.Windows.Controls; using System.Windows.Controls.Primitives; using System.Windows.Threading;
static class P { [STAThread] static void Main(string[] a) {
  ListView list = new ListView(); AutomationProperties.SetAutomationId(list, "PlayQueueListView"); list.Visibility = Visibility.Collapsed;
  string[][] rows = { new[]{"Playing Next","From: Gym"}, new[]{"First \\"song\\"","Band \\u2014 Record","3:21"}, new[]{"History","Other \\u2014 Thing","2:10"} };
  foreach (string[] r in rows) { StackPanel s = new StackPanel(); foreach (string t in r) { TextBlock b = new TextBlock(); b.Text = t; s.Children.Add(b); } ListViewItem i = new ListViewItem(); i.Content = s; list.Items.Add(i); }
  ToggleButton button = new ToggleButton(); button.Content = "Queue"; AutomationProperties.SetAutomationId(button, "PlayQueueToggleButton");
  button.Checked += delegate { list.Visibility = Visibility.Visible; }; button.Unchecked += delegate { list.Visibility = Visibility.Collapsed; };
  DockPanel all = new DockPanel(); all.Children.Add(button); all.Children.Add(list);
  Window w = new Window(); w.Title = "Apple Music"; w.Width = 500; w.Height = 500; w.Content = all;
  DispatcherTimer end = new DispatcherTimer(); end.Interval = TimeSpan.FromSeconds(60); end.Tick += delegate { w.Close(); }; end.Start();
  new Application().Run(w); } }`;
test('the queue is read out of a real window, and opened only when asked', { skip: process.platform !== 'win32' }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'deck-am-')), net = path.join(process.env.SystemRoot, 'Microsoft.NET/Framework64/v4.0.30319');
  fs.writeFileSync(path.join(dir, 'a.cs'), APP, 'utf8');
  execFileSync(path.join(net, 'csc.exe'), ['/nologo', '/target:winexe', `/lib:${path.join(net, 'WPF')}`, '/r:PresentationFramework.dll,PresentationCore.dll,WindowsBase.dll,System.Xaml.dll', `/out:${path.join(dir, 'AppleMusic.exe')}`, path.join(dir, 'a.cs')], { stdio: 'inherit' });
  const apple = new AppleQueue(), states = []; apple.on('change', (s) => states.push(s.state));
  let music;
  try {
    apple.watch(true); await until(() => apple.seen?.state === 'closed', 25000);
    music = spawn(path.join(dir, 'AppleMusic.exe')); await until(() => apple.seen.state === 'shut' && apple.seen.button, 20000);
    await wait(5000); assert.strictEqual(apple.seen.state, 'shut', 'looking changes nothing');
    apple.open(); await until(() => apple.seen.state === 'open' && apple.seen.next.length, 15000);
    assert.deepStrictEqual(apple.seen.next.map((s) => [s.title, s.artist]), [['First "song"', 'Band'], ['History', 'Other']]); assert.strictEqual(apple.seen.name, 'Gym');
    music.kill(); await until(() => apple.seen.state === 'closed', 15000);
  } finally { music?.kill(); apple.stop(); console.log('states', states.join(' ')); }
});
