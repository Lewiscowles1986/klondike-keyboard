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

/** The one tableau rule: an empty column takes a King, otherwise one rank lower and the opposite colour. */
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

/** One deal, held above the screens so a trip to another screen keeps it (D17). */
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
    // Read once, so a shared link deals the same game for the whole session (D1).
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

  // Dealt once on mount; every later deal goes through `newGame`.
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
      // An empty deck recycles the waste, face down.
      setDeck(waste.reverse().map((card) => ({ ...card, faceUp: false })));
      setWaste([]);
    } else {
      // 3-card mode shows three cards but only the top one is playable.
      const numCardsToDraw = gameMode === '1-card' ? 1 : 3;
      const drawnCards = deck.slice(0, numCardsToDraw).map((card) => ({ ...card, faceUp: true }));

      setWaste([...drawnCards, ...waste]);
      setDeck(deck.slice(numCardsToDraw));
    }

    // Drawing always drops the selection.
    setSelectedWasteCard(false);
    setSelectedFoundation(null);
  };

  /** Flips the newly exposed card of a pile that has just lost its top one. */
  const turnOverTop = (pile: Card[]): Card[] =>
    pile.map((card, index) =>
      // Copied, not mutated: the previous array still holds this object.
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
      setSelectedCards([]);
      setSelectedWasteCard(false);
      setSelectedFoundation(null);
      return true;
    }

    return false;
  };

  // A real move: it frees a foundation card that was blocking a column (D5).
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

/** Sends a card to its foundation, from the selection or from an exact source (D3, D4). */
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

  // After a win only New Game runs, so the win screen cannot be dismissed by accident.
  const whenPlaying =
    <E extends GameEvent>(handler: (event: E) => void) =>
    (event: E) => {
      if (!gameWon) handler(event);
    };

  const selectColumn = (columnIndex: number) => {
    if (selectedWasteCard) {
      moveCards(0, columnIndex, true);
    } else if (selectedFoundation !== null) {
      moveFromFoundation(columnIndex);
    } else if (selectedColumn === null) {
      // Nothing in hand, so this selects the column.
      setSelectedColumn(columnIndex);
      setSelectedCards(tableau[columnIndex].filter((card) => card.faceUp));
    } else if (selectedColumn === columnIndex) {
      // Same column again narrows the run by one card.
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
      // Another column with a card in hand is a move attempt.
      moveCards(selectedColumn, columnIndex);
    }
  };

/** Picks up the run from the clicked card, since a pointer can name it exactly (D3). */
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

/** The pad's one commit button; its meaning comes from what is in hand and the cursor (D10). */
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
        // Re-selecting a foundation deselects, as the keyboard does.
        selectFoundation(target.pile);
        return;
      }

      // Send when legal, otherwise narrow, so both keyboard verbs stay reachable.
      if (!tryMoveToFoundation() && target.kind === 'tableau') {
        selectColumn(target.column);
      }
      // A refused waste press keeps the card in hand, as `W` does.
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

/** Selects a foundation's top card, or deselects it when chosen again; one card is in hand at a time. */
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

  // Stable across renders, so a listener subscribes once.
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
    // Available after a win, which is how the win screen is dismissed.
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
