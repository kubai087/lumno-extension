import { describe, expect, it } from 'vitest';
import { isLightInk } from './favicon-pixels';

// 16 x 16 RGBA pixels: `count` of them in the given color, the rest clear.
function pixels(fills: Array<[number, [number, number, number, number]]>): Uint8ClampedArray {
  const data = new Uint8ClampedArray(16 * 16 * 4);
  let offset = 0;
  for (const [count, rgba] of fills) {
    for (let index = 0; index < count; index += 1, offset += 4) {
      data.set(rgba, offset);
    }
  }
  return data;
}

describe('isLightInk', () => {
  it('finds a white logo on a clear ground', () => {
    expect(isLightInk(pixels([[60, [255, 255, 255, 255]], [8, [240, 240, 240, 120]]]))).toBe(true);
  });

  it('leaves dark, colored and mixed icons on the tile', () => {
    expect(isLightInk(pixels([[60, [24, 23, 23, 255]]]))).toBe(false);
    expect(isLightInk(pixels([[60, [77, 107, 254, 255]]]))).toBe(false);
    expect(isLightInk(pixels([[40, [255, 255, 255, 255]], [20, [20, 20, 20, 255]]]))).toBe(false);
  });

  it('reads nothing into a blank image', () => {
    expect(isLightInk(pixels([]))).toBe(false);
  });
});
