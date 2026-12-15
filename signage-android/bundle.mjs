// Build an isolated copy of the player for WebView cold starts without a network.
import { build } from 'vite';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
process.chdir(fileURLToPath(new URL('..', import.meta.url)));
const output = await build({
  configFile: false,
  publicDir: false,
  build: {
    write: false,
    rollupOptions: {
      input: 'src/player.js',
      output: { inlineDynamicImports: true, format: 'iife' },
    },
  },
});
const [chunk, ...other] = output.output;
if (other.length || chunk.type !== 'chunk') throw Error('Unexpected player assets');
writeFileSync('signage-android/assets/android-player.js', chunk.code);
const html = readFileSync('player.html', 'utf8')
  .replace(/<link[^>]+>/g, '')
  .replace(
    '<script type="module" src="/src/player.js">',
    '<script defer src="/android-player.js">'
  );
if (!html.includes('/android-player.js')) throw Error('Player entry missing');
writeFileSync('signage-android/assets/android-player.html', html);
