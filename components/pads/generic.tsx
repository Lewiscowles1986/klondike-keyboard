'use client';

import type { PadDefinition } from '@/lib/input/gamepad/layouts';
import { PadBody, PadButton, PadDpad, PadFrame, type PadViewProps } from './pad-frame';

/**
 * The fallback, for a pad none of the four presets describes.
 *
 * A pad with no drawing of its own shows this, and it is also a tab in the
 * picker: it shows the truth available for an unfamiliar pad instead of a
 * guess - a grid of the eighteen button indices a standard mapping reports, plus
 * both sticks. Anything the pad sends beyond that still appears in the frame's
 * "also reported" list, so a press is never lost.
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
  Array.from({ length: 18 }, (_, index) => [`button:${index}`, `button-${index}` as GenericControl])
);

export const GENERIC: PadDefinition<GenericControl> = {
  id: 'generic',
  title: 'This controller',
  // The picker's name for it. The title is a sentence about the pad; a tab has
  // to say what the drawing *is*, and a grid of raw indices is the generic one.
  shortTitle: 'Generic',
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
    'The grid shows the raw button indices a standard mapping reports, plus both sticks, so nothing a pad sends is invisible.',
    'Switch here when a named drawing does not light up the way you expect; anything you press still appears below.',
  ],
};

export function GenericView(props: PadViewProps) {
  return (
    <PadFrame {...props} definition={GENERIC}>
      <PadBody rect={{ x: 20, y: 16, w: 200, h: 108, rx: 22 }} />

      {Array.from({ length: 18 }, (_, index) => {
        const column = index % 9;
        const row = Math.floor(index / 9);
        return (
          <PadButton
            key={index}
            id={`button-${index}`}
            label={String(index+1)}
            x={45 + column * 19}
            y={40 + row * 20}
            r={8}
          />
        );
      })}

      <PadDpad
        x={68}
        y={98}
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
        x={170}
        y={98}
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
