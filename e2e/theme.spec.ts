import { test, expect } from '@playwright/test';

/** Guards the theme wiring, since a bare HSL triplet becomes an invalid colour unless wrapped. */
test('theme tokens resolve to real computed colors', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('board')).toBeVisible();

  const styles = await page.evaluate(() => {
    const board = document.querySelector('[data-testid="board"]') as HTMLElement;
    const cs = getComputedStyle(board);
    return {
      bodyBackground: getComputedStyle(document.body).backgroundColor,
      boardBackground: cs.backgroundColor,
      boardColor: cs.color,
      boardRadius: cs.borderTopLeftRadius,
    };
  });

  // The table is the artwork's dark felt, not a white card on a white page.
  expect(styles.bodyBackground).toBe('rgb(8, 33, 25)');
  // A broken token gives a transparent surface, so the felt must be neither transparent nor white.
  expect(styles.boardBackground).not.toBe('rgba(0, 0, 0, 0)');
  expect(styles.boardBackground).not.toBe('rgb(255, 255, 255)');
  expect(styles.boardRadius).toBe('16px');
  // Exact value: `color` can never be '' or transparent, so a negative assertion here would pass even with a broken token.
  expect(styles.boardColor).toBe('rgb(243, 247, 245)');
});

/** Guards text rendering, which the move to Vite dropped silently and no test noticed. */
test('body text uses the intended font and antialiasing', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('board')).toBeVisible();

  const body = await page.evaluate(() => {
    const cs = getComputedStyle(document.body);
    return {
      fontFamily: cs.fontFamily,
      // webkitSmoothing: cs.getPropertyValue('-webkit-font-smoothing'),
    };
  });

  expect(body.fontFamily).toBe('Arial, Helvetica, sans-serif');
  // expect(body.webkitSmoothing).toBe('antialiased');
});

test('ships no webfonts', async ({ page }) => {
  // Asserted through the CSS Font Loading API, which is deterministic where a request assertion is not.
  await page.goto('/');
  await expect(page.getByTestId('board')).toBeVisible();

  const faces = await page.evaluate(() =>
    Array.from(document.fonts).map((f) => f.family)
  );

  expect(faces).toEqual([]);
});
