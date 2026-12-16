'use client';

import { GamepadControls } from '@/components/gamepad-controls';
import { Panel } from '@/components/panel';
import type { GamepadInputState } from '@/lib/input/gamepad/use-gamepad-input';

/**
 * The controllers screen.
 *
 * Its whole reason for existing is that a pad cannot be tested from a table
 * squeezed under the board: you need somewhere to press every button and see
 * what the browser makes of it, while the game itself is not on screen. The
 * pad hook runs in observe mode here, so a bound button cannot play a card
 * behind the panel.
 */
export function ControllersScreen({ gamepad }: { gamepad: GamepadInputState }) {
  return (
    <div className="mx-auto w-full max-w-2xl space-y-3 px-2 pb-4 sm:px-4">
      <header className="pt-2 sm:pt-0">
        <h1
          className="text-gold text-xl font-black tracking-widest uppercase"
          style={{ textShadow: '0 0 18px hsl(var(--neon-gold) / 0.45)' }}
        >
          Controllers
        </h1>
        <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
          Plug in a pad and press something. Pick the drawing that matches it, then bind the
          buttons you want. Testing happens here, away from the table, so nothing you press
          can move a card.
        </p>
      </header>

      <GamepadControls gamepad={gamepad} />

      <Panel title="How the cursor works" description="One loop of twelve piles: the waste, the seven columns, then the four foundations.">
        <p className="text-xs leading-relaxed text-muted-foreground">
          Stepping past the last column carries on into the foundations rather than wrapping
          back to the first column, so a pad with only two shoulder buttons can still reach
          every pile. <strong className="text-foreground">Act</strong> means whatever the
          focused pile makes obvious: pick it up, move what you are holding there, or send it
          to its foundation. It sends whenever the move is legal and narrows the run when it
          is not, so both keyboard verbs stay reachable from one button.
        </p>
      </Panel>
    </div>
  );
}
