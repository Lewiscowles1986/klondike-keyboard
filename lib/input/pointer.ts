import type { GameEvent } from './game-events';

/** A click target described in game terms, so the rules stay ignorant of the DOM (D6). */
export type PointerTarget =
  | { kind: 'deck' }
  | { kind: 'waste'; isTopCard: boolean }
  | {
      kind: 'tableau';
      column: number;
      /** Index of the clicked card, or `null` for the empty space below the last card. */
      cardIndex: number | null;
      faceUp: boolean;
    }
  | { kind: 'foundation'; pile: number; isEmpty: boolean }
  /** Bare board background, i.e. a click that hit no pile. */
  | { kind: 'board' };

/** A click maps to one event, with no drag and drop; a double-click sends the clicked card (D3, D4). */
export function resolvePointerTarget(target: PointerTarget, doubleClick = false): GameEvent | null {
  if (doubleClick) {
    if (target.kind === 'waste') {
      return target.isTopCard ? { type: 'foundation', from: { kind: 'waste' } } : null;
    }
    if (target.kind === 'tableau') {
      if (target.cardIndex === null || !target.faceUp) return null;
      return {
        type: 'foundation',
        from: { kind: 'column', column: target.column, cardIndex: target.cardIndex },
      };
    }
  }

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
