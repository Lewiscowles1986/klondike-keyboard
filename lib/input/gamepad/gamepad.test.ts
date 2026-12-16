import {
  assignBinding,
  clearBinding,
  describeInput,
  FOCUS_SECTIONS,
  FOCUS_SECTION_SIZES,
  GAMEPAD_BINDINGS_STORAGE_KEY,
  hasStoredBindings,
  profileForPadId,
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
  createGamepadTracker,
  REPEAT_DELAY_MS,
  REPEAT_INTERVAL_MS,
  type GamepadSnapshot,
} from './gamepad-tracker';
import { focusTarget, stepFocus, switchSection } from './use-gamepad-input';

const BUTTON_COUNT = 16;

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
    // The author's real Xbox layout. `foundation` and `select-waste` collapse
    // into `activate`, `confirm` becomes `activate`, and column stepping
    // becomes section-local stepping.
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
      'button:0': { kind: 'activate' },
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

    expect(loadGamepadBindings(hostile)).toEqual({});
    expect(() => saveGamepadBindings(hostile, {})).not.toThrow();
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

    expect(hasStoredBindings(storage)).toBe(false);

    // What "Clear all" writes: an empty mapping, not a missing key.
    storage.setItem(GAMEPAD_BINDINGS_STORAGE_KEY, '{}');

    expect(hasStoredBindings(storage)).toBe(true);
  });

  it('reports no stored mapping when storage throws', () => {
    const hostile = {
      getItem: () => {
        throw new Error('denied');
      },
    } as unknown as Storage;

    expect(hasStoredBindings(hostile)).toBe(false);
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
    saveGamepadBindings(storage, bindings);

    expect(loadGamepadBindings(storage)).toEqual(bindings);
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

    expect(boundEventTypes).toEqual(new Set(['draw', 'cancel', 'new-game']));
    expect(GAMEPAD_ACTIONS.map((definition) => definition.action.kind)).toContain('activate');
  });

  it('covers every pile the game can act on with a cursor section', () => {
    // Waste, seven columns and four foundation piles; the cursor walks all of
    // them, which is what keeps `activate` able to reach every move.
    expect(FOCUS_SECTIONS).toEqual(['waste', 'tableau', 'foundation']);
    expect(FOCUS_SECTION_SIZES).toEqual({ waste: 1, tableau: 7, foundation: 4 });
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

  it('finds the Xbox pad even when another pad is listed first', () => {
    const resolved = resolveBindings({}, false, ['Sony DualSense (STANDARD GAMEPAD)', XBOX]);
    expect(resolved.profile?.label).toBe('Xbox Wireless Controller');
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
});

describe('stepFocus', () => {
  it('starts in the tableau, where most play begins', () => {
    expect(stepFocus(null, 1)).toEqual({ section: 'tableau', index: 0 });
    expect(stepFocus(null, -1)).toEqual({ section: 'tableau', index: 6 });
  });

  it('wraps within the current section', () => {
    expect(stepFocus({ section: 'tableau', index: 6 }, 1)).toEqual({ section: 'tableau', index: 0 });
    expect(stepFocus({ section: 'tableau', index: 0 }, -1)).toEqual({ section: 'tableau', index: 6 });
  });

  it('stays inside the waste, which has a single stop', () => {
    expect(stepFocus({ section: 'waste', index: 0 }, 1)).toEqual({ section: 'waste', index: 0 });
  });

  it('wraps the four foundation piles', () => {
    expect(stepFocus({ section: 'foundation', index: 3 }, 1)).toEqual({
      section: 'foundation',
      index: 0,
    });
  });
});

describe('switchSection', () => {
  it('jumps forward through waste, tableau, then foundation', () => {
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

  it('jumps backwards, wrapping past the waste', () => {
    expect(switchSection({ section: 'waste', index: 0 }, -1)).toEqual({
      section: 'foundation',
      index: 0,
    });
    expect(switchSection({ section: 'foundation', index: 3 }, -1)).toEqual({
      section: 'tableau',
      index: 0,
    });
  });

  it('lands on the near edge when nothing is focused yet', () => {
    expect(switchSection(null, 1)).toEqual({ section: 'waste', index: 0 });
    expect(switchSection(null, -1)).toEqual({ section: 'foundation', index: 0 });
  });

  it('lands on the first stop rather than carrying the old index across', () => {
    expect(switchSection({ section: 'tableau', index: 5 }, 1)).toEqual({
      section: 'foundation',
      index: 0,
    });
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
