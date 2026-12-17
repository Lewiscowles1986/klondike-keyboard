'use client';

import type { GamepadBindings, GamepadInputKey } from '@/lib/input/gamepad/bindings';
import type { LearnedLayout } from '@/lib/input/gamepad/learned-layouts';
import { padCoverage, type PadEntry } from '@/components/pads';

/** Picks the drawing for a pad and passes it the state every drawing needs (D23). */
export type PadOverlayProps = {
  /** The pad whose drawing to show. */
  diagram: PadEntry;
  bindings: GamepadBindings;
  /** Inputs currently held, as reported by the pad. */
  held: readonly GamepadInputKey[];
  /** Every input the pad has reported, so unseen ones can still be shown. */
  seenInputs?: readonly GamepadInputKey[];
  /** The last input seen, so a quick press still shows after release. */
  lastInput: GamepadInputKey | null;
  /** Draws the action next to each control instead of only on hover. */
  showLabels?: boolean;
  /** Corrections the player has taught this pad, keyed by control name. */
  learned?: LearnedLayout;
  /** The control waiting to be taught, if any. */
  learningControl?: string | null;
  /** Called when a drawn control is chosen for teaching. */
  onControlClick?: (controlId: string) => void;
  className?: string;
};

export function PadOverlay({
  diagram,
  bindings,
  held,
  seenInputs = [],
  lastInput,
  showLabels = false,
  learned,
  learningControl = null,
  onControlClick,
  className,
}: PadOverlayProps) {
  const { View } = diagram;

  return (
    <View
      bindings={bindings}
      held={held}
      seenInputs={seenInputs}
      lastInput={lastInput}
      showLabels={showLabels}
      learned={learned}
      learningControl={learningControl}
      onControlClick={onControlClick}
      className={className}
    />
  );
}

export { padCoverage };
