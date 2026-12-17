/** Decides which key presses the game may claim from the browser (D7); see `lib/input/README.md`. */

const FORM_CONTROL_TAGS = new Set(['INPUT', 'TEXTAREA', 'SELECT']);

/** Elements that natively activate on Space and Enter. */
const ACTIVATION_TAGS = new Set(['BUTTON', 'SUMMARY']);

/** Keys a browser would otherwise scroll or page with, claimed while the play screen shows. */
export const GAME_SCROLL_KEYS: ReadonlySet<string> = new Set([
  'arrowup',
  'arrowdown',
  'arrowleft',
  'arrowright',
  ' ',
  'spacebar',
  'pageup',
  'pagedown',
  'home',
  'end',
]);

function elementOf(target: EventTarget | null): HTMLElement | null {
  // Events can be dispatched on `window` or `document`, which have no tag.
  return target instanceof HTMLElement ? target : null;
}

/** True for a text field or contenteditable region, where every key is typing. */
export function isFormControlTarget(target: EventTarget | null): boolean {
  const element = elementOf(target);
  if (!element) return false;
  if (element.isContentEditable) return true;
  if (element.contentEditable === 'true') return true;
  if (
    element.closest('[contenteditable]:not([contenteditable="false"])') !== null
  ) {
    return true;
  }
  return FORM_CONTROL_TAGS.has(element.tagName);
}

/** True for a control whose own Space/Enter behaviour must survive. */
export function isActivationTarget(target: EventTarget | null): boolean {
  const element = elementOf(target);
  if (!element) return false;
  if (ACTIVATION_TAGS.has(element.tagName)) return true;
  return (
    element.closest(
      `${[...ACTIVATION_TAGS].map((tag) => tag.toLowerCase()).join(',')}, a[href], [role="button"]`
    ) !== null
  );
}

/** The subset of `KeyboardEvent` the policy reads, so it can be unit tested. */
export type KeyLike = {
  key: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
};

/** Whether `event` should have its browser default suppressed (D7). */
export function shouldPreventDefault(
  event: KeyLike,
  options: { hasBinding: boolean; gameOwnsKeys: boolean; target: EventTarget | null }
): boolean {
  if (event.ctrlKey || event.metaKey || event.altKey) return false;
  if (isFormControlTarget(options.target)) return false;
  if (options.hasBinding) return true;
  if (!options.gameOwnsKeys) return false;
  if (isActivationTarget(options.target)) return false;
  return GAME_SCROLL_KEYS.has(event.key.toLowerCase());
}
