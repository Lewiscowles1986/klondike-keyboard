import { act, createElement, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { hashForScreen, SCREENS, screenFromHash, useScreen } from './use-screen';

// React only batches state updates outside `act` when it knows it is in a test.
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/**
 * Renders `useScreen` the way a component would, so the hook's effect and
 * re-renders run for real rather than being asserted about in isolation.
 */
function renderScreenHook(): {
  current: () => ReturnType<typeof useScreen>;
  unmount: () => void;
} {
  const container = document.createElement('div');
  let latest: ReturnType<typeof useScreen>;

  function Probe() {
    latest = useScreen();
    return null;
  }

  let root: Root | null = null;
  act(() => {
    root = createRoot(container);
    root.render(createElement(Probe) as ReactElement);
  });

  return {
    current: () => latest,
    unmount: () => act(() => root?.unmount()),
  };
}

/**
 * Sets the URL without pushing an entry, then flushes jsdom's `hashchange`,
 * which it queues as a task rather than firing synchronously.
 */
async function goToHash(hash: string): Promise<void> {
  await act(async () => {
    window.location.hash = hash;
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

/**
 * The screen router.
 *
 * It is three strings and the location hash, so the interesting cases are the
 * ones a hand-typed or stale URL produces: a typo has to land somewhere usable,
 * and the board has to be addressable both with and without a hash.
 */
describe('screenFromHash', () => {
  it('reads the board from an empty hash, which is the canonical URL', () => {
    expect(screenFromHash('')).toBe('play');
    expect(screenFromHash('#')).toBe('play');
    expect(screenFromHash('#/')).toBe('play');
  });

  it('reads each screen', () => {
    expect(screenFromHash('#/controllers')).toBe('controllers');
    expect(screenFromHash('#/settings')).toBe('settings');
    expect(screenFromHash('#/play')).toBe('play');
  });

  it('ignores a query or trailing segments a link might carry', () => {
    expect(screenFromHash('#/settings?tab=keys')).toBe('settings');
  });

  it('falls back to the board for anything unrecognised', () => {
    // A typo must land somewhere playable rather than on a blank page.
    expect(screenFromHash('#/nope')).toBe('play');
    expect(screenFromHash('#controllers')).toBe('controllers');
  });
});

describe('hashForScreen', () => {
  it('round-trips every screen', () => {
    for (const screen of SCREENS) {
      expect(screenFromHash(hashForScreen(screen))).toBe(screen);
    }
  });

  it('uses the bare URL for the board, so the app link is the canonical one', () => {
    expect(hashForScreen('play')).toBe('#/');
  });
});

describe('useScreen', () => {
  afterEach(() => {
    window.history.replaceState(null, '', '/');
  });

  it('starts on the screen the URL names, so a deep link is not a detour', () => {
    window.history.replaceState(null, '', '/#/settings');

    const { current, unmount } = renderScreenHook();

    expect(current()[0]).toBe('settings');
    unmount();
  });

  it('falls back to the board for a URL with nothing useful in its hash', () => {
    window.history.replaceState(null, '', '/#/not-a-screen');

    const { current, unmount } = renderScreenHook();

    expect(current()[0]).toBe('play');
    unmount();
  });

  it('follows the back button, which only fires hashchange', async () => {
    window.history.replaceState(null, '', '/');
    const { current, unmount } = renderScreenHook();
    expect(current()[0]).toBe('play');

    // `goToHash` is assigned directly, but a back gesture is indistinguishable
    // from any other external hash change: the hook must re-read the URL.
    await goToHash('#/controllers');
    expect(current()[0]).toBe('controllers');

    await goToHash('#/');
    expect(current()[0]).toBe('play');

    unmount();
  });

  it('ignores a hashchange for a URL it does not recognise', async () => {
    window.history.replaceState(null, '', '/#/settings');
    const { current, unmount } = renderScreenHook();

    await goToHash('#/typo');

    // The URL is unusable, so the board is the safe landing place.
    expect(current()[0]).toBe('play');
    unmount();
  });

  it('navigates by pushing a history entry, so back leaves the screen', () => {
    window.history.replaceState(null, '', '/');
    const { current, unmount } = renderScreenHook();
    const depthBefore = window.history.length;

    act(() => current()[1]('controllers'));

    expect(current()[0]).toBe('controllers');
    expect(window.location.hash).toBe('#/controllers');
    expect(window.history.length).toBe(depthBefore + 1);

    unmount();
  });

  it('updates state even when the URL already matches', () => {
    window.history.replaceState(null, '', '/#/settings');
    const { current, unmount } = renderScreenHook();
    const depthBefore = window.history.length;

    // Navigating to the screen already shown must still reset state, and must
    // not pile up duplicate history entries for a no-op.
    act(() => current()[1]('settings'));

    expect(current()[0]).toBe('settings');
    expect(window.location.hash).toBe('#/settings');
    expect(window.history.length).toBe(depthBefore);

    unmount();
  });

  it('resets state when the URL has changed but hashchange has not fired yet', () => {
    window.history.replaceState(null, '', '/');
    const { current, unmount } = renderScreenHook();
    expect(current()[0]).toBe('play');

    // jsdom queues hashchange as a macrotask, so the URL can lead the state. In
    // that window the hash already matches and no event will be delivered, so
    // the caller's own state update is the only thing that moves the UI.
    act(() => {
      window.location.hash = '#/controllers';
    });
    expect(current()[0]).toBe('play');

    act(() => current()[1]('controllers'));

    expect(current()[0]).toBe('controllers');
    unmount();
  });

  it('unsubscribes the listener it registered when unmounted', () => {
    const added: EventListenerOrEventListenerObject[] = [];
    const removed: EventListenerOrEventListenerObject[] = [];
    const addListener = jest.spyOn(window, 'addEventListener');
    const removeListener = jest.spyOn(window, 'removeEventListener');

    addListener.mockImplementation((type, listener) => {
      if (type === 'hashchange' && listener) added.push(listener);
      return undefined;
    });
    removeListener.mockImplementation((type, listener) => {
      if (type === 'hashchange' && listener) removed.push(listener);
      return undefined;
    });

    try {
      const { unmount } = renderScreenHook();
      expect(added).toHaveLength(1);

      unmount();

      // The same reference has to be removed: a fresh closure would leave the
      // original listener live, and it would keep calling setState forever.
      expect(removed).toEqual(added);
    } finally {
      addListener.mockRestore();
      removeListener.mockRestore();
    }
  });
});
