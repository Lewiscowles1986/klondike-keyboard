# `e2e`

The Playwright suite. [Run the test suites](../docs/how-to/run-the-tests.md) has the commands; this explains how the suite is arranged.

## Against a real build

The suite runs against `dist/` by default, served under the same `/klondike-keyboard/` base path the deployed site uses. It therefore catches what a dev server hides: rebased asset URLs, the emitted service worker, and the manifest. `E2E_DEV=1` switches to the dev server for a faster loop.

## What each spec covers

| Spec | Covers |
| --- | --- |
| `game.spec.ts` | The deal, drawing, and the shape of the board |
| `rules.spec.ts` | Solitaire rules, on deals pinned by `?resumeSeed=` |
| `keyboard.spec.ts` | Focus, tab visibility, and keys not getting stuck |
| `gamepad.spec.ts` | The pad, driven through a scriptable stub |
| `screens.spec.ts` | The app shell: navigation, deep links, the phone bar |
| `pwa.spec.ts` | The manifest, the worker, and a real offline reload |
| `theme.spec.ts` | The visual theme |

## Pinned deals

`rules.spec.ts` pins specific deals by seed and asserts exact cards. Those expectations depend on the shuffle, which is why `lib/deal.test.ts` pins the same seeds at unit-test speed: a shuffle change then fails there rather than as a confusing browser failure.

## A fake pad rather than hardware

A real controller cannot be plugged into CI. Replacing `navigator.getGamepads()` with a scriptable stub exercises the real polling loop, the real bindings and the real event wiring, because that call is the only way a page can see a controller.

## Offline without `setOffline`

Playwright's `context.setOffline()` fails every request at the CDP layer, including ones a service worker would answer from cache, so it reports a working worker as broken. The offline spec instead loads once, blocks the network below the worker's cache, and reloads - which is what an outage looks like to a controlled page.

## Screenshots

`e2e/screenshots` is not part of this suite. It writes the images in `docs/assets/screenshots` and runs from `playwright.screenshots.config.ts`, so a documentation screenshot is never treated as a test failure.
