'use client';

import type { GamepadBindings, GamepadInputKey } from '@/lib/input/gamepad/bindings';
import type { LearnedLayout } from '@/lib/input/gamepad/learned-layouts';
import { padCoverage, type PadEntry } from '@/components/pads';

/**
 * The pad drawing: one component per pad, selected by id.
 *
 * Nothing here is generated from a coordinate table. Each pad's view is its own
 * JSX in `components/pads`, because a drawing is layout and layout that is
 * computed from data ends up subtly wrong - a stick in the wrong place, an
 * arrow that cannot light. What this component does is pick the view for the
 * pad and pass it the state a drawing needs: what is held, what is bound, and
 * what was taught.
 *
 * The link back to `bindings.ts` is each definition's `inputs` map, whose keys
 * are bindings and whose values are control names. Remapping a button is
 * therefore a change to that map, not to a drawing.
 */
export type PadOverlayProps = {
  /** The pad whose drawing to show. */
  diagram: PadEntry;
  bindings: GamepadBindings;
  /** Inputs currently held, as reported by the pad. */
  held: readonly GamepadInputKey[];
  /** Every input the pad has reported, so unseen ones can still be shown. */
  seenInputs?: readonly GamepadInputKey[];
  /** The last input seen, so a quick press still shows after it is released. */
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
