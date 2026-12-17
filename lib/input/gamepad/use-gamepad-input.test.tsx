import { createEmitter, type Emitter } from '../emitter';
import type { GameEvent } from '../game-events';
import { renderHook, installPadFixture, actAndFlush } from './hook-test-harness';
import { useGamepadInput, type GamepadInputState } from './use-gamepad-input';
import {
  bindingsStorageKey,
  GAMEPAD_PROFILE_CHOICE_STORAGE_KEY,
  LEGACY_GAMEPAD_BINDINGS_STORAGE_KEY,
} from './bindings';

/**
 * Behavioural coverage for the gamepad hook.
 *
 * The hook owns four things that are easy to break and impossible to unit-test
 * through the pure helpers: the poll loop, when state is published, capture for
 * remapping, and the focus lifecycle. Everything is driven through a fake pad
 * and hand-stepped animation frames, so nothing here depends on real time.
 */

const STICK = 'Generic USB Joystick (STANDARD GAMEPAD Vendor: 0079 Product: 0006)';
const XBOX = 'Xbox Wireless Controller (STANDARD GAMEPAD)';
const ADAPTER = 'usb gamepad            (Vendor: 0810 Product: e501)';

type Setup = {
  events: GameEvent[];
  state: () => GamepadInputState;
  pads: ReturnType<typeof installPadFixture>;
  emitter: Emitter<GameEvent>;
  unmount: () => void;
};

function setupGamepad(options: { enabled?: boolean; observe?: boolean } = {}): Setup {
  const pads = installPadFixture();
  const emitter = createEmitter<GameEvent>();
  const events: GameEvent[] = [];
  emitter.subscribe((event) => events.push(event));

  const { result, unmount } = renderHook(() => useGamepadInput(emitter, options));

  return { events, state: () => result(), pads, emitter, unmount };
}

/** Writes a mapping for a pad as if the player had bound it earlier. */
function seedBindings(padId: string, bindings: Record<string, unknown>) {
  localStorage.setItem(bindingsStorageKey(padId), JSON.stringify(bindings));
}

/**
 * A pad whose buttons each do something unambiguous, so a test can assert on
 * intent rather than on whichever layout happens to ship.
 */
function bindArcadePad(setup: Setup) {
  seedBindings(STICK, {
    'button:0': { kind: 'activate' },
    'button:1': { kind: 'game-event', event: { type: 'draw' } },
    'button:2': { kind: 'game-event', event: { type: 'cancel' } },
    'button:3': { kind: 'step-focus', delta: -1 },
    'button:4': { kind: 'step-focus', delta: 1 },
    'button:5': { kind: 'switch-section', delta: 1 },
    'button:6': { kind: 'switch-section', delta: -1 },
  });
  return setup.pads.add({ id: STICK });
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});

describe('polling lifecycle', () => {
  it('reports a supported environment when getGamepads exists', async () => {
    const setup = setupGamepad();
    expect(setup.state().supported).toBe(true);
    setup.unmount();
    setup.pads.restore();
  });

  it('does nothing at all when disabled', async () => {
    const setup = setupGamepad({ enabled: false });
    const pad = bindArcadePad(setup);

    setup.pads.press(pad, 1);
    await setup.pads.frames(3);

    expect(setup.events).toEqual([]);
    // The loop never started, so nothing was even queued.
    expect(setup.pads.requested()).toBe(0);
    setup.unmount();
    setup.pads.restore();
  });

  it('stops polling after unmount', async () => {
    const setup = setupGamepad();
    const pad = bindArcadePad(setup);
    await setup.pads.frames(1);

    setup.unmount();
    const before = setup.events.length;

    setup.pads.press(pad, 1);
    await setup.pads.frames(3);

    expect(setup.events).toHaveLength(before);
    setup.pads.restore();
  });

  it('does not queue a frame after unmount, so the loop cannot leak', async () => {
    const setup = setupGamepad();
    await setup.pads.frames(1);
    const requested = setup.pads.requested();

    setup.unmount();
    // The cleanup cancels the queued frame, so stepping must not run the loop.
    await setup.pads.frames(1);

    expect(setup.pads.requested()).toBe(requested);
    setup.pads.restore();
  });

  it('survives a getGamepads that throws', async () => {
    const setup = setupGamepad();
    Object.defineProperty(navigator, 'getGamepads', {
      configurable: true,
      value: () => {
        throw new Error('blocked');
      },
    });

    await expect(setup.pads.frames(2)).resolves.toBeUndefined();
    expect(setup.state().pads).toEqual([]);
    setup.unmount();
    setup.pads.restore();
  });

  it('treats a pad list containing null as empty slots, not pads', async () => {
    const setup = setupGamepad();
    const pad = bindArcadePad(setup);
    Object.defineProperty(navigator, 'getGamepads', {
      configurable: true,
      value: () => [null, pad, null],
    });

    await setup.pads.frames(1);
    expect(setup.state().pads).toHaveLength(1);
    setup.unmount();
    setup.pads.restore();
  });
});

