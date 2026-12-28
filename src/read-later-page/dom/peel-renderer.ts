// The peeling effect: the row comes off like a sticker, from the corner by its
// Done button, shows its coloured back, lets go and flies away.
import { createEffectStage, createUniforms, getScale, readColor } from './effect-stage';
import type { EffectStage, RowEffectRenderer, UniformLookup } from './effect-stage';
import { BEND_RADIUS, CELL, PART_COVER, PART_SHADOW, PART_SHEET, PEEL_FRAGMENT, PEEL_VERTEX, WIDE_RADIUS } from './peel-shaders';
import { drawRowPicture } from './row-picture';
import type { Rgb } from './row-picture';

type Vector = [number, number, number];

// Lengths are in CSS pixels.
interface Peel {
  size: { width: number; height: number };
  row: { left: number; top: number; width: number; height: number };
  reach: number;
  page: Rgb;
  back: Rgb;
  picture: WebGLTexture;
  // The sheet's centre when it lets go, and how fast it moves then.
  pivot: Vector;
  velocity: Vector;
}

// In milliseconds. The sheet lets go at PEEL_MS. read-later.css hides the row
// between PEEL_MS and COVER_MS and folds it after COVER_MS, when nothing here
// covers the page any more.
const PEEL_MS = 400;
const COVER_MS = 425;
const END_MS = 660;
const FADE_FROM_MS = 450;

// Room for the loose sheet: above the row, and below it, where it hangs down
// by a part of the row's width.
const ROOM_ABOVE = 60;
const ROOM_BELOW = 0.75;
const MAX_ROOM_BELOW = 480;
// The way the bend travels: along the row, a little downwards.
const DIR_LENGTH = Math.hypot(1, 0.42);
const DIR = [-1 / DIR_LENGTH, 0.42 / DIR_LENGTH] as const;
const DRAG = 5;
const GRAVITY = 1500;
// The back where the page has no icon to take a colour from.
const DEFAULT_BACK: Rgb = [0.38, 0.62, 0.98];

// The line starts slowly and speeds up as the last of the row comes off, so
// the sheet is still moving when it lets go.
function getBend(elapsed: number, reach: number): { fold: number; bend: number } {
  const part = Math.min(1, elapsed / PEEL_MS);
  const eased = part * part * (1.6 - 0.6 * part);
  return { fold: reach * eased, bend: 1.3 + 0.7 * eased };
}

// Where a point e past the line is: along the way it travels, and its height.
// The same curve as in the vertex shader.
function getPoint(fold: number, e: number, bend: number): [number, number] {
  if (e <= 0) return [fold - e, 0];
  const arc = BEND_RADIUS * bend;
  if (e < arc) return [fold - BEND_RADIUS * Math.sin(e / BEND_RADIUS), BEND_RADIUS * (1 - Math.cos(e / BEND_RADIUS))];
  const wide = bend + (e - arc) / WIDE_RADIUS;
  return [
    fold - BEND_RADIUS * Math.sin(bend) - WIDE_RADIUS * (Math.sin(wide) - Math.sin(bend)),
    BEND_RADIUS * (1 - Math.cos(bend)) + WIDE_RADIUS * (Math.cos(bend) - Math.cos(wide))
  ];
}

// The sheet's centre, from the row's, averaged over its length.
function getCentre(elapsed: number, width: number, height: number, reach: number): Vector {
  const { fold, bend } = getBend(elapsed, reach);
  const steps = 48;
  const sum: Vector = [0, 0, 0];
  for (let index = 0; index < steps; index += 1) {
    const x = (index + 0.5) / steps * width;
    const s = (x - width) * DIR[0] + height / 2 * DIR[1];
    const [along, up] = getPoint(fold, fold - s, bend);
    sum[0] += (x + DIR[0] * (along - s) - width / 2) / steps;
    sum[1] += DIR[1] * (along - s) / steps;
    sum[2] += up / steps;
  }
  return sum;
}

function createPicture(gl: WebGL2RenderingContext, source: HTMLCanvasElement): WebGLTexture {
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
  return texture;
}

class PeelRenderer implements RowEffectRenderer {
  private readonly win: Window;
  private readonly stage: EffectStage;
  private readonly at: UniformLookup;

  constructor(win: Window, stage: EffectStage) {
    this.win = win;
    this.stage = stage;
    this.at = createUniforms(stage.gl, stage.programs[0]);
    // The first picture is slow to draw; drawn now, it does not hold up a click.
    const row = win.document.querySelector('.x-lumno-read-later__row');
    if (row) drawRowPicture(win, row, getScale(win));
  }

