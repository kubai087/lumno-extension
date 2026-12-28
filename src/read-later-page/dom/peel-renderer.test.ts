import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { COVER_MS, END_MS, createPeelRenderer } from './peel-renderer';
import { PART_COVER, PART_SHADOW, PART_SHEET } from './peel-shaders';

vi.mock('./row-picture', () => ({ drawRowPicture: () => ({ canvas: document.createElement('canvas'), tint: null }) }));

let parts: unknown[];
let calls: string[];
let frames: FrameRequestCallback[];

// A WebGL2 context that records the parts drawn; a uniform's location is its name.
function createGl(): object {
  const answers: Record<string, unknown> = {
    isContextLost: () => false,
    getExtension: () => null,
    getProgramParameter: () => true,
    getUniformLocation: (_program: unknown, name: string) => name,
    uniform1i: (name: string, value: number) => { if (name === 'uPart') parts.push(value); }
  };
  return new Proxy(answers, {
    get: (target, name) => (typeof name === 'string' && name in target ? target[name] : () => {
      calls.push(String(name));
      return {};
    })
  });
}

function addRow(): HTMLCanvasElement {
  const row = document.body.appendChild(document.createElement('div'));
  vi.spyOn(row, 'getBoundingClientRect').mockReturnValue(new DOMRect(8, 200, 300, 48));
  const canvas = row.appendChild(document.createElement('canvas'));
  Object.defineProperty(canvas, 'getContext', { value: () => ({ transferFromImageBitmap: vi.fn() }) });
  return canvas;
}

function drawAt(now: number): unknown[] {
  parts = [];
  frames.splice(0).forEach((frame) => frame(now));
  return parts;
}

beforeEach(() => {
  calls = [];
  frames = [];
  vi.stubGlobal('OffscreenCanvas', class {
    width = 1;
    height = 1;
    getContext = createGl;
    transferToImageBitmap = () => ({});
  });
  vi.stubGlobal('requestAnimationFrame', (frame: FrameRequestCallback) => frames.push(frame));
  vi.stubGlobal('cancelAnimationFrame', () => { frames = []; });
});

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

describe('Peeled rows', () => {
  it('covers the place the sheet left until the row folds, and rests once the sheet is gone', () => {
    const canvas = addRow();
    expect(createPeelRenderer(window)?.play(canvas)).toBeTypeOf('function');
    expect(Number.parseFloat(canvas.style.top)).toBeLessThan(200);
    expect(Number.parseFloat(canvas.style.top) + Number.parseFloat(canvas.style.height)).toBeGreaterThan(248);
    expect(drawAt(1000)).toEqual([PART_COVER, PART_SHADOW, PART_SHEET]);
    expect(drawAt(1000 + COVER_MS)).toEqual([PART_SHADOW, PART_SHEET]);
    expect(drawAt(1000 + END_MS)).toEqual([]);
    expect(frames).toEqual([]);
    expect(calls.filter((name) => name === 'deleteTexture')).toHaveLength(1);
  });

  it('stops at once when asked, and frees its picture once', () => {
    const stop = createPeelRenderer(window)?.play(addRow());
    drawAt(1000);
    stop?.();
    stop?.();
    expect(frames).toEqual([]);
    expect(calls.filter((name) => name === 'deleteTexture')).toHaveLength(1);
  });
});
