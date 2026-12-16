import type { GameEvent } from './game-events';

const COLUMN_KEYS = ['1', '2', '3', '4', '5', '6', '7'];
const FOUNDATION_KEYS = ['1', '2', '3', '4'];

/**
 * Single source of truth for which key produces which game event. Keys are
 * stored lower-case; `resolveKeyBinding` normalises before lookup.
 */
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

/**
 * Shift plus a digit selects a foundation pile, numbered in `SUITS` order
 * (♠ ♥ ♦ ♣) to match the pile that `F` uses for the same suit.
 *
 * Kept separate from `KEY_BINDINGS`, which is keyed by digit alone: the same
 * digits, unshifted, select tableau columns.
 */
export const FOUNDATION_KEY_BINDINGS: ReadonlyMap<string, GameEvent> = new Map(
  FOUNDATION_KEYS.map((key, pile): [string, GameEvent] => [
    key,
    { type: 'select-foundation', pile },
  ])
);

/**
 * What a US keyboard reports as `KeyboardEvent.key` for a shifted digit, so a
 * pile can be reached even when `KeyboardEvent.code` is missing (synthetic
 * events, and browsers or layouts that report the shifted character).
 */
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

/**
 * The digit a physical key carries, independent of layout: on AZERTY the same
 * key needs Shift to produce `1`, but `code` is still `Digit1`.
 */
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
    // Shift plus a digit is reserved for the foundation. There are only four
    // piles, so Shift+5-0 does nothing rather than silently falling back to
    // the same digit's tableau column.
    if (/^\d$/.test(digit)) return FOUNDATION_KEY_BINDINGS.get(digit) ?? null;
    // Fall through instead: Shift+letter combinations such as Shift+D were
    // never documented, but behaved like the unshifted key before foundation
    // selection existed, and still do.
  }

  return KEY_BINDINGS.get(normalised) ?? null;
}
