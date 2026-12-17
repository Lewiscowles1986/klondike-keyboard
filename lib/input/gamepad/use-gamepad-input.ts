import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Emitter } from '../emitter';
import type { GameEvent, PileTarget } from '../game-events';
import {
  assignBinding,
  hasStoredBindings,
  loadProfileChoices,
  normalisePadId,
  profilesForPadId,
  resolveBindings,
  saveProfileChoices,
  type GamepadProfile,
  type ProfileChoices,
  FOCUS_RING,
  focusRingIndex,
  focusStopAt,
  type FocusSection,
  type FocusStop,
  clearBinding,
  GAMEPAD_ACTION_BY_ID,
  loadGamepadBindings,
  parseGamepadBindings,
  saveGamepadBindings,
  type GamepadActionId,
  type GamepadBindings,
  type GamepadInputKey,
} from './bindings';
import {
  createGamepadTracker,
  type GamepadBoundSignal,
  type GamepadMeta,
  type GamepadSnapshot,
} from './gamepad-tracker';

/**
 * Where the pad's cursor is pointing. Kept apart from the game's selection:
 * the cursor is where the player is pointing, the selection is the card(s)
 * currently in hand. Committing the cursor emits an `activate` event, so the
 * game rules never learn that a pad exists.
 */
export type GamepadFocus = { section: FocusSection; index: number };

/** The most recent input seen, bound or not, for identifying buttons. */
export type GamepadLastInput = {
  input: GamepadInputKey;
  padIndex: number;
  /** Wall-clock time via `performance.now()`, used only to force a re-render. */
  at: number;
};

export type GamepadInputState = {
  supported: boolean;
  pads: GamepadMeta[];
  activePad: GamepadMeta | null;
  focus: GamepadFocus | null;
  lastInput: GamepadLastInput | null;
  bindings: GamepadBindings;
  /** The action awaiting an input, or `null` when not capturing. */
  listeningFor: GamepadActionId | null;
  /**
   * The shipped profile currently in use, or `null` when the bindings are the
   * player's own (or there are none). Used only for the UI explaining why the
   * pad is already bound.
   */
  profileInUse: GamepadProfile | null;
  /**
   * Every profile the connected pad could be, when one device id stands for
   * several controllers. Empty or single-entry for unambiguous pads.
   */
  profileVariants: GamepadProfile[];
  /** Which of `profileVariants` is active, or `null` if none is. */
  activeProfileId: string | null;
  /** Chooses between `profileVariants`; remembered for that pad. */
  chooseProfile: (profileId: string) => void;
  beginListening: (actionId: GamepadActionId) => void;
  cancelListening: () => void;
  unbind: (input: GamepadInputKey) => void;
  clearBindings: () => void;
  /** Replaces every binding, e.g. from a pasted mapping. Invalid input is ignored. */
  replaceBindings: (raw: string) => void;
  /**
   * Every input currently held on the pad in play, for the button tester.
   * Empty when nothing is down, and empty in play mode for pads that are not
   * connected.
   */
  held: GamepadInputKey[];
  /**
   * Every input the connected pads have reported since they appeared.
   *
   * The tester uses this to show controls a drawing does not know about, so a
   * guessed button index can never make a working button invisible.
   */
  seenInputs: GamepadInputKey[];
  /** The id of the pad in play, normalised, for keying its learned layout. */
  padKey: string | null;
};

/** Where `stepFocus` starts on a pad that has never been used. */
const DEFAULT_START: FocusStop = { section: 'tableau', index: 0 };

/** Moves the focus by one position, in either direction, without wrapping. */
function offset(focus: GamepadFocus | null, delta: -1 | 1): FocusStop {
  if (!focus) return DEFAULT_START;

  const position = focusRingIndex(focus);
  // A cursor from an older or hand-edited state may not be on the ring; fall
  // back to the default start rather than indexing through -1.
  if (position === -1) return focusStopAt(focusRingIndex(DEFAULT_START) + delta);

  return focusStopAt(position + delta);
}

