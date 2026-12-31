// Builds dist/Side Panel Deck Starter-win32-x64 (works from Windows, Linux or macOS).
const path = require('path');
const fs = require('fs');
(async () => {
  const { packager } = await import('@electron/packager');
  const root = path.join(__dirname, '..');
  const [out] = await packager({
    dir: root, out: path.join(root, 'dist'), platform: 'win32', arch: 'x64', overwrite: true, asar: false, prune: true,
    icon: path.join(root, 'src/ui/icon.ico'),
    ignore: [/^\/(dist|test|scripts|mcp)($|\/)/, /^\/README\.md$/, /^\/node_modules\/koffi\/(doc|vendor|lib)($|\/)/, /^\/node_modules\/koffi\/src\/.*\.(cc|hh|inc|S|asm|def)$/, /^\/node_modules\/@koromix\/koffi-(?!win32-x64)/],
    win32metadata: { FileDescription: 'Side Panel Deck Starter' },
  });
  // koffi's own loader must survive the packaging, or nothing that talks to Windows works.
  const app = path.join(out, 'resources/app');
  for (const f of ['koffi/src/koffi/index.cjs', '@koromix/koffi-win32-x64/win32_x64/koffi.node', 'node-simconnect/dist/index.js', 'ws/index.js']) {
    if (!fs.existsSync(path.join(app, 'node_modules', f))) throw new Error(`Missing from the package: ${f}`);
  }
  console.log(out, fs.existsSync(path.join(out, 'Side Panel Deck Starter.exe')));
})();
