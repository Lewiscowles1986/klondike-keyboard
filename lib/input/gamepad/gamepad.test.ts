import {
  assignBinding,
  clearBinding,
  describeInput,
  FOCUS_RING,
  focusRingIndex,
  bindingsStorageKey,
  hasStoredBindings,
  LEGACY_GAMEPAD_BINDINGS_STORAGE_KEY,
  normalisePadId,
  parseHardwareIds,
  parseProfileChoices,
  profileForPadId,
  profilesForPadId,
  resolveBindings,
  GAMEPAD_ACTIONS,
  inputKey,
  inputsForAction,
  isRepeatable,
  loadGamepadBindings,
  parseGamepadBindings,
  saveGamepadBindings,
  serialiseGamepadBindings,
  type GamepadAction,
} from './bindings';
import {
  AXIS_THRESHOLD,
  compareInputs,
  createGamepadTracker,
  REPEAT_DELAY_MS,
  REPEAT_INTERVAL_MS,
  type GamepadSnapshot,
} from './gamepad-tracker';
import {
  focusTarget,
  stepFocus,
  switchSection,
  type GamepadFocus,
} from './use-gamepad-input';

const BUTTON_COUNT = 18;

function pad(
  overrides: Partial<GamepadSnapshot> & { pressed?: number[]; axes?: number[] } = {}
): GamepadSnapshot {
  const pressed = new Set(overrides.pressed ?? []);

  return {
    index: overrides.index ?? 0,
    id: overrides.id ?? 'Fake Pad (STANDARD GAMEPAD)',
    mapping: overrides.mapping ?? 'standard',
    connected: overrides.connected ?? true,
    buttons: Array.from({ length: BUTTON_COUNT }, (_, index) => ({
      pressed: pressed.has(index),
      value: pressed.has(index) ? 1 : 0,
    })),
    axes: overrides.axes ?? [0, 0, 0, 0],
  };
}

/** A `Storage` backed by a Map, for tests that need to persist things. */
function memoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear: () => store.clear(),
    key: (index: number) => [...store.keys()][index] ?? null,
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
    removeItem: (key: string) => void store.delete(key),
  };
}

const DRAW: GamepadAction = { kind: 'game-event', event: { type: 'draw' } };
const STEP_FORWARD: GamepadAction = { kind: 'step-focus', delta: 1 };

describe('input keys', () => {
  it('round-trips buttons and each axis direction', () => {
    expect(inputKey({ kind: 'button', index: 3 })).toBe('button:3');
    expect(describeInput('button:3')).toBe('Button 3');
    expect(inputKey({ kind: 'axis', index: 0, direction: -1 })).toBe('axis:0:-');
    expect(inputKey({ kind: 'axis', index: 1, direction: 1 })).toBe('axis:1:+');
    expect(describeInput('axis:1:+')).toBe('Axis 1 →');
  });

  it('describes an unparseable key verbatim rather than throwing', () => {
    expect(describeInput('nonsense')).toBe('nonsense');
  });
});

