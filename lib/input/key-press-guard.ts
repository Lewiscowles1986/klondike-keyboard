export type KeyPressGuard = {
  /** True when the press should be acted on; false for auto-repeat and duplicate downs. */
  shouldHandle: (key: string, isRepeat: boolean) => boolean;
  /** Records that the key came back up, so its next press counts again. */
  release: (key: string) => void;
  /** Forgets every held key, e.g. when the tab loses focus. */
  reset: () => void;
};

/**
 * Suppresses key spam without punishing deliberate fast play.
 *
 * A held key fires `keydown` continuously with `repeat: true`; those are
 * dropped. So is a duplicate `keydown` for a key we believe is still held,
 * which is what happens when the browser never delivers the matching `keyup`
 * because the tab lost focus mid-press. `reset` is called on blur/visibility
 * change precisely so that a key held when the tab lost focus does not stay
 * "stuck down" and swallow every later press. No time-based throttle is used:
 * it would silently drop honest consecutive presses.
 */
export function createKeyPressGuard(): KeyPressGuard {
  const held = new Set<string>();

  return {
    shouldHandle(key, isRepeat) {
      if (isRepeat || held.has(key)) {
        return false;
      }
      held.add(key);
      return true;
    },
    release(key) {
      held.delete(key);
    },
    reset() {
      held.clear();
    },
  };
}
