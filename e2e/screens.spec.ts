import { test, expect, type Page } from '@playwright/test';

/**
 * The app shell: three screens over one game.
 *
 * These cover what a layout change can break without any single piece looking
 * wrong: the deal surviving a trip to the settings, keys being the board's
 * alone, and the menu existing on a phone where it is most needed.
 */

const board = (page: Page) => page.getByTestId('board');
const app = (page: Page) => page.getByTestId('app');

async function open(page: Page, url = '/') {
  await page.goto(url);
  await expect(board(page)).toBeVisible();
}

/**
 * A scriptable Xbox pad, so the shipped layout has a device to apply to.
 *
 * Bindings are per pad, so a browser with no controller attached correctly
 * shows nothing bound - there is nothing to draw the overlay from.
 */
async function installXboxPad(page: Page) {
  await page.addInitScript(() => {
    const pad = {
      index: 0,
      id: 'Xbox Wireless Controller (STANDARD GAMEPAD)',
      mapping: 'standard',
      connected: true,
      buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })),
      axes: [0, 0, 0, 0],
    };
    Object.defineProperty(navigator, 'getGamepads', {
      configurable: true,
      value: () => [pad],
    });
  });
}

test.describe('screens', () => {
  test('start on the board, deep-link by hash, and follow the back button', async ({ page }) => {
    await page.goto('/#/controllers');
    await expect(app(page)).toHaveAttribute('data-screen', 'controllers');

    await page.getByTestId('nav-desktop-play').click();
    await expect(app(page)).toHaveAttribute('data-screen', 'play');
    await expect(board(page)).toBeVisible();

    await page.goBack();
    await expect(app(page)).toHaveAttribute('data-screen', 'controllers');
  });

  test('keep the deal when visiting another screen and coming back', async ({ page }) => {
    await open(page, '/?resumeSeed=18');

    // A♣ tops column 1; send it to the club foundation.
    await page.keyboard.press('1');
    await page.keyboard.press('f');
    await expect(page.getByTestId('foundation-3').getByTestId('card')).toHaveAttribute(
      'data-card',
      'A♣'
    );

    await page.getByTestId('nav-desktop-settings').click();
    await expect(app(page)).toHaveAttribute('data-screen', 'settings');
    await page.getByTestId('nav-desktop-play').click();

    // The deal is the same one: the board is not remounted into a fresh game.
    await expect(page.getByTestId('foundation-3').getByTestId('card')).toHaveAttribute(
      'data-card',
      'A♣'
    );
  });

  test('show the menu as a bottom bar on a phone', async ({ page }) => {
    // The bar is the only navigation on a phone, so it has to be there and
    // reachable, not merely present in the DOM.
    await page.setViewportSize({ width: 390, height: 844 });
    await open(page);

    await expect(page.getByTestId('nav-mobile')).toBeVisible();
    await expect(page.getByTestId('nav-desktop')).toBeHidden();

    await page.getByTestId('nav-mobile-controllers').click();
    await expect(app(page)).toHaveAttribute('data-screen', 'controllers');

    await page.getByTestId('nav-mobile-play').click();
    await expect(board(page)).toBeVisible();
  });

  test('fit the whole board on a small phone without scrolling sideways', async ({ page }) => {
    // 320px is the narrowest screen still in use, and seven columns have to fit.
    await page.setViewportSize({ width: 320, height: 640 });
    await open(page);

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });
});

test.describe('keys belong to the board', () => {
  test('a digit on a menu screen does not reach the game', async ({ page }) => {
    await open(page, '/?resumeSeed=18');
    await page.getByTestId('nav-desktop-settings').click();

    // `1` would select column 1 on the board. On a menu it must do nothing.
    await page.keyboard.press('1');
    await page.getByTestId('nav-desktop-play').click();

    await expect(page.locator('[data-testid="card"][data-selected="true"]')).toHaveCount(0);
  });
});

test.describe('browser keys', () => {
  test('a bound key has its default suppressed', async ({ page }) => {
    await open(page);
    await expect(board(page)).toBeFocused();

    // `d` would otherwise type nothing, but the assertion that matters is that
    // the event was cancelled: that is what makes a punctuation or arrow key
    // safely bindable.
    const prevented = await page.evaluate(() => {
      const event = new KeyboardEvent('keydown', { key: 'd', bubbles: true, cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    });
    expect(prevented).toBe(true);
  });

  test('Space and the arrow keys cannot scroll the table away', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 640 });
    await open(page);
    await expect(board(page)).toBeFocused();

    const prevented = await page.evaluate(() =>
      [' ', 'ArrowDown', 'ArrowRight', 'PageDown'].map((key) => {
        const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
        window.dispatchEvent(event);
        return event.defaultPrevented;
      })
    );

    expect(prevented).toEqual([true, true, true, true]);
  });

  test('shortcuts and typing are left alone', async ({ page }) => {
    await open(page);

    const results = await page.evaluate(() => {
      const withMeta = new KeyboardEvent('keydown', {
        key: 'd',
        metaKey: true,
        bubbles: true,
        cancelable: true,
      });
      window.dispatchEvent(withMeta);

      // A key pressed while the user is typing belongs to the field.
      const field = document.createElement('input');
      document.body.appendChild(field);
      const inField = new KeyboardEvent('keydown', { key: 'd', bubbles: true, cancelable: true });
      field.dispatchEvent(inField);

      return [withMeta.defaultPrevented, inField.defaultPrevented];
    });

    expect(results).toEqual([false, false]);
  });

  test('Space still activates a focused button', async ({ page }) => {
    await open(page);

    // The toolbar's New Game button is a real button. Claiming Space while it
    // has focus would make the page unusable with a keyboard alone.
    const draw = page.getByTestId('toolbar-draw');
    await draw.focus();

    const prevented = await draw.evaluate((element) => {
      const event = new KeyboardEvent('keydown', {
        key: ' ',
        bubbles: true,
        cancelable: true,
      });
      element.dispatchEvent(event);
      return event.defaultPrevented;
    });

    expect(prevented).toBe(false);
  });
});

