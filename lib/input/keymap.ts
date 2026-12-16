import type { GameEvent } from './game-events';

const COLUMN_KEYS = ['1', '2', '3', '4', '5', '6', '7'];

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

export function resolveKeyBinding(key: string): GameEvent | null {
  return KEY_BINDINGS.get(key.toLowerCase()) ?? null;
}
