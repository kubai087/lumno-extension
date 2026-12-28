import { getSamplerSize } from '../../domain/wallpaper-sampler-size';
import { createTidelineFauna } from './tideline-fauna';
import { TIDELINE_FRAGMENT_SHADER } from './tideline-shader';
import type { TidelineConditions } from './tideline-scene';

const COLOR_UNIFORMS = ['sky', 'middle', 'horizon', 'farSea', 'shallows', 'wetSand', 'drySand', 'sunlight'];
const VERTEX_SHADER = 'attribute vec2 corners; void main() { gl_Position = vec4(corners, 0., 1.); }';
const MIN_FRAME_GAP = 32;

// Whether a wallpaper effect draws the whole wallpaper over the scene, so its frames are never seen:
// CRT paints its own copy of the wallpaper on an opaque canvas above it.
function isCoveredByEffect(body: HTMLElement | null): boolean {
  return body?.getAttribute('data-wallpaper-effect') === 'crt';
}

function compile(gl: WebGLRenderingContext, type: number, source: string): WebGLShader {
  const shader = gl.createShader(type);
  if (!shader) throw new Error('Could not allocate a Tideline shader');
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const reason = gl.getShaderInfoLog(shader);
    gl.deleteShader(shader);
    throw new Error(reason || 'Could not compile the Tideline shader');
  }
  return shader;
}

function initializeCoast(gl: WebGLRenderingContext) {
  const program = gl.createProgram();
  const buffer = gl.createBuffer();
  const texture = gl.createTexture();
  if (!program || !buffer || !texture) throw new Error('Could not allocate Tideline resources');
  const vertex = compile(gl, gl.VERTEX_SHADER, VERTEX_SHADER);
  const fragment = compile(gl, gl.FRAGMENT_SHADER, TIDELINE_FRAGMENT_SHADER);
  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.deleteShader(vertex);
  gl.deleteShader(fragment);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    throw new Error(gl.getProgramInfoLog(program) || 'Could not link Tideline shaders');
  }
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const corners = gl.getAttribLocation(program, 'corners');
  gl.enableVertexAttribArray(corners);
  gl.vertexAttribPointer(corners, 2, gl.FLOAT, false, 0, 0);
  const noise = new Uint8Array(256 * 256);
  let seed = 95023;
  for (let i = 0; i < noise.length; i += 1) {
    seed = seed * 16807 % 2147483647;
    noise[i] = seed % 256;
  }
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, 256, 256, 0, gl.LUMINANCE, gl.UNSIGNED_BYTE, noise);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  const location = (name: string) => gl.getUniformLocation(program, name);
  const uniforms = {
    colors: COLOR_UNIFORMS.map(location),
    resolution: location('res'),
    seconds: location('seconds'),
    sunX: location('sunX'),
    sunY: location('sunY'),
    sunStrength: location('sunStrength'),
    tide: location('tide'),
    daylight: location('ambientDay')
  };
  function release(): void {
    gl.deleteTexture(texture);
    gl.deleteBuffer(buffer);
    gl.deleteProgram(program);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
  return { uniforms, release };
}

function createTidelineRenderer(document: Document, win: Window & typeof globalThis, onContextLost: () => void) {
  const canvas = document.createElement('canvas');
  const animals = document.createElement('canvas');
  const sample = document.createElement('canvas');
  const pen = animals.getContext('2d');
  const samplePen = sample.getContext('2d');
  if (!pen) return null;
  const context = canvas.getContext('webgl', { alpha: false, antialias: false, depth: false });
  if (!context) return null;
  const gl: WebGLRenderingContext = context;
  let coast: ReturnType<typeof initializeCoast>;
  try {
    coast = initializeCoast(gl);
  } catch {
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return null;
  }
  const { uniforms } = coast;
  const root = document.documentElement;
  const host = document.createElement('div');
  host.className = 'x-nt-wallpaper-tideline';
  host.setAttribute('aria-hidden', 'true');
  host.append(canvas, animals);
  const pointer = { active: false, x: 0, y: 0 };
  const fauna = createTidelineFauna(pen, pointer);
  const reduced = win.matchMedia('(prefers-reduced-motion: reduce)');
  const events = new win.AbortController();
  const subscriptions = { signal: events.signal };
  const preference = new win.MutationObserver(updatePlayback);
  let captureUrl = '';
  let seconds = 3;
  let frame = 0;
  let lastFrame: number | null = null;

  function draw(dt = 0): void {
    gl.uniform1f(uniforms.seconds, seconds);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    fauna.draw(seconds, dt);
  }

  function captureStill(): void {
    captureUrl = '';
    if (!samplePen || gl.isContextLost()) return;
    try {
      const size = getSamplerSize(canvas.width, canvas.height);
      sample.width = size.width;
      sample.height = size.height;
      // Read the frame just drawn, before the browser clears the WebGL back buffer.
      samplePen.drawImage(canvas, 0, 0, size.width, size.height);
      captureUrl = sample.toDataURL('image/webp', .9);
    } catch {
      // The palette-matched SVG is also used if the canvas cannot be read.
    }
  }

  function update(conditions: TidelineConditions): void {
    captureUrl = '';
    const width = Math.max(1, win.innerWidth);
    const height = Math.max(1, win.innerHeight);
    const scale = Math.min(win.devicePixelRatio || 1, 1.35, 1440 / width, 900 / height);
    const pixelWidth = Math.max(1, Math.round(width * scale));
    const pixelHeight = Math.max(1, Math.round(height * scale));
    if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
      canvas.width = animals.width = pixelWidth;
      canvas.height = animals.height = pixelHeight;
    }
    gl.viewport(0, 0, pixelWidth, pixelHeight);
    gl.uniform2f(uniforms.resolution, pixelWidth, pixelHeight);
    conditions.colors.forEach((color, index) => gl.uniform3f(uniforms.colors[index], color[0] / 255, color[1] / 255, color[2] / 255));
    gl.uniform1f(uniforms.sunX, conditions.sunX);
    gl.uniform1f(uniforms.sunY, conditions.sunY);
    gl.uniform1f(uniforms.sunStrength, conditions.sunStrength);
    gl.uniform1f(uniforms.tide, conditions.tide);
    gl.uniform1f(uniforms.daylight, conditions.daylight);
    fauna.setConditions(conditions);
    draw();
  }

  function tick(now: number): void {
    const elapsed = lastFrame === null ? 0 : now - lastFrame;
    if (lastFrame === null || elapsed >= MIN_FRAME_GAP) {
      const dt = Math.min(elapsed / 1000, .18);
      seconds += dt;
      draw(dt);
      lastFrame = now;
    }
    frame = win.requestAnimationFrame(tick);
  }

  function updatePlayback(): void {
    win.cancelAnimationFrame(frame);
    lastFrame = null;
    pointer.active = false;
    if (!document.hidden &&
        !reduced.matches &&
        root.getAttribute('data-lumno-motion-effects') !== 'off' &&
        !isCoveredByEffect(document.body)) {
      frame = win.requestAnimationFrame(tick);
    }
  }

  win.addEventListener('pointermove', (event) => {
    if (event.pointerType === 'touch') return;
    pointer.x = event.clientX / Math.max(1, win.innerWidth);
    pointer.y = event.clientY / Math.max(1, win.innerHeight);
    pointer.active = true;
  }, subscriptions);
  root.addEventListener('pointerleave', () => { pointer.active = false; }, subscriptions);
  win.addEventListener('blur', () => { pointer.active = false; }, subscriptions);
  document.addEventListener('visibilitychange', updatePlayback, subscriptions);
  reduced.addEventListener('change', updatePlayback, subscriptions);
  canvas.addEventListener('webglcontextlost', onContextLost, subscriptions);
  preference.observe(root, { attributes: true, attributeFilter: ['data-lumno-motion-effects'] });
  preference.observe(document.body, { attributes: true, attributeFilter: ['data-wallpaper-effect'] });
  document.body.append(host);
  root.setAttribute('data-wallpaper-tideline', '');
  updatePlayback();
  return {
    update,
    capture() {
      if (!captureUrl && !document.hidden) {
        draw();
        captureStill();
      }
      return captureUrl;
    },
    getSampleUrl: () => captureUrl,
    dispose() {
      win.cancelAnimationFrame(frame);
      events.abort();
      preference.disconnect();
      root.removeAttribute('data-wallpaper-tideline');
      host.remove();
      coast.release();
    }
  };
}

function createTidelineController(document: Document, win: Window & typeof globalThis) {
  let renderer: ReturnType<typeof createTidelineRenderer> = null;
  let previous: TidelineConditions | undefined;
  let unavailable = false;
  function dispose(): void {
    renderer?.dispose();
    renderer = null;
  }
  return {
    update(conditions?: TidelineConditions): void {
      if (conditions === previous) return;
      previous = conditions;
      if (!conditions) {
        dispose();
        unavailable = false;
        return;
      }
      if (unavailable || !document.body) return;
      try {
        renderer ||= createTidelineRenderer(document, win, () => {
          dispose();
          unavailable = true;
        });
        renderer?.update(conditions);
      } catch {
        dispose();
      }
      unavailable = !renderer;
    },
    capture: () => renderer?.capture() || '',
    getSampleUrl: () => renderer?.getSampleUrl() || ''
  };
}

export { createTidelineController, isCoveredByEffect };
export type TidelineController = ReturnType<typeof createTidelineController>;
