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

The board takes keyboard focus as soon as the page loads, so there is nothing to click first. Keys are ignored while the tab is inactive, and a key held down when the tab loses focus is released automatically rather than staying stuck. Holding a key does not auto-repeat: each physical press produces exactly one action.

<!-- - `<>` Function -->

## Getting Started

### Setup

1. You must have [NodeJS](https://nodejs.org) installed. This requires NodeJS 22.12 or newer (Node 24 and later also work)
2. You should have [Git](https://git-scm.org) installed.
3. Git clone using `git clone https://github.com/LewisCowles1986/klondike-keyboard.git`
4. Change directory into the cloned folder `cd klondike-keyboard`
5. Install the dependencies using `npm ci`


### run the development server:

```bash
npm run dev
```

Open [http://localhost:5173/](http://localhost:5173/) with your browser to see the result.

The app is served under the `/klondike-keyboard/` base path (matching GitHub Pages), so the
dev server redirects `/` to `/klondike-keyboard/` automatically.

### Developing

You can start editing the app by modifying `src/App.tsx` and the components in `components/`. The page auto-updates as you edit the file.

Keyboard handling lives in [`lib/input/`](./lib/input), separate from the
game rules:

- `keymap.ts` is the only place a key is bound to a game event.
- `emitter.ts` and `game-events.ts` carry typed events (`draw`, `select-column`, ...) to
  plain handler functions, so the game never reads a `KeyboardEvent` and could be driven
  by a replay or a test instead.
- `key-press-guard.ts` suppresses auto-repeat and keys left "down" by a lost `keyup`.
- `use-keyboard-input.ts` and `use-game-events.ts` connect that layer to React.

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
