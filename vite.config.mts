import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

const base = process.env.VITE_BASE ?? '/klondike-keyboard/';

/** The published origin, since a crawler will not resolve a relative `og:image` (see `docs/explanation/delivery.md`). */
const siteUrl = (process.env.VITE_SITE_URL ?? 'https://lewiscowles1986.github.io').replace(/\/+$/, '');

/** Replaces `%SOCIAL_IMAGE%` with an absolute URL, which Vite's own substitution cannot reach. */
function socialImageUrl(): Plugin {
  return {
    name: 'social-image-url',
    transformIndexHtml(html) {
      return html.replaceAll('%SOCIAL_IMAGE%', `${siteUrl}${base}social-preview.png`);
    },
  };
}

/** What plays offline without a hashed bundle; the social preview is excluded, since players never see it (D25). */
const STATIC_PRECACHE = [
  '',
  'site.webmanifest',
  // The same document under its conventional name, for tools that probe it.
  'manifest.json',
  'favicon.ico',
  'favicon-32.png',
  'apple-touch-icon.png',
  'icon-192.png',
  'icon-512.png',
  'icon-maskable-192.png',
  'icon-maskable-512.png',
];

/** The manifest the page links, and the conventional name other sites probe. */
const MANIFEST = 'site.webmanifest';
const MANIFEST_ALIAS = 'manifest.json';

/** Serves the manifest under both names from one source, so the copies cannot drift (D27). */
function manifestAlias(): Plugin {
  const source = () => readFileSync(resolve(import.meta.dirname, 'public', MANIFEST), 'utf8');
  const servedAt = `${base}${MANIFEST_ALIAS}`;

  return {
    name: 'manifest-alias',

    // The dev server needs its own route, or the alias 404s locally and works in production.
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (req.url?.split('?')[0] !== servedAt) return next();
        res.setHeader('Content-Type', 'application/manifest+json');
        res.end(source());
      });
    },

    generateBundle() {
      this.emitFile({ type: 'asset', fileName: MANIFEST_ALIAS, source: source() });
    },
  };
}

/** Emits `sw.js` with the real build outputs precached, hashed so a new build retires old caches (D25). */
function serviceWorker(): Plugin {
  return {
    name: 'service-worker',
    apply: 'build',
    enforce: 'post',

    generateBundle(_options, bundle) {
      const assets = Object.keys(bundle)
        .filter((file) => !file.endsWith('.map'))
        .map((file) => `${base}${file}`);

      const precache = [...new Set([...STATIC_PRECACHE.map((file) => `${base}${file}`), ...assets])];
      const shell = `${base}index.html`;

      const version = createHash('sha256').update(precache.join('\n')).digest('hex').slice(0, 12);

      const template = readFileSync(resolve(import.meta.dirname, 'sw/sw-template.js'), 'utf8');
      // `replaceAll`, since a string pattern's `replace` leaves later placeholders in place.
      const source = template
        .replaceAll('__CACHE_VERSION__', version)
        .replaceAll('__PRECACHE__', JSON.stringify(precache, null, 2))
        .replaceAll('__SHELL__', JSON.stringify(shell));

      this.emitFile({ type: 'asset', fileName: 'sw.js', source });
    },
  };
}

export default defineConfig({
  // GitHub Pages serves this from /klondike-keyboard/; override with `VITE_BASE` for a fork.
  base,
  plugins: [react(), manifestAlias(), socialImageUrl(), serviceWorker()],
  resolve: {
    alias: {
      '@': import.meta.dirname,
    },
  },
});
