import { test, expect, type Page } from '@playwright/test';

/** Writes `docs/assets/screenshots` via `npm run docs:screenshots`; the deal is seeded, so prose and image agree. */

const SHOTS = 'docs/assets/screenshots';

type Screen = 'controllers' | 'settings';

async function openSeeded(page: Page, seed: number) {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(`/?resumeSeed=${seed}`);
  await expect(page.getByTestId('board')).toBeVisible();
}

/** Reaches a screen the way a player does, by clicking the tab, so the image shows that journey. */
async function openScreen(page: Page, seed: number, screen: Screen) {
  await openSeeded(page, seed);
  await page.getByTestId(`nav-desktop-${screen}`).click();
  await expect(page.getByTestId('app')).toHaveAttribute('data-screen', screen);
}

async function openPhone(page: Page, seed: number) {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/?resumeSeed=${seed}`);
  await expect(page.getByTestId('board')).toBeVisible();
}

/** Every capture settles transitions first, or a colour change can land mid-animation. */
async function capture(page: Page, file: string, fullPage = false) {
  await page.screenshot({ path: `${SHOTS}/${file}`, fullPage, animations: 'disabled' });
}

test('the board', async ({ page }) => {
  await openSeeded(page, 18);
  await capture(page, 'board.png');
});

test('the board with a card selected', async ({ page }) => {
  await openSeeded(page, 18);
  await page.getByTestId('board').focus();
  await page.keyboard.press('1');
  await capture(page, 'selection.png');
});

test('the board on a phone', async ({ page }) => {
  await openPhone(page, 18);
  await capture(page, 'phone.png');
});

test('the controllers screen', async ({ page }) => {
  await openScreen(page, 18, 'controllers');
  await expect(page.getByTestId('gamepad-controls')).toBeVisible();
  await capture(page, 'controllers.png', true);
});

test('the controllers screen with an Xbox pad', async ({ page }) => {
  await page.addInitScript(() => {
    const pad = {
      index: 0,
      id: 'Xbox Wireless Controller (STANDARD GAMEPAD)',
      mapping: 'standard',
      connected: true,
      buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })),
      axes: [0, 0, 0, 0],
    };
    Object.defineProperty(navigator, 'getGamepads', { configurable: true, value: () => [pad] });
  });

  await openScreen(page, 18, 'controllers');
  await expect(page.getByTestId('pad-overlay')).toHaveAttribute('data-diagram', 'xbox-wireless');
  await capture(page, 'controllers-xbox.png', true);
});

test('the settings screen', async ({ page }) => {
  await openScreen(page, 18, 'settings');
  await expect(page.getByTestId('deal-seed')).toHaveText(/resumeSeed=18\b/);
  await capture(page, 'settings.png', true);
});
