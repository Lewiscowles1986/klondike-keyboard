# Play your first hand

This teaches you to play Klondike with the keyboard. It assumes no prior solitaire experience and takes about five minutes. The aim is to finish a first hand, not to win.

## 1. Open the game

Go to <https://lewiscowles1986.github.io/klondike-keyboard/>. A dealt board appears, with seven columns of cards. The board already has focus, so you can press a key straight away.

## 2. Read the board

![The dealt board: seven columns, an empty foundation row, the deck and the waste](../assets/screenshots/board.png)

The table has four parts:

- **Deck** (top left): the cards you can still draw.
- **Foundations** (top right): four piles, one per suit, that build up from Ace to King. The faint suit glyph shows which pile is which.
- **Tableau** (the seven columns): the working piles. Build each down in alternating colours, and turn face-down cards over as you uncover them.
- **Waste** (next to the deck): cards you have drawn.

The goal is to move every card to its foundation.

## 3. Draw a card

Press `D`. A card turns face up from the deck onto the waste.

Press `D` repeatedly until you have the card you need, or the deck is empty. When it is empty, `D` recycles the waste back into the deck.

## 4. Move a card

Press `1` to select the first column. The top card is now in hand.

Press `2` to try to place it on the second column. If the move is legal, the card moves. If it is not, nothing happens and the card stays selected.

The rule: a card may go onto a card one rank higher and of the opposite colour. An empty column takes only a King.

## 5. Send a card to a foundation

Press `F` to send whatever is in hand to its foundation. A card is accepted only if it is the next one for that suit - an Ace first, then 2, then 3, and so on.

Selecting a column picks up the whole face-up run, so `F` sends the bottom card of that run only when it is the pile's top card.

## 6. Narrow a run

When you select a column, you pick up every face-up card in it. If you want only part of the run, press that column's number again. Each press drops one card from the front of the selection.

## 7. Take a card back from a foundation

Press `Shift + 1` to select the top card of the first foundation, then press a column number to place it there. This frees a card that was blocking a column.

## 8. Deal again

Press `N` for a new hand. The toolbar also has a **New Game** button, and a toggle between 1-card and 3-card drawing.

## 9. Share this deal

Open **Settings** from the top tabs or the phone's bottom bar. The **This deal** panel holds a link that reproduces this exact deal, because every deal comes from a seed.

![The settings screen: controls reference, the deal's link, and offline behaviour](../assets/screenshots/settings.png)

## Where to go next

- Play with a controller: [use a gamepad](../how-to/use-a-gamepad.md).
- Learn the touch gestures: [the keyboard and pointer reference](../reference/keyboard.md).
- Understand why the board behaves this way: [the input model](../explanation/input-model.md).
