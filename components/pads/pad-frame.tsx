'use client';

import { createContext, useContext, useId, useMemo, type ReactNode } from 'react';
import { describeInput, type GamepadBindings, type GamepadInputKey } from '@/lib/input/gamepad/bindings';
import {
  controlAction,
  inputsByControl,
  undocumentedInputs,
  type PadControlId,
  type PadDefinition,
} from '@/lib/input/gamepad/layouts';
import {
  controlId,
  learnedControlCount,
  learnedInputs,
  type LearnedLayout,
} from '@/lib/input/gamepad/learned-layouts';
import { cn } from '@/lib/utils';

/**
 * The frame every pad drawing shares.
 *
 * A pad view is plain JSX positioned in the 240x140 space this frame defines,
 * so an Xbox pad and an arcade stick are two drawings rather than two rows of
 * one coordinate table. What they share is the behaviour: which input lights a
 * control, whether it is bound, and what happens when it is clicked to be
 * taught.
 *
 * The only link between a view and `bindings.ts` is the pad definition's
 * `inputs` map. Its keys are the binding keys (`button:0`, `axis:1:-`) and its
 * values are the control names the view draws, so remapping a button never
 * means editing artwork.
 */
export type PadViewProps = {
  bindings: GamepadBindings;
  /** Inputs currently held, as reported by the pad. */
  held: readonly GamepadInputKey[];
  /** Every input the pad has reported, so unseen ones can still be shown. */
  seenInputs?: readonly GamepadInputKey[];
  /** The last input seen, so a quick press still shows after it is released. */
  lastInput: GamepadInputKey | null;
  /** Corrections the player has taught this pad, keyed by control name. */
  learned?: LearnedLayout;
  /** The control waiting to be taught, if any. */
  learningControl?: string | null;
  /** Called when a drawn control is chosen for teaching. */
  onControlClick?: (control: PadControlId) => void;
  /** Draws the action next to each control instead of only on hover. */
  showLabels?: boolean;
  className?: string;
};

type PadContextValue = {
  inputs: Readonly<Record<string, readonly GamepadInputKey[]>>;
  bindings: GamepadBindings;
  held: ReadonlySet<GamepadInputKey>;
  lastInput: GamepadInputKey | null;
  learned?: LearnedLayout;
  learningControl: string | null;
  onControlClick?: (control: PadControlId) => void;
  showLabels: boolean;
};

const PadContext = createContext<PadContextValue | null>(null);

