/**
 * Game events sit between raw key presses and the game itself.
 *
 * A key press resolves to one of these events (see `keymap.ts`), the keyboard
 * driver emits it, and the game reacts through plain handler functions. Game
 * logic therefore never inspects a `KeyboardEvent`, so it can equally be
 * driven by a replay, a test, or a future non-keyboard input.
 */
export type GameEvent =
  | { type: 'draw' }
  | { type: 'foundation' }
  | { type: 'select-waste' }
  | { type: 'select-column'; column: number }
  | { type: 'select-foundation'; pile: number }
  | { type: 'cancel' }
  | { type: 'new-game' };

export type GameEventType = GameEvent['type'];

/** Handlers may implement any subset of the events; unhandled events are dropped. */
export type GameEventHandlers = {
  [K in GameEventType]?: (event: Extract<GameEvent, { type: K }>) => void;
};

export function dispatchGameEvent(handlers: GameEventHandlers, event: GameEvent): void {
  const handler = handlers[event.type] as ((event: GameEvent) => void) | undefined;
  handler?.(event);
}