test.describe('controller screen', () => {
  test('draws the pad a player picks, and lists what each control is bound to', async ({
    page,
  }) => {
    // A bound pad, so the drawing has something to show. Bindings belong to a
    // device, so with no pad connected there is deliberately nothing bound.
    await installXboxPad(page);
    await page.goto('/#/controllers');
    await expect(page.getByTestId('gamepad-status')).toContainText('Xbox Wireless Controller');

    await page.getByTestId('pad-diagram-xbox-wireless').click();
    await expect(page.getByTestId('pad-overlay')).toHaveAttribute(
      'data-diagram',
      'xbox-wireless'
    );

    // The Xbox layout ships with defaults, so the drawing says what is bound
    // without the player having to read a table.
    const activate = page.locator('[data-input="button:0"]');
    await expect(activate).toHaveAttribute('data-bound', 'true');
    await expect(activate).toHaveAttribute(
      'aria-label',
      'A: Act on focused pile (contextual)'
    );

    await page.getByTestId('pad-diagram-snes-usb').click();
    await expect(page.getByTestId('pad-overlay')).toHaveAttribute('data-diagram', 'snes-usb');
    // The SNES adapter reports its d-pad as axes, not buttons, and the shipped
    // layout steps on axis 0 - so that is the control the drawing must have.
    await expect(page.locator('[data-control="dpad-left"]')).toHaveAttribute(
      'data-input',
      'axis:0:-'
    );
  });

  test('offers the generic grid last, so a pad with no drawing can still be read', async ({
    page,
  }) => {
    // The grid is what a pad without a drawing gets, and it is the only view
    // that names raw button indices. It used to be reachable only by having no
    // profile at all, so choosing a named drawing left no way back to it.
    await installXboxPad(page);
    await page.goto('/#/controllers');
    await page.getByTestId('pad-diagram-xbox-wireless').click();
    await expect(page.getByTestId('pad-overlay')).toHaveAttribute('data-diagram', 'xbox-wireless');

    const tabs = page.locator('[data-testid^="pad-diagram-"]');
    await expect(tabs.last()).toHaveAttribute('data-testid', 'pad-diagram-generic');
    await expect(tabs.last()).toHaveText('Generic');

    await page.getByTestId('pad-diagram-generic').click();
    await expect(page.getByTestId('pad-overlay')).toHaveAttribute('data-diagram', 'generic');
    await expect(page.locator('[data-control="button-0"]')).toHaveAttribute(
      'data-input',
      'button:0'
    );

    // Still a real drawing, so clicking back to the pad works both ways.
    await page.getByTestId('pad-diagram-xbox-wireless').click();
    await expect(page.getByTestId('pad-overlay')).toHaveAttribute('data-diagram', 'xbox-wireless');
  });

  test('a pressed control is reported while it is held', async ({ page }) => {
    await page.addInitScript(() => {
      const pressed = new Set<number>();
      const pad = {
        index: 0,
        id: 'Test Pad (STANDARD GAMEPAD)',
        mapping: 'standard',
        connected: true,
        buttons: Array.from({ length: 16 }, (_, index) => ({
          get pressed() {
            return pressed.has(index);
          },
          get value() {
            return pressed.has(index) ? 1 : 0;
          },
        })),
        axes: [0, 0, 0, 0],
      };
      Object.defineProperty(navigator, 'getGamepads', {
        configurable: true,
        value: () => [pad],
      });
      (window as unknown as { __pad: { press: (i: number) => void } }).__pad = {
        press: (index) => void pressed.add(index),
      };
    });

    await page.goto('/#/controllers');
    await page.getByTestId('pad-overlay').waitFor();

    await page.evaluate(() =>
      (window as unknown as { __pad: { press: (i: number) => void } }).__pad.press(0)
    );

    await expect(page.locator('[data-input="button:0"]')).toHaveAttribute('data-pressed', 'true');
    await expect(page.getByTestId('gamepad-held')).toContainText('Button 0');
  });
});
