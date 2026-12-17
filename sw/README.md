# `sw`

The service worker template. [Offline play](../docs/explanation/offline.md) explains the caching model; this records the facts specific to the file.

## It is a template, not a module

`sw-template.js` is a classic script with build-time placeholders. It is not part of any bundle, and `self` and `caches` are its globals, which is why it has its own ESLint block.

The build substitutes three placeholders:

| Placeholder | Becomes |
| --- | --- |
| `__CACHE_VERSION__` | A hash of the precache list, so a new build uses a new cache |
| `__PRECACHE__` | The files this build actually produced, plus the shell, manifest and icons |
| `__SHELL__` | The navigation fallback, `index.html` under the base path |

## The two rules that are load-bearing

`ignoreVary` is required, not an optimisation ([D26](../docs/explanation/decisions.md)). Runtime responses are stored against the URL alone, so the same match works.

`addAll` is used for the precache because it is atomic: if any file fails, install fails and the previous worker stays active rather than leaving a half-usable cache.

## Testing

The worker only exists in a build, so it cannot be imported. `lib/service-worker.test.ts` reads the template and asserts the behaviour that keeps the game playable offline, including that every `caches.match` call passes `ignoreVary`.
