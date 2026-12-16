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
 * The three places a controller cursor can be. A pad has no digit keys, so it
 * walks a cursor instead: within a section, or by jumping between sections.
 */
export type FocusSection = 'waste' | 'tableau' | 'foundation';

export const FOCUS_SECTIONS: readonly FocusSection[] = ['waste', 'tableau', 'foundation'];

/** How many stops each section has: one waste pile, seven columns, four piles. */
export const FOCUS_SECTION_SIZES: Readonly<Record<FocusSection, number>> = {
  waste: 1,
  tableau: 7,
  foundation: 4,
};

/** One position the cursor can occupy: a pile within a section. */
export type FocusStop = { section: FocusSection; index: number };

/**
 * Every stop in the order the cursor visits them: waste, then the seven
 * columns, then the four foundation piles.
 *
 * Deliberately flat rather than one ring per section. Stepping used to wrap
 * within its section, which trapped a pad without triggers inside the tableau:
 * a player with only shoulder buttons could never reach the waste or the
 * foundation. Crossing the boundary on the last stop makes the ten cursor
 * stops a single loop, so any pad can reach every pile with two buttons.
 */
export const FOCUS_RING: readonly FocusStop[] = FOCUS_SECTIONS.flatMap((section) =>
  Array.from({ length: FOCUS_SECTION_SIZES[section] }, (_, index) => ({ section, index }))
);

/** Position of a stop in `FOCUS_RING`, or `-1` for an invalid one. */
export function focusRingIndex(focus: FocusStop): number {
  return FOCUS_RING.findIndex(
    (stop) => stop.section === focus.section && stop.index === focus.index
  );
}

/** The stop at a ring position, wrapping in both directions. */
export function focusStopAt(position: number): FocusStop {
  const count = FOCUS_RING.length;
  const wrapped = ((position % count) + count) % count;
  return FOCUS_RING[wrapped];
}

/**
 * What a bound input does. Deliberately small: a player should learn "step,
 * jump, commit", not one binding per move.
 *
 * - `game-event` drives the same events the keyboard emits;
 * - `step-focus` moves within the current section (previous/next column);
 * - `switch-section` jumps waste -> tableau -> foundation and back;
 * - `activate` commits to whatever the cursor is on, and is *contextual* -
 *   the game decides what it means, because that depends on what is in hand.
 */
export type GamepadAction =
  | { kind: 'game-event'; event: GameEvent }
  | { kind: 'step-focus'; delta: -1 | 1 }
  | { kind: 'switch-section'; delta: -1 | 1 }
  | { kind: 'activate' };

export type GamepadBindings = Readonly<Record<GamepadInputKey, GamepadAction>>;

type GamepadActionDefinitionShape = {
  id: string;
  label: string;
  action: GamepadAction;
};

/**
 * Every bindable action, in the order the remap panel lists them.
 * Nothing is bound by default: a controller does whatever the player maps.
 *
 * Six verbs cover the whole game. Picking a card up, moving it, and sending it
 * to a foundation are all `activate`; the game already knows which is which
 * from what is in hand, so the pad does not have to ask.
 */
