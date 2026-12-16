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
  // `from` is the card the action applies to. A key cannot name one, so it
  // omits it and the game uses the current selection; a pointer can, which is
  // what makes double-click-to-foundation unambiguous.
  | { type: 'foundation'; from?: FoundationSource }
  | { type: 'select-waste' }
  | { type: 'select-column'; column: number }
  // A pointer can name the exact card that was clicked, which a digit key
  // cannot. It selects that card and everything below it in the column.
  | { type: 'select-card'; column: number; cardIndex: number }
  | { type: 'select-foundation'; pile: number }
  | { type: 'cancel' }
  | { type: 'new-game' };

/** Where a foundation move should take its card from. */
export type FoundationSource =
  | { kind: 'waste' }
  | { kind: 'column'; column: number; cardIndex: number };

export type GameEventType = GameEvent['type'];

/** Handlers may implement any subset of the events; unhandled events are dropped. */
export type GameEventHandlers = {
  [K in GameEventType]?: (event: Extract<GameEvent, { type: K }>) => void;
};

export function dispatchGameEvent(handlers: GameEventHandlers, event: GameEvent): void {
  const handler = handlers[event.type] as ((event: GameEvent) => void) | undefined;
  handler?.(event);
}
