# `lib/input`

Reference for this module is the [keyboard reference](../../docs/reference/keyboard.md). This explains how the layer is shaped and why.

## The shape

```text
DOM key/click  ->  keymap.ts / pointer.ts  ->  GameEvent  ->  emitter  ->  game handlers
```

`game-events.ts` defines the vocabulary. `keymap.ts` maps a key to an event, `pointer.ts` maps a click target to an event, and `use-keyboard-input.ts` listens and emits. The game reacts through handlers and never sees a DOM event ([D6](../../docs/explanation/decisions.md)).

## Claiming keys

`browser-keys.ts` decides when the game may take a key from the browser ([D7](../../docs/explanation/decisions.md)). It is separate from the listener so it can be unit tested without a browser.

The policy is narrow on purpose: a bound key is always claimed, scroll keys are claimed only while the play screen shows, and modified keys, form fields and focused activation controls are left alone. Claiming keys is also how a page becomes unusable, so every widening of this policy needs a reason.

## One press, one action

`key-press-guard.ts` drops auto-repeat and duplicate downs ([D8](../../docs/explanation/decisions.md)). There is no time-based throttle, because a throttle would drop honest fast presses.

A key held when the tab loses focus never receives its `keyup`, so the guard is reset on blur and visibility change. Without that, the key would stay "down" and swallow every later press.

## Files

| File | Owns |
| --- | --- |
| `game-events.ts` | The event vocabulary and a dispatcher |
| `emitter.ts` | A subscribe/emit pair with no React dependency |
| `keymap.ts` | Key to event, including Shift plus a digit for foundations |
| `browser-keys.ts` | When the game may suppress a browser default |
| `key-press-guard.ts` | Auto-repeat and stuck-key suppression |
| `pointer.ts` | Click target to event, including double-click |
| `use-keyboard-input.ts` | The DOM listener and focus handling |
| `key-reference.ts` | The rows the settings screen renders |
