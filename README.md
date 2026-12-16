# Klondike Keyboard

A Keyboard-controlled Klondike game, built with AI


![Screen capture of the game board showing a classic Klondike or Solitaire game, with 7 columns of cards, ranging from one in the left-most to seven in the right-most, with all cards but the last in those 7 columns turned face-down so the card cannot be seen. At the top-right there is a 4 column foundation, sitting empty, and in the top-left is the waste pile, of cards face down, with no cards removed from the waste.](https://github.com/user-attachments/assets/4380cbde-2250-4089-8c12-35331d40415e)

- `<N>` New Game
- `<D>` Draw card(s)
- `<1>-<7>` Select nth column in tableau
- `<W>` Select waste card
- `<F>` Place card in Foundation
- `<Shift>-<1>-<4>` Select the top card of the ♠ ♥ ♦ ♣ foundation pile, then `<1>-<7>` to place it on a tableau column
- `<Esc>` De-select

Clicking works too, and maps onto the same actions rather than a separate set of rules:

- the deck draws;
- the top waste card is picked up (deeper cards are not playable);
- a face-up tableau card is picked up together with everything beneath it, which makes
  partial-run moves one click instead of a repeated key;
- a face-down card, or the empty space in a column, targets that column - so clicking
  there drops whatever is in hand;
- a foundation pile is picked up from its top card;
- empty felt deselects;
- **double-clicking the top waste card, or a tableau card, sends that card to its
  foundation** - the pointer's answer to `F`.

There is no drag and drop: click to pick up, click again to place. Double-click exists
because a single click on a foundation has to mean "take from here", so there is no
second click left to say "put it there"; and since the destination is chosen by suit,
there is nothing for the player to aim at anyway. Only the card actually double-clicked
is sent, and only when it is the pile's top card, so a double-click can never fling a
whole run at the foundation.

The board takes keyboard focus as soon as the page loads, so there is nothing to click first. Keys are ignored while the tab is inactive, and a key held down when the tab loses focus is released automatically rather than staying stuck. Holding a key does not auto-repeat: each physical press produces exactly one action.

### Gamepad

A connected controller can drive the game. An **Xbox Wireless Controller** is bound
automatically, so it is playable the moment it connects; every other pad starts unbound,
because layouts differ between pads (and between people). The board shows a remap panel
either way: press **Bind** next to an action, then press the button or push the stick.
Press `<Esc>` to cancel. Bindings are saved in `localStorage` and survive a reload.
**Show mapping** prints the saved JSON, which can be copied, shared, or pasted back and
loaded to reproduce a layout exactly.

Six bindings play the whole game:

| Action | What it does |
| --- | --- |
| Act on focused pile | The one commit button. Its meaning is contextual (see below). |
| Focus: previous / next pile | Steps one pile along the ring. Repeats while held. |
| Focus: previous / next section | Jumps to the next section along the same ring. Repeats while held. |
| Send selection to foundation | Optional. The pad's `<F>`, for pads with a spare button. |
| Draw card(s) | The deck. |
| Deselect | Same as `<Esc>`. |
| New game | Same as `<N>`. |

### One button, contextual meaning

A pad has no digit keys, so it walks a cursor instead. The cursor is a single loop of
twelve piles - the waste, then the seven columns, then the four foundation piles - so
stepping past the last column carries on into the foundations rather than wrapping back
to the first column. That is what lets a pad with only two shoulder buttons reach every
pile in the game.

Both cursor verbs travel the same ring, and differ only in distance: *step* moves one
pile, *jump* moves to the next section boundary. Jumping backwards enters the previous
section from its far end, which is where stepping backwards would have arrived.

**Act** then means whatever the
focused pile makes obvious - the game already knows which is which from what is in hand,
so the pad does not have to ask:

- nothing in hand, cursor on a pile → **pick it up** (waste top, the run in a column, the
  top foundation card), exactly as that pile's key would;
- a card in hand, cursor on **another column** → **move it there**;
- a card in hand, cursor on **the pile it came from** → **send it to its foundation** if
  that move is legal, otherwise **narrow the run**. A pad has one button where the
  keyboard has two (press the column's digit again to narrow, `<F>` to send), so the
  button does whichever is possible: sending when it can, narrowing when it cannot.
- a card in hand, cursor on **any foundation** → **send it**, since the destination pile is
  chosen by suit and the cursor cannot mean "put it in this exact pile".

Sending is always reachable even when narrowing is what the button does: step the cursor
onto any foundation and press Act, or bind **Send selection to foundation** to a spare
button. That action exists for exactly that purpose and is the pad's `<F>`.

Walking the whole ring from the fourth column takes twelve presses to come back to it,
and eleven to land on the column after it.

This replaced an earlier design that bound one action per verb (separate select-waste,
send-to-foundation, and confirm actions, plus four cursor actions). That worked, but it
asked the player to learn the game twice and needed nine bindings to play. The contextual
model needs six, and its Act button is the same idea as the mouse's double-click: one
gesture whose meaning comes from the pile under the pointer.

Note that picking a foundation card up and then pressing Act on it again *deselects* it,
matching the existing "select the same foundation pile twice" keyboard behaviour; sending
from a foundation is not a supported move.

#### Shipped defaults

Two pads are recognised out of the box:

| Pad | How it is recognised | Layout |
| --- | --- | --- |
| Xbox Wireless Controller | device name | A act, B deselect, X draw, LB/RB step, LT/RT jump sections, Back new game |
| Pi-Hut SNES controller (`USB Gamepad`) | USB ids `0810:e501`, or the name as a fallback | A act, B deselect, X draw, d-pad step, Select new game |
| Genesis / Mega Drive controller on the same adapter | the same ids, chosen in the panel | A act, B draw, Start deselect, Mode new game, d-pad steps and jumps sections |
| Classic arcade controller | USB ids `0079:0006` | Button 1 act, 2 draw, 3 deselect, Start new game, stick axes 1/2 step and jump sections |

The Pi-Hut USB adapter reports its own ids, not the controller's, so the same
`0810:e501` id appears for whichever pad is plugged in - a SNES pad and a Genesis pad are
indistinguishable to the browser. When a pad's id can be more than one controller, the
panel asks which one it is; choosing writes that layout as your mapping, so it applies at
once and survives a reload. The SNES layout is the default until you choose, and a pad
whose id is unambiguous is never asked about - the classic arcade controller reports
`0079:0006` for itself, so it is recognised exactly and the picker never appears for it.

Bindings are stored **per pad**, keyed by the pad's normalised id, so two controllers never
share a layout. Plugging in a pad you have not configured falls back to its shipped profile
rather than inheriting the last pad's buttons.

A layout saved before bindings were per-pad is discarded on first read, because the old
storage key recorded nothing about which controller produced it - adopting it would hand
one pad's buttons to whichever pad connected first. If you had customised a pad under the
old scheme, it will show its shipped defaults and can be re-bound in the panel.

The picker stays available even when you already have bindings, because you may have set
them up before the choice existed. Two things can make it look absent on a fresh browser:

- **Browsers only reveal a controller after it has been used.** Chrome returns no pads
  until the first button press, so nothing appears until then. The panel says so while it
  is waiting.
- **The first press may be spent revealing the pad.** It still acts for a pad whose layout
  needs no choice; for an ambiguous pad, press once, then pick.

Matching prefers the USB vendor/product ids Chromium appends, because some pads report a
generic name - `USB Gamepad` is used by many unrelated devices. The Xbox pad is matched on
its name, ignoring those ids, so it works whether or not Chrome appends them.

Ids win whenever they are present: if a pad reports ids that match no profile, it is left
unbound even if its name looks familiar. When a platform reports no ids at all, the name is
the only evidence available, so the SNES profile falls back to it. That is a best guess,
which is why the panel always stays available to correct it.

Matching happens per connected pad, so plugging in a known pad applies its layout and any
other controller stays unbound.

Shipped defaults are only ever a starting point:

- a saved mapping always wins, so your own layout is never overwritten;
- the first edit - including **Clear all** - saves a mapping and retires the defaults
  permanently, because a stored empty mapping means "I chose to bind nothing";
- the panel says when defaults are in use, so it is never ambiguous whose layout is live.

Binding resolution happens against the pads reported in the current frame. That matters
because a pad is invisible to the page until it is first used: resolving from rendered
state would swallow the very first press, which is exactly the press a player expects to
draw a card.

#### An Xbox layout

The standard-mapping button indices, as verified on a real controller:

```json
{
  "button:0": { "kind": "activate" },
  "button:1": { "kind": "game-event", "event": { "type": "cancel" } },
  "button:2": { "kind": "game-event", "event": { "type": "draw" } },
  "button:4": { "kind": "step-focus", "delta": -1 },
  "button:5": { "kind": "step-focus", "delta": 1 },
  "button:6": { "kind": "switch-section", "delta": -1 },
  "button:7": { "kind": "switch-section", "delta": 1 },
  "button:9": { "kind": "game-event", "event": { "type": "new-game" } }
}
```

That is A to act, B to deselect, X to draw, LB/RB to step, LT/RT to jump sections, and
Back for a new game - the same layout the Xbox profile applies automatically. To use it on
another pad, or to restore it after customising, paste it into **Show mapping** and press
**Load mapping**.

The SNES pad needs no shoulder buttons at all, since the cursor is a single ring: its
d-pad steps through the waste, the columns and the foundations in one loop.

```json
{
  "button:1": { "kind": "game-event", "event": { "type": "cancel" } },
  "button:2": { "kind": "activate" },
  "button:3": { "kind": "game-event", "event": { "type": "draw" } },
  "button:4": { "kind": "step-focus", "delta": -1 },
  "button:5": { "kind": "step-focus", "delta": 1 },
  "button:9": { "kind": "game-event", "event": { "type": "new-game" } }
}
```

Layouts saved by the earlier per-verb design are migrated on load rather than discarded:
`foundation`, `select-waste` and `confirm` become `activate`, and column stepping becomes
section-local stepping. The old foundation steppers are dropped, since jumping to the
foundation section replaces them.

### Installable app and offline play

The site is a PWA. It installs to a home screen and, after one visit, plays with no
network at all.

**Firefox on desktop cannot install it, and no change here would fix that.** Firefox
does not implement manifest-driven installation: it has no `beforeinstallprompt`,
`navigator.install`, or `<install>` element, so it never offers an install prompt for
any site. Installing from Firefox is only possible on Android (where it adds a
browser-badged home-screen shortcut rather than a standalone app). Chrome, Edge,
Safari 17+ and Firefox for Android all install the site as-is. Because installability
is browser behaviour rather than something the page can opt into, no in-page button
can trigger it under desktop Firefox either; the honest option there is *Create
Shortcut* or a different browser.

- `public/site.webmanifest` declares the name, theme, standalone display, and the icon
  set. Icons come from `public/icon-*.png`; the `maskable` pair is padded so Android's
  shape mask cannot crop the artwork. The manifest deliberately omits `id`, so the
  production site and each PR preview are separate installable apps. Every `sizes`
  value must match the file's real pixel dimensions: Firefox reads the actual image
  and discards an icon whose declared and real sizes disagree.
- The same manifest is also published at `manifest.json`, because tools and
  third-party sites that look up a site's manifest still expect that older filename.
  Both URLs are generated from `public/site.webmanifest` in `vite.config.mts`, so the
  copies cannot drift; only the linked `.webmanifest` is referenced by the page.
- `sw/sw-template.js` is the service worker. The build substitutes the real precache
  list (hashed bundle, stylesheet, shell, manifest, icons) and a hash of it, which
  becomes the cache name and retires old caches on activate.
- `src/register-service-worker.ts` registers it, production only: in development it
  would cache the dev module graph and serve stale code.

Caching is network-first for navigations, so a new deployment is picked up, and
cache-first for same-origin assets, whose hashed filenames make them immutable. The
social preview is excluded from the precache: crawlers need it, players never see it.

One subtlety is load-bearing. Vite serves assets with `Vary: Origin`, and the built HTML
requests the script with `crossorigin`, so the parser's request carries an `Origin`
header while the precached copy does not. Honouring `Vary` makes a file that *is* cached
look absent, and the game fails offline with every asset present. Both `caches.match`
calls therefore pass `ignoreVary: true`, and there is a test pinning it.

### Social preview

`public/social-preview.png` (1280x640) is used for `og:image` and `twitter:image`. The
tags need an absolute URL, which no relative path can provide, so
`vite.config.mts` substitutes one at build time: `VITE_SITE_URL` defaults to
`https://lewiscowles1986.github.io` and the base path is appended. The preview workflow
sets it explicitly so PR cards point at the preview.

### Testing

```bash
npm test          # unit tests (Jest)
npm run test:e2e  # end-to-end tests against a production build
npm run lint      # ESLint
npm run build     # type-check + production build into dist/
npm run start     # preview the production build at /klondike-keyboard/ (port 4173)
```

`test:e2e` builds and serves `dist/`, so it exercises the artifact that actually
deploys, including the `/klondike-keyboard/` base path. For a faster loop while
developing, run against the dev server instead:

```bash
E2E_DEV=1 npm run test:e2e
```

The end-to-end suite needs a browser. Locally it uses the installed Google Chrome;
in CI Playwright's bundled Chromium is used. To provision it locally, run
`npx playwright install chromium`.

### Known bugs / areas of iteration

> [!NOTE]  
> I made progress against several of these. It's surprising that, many were quite close at hand answers that just needed testing or a REPL to get right.
> If you see something with a ☑️ then it should mean it's done.

This is not provided to "dunk on" AI, but it does represent areas I feel I would focus on for further development.

- [X] 3-card play is totally untested and I believe relies on the mouse  
- [X] You can only move an entire column from tableau  
- [X] Random uses JavaScript Math.random which does not take a seed  
- [ ] Heavily coupled to ReactJS, Next, browser... IDK this feels like it should be playable in a console  
  - [ ] the game should not "need" a UI (helps testing)  
  - [ ] the game should be able to put on a face-lift  
- [ ] Non-semantic HTML elements used  
- [X] No test suite  
- [ ] No scoring or time display  
- [ ] No saved game or ability to come back and resume play  
  - [X] seed is now resumable  
  - [ ] command-queue would help add undo / redo, but also replay  
  - [ ] serialisation of command-queue + random seed could enable save  
  - [ ] de-serialisation and projection to state, could enable load  
- [ ] I dont know that all generated games are complete-able  
- [ ] I'm as-yet unsure about how to entice players to play more (borders on gambling) :laugh:  
- [ ] I would like to de-couple controllers, and perhaps given a seed to predictably shuffle cards, like a command-pattern way to push actions to a stack, so the game can play-through  
- [ ] There is no way to tell a player they've lost  
- [X] I'm pretty sure there is something messing with focus in this  
      - The board now takes focus on load, stops reacting while the tab is
        inactive, and drops keys held when focus is lost.
- [ ] I'd like to play with Aural announcement to experiment with non-visual interface  
- [X] After completing the game, I was unable to use the N key, and had to hit the button for "New Game"  
      - I did not tab to it. I used a cursor.  

## Provenance

This project was originally AI generated by v0.dev

I'd heard a lot of hype around it, and rather than try to prove how stupid AI is, or how smart I am... I Instead tried to see if it could solve known problems.

This project was originally a [Next.js](https://nextjs.org) app bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app), and has since been moved to a static [Vite](https://vite.dev) + React single-page app because the game has no server-side requirements.

Text uses the system font stack, with antialiasing enabled in `src/globals.css`.

## Judgement (opinion)

Very impressed

## Deployment

The site is published to GitHub Pages by two workflows:

- `.github/workflows/deploy_pages.yml` - on push to `main`, builds production.
- `.github/workflows/preview_pages.yml` - on pull request activity, publishes a
  preview at `<site>/pr-<number>/` and posts the link as a sticky comment on the
  pull request, editing the same comment on each deploy.

GitHub Pages has a single publishing source, and every deploy replaces the whole
site. That is why the preview workflow publishes production *and* the previews
together: publishing only the preview would erase the live site. A push to `main`
therefore deploys production alone, which drops previews until the next pull
request event - self-correcting, with no state carried between runs.

Only the five most recent open pull requests get a preview, to keep deploy time
bounded. Fork pull requests are skipped, since they get a read-only token and
cannot reach the Pages environment.
