import { useEffect, useRef } from 'react';
import type { Emitter } from './emitter';
import { dispatchGameEvent, type GameEvent, type GameEventHandlers } from './game-events';

/**
 * Delivers emitted events to the most recently rendered handlers, so the
 * subscription survives re-renders without being torn down on every state
 * change.
 */
export function useGameEvents(emitter: Emitter<GameEvent>, handlers: GameEventHandlers): void {
  const handlersRef = useRef(handlers);

  useEffect(() => {
    handlersRef.current = handlers;
  });

  useEffect(
    () => emitter.subscribe((event) => dispatchGameEvent(handlersRef.current, event)),
    [emitter]
  );
}