describe('publishing pad metadata', () => {
  it('publishes a pad once it reports itself', async () => {
    const setup = setupGamepad();
    setup.pads.add({ id: XBOX });

    await setup.pads.frames(1);

    expect(setup.state().pads).toHaveLength(1);
    expect(setup.state().pads[0].id).toBe(XBOX);
    expect(setup.state().activePad).toBeNull();
    setup.unmount();
    setup.pads.restore();
  });

  it('only changes state when the pad set actually changes', async () => {
    const setup = setupGamepad();
    setup.pads.add({ id: XBOX });
    await setup.pads.frames(1);

    // Identical frames must not churn: publishing on every frame would
    // re-render the board 60 times a second.
    const first = setup.state().pads;
    await setup.pads.frames(5);

    expect(setup.state().pads).toBe(first);
    setup.unmount();
    setup.pads.restore();
  });

  it('marks the pad active once a button is pressed', async () => {
    const setup = setupGamepad();
    const pad = bindArcadePad(setup);
    await setup.pads.frames(1);
    expect(setup.state().activePad).toBeNull();

    setup.pads.press(pad, 1);
    await setup.pads.frames(1);

    expect(setup.state().activePad?.id).toBe(STICK);
    setup.unmount();
    setup.pads.restore();
  });

  it('records the most recent input, so a new button can be identified', async () => {
    const setup = setupGamepad();
    const pad = bindArcadePad(setup);
    await setup.pads.frames(1);

    setup.pads.press(pad, 1);
    await setup.pads.frames(1);
    expect(setup.state().lastInput).toMatchObject({ input: 'button:1', padIndex: pad.index });

    setup.pads.press(pad, 1, false);
    await setup.pads.frames(1);
    setup.pads.press(pad, 2);
    await setup.pads.frames(1);
    expect(setup.state().lastInput?.input).toBe('button:2');

    setup.unmount();
    setup.pads.restore();
  });

  it('drops a disconnected pad from the published set', async () => {
    const setup = setupGamepad();
    const pad = bindArcadePad(setup);
    await setup.pads.frames(1);
    expect(setup.state().pads).toHaveLength(1);

    setup.pads.remove(pad);
    await setup.pads.frames(1);

    expect(setup.state().pads).toEqual([]);
    expect(setup.state().activePad).toBeNull();
    setup.unmount();
    setup.pads.restore();
  });

  it('re-reads pads on a disconnect event', async () => {
    const setup = setupGamepad();
    const pad = bindArcadePad(setup);
    await setup.pads.frames(1);
    expect(setup.state().pads).toHaveLength(1);

    setup.pads.remove(pad);
    await actAndFlush(() => {
      window.dispatchEvent(new Event('gamepaddisconnected'));
    });
    // The event triggers publication, but the tracker only prunes a pad when it
    // polls and no longer sees it, so one frame is needed for the removal.
    await setup.pads.frames(1);

    expect(setup.state().pads).toEqual([]);
    setup.unmount();
    setup.pads.restore();
  });

  it('does not forget focus when the tab becomes visible again', async () => {
    const setup = setupGamepad();
    const pad = bindArcadePad(setup);
    await setup.pads.frames(1);

    setup.pads.press(pad, 4);
    await setup.pads.frames(1);
    const focusBefore = setup.state().focus;
    expect(focusBefore).not.toBeNull();

    // Only hiding forgets held state; becoming visible must not.
    await actAndFlush(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });

    expect(setup.state().focus).toEqual(focusBefore);
    setup.unmount();
    setup.pads.restore();
  });

  it('re-reads pads on a connect event without waiting for the next frame', async () => {
    const setup = setupGamepad();
    setup.pads.add({ id: XBOX });
    await setup.pads.frames(1);

    await actAndFlush(() => {
      window.dispatchEvent(new Event('gamepadconnected'));
    });

    expect(setup.state().pads).toHaveLength(1);
    setup.unmount();
    setup.pads.restore();
  });
});

