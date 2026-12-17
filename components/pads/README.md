# `components/pads`

The pad drawings. To add one, follow [add a pad drawing](../../docs/how-to/add-a-pad-drawing.md); this explains how the pieces fit.

## A drawing is layout, not data

Each pad owns its own view in plain JSX, positioned in one 240x140 coordinate space ([D23](../../docs/explanation/decisions.md)). Generating drawings from a coordinate table was tried and abandoned: an Xbox pad and an arcade stick do not share a shape, and a generated drawing ends up subtly wrong, with a stick in the wrong place or an arrow that cannot light.

## The contract is the input map

`lib/input/gamepad/layouts.ts` defines `PadDefinition`. Its `inputs` map is the whole link to the bindings: keys are raw inputs (`button:0`, `axis:1:-`) and values are the control names a view draws. Remapping a button changes that map, never the artwork.

`pad-frame.tsx` inverts the map once per render, so a control asks "what lights me?" rather than the frame walking every binding.

## What the frame handles once

Every view gets the same behaviour from the frame: the press light, the bound-action label, click-to-teach, the taught-input override, the list of inputs the drawing does not know about, and the declared but undrawn bindings. A view only places controls.

## Declared gaps

A drawing can only show what it knows. Two declarations keep a gap honest:

- `undrawn` names a shipped binding the pad has no control for, with a reason.
- `unboundByDefault` names a drawn control the shipped layout leaves free, so "not bound on purpose" is distinct from "drawn but not a real input".

A test fails when a bound input is neither drawn nor declared, so a layout change cannot silently leave a button invisible.

## Teaching

A wrong drawing looks like a broken game, and adapters number their buttons differently ([D24](../../docs/explanation/decisions.md)). Clicking a control and pressing a button stores that mapping in `lib/input/gamepad/learned-layouts.ts`. It affects only what lights.

## Accessibility

The drawing is an `<svg>` with a `<title>`, and each control exposes its name and bound action through `aria-label`. Controls are focusable and respond to Enter and Space when they can be taught, so the drawing is usable without a pointer.
