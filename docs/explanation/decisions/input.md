# Decisions: Input

Keys, pointers, the controller cursor, and stored layouts. Part of the [decision log](../decisions.md), where each decision has one number.

<a id="d6"></a>

## D6 Input resolves to game events, never to game state

A key press or a click becomes a `GameEvent`; the game reacts through handlers and never inspects a `KeyboardEvent` or a DOM node. This is what lets the same rules run from a replay, a test, or a pad.

<a id="d7"></a>

## D7 The game claims a key before the browser does

`preventDefault` is called on keys the game binds and on the scroll keys while the play screen is showing. Without it, Space scrolls the page and `'` opens Firefox quick-find. Modified keys, form fields and focused activation controls are left alone so the page stays usable.

<a id="d8"></a>

## D8 One press is one action

Auto-repeat and duplicate key-downs are dropped; holding a key never fires twice. No time-based throttle is used, because a throttle would drop honest fast presses.

<a id="d9"></a>

## D9 A pad walks a cursor instead of naming keys

A controller has no digits, so it moves a cursor over the piles. The cursor is one flat ring - waste, seven columns, four foundations - and stepping crosses section boundaries. A pad with only two shoulder buttons can therefore reach every pile, and stepping and jumping visit the same piles, differing only in distance.

<a id="d10"></a>

## D10 Act is one button whose meaning is contextual

The single commit button picks up, moves, narrows or sends depending on what is in hand and where the cursor is. This replaced a nine-binding design: six bindings play the whole game, and the player learns "Act commits" rather than one verb per move.

<a id="d11"></a>

## D11 A held pad input repeats only when it moves the cursor

Holding a direction travels; holding Draw or Act fires once. Repeat is a property of the action, so a pad cannot empty the deck by resting a thumb.

<a id="d12"></a>

## D12 Bindings are stored per pad

Each pad has its own layout, keyed by the normalised pad id. A shared mapping meant a second controller inherited the first one's buttons.

<a id="d13"></a>

## D13 Shipped layouts are defaults, not policies

A saved mapping always wins, and even an empty saved mapping means "I bound nothing". A profile applies only when the player has never configured that pad.

<a id="d14"></a>

## D14 Hardware ids beat device names

Vendor and product ids are consulted first, because `USB Gamepad` is shared by unrelated devices. A name is used only when no ids are reported, and then the panel stays available to correct a wrong guess.

<a id="d15"></a>

## D15 One adapter id can stand for several controllers

The Pi-Hut adapter reports the same id for a SNES and a Genesis pad, so the panel asks which one is attached and remembers the answer per pad.

<a id="d16"></a>

## D16 Bindings saved before per-pad storage are discarded

The old global key recorded nothing about which controller produced it, so adopting it would hand one pad's buttons to another. Custom layouts can be rebuilt; a silently wrong layout cannot be spotted.
