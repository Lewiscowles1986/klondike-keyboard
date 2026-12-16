import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Emitter } from '../emitter';
import type { GameEvent, PileTarget } from '../game-events';
import {
  assignBinding,
  hasStoredBindings,
  resolveBindings,
  type GamepadProfile,
  FOCUS_SECTIONS,
  FOCUS_SECTION_SIZES,
  type FocusSection,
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
  beginListening: (actionId: GamepadActionId) => void;
  cancelListening: () => void;
  unbind: (input: GamepadInputKey) => void;
  clearBindings: () => void;
  /** Replaces every binding, e.g. from a pasted mapping. Invalid input is ignored. */
  replaceBindings: (raw: string) => void;
};

/** Steps the cursor within its section, wrapping at the ends. */
export function stepFocus(focus: GamepadFocus | null, delta: -1 | 1): GamepadFocus {
  if (!focus) {
    // Nothing focused yet: start in the tableau, where most play begins.
    return { section: 'tableau', index: delta > 0 ? 0 : FOCUS_SECTION_SIZES.tableau - 1 };
  }

  const count = FOCUS_SECTION_SIZES[focus.section];
  return { section: focus.section, index: (focus.index + delta + count) % count };
}

/**
 * Jumps to the next or previous section, always landing on its first stop so
 * the player knows where they are. Sections run waste -> tableau -> foundation.
 */
export function switchSection(focus: GamepadFocus | null, delta: -1 | 1): GamepadFocus {
  // Nothing focused yet: land on the near edge of the ring, the same way
  // stepping does, so the first jump always reaches the waste going forwards.
  if (!focus) {
    return { section: delta > 0 ? 'waste' : 'foundation', index: 0 };
  }

  const current = FOCUS_SECTIONS.indexOf(focus.section);
  const next = (current + delta + FOCUS_SECTIONS.length) % FOCUS_SECTIONS.length;
  return { section: FOCUS_SECTIONS[next], index: 0 };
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
  options: { enabled?: boolean } = {}
): GamepadInputState {
  const { enabled = true } = options;
  const supported =
    typeof navigator !== 'undefined' && typeof navigator.getGamepads === 'function';

  const [storedBindings, setStoredBindings] = useState<GamepadBindings>(() =>
    loadGamepadBindings(storage())
  );
  const [hasStored, setHasStored] = useState<boolean>(() => hasStoredBindings(storage()));
  const [pads, setPads] = useState<GamepadMeta[]>([]);
  const [activePad, setActivePad] = useState<GamepadMeta | null>(null);
  const [focus, setFocus] = useState<GamepadFocus | null>(null);
  const [listeningFor, setListeningFor] = useState<GamepadActionId | null>(null);
  const [lastInput, setLastInput] = useState<GamepadLastInput | null>(null);

  /**
   * Shipped defaults apply only to the pad they were made for, and only until
   * the player configures something. Any pad without a profile stays unbound.
   *
   * Resolution is driven by the pads that are *connected*, not just the one
   * that has been pressed: a pad's first button press is what tells the browser
   * it exists, so waiting for `activePad` would swallow that press.
   */
  const connectedPadIds = useMemo(() => pads.map((pad) => pad.id), [pads]);
  const resolved = useMemo(
    () => resolveBindings(storedBindings, hasStored, connectedPadIds),
    [storedBindings, hasStored, connectedPadIds]
  );
  const bindings: GamepadBindings = resolved.bindings;
  const profile = resolved.profile;

  const bindingsRef = useRef(bindings);
  const storedRef = useRef(storedBindings);
  const hasStoredRef = useRef(hasStored);
  const listeningRef = useRef<GamepadActionId | null>(null);
  const focusRef = useRef<GamepadFocus | null>(null);

  useEffect(() => {
    bindingsRef.current = bindings;
  }, [bindings]);

  useEffect(() => {
    storedRef.current = storedBindings;
    hasStoredRef.current = hasStored;
  }, [storedBindings, hasStored]);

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
   * first change writes a mapping to storage, and from then on the shipped
   * profile is never used again - even if the mapping written is empty.
   */
  const commitBindings = useCallback((next: GamepadBindings) => {
    saveGamepadBindings(storage(), next);
    setStoredBindings(next);
    setHasStored(true);
    bindingsRef.current = next;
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
    const tracker = createGamepadTracker(() => bindingsRef.current);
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
      bindingsRef.current = resolveBindings(
        storedRef.current,
        hasStoredRef.current,
        snapshots.map((pad) => pad.id)
      ).bindings;

      const result = tracker.poll(snapshots, now);

      if (result.inputs.length > 0) {
        const { input, pad } = result.inputs[0];
        setLastInput({ input, padIndex: pad.index, at: now });
      }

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
    beginListening,
    cancelListening,
    unbind,
    clearBindings,
    replaceBindings,
  };
}
