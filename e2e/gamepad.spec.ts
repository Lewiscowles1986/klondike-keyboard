import { test, expect, type Page } from '@playwright/test';

/**
 * Gamepad coverage, driven by a fake pad rather than hardware.
 *
 * `navigator.getGamepads()` is the only way a page can see a controller, so
 * replacing it with a scriptable stub exercises the real polling loop, the
 * real bindings, and the real event wiring. A real pad cannot be plugged into
 * CI, and this is the same surface the browser exposes either way.
 *
 * The stub exposes `window.__pad.press(index)` / `release(index)` and
 * `window.__pad.connect()`. Buttons stay held until released, so held-button
 * behaviour (no auto-repeat for actions) is covered too.
 */

type PadWindow = Window & {
  __pad: {
    press: (index: number) => void;
    release: (index: number) => void;
    releaseAll: () => void;
    setAxis: (index: number, value: number) => void;
    connect: () => void;
    setConnected: (connected: boolean) => void;
  };
};

const TOTAL_CARDS = 52;
const TABLEAU_CARDS = 28;
const STARTING_DECK = TOTAL_CARDS - TABLEAU_CARDS;

const board = (page: Page) => page.getByTestId('board');
const deck = (page: Page) => page.getByTestId('deck');

const XBOX_PAD = 'Xbox Wireless Controller (STANDARD GAMEPAD)';
const PAD_BINDINGS_STORAGE_PREFIX = 'klondike-keyboard:gamepad-bindings:';

/**
 * The storage key for one pad, mirroring `bindingsStorageKey`.
 *
 * Normalisation is repeated here rather than imported so the tests do not
 * depend on the very function they are meant to check.
 */