describe('bindings', () => {
  it('ships with no defaults, so a pad does nothing until the player binds it', () => {
    expect(parseGamepadBindings(null)).toEqual({});
    expect(parseGamepadBindings('')).toEqual({});
  });

  it('only repeats focus movement, never an action', () => {
    expect(isRepeatable(STEP_FORWARD)).toBe(true);
    expect(isRepeatable({ kind: 'switch-section', delta: 1 })).toBe(true);
    expect(isRepeatable(DRAW)).toBe(false);
    expect(isRepeatable({ kind: 'activate' })).toBe(false);
  });

  it('replaces an existing binding for the same input', () => {
    const bound = assignBinding({}, 'button:0', DRAW);
    const rebound = assignBinding(bound, 'button:0', STEP_FORWARD);
    expect(rebound['button:0']).toEqual(STEP_FORWARD);
  });

  it('allows several inputs on one action and lists them in a stable order', () => {
    let bindings = assignBinding({}, 'button:2', DRAW);
    bindings = assignBinding(bindings, 'button:0', DRAW);

    expect(inputsForAction(bindings, DRAW)).toEqual(['button:0', 'button:2']);
  });

  it('treats same-named events with different payloads as different actions', () => {
    const columnOne = assignBinding({}, 'button:0', {
      kind: 'game-event',
      event: { type: 'select-column', column: 0 },
    });
    expect(
      inputsForAction(columnOne, { kind: 'game-event', event: { type: 'select-column', column: 1 } })
    ).toEqual([]);
  });

  it('clears a binding without touching the others', () => {
    const bindings = assignBinding(assignBinding({}, 'button:0', DRAW), 'button:1', STEP_FORWARD);
    const cleared = clearBinding(bindings, 'button:0');

    expect(cleared['button:0']).toBeUndefined();
    expect(cleared['button:1']).toEqual(STEP_FORWARD);
    // The original is untouched, so React state updates stay predictable.
    expect(bindings['button:0']).toEqual(DRAW);
  });

  it('round-trips through serialisation', () => {
    const bindings = assignBinding({}, 'axis:0:-', STEP_FORWARD);
    expect(parseGamepadBindings(serialiseGamepadBindings(bindings))).toEqual(bindings);
  });

  it('drops malformed stored bindings instead of trusting them', () => {
    expect(parseGamepadBindings('not json')).toEqual({});
    expect(parseGamepadBindings('[]')).toEqual({});
    expect(parseGamepadBindings('{"nonsense":"draw"}')).toEqual({});

    expect(
      parseGamepadBindings(
        JSON.stringify({
          'button:0': { kind: 'game-event', event: { type: 'nope' } },
          'button:1': { kind: 'game-event', event: { type: 'select-column', column: 99 } },
          'button:2': { kind: 'step-focus', delta: 2 },
          'button:3': { kind: 'game-event', event: { type: 'draw' } },
        })
      )
    ).toEqual({ 'button:3': { kind: 'game-event', event: { type: 'draw' } } });
  });

  it('migrates a layout saved by the earlier per-verb design', () => {
    // The author's real Xbox layout. `select-waste` collapses into `activate`,
    // as does `confirm`, and column stepping becomes section-local stepping.
    // `foundation` is left alone: it is a real action again, so an old layout
    // keeps sending from its dedicated button.
    const legacy = {
      'button:2': { kind: 'game-event', event: { type: 'draw' } },
      'button:0': { kind: 'game-event', event: { type: 'foundation' } },
      'button:5': { kind: 'move-focus', target: 'column', delta: 1 },
      'button:4': { kind: 'move-focus', target: 'column', delta: -1 },
      'button:3': { kind: 'game-event', event: { type: 'select-waste' } },
      'button:1': { kind: 'game-event', event: { type: 'cancel' } },
      'button:8': { kind: 'game-event', event: { type: 'new-game' } },
      'button:7': { kind: 'move-focus', target: 'foundation', delta: 1 },
      'button:6': { kind: 'move-focus', target: 'foundation', delta: -1 },
      'button:10': { kind: 'confirm' },
    };

    expect(parseGamepadBindings(JSON.stringify(legacy))).toEqual({
      'button:2': { kind: 'game-event', event: { type: 'draw' } },
      'button:0': { kind: 'game-event', event: { type: 'foundation' } },
      'button:5': { kind: 'step-focus', delta: 1 },
      'button:4': { kind: 'step-focus', delta: -1 },
      'button:3': { kind: 'activate' },
      'button:1': { kind: 'game-event', event: { type: 'cancel' } },
      'button:8': { kind: 'game-event', event: { type: 'new-game' } },
      'button:10': { kind: 'activate' },
    });
  });

  it('drops legacy foundation stepping, which has no equivalent', () => {
    const migrated = parseGamepadBindings(
      JSON.stringify({ 'button:7': { kind: 'move-focus', target: 'foundation', delta: 1 } })
    );
    expect(migrated).toEqual({});
  });

  it('survives storage that throws', () => {
    const hostile: Storage = {
      length: 0,
      clear: () => undefined,
      key: () => null,
      getItem: () => {
        throw new Error('denied');
      },
      setItem: () => {
        throw new Error('denied');
      },
      removeItem: () => undefined,
    };

    expect(loadGamepadBindings(hostile, 'Pad A')).toEqual({});
    expect(() => saveGamepadBindings(hostile, 'Pad A', {})).not.toThrow();
  });

  it('keeps each pad\'s layout separate', () => {
    // The bug this fixes: a stick plugged in after a SNES pad inherited the
    // SNES buttons, because one mapping was shared by every device.
    const storage = memoryStorage();

    saveGamepadBindings(storage, 'Pad A', assignBinding({}, 'button:2', DRAW));
    saveGamepadBindings(storage, 'Pad B', assignBinding({}, 'button:0', DRAW));

    expect(loadGamepadBindings(storage, 'Pad A')).toEqual({ 'button:2': DRAW });
    expect(loadGamepadBindings(storage, 'Pad B')).toEqual({ 'button:0': DRAW });
    // A pad that was never configured has nothing, so its profile applies.
    expect(loadGamepadBindings(storage, 'Pad C')).toEqual({});
    expect(hasStoredBindings(storage, 'Pad C')).toBe(false);
  });

  it('discards a layout saved by the old global key rather than misattributing it', () => {
    // The old key recorded no pad, so it cannot be attributed. Adopting it gave
    // one controller's buttons to whichever pad connected first; the shipped
    // profile is the safer answer.
    const storage = memoryStorage();
    storage.setItem(LEGACY_GAMEPAD_BINDINGS_STORAGE_KEY, JSON.stringify({ 'button:4': DRAW }));

    expect(loadGamepadBindings(storage, 'Pad A')).toEqual({});
    expect(storage.getItem(LEGACY_GAMEPAD_BINDINGS_STORAGE_KEY)).toBeNull();

    // No pad is left believing it has a saved mapping, so every pad falls back
    // to its own shipped profile.
    expect(hasStoredBindings(storage, 'Pad A')).toBe(false);
    expect(loadGamepadBindings(storage, 'Pad B')).toEqual({});
    expect(hasStoredBindings(storage, 'Pad B')).toBe(false);
  });

  it('distinguishes "never configured" from "deliberately cleared"', () => {
    const store = new Map<string, string>();
    const storage = {
      length: 0,
      clear: () => store.clear(),
      key: (index: number) => [...store.keys()][index] ?? null,
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => void store.set(key, value),
      removeItem: (key: string) => void store.delete(key),
    } satisfies Storage;

    expect(hasStoredBindings(storage, 'Pad A')).toBe(false);

    // What "Clear all" writes: an empty mapping, not a missing key.
    storage.setItem(bindingsStorageKey('Pad A'), '{}');

    expect(hasStoredBindings(storage, 'Pad A')).toBe(true);
  });

  it('reports no stored mapping when storage throws', () => {
    const hostile = {
      getItem: () => {
        throw new Error('denied');
      },
    } as unknown as Storage;

    expect(hasStoredBindings(hostile, 'Pad A')).toBe(false);
  });

  it('persists and reloads through storage', () => {
    const store = new Map<string, string>();
    const storage = {
      length: 0,
      clear: () => store.clear(),
      key: (index: number) => [...store.keys()][index] ?? null,
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => void store.set(key, value),
      removeItem: (key: string) => void store.delete(key),
    } satisfies Storage;

    const bindings = assignBinding({}, 'button:5', DRAW);
    saveGamepadBindings(storage, 'Pad A', bindings);

    expect(loadGamepadBindings(storage, 'Pad A')).toEqual(bindings);
  });

  it('binds only the actions a cursor cannot express', () => {
    // Picking a card up, moving it and sending it to a foundation are all
    // `activate`, so binding them separately would ask the player to learn the
    // game twice. What is left are the verbs with no pile to point at.
    const boundEventTypes = new Set(
      GAMEPAD_ACTIONS.flatMap((definition) =>
        definition.action.kind === 'game-event' ? [definition.action.event.type] : []
      )
    );

    // `foundation` is back as an optional dedicated action: some pads have a
    // spare button, and it is the only way to send from the pile you are
    // holding without first moving the cursor to a foundation. Narrowing a run
    // now lives on Act, so both keyboard verbs are reachable.
    expect(boundEventTypes).toEqual(new Set(['foundation', 'draw', 'cancel', 'new-game']));
    expect(GAMEPAD_ACTIONS.map((definition) => definition.action.kind)).toContain('activate');
  });

  it('covers every pile the game can act on with a cursor stop', () => {
    // Waste, seven columns and four foundation piles; the ring visits all of
    // them, which is what keeps `activate` able to reach every move.
    expect(FOCUS_RING).toHaveLength(12);
    expect(new Set(FOCUS_RING.map((stop) => stop.section))).toEqual(
      new Set(['waste', 'tableau', 'foundation'])
    );
  });
});

