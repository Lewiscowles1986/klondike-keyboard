'use client';

import type { PadDefinition } from '@/lib/input/gamepad/layouts';
import { PadBody, PadButton, PadDpad, PadFrame, type PadViewProps } from './pad-frame';

/**
 * Xbox Wireless Controller.
 *
 * A/B/X/Y, both sticks with their clicks (L3/R3), the d-pad, four shoulder
 * controls, View, Menu and Guide. Drawn with the asymmetric top band and grips
 * Microsoft uses, because a plain rounded rectangle reads as a generic pad
 * rather than as this one.
 *
 * The map below is the link to `XBOX_BINDINGS` in `bindings.ts`: its keys are
 * the bindings, its values are the controls drawn here. Change a key and the
 * matching control lights for it; nothing else in the drawing has to move.
 */
export type XboxControl =
  | 'left-trigger'
  | 'right-trigger'
  | 'left-bumper'
  | 'right-bumper'
  | 'guide'
  | 'view'
  | 'menu'
  | 'y'
  | 'x'
  | 'b'
  | 'a'
  | 'left-stick-up'
  | 'left-stick-down'
  | 'left-stick-left'
  | 'left-stick-right'
  | 'left-stick-click'
  | 'dpad-up'
  | 'dpad-down'
  | 'dpad-left'
  | 'dpad-right'
  | 'right-stick-up'
  | 'right-stick-down'
  | 'right-stick-left'
  | 'right-stick-right'
  | 'right-stick-click';

export const XBOX: PadDefinition<XboxControl> = {
  id: 'xbox-wireless',
  title: 'Xbox Wireless Controller',
  inputs: {
    // Triggers behind the shoulders, then the shoulders themselves. These are
    // buttons 6/7 and 4/5 - the section jumps and the pile steps.
    'button:6': 'left-trigger',
    'button:7': 'right-trigger',
    'button:4': 'left-bumper',
    'button:5': 'right-bumper',

    // Guide in the middle of the top band, View (button 8) and Menu (button 9)
    // either side of it. Menu is the shipped New Game binding.
    'button:16': 'guide',
    'button:8': 'view',
    'button:9': 'menu',

    // The right-hand diamond, in the pad's own offset arrangement: Y above,
    // X to its left, B to its right, A below.
    'button:3': 'y',
    'button:2': 'x',
    'button:1': 'b',
    'button:0': 'a',

    // Left stick: a direction cluster with its click (L3) in the middle.
    'axis:1:-': 'left-stick-up',
    'axis:1:+': 'left-stick-down',
    'axis:0:-': 'left-stick-left',
    'axis:0:+': 'left-stick-right',
    'button:10': 'left-stick-click',

    // D-pad: buttons 12-15 in the standard mapping.
    'button:12': 'dpad-up',
    'button:13': 'dpad-down',
    'button:14': 'dpad-left',
    'button:15': 'dpad-right',

    // Right stick with its click (R3).
    'axis:3:-': 'right-stick-up',
    'axis:3:+': 'right-stick-down',
    'axis:2:-': 'right-stick-left',
    'axis:2:+': 'right-stick-right',
    'button:11': 'right-stick-click',
  },
  /*
   * The sticks and d-pad are drawn because they exist and can be bound, but
   * the shipped layout steps with the shoulders, so they start free.
   */
  unboundByDefault: [
    { input: 'axis:0:-', reason: 'the left stick is drawn but unbound by default' },
    { input: 'axis:0:+', reason: 'the left stick is drawn but unbound by default' },
    { input: 'axis:1:-', reason: 'the left stick is drawn but unbound by default' },
    { input: 'axis:1:+', reason: 'the left stick is drawn but unbound by default' },
    { input: 'axis:2:-', reason: 'the right stick is drawn but unbound by default' },
    { input: 'axis:2:+', reason: 'the right stick is drawn but unbound by default' },
    { input: 'axis:3:-', reason: 'the right stick is drawn but unbound by default' },
    { input: 'axis:3:+', reason: 'the right stick is drawn but unbound by default' },
    { input: 'button:10', reason: 'the left stick click is drawn but unbound by default' },
    { input: 'button:11', reason: 'the right stick click is drawn but unbound by default' },
  ],
  notes: [
    'A acts, B deselects, X draws, LB/RB step piles and LT/RT jump sections. Menu deals a new game.',
    'The sticks report as axes; only the four directions shown can be bound. L3 and R3 are the stick clicks, buttons 10 and 11.',
  ],
};

