import { useEffect, type RefObject } from 'react';
import type { Emitter } from './emitter';
import type { GameEvent } from './game-events';
import { resolveKeyBinding } from './keymap';
import { createKeyPressGuard } from './key-press-guard';
import { shouldPreventDefault } from './browser-keys';

export type KeyboardInputOptions = {
  /** When false the listener and focus handling are off, so a menu's keys never play the game (D18). */
  enabled?: boolean;
};

/** Turns key presses into game events, and keeps focus on the board while playing (D6, D7, D18). */
export function useKeyboardInput(
  emitter: Emitter<GameEvent>,
  boardRef: RefObject<HTMLElement | null>,
  options: KeyboardInputOptions = {}
): void {
  const { enabled = true } = options;

  useEffect(() => {
    if (!enabled) return;

    const guard = createKeyPressGuard();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (document.visibilityState === 'hidden') return;
      if (event.ctrlKey || event.metaKey || event.altKey) return;

      const key = event.key.toLowerCase();
      const gameEvent = resolveKeyBinding(key, event.shiftKey, event.code);

      // Before the repeat check, so a held key cannot scroll once per auto-repeat.
      if (
        shouldPreventDefault(event, {
          hasBinding: gameEvent !== null,
          gameOwnsKeys: true,
          target: event.target,
        })
      ) {
        event.preventDefault();
      }

      if (!gameEvent) return;
      if (!guard.shouldHandle(key, event.repeat)) return;

      emitter.emit(gameEvent);
    };

    const handleKeyUp = (event: KeyboardEvent) => guard.release(event.key.toLowerCase());
    const forgetHeldKeys = () => guard.reset();

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', forgetHeldKeys);
    document.addEventListener('visibilitychange', forgetHeldKeys);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', forgetHeldKeys);
      document.removeEventListener('visibilitychange', forgetHeldKeys);
    };
  }, [emitter, enabled]);

  useEffect(() => {
    if (!enabled) return;
    boardRef.current?.focus({ preventScroll: true });
  }, [boardRef, enabled]);

  useEffect(() => {
    if (!enabled) return;

    const refocusWhenIdle = () => {
      if (document.visibilityState === 'hidden') return;
      // Only when nothing meaningful has focus, so a text field or button keeps it.
      const active = document.activeElement;
      if (!active || active === document.body) {
        boardRef.current?.focus({ preventScroll: true });
      }
    };

    document.addEventListener('visibilitychange', refocusWhenIdle);
    return () => document.removeEventListener('visibilitychange', refocusWhenIdle);
  }, [boardRef, enabled]);
}
