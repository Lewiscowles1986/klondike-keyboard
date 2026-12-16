import { test, expect, type Page } from '@playwright/test';

const TOTAL_CARDS = 52;
const TABLEAU_CARDS = 28; // 1+2+3+4+5+6+7
const STARTING_DECK = TOTAL_CARDS - TABLEAU_CARDS;

const board = (page: Page) => page.getByTestId('board');
const deck = (page: Page) => page.getByTestId('deck');

async function focusBoard(page: Page) {
  await board(page).focus();
}

async function tableauCardCount(page: Page) {
  // Counts face-up and face-down cards alike: a dealt tableau holds 28 cards.
  return page
    .getByTestId(/^tableau-\d+$/)
    .locator('[data-testid="card"], [data-testid="card-back"]')
    .count();
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await expect(board(page)).toBeVisible();
});

test('renders seven tableau columns', async ({ page }) => {
  await expect(page.getByTestId(/^tableau-\d+$/)).toHaveCount(7);
});

test('starts with 28 cards in the tableau and 24 in the deck', async ({ page }) => {
  await expect.poll(() => tableauCardCount(page)).toBe(TABLEAU_CARDS);
  await expect(deck(page)).toHaveText(String(STARTING_DECK));
});

test('drawing in 1-card mode removes one card from the deck and adds it to the waste', async ({
  page,
}) => {
  await focusBoard(page);
  await expect(deck(page)).toHaveText(String(STARTING_DECK));
  await expect(page.getByTestId('waste-card')).toHaveCount(0);

  await page.keyboard.press('d');

  await expect(deck(page)).toHaveText(String(STARTING_DECK - 1));
  await expect(page.getByTestId('waste-card')).toHaveCount(1);
});

test('drawing in 3-card mode removes three cards from the deck and shows three in the waste', async ({
  page,
}) => {
  await page.getByTestId('toolbar-mode').click();
  await focusBoard(page);
  await expect(deck(page)).toHaveText(String(STARTING_DECK));

  await page.keyboard.press('d');

  await expect(deck(page)).toHaveText(String(STARTING_DECK - 3));
  await expect(page.getByTestId('waste-card')).toHaveCount(3);
});

test('pressing N deals a new full game', async ({ page }) => {
  await focusBoard(page);
  await page.keyboard.press('d');
  await expect(deck(page)).toHaveText(String(STARTING_DECK - 1));

  await page.keyboard.press('n');

  await expect(deck(page)).toHaveText(String(STARTING_DECK));
  await expect(page.getByTestId('waste-card')).toHaveCount(0);
  await expect.poll(() => tableauCardCount(page)).toBe(TABLEAU_CARDS);
});

test('the New Game button deals a new full game', async ({ page }) => {
  await focusBoard(page);
  await page.keyboard.press('d');
  await expect(deck(page)).toHaveText(String(STARTING_DECK - 1));

  await page.getByRole('button', { name: 'New Game' }).click();

  await expect(deck(page)).toHaveText(String(STARTING_DECK));
});

test('w selects the top waste card and Esc deselects it', async ({ page }) => {
  await focusBoard(page);
  await page.keyboard.press('d');
  await page.keyboard.press('w');

  const wasteCard = page.getByTestId('waste-card').first().getByTestId('card');
  await expect(wasteCard).toHaveAttribute('data-selected', 'true');

  await page.keyboard.press('Escape');

  await expect(wasteCard).not.toHaveAttribute('data-selected', 'true');
});

test('a number key selects a face-up tableau card and Esc deselects it', async ({ page }) => {
  await focusBoard(page);

  // Column 1 always has exactly one card, and it is dealt face up.
  await page.keyboard.press('1');
  const card = page.getByTestId('tableau-0').getByTestId('card').first();
  await expect(card).toHaveAttribute('data-selected', 'true');

  await page.keyboard.press('Escape');
  await expect(card).not.toHaveAttribute('data-selected', 'true');
});

test('drawing through the whole deck offers a recycle, which returns the waste to the deck', async ({
  page,
}) => {
  await focusBoard(page);

  // Empty the deck in 1-card mode; the pile then shows the recycle affordance.
  for (let i = 0; i < STARTING_DECK; i++) {
    await page.keyboard.press('d');
  }
  // The deck shows a recycle affordance rather than a count once it is empty.
  await expect(deck(page)).toHaveAttribute('aria-label', /Recycle/);

  // Drawing from an empty deck recycles the waste back into it.
  await page.keyboard.press('d');
  await expect(deck(page)).toHaveText(String(STARTING_DECK));
  await expect(page.getByTestId('waste').getByTestId('waste-card')).toHaveCount(0);
});

test('the win overlay is absent during normal play', async ({ page }) => {
  await expect(page.getByTestId('win-overlay')).toHaveCount(0);
});

test('documents the keys on the settings screen, not over the table', async ({ page }) => {
  // The reference used to sit under the board, which squeezed the table on a
  // phone. It now has a screen of its own.
  await expect(page.getByText('Controls:', { exact: false })).toHaveCount(0);

  await page.getByTestId('nav-desktop-settings').click();
  await expect(page.getByTestId('app')).toHaveAttribute('data-screen', 'settings');

  await expect(page.getByText('Draw card(s)')).toBeVisible();
  await expect(page.getByText('Start a new game')).toBeVisible();
  await expect(page.getByText('Select the top waste card')).toBeVisible();
});
