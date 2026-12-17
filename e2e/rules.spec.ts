import { test, expect, type Page } from '@playwright/test';

/**
 * Rules-engine coverage. Every test pins a deterministic deal with `?resumeSeed=`
 * so the assertions describe real solitaire rules rather than DOM wiring.
 *
 * Seeds below were derived by replaying lib/cards.ts's LCG + Fisher-Yates shuffle.
 */

const board = (page: Page) => page.getByTestId('board');

/** The card shown on top of a tableau column. */
const tableauCard = (page: Page, zeroBasedColumn: number) =>
  page.getByTestId(`tableau-${zeroBasedColumn}`).getByTestId('card').last();

/** The card shown on top of a foundation pile. */
const foundationCard = (page: Page, zeroBasedPile: number) =>
  page.getByTestId(`foundation-${zeroBasedPile}`).getByTestId('card').last();

async function openSeededGame(page: Page, seed: number) {
  await page.goto(`/?resumeSeed=${seed}`);
  await expect(board(page)).toBeVisible();
  await expect(page.getByTestId(/^tableau-\d+$/)).toHaveCount(7);
}

test('an Ace on the tableau can be moved to its foundation with F', async ({ page }) => {
  // Seed 18 deals A♣ as the top card of column 1; clubs is foundation pile 3.
  await openSeededGame(page, 18);

  const card = tableauCard(page, 0);
  await expect(card).toHaveAttribute('data-card', 'A♣');

  await board(page).focus();
  await page.keyboard.press('1');
  await page.keyboard.press('f');

  // The Ace leaves the tableau and now tops the third foundation pile.
  await expect(foundationCard(page, 3)).toHaveAttribute('data-card', 'A♣');
  await expect(page.getByTestId('tableau-0').getByTestId('card')).toHaveCount(0);
});

test('F does nothing when the selected card cannot go to a foundation', async ({ page }) => {
  // Seed 1 deals 9♠ on top of column 1: not an Ace, so no foundation exists for it.
  await openSeededGame(page, 1);

  await expect(tableauCard(page, 0)).toHaveAttribute('data-card', '9♠');

  await board(page).focus();
  await page.keyboard.press('1');
  await page.keyboard.press('f');

  // No foundation pile gained a card.
  await expect(page.getByTestId(/^foundation-\d+$/).getByTestId('card')).toHaveCount(0);
  await expect(tableauCard(page, 0)).toHaveAttribute('data-card', '9♠');
});

test('an illegal tableau move is rejected and leaves both columns unchanged', async ({ page }) => {
  // Seed 1: 9♠ on column 1, 2♦ on column 2. A 9 cannot be placed on a 2.
  await openSeededGame(page, 1);

  await expect(tableauCard(page, 0)).toHaveAttribute('data-card', '9♠');
  await expect(tableauCard(page, 1)).toHaveAttribute('data-card', '2♦');
  const column2Before = await page.getByTestId('tableau-1').getByTestId('card').count();

  await board(page).focus();
  await page.keyboard.press('1'); // select 9♠
  await page.keyboard.press('2'); // attempt to move onto 2♦

  await expect(tableauCard(page, 0)).toHaveAttribute('data-card', '9♠');
  await expect(tableauCard(page, 1)).toHaveAttribute('data-card', '2♦');
  await expect(page.getByTestId('tableau-1').getByTestId('card')).toHaveCount(column2Before);
});

test('a legal tableau move relocates the selected card', async ({ page }) => {
  // Seed 17: 6♦ tops column 1 and 7♠ tops column 2 — a legal descending,
  // alternating-colour placement.
  await openSeededGame(page, 17);

  await expect(tableauCard(page, 0)).toHaveAttribute('data-card', '6♦');
  const column2Before = await page.getByTestId('tableau-1').getByTestId('card').count();

  await board(page).focus();
  await page.keyboard.press('1'); // select 6♦
  await page.keyboard.press('2'); // move onto 7♠

  await expect(tableauCard(page, 1)).toHaveAttribute('data-card', '6♦');
  await expect(page.getByTestId('tableau-1').getByTestId('card')).toHaveCount(column2Before + 1);
  await expect(page.getByTestId('tableau-0').getByTestId('card')).toHaveCount(0);
});

/**
 * Taking a card back out of the foundation.
 *
 * Foundation piles are numbered ♠ ♥ ♦ ♣, so Shift+1/2/3/4 selects the spade,
 * heart, diamond, and club pile. Seed 197 is a convenient deal for these
 * tests: 0: 2♦, 1: 5♠ A♣, 2: 7♦ 2♠ 3♥, 3: 4♥ 3♠ 5♦ 2♣, so the club Ace can
 * be put on the foundation and then taken back out onto the red 3.
 */
