// Vite plugin: writes sw.js (the offline service worker) next to index.html at build
// time, with the list of files to keep on the device. Everything the studio loads when
// it starts is kept (the 3D mirror, the cloth worker and the mannequins too: the studio
// opens with the mirror, and a page that loaded them before the service worker took
// over would otherwise find them missing offline). Only the tutorials' recorded drapes
// wait until a tutorial is first opened.
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import type { Plugin } from 'vite';

const LAZY = /\.replay-/;

export function offlinePlugin(): Plugin {
  return {
    name: 'scarcies-offline',
    apply: 'build',
    generateBundle(_opts, bundle) {
      const files = Object.keys(bundle).filter((f) => !f.endsWith('.map'));
      const core = ['./', './tutorial.html', ...files.filter((f) => !f.endsWith('.html') && !LAZY.test(f)).map((f) => `./${f}`), './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png'];
      const version = createHash('sha256').update(files.sort().join('\n')).digest('hex').slice(0, 12);
      const template = readFileSync(new URL('../src/web/sw-template.js', import.meta.url), 'utf8');
      const source = template.replace("'__VERSION__'", JSON.stringify(version)).replace('= __CORE__;', `= ${JSON.stringify(core)};`);
      this.emitFile({ type: 'asset', fileName: 'sw.js', source });
    },
  };
}
