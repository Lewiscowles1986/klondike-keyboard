import {
  isRepeatable,
  type GamepadAction,
  type GamepadBindings,
  type GamepadInputKey,
} from './bindings';

/**
 * A single frame of a pad's control state. Deliberately a plain object rather
 * than a `Gamepad`, so the tracker can be driven by tests (and by a replay)
 * without a browser or hardware.
 */
export type GamepadSnapshot = {
  index: number;
  id: string;
  mapping: string;
  connected: boolean;
  buttons: readonly { pressed: boolean; value?: number }[];
  axes: readonly number[];
};

/** Identity and liveness of a pad, as shown in the UI. */
export type GamepadMeta = {
  index: number;
  id: string;
  mapping: string;
  connectedAt: number;
  /** When this pad last produced a new input; `null` until it is used. */
  lastActiveAt: number | null;
};

export type GamepadSignal = {
  input: GamepadInputKey;
  pad: GamepadMeta;
};

export type GamepadBoundSignal = GamepadSignal & { action: GamepadAction };

export type GamepadPollResult = {
  /** Rising edges for every input, bound or not, so a remap UI can capture. */
  inputs: GamepadSignal[];
  /** Inputs that had a binding at poll time, in press order. */
  actions: GamepadBoundSignal[];
};

/** How far a stick must travel before it counts as a direction. */
export const AXIS_THRESHOLD = 0.5;
/** How long a repeatable input must be held before it repeats. */
export const REPEAT_DELAY_MS = 350;
/** Gap between repeats once repeating has started. */
export const REPEAT_INTERVAL_MS = 120;

type PadState = {
  meta: GamepadMeta;
  /** Inputs down as of the previous poll. */
  down: Set<GamepadInputKey>;
  /** For repeatable inputs being held: the next time they should fire. */
  nextRepeatAt: Map<GamepadInputKey, number>;
};

export type GamepadTracker = {
  /** Feeds one frame of every pad's state and returns the resulting signals. */
  poll: (snapshots: readonly GamepadSnapshot[], now: number) => GamepadPollResult;
  /** Pads currently connected, ordered by index. */
  connected: () => GamepadMeta[];
  /** The pad that most recently produced input, if any. */
  active: () => GamepadMeta | null;
  /** Forgets a pad, so a reconnect starts from a clean state. */
  disconnect: (index: number) => void;
  /** Forgets every pad, e.g. when the page is hidden. */
  reset: () => void;
};

function downInputs(snapshot: GamepadSnapshot): GamepadInputKey[] {
  const keys: GamepadInputKey[] = [];

  snapshot.buttons.forEach((button, index) => {
    if (button.pressed || (button.value ?? 0) > AXIS_THRESHOLD) {
      keys.push(`button:${index}`);
    }
  });

  snapshot.axes.forEach((value, index) => {
    if (Math.abs(value) <= AXIS_THRESHOLD) return;
    keys.push(`axis:${index}:${value > 0 ? '+' : '-'}`);
  });

  return keys;
}

/**
 * Tracks which inputs are held and turns frames into discrete signals.
 *
 * A button that is held produces one signal, not one per frame: repeat is
 * limited to cursor movement, where holding a direction to travel is the
 * expected behaviour. Everything else fires on the rising edge only, which is
 * what keeps a held Draw button from emptying the deck.
 *
 * Bindings are read through `getBindings` on every poll, so a remap takes
 * effect on the next frame without rebuilding the tracker (or the loop).
 */
export function createGamepadTracker(getBindings: () => GamepadBindings): GamepadTracker {
  const pads = new Map<number, PadState>();
  let activeIndex: number | null = null;

  const connect = (snapshot: GamepadSnapshot, now: number): PadState => ({
    meta: {
      index: snapshot.index,
      id: snapshot.id,
      mapping: snapshot.mapping,
      connectedAt: now,
      lastActiveAt: null,
    },
    down: new Set(),
    nextRepeatAt: new Map(),
  });

  return {
    poll(snapshots, now) {
      const bindings = getBindings();
      const inputs: GamepadSignal[] = [];
      const actions: GamepadBoundSignal[] = [];
      const seen = new Set<number>();

      for (const snapshot of snapshots) {
        if (!snapshot.connected) continue;
        seen.add(snapshot.index);

        let pad = pads.get(snapshot.index);
        if (!pad) {
          pad = connect(snapshot, now);
          pads.set(snapshot.index, pad);
        } else if (pad.meta.id !== snapshot.id || pad.meta.mapping !== snapshot.mapping) {
          // A different pad now occupies this slot; treat it as new so no
          // button from the old one is considered held.
          pad = connect(snapshot, now);
          pads.set(snapshot.index, pad);
        }

        const current = downInputs(snapshot);
        const currentSet = new Set(current);

        for (const key of current) {
          const isNew = !pad.down.has(key);
          const dueRepeat = pad.nextRepeatAt.get(key);
          const shouldRepeat = !isNew && dueRepeat !== undefined && now >= dueRepeat;

          if (isNew) {
            pad.down.add(key);
            pad.nextRepeatAt.delete(key);
            pad.meta.lastActiveAt = now;
            activeIndex = snapshot.index;
            inputs.push({ input: key, pad: pad.meta });
          }

          const action = bindings[key];
          if (!action || (!isNew && !shouldRepeat)) continue;

          actions.push({ input: key, pad: pad.meta, action });

          if (isRepeatable(action)) {
            pad.nextRepeatAt.set(
              key,
              isNew ? now + REPEAT_DELAY_MS : (dueRepeat ?? now) + REPEAT_INTERVAL_MS
            );
          } else {
            pad.nextRepeatAt.delete(key);
          }
        }

        for (const key of pad.down) {
          if (!currentSet.has(key)) {
            pad.down.delete(key);
            pad.nextRepeatAt.delete(key);
          }
        }
      }

      // A pad that is no longer reported has been unplugged; dropping it here
      // means a reconnect cannot leave a button stuck in the held state.
      for (const index of pads.keys()) {
        if (!seen.has(index)) pads.delete(index);
      }

      return { inputs, actions };
    },

    connected() {
      // Copies, not the live meta objects: callers compare snapshots to decide
      // whether anything changed, and the live object is mutated on each press.
      return [...pads.values()]
        .map((pad) => ({ ...pad.meta }))
        .sort((a, b) => a.index - b.index);
    },

    active() {
      if (activeIndex === null) return null;
      const pad = pads.get(activeIndex);
      return pad ? { ...pad.meta } : null;
    },

    disconnect(index) {
      pads.delete(index);
      if (activeIndex === index) activeIndex = null;
    },

    reset() {
      pads.clear();
      activeIndex = null;
    },
  };
}
