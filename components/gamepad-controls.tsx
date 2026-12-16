'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  describeInput,
  GAMEPAD_ACTIONS,
  inputsForAction,
  isRepeatable,
  serialiseGamepadBindings,
  type GamepadAction,
  type GamepadInputKey,
} from '@/lib/input/gamepad/bindings';
import type { GamepadInputState } from '@/lib/input/gamepad/use-gamepad-input';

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
 * Gamepad status and remapping.
 *
 * Nothing is bound until the player assigns it, because the "right" button
 * layout depends on the pad and on the person holding it. Picking an action
 * and then pressing a button on the controller is the whole interaction: a
 * press is a discrete signal, which is far easier to teach than picking a
 * button index out of a list.
 */
export function GamepadControls({ gamepad }: { gamepad: GamepadInputState }) {
  const { supported, pads, activePad, lastInput, listeningFor } = gamepad;

  const [mappingText, setMappingText] = useState('');
  const [importOpen, setImportOpen] = useState(false);
  const [copied, setCopied] = useState(false);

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
    <section className="mt-4 border-t pt-4 text-sm" data-testid="gamepad-controls">
      <div className="flex items-center justify-between gap-2">
        <p className="font-medium">Gamepad</p>
        <p className="text-muted-foreground" data-testid="gamepad-status">
          {pads.length === 0
            ? 'No controller detected. Press a button on it to connect.'
            : `Connected: ${activePad?.id ?? pads[0].id}${pads.length > 1 ? ` (+${pads.length - 1} more)` : ''}`}
        </p>
      </div>

      {pads.length > 0 && (
        <p className="text-muted-foreground mt-1" data-testid="gamepad-last-input">
          {lastInput
            ? `Last input: ${describeInput(lastInput.input)}`
            : 'No buttons pressed yet.'}
        </p>
      )}

      {gamepad.profileVariants.length > 1 && (
        <div className="mt-2" data-testid="gamepad-profile-choice">
          <p className="text-muted-foreground">
            This adapter reports one id for several controllers. Which one is it?
          </p>
          <div className="mt-1 flex flex-wrap gap-1">
            {gamepad.profileVariants.map((variant) => {
              const active = gamepad.activeProfileId === variant.id;
              return (
                <Button
                  key={variant.id}
                  variant={active ? 'default' : 'outline'}
                  className="h-6 px-2 text-xs"
                  aria-pressed={active}
                  data-testid={`gamepad-profile-${variant.id}`}
                  onClick={() => gamepad.chooseProfile(variant.id)}
                >
                  {variant.label}
                </Button>
              );
            })}
          </div>
        </div>
      )}

      {gamepad.profileInUse && (
        <p className="text-muted-foreground mt-1" data-testid="gamepad-profile">
          Using default controls for {gamepad.profileInUse.label}. Rebinding anything
          replaces them with your own.
        </p>
      )}

      {pads.length === 0 && (
        <p className="text-muted-foreground mt-1">
          Browsers only reveal a controller once it has been used, so press a button on it if
          it does not appear.
        </p>
      )}

      {listeningFor && (
        <p className="mt-2 text-sky-600" data-testid="gamepad-listening">
          Press a button or move a stick to bind it. Esc cancels.
        </p>
      )}

      <p className="text-muted-foreground mt-2">
        Six bindings play the whole game. <strong>Act</strong> means whatever the focused
        pile makes obvious: pick it up, move what you are holding there, or send it to its
        foundation. It sends when the held card can legally go, and narrows the run when it
        cannot. The cursor is one loop of twelve piles, so stepping past the last column
        reaches the foundations - a pad with only two shoulder buttons can reach
        everything.
      </p>

      <ul className="mt-2 space-y-1">
        {GAMEPAD_ACTIONS.map(({ id, label, action }) => {
          const inputs = inputsForAction(gamepad.bindings, action);
          const listening = listeningFor === id;

          return (
            <li key={id} className="flex items-center justify-between gap-2">
              <span>
                {label}
                {isRepeatable(action) && (
                  <span className="text-muted-foreground"> (repeats while held)</span>
                )}
                <span className="text-muted-foreground font-mono text-xs">
                  {' '}
                  {describeSectionTarget(action)}
                </span>
              </span>
              <span className="flex items-center gap-1">
                <span
                  className="text-muted-foreground"
                  data-testid={`gamepad-binding-${id}`}
                >
                  {listening ? '…' : inputs.length > 0 ? inputs.map(describeInput).join(', ') : 'Unbound'}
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
                  onClick={() => (listening ? gamepad.cancelListening() : gamepad.beginListening(id))}
                >
                  {listening ? 'Cancel' : 'Bind'}
                </Button>
              </span>
            </li>
          );
        })}
      </ul>

      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
        <p className="text-muted-foreground">
          Layouts differ between pads, so bind the ones you want.
        </p>
        <span className="flex items-center gap-1">
          <Button
            variant="ghost"
            className="h-6 px-2 text-xs"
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
            className="h-6 px-2 text-xs"
            onClick={copyMapping}
            data-testid="gamepad-copy"
            disabled={Object.keys(gamepad.bindings).length === 0}
          >
            {copied ? 'Copied' : 'Copy'}
          </Button>
          <Button
            variant="ghost"
            className="h-6 px-2 text-xs"
            onClick={gamepad.clearBindings}
            disabled={Object.keys(gamepad.bindings).length === 0}
            data-testid="gamepad-clear"
          >
            Clear all
          </Button>
        </span>
      </div>

      {importOpen && (
        <div className="mt-2">
          <label className="text-muted-foreground" htmlFor="gamepad-mapping">
            Mapping JSON - copy this to share a layout, or paste one and load it.
          </label>
          <textarea
            id="gamepad-mapping"
            data-testid="gamepad-mapping"
            className="mt-1 w-full rounded border p-2 font-mono text-xs"
            rows={4}
            value={mappingText}
            onChange={(event) => setMappingText(event.target.value)}
          />
          <div className="mt-1 flex justify-end gap-1">
            <Button
              variant="outline"
              className="h-6 px-2 text-xs"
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
    </section>
  );
}
