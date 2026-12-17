# Decisions

Every decision that shaped this codebase, numbered so a comment can cite one with `D` and a number. Each entry states the decision and the reason it was made; a comment names the number and stops.

This is an Explanation document. It answers "why is it shaped this way", not "how do I use it" or "what is the interface". The entries are split by area to keep each page short; this index is the only place they are listed together.

## Game rules

- [D1: The deal is a function of a seed](decisions/game-rules.md#d1)
- [D2: Foundation order is suit order](decisions/game-rules.md#d2)
- [D3: A move names a source when a pointer makes it](decisions/game-rules.md#d3)
- [D4: Only the clicked card is sent to a foundation](decisions/game-rules.md#d4)
- [D5: Returning a card from a foundation is a real move](decisions/game-rules.md#d5)

## Input

- [D6: Input resolves to game events, never to game state](decisions/input.md#d6)
- [D7: The game claims a key before the browser does](decisions/input.md#d7)
- [D8: One press is one action](decisions/input.md#d8)
- [D9: A pad walks a cursor instead of naming keys](decisions/input.md#d9)
- [D10: Act is one button whose meaning is contextual](decisions/input.md#d10)
- [D11: A held pad input repeats only when it moves the cursor](decisions/input.md#d11)
- [D12: Bindings are stored per pad](decisions/input.md#d12)
- [D13: Shipped layouts are defaults, not policies](decisions/input.md#d13)
- [D14: Hardware ids beat device names](decisions/input.md#d14)
- [D15: One adapter id can stand for several controllers](decisions/input.md#d15)
- [D16: Bindings saved before per-pad storage are discarded](decisions/input.md#d16)

## Presentation

- [D17: The game lives above the screens](decisions/presentation.md#d17)
- [D18: Only the play screen claims keys](decisions/presentation.md#d18)
- [D19: The pad is observed, not played, on the controllers screen](decisions/presentation.md#d19)
- [D20: Screens are a hash switch, not a router](decisions/presentation.md#d20)
- [D21: Selection is announced as data](decisions/presentation.md#d21)
- [D22: Cards are drawn from type and CSS](decisions/presentation.md#d22)
- [D23: A pad drawing is hand-written JSX, one per pad](decisions/presentation.md#d23)
- [D24: A drawing is a hypothesis the player can correct](decisions/presentation.md#d24)
- [D29: Motion follows the user's preference](decisions/presentation.md#d29)

## Offline and delivery

- [D25: The app precaches what it needs to play](decisions/offline-and-delivery.md#d25)
- [D26: The worker ignores `Vary` when matching](decisions/offline-and-delivery.md#d26)
- [D27: The manifest is served under two names](decisions/offline-and-delivery.md#d27)
- [D28: One Pages site, deployed whole](decisions/offline-and-delivery.md#d28)