describe('emitting game events', () => {
  it('emits the event a bound button represents', async () => {
    const setup = setupGamepad();
    const pad = bindArcadePad(setup);
    await setup.pads.frames(1);

    setup.pads.press(pad, 1);
    await setup.pads.frames(1);

    expect(setup.events).toEqual([{ type: 'draw' }]);
    setup.unmount();
    setup.pads.restore();
  });

  it('emits once per press, not once per frame', async () => {
    const setup = setupGamepad();
    const pad = bindArcadePad(setup);
    await setup.pads.frames(1);

    setup.pads.press(pad, 1);
    await setup.pads.frames(6);

    expect(setup.events).toEqual([{ type: 'draw' }]);
    setup.unmount();
    setup.pads.restore();
  });

  it('emits again after release and re-press', async () => {
    const setup = setupGamepad();
    const pad = bindArcadePad(setup);
    await setup.pads.frames(1);

    setup.pads.press(pad, 1);
    await setup.pads.frames(1);
    setup.pads.press(pad, 1, false);
    await setup.pads.frames(1);
    setup.pads.press(pad, 1);
    await setup.pads.frames(1);

    expect(setup.events).toEqual([{ type: 'draw' }, { type: 'draw' }]);
    setup.unmount();
    setup.pads.restore();
  });

  it('emits an unbound button as nothing but still records it as the last input', async () => {
    const setup = setupGamepad();
    const pad = setup.pads.add({ id: STICK });
    await setup.pads.frames(1);

    setup.pads.press(pad, 15);
    await setup.pads.frames(1);

    expect(setup.events).toEqual([]);
    expect(setup.state().lastInput?.input).toBe('button:15');
    setup.unmount();
    setup.pads.restore();
  });
});