/**
 * Steps the cursor one stop along the ring, carrying on into the next section
 * at a boundary.
 *
 * This is what lets a two-shoulder-button pad reach everything: from the last
 * column, stepping forward continues to the first foundation pile instead of
 * wrapping back to the first column.
 */
export function stepFocus(focus: GamepadFocus | null, delta: -1 | 1): GamepadFocus {
  return offset(focus, delta);
}

/**
 * Jumps the cursor to the start of the next or previous section, i.e. the next
 * point on the ring where the section changes.
 *
 * Repeatedly stepping and repeatedly jumping therefore visit the same piles in
 * the same order; they differ only in how far each press travels. From the last
 * foundation pile, jumping forward wraps to the waste, and from the waste
 * jumping back wraps to the last foundation pile.
 */
export function switchSection(focus: GamepadFocus | null, delta: -1 | 1): GamepadFocus {
  if (!focus) {
    // Nothing focused yet: land on the near edge of the ring, so the first
    // jump forward reaches the waste and the first jump back the foundations.
    return { section: delta > 0 ? 'waste' : 'foundation', index: delta > 0 ? 0 : 3 };
  }

  let position = focusRingIndex(focus);
  if (position === -1) position = focusRingIndex(DEFAULT_START);

  // Walking to the boundary rather than computing it keeps this correct for a
  // section of any size, including the single-stop waste pile.
  const count = FOCUS_RING.length;
  for (let step = 1; step <= count; step++) {
    const candidate = focusStopAt(position + delta * step);
    if (candidate.section !== focus.section) return candidate;
  }

  // Unreachable while every section has a stop; kept for total safety.
  return focus;
}

/** The game event that commits to whatever the cursor is on. */
export function focusTarget(focus: GamepadFocus): PileTarget {
  switch (focus.section) {
    case 'waste':
      return { kind: 'waste' };
    case 'tableau':
      return { kind: 'tableau', column: focus.index };
    case 'foundation':
      return { kind: 'foundation', pile: focus.index };
  }
}

function toSnapshot(pad: Gamepad): GamepadSnapshot {
  return {
    index: pad.index,
    id: pad.id,
    mapping: pad.mapping,
    connected: pad.connected,
    // Copied out at poll time: `GamepadButton` fields are live getters, so a
    // retained reference would report whatever is true later.
    buttons: Array.from(pad.buttons, (button) => ({
      pressed: button.pressed,
      value: button.value,
    })),
    axes: Array.from(pad.axes, (axis) => axis),
  };
}

function readPads(): GamepadSnapshot[] {
  if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') return [];
  try {
    return Array.from(navigator.getGamepads())
      .filter((pad): pad is Gamepad => pad !== null)
      .map(toSnapshot);
  } catch {
    // Some embeds throw on getGamepads; no pads is the honest answer there.
    return [];
  }
}

function storage(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    return null;
  }
}

/**
 * Polls connected gamepads and converts them into game events.
 *
 * The browser fires events for connecting and disconnecting a pad but none for
 * its buttons, so presses have to be sampled. Sampling therefore runs for as
 * long as the page is visible; `requestAnimationFrame` is already paused by the
 * browser for a hidden tab, and the tracker treats the frames in between as
 * "everything released" via an explicit reset, so no button is left stuck.
 */
