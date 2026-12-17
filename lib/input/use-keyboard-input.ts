import { useEffect, type RefObject } from 'react';
import type { Emitter } from './emitter';
import type { GameEvent } from './game-events';
import { resolveKeyBinding } from './keymap';
import { createKeyPressGuard } from './key-press-guard';
import { shouldPreventDefault } from './browser-keys';

export type KeyboardInputOptions = {
  /**
   * When false the game stops listening and stops taking focus. Screens use
   * this so a key pressed on a menu or in a settings field is never also a
   * game action.
   */
  enabled?: boolean;
};

/**
 * Translates physical key presses into game events on `emitter`.
 *
 * - The board is focused on mount, so the page is playable without a click.
 * - Keys are ignored while the tab is hidden, and any key that was held as the
 *   tab lost focus is forgotten, so it cannot stay "stuck" afterwards.
 * - A key the game acts on has its browser default suppressed, which is what
 *   lets it be bound at all: without that, Space scrolls the page and a
 *   punctuation key opens the browser's own find bar. See `browser-keys.ts`
 *   for exactly which presses are claimed and which are left alone.
 */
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
      // Leave browser and OS shortcuts alone.
      if (event.ctrlKey || event.metaKey || event.altKey) return;

      const key = event.key.toLowerCase();
      const gameEvent = resolveKeyBinding(key, event.shiftKey, event.code);

      // Suppress the browser default before deciding whether to act: a held
      // key repeats, and each repeat would otherwise scroll the page.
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
      // Reclaim focus only if nothing meaningful has taken it, so a text field
      // or a button keeps focus when the user returns to the tab.
      const active = document.activeElement;
      if (!active || active === document.body) {
        boardRef.current?.focus({ preventScroll: true });
      }
    };

    document.addEventListener('visibilitychange', refocusWhenIdle);
    return () => document.removeEventListener('visibilitychange', refocusWhenIdle);
  }, [boardRef, enabled]);
}
