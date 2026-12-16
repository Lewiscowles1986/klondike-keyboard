'use client'

import { useState, useEffect, useCallback, useRef } from 'react';
import { CardGame, CardContent } from "@/components/ui/card"
import { Button } from "@/components/ui/button"

import { SUITS, RANKS, createDeck, seededRandom, Card } from '../lib/cards';
import { getRandomInt, getQueryParam } from '@/lib/utils';
import { createEmitter } from '@/lib/input/emitter';
import type {
  FoundationSource,
  GameEvent,
  GameEventHandlers,
  PileTarget,
} from '@/lib/input/game-events';
import { useGameEvents } from '@/lib/input/use-game-events';
import { useKeyboardInput } from '@/lib/input/use-keyboard-input';
import { resolvePointerTarget, type PointerTarget } from '@/lib/input/pointer';
import { useGamepadInput } from '@/lib/input/gamepad/use-gamepad-input';
import { GamepadControls } from '@/components/gamepad-controls';

const seed = getRandomInt(0, Number.MAX_SAFE_INTEGER)
const rng = seededRandom(seed);
const makeNewDeck = () => createDeck(Number(getQueryParam(window.location, 'resumeSeed') ?? rng()));

const isRedSuit = (suit: string) => ['♥', '♦'].includes(suit);

/**
 * The one rule shared by every way a card can land on a tableau column: an
 * empty column takes only a King, otherwise the card must be one rank lower
 * and the opposite colour to the column's top card.
 */
const canPlaceOnTableau = (card: Card, targetPile: Card[]): boolean => {
  const topCard = targetPile.at(-1);

  if (!topCard) return card.rank === 'K';

  return (
    RANKS.indexOf(card.rank) === RANKS.indexOf(topCard.rank) - 1 &&
    isRedSuit(card.suit) !== isRedSuit(topCard.suit)
  );
};

