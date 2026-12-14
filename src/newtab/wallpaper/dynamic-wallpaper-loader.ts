import type { TidelineController } from './tideline-motion';

type DynamicWallpaperArt = typeof import('./dynamic-wallpaper-art');
const ART_URL = '/build/dynamic-wallpaper-art.js';

let art: DynamicWallpaperArt | undefined;
let pending: Promise<DynamicWallpaperArt> | undefined;

function loadDynamicWallpaperArt(): Promise<DynamicWallpaperArt> {
  // Both the classic head script and the New Tab module use the same bundled ES module.
  // Do not request it on tabs that neither use nor open the dynamic wallpaper picker.
  const load = () => import.meta.env.DEV ? import('./dynamic-wallpaper-art') :
    import(/* @vite-ignore */ ART_URL);
  pending ||= load().then((loaded) => { art = loaded; return loaded; }, (error: unknown) => {
    pending = undefined;
    throw error;
  });
  return pending;
}

const getDynamicWallpaperArt = (): DynamicWallpaperArt | undefined => art;

function createLazyTidelineController(document: Document, window: Window & typeof globalThis): TidelineController {
  let controller: TidelineController | undefined;
  return {
    update(conditions) {
      if (conditions && !controller) controller = art?.createTidelineController(document, window);
      controller?.update(conditions);
    },
    capture: () => controller?.capture() || '',
    getSampleUrl: () => controller?.getSampleUrl() || ''
  };
}

export { createLazyTidelineController, getDynamicWallpaperArt, loadDynamicWallpaperArt };
