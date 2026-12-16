import type { GameEvent } from './game-events';

/**
 * A click target described in game terms. Resolving clicks into `GameEvent`s
 * keeps the rules ignorant of the DOM, exactly as the keyboard mapping does.
 */
export type PointerTarget =
  | { kind: 'deck' }
  | { kind: 'waste'; isTopCard: boolean }
  | {
      kind: 'tableau';
      column: number;
      /**
       * Index of the clicked card in the column, or `null` for the empty
       * space below the last card (which is how an empty column is clicked).
       */
      cardIndex: number | null;
      faceUp: boolean;
    }
  | { kind: 'foundation'; pile: number; isEmpty: boolean }
  /** Bare board background, i.e. a click that hit no pile. */
  | { kind: 'board' };

/**
 * Clicking is a discrete action, so it maps onto a single game event with no
 * drag-and-drop semantics:
 *
 * - the deck draws;
 * - the top waste card is picked up (deeper cards are not playable);
 * - a face-up tableau card is picked up together with everything beneath it,
 *   while a face-down card or the empty space in a column targets the column,
 *   which is how a card in hand is dropped there;
 * - a foundation pile is picked up from its top card;
 * - the bare background deselects.
 */
export function resolvePointerTarget(target: PointerTarget): GameEvent | null {
  switch (target.kind) {
    case 'deck':
      return { type: 'draw' };

    case 'waste':
      return target.isTopCard ? { type: 'select-waste' } : null;

    case 'tableau':
      if (target.cardIndex !== null && target.faceUp) {
        return { type: 'select-card', column: target.column, cardIndex: target.cardIndex };
      }
      return { type: 'select-column', column: target.column };

    case 'foundation':
      return target.isEmpty ? null : { type: 'select-foundation', pile: target.pile };

    case 'board':
      return { type: 'cancel' };

    default:
      return null;
  }
}