export function KlondikeSolitaireComponent() {
  const [gameMode, setGameMode] = useState<'1-card' | '3-card'>('1-card');
  const [deck, setDeck] = useState<Card[]>([]);
  const [tableau, setTableau] = useState<Card[][]>([]);
  const [foundation, setFoundation] = useState<Card[][]>([[], [], [], []]);
  const [waste, setWaste] = useState<Card[]>([]);
  const [selectedColumn, setSelectedColumn] = useState<number | null>(null);
  const [selectedCards, setSelectedCards] = useState<Card[]>([]);
  const [selectedWasteCard, setSelectedWasteCard] = useState<boolean>(false);
  const [selectedFoundation, setSelectedFoundation] = useState<number | null>(null);
  const [gameWon, setGameWon] = useState<boolean>(false);

  const deselectAll = useCallback(() => {
    setSelectedColumn(null);
    setSelectedCards([]);
    setSelectedWasteCard(false);
    setSelectedFoundation(null);
  }, []);

  const initializeGame = useCallback(() => {
    const newDeck = makeNewDeck()
    const newTableau: Card[][] = Array(7).fill([]).map((_, i) => 
      newDeck.splice(0, i + 1).map((card, j) => ({ ...card, faceUp: j === i }))
    );
    setDeck(newDeck);
    setTableau(newTableau);
    setFoundation([[], [], [], []]);
    setWaste([]);
    setGameWon(false);
    deselectAll();
  }, [deselectAll]);

  useEffect(() => {
    initializeGame();
  }, [initializeGame]);

  const checkWinCondition = useCallback(() => {
    const allFoundationsFull = foundation.every(pile => pile.length === 13);
    if (allFoundationsFull) {
      setGameWon(true);
    }
  }, [foundation]);

  useEffect(() => {
    checkWinCondition();
  }, [foundation, checkWinCondition]);

  const drawCards = () => {
    if (deck.length === 0) {
      // If the deck is empty, move waste back into deck (reversed and face down)
      setDeck(waste.reverse().map(card => ({ ...card, faceUp: false })));
      setWaste([]);
    } else {
      // Determine how many cards to draw based on the game mode
      const numCardsToDraw = gameMode === '1-card' ? 1 : 3;

      // Draw the cards from the deck and flip them face up
      const drawnCards = deck.slice(0, numCardsToDraw).map(card => ({ ...card, faceUp: true }));

      // Add drawn cards to the waste pile, removing them from the deck
      setWaste([...drawnCards, ...waste]);
      setDeck(deck.slice(numCardsToDraw));
    }

    // Reset the selected waste card after drawing
    setSelectedWasteCard(false);
    setSelectedFoundation(null);
  };

  const moveToFoundation = (card: Card, sourceIndex: number, isFromWaste: boolean) => {
    const foundationIndex = SUITS.indexOf(card.suit);
    const foundationPile = foundation[foundationIndex];
    
    if (
      (foundationPile.length === 0 && card.rank === 'A') ||
      (foundationPile.length > 0 && 
       RANKS.indexOf(card.rank) === RANKS.indexOf(foundationPile[foundationPile.length - 1].rank) + 1)
    ) {
      const newFoundation = [...foundation];
      newFoundation[foundationIndex] = [...foundationPile, card];
      setFoundation(newFoundation);

      if (isFromWaste) {
        setWaste(waste.filter((_, index) => index !== sourceIndex));
      } else {
        const newTableau = [...tableau];
        newTableau[sourceIndex] = newTableau[sourceIndex].slice(0, -1);
        if (newTableau[sourceIndex].length > 0) {
          newTableau[sourceIndex][newTableau[sourceIndex].length - 1].faceUp = true;
        }
        setTableau(newTableau);
      }

      setSelectedColumn(null);
      setSelectedCards([]);
      setSelectedWasteCard(false);
      setSelectedFoundation(null);

      return true;
    }

    return false;
  };

  const moveCards = (sourceIndex: number, targetIndex: number, isFromWaste: boolean = false) => {
    const sourcePile = isFromWaste ? [waste[0]] : tableau[sourceIndex];
    const targetPile = tableau[targetIndex];
    
    // Only move the currently selected cards
    const cardsToMove = isFromWaste ? sourcePile : selectedCards;
    
    if (cardsToMove.length > 0 && canPlaceOnTableau(cardsToMove[0], targetPile)) {
      const newTableau = [...tableau];
      
      // Remove the moved cards from the source pile
      if (!isFromWaste) {
        newTableau[sourceIndex] = sourcePile.slice(0, sourcePile.length - cardsToMove.length);
        if (newTableau[sourceIndex].length > 0) {
          newTableau[sourceIndex][newTableau[sourceIndex].length - 1].faceUp = true;
        }
      } else {
        setWaste(waste.slice(1));
      }
      
      // Add the moved cards to the target pile
      newTableau[targetIndex] = [...targetPile, ...cardsToMove];
      
      setTableau(newTableau);
      setSelectedColumn(null);
      setSelectedCards([]);  // Clear the selection
      setSelectedWasteCard(false);
      setSelectedFoundation(null);
      return true;
    }
  
    return false;
  };  

  // Taking a card back out of a foundation is a real solitaire move: the card
  // that was holding up the game can be freed to unblock a tableau column.
  // Only the top (visible) card can go, and only straight onto a tableau
  // column, one card at a time.
  const moveFromFoundation = (targetIndex: number) => {
    if (selectedFoundation === null) return false;

    const sourcePile = foundation[selectedFoundation];
    const card = sourcePile.at(-1);
    if (!card || !canPlaceOnTableau(card, tableau[targetIndex])) return false;

    const newFoundation = [...foundation];
    newFoundation[selectedFoundation] = sourcePile.slice(0, -1);

    const newTableau = [...tableau];
    newTableau[targetIndex] = [...tableau[targetIndex], card];

    setFoundation(newFoundation);
    setTableau(newTableau);
    deselectAll();

    return true;
  };

  /**
   * Moves a card to its foundation. With no source named - which is what a
   * key press and a pad button produce - the current selection is used. A
   * pointer names the exact card instead, so a double-click works without the
   * player having to select anything first.
   *
   * Only the named card is sent, never the run beneath it, and only when it is
   * the pile's top card: nothing buried is playable.
   */
  const tryMoveToFoundation = (from?: FoundationSource) => {
    if (from?.kind === 'waste') {
      return waste.length > 0 && moveToFoundation(waste[0], 0, true);
    }

    if (from?.kind === 'column') {
      const pile = tableau[from.column];
      const isTopCard = from.cardIndex === pile.length - 1;
      if (!isTopCard) return false;
      return moveToFoundation(pile[from.cardIndex], from.column, false);
    }

    if (selectedWasteCard && waste.length > 0) {
      return moveToFoundation(waste[0], 0, true);
    } else if (selectedColumn !== null && tableau[selectedColumn].length > 0) {
      const topCard = tableau[selectedColumn][tableau[selectedColumn].length - 1];
      return moveToFoundation(topCard, selectedColumn, false);
    }
    return false;
  };

  // Once the game is won, only New Game does anything, so the win screen
  // cannot be dismissed by accident while still visible.
  const whenPlaying = <E extends GameEvent>(handler: (event: E) => void) => (event: E) => {
    if (!gameWon) handler(event);
  };

  const selectColumn = (columnIndex: number) => {
    if (selectedWasteCard) {
      moveCards(0, columnIndex, true); // Move from waste to tableau
    } else if (selectedFoundation !== null) {
      moveFromFoundation(columnIndex);
    } else if (selectedColumn === null) {
      // No column selected yet, select the column
      setSelectedColumn(columnIndex);
      setSelectedCards(tableau[columnIndex].filter(card => card.faceUp));
    } else if (selectedColumn === columnIndex) {
      // If the same column is selected again, allow partial selection by reducing selectedCards
      const viableCardsToSelect = tableau[columnIndex].filter(card => card.faceUp);
      const allSelected = viableCardsToSelect.length == selectedCards.length;
      const noneSelected = selectedCards.length == 0;
      const cardsUpToSelected = (noneSelected ? viableCardsToSelect : ((!allSelected ? [viableCardsToSelect[viableCardsToSelect.findIndex((card) => card == selectedCards[0]) - 1], ...selectedCards] : [viableCardsToSelect.at(-1)]).filter((val) => val) ?? []))
      setSelectedCards(cardsUpToSelected as Card[]);
    } else {
      // Try to move the selected cards to the new column
      moveCards(selectedColumn, columnIndex);
    }
  };

  /**
   * Picks up a run of cards by clicking one of them. Unlike a digit key, the
   * pointer names the exact card, so the run from that card to the bottom of
   * the column is selected directly - there is no need to shrink a selection
   * one card at a time.
   *
   * When a card is already in hand, a click on another column is a move
   * attempt, exactly as pressing that column's digit would be.
   */
  const selectCard = (columnIndex: number, cardIndex: number) => {
    const inHandElsewhere =
      selectedWasteCard ||
      selectedFoundation !== null ||
      (selectedColumn !== null && selectedColumn !== columnIndex);
    const clicked = tableau[columnIndex][cardIndex];

    if (inHandElsewhere || !clicked?.faceUp) {
      selectColumn(columnIndex);
      return;
    }

    setSelectedColumn(columnIndex);
    setSelectedCards(tableau[columnIndex].slice(cardIndex).filter(card => card.faceUp));
  };

  /**
   * The single controller action: "do the obvious thing with the pile my cursor
   * is on".
   *
   * What it means depends on two things the game already knows - what is in
   * hand, and which pile the cursor is on - so the player learns "Act commits"
   * rather than one binding per move:
   *
   * - nothing in hand, cursor on a pile: pick it up, exactly as the pile's key
   *   would (waste top, column run, foundation top);
   * - a card in hand, cursor on a different tableau column: try to move it
   *   there;
   * - a card in hand, cursor on that same column: narrow the run, which is the
   *   keyboard's "press the column's number again" behaviour;
   * - a card in hand, cursor on any foundation: send it there, since the
   *   destination is chosen by suit and the cursor cannot mean "put it in this
   *   exact pile".
   *
   * Sending to a foundation is *not* on this button for the current pile: the
   * keyboard has two verbs on the same column (narrow, and `F`), and squeezing
   * both onto one press would make narrowing impossible. A pad sends by moving
   * the cursor to a foundation, or by binding the dedicated action if it has a
   * spare button.
   *
   * Every branch defers to the same functions the keyboard uses, so the pad
   * cannot drift into its own rules.
   */
  const activatePile = (target: PileTarget) => {
    const holdsSelection =
      selectedWasteCard || selectedFoundation !== null || selectedColumn !== null;
    const cursorOnSelectedSource =
      (target.kind === 'waste' && selectedWasteCard) ||
      (target.kind === 'tableau' && selectedColumn === target.column) ||
      (target.kind === 'foundation' && selectedFoundation === target.pile);

    if (holdsSelection && target.kind === 'foundation' && !cursorOnSelectedSource) {
      tryMoveToFoundation();
      return;
    }

    if (holdsSelection && cursorOnSelectedSource) {
      if (target.kind === 'foundation') {
        // Re-selecting a foundation pile is the existing deselect gesture;
        // there is nowhere further for it to go.
        selectFoundation(target.pile);
        return;
      }

      // Sending only happens when it is actually legal, so a second press does
      // the useful thing instead of silently failing. When the move is refused,
      // the press falls back to narrowing the run - the keyboard's "press the
      // column again" - which keeps both verbs reachable from one button.
      if (!tryMoveToFoundation() && target.kind === 'tableau') {
        selectColumn(target.column);
      }
      // A refused waste press keeps the same card in hand, as `W` does.
      return;
    }

    switch (target.kind) {
      case 'waste':
        if (waste.length === 0) return;
        setSelectedWasteCard(true);
        setSelectedColumn(null);
        setSelectedCards([]);
        setSelectedFoundation(null);
        return;

      case 'tableau':
        selectColumn(target.column);
        return;

      case 'foundation':
        selectFoundation(target.pile);
        return;
    }
  };

  /**
   * Selects the top card of one foundation pile, or deselects it when the same
   * pile is chosen again (so a stray key press can be undone, like Esc).
   *
   * Selecting a foundation clears any tableau or waste selection: one card is
   * in hand at a time, and a later move must not be ambiguous about its source.
   */
  const selectFoundation = (pileIndex: number) => {
    if (foundation[pileIndex].length === 0) return;

    if (selectedFoundation === pileIndex) {
      setSelectedFoundation(null);
      return;
    }

    setSelectedColumn(null);
    setSelectedCards([]);
    setSelectedWasteCard(false);
    setSelectedFoundation(pileIndex);
  };

  // Stable across renders: the keyboard listener subscribes once, while
  // handlers are looked up fresh through useGameEvents.
  const [eventEmitter] = useState(() => createEmitter<GameEvent>());
  const boardRef = useRef<HTMLDivElement>(null);

  useKeyboardInput(eventEmitter, boardRef);
  const gamepad = useGamepadInput(eventEmitter);

  // Clicks are resolved into the same events the keyboard emits, so the rules
  // stay unaware of where an action came from. Card clicks sit inside their
  // column's click target, so they stop propagating: without that, clicking a
  // card would also be read as clicking the column's empty space.
  const clickTarget = (target: PointerTarget, options: { doubleClick?: boolean } = {}) =>
    (domEvent?: React.MouseEvent) => {
      domEvent?.stopPropagation();
      const event = resolvePointerTarget(target, options.doubleClick);
      if (event) eventEmitter.emit(event);
    };

  // Every pile stops propagation in its own handler, so a click that reaches
  // the playfield wrapper landed on genuinely empty space: that deselects.
  const clickEmptyBoard = clickTarget({ kind: 'board' });

  const gameEventHandlers: GameEventHandlers = {
    draw: whenPlaying(drawCards),
    foundation: whenPlaying(({ from }) => tryMoveToFoundation(from)),
    'select-waste': whenPlaying(() => {
      setSelectedWasteCard(true);
      setSelectedColumn(null);
      setSelectedCards([]);
      setSelectedFoundation(null);
    }),
    'select-column': whenPlaying(({ column }) => selectColumn(column)),
    'select-card': whenPlaying(({ column, cardIndex }) => selectCard(column, cardIndex)),
    'select-foundation': whenPlaying(({ pile }) => selectFoundation(pile)),
    activate: whenPlaying(({ target }) => activatePile(target)),
    cancel: whenPlaying(deselectAll),
    // New game stays available after a win, which is how the win screen is dismissed.
    'new-game': () => initializeGame(),
  };

  useGameEvents(eventEmitter, gameEventHandlers);

  const focus = gamepad.focus;

  const renderCard = (
    card: Card,
    isSelected: boolean = false,
    onClick?: () => void,
    onDoubleClick?: () => void
  ) => (
    <div
      data-testid={card.faceUp ? "card" : "card-back"}
      onClick={onClick}
      onDoubleClick={onDoubleClick}
      className={`w-10 h-14 rounded ${
        isSelected ? 'border-2 border-yellow-400' : 'border border-gray-300'
      } ${onClick ? 'cursor-pointer' : ''} ${
        card.faceUp
          ? ['♥', '♦'].includes(card.suit)
            ? 'text-red-500'
            : 'text-black'
          : 'bg-blue-500'
      } flex items-center justify-center`}
    >
      {card.faceUp ? `${card.rank}${card.suit}` : ''}
    </div>
  );
  const visibleWasteCards = waste.slice(0, gameMode === '3-card' ? 3: 1).reverse();

  return (
    <CardGame
      ref={boardRef}
      className="w-full max-w-4xl mx-auto mt-8 p-4 outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
      tabIndex={0}
      aria-label="Klondike solitaire board"
      data-testid="board"
    >
      <CardContent>
        <div className="flex justify-between mb-4">
          <Button onClick={() => { initializeGame(); setGameMode('1-card'); }}>1-Card</Button>
          <Button onClick={() => { initializeGame(); setGameMode('3-card'); }}>3-Card</Button>
          <Button onClick={initializeGame}>New Game</Button>
        </div>
        <div onClick={clickEmptyBoard} data-testid="playfield">
          <div className="flex justify-between mb-4">
            <div
              className={`flex space-x-2 rounded ${
                focus?.section === 'waste' ? 'ring-2 ring-sky-500 ring-offset-1' : ''
              }`}
              data-testid="waste"
            >
              <div className="w-10 h-14 rounded border border-dashed flex items-center justify-center cursor-pointer"
                   data-testid="deck"
                   onClick={clickTarget({ kind: 'deck' })}>
                {deck.length > 0 ? deck.length : 'R'}
              </div>
              {visibleWasteCards.map((wasteCard, k) => (
                <div className="w-10 h-14" key={k} data-testid="waste-card">
                  {renderCard(
                    wasteCard,
                    selectedWasteCard && wasteCard === waste[0],
                    clickTarget({ kind: 'waste', isTopCard: k === visibleWasteCards.length - 1 }),
                    clickTarget(
                      { kind: 'waste', isTopCard: k === visibleWasteCards.length - 1 },
                      { doubleClick: true }
                    )
                  )}
                </div>
              ))}
            </div>
            <div className="flex space-x-2">
              {foundation.map((pile, index) => (
                <div
                  key={index}
                  className={`w-10 h-14 rounded ${
                    focus?.section === 'foundation' && focus.index === index
                      ? 'ring-2 ring-sky-500 ring-offset-1'
                      : ''
                  }`}
                  data-testid={`foundation-${index}`}
                  onClick={clickTarget({ kind: 'foundation', pile: index, isEmpty: pile.length === 0 })}
                >
                  {pile.length > 0 ? renderCard(pile[pile.length - 1], selectedFoundation === index) : (
                    <div className="w-10 h-14 rounded border border-dashed flex items-center justify-center" />
                  )}
                </div>
              ))}
            </div>
          </div>
          <div className="grid grid-cols-7 gap-2 relative min-h-80" data-testid="tableau">
            {tableau.map((column, columnIndex) => (
              <div
                key={columnIndex}
                // The column stays a full-height drop target. The focus marker is
                // drawn by the inner wrapper, which is sized to the cards, so the
                // ring hugs them instead of outlining the whole tall drop area.
                className="min-h-14"
                data-testid={`tableau-${columnIndex}`}
                onClick={clickTarget({ kind: 'tableau', column: columnIndex, cardIndex: null, faceUp: false })}
              >
                <div
                  // `w-fit` hugs whatever cards are there; the minimum keeps an
                  // empty column card-sized so the focus ring cannot collapse to
                  // nothing. No padding or border, so nothing can shift layout.
                  className={`w-fit min-h-14 min-w-10 space-y-1 rounded-sm ${
                    focus?.section === 'tableau' && focus.index === columnIndex
                      ? 'ring-1 ring-sky-500'
                      : ''
                  }`}
                  data-testid={`tableau-run-${columnIndex}`}
                >
                  {column.map((card, cardIndex) => (
                    <div key={cardIndex}>
                      {renderCard(
                        card,
                        selectedColumn === columnIndex && selectedCards.includes(card),
                        clickTarget({
                          kind: 'tableau',
                          column: columnIndex,
                          cardIndex,
                          faceUp: card.faceUp,
                        }),
                        clickTarget(
                          { kind: 'tableau', column: columnIndex, cardIndex, faceUp: card.faceUp },
                          { doubleClick: true }
                        )
                      )}
                    </div>
                  ))}
                </div>
              </div>
            ))}
            {gameWon && (
              <div className="absolute inset-0 flex items-center justify-center bg-black bg-opacity-50" data-testid="win-overlay">
                <div className="bg-white p-4 rounded-lg shadow-lg text-center">
                  <h2 className="text-2xl font-sans font-normal mb-2">Congratulations!</h2>
                  <p className="text-xl font-sans font-normal">You Won</p>
                  <div dangerouslySetInnerHTML={{ __html: `<!-- /* ${seed} */ -->` }}></div>
                </div>
              </div>
            )}
          </div>
        </div>
        <div className="mt-4">
          <p>Controls:</p>
          <ul className="list-disc list-inside">
            <li>D: Draw card(s)</li>
            <li>F: Move selected card to foundation (from waste or tableau)</li>
            <li>W: Select top waste card</li>
            <li>1-7: Select/move cards in tableau or move selected waste card</li>
            <li>Shift+1-4: Select top card of a foundation pile, then 1-7 to place it</li>
            <li>N: Start a new game</li>
            <li>Esc: Deselect cards</li>
            <li>Click: Pick up a card, drop onto a column, draw from the deck, or deselect</li>
            <li>Double-click: Send the top waste card or a tableau card to its foundation</li>
          </ul>
        </div>
        <GamepadControls gamepad={gamepad} />
      </CardContent>
    </CardGame>
  );
}
