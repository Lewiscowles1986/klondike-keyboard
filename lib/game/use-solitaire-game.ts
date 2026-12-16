import { useCallback, useEffect, useRef, useState } from 'react';
import { SUITS, RANKS, createDeck, type Card } from '../cards';
import { getQueryParam, getRandomInt } from '../utils';
import { createEmitter } from '../input/emitter';
import type {
  FoundationSource,
  GameEvent,
  GameEventHandlers,
  PileTarget,
} from '../input/game-events';
import { useGameEvents } from '../input/use-game-events';

export type GameMode = '1-card' | '3-card';

export const isRedSuit = (suit: string) => ['♥', '♦'].includes(suit);

/**
 * The one rule shared by every way a card can land on a tableau column: an
 * empty column takes only a King, otherwise the card must be one rank lower
 * and the opposite colour to the column's top card.
 */
export const canPlaceOnTableau = (card: Card, targetPile: Card[]): boolean => {
  const topCard = targetPile.at(-1);

  if (!topCard) return card.rank === 'K';

  return (
    RANKS.indexOf(card.rank) === RANKS.indexOf(topCard.rank) - 1 &&
    isRedSuit(card.suit) !== isRedSuit(topCard.suit)
  );
};

/** A random seed for a fresh deal. */
export const randomSeed = () => getRandomInt(0, Number.MAX_SAFE_INTEGER);

/**
 * One game, held above the screens.
 *
 * The board, the controller tester and the settings are separate screens, so
 * the deal cannot live inside the board component - leaving the board to remap
 * a pad would unmount it and deal a fresh game. State and rules live here; the
 * screens only render them.
 *
 * The rules themselves are unchanged from the single-screen version: the same
 * selection model, the same legality checks, and the same event handlers. Only
 * their address moved.
 */
