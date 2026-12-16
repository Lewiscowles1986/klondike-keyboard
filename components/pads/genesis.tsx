'use client';

import type { PadDefinition } from '@/lib/input/gamepad/layouts';
import { PadBody, PadButton, PadDpad, PadFrame, type PadViewProps } from './pad-frame';

/**
 * Genesis / Mega Drive six-button pad on the same adapter.
 *
 * The d-pad is axes 0 and 1, left/right and up/down respectively. Six face
 * buttons: X Y Z on the top row and A B C below, as printed. The shipped layout
 * acts on A (button 2), draws on B (button 1), deselects on C (button 5) and
 * deals on Start (button 9), leaving X, Y and Z free to bind.
 */
export type GenesisControl =
  | 'dpad-up'
  | 'dpad-down'
  | 'dpad-left'
  | 'dpad-right'
  | 'x'
  | 'y'
  | 'z'
  | 'a'
  | 'b'
  | 'c'
  | 'start';

export const GENESIS: PadDefinition<GenesisControl> = {
  id: 'genesis-usb',
  title: 'Genesis (Mega Drive) six-button pad',
  // The shipped layout binds Mode on button 9, which the six-button pad does
  // not have. Rather than draw a key that is not there, the binding is declared
  // as inert on this hardware.
  undrawn: [
  ],
  inputs: {
    'axis:1:-': 'dpad-up',
    'axis:1:+': 'dpad-down',
    'axis:0:-': 'dpad-left',
    'axis:0:+': 'dpad-right',
    'button:3': 'x',
    'button:0': 'y',
    'button:4': 'z',
    'button:2': 'a',
    'button:1': 'b',
    'button:5': 'c',
    'button:9': 'start',
  },
  notes: [
    'Six face buttons: X Y Z on the top row and A B C below, as printed on the pad.',
    'The d-pad arrives as two axes: left/right steps the cursor, up/down jumps sections.',
    'B draws, A deselects and Start deals a new game. X, Y, Z and C are free to bind.',
    'This adapter reports the same device id as its SNES sibling, so pick the controller above.',
  ],
};

export function GenesisView(props: PadViewProps) {
  return (
    <PadFrame {...props} definition={GENESIS}>
      <PadBody rect={{ x: 24, y: 34, w: 192, h: 78, rx: 34 }} />

      <PadDpad
        x={68}
        y={76}
        gap={18}
        size={9}
        controls={{ up: 'dpad-up', down: 'dpad-down', left: 'dpad-left', right: 'dpad-right' }}
      />

      {/* The 3x2 face cluster, as printed on the pad. */}
      <PadButton id="x" label="X" x={140} y={62} />
      <PadButton id="y" label="Y" x={162} y={62} />
      <PadButton id="z" label="Z" x={184} y={62} />
      <PadButton id="a" label="A" x={140} y={88} />
      <PadButton id="b" label="B" x={162} y={88} />
      <PadButton id="c" label="C" x={184} y={88} />
      <PadButton id="start" label="Start" x={110} y={98} r={7} />
    </PadFrame>
  );
}
