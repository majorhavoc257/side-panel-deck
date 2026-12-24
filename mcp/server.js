// MCP server for Side Panel Deck. Claude's desktop app starts it; it relays to the running deck.
import net from 'node:net';
import fs from 'node:fs';
import path from 'node:path';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';

const dir = process.env.DECK_DATA || path.join(process.env.APPDATA || '', 'Side Panel Deck');
const OFF = 'The deck is not reachable. Open Side Panel Deck, then turn on Settings > "Let Claude connect to this deck".';

function ask(method, params) {
  return new Promise((resolve, reject) => {
    let link;
    try { link = JSON.parse(fs.readFileSync(path.join(dir, 'link.json'), 'utf8')); } catch { return reject(new Error(OFF)); }
    let text = '';
    const socket = net.connect(link.pipe, () => socket.write(JSON.stringify({ token: link.token, method, params }) + '\n'));
    socket.setEncoding('utf8');
    socket.setTimeout(20000, () => { socket.destroy(); reject(new Error('The deck did not answer in 20 seconds')); });
    socket.on('data', (d) => { text += d; });
    socket.on('error', () => reject(new Error(OFF)));
    socket.on('end', () => {
      try { const { result, error } = JSON.parse(text); error ? reject(new Error(error)) : resolve(result); } catch { reject(new Error('The deck closed the connection')); }
    });
  });
}

const server = new McpServer({ name: 'side-panel-deck', version: '1.1.0' });
const read = { readOnlyHint: true, openWorldHint: false };
const edit = { readOnlyHint: false, destructiveHint: false, openWorldHint: false };
function tool(name, method, description, inputSchema, annotations, show = (r) => [{ type: 'text', text: r === null ? 'Done.' : JSON.stringify(r, null, 1) }]) {
  server.registerTool(name, { description, inputSchema, annotations }, async (args) => {
    try { return { content: show(await ask(method, args)) }; } catch (e) { return { isError: true, content: [{ type: 'text', text: e.message }] }; }
  });
}
const page = z.string().describe('Page id or name, such as media, lights or flight');
const slot = z.number().int().min(0).max(53).describe('Position in the grid, counted from 0, left to right then down');

tool('deck_status', 'status', 'Version, displays and touch, deck window position, current page, sound, now playing, Home Assistant and Flight Simulator state. Start here when something is wrong.', {}, read);
tool('deck_logs', 'logs', 'Recent log lines and errors from the deck, oldest first.', { count: z.number().int().min(1).max(400).optional() }, read);
tool('deck_screenshot', 'screenshot', 'Picture of the deck as it looks now, or of its editor window if open.', { window: z.enum(['deck', 'editor']).optional() }, read, (r) => [{ type: 'image', data: r.png, mimeType: 'image/png' }]);
tool('deck_layout', 'layout', 'Pages and buttons. Give a page for just that one.', { page: page.optional() }, read);
tool('deck_entities', 'entities', 'Home Assistant devices and scenes the deck can control, with their state.', { search: z.string().optional() }, read);
tool('deck_show_page', 'show_page', 'Switch the deck to a page.', { page }, edit);
tool('deck_press', 'press', 'Press a button for real: it changes lights, sound, the sim or opens an app. Buttons that press keys, type, open files or run several steps are refused.', { page, slot }, { readOnlyHint: false, destructiveHint: true, openWorldHint: true });
tool('deck_set_button', 'set_button', 'Create or change a button; fields left out keep their value. button: null clears the slot. Actions: {type:"media",key:"MediaPlay|MediaNext|MediaPrev|MediaStop|VolumeUp|VolumeDown"}, {type:"mute",target:"input|output"}, {type:"ha",entity,service:"toggle|turn_on|turn_off"}, {type:"sim",event:SimConnect event name}, {type:"hotkey",keys:[KeyboardEvent codes]}, {type:"app",id:Start menu AppID,name}, {type:"open",target:file or URL}, {type:"text",text}, {type:"page",page}, {type:"multi",steps:[actions or {type:"wait",ms}]}.', {
  page, slot,
  button: z.object({ label: z.string().max(40).optional(), icon: z.string().optional().describe('Lucide icon name'), color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(), press: z.enum(['tap', 'repeat', 'hold']).optional(), action: z.object({ type: z.enum(['media', 'mute', 'ha', 'sim', 'hotkey', 'app', 'open', 'text', 'page', 'multi']) }).passthrough().optional() }).nullable(),
}, { ...edit, destructiveHint: true });
tool('deck_update_page', 'update_page', 'Change a page: name, icon, grid size, top strip, slider, or the program that opens it.', {
  page, changes: z.object({ name: z.string(), icon: z.string(), header: z.enum(['clock', 'media', 'sim']), columns: z.number().int().min(2).max(6), rows: z.number().int().min(2).max(9), fader: z.object({ type: z.enum(['volume', 'light']), entity: z.string().optional() }), openWith: z.string() }).partial(),
}, edit);
tool('deck_update_settings', 'update_settings', 'Change animations, colors, which display is used, or whether the deck stays on top.', {
  changes: z.object({ motion: z.enum(['full', 'light', 'off']), onTop: z.boolean(), display: z.number().nullable(), theme: z.object({ bg: z.string(), active: z.string(), sim: z.string(), light: z.string() }).partial() }).partial(),
}, edit);
tool('deck_undo', 'undo', 'Undo the last change made through this connection.', {}, edit);

await server.connect(new StdioServerTransport());
