import {
  clearLearned,
  controlId,
  forgetControl,
  inputsForControl,
  learnControl,
  learnedControlCount,
  learnedInputs,
  learnedLayoutKey,
  loadLearnedLayouts,
  parseLearnedLayouts,
  saveLearnedLayouts,
} from './learned-layouts';

function memoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear: () => store.clear(),
    key: (index: number) => [...store.keys()][index] ?? null,
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
    removeItem: (key: string) => void store.delete(key),
  };
}

/**
 * Teaching a drawing which input a control really is.
 *
 * This exists because no shipped drawing can be right for every adapter: the
 * Pi-Hut SNES pad reports its d-pad as buttons 4 and 5 on the author's machine,
 * and a drawing that lights nothing when the player presses "up" reads as
 * broken. The lesson is small, per pad, and per drawing.
 */
describe('control ids', () => {
  it('names a direction by the direction, so the label can stay empty', () => {
    expect(controlId({ input: 'button:12', label: '', direction: 'up' })).toBe('up:button:12');
    expect(controlId({ input: 'button:4', label: '', direction: 'left' })).toBe('left:button:4');
  });

  it('names a labelled button by its label', () => {
    expect(controlId({ input: 'button:0', label: 'A' })).toBe('label:A');
  });

  it('falls back to the input for an unlabelled button', () => {
    // The Guide button has no printed label; the input keeps it distinct.
    expect(controlId({ input: 'button:16', label: '' })).toBe('input:button:16');
  });
});

describe('learning a control', () => {
  it('replaces the drawing guess rather than adding to it', () => {
    // The player is correcting a wrong guess: keeping the old input would leave
    // the wrong control lit forever.
    const lessons = learnControl({}, 'snes-usb', 'up:button:12', 'button:0');
    expect(lessons['snes-usb']['up:button:12']).toEqual(['button:0']);
  });

  it('can add a second input for a control that reports two', () => {
    const once = learnControl({}, 'xbox-wireless', 'label:A', 'button:0');
    const twice = learnControl(once, 'xbox-wireless', 'label:A', 'axis:0:-', { add: true });
    expect(twice['xbox-wireless']['label:A']).toEqual(['button:0', 'axis:0:-']);
  });

  it('keeps one pad and drawing from overwriting another', () => {
    let lessons = learnControl({}, 'snes-usb', 'a', 'button:0');
    lessons = learnControl(lessons, 'arcade-stick', 'b', 'button:1');
    expect(Object.keys(lessons)).toEqual(['snes-usb', 'arcade-stick']);
  });

  it('forgets a single control and drops an empty drawing', () => {
    const lessons = learnControl({}, 'snes-usb', 'a', 'button:0');
    expect(forgetControl(lessons, 'snes-usb', 'a')).toEqual({});
    expect(forgetControl(lessons, 'snes-usb', 'missing')).toBe(lessons);
  });

  it('resets a whole drawing at once', () => {
    const lessons = learnControl(
      learnControl({}, 'snes-usb', 'a', 'button:0'),
      'snes-usb',
      'b',
      'button:1'
    );
    expect(clearLearned(lessons, 'snes-usb')).toEqual({});
    expect(clearLearned({}, 'snes-usb')).toEqual({});
  });

  it('answers with the learned input, and with the drawn one until taught', () => {
    const lessons = learnControl({}, 'snes-usb', 'up', 'button:12');
    expect(inputsForControl(lessons['snes-usb'], 'up', 'button:12')).toEqual(['button:12']);
    expect(inputsForControl(lessons['snes-usb'], 'down', 'button:13')).toEqual(['button:13']);
    expect(inputsForControl(undefined, 'up', 'button:12')).toEqual(['button:12']);
  });

  it('counts corrections and lists the inputs they cover', () => {
    const lessons = learnControl({}, 'snes-usb', 'up', 'button:0');
    expect(learnedControlCount(lessons['snes-usb'])).toBe(1);
    expect(learnedControlCount(undefined)).toBe(0);
    expect(learnedInputs(lessons['snes-usb'])).toEqual(['button:0']);
  });
});

describe('stored lessons', () => {
  it('round-trips through per-pad storage', () => {
    const storage = memoryStorage();
    const lessons = learnControl({}, 'snes-usb', 'up', 'button:0');

    saveLearnedLayouts(storage, 'usb gamepad', lessons);

    expect(storage.getItem(learnedLayoutKey('usb gamepad'))).not.toBeNull();
    expect(loadLearnedLayouts(storage, 'usb gamepad')).toEqual(lessons);
    // A different pad must not inherit this one's corrections.
    expect(loadLearnedLayouts(storage, 'another pad')).toEqual({});
  });

  it('drops a stale or hand-edited value rather than trusting it', () => {
    expect(parseLearnedLayouts(null)).toEqual({});
    expect(parseLearnedLayouts('')).toEqual({});
    expect(parseLearnedLayouts('not json')).toEqual({});
    expect(parseLearnedLayouts('[]')).toEqual({});
    // A control with no valid inputs is meaningless and is dropped.
    expect(parseLearnedLayouts('{"snes-usb":{"a":[]}}')).toEqual({});
    expect(parseLearnedLayouts('{"snes-usb":{"a":["nonsense"]}}')).toEqual({});
    expect(parseLearnedLayouts('{"snes-usb":{"a":["button:0"]}}')).toEqual({
      'snes-usb': { a: ['button:0'] },
    });
  });

  it('survives storage that throws', () => {
    const hostile = {
      getItem: () => {
        throw new Error('denied');
      },
      setItem: () => {
        throw new Error('denied');
      },
    } as unknown as Storage;

    expect(loadLearnedLayouts(hostile, 'pad')).toEqual({});
    expect(() => saveLearnedLayouts(hostile, 'pad', {})).not.toThrow();
  });
});