describe('pad profiles', () => {
  const XBOX = 'Xbox Wireless Controller (STANDARD GAMEPAD)';

  it('matches the Xbox pad regardless of Chrome appending hardware ids', () => {
    // Chrome's suffix differs between machines for the same controller.
    expect(
      profileForPadId('Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)')
        ?.label
    ).toBe('Xbox Wireless Controller');
    expect(profileForPadId(XBOX)?.label).toBe('Xbox Wireless Controller');
    expect(profileForPadId(`  ${XBOX.toUpperCase()}  `)?.label).toBe('Xbox Wireless Controller');
  });

  it('has no profile for any other pad, so they stay unbound', () => {
    expect(profileForPadId('Sony DualSense (STANDARD GAMEPAD)')).toBeNull();
    expect(profileForPadId('Nintendo Switch Pro Controller')).toBeNull();
    expect(profileForPadId('')).toBeNull();
    expect(profileForPadId(null)).toBeNull();
  });

  describe('the Pi-Hut SNES pad', () => {
    // Reported with a generic device name and the USB ids appended.
    const REPORTED = 'usb gamepad            (Vendor: 0810 Product: e501)';

    it('matches the id as reported, with its irregular spacing', () => {
      expect(profileForPadId(REPORTED)?.label).toBe('Pi-Hut SNES controller');
    });

    it('still matches when only the name is reported', () => {
      // Some environments do not expose the ids. The name is all there is, so
      // the profile falls back to it rather than leaving the pad unbound.
      expect(profileForPadId('USB Gamepad')?.label).toBe('Pi-Hut SNES controller');
      expect(profileForPadId('usb gamepad            ')?.label).toBe('Pi-Hut SNES controller');
    });

    it('trusts ids over the name when they disagree', () => {
      // A different device that also calls itself "USB Gamepad" must not be
      // given an SNES layout just because the name collides.
      expect(profileForPadId('usb gamepad (Vendor: 1234 Product: abcd)')).toBeNull();
      expect(profileForPadId('USB Gamepad (Vendor: 0810 Product: 1234)')).toBeNull();
    });

    it('ships the SNES layout, stepping on the d-pad axes the adapter reports', () => {
      // The d-pad arrives as axes on this adapter, not as buttons: left/right
      // on axis 0, up/down on axis 1. An earlier layout bound buttons 4/5 and
      // could never fire on hardware that only sends axes.
      expect(profileForPadId(REPORTED)?.bindings).toEqual({
        'button:1': { kind: 'game-event', event: { type: 'cancel' } },
        'button:2': { kind: 'activate' },
        'button:3': { kind: 'game-event', event: { type: 'draw' } },
        'axis:0:-': { kind: 'step-focus', delta: -1 },
        'axis:0:+': { kind: 'step-focus', delta: 1 },
        'axis:1:-': { kind: 'switch-section', delta: 1 },
        'axis:1:+': { kind: 'switch-section', delta: -1 },
        'button:9': { kind: 'game-event', event: { type: 'new-game' } },
      });
    });

    it('is recognised from a connected pad just like the Xbox one', () => {
      const resolved = resolveBindings({}, false, [REPORTED]);
      expect(resolved.profile?.label).toBe('Pi-Hut SNES controller');
      expect(Object.keys(resolved.bindings)).toHaveLength(8);
    });
  });

  it('normalises a name without leaving the id bracket behind', () => {
    // Stripping the `Vendor:` tail must not leave a dangling parenthesis, or
    // every stored key would be subtly wrong.
    expect(normalisePadId('usb gamepad            (Vendor: 0810 Product: e501)')).toBe('usb gamepad');
    expect(normalisePadId('Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)'))
      .toBe('xbox wireless controller standard gamepad');
    // A name with a balanced qualifier keeps it intact.
    expect(normalisePadId('Some Pad (Wireless)')).toBe('some pad (wireless)');
    expect(normalisePadId('USB Gamepad')).toBe('usb gamepad');
  });

  it('reads the hardware ids Chromium appends', () => {
    expect(parseHardwareIds('usb gamepad (Vendor: 0810 Product: e501)')).toEqual({
      vendor: '0810',
      product: 'e501',
    });
    expect(parseHardwareIds('Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)'))
      .toEqual({ vendor: '045e', product: '0b13' });
    // No ids reported at all.
    expect(parseHardwareIds('USB Gamepad')).toBeNull();
    expect(parseHardwareIds('')).toBeNull();
  });

  it('reads the hardware ids Firefox prefixes', () => {
    // Firefox reports `045e-02fd-<name>` instead of a bracketed suffix. Missing
    // this left the pad unbound, because the profile matches on ids.
    expect(parseHardwareIds('045e-02fd-Xbox Wireless Controller')).toEqual({
      vendor: '045e',
      product: '02fd',
    });
    expect(normalisePadId('045e-02fd-Xbox Wireless Controller')).toBe('xbox wireless controller');
    expect(profileForPadId('045e-02fd-Xbox Wireless Controller')?.label).toBe(
      'Xbox Wireless Controller'
    );
  });

  it('ships the verified Xbox layout', () => {
    const profile = profileForPadId(XBOX);
    expect(profile?.bindings).toEqual({
      'button:0': { kind: 'activate' },
      'button:1': { kind: 'game-event', event: { type: 'cancel' } },
      'button:2': { kind: 'game-event', event: { type: 'draw' } },
      'button:4': { kind: 'step-focus', delta: -1 },
      'button:5': { kind: 'step-focus', delta: 1 },
      'button:6': { kind: 'switch-section', delta: -1 },
      'button:7': { kind: 'switch-section', delta: 1 },
      'button:9': { kind: 'game-event', event: { type: 'new-game' } },
    });
  });

  it('applies the profile once that pad is connected', () => {
    const resolved = resolveBindings({}, false, [XBOX]);
    expect(resolved.profile?.label).toBe('Xbox Wireless Controller');
    expect(Object.keys(resolved.bindings)).toHaveLength(8);
  });

  it('applies nothing when the connected pad has no profile', () => {
    const resolved = resolveBindings({}, false, ['Sony DualSense (STANDARD GAMEPAD)']);
    expect(resolved).toEqual({ bindings: {}, profile: null });
  });

  it('applies nothing when no pad is connected', () => {
    expect(resolveBindings({}, false, [])).toEqual({ bindings: {}, profile: null });
  });

  it('resolves only the pad in play, not whichever pad happens to be connected', () => {
    // The bindings belong to the first pad, so the profile must too. Scanning
    // the rest would apply one controller's layout to a different device.
    expect(
      resolveBindings({}, false, ['Sony DualSense (STANDARD GAMEPAD)', XBOX]).profile
    ).toBeNull();
    expect(resolveBindings({}, false, [XBOX, 'Sony DualSense (STANDARD GAMEPAD)']).profile?.label)
      .toBe('Xbox Wireless Controller');
  });

  it('never overrides a saved mapping, even with the Xbox pad connected', () => {
    const saved = { 'button:0': { kind: 'game-event', event: { type: 'draw' } } };
    expect(resolveBindings(saved as never, true, [XBOX])).toEqual({
      bindings: saved,
      profile: null,
    });
  });

  it('treats a deliberately cleared mapping as the player\'s choice', () => {
    // An empty object is indistinguishable from a fresh install in memory, so
    // the distinction is storage presence - which `hasStored` carries.
    expect(resolveBindings({}, true, [XBOX])).toEqual({ bindings: {}, profile: null });
  });
});

