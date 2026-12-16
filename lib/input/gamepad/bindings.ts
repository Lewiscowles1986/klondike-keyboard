import type { GameEvent } from '../game-events';

/**
 * A physical gamepad input that can be bound to an action. Buttons are
 * addressed by index; each axis direction is its own bindable input so that
 * "stick left" and "stick right" can drive different actions.
 */
export type GamepadInputSource =
  | { kind: 'button'; index: number }
  | { kind: 'axis'; index: number; direction: -1 | 1 };

/** Stable string form of an input, used as the key of a binding map. */
export type GamepadInputKey = string;

/**
 * What a bound input does. Game events are the same events the keyboard emits;
 * focus movement and confirmation exist because a pad has no digit keys, so it
 * needs a cursor to walk across the columns and foundation piles (and then a
 * button to act on whatever it is pointing at).
 */
export type GamepadAction =
  | { kind: 'game-event'; event: GameEvent }
  | { kind: 'move-focus'; target: 'column' | 'foundation'; delta: -1 | 1 }
  | { kind: 'confirm' };

export type GamepadBindings = Readonly<Record<GamepadInputKey, GamepadAction>>;

type GamepadActionDefinitionShape = {
  id: string;
  label: string;
  action: GamepadAction;
};

/**
 * Every bindable action, in the order the remap panel lists them.
 * Nothing is bound by default: a controller does whatever the player maps.
 */
export const GAMEPAD_ACTIONS = [
  { id: 'draw', label: 'Draw card(s)', action: { kind: 'game-event', event: { type: 'draw' } } },
  {
    id: 'foundation',
    label: 'Send selection to foundation',
    action: { kind: 'game-event', event: { type: 'foundation' } },
  },
  {
    id: 'select-waste',
    label: 'Select waste card',
    action: { kind: 'game-event', event: { type: 'select-waste' } },
  },
  { id: 'cancel', label: 'Deselect', action: { kind: 'game-event', event: { type: 'cancel' } } },
  {
    id: 'new-game',
    label: 'New game',
    action: { kind: 'game-event', event: { type: 'new-game' } },
  },
  { id: 'confirm', label: 'Confirm focused pile', action: { kind: 'confirm' } },
  {
    id: 'next-column',
    label: 'Focus: next column',
    action: { kind: 'move-focus', target: 'column', delta: 1 },
  },
  {
    id: 'previous-column',
    label: 'Focus: previous column',
    action: { kind: 'move-focus', target: 'column', delta: -1 },
  },
  {
    id: 'next-foundation',
    label: 'Focus: next foundation pile',
    action: { kind: 'move-focus', target: 'foundation', delta: 1 },
  },
  {
    id: 'previous-foundation',
    label: 'Focus: previous foundation pile',
    action: { kind: 'move-focus', target: 'foundation', delta: -1 },
  },
] as const satisfies readonly GamepadActionDefinitionShape[];

export type GamepadActionDefinition = (typeof GAMEPAD_ACTIONS)[number];
export type GamepadActionId = GamepadActionDefinition['id'];

export const GAMEPAD_ACTION_BY_ID: Readonly<Record<GamepadActionId, GamepadActionDefinition>> =
  Object.fromEntries(GAMEPAD_ACTIONS.map((definition) => [definition.id, definition])) as Record<
    GamepadActionId,
    GamepadActionDefinition
  >;

export function inputKey(source: GamepadInputSource): GamepadInputKey {
  if (source.kind === 'button') return `button:${source.index}`;
  return `axis:${source.index}:${source.direction > 0 ? '+' : '-'}`;
}

export function parseInputKey(key: GamepadInputKey): GamepadInputSource | null {
  const button = /^button:(\d+)$/.exec(key);
  if (button) return { kind: 'button', index: Number(button[1]) };

  const axis = /^axis:(\d+):([+-])$/.exec(key);
  if (axis) return { kind: 'axis', index: Number(axis[1]), direction: axis[2] === '+' ? 1 : -1 };

  return null;
}

/** Human-readable label for a raw input, e.g. `Button 0` or `Axis 1 ←`. */
export function describeInput(key: GamepadInputKey): string {
  const source = parseInputKey(key);
  if (!source) return key;
  if (source.kind === 'button') return `Button ${source.index}`;
  return `Axis ${source.index} ${source.direction > 0 ? '→' : '←'}`;
}

/**
 * Cursor movement is the only thing that repeats while held: a player expects
 * to hold a direction and see the selection travel, but a held Draw button
 * must not drain the deck.
 */
export function isRepeatable(action: GamepadAction): boolean {
  return action.kind === 'move-focus';
}

