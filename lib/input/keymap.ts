import type { GameEvent } from './game-events';

const COLUMN_KEYS = ['1', '2', '3', '4', '5', '6', '7'];
const FOUNDATION_KEYS = ['1', '2', '3', '4'];

/** The one key-to-event table; keys are lower-case and normalised before lookup. */
export const KEY_BINDINGS: ReadonlyMap<string, GameEvent> = new Map<string, GameEvent>([
  ['d', { type: 'draw' }],
  ['f', { type: 'foundation' }],
  ['w', { type: 'select-waste' }],
  ['escape', { type: 'cancel' }],
  ['n', { type: 'new-game' }],
  ...COLUMN_KEYS.map((key, column): [string, GameEvent] => [
    key,
    { type: 'select-column', column },
  ]),
]);

/** Shift plus a digit selects a foundation, numbered in `SUITS` order (D2); separate because the same digits unshifted select columns. */
export const FOUNDATION_KEY_BINDINGS: ReadonlyMap<string, GameEvent> = new Map(
  FOUNDATION_KEYS.map((key, pile): [string, GameEvent] => [
    key,
    { type: 'select-foundation', pile },
  ])
);

/** What a US keyboard reports for a shifted digit, for when `code` is missing (D2). */
const SHIFTED_DIGITS: ReadonlyMap<string, string> = new Map([
  ['!', '1'],
  ['@', '2'],
  ['#', '3'],
  ['$', '4'],
  ['%', '5'],
  ['^', '6'],
  ['&', '7'],
  ['*', '8'],
  ['(', '9'],
  [')', '0'],
]);

/** The digit a physical key carries, independent of layout: AZERTY needs Shift for `1` but still reports `Digit1`. */
function digitFromCode(code: string | undefined): string | null {
  const match = code?.match(/^Digit(\d)$/);
  return match ? match[1] : null;
}

export function resolveKeyBinding(
  key: string,
  shiftKey = false,
  code?: string
): GameEvent | null {
  const normalised = key.toLowerCase();

  if (shiftKey) {
    const digit = digitFromCode(code) ?? SHIFTED_DIGITS.get(normalised) ?? normalised;
    // Reserving every shifted digit keeps Shift+5-0 unbound rather than falling back to a column.
    if (/^\d$/.test(digit)) return FOUNDATION_KEY_BINDINGS.get(digit) ?? null;
    // A shifted letter still resolves as its unshifted key, which it did before foundations existed.
  }

  return KEY_BINDINGS.get(normalised) ?? null;
}
