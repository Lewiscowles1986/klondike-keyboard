'use client';

import { useRef } from 'react';
import { PlayingCard } from '@/components/playing-card';
import { SUITS } from '@/lib/cards';
import { resolvePointerTarget, type PointerTarget } from '@/lib/input/pointer';
import type { GamepadFocus } from '@/lib/input/gamepad/use-gamepad-input';
import type { SolitaireGame } from '@/lib/game/use-solitaire-game';
import { cn } from '@/lib/utils';

/**
 * The table.
 *
 * Everything about where a card sits is expressed with the sizing custom
 * properties from `globals.css` (`--card-width`, `--card-height`,
 * `--card-fan`), so the same markup is a phone-sized board and a desktop one.
 * Nothing here decides how big a card is; that is the stylesheet's job, which
 * is also what keeps seven columns fitting a 320px screen.
 *
 * Selection and cursor focus are exposed as `data-selected` / `data-focused`
 * attributes rather than as a particular border colour. The visual treatment
 * can change without any test or consumer caring, and the attributes state the
 * fact instead of describing the paint.
 */

export type BoardProps = {
  game: SolitaireGame;
  focus: GamepadFocus | null;
  /**
   * The element to focus. Owned by the app rather than by the board, because
   * the keyboard listener lives there and needs the same element when the
   * player comes back to this screen.
   */
  boardRef?: React.RefObject<HTMLDivElement | null>;
  className?: string;
};