describe('the classic arcade controller', () => {
  const STICK = 'Generic USB Joystick (STANDARD GAMEPAD Vendor: 0079 Product: 0006)';

  it('matches on its own ids, with no ambiguity to resolve', () => {
    const profiles = profilesForPadId(STICK);
    expect(profiles).toHaveLength(1);
    expect(profiles[0].label).toBe('Classic arcade controller');
  });

  it('ships the stick layout as the source defines it, on axes 0 and 1', () => {
    // Pinned to the shipped constants. Note the source comment says axes 1/2;
    // the constants say 0/1, and the constants are what run.
    expect(profileForPadId(STICK)?.bindings).toEqual({
      'button:0': { kind: 'activate' },
      'button:1': { kind: 'game-event', event: { type: 'draw' } },
      'button:2': { kind: 'game-event', event: { type: 'cancel' } },
      'button:9': { kind: 'game-event', event: { type: 'new-game' } },
      'axis:0:-': { kind: 'step-focus', delta: -1 },
      'axis:0:+': { kind: 'step-focus', delta: 1 },
      'axis:1:-': { kind: 'switch-section', delta: -1 },
      'axis:1:+': { kind: 'switch-section', delta: 1 },
    });
  });

  it('does not match on its generic name alone', () => {
    // `Generic USB Joystick` would claim unrelated pads, so the name is not a
    // fallback here the way it is for the Pi-Hut adapter.
    expect(profileForPadId('Generic USB Joystick')).toBeNull();
    expect(profileForPadId('Generic USB Joystick (Vendor: 1234 Product: 5678)')).toBeNull();
  });
});

describe('pads that share a device id', () => {
  const ADAPTER = 'usb gamepad            (Vendor: 0810 Product: e501)';

  it('offers both controllers on the one id the adapter reports', () => {
    // The Pi-Hut adapter reports its own ids, not the pad's, so the id cannot
    // say whether a SNES or a Genesis pad is attached.
    expect(profilesForPadId(ADAPTER).map((profile) => profile.id)).toEqual([
      'snes-usb',
      'genesis-usb',
    ]);
  });

  it('defaults to the SNES layout when the player has not chosen', () => {
    expect(profileForPadId(ADAPTER)?.id).toBe('snes-usb');
    expect(resolveBindings({}, false, [ADAPTER]).profile?.id).toBe('snes-usb');
  });

  it('uses the chosen variant, whatever the default is', () => {
    const resolved = resolveBindings({}, false, [ADAPTER], {
      [normalisePadId(ADAPTER)]: 'genesis-usb',
    });

    expect(resolved.profile?.id).toBe('genesis-usb');
    expect(resolved.bindings).toEqual({
      'button:1': { kind: 'game-event', event: { type: 'draw' } },
      'button:2': { kind: 'activate' },
      'button:5': { kind: 'game-event', event: { type: 'cancel' } },
      'button:9': { kind: 'game-event', event: { type: 'new-game' } },
      'axis:0:-': { kind: 'step-focus', delta: -1 },
      'axis:0:+': { kind: 'step-focus', delta: 1 },
      'axis:1:-': { kind: 'switch-section', delta: 1 },
      'axis:1:+': { kind: 'switch-section', delta: -1 },
    });
  });

  it('remembers a choice independently of the hardware-id suffix', () => {
    // Stored against the normalised name, so it survives Chrome changing the
    // ids it appends.
    const choices = { [normalisePadId(ADAPTER)]: 'genesis-usb' };
    expect(
      resolveBindings({}, false, ['usb gamepad (Vendor: 0810 Product: e501)'], choices).profile?.id
    ).toBe('genesis-usb');
  });

  it('falls back to the default when a remembered profile no longer exists', () => {
    expect(
      resolveBindings({}, false, [ADAPTER], { [normalisePadId(ADAPTER)]: 'megadrive-9pin' })
        .profile?.id
    ).toBe('snes-usb');
  });

  it('does not offer a choice for pads whose id is unambiguous', () => {
    expect(profilesForPadId('Xbox Wireless Controller (STANDARD GAMEPAD)')).toHaveLength(1);
    expect(profilesForPadId('Sony DualSense (STANDARD GAMEPAD)')).toHaveLength(0);
  });

  it('drops stored choices that are not real profiles', () => {
    expect(
      parseProfileChoices(
        JSON.stringify({ 'usb gamepad': 'genesis-usb', other: 'nonsense', bad: 42 })
      )
    ).toEqual({ 'usb gamepad': 'genesis-usb' });
    expect(parseProfileChoices('not json')).toEqual({});
    expect(parseProfileChoices('[]')).toEqual({});
  });
});

