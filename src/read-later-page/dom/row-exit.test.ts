import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ReadLaterRemovalEffect } from '../../domain/settings/read-later';
import { RowExit } from './row-exit';

const stops = { burn: vi.fn(), peel: vi.fn() };
vi.mock('./burn-renderer', () => ({ createBurnRenderer: () => ({ play: () => stops.burn }) }));
vi.mock('./peel-renderer', () => ({ createPeelRenderer: () => ({ play: () => stops.peel }) }));

function stubMotion(reduced: boolean): void {
  vi.stubGlobal('matchMedia', () => ({ matches: reduced }));
}

afterEach(() => vi.unstubAllGlobals());

describe('A removed row\'s effect', () => {
  it('is the chosen one, also when the choice changes while the list is open', async () => {
    stubMotion(false);
    let effect: ReadLaterRemovalEffect = 'burn';
    const exit = new RowExit(window, () => effect);
    const canvas = document.createElement('canvas');
    expect(exit.play(canvas)).toBeUndefined();
    expect(canvas.dataset.effect).toBeUndefined();
    exit.prepare();
    await vi.waitFor(() => expect(exit.play(canvas)).toBe(stops.burn));
    expect(canvas.dataset.effect).toBe('burn');

    effect = 'peel';
    exit.prepare();
    await vi.waitFor(() => expect(exit.play(canvas)).toBe(stops.peel));
    expect(canvas.dataset.effect).toBe('peel');
  });

  it('is left out with reduced motion', async () => {
    stubMotion(true);
    const exit = new RowExit(window, () => 'peel');
    exit.prepare();
    await vi.dynamicImportSettled();
    expect(exit.play(document.createElement('canvas'))).toBeUndefined();
  });
});
