# Decisions: Offline and delivery

The service worker, the manifest, and GitHub Pages. Part of the [decision log](../decisions.md), where each decision has one number.

<a id="d25"></a>

## D25 The app precaches what it needs to play

The service worker precaches the shell, hashed assets, manifest and icons on install, and is generated from the real build output so the list cannot drift. The social preview is excluded: crawlers need it, players never see it.

<a id="d26"></a>

## D26 The worker ignores `Vary` when matching

Vite serves assets with `Vary: Origin` and the built HTML requests the script with `crossorigin`, so honouring `Vary` makes a cached file look absent and the game fails offline with every asset present.

<a id="d27"></a>

## D27 The manifest is served under two names

`site.webmanifest` is what the page links; `manifest.json` is what older tools probe. Both are generated from one file in `vite.config.mts`, so they cannot drift.

<a id="d28"></a>

## D28 One Pages site, deployed whole

GitHub Pages has a single publishing source, and each deploy replaces the site. The preview workflow therefore republishes production alongside the preview, or publishing a preview would erase the live site.
