export type KeyPressGuard = {
  /** True when the press should be acted on; false for auto-repeat and duplicate downs. */
  shouldHandle: (key: string, isRepeat: boolean) => boolean;
  /** Records that the key came back up, so its next press counts again. */
  release: (key: string) => void;
  /** Forgets every held key, e.g. when the tab loses focus. */
  reset: () => void;
};

/** One press is one action (D8); there is no time-based throttle. */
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
