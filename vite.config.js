import { defineConfig } from 'vite';
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

export default defineConfig({
  build: {
    rollupOptions: {
      input: ['index.html', 'admin.html', 'player.html', 'docs.html', 'support.html'],
    },
  },
  plugins: [
    {
      name: 'player-shell-and-swagger',
      writeBundle(options, bundle) {
        const entry = Object.values(bundle).find(
          (x) => x.type === 'chunk' && x.isEntry && x.name === 'player'
        );
        if (!entry) throw Error('Missing player entry');
        const files = new Set(['player.html', 'serenity.css', 'quiet-lake.svg', 'player.webmanifest']);
        function include(file) {
          if (files.has(file)) return;
          files.add(file);
          const chunk = bundle[file];
          if (chunk?.type === 'chunk') {
            for (const dep of [
              ...chunk.imports,
              ...chunk.dynamicImports,
              ...chunk.viteMetadata.importedCss,
            ])
              include(dep);
          }
        }
        include(entry.fileName);
        const worker = readFileSync('public/player-sw.js', 'utf8');
        const digest = createHash('sha256').update(worker);
        for (const file of files)
          digest.update(file).update(readFileSync(options.dir + '/' + file));
        writeFileSync(
          options.dir + '/player-sw.js',
          worker
            .replace('STUDIO_SHELL_VERSION', 'studio-shell-' + digest.digest('hex'))
            .replace('STUDIO_PLAYER_FILES', JSON.stringify([...files].map((f) => '/' + f)))
        );
        copyFileSync(
          'node_modules/swagger-ui-dist/swagger-ui-bundle.js',
          options.dir + '/swagger-ui-bundle.js'
        );
      },
    },
  ],
});
