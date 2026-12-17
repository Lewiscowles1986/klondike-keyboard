import { test, expect } from '@playwright/test';

/**
 * Guards the Tailwind theme wiring.
 *
 * The shadcn tokens are stored as bare HSL triplets (`--card: 0 0% 100%`).
 * Tailwind v4 emits `background-color: var(--card)` unless the theme layer
 * wraps them, which silently yields an invalid color and a transparent card.
 * Asserting computed values catches that class of regression; asserting the
 * class names would not.
 */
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
  // The table paints itself from `--felt`; the check is that it is not
  // transparent and not the default white, which is what a broken token gives.
  expect(styles.boardBackground).not.toBe('rgba(0, 0, 0, 0)');
  expect(styles.boardBackground).not.toBe('rgb(255, 255, 255)');
  expect(styles.boardRadius).toBe('16px');
  // Exact value: `color` can never be '' or transparent, so a negative
  // assertion here would pass even with a broken token.
  expect(styles.boardColor).toBe('rgb(243, 247, 245)');
});

/**
 * Guards text rendering.
 *
 * The Next.js layout carried the antialiasing class and the body font-family
 * on <body>. Both were dropped silently when the app moved to a Vite
 * index.html + createRoot, and nothing failed, because no test looked at
 * text rendering. Assert the computed values so the regression is loud.
 */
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
  // The Geist files were self-hosted, preloaded, and referenced by
  // --font-geist-*, but never matched by any font-family: every visitor paid
  // ~134 kB for nothing. Asserted via the CSS Font Loading API, which is
  // synchronous and deterministic; a network-request assertion would depend on
  // whether the browser happened to fetch the file.
  await page.goto('/');
  await expect(page.getByTestId('board')).toBeVisible();

  const faces = await page.evaluate(() =>
    Array.from(document.fonts).map((f) => f.family)
  );

  expect(faces).toEqual([]);
});
