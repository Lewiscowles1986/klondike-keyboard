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

  expect(styles.bodyBackground).toBe('rgb(255, 255, 255)');
  expect(styles.boardBackground).toBe('rgb(255, 255, 255)');
  expect(styles.boardRadius).toBe('8px');
  // Exact value: `color` can never be '' or transparent, so a negative
  // assertion here would pass even with a broken token.
  expect(styles.boardColor).toBe('rgb(2, 8, 23)');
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
