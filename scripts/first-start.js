// Starts the packaged app, or the source where there is none, the way a new person would, and checks that it comes up blank.
// Usage: node scripts/first-start.js   Pictures and the saved deck go to dist/first-start.
const { _electron } = require('playwright-core');
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const root = path.join(__dirname, '..'), { version, productName } = require('../package.json');
const out = path.join(root, 'dist', 'first-start'), data = fs.mkdtempSync(path.join(os.tmpdir(), 'new-person-'));
const exe = path.join(root, 'dist', `${productName} ${version}`, `${productName}.exe`), packaged = process.platform === 'win32';
const until = async (what, look) => { for (let i = 0; i < 60; i++) { const r = await look(); if (r) return r; await new Promise((r) => setTimeout(r, 500)); } throw new Error(`Waited in vain for ${what}`); };
(async () => {
  fs.mkdirSync(out, { recursive: true });
  const app = await _electron.launch({ ...(packaged ? { executablePath: exe, args: [] } : { args: ['--no-sandbox', root] }), env: { ...process.env, DECK_DATA: data } });
  const page = (name) => until(name, () => app.windows().find((w) => w.url().includes(name)));
  const deck = await page('deck.html'), editor = await page('editor.html'); // the editor opens by itself the first time
  await deck.waitForSelector('.page'); await editor.waitForSelector('.card.add');
  await new Promise((r) => setTimeout(r, 6000)); // past the startup animation
  await deck.screenshot({ path: path.join(out, 'deck.png') }); await editor.screenshot({ path: path.join(out, 'editor.png') });
  assert.strictEqual(await deck.locator('.page').count(), 1);
  assert.match(await deck.locator('.page').innerText(), /Tap an empty square to add a button/);
  await editor.click('.card.add'); await editor.getByText('Fenix A320').waitFor();
  await editor.screenshot({ path: path.join(out, 'add-a-page.png') });
  await editor.getByText('Music page').click();
  const file = path.join(data, 'deck.json'), saved = await until('the new page to be saved', () => { try { const c = JSON.parse(fs.readFileSync(file, 'utf8')); return c.pages.length === 2 && c; } catch { return null; } });
  assert.deepStrictEqual(saved.pages.map((p) => p.name), ['Home', 'Music']);
  fs.copyFileSync(file, path.join(out, 'deck.json'));
  console.log(`${packaged ? 'Packaged app' : 'Source'}: starts blank, opens the editor, adds a page. Data folder normally: ${await app.evaluate(({ app }) => app.getName())}`);
  await app.evaluate(({ app }) => app.exit(0)).catch(() => {});
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
