import { useEffect, type RefObject } from 'react';
import type { Emitter } from './emitter';
import type { GameEvent } from './game-events';
import { resolveKeyBinding } from './keymap';
import { createKeyPressGuard } from './key-press-guard';

const EDITABLE_TAGS = new Set(['INPUT', 'TEXTAREA', 'SELECT']);

function isEditable(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || EDITABLE_TAGS.has(target.tagName);
}

/**
 * Translates physical key presses into game events on `emitter`.
 *
 * - The board is focused on mount, so the page is playable without a click.
 * - Keys are ignored while the tab is hidden, and any key that was held as the
 *   tab lost focus is forgotten, so it cannot stay "stuck" afterwards.
 */
export function useKeyboardInput(
  emitter: Emitter<GameEvent>,
  boardRef: RefObject<HTMLElement | null>
): void {
  useEffect(() => {
    const guard = createKeyPressGuard();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (document.visibilityState === 'hidden') return;
      // Leave browser and OS shortcuts alone.
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (isEditable(event.target)) return;

      const key = event.key.toLowerCase();
      const gameEvent = resolveKeyBinding(key, event.shiftKey, event.code);
      if (!gameEvent) return;
      if (!guard.shouldHandle(key, event.repeat)) return;

      event.preventDefault();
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
  }, [emitter]);

  useEffect(() => {
    boardRef.current?.focus({ preventScroll: true });
  }, [boardRef]);

  useEffect(() => {
    const refocusWhenIdle = () => {
      if (document.visibilityState === 'hidden') return;
      // Reclaim focus only if nothing meaningful has taken it, so a future
      // text field keeps its caret when the user returns to the tab.
      const active = document.activeElement;
      if (!active || active === document.body) {
        boardRef.current?.focus({ preventScroll: true });
      }
    };

    document.addEventListener('visibilitychange', refocusWhenIdle);
    return () => document.removeEventListener('visibilitychange', refocusWhenIdle);
  }, [boardRef]);
}
