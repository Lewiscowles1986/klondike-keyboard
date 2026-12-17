const SUITS = ['♠', '♥', '♦', '♣'];
const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];

export type Card = {
  suit: string;
  rank: string;
  faceUp: boolean;
};

/** A shuffled deck, reproducible from its seed (D1). */
const createDeck = (seed: number): Card[] => {
  const deck = SUITS.flatMap(suit =>
    RANKS.map(rank => ({ suit, rank, faceUp: false }))
  );
  return shuffle(deck, seed);
};

/** A linear congruential generator, so a deal survives a reload (D1). */
const seededRandom = (seed: number): () => number => {
  let currentSeed = seed;
  return () => {
    currentSeed = (currentSeed * 16807) % 2147483647;
    return (currentSeed - 1) / 2147483646;
  };
};

/** Fisher-Yates, driven by `seededRandom`; changing it changes every seed's deal. */
const shuffle = (array: Card[], seed: number): Card[] => {
  const random = seededRandom(seed);
  for (let i = array.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [array[i], array[j]] = [array[j], array[i]];
  }
  return array;
};

export { SUITS, RANKS, seededRandom, createDeck }