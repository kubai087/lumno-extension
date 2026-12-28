// What the effects on a leaving row share: one offscreen WebGL2 context, a
// canvas the size of what is drawn, whose finished frames are handed to each
// row's own canvas without a copy. Nothing runs while no row leaves.

interface RowEffectRenderer {
  // Undefined when the shaders are not ready or enough rows leave already.
  play(canvas: HTMLCanvasElement): (() => void) | undefined;
}

// One row's effect. Lengths are in CSS pixels, times in milliseconds.
interface StageRun {
  width: number;
  height: number;
  endMs: number;
  draw(elapsed: number): void;
  // Frees what the run alone used.
  release?(): void;
}

interface ActiveRun extends StageRun {
  target: ImageBitmapRenderingContext;
  // The first frame's time, which is also when the row's CSS animations start.
  start: number;
}

const MAX_RUNS = 3;
const MAX_SCALE = 1.5;
// How often, and how many times at most, it looks whether the programs are ready.
const READY_CHECK_MS = 30;
const READY_CHECKS = 60;

interface ProgramSource {
  vertex: string;
  fragment: string;
}

function startProgram(gl: WebGL2RenderingContext, { vertex, fragment }: ProgramSource): WebGLProgram {
  const program = gl.createProgram();
  ([[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const).forEach(([type, source]) => {
    const shader = gl.createShader(type);
    if (!shader) return;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  });
  gl.linkProgram(program);
  return program;
}

type UniformLookup = (name: string) => WebGLUniformLocation | null;

// Looks each uniform up once.
function createUniforms(gl: WebGL2RenderingContext, program: WebGLProgram): UniformLookup {
  const known = new Map<string, WebGLUniformLocation | null>();
  return (name) => {
    if (!known.has(name)) known.set(name, gl.getUniformLocation(program, name));
    return known.get(name) ?? null;
  };
}

function readColor(value: string): [number, number, number] {
  const [red = 255, green = 255, blue = 255] = (value.match(/[\d.]+/g) || []).map(Number);
  return [red / 255, green / 255, blue / 255];
}

function getScale(win: Window): number {
  return Math.min(MAX_SCALE, win.devicePixelRatio || 1);
}

class EffectStage {
  readonly gl: WebGL2RenderingContext;
  readonly programs: readonly WebGLProgram[];
  private readonly win: Window;
  private readonly surface: OffscreenCanvas;
  // COMPLETION_STATUS_KHR where the browser compiles shaders on the side.
  private readonly completion: number;
  private linked = false;
  private runs: ActiveRun[] = [];
  private frame = 0;

  constructor(win: Window, surface: OffscreenCanvas, gl: WebGL2RenderingContext, programs: readonly WebGLProgram[]) {
    this.win = win;
    this.surface = surface;
    this.gl = gl;
    this.programs = programs;
    const parallel = gl.getExtension('KHR_parallel_shader_compile');
    this.completion = parallel ? parallel.COMPLETION_STATUS_KHR : 0;
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    // Sends the programs to the compiler now; with no frame drawn yet, nothing else would.
    gl.flush();
    this.warmUp(READY_CHECKS);
  }

  // Never waits for a compiler: a program still being built counts as missing.
  isFree(): boolean {
    const { gl, programs, completion } = this;
    if (this.runs.length >= MAX_RUNS || gl.isContextLost()) return false;
    this.linked ||= (!completion || programs.every((program) => gl.getProgramParameter(program, completion)))
      && programs.every((program) => gl.getProgramParameter(program, gl.LINK_STATUS));
    return this.linked;
  }

  // The GPU finishes a program only with the first thing it draws. Each draws
  // once unseen, so that this does not hold up the first row that leaves.
  private warmUp(checks: number): void {
    const { gl, programs } = this;
    if (this.runs.length || gl.isContextLost()) return;
    if (!this.isFree()) {
      if (checks) this.win.setTimeout(() => this.warmUp(checks - 1), READY_CHECK_MS);
      return;
    }
    programs.forEach((program) => {
      gl.useProgram(program);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    });
    gl.flush();
  }

  play(target: ImageBitmapRenderingContext, run: StageRun): () => void {
    const active: ActiveRun = { ...run, target, start: 0 };
    this.runs.push(active);
    this.frame ||= this.win.requestAnimationFrame(this.draw);
    return () => this.stop(active);
  }

  private stop(run: ActiveRun): void {
    if (!this.runs.includes(run)) return;
    run.release?.();
    this.runs = this.runs.filter((item) => item !== run);
    if (!this.runs.length) {
      this.win.cancelAnimationFrame(this.frame);
      this.frame = 0;
    }
  }

  private readonly draw = (now: number): void => {
    this.runs.forEach((run) => {
      run.start ||= now;
      this.drawRun(run, now - run.start);
    });
    this.runs.filter((run) => now - run.start >= run.endMs).forEach((run) => run.release?.());
    this.runs = this.runs.filter((run) => now - run.start < run.endMs);
    this.frame = this.runs.length ? this.win.requestAnimationFrame(this.draw) : 0;
  };

  private drawRun(run: ActiveRun, elapsed: number): void {
    const { gl, surface } = this;
    if (gl.isContextLost()) return;
    const scale = getScale(this.win);
    const width = Math.ceil(run.width * scale);
    const height = Math.ceil(run.height * scale);
    if (surface.width !== width || surface.height !== height) {
      surface.width = width;
      surface.height = height;
      gl.viewport(0, 0, width, height);
    }
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    if (elapsed < run.endMs) run.draw(elapsed);
    run.target.transferFromImageBitmap(surface.transferToImageBitmap());
  }
}

// Null where the GPU does not draw WebGL.
function createEffectStage(
  win: Window,
  options: { depth: boolean; antialias: boolean },
  sources: readonly ProgramSource[]
): EffectStage | null {
  if (typeof OffscreenCanvas !== 'function') return null;
  const surface = new OffscreenCanvas(1, 1);
  const gl = surface.getContext('webgl2', {
    ...options,
    stencil: false,
    failIfMajorPerformanceCaveat: true,
    powerPreference: 'low-power'
  });
  return gl ? new EffectStage(win, surface, gl, sources.map((source) => startProgram(gl, source))) : null;
}

export { MAX_RUNS, createEffectStage, createUniforms, getScale, readColor };
export type { EffectStage, RowEffectRenderer, UniformLookup };
