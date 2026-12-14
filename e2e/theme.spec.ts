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
  // Any invalid color computes to the initial value rather than the token.
  expect(styles.boardColor).not.toBe('');
  expect(styles.boardColor).not.toBe('rgba(0, 0, 0, 0)');
});
