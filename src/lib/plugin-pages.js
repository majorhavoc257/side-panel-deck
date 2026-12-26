// Hands the pages of the deck's own plugins to the deck, at deck-plugin://<plugin>/<file>.
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');

const SCHEME = { scheme: 'deck-plugin', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } };
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.ogg': 'audio/ogg', '.mp4': 'video/mp4', '.webm': 'video/webm' };
// The page is shut in a frame of its own. It may load its own files and reach the internet, and nothing of the deck.
const rules = (id) => `default-src deck-plugin://${id} data: blob: 'unsafe-inline'; img-src deck-plugin://${id} data: blob: https: http:; media-src deck-plugin://${id} data: blob: https: http:; connect-src deck-plugin://${id} https: http: wss: ws:; frame-src https:`;

function serve(plugins, net) {
  return async (req) => {
    const url = new URL(req.url), id = url.hostname, headers = { 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store', 'Content-Security-Policy': rules(id) };
    if (url.pathname === '/deck.js') return new Response(await fs.promises.readFile(path.join(__dirname, '../ui/plugin-page.js')), { headers: { ...headers, 'Content-Type': 'text/javascript' } });
    let file = null;
    try { file = plugins.asset(id, decodeURIComponent(url.pathname)); } catch { /* not an address */ }
    const type = file && TYPES[path.extname(file).toLowerCase()];
    if (!type || !fs.existsSync(file)) return new Response('Not found', { status: 404 });
    const r = await net.fetch(pathToFileURL(file).href);
    return new Response(r.body, { headers: { ...headers, 'Content-Type': type } });
  };
}
module.exports = { SCHEME, serve };
