import {
  isRepeatable,
  parseInputKey,
  type GamepadAction,
  type GamepadBindings,
  type GamepadInputKey,
} from './bindings';

/** One frame of a pad's state as a plain object, so the tracker runs without a browser. */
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
  /** Every input down as of this frame, for a pad that is being tested. */
  held: GamepadInputKey[];
};

export type GamepadTrackerOptions = {
  /** Report presses and held state without acting on bindings (D19). */
  observe?: boolean;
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
  /** Every input this pad has reported, so an incomplete drawing cannot hide a working button. */
  seen: Set<GamepadInputKey>;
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
  /** Every input the connected pads have reported, in a stable order. */
  seenInputs: () => GamepadInputKey[];
};

/** Orders inputs buttons-first, then by index and direction. */
export function compareInputs(a: GamepadInputKey, b: GamepadInputKey): number {
  const left = parseInputKey(a);
  const right = parseInputKey(b);
  if (!left || !right) return a.localeCompare(b);
  if (left.kind !== right.kind) return left.kind === 'button' ? -1 : 1;
  if (left.index !== right.index) return left.index - right.index;
  // Only axes reach here.
  const leftDirection = left.kind === 'axis' ? left.direction : 0;
  const rightDirection = right.kind === 'axis' ? right.direction : 0;
  return leftDirection - rightDirection;
}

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

/** Turns frames into signals, repeating only cursor movement and reading bindings every poll (D11). */
export function createGamepadTracker(
  getBindings: () => GamepadBindings,
  getOptions: () => GamepadTrackerOptions = () => ({})
): GamepadTracker {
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
    seen: new Set(),
    nextRepeatAt: new Map(),
  });

  return {
    poll(snapshots, now) {
      const bindings = getBindings();
      // Read per frame so changing screens never rebuilds the tracker and forgets a disconnect.
      const options = getOptions();
      const inputs: GamepadSignal[] = [];
      const actions: GamepadBoundSignal[] = [];
      const held: GamepadInputKey[] = [];
      const seen = new Set<number>();

      for (const snapshot of snapshots) {
        if (!snapshot.connected) continue;
        seen.add(snapshot.index);

        let pad = pads.get(snapshot.index);
        if (!pad) {
          pad = connect(snapshot, now);
          pads.set(snapshot.index, pad);
        } else if (pad.meta.id !== snapshot.id || pad.meta.mapping !== snapshot.mapping) {
          // A different pad in the same slot, so no button of the old one counts as held.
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

          held.push(key);
          pad.seen.add(key);

          // Observe mode mirrors the pad without letting it play (D19).
          if (options.observe) continue;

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

      // A pad no longer reported has been unplugged, so a reconnect starts clean.
      for (const index of pads.keys()) {
        if (!seen.has(index)) pads.delete(index);
      }

      return { inputs, actions, held };
    },

    connected() {
      // Copies, not the live objects: callers compare snapshots, and the live meta is mutated on each press.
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

    seenInputs() {
      const seen = new Set<GamepadInputKey>();
      for (const pad of pads.values()) {
        for (const key of pad.seen) seen.add(key);
      }
      // Buttons before axes, so the list does not reshuffle as the player presses things.
      return [...seen].sort(compareInputs);
    },
  };
}