export function useGamepadInput(
  emitter: Emitter<GameEvent>,
  options: { enabled?: boolean; observe?: boolean } = {}
): GamepadInputState {
  const { enabled = true, observe = false } = options;
  const supported =
    typeof navigator !== 'undefined' && typeof navigator.getGamepads === 'function';

  const [profileChoices, setProfileChoices] = useState<ProfileChoices>(() =>
    loadProfileChoices(storage())
  );
  /**
   * The player's own layouts, one per pad. Keyed by the pad id so two
   * controllers never share a mapping - the reason an arcade stick used to
   * inherit the buttons of a pad that was bound earlier.
   *
   * Bindings are read straight from storage rather than mirrored into state:
   * pads appear and disappear at any time, and every read happens during the
   * poll that needs it.
   */
  const [bindingsRevision, setBindingsRevision] = useState(0);
  const [pads, setPads] = useState<GamepadMeta[]>([]);
  const [activePad, setActivePad] = useState<GamepadMeta | null>(null);
  const [focus, setFocus] = useState<GamepadFocus | null>(null);
  const [listeningFor, setListeningFor] = useState<GamepadActionId | null>(null);
  const [lastInput, setLastInput] = useState<GamepadLastInput | null>(null);
  const [held, setHeld] = useState<GamepadInputKey[]>([]);
  const [seenInputs, setSeenInputs] = useState<GamepadInputKey[]>([]);

  /**
   * Shipped defaults apply only to the pad they were made for, and only until
   * the player configures something. Any pad without a profile stays unbound.
   *
   * Resolution is driven by the pads that are *connected*, not just the one
   * that has been pressed: a pad's first button press is what tells the browser
   * it exists, so waiting for `activePad` would swallow that press.
   */
  const connectedPadIds = useMemo(() => pads.map((pad) => pad.id), [pads]);

  /**
   * The pad whose layout is in effect. Its bindings are the ones the panel
   * shows and the tracker uses.
   */
  const padId = connectedPadIds[0] ?? null;

  const resolved = useMemo(() => {
    // Referenced so the dependency is real to readers and to the linter: an
    // edit bumps the revision, which is what re-reads storage. Without this the
    // layout would be read once per pad and never refresh after a rebind.
    void bindingsRevision;

    const stored = loadGamepadBindings(storage(), padId);
    return resolveBindings(
      stored,
      hasStoredBindings(storage(), padId),
      connectedPadIds,
      profileChoices
    );
  }, [padId, connectedPadIds, profileChoices, bindingsRevision]);
  const bindings: GamepadBindings = resolved.bindings;
  const profile = resolved.profile;

  /**
   * One pad id can stand for several controllers - a USB adapter reports the
   * same ids whichever pad is plugged into it - so the variants are offered to
   * the player instead of being guessed.
   *
   * Offered even when the player already has their own mapping: they may have
   * set it up before the choice existed, or want to switch controllers now.
   * Choosing writes a mapping, which is how the choice takes effect.
   */
  const profileVariants = useMemo(() => {
    for (const id of connectedPadIds) {
      const variants = profilesForPadId(id);
      if (variants.length > 1) return variants;
    }
    return [];
  }, [connectedPadIds]);

  /**
   * The active variant while the player has their own mapping.
   *
   * `profileInUse` is null once anything is saved - the bindings are the
   * player's now - but the picker still needs to show which controller they
   * chose, so this is derived from the remembered choice instead.
   */
  const activeProfileId = useMemo(() => {
    const padId = connectedPadIds.find((id) => profilesForPadId(id).length > 1);
    if (!padId) return null;

    const chosen = profileChoices[normalisePadId(padId)];
    const variants = profilesForPadId(padId);
    return variants.find((variant) => variant.id === chosen)?.id ?? variants[0].id;
  }, [connectedPadIds, profileChoices]);

  const bindingsRef = useRef(bindings);
  /**
   * Whether the pad is only being observed, read by the poll loop each frame.
   *
   * Deliberately a ref rather than an effect dependency: changing screens must
   * not tear down and rebuild the loop, because a rebuilt tracker has no record
   * of the pads it had already published and would miss a disconnect.
   */
  const observeRef = useRef(observe);
  const padIdRef = useRef<string | null>(padId);
  const choicesRef = useRef(profileChoices);
  const listeningRef = useRef<GamepadActionId | null>(null);
  const focusRef = useRef<GamepadFocus | null>(null);

  useEffect(() => {
    bindingsRef.current = bindings;
  }, [bindings]);

  useEffect(() => {
    observeRef.current = observe;
  }, [observe]);

  useEffect(() => {
    choicesRef.current = profileChoices;
    padIdRef.current = padId;
  }, [profileChoices, padId]);

  useEffect(() => {
    listeningRef.current = listeningFor;
  }, [listeningFor]);

  useEffect(() => {
    focusRef.current = focus;
  }, [focus]);

  const setFocusSafely = useCallback((next: GamepadFocus | null) => {
    focusRef.current = next;
    setFocus(next);
  }, []);

  const cancelListening = useCallback(() => setListeningFor(null), []);
  const beginListening = useCallback((actionId: GamepadActionId) => setListeningFor(actionId), []);

  /**
   * Every edit goes through here, which is what makes a choice stick: the
   * first change writes a mapping for *that pad* to storage, and from then on
   * its shipped profile is never used again - even if the mapping is empty.
   *
   * `padIdRef` rather than `padId` because the poll loop is created once and
   * must always write to whichever pad is actually connected.
   */
  const commitBindings = useCallback((next: GamepadBindings) => {
    saveGamepadBindings(storage(), padIdRef.current, next);
    bindingsRef.current = next;
    setBindingsRevision((revision) => revision + 1);
  }, []);

  // The poll loop is created once but needs the latest commit function, which
  // closes over the current bindings.
  const commitRef = useRef(commitBindings);
  useEffect(() => {
    commitRef.current = commitBindings;
  }, [commitBindings]);

  const unbind = useCallback(
    (input: GamepadInputKey) => commitBindings(clearBinding(bindingsRef.current, input)),
    [commitBindings]
  );

  const clearBindings = useCallback(() => commitBindings({}), [commitBindings]);

  const replaceBindings = useCallback(
    (raw: string) => commitBindings(parseGamepadBindings(raw)),
    [commitBindings]
  );

  const chooseProfile = useCallback(
    (profileId: string) => {
      const padId = connectedPadIds.find((id) =>
        profilesForPadId(id).some((profile) => profile.id === profileId)
      );
      if (!padId) return;

      const chosen = profilesForPadId(padId).find((profile) => profile.id === profileId);
      if (!chosen) return;

      setProfileChoices((current) => {
        const next = { ...current, [normalisePadId(padId)]: profileId };
        saveProfileChoices(storage(), next);
        return next;
      });

      // Picking a controller is a deliberate choice, not a default, so it is
      // written as the player's mapping. That makes it take effect immediately
      // (a saved mapping always wins over the profile) and survives a reload
      // even for a pad whose ids cannot tell the variants apart.
      commitBindings(chosen.bindings);
    },
    [commitBindings, connectedPadIds]
  );


  const handleAction = useCallback(
    (signal: GamepadBoundSignal) => {
      const { action } = signal;

      if (action.kind === 'game-event') {
        emitter.emit(action.event);
        return;
      }

      if (action.kind === 'activate') {
        // Acting before moving starts from the first column, so the first
        // press on a pad does something instead of being swallowed.
        const current = focusRef.current ?? { section: 'tableau' as const, index: 0 };
        setFocusSafely(current);
        // What this means is the game's decision: it depends on what is in
        // hand, which only the game knows.
        emitter.emit({ type: 'activate', target: focusTarget(current) });
        return;
      }

      if (action.kind === 'step-focus') {
        setFocusSafely(stepFocus(focusRef.current, action.delta));
        return;
      }

      setFocusSafely(switchSection(focusRef.current, action.delta));
    },
    [emitter, setFocusSafely]
  );

  useEffect(() => {
    if (!enabled || !supported) return;

    // The tracker asks for bindings every frame; this is the resolved set, so
    // a shipped profile is live as soon as the pad is reported.
    const tracker = createGamepadTracker(() => bindingsRef.current, () => ({
      observe: observeRef.current,
    }));
    let frame = 0;
    let running = true;

    // Polling runs every frame but a pad only changes when it connects, so
    // state is only published when something actually differs. Without this,
    // each frame would re-render the board.
    let published: GamepadMeta[] = [];
    let publishedActive: GamepadMeta | null = null;

    const samePad = (a: GamepadMeta | null, b: GamepadMeta | null) =>
      a === b ||
      (a !== null &&
        b !== null &&
        a.index === b.index &&
        a.id === b.id &&
        a.mapping === b.mapping &&
        a.connectedAt === b.connectedAt &&
        a.lastActiveAt === b.lastActiveAt);

    const publishPads = () => {
      const connected = tracker.connected();
      const active = tracker.active();

      if (
        connected.length !== published.length ||
        connected.some((pad, i) => !samePad(pad, published[i]))
      ) {
        published = connected;
        setPads(connected);
      }

      if (!samePad(active, publishedActive)) {
        publishedActive = active;
        setActivePad(active);
      }
    };

    const tick = (now: number) => {
      if (!running) return;

      const snapshots = readPads();

      // Bindings are resolved from this frame's pads, before the frame is
      // interpreted. A pad only appears in `getGamepads()` once it has been
      // used, so resolving from React state would discard that first press -
      // which is exactly the press a player expects to draw a card.
      const framePadIds = snapshots.map((pad) => pad.id);
      const framePadId = framePadIds[0] ?? null;
      // Remembered so a binding change writes to the pad in play, not to
      // whatever React last rendered.
      padIdRef.current = framePadId;

      bindingsRef.current = resolveBindings(
        loadGamepadBindings(storage(), framePadId),
        hasStoredBindings(storage(), framePadId),
        framePadIds,
        choicesRef.current
      ).bindings;

      const result = tracker.poll(snapshots, now);

      if (result.inputs.length > 0) {
        const { input, pad } = result.inputs[0];
        setLastInput({ input, padIndex: pad.index, at: now });
      }

      // Only published when the set really changes: a pad with a stick resting
      // on nothing reports an empty set every frame, and re-rendering the whole
      // board sixty times a second for that would be free work.
      setHeld((previous) =>
        previous.length === result.held.length &&
        previous.every((input, index) => input === result.held[index])
          ? previous
          : result.held
      );

      const capturing = listeningRef.current;
      if (capturing && result.inputs.length > 0) {
        const action = GAMEPAD_ACTION_BY_ID[capturing].action;
        const input = result.inputs[0].input;
        commitRef.current(assignBinding(bindingsRef.current, input, action));
        listeningRef.current = null;
        setListeningFor(null);
      } else if (!capturing) {
        for (const signal of result.actions) handleAction(signal);
      }

      publishPads();

      // Cheap to compare and only grows, so a re-render happens only when the
      // player presses a control the pad had not used before.
      const seen = tracker.seenInputs();
      setSeenInputs((previous) =>
        previous.length === seen.length && previous.every((input, index) => input === seen[index])
          ? previous
          : seen
      );

      frame = requestAnimationFrame(tick);
    };

    const forgetHeld = () => {
      tracker.reset();
      setFocusSafely(null);
      publishPads();
    };

    const onVisibilityChange = () => {
      // Leaving the tab means a held button will never produce its release, so
      // the held state has to be dropped explicitly.
      if (document.visibilityState === 'hidden') forgetHeld();
    };

    const onConnect = () => publishPads();
    const onDisconnect = () => publishPads();

    window.addEventListener('gamepadconnected', onConnect);
    window.addEventListener('gamepaddisconnected', onDisconnect);
    window.addEventListener('blur', forgetHeld);
    document.addEventListener('visibilitychange', onVisibilityChange);

    frame = requestAnimationFrame(tick);

    return () => {
      running = false;
      cancelAnimationFrame(frame);
      window.removeEventListener('gamepadconnected', onConnect);
      window.removeEventListener('gamepaddisconnected', onDisconnect);
      window.removeEventListener('blur', forgetHeld);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [emitter, enabled, handleAction, supported, setFocusSafely]);

  useEffect(() => {
    if (!listeningFor) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setListeningFor(null);
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [listeningFor]);

  return {
    supported,
    pads,
    activePad,
    focus,
    lastInput,
    bindings,
    listeningFor,
    profileInUse: profile,
    profileVariants,
    activeProfileId,
    chooseProfile,
    beginListening,
    cancelListening,
    unbind,
    clearBindings,
    replaceBindings,
    held,
    seenInputs,
    padKey: padId === null ? null : normalisePadId(padId),
  };
}