describe('ordering inputs', () => {
  /**
   * `seenInputs` is rendered as a list under the drawing, so its order is what
   * the player reads. It has to be a total order over the pad's inputs, or the
   * list reshuffles every time a new button is pressed.
   */
  it('orders buttons before axes, whatever their indices', () => {
    expect(compareInputs('button:0', 'axis:0:+')).toBeLessThan(0);
    expect(compareInputs('axis:0:+', 'button:5')).toBeGreaterThan(0);
  });

  it('orders by index within a kind, numerically rather than as text', () => {
    // A string sort would put button 10 before button 7.
    expect(compareInputs('button:7', 'button:10')).toBeLessThan(0);
    expect(compareInputs('button:10', 'button:7')).toBeGreaterThan(0);
  });

  it('orders an axis by index before direction', () => {
    expect(compareInputs('axis:1:-', 'axis:0:+')).toBeGreaterThan(0);
    expect(compareInputs('axis:0:-', 'axis:0:+')).toBeLessThan(0);
    expect(compareInputs('axis:0:+', 'axis:0:-')).toBeGreaterThan(0);
  });

  it('sorts a shuffled list into buttons then axes by index', () => {
    const inputs = ['axis:1:+', 'button:10', 'axis:0:-', 'button:2', 'axis:0:+'];

    expect([...inputs].sort(compareInputs)).toEqual([
      'button:2',
      'button:10',
      'axis:0:-',
      'axis:0:+',
      'axis:1:+',
    ]);
  });

  it('falls back to text order for anything it cannot parse', () => {
    // Nothing in the app produces an unparseable key, but the comparator is
    // exported and a thrown error here would take out the whole list.
    expect(compareInputs('junk', 'button:1')).toBeGreaterThan(0);
    expect(compareInputs('button:1', 'junk')).toBeLessThan(0);
    expect(compareInputs('junk', 'alskdf')).toBeGreaterThan(0);
  });
});

