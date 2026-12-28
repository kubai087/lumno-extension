import { describe, expect, it } from 'vitest';
import { createImeKeyGuard } from './ime-key-guard';

const INPUT = { nodeName: 'INPUT' };
const OTHER_INPUT = { nodeName: 'INPUT' };
const ENTER = { key: 'Enter', keyCode: 13, which: 13, isComposing: false };

function createGuard() {
  let now = 1000;
  const guard = createImeKeyGuard({ now: () => now, commitEnterIgnoreMs: 120 });
  return { guard, tick: (ms: number) => { now += ms; } };
}

describe('IME key guard', () => {
  it('ignores keys while a composition is active', () => {
    const { guard } = createGuard();
    guard.markCompositionStart({ target: INPUT });
    expect(guard.shouldIgnoreKeydown({ key: 'a', target: INPUT })).toBe(true);
  });

  it('ignores the Enter that commits the composition on its own input, for the commit window only', () => {
    const { guard, tick } = createGuard();
    guard.markCompositionStart({ target: INPUT });
    guard.markCompositionEnd({ target: INPUT });
    expect(guard.shouldIgnoreKeydown({ ...ENTER, target: INPUT })).toBe(true);
    expect(guard.shouldIgnoreKeydown({ ...ENTER, target: OTHER_INPUT })).toBe(false);
    tick(121);
    expect(guard.shouldIgnoreKeydown({ ...ENTER, target: INPUT })).toBe(false);
  });

  it('allows Enter once the key that committed the text is released', () => {
    const { guard } = createGuard();
    guard.markCompositionStart({ target: INPUT });
    guard.markCompositionEnd({ target: INPUT });
    guard.markKeyUp();
    expect(guard.shouldIgnoreKeydown({ ...ENTER, target: INPUT })).toBe(false);
  });

  it('ignores the Space of a composition and the one that commits it, and allows the next', () => {
    const { guard, tick } = createGuard();
    const space = { key: ' ', target: INPUT };
    expect(guard.shouldIgnoreSpace(space)).toBe(false);
    expect(guard.shouldIgnoreSpace({ ...space, keyCode: 229 })).toBe(true);
    guard.markCompositionStart({ target: INPUT });
    expect(guard.shouldIgnoreSpace(space)).toBe(true);
    guard.markCompositionEnd({ target: INPUT });
    expect(guard.shouldIgnoreSpace(space)).toBe(true);
    // Other keys only wait for the composition.
    expect(guard.shouldIgnoreKeydown(space)).toBe(false);
    guard.markKeyUp();
    expect(guard.shouldIgnoreSpace(space)).toBe(false);
    guard.markCompositionEnd({ target: INPUT });
    tick(121);
    expect(guard.shouldIgnoreSpace(space)).toBe(false);
  });

  it('does not end a composition on keyup', () => {
    const { guard } = createGuard();
    guard.markCompositionStart({ target: INPUT });
    guard.markKeyUp();
    expect(guard.isComposing()).toBe(true);
  });
});
