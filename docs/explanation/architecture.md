# Architecture

How the pieces fit, and why the state lives where it does. This assumes you have run the game at least once; if not, start with the [tutorial](../tutorials/play-your-first-hand.md).

## One page, three screens

The app is a single page with three screens: **Play**, **Controllers** and **Settings**. The current screen is in the URL hash, so a deep link, a reload and the browser's back button all behave as you expect ([D20](decisions.md)).

| Layer | Lives in | Owns |
| --- | --- | --- |
| App shell | `src/App.tsx` | Screen choice, the deal, the pad hook, the announced hint |
| Game rules | `lib/game/use-solitaire-game.ts` | Deck, tableau, foundations, waste, selection, win |
| Input | `lib/input` | Keys, pointers and pads resolved to game events |
| Screens | `components` | Rendering only |

![The play screen](../assets/screenshots/board.png)

## State sits above the screens

The deal and the pad hook are created by the app, not by a screen, so leaving the table to remap a controller does not deal a fresh hand ([D17](decisions.md)).

The keyboard listener is the exception: it is enabled only on the play screen, because a menu is full of things `1` or `N` should not do, and because the board must not steal focus from a settings field ([D18](decisions.md)).

## Input is translated, not inspected

Nothing in the game reads a keyboard, mouse or gamepad directly. An input resolves to a game event, and the game reacts through handlers ([D6](decisions.md)). See [the input model](input-model.md) for the full path.

```text
key / click / pad
      |
      v
  GameEvent  ---->  game handlers  ---->  React state
      ^
      |
 emitter (one per game, stable across renders)
```

The emitter is created once and never rebuilt, so a listener subscribes once while handlers are always looked up fresh.

## Rendering

The board is laid out with CSS custom properties (`--card-width`, `--card-height`, `--card-fan`), so the same markup is a phone-sized board and a desktop one. Cards are drawn from type and CSS rather than images ([D22](decisions.md)), and selection is exposed as `data-` attributes so a test states a fact rather than a colour ([D21](decisions.md)).

## Where to read next

- [The input model](input-model.md): keys, pointers and pads.
- [Offline play](offline.md): the service worker and the manifest.
- [Delivery](delivery.md): how a build reaches GitHub Pages.
- [Decisions](decisions.md): the numbered record a comment cites.
