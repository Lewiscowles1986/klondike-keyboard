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

/** The application: three screens over one game, held here so a screen change keeps it (D17, D18). */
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

  /** Names the pad's last input, which a pad player cannot see and a screen reader needs (D21). */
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

  // The listener is added and removed with the screen, so nothing filters afterwards (D18).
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

      {/* Scrolling is the fallback when the chrome plus a tableau exceeds a short screen. */}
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

      {/* Room for the fixed mobile bar, so it never covers a scrollable screen's end. */}
      <div className="h-16 sm:hidden" aria-hidden="true" />
    </div>
  );
}