describe('gamepad tracker', () => {
  const trackerWith = (bindings: Record<string, GamepadAction> = {}) =>
    createGamepadTracker(() => bindings);

  it('reports a press once, not once per frame', () => {
    const tracker = trackerWith({ 'button:0': DRAW });

    expect(tracker.poll([pad({ pressed: [0] })], 0).actions).toEqual([
      expect.objectContaining({ input: 'button:0', action: DRAW }),
    ]);

    // Held across several frames.
    for (const now of [16, 32, 48, 1000]) {
      expect(tracker.poll([pad({ pressed: [0] })], now).actions).toEqual([]);
    }
  });

  it('reports the press again after release and re-press', () => {
    const tracker = trackerWith({ 'button:0': DRAW });

    tracker.poll([pad({ pressed: [0] })], 0);
    tracker.poll([pad({ pressed: [] })], 16);
    const again = tracker.poll([pad({ pressed: [0] })], 32);

    expect(again.actions).toHaveLength(1);
  });

  it('repeats a focus action only after the initial delay, then on an interval', () => {
    const tracker = trackerWith({ 'button:0': STEP_FORWARD });

    tracker.poll([pad({ pressed: [0] })], 0);
    expect(tracker.poll([pad({ pressed: [0] })], REPEAT_DELAY_MS - 1).actions).toEqual([]);
    expect(tracker.poll([pad({ pressed: [0] })], REPEAT_DELAY_MS).actions).toHaveLength(1);
    expect(tracker.poll([pad({ pressed: [0] })], REPEAT_DELAY_MS + 1).actions).toEqual([]);
    expect(tracker.poll([pad({ pressed: [0] })], REPEAT_DELAY_MS + REPEAT_INTERVAL_MS).actions).toHaveLength(1);
  });

  it('does not repeat a game action no matter how long it is held', () => {
    const tracker = trackerWith({ 'button:0': DRAW });
    tracker.poll([pad({ pressed: [0] })], 0);

    expect(tracker.poll([pad({ pressed: [0] })], 10_000).actions).toEqual([]);
  });

  it('reports unbound presses in `inputs` so a remap can capture them', () => {
    const tracker = trackerWith();
    const result = tracker.poll([pad({ pressed: [7] })], 0);

    expect(result.inputs).toEqual([expect.objectContaining({ input: 'button:7' })]);
    expect(result.actions).toEqual([]);
  });

  it('turns a stick beyond the threshold into a directional input', () => {
    const tracker = trackerWith({ 'axis:0:-': STEP_FORWARD });
    const result = tracker.poll([pad({ axes: [-0.9, 0, 0, 0] })], 0);

    expect(result.actions).toEqual([expect.objectContaining({ input: 'axis:0:-' })]);
  });

  it('ignores stick drift below the threshold', () => {
    const tracker = trackerWith({ 'axis:0:+': STEP_FORWARD });
    const result = tracker.poll([pad({ axes: [AXIS_THRESHOLD, 0, 0, 0] })], 0);

    expect(result.actions).toEqual([]);
  });

  it('forgets held buttons on reset, so a hidden tab cannot leave one stuck', () => {
    const tracker = trackerWith({ 'button:0': DRAW });
    tracker.poll([pad({ pressed: [0] })], 0);

    tracker.reset();

    // Still physically held on reconnect, but it must read as a fresh press.
    expect(tracker.poll([pad({ pressed: [0] })], 16).actions).toHaveLength(1);
  });

  it('treats a different pad in the same slot as a new pad', () => {
    const tracker = trackerWith({ 'button:0': DRAW });
    tracker.poll([pad({ pressed: [0] })], 0);

    const swapped = tracker.poll([pad({ pressed: [0], id: 'Another Pad' })], 16);

    expect(swapped.actions).toHaveLength(1);
  });

  it('drops a pad that stops being reported, then starts it clean on return', () => {
    const tracker = trackerWith({ 'button:0': DRAW });
    tracker.poll([pad({ pressed: [0] })], 0);
    expect(tracker.connected()).toHaveLength(1);

    tracker.poll([], 16);
    expect(tracker.connected()).toEqual([]);

    expect(tracker.poll([pad({ pressed: [0] })], 32).actions).toHaveLength(1);
  });

  it('tracks connection metadata for the connected pad', () => {
    const tracker = trackerWith({ 'button:0': DRAW });
    tracker.poll([pad({ pressed: [0] })], 500);

    const [meta] = tracker.connected();
    expect(meta).toMatchObject({
      index: 0,
      id: 'Fake Pad (STANDARD GAMEPAD)',
      connectedAt: 500,
      lastActiveAt: 500,
    });
    expect(tracker.active()).toMatchObject({ index: 0 });
  });

  it('returns copies of metadata, so callers cannot mutate tracker state', () => {
    const tracker = trackerWith();
    tracker.poll([pad()], 0);

    tracker.connected()[0].id = 'tampered';

    expect(tracker.connected()[0].id).toBe('Fake Pad (STANDARD GAMEPAD)');
  });

  it('reads bindings fresh each poll, so a remap applies immediately', () => {
    let bindings: Record<string, GamepadAction> = {};
    const tracker = createGamepadTracker(() => bindings);
    tracker.poll([pad({ pressed: [0] })], 0);

    bindings = { 'button:0': DRAW };
    // Stays held: the new binding must not fire from a press it never saw.
    expect(tracker.poll([pad({ pressed: [0] })], 16).actions).toEqual([]);

    tracker.poll([pad({ pressed: [] })], 32);
    expect(tracker.poll([pad({ pressed: [0] })], 48).actions).toHaveLength(1);
  });

  it('ignores a pad reported as disconnected', () => {
    const tracker = trackerWith({ 'button:0': DRAW });
    expect(tracker.poll([pad({ pressed: [0], connected: false })], 0).actions).toEqual([]);
    expect(tracker.connected()).toEqual([]);
  });

  it('reports every held input, which is what the tester lights up', () => {
    const tracker = trackerWith({ 'button:0': DRAW });

    expect(tracker.poll([pad({ pressed: [0, 3], axes: [0.9, 0, 0, 0] })], 0).held).toEqual([
      'button:0',
      'button:3',
      'axis:0:+',
    ]);

    // Released inputs drop out, so the drawing cannot stay lit.
    expect(tracker.poll([pad({ pressed: [] })], 16).held).toEqual([]);
  });

  it('keeps reporting a held input on every frame, unlike the press signal', () => {
    // `inputs` is rising edges; `held` is state. The overlay needs the second,
    // or a light would only flash for the frame the button went down.
    const tracker = trackerWith({ 'button:0': DRAW });
    tracker.poll([pad({ pressed: [0] })], 0);

    expect(tracker.poll([pad({ pressed: [0] })], 16).inputs).toEqual([]);
    expect(tracker.poll([pad({ pressed: [0] })], 16).held).toEqual(['button:0']);
  });

  it('orders several pads by index, not by the order they are reported', () => {
    // `getGamepads` returns a sparse array whose order is not guaranteed, so the
    // list shown to the player has to be sorted or it can jump around.
    const tracker = trackerWith();
    tracker.poll([pad({ index: 2 }), pad({ index: 0 })], 0);

    expect(tracker.connected().map((meta) => meta.index)).toEqual([0, 2]);
  });

  it('remembers every input a pad has ever reported, so none stays invisible', () => {
    // The tester lists these under the drawing; an input that vanished on
    // release would make a working button look like a broken one.
    const tracker = trackerWith();
    tracker.poll([pad({ pressed: [1] })], 0);
    tracker.poll([pad({ pressed: [] })], 16);

    expect(tracker.seenInputs()).toEqual(['button:1']);
  });

  it('merges what every connected pad has reported into one ordered list', () => {
    const tracker = trackerWith();
    tracker.poll([pad({ index: 0, pressed: [3] }), pad({ index: 1, pressed: [1] })], 0);
    tracker.poll([pad({ index: 0, axes: [0.9, 0, 0, 0] }), pad({ index: 1 })], 16);

    // Buttons from both pads, numerically ordered, then the axis last.
    expect(tracker.seenInputs()).toEqual(['button:1', 'button:3', 'axis:0:+']);
  });

  it('forgets a disconnected pad, so its inputs leave the list', () => {
    const tracker = trackerWith();
    tracker.poll([pad({ index: 0, pressed: [0] }), pad({ index: 1, pressed: [5] })], 0);
    expect(tracker.seenInputs()).toEqual(['button:0', 'button:5']);

    tracker.disconnect(1);

    expect(tracker.connected().map((meta) => meta.index)).toEqual([0]);
    expect(tracker.seenInputs()).toEqual(['button:0']);
  });

  it('stops reporting a disconnected pad as active', () => {
    // The panel names the pad that last did something; naming one that is no
    // longer plugged in would be a lie the player cannot act on.
    const tracker = trackerWith();
    tracker.poll([pad({ index: 0, pressed: [0] })], 0);
    expect(tracker.active()).toMatchObject({ index: 0 });

    tracker.disconnect(0);

    expect(tracker.active()).toBeNull();
  });

  it('keeps the active pad when a different one is disconnected', () => {
    const tracker = trackerWith();
    tracker.poll([pad({ index: 0, pressed: [0] }), pad({ index: 1 })], 0);

    tracker.disconnect(1);

    expect(tracker.active()).toMatchObject({ index: 0 });
  });

  it('does not call a replacement pad active just because it reused a slot', () => {
    // The browser reuses the lowest free index, so a pad plugged in after a
    // disconnect arrives in the old one. Forgetting the active pad on
    // disconnect is what stops that new pad - which has never been pressed -
    // from being announced as the one in use.
    const tracker = trackerWith();
    tracker.poll([pad({ index: 0, pressed: [0] })], 0);

    tracker.disconnect(0);
    tracker.poll([pad({ index: 0, id: 'A Different Pad' })], 16);

    expect(tracker.active()).toBeNull();
    expect(tracker.connected()).toEqual([
      expect.objectContaining({ index: 0, id: 'A Different Pad', lastActiveAt: null }),
    ]);
  });

  it('reports the most recently used pad as active, even when it is not the lowest index', () => {
    const tracker = trackerWith();
    tracker.poll([pad({ index: 0, pressed: [0] }), pad({ index: 1 })], 0);
    tracker.poll([pad({ index: 0, pressed: [0] }), pad({ index: 1, pressed: [2] })], 16);

    expect(tracker.active()).toMatchObject({ index: 1 });
  });

  it('has no active pad until one is used', () => {
    const tracker = trackerWith();
    tracker.poll([pad()], 0);

    expect(tracker.active()).toBeNull();
  });

  it('stops naming a pad as active once it vanishes without a disconnect event', () => {
    // A pad can disappear from the reported set without the browser firing
    // `gamepaddisconnected`. The panel must not keep naming a pad that is gone.
    const tracker = trackerWith();
    tracker.poll([pad({ index: 0, pressed: [0] })], 0);
    expect(tracker.active()).toMatchObject({ index: 0 });

    tracker.poll([], 16);

    expect(tracker.connected()).toEqual([]);
    expect(tracker.active()).toBeNull();
  });

  it('does not care about an input compared against itself', () => {
    // `Array.prototype.sort` may compare an element with itself; a non-zero
    // answer there would make the order unstable.
    expect(compareInputs('button:1', 'button:1')).toBe(0);
    expect(compareInputs('axis:0:+', 'axis:0:+')).toBe(0);
  });

  it('treats an analogous button value as pressed when it passes the threshold', () => {
    // Some pads report an analogue trigger through `value` without ever setting
    // `pressed`, so the value has to be read as well.
    const tracker = trackerWith();
    const analog = pad();
    const result = tracker.poll(
      [
        {
          ...analog,
          buttons: [{ pressed: false, value: 0.9 }],
        },
      ],
      0
    );

    expect(result.held).toEqual(['button:0']);
  });

  it('treats a button with no reported value as released', () => {
    const tracker = trackerWith();
    const analog = pad();
    const result = tracker.poll(
      [
        {
          ...analog,
          buttons: [{ pressed: false }],
        },
      ],
      0
    );

    expect(result.held).toEqual([]);
  });
});

describe('observe mode', () => {
  it('mirrors a pad without acting on its bindings', () => {
    // The controller screen must not move a card behind the panel it is
    // showing, so a bound button reports itself and nothing else.
    const tracker = createGamepadTracker(() => ({ 'button:0': DRAW }), () => ({ observe: true }));

    const result = tracker.poll([pad({ pressed: [0] })], 0);

    expect(result.actions).toEqual([]);
    expect(result.held).toEqual(['button:0']);
    // Still reported, because a remap needs to capture whatever was pressed.
    expect(result.inputs).toEqual([expect.objectContaining({ input: 'button:0' })]);
  });

  it('can switch between playing and observing without losing track of the pad', () => {
    // The screen that is showing decides this, and changing screens must not
    // make the tracker forget which pads it has seen.
    let observe = true;
    const tracker = createGamepadTracker(() => ({ 'button:1': DRAW }), () => ({ observe }));

    expect(tracker.poll([pad({ pressed: [1] })], 0).actions).toEqual([]);

    observe = false;
    tracker.poll([pad({ pressed: [1] })], 16);
    // Still held, so there is no new press to act on.
    expect(tracker.poll([pad({ pressed: [1] })], 32).actions).toEqual([]);

    expect(tracker.poll([pad({ pressed: [] })], 48).actions).toEqual([]);
    expect(tracker.poll([pad({ pressed: [1] })], 64).actions).toHaveLength(1);
  });

  it('does not repeat a direction either, since nothing is acting', () => {
    const tracker = createGamepadTracker(() => ({ 'button:0': STEP_FORWARD }), () => ({
      observe: true,
    }));

    tracker.poll([pad({ pressed: [0] })], 0);
    // Well past the repeat delay, and still nothing may fire.
    expect(tracker.poll([pad({ pressed: [0] })], 10_000).actions).toEqual([]);
  });
});

describe('the focus ring', () => {
  it('positions every stop, so stepping is just arithmetic on an index', () => {
    expect(focusRingIndex({ section: 'waste', index: 0 })).toBe(0);
    expect(focusRingIndex({ section: 'tableau', index: 3 })).toBe(4);
    expect(focusRingIndex({ section: 'foundation', index: 3 })).toBe(11);
    // Out-of-range stops are reported rather than silently clamped.
    expect(focusRingIndex({ section: 'tableau', index: 9 })).toBe(-1);
  });

  it('runs waste, seven columns, then four foundation piles', () => {
    expect(FOCUS_RING.map((stop) => `${stop.section}${stop.index}`)).toEqual([
      'waste0',
      'tableau0',
      'tableau1',
      'tableau2',
      'tableau3',
      'tableau4',
      'tableau5',
      'tableau6',
      'foundation0',
      'foundation1',
      'foundation2',
      'foundation3',
    ]);
  });
});

