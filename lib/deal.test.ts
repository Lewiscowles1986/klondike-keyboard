import { createDeck, SUITS, RANKS } from './cards';

/**
 * Golden-deal guard.
 *
 * The e2e rules suite pins specific deals via `?resumeSeed=` (seeds 1, 17, 18) and
 * asserts exact cards. Those expectations depend on `SUITS x RANKS` ordering and on
 * the LCG + Fisher-Yates implementation below. Without this test, a change to the
 * shuffle surfaces as a confusing Playwright failure ("expected A♣, received 7♥")
 * that looks like a rules bug. This makes the coupling fail here instead.
 */

const deal = (seed: number) => createDeck(seed);

const topCard = (seed: number, column: number) => {
  const deck = deal(seed);
  let offset = 0;
  for (let i = 0; i < column; i++) offset += i + 1;
  const card = deck[offset + column];
  return `${card.rank}${card.suit}`;
};

describe('deal order is stable', () => {
  test('SUITS and RANKS order is unchanged', () => {
    expect(SUITS).toEqual(['♠', '♥', '♦', '♣']);
    expect(RANKS).toEqual(['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K']);
  });

  test('seed 18 tops column 1 with A♣', () => {
    expect(topCard(18, 0)).toBe('A♣');
  });

  test('seed 1 tops columns 1 and 2 with 9♠ and 2♦', () => {
    expect(topCard(1, 0)).toBe('9♠');
    expect(topCard(1, 1)).toBe('2♦');
  });

  test('seed 17 tops columns 1 and 2 with 6♦ and 7♠', () => {
    expect(topCard(17, 0)).toBe('6♦');
    expect(topCard(17, 1)).toBe('7♠');
  });

  test('a full deck is always 52 unique cards', () => {
    const deck = deal(123);
    const seen = new Set(deck.map((c) => `${c.rank}${c.suit}`));
    expect(deck).toHaveLength(52);
    expect(seen.size).toBe(52);
  });
});
