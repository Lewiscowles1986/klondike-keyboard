/**
 * The keyboard reference shown on the settings screen.
 *
 * Kept as data rather than markup so the list is the same wherever it is
 * rendered - the settings screen today, and any future help overlay - and so a
 * test can assert that every bound key is documented.
 */
export type KeyReferenceRow = {
  keys: string;
  description: string;
};

export const KEY_REFERENCE: readonly KeyReferenceRow[] = [
  { keys: 'D', description: 'Draw card(s)' },
  {
    keys: 'F',
    description: 'Move the selected card to its foundation (from the waste or a column)',
  },
  { keys: 'W', description: 'Select the top waste card' },
  { keys: '1 – 7', description: 'Select a tableau column, or move the card in hand there' },
  {
    keys: 'Shift + 1 – 4',
    description: 'Select the top card of the ♠ ♥ ♦ ♣ foundation pile, then 1 – 7 to place it',
  },
  { keys: 'N', description: 'Start a new game' },
  { keys: 'Esc', description: 'Deselect' },
  {
    keys: 'Click',
    description: 'Pick up a card, drop one onto a column, draw from the deck, or deselect',
  },
  {
    keys: 'Double-click',
    description: 'Send the top waste card or a tableau card to its foundation',
  },
];

export const POINTER_REFERENCE: readonly KeyReferenceRow[] = [
  {
    keys: 'Tap a card',
    description: 'Pick it up together with everything beneath it, then tap a column to drop',
  },
  { keys: 'Tap the deck', description: 'Draw, or recycle the waste once the deck is empty' },
  { keys: 'Double-tap a card', description: 'Send it to its foundation' },
  { keys: 'Tap the felt', description: 'Deselect whatever is in hand' },
];
