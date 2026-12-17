/** The vocabulary between a raw input and the game (D6). */
export type GameEvent =
  | { type: 'draw' }
  | { type: 'foundation'; from?: FoundationSource }
  | { type: 'select-waste' }
  | { type: 'select-column'; column: number }
  | { type: 'select-card'; column: number; cardIndex: number }
  | { type: 'select-foundation'; pile: number }
  | { type: 'activate'; target: PileTarget }
  | { type: 'cancel' }
  | { type: 'new-game' };

/** A pile as a controller cursor names it (D9). */
export type PileTarget =
  | { kind: 'waste' }
  | { kind: 'tableau'; column: number }
  | { kind: 'foundation'; pile: number };

/** Where a foundation move takes its card from; absent means the selection (D3). */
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
