# `lib/game`

The rules of Klondike, as a React hook. The [architecture document](../../docs/explanation/architecture.md) shows where this sits; this explains the choices inside it.

## One hook, held above the screens

`useSolitaireGame` owns the whole deal: deck, tableau, foundations, waste, selection and win. It is called once by the app rather than by a screen, so leaving the table to remap a pad does not deal a fresh hand ([D17](../../docs/explanation/decisions.md)).

## The deal comes from a seed

`createDeck` shuffles with a seeded generator ([D1](../../docs/explanation/decisions.md)), and `resumeSeed` is read once when the hook is created. A shared link therefore keeps dealing the same game for the whole session, not only the first deal.

`deal.test.ts` pins the suit order, the rank order and the cards certain seeds produce. The end-to-end rules suite pins the same seeds, so a change to the shuffle fails in one fast test rather than a confusing browser failure.

## Selection

One card is in hand at a time, so selecting a foundation clears any tableau or waste selection, and picking up from one place clears the others.

Selecting a column takes every face-up card in it. Pressing the same column again narrows the run one card at a time, which is how the keyboard moves part of a run without a pointer.

## Moving

`canPlaceOnTableau` is the one rule every tableau move shares: an empty column takes only a King, otherwise the card must be one rank lower and the opposite colour.

A foundation accepts a card only if it is an Ace on an empty pile, or the next rank for that suit ([D2](../../docs/explanation/decisions.md)). Returning a card from a foundation is a real move ([D5](../../docs/explanation/decisions.md)).

`turnOverTop` copies the pile rather than mutating it, because the previous array still holds the same card objects and mutating one can leave a stale render.

## Events

Handlers are wrapped in `whenPlaying`, which ignores everything but `new-game` after a win. That is what stops the win screen being dismissed by accident, while `N` still dismisses it on purpose.

The emitter is created once and kept for the hook's life, so the keyboard listener subscribes once while `useGameEvents` looks handlers up fresh on each render.