describe('stepFocus', () => {
  it('starts on the first column when the pad has never been used', () => {
    expect(stepFocus(null, 1)).toEqual({ section: 'tableau', index: 0 });
    expect(stepFocus(null, -1)).toEqual({ section: 'tableau', index: 0 });
  });

  it('carries on into the foundations after the last column', () => {
    // The reason this matters: a pad with only two shoulder buttons could
    // never reach the foundations if stepping wrapped inside the tableau.
    expect(stepFocus({ section: 'tableau', index: 6 }, 1)).toEqual({
      section: 'foundation',
      index: 0,
    });
  });

  it('carries on into the waste when stepping back from the first column', () => {
    expect(stepFocus({ section: 'tableau', index: 0 }, -1)).toEqual({ section: 'waste', index: 0 });
  });

  it('wraps from the last foundation pile round to the waste, and back', () => {
    expect(stepFocus({ section: 'foundation', index: 3 }, 1)).toEqual({ section: 'waste', index: 0 });
    expect(stepFocus({ section: 'waste', index: 0 }, -1)).toEqual({
      section: 'foundation',
      index: 3,
    });
  });

  it('matches the documented walk: 11 steps back from tableau 4 lands on tableau 5', () => {
    // From the bug report: the whole ring is 12 stops, so 12 presses return to
    // the start and 11 presses land one short of it.
    let focus: GamepadFocus | null = { section: 'tableau', index: 3 };
    const visited: string[] = [];
    for (let i = 0; i < 11; i++) {
      focus = stepFocus(focus, -1);
      visited.push(`${focus.section}${focus.index}`);
    }

    expect(visited).toEqual([
      'tableau2',
      'tableau1',
      'tableau0',
      'waste0',
      'foundation3',
      'foundation2',
      'foundation1',
      'foundation0',
      'tableau6',
      'tableau5',
      'tableau4',
    ]);
    expect(focus).toEqual({ section: 'tableau', index: 4 });
  });

  it('recovers from a focus that is not on the ring at all', () => {
    // Defensive: a stale or hand-edited cursor could name a pile that does not
    // exist. Stepping then restarts from the default start rather than
    // indexing through -1.
    // It restarts from the default start and then takes the requested step, so
    // the result is one pile along from that start - not the start itself.
    expect(stepFocus({ section: 'tableau', index: 99 }, 1)).toEqual({
      section: 'tableau',
      index: 1,
    });
    // Backwards from the default start crosses into the waste.
    expect(stepFocus({ section: 'foundation', index: -4 }, -1)).toEqual({
      section: 'waste',
      index: 0,
    });

    // Jumping does the same, landing on the boundary after the default start.
    expect(switchSection({ section: 'tableau', index: 99 }, 1)).toEqual({
      section: 'foundation',
      index: 0,
    });
  });

  it('returns to the starting pile after a full lap in either direction', () => {
    let focus: GamepadFocus | null = { section: 'foundation', index: 3 };
    for (let i = 0; i < FOCUS_RING.length; i++) focus = stepFocus(focus, 1);
    expect(focus).toEqual({ section: 'foundation', index: 3 });

    for (let i = 0; i < FOCUS_RING.length; i++) focus = stepFocus(focus, -1);
    expect(focus).toEqual({ section: 'foundation', index: 3 });
  });
});

describe('switchSection', () => {
  it('jumps to the start of each section in the same order as stepping', () => {
    expect(switchSection({ section: 'waste', index: 0 }, 1)).toEqual({ section: 'tableau', index: 0 });
    expect(switchSection({ section: 'tableau', index: 4 }, 1)).toEqual({
      section: 'foundation',
      index: 0,
    });
    expect(switchSection({ section: 'foundation', index: 2 }, 1)).toEqual({
      section: 'waste',
      index: 0,
    });
  });

  it('enters the neighbouring section from the side it is travelling towards', () => {
    // Jumping back from the waste lands on the last foundation pile, exactly
    // where stepping back would; jumping forward from it lands on the first.
    expect(switchSection({ section: 'waste', index: 0 }, -1)).toEqual({
      section: 'foundation',
      index: 3,
    });
    expect(switchSection({ section: 'tableau', index: 0 }, -1)).toEqual({
      section: 'waste',
      index: 0,
    });
    expect(switchSection({ section: 'foundation', index: 0 }, -1)).toEqual({
      section: 'tableau',
      index: 6,
    });
  });

  it('agrees with stepping about where a boundary is crossed', () => {
    // A jump is just a longer step, so both verbs must land on the same pile
    // when the boundary is the very next stop.
    expect(switchSection({ section: 'tableau', index: 6 }, 1)).toEqual(
      stepFocus({ section: 'tableau', index: 6 }, 1)
    );
    expect(switchSection({ section: 'tableau', index: 0 }, -1)).toEqual(
      stepFocus({ section: 'tableau', index: 0 }, -1)
    );
    expect(switchSection({ section: 'foundation', index: 3 }, 1)).toEqual(
      stepFocus({ section: 'foundation', index: 3 }, 1)
    );
  });

  it('lands on the section entrance rather than carrying the old index across', () => {
    expect(switchSection({ section: 'tableau', index: 5 }, 1)).toEqual({
      section: 'foundation',
      index: 0,
    });
  });

  it('lands on the near edge when nothing is focused yet', () => {
    expect(switchSection(null, 1)).toEqual({ section: 'waste', index: 0 });
    expect(switchSection(null, -1)).toEqual({ section: 'foundation', index: 3 });
  });

  it('reaches every section from anywhere, which is what stepping must also do', () => {
    // Both verbs have to be able to leave any section, or a limited pad is
    // trapped again.
    let jumping: GamepadFocus = { section: 'tableau', index: 3 };
    const seen = new Set<string>();
    for (let i = 0; i < 3; i++) {
      jumping = switchSection(jumping, 1);
      seen.add(jumping.section);
    }
    expect(seen).toEqual(new Set(['tableau', 'foundation', 'waste']));
  });
});

describe('focusTarget', () => {
  it('names the pile the cursor is on, which is what activate commits to', () => {
    expect(focusTarget({ section: 'waste', index: 0 })).toEqual({ kind: 'waste' });
    expect(focusTarget({ section: 'tableau', index: 3 })).toEqual({ kind: 'tableau', column: 3 });
    expect(focusTarget({ section: 'foundation', index: 2 })).toEqual({
      kind: 'foundation',
      pile: 2,
    });
  });
});
