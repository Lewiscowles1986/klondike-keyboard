import { test, expect, type Page } from '@playwright/test';

/**
 * Input-layer coverage: the board grabs focus on load, and held or repeated
 * keys cannot spam the game or get stuck when the tab loses focus.
 *
 * Synthetic `KeyboardEvent`s are dispatched for the cases Playwright cannot
 * express directly (auto-repeat, a keyup that never arrives, a hidden tab).
 * Real key presses are used everywhere else.
 */

const TOTAL_CARDS = 52;
const TABLEAU_CARDS = 28; // 1+2+3+4+5+6+7
const STARTING_DECK = TOTAL_CARDS - TABLEAU_CARDS;

const board = (page: Page) => page.getByTestId('board');
const deck = (page: Page) => page.getByTestId('deck');

async function openGame(page: Page) {
  await page.goto('/');
  await expect(board(page)).toBeVisible();
  await expect.poll(() =>
    page
      .getByTestId(/^tableau-\d+$/)
      .locator('[data-testid="card"], [data-testid="card-back"]')
      .count()
  ).toBe(TABLEAU_CARDS);
}

/** Presses a key through the browser's own key handling. */
async function pressKey(page: Page, key: string) {
  await page.locator('body').press(key);
}

test.describe('keyboard focus', () => {
  test('the board holds keyboard focus as soon as the page loads', async ({ page }) => {
    await openGame(page);

    await expect(board(page)).toBeFocused();
    await expect(board(page)).toHaveAttribute('tabindex', '0');
  });

  test('keys work without the user clicking or tabbing first', async ({ page }) => {
    await openGame(page);
    await expect(deck(page)).toHaveText(String(STARTING_DECK));

    // No focus interaction of any kind: straight to typing.
    await page.keyboard.press('d');

    await expect(deck(page)).toHaveText(String(STARTING_DECK - 1));
  });
});

test.describe('key spam protection', () => {
  test('auto-repeat from a held key only draws once', async ({ page }) => {
    await openGame(page);

    await page.evaluate(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'd', repeat: false }));
      for (let i = 0; i < 10; i++) {
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'd', repeat: true }));
      }
    });

    await expect(deck(page)).toHaveText(String(STARTING_DECK - 1));
  });

  test('a duplicate keydown without a keyup is ignored, and a real release restores it', async ({
    page,
  }) => {
    await openGame(page);

    await page.evaluate(() => {
      // First press is acted on.
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'd' }));
      // A second keydown with no intervening keyup means the browser never
      // saw the release, so it must not count as another press.
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'd' }));
    });

    await expect(deck(page)).toHaveText(String(STARTING_DECK - 1));

    await page.evaluate(() => {
      window.dispatchEvent(new KeyboardEvent('keyup', { key: 'd' }));
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'd' }));
    });

    await expect(deck(page)).toHaveText(String(STARTING_DECK - 2));
  });

  test('rapid deliberate presses each count', async ({ page }) => {
    await openGame(page);

    await pressKey(page, 'd');
    await pressKey(page, 'd');
    await pressKey(page, 'd');

    await expect(deck(page)).toHaveText(String(STARTING_DECK - 3));
  });
});

test.describe('inactive tab', () => {
  test('keys are ignored while the tab is hidden', async ({ page }) => {
    await openGame(page);

    await page.evaluate(() => {
      Object.defineProperty(document, 'visibilityState', {
        configurable: true,
        get: () => 'hidden',
      });
      document.dispatchEvent(new Event('visibilitychange'));
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'd' }));
      window.dispatchEvent(new KeyboardEvent('keyup', { key: 'd' }));
    });

    await expect(deck(page)).toHaveText(String(STARTING_DECK));
  });

  test('a key held when the tab loses focus does not stay stuck', async ({ page }) => {
    await openGame(page);

    await page.evaluate(() => {
      // The user presses and holds a key, then switches tabs before releasing.
      // The browser never delivers the keyup.
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'd' }));
      window.dispatchEvent(new Event('blur'));
    });

    await expect(deck(page)).toHaveText(String(STARTING_DECK - 1));

    // Back in the tab, the key must work again rather than be swallowed.
    await page.evaluate(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'd' }));
      window.dispatchEvent(new KeyboardEvent('keyup', { key: 'd' }));
    });

    await expect(deck(page)).toHaveText(String(STARTING_DECK - 2));
  });
});
