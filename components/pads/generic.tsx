'use client';

import type { PadDefinition } from '@/lib/input/gamepad/layouts';
import { PadBody, PadButton, PadDpad, PadFrame, type PadViewProps } from './pad-frame';

/**
 * The fallback, for a pad none of the four presets describes.
 *
 * No drawing ships for an unknown pad, so this shows the truth available
 * instead of a guess: a grid of the sixteen button indices a standard mapping
 * reports, plus both sticks. Anything the pad sends beyond that still appears
 * in the frame's "also reported" list, so a press is never lost.
 */
export type GenericControl =
  | `button-${number}`
  | 'left-stick-up'
  | 'left-stick-down'
  | 'left-stick-left'
  | 'left-stick-right'
  | 'right-stick-up'
  | 'right-stick-down'
  | 'right-stick-left'
  | 'right-stick-right';

const buttons: PadDefinition<GenericControl>['inputs'] = Object.fromEntries(
  Array.from({ length: 16 }, (_, index) => [`button:${index}`, `button-${index}` as GenericControl])
);

export const GENERIC: PadDefinition<GenericControl> = {
  id: 'generic',
  title: 'This controller',
  inputs: {
    ...buttons,
    'axis:1:-': 'left-stick-up',
    'axis:1:+': 'left-stick-down',
    'axis:0:-': 'left-stick-left',
    'axis:0:+': 'left-stick-right',
    'axis:3:-': 'right-stick-up',
    'axis:3:+': 'right-stick-down',
    'axis:2:-': 'right-stick-left',
    'axis:2:+': 'right-stick-right',
  },
  notes: [
    'No drawing is shipped for this pad, so the grid shows the button indices a standard mapping reports, and both sticks.',
    'Anything you press appears below, whether or not it is on the drawing.',
  ],
};

export function GenericView(props: PadViewProps) {
  return (
    <PadFrame {...props} definition={GENERIC}>
      <PadBody rect={{ x: 20, y: 16, w: 200, h: 108, rx: 22 }} />

      {Array.from({ length: 16 }, (_, index) => {
        const column = index % 8;
        const row = Math.floor(index / 8);
        return (
          <PadButton
            key={index}
            id={`button-${index}`}
            label={String(index)}
            x={40 + column * 23}
            y={40 + row * 26}
            r={8}
          />
        );
      })}

      <PadDpad
        x={68}
        y={106}
        gap={13}
        size={7}
        controls={{
          up: 'left-stick-up',
          down: 'left-stick-down',
          left: 'left-stick-left',
          right: 'left-stick-right',
        }}
      />
      <PadDpad
        x={140}
        y={106}
        gap={13}
        size={7}
        controls={{
          up: 'right-stick-up',
          down: 'right-stick-down',
          left: 'right-stick-left',
          right: 'right-stick-right',
        }}
      />
    </PadFrame>
  );
}
