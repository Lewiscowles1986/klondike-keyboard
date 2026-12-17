# The input model

How a key, a tap or a pad button becomes a move. If you only want the key list, read the [keyboard reference](../reference/keyboard.md); this document explains why the path is shaped this way.

## Keys resolve to events

`lib/input/keymap.ts` maps a key to a game event, and `lib/input/use-keyboard-input.ts` emits it. Game rules never see a `KeyboardEvent` ([D6](decisions.md)), so the same rules can be driven by a pointer, a pad, a test or a replay.

Shift plus a digit is reserved for foundations ([D2](decisions.md)). The physical `code` is preferred over the shifted character, so the key works on a layout like AZERTY, where the digit needs Shift.

## The game claims its keys

A page that listens for single letters is competing with the browser. The game calls `preventDefault` on keys it binds and on the scroll keys while the play screen is showing, and leaves modified keys, form fields and focused activation controls alone ([D7](decisions.md)). The policy is in `lib/input/browser-keys.ts`.

Suppression happens before the repeat check, so a held key cannot scroll the page once per auto-repeat. One press is one action, with no time-based throttle ([D8](decisions.md)).

## Pointer and touch

A click is a discrete action, so there is no drag and drop. A double-click sends the clicked card to its foundation, which is the pointer's answer to `F`, and only when that card is the pile's top card ([D4](decisions.md)).

A pointer can name an exact card where a key cannot, which is why `foundation` carries an optional source ([D3](decisions.md)).

![A column selected: the run is picked up as one, ready to drop](../assets/screenshots/selection.png)

## A pad walks a cursor

A controller has no digit keys, so it moves a cursor over one flat ring: the waste, the seven columns, then the four foundations. Stepping crosses section boundaries, so a pad with only two shoulder buttons can reach every pile ([D9](decisions.md)).

The two cursor verbs differ only in distance: *step* moves one pile, *jump* the next section boundary.

**Act** is one button whose meaning comes from what is in hand and where the cursor is ([D10](decisions.md)). What it does in each case is a playing question, answered in [use a gamepad](../how-to/use-a-gamepad.md).

A held input repeats only when it moves the cursor. Holding Draw or Act fires once, so a resting thumb cannot empty the deck ([D11](decisions.md)).

## Bindings and profiles

Bindings are stored per pad ([D12](decisions.md)). A shipped layout is a default, applied only when the player has never configured that pad; a saved mapping, even an empty one, always wins ([D13](decisions.md)).

Pads are matched on hardware ids first and device names second, because a generic name is shared by unrelated devices ([D14](decisions.md)). When one adapter id stands for several controllers, the panel asks which one is attached ([D15](decisions.md)).

The [gamepad reference](../reference/gamepad.md) lists the actions, profiles and storage keys.

## Drawing teaches itself

A pad drawing is a hypothesis. Clicking a drawn control and pressing the button teaches which input lights it, stored per pad and per drawing, and it never changes what a button does ([D24](decisions.md)).