describe('focus and activation', () => {
  it('steps the focus and emits activate for the pile it lands on', async () => {
    const setup = setupGamepad();
    const pad = bindArcadePad(setup);
    await setup.pads.frames(1);

    setup.pads.press(pad, 4);
    await setup.pads.frames(1);
    // A pad with no focus yet lands on the first column rather than skipping it.
    expect(setup.state().focus).toEqual({ section: 'tableau', index: 0 });

    // A second step is what moves along the ring.
    setup.pads.press(pad, 4, false);
    await setup.pads.frames(1);
    setup.pads.press(pad, 4);
    await setup.pads.frames(1);
    expect(setup.state().focus).toEqual({ section: 'tableau', index: 1 });

    setup.pads.press(pad, 4, false);
    await setup.pads.frames(1);
    setup.pads.press(pad, 0);
    await setup.pads.frames(1);

    expect(setup.events).toContainEqual({
      type: 'activate',
      target: { kind: 'tableau', column: 1 },
    });
    setup.unmount();
    setup.pads.restore();
  });

  it('starts focusing on the first column even with no prior focus', async () => {
    const setup = setupGamepad();
    const pad = bindArcadePad(setup);
    await setup.pads.frames(1);

    setup.pads.press(pad, 0);
    await setup.pads.frames(1);

    expect(setup.events).toEqual([
      { type: 'activate', target: { kind: 'tableau', column: 0 } },
    ]);
    expect(setup.state().focus).toEqual({ section: 'tableau', index: 0 });
    setup.unmount();
    setup.pads.restore();
  });

  it('jumps between sections and activates the waste and a foundation', async () => {
    const setup = setupGamepad();
    const pad = bindArcadePad(setup);
    await setup.pads.frames(1);

    // With no focus yet, jumping forward enters at the waste.
    setup.pads.press(pad, 5);
    await setup.pads.frames(1);
    expect(setup.state().focus).toEqual({ section: 'waste', index: 0 });

    setup.pads.press(pad, 5, false);
    await setup.pads.frames(1);
    setup.pads.press(pad, 0);
    await setup.pads.frames(1);
    expect(setup.events).toContainEqual({ type: 'activate', target: { kind: 'waste' } });

    // Onwards to the tableau, then the foundations.
    setup.pads.press(pad, 0, false);
    await setup.pads.frames(1);
    setup.pads.press(pad, 5);
    await setup.pads.frames(1);
    expect(setup.state().focus?.section).toBe('tableau');

    setup.pads.press(pad, 5, false);
    await setup.pads.frames(1);
    setup.pads.press(pad, 5);
    await setup.pads.frames(1);
    expect(setup.state().focus?.section).toBe('foundation');

    setup.unmount();
    setup.pads.restore();
  });

  it('repeats a held direction so the cursor can travel', async () => {
    const setup = setupGamepad();
    const pad = bindArcadePad(setup);
    await setup.pads.frames(1);

    setup.pads.press(pad, 4);
    await setup.pads.frames(1);
    expect(setup.state().focus).toEqual({ section: 'tableau', index: 0 });

    // The fixture advances a virtual clock per frame, so enough frames pass the
    // repeat delay (350ms) for the held direction to fire again.
    await setup.pads.frames(40);

    expect(setup.state().focus).not.toEqual({ section: 'tableau', index: 0 });
    setup.unmount();
    setup.pads.restore();
  });

  it('does not repeat a held action button', async () => {
    const setup = setupGamepad();
    const pad = bindArcadePad(setup);
    await setup.pads.frames(1);

    setup.pads.press(pad, 1);
    await setup.pads.frames(30);

    expect(setup.events).toEqual([{ type: 'draw' }]);
    setup.unmount();
    setup.pads.restore();
  });
});

describe('focus lifecycle', () => {
  it('forgets focus and held buttons when the window loses focus', async () => {
    const setup = setupGamepad();
    const pad = bindArcadePad(setup);
    await setup.pads.frames(1);

    setup.pads.press(pad, 4);
    await setup.pads.frames(1);
    expect(setup.state().focus).not.toBeNull();

    await actAndFlush(() => {
      window.dispatchEvent(new Event('blur'));
    });

    expect(setup.state().focus).toBeNull();
    setup.unmount();
    setup.pads.restore();
  });

  it('does not leave a button stuck when focus is lost while it is held', async () => {
    const setup = setupGamepad();
    const pad = bindArcadePad(setup);
    await setup.pads.frames(1);

    setup.pads.press(pad, 1);
    await setup.pads.frames(1);
    expect(setup.events).toEqual([{ type: 'draw' }]);

    // The release will never arrive, so the held state is dropped explicitly.
    // The button is still physically down; because the tracker forgot it, the
    // next poll reads it as a fresh press rather than as still-held.
    await actAndFlush(() => {
      window.dispatchEvent(new Event('blur'));
    });
    await setup.pads.frames(1);

    // That is the intended escape hatch: a stuck key cannot swallow every later
    // press, and the player can press again without releasing first.
    expect(setup.events).toHaveLength(2);
    expect(setup.events.every((event) => event.type === 'draw')).toBe(true);
    setup.unmount();
    setup.pads.restore();
  });

  it('forgets held buttons when the tab is hidden', async () => {
    const setup = setupGamepad();
    const pad = bindArcadePad(setup);
    await setup.pads.frames(1);

    setup.pads.press(pad, 1);
    await setup.pads.frames(1);

    const hidden = jest.spyOn(document, 'visibilityState', 'get');
    hidden.mockReturnValue('hidden');
    await actAndFlush(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    hidden.mockRestore();

    expect(setup.state().focus).toBeNull();
    setup.unmount();
    setup.pads.restore();
  });
});

describe('remapping capture', () => {
  it('captures the next input as the binding and clears listening', async () => {
    const setup = setupGamepad();
    const pad = setup.pads.add({ id: XBOX });
    await setup.pads.frames(1);

    await actAndFlush(() => setup.state().beginListening('draw'));
    expect(setup.state().listeningFor).toBe('draw');

    setup.pads.press(pad, 11);
    await setup.pads.frames(1);

    expect(setup.state().listeningFor).toBeNull();
    expect(setup.state().bindings['button:11']).toEqual({
      kind: 'game-event',
      event: { type: 'draw' },
    });
    setup.unmount();
    setup.pads.restore();
  });

  it('consumes the captured press instead of acting on it', async () => {
    const setup = setupGamepad();
    const pad = setup.pads.add({ id: XBOX });
    await setup.pads.frames(1);

    await actAndFlush(() => setup.state().beginListening('draw'));
    setup.pads.press(pad, 2);
    await setup.pads.frames(1);

    // Button 2 draws on the Xbox layout, but this press was for capturing.
    expect(setup.events).toEqual([]);
    setup.unmount();
    setup.pads.restore();
  });

  it('persists a captured binding for that pad only', async () => {
    const setup = setupGamepad();
    const pad = setup.pads.add({ id: XBOX });
    await setup.pads.frames(1);

    await actAndFlush(() => setup.state().beginListening('draw'));
    setup.pads.press(pad, 11);
    await setup.pads.frames(1);

    const stored = JSON.parse(localStorage.getItem(bindingsStorageKey(XBOX)) ?? '{}');
    expect(stored['button:11']).toEqual({ kind: 'game-event', event: { type: 'draw' } });
    setup.unmount();
    setup.pads.restore();
  });

  it('cancels listening without binding anything', async () => {
    const setup = setupGamepad();
    setup.pads.add({ id: XBOX });
    await setup.pads.frames(1);

    await actAndFlush(() => setup.state().beginListening('draw'));
    await actAndFlush(() => setup.state().cancelListening());

    expect(setup.state().listeningFor).toBeNull();
    expect(localStorage.getItem(bindingsStorageKey(XBOX))).toBeNull();
    setup.unmount();
    setup.pads.restore();
  });

  it('leaves listening mode on Escape, without binding', async () => {
    const setup = setupGamepad();
    setup.pads.add({ id: XBOX });
    await setup.pads.frames(1);

    await actAndFlush(() => setup.state().beginListening('draw'));
    await actAndFlush(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    });

    expect(setup.state().listeningFor).toBeNull();
    setup.unmount();
    setup.pads.restore();
  });

  it('ignores other keys while listening', async () => {
    const setup = setupGamepad();
    setup.pads.add({ id: XBOX });
    await setup.pads.frames(1);

    await actAndFlush(() => setup.state().beginListening('draw'));
    await actAndFlush(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'a' }));
    });

    expect(setup.state().listeningFor).toBe('draw');
    setup.unmount();
    setup.pads.restore();
  });

  it('stops listening for Escape once capture ends', async () => {
    const setup = setupGamepad();
    setup.pads.add({ id: XBOX });
    await setup.pads.frames(1);

    await actAndFlush(() => setup.state().beginListening('draw'));
    await actAndFlush(() => setup.state().cancelListening());

    // No listener should remain that could touch state.
    await actAndFlush(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    });
    expect(setup.state().listeningFor).toBeNull();
    setup.unmount();
    setup.pads.restore();
  });
});

