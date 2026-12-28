// The burning effect: fire spreads over the row and leaves nothing.
import { FIRE_FRAGMENT, FIRE_VERTEX, LEVEL_FROM, LEVEL_TO, SPARK_FRAGMENT, SPARK_VERTEX } from './burn-shaders';
import { createEffectStage, createUniforms, readColor } from './effect-stage';
import type { EffectStage, RowEffectRenderer, UniformLookup } from './effect-stage';

interface Pass {
  program: WebGLProgram;
  at: UniformLookup;
}

// One row on fire. Lengths are in CSS pixels.
interface Burn {
  width: number;
  height: number;
  row: { width: number; height: number };
  origin: { x: number; y: number };
  reach: number;
  page: [number, number, number];
  seed: [number, number];
}

// In milliseconds. read-later.css hides the row between SWEEP_MS and COVER_MS
// and folds it after COVER_MS, when nothing here covers the page any more.
const SWEEP_MS = 420;
const COVER_MS = 445;
const END_MS = 640;

// Room above the row for its flames.
const HEADROOM = 40;
const SPARKS = 30;
const NOISE_SIZE = 128;

// Value noise that repeats after `cells` cells.
function createNoise(cells: number): (x: number, y: number) => number {
  const values = Float32Array.from({ length: cells * cells }, () => Math.random());
  const at = (x: number, y: number): number => values[(y % cells) * cells + (x % cells)];
  const ease = (t: number): number => t * t * (3 - 2 * t);
  return (x, y) => {
    const left = Math.floor(x);
    const top = Math.floor(y);
    const u = ease(x - left);
    const v = ease(y - top);
    const upper = at(left, top) * (1 - u) + at(left + 1, top) * u;
    const lower = at(left, top + 1) * (1 - u) + at(left + 1, top + 1) * u;
    return upper * (1 - v) + lower * v;
  };
}

// Red: four layers of noise, each finer and fainter. Green: one layer.
function createNoiseTile(): Uint8Array {
  const layers = [8, 16, 32, 64].map((cells, index) => ({ cells, weight: 0.5 ** (index + 1), noise: createNoise(cells) }));
  const total = layers.reduce((sum, { weight }) => sum + weight, 0);
  const single = createNoise(16);
  const tile = new Uint8Array(NOISE_SIZE * NOISE_SIZE * 2);
  for (let y = 0; y < NOISE_SIZE; y += 1) {
    for (let x = 0; x < NOISE_SIZE; x += 1) {
      const layered = layers.reduce((sum, { cells, weight, noise }) =>
        sum + weight * noise(x / NOISE_SIZE * cells, y / NOISE_SIZE * cells), 0) / total;
      const index = (y * NOISE_SIZE + x) * 2;
      tile[index] = Math.round(layered * 255);
      tile[index + 1] = Math.round(single(x / NOISE_SIZE * 16, y / NOISE_SIZE * 16) * 255);
    }
  }
  return tile;
}

function createNoiseTexture(gl: WebGL2RenderingContext): void {
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG8, NOISE_SIZE, NOISE_SIZE, 0, gl.RG, gl.UNSIGNED_BYTE, createNoiseTile());
}

// Draws burning rows.
class BurnRenderer implements RowEffectRenderer {
  private readonly win: Window;
  private readonly stage: EffectStage;
  private readonly fire: Pass;
  private readonly sparks: Pass;

  constructor(win: Window, stage: EffectStage) {
    const [fire, sparks] = stage.programs;
    this.win = win;
    this.stage = stage;
    this.fire = { program: fire, at: createUniforms(stage.gl, fire) };
    this.sparks = { program: sparks, at: createUniforms(stage.gl, sparks) };
    createNoiseTexture(stage.gl);
  }

  // The fire starts at the row's Done button.
  play(canvas: HTMLCanvasElement): (() => void) | undefined {
    const row = canvas.parentElement;
    const target = row && this.stage.isFree() ? canvas.getContext('bitmaprenderer') : null;
    if (!row || !target) return undefined;
    const box = row.getBoundingClientRect();
    const button = row.querySelector('[data-action="done"]')?.getBoundingClientRect() || box;
    const origin = { x: button.left + button.width / 2 - box.left, y: button.top + button.height / 2 - box.top };
    const burn: Burn = {
      width: box.width,
      height: box.height + HEADROOM,
      row: { width: box.width, height: box.height },
      origin,
      reach: Math.max(origin.x, box.width - origin.x),
      page: readColor(this.win.getComputedStyle(this.win.document.body).backgroundColor),
      seed: [Math.random(), Math.random()]
    };
    canvas.style.height = `${burn.height}px`;
    return this.stage.play(target, {
      width: burn.width,
      height: burn.height,
      endMs: END_MS,
      draw: (elapsed) => this.draw(burn, elapsed)
    });
  }

  private draw(burn: Burn, elapsed: number): void {
    const { gl } = this.stage;
    if (elapsed < COVER_MS) {
      const { at } = this.fire;
      this.use(this.fire, burn, elapsed);
      gl.uniform1f(at('uLevel'), LEVEL_FROM + (LEVEL_TO - LEVEL_FROM) * Math.min(1, elapsed / SWEEP_MS));
      gl.uniform3f(at('uPage'), ...burn.page);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    this.use(this.sparks, burn, elapsed);
    gl.uniform1f(this.sparks.at('uSweep'), SWEEP_MS / 1000);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, SPARKS);
  }

  private use({ program, at }: Pass, burn: Burn, elapsed: number): void {
    const { gl } = this.stage;
    gl.useProgram(program);
    gl.uniform2f(at('uSize'), burn.width, burn.height);
    gl.uniform2f(at('uRow'), burn.row.width, burn.row.height);
    gl.uniform2f(at('uOrigin'), burn.origin.x, burn.origin.y);
    gl.uniform1f(at('uReach'), burn.reach);
    gl.uniform1f(at('uTime'), elapsed / 1000);
    gl.uniform2f(at('uSeed'), ...burn.seed);
  }
}

// Null where the GPU does not draw WebGL.
function createBurnRenderer(win: Window): RowEffectRenderer | null {
  const stage = createEffectStage(win, { depth: false, antialias: false }, [
    { vertex: FIRE_VERTEX, fragment: FIRE_FRAGMENT },
    { vertex: SPARK_VERTEX, fragment: SPARK_FRAGMENT }
  ]);
  return stage ? new BurnRenderer(win, stage) : null;
}

export { COVER_MS, END_MS, HEADROOM, createBurnRenderer };
