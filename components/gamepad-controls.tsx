'use client';

import { useEffect, useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { PadOverlay, padCoverage } from '@/components/pad-overlay';
import { Panel } from '@/components/panel';
import {
  describeInput,
  GAMEPAD_ACTIONS,
  inputsForAction,
  isRepeatable,
  serialiseGamepadBindings,
  type GamepadAction,
  type GamepadInputKey,
} from '@/lib/input/gamepad/bindings';
import { diagramFor, OFFERED_DIAGRAMS } from '@/components/pads';
import type { PadDefinition } from '@/lib/input/gamepad/layouts';
import {
  clearLearned,
  learnControl,
  learnedControlCount,
  loadLearnedLayouts,
  saveLearnedLayouts,
} from '@/lib/input/gamepad/learned-layouts';
import type { GamepadInputState } from '@/lib/input/gamepad/use-gamepad-input';
import { cn } from '@/lib/utils';

/**
 * The three cursor verbs are the puzzle a player has to solve, so the panel
 * says what each one does to the cursor rather than leaving them as opaque
 * labels.
 */
function describeSectionTarget(action: GamepadAction): string {
  if (action.kind === 'step-focus') return 'waste → 7 columns → 4 piles, one at a time';
  if (action.kind === 'switch-section') return 'waste → tableau → foundation, one section';
  if (action.kind === 'activate') return 'the focused pile';
  return '';
}

function bindingLabel(action: GamepadAction): string {
  if (action.kind === 'game-event') {
    // The event type is enough to tell actions apart; the payload-bearing
    // ones are all reachable from a pointer or a digit key instead.
    return action.event.type;
  }
  if (action.kind === 'activate') return 'activate';
  return `${action.kind} ${action.delta > 0 ? '→' : '←'}`;
}

/**
 * What a drawing is called in the picker strip.
 *
 * A definition may name itself for the strip; otherwise the full name loses its
 * trailing "controller", which the tab is not wide enough for.
 */
function pickerName(definition: PadDefinition): string {
  return definition.shortTitle ?? definition.title.replace(/\s*controller$/i, '');
}

/**
 * Controller status, a pad you can press, and remapping.
 *
 * The overlay and the table are two views of the same bindings. Press a button
 * and the drawing lights up with the action it commits, which is the fastest
 * way to answer "what does this do?" - and the table below is how it is
 * changed. Nothing is bound until the player assigns it, because the "right"
 * button layout depends on the pad and on the person holding it.
 */
export function GamepadControls({ gamepad }: { gamepad: GamepadInputState }) {
  const { supported, pads, activePad, lastInput, listeningFor, held } = gamepad;

  const [mappingText, setMappingText] = useState('');
  const [importOpen, setImportOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  /**
   * Which drawing is showing. Chosen by the player, defaulting to the pad the
   * browser recognised. Kept local rather than derived on every render so the
   * drawing cannot change under the player because a second pad blinked.
   */
  const [diagramChoice, setDiagramChoice] = useState<string | null>(null);

  /**
   * Corrections the player has taught, per pad.
   *
   * Read from storage rather than mirrored, for the same reason the bindings
   * are: a pad can appear at any time, and every read happens where it is used.
   * The revision is what makes a change re-read.
   */
  const [learnedRevision, setLearnedRevision] = useState(0);
  const [learningControl, setLearningControl] = useState<string | null>(null);
  /**
   * Inputs already held when the player chose a control.
   *
   * Without this, a button resting under a thumb - or a stick leaned on by
   * accident - would be taught the instant the control was clicked, which is
   * exactly the wrong answer arriving before the question was understood.
   */
  const [heldWhenLearningStarted, setHeldWhenLearningStarted] = useState<string[]>([]);

  const storage = (() => {
    try {
      return typeof window === 'undefined' ? null : window.localStorage;
    } catch {
      return null;
    }
  })();

  const learnedLayouts = useMemo(() => {
    // The revision is read so that a correction re-reads storage; the value
    // itself is not part of the answer.
    void learnedRevision;
    return loadLearnedLayouts(storage, gamepad.padKey);
  }, [storage, gamepad.padKey, learnedRevision]);

  const recognisedId = gamepad.profileInUse?.id ?? gamepad.activeProfileId ?? null;

  const diagram = useMemo(
    () => diagramFor(diagramChoice ?? recognisedId),
    [diagramChoice, recognisedId]
  );

  const learned = learnedLayouts[diagram.definition.id];

  const teach = (controlId: string, input: string) => {
    if (!gamepad.padKey) return;
    const next = learnControl(learnedLayouts, diagram.definition.id, controlId, input);
    saveLearnedLayouts(storage, gamepad.padKey, next);
    setLearningControl(null);
    setLearnedRevision((revision) => revision + 1);
  };

  /*
   * While a control is waiting to be taught, the next *new* press is the answer.
   * Watched from the held list rather than from the binding capture, because
   * teaching is about the drawing: the button may well be unbound, and that is
   * exactly the case a player most needs to fix.
   */
  useEffect(() => {
    if (!learningControl) return;
    const pressed = held.find((input) => !heldWhenLearningStarted.includes(input));
    if (!pressed) return;
    teach(learningControl, pressed);
    // `teach` is intentionally not a dependency: this must fire once per press,
    // and the guard is `learningControl` being cleared by `teach`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [held, learningControl]);

  const beginTeaching = (id: string) => {
    setHeldWhenLearningStarted([...held]);
    setLearningControl((current) => (current === id ? null : id));
  };

  useEffect(() => {
    if (!learningControl) return;
    const cancel = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setLearningControl(null);
    };
    window.addEventListener('keydown', cancel);
    return () => window.removeEventListener('keydown', cancel);
  }, [learningControl]);

  if (!supported) return null;

  const mapping = serialiseGamepadBindings(gamepad.bindings);

  const copyMapping = async () => {
    try {
      await navigator.clipboard.writeText(mapping);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard access can be denied; the mapping is shown in the textarea
      // below, so it can still be selected by hand.
      setImportOpen(true);
      setMappingText(mapping);
    }
  };

  return (
    <div className="space-y-3" data-testid="gamepad-controls">
      <Panel
        title="Pad test"
        description="Press anything on the controller. The drawing lights up and shows what each control is bound to."
        actions={
          <span className="text-xs text-muted-foreground" data-testid="gamepad-status">
            {pads.length === 0
              ? 'No controller detected'
              : `${activePad?.id ?? pads[0].id}${pads.length > 1 ? ` (+${pads.length - 1} more)` : ''}`}
          </span>
        }
      >
        {pads.length === 0 && (
          <p className="mb-3 rounded-md border border-neon-gold/30 bg-neon-gold/10 p-2 text-xs text-neon-gold">
            Browsers only reveal a controller once it has been used. Press a button on it
            and it will appear here.
          </p>
        )}

        <div className="mb-2 flex flex-wrap items-center gap-1">
          {OFFERED_DIAGRAMS.map((option) => {
            const active = option.definition.id === diagram.definition.id;
            return (
              <Button
                key={option.definition.id}
                variant={active ? 'default' : 'outline'}
                className="h-7 px-2 text-xs"
                aria-pressed={active}
                data-testid={`pad-diagram-${option.definition.id}`}
                onClick={() => setDiagramChoice(option.definition.id)}
              >
                {pickerName(option.definition)}
              </Button>
            );
          })}
        </div>

        {learningControl && (
          <p className="mb-2 rounded-md border border-neon-gold/40 bg-neon-gold/10 p-2 text-xs text-neon-gold" data-testid="pad-learning">
            Press the button on the pad that is that control. Esc cancels.
          </p>
        )}

        <PadOverlay
          diagram={diagram}
          bindings={gamepad.bindings}
          held={held}
          seenInputs={gamepad.seenInputs}
          lastInput={lastInput?.input ?? null}
          learned={learned}
          learningControl={learningControl}
          onControlClick={beginTeaching}
        />

        <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <span data-testid="pad-teach-hint">
            Select a control on the drawing, then press the button it should be.
          </span>
          {learned && learnedControlCount(learned) > 0 && gamepad.padKey && (
            <Button
              variant="ghost"
              className="h-6 px-2 text-xs"
              data-testid="pad-forget"
              onClick={() => {
                if (!gamepad.padKey) return;
                saveLearnedLayouts(
                  storage,
                  gamepad.padKey,
                  clearLearned(learnedLayouts, diagram.definition.id)
                );
                setLearningControl(null);
                setLearnedRevision((revision) => revision + 1);
              }}
            >
              Reset drawing to its default
            </Button>
          )}
        </div>

        <div className="mt-3 grid gap-1 text-xs text-muted-foreground sm:grid-cols-2">
          <p data-testid="gamepad-last-input">
            {lastInput
              ? `Last input: ${describeInput(lastInput.input)}`
              : 'Nothing pressed yet.'}
          </p>
          <p data-testid="gamepad-held">
            {held.length > 0 ? `Held: ${held.map(describeInput).join(', ')}` : 'Nothing held.'}
          </p>
          <p data-testid="pad-coverage">{padCoverage(diagram.definition, gamepad.bindings)}</p>
          <p data-testid="pad-seen">
            {gamepad.seenInputs.length > 0
              ? `Reported so far: ${gamepad.seenInputs.map(describeInput).join(', ')}`
              : 'Press a control to see what the browser reports.'}
          </p>
        </div>

        {gamepad.profileVariants.length > 1 && (
          <div className="mt-3" data-testid="gamepad-profile-choice">
            <p className="text-xs text-muted-foreground">
              This adapter reports one id for several controllers. Which one is it?
            </p>
            <div className="mt-1 flex flex-wrap gap-1">
              {gamepad.profileVariants.map((variant) => {
                const active = gamepad.activeProfileId === variant.id;
                return (
                  <Button
                    key={variant.id}
                    variant={active ? 'default' : 'outline'}
                    className="h-7 px-2 text-xs"
                    aria-pressed={active}
                    data-testid={`gamepad-profile-${variant.id}`}
                    onClick={() => {
                      gamepad.chooseProfile(variant.id);
                      // The drawing follows the controller that was chosen.
                      setDiagramChoice(variant.id);
                    }}
                  >
                    {variant.label}
                  </Button>
                );
              })}
            </div>
          </div>
        )}

        {gamepad.profileInUse && (
          <p className="mt-2 text-xs text-muted-foreground" data-testid="gamepad-profile">
            Using default controls for {gamepad.profileInUse.label}. Rebinding anything
            replaces them with your own.
          </p>
        )}
      </Panel>

      <Panel
        title="Mapping"
        description="Six bindings play the whole game. Act commits to the focused pile; whether that picks up, moves or sends depends on what is in hand."
        actions={
          <>
            <Button
              variant="ghost"
              className="h-7 px-2 text-xs"
              onClick={() => {
                setImportOpen((open) => !open);
                setMappingText(mapping);
              }}
              data-testid="gamepad-export"
            >
              {importOpen ? 'Close mapping' : 'Show mapping'}
            </Button>
            <Button
              variant="ghost"
              className="h-7 px-2 text-xs"
              onClick={copyMapping}
              data-testid="gamepad-copy"
              disabled={Object.keys(gamepad.bindings).length === 0}
            >
              {copied ? 'Copied' : 'Copy'}
            </Button>
            <Button
              variant="ghost"
              className="h-7 px-2 text-xs"
              onClick={gamepad.clearBindings}
              disabled={Object.keys(gamepad.bindings).length === 0}
              data-testid="gamepad-clear"
            >
              Clear all
            </Button>
          </>
        }
      >
        {listeningFor && (
          <p className="mb-2 text-xs font-semibold text-neon-gold" data-testid="gamepad-listening">
            Press a button or move a stick to bind it. Esc cancels.
          </p>
        )}

        <ul className="divide-y divide-neon-cyan/10">
          {GAMEPAD_ACTIONS.map(({ id, label, action }) => {
            const inputs = inputsForAction(gamepad.bindings, action);
            const listening = listeningFor === id;

            return (
              <li
                key={id}
                className={cn(
                  'flex flex-wrap items-center justify-between gap-x-2 gap-y-1 py-2',
                  listening && 'bg-neon-gold/5'
                )}
              >
                <span className="text-xs">
                  {label}
                  {isRepeatable(action) && (
                    <span className="text-muted-foreground"> (repeats while held)</span>
                  )}
                  <span className="block text-[0.68rem] text-muted-foreground">
                    {describeSectionTarget(action)}
                  </span>
                </span>
                <span className="flex items-center gap-1">
                  <span
                    className="text-xs text-muted-foreground"
                    data-testid={`gamepad-binding-${id}`}
                  >
                    {listening
                      ? '…'
                      : inputs.length > 0
                        ? inputs.map(describeInput).join(', ')
                        : 'Unbound'}
                  </span>
                  {inputs.map((input: GamepadInputKey) => (
                    <Button
                      key={input}
                      variant="ghost"
                      className="h-6 px-1 text-xs"
                      aria-label={`Unbind ${describeInput(input)} from ${label} (${bindingLabel(action)})`}
                      onClick={() => gamepad.unbind(input)}
                    >
                      ×
                    </Button>
                  ))}
                  <Button
                    variant="outline"
                    className="h-6 px-2 text-xs"
                    data-testid={`gamepad-bind-${id}`}
                    onClick={() =>
                      listening ? gamepad.cancelListening() : gamepad.beginListening(id)
                    }
                  >
                    {listening ? 'Cancel' : 'Bind'}
                  </Button>
                </span>
              </li>
            );
          })}
        </ul>

        {importOpen && (
          <div className="mt-2">
            <label className="text-xs text-muted-foreground" htmlFor="gamepad-mapping">
              Mapping JSON - copy this to share a layout, or paste one and load it.
            </label>
            <textarea
              id="gamepad-mapping"
              data-testid="gamepad-mapping"
              className="mt-1 w-full rounded-md border border-neon-cyan/25 bg-felt-dark/70 p-2 font-mono text-xs text-foreground"
              rows={4}
              value={mappingText}
              onChange={(event) => setMappingText(event.target.value)}
            />
            <div className="mt-1 flex justify-end gap-1">
              <Button
                variant="outline"
                className="h-7 px-2 text-xs"
                onClick={() => {
                  gamepad.replaceBindings(mappingText);
                  setImportOpen(false);
                }}
                data-testid="gamepad-load"
              >
                Load mapping
              </Button>
            </div>
          </div>
        )}

        <p className="mt-2 text-xs text-muted-foreground">
          Layouts differ between pads, so bind the ones you want. The mapping is stored for
          this controller only.
        </p>
      </Panel>
    </div>
  );
}
