import { defineConfig } from 'vite'
import { createHash } from 'node:crypto'
import { readFile, readdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'

function offlineApp() {
  let output
  return {
    name: 'offline-app-shell',
    apply: 'build',
    configResolved(config) {
      output = resolve(config.root, config.build.outDir)
    },
    async closeBundle() {
      const files = ['index.html', 'manifest.webmanifest', 'icon.svg', 'icon-192.png', 'icon-512.png',
        ...(await readdir(resolve(output, 'assets'))).sort().map(name => 'assets/' + name)]
      const hash = createHash('sha256')
      for (const file of files) hash.update(await readFile(resolve(output, file)))
      const version = hash.digest('hex').slice(0, 16)
      await writeFile(resolve(output, 'sw.js'), `
const PREFIX = 'badminton-shell:' + self.registration.scope + ':';
const CACHE = PREFIX + ${JSON.stringify(version)};
const urls = ${JSON.stringify(files)}.map(file => new URL(file, self.registration.scope).href);
self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(urls)));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith(PREFIX) && key !== CACHE).map(key => caches.delete(key)))));
});
self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  if (event.request.mode === 'navigate' && event.request.url.startsWith(self.registration.scope)) {
    event.respondWith(fetch(event.request).catch(() => caches.open(CACHE).then(cache => cache.match(urls[0]))));
  } else if (urls.includes(event.request.url)) {
    event.respondWith(caches.open(CACHE).then(cache => cache.match(event.request).then(hit => hit || fetch(event.request))));
  }
});
`)
    }
  }
}

export default defineConfig({
  base: './',
  build: { target: 'safari16' },
  plugins: [offlineApp()]
})
