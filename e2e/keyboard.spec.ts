import { test, expect, type BrowserContext, type Page } from '@playwright/test';

/** Focus on load, focus after a tab switch, and keyboard play after a click; the tab switch needs CDP. */

const TOTAL_CARDS = 52;
const TABLEAU_CARDS = 28; // 1+2+3+4+5+6+7
const STARTING_DECK = TOTAL_CARDS - TABLEAU_CARDS;

const board = (page: Page) => page.getByTestId('board');
const deck = (page: Page) => page.getByTestId('deck');
const newGameButton = (page: Page) => page.getByRole('button', { name: 'New Game' });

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

/** Sends a key to whatever currently has focus, as a real user would. */
async function pressKey(page: Page, key: string) {
  await page.keyboard.press(key);
}

async function setVisibility(page: Page, state: 'visible' | 'hidden') {
  await page.evaluate((visibilityState) => {
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => visibilityState,
    });
    document.dispatchEvent(new Event('visibilitychange'));
  }, state);
}

/** The event sequence a browser produces when the user switches away. */
async function leaveTab(page: Page) {
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await setVisibility(page, 'hidden');
}

/** The event sequence a browser produces when the user comes back. */
async function returnToTab(page: Page) {
  await setVisibility(page, 'visible');
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
}

/** A real second tab and a focus switch; returns `null` when the browser cannot move focus. */
async function realTabSwitcher(page: Page) {
  const other = await page.context().newPage();
  await other.goto('about:blank');

  const game = await page.context().newCDPSession(page);
  const otherCdp = await page.context().newCDPSession(other);
  await game.send('Emulation.setFocusEmulationEnabled', { enabled: false });
  await otherCdp.send('Emulation.setFocusEmulationEnabled', { enabled: false });

  const focused = () => page.evaluate(() => document.hasFocus());

  // A real switch away; the headless shell reports focus as constant, so this never resolves there.
  await otherCdp.send('Page.bringToFront');
  try {
    await expect.poll(focused, { timeout: 1500 }).toBe(false);
  } catch {
    await other.close();
    return null;
  }

  return {
    switchAway: async () => {
      await otherCdp.send('Page.bringToFront');
      await expect.poll(focused, { timeout: 2000 }).toBe(false);
    },
    switchBack: async () => {
      await game.send('Page.bringToFront');
      await expect.poll(focused, { timeout: 2000 }).toBe(true);
    },
    close: () => other.close(),
  };
}

/** Skips the test when the browser has no CDP, probing the capability rather than the name. */
async function skipWithoutCdp(context: BrowserContext, page: Page) {
  test.skip(
    !(await supportsCdp(context, page)),
    'CDP tab switching is Chromium-only; this case is covered on Chromium.'
  );
}

async function supportsCdp(context: BrowserContext, page: Page): Promise<boolean> {
  try {
    await context.newCDPSession(page);
    return true;
  } catch {
    // Playwright throws "CDP session is only available in Chromium".
    return false;
  }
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
      // A second keydown with no intervening keyup means the browser never saw the release, so it must not count as another press.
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

test.describe('real tab switching', () => {
  test('keys work after switching to a real second tab and coming back', async ({
    page,
    context,
  }) => {
    await skipWithoutCdp(context, page);

    await openGame(page);

    // DOM focus is parked off the board first, or this would pass even if keys needed element focus.
    await page.mouse.click(5, 400);
    await expect(board(page)).not.toBeFocused();

    const tabs = await realTabSwitcher(page);
    if (!tabs) {
      test.skip(
        true,
        'This browser cannot move focus between tabs under automation ' +
          '(the headless shell reports document.hasFocus() as a constant true).'
      );
      return;
    }

    try {
      await tabs.switchAway();
      await tabs.switchBack();
    } finally {
      await tabs.close();
    }

    await pressKey(page, 'd');
    await expect(deck(page)).toHaveText(String(STARTING_DECK - 1));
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
});

test.describe('returning to the tab', () => {
  test('switching away and back reclaims focus that was left on the page body', async ({
    page,
  }) => {
    await openGame(page);

    // Clicking a dead area moves focus to <body>, which is the case that must reclaim it on return.
    await page.mouse.click(5, 400);
    await expect(board(page)).not.toBeFocused();

    await leaveTab(page);
    await returnToTab(page);

    await expect(board(page)).toBeFocused();
    await pressKey(page, 'd');
    await expect(deck(page)).toHaveText(String(STARTING_DECK - 1));
  });

  test('a simple switch away and back leaves keys working', async ({ page }) => {
    await openGame(page);
    await expect(board(page)).toBeFocused();

    await leaveTab(page);
    await returnToTab(page);

    await expect(board(page)).toBeFocused();
    await pressKey(page, 'd');
    await expect(deck(page)).toHaveText(String(STARTING_DECK - 1));
  });

  test('a window that loses and regains focus leaves keys working', async ({ page }) => {
    await openGame(page);

    await page.evaluate(() => window.dispatchEvent(new Event('blur')));
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));

    await pressKey(page, 'd');
    await expect(deck(page)).toHaveText(String(STARTING_DECK - 1));
  });

  test('a key held as the tab is left does not stay stuck on return', async ({ page }) => {
    await openGame(page);

    // Press and hold, then switch away before releasing: the keyup is never delivered, so without an explicit reset the key would stay "down".
    await page.evaluate(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'd' })));
    await leaveTab(page);
    await returnToTab(page);

    await pressKey(page, 'd');
    await expect(deck(page)).toHaveText(String(STARTING_DECK - 2));
  });

  test('does not steal focus back from a control that has it', async ({ page }) => {
    await openGame(page);

    await newGameButton(page).focus();
    await leaveTab(page);
    await returnToTab(page);

    await expect(newGameButton(page)).toBeFocused();
  });
});

test.describe('input survives pointer interaction', () => {
  // The listener is global, so input that moves back to a focused element fails here.
  test('clicking a dead area of the page still leaves keys working', async ({ page }) => {
    await openGame(page);

    await page.mouse.click(5, 400);
    await expect(board(page)).not.toBeFocused();

    await pressKey(page, 'd');
    await expect(deck(page)).toHaveText(String(STARTING_DECK - 1));
  });

  test('clicking a tableau card still leaves keys working', async ({ page }) => {
    await openGame(page);

    await page.locator('[data-testid="tableau-0"] [data-testid="card"]').first().click();

    await pressKey(page, 'd');
    await expect(deck(page)).toHaveText(String(STARTING_DECK - 1));
  });

  test('clicking the deck still leaves keys working', async ({ page }) => {
    await openGame(page);

    await deck(page).click();

    await pressKey(page, 'd');
    await expect(deck(page)).toHaveText(String(STARTING_DECK - 2));
  });

  test('clicking a button still leaves keys working', async ({ page }) => {
    await openGame(page);

    await newGameButton(page).click();
    await expect(newGameButton(page)).toBeFocused();

    await pressKey(page, 'd');
    await expect(deck(page)).toHaveText(String(STARTING_DECK - 1));
  });

  test('tabbing to a button still leaves keys working', async ({ page }) => {
    await openGame(page);

    await pressKey(page, 'Tab');
    await expect(newGameButton(page)).not.toBeFocused();
    await expect(page.locator(':focus')).not.toBe(board(page));

    await pressKey(page, 'd');
    await expect(deck(page)).toHaveText(String(STARTING_DECK - 1));
  });
});