const foundationTop = (page: Page, pile: number) =>
  page.getByTestId(`foundation-${pile}`).getByTestId('card').last();

/** Selects a tableau column, then sends its top card to the foundation. */
async function sendToFoundation(page: Page, zeroBasedColumn: number) {
  await page.keyboard.press(String(zeroBasedColumn + 1));
  await page.keyboard.press('f');
}

test('the top foundation card can be taken out and placed on a legal tableau column', async ({
  page,
}) => {
  await openSeededGame(page, 197);

  // A♣ tops column 2, so it goes to the club foundation (Shift+4 → pile 3).
  await sendToFoundation(page, 1);
  await expect(foundationTop(page, 3)).toHaveAttribute('data-card', 'A♣');

  // Column 3 tops 2♣ (same colour, no use), column 1 tops 2♦ (a legal spot).
  await page.keyboard.press('Shift+4');
  await expect(foundationTop(page, 3)).toHaveAttribute('data-selected', 'true');

  await page.keyboard.press('1');

  await expect(page.getByTestId('foundation-3').getByTestId('card')).toHaveCount(0);
  await expect(tableauCard(page, 0)).toHaveAttribute('data-card', 'A♣');
});

test('a foundation card is rejected by a tableau column it cannot legally join', async ({
  page,
}) => {
  await openSeededGame(page, 197);

  await sendToFoundation(page, 1);
  await expect(foundationTop(page, 3)).toHaveAttribute('data-card', 'A♣');
  const column4Before = await page.getByTestId('tableau-3').getByTestId('card').count();

  // Column 4 tops 2♣. An Ace is one rank below a 2, but the colours match, so
  // the move is illegal and nothing may change.
  await page.keyboard.press('Shift+4');
  await page.keyboard.press('4');

  await expect(foundationTop(page, 3)).toHaveAttribute('data-card', 'A♣');
  await expect(tableauCard(page, 3)).toHaveAttribute('data-card', '2♣');
  await expect(page.getByTestId('tableau-3').getByTestId('card')).toHaveCount(column4Before);
});

test('only the visible foundation card can be taken, not one buried underneath', async ({
  page,
}) => {
  await openSeededGame(page, 197);

  await sendToFoundation(page, 1); // A♣ onto pile 3
  await sendToFoundation(page, 3); // 2♣ on top of it

  await expect(foundationTop(page, 3)).toHaveAttribute('data-card', '2♣');

  // Selecting the pile picks its top card, so the move takes the 2♣ and
  // leaves the Ace behind.
  await page.keyboard.press('Shift+4');
  await page.keyboard.press('3');

  await expect(foundationTop(page, 3)).toHaveAttribute('data-card', 'A♣');
  await expect(tableauCard(page, 2)).toHaveAttribute('data-card', '2♣');
});

test('Shift+1-4 does nothing for an empty foundation pile', async ({ page }) => {
  await openSeededGame(page, 197);

  await page.keyboard.press('Shift+2'); // heart foundation is empty
  await page.keyboard.press('1');

  // With nothing in hand, the digit picks the column instead of moving a card.
  await expect(page.getByTestId(/^foundation-\d+$/).getByTestId('card')).toHaveCount(0);
  await expect(tableauCard(page, 0)).toHaveAttribute('data-card', '2♦');
  await expect(tableauCard(page, 0)).toHaveAttribute('data-selected', 'true');
});

test('selecting the same foundation pile twice deselects it', async ({ page }) => {
  await openSeededGame(page, 197);

  await sendToFoundation(page, 1);
  await page.keyboard.press('Shift+4');
  await expect(foundationTop(page, 3)).toHaveAttribute('data-selected', 'true');

  await page.keyboard.press('Shift+4');
  await expect(foundationTop(page, 3)).not.toHaveAttribute('data-selected', 'true');

  // With nothing in hand, a column key selects that column rather than moving
  // a card out of the foundation.
  await page.keyboard.press('1');
  await expect(foundationTop(page, 3)).toHaveAttribute('data-card', 'A♣');
  await expect(tableauCard(page, 0)).toHaveAttribute('data-card', '2♦');
});

test('Esc deselects a foundation card', async ({ page }) => {
  await openSeededGame(page, 197);

  await sendToFoundation(page, 1);
  await page.keyboard.press('Shift+4');
  await page.keyboard.press('Escape');

  await expect(foundationTop(page, 3)).not.toHaveAttribute('data-selected', 'true');
});

test('selecting a waste card clears a foundation selection', async ({ page }) => {
  await openSeededGame(page, 197);

  await sendToFoundation(page, 1);
  await page.keyboard.press('Shift+4');
  await expect(foundationTop(page, 3)).toHaveAttribute('data-selected', 'true');

  await page.keyboard.press('w');
  await expect(foundationTop(page, 3)).not.toHaveAttribute('data-selected', 'true');
});
