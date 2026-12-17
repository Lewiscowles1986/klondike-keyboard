import {
  actionLabel,
  boundControlCount,
  controlAction,
  drawnInputs,
  inputsByControl,
  undocumentedInputs,
  type PadDefinition,
} from './layouts';
import { GAMEPAD_PROFILES, parseInputKey, type GamepadBindings } from './bindings';
import { diagramFor, OFFERED_DIAGRAMS, PAD_DIAGRAMS } from '@/components/pads';

/**
 * The pad drawings and their contract with the bindings.
 *
 * The artwork is JSX in `components/pads`, so what is worth pinning here is the
 * data it relies on: every profile has a drawing, every control name maps from
 * a real input, and the drawing agrees with the shipped bindings.
 */
const definitions: readonly PadDefinition[] = PAD_DIAGRAMS.map((entry) => entry.definition);

describe('pad definitions', () => {
  it('has a drawing for every shipped profile', () => {
    for (const profile of GAMEPAD_PROFILES) {
      const entry = PAD_DIAGRAMS.find((candidate) => candidate.definition.id === profile.id);
      expect(entry).toBeDefined();
    }
  });

  it('falls back to the generic grid for an unknown pad', () => {
    expect(diagramFor(null).definition.id).toBe('generic');
    expect(diagramFor('some-other-pad').definition.id).toBe('generic');
  });

  it('offers every drawing, ending with the generic grid', () => {
    // The grid is a fallback, but it is also the only drawing that shows the
    // raw button indices a pad reports. It has to be choosable, or picking a
    // named drawing for an unfamiliar pad leaves no way back to the neutral
    // view - which is the view that says what the pad actually sends.
    expect(OFFERED_DIAGRAMS.map((entry) => entry.definition.id)).toEqual(
      PAD_DIAGRAMS.map((entry) => entry.definition.id)
    );
    expect(OFFERED_DIAGRAMS[OFFERED_DIAGRAMS.length - 1].definition.id).toBe('generic');
  });

  it('names a real input for every drawn control', () => {
    for (const definition of definitions) {
      for (const input of Object.keys(definition.inputs)) {
        expect({ id: definition.id, input, parsed: parseInputKey(input) !== null }).toEqual({
          id: definition.id,
          input,
          parsed: true,
        });
      }
    }
  });

  it('gives every control a distinct name', () => {
    // Two inputs may light one control (a d-pad reported as buttons on one
    // adapter and axes on another), but a control name is what the view draws,
    // so two different controls must not share one.
    for (const definition of definitions) {
      const controls = Object.entries(definition.inputs);
      const seen = new Map<string, string>();
      for (const [input, control] of controls) {
        if (!control) continue;
        const previous = seen.get(control);
        if (previous) {
          // The only acceptable repeat is a genuinely shared direction, which
          // no shipped pad has; assert none rather than allow a silent clash.
          expect({ id: definition.id, control, inputs: [previous, input] }).toEqual({
            id: definition.id,
            control,
            inputs: 'no control may be named by two unrelated inputs',
          });
        }
        seen.set(control, input);
      }
    }
  });
});

describe('control labels', () => {
  const DRAW: GamepadBindings = { 'button:2': { kind: 'game-event', event: { type: 'draw' } } };
  const xbox = diagramFor('xbox-wireless').definition;

  it('reports an unbound control as such', () => {
    expect(controlAction({}, 'button:0')).toEqual({ label: 'Unbound', bound: false });
  });

  it('names the action a control commits to', () => {
    expect(controlAction(DRAW, 'button:2')).toEqual({ label: 'Draw card(s)', bound: true });
  });

  it('describes every shipped action without falling back', () => {
    // A `Bound` fallback would mean an action the panel cannot name, which
    // makes the overlay useless for exactly the binding being looked at.
    for (const definition of GAMEPAD_PROFILES) {
      for (const action of Object.values(definition.bindings)) {
        expect(actionLabel(action)).not.toBe('Bound');
      }
    }
  });

  it('counts how many drawn controls are in use', () => {
    expect(boundControlCount(xbox.inputs, {})).toBe(0);
    // Both X and A are drawn on this pad, so both count.
    expect(boundControlCount(xbox.inputs, DRAW)).toBe(1);
    expect(
      boundControlCount(xbox.inputs, { ...DRAW, 'button:0': { kind: 'activate' } })
    ).toBe(2);
    // An input the drawing does not show cannot inflate the count.
    expect(boundControlCount(xbox.inputs, { 'button:99': { kind: 'activate' } })).toBe(0);
  });

  it('lists every input that can light one control', () => {
    // The view asks what lights a control, not what a control is called, so two
    // inputs naming one control both light it.
    const map = inputsByControl({ 'button:0': 'a', 'axis:0:+': 'a', 'button:1': 'b' });
    expect(map.a).toEqual(['button:0', 'axis:0:+']);
    expect(map.b).toEqual(['button:1']);
  });

  it('names inputs the drawing does not know about', () => {
    expect(undocumentedInputs(xbox.inputs, ['button:0', 'button:99'])).toEqual(['button:99']);
  });
});