export function PadFrame<Control extends PadControlId>({
  definition,
  bindings,
  held,
  seenInputs = [],
  lastInput,
  learned,
  learningControl = null,
  onControlClick,
  showLabels = false,
  className,
  children,
}: PadViewProps & { definition: PadDefinition<Control>; children: ReactNode }) {
  const titleId = useId();

  const context = useMemo<PadContextValue>(
    () => ({
      inputs: inputsByControl(definition.inputs),
      bindings,
      held: new Set(held),
      lastInput,
      learned,
      learningControl,
      onControlClick,
      showLabels,
    }),
    [definition.inputs, bindings, held, lastInput, learned, learningControl, onControlClick, showLabels]
  );

  // A control that has been taught counts as drawn: the pad reports that input,
  // but the drawing now has somewhere to show it.
  const taughtInputs = learnedInputs(learned);
  const undocumented = undocumentedInputs(definition.inputs, seenInputs).filter(
    (input) => !taughtInputs.includes(input)
  );
  const learnedCount = learnedControlCount(learned);

  return (
    <div className={cn('w-full', className)}>
      <svg
        viewBox="0 0 240 140"
        role="group"
        aria-labelledby={titleId}
        className="w-full max-w-xl drop-shadow-[0_18px_40px_rgba(0,0,0,0.55)]"
        data-testid="pad-overlay"
        data-diagram={definition.id}
      >
        <title id={titleId}>{definition.title}</title>

        <defs>
          {/* The dark plastic of the pad, lit from above like the artwork. */}
          <linearGradient id="pad-body" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="hsl(200 18% 34%)" />
            <stop offset="55%" stopColor="hsl(205 22% 19%)" />
            <stop offset="100%" stopColor="hsl(210 30% 10%)" />
          </linearGradient>
          <linearGradient id="pad-gloss" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="hsl(190 60% 70% / 0.22)" />
            <stop offset="100%" stopColor="hsl(190 60% 70% / 0)" />
          </linearGradient>
        </defs>

        <PadContext.Provider value={context}>{children}</PadContext.Provider>
      </svg>

      {learnedCount > 0 && (
        <p className="mt-1 text-xs text-muted-foreground" data-testid="pad-learned">
          {learnedCount} control{learnedCount === 1 ? '' : 's'} on this drawing now follows
          the button you pressed.
        </p>
      )}

      {undocumented.length > 0 && (
        <div
          className="mt-2 rounded-md border border-neon-gold/30 bg-neon-gold/10 p-2"
          data-testid="pad-undocumented"
        >
          <p className="text-xs text-neon-gold">
            This pad also reports controls the drawing does not know about. They work, and
            can be bound below:
          </p>
          <ul className="mt-1 flex flex-wrap gap-1">
            {undocumented.map((input) => (
              <li
                key={input}
                className={cn(
                  'rounded border px-1.5 py-0.5 font-mono text-[0.68rem]',
                  held.includes(input)
                    ? 'border-neon-cyan bg-neon-cyan/20 text-neon-cyan'
                    : 'border-neon-cyan/30 text-muted-foreground'
                )}
                data-testid={`pad-undocumented-${input}`}
              >
                {describeInput(input)}
              </li>
            ))}
          </ul>
        </div>
      )}

      {(definition.undrawn?.length ?? 0) > 0 && (
        <div className="mt-2 rounded-md border border-border bg-felt-dark/50 p-2" data-testid="pad-undrawn">
          <p className="text-xs text-muted-foreground">
            The shipped layout also binds things this pad does not have, so they do nothing
            here:
          </p>
          <ul className="mt-1 space-y-0.5 text-xs text-muted-foreground">
            {definition.undrawn?.map((entry) => (
              <li key={entry.input} data-testid={`pad-undrawn-${entry.input}`}>
                <span className="font-mono text-neon-cyan/70">{describeInput(entry.input)}</span>{' '}
                - {entry.reason}
              </li>
            ))}
          </ul>
        </div>
      )}

      {definition.notes.length > 0 && (
        <ul className="mt-2 space-y-1 text-xs text-muted-foreground">
          {definition.notes.map((note) => (
            <li key={note}>{note}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** The dark, slightly glossy plastic a pad is drawn on. */
export function PadBody({
  path,
  rect,
}: {
  path?: string;
  rect?: { x: number; y: number; w: number; h: number; rx: number };
}) {
  if (path) {
    return <path d={path} fill="url(#pad-body)" stroke="hsl(184 92% 62% / 0.35)" strokeWidth="1.2" />;
  }
  if (!rect) return null;

  return (
    <>
      <rect
        x={rect.x}
        y={rect.y}
        width={rect.w}
        height={rect.h}
        rx={rect.rx}
        fill="url(#pad-body)"
        stroke="hsl(184 92% 62% / 0.35)"
        strokeWidth="1.2"
      />
      <rect
        x={rect.x + 6}
        y={rect.y + 5}
        width={rect.w - 12}
        height={(rect.h - 10) * 0.55}
        rx={rect.rx}
        fill="url(#pad-gloss)"
      />
    </>
  );
}

/** A ball-top stick, drawn under the controls it belongs to. */
export function PadStick({ x, y, height, ball }: { x: number; y: number; height: number; ball: number }) {
  return (
    <g aria-hidden="true">
      <rect
        x={x - 2.5}
        y={y}
        width="5"
        height={height}
        rx="2.5"
        fill="hsl(210 30% 8%)"
        stroke="hsl(200 20% 45% / 0.6)"
        strokeWidth="0.8"
      />
      <circle cx={x} cy={y} r={ball} fill="hsl(352 72% 42%)" stroke="hsl(352 90% 72% / 0.7)" strokeWidth="1.2" />
      <circle
        cx={x - ball * 0.3}
        cy={y - ball * 0.35}
        r={ball * 0.35}
        fill="hsl(0 0% 100% / 0.35)"
      />
    </g>
  );
}

export type PadButtonProps = {
  /** The control name this button is drawn as; must exist in the pad's `inputs`. */
  id: PadControlId;
  /** Centre of the control in the 240x140 space. */
  x: number;
  y: number;
  /** Radius of a round control, or half the smallest side of a wider one. */
  r?: number;
  /** The label printed on the pad, or empty for an unlabelled system button. */
  label?: string;
  /** Width multiplier, for shoulder buttons and triggers that are bars. */
  wide?: number;
  /** Height multiplier, for a vertical bar. */
  tall?: number;
  /** Renders smaller and dimmer: a stick click or a system button. */
  quiet?: boolean;
  /** Draws the control as an arrow key rather than a round button. */
  direction?: 'up' | 'down' | 'left' | 'right';
  /**
   * With `direction`, draws only the arrow, without the key around it.
   *
   * A stick's four directions are inside a round well, where a row of keys
   * would sit on top of the nub they belong to; an arrow alone reads as the
   * stick leaning that way, which is what the light means.
   */
  bare?: boolean;
  /** Overrides the shape: `circle` for sticks, `key` for direction keys. */
  shape?: 'button' | 'circle' | 'key';
};

/**
 * One drawn control.
 *
 * It looks itself up in the pad's input map, so a view never has to know which
 * binding lights it: `<PadButton id="a" ... />` is bound to whatever the pad
 * definition says `a` is. Press handling, the taught-input override, the label
 * and the click-to-teach behaviour all live here once.
 */
export function PadButton({
  id,
  x,
  y,
  r = 9,
  label = '',
  wide = 1,
  tall = 1,
  quiet = false,
  direction,
  bare = false,
  shape = 'button',
}: PadButtonProps) {
  const context = usePadContext();

  const drawn = context.inputs[id] ?? [];
  // A taught control answers to the input the player pressed; until then it
  // answers to whatever the drawing claims. Lessons recorded before controls
  // had names were keyed by label or direction, so those are still honoured.
  const previousKey = controlId({ label, input: drawn[0] ?? '', direction });
  const inputs =
    context.learned?.[id] ?? (previousKey === id ? undefined : context.learned?.[previousKey]) ?? drawn;
  const pressed = inputs.some((input) => context.held.has(input));
  const isLast = context.lastInput !== null && inputs.includes(context.lastInput);
  const action = boundAction(context.bindings, inputs);
  const learning = context.learningControl === id;
  const teachable = context.onControlClick !== undefined;
  const showLabel = context.showLabels && action.bound;

  const lit = pressed || isLast;
  const opacity = quiet ? 0.75 : 1;

  const fill = pressed
    ? 'hsl(184 92% 62%)'
    : action.bound
      ? 'hsl(205 25% 26%)'
      : 'hsl(205 20% 16%)';
  const stroke = learning
    ? 'hsl(44 96% 62%)'
    : lit
      ? 'hsl(44 96% 62%)'
      : action.bound
        ? 'hsl(184 92% 62% / 0.7)'
        : 'hsl(200 20% 40% / 0.7)';
  const textFill = pressed ? 'hsl(200 80% 8%)' : 'hsl(184 60% 86%)';

  // The name is the label printed on the pad, or the raw input for a control
  // that has none. Selecting a control to teach it is announced separately.
  const name = label || (inputs[0] ? describeInput(inputs[0]) : id);
  const ariaLabel = `${name}: ${action.label}`;

  return (
    <g
      data-control={id}
      data-input={inputs[0]}
      data-inputs={inputs.join(' ')}
      data-pressed={pressed ? 'true' : undefined}
      data-bound={action.bound ? 'true' : undefined}
      data-learning={learning ? 'true' : undefined}
      aria-label={ariaLabel}
      role={teachable ? 'button' : 'img'}
      tabIndex={teachable ? 0 : undefined}
      onClick={teachable ? () => context.onControlClick?.(id) : undefined}
      onKeyDown={
        teachable
          ? (event) => {
              // Enter and Space are how a control is chosen without a pointer;
              // the SVG group is not a real button, so it has to be spelled out.
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                context.onControlClick?.(id);
              }
            }
          : undefined
      }
      className={teachable ? 'pad-control cursor-pointer' : undefined}
    >
      {direction ? (
        // A direction is drawn as a key with an arrow in it, rotated so one
        // path serves all four. The arrow is the label, so no text is drawn.
        // A bare direction is the arrow alone, for a stick well.
        <g transform={`translate(${x} ${y}) rotate(${rotationFor(direction)})`}>
          {!bare && (
            <rect
              x={-r}
              y={-r * 0.82}
              width={r * 2}
              height={r * 1.64}
              rx={r * 0.45}
              fill={fill}
              stroke={stroke}
              strokeWidth={learning ? 2 : 1.2}
            />
          )}
          <path
            d={`M 0 ${-r * 0.5} L ${r * 0.55} ${r * 0.12} L ${r * 0.22} ${r * 0.12} L ${r * 0.22} ${r * 0.5} L ${-r * 0.22} ${r * 0.5} L ${-r * 0.22} ${r * 0.12} L ${-r * 0.55} ${r * 0.12} Z`}
            fill={
              bare
                ? pressed
                  ? 'hsl(184 92% 62%)'
                  : lit
                    ? 'hsl(44 96% 62%)'
                    : 'hsl(184 75% 72%)'
                : pressed
                  ? 'hsl(200 80% 8%)'
                  : 'hsl(184 75% 72%)'
            }
            stroke={bare && learning ? 'hsl(44 96% 62%)' : undefined}
            strokeWidth={bare && learning ? 1 : undefined}
            opacity={bare && !lit ? 0.45 : 0.92}
          />
        </g>
      ) : shape === 'circle' ? (
        <circle
          cx={x}
          cy={y}
          r={r}
          fill={fill}
          stroke={stroke}
          strokeWidth={learning ? 2.2 : quiet ? 1 : 1.4}
          opacity={opacity}
        />
      ) : (
        <rect
          x={x - r * wide}
          y={y - r * 0.78}
          width={r * wide * 2}
          height={r * 1.56 * tall}
          rx={r * 0.7}
          fill={fill}
          stroke={stroke}
          strokeWidth={learning ? 2.2 : quiet ? 1 : 1.4}
          opacity={opacity}
        />
      )}

      {!direction && label && (
        <text
          x={x}
          y={y + r * 0.34}
          textAnchor="middle"
          fontSize={Math.min(9, r * 1.05)}
          fontFamily="Arial, Helvetica, sans-serif"
          fontWeight="700"
          fill={textFill}
          pointerEvents="none"
        >
          {label}
        </text>
      )}

      {showLabel && (
        <text
          x={x}
          y={y + r + 7}
          textAnchor="middle"
          fontSize="4.6"
          fontFamily="Arial, Helvetica, sans-serif"
          fill="hsl(165 18% 78%)"
          pointerEvents="none"
        >
          {action.label}
        </text>
      )}
    </g>
  );
}

/**
 * Four direction keys around a centre.
 *
 * Each direction is its own control with its own binding, so the overlay can
 * light the exact direction that was pushed rather than the whole cluster.
 */
export function PadDpad({
  controls,
  x,
  y,
  gap,
  size,
  bare = false,
}: {
  controls: Partial<Record<'up' | 'down' | 'left' | 'right', PadControlId>>;
  x: number;
  y: number;
  gap: number;
  size: number;
  /** Draws the arrows without their keys, for a stick well. */
  bare?: boolean;
}) {
  const at = (direction: 'up' | 'down' | 'left' | 'right', dx: number, dy: number) => {
    const id = controls[direction];
    if (!id) return null;
    return {
      id,
      x: x + dx,
      y: y + dy,
      direction,
    };
  };

  const keys = [
    at('up', 0, -gap),
    at('right', gap, 0),
    at('down', 0, gap),
    at('left', -gap, 0),
  ].filter((key): key is NonNullable<typeof key> => key !== null);

  return (
    <>
      {keys.map((key) => (
        <PadButton
          key={key.id}
          id={key.id}
          x={key.x}
          y={key.y}
          r={size}
          direction={key.direction}
          bare={bare}
        />
      ))}
    </>
  );
}

function usePadContext(): PadContextValue {
  const context = useContext(PadContext);
  if (!context) {
    throw new Error('PadButton must be rendered inside PadFrame');
  }
  return context;
}

/**
 * What a control does, from the first input that is bound.
 *
 * A taught control may answer to more than one input; naming the first bound
 * one is enough for the light, and it means the label follows the button the
 * player actually presses.
 */
function boundAction(
  bindings: GamepadBindings,
  inputs: readonly GamepadInputKey[]
): { label: string; bound: boolean } {
  for (const input of inputs) {
    if (bindings[input]) return controlAction(bindings, input);
  }
  return { label: 'Unbound', bound: false };
}

function rotationFor(direction: NonNullable<PadButtonProps['direction']>): number {
  switch (direction) {
    case 'up':
      return 0;
    case 'right':
      return 90;
    case 'down':
      return 180;
    case 'left':
      return 270;
  }
}

/** A one-line summary of the drawing, e.g. "6 of 22 known inputs are bound". */
export function padCoverage(definition: PadDefinition, bindings: GamepadBindings): string {
  const inputs = Object.keys(definition.inputs);
  const bound = inputs.filter((input) => bindings[input] !== undefined).length;
  return `${bound} of ${inputs.length} known inputs are bound`;
}
