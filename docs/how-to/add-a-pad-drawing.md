# Add a pad drawing

This adds artwork for a controller that has none. You need to know which button index each control reports, which the **Generic** drawing tells you.

## 1. Record the raw inputs

Connect the pad, open the **Generic** drawing, and press each control. Note the index: `button:0` is Button 0, and a stick direction is `axis:1:-`.

## 2. Write the definition

Add a file in `components/pads`. The definition's `id` must match the profile id in `lib/input/gamepad/bindings.ts`, so a pad and its drawing cannot drift apart ([D23](../explanation/decisions.md)).

```ts
export const MY_PAD: PadDefinition<MyControl> = {
  id: 'my-pad',
  title: 'My Pad',
  inputs: {
    'button:0': 'a',
    'axis:0:-': 'dpad-left',
  },
  notes: ['A acts. The d-pad arrives as two axes.'],
};
```

Each `inputs` entry maps a raw input to a control name, and the view draws that control once. Changing which button does what never means editing artwork.

## 3. Draw the controls

Write a view that uses the shared frame and places controls in the 240x140 space. The frame looks up each control's input, so a view never names a binding:

```tsx
export function MyPadView(props: PadViewProps) {
  return (
    <PadFrame {...props} definition={MY_PAD}>
      <PadBody rect={{ x: 24, y: 32, w: 192, h: 80, rx: 34 }} />
      <PadButton id="a" label="A" x={120} y={60} />
      <PadDpad x={60} y={60} gap={9} size={4} controls={{ left: 'dpad-left' }} />
    </PadFrame>
  );
}
```

## 4. Register it

Add the entry to `ENTRIES` in `components/pads/index.ts`. It then appears in the picker and is used whenever that profile id is recognised.

## 5. Declare what the drawing cannot show

If a shipped binding has no control on the pad, add it to `undrawn` with a reason. If a control is drawn but deliberately unbound, add it to `unboundByDefault`. A test fails when a bound input is neither drawn nor declared.

## 6. Regenerate the reference

```bash
npm run docs:generate
```

The [pad drawings reference](../reference/pad-drawings/README.md) is generated from the definitions, so it picks the new pad up automatically.
