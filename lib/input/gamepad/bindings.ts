import type { GameEvent } from '../game-events';

/** A raw pad input; each axis direction is its own bindable input. */
export type GamepadInputSource =
  | { kind: 'button'; index: number }
  | { kind: 'axis'; index: number; direction: -1 | 1 };

/** Stable string form of an input, used as the key of a binding map. */
export type GamepadInputKey = string;

/** The three sections a controller cursor moves between (D9). */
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

/** Every stop, waste then columns then foundations, as one flat ring (D9). */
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

/** What a bound input does: emit an event, move the cursor, or commit contextually (D10). */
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

/** Every bindable action, in panel order; six verbs cover the whole game (D10). */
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

/** Only cursor movement repeats while held, so a resting thumb cannot empty the deck (D11). */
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

/** Bindings are stored per pad, keyed by the normalised pad id (D12). */
export const GAMEPAD_BINDINGS_STORAGE_PREFIX = 'klondike-keyboard:gamepad-bindings:';

/** The storage key for one pad, keyed by its normalised id. */
export function bindingsStorageKey(padId: string): string {
  return `${GAMEPAD_BINDINGS_STORAGE_PREFIX}${normalisePadId(padId)}`;
}

/** The pre-per-pad key, read only so it can be discarded (D16). */
export const LEGACY_GAMEPAD_BINDINGS_STORAGE_KEY = 'klondike-keyboard:gamepad-bindings';

/** A known pad and its default layout; a saved mapping always wins (D13). */
export type GamepadProfile = {
  /** Stable id, also used to remember which variant the player chose (D15). */
  id: string;
  label: string;
  bindings: GamepadBindings;
  /** Lower-case device name; used only for profiles without hardware ids. */
  match?: string;
  /** USB vendor and product; when present these alone decide a match (D14). */
  vendor?: string;
  product?: string;
};

export type PadHardwareIds = { vendor: string; product: string };

/** Firefox prefixes the ids, `045e-02fd-Xbox Wireless Controller`. */
const PREFIXED_IDS = /^([0-9a-f]{4})-([0-9a-f]{4})-(.+)$/i;

/** Reads the ids Chromium appends or Firefox prefixes, or `null` when the name is all there is (D14). */
export function parseHardwareIds(id: string): PadHardwareIds | null {
  const match = /vendor:\s*([0-9a-f]{1,4})\s+product:\s*([0-9a-f]{1,4})/i.exec(id);
  if (match) return { vendor: match[1].toLowerCase(), product: match[2].toLowerCase() };

  const prefixed = PREFIXED_IDS.exec(id.trim());
  if (prefixed) return { vendor: prefixed[1].toLowerCase(), product: prefixed[2].toLowerCase() };

  return null;
}

function profileMatches(profile: GamepadProfile, id: string): boolean {
  const ids = parseHardwareIds(id);

  if (ids) {
    // Falling back to the name would let another vendor's `USB Gamepad` claim this layout.
    if (profile.vendor && profile.product) {
      return ids.vendor === profile.vendor && ids.product === profile.product;
    }
    return profile.match ? normalisePadId(id).startsWith(profile.match) : false;
  }

  // With no ids the name is a best guess, which is why the panel stays available to fix it.
  return profile.match ? normalisePadId(id).startsWith(profile.match) : false;
}

