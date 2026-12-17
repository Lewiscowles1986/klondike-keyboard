# Decisions: Game rules

The deal, foundations, and what counts as a move. Part of the [decision log](../decisions.md), where each decision has one number.

<a id="d1"></a>

## D1 The deal is a function of a seed

The deck is shuffled with a seeded linear congruential generator, so `?resumeSeed=<n>` deals the same hand every time. Randomness is not read from the clock.

<a id="d2"></a>

## D2 Foundation order is suit order

Foundations are addressed by their position in `SUITS` (♠ ♥ ♦ ♣), not by a layout the player chose. One order means `Shift + 1` to `Shift + 4`, the foundation keys, and the pile order agree without a table.

<a id="d3"></a>

## D3 A move names a source when a pointer makes it

A key press cannot say which card it means, so `foundation` carries an optional source: absent means "the current selection", present means "this exact card". Double-click uses the present form, which is why it works without selecting anything first.

<a id="d4"></a>

## D4 Only the clicked card is sent to a foundation

The pointer names one card, and nothing buried is playable. A double-click on a card in the middle of a run sends nothing rather than the run.

<a id="d5"></a>

## D5 Returning a card from a foundation is a real move

Selected top foundation cards can go back to a tableau column. It unblocks a game that a foundation card was holding up, so it is a rule, not a debugging affordance.
