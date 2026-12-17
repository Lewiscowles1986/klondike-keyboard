import {
  GAMEPAD_ACTIONS,
  sameAction,
  type GamepadAction,
  type GamepadBindings,
  type GamepadInputKey,
} from './bindings';

/**
 * What the controller screen knows about a pad, and the pure helpers the
 * screen uses to describe it.
 *
 * The artwork is deliberately *not* here. Each pad has its own JSX view in
 * `components/pads`, because a drawing is layout, not data: an arcade stick and
 * a SNES pad do not share a shape, and generating both from one array of
 * coordinates is how controls end up in the wrong place. What lives here is the
 * part that is data - the name of the pad, the notes printed under it, and the
 * map from raw inputs to the drawn controls.
 */

/** The name a pad's view gives one of its drawn controls, e.g. `a` or `dpad-up`. */
export type PadControlId = string;

/**
 * Which drawn control each raw input lights.
 *
 * This is the whole contract between `bindings.ts` and a pad's view: the keys
 * are the bindings (`button:0`, `axis:1:-`), the values are control names. A
 * view renders each control once, and the shared frame looks the input up here,
 * so changing which button does what never means editing artwork.
 */
export type PadInputMap<Control extends PadControlId = PadControlId> = Readonly<
  Partial<Record<GamepadInputKey, Control>>
>;

export type PadDefinition<Control extends PadControlId = PadControlId> = {
  /** Matches a `GamepadProfile` id, or `generic`. */
  id: string;
  title: string;
  /**
   * Shorter name for the picker strip, when the title is too long for a tab.
   * The full title is still what the drawing announces.
   */
  shortTitle?: string;
  /** Raw input -> the control on the drawing it lights. */
  inputs: PadInputMap<Control>;
  /** Anything the drawing cannot say by itself. */
  notes: readonly string[];
  /**
   * Bound inputs this drawing deliberately does not show, with the reason.
   *
   * The one case so far is a binding for a button the physical pad does not
   * have. Drawing it anyway would send the player looking for a key that is not
   * there, so it is declared instead - and a test fails if a bound input is
   * neither drawn nor declared.
   */
  undrawn?: readonly { input: GamepadInputKey; reason: string }[];
  /**
   * Inputs the drawing shows that the shipped layout deliberately leaves free.
   *
   * The Xbox sticks and d-pad are real controls the browser reports, but the
   * shipped layout steps with the shoulder buttons instead of binding them.
   * They are still drawn, because the player may want to bind them - declaring
   * it keeps "not bound on purpose" distinct from "drawn but not a real input".
   */
  unboundByDefault?: readonly { input: GamepadInputKey; reason: string }[];
};

/**
 * Inverts an input map: each control with every input that can light it.
 *
 * A control is drawn once but may answer to several inputs - a d-pad reported
 * as a button on one machine and as an axis on another is still one arrow on
 * the drawing - so the view asks what lights this control, not the reverse.
 */
export function inputsByControl<Control extends PadControlId>(
  inputs: PadInputMap<Control>
): Readonly<Record<Control, readonly GamepadInputKey[]>> {
  const byControl: Record<string, GamepadInputKey[]> = {};
  for (const [input, control] of Object.entries(inputs) as [GamepadInputKey, Control | undefined][]) {
    if (!control) continue;
    (byControl[control] ??= []).push(input);
  }
  return byControl as unknown as Readonly<Record<Control, readonly GamepadInputKey[]>>;
}

/** The human name of an action, for showing what a button does. */
export function actionLabel(action: GamepadAction): string {
  const definition = GAMEPAD_ACTIONS.find((candidate) => sameAction(candidate.action, action));
  return definition?.label ?? 'Bound';
}

/**
 * What one control currently does, in words.
 *
 * The overlay exists so a player can see this for every button at once, rather
 * than finding the row for `button:6` in a table.
 */
export function controlAction(
  bindings: GamepadBindings,
  input: GamepadInputKey
): { label: string; bound: boolean } {
  const action = bindings[input];
  if (!action) return { label: 'Unbound', bound: false };
  return { label: actionLabel(action), bound: true };
}

/**
 * How many drawn controls are bound, so the overlay can say how much of the
 * controller is in use without the player decoding every light.
 *
 * Counted by control rather than by input: two inputs can light one control,
 * and that control is one lit thing however many bindings point at it.
 */
export function boundControlCount(inputs: PadInputMap, bindings: GamepadBindings): number {
  const controls = new Set<PadControlId>();
  for (const [input, control] of Object.entries(inputs) as [GamepadInputKey, PadControlId | undefined][]) {
    if (control && bindings[input] !== undefined) controls.add(control);
  }
  return controls.size;
}

/** Every input a pad's drawing knows about. */
export function drawnInputs(inputs: PadInputMap): Set<GamepadInputKey> {
  return new Set(Object.keys(inputs));
}

/**
 * Inputs the pad has reported that the drawing does not show.
 *
 * This is what keeps a wrong guess harmless: an adapter that numbers its
 * buttons unexpectedly will still have every working button listed, so the
 * player can bind it even though the artwork has no place to put it.
 */
export function undocumentedInputs(
  inputs: PadInputMap,
  seen: readonly GamepadInputKey[]
): GamepadInputKey[] {
  const drawn = drawnInputs(inputs);
  return seen.filter((input) => !drawn.has(input));
}
