import {
  assignBinding,
  clearBinding,
  describeInput,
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
import { moveFocus } from './use-gamepad-input';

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
const NEXT_COLUMN: GamepadAction = { kind: 'move-focus', target: 'column', delta: 1 };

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

  it('only repeats focus movement, never a game action', () => {
    expect(isRepeatable(NEXT_COLUMN)).toBe(true);
    expect(isRepeatable(DRAW)).toBe(false);
    expect(isRepeatable({ kind: 'confirm' })).toBe(false);
  });

  it('replaces an existing binding for the same input', () => {
    const bound = assignBinding({}, 'button:0', DRAW);
    const rebound = assignBinding(bound, 'button:0', NEXT_COLUMN);
    expect(rebound['button:0']).toEqual(NEXT_COLUMN);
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
    const bindings = assignBinding(assignBinding({}, 'button:0', DRAW), 'button:1', NEXT_COLUMN);
    const cleared = clearBinding(bindings, 'button:0');

    expect(cleared['button:0']).toBeUndefined();
    expect(cleared['button:1']).toEqual(NEXT_COLUMN);
    // The original is untouched, so React state updates stay predictable.
    expect(bindings['button:0']).toEqual(DRAW);
  });

  it('round-trips through serialisation', () => {
    const bindings = assignBinding({}, 'axis:0:-', NEXT_COLUMN);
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
          'button:2': { kind: 'move-focus', target: 'column', delta: 2 },
          'button:3': { kind: 'game-event', event: { type: 'draw' } },
        })
      )
    ).toEqual({ 'button:3': { kind: 'game-event', event: { type: 'draw' } } });
  });

  it('drops a card source stored against a bound button, which has no pointer', () => {
    expect(
      parseGamepadBindings(
        JSON.stringify({
          'button:0': {
            kind: 'game-event',
            event: { type: 'foundation', from: { kind: 'waste' } },
          },
        })
      )
    ).toEqual({ 'button:0': { kind: 'game-event', event: { type: 'foundation' } } });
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

  it('offers a bindable action for every event the keyboard can produce', () => {
    const bound = new Set(
      GAMEPAD_ACTIONS.filter((definition) => definition.action.kind === 'game-event').map(
        (definition) => (definition.action as Extract<GamepadAction, { kind: 'game-event' }>).event.type
      )
    );

    for (const type of [
      'draw',
      'foundation',
      'select-waste',
      'cancel',
      'new-game',
    ] as const) {
      expect(bound).toContain(type);
    }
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
    const tracker = trackerWith({ 'button:0': NEXT_COLUMN });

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
    const tracker = trackerWith({ 'axis:0:-': NEXT_COLUMN });
    const result = tracker.poll([pad({ axes: [-0.9, 0, 0, 0] })], 0);

    expect(result.actions).toEqual([expect.objectContaining({ input: 'axis:0:-' })]);
  });

  it('ignores stick drift below the threshold', () => {
    const tracker = trackerWith({ 'axis:0:+': NEXT_COLUMN });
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

describe('moveFocus', () => {
  it('starts at the first item when entering a row forwards', () => {
    expect(moveFocus(null, 'column', 1)).toEqual({ target: 'column', index: 0 });
    expect(moveFocus(null, 'foundation', 1)).toEqual({ target: 'foundation', index: 0 });
  });

  it('starts at the last item when entering a row backwards', () => {
    expect(moveFocus(null, 'column', -1)).toEqual({ target: 'column', index: 6 });
    expect(moveFocus(null, 'foundation', -1)).toEqual({ target: 'foundation', index: 3 });
  });

  it('wraps within a row', () => {
    expect(moveFocus({ target: 'column', index: 6 }, 'column', 1)).toEqual({
      target: 'column',
      index: 0,
    });
    expect(moveFocus({ target: 'column', index: 0 }, 'column', -1)).toEqual({
      target: 'column',
      index: 6,
    });
  });

  it('restarts at the near edge when switching rows', () => {
    expect(moveFocus({ target: 'column', index: 4 }, 'foundation', 1)).toEqual({
      target: 'foundation',
      index: 0,
    });
    expect(moveFocus({ target: 'foundation', index: 1 }, 'column', -1)).toEqual({
      target: 'column',
      index: 6,
    });
  });
});
