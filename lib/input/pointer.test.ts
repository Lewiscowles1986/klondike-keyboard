import { resolvePointerTarget } from './pointer';

describe('resolvePointerTarget', () => {
  it('draws when the deck is clicked', () => {
    expect(resolvePointerTarget({ kind: 'deck' })).toEqual({ type: 'draw' });
  });

  it('picks up the top waste card but not the ones beneath it', () => {
    expect(resolvePointerTarget({ kind: 'waste', isTopCard: true })).toEqual({
      type: 'select-waste',
    });
    expect(resolvePointerTarget({ kind: 'waste', isTopCard: false })).toBeNull();
  });

  it('picks up a clicked face-up tableau card with the run below it', () => {
    expect(
      resolvePointerTarget({ kind: 'tableau', column: 2, cardIndex: 1, faceUp: true })
    ).toEqual({ type: 'select-card', column: 2, cardIndex: 1 });
  });

  it('targets the column when a face-down card is clicked', () => {
    expect(
      resolvePointerTarget({ kind: 'tableau', column: 2, cardIndex: 0, faceUp: false })
    ).toEqual({ type: 'select-column', column: 2 });
  });

  it('targets the column when the empty space below a column is clicked', () => {
    expect(
      resolvePointerTarget({ kind: 'tableau', column: 0, cardIndex: null, faceUp: false })
    ).toEqual({ type: 'select-column', column: 0 });
  });

  it('picks up a foundation pile from its top card only', () => {
    expect(resolvePointerTarget({ kind: 'foundation', pile: 1, isEmpty: false })).toEqual({
      type: 'select-foundation',
      pile: 1,
    });
    expect(resolvePointerTarget({ kind: 'foundation', pile: 1, isEmpty: true })).toBeNull();
  });

  it('deselects when the bare board is clicked', () => {
    expect(resolvePointerTarget({ kind: 'board' })).toEqual({ type: 'cancel' });
  });
});
