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
  await expect(card).toHaveText('A♣');

  await board(page).focus();
  await page.keyboard.press('1');
  await page.keyboard.press('f');

  // The Ace leaves the tableau and now tops the third foundation pile.
  await expect(foundationCard(page, 3)).toHaveText('A♣');
  await expect(page.getByTestId('tableau-0').getByTestId('card')).toHaveCount(0);
});

test('F does nothing when the selected card cannot go to a foundation', async ({ page }) => {
  // Seed 1 deals 9♠ on top of column 1: not an Ace, so no foundation exists for it.
  await openSeededGame(page, 1);

  await expect(tableauCard(page, 0)).toHaveText('9♠');

  await board(page).focus();
  await page.keyboard.press('1');
  await page.keyboard.press('f');

  // No foundation pile gained a card.
  await expect(page.getByTestId(/^foundation-\d+$/).getByTestId('card')).toHaveCount(0);
  await expect(tableauCard(page, 0)).toHaveText('9♠');
});

test('an illegal tableau move is rejected and leaves both columns unchanged', async ({ page }) => {
  // Seed 1: 9♠ on column 1, 2♦ on column 2. A 9 cannot be placed on a 2.
  await openSeededGame(page, 1);

  await expect(tableauCard(page, 0)).toHaveText('9♠');
  await expect(tableauCard(page, 1)).toHaveText('2♦');
  const column2Before = await page.getByTestId('tableau-1').getByTestId('card').count();

  await board(page).focus();
  await page.keyboard.press('1'); // select 9♠
  await page.keyboard.press('2'); // attempt to move onto 2♦

  await expect(tableauCard(page, 0)).toHaveText('9♠');
  await expect(tableauCard(page, 1)).toHaveText('2♦');
  await expect(page.getByTestId('tableau-1').getByTestId('card')).toHaveCount(column2Before);
});

test('a legal tableau move relocates the selected card', async ({ page }) => {
  // Seed 17: 6♦ tops column 1 and 7♠ tops column 2 — a legal descending,
  // alternating-colour placement.
  await openSeededGame(page, 17);

  await expect(tableauCard(page, 0)).toHaveText('6♦');
  const column2Before = await page.getByTestId('tableau-1').getByTestId('card').count();

  await board(page).focus();
  await page.keyboard.press('1'); // select 6♦
  await page.keyboard.press('2'); // move onto 7♠

  await expect(tableauCard(page, 1)).toHaveText('6♦');
  await expect(page.getByTestId('tableau-1').getByTestId('card')).toHaveCount(column2Before + 1);
  await expect(page.getByTestId('tableau-0').getByTestId('card')).toHaveCount(0);
});
