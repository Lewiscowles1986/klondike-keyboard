import { useEffect, useRef } from 'react';
import type { Emitter } from './emitter';
import { dispatchGameEvent, type GameEvent, type GameEventHandlers } from './game-events';

/** Subscribes once while always dispatching to the handlers from the latest render. */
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
