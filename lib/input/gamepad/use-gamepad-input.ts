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

/** Where the pad's cursor points, kept apart from the game's selection (D9). */
export type GamepadFocus = { section: FocusSection; index: number };

/** The most recent input seen, bound or not, for identifying buttons. */
export type GamepadLastInput = {
  input: GamepadInputKey;
  padIndex: number;
  /** A timestamp, used only to force a re-render. */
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
  /** The shipped profile in use, or `null` when the bindings are the player's own. */
  profileInUse: GamepadProfile | null;
  /** The profiles a connected pad could be, when one id stands for several controllers (D15). */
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
  /** Every input currently held, for the button tester. */
  held: GamepadInputKey[];
  /** Every input the pads have reported, so a working button is never invisible. */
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
  // A stale cursor may not be on the ring; falling back beats indexing through -1.
  if (position === -1) return focusStopAt(focusRingIndex(DEFAULT_START) + delta);

  return focusStopAt(position + delta);
}

/** Steps one stop along the ring, crossing section boundaries (D9). */
export function stepFocus(focus: GamepadFocus | null, delta: -1 | 1): GamepadFocus {
  return offset(focus, delta);
}

/** Jumps to the next section boundary on the same ring, which visits the same piles as stepping. */
export function switchSection(focus: GamepadFocus | null, delta: -1 | 1): GamepadFocus {
  if (!focus) {
    // Nothing focused yet, so land on the near edge of the ring.
    return { section: delta > 0 ? 'waste' : 'foundation', index: delta > 0 ? 0 : 3 };
  }

  let position = focusRingIndex(focus);
  if (position === -1) position = focusRingIndex(DEFAULT_START);

  // Walking to the boundary stays correct for a section of any size.
  const count = FOCUS_RING.length;
  for (let step = 1; step <= count; step++) {
    const candidate = focusStopAt(position + delta * step);
    if (candidate.section !== focus.section) return candidate;
  }

  // Unreachable while every section has a stop.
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
    // Copied out at poll time, because `GamepadButton` fields are live getters.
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
    // Some embeds throw; no pads is the honest answer there.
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

/** Polls pads into game events, since the browser has no button event (D11, D19). */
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
  /** A revision counter, not the bindings: storage is the source and this is what makes it re-read (D12). */
  const [bindingsRevision, setBindingsRevision] = useState(0);
  const [pads, setPads] = useState<GamepadMeta[]>([]);
  const [activePad, setActivePad] = useState<GamepadMeta | null>(null);
  const [focus, setFocus] = useState<GamepadFocus | null>(null);
  const [listeningFor, setListeningFor] = useState<GamepadActionId | null>(null);
  const [lastInput, setLastInput] = useState<GamepadLastInput | null>(null);
  const [held, setHeld] = useState<GamepadInputKey[]>([]);
  const [seenInputs, setSeenInputs] = useState<GamepadInputKey[]>([]);

  /** Resolved from the connected pads, not the active one, so a first press is not swallowed (D13). */
  const connectedPadIds = useMemo(() => pads.map((pad) => pad.id), [pads]);

/** The pad whose layout is in effect. */
  const padId = connectedPadIds[0] ?? null;

  const resolved = useMemo(() => {
    // Bumping the revision is what re-reads storage; the value itself is unused.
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

  /** Variants are offered even when a mapping exists, since a player may want to switch now (D15). */
  const profileVariants = useMemo(() => {
    for (const id of connectedPadIds) {
      const variants = profilesForPadId(id);
      if (variants.length > 1) return variants;
    }
    return [];
  }, [connectedPadIds]);

  /** The chosen variant, derived from the remembered choice once a mapping exists (D15). */
  const activeProfileId = useMemo(() => {
    const padId = connectedPadIds.find((id) => profilesForPadId(id).length > 1);
    if (!padId) return null;

    const chosen = profileChoices[normalisePadId(padId)];
    const variants = profilesForPadId(padId);
    return variants.find((variant) => variant.id === chosen)?.id ?? variants[0].id;
  }, [connectedPadIds, profileChoices]);

  const bindingsRef = useRef(bindings);
  /** A ref, not an effect dependency: rebuilding the loop would forget a pending disconnect (D19). */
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

/** Every edit goes through here, so the first change retires the profile for that pad (D13). */
  const commitBindings = useCallback((next: GamepadBindings) => {
    saveGamepadBindings(storage(), padIdRef.current, next);
    bindingsRef.current = next;
    setBindingsRevision((revision) => revision + 1);
  }, []);

  // The loop is created once but must always call the latest commit.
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

      // Written as the player's mapping, so it wins at once and survives a reload (D15).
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
        // Acting before moving starts from the first column, so the first press does something.
        const current = focusRef.current ?? { section: 'tableau' as const, index: 0 };
        setFocusSafely(current);
        // The game decides what Act means, since only it knows what is in hand (D10).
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

    // The tracker asks for bindings every frame, so a shipped profile is live as soon as the pad is.
    const tracker = createGamepadTracker(() => bindingsRef.current, () => ({
      observe: observeRef.current,
    }));
    let frame = 0;
    let running = true;

    // Published only when something differs, or every frame would re-render the board.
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

      // Resolved from this frame, since a pad is absent until its first press (D13).
      const framePadIds = snapshots.map((pad) => pad.id);
      const framePadId = framePadIds[0] ?? null;
      // So a binding change writes to the pad in play, not to last render's state.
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

      // Published only when the set changes; an empty set repeats every frame.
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

      // Only grows, so this re-renders only on a control the pad has not used.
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
      // A held button never produces its release once the tab is hidden.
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