  // The canvas is fixed over the page's whole width, so that the sheet can
  // leave the row and the list does not scroll for it.
  play(canvas: HTMLCanvasElement): (() => void) | undefined {
    const row = canvas.parentElement;
    if (!row || !this.stage.isFree()) return undefined;
    const drawn = drawRowPicture(this.win, row, getScale(this.win));
    const target = drawn ? canvas.getContext('bitmaprenderer') : null;
    if (!drawn || !target) return undefined;
    const { gl } = this.stage;
    const { left, top, width, height } = row.getBoundingClientRect();
    const reach = height * DIR[1] - width * DIR[0];
    const pivot = getCentre(PEEL_MS, width, height, reach);
    const before = getCentre(PEEL_MS - 4, width, height, reach);
    const peel: Peel = {
      size: { width: this.win.document.documentElement.clientWidth, height: ROOM_ABOVE + height + Math.min(MAX_ROOM_BELOW, Math.ceil(width * ROOM_BELOW)) },
      row: { left, top: ROOM_ABOVE, width, height },
      reach,
      page: readColor(this.win.getComputedStyle(this.win.document.body).backgroundColor),
      back: drawn.tint || DEFAULT_BACK,
      picture: createPicture(gl, drawn.canvas),
      pivot,
      velocity: [(pivot[0] - before[0]) / 0.004, (pivot[1] - before[1]) / 0.004, (pivot[2] - before[2]) / 0.004]
    };
    canvas.style.top = `${top - ROOM_ABOVE}px`;
    canvas.style.height = `${peel.size.height}px`;
    return this.stage.play(target, {
      ...peel.size,
      endMs: END_MS,
      draw: (elapsed) => this.draw(peel, elapsed),
      release: () => gl.deleteTexture(peel.picture)
    });
  }

  private draw(peel: Peel, elapsed: number): void {
    const { stage: { gl, programs }, at } = this;
    const { row, velocity } = peel;
    const { fold, bend } = getBend(elapsed, peel.reach);
    // Let go, the sheet is slowed by the air, falls and turns.
    const free = Math.max(0, elapsed - PEEL_MS) / 1000;
    const glide = (1 - Math.exp(-DRAG * free)) / DRAG;
    const left = 1 - Math.min(1, Math.max(0, (elapsed - FADE_FROM_MS) / (END_MS - FADE_FROM_MS)));
    const columns = Math.ceil(row.width / CELL);
    const rows = Math.ceil(row.height / CELL);
    gl.useProgram(programs[0]);
    gl.bindTexture(gl.TEXTURE_2D, peel.picture);
    gl.uniform2f(at('uSize'), peel.size.width, peel.size.height);
    gl.uniform4f(at('uRow'), row.left, row.top, row.width, row.height);
    gl.uniform2f(at('uStart'), row.width, 0);
    gl.uniform2f(at('uDir'), ...DIR);
    gl.uniform1f(at('uFold'), fold);
    gl.uniform1f(at('uBend'), bend);
    gl.uniform2i(at('uGrid'), columns, rows);
    gl.uniform2f(at('uPivot'), peel.pivot[0], peel.pivot[1]);
    gl.uniform3f(at('uShift'), velocity[0] * glide, velocity[1] * glide + GRAVITY / DRAG * (free - glide), velocity[2] * glide);
    gl.uniform1f(at('uTurn'), 2.4 * glide);
    gl.uniform3f(at('uPage'), ...peel.page);
    gl.uniform3f(at('uBack'), ...peel.back);
    gl.uniform1f(at('uFade'), left * left);
    gl.disable(gl.DEPTH_TEST);
    (elapsed < COVER_MS ? [PART_COVER, PART_SHADOW, PART_SHEET] : [PART_SHADOW, PART_SHEET]).forEach((part) => {
      if (part === PART_SHEET) gl.enable(gl.DEPTH_TEST);
      gl.uniform1i(at('uPart'), part);
      gl.drawArrays(gl.TRIANGLES, 0, columns * rows * 6);
    });
  }
}

// Null where the GPU does not draw WebGL.
function createPeelRenderer(win: Window): RowEffectRenderer | null {
  const stage = createEffectStage(win, { depth: true, antialias: true }, [{ vertex: PEEL_VERTEX, fragment: PEEL_FRAGMENT }]);
  return stage ? new PeelRenderer(win, stage) : null;
}

export { COVER_MS, END_MS, createPeelRenderer };