export function Board({ game, focus, boardRef: externalRef, className }: BoardProps) {
  // A local ref keeps the board usable on its own (a page that does not wire
  // up the app shell), without the app having to supply one.
  const localRef = useRef<HTMLDivElement>(null);
  const boardRef = externalRef ?? localRef;
  const { deck, tableau, foundation, gameWon, seed } = game;

  // Clicks are resolved into the same events the keyboard emits, so the rules
  // stay unaware of where an action came from. Card clicks sit inside their
  // column's click target, so they stop propagating: without that, clicking a
  // card would also be read as clicking the column's empty space.
  const clickTarget =
    (target: PointerTarget, options: { doubleClick?: boolean } = {}) =>
    (domEvent?: React.MouseEvent) => {
      domEvent?.stopPropagation();
      const event = resolvePointerTarget(target, options.doubleClick);
      if (event) game.emitter.emit(event);
    };

  // Every pile stops propagation in its own handler, so a click that reaches
  // the playfield wrapper landed on genuinely empty space: that deselects.
  const clickEmptyBoard = (domEvent?: React.MouseEvent) => {
    domEvent?.stopPropagation();
    const event = resolvePointerTarget({ kind: 'board' });
    if (event) game.emitter.emit(event);
  };

  const wasteFocused = focus?.section === 'waste';

  return (
    <div
      ref={boardRef}
      className={cn(
        'table-surface relative w-full overflow-hidden rounded-2xl outline-none',
        'focus-visible:ring-2 focus-visible:ring-neon-cyan focus-visible:ring-offset-2',
        'focus-visible:ring-offset-[hsl(var(--felt-dark))]',
        className
      )}
      tabIndex={0}
      aria-label="Klondike solitaire board"
      data-testid="board"
    >
      <div
        className="mx-auto flex w-full max-w-3xl flex-col gap-3 p-2 pb-4 sm:gap-5 sm:p-5"
        onClick={clickEmptyBoard}
        data-testid="playfield"
      >
        <div className="flex items-start justify-between gap-2">
          {/* Deck and waste, side by side exactly as a player expects. */}
          <div
            className={cn(
              'flex items-start gap-1 rounded-lg p-1 sm:gap-2',
              wasteFocused && 'pile-focused'
            )}
            data-testid="waste"
            data-focused={wasteFocused ? 'true' : undefined}
          >
            <button
              type="button"
              className={cn(
                'pile-slot flex shrink-0 items-center justify-center text-xs font-semibold',
                'text-neon-cyan/80 transition-colors hover:border-neon-cyan/80 hover:text-neon-cyan',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neon-gold'
              )}
              style={{ width: 'var(--card-width)', height: 'var(--card-height)' }}
              data-testid="deck"
              aria-label={
                deck.length > 0
                  ? `${deck.length} cards left in the deck. Draw.`
                  : 'Deck empty. Recycle the waste.'
              }
              onClick={clickTarget({ kind: 'deck' })}
            >
              {deck.length > 0 ? (
                <span className="tabular-nums">{deck.length}</span>
              ) : (
                <span aria-hidden="true" className="text-base">
                  ⟳
                </span>
              )}
            </button>

            {game.visibleWasteCards.map((wasteCard, k) => {
              const isTop = k === game.visibleWasteCards.length - 1;
              return (
                <div
                  key={k}
                  className="shrink-0"
                  data-testid="waste-card"
                  // The three-card waste fans sideways so the top card's rank
                  // is visible while the ones beneath it still read as a pile.
                  style={{
                    marginLeft: k === 0 ? undefined : 'calc(var(--card-width) * -0.55)',
                    zIndex: k,
                  }}
                >
                  <PlayingCard
                    card={wasteCard}
                    selected={game.isSelectedWasteCard(wasteCard)}
                    onClick={clickTarget({ kind: 'waste', isTopCard: isTop })}
                    onDoubleClick={clickTarget(
                      { kind: 'waste', isTopCard: isTop },
                      { doubleClick: true }
                    )}
                  />
                </div>
              );
            })}
          </div>

          {/* Foundations, with a faint suit so an empty pile says what it wants. */}
          <div className="flex items-start gap-1 sm:gap-2">
            {foundation.map((pile, index) => {
              const pileFocused = focus?.section === 'foundation' && focus.index === index;
              return (
                <div
                  key={index}
                  className={cn('shrink-0 rounded-lg', pileFocused && 'pile-focused')}
                  data-testid={`foundation-${index}`}
                  data-focused={pileFocused ? 'true' : undefined}
                  onClick={clickTarget({
                    kind: 'foundation',
                    pile: index,
                    isEmpty: pile.length === 0,
                  })}
                >
                  {pile.length > 0 ? (
                    <PlayingCard
                      card={pile[pile.length - 1]}
                      selected={game.isSelectedFoundation(index)}
                      onClick={clickTarget({
                        kind: 'foundation',
                        pile: index,
                        isEmpty: false,
                      })}
                    />
                  ) : (
                    <div
                      className="pile-slot flex items-center justify-center text-neon-cyan/30"
                      style={{ fontSize: 'calc(var(--card-width) * 0.5)' }}
                      aria-hidden="true"
                    >
                      {SUITS[index]}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* The tableau: seven columns, fanned so each card shows its corner. */}
        <div
          className="grid grid-cols-7 gap-1 sm:gap-2"
          data-testid="tableau"
          style={{ minHeight: 'calc(var(--card-height) * 2)' }}
        >
          {tableau.map((column, columnIndex) => {
            const columnFocused = focus?.section === 'tableau' && focus.index === columnIndex;
            return (
              <div
                key={columnIndex}
                // The column stays a full-height drop target. The focus marker is
                // drawn by the inner wrapper, which is sized to the cards, so the
                // ring hugs them instead of outlining the whole tall drop area.
                className="min-h-[var(--card-height)]"
                data-testid={`tableau-${columnIndex}`}
                onClick={clickTarget({
                  kind: 'tableau',
                  column: columnIndex,
                  cardIndex: null,
                  faceUp: false,
                })}
              >
                {column.length === 0 && (
                  <div
                    className="pile-slot flex items-center justify-center text-neon-cyan/25"
                    style={{ fontSize: 'calc(var(--card-width) * 0.45)' }}
                    aria-hidden="true"
                  >
                    K
                  </div>
                )}

                <div
                  // `w-fit` hugs whatever cards are there; the minimum keeps an
                  // empty column card-sized so the focus ring cannot collapse to
                  // nothing. No padding or border, so nothing can shift layout.
                  className={cn(
                    'w-fit rounded-md',
                    'min-h-[var(--card-height)] min-w-[var(--card-width)]',
                    columnFocused && 'pile-focused'
                  )}
                  data-testid={`tableau-run-${columnIndex}`}
                  data-focused={columnFocused ? 'true' : undefined}
                >
                  {column.map((card, cardIndex) => (
                    <div
                      key={cardIndex}
                      // The fan is a negative top margin, so the cards overlap
                      // and the column keeps its natural height. Later cards
                      // paint above earlier ones, which is what leaves each
                      // card's top corner showing.
                      style={{ marginTop: cardIndex === 0 ? undefined : 'calc(var(--card-fan) - var(--card-height))' }}
                    >
                      <PlayingCard
                        card={card}
                        selected={columnIndex === game.selectedColumn && game.isSelectedCard(card)}
                        onClick={clickTarget({
                          kind: 'tableau',
                          column: columnIndex,
                          cardIndex,
                          faceUp: card.faceUp,
                        })}
                        onDoubleClick={clickTarget(
                          { kind: 'tableau', column: columnIndex, cardIndex, faceUp: card.faceUp },
                          { doubleClick: true }
                        )}
                      />
                    </div>
                  ))}
                </div>
              </div>
            );
          })}

          {/*
            A watermark for the empty felt under the tableau. A real table is
            tall so a deep column has somewhere to go; without this the unused
            part reads as an unfinished layout rather than a table.
          */}
          <div
            className="pointer-events-none absolute inset-x-0 bottom-3 z-0 flex flex-col items-center justify-end gap-1 text-center"
            aria-hidden="true"
            data-testid="table-mark"
          >
            <span className="text-[clamp(2.5rem,14vw,6rem)] leading-none text-neon-cyan/5">
              ♠
            </span>
            <span className="text-[0.6rem] font-black tracking-[0.5em] text-neon-cyan/10 uppercase">
              Klondike
            </span>
          </div>

          {gameWon && (
            <div
              className="absolute inset-0 z-20 flex items-center justify-center bg-black/60 backdrop-blur-sm"
              data-testid="win-overlay"
            >
              <div className="mx-4 max-w-sm rounded-xl border border-neon-gold/40 bg-[hsl(var(--popover))] p-6 text-center shadow-2xl">
                <p
                  className="text-gold text-2xl font-black tracking-widest uppercase"
                  style={{ textShadow: '0 0 18px hsl(var(--neon-gold) / 0.5)' }}
                >
                  You Won
                </p>
                <p className="mt-2 text-sm text-muted-foreground">
                  Every card is home. Deal again?
                </p>
                <div className="mt-4 flex justify-center gap-2">
                  <button
                    type="button"
                    className="rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90"
                    onClick={() => game.newGame()}
                  >
                    New Game
                  </button>
                </div>
                <div dangerouslySetInnerHTML={{ __html: `<!-- /* ${seed} */ -->` }} />
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/** The pile the pad's cursor is on, in words, for the play screen's hint. */
export function describeFocus(focus: GamepadFocus | null): string | null {
  if (!focus) return null;
  switch (focus.section) {
    case 'waste':
      return 'Waste';
    case 'tableau':
      return `Column ${focus.index + 1}`;
    case 'foundation':
      return `${SUITS[focus.index]} foundation`;
  }
}
