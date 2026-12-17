'use client';

import type { PadDefinition } from '@/lib/input/gamepad/layouts';
import { PadBody, PadButton, PadDpad, PadFrame, PadStick, type PadViewProps } from './pad-frame';

/**
 * Classic arcade controller: ten buttons and a stick.
 *
 * Buttons 0-9 are the action buttons; the stick reports on axes 0 and 1, which
 * is what `ARCADE_STICK_BINDINGS` uses. Any of the ten buttons can be bound, so
 * all ten are drawn.
 */
export type ArcadeControl =
  | 'stick-up'
  | 'stick-down'
  | 'stick-left'
  | 'stick-right'
  | 'button-1'
  | 'button-2'
  | 'button-3'
  | 'button-4'
  | 'button-5'
  | 'button-6'
  | 'button-7'
  | 'button-8'
  | 'coin'
  | 'start';

export const ARCADE: PadDefinition<ArcadeControl> = {
  id: 'arcade-stick',
  title: 'Arcade stick',
  inputs: {
    'axis:1:-': 'stick-up',
    'axis:1:+': 'stick-down',
    'axis:0:-': 'stick-left',
    'axis:0:+': 'stick-right',
    // Two rows of four action buttons, angled like a real panel. Button 0 is
    // the shipped Act, 1 draws and 2 deselects.
    'button:0': 'button-1',
    'button:1': 'button-2',
    'button:2': 'button-3',
    'button:3': 'button-4',
    'button:4': 'button-5',
    'button:5': 'button-6',
    'button:6': 'button-7',
    'button:7': 'button-8',
    'button:8': 'coin',
    'button:9': 'start',
  },
  notes: [
    'The stick reports on axes 0 and 1: left/right steps the cursor, up/down jumps sections.',
    'Ten buttons: two rows of four, plus Coin and Start. Button 1 acts, 2 draws, 3 deselects and Start deals a new game; the rest are free to bind.',
    'This pad reports its own USB ids, so it is recognised exactly and needs no picker.',
  ],
};

export function ArcadeView(props: PadViewProps) {
  return (
    <PadFrame {...props} definition={ARCADE}>
      <PadBody rect={{ x: 24, y: 18, w: 192, h: 106, rx: 14 }} />
      <PadStick x={70} y={74} height={16} ball={11} />

      <PadDpad
        x={70}
        y={74}
        gap={19}
        size={7}
        controls={{ up: 'stick-up', down: 'stick-down', left: 'stick-left', right: 'stick-right' }}
      />

      <PadButton id="button-1" label="1" x={122} y={84} />
      <PadButton id="button-2" label="2" x={144} y={84} />
      <PadButton id="button-3" label="3" x={166} y={84} />
      <PadButton id="button-4" label="4" x={188} y={84} />
      <PadButton id="button-5" label="5" x={122} y={58} />
      <PadButton id="button-6" label="6" x={144} y={58} />
      <PadButton id="button-7" label="7" x={166} y={58} />
      <PadButton id="button-8" label="8" x={188} y={58} />
      <PadButton id="coin" label="Coin" x={140} y={110} r={6} wide={1.6} />
      <PadButton id="start" label="Start" x={176} y={110} r={6} wide={1.6} />
    </PadFrame>
  );
}