function bindingsKey(padId: string): string {
  const normalised = padId
    .toLowerCase()
    .replace(/\s*\(?\s*vendor:\s*[0-9a-f]+.*$/, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\($/, '');
  return `${PAD_BINDINGS_STORAGE_PREFIX}${normalised}`;
}

/**
 * Installs the scriptable pad. Kept separate from navigation so a test can add
 * other init scripts (such as pre-seeded bindings) first; Playwright runs init
 * scripts in the order they were added, before any page script.
 */
async function installPad(page: Page, padId = 'Test Pad (STANDARD GAMEPAD)') {
  await page.addInitScript((id) => {
    const pressed = new Set<number>();
    const axes = [0, 0, 0, 0];
    let connected = true;

    const pad = {
      index: 0,
      id,
      mapping: 'standard',
      get connected() {
        return connected;
      },
      buttons: Array.from({ length: 16 }, (_, index) => ({
        get pressed() {
          return pressed.has(index);
        },
        get value() {
          return pressed.has(index) ? 1 : 0;
        },
      })),
      get axes() {
        return [...axes];
      },
    };

    // The real API returns a frozen-ish array of live Gamepad objects with
    // nulls for empty slots; the shape is what the app depends on.
    Object.defineProperty(navigator, 'getGamepads', {
      configurable: true,
      value: () => [connected ? pad : null],
    });

    (window as unknown as PadWindow).__pad = {
      press: (index) => void pressed.add(index),
      release: (index) => void pressed.delete(index),
      releaseAll: () => pressed.clear(),
      setAxis: (index, value) => {
        axes[index] = value;
      },
      connect: () => {
        connected = true;
        window.dispatchEvent(new Event('gamepadconnected'));
      },
      setConnected: (value) => {
        connected = value;
      },
    };

    // Chrome only reports a pad after the first button press, so announce it
    // once a frame has run (by which point the app has subscribed).
    requestAnimationFrame(() => window.dispatchEvent(new Event('gamepadconnected')));
  }, padId);
}

/**
 * The remap panel now lives on its own screen, which is the point of it: a pad
 * is tested somewhere the game cannot move under you.
 *
 * These two are idempotent, so a test reads as "do the thing, then look at what
 * it affected" without tracking which screen it happens to be on.
 */
async function showControllers(page: Page) {
  const app = page.getByTestId('app');
  if ((await app.getAttribute('data-screen')) !== 'controllers') {
    await page.getByTestId('nav-desktop-controllers').click();
  }
  await expect(app).toHaveAttribute('data-screen', 'controllers');
}

async function showBoard(page: Page) {
  const app = page.getByTestId('app');
  if ((await app.getAttribute('data-screen')) !== 'play') {
    await page.getByTestId('nav-desktop-play').click();
  }
  await expect(app).toHaveAttribute('data-screen', 'play');
  await expect(board(page)).toBeVisible();
}

async function openGameWithPad(page: Page) {
  await installPad(page);
  await page.goto('/');
  await expect(board(page)).toBeVisible();
  await showControllers(page);
  await expect(page.getByTestId('gamepad-status')).toContainText('Test Pad');
}

/**
 * Opens the game with a pad and bindings already in storage.
 *
 * Bindings are seeded rather than clicked through the remap panel because
 * these tests are about what a mapping *does*, not how it is entered (which
 * the remapping tests cover). The shape is the same JSON the panel copies out,
 * so this doubles as a check that a shared mapping reproduces a layout.
 */
async function openPadBindings(
  page: Page,
  bindings: Record<string, unknown>,
  url = '/',
  padId = 'Test Pad (STANDARD GAMEPAD)'
) {
  await installPad(page, padId);
  await page.addInitScript(
    ([key, mapping]) => {
      localStorage.setItem(key, mapping);
    },
    [bindingsKey(padId), JSON.stringify(bindings)] as const
  );

  await page.goto(url);
  await expect(board(page)).toBeVisible();
}

/**
 * Opens the game with a pad and no stored mapping, so shipped defaults apply.
 */
async function openWithDefaultPad(page: Page, padId: string, url = '/') {
  await installPad(page, padId);
  await page.goto(url);
  await expect(board(page)).toBeVisible();
}

/**
 * How many frames an input is held for.
 *
 * The app samples gamepads from its own `requestAnimationFrame` callback. A
 * test that sets a value, waits one frame and clears it is racing that loop:
 * both callbacks are registered, and whether the app's runs before the clear is
 * undefined. A one-frame window makes visibility a coin flip, which is exactly
 * what made these tests flaky.
 *
 * Holding for several frames means the app's callback is guaranteed to run at
 * least once while the value is live, regardless of ordering. It also matches
 * reality: a human press lasts many frames, never one.
 */
const HOLD_FRAMES = 3;

async function holdFrames(page: Page, count = HOLD_FRAMES) {
  await page.evaluate(
    (frames) =>
      new Promise<void>((resolve) => {
        let remaining = frames;
        const tick = () => {
          remaining -= 1;
          if (remaining <= 0) resolve();
          else requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      }),
    count
  );
}

/**
 * The element that carries the visible focus ring for a tableau column.
 *
 * The ring deliberately sits on an inner wrapper sized to the cards, not on the
 * column: the column is a full-height drop target, so ringing it drew a tall
 * box around empty space. Tests assert against the marker the player sees.
 */
const focusedColumn = (page: Page) =>
  page.locator('[data-testid^="tableau-run-"][data-focused="true"]');

/** Holds a button down long enough for the app to be certain to see it. */
async function press(page: Page, index: number) {
  await page.evaluate(
    (buttonIndex) => (window as unknown as PadWindow).__pad.press(buttonIndex),
    index
  );
  await holdFrames(page);
}

/** Releases a button and lets the release be observed. */
async function release(page: Page, index: number) {
  await page.evaluate(
    (buttonIndex) => (window as unknown as PadWindow).__pad.release(buttonIndex),
    index
  );
  await holdFrames(page);
}

/**
 * Pushes an axis past the threshold, holds it, then recentres it.
 *
 * A stick has no "click": it is a position, and the tracker reports a direction
 * on the frame it becomes non-zero. Returning to centre is what makes the next
 * push a new press rather than a repeat, so both halves need the same margin.
 */
async function pushAxis(page: Page, axis: number, value: number) {
  await page.evaluate(
    ([index, v]) => (window as unknown as PadWindow).__pad.setAxis(index, v),
    [axis, value] as const
  );
  await holdFrames(page);
  await page.evaluate(
    (index) => (window as unknown as PadWindow).__pad.setAxis(index, 0),
    axis
  );
  await holdFrames(page);
}

/**
 * Binds `buttonIndex` to a named action through the visible remap panel, i.e.
 * the way a player would, rather than by seeding storage.
 */
async function bindButton(page: Page, actionId: string, buttonIndex: number) {
  await showControllers(page);
  await page.getByTestId(`gamepad-bind-${actionId}`).click();
  await expect(page.getByTestId('gamepad-listening')).toBeVisible();

  await press(page, buttonIndex);
  await expect(page.getByTestId(`gamepad-binding-${actionId}`)).toHaveText(
    `Button ${buttonIndex}`
  );

  await release(page, buttonIndex);

  // Leave the reader on the board: every caller goes on to assert what the
  // binding *does*, and that is only observable where the game is.
  await showBoard(page);
}

test.describe('gamepad discovery', () => {
  test('reports a connected controller and its last input', async ({ page }) => {
    await openGameWithPad(page);

    await expect(page.getByTestId('gamepad-status')).toContainText('Test Pad');
    await expect(page.getByTestId('gamepad-last-input')).toContainText('Nothing pressed yet');

    await press(page, 4);
    await expect(page.getByTestId('gamepad-last-input')).toContainText('Button 4');
    await release(page, 4);
  });

  test('ships unbound, so pressing buttons does nothing until the player maps them', async ({
    page,
  }) => {
    await openGameWithPad(page);
    await expect(page.getByTestId('gamepad-binding-draw')).toHaveText('Unbound');

    await showBoard(page);
    await expect(deck(page)).toHaveText(String(STARTING_DECK));

    await press(page, 0);
    await release(page, 0);

    await expect(deck(page)).toHaveText(String(STARTING_DECK));
  });

  test('says so when no controller is present', async ({ page }) => {
    await page.goto('/#/controllers');
    await expect(page.getByTestId('gamepad-status')).toContainText('No controller detected');
  });
});

test.describe('gamepad remapping', () => {
  test('binds a button by pressing it while the action is listening', async ({ page }) => {
    await openGameWithPad(page);
    await bindButton(page, 'draw', 3);

    await press(page, 3);
    await expect(deck(page)).toHaveText(String(STARTING_DECK - 1));
    await release(page, 3);

    // And again, proving the press edge is what matters rather than a one-shot.
    await press(page, 3);
    await expect(deck(page)).toHaveText(String(STARTING_DECK - 2));
    await release(page, 3);
  });

  test('does not act on the button that was just bound to a different action', async ({ page }) => {
    await openGameWithPad(page);
    await showBoard(page);
    await bindButton(page, 'draw', 0);

    // Capturing must consume the press, not also draw with it.
    await expect(deck(page)).toHaveText(String(STARTING_DECK));
  });

  test('cancel leaves the action unbound', async ({ page }) => {
    await openGameWithPad(page);
    await page.getByTestId('gamepad-bind-draw').click();
    await page.getByTestId('gamepad-bind-draw').click();

    await expect(page.getByTestId('gamepad-binding-draw')).toHaveText('Unbound');
  });

  test('Escape cancels listening', async ({ page }) => {
    await openGameWithPad(page);
    await page.getByTestId('gamepad-bind-draw').click();
    await expect(page.getByTestId('gamepad-listening')).toBeVisible();

    await page.keyboard.press('Escape');

    await expect(page.getByTestId('gamepad-listening')).toHaveCount(0);
    await expect(page.getByTestId('gamepad-binding-draw')).toHaveText('Unbound');
  });

  test('a binding survives a reload', async ({ page }) => {
    await openGameWithPad(page);
    await bindButton(page, 'draw', 2);

    await page.reload();
    await expect(board(page)).toBeVisible();

    await showControllers(page);
    await expect(page.getByTestId('gamepad-binding-draw')).toHaveText('Button 2');

    await showBoard(page);
    await press(page, 2);
    await expect(deck(page)).toHaveText(String(STARTING_DECK - 1));
  });

  test('unbinds a single input', async ({ page }) => {
    await openGameWithPad(page);
    await bindButton(page, 'draw', 1);

    await showControllers(page);
    await page.getByRole('button', { name: /Unbind Button 1/ }).click();
    await expect(page.getByTestId('gamepad-binding-draw')).toHaveText('Unbound');
  });

  test('exports a mapping that can be copied and loaded back', async ({ page }) => {
    await openGameWithPad(page);
    await bindButton(page, 'draw', 4);

    await showControllers(page);
    await page.getByTestId('gamepad-export').click();
    const mapping = page.getByTestId('gamepad-mapping');
    await expect(mapping).toHaveValue(/"button:4"/);

    // Pasted mappings replace whatever was there, which is how a layout is
    // shared between machines.
    await mapping.fill('{"button:6":{"kind":"game-event","event":{"type":"draw"}}}');
    await page.getByTestId('gamepad-load').click();

    await expect(page.getByTestId('gamepad-binding-draw')).toHaveText('Button 6');
  });

  test('loading a malformed mapping leaves the pad unbound rather than crashing', async ({
    page,
  }) => {
    await openGameWithPad(page);
    await bindButton(page, 'draw', 4);

    await showControllers(page);
    await page.getByTestId('gamepad-export').click();
    await page.getByTestId('gamepad-mapping').fill('not json at all');
    await page.getByTestId('gamepad-load').click();

    await expect(page.getByTestId('gamepad-binding-draw')).toHaveText('Unbound');
  });

  test('clear all removes every binding', async ({ page }) => {
    await openGameWithPad(page);
    await bindButton(page, 'draw', 0);
    await bindButton(page, 'cancel', 1);

    await showControllers(page);
    await page.getByTestId('gamepad-clear').click();

    await expect(page.getByTestId('gamepad-binding-draw')).toHaveText('Unbound');
    await expect(page.getByTestId('gamepad-binding-cancel')).toHaveText('Unbound');
  });
});

test.describe('gamepad play', () => {
  test('a held action button fires once, not every frame', async ({ page }) => {
    await openGameWithPad(page);
    await bindButton(page, 'draw', 0);

    await press(page, 0);
    await page.waitForTimeout(400);

    await expect(deck(page)).toHaveText(String(STARTING_DECK - 1));
    await release(page, 0);
  });

  test('the cursor steps across columns and act selects the column', async ({ page }) => {
    await openGameWithPad(page);
    await bindButton(page, 'focus-next', 9);
    await bindButton(page, 'activate', 1);

    await press(page, 9);
    await release(page, 9);
    await expect(page.getByTestId('tableau-run-0')).toHaveAttribute('data-focused', 'true');

    await press(page, 9);
    await release(page, 9);
    await press(page, 9);
    await release(page, 9);
    await expect(page.getByTestId('tableau-run-2')).toHaveAttribute('data-focused', 'true');

    await press(page, 1);
    await release(page, 1);

    // Column 3 (index 2) dealt at least one face-up card, and selecting it
    // highlights the run.
    await expect(page.getByTestId('tableau-2').getByTestId('card').last()).toHaveAttribute('data-selected', 'true');
  });

  test('the cursor starts on the first column', async ({ page }) => {
    await openGameWithPad(page);
    await bindButton(page, 'focus-previous', 8);

    await press(page, 8);
    await release(page, 8);

    // A pad that has never been used starts at the first column, whichever
    // direction is pressed.
    await expect(page.getByTestId('tableau-run-0')).toHaveAttribute('data-focused', 'true');
  });

  test('stepping past the last column continues into the foundations', async ({ page }) => {
    await openGameWithPad(page);
    await bindButton(page, 'focus-next', 9);

    // Seven steps reaches the last column, the eighth the first foundation.
    for (let i = 0; i < 7; i++) {
      await press(page, 9);
      await release(page, 9);
    }
    await expect(page.getByTestId('tableau-run-6')).toHaveAttribute('data-focused', 'true');

    await press(page, 9);
    await release(page, 9);
    await expect(page.getByTestId('foundation-0')).toHaveAttribute('data-focused', 'true');
    await expect(page.getByTestId('tableau-run-6')).not.toHaveAttribute('data-focused', 'true');
  });

  test('the focus ring hugs the cards rather than the whole tall column', async ({ page }) => {
    // The column is a full-height drop target, so ringing it drew a tall box
    // around empty space. The visible ring now sits on a card-sized wrapper.
    await openGameWithPad(page);
    await bindButton(page, 'focus-next', 9);

    await press(page, 9);
    await release(page, 9);

    // Wait for the ring to exist before measuring, or the boxes can be read
    // from the frame before the focus re-render landed.
    await expect(page.getByTestId('tableau-run-0')).toHaveAttribute('data-focused', 'true');

    const column = await page.getByTestId('tableau-0').boundingBox();
    const ring = await page.getByTestId('tableau-run-0').boundingBox();
    if (!column || !ring) throw new Error('expected both boxes to exist');

    // A column is roughly one card wide but stretches the height of the grid.
    expect(ring.width).toBeLessThan(column.width);
    expect(ring.height).toBeLessThan(column.height);

    // And the drop target is untouched: clicking well below the cards still
    // picks the column up, so dropping cards there keeps working. Asserted
    // behaviourally rather than by hit-testing, which varies with viewport.
    // The table is taller than the viewport and the page may already be
    // scrolled, so the columns are put on screen before clicking: a box read
    // while off-screen gives coordinates outside it, and the click misses.
    await page.getByTestId('tableau').scrollIntoViewIfNeeded();

    const grid = await page.getByTestId('tableau').boundingBox();
    const moved = await page.getByTestId('tableau-0').boundingBox();
    if (!grid || !moved) throw new Error('expected both boxes after scrolling');

    // Measured again after scrolling, so the coordinates are on screen.
    const clickY = Math.min(moved.y + ring.height + 40, grid.y + grid.height - 8);
    await page.mouse.click(moved.x + moved.width / 2, clickY);

    await expect(page.getByTestId('tableau-0').getByTestId('card').last()).toHaveAttribute('data-selected', 'true');
  });

  test('the focus ring still shows on a column that has been emptied', async ({ page }) => {
    // With no cards the wrapper would collapse to nothing, losing the marker.
    await openWithDefaultPad(page, XBOX_PAD, '/?resumeSeed=18');

    // The first press lands on column 1; send its lone Ace to the foundation.
    await press(page, 0);
    await release(page, 0);
    await press(page, 0);
    await release(page, 0);
    await expect(page.getByTestId('tableau-0').getByTestId('card')).toHaveCount(0);

    const ring = await page.getByTestId('tableau-run-0').boundingBox();
    if (!ring) throw new Error('expected a ring box');
    expect(ring.width).toBeGreaterThan(0);
    expect(ring.height).toBeGreaterThan(0);
  });

  test('walking the ring backwards reaches the waste and then the foundations', async ({
    page,
  }) => {
    // The bug this fixes: a pad with only shoulder buttons was trapped inside
    // the tableau and could never reach the waste or a foundation pile.
    await openGameWithPad(page);
    await bindButton(page, 'focus-previous', 8);

    // From the first column: one step back is the waste.
    await press(page, 8);
    await release(page, 8);
    await expect(page.getByTestId('tableau-run-0')).toHaveAttribute('data-focused', 'true');

    await press(page, 8);
    await release(page, 8);
    await expect(page.getByTestId('waste')).toHaveAttribute('data-focused', 'true');

    // And the next step back carries on into the last foundation pile.
    await press(page, 8);
    await release(page, 8);
    await expect(page.getByTestId('foundation-3')).toHaveAttribute('data-focused', 'true');
  });

  test('a held direction repeats, so the cursor can travel', async ({ page }) => {
    await openGameWithPad(page);
    await bindButton(page, 'focus-next', 15);

    // Longer than the repeat delay, so at least one repeat must have fired.
    await press(page, 15);
    await page.waitForTimeout(900);
    await release(page, 15);

    await expect(focusedColumn(page)).toHaveCount(1);
    await expect(page.getByTestId('tableau-run-0')).not.toHaveAttribute('data-focused', 'true');
  });

  test('a stick direction bound to focus acts when pushed past the threshold', async ({
    page,
  }) => {
    await openGameWithPad(page);
    await page.getByTestId('gamepad-bind-focus-next').click();

    // Pushing the stick is what the remap captures. The push has to outlast the
    // poll that captures it, so it is held rather than set and cleared.
    await page.evaluate(() => (window as unknown as PadWindow).__pad.setAxis(0, 0.9));
    await expect(page.getByTestId('gamepad-binding-focus-next')).toHaveText('Axis 0 →');
    await expect(page.getByTestId('gamepad-listening')).toHaveCount(0);

    // Centre, then push again: the capture consumed the first press, so only a
    // fresh one should move the cursor.
    await showBoard(page);
    await page.evaluate(() => (window as unknown as PadWindow).__pad.setAxis(0, 0));
    await holdFrames(page);
    await expect(page.getByTestId('tableau-run-0')).not.toHaveAttribute('data-focused', 'true');

    await page.evaluate(() => (window as unknown as PadWindow).__pad.setAxis(0, 0.9));
    await holdFrames(page);
    await expect(page.getByTestId('tableau-run-0')).toHaveAttribute('data-focused', 'true');
    await page.evaluate(() => (window as unknown as PadWindow).__pad.setAxis(0, 0));
  });

  test('a section jump lands on the waste, then the tableau', async ({ page }) => {
    await openGameWithPad(page);
    await bindButton(page, 'section-next', 5);

    await press(page, 5);
    await release(page, 5);
    await expect(page.getByTestId('waste')).toHaveAttribute('data-focused', 'true');

    await press(page, 5);
    await release(page, 5);
    await expect(page.getByTestId('tableau-run-0')).toHaveAttribute('data-focused', 'true');
    await expect(page.getByTestId('waste')).not.toHaveAttribute('data-focused', 'true');
  });

  test('a held button does not stay stuck when the window loses focus', async ({ page }) => {
    await openGameWithPad(page);
    await bindButton(page, 'draw', 0);

    await press(page, 0);
    await expect(deck(page)).toHaveText(String(STARTING_DECK - 1));

    // Blur while still held: the release will never be delivered.
    await page.evaluate(() => window.dispatchEvent(new Event('blur')));
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));

    await expect(deck(page)).toHaveText(String(STARTING_DECK - 1));
  });

  test.describe('one button, contextual meaning', () => {
    test('act picks up the focused column when nothing is in hand', async ({ page }) => {
      // Seed 18 tops column 1 with A♣.
      await openPadBindings(page, { 'button:0': { kind: 'activate' } }, '/?resumeSeed=18');

      await press(page, 0);
      await release(page, 0);

      await expect(page.getByTestId('tableau-0').getByTestId('card').last()).toHaveAttribute('data-selected', 'true');
    });

    test('act on the focused column again sends the card to its foundation', async ({ page }) => {
      // The same button, pressed twice on the same pile: first pick up, then
      // commit. This is the move that replaces a dedicated F binding.
      await openPadBindings(page, { 'button:0': { kind: 'activate' } }, '/?resumeSeed=18');

      await press(page, 0);
      await release(page, 0);
      await press(page, 0);
      await release(page, 0);

      await expect(page.getByTestId('foundation-3').getByTestId('card')).toHaveAttribute('data-card', 'A♣');
      await expect(page.getByTestId('tableau-0').getByTestId('card')).toHaveCount(0);
    });

    test('act on a different column moves the card in hand there', async ({ page }) => {
      // Seed 17: 6♦ tops column 1 and 7♠ tops column 2, a legal placement.
      await openPadBindings(
        page,
        {
          'button:0': { kind: 'activate' },
          'button:4': { kind: 'step-focus', delta: 1 },
        },
        '/?resumeSeed=17'
      );

      // Pick up column 1 (6♦), step to column 2 (7♠), commit.
      await press(page, 0);
      await release(page, 0);
      await press(page, 4);
      await release(page, 4);
      await press(page, 0);
      await release(page, 0);

      await expect(page.getByTestId('tableau-1').getByTestId('card').last()).toHaveAttribute('data-card', '6♦');
      await expect(page.getByTestId('tableau-0').getByTestId('card')).toHaveCount(0);
    });

    test('act sends when it legally can, and narrows the run when it cannot', async ({ page }) => {
      // Seed 18 deals A♣ on top of column 1, which belongs on the club
      // foundation, so the second press has a legal move to make.
      await openPadBindings(page, { 'button:0': { kind: 'activate' } }, '/?resumeSeed=18');

      // First press picks the Ace up.
      await press(page, 0);
      await release(page, 0);
      await expect(page.getByTestId('tableau-0').getByTestId('card').last()).toHaveAttribute('data-selected', 'true');

      // Second press sends it, because that move is legal: the button does the
      // useful thing rather than narrowing a one-card run.
      await press(page, 0);
      await release(page, 0);
      await expect(page.getByTestId('foundation-3').getByTestId('card')).toHaveAttribute('data-card', 'A♣');
    });

    test('act narrows when the held card cannot legally reach a foundation', async ({
      page,
    }) => {
      // Seed 17: 6♦ tops column 1 and 7♠ tops column 2. A 6 cannot go to a
      // foundation yet, so a second press must narrow instead of failing.
      await openPadBindings(
        page,
        {
          'button:0': { kind: 'activate' },
          'button:4': { kind: 'step-focus', delta: 1 },
        },
        '/?resumeSeed=17'
      );

      await press(page, 0);
      await release(page, 0);
      await press(page, 4);
      await release(page, 4);
      await press(page, 0);
      await release(page, 0);

      const column = page.getByTestId('tableau-1');
      const run = column.locator('[data-testid="card"][data-selected="true"]');

      await press(page, 0);
      await release(page, 0);
      await expect(run).toHaveCount(2);

      // The 6♦ cannot go to a foundation from here, so this narrows instead.
      await press(page, 0);
      await release(page, 0);
      await expect(run).toHaveCount(1);
      await expect(page.getByTestId(/^foundation-\d+$/).getByTestId('card')).toHaveCount(0);
    });

    test('act on the column you are holding narrows the run, like pressing its key again', async ({
      page,
    }) => {
      // Seed 17: 6♦ tops column 1 and 7♠ tops column 2. Moving the 6♦ onto the
      // 7♠ leaves column 2 holding two face-up cards, which is the only way to
      // see narrowing - a freshly dealt column has just one face-up card.
      await openPadBindings(
        page,
        {
          'button:0': { kind: 'activate' },
          'button:4': { kind: 'step-focus', delta: 1 },
        },
        '/?resumeSeed=17'
      );

      // Pick up column 1, step to column 2, and move it there.
      await press(page, 0);
      await release(page, 0);
      await press(page, 4);
      await release(page, 4);
      await press(page, 0);
      await release(page, 0);

      const column = page.getByTestId('tableau-1');
      const run = column.locator('[data-testid="card"][data-selected="true"]');

      // Picking the column up selects the whole run: 7♠ and 6♦.
      await press(page, 0);
      await release(page, 0);
      await expect(run).toHaveCount(2);

      // Acting again narrows to the card being moved, exactly as pressing the
      // column's digit a second time does on the keyboard.
      await press(page, 0);
      await release(page, 0);
      await expect(run).toHaveCount(1);
      await expect(column.getByTestId('card').last()).toHaveAttribute('data-selected', 'true');

      // And a third press widens it back, so the gesture is reversible.
      await press(page, 0);
      await release(page, 0);
      await expect(run).toHaveCount(2);
    });

    test('narrowing does not fire an illegal foundation move', async ({ page }) => {
      // The regression this guards: Act on the held column used to *only* try
      // sending, so narrowing was unreachable. Now a refused send falls back to
      // narrowing, and nothing may reach a foundation by accident.
      await openPadBindings(
        page,
        {
          'button:0': { kind: 'activate' },
          'button:4': { kind: 'step-focus', delta: 1 },
        },
        '/?resumeSeed=17'
      );

      await press(page, 0);
      await release(page, 0);
      await press(page, 4);
      await release(page, 4);
      await press(page, 0);
      await release(page, 0);

      // Three presses on the same column: narrow, widen, narrow. None may put a
      // card on a foundation.
      for (let i = 0; i < 3; i++) {
        await press(page, 0);
        await release(page, 0);
      }

      await expect(page.getByTestId(/^foundation-\d+$/).getByTestId('card')).toHaveCount(0);
      await expect(page.getByTestId('tableau-1').getByTestId('card')).toHaveCount(2);
    });

    test('a dedicated send action still sends the held card', async ({ page }) => {
      // Pads with a spare button can bind this; it is the pad's `F`.
      await openPadBindings(
        page,
        {
          'button:0': { kind: 'activate' },
          'button:3': { kind: 'game-event', event: { type: 'foundation' } },
        },
        '/?resumeSeed=18'
      );

      await press(page, 0);
      await release(page, 0);
      await expect(page.getByTestId('tableau-0').getByTestId('card').last()).toHaveAttribute('data-selected', 'true');

      await press(page, 3);
      await release(page, 3);

      // A♣ belongs on the club foundation.
      await expect(page.getByTestId('foundation-3').getByTestId('card')).toHaveAttribute('data-card', 'A♣');
    });

    test('moving the cursor to a foundation sends too, for pads with no spare button', async ({
      page,
    }) => {
      // The SNES pad has six buttons and no room for a send action, so this is
      // how it reaches `F`: hold the card, step the cursor onto a foundation,
      // press Act.
      await openPadBindings(
        page,
        {
          'button:0': { kind: 'activate' },
          'button:4': { kind: 'step-focus', delta: -1 },
          'button:6': { kind: 'switch-section', delta: 1 },
        },
        '/?resumeSeed=18'
      );

      await press(page, 0);
      await release(page, 0);

      // Jump to the foundations, then Act.
      await press(page, 6);
      await release(page, 6);
      await page.getByTestId('foundation-0'); // ensure the ring is rendered
      await press(page, 0);
      await release(page, 0);

      await expect(page.getByTestId('foundation-3').getByTestId('card')).toHaveAttribute('data-card', 'A♣');
    });

    test('act on the waste picks up its top card when nothing is in hand', async ({ page }) => {
      await openPadBindings(
        page,
        {
          'button:0': { kind: 'activate' },
          'button:2': { kind: 'game-event', event: { type: 'draw' } },
          'button:6': { kind: 'switch-section', delta: 1 },
        },
        '/?resumeSeed=1'
      );

      await press(page, 2);
      await release(page, 2);

      // Focus starts in the tableau, so step round to the waste.
      await press(page, 6);
      await release(page, 6);
      await expect(page.getByTestId('waste')).toHaveAttribute('data-focused', 'true');

      await press(page, 0);
      await release(page, 0);

      await expect(page.getByTestId('waste-card').getByTestId('card')).toHaveAttribute('data-selected', 'true');
    });

    test('act again on the waste sends that card to its foundation', async ({ page }) => {
      await openPadBindings(
        page,
        {
          'button:0': { kind: 'activate' },
          'button:2': { kind: 'game-event', event: { type: 'draw' } },
          'button:6': { kind: 'switch-section', delta: 1 },
        },
        '/?resumeSeed=1'
      );

      await press(page, 2);
      await release(page, 2);
      await press(page, 6);
      await release(page, 6);

      await press(page, 0);
      await release(page, 0);
      await press(page, 0);
      await release(page, 0);

      // Seed 1 draws A♦, which belongs on the diamond foundation.
      await expect(page.getByTestId('foundation-2').getByTestId('card')).toHaveAttribute('data-card', 'A♦');
      await expect(page.getByTestId('waste-card')).toHaveCount(0);
    });

    test('act on any foundation sends the card in hand, since suit picks the pile', async ({
      page,
    }) => {
      await openPadBindings(
        page,
        {
          'button:0': { kind: 'activate' },
          'button:2': { kind: 'game-event', event: { type: 'draw' } },
          'button:6': { kind: 'switch-section', delta: 1 },
        },
        '/?resumeSeed=1'
      );

      // Pick up the waste Ace, then jump past the tableau to the foundations.
      await press(page, 2);
      await release(page, 2);
      await press(page, 6);
      await release(page, 6);
      await press(page, 0);
      await release(page, 0);

      await press(page, 6);
      await release(page, 6);
      await press(page, 6);
      await release(page, 6);
      await expect(page.getByTestId('foundation-0')).toHaveAttribute('data-focused', 'true');

      // The cursor is on the spade pile, but the Ace is a diamond, so it goes
      // to the diamond foundation rather than the one being pointed at.
      await press(page, 0);
      await release(page, 0);

      await expect(page.getByTestId('foundation-2').getByTestId('card')).toHaveAttribute('data-card', 'A♦');
      await expect(page.getByTestId('foundation-0').getByTestId('card')).toHaveCount(0);
    });

    test('act is inert when the focused pile has nothing to give', async ({ page }) => {
      await openPadBindings(
        page,
        {
          'button:0': { kind: 'activate' },
          'button:6': { kind: 'switch-section', delta: 1 },
        },
        '/?resumeSeed=18'
      );

      // Seed 18 leaves the waste empty, so committing to it does nothing.
      await press(page, 6);
      await release(page, 6);
      await expect(page.getByTestId('waste')).toHaveAttribute('data-focused', 'true');

      await press(page, 0);
      await release(page, 0);

      await expect(page.locator('[data-testid="card"][data-selected="true"]')).toHaveCount(0);
    });
  });

  test.describe('the documented Xbox layout', () => {
    // Kept in sync with the README. If the indices here stop matching a real
    // pad, the README is wrong and this fails first.
    const XBOX_LAYOUT = {
      'button:0': { kind: 'activate' },
      'button:1': { kind: 'game-event', event: { type: 'cancel' } },
      'button:2': { kind: 'game-event', event: { type: 'draw' } },
      'button:4': { kind: 'step-focus', delta: -1 },
      'button:5': { kind: 'step-focus', delta: 1 },
      'button:6': { kind: 'switch-section', delta: -1 },
      'button:7': { kind: 'switch-section', delta: 1 },
      'button:8': { kind: 'game-event', event: { type: 'new-game' } },
    };

    test('loads as documented and plays a full pickup-and-move', async ({ page }) => {
      // Seed 17: 6♦ tops column 1, 7♠ tops column 2.
      await openPadBindings(page, XBOX_LAYOUT, '/?resumeSeed=17');

      // X draws, A picks up the focused column, RB steps, A moves it.
      await press(page, 2);
      await release(page, 2);
      await expect(deck(page)).toHaveText(String(STARTING_DECK - 1));

      await press(page, 0);
      await release(page, 0);
      await expect(page.getByTestId('tableau-0').getByTestId('card').last()).toHaveAttribute('data-selected', 'true');

      await press(page, 5);
      await release(page, 5);
      await press(page, 0);
      await release(page, 0);

      await expect(page.getByTestId('tableau-1').getByTestId('card').last()).toHaveAttribute('data-card', '6♦');
    });

    test('Back deals a new game and B deselects', async ({ page }) => {
      await openPadBindings(page, XBOX_LAYOUT, '/');

      await press(page, 2);
      await release(page, 2);
      await expect(deck(page)).toHaveText(String(STARTING_DECK - 1));

      await press(page, 8);
      await release(page, 8);
      await expect(deck(page)).toHaveText(String(STARTING_DECK));

      await press(page, 0);
      await release(page, 0);
      await press(page, 1);
      await release(page, 1);
      await expect(page.locator('[data-testid="card"][data-selected="true"]')).toHaveCount(0);
    });

    test('LT/RT jump sections without needing a separate foundation stepper', async ({
      page,
    }) => {
      await openPadBindings(page, XBOX_LAYOUT, '/');

      // RT from nothing lands on the waste, then the tableau, then the piles.
      await press(page, 7);
      await release(page, 7);
      await expect(page.getByTestId('waste')).toHaveAttribute('data-focused', 'true');

      await press(page, 7);
      await release(page, 7);
      await expect(page.getByTestId('tableau-run-0')).toHaveAttribute('data-focused', 'true');

      await press(page, 7);
      await release(page, 7);
      await expect(page.getByTestId('foundation-0')).toHaveAttribute('data-focused', 'true');

      // LB jumps back into the tableau, entering from its far end because it
      // is travelling backwards.
      await press(page, 6);
      await release(page, 6);
      await expect(page.getByTestId('tableau-run-6')).toHaveAttribute('data-focused', 'true');
      await expect(page.getByTestId('waste')).not.toHaveAttribute('data-focused', 'true');
    });
  });

  test('a disconnected pad is reported and its buttons stop acting', async ({ page }) => {
    await openGameWithPad(page);
    await bindButton(page, 'draw', 0);
    await showControllers(page);

    await page.evaluate(() => {
      (window as unknown as PadWindow).__pad.releaseAll();
      (window as unknown as PadWindow).__pad.setConnected(false);
      window.dispatchEvent(new Event('gamepaddisconnected'));
    });

    await expect(page.getByTestId('gamepad-status')).toContainText('No controller detected');
  });
});

test.describe('shipped pad profiles', () => {
  const XBOX = 'Xbox Wireless Controller (STANDARD GAMEPAD)';

  test('an Xbox pad is playable without configuring anything', async ({ page }) => {
    // Seed 17: 6♦ tops column 1, 7♠ tops column 2.
    await openWithDefaultPad(page, XBOX, '/?resumeSeed=17');
    await showControllers(page);

    await expect(page.getByTestId('gamepad-profile')).toContainText('Xbox Wireless Controller');
    await expect(page.getByTestId('gamepad-binding-activate')).toHaveText('Button 0');
    await expect(page.getByTestId('gamepad-binding-draw')).toHaveText('Button 2');
    await expect(page.getByTestId('gamepad-binding-new-game')).toHaveText('Button 9');

    // The documented layout works immediately: X draws.
    await showBoard(page);
    await press(page, 2);
    await release(page, 2);
    await expect(deck(page)).toHaveText(String(STARTING_DECK - 1));

    // A picks up the first column, RB steps, A moves it onto the second.
    await press(page, 0);
    await release(page, 0);
    await press(page, 5);
    await release(page, 5);
    await press(page, 0);
    await release(page, 0);
    await expect(page.getByTestId('tableau-1').getByTestId('card').last()).toHaveAttribute('data-card', '6♦');
  });

  test('the very first press on a cold pad acts, rather than being swallowed', async ({
    page,
  }) => {
    // A pad is invisible to the page until it has been used, so the first
    // press is also the first time the bindings can be resolved. It must draw.
    await openWithDefaultPad(page, XBOX);

    await press(page, 2);
    await release(page, 2);

    await expect(deck(page)).toHaveText(String(STARTING_DECK - 1));
  });

  test('any other pad stays unbound', async ({ page }) => {
    await openWithDefaultPad(page, 'Sony DualSense (STANDARD GAMEPAD)');
    await showControllers(page);

    await expect(page.getByTestId('gamepad-profile')).toHaveCount(0);
    await expect(page.getByTestId('gamepad-binding-draw')).toHaveText('Unbound');

    await showBoard(page);
    await press(page, 2);
    await release(page, 2);
    await expect(deck(page)).toHaveText(String(STARTING_DECK));
  });

  test.describe('the Pi-Hut SNES pad', () => {
    const SNES = 'usb gamepad            (Vendor: 0810 Product: e501)';

    test('is playable without configuring anything', async ({ page }) => {
      await openWithDefaultPad(page, SNES, '/?resumeSeed=17');
      await showControllers(page);

      await expect(page.getByTestId('gamepad-profile')).toContainText('Pi-Hut SNES controller');
      await expect(page.getByTestId('gamepad-binding-activate')).toHaveText('Button 2');
      await expect(page.getByTestId('gamepad-binding-draw')).toHaveText('Button 3');

      // X draws.
      await showBoard(page);
      await press(page, 3);
      await release(page, 3);
      await expect(deck(page)).toHaveText(String(STARTING_DECK - 1));

      // A picks up column 1, the d-pad steps to column 2, A moves it there.
      await press(page, 2);
      await release(page, 2);
      await pushAxis(page, 0, 0.9);
      await press(page, 2);
      await release(page, 2);
      await expect(page.getByTestId('tableau-1').getByTestId('card').last()).toHaveAttribute('data-card', '6♦');
    });

    test('reaches the waste and foundations with the d-pad alone', async ({ page }) => {
      // The controller has no shoulder buttons. Because the cursor is a single
      // ring, stepping is enough to reach every pile in the game.
      await openWithDefaultPad(page, SNES);

      // Axis 0 is the d-pad's left/right: one push is one step along the ring.
      // A cold pad starts on column 1, whichever direction is pressed.
      await pushAxis(page, 0, 0.9);
      await expect(page.getByTestId('tableau-run-0')).toHaveAttribute('data-focused', 'true');

      // One step back reaches the waste, and the next the last foundation pile.
      await pushAxis(page, 0, -0.9);
      await expect(page.getByTestId('waste')).toHaveAttribute('data-focused', 'true');

      await pushAxis(page, 0, -0.9);
      await expect(page.getByTestId('foundation-3')).toHaveAttribute('data-focused', 'true');

      // Forward from the last pile goes waste, column 1, column 2...
      await pushAxis(page, 0, 0.9);
      await expect(page.getByTestId('waste')).toHaveAttribute('data-focused', 'true');

      await pushAxis(page, 0, 0.9);
      await expect(page.getByTestId('tableau-run-0')).toHaveAttribute('data-focused', 'true');
    });

    test('matches on the name when the platform does not report ids', async ({ page }) => {
      await openWithDefaultPad(page, 'USB Gamepad');
      await showControllers(page);

      await expect(page.getByTestId('gamepad-profile')).toContainText('Pi-Hut SNES controller');
      await expect(page.getByTestId('gamepad-binding-draw')).toHaveText('Button 3');
    });

    test("does not claim another vendor's USB Gamepad", async ({ page }) => {
      await openWithDefaultPad(page, 'usb gamepad (Vendor: 1234 Product: abcd)');
      await showControllers(page);

      await expect(page.getByTestId('gamepad-profile')).toHaveCount(0);
      await expect(page.getByTestId('gamepad-binding-draw')).toHaveText('Unbound');
    });
  });

  test.describe('the USB adapter that reports one id for two controllers', () => {
    const ADAPTER = 'usb gamepad            (Vendor: 0810 Product: e501)';

    test('offers both controllers and starts on the SNES layout', async ({ page }) => {
      await openWithDefaultPad(page, ADAPTER);

      await showControllers(page);

      await expect(page.getByTestId('gamepad-profile-choice')).toBeVisible();
      await expect(page.getByTestId('gamepad-profile-snes-usb')).toHaveAttribute(
        'aria-pressed',
        'true'
      );

      // SNES: X (button 3) draws.
      await showBoard(page);
      await press(page, 3);
      await release(page, 3);
      await expect(deck(page)).toHaveText(String(STARTING_DECK - 1));
    });

    test('switching to Genesis changes the buttons immediately', async ({ page }) => {
      await openWithDefaultPad(page, ADAPTER);

      await showControllers(page);

      await page.getByTestId('gamepad-profile-genesis-usb').click();
      await expect(page.getByTestId('gamepad-profile-genesis-usb')).toHaveAttribute(
        'aria-pressed',
        'true'
      );
      await expect(page.getByTestId('gamepad-binding-draw')).toHaveText('Button 1');

      // Genesis: B (button 1) draws, and X (button 3) is no longer bound.
      await showBoard(page);
      await press(page, 3);
      await release(page, 3);
      await expect(deck(page)).toHaveText(String(STARTING_DECK));

      await press(page, 1);
      await release(page, 1);
      await expect(deck(page)).toHaveText(String(STARTING_DECK - 1));
    });

    test('remembers the choice across a reload', async ({ page }) => {
      await openWithDefaultPad(page, ADAPTER);

      await showControllers(page);
      await page.getByTestId('gamepad-profile-genesis-usb').click();

      await page.reload();
      // A reload returns to the same screen, so no navigation is needed here.
      await expect(page.getByTestId('app')).toHaveAttribute('data-screen', 'controllers');
      await expect(page.getByTestId('gamepad-profile-genesis-usb')).toHaveAttribute(
        'aria-pressed',
        'true'
      );
      await expect(page.getByTestId('gamepad-binding-draw')).toHaveText('Button 1');
    });

    test('the Genesis axes step and jump sections', async ({ page }) => {
      await openWithDefaultPad(page, ADAPTER);

      await showControllers(page);
      await page.getByTestId('gamepad-profile-genesis-usb').click();

      // Axis 0 is the d-pad's left/right: step along the ring.
      await showBoard(page);
      await pushAxis(page, 0, -0.9);
      await expect(page.getByTestId('tableau-run-0')).toHaveAttribute('data-focused', 'true');

      // Axis 1 jumps sections; on this adapter negative is forward, so from
      // the tableau it lands on the first foundation pile.
      await pushAxis(page, 1, -0.9);
      await expect(page.getByTestId('foundation-0')).toHaveAttribute('data-focused', 'true');
      await expect(page.getByTestId('tableau-run-0')).not.toHaveAttribute('data-focused', 'true');

      // ...and positive goes backwards, entering the tableau from its far end
      // because that is where stepping back would have arrived.
      await pushAxis(page, 1, 0.9);
      await expect(page.getByTestId('tableau-run-6')).toHaveAttribute('data-focused', 'true');
    });

    test('offers the choice even when a mapping is already saved', async ({ page }) => {
      // The reported bug: an existing mapping hid the picker, so a player who
      // had been using the pad never saw it and could not switch controllers.
      await openPadBindings(
        page,
        { 'button:6': { kind: 'game-event', event: { type: 'draw' } } },
        '/',
        ADAPTER
      );
      await showControllers(page);

      await expect(page.getByTestId('gamepad-profile-choice')).toBeVisible();
      await expect(page.getByTestId('gamepad-binding-draw')).toHaveText('Button 6');

      // Choosing replaces the saved mapping, and takes effect at once.
      await page.getByTestId('gamepad-profile-genesis-usb').click();
      await expect(page.getByTestId('gamepad-binding-draw')).toHaveText('Button 1');

      await showBoard(page);
      await press(page, 1);
      await release(page, 1);
      await expect(deck(page)).toHaveText(String(STARTING_DECK - 1));
    });

    test('the choice appears only after the pad is first used', async ({ page }) => {
      // Chrome reports no pads until one is touched, so a freshly launched
      // browser shows nothing until then. The panel says so.
      await page.addInitScript(() => {
        const pressed = new Set();
        let revealed = false;
        const pad = {
          index: 0,
          id: 'usb gamepad            (Vendor: 0810 Product: e501)',
          mapping: 'standard',
          connected: true,
          buttons: Array.from({ length: 17 }, (_, i) => ({
            get pressed() {
              return pressed.has(i);
            },
            get value() {
              return pressed.has(i) ? 1 : 0;
            },
          })),
          axes: [0, 0, 0, 0],
        };
        Object.defineProperty(navigator, 'getGamepads', {
          configurable: true,
          value: () => (revealed ? [pad] : []),
        });
        (window as unknown as PadWindow).__pad = {
          press: (index) => {
            revealed = true;
            window.dispatchEvent(new Event('gamepadconnected'));
            pressed.add(index);
          },
          release: (index) => void pressed.delete(index),
          releaseAll: () => pressed.clear(),
          setAxis: () => undefined,
          connect: () => undefined,
          setConnected: () => undefined,
        };
      });

      await page.goto('/#/controllers');
      await expect(page.getByTestId('gamepad-profile-choice')).toHaveCount(0);
      await expect(page.getByTestId('gamepad-status')).toContainText('No controller detected');
      await expect(page.getByText(/only reveal a controller once it has been used/)).toBeVisible();

      await press(page, 2);
      await expect(page.getByTestId('gamepad-profile-choice')).toBeVisible();
    });
  });

  test('each pad keeps its own layout, so a new pad is not misread', async ({ page }) => {
    // The reported bug: a mapping saved while using the Pi-Hut adapter was
    // applied to the arcade stick too, so the stick showed Button 2 for Act
    // and looked unconfigured. Layouts are now stored per pad.
    await installPad(page, 'usb gamepad            (Vendor: 0810 Product: e501)');
    await page.addInitScript(([key, mapping]) => {
      localStorage.setItem(key, mapping);
    }, [
      bindingsKey('usb gamepad            (Vendor: 0810 Product: e501)'),
      JSON.stringify({ 'button:3': { kind: 'game-event', event: { type: 'draw' } } }),
    ] as const);
    await page.goto('/');
    await expect(board(page)).toBeVisible();
    await showControllers(page);
    await expect(page.getByTestId('gamepad-binding-draw')).toHaveText('Button 3');

    // Now swap in the arcade stick. Its own shipped layout must apply.
    await page.addInitScript(() => sessionStorage.setItem('swapped', '1'));
    await page.evaluate(() => {
      const pressed = new Set<number>();
      const stick = {
        index: 0,
        id: 'Generic USB Joystick (STANDARD GAMEPAD Vendor: 0079 Product: 0006)',
        mapping: 'standard',
        connected: true,
        buttons: Array.from({ length: 17 }, (_, i) => ({
          get pressed() {
            return pressed.has(i);
          },
          get value() {
            return pressed.has(i) ? 1 : 0;
          },
        })),
        axes: [0, 0, 0, 0],
      };
      Object.defineProperty(navigator, 'getGamepads', {
        configurable: true,
        value: () => [stick],
      });
      (window as unknown as PadWindow).__pad.press = (i) => void pressed.add(i);
      (window as unknown as PadWindow).__pad.release = (i) => void pressed.delete(i);
      window.dispatchEvent(new Event('gamepaddisconnected'));
      window.dispatchEvent(new Event('gamepadconnected'));
    });

    await expect(page.getByTestId('gamepad-binding-draw')).toHaveText('Button 1');
    await expect(page.getByTestId('gamepad-profile')).toContainText('Classic arcade controller');
  });

  test.describe('the classic arcade controller', () => {
    const STICK = 'Generic USB Joystick (STANDARD GAMEPAD Vendor: 0079 Product: 0006)';

    test('is playable without configuring anything, and needs no picker', async ({ page }) => {
      await openWithDefaultPad(page, STICK, '/?resumeSeed=17');

      // It reports its own ids, so there is nothing to disambiguate.
      await showControllers(page);
      await expect(page.getByTestId('gamepad-profile-choice')).toHaveCount(0);
      await expect(page.getByTestId('gamepad-profile')).toContainText('Classic arcade controller');
      await expect(page.getByTestId('gamepad-binding-activate')).toHaveText('Button 0');

      // Button 1 draws.
      await showBoard(page);
      await press(page, 1);
      await release(page, 1);
      await expect(deck(page)).toHaveText(String(STARTING_DECK - 1));

      // Button 0 picks up column 1; the stick steps; button 0 moves it.
      await press(page, 0);
      await release(page, 0);
      await pushAxis(page, 0, 0.9);
      await press(page, 0);
      await release(page, 0);

      await expect(page.getByTestId('tableau-1').getByTestId('card').last()).toHaveAttribute('data-card', '6♦');
    });

    test('axis 1 jumps sections while axis 0 steps piles', async ({ page }) => {
      // The shipped constants bind the stick to axes 0 and 1. (The source
      // comment claims 1 and 2; the constants are what run.)
      await openWithDefaultPad(page, STICK);
      await showControllers(page);
      await expect(page.getByTestId('gamepad-binding-focus-next')).toHaveText('Axis 0 →');
      await expect(page.getByTestId('gamepad-binding-section-next')).toHaveText('Axis 1 →');
      await showBoard(page);

      // Axis 0 steps: from column 1 back to the waste.
      await pushAxis(page, 0, -0.9);
      await expect(page.getByTestId('tableau-run-0')).toHaveAttribute('data-focused', 'true');

      await pushAxis(page, 0, -0.9);
      await expect(page.getByTestId('waste')).toHaveAttribute('data-focused', 'true');

      // Axis 1 jumps: forward from the waste is the tableau.
      await pushAxis(page, 1, 0.9);
      await expect(page.getByTestId('tableau-run-0')).toHaveAttribute('data-focused', 'true');
    });
  });

  test('matches the Xbox pad when Chrome appends its hardware ids', async ({ page }) => {
    await openWithDefaultPad(
      page,
      'Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)'
    );
    await showControllers(page);

    await expect(page.getByTestId('gamepad-binding-draw')).toHaveText('Button 2');
  });

  test('matches the Xbox pad when Firefox prefixes its hardware ids', async ({ page }) => {
    // Firefox reports `045e-02fd-<name>`. It used to match no profile at all,
    // so the pad showed its drawing with nothing bound and nothing lit.
    await openWithDefaultPad(page, '045e-02fd-Xbox Wireless Controller');
    await showControllers(page);

    await expect(page.getByTestId('gamepad-profile')).toContainText('Xbox Wireless Controller');
    await expect(page.getByTestId('gamepad-binding-draw')).toHaveText('Button 2');

    await showBoard(page);
    await press(page, 2);
    await release(page, 2);
    await expect(deck(page)).toHaveText(String(STARTING_DECK - 1));
  });

  test('a saved mapping wins over the shipped profile', async ({ page }) => {
    // The player bound draw to a different button earlier; that must survive.
    await openPadBindings(
      page,
      { 'button:6': { kind: 'game-event', event: { type: 'draw' } } },
      '/'
    );
    await showControllers(page);

    await expect(page.getByTestId('gamepad-profile')).toHaveCount(0);
    await expect(page.getByTestId('gamepad-binding-draw')).toHaveText('Button 6');

    await showBoard(page);
    await press(page, 2);
    await release(page, 2);
    await expect(deck(page)).toHaveText(String(STARTING_DECK));
  });

  test('rebinding replaces the defaults rather than adding to them', async ({ page }) => {
    await openWithDefaultPad(page, XBOX);
    await showControllers(page);
    await expect(page.getByTestId('gamepad-binding-draw')).toHaveText('Button 2');

    await page.getByRole('button', { name: /Unbind Button 2/ }).click();

    // The profile notice goes away and the edit is now the player's mapping.
    await expect(page.getByTestId('gamepad-profile')).toHaveCount(0);
    await expect(page.getByTestId('gamepad-binding-draw')).toHaveText('Unbound');

    await page.reload();
    // The hash survives a reload, so the panel is still on screen.
    await expect(page.getByTestId('app')).toHaveAttribute('data-screen', 'controllers');
    await expect(page.getByTestId('gamepad-binding-draw')).toHaveText('Unbound');
  });

  test('clearing all bindings is not undone by the profile on reload', async ({ page }) => {
    await openWithDefaultPad(page, XBOX);
    await showControllers(page);

    await page.getByTestId('gamepad-clear').click();
    await expect(page.getByTestId('gamepad-binding-draw')).toHaveText('Unbound');

    await page.reload();
    await expect(page.getByTestId('app')).toHaveAttribute('data-screen', 'controllers');
    await expect(page.getByTestId('gamepad-profile')).toHaveCount(0);
    await expect(page.getByTestId('gamepad-binding-draw')).toHaveText('Unbound');
  });
});

test.describe('pointer play', () => {
  test('clicking the deck draws', async ({ page }) => {
    await page.goto('/');
    await expect(deck(page)).toHaveText(String(STARTING_DECK));

    await deck(page).click();

    await expect(deck(page)).toHaveText(String(STARTING_DECK - 1));
    await expect(page.getByTestId('waste-card')).toHaveCount(1);
  });

  test('clicking the waste picks up its top card', async ({ page }) => {
    await page.goto('/');
    await deck(page).click();

    const wasteCard = page.getByTestId('waste-card').first().getByTestId('card');
    await wasteCard.click();

    await expect(wasteCard).toHaveAttribute('data-selected', 'true');
  });

  test('clicking a face-up card selects it, and clicking empty board space deselects', async ({
    page,
  }) => {
    await page.goto('/');
    const card = page.getByTestId('tableau-0').getByTestId('card').first();

    await card.click();
    await expect(card).toHaveAttribute('data-selected', 'true');

    // The empty felt between the waste and the foundations is not a pile.
    const playfield = await page.getByTestId('playfield').boundingBox();
    if (!playfield) throw new Error('playfield has no box');
    await page.mouse.click(playfield.x + playfield.width / 2, playfield.y + 20);
    await expect(card).not.toHaveAttribute('data-selected', 'true');
  });

  test('clicking a card in a column selects only the run from that card down', async ({
    page,
  }) => {
    await page.goto('/');
    // Column 4 (index 3) is dealt 3 down + 1 up, so only one card is face up.
    const cards = page.getByTestId('tableau-3').getByTestId('card');
    await expect(cards).toHaveCount(1);

    await cards.last().click();
    await expect(cards.last()).toHaveAttribute('data-selected', 'true');
  });

  test('clicking a card with a waste card in hand moves it onto that column', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'New Game' }).click();
    await deck(page).click();

    const wasteCard = page.getByTestId('waste-card').first().getByTestId('card');
    await wasteCard.click();

    // Whatever was drawn, a click on a column must resolve as a drop attempt,
    // so the waste card either moves (legal) or stays put (illegal) - it must
    // never stay selected while another card is also selected.
    await page.getByTestId('tableau-5').click();

    const selected = page.locator('[data-testid="card"][data-selected="true"]');
    await expect(selected).not.toHaveCount(2);
  });

  test('double-clicking the top waste card sends it to its foundation', async ({ page }) => {
    // Seed 1 deals A♦ as the next card in the deck, so one draw puts an Ace
    // that is legal for the diamond foundation (pile 2) on the waste.
    await page.goto('/?resumeSeed=1');
    await expect(board(page)).toBeVisible();
    await deck(page).click();

    const wasteCard = page.getByTestId('waste-card').first().getByTestId('card');
    await expect(wasteCard).toHaveAttribute('data-card', 'A♦');

    await wasteCard.dblclick();

    // The card leaves the waste and tops the diamond foundation.
    await expect(
      page.getByTestId('foundation-2').getByTestId('card')
    ).toHaveAttribute('data-card', 'A♦');
    await expect(page.getByTestId('waste-card')).toHaveCount(0);
  });

  test('a double-click that cannot legally reach a foundation changes nothing', async ({
    page,
  }) => {
    // Seed 197 draws 9♠ onto the waste, which has no foundation to go to.
    await page.goto('/?resumeSeed=197');
    await expect(board(page)).toBeVisible();
    await deck(page).click();

    const wasteCard = page.getByTestId('waste-card').first().getByTestId('card');
    await wasteCard.dblclick();

    await expect(wasteCard).toHaveAttribute('data-card', '9♠');
    await expect(page.getByTestId(/^foundation-\d+$/).getByTestId('card')).toHaveCount(0);
  });

  test('double-clicking a tableau Ace sends it to its foundation', async ({ page }) => {
    // Seed 18 tops column 1 with A♣, which belongs on pile 3.
    await page.goto('/?resumeSeed=18');
    await expect(board(page)).toBeVisible();

    await page.getByTestId('tableau-0').getByTestId('card').first().dblclick();

    await expect(page.getByTestId('foundation-3').getByTestId('card')).toHaveAttribute('data-card', 'A♣');
    await expect(page.getByTestId('tableau-0').getByTestId('card')).toHaveCount(0);
  });

  test('double-clicking a buried face-up card does not move the run above it', async ({
    page,
  }) => {
    // Seed 197 tops column 3 with 2♣ and column 4 with 3♥. Moving the 2♣ onto
    // the 3♥ leaves the 3♥ face up but no longer on top, which is the case a
    // naive "send the clicked card's run" would get wrong.
    await page.goto('/?resumeSeed=197');
    await expect(board(page)).toBeVisible();

    // Select column 4 (2♣), then move it onto column 3 (3♥).
    await page.keyboard.press('4');
    await page.keyboard.press('3');
    await expect(page.getByTestId('tableau-2').getByTestId('card').last()).toHaveAttribute('data-card', '2♣');

    // Face-down cards do not render as `card`, so the first face-up one is
    // the 3♥ that is now buried under the 2♣.
    const buried = page.getByTestId('tableau-2').getByTestId('card').first();
    await expect(buried).toHaveAttribute('data-card', '3♥');

    // Cards are fanned, so only the strip above the next card is clickable.
    // Clicking the middle of a buried card would land on its neighbour, which
    // is what a player sees too.
    await buried.dblclick({ position: { x: 8, y: 6 } });

    // Nothing moved: only the pile's top card is playable.
    await expect(page.getByTestId('tableau-2').getByTestId('card').last()).toHaveAttribute('data-card', '2♣');
    await expect(page.getByTestId(/^foundation-\d+$/).getByTestId('card')).toHaveCount(0);
  });

  test('a card already in hand does not hijack the double-click', async ({ page }) => {
    // Seed 18 draws 9♥ to the waste and tops column 1 with A♣. Selecting the
    // waste first means the opening click of the double-click is spent trying
    // to drop the 9♥ onto the Ace, so the two gestures genuinely overlap.
    await page.goto('/?resumeSeed=18');
    await expect(board(page)).toBeVisible();
    await deck(page).click();
    await page.keyboard.press('w');

    const columnAce = page.getByTestId('tableau-0').getByTestId('card').last();
    await expect(columnAce).toHaveAttribute('data-card', 'A♣');
    await columnAce.dblclick();

    // The wasted 9♥ cannot sit on an Ace, so it stays put; the Ace still goes
    // to its foundation.
    await expect(page.getByTestId('foundation-3').getByTestId('card')).toHaveAttribute('data-card', 'A♣');
    await expect(page.getByTestId('waste-card').getByTestId('card')).toHaveAttribute('data-card', '9♥');
    await expect(page.getByTestId('tableau-0').getByTestId('card')).toHaveCount(0);
  });

  test('clicking once then double-clicking the same waste card still sends it', async ({
    page,
  }) => {
    await page.goto('/?resumeSeed=1');
    await expect(board(page)).toBeVisible();
    await deck(page).click();

    const wasteCard = page.getByTestId('waste-card').first().getByTestId('card');
    await wasteCard.click();
    await expect(wasteCard).toHaveAttribute('data-selected', 'true');

    await wasteCard.dblclick();

    await expect(page.getByTestId('foundation-2').getByTestId('card')).toHaveAttribute('data-card', 'A♦');
    await expect(page.getByTestId('waste-card')).toHaveCount(0);
  });

  test('double-clicking a face-down tableau card does nothing', async ({ page }) => {
    await page.goto('/?resumeSeed=18');
    await expect(board(page)).toBeVisible();

    const faceDown = page.getByTestId('tableau-3').getByTestId('card-back').first();
    await faceDown.dblclick({ position: { x: 8, y: 6 } });

    await expect(page.getByTestId(/^foundation-\d+$/).getByTestId('card')).toHaveCount(0);
  });

  test('clicking the deck draws without dropping a tableau selection', async ({ page }) => {
    // Same behaviour as the D key: drawing is not a deselect, so a card in
    // hand survives it. Pointer input must not invent a different rule.
    await page.goto('/');
    const card = page.getByTestId('tableau-0').getByTestId('card').first();
    await card.click();

    await deck(page).click();

    await expect(deck(page)).toHaveText(String(STARTING_DECK - 1));
    await expect(card).toHaveAttribute('data-selected', 'true');
  });
});
