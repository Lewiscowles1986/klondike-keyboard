import { act } from 'react';
import { createElement, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import {
  PadBody,
  PadButton,
  PadDpad,
  PadFrame,
  padCoverage,
  type PadViewProps,
} from './pad-frame';
import type { PadDefinition } from '@/lib/input/gamepad/layouts';
import type { GamepadBindings } from '@/lib/input/gamepad/bindings';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/**
 * The behaviour the frame gives every drawing.
 *
 * `pads.test.tsx` covers the link between a definition and its artwork: does a
 * binding light the control the map names. What that file does not touch is the
 * frame's own behaviour - the click-to-teach interaction, the notes about
 * unrecognised inputs, and the coverage summary - because they are wired in the
 * controller screen rather than by any one drawing. They are tested here
 * directly, so a synthetic definition can stand in for a pad nobody owns.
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

function definition(overrides: Partial<PadDefinition> = {}): PadDefinition {
  return {
    id: 'test-pad',
    title: 'Test pad',
    inputs: { 'button:0': 'a' },
    notes: [],
    ...overrides,
  };
}

/** The props a view needs, with the optional ones left to their defaults. */
const baseViewProps: PadViewProps = {
  bindings: {},
  held: [],
  lastInput: null,
};

function renderFrame(
  props: Partial<PadViewProps> & {
    definition: PadDefinition;
    children?: ReactElement | ReactElement[];
  }
) {
  const { definition: padDefinition, children, ...rest } = props;
  return render(
    <PadFrame {...baseViewProps} {...rest} definition={padDefinition}>
      {children}
    </PadFrame>
  );
}

function control(container: HTMLElement, id: string): SVGGElement {
  const element = container.querySelector(`[data-control="${id}"]`);
  if (!element) throw new Error(`no control called ${id}`);
  return element as SVGGElement;
}

describe('padCoverage', () => {
  it('counts bound inputs against everything the drawing knows', () => {
    const padDefinition = definition({
      inputs: { 'button:0': 'a', 'button:1': 'b', 'axis:1:-': 'dpad-up' },
    });
    const bindings: GamepadBindings = { 'button:0': { kind: 'activate' } };

    // The summary is shown above the drawing, so it has to count the pad's own
    // inputs rather than a global list, or a six-button pad reads as unwired.
    expect(padCoverage(padDefinition, bindings)).toBe('1 of 3 known inputs are bound');
  });

  it('says nothing is bound when the pad is fresh', () => {
    expect(padCoverage(definition(), {})).toBe('0 of 1 known inputs are bound');
  });

  it('counts every input once all of them are bound', () => {
    const padDefinition = definition({ inputs: { 'button:0': 'a', 'button:1': 'b' } });
    const bindings: GamepadBindings = {
      'button:0': { kind: 'activate' },
      'button:1': { kind: 'step-focus', delta: 1 },
    };

    expect(padCoverage(padDefinition, bindings)).toBe('2 of 2 known inputs are bound');
  });

  it('ignores bindings for inputs the drawing does not have', () => {
    // A binding for another pad's button must not inflate this pad's total.
    const bindings: GamepadBindings = {
      'button:0': { kind: 'activate' },
      'button:15': { kind: 'activate' },
    };

    expect(padCoverage(definition(), bindings)).toBe('1 of 1 known inputs are bound');
  });
});

describe('teaching a control', () => {
  it('reports a control as actionable when it can be taught', () => {
    const { container, root } = renderFrame({
      definition: definition(),
      onControlClick: () => {},
      children: createElement(PadButton, { id: 'a', x: 10, y: 10, label: 'A' }),
    });

    const a = control(container, 'a');
    // Without these, the drawing is decorative and a keyboard user cannot
    // start teaching it, which is the whole point of the controller screen.
    expect(a.getAttribute('role')).toBe('button');
    expect(a.getAttribute('tabindex')).toBe('0');
    expect(a.getAttribute('class')).toContain('cursor-pointer');

    teardown({ container, root });
  });

  it('stays decorative when nothing is listening for a click', () => {
    const { container, root } = renderFrame({
      definition: definition(),
      children: createElement(PadButton, { id: 'a', x: 10, y: 10, label: 'A' }),
    });

    const a = control(container, 'a');
    expect(a.getAttribute('role')).toBe('img');
    expect(a.getAttribute('tabindex')).toBeNull();
    expect(a.getAttribute('class')).toBeNull();

    teardown({ container, root });
  });

  it('names the control it wants taught when clicked', () => {
    const clicked: string[] = [];
    const { container, root } = renderFrame({
      definition: definition(),
      onControlClick: (id) => clicked.push(id),
      children: createElement(PadButton, { id: 'a', x: 10, y: 10, label: 'A' }),
    });

    const a = control(container, 'a');
    act(() => {
      a.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    expect(clicked).toEqual(['a']);

    teardown({ container, root });
  });

  it('accepts Enter and Space, because an SVG group is not a real button', () => {
    const clicked: string[] = [];
    const { container, root } = renderFrame({
      definition: definition(),
      onControlClick: (id) => clicked.push(id),
      children: createElement(PadButton, { id: 'a', x: 10, y: 10, label: 'A' }),
    });

    const a = control(container, 'a');
    let enter: KeyboardEvent;
    let space: KeyboardEvent;
    act(() => {
      enter = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
      a.dispatchEvent(enter);
      space = new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true });
      a.dispatchEvent(space);
    });

    expect(clicked).toEqual(['a', 'a']);
    // Space would otherwise scroll the page under the drawing.
    expect(enter!.defaultPrevented).toBe(true);
    expect(space!.defaultPrevented).toBe(true);

    teardown({ container, root });
  });

  it('leaves every other key alone', () => {
    const clicked: string[] = [];
    const { container, root } = renderFrame({
      definition: definition(),
      onControlClick: (id) => clicked.push(id),
      children: createElement(PadButton, { id: 'a', x: 10, y: 10, label: 'A' }),
    });

    const a = control(container, 'a');
    let key: KeyboardEvent;
    act(() => {
      key = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
      a.dispatchEvent(key);
    });

    // Tab has to keep moving focus, or the screen becomes a trap.
    expect(clicked).toEqual([]);
    expect(key!.defaultPrevented).toBe(false);

    teardown({ container, root });
  });

  it('marks the control waiting to be taught, so the player knows where to press', () => {
    const { container, root } = renderFrame({
      definition: definition(),
      onControlClick: () => {},
      learningControl: 'a',
      children: createElement(PadButton, { id: 'a', x: 10, y: 10, label: 'A' }),
    });

    expect(control(container, 'a').getAttribute('data-learning')).toBe('true');

    teardown({ container, root });
  });
});

describe('what the frame says about the pad', () => {
  it('mentions one taught control in the singular', () => {
    const { container, root } = renderFrame({
      definition: definition(),
      learned: { a: ['button:0'] },
    });

    const summary = container.querySelector('[data-testid="pad-learned"]');
    expect(summary?.textContent).toContain('1 control on this drawing');

    teardown({ container, root });
  });

  it('pluralises once more than one control has been taught', () => {
    const { container, root } = renderFrame({
      definition: definition(),
      learned: { a: ['button:0'], b: ['button:1'] },
    });

    const summary = container.querySelector('[data-testid="pad-learned"]');
    expect(summary?.textContent).toContain('2 controls on this drawing');

    teardown({ container, root });
  });

  it('says nothing about teaching before anything has been taught', () => {
    const { container, root } = renderFrame({ definition: definition() });

    expect(container.querySelector('[data-testid="pad-learned"]')).toBeNull();

    teardown({ container, root });
  });

  it('highlights an unrecognised input while it is held', () => {
    const { container, root } = renderFrame({
      definition: definition(),
      seenInputs: ['button:9', 'button:10'],
      held: ['button:9'],
    });

    // "This pad also reports..." is only useful if a press shows up there while
    // the player is pressing it, not after they let go.
    expect(container.querySelector('[data-testid="pad-undocumented-button:9"]')?.className).toContain(
      'bg-neon-cyan/20'
    );
    expect(
      container.querySelector('[data-testid="pad-undocumented-button:10"]')?.className
    ).not.toContain('bg-neon-cyan/20');

    teardown({ container, root });
  });

  it('stops calling a taught input unrecognised', () => {
    const { container, root } = renderFrame({
      definition: definition(),
      seenInputs: ['button:9'],
      learned: { a: ['button:9'] },
    });

    // The drawing now has somewhere to show it, so listing it as unknown would
    // contradict the summary above it.
    expect(container.querySelector('[data-testid="pad-undocumented-button:9"]')).toBeNull();

    teardown({ container, root });
  });

  it('lists the inputs the shipped layout binds but this pad lacks', () => {
    const padDefinition = definition({
      undrawn: [{ input: 'button:7', reason: 'this pad has no trigger' }],
    });
    const { container, root } = renderFrame({ definition: padDefinition });

    const entry = container.querySelector('[data-testid="pad-undrawn-button:7"]');
    expect(entry?.textContent).toContain('Button 7');
    expect(entry?.textContent).toContain('this pad has no trigger');

    teardown({ container, root });
  });

  it('renders the notes printed under the drawing', () => {
    const padDefinition = definition({ notes: ['First note', 'Second note'] });
    const { container, root } = renderFrame({ definition: padDefinition });

    const notes = container.querySelectorAll('ul.mt-2 li');
    expect(Array.from(notes).map((note) => note.textContent)).toEqual([
      'First note',
      'Second note',
    ]);

    teardown({ container, root });
  });
});

describe('drawing a control', () => {
  it('lights a bare direction that is held', () => {
    // The Xbox sticks are drawn as bare arrows, so the held state has to reach
    // that path too or leaning a stick never lights anything.
    const { container, root } = renderFrame({
      definition: definition({ inputs: { 'button:0': 'up' } }),
      bindings: { 'button:0': { kind: 'step-focus', delta: 1 } },
      held: ['button:0'],
      children: createElement(PadButton, { id: 'up', x: 10, y: 10, direction: 'up', bare: true }),
    });

    const path = control(container, 'up').querySelector('path');
    expect(path?.getAttribute('fill')).toBe('hsl(184 92% 62%)');
    expect(path?.getAttribute('opacity')).toBe('0.92');

    teardown({ container, root });
  });

  it('dims a bare direction that has never been pressed', () => {
    const { container, root } = renderFrame({
      definition: definition({ inputs: { 'button:0': 'up' } }),
      children: createElement(PadButton, { id: 'up', x: 10, y: 10, direction: 'up', bare: true }),
    });

    const path = control(container, 'up').querySelector('path');
    expect(path?.getAttribute('opacity')).toBe('0.45');

    teardown({ container, root });
  });

  it('keeps a bare direction lit after a quick lean is released', () => {
    // Leaning a stick and letting go between two polls is the normal way to
    // step the cursor, so the arrow has to stay lit on `lastInput` alone.
    const { container, root } = renderFrame({
      definition: definition({ inputs: { 'button:0': 'up' } }),
      held: [],
      lastInput: 'button:0',
      children: createElement(PadButton, { id: 'up', x: 10, y: 10, direction: 'up', bare: true }),
    });

    const path = control(container, 'up').querySelector('path');
    expect(path?.getAttribute('fill')).toBe('hsl(44 96% 62%)');
    expect(path?.getAttribute('opacity')).toBe('0.92');

    teardown({ container, root });
  });

  it('outlines a round stick being taught', () => {
    const { container, root } = renderFrame({
      definition: definition({ inputs: { 'button:10': 'l3' } }),
      onControlClick: () => {},
      learningControl: 'l3',
      children: createElement(PadButton, { id: 'l3', x: 10, y: 10, shape: 'circle' }),
    });

    expect(control(container, 'l3').querySelector('circle')?.getAttribute('stroke-width')).toBe(
      '2.2'
    );

    teardown({ container, root });
  });

  it('draws a stick click faintly, because it is not a main button', () => {
    const { container, root } = renderFrame({
      definition: definition({ inputs: { 'button:10': 'l3' } }),
      children: createElement(PadButton, { id: 'l3', x: 10, y: 10, shape: 'circle', quiet: true }),
    });

    const circle = control(container, 'l3').querySelector('circle');
    expect(circle?.getAttribute('stroke-width')).toBe('1');
    expect(circle?.getAttribute('opacity')).toBe('0.75');

    teardown({ container, root });
  });

  it('outlines a bare direction being taught', () => {
    const { container, root } = renderFrame({
      definition: definition({ inputs: { 'button:0': 'up' } }),
      onControlClick: () => {},
      learningControl: 'up',
      children: createElement(PadButton, { id: 'up', x: 10, y: 10, direction: 'up', bare: true }),
    });

    const path = control(container, 'up').querySelector('path');
    expect(path?.getAttribute('stroke')).toBe('hsl(44 96% 62%)');
    expect(path?.getAttribute('stroke-width')).toBe('1');

    teardown({ container, root });
  });

  it('keeps a quick press visible after the button is released', () => {
    // `lastInput` exists so a tap is not lost between polls; without it the
    // light would flicker at best and never show at worst.
    const { container, root } = renderFrame({
      definition: definition({ inputs: { 'button:0': 'a' } }),
      held: [],
      lastInput: 'button:0',
      children: createElement(PadButton, { id: 'a', x: 10, y: 10, label: 'A' }),
    });

    const a = control(container, 'a');
    expect(a.getAttribute('data-pressed')).toBeNull();
    expect(a.querySelector('rect')?.getAttribute('stroke')).toBe('hsl(44 96% 62%)');

    teardown({ container, root });
  });

  it('shows the action next to a bound control when labels are on', () => {
    const { container, root } = renderFrame({
      definition: definition({ inputs: { 'button:0': 'a' } }),
      bindings: { 'button:0': { kind: 'activate' } },
      showLabels: true,
      children: createElement(PadButton, { id: 'a', x: 10, y: 10, label: 'A' }),
    });

    const texts = Array.from(control(container, 'a').querySelectorAll('text'));
    expect(texts.map((text) => text.textContent)).toContain('Act on focused pile (contextual)');

    teardown({ container, root });
  });

  it('does not label a control that is not bound to anything', () => {
    const { container, root } = renderFrame({
      definition: definition({ inputs: { 'button:0': 'a' } }),
      showLabels: true,
      children: createElement(PadButton, { id: 'a', x: 10, y: 10, label: 'A' }),
    });

    // "Unbound" next to every dormant button would be noise, not information.
    const texts = Array.from(control(container, 'a').querySelectorAll('text'));
    expect(texts.map((text) => text.textContent)).toEqual(['A']);

    teardown({ container, root });
  });

  it('names an unlabelled control by the input it answers to', () => {
    const { container, root } = renderFrame({
      definition: definition({ inputs: { 'button:0': 'a' } }),
      bindings: { 'button:0': { kind: 'activate' } },
      children: createElement(PadButton, { id: 'a', x: 10, y: 10 }),
    });

    // A system button has no printed label, so the screen reader has to get
    // something better than the internal control name.
    expect(control(container, 'a').getAttribute('aria-label')).toBe(
      'Button 0: Act on focused pile (contextual)'
    );

    teardown({ container, root });
  });

  it('honours a lesson recorded before controls had names', () => {
    // Older saves keyed lessons by the printed label. Losing them would make a
    // player re-teach a pad that was already correct.
    const { container, root } = renderFrame({
      definition: definition({ inputs: { 'button:0': 'a' } }),
      held: ['button:77'],
      learned: { 'label:A': ['button:77'] },
      children: createElement(PadButton, { id: 'a', x: 10, y: 10, label: 'A' }),
    });

    const a = control(container, 'a');
    expect(a.getAttribute('data-inputs')).toBe('button:77');
    expect(a.getAttribute('data-pressed')).toBe('true');

    teardown({ container, root });
  });

  it('prefers a lesson keyed by control name over an older one', () => {
    const { container, root } = renderFrame({
      definition: definition({ inputs: { 'button:0': 'a' } }),
      learned: { a: ['button:5'], 'label:A': ['button:77'] },
      children: createElement(PadButton, { id: 'a', x: 10, y: 10, label: 'A' }),
    });

    // Both keys exist during the transition, so the newer one has to win.
    expect(control(container, 'a').getAttribute('data-inputs')).toBe('button:5');

    teardown({ container, root });
  });

  it('lights a direction key, not just a bare arrow', () => {
    // The d-pads on the SNES, Genesis and Xbox drawings are direction keys, so
    // a held d-pad direction has to light through this path as well.
    const { container, root } = renderFrame({
      definition: definition({ inputs: { 'axis:1:-': 'dpad-up' } }),
      held: ['axis:1:-'],
      children: createElement(PadButton, {
        id: 'dpad-up',
        x: 10,
        y: 10,
        direction: 'up',
      }),
    });

    const path = control(container, 'dpad-up').querySelector('path');
    expect(path?.getAttribute('fill')).toBe('hsl(200 80% 8%)');

    teardown({ container, root });
  });

  it('outlines a direction key being taught', () => {
    const { container, root } = renderFrame({
      definition: definition({ inputs: { 'axis:1:-': 'dpad-up' } }),
      onControlClick: () => {},
      learningControl: 'dpad-up',
      children: createElement(PadButton, { id: 'dpad-up', x: 10, y: 10, direction: 'up' }),
    });

    // The key gets a heavier outline while it waits, the same as any other
    // control, so the player can see which one they are about to re-teach.
    const rect = control(container, 'dpad-up').querySelector('rect');
    expect(rect?.getAttribute('stroke-width')).toBe('2');

    teardown({ container, root });
  });

  it('outlines a control being taught even when it is drawn quietly', () => {
    const { container, root } = renderFrame({
      definition: definition({ inputs: { 'button:16': 'guide' } }),
      onControlClick: () => {},
      learningControl: 'guide',
      children: createElement(PadButton, {
        id: 'guide',
        x: 10,
        y: 10,
        label: 'Guide',
        quiet: true,
      }),
    });

    const rect = control(container, 'guide').querySelector('rect');
    expect(rect?.getAttribute('stroke-width')).toBe('2.2');
    expect(rect?.getAttribute('opacity')).toBe('0.75');

    teardown({ container, root });
  });

  it('shows a control with no input mapping as unbound rather than crashing', () => {
    // A drawing that names a control its definition forgot is a bug, but it
    // must not take the whole controller screen down with it.
    const { container, root } = renderFrame({
      definition: definition({ inputs: {} }),
      children: createElement(PadButton, { id: 'orphan', x: 10, y: 10 }),
    });

    const orphan = control(container, 'orphan');
    expect(orphan.getAttribute('data-bound')).toBeNull();
    // With no printed label and no input, the control's own name is the only
    // thing left to announce.
    expect(orphan.getAttribute('aria-label')).toBe('orphan: Unbound');

    teardown({ container, root });
  });

  it('draws a round stick rather than a key', () => {
    const { container, root } = renderFrame({
      definition: definition({ inputs: { 'button:10': 'l3' } }),
      children: createElement(PadButton, { id: 'l3', x: 10, y: 10, shape: 'circle' }),
    });

    expect(control(container, 'l3').querySelector('circle')).not.toBeNull();

    teardown({ container, root });
  });
});

describe('PadDpad', () => {
  it('draws every direction of a full cluster, and rotates each by a quarter turn', () => {
    const { container, root } = renderFrame({
      definition: definition({
        inputs: {
          'axis:1:-': 'up',
          'axis:1:+': 'down',
          'axis:0:-': 'left',
          'axis:0:+': 'right',
        },
      }),
      children: createElement(PadDpad, {
        x: 100,
        y: 60,
        gap: 12,
        size: 8,
        controls: { up: 'up', right: 'right', down: 'down', left: 'left' },
      }),
    });

    // One arrow path serves all four directions, rotated into place; a wrong
    // angle would put the arrow on the wrong side of the cluster.
    const rotations = (['up', 'right', 'down', 'left'] as const).map((direction) => [
      direction,
      control(container, direction).querySelector('g')?.getAttribute('transform'),
    ]);

    expect(rotations).toEqual([
      ['up', 'translate(100 48) rotate(0)'],
      ['right', 'translate(112 60) rotate(90)'],
      ['down', 'translate(100 72) rotate(180)'],
      ['left', 'translate(88 60) rotate(270)'],
    ]);

    teardown({ container, root });
  });

  it('draws only the directions the drawing supplies', () => {
    // `controls` is deliberately partial: a stick well may show four ways, a
    // pad with a two-way rocker only two.
    const { container, root } = renderFrame({
      definition: definition({ inputs: { 'button:0': 'left' } }),
      children: createElement(PadDpad, {
        x: 100,
        y: 60,
        gap: 12,
        size: 8,
        controls: { left: 'left' },
      }),
    });

    expect(container.querySelectorAll('[data-control]')).toHaveLength(1);
    expect(control(container, 'left')).toBeTruthy();

    teardown({ container, root });
  });
});

describe('PadBody', () => {
  it('draws a path when the pad is an outline rather than a slab', () => {
    const { container, root } = render(
      createElement(
        'svg',
        null,
        createElement(PadBody, { path: 'M 0 0 L 10 10 Z' })
      )
    );

    const path = container.querySelector('path');
    expect(path?.getAttribute('d')).toBe('M 0 0 L 10 10 Z');
    // A path is a shell, so it has no gloss overlay to draw over it.
    expect(container.querySelectorAll('rect')).toHaveLength(0);

    teardown({ container, root });
  });

  it('draws a slab with its gloss when given a rectangle', () => {
    const { container, root } = render(
      createElement(
        'svg',
        null,
        createElement(PadBody, { rect: { x: 1, y: 2, w: 100, h: 50, rx: 10 } })
      )
    );

    const rects = container.querySelectorAll('rect');
    expect(rects).toHaveLength(2);
    expect(rects[1].getAttribute('fill')).toBe('url(#pad-gloss)');

    teardown({ container, root });
  });

  it('draws nothing when given neither a path nor a rectangle', () => {
    const { container, root } = render(createElement('svg', null, createElement(PadBody, {})));

    expect(container.querySelectorAll('path, rect')).toHaveLength(0);

    teardown({ container, root });
  });
});

describe('mistakes in a drawing', () => {
  it('fails loudly when a control is drawn outside a frame', () => {
    // Rendering a stray PadButton is a bug in a drawing, and a clear error at
    // render time beats an empty pad that looks like a pad with no bindings.
    expect(() =>
      render(
        createElement(
          'svg',
          null,
          createElement(PadButton, { id: 'a', x: 10, y: 10, label: 'A' })
        )
      )
    ).toThrow('PadButton must be rendered inside PadFrame');
  });
});
