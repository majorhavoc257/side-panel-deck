# Making a plugin for Side Panel Deck

A plugin is a folder named `<id>.deckPlugin`. The id is lower case letters, digits, dots and dashes, such as `my-timer`. Inside is a `plugin.json` and whatever it mentions. Everything is optional: a plugin can be just a theme, or just a page.

The quickest start: **Settings > Plugins > Add the example**, then **Open the plugins folder**, copy `starter.deckPlugin` under a new name and change it. **Load changes** reads the folder again.

To share one, zip the folder and rename the file to end in `.deckPlugin`. **Add a plugin file** installs it. (A zip whose files are not in a folder also works, if `plugin.json` has an `"id"`.)

A plugin runs as a separate program with your Windows account's rights. Only pages are shut in a sealed frame.

## plugin.json

```json
{
  "name": "My timer", "version": "1.0.0", "author": "You", "about": "What it does", "icon": "timer",
  "main": "main.js",
  "buttons": [{ "id": "start", "name": "Start", "icon": "play", "about": "One line for the editor",
    "settings": [{ "key": "minutes", "type": "number", "name": "Minutes", "value": 5, "min": 1, "hint": "Shown under the box" }] }],
  "pages": [{ "id": "board", "name": "Board", "icon": "trophy", "file": "board.html" }],
  "themes": [{ "id": "mint", "name": "Mint", "css": "mint.css", "desk": "midnight",
    "colors": { "background": "#0b1f1a", "active": "#7dffcf", "lights": "#ffe08a", "flight": "#7dffcf", "text": "#ffffff" } }]
}
```

- `icon` is the name of any icon in the editor's icon list, with dashes for spaces. `picture` at the top level can name a PNG or SVG instead.
- Setting types: `text`, `number`, `slider`, `choice` (with `options`: `["a", "b"]` or `[["a", "Name"]]`), `switch`, `color`. The editor draws the form. `value` is what the form shows first; until someone changes it, `b.settings` does not have it, so give the same fallback in your code.

## main.js

It exports one function, which gets `deck`. It is an ordinary Node.js file: `require`, `fetch` and packages in the plugin's own `node_modules` work. It starts when a button or page of the plugin is on the deck.

```js
module.exports = (deck) => {
  deck.button('start', {
    show(b) {}, hide(b) {},      // it came on screen, or left it
    tap(b) {},                   // a tap
    down(b) {}, up(b) {},        // instead of tap, when the button is set to pass the whole press on
    settings(b) {},              // its settings changed in the editor
  });
};
```

A button `b` has:

- `b.settings`, and `b.save({ key: value })` to change and keep them
- `b.set({ title, value, icon, image, on, color })`: only what you give changes. `value` is a short reading, `on` lights the button, `image` is a data address, SVG text or a file in the plugin. `null` puts the original back.
- `b.ok()` and `b.alert()`: a short check mark or warning
- `b.data`: an object for your own use while it is on screen

And `deck` has:

- `deck.buttons('start')`: all of that kind on screen now, for updates from a timer
- `deck.store` and `deck.save({ ... })`: things to keep for the whole plugin
- `deck.page('board', (message) => {})`: hears the page, and gives back `{ send(message) }`
- `deck.open('https://…')`, `deck.notice('Text at the bottom of the deck')`

What the plugin prints goes to `plugin-logs`, next to the plugins folder.

## Pages

A page is a web page that fills the deck above the tabs. `<script src="deck.js"></script>` gives it:

- `deck.send(message)` to `main.js`, and `deck.on('message', fn)` for the answers
- the theme's colors as CSS variables: `--background`, `--active`, `--text`, `--dim`, `--panel`, `--lights`

It can load its own files and use the internet. It cannot keep anything itself, so save through `main.js`.

## Themes

The four colors are enough. Add `text` when the background is light. A `css` file can go further; it is loaded only while the theme is on. The buttons are `.key`, `.key.lit` when on and `.key.empty` for free places. `desk` names the mixer desk that goes with it, such as `metal` or `midnight`.

## Plugins for Elgato's Stream Deck

Those run too, unchanged: programs, Node.js plugins and web page plugins, with their own settings windows. Not supported: dials, touch strips, switching profiles, and plugins that Elgato's store has locked to its own app.
