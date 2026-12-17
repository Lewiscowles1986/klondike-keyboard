import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { createElement } from 'react';
import { PAD_DIAGRAMS, diagramFor } from './index';
import { PadOverlay } from '@/components/pad-overlay';
import type { GamepadBindings } from '@/lib/input/gamepad/bindings';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/**
 * The contract between bindings and drawings.
 *
 * Each pad is its own JSX view, and the `inputs` map is the only thing that ties
 * a binding key to a drawn control. These tests pin that link: a binding lights
 * the element named by the map, and a taught control overrides the drawing
 * without touching artwork.
 */
function render(ui: React.ReactElement): { container: HTMLDivElement; root: Root } {
  const container = document.createElement('div');
  document.body.appendChild(container);
  let root: Root | null = null;
  act(() => {
    root = createRoot(container);
    root.render(ui);
  });
  return { container, root: root as unknown as Root };
}

function controlFor(container: HTMLElement, control: string): Element {
  const element = container.querySelector(`[data-control="${control}"]`);
  if (!element) throw new Error(`no drawn control called ${control}`);
  return element;
}

describe('pad views', () => {
  it('renders every shipped drawing and the generic fallback', () => {
    for (const entry of PAD_DIAGRAMS) {
      const bindings: GamepadBindings = {};
      const { container, root } = render(
        createElement(PadOverlay, { diagram: entry, bindings, held: [], lastInput: null })
      );

      expect(container.querySelector('[data-diagram]')?.getAttribute('data-diagram')).toBe(
        entry.definition.id
      );

      // Every control the definition names must actually be drawn, or the map
      // would point at nothing.
      for (const control of new Set(Object.values(entry.definition.inputs))) {
        if (!control) continue;
        const drawn = container.querySelector(`[data-control="${control}"]`);
        expect({ id: entry.definition.id, control, drawn: drawn !== null }).toEqual({
          id: entry.definition.id,
          control,
          drawn: true,
        });
      }

      act(() => root.unmount());
      container.remove();
    }
  });

  it('lights the control a binding key maps to, not a hard-coded one', () => {
    // `button:0` is A on this pad. Binding it lights `a`, and nothing else -
    // this is the mapping the user asked to be able to edit in one place.
    const bindings: GamepadBindings = { 'button:0': { kind: 'activate' } };
    const { container, root } = render(
      createElement(PadOverlay, {
        diagram: diagramFor('xbox-wireless'),
        bindings,
        held: ['button:0'],
        lastInput: 'button:0',
      })
    );

    const a = controlFor(container, 'a');
    expect(a.getAttribute('data-input')).toBe('button:0');
    expect(a.getAttribute('data-bound')).toBe('true');
    expect(a.getAttribute('data-pressed')).toBe('true');

    // The neighbouring B has neither.
    expect(controlFor(container, 'b').getAttribute('data-pressed')).toBeNull();

    act(() => root.unmount());
    container.remove();
  });

  it('lights every input a control is taught, even if the drawing guessed another', () => {
    // A taught control answers to the pressed input instead of the drawing's
    // guess, which is what makes a wrong drawing fixable without editing it.
    const { container, root } = render(
      createElement(PadOverlay, {
        diagram: diagramFor('xbox-wireless'),
        bindings: {},
        held: ['button:99'],
        lastInput: 'button:99',
        learned: { a: ['button:99'] },
      })
    );

    const a = controlFor(container, 'a');
    expect(a.getAttribute('data-inputs')).toBe('button:99');
    expect(a.getAttribute('data-pressed')).toBe('true');
    // The original input no longer drives it.
    expect(a.getAttribute('data-input')).toBe('button:99');

    act(() => root.unmount());
    container.remove();
  });

  it('reports a press the drawing does not show', () => {
    const { container, root } = render(
      createElement(PadOverlay, {
        diagram: diagramFor('snes-usb'),
        bindings: {},
        held: ['button:42'],
        seenInputs: ['button:42'],
        lastInput: 'button:42',
      })
    );

    expect(container.querySelector('[data-testid="pad-undocumented-button:42"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="pad-undocumented"]')).not.toBeNull();

    act(() => root.unmount());
    container.remove();
  });
});
