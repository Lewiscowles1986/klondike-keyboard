'use client';

import { Button } from '@/components/ui/button';
import { Wordmark } from '@/components/screen-nav';
import type { GamepadInputState } from '@/lib/input/gamepad/use-gamepad-input';
import type { SolitaireGame } from '@/lib/game/use-solitaire-game';
import type { Screen } from '@/src/use-screen';
import { cn } from '@/lib/utils';

/**
 * The strip above the table: deal controls, how many cards are left, and the
 * way to the other screens on a phone.
 *
 * On a phone there is no room for a row of buttons and a status line, so the
 * deal controls collapse to two large actions - Draw and New - and the
 * mode buttons become a single toggle whose label says what you would switch
 * to, not what you are on.
 */
export function BoardToolbar({
  game,
  gamepad,
  onNavigate,
}: {
  game: SolitaireGame;
  gamepad: GamepadInputState;
  onNavigate: (screen: Screen) => void;
}) {
  const onThreeCard = game.gameMode === '3-card';

  return (
    <div className="flex flex-col gap-2">
      {/* The wordmark only has room on a phone, where the top nav is hidden. */}
      <div className="flex items-center justify-between gap-2 pt-2 sm:pt-0">
        <div className="sm:hidden">
          <Wordmark compact />
        </div>
        <div className="ml-auto flex items-center gap-1">
          <span
            className="rounded-full border border-neon-cyan/25 px-2 py-0.5 text-[0.68rem] font-semibold tracking-wide text-neon-cyan uppercase"
            data-testid="game-mode"
          >
            {onThreeCard ? '3-card' : '1-card'}
          </span>
          <span className="text-[0.68rem] text-muted-foreground" data-testid="deck-count">
            {game.deck.length} left
          </span>
        </div>
      </div>

      <div className="flex items-center gap-1.5">
        <Button
          className="h-9 flex-1 bg-primary text-sm font-bold text-primary-foreground hover:bg-primary/90 sm:flex-none"
          onClick={() => game.emitter.emit({ type: 'draw' })}
          data-testid="toolbar-draw"
        >
          Draw
        </Button>
        <Button
          variant="secondary"
          className="h-9 flex-1 text-sm font-semibold sm:flex-none"
          onClick={() => game.newGame()}
        >
          New Game
        </Button>
        <Button
          variant="outline"
          className="h-9 px-2 text-xs font-semibold"
          aria-pressed={onThreeCard}
          onClick={() => game.newGame(onThreeCard ? '1-card' : '3-card')}
          data-testid="toolbar-mode"
        >
          Use {onThreeCard ? '1' : '3'}-card
        </Button>

        {/*
          The phone-sized shortcut to the other screens, so the pad can be
          remapped without hunting through a menu. The bottom bar is the
          primary navigation; this is the one that is useful mid-game.
        */}
        <Button
          variant="ghost"
          className={cn(
            'h-9 px-2 text-xs font-semibold sm:hidden',
            gamepad.listeningFor && 'text-neon-gold'
          )}
          onClick={() => onNavigate('controllers')}
          data-testid="toolbar-controllers"
          aria-label="Controller settings"
        >
          🎮
        </Button>
      </div>
    </div>
  );
}
