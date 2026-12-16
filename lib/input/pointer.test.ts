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

  it('sends the top waste card to its foundation on a double-click', () => {
    expect(resolvePointerTarget({ kind: 'waste', isTopCard: true }, true)).toEqual({
      type: 'foundation',
      from: { kind: 'waste' },
    });
    expect(resolvePointerTarget({ kind: 'waste', isTopCard: false }, true)).toBeNull();
  });

  it('sends the double-clicked tableau card, naming it rather than the selection', () => {
    expect(
      resolvePointerTarget({ kind: 'tableau', column: 4, cardIndex: 2, faceUp: true }, true)
    ).toEqual({ type: 'foundation', from: { kind: 'column', column: 4, cardIndex: 2 } });
  });

  it('does nothing on a double-click that names no playable card', () => {
    expect(
      resolvePointerTarget({ kind: 'tableau', column: 4, cardIndex: 1, faceUp: false }, true)
    ).toBeNull();
    expect(
      resolvePointerTarget({ kind: 'tableau', column: 4, cardIndex: null, faceUp: false }, true)
    ).toBeNull();
  });

  it('leaves other double-clicks to their single-click behaviour', () => {
    // A double-click on the deck is two draws, which is what a player
    // double-clicking "draw" would expect; it must not become a foundation move.
    expect(resolvePointerTarget({ kind: 'deck' }, true)).toEqual({ type: 'draw' });
    expect(resolvePointerTarget({ kind: 'board' }, true)).toEqual({ type: 'cancel' });
    expect(resolvePointerTarget({ kind: 'foundation', pile: 0, isEmpty: false }, true)).toEqual({
      type: 'select-foundation',
      pile: 0,
    });
  });
});
