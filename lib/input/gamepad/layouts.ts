import {
  GAMEPAD_ACTIONS,
  sameAction,
  type GamepadAction,
  type GamepadBindings,
  type GamepadInputKey,
} from './bindings';

/** What a pad is, minus its artwork, which lives in `components/pads` (D23). */

/** The name a pad's view gives one of its drawn controls, e.g. `a` or `dpad-up`. */
export type PadControlId = string;

/** The contract between bindings and a drawing: raw input in, control name out (D23). */
export type PadInputMap<Control extends PadControlId = PadControlId> = Readonly<
  Partial<Record<GamepadInputKey, Control>>
>;

export type PadDefinition<Control extends PadControlId = PadControlId> = {
  /** Matches a `GamepadProfile` id, or `generic`. */
  id: string;
  title: string;
  /** Shorter name for the picker strip; the full title is still announced. */
  shortTitle?: string;
  /** Raw input -> the control on the drawing it lights. */
  inputs: PadInputMap<Control>;
  /** Anything the drawing cannot say by itself. */
  notes: readonly string[];
  /** Bound inputs the pad has no control for, declared so a test can tell a gap from an oversight. */
  undrawn?: readonly { input: GamepadInputKey; reason: string }[];
  /** Drawn controls the shipped layout leaves free, so "unbound on purpose" is distinct from "not a real input". */
  unboundByDefault?: readonly { input: GamepadInputKey; reason: string }[];
};

/** Inverts an input map, since a control is drawn once but may answer to several inputs. */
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

/** What one control currently does, in words. */
export function controlAction(
  bindings: GamepadBindings,
  input: GamepadInputKey
): { label: string; bound: boolean } {
  const action = bindings[input];
  if (!action) return { label: 'Unbound', bound: false };
  return { label: actionLabel(action), bound: true };
}

/** How many drawn controls are bound, counted by control so two inputs on one control count once. */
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

/** Reported inputs the drawing does not show, so a wrong guess still leaves every button bindable. */
export function undocumentedInputs(
  inputs: PadInputMap,
  seen: readonly GamepadInputKey[]
): GamepadInputKey[] {
  const drawn = drawnInputs(inputs);
  return seen.filter((input) => !drawn.has(input));
}