/**
 * The drawings must agree with the shipped bindings.
 *
 * This is the regression that made the SNES d-pad look dead: the drawing used
 * buttons 4/5 while `SNES_USB_BINDINGS` drives the cursor from axes 1/2, so no
 * arrow could ever light. A drawing is artwork, but it claims to describe real
 * hardware, and that claim can be checked.
 */
describe('drawings agree with the shipped bindings', () => {
  for (const profile of GAMEPAD_PROFILES) {
    const definition = diagramFor(profile.id).definition;
    const bound = Object.keys(profile.bindings);

    it(`${profile.id}: every bound input is drawn or deliberately declared`, () => {
      const drawn = drawnInputs(definition.inputs);
      const declared = new Set((definition.undrawn ?? []).map((entry) => entry.input));
      const missing = bound.filter((input) => !drawn.has(input) && !declared.has(input));
      // A bound input that is neither drawn nor declared is a button that acts
      // but cannot be pointed at, which is how "the d-pad does not reflect the
      // pad" starts.
      expect({ profile: profile.id, missing }).toEqual({ profile: profile.id, missing: [] });
    });

    it(`${profile.id}: every drawn axis is one the pad can actually send`, () => {
      // Only meaningful where the drawing shows a stick or d-pad on axes. A
      // pad whose controls are all buttons can still report axes at rest; the
      // drawing is not claiming anything about them.
      const drawnAxes = [
        ...new Set(Object.keys(definition.inputs).filter((input) => input.startsWith('axis:'))),
      ];
      if (drawnAxes.length === 0) return;

      // An axis is accounted for if the shipped layout binds it (so it is
      // certainly real) or the drawing declares it as deliberately free.
      const boundAxes = new Set(bound.filter((input) => input.startsWith('axis:')));
      const declared = new Set((definition.unboundByDefault ?? []).map((entry) => entry.input));
      const invented = drawnAxes.filter((axis) => !boundAxes.has(axis) && !declared.has(axis));
      expect({ profile: profile.id, invented }).toEqual({ profile: profile.id, invented: [] });
    });
  }

  it('labels the SNES face buttons the way the pad reports them', () => {
    // Checked against a real pad: button 0 is X, 1 is A, 2 is B and 3 is Y.
    // Getting this wrong made every light land on the neighbouring button.
    const snes = diagramFor('snes-usb').definition;
    expect(snes.inputs['button:0']).toBe('x');
    expect(snes.inputs['button:1']).toBe('a');
    expect(snes.inputs['button:2']).toBe('b');
    expect(snes.inputs['button:3']).toBe('y');
  });

  it('draws the SNES d-pad on the axes its bindings use', () => {
    // Named explicitly rather than derived, so the intent survives a refactor:
    // this adapter's d-pad is axes, not buttons.
    const snes = diagramFor('snes-usb').definition;
    const arrows = Object.keys(snes.inputs).filter((input) => input.startsWith('axis:'));
    expect(arrows.sort()).toEqual(['axis:0:+', 'axis:0:-', 'axis:1:+', 'axis:1:-'].sort());
  });

  it('draws only the keys the six-button Genesis pad has', () => {
    // Six face buttons and Start, plus the d-pad. The shipped layout uses
    // C (button 5) to deselect and Start (button 9) to deal, so both are drawn;
    // a Mode key is not on this pad and must not be invented.
    const genesis = diagramFor('genesis-usb').definition;
    const controls = Object.values(genesis.inputs);
    expect(new Set(controls).size).toBe(11);
    expect(controls).toEqual(
      expect.arrayContaining(['x', 'y', 'z', 'a', 'b', 'c', 'start'])
    );
    expect(controls).not.toContain('mode');
  });

  it('draws all ten buttons of the arcade stick', () => {
    const arcade = diagramFor('arcade-stick').definition;
    const buttons = Object.keys(arcade.inputs).filter((input) => input.startsWith('button:'));
    expect(buttons).toHaveLength(10);
  });

  it('draws the Xbox stick clicks, which the shipped layout leaves free', () => {
    const drawn = drawnInputs(diagramFor('xbox-wireless').definition.inputs);
    expect(drawn.has('button:10')).toBe(true);
    expect(drawn.has('button:11')).toBe(true);
  });
});