export function sameAction(a: GamepadAction, b: GamepadAction): boolean {
  if (a.kind === 'game-event' && b.kind === 'game-event') {
    if (a.event.type !== b.event.type) return false;
    if (a.event.type === 'select-column' && b.event.type === 'select-column') {
      return a.event.column === b.event.column;
    }
    if (a.event.type === 'select-foundation' && b.event.type === 'select-foundation') {
      return a.event.pile === b.event.pile;
    }
    return true;
  }

  if (a.kind === 'move-focus' && b.kind === 'move-focus') {
    return a.target === b.target && a.delta === b.delta;
  }

  if (a.kind === 'confirm' && b.kind === 'confirm') return true;

  return false;
}

/** Assigns an input to an action, replacing whatever it was bound to. */
export function assignBinding(
  bindings: GamepadBindings,
  key: GamepadInputKey,
  action: GamepadAction
): GamepadBindings {
  return { ...bindings, [key]: action };
}

export function clearBinding(bindings: GamepadBindings, key: GamepadInputKey): GamepadBindings {
  if (!(key in bindings)) return bindings;
  const next: Record<GamepadInputKey, GamepadAction> = { ...bindings };
  delete next[key];
  return next;
}

/** Every input currently bound to `action`, in a stable order. */
export function inputsForAction(
  bindings: GamepadBindings,
  action: GamepadAction
): GamepadInputKey[] {
  return Object.keys(bindings)
    .filter((key) => sameAction(bindings[key], action))
    .sort();
}

export const GAMEPAD_BINDINGS_STORAGE_KEY = 'klondike-keyboard:gamepad-bindings';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Events that are fully described by their type alone.
 *
 * `foundation` belongs here even though the game accepts an optional source:
 * a bound button cannot name a card, so it always means "whatever is in hand",
 * exactly like `F`. A stored source is dropped here rather than trusted.
 */
type BoundableEventType = Exclude<
  GameEvent['type'],
  'select-column' | 'select-card' | 'select-foundation'
>;

function isBoundableEventType(type: unknown): type is BoundableEventType {
  return (
    type === 'draw' ||
    type === 'foundation' ||
    type === 'select-waste' ||
    type === 'cancel' ||
    type === 'new-game'
  );
}

function parseAction(value: unknown): GamepadAction | null {
  if (!isRecord(value)) return null;

  if (value.kind === 'game-event') {
    const event = value.event;
    if (!isRecord(event)) return null;

    if (event.type === 'select-card') {
      const column = event.column;
      const cardIndex = event.cardIndex;
      if (typeof column !== 'number' || !Number.isInteger(column) || column < 0 || column > 6) {
        return null;
      }
      if (typeof cardIndex !== 'number' || !Number.isInteger(cardIndex) || cardIndex < 0) {
        return null;
      }
      return { kind: 'game-event', event: { type: 'select-card', column, cardIndex } };
    }

    if (event.type === 'select-column') {
      const column = event.column;
      if (typeof column !== 'number' || !Number.isInteger(column) || column < 0 || column > 6) {
        return null;
      }
      return { kind: 'game-event', event: { type: 'select-column', column } };
    }

    if (event.type === 'select-foundation') {
      const pile = event.pile;
      if (typeof pile !== 'number' || !Number.isInteger(pile) || pile < 0 || pile > 3) return null;
      return { kind: 'game-event', event: { type: 'select-foundation', pile } };
    }

    if (!isBoundableEventType(event.type)) return null;
    return { kind: 'game-event', event: { type: event.type } };
  }

  if (value.kind === 'confirm') return { kind: 'confirm' };

  if (value.kind === 'move-focus') {
    const { target, delta } = value;
    if (target !== 'column' && target !== 'foundation') return null;
    if (delta !== 1 && delta !== -1) return null;
    return { kind: 'move-focus', target, delta };
  }

  return null;
}

/**
 * Reads stored bindings defensively: anything unrecognised is dropped rather
 * than trusted, so a stale or hand-edited value cannot crash the game.
 */
export function parseGamepadBindings(raw: string | null | undefined): GamepadBindings {
  if (!raw) return {};

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return {};
  }
  if (!isRecord(parsed)) return {};

  const bindings: Record<GamepadInputKey, GamepadAction> = {};
  for (const [key, value] of Object.entries(parsed)) {
    if (!parseInputKey(key)) continue;
    const action = parseAction(value);
    if (action) bindings[key] = action;
  }
  return bindings;
}

export function serialiseGamepadBindings(bindings: GamepadBindings): string {
  return JSON.stringify(bindings);
}

export function loadGamepadBindings(storage: Storage | null | undefined): GamepadBindings {
  if (!storage) return {};
  try {
    return parseGamepadBindings(storage.getItem(GAMEPAD_BINDINGS_STORAGE_KEY));
  } catch {
    // Storage can throw (private mode, disabled cookies); an unbound pad is a
    // valid starting point either way.
    return {};
  }
}

export function saveGamepadBindings(
  storage: Storage | null | undefined,
  bindings: GamepadBindings
): void {
  if (!storage) return;
  try {
    storage.setItem(GAMEPAD_BINDINGS_STORAGE_KEY, serialiseGamepadBindings(bindings));
  } catch {
    // Persisting is best-effort; the mapping still works for this session.
  }
}
