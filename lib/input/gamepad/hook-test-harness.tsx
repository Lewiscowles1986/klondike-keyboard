/** Test infrastructure for `useGamepadInput`: a minimal hook renderer and a scriptable pad. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { createElement, type ReactElement } from 'react';

// React 19 needs this to batch inside `act`; without it every update warns.
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** Renders a hook in a component, so `result()` always returns the latest value. */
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

/** Runs `fn` inside `act` and flushes queued microtasks before assertions. */
export async function actAndFlush(fn: () => void | Promise<void>): Promise<void> {
  await act(async () => {
    await fn();
    // Let promises queued by the update settle before assertions.
    await Promise.resolve();
  });
}

/** A scriptable pad and a manual frame queue, so every poll is deterministic. */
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
  /** Runs frames with `before` called first; each advances a virtual clock, so repeat delays are testable. */
  frames: (count?: number, before?: (frame: number) => void) => Promise<void>;
  /** The virtual clock, in milliseconds, as the hook last saw it. */
  clock: () => number;
  /** Restores `getGamepads` and the frame queue. */
  restore: () => void;
  /** How many frames have been requested since install, for sanity checks. */
  requested: () => number;
};

/** Installs a fake `getGamepads` and a manual frame queue; jsdom lacks both. */
export function installPadFixture(): PadFixture {
  const pads: FakePad[] = [];
  let queue: FrameRequestCallback[] = [];
  let requested = 0;
  // Virtual time: thirty real frames take milliseconds, so a 350ms repeat delay would never elapse.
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
    // Handles are 1-based positions in the queue; cancelling is rare here, so clearing the whole pending queue is a safe over-approximation.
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