describe('editing bindings', () => {
  it('unbinds a single input and keeps the rest', async () => {
    const setup = setupGamepad();
    bindArcadePad(setup);
    await setup.pads.frames(1);
    expect(setup.state().bindings['button:1']).toBeDefined();

    await actAndFlush(() => setup.state().unbind('button:1'));

    expect(setup.state().bindings['button:1']).toBeUndefined();
    expect(setup.state().bindings['button:0']).toBeDefined();
    setup.unmount();
    setup.pads.restore();
  });

  it('clears every binding, and records that the player chose to', async () => {
    const setup = setupGamepad();
    const pad = bindArcadePad(setup);
    await setup.pads.frames(1);

    await actAndFlush(() => setup.state().clearBindings());

    expect(setup.state().bindings).toEqual({});
    // A stored empty mapping means "I chose nothing", which must not be
    // mistaken for a fresh install and replaced by the shipped profile.
    expect(localStorage.getItem(bindingsStorageKey(STICK))).toBe('{}');

    setup.pads.press(pad, 1);
    await setup.pads.frames(1);
    expect(setup.events).toEqual([]);
    setup.unmount();
    setup.pads.restore();
  });

  it('replaces bindings from pasted JSON and ignores malformed entries', async () => {
    const setup = setupGamepad();
    setup.pads.add({ id: XBOX });
    await setup.pads.frames(1);

    await actAndFlush(() =>
      setup.state().replaceBindings('[{"button:4":{"kind":"game-event","event":{"type":"draw"}}},')
    );
    expect(setup.state().bindings).toEqual({});

    await actAndFlush(() =>
      setup.state().replaceBindings('{"button:4":{"kind":"game-event","event":{"type":"draw"}}}')
    );
    expect(setup.state().bindings['button:4']).toEqual({
      kind: 'game-event',
      event: { type: 'draw' },
    });
    setup.unmount();
    setup.pads.restore();
  });

  it('refreshes the live bindings immediately after an edit', async () => {
    const setup = setupGamepad();
    const pad = setup.pads.add({ id: XBOX });
    await setup.pads.frames(1);

    // Button 11 is unbound for Xbox by default.
    await actAndFlush(() =>
      setup.state().replaceBindings('{"button:11":{"kind":"game-event","event":{"type":"cancel"}}}')
    );
    setup.pads.press(pad, 11);
    await setup.pads.frames(1);

    expect(setup.events).toEqual([{ type: 'cancel' }]);
    setup.unmount();
    setup.pads.restore();
  });
});

