/**
 * Decides when the game may take a key away from the browser.
 *
 * A game that listens for single letters is competing with everything the
 * browser and the operating system already do with those keys. Left alone,
 * space scrolls the page, the arrow keys scroll it, and a stray `'` opens
 * quick-find in Firefox. Calling `preventDefault` on the keys the game claims
 * is what makes them reliably the game's - and what will let the game bind
 * keys that a browser has an opinion about, rather than only uncontested ones.
 *
 * The policy is deliberately conservative. Anything the user might be doing
 * *other* than playing is left untouched:
 *
 * - a modified key (Ctrl, ⌘, Alt) belongs to a shortcut, not to the game;
 * - typing into a form control belongs to that control;
 * - Space and Enter on a focused button or link must still activate it, or the
 *   page would be unusable with a keyboard alone.
 */

const FORM_CONTROL_TAGS = new Set(['INPUT', 'TEXTAREA', 'SELECT']);

/** Elements that natively activate (or scroll) on Space and Enter. */
const ACTIVATION_TAGS = new Set(['BUTTON', 'SUMMARY']);

/**
 * Keys the game claims for itself, whether or not they are bound yet.
 *
 * These are the keys a browser would otherwise act on: scrolling, paging or
 * submitting. Claiming them only while the game is on screen keeps them normal
 * everywhere else on the site.
 */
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
  // `instanceof` rather than a `tagName` probe: events can be dispatched on
  // `window` or `document`, neither of which has a tag.
  return target instanceof HTMLElement ? target : null;
}

/** True for a text field or contenteditable region, where every key is typing. */
export function isFormControlTarget(target: EventTarget | null): boolean {
  const element = elementOf(target);
  if (!element) return false;
  // Three forms of the same question, because no single one is implemented
  // everywhere: `isContentEditable` is what the browser computes, the
  // attribute is what the markup says, and the property reflects a script
  // setting it. `closest` covers a caret placed inside an editable region
  // rather than on the region itself.
  if (element.isContentEditable) return true;
  if (element.contentEditable === 'true') return true;
  if (
    element.closest('[contenteditable]:not([contenteditable="false"])') !== null
  ) {
    return true;
  }
  return FORM_CONTROL_TAGS.has(element.tagName);
}

/**
 * True for a control whose own Space/Enter behaviour must be preserved.
 *
 * `closest` is used rather than a tag check so a click on an icon inside a
 * button still counts as being on the button.
 */
export function isActivationTarget(target: EventTarget | null): boolean {
  const element = elementOf(target);
  if (!element) return false;
  if (ACTIVATION_TAGS.has(element.tagName)) return true;
  // `closest` rather than only checking the element itself, so an icon inside
  // a button still counts as being on the button.
  return (
    element.closest(
      `${[...ACTIVATION_TAGS].map((tag) => tag.toLowerCase()).join(',')}, a[href], [role="button"]`
    ) !== null
  );
}

/** The subset of `KeyboardEvent` the policy needs, so it can be unit tested. */
export type KeyLike = {
  key: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
};

/**
 * Whether `event` should have its browser default suppressed.
 *
 * - a bound key is always claimed: it is the game's, whether or not this
 *   particular press is a repeat;
 * - the scroll keys are claimed only while the game owns the screen, and only
 *   when they are not being used to drive a focused control;
 * - never while the user is typing, and never for a modified key.
 */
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
