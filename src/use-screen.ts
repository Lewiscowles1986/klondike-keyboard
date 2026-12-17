import { useEffect, useState } from 'react';

/** The current screen, held in the location hash rather than a router (D20). */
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
  // The board keeps the bare URL, which is the canonical link.
  return screen === 'play' ? '#/' : `${HASH_PREFIX}${screen}`;
}

/** The screen, kept in sync with the hash; a history entry lets the back gesture leave a menu (D20). */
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
      // Still update state, since no history event will fire for the same hash.
      setScreen(next);
      return;
    }
    window.location.hash = hash;
    setScreen(next);
  };

  return [screen, navigate];
}
