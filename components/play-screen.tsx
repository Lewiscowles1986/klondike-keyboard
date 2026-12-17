'use client';

import { Board, describeFocus } from '@/components/board';
import { BoardToolbar } from '@/components/board-toolbar';
import type { GamepadInputState } from '@/lib/input/gamepad/use-gamepad-input';
import type { SolitaireGame } from '@/lib/game/use-solitaire-game';
import type { Screen } from '@/src/use-screen';

/** The table and as little else as possible; the controls reference lives on the settings screen. */
export function PlayScreen({
  game,
  gamepad,
  boardRef,
  onNavigate,
  hint,
}: {
  game: SolitaireGame;
  gamepad: GamepadInputState;
  /** The board element, which is what takes keyboard focus while playing. */
  boardRef: React.RefObject<HTMLDivElement | null>;
  onNavigate: (screen: Screen) => void;
  /** A transient line of feedback, e.g. the cursor landing on a pile. */
  hint: string | null;
}) {
  const focusedPile = describeFocus(gamepad.focus);

  return (
    <div className="landscape-tight flex min-h-0 flex-1 flex-col gap-2 px-2 pb-2 sm:px-4">
      <BoardToolbar game={game} gamepad={gamepad} onNavigate={onNavigate} />

      <Board game={game} focus={gamepad.focus} boardRef={boardRef} className="flex-1" />

      {/* While playing, the useful line is the cursor and the last action, not the key list. */}
      <p
        className="min-h-[1.25rem] px-1 text-center text-xs text-muted-foreground"
        role="status"
        aria-live="polite"
        data-testid="board-status"
      >
        {hint ??
          (focusedPile
            ? `Cursor: ${focusedPile}`
            : 'D draws · 1–7 selects a column · F sends to a foundation · N deals again')}
      </p>
    </div>
  );
}