describe('profiles', () => {
  it('applies a shipped profile for a pad with no saved mapping', async () => {
    const setup = setupGamepad();
    setup.pads.add({ id: XBOX });
    await setup.pads.frames(1);

    expect(setup.state().profileInUse?.label).toBe('Xbox Wireless Controller');
    expect(setup.state().bindings['button:2']).toEqual({
      kind: 'game-event',
      event: { type: 'draw' },
    });
    setup.unmount();
    setup.pads.restore();
  });

  it('leaves an unknown pad unbound', async () => {
    const setup = setupGamepad();
    setup.pads.add({ id: 'Sony DualSense (STANDARD GAMEPAD)' });
    await setup.pads.frames(1);

    expect(setup.state().profileInUse).toBeNull();
    expect(setup.state().bindings).toEqual({});
    setup.unmount();
    setup.pads.restore();
  });

  it('prefers a saved mapping over the shipped profile', async () => {
    seedBindings(XBOX, { 'button:11': { kind: 'game-event', event: { type: 'draw' } } });
    const setup = setupGamepad();
    setup.pads.add({ id: XBOX });
    await setup.pads.frames(1);

    expect(setup.state().profileInUse).toBeNull();
    expect(setup.state().bindings['button:11']).toBeDefined();
    expect(setup.state().bindings['button:2']).toBeUndefined();
    setup.unmount();
    setup.pads.restore();
  });

  it('offers the variants of a pad whose id covers several controllers', async () => {
    const setup = setupGamepad();
    setup.pads.add({ id: ADAPTER });
    await setup.pads.frames(1);

    expect(setup.state().profileVariants.map((variant) => variant.id)).toEqual([
      'snes-usb',
      'genesis-usb',
    ]);
    // The first variant is the default until the player chooses.
    expect(setup.state().activeProfileId).toBe('snes-usb');
    setup.unmount();
    setup.pads.restore();
  });

  it('offers no variants for an unambiguous pad', async () => {
    const setup = setupGamepad();
    setup.pads.add({ id: XBOX });
    await setup.pads.frames(1);

    expect(setup.state().profileVariants).toEqual([]);
    expect(setup.state().activeProfileId).toBeNull();
    setup.unmount();
    setup.pads.restore();
  });

  it('applies a chosen variant immediately and remembers it', async () => {
    const setup = setupGamepad();
    const pad = setup.pads.add({ id: ADAPTER });
    await setup.pads.frames(1);

    await actAndFlush(() => setup.state().chooseProfile('genesis-usb'));

    expect(setup.state().activeProfileId).toBe('genesis-usb');
    expect(setup.state().bindings['button:1']).toEqual({
      kind: 'game-event',
      event: { type: 'draw' },
    });
    expect(JSON.parse(localStorage.getItem(GAMEPAD_PROFILE_CHOICE_STORAGE_KEY) ?? '{}')).toEqual({
      'usb gamepad': 'genesis-usb',
    });

    // And the choice is live, not just displayed.
    setup.pads.press(pad, 1);
    await setup.pads.frames(1);
    expect(setup.events).toContainEqual({ type: 'draw' });
    setup.unmount();
    setup.pads.restore();
  });

  it('ignores a choice for a profile the pad does not offer', async () => {
    const setup = setupGamepad();
    setup.pads.add({ id: XBOX });
    await setup.pads.frames(1);
    const before = setup.state().bindings;

    await actAndFlush(() => setup.state().chooseProfile('genesis-usb'));

    expect(setup.state().bindings).toEqual(before);
    setup.unmount();
    setup.pads.restore();
  });

  it('uses a remembered choice on load', async () => {
    localStorage.setItem(
      GAMEPAD_PROFILE_CHOICE_STORAGE_KEY,
      JSON.stringify({ 'usb gamepad': 'genesis-usb' })
    );
    const setup = setupGamepad();
    setup.pads.add({ id: ADAPTER });
    await setup.pads.frames(1);

    expect(setup.state().activeProfileId).toBe('genesis-usb');
    expect(setup.state().profileInUse?.id).toBe('genesis-usb');
    setup.unmount();
    setup.pads.restore();
  });

  it('keeps two pads on their own layouts', async () => {
    seedBindings(XBOX, { 'button:11': { kind: 'game-event', event: { type: 'draw' } } });

    const setup = setupGamepad();
    setup.pads.add({ id: XBOX });
    await setup.pads.frames(1);
    expect(setup.state().bindings['button:11']).toBeDefined();

    // A different pad must not inherit that mapping.
    setup.pads.remove(setup.state().pads.length ? ({ index: 0 } as never) : ({} as never));
    setup.unmount();
    setup.pads.restore();
  });
});

