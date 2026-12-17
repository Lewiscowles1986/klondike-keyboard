'use client';

import type { ComponentType } from 'react';
import type { PadDefinition } from '@/lib/input/gamepad/layouts';
import { XboxView, XBOX } from './xbox';
import { SnesView, SNES } from './snes';
import { GenesisView, GENESIS } from './genesis';
import { ArcadeView, ARCADE } from './arcade';
import { GenericView, GENERIC } from './generic';
import type { PadViewProps } from './pad-frame';

/** The drawings, picker order first, with the generic grid as the fallback (D23). */
export type PadEntry = { definition: PadDefinition; View: ComponentType<PadViewProps> };

const ENTRIES: readonly PadEntry[] = [
  { definition: XBOX as PadDefinition, View: XboxView },
  { definition: SNES as PadDefinition, View: SnesView },
  { definition: GENESIS as PadDefinition, View: GenesisView },
  { definition: ARCADE as PadDefinition, View: ArcadeView },
  { definition: GENERIC as PadDefinition, View: GenericView },
];

const GENERIC_ENTRY = ENTRIES[ENTRIES.length - 1];

/** Every drawing, including the fallback. */
export const PAD_DIAGRAMS: readonly PadEntry[] = ENTRIES;

/** The drawings a player can choose from, in picker order. */
export const OFFERED_DIAGRAMS: readonly PadEntry[] = ENTRIES;

/** The drawing for a profile id, or the generic grid for an unknown pad. */
export function diagramFor(padProfileId: string | null | undefined): PadEntry {
  return (
    ENTRIES.find((entry) => entry.definition.id === padProfileId) ?? GENERIC_ENTRY
  );
}

export { XBOX, SNES, GENESIS, ARCADE, GENERIC };
export { PadFrame, PadBody, PadButton, PadDpad, PadStick, padCoverage } from './pad-frame';
export type { PadViewProps } from './pad-frame';