export function XboxView(props: PadViewProps) {
  return (
    <PadFrame {...props} definition={XBOX}>
      {/*
        The shell: a wide top band carrying the shoulders, widening into two
        grips, with the shallow notch between them that an Xbox pad has. The
        band is drawn from y=20 so the face buttons and both sticks sit inside
        it rather than hanging over its edge, which is what made an earlier
        drawing read as a heap of keys.
      */}
      <PadBody
        path={
          'M 60 20 H 180 C 198 20 211 29 214 46 L 222 84 C 227 106 216 125 196 129 ' +
          'C 178 133 162 129 152 118 C 145 110 136 107 126 107 L 114 107 ' +
          'C 104 107 95 110 88 118 C 78 129 62 133 44 129 C 24 125 13 106 18 84 ' +
          'L 26 46 C 29 29 42 20 60 20 Z'
        }
      />

      {/* Triggers above the shell, bumpers on its top edge. */}
      <PadButton id="left-trigger" label="LT" x={62} y={11} r={7} wide={1.5} />
      <PadButton id="right-trigger" label="RT" x={178} y={11} r={7} wide={1.5} />
      <PadButton id="left-bumper" label="LB" x={66} y={26} r={7} wide={1.5} />
      <PadButton id="right-bumper" label="RB" x={174} y={26} r={7} wide={1.5} />

      {/* Guide centred on the band, View and Menu either side of it below. */}
      <PadButton id="guide" label="Guide" x={120} y={31} r={5} quiet />
      <PadButton id="view" label="View" x={100} y={49} r={4} wide={2} />
      <PadButton id="menu" label="Menu" x={140} y={49} r={4} wide={2} />

      {/* The face cluster: Y above, X left, B right, A below. */}
      <PadButton id="y" label="Y" x={176} y={44} />
      <PadButton id="x" label="X" x={159} y={59} />
      <PadButton id="b" label="B" x={193} y={59} />
      <PadButton id="a" label="A" x={176} y={74} />

      {/* Left stick: a well with the four directions around its nub. The
          arrows are drawn without keys, because a stick leans rather than
          clicks, and a key around each one hid the well it sits in. */}
      <StickWell x={62} y={60} radius={13} />
      <PadDpad
        x={62}
        y={60}
        gap={9}
        size={4.2}
        bare
        controls={{
          up: 'left-stick-up',
          down: 'left-stick-down',
          left: 'left-stick-left',
          right: 'left-stick-right',
        }}
      />
      <PadButton id="left-stick-click" label="L3" x={62} y={60} r={5} quiet />

      {/* D-pad: a cross below and inboard of the left stick, as on the pad. */}
      <PadDpad
        x={94}
        y={88}
        gap={8}
        size={6}
        controls={{ up: 'dpad-up', down: 'dpad-down', left: 'dpad-left', right: 'dpad-right' }}
      />

      {/* Right stick, below the face cluster. */}
      <StickWell x={156} y={92} radius={11} />
      <PadDpad
        x={156}
        y={92}
        gap={7.5}
        size={3.8}
        bare
        controls={{
          up: 'right-stick-up',
          down: 'right-stick-down',
          left: 'right-stick-left',
          right: 'right-stick-right',
        }}
      />
      <PadButton id="right-stick-click" label="R3" x={156} y={92} r={4.5} quiet />
    </PadFrame>
  );
}

/** The recessed circle a stick sits in, drawn under the stick's directions. */
function StickWell({ x, y, radius }: { x: number; y: number; radius: number }) {
  return (
    <g aria-hidden="true">
      <circle
        cx={x}
        cy={y}
        r={radius}
        fill="hsl(210 30% 9%)"
        stroke="hsl(200 20% 45% / 0.55)"
        strokeWidth="0.9"
      />
      <circle cx={x} cy={y} r={radius * 0.7} fill="none" stroke="hsl(200 20% 45% / 0.3)" strokeWidth="0.6" />
    </g>
  );
}