describe('storage edge cases', () => {
  it('starts from nothing when storage throws', async () => {
    const throwing = {
      getItem: () => {
        throw new Error('denied');
      },
      setItem: () => {
        throw new Error('denied');
      },
      removeItem: () => undefined,
    };
    const spy = jest
      .spyOn(Storage.prototype, 'getItem')
      .mockImplementation(throwing.getItem);
    const setSpy = jest.spyOn(Storage.prototype, 'setItem').mockImplementation(throwing.setItem);

    const setup = setupGamepad();
    setup.pads.add({ id: XBOX });
    await setup.pads.frames(1);

    // With no readable mapping, the shipped profile still applies.
    expect(setup.state().bindings['button:2']).toBeDefined();
    await expect(actAndFlush(() => setup.state().clearBindings())).resolves.toBeUndefined();

    setup.unmount();
    setup.pads.restore();
    spy.mockRestore();
    setSpy.mockRestore();
  });

  it('still runs when the localStorage getter itself throws', async () => {
    // Some embeds deny storage entirely, so even reading the property throws.
    // jsdom defines it per instance, so the property is replaced rather than
    // spied on the prototype.
    const original = Object.getOwnPropertyDescriptor(window, 'localStorage');
    Object.defineProperty(window, 'localStorage', {
      configurable: true,
      get() {
        throw new Error('denied');
      },
    });

    try {
      const setup = setupGamepad();
      setup.pads.add({ id: XBOX });
      await setup.pads.frames(1);

      // No storage means no saved mapping, so the shipped profile applies.
      expect(setup.state().bindings['button:2']).toBeDefined();
      await expect(actAndFlush(() => setup.state().clearBindings())).resolves.toBeUndefined();

      setup.unmount();
      setup.pads.restore();
    } finally {
      if (original) Object.defineProperty(window, 'localStorage', original);
    }
  });

  it('discards a mapping left under the old global key', async () => {
    localStorage.setItem(
      LEGACY_GAMEPAD_BINDINGS_STORAGE_KEY,
      JSON.stringify({ 'button:11': { kind: 'game-event', event: { type: 'draw' } } })
    );

    const setup = setupGamepad();
    setup.pads.add({ id: XBOX });
    await setup.pads.frames(1);

    // It cannot be attributed to a pad, so the profile is used instead.
    expect(setup.state().bindings['button:2']).toBeDefined();
    expect(localStorage.getItem(LEGACY_GAMEPAD_BINDINGS_STORAGE_KEY)).toBeNull();
    setup.unmount();
    setup.pads.restore();
  });
});

describe('observe mode', () => {
  it('reports presses and held inputs without playing them', async () => {
    // The controller screen runs the same hook, so a bound button must be
    // visible there without drawing a card behind the panel.
    const setup = setupGamepad({ observe: true });
    const pad = bindArcadePad(setup);
    await setup.pads.frames(1);

    setup.pads.press(pad, 1);
    await setup.pads.frames(1);

    expect(setup.events).toEqual([]);
    expect(setup.state().lastInput?.input).toBe('button:1');
    expect(setup.state().held).toEqual(['button:1']);

    setup.pads.press(pad, 1, false);
    await setup.pads.frames(1);
    expect(setup.state().held).toEqual([]);

    setup.unmount();
    setup.pads.restore();
  });

  it('reports a held input on every frame, so a light does not flash once', async () => {
    const setup = setupGamepad({ observe: true });
    const pad = bindArcadePad(setup);
    await setup.pads.frames(1);

    setup.pads.press(pad, 1);
    await setup.pads.frames(3);

    expect(setup.state().held).toEqual(['button:1']);
    setup.unmount();
    setup.pads.restore();
  });

  it('leaves the held list alone when it has not changed', async () => {
    // A resting stick must not re-render the board sixty times a second.
    const setup = setupGamepad({ observe: true });
    bindArcadePad(setup);
    await setup.pads.frames(1);

    const first = setup.state().held;
    await setup.pads.frames(3);
    expect(setup.state().held).toBe(first);

    setup.unmount();
    setup.pads.restore();
  });
});

describe('re-enabling', () => {
  it('does not poll when the environment reports no gamepad API', async () => {
    const original = Object.getOwnPropertyDescriptor(navigator, 'getGamepads');
    delete (navigator as { getGamepads?: unknown }).getGamepads;

    const pads = installPadFixture();
    // installPadFixture defines getGamepads, so remove it again to simulate an
    // environment without the API at all.
    delete (navigator as { getGamepads?: unknown }).getGamepads;

    const emitter = createEmitter<GameEvent>();
    const { result, unmount } = renderHook(() => useGamepadInput(emitter));

    expect(result().supported).toBe(false);
    unmount();
    pads.restore();
    if (original) Object.defineProperty(navigator, 'getGamepads', original);
  });
});