export function useSolitaireGame(initialMode: GameMode = '1-card') {
  const [gameMode, setGameMode] = useState<GameMode>(initialMode);
  const [deck, setDeck] = useState<Card[]>([]);
  const [tableau, setTableau] = useState<Card[][]>([]);
  const [foundation, setFoundation] = useState<Card[][]>([[], [], [], []]);
  const [waste, setWaste] = useState<Card[]>([]);
  const [selectedColumn, setSelectedColumn] = useState<number | null>(null);
  const [selectedCards, setSelectedCards] = useState<Card[]>([]);
  const [selectedWasteCard, setSelectedWasteCard] = useState<boolean>(false);
  const [selectedFoundation, setSelectedFoundation] = useState<number | null>(null);
  const [gameWon, setGameWon] = useState<boolean>(false);
  const [seed, setSeed] = useState<number>(() => {
    // `resumeSeed` is read once, so a shared link keeps dealing the same game
    // for the whole session rather than only for the first deal.
    const resumed = getQueryParam(window.location, 'resumeSeed');
    return resumed === null ? randomSeed() : Number(resumed);
  });

  const deselectAll = useCallback(() => {
    setSelectedColumn(null);
    setSelectedCards([]);
    setSelectedWasteCard(false);
    setSelectedFoundation(null);
  }, []);

  const deal = useCallback((mode: GameMode, nextSeed: number) => {
    const newDeck = createDeck(nextSeed);
    const newTableau: Card[][] = Array(7)
      .fill([])
      .map((_, i) => newDeck.splice(0, i + 1).map((card, j) => ({ ...card, faceUp: j === i })));

    setGameMode(mode);
    setSeed(nextSeed);
    setDeck(newDeck);
    setTableau(newTableau);
    setFoundation([[], [], [], []]);
    setWaste([]);
    setGameWon(false);
    setSelectedColumn(null);
    setSelectedCards([]);
    setSelectedWasteCard(false);
    setSelectedFoundation(null);
  }, []);

  const newGame = useCallback(
    (mode: GameMode = gameMode) => deal(mode, randomSeed()),
    [deal, gameMode]
  );

  // Deal once on mount. Depends on nothing, so it cannot re-deal on a render:
  // every later deal goes through `newGame`, which is what the buttons and `N`
  // call.
  const dealtRef = useRef(false);
  useEffect(() => {
    if (dealtRef.current) return;
    dealtRef.current = true;
    deal(initialMode, seed);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const checkWinCondition = useCallback(() => {
    const allFoundationsFull = foundation.every((pile) => pile.length === 13);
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
      setDeck(waste.reverse().map((card) => ({ ...card, faceUp: false })));
      setWaste([]);
    } else {
      // Determine how many cards to draw based on the game mode
      const numCardsToDraw = gameMode === '1-card' ? 1 : 3;

      // Draw the cards from the deck and flip them face up
      const drawnCards = deck.slice(0, numCardsToDraw).map((card) => ({ ...card, faceUp: true }));

      // Add drawn cards to the waste pile, removing them from the deck
      setWaste([...drawnCards, ...waste]);
      setDeck(deck.slice(numCardsToDraw));
    }

    // Reset the selected waste card after drawing
    setSelectedWasteCard(false);
    setSelectedFoundation(null);
  };

  /** Flips the newly exposed card of a pile that has just lost its top one. */
  const turnOverTop = (pile: Card[]): Card[] =>
    pile.map((card, index) =>
      // Written as a copy rather than mutated in place: the previous array
      // still holds this object, and mutating it can leave a stale render.
      index === pile.length - 1 ? { ...card, faceUp: true } : card
    );

  const moveToFoundation = (card: Card, sourceIndex: number, isFromWaste: boolean) => {
    const foundationIndex = SUITS.indexOf(card.suit);
    const foundationPile = foundation[foundationIndex];

    if (
      (foundationPile.length === 0 && card.rank === 'A') ||
      (foundationPile.length > 0 &&
        RANKS.indexOf(card.rank) ===
          RANKS.indexOf(foundationPile[foundationPile.length - 1].rank) + 1)
    ) {
      const newFoundation = [...foundation];
      newFoundation[foundationIndex] = [...foundationPile, card];
      setFoundation(newFoundation);

      if (isFromWaste) {
        setWaste(waste.filter((_, index) => index !== sourceIndex));
      } else {
        setTableau((current) =>
          current.map((pile, index) =>
            index === sourceIndex ? turnOverTop(pile.slice(0, -1)) : pile
          )
        );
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
      setTableau((current) =>
        current.map((pile, index) => {
          if (index === targetIndex) return [...pile, ...cardsToMove];
          if (index !== sourceIndex || isFromWaste) return pile;
          return turnOverTop(pile.slice(0, pile.length - cardsToMove.length));
        })
      );

      if (isFromWaste) setWaste(waste.slice(1));

      setSelectedColumn(null);
      setSelectedCards([]); // Clear the selection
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

    setFoundation((current) =>
      current.map((pile, index) => (index === selectedFoundation ? pile.slice(0, -1) : pile))
    );
    setTableau((current) =>
      current.map((pile, index) => (index === targetIndex ? [...pile, card] : pile))
    );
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
  const whenPlaying =
    <E extends GameEvent>(handler: (event: E) => void) =>
    (event: E) => {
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
      setSelectedCards(tableau[columnIndex].filter((card) => card.faceUp));
    } else if (selectedColumn === columnIndex) {
      // If the same column is selected again, allow partial selection by reducing selectedCards
      const viableCardsToSelect = tableau[columnIndex].filter((card) => card.faceUp);
      const allSelected = viableCardsToSelect.length == selectedCards.length;
      const noneSelected = selectedCards.length == 0;
      const cardsUpToSelected = (
        noneSelected
          ? viableCardsToSelect
          : (
              !allSelected
                ? [
                    viableCardsToSelect[
                      viableCardsToSelect.findIndex((card) => card == selectedCards[0]) - 1
                    ],
                    ...selectedCards,
                  ]
                : [viableCardsToSelect.at(-1)]
            ).filter((val) => val) ?? []
      );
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
    setSelectedCards(tableau[columnIndex].slice(cardIndex).filter((card) => card.faceUp));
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
    'new-game': () => newGame(),
  };

  useGameEvents(eventEmitter, gameEventHandlers);

  const visibleWasteCards = waste.slice(0, gameMode === '3-card' ? 3 : 1).reverse();

  return {
    gameMode,
    deck,
    tableau,
    foundation,
    waste,
    selectedColumn,
    selectedCards,
    selectedWasteCard,
    selectedFoundation,
    gameWon,
    seed,
    visibleWasteCards,
    emitter: eventEmitter,
    newGame,
    isSelectedCard: (card: Card) => selectedCards.includes(card),
    isSelectedWasteCard: (card: Card) => selectedWasteCard && card === waste[0],
    isSelectedFoundation: (pileIndex: number) => selectedFoundation === pileIndex,
  };
}

export type SolitaireGame = ReturnType<typeof useSolitaireGame>;
