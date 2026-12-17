import type { GamepadInputKey } from './bindings';

/** Which input lights which drawn control, as taught by the player (D24); it never changes what a button does. */

/** A control's learned inputs, keyed by its stable id; a control may answer to several. */
export type LearnedLayout = Readonly<Record<string, GamepadInputKey[]>>;

/** Learned layouts for one pad, keyed by drawing id. */
export type LearnedLayouts = Readonly<Record<string, LearnedLayout>>;

export const LEARNED_LAYOUTS_STORAGE_PREFIX = 'klondike-keyboard:pad-layout:';

/** The storage key for one pad, keyed by its normalised id. */
export function learnedLayoutKey(normalisedPadId: string): string {
  return `${LEARNED_LAYOUTS_STORAGE_PREFIX}${normalisedPadId}`;
}

/** A control's stable id, from its label or, for unlabelled controls, its drawn input. */
export function controlId(control: { label: string; input: GamepadInputKey; direction?: string }): string {
  if (control.direction) return `${control.direction}:${control.label || control.input}`;
  return control.label ? `label:${control.label}` : `input:${control.input}`;
}

/** A copy of `record` without `key`; written out because naming a thrown-away rest variable trips the linter. */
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

/** Reads stored lessons defensively, dropping anything unrecognised. */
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

/** Points a control at the pressed input, replacing the guess unless `add` is set (D24). */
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

/** The inputs a control answers to: a lesson replaces the drawing's guess entirely. */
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
