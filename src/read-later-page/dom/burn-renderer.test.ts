import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { COVER_MS, END_MS, HEADROOM, createBurnRenderer } from './burn-renderer';
import { MAX_RUNS } from './effect-stage';

const LINK_STATUS = 1;
const COMPLETION_STATUS = 2;

const transferFromImageBitmap = vi.fn();
let compiled: boolean;
let calls: string[];
let frames: FrameRequestCallback[];

// A WebGL2 context that records what is drawn and answers the few questions
// the renderer asks.
function createGl(): object {
  const answers: Record<string, unknown> = {
    LINK_STATUS,
    isContextLost: () => false,
    getExtension: () => ({ COMPLETION_STATUS_KHR: COMPLETION_STATUS }),
    getProgramParameter: (_program: unknown, name: number) => name === LINK_STATUS || compiled
  };
  return new Proxy(answers, {
    get: (target, name) => (typeof name === 'string' && name in target ? target[name] : (...args: unknown[]) => {
      calls.push(String(name));
      return args;
    })
  });
}

function stubSurface(getContext: () => object | null): void {
  vi.stubGlobal('OffscreenCanvas', class {
    width = 1;
    height = 1;
    getContext = getContext;
    transferToImageBitmap = () => ({});
  });
}

function addRow(): HTMLCanvasElement {
  const row = document.body.appendChild(document.createElement('div'));
  vi.spyOn(row, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 300, 48));
  const canvas = row.appendChild(document.createElement('canvas'));
  Object.defineProperty(canvas, 'getContext', { value: () => ({ transferFromImageBitmap }) });
  return canvas;
}

function runFrame(now: number): void {
  frames.splice(0).forEach((frame) => frame(now));
}

beforeEach(() => {
  compiled = true;
  calls = [];
  frames = [];
  stubSurface(createGl);
  vi.stubGlobal('requestAnimationFrame', (frame: FrameRequestCallback) => frames.push(frame));
  vi.stubGlobal('cancelAnimationFrame', () => { frames = []; });
});

afterEach(() => {
  vi.unstubAllGlobals();
  transferFromImageBitmap.mockClear();
  document.body.replaceChildren();
});

describe('Burning rows', () => {
  it('draws the fire, then only its sparks while the row folds, and then rests', () => {
    const canvas = addRow();
    expect(createBurnRenderer(window)?.play(canvas)).toBeTypeOf('function');
    expect(canvas.style.height).toBe(`${48 + HEADROOM}px`);
    const drawnAt = (now: number): string[] => {
      calls = [];
      runFrame(now);
      return calls.filter((name) => name.startsWith('draw'));
    };
    expect(drawnAt(1000)).toEqual(['drawArrays', 'drawArraysInstanced']);
    expect(drawnAt(1000 + COVER_MS - 1)).toEqual(['drawArrays', 'drawArraysInstanced']);
    expect(drawnAt(1000 + COVER_MS)).toEqual(['drawArraysInstanced']);
    expect(drawnAt(1000 + END_MS)).toEqual([]);
    expect(transferFromImageBitmap).toHaveBeenCalledTimes(4);
    expect(frames).toEqual([]);
  });

  it('stops at once when asked', () => {
    const stop = createBurnRenderer(window)?.play(addRow());
    runFrame(1000);
    stop?.();
    expect(frames).toEqual([]);
  });

  it('burns only a few rows at the same time', () => {
    const renderer = createBurnRenderer(window);
    const started = Array.from({ length: MAX_RUNS + 1 }, () => Boolean(renderer?.play(addRow())));
    expect(started).toEqual([...Array.from({ length: MAX_RUNS }, () => true), false]);
    expect(frames).toHaveLength(1);
  });

  it('does not wait for shaders that are still compiling', () => {
    compiled = false;
    const renderer = createBurnRenderer(window);
    expect(renderer?.play(addRow())).toBeUndefined();
    compiled = true;
    expect(renderer?.play(addRow())).toBeTypeOf('function');
  });

  it('draws with each program once ahead of the first row, when they are ready', () => {
    vi.useFakeTimers();
    compiled = false;
    createBurnRenderer(window);
    vi.advanceTimersByTime(100);
    expect(calls).not.toContain('drawArrays');
    compiled = true;
    vi.advanceTimersByTime(1000);
    expect(calls.filter((name) => name === 'drawArrays')).toHaveLength(2);
    expect(transferFromImageBitmap).not.toHaveBeenCalled();
    vi.useRealTimers();
  });

  it('is left out where the GPU does not draw WebGL', () => {
    stubSurface(() => null);
    expect(createBurnRenderer(window)).toBeNull();
  });
});
