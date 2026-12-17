# Use a gamepad

This plays the game with a controller instead of a keyboard. It assumes a pad is connected; if the browser has not noticed it, press a button on it first.

![The Controllers screen with an Xbox pad connected: the drawing lights the shipped layout](../assets/screenshots/controllers-xbox.png)

## The shipped layouts

Four pads are recognised out of the box and are playable the moment they connect:

| Pad | Act | Deselect | Draw | Cursor |
| --- | --- | --- | --- | --- |
| Xbox Wireless Controller | A | B | X | LB/RB step, LT/RT jump sections |
| Pi-Hut SNES controller | A | B | Y | d-pad |
| Genesis / Mega Drive controller | A | B | C | d-pad |
| Classic arcade controller | Button 1 | Button 2 | Button 3 | stick |

Any other pad starts unbound, because layouts differ between pads and between people. To set one up, follow [remap a controller](remap-a-controller.md).

## Walk the cursor

The cursor is one loop of twelve piles: the waste, the seven columns, then the four foundations. It is shown by a highlight, and the status line names the pile it is on.

- **Step** moves one pile. Stepping past the last column carries on into the foundations.
- **Jump** moves to the next section. Jumping backwards enters the previous section from its far end.

Holding a direction repeats, so you can travel without pressing repeatedly.

## Play with one button

**Act** commits to the focused pile, and what it does depends on what is in hand ([D10](../explanation/decisions.md)):

- Nothing in hand: pick up the pile - the waste's top card, the run in a column, or the top foundation card.
- A card in hand, on another column: move it there.
- A card in hand, on the pile it came from: send it to its foundation if that is legal, otherwise narrow the run.
- A card in hand, on any foundation: send it, since the destination is chosen by suit.

To send deliberately, step onto any foundation and press Act, or bind **Send selection to foundation** to a spare button.

## Where the rules live

The pad and keyboard commit through the same game events, so the pad cannot drift into its own rules. If a move works with a key, it works with the pad.
