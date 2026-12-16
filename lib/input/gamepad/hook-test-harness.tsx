/**
 * A minimal renderer for exercising `useGamepadInput` under Jest.
 *
 * The project has no React testing library, and adding one just for this would
 * be a large dependency for a small need. A hook only needs three things:
 * something to hold its state across renders, a way to force a re-render when
 * React schedules one, and `act` so effects and state updates are flushed
 * deterministically.
 *
 * This file is test infrastructure: it lives beside the tests but is not
 * imported by the app.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { createElement, type ReactElement } from 'react';

// React 19 refuses to batch updates outside `act` unless it is told this is a
// test environment; without it every state update warns and act is a no-op.
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/**
 * Renders `useHook` inside a component and re-renders whenever React commits.
 *
 * `render` is called once by React and again after every state update, via the
 * `onRendered` callback, so the returned object is always the latest hook
 * result - the same thing a component would see.
 */
export function renderHook<T>(useHook: () => T): { result: () => T; unmount: () => void } {
  const container = document.createElement('div');
  document.body.appendChild(container);

  let root: Root | null = null;
  let latest: T;

  function Probe() {
    latest = useHook();
    return null;
  }

  act(() => {
    root = createRoot(container);
    root.render(createElement(Probe) as ReactElement);
  });

  return {
    result: () => latest,
    unmount: () => {
      act(() => {
        root?.unmount();
      });
      container.remove();
    },
  };
}

/**
 * Runs `fn` inside `act` and flushes React's work and any queued microtasks.
 *
 * The poll loop is driven by `requestAnimationFrame`, so tests advance it
 * explicitly rather than waiting on wall-clock time.
 */
export async function actAndFlush(fn: () => void | Promise<void>): Promise<void> {
  await act(async () => {
    await fn();
    // Let promises queued by the update settle before assertions.
    await Promise.resolve();
  });
}

/**
 * A scriptable stand-in for a physical pad, plus control over the animation
 * frames that drive polling.
 *
 * Frames are stepped by hand rather than waiting on jsdom's timer, which makes
 * every poll deterministic: a test decides exactly how many frames the app sees
 * and what the pad reports on each one.
 */
export type FakePad = {
  index: number;
  id: string;
  mapping: string;
  connected: boolean;
  buttons: { pressed: boolean; value: number }[];
  axes: number[];
};

export type PadFixture = {
  /** Adds a pad and makes it visible to `navigator.getGamepads`. */
  add: (overrides?: Partial<FakePad>) => FakePad;
  remove: (pad: FakePad) => void;
  /** Sets one button's pressed state. */
  press: (pad: FakePad, button: number, pressed?: boolean) => void;
  setAxis: (pad: FakePad, axis: number, value: number) => void;
  /**
   * Runs `frames` animation frames, with `before` called before each one.
   *
   * Each frame advances a virtual clock by `frameMs`, so time-dependent
   * behaviour (repeat delays) is exercised without any real waiting.
   */
  frames: (count?: number, before?: (frame: number) => void) => Promise<void>;
  /** The virtual clock, in milliseconds, as the hook last saw it. */
  clock: () => number;
  /** Restores `getGamepads` and the frame queue. */
  restore: () => void;
  /** How many frames have been requested since install, for sanity checks. */
  requested: () => number;
};

/**
 * Installs a fake gamepad API and a manual frame queue.
 *
 * `getGamepads` is defined even though jsdom lacks it, because the hook checks
 * for its presence to decide whether running is possible at all.
 */
export function installPadFixture(): PadFixture {
  const pads: FakePad[] = [];
  let queue: FrameRequestCallback[] = [];
  let requested = 0;
  // A virtual clock, advanced per frame. Real time cannot be used: a loop of
  // thirty frames finishes in a few milliseconds, so a 350ms repeat delay would
  // never elapse and the repeat behaviour would be untestable.
  let now = 0;
  const frameMs = 1000 / 60;

  const originalGetGamepads = Object.getOwnPropertyDescriptor(navigator, 'getGamepads');
  const originalRaf = globalThis.requestAnimationFrame;
  const originalCancel = globalThis.cancelAnimationFrame;

  Object.defineProperty(navigator, 'getGamepads', {
    configurable: true,
    writable: true,
    value: () => pads,
  });

  globalThis.requestAnimationFrame = ((callback: FrameRequestCallback) => {
    requested += 1;
    queue.push(callback);
    return requested;
  }) as typeof requestAnimationFrame;

  globalThis.cancelAnimationFrame = ((handle: number) => {
    // Handles are 1-based positions in the queue; cancelling is rare here, so
    // clearing the whole pending queue is a safe over-approximation.
    void handle;
    queue = [];
  }) as typeof cancelAnimationFrame;

  const makePad = (overrides: Partial<FakePad> = {}): FakePad => ({
    index: 0,
    id: 'Test Pad (STANDARD GAMEPAD)',
    mapping: 'standard',
    connected: true,
    buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })),
    axes: [0, 0, 0, 0],
    ...overrides,
  });

  return {
    add(overrides = {}) {
      const pad = makePad({ index: pads.length, ...overrides });
      pads.push(pad);
      return pad;
    },

    remove(pad) {
      const at = pads.indexOf(pad);
      if (at !== -1) pads.splice(at, 1);
    },

    press(pad, button, pressed = true) {
      pad.buttons[button] = { pressed, value: pressed ? 1 : 0 };
    },

    setAxis(pad, axis, value) {
      pad.axes[axis] = value;
    },

    async frames(count = 1, before) {
      for (let frame = 0; frame < count; frame++) {
        await actAndFlush(() => {
          before?.(frame);
          now += frameMs;
          const pending = queue;
          queue = [];
          for (const callback of pending) callback(now);
        });
      }
    },

    requested: () => requested,
    clock: () => now,

    restore() {
      if (originalGetGamepads) {
        Object.defineProperty(navigator, 'getGamepads', originalGetGamepads);
      } else {
        delete (navigator as { getGamepads?: unknown }).getGamepads;
      }
      globalThis.requestAnimationFrame = originalRaf;
      globalThis.cancelAnimationFrame = originalCancel;
      queue = [];
    },
  };
}
