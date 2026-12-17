'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { ScreenNav } from '@/components/screen-nav';
import { PlayScreen } from '@/components/play-screen';
import { ControllersScreen } from '@/components/controllers-screen';
import { SettingsScreen } from '@/components/settings-screen';
import { useSolitaireGame } from '@/lib/game/use-solitaire-game';
import { useKeyboardInput } from '@/lib/input/use-keyboard-input';
import { useGamepadInput } from '@/lib/input/gamepad/use-gamepad-input';
import { describeInput } from '@/lib/input/gamepad/bindings';
import { useScreen } from '@/src/use-screen';

/**
 * The application: three screens over one game.
 *
 * The game and the pad live here rather than inside a screen, for one reason
 * each. The deal has to survive leaving the table to remap a pad - otherwise
 * tuning the controls would throw the game away - and the pad has to be
 * observed on the controllers screen while also playing on the board, which is
 * one hook with different options rather than two hooks racing for the same
 * device.
 *
 * Keys are the opposite: only the play screen claims them, because a menu is
 * full of things a `1` or an `N` should not do. `enabled` expresses that, and
 * it also stops the board grabbing focus from a settings field.
 */
export function App() {
  const [screen, navigate] = useScreen();
  const game = useSolitaireGame();
  const boardRef = useRef<HTMLDivElement>(null);

  const gamepad = useGamepadInput(game.emitter, {
    enabled: true,
    observe: screen !== 'play',
  });

  const [hint, setHint] = useState<string | null>(null);
  const hintTimer = useRef<number | null>(null);

  /**
   * Says what the pad just did. A pad player is looking at the table, not at
   * their hands, so naming the input is worth it - and announcing it through a
   * live region is also what makes the pad usable with a screen reader, which
   * a silent cursor is not.
   */
  const announce = useCallback((message: string) => {
    setHint(message);
    if (hintTimer.current !== null) window.clearTimeout(hintTimer.current);
    hintTimer.current = window.setTimeout(() => setHint(null), 2200);
  }, []);

  useEffect(
    () => () => {
      if (hintTimer.current !== null) window.clearTimeout(hintTimer.current);
    },
    []
  );

  const lastSpoken = useRef<string | null>(null);
  useEffect(() => {
    if (screen !== 'play' || !gamepad.lastInput) return;
    const key = `${gamepad.lastInput.input}:${gamepad.lastInput.at}`;
    if (lastSpoken.current === key) return;
    lastSpoken.current = key;
    announce(`Pad: ${describeInput(gamepad.lastInput.input)}`);
  }, [gamepad.lastInput, screen, announce]);

  // `enabled` is what keeps a menu's keys out of the game: the listener is
  // added and removed with the screen, so nothing has to filter afterwards.
  useKeyboardInput(game.emitter, boardRef, { enabled: screen === 'play' });

  return (
    <div
      className="mx-auto flex min-h-[100dvh] w-full max-w-5xl flex-col"
      data-testid="app"
      data-screen={screen}
    >
      <ScreenNav
        screen={screen}
        onNavigate={navigate}
        padHint={gamepad.listeningFor ? 'controllers' : null}
      />

      {/*
        `overflow-y-auto` matters on a short landscape screen: the chrome plus a
        two-card-tall tableau is taller than 390px, and a cut-off table would
        make the bottom row of cards unreachable. Scrolling is the honest
        fallback; the portrait layout still fits without it.
      */}
      <main className="landscape-tight flex min-h-0 flex-1 flex-col overflow-y-auto">
        {screen === 'play' && (
          <PlayScreen
            game={game}
            gamepad={gamepad}
            boardRef={boardRef}
            onNavigate={navigate}
            hint={hint}
          />
        )}
        {screen === 'controllers' && <ControllersScreen gamepad={gamepad} />}
        {screen === 'settings' && <SettingsScreen game={game} />}
      </main>

      {/*
        Room for the fixed mobile bar, so it never covers the end of a
        scrollable screen. Only the menu screens scroll; the board fits.
      */}
      <div className="h-16 sm:hidden" aria-hidden="true" />
    </div>
  );
}
