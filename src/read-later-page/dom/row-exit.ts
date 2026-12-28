// Plays the chosen effect on a removed page's row. An effect and its shaders
// load once the list is there, off the page's initial route; until it is
// ready, and where the GPU does not draw, a row only fades.
import type { ReadLaterRemovalEffect } from '../../domain/settings/read-later';
import type { RowEffectRenderer } from './effect-stage';

const LOADERS: Record<ReadLaterRemovalEffect, (win: Window) => Promise<RowEffectRenderer | null>> = {
  burn: (win) => import('./burn-renderer').then(({ createBurnRenderer }) => createBurnRenderer(win)),
  peel: (win) => import('./peel-renderer').then(({ createPeelRenderer }) => createPeelRenderer(win))
};

class RowExit {
  private readonly win: Window;
  private readonly getEffect: () => ReadLaterRemovalEffect;
  // Null while an effect loads, and for good when it cannot be drawn.
  private readonly renderers = new Map<ReadLaterRemovalEffect, RowEffectRenderer | null>();

  constructor(win: Window, getEffect: () => ReadLaterRemovalEffect) {
    this.win = win;
    this.getEffect = getEffect;
  }

  readonly prepare = (): void => {
    const effect = this.getEffect();
    if (this.renderers.has(effect)) return;
    this.renderers.set(effect, null);
    LOADERS[effect](this.win).then((renderer) => {
      this.renderers.set(effect, renderer);
    }).catch(() => {
      // Rows fade without the chunk.
    });
  };

  // Plays on the row the canvas lies in, and marks the canvas so that
  // read-later.css times the row by the effect. Returns what stops it, or
  // nothing when there is none.
  readonly play = (canvas: HTMLCanvasElement): (() => void) | undefined => {
    if (this.win.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;
    const effect = this.getEffect();
    const stop = this.renderers.get(effect)?.play(canvas);
    if (stop) canvas.dataset.effect = effect;
    return stop;
  };
}

export { RowExit };
