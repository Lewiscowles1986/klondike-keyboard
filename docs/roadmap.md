# Roadmap

Where the project is going, and what is known to be missing. This is a project record, not one of the four Diataxis types: it neither teaches, instructs, specifies nor explains.

A checked box means done. It was written by the project's author, so it reads as a plan rather than a claim.

## Features not yet built

- No scoring or time display.
- No saved game: the seed is resumable, but a full save would need a serialised command queue plus the seed, and a replay to reconstruct state.
- Undo and redo, which the same command queue would enable.
- I do not know that every generated deal is winnable.
- There is no way to tell a player they have lost - the game ends only in a win.
- Aural announcement of the board. Started: the play screen has a polite live region naming the pad's last input, which makes the cursor visible to a screen reader. It is not a spoken board.

## Coupling

The game is coupled to React and the browser. Decoupling it would let it run in a console and be tested without a UI, and would let the presentation be replaced. Driving it from a command stack would also make a play-through reproducible.

## Accessibility

The deck and the win overlay's action are real `<button>` elements, the navigation is a `<nav>` with `aria-current`, the board is labelled, the pad drawing is an `<svg>` with a `<title>` and per-control `aria-label`s, and a status line announces the pad's input in a live region. The card and pile elements are still `<div>`s with click handlers, because a card is a click target that cannot become a button without making a table of them into a tab-stop maze.

## Done

- 3-card play is covered.
- Partial runs can be moved from the tableau.
- The shuffle is seeded, so a deal is reproducible.
- There is a unit and end-to-end test suite.
- The board takes focus on load, stops reacting while the tab is inactive, and drops keys held when focus is lost.
- `N` deals a new game after a win.