export const GAMEPAD_ACTIONS = [
  { id: 'activate', label: 'Act on focused pile (contextual)', action: { kind: 'activate' } },
  {
    id: 'focus-previous',
    label: 'Focus: previous pile',
    action: { kind: 'step-focus', delta: -1 },
  },
  {
    id: 'focus-next',
    label: 'Focus: next pile',
    action: { kind: 'step-focus', delta: 1 },
  },
  {
    id: 'section-previous',
    label: 'Focus: previous section',
    action: { kind: 'switch-section', delta: -1 },
  },
  {
    id: 'section-next',
    label: 'Focus: next section',
    action: { kind: 'switch-section', delta: 1 },
  },
  {
    id: 'foundation',
    label: 'Send selection to foundation',
    action: { kind: 'game-event', event: { type: 'foundation' } },
  },
  { id: 'draw', label: 'Draw card(s)', action: { kind: 'game-event', event: { type: 'draw' } } },
  { id: 'cancel', label: 'Deselect', action: { kind: 'game-event', event: { type: 'cancel' } } },
  {
    id: 'new-game',
    label: 'New game',
    action: { kind: 'game-event', event: { type: 'new-game' } },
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
 * to hold a direction and see the cursor travel, but a held Draw or Act button
 * must not drain the deck or fire twice.
 */
export function isRepeatable(action: GamepadAction): boolean {
  return action.kind === 'step-focus' || action.kind === 'switch-section';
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

  if (a.kind === 'step-focus' && b.kind === 'step-focus') return a.delta === b.delta;
  if (a.kind === 'switch-section' && b.kind === 'switch-section') return a.delta === b.delta;
  if (a.kind === 'activate' && b.kind === 'activate') return true;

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

/**
 * A known pad, with the layout most people want for it.
 *
 * These are defaults, not policies: they are only applied when the player has
 * never configured a pad, and any explicit choice - including clearing every
 * binding - wins permanently.
 */
export type GamepadProfile = {
  label: string;
  bindings: GamepadBindings;
  /** Lower-case device name; used only for profiles without hardware ids. */
  match?: string;
  /**
   * USB vendor and product, as reported by Chromium. When present these are
   * the only thing consulted, because some pads report a generic name:
   * `USB Gamepad` is used by many unrelated devices.
   */
  vendor?: string;
  product?: string;
};

export type PadHardwareIds = { vendor: string; product: string };

/**
 * Reads the vendor/product ids Chromium appends to a pad id, e.g.
 * `usb gamepad (Vendor: 0810 Product: e501)`. Returns `null` for browsers that
 * report only a name.
 */
export function parseHardwareIds(id: string): PadHardwareIds | null {
  const match = /vendor:\s*([0-9a-f]{1,4})\s+product:\s*([0-9a-f]{1,4})/i.exec(id);
  if (!match) return null;
  return { vendor: match[1].toLowerCase(), product: match[2].toLowerCase() };
}

function profileMatches(profile: GamepadProfile, id: string): boolean {
  const ids = parseHardwareIds(id);

  if (ids) {
    // Hardware ids are present, so they decide. Falling back to the name here
    // would let a different vendor's `USB Gamepad` claim this layout, and the
    // ids are precisely the information that says it is not the same device.
    if (profile.vendor && profile.product) {
      return ids.vendor === profile.vendor && ids.product === profile.product;
    }
    return profile.match ? normalisePadId(id).startsWith(profile.match) : false;
  }

  // No hardware ids: some browsers and platforms report the device name only,
  // so the name is all there is to go on. That is a best guess, not proof -
  // `USB Gamepad` in particular is shared by many unrelated devices - so such
  // profiles say so in their label and the panel stays available to fix it.
  return profile.match ? normalisePadId(id).startsWith(profile.match) : false;
}

/**
 * Normalises a pad id for comparison.
 *
 * Chrome appends the hardware ids, so the same controller reports as
 * `Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)`
 * on one machine and without the suffix on another. Both are the same pad, so
 * the vendor/product tail is dropped and only the model name is compared.
 */
export function normalisePadId(id: string): string {
  return id
    .toLowerCase()
    .replace(/\s*vendor:\s*[0-9a-f]+.*$/, '')
    .replace(/[\s)]+$/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * The Xbox layout verified on a real controller: A acts, B deselects, X draws,
 * LB/RB step within a section, LT/RT jump sections, and Back deals a new game.
 */
/**
 * Pi-Hut SNES pad: the d-pad acts as step-focus on buttons 4/5, A (button 2)
 * acts, X (button 3) draws, B (button 1) deselects, and Select (button 9)
 * deals a new game.
 *
 * It has no shoulder buttons, which is fine: the cursor is a single ring, so
 * stepping alone reaches the waste and the foundations.
 */
const SNES_USB_BINDINGS: GamepadBindings = {
  'button:1': { kind: 'game-event', event: { type: 'cancel' } },
  'button:2': { kind: 'activate' },
  'button:3': { kind: 'game-event', event: { type: 'draw' } },
  'button:4': { kind: 'step-focus', delta: -1 },
  'button:5': { kind: 'step-focus', delta: 1 },
  'button:9': { kind: 'game-event', event: { type: 'new-game' } },
};

const XBOX_BINDINGS: GamepadBindings = {
  'button:0': { kind: 'activate' },
  'button:1': { kind: 'game-event', event: { type: 'cancel' } },
  'button:2': { kind: 'game-event', event: { type: 'draw' } },
  'button:4': { kind: 'step-focus', delta: -1 },
  'button:5': { kind: 'step-focus', delta: 1 },
  'button:6': { kind: 'switch-section', delta: -1 },
  'button:7': { kind: 'switch-section', delta: 1 },
  'button:9': { kind: 'game-event', event: { type: 'new-game' } },
};

export const GAMEPAD_PROFILES: readonly GamepadProfile[] = [
  // Hardware ids first: they are unambiguous, so they are checked before any
  // name-based guess can claim the pad.
  {
    vendor: '0810',
    product: 'e501',
    // Fallback for environments that report only a name. Generic on purpose:
    // it is the best available evidence there, and a wrong guess is fixable.
    match: 'usb gamepad',
    label: 'Pi-Hut SNES controller',
    bindings: SNES_USB_BINDINGS,
  },
  { match: 'xbox wireless controller', label: 'Xbox Wireless Controller', bindings: XBOX_BINDINGS },
];

/** The profile for a pad, if its model is one we ship defaults for. */
export function profileForPadId(id: string | null | undefined): GamepadProfile | null {
  if (!id) return null;
  return GAMEPAD_PROFILES.find((profile) => profileMatches(profile, id)) ?? null;
}

/**
 * Works out which bindings should be live.
 *
 * A saved mapping always wins, because it is the player's own choice. With
 * none saved, a connected pad's shipped profile is used; matching is per
 * connected pad, so plugging in an Xbox pad applies the Xbox layout while any
 * other controller stays unbound. No match means no bindings.
 */
export function resolveBindings(
  stored: GamepadBindings,
  hasStored: boolean,
  padIds: readonly string[]
): { bindings: GamepadBindings; profile: GamepadProfile | null } {
  if (hasStored) return { bindings: stored, profile: null };

  for (const id of padIds) {
    const profile = profileForPadId(id);
    if (profile) return { bindings: profile.bindings, profile };
  }

  return { bindings: {}, profile: null };
}

/**
 * True when the player has ever saved a mapping, even an empty one.
 *
 * This is what keeps the shipped profile a default rather than a policy: a
 * missing key means "never configured", while a stored `{}` is a deliberate
 * "clear all" and must not be undone on the next reload.
 */
export function hasStoredBindings(storage: Storage | null | undefined): boolean {
  if (!storage) return false;
  try {
    return storage.getItem(GAMEPAD_BINDINGS_STORAGE_KEY) !== null;
  } catch {
    return false;
  }
}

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
  'select-column' | 'select-card' | 'select-foundation' | 'activate'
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

/**
 * Bindings saved by the earlier one-action-per-verb design.
 *
 * That design had nine actions and asked the player to learn the game twice.
 * The mappings are not equivalent one-for-one, but they are close enough to
 * translate rather than discard, so a player who already bound their pad keeps
 * a working layout and only has to re-bind what genuinely moved.
 */
function migrateLegacyAction(kind: unknown, value: Record<string, unknown>): GamepadAction | null {
  if (kind === 'confirm') return { kind: 'activate' };

  if (kind === 'move-focus') {
    // Column stepping maps straight onto section-local stepping. Foundation
    // stepping has no equivalent now that sections are navigated wholesale, so
    // those two bindings are dropped rather than guessed at.
    if (value.target !== 'column') return null;
    const delta = value.delta;
    if (delta !== 1 && delta !== -1) return null;
    return { kind: 'step-focus', delta };
  }

  return null;
}

/**
 * Legacy game events that the contextual model absorbs.
 *
 * `select-waste` became `activate` plus a cursor, so an old binding for it
 * would otherwise vanish silently.
 *
 * `foundation` is deliberately *not* migrated: it is a first-class action
 * again, so rewriting it to `activate` would silently replace a player's
 * dedicated send button with a different verb. Keeping it means an old layout
 * still sends exactly as it did before.
 */
function migrateLegacyEvent(type: unknown): GamepadAction | null {
  if (type === 'select-waste') return { kind: 'activate' };
  return null;
}

function parseAction(value: unknown): GamepadAction | null {
  if (!isRecord(value)) return null;

  const legacy = migrateLegacyAction(value.kind, value);
  if (legacy) return legacy;

  if (value.kind === 'game-event') {
    const event = value.event;
    if (!isRecord(event)) return null;

    const migratedEvent = migrateLegacyEvent(event.type);
    if (migratedEvent) return migratedEvent;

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

  if (value.kind === 'activate') return { kind: 'activate' };

  if (value.kind === 'step-focus') {
    const { delta } = value;
    if (delta !== 1 && delta !== -1) return null;
    return { kind: 'step-focus', delta };
  }

  if (value.kind === 'switch-section') {
    const { delta } = value;
    if (delta !== 1 && delta !== -1) return null;
    return { kind: 'switch-section', delta };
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
