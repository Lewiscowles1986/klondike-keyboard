import { resolveKeyBinding } from './keymap';
import { createKeyPressGuard } from './key-press-guard';
import { createEmitter } from './emitter';
import { dispatchGameEvent, type GameEventHandlers } from './game-events';

describe('resolveKeyBinding', () => {
  it('maps each documented key to its event', () => {
    expect(resolveKeyBinding('d')).toEqual({ type: 'draw' });
    expect(resolveKeyBinding('f')).toEqual({ type: 'foundation' });
    expect(resolveKeyBinding('w')).toEqual({ type: 'select-waste' });
    expect(resolveKeyBinding('Escape')).toEqual({ type: 'cancel' });
    expect(resolveKeyBinding('n')).toEqual({ type: 'new-game' });
  });

  it('is case-insensitive', () => {
    expect(resolveKeyBinding('D')).toEqual({ type: 'draw' });
    expect(resolveKeyBinding('N')).toEqual({ type: 'new-game' });
  });

  it('maps 1-7 to zero-based columns', () => {
    expect(resolveKeyBinding('1')).toEqual({ type: 'select-column', column: 0 });
    expect(resolveKeyBinding('7')).toEqual({ type: 'select-column', column: 6 });
  });

  it('maps Shift+1-4 to foundation piles in suit order', () => {
    expect(resolveKeyBinding('1', true)).toEqual({ type: 'select-foundation', pile: 0 });
    expect(resolveKeyBinding('4', true)).toEqual({ type: 'select-foundation', pile: 3 });
  });

  it('maps Shift+1-4 when the browser reports the shifted digit character', () => {
    // US layout `KeyboardEvent.key` values for Shift+1 through Shift+4.
    expect(resolveKeyBinding('!', true)).toEqual({ type: 'select-foundation', pile: 0 });
    expect(resolveKeyBinding('@', true)).toEqual({ type: 'select-foundation', pile: 1 });
    expect(resolveKeyBinding('#', true)).toEqual({ type: 'select-foundation', pile: 2 });
    expect(resolveKeyBinding('$', true)).toEqual({ type: 'select-foundation', pile: 3 });
  });

  it('leaves Shift+5-8 unbound, since there are only four foundation piles', () => {
    expect(resolveKeyBinding('5', true)).toBeNull();
    expect(resolveKeyBinding('%', true)).toBeNull();
    expect(resolveKeyBinding('7', true)).toBeNull();
  });

  it('uses the physical digit for layouts where a digit needs Shift', () => {
    // AZERTY: Shift+the Digit1 key yields "1", not "!".
    expect(resolveKeyBinding('1', true, 'Digit1')).toEqual({
      type: 'select-foundation',
      pile: 0,
    });
  });

  it('still resolves Shift+letter as the unshifted binding', () => {
    expect(resolveKeyBinding('D', true)).toEqual({ type: 'draw' });
  });

  it('returns null for unbound keys', () => {
    expect(resolveKeyBinding('q')).toBeNull();
    expect(resolveKeyBinding('0')).toBeNull();
    expect(resolveKeyBinding('8')).toBeNull();
  });
});

describe('createKeyPressGuard', () => {
  it('handles the first press of a key', () => {
    expect(createKeyPressGuard().shouldHandle('d', false)).toBe(true);
  });

  it('drops auto-repeat while a key is held', () => {
    const guard = createKeyPressGuard();
    expect(guard.shouldHandle('d', true)).toBe(false);
  });

  it('drops a duplicate keydown when the keyup was never seen', () => {
    const guard = createKeyPressGuard();
    expect(guard.shouldHandle('d', false)).toBe(true);
    // e.g. the tab lost focus mid-press, so keyup was never delivered.
    expect(guard.shouldHandle('d', false)).toBe(false);
  });

  it('handles a key again once it is released', () => {
    const guard = createKeyPressGuard();
    guard.shouldHandle('d', false);
    guard.release('d');
    expect(guard.shouldHandle('d', false)).toBe(true);
  });

  it('tracks keys independently', () => {
    const guard = createKeyPressGuard();
    guard.shouldHandle('d', false);
    expect(guard.shouldHandle('n', false)).toBe(true);
  });

  it('forgets held keys on reset so they cannot stay stuck', () => {
    const guard = createKeyPressGuard();
    guard.shouldHandle('d', false);
    guard.reset();
    expect(guard.shouldHandle('d', false)).toBe(true);
  });
});

describe('createEmitter', () => {
  it('delivers events to every subscriber', () => {
    const emitter = createEmitter<number>();
    const seen: number[] = [];
    emitter.subscribe((n) => seen.push(n));
    emitter.subscribe((n) => seen.push(n * 10));

    emitter.emit(2);

    expect(seen).toEqual([2, 20]);
  });

  it('stops delivering after unsubscribe', () => {
    const emitter = createEmitter<number>();
    const seen: number[] = [];
    const unsubscribe = emitter.subscribe((n) => seen.push(n));

    emitter.emit(1);
    unsubscribe();
    emitter.emit(2);

    expect(seen).toEqual([1]);
  });
});

describe('dispatchGameEvent', () => {
  it('routes the event to its own handler with its payload', () => {
    const calls: unknown[] = [];
    const handlers: GameEventHandlers = {
      draw: () => calls.push('draw'),
      'select-column': ({ column }) => calls.push(`column:${column}`),
    };

    dispatchGameEvent(handlers, { type: 'draw' });
    dispatchGameEvent(handlers, { type: 'select-column', column: 3 });

    expect(calls).toEqual(['draw', 'column:3']);
  });

  it('ignores events with no handler', () => {
    expect(() => dispatchGameEvent({}, { type: 'cancel' })).not.toThrow();
  });
});
