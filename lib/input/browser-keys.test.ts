import { GAME_SCROLL_KEYS, isActivationTarget, isFormControlTarget, shouldPreventDefault } from './browser-keys';

/**
 * The rule that decides when the game may take a key from the browser.
 *
 * This is the difference between "the game listens for keys" and "the game can
 * bind a key". Space, arrows and punctuation all have browser behaviour, and
 * without suppressing it a binding for them is unreliable at best.
 */
describe('shouldPreventDefault', () => {
  const plain = (key: string) => ({ key });

  it('claims a bound key', () => {
    expect(
      shouldPreventDefault(plain('d'), { hasBinding: true, gameOwnsKeys: true, target: null })
    ).toBe(true);
  });

  it('leaves an unbound key alone outside the game', () => {
    expect(
      shouldPreventDefault(plain('d'), { hasBinding: false, gameOwnsKeys: false, target: null })
    ).toBe(false);
  });

  it('claims the scroll keys while the game owns the screen', () => {
    for (const key of GAME_SCROLL_KEYS) {
      expect(
        shouldPreventDefault(plain(key), { hasBinding: false, gameOwnsKeys: true, target: null })
      ).toBe(true);
    }
  });

  it('does not claim a scroll key outside the game', () => {
    // A menu has nothing to scroll-lock; the page must still scroll normally.
    expect(
      shouldPreventDefault(plain(' '), { hasBinding: false, gameOwnsKeys: false, target: null })
    ).toBe(false);
  });

  it('never claims a modified key, because it belongs to a shortcut', () => {
    for (const modifier of [{ ctrlKey: true }, { metaKey: true }, { altKey: true }]) {
      expect(
        shouldPreventDefault(
          { key: 'd', ...modifier },
          { hasBinding: true, gameOwnsKeys: true, target: null }
        )
      ).toBe(false);
    }
  });

  it('never claims a key being typed into a field', () => {
    const input = document.createElement('input');
    expect(
      shouldPreventDefault(plain('d'), { hasBinding: true, gameOwnsKeys: true, target: input })
    ).toBe(false);

    const textarea = document.createElement('textarea');
    expect(
      shouldPreventDefault(plain(' '), { hasBinding: false, gameOwnsKeys: true, target: textarea })
    ).toBe(false);

    const editable = document.createElement('div');
    // Set as markup, which is how an editable region is really declared. The
    // property alone does not create the attribute in jsdom.
    editable.setAttribute('contenteditable', 'true');
    expect(
      shouldPreventDefault(plain('d'), { hasBinding: true, gameOwnsKeys: true, target: editable })
    ).toBe(false);
  });

  it('leaves Space and Enter on a focused button to the button', () => {
    const button = document.createElement('button');
    // Without this, a keyboard-only player could not press any control.
    expect(
      shouldPreventDefault(plain(' '), { hasBinding: false, gameOwnsKeys: true, target: button })
    ).toBe(false);
    expect(
      shouldPreventDefault(plain('Enter'), {
        hasBinding: false,
        gameOwnsKeys: true,
        target: button,
      })
    ).toBe(false);
  });

  it('still claims a key that is bound, even on a button', () => {
    // A digit is not how a button is activated, so there is nothing to protect.
    const button = document.createElement('button');
    expect(
      shouldPreventDefault(plain('1'), { hasBinding: true, gameOwnsKeys: true, target: button })
    ).toBe(true);
  });

  it('treats a caret inside an editable region as typing', () => {
    const region = document.createElement('div');
    region.setAttribute('contenteditable', 'true');
    const child = document.createElement('span');
    region.appendChild(child);

    expect(
      shouldPreventDefault(plain('d'), { hasBinding: true, gameOwnsKeys: true, target: child })
    ).toBe(false);
  });

  it('treats an icon inside a button as being on the button', () => {
    const button = document.createElement('button');
    const icon = document.createElement('span');
    button.appendChild(icon);

    expect(
      shouldPreventDefault(plain(' '), { hasBinding: false, gameOwnsKeys: true, target: icon })
    ).toBe(false);
  });

  it('does not treat a link-less anchor as an activation target', () => {
    const anchor = document.createElement('a');
    // An `<a>` with no href is a placeholder, not something Space operates.
    expect(isActivationTarget(anchor)).toBe(false);

    anchor.setAttribute('href', '#somewhere');
    expect(isActivationTarget(anchor)).toBe(true);
  });

  it('recognises form controls and ignores everything else', () => {
    expect(isFormControlTarget(document.createElement('input'))).toBe(true);
    expect(isFormControlTarget(document.createElement('select'))).toBe(true);
    expect(isFormControlTarget(document.createElement('div'))).toBe(false);
    // Events can target window or document, neither of which is an element.
    expect(isFormControlTarget(null)).toBe(false);
  });
});
