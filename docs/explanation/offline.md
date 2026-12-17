# Offline play

The site installs to a home screen and, after one visit, plays with no network. This document explains the mechanism; to install it, follow the browser's own install prompt.

## What is cached

The service worker precaches the shell, the hashed bundle and stylesheet, the manifest and the icons on install, and never fetches them lazily ([D25](decisions.md)). The social preview is excluded: crawlers need it, players never see it.

The precache list is taken from the real build output in `vite.config.mts`, and a hash of that list becomes the cache name. A new build therefore has a new cache name, and the old caches are deleted on activate.

## Fetch strategy

| Request | Strategy |
| --- | --- |
| Navigation | Network first, so a new deployment is picked up; falls back to the cached shell |
| Same-origin asset | Cache first, because hashed filenames are immutable |
| Anything else | Straight to the network, untouched |

## Two rules that are load-bearing

Both `caches.match` calls pass `ignoreVary: true`. Vite serves assets with `Vary: Origin`, and the built HTML requests the script with `crossorigin`, so honouring `Vary` makes a cached file look absent and the game fails offline with every asset present ([D26](decisions.md)). A unit test pins this.

The manifest is served at both `site.webmanifest` and `manifest.json`, generated from one file so the copies cannot drift ([D27](decisions.md)).

## Why desktop Firefox cannot install it

Firefox does not implement manifest-driven installation: it has no `beforeinstallprompt`, `navigator.install` or `<install>` element, so it never offers an install prompt for any site. Chrome, Edge, Safari 17+ and Firefox for Android install the site as-is.

This is browser behaviour rather than something the page can opt into, so no in-page button can trigger it under desktop Firefox. The honest options there are *Create Shortcut* or a different browser.

## Related

- [Installable app reference](../reference/commands.md) for the build commands.
- `sw/sw-template.js` for the worker itself, and `lib/service-worker.test.ts` for what is pinned.
