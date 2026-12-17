'use client';

import type { PadDefinition } from '@/lib/input/gamepad/layouts';
import { PadBody, PadButton, PadDpad, PadFrame, type PadViewProps } from './pad-frame';

/** The Pi-Hut SNES pad drawing; its d-pad arrives as axes, not buttons (D23). */
export type SnesControl =
  | 'dpad-up'
  | 'dpad-down'
  | 'dpad-left'
  | 'dpad-right'
  | 'x'
  | 'y'
  | 'a'
  | 'b'
  | 'select'
  | 'start'
  | 'left-trigger'
  | 'right-trigger'
  ;

export const SNES: PadDefinition<SnesControl> = {
  id: 'snes-usb',
  title: 'Pi-Hut SNES controller',
  inputs: {
    'axis:1:-': 'dpad-up',
    'axis:1:+': 'dpad-down',
    'axis:0:-': 'dpad-left',
    'axis:0:+': 'dpad-right',
    // Verified by pressing each button: this adapter sends 0 for X, 1 for A, 2 for B and 3 for Y.
    'button:0': 'x',
    'button:3': 'y',
    'button:1': 'a',
    'button:2': 'b',
    'button:8': 'select',
    'button:9': 'start',
    'button:4': 'left-trigger',
    'button:5': 'right-trigger',
  },
  notes: [
    'The d-pad arrives as two axes on this adapter: left/right steps the cursor, up/down jumps sections.',
    'The face buttons report X as 0, A as 1, B as 2 and Y as 3.',
    'As the shipped layout stands: B acts, A deselects, Y draws and Select deals a new game. That is the reverse of the SNES convention, where A is the action button - so if A is what you reach for, swap the button:1 and button:2 entries in the mapping below.',
    'The cursor is one ring, so stepping alone reaches the waste and the foundations.',
  ],
};

export function SnesView(props: PadViewProps) {
  return (
    <PadFrame {...props} definition={SNES}>
      <PadBody rect={{ x: 24, y: 32, w: 192, h: 80, rx: 34 }} />

      {/* On the adapter's axes: axis 0 is left/right, axis 1 is up/down. */}
      <PadDpad
        x={72}
        y={68}
        gap={18}
        size={9}
        controls={{ up: 'dpad-up', down: 'dpad-down', left: 'dpad-left', right: 'dpad-right' }}
      />

      {/* The SNES diamond: X above, Y left, A right, B below. */}
      <PadButton id="left-trigger" label="LT" x={52} y={30} r={8} wide={1.5} />
      <PadButton id="right-trigger" label="RT" x={188} y={30} r={8} wide={1.5} />
      <PadButton id="x" label="X" x={168} y={48} />
      <PadButton id="y" label="Y" x={150} y={68} />
      <PadButton id="a" label="A" x={188} y={68} />
      <PadButton id="b" label="B" x={168} y={88} />
      <PadButton id="select" label="Select" x={100} y={98} r={7} wide={2} />
      <PadButton id="start" label="Start" x={140} y={98} r={7} wide={2} />
    </PadFrame>
  );
}
