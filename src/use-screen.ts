import { useEffect, useState } from 'react';

/**
 * Which screen is showing.
 *
 * The board, the controller tester and the settings each need the whole screen
 * on a phone, and asking a player to scroll past a remap table to reach their
 * cards is not a layout - it is a compromise. They are therefore separate
 * screens rather than sections of one long page.
 *
 * A three-way switch, not a router: there is one page, no server, and the app
 * must survive being reloaded offline. The location hash is used because it is
 * the one piece of navigation state a static host will serve without a rewrite
 * rule, and it means the back button and a deep link both work.
 */
export type Screen = 'play' | 'controllers' | 'settings';

export const SCREENS: readonly Screen[] = ['play', 'controllers', 'settings'];

export const SCREEN_LABELS: Readonly<Record<Screen, string>> = {
  play: 'Play',
  controllers: 'Controllers',
  settings: 'Settings',
};

const HASH_PREFIX = '#/';

/** Parses `#/controllers` into `controllers`, defaulting to the board. */
export function screenFromHash(hash: string): Screen {
  const candidate = hash.replace(/^#\/?/, '').split('?')[0];
  return SCREENS.find((screen) => screen === candidate) ?? 'play';
}

export function hashForScreen(screen: Screen): string {
  // The board keeps the bare URL, so the app's own link is the canonical one.
  return screen === 'play' ? '#/' : `${HASH_PREFIX}${screen}`;
}

/**
 * The current screen, kept in sync with the location hash.
 *
 * `replaceState` is deliberately not used: pushing a history entry is what
 * makes Android's back gesture and the browser's back button leave a settings
 * screen instead of leaving the game, which is what a player expects.
 */
export function useScreen(): [Screen, (screen: Screen) => void] {
  const [screen, setScreen] = useState<Screen>(() =>
    screenFromHash(typeof window === 'undefined' ? '' : window.location.hash)
  );

  useEffect(() => {
    const onHashChange = () => setScreen(screenFromHash(window.location.hash));
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const navigate = (next: Screen) => {
    const hash = hashForScreen(next);
    if (window.location.hash === hash) {
      // Already there: still update state, so a caller can reset the screen
      // without depending on a history event that will never fire.
      setScreen(next);
      return;
    }
    window.location.hash = hash;
    setScreen(next);
  };

  return [screen, navigate];
}
