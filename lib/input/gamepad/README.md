# `lib/input/gamepad`

Reference for the actions, profiles and storage keys is the [gamepad reference](../../../docs/reference/gamepad.md), and the cursor's behaviour is explained in [the input model](../../../docs/explanation/input-model.md).

## The shape

```text
navigator.getGamepads()  ->  gamepad-tracker.ts  ->  signals  ->  use-gamepad-input.ts
                                                                       |
                                                                  GameEvent
```

The tracker is a plain function of snapshots, so it is testable without a browser or hardware. The hook owns the poll loop, storage and React state.

## Why polling

The browser fires events for connecting and disconnecting a pad, but none for its buttons, so presses must be sampled. Sampling runs while the page is visible; `requestAnimationFrame` is already paused for a hidden tab, and the tracker treats the frames in between as "everything released", so no button is left stuck.

## Bindings

Bindings are per pad ([D12](../../../docs/explanation/decisions.md)) and a shipped profile is only a default ([D13](../../../docs/explanation/decisions.md)). The rules that decide which pad a profile applies to are hardware ids first, device names second ([D14](../../../docs/explanation/decisions.md)), with a remembered choice when one adapter id stands for several controllers ([D15](../../../docs/explanation/decisions.md)).

Stored values are parsed defensively: anything unrecognised is dropped rather than trusted, so a stale or hand-edited value cannot crash the game. Layouts saved before per-pad storage are discarded ([D16](../../../docs/explanation/decisions.md)).

## Cursor and actions

The cursor is one flat ring ([D9](../../../docs/explanation/decisions.md)), `activate` is contextual ([D10](../../../docs/explanation/decisions.md)), and repeat belongs to cursor movement only ([D11](../../../docs/explanation/decisions.md)).

`resolveBindings` is called with the pads reported in the current frame, not with rendered state. A pad is invisible to the page until it is first used, so resolving from state would swallow the very first press.

## Learned drawings

`learned-layouts.ts` stores which input lights which drawn control, per pad and per drawing ([D24](../../../docs/explanation/decisions.md)). It is deliberately separate from bindings: conflating "the light is wrong" with "the button acts wrongly" would make a mis-drawn pad impossible to diagnose.

## Observation mode

The tracker takes an `observe` option, read per frame. It reports presses without acting on bindings, which is what lets the controllers screen test a pad without moving a card ([D19](../../../docs/explanation/decisions.md)).

Options are read per frame rather than captured when the loop starts, so changing screens does not rebuild the tracker and forget which pads it had already published.
