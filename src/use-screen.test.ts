import { hashForScreen, SCREENS, screenFromHash } from './use-screen';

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