/** Drops the hardware ids so the same pad normalises to one key whoever reports it. */
export function normalisePadId(id: string): string {
  const stripped = id
    .toLowerCase()
    .replace(PREFIXED_IDS, '$3')
    .replace(/\s*\(?\s*vendor:\s*[0-9a-f]+.*$/, '')
    .replace(/\s+/g, ' ')
    .trim();

  // Stripping the ids can leave an unmatched `(`, which would make the key unstable.
  const opens = (stripped.match(/\(/g) ?? []).length;
  const closes = (stripped.match(/\)/g) ?? []).length;

  if (opens <= closes) return stripped;

  const lastOpen = stripped.lastIndexOf('(');
  return stripped
    .slice(0, lastOpen)
    .concat(' ')
    .concat(stripped.slice(lastOpen + 1))
    .replace(/\s+/g, ' ')
    .trim();
}

/** The Xbox layout verified on a real controller. */
/** Pi-Hut SNES pad, whose d-pad arrives as axes; no shoulder buttons, since the cursor is one ring. */
const SNES_USB_BINDINGS: GamepadBindings = {
  'button:1': { kind: 'game-event', event: { type: 'cancel' } },
  'button:2': { kind: 'activate' },
  'button:3': { kind: 'game-event', event: { type: 'draw' } },
  'axis:0:-': { kind: 'step-focus', delta: -1 },
  'axis:0:+': { kind: 'step-focus', delta: 1 },
  'axis:1:-': { kind: 'switch-section', delta: 1 },
  'axis:1:+': { kind: 'switch-section', delta: -1 },
  'button:9': { kind: 'game-event', event: { type: 'new-game' } },
};

/** Genesis pad on the same adapter; its axis 1 directions are inverted, as the adapter reports them. */
const GENESIS_USB_BINDINGS: GamepadBindings = {
  'button:1': { kind: 'game-event', event: { type: 'draw' } },
  'button:2': { kind: 'activate' },
  'button:5': { kind: 'game-event', event: { type: 'cancel' } },
  'button:9': { kind: 'game-event', event: { type: 'new-game' } },
  'axis:0:-': { kind: 'step-focus', delta: -1 },
  'axis:0:+': { kind: 'step-focus', delta: 1 },
  'axis:1:-': { kind: 'switch-section', delta: 1 },
  'axis:1:+': { kind: 'switch-section', delta: -1 },
};

/** Arcade stick, with its stick on axes 1 and 2; its ids identify it exactly (D14). */
const ARCADE_STICK_BINDINGS: GamepadBindings = {
  'button:0': { kind: 'activate' },
  'button:1': { kind: 'game-event', event: { type: 'draw' } },
  'button:2': { kind: 'game-event', event: { type: 'cancel' } },
  'button:9': { kind: 'game-event', event: { type: 'new-game' } },
  'axis:0:-': { kind: 'step-focus', delta: -1 },
  'axis:0:+': { kind: 'step-focus', delta: 1 },
  'axis:1:-': { kind: 'switch-section', delta: -1 },
  'axis:1:+': { kind: 'switch-section', delta: 1 },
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
  // Hardware ids first, since a name-based guess is weaker (D14); the first of several variants is the default (D15).
  {
    id: 'snes-usb',
    vendor: '0810',
    product: 'e501',
    // A name fallback for platforms that report no ids; a wrong guess is fixable in the panel.
    match: 'usb gamepad',
    label: 'Pi-Hut SNES controller',
    bindings: SNES_USB_BINDINGS,
  },
  {
    id: 'genesis-usb',
    vendor: '0810',
    product: 'e501',
    match: 'usb gamepad',
    label: 'Genesis (Mega Drive) controller',
    bindings: GENESIS_USB_BINDINGS,
  },
  {
    id: 'xbox-wireless',
    match: 'xbox wireless controller',
    label: 'Xbox Wireless Controller',
    bindings: XBOX_BINDINGS,
  },
  {
    id: 'arcade-stick',
    vendor: '0079',
    product: '0006',
    // Deliberately no name fallback: `Generic USB Joystick` would claim other pads.
    label: 'Classic arcade controller',
    bindings: ARCADE_STICK_BINDINGS,
  },
];

/** Every profile matching a pad, in preference order. */
export function profilesForPadId(id: string | null | undefined): GamepadProfile[] {
  if (!id) return [];
  return GAMEPAD_PROFILES.filter((profile) => profileMatches(profile, id));
}

/** The preferred profile for a pad, if its model is one we ship defaults for. */
export function profileForPadId(id: string | null | undefined): GamepadProfile | null {
  return profilesForPadId(id)[0] ?? null;
}

/** The variant a player chose, keyed by normalised pad id (D15). */
export const GAMEPAD_PROFILE_CHOICE_STORAGE_KEY = 'klondike-keyboard:gamepad-profile-choice';

export type ProfileChoices = Readonly<Record<string, string>>;

export function parseProfileChoices(raw: string | null | undefined): ProfileChoices {
  if (!raw) return {};

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return {};
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return {};

  const choices: Record<string, string> = {};
  for (const [padKey, profileId] of Object.entries(parsed)) {
    // Only known profile ids are trusted, so a stale value cannot select a missing profile.
    if (typeof profileId === 'string' && GAMEPAD_PROFILES.some((p) => p.id === profileId)) {
      choices[padKey] = profileId;
    }
  }
  return choices;
}

export function loadProfileChoices(storage: Storage | null | undefined): ProfileChoices {
  if (!storage) return {};
  try {
    return parseProfileChoices(storage.getItem(GAMEPAD_PROFILE_CHOICE_STORAGE_KEY));
  } catch {
    return {};
  }
}

export function saveProfileChoices(
  storage: Storage | null | undefined,
  choices: ProfileChoices
): void {
  if (!storage) return;
  try {
    storage.setItem(GAMEPAD_PROFILE_CHOICE_STORAGE_KEY, JSON.stringify(choices));
  } catch {
    // Best effort: the choice still applies for this session.
  }
}

/** Works out the live bindings: a saved mapping wins, otherwise the connected pad's profile (D13). */
export function resolveBindings(
  stored: GamepadBindings,
  hasStored: boolean,
  padIds: readonly string[],
  choices: ProfileChoices = {}
): { bindings: GamepadBindings; profile: GamepadProfile | null } {
  // `stored` belongs to the first pad, so looking any further would apply one pad's layout to another.
  const id = padIds[0];
  if (!id) return { bindings: {}, profile: null };
  if (hasStored) return { bindings: stored, profile: null };

  const variants = profilesForPadId(id);
  if (variants.length === 0) return { bindings: {}, profile: null };

  // A remembered choice wins, which is what lets one id stand for several pads (D15).
  const chosen = choices[normalisePadId(id)];
  const profile = variants.find((variant) => variant.id === chosen) ?? variants[0];

  return { bindings: profile.bindings, profile };
}

/** True when a mapping was ever saved, even an empty one, since that is a deliberate choice (D13). */
export function hasStoredBindings(
  storage: Storage | null | undefined,
  padId: string | null | undefined
): boolean {
  if (!storage || !padId) return false;
  try {
    // The legacy key is not counted, because it is discarded and cannot be attributed to a pad (D16).
    return storage.getItem(bindingsStorageKey(padId)) !== null;
  } catch {
    return false;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Events a bound button can emit, since a button cannot name a card the way a pointer can (D3). */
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

/** Translates the earlier per-verb bindings, which are close enough to keep (D10). */
function migrateLegacyAction(kind: unknown, value: Record<string, unknown>): GamepadAction | null {
  if (kind === 'confirm') return { kind: 'activate' };

  if (kind === 'move-focus') {
    // Foundation stepping has no equivalent now that sections are navigated wholesale.
    if (value.target !== 'column') return null;
    const delta = value.delta;
    if (delta !== 1 && delta !== -1) return null;
    return { kind: 'step-focus', delta };
  }

  return null;
}

/** Legacy events the contextual model absorbs; `foundation` is kept as a first-class action (D10). */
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

/** Reads stored bindings defensively, dropping anything unrecognised. */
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

export function loadGamepadBindings(
  storage: Storage | null | undefined,
  padId: string | null | undefined
): GamepadBindings {
  if (!storage || !padId) return {};
  try {
    const perPad = storage.getItem(bindingsStorageKey(padId));
    if (perPad !== null) return parseGamepadBindings(perPad);

    // The old key cannot be attributed to a pad, so it is discarded rather than guessed at (D16).
    storage.removeItem(LEGACY_GAMEPAD_BINDINGS_STORAGE_KEY);

    return {};
  } catch {
    // Storage can throw in private mode; an unbound pad is a valid start.
    return {};
  }
}

export function saveGamepadBindings(
  storage: Storage | null | undefined,
  padId: string | null | undefined,
  bindings: GamepadBindings
): void {
  if (!storage || !padId) return;
  try {
    storage.setItem(bindingsStorageKey(padId), serialiseGamepadBindings(bindings));
  } catch {
    // Best effort: the mapping still works for this session.
  }
}
