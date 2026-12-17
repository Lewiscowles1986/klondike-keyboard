import type { GamepadInputKey } from './bindings';

/**
 * What a pad's buttons turned out to be, as taught by the player.
 *
 * Every adapter invents its own numbering. The Pi-Hut adapter reports a SNES
 * d-pad as buttons 4 and 5 on some machines and as four directions on others;
 * an Xbox pad puts its stick clicks on 10 and 11, but a clone may not. No
 * shipped drawing can be right for all of them, and a drawing that is wrong is
 * worse than none: a button that is pressed and does not light up looks broken.
 *
 * So the drawing is a hypothesis, and this is the correction. A player clicks
 * the control on the drawing, presses the button on the pad, and from then on
 * that drawn control is driven by the input they pressed. The lesson is stored
 * per pad and per drawing, because one physical pad can be described by more
 * than one drawing.
 *
 * This is deliberately *only* about which input lights which control. It does
 * not change what a controller button does - that is the mapping table, and
 * conflating the two would make "the light is wrong" and "the button acts
 * wrongly" impossible to tell apart.
 */

/**
 * A control's learned inputs, keyed by the control's stable id.
 *
 * A control can have more than one input: a d-pad that reports up as a button
 * and also as a stick axis should light for either.
 */
export type LearnedLayout = Readonly<Record<string, GamepadInputKey[]>>;

/** Learned layouts for one pad, keyed by drawing id. */
export type LearnedLayouts = Readonly<Record<string, LearnedLayout>>;

export const LEARNED_LAYOUTS_STORAGE_PREFIX = 'klondike-keyboard:pad-layout:';

/** The storage key for one pad, keyed by its normalised id. */
export function learnedLayoutKey(normalisedPadId: string): string {
  return `${LEARNED_LAYOUTS_STORAGE_PREFIX}${normalisedPadId}`;
}

/**
 * A control's stable id.
 *
 * The drawn label is what the player points at ("the left arrow on the
 * d-pad"), and it is stable as long as the drawing is. The shipped input is
 * included as a fallback for unlabelled controls - the Guide button, say -
 * so two unlabelled controls cannot collide.
 */
export function controlId(control: { label: string; input: GamepadInputKey; direction?: string }): string {
  if (control.direction) return `${control.direction}:${control.label || control.input}`;
  return control.label ? `label:${control.label}` : `input:${control.input}`;
}

/**
 * A copy of `record` without `key`.
 *
 * Written out rather than using rest destructuring because the discarded
 * binding is unused by construction, and a linter that forbids unused variables
 * would object to naming it - even with an underscore, here.
 */
function omit<T extends Record<string, unknown>>(record: T, key: string): T {
  const next: Record<string, unknown> = {};
  for (const [entryKey, value] of Object.entries(record)) {
    if (entryKey !== key) next[entryKey] = value;
  }
  return next as T;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isInputKey(value: unknown): value is GamepadInputKey {
  return typeof value === 'string' && /^(button:\d+|axis:\d+:[+-])$/.test(value);
}

/**
 * Reads stored lessons defensively: a hand-edited or stale value is dropped
 * rather than trusted, so it cannot crash the tester or point at nothing.
 */
export function parseLearnedLayouts(raw: string | null | undefined): LearnedLayouts {
  if (!raw) return {};

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return {};
  }
  if (!isRecord(parsed)) return {};

  const layouts: Record<string, LearnedLayout> = {};
  for (const [drawingId, entry] of Object.entries(parsed)) {
    if (!isRecord(entry)) continue;

    const controls: Record<string, GamepadInputKey[]> = {};
    for (const [id, inputs] of Object.entries(entry)) {
      if (!Array.isArray(inputs)) continue;
      const keys = inputs.filter(isInputKey);
      if (keys.length > 0) controls[id] = keys;
    }
    if (Object.keys(controls).length > 0) layouts[drawingId] = controls;
  }
  return layouts;
}

export function loadLearnedLayouts(
  storage: Storage | null | undefined,
  normalisedPadId: string | null | undefined
): LearnedLayouts {
  if (!storage || !normalisedPadId) return {};
  try {
    return parseLearnedLayouts(storage.getItem(learnedLayoutKey(normalisedPadId)));
  } catch {
    return {};
  }
}

export function saveLearnedLayouts(
  storage: Storage | null | undefined,
  normalisedPadId: string | null | undefined,
  layouts: LearnedLayouts
): void {
  if (!storage || !normalisedPadId) return;
  try {
    storage.setItem(learnedLayoutKey(normalisedPadId), JSON.stringify(layouts));
  } catch {
    // Best effort: the lesson still applies for this session.
  }
}

/**
 * Points one control at the input that was pressed.
 *
 * Replaces rather than appends by default, because the player is correcting a
 * wrong guess: keeping the old input would leave the wrong control lit forever.
 * `add` is for the genuinely extra case, such as a d-pad that reports the same
 * direction on two inputs.
 */
export function learnControl(
  layouts: LearnedLayouts,
  drawingId: string,
  id: string,
  input: GamepadInputKey,
  options: { add?: boolean } = {}
): LearnedLayouts {
  const drawing = layouts[drawingId] ?? {};
  const previous = drawing[id] ?? [];
  const inputs = options.add ? [...new Set([...previous, input])] : [input];

  return { ...layouts, [drawingId]: { ...drawing, [id]: inputs } };
}

/** Forgets a control's lesson, returning it to the drawing's own guess. */
export function forgetControl(
  layouts: LearnedLayouts,
  drawingId: string,
  id: string
): LearnedLayouts {
  const drawing = layouts[drawingId];
  if (!drawing || !(id in drawing)) return layouts;

  const rest = omit(drawing, id);
  if (Object.keys(rest).length === 0) return omit(layouts, drawingId);
  return { ...layouts, [drawingId]: rest };
}

/**
 * The inputs a control actually answers to.
 *
 * A learned control replaces the drawing's guess entirely; one that has never
 * been taught keeps its drawn input.
 */
export function inputsForControl(
  layout: LearnedLayout | undefined,
  id: string,
  drawnInput: GamepadInputKey
): GamepadInputKey[] {
  return layout?.[id] ?? [drawnInput];
}

/** Forgets every correction for one drawing, returning it to its shipped guess. */
export function clearLearned(layouts: LearnedLayouts, drawingId: string): LearnedLayouts {
  if (!layouts[drawingId]) return layouts;
  return omit(layouts, drawingId);
}

/** Every input any control has been taught, so they are no longer "unknown". */
export function learnedInputs(layout: LearnedLayout | undefined): GamepadInputKey[] {
  return layout ? Object.values(layout).flat() : [];
}

/** How many controls on a drawing have been corrected, for the panel's summary. */
export function learnedControlCount(layout: LearnedLayout | undefined): number {
  return layout ? Object.keys(layout).length : 0;
}
