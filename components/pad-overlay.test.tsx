import { act, createElement, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { PadOverlay, padCoverage } from './pad-overlay';
import { diagramFor, type PadEntry } from './pads';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/**
 * The overlay's one job is to pick a drawing and pass it the pad state.
 *
 * It has no logic of its own, which is exactly why it needs a test: a prop
 * dropped here does not throw or fail to compile, it silently stops one part of
 * the screen working - teaching, the learning highlight, or the labels.
 */
function render(ui: ReactElement): { container: HTMLDivElement; root: Root } {
  const container = document.createElement('div');
  document.body.appendChild(container);
  let root: Root | null = null;
  act(() => {
    root = createRoot(container);
    root.render(ui);
  });
  return { container, root: root as unknown as Root };
}

function teardown({ container, root }: { container: HTMLDivElement; root: Root }): void {
  act(() => root.unmount());
  container.remove();
}

function controlFor(container: HTMLElement, control: string): Element {
  const element = container.querySelector(`[data-control="${control}"]`);
  if (!element) throw new Error(`no drawn control called ${control}`);
  return element;
}

const XBOX = diagramFor('xbox-wireless');

function renderOverlay(
  props: Partial<React.ComponentProps<typeof PadOverlay>> & { diagram?: PadEntry } = {}
): { container: HTMLDivElement; root: Root } {
  return render(
    createElement(PadOverlay, {
      diagram: XBOX,
      bindings: {},
      held: [],
      lastInput: null,
      ...props,
    })
  );
}

describe('PadOverlay', () => {
  it('draws the pad it was given', () => {
    const view = renderOverlay({ diagram: diagramFor('snes-usb') });

    expect(view.container.querySelector('[data-diagram]')?.getAttribute('data-diagram')).toBe(
      'snes-usb'
    );

    teardown(view);
  });

  it('forwards every piece of pad state to the drawing', () => {
    // All of these arrive together from the connected pad, so they are asserted
    // together: each is a different thing the screen would stop doing.
    const view = renderOverlay({
      bindings: { 'button:0': { kind: 'activate' } },
      held: ['button:0'],
      seenInputs: ['button:0'],
      lastInput: 'button:0',
      showLabels: true,
      learned: { a: ['button:0'] },
      learningControl: 'a',
      onControlClick: () => {},
    });

    const a = controlFor(view.container, 'a');
    expect(a.getAttribute('data-pressed')).toBe('true');
    expect(a.getAttribute('data-learning')).toBe('true');
    expect(view.container.querySelector('[data-testid="pad-learned"]')).not.toBeNull();
    // Labels are drawn beside the control rather than only on hover.
    const texts = Array.from(a.querySelectorAll('text')).map((text) => text.textContent);
    expect(texts).toContain('Act on focused pile (contextual)');

    teardown(view);
  });

  it('passes its class name through to the drawing', () => {
    const view = renderOverlay({ className: 'custom-class' });

    const svg = view.container.querySelector('svg');
    expect(svg?.parentElement?.getAttribute('class')).toContain('custom-class');

    teardown(view);
  });

  it('keeps the drawing decorative until something listens for a click', () => {
    const withoutHandler = renderOverlay();
    expect(controlFor(withoutHandler.container, 'a').getAttribute('role')).toBe('img');
    teardown(withoutHandler);

    const withHandler = renderOverlay({ onControlClick: () => {} });
    expect(controlFor(withHandler.container, 'a').getAttribute('role')).toBe('button');
    teardown(withHandler);
  });

  it('re-exports the coverage summary the controller screen shows', () => {
    // `gamepad-controls` imports `padCoverage` from this module, not from
    // `pads`. Reading it through here is what keeps that re-export honest: a
    // rename in `pad-frame` would otherwise surface as a runtime undefined.
    expect(padCoverage(XBOX.definition, {})).toMatch(/^\d+ of \d+ known inputs are bound$/);
  });
});
