// Putting a wallpaper on screen: CSS-safe image URLs, waiting for images
// to decode, the cross-fade transition layer, and the visual refresh that
// applies the current wallpaper, overlay and effect.
import type { AdaptiveToneTarget } from '../wallpaper-adaptive-tone';
import type { PreloadObjectUrl, WallpaperEffectPreloadRuntime } from '../wallpaper-preload-types';
import { getWallpaperOverlayStopPercent } from './wallpaper-overlay';
import type { WallpaperOverlay } from './wallpaper-overlay';
import { clampNumber } from '../wallpaper-effect-pixels';
import type { WallpaperSources } from './wallpaper-sources';
import type { WallpaperItem } from './wallpaper-runtime-types';
import { readBootValue } from '../../../platform/boot-handoff';
import { NEWTAB_WALLPAPER_OVERLAY_STOPS } from '../wallpaper-options';
import type { WallpaperPanelView } from './panel-view';
import { afterNextPaint, waitForDocumentLoad } from './motion';
import { WALLPAPER_FILTER_TRANSITION_MS, WALLPAPER_VISUAL_TRANSITION_MS } from '../../dom/wallpaper-transition-layer';
import { createEventBus } from '../../../shared/state/events';
import type { WallpaperEffects } from '../../dom/wallpaper-effects';
import { getDynamicWallpaper } from '../dynamic-wallpapers';
import { getDynamicWallpaperArt, loadDynamicWallpaperArt } from '../dynamic-wallpaper-loader';
import type { DynamicWallpaper } from '../dynamic-wallpapers';
import type { DynamicWallpaperClock } from './dynamic-wallpaper-clock';
import type { TidelineController } from '../tideline-motion';

interface WallpaperVisualDeps extends
  Pick<WallpaperSources, 'isNetworkWallpaperImageUrl' | 'getDisplayedWallpaperImageUrl' | 'getWallpaperSample'> {
  document: Document;
  window: Window;
  // The page's own tone targets; the wallpaper button is added to them.
  getAdaptiveToneTargets?: () => ReadonlyArray<AdaptiveToneTarget | null | undefined>;
  chrome: { runtime?: { getURL?: (path: string) => string } } | null | undefined;
  windowObj: Window & typeof globalThis;
  wallpaperNetworkImageStates: Map<string, 'loaded' | 'failed'>;
  wallpaperEffectPreload: WallpaperEffectPreloadRuntime | null;
  overlay: Pick<WallpaperOverlay, 'getResolvedMode' | 'getOpacityForCurrentMode'>;
  panelView: WallpaperPanelView;
  wallpaperEffects: Pick<WallpaperEffects, 'refresh'>;
  getDynamicClock(): DynamicWallpaperClock | undefined;
  tideline: TidelineController;
  getDynamicPreview(): DynamicWallpaper | null;
}

interface WallpaperVisualEvents {
  // A wallpaper change has settled on screen: its tones can be sampled.
  settled: null;
}

function createWallpaperVisual(deps: WallpaperVisualDeps) {
  const {
    wallpaperEffects,
    getDynamicClock,
    tideline,
    getDynamicPreview,
    panelView,
    overlay,
    document,
    window,
    getAdaptiveToneTargets,
    chrome,
    windowObj,
    isNetworkWallpaperImageUrl,
    wallpaperNetworkImageStates,
    getDisplayedWallpaperImageUrl,
    getWallpaperSample,
    wallpaperEffectPreload
  } = deps;
  const events = createEventBus<WallpaperVisualEvents>();


  const WALLPAPER_VISUAL_REFRESH_DELAY_MS = 80;
  const WALLPAPER_IMAGE_READY_CACHE_LIMIT = 8;
  const WALLPAPER_NETWORK_IMAGE_TIMEOUT_MS = 8000;
  let wallpaperVisualRefreshTimer = 0;
  const wallpaperImageReadyCache = new Map<string, Promise<void>>();

  function getViewportSize(): { width: number; height: number } {
    const docEl = document.documentElement;
    return {
      width: Math.max(1, window.innerWidth || (docEl ? docEl.clientWidth : 0) || 1),
      height: Math.max(1, window.innerHeight || (docEl ? docEl.clientHeight : 0) || 1)
    };
  }

  function getWallpaperOverlayAlphaAtViewportY(viewportY: number): number {
    const mode = overlay.getResolvedMode();
    const stops = NEWTAB_WALLPAPER_OVERLAY_STOPS[mode] || NEWTAB_WALLPAPER_OVERLAY_STOPS.light;
    const opacity = overlay.getOpacityForCurrentMode();
    const topAlpha = getWallpaperOverlayStopPercent(stops.top, opacity) / 100;
    const midAlpha = getWallpaperOverlayStopPercent(stops.mid, opacity) / 100;
    const bottomAlpha = getWallpaperOverlayStopPercent(stops.bottom, opacity) / 100;
    const viewport = getViewportSize();
    const position = clampNumber(viewportY / viewport.height, 0, 1);
    if (position <= 0.42) {
      return topAlpha + ((midAlpha - topAlpha) * (position / 0.42));
    }
    return midAlpha + ((bottomAlpha - midAlpha) * ((position - 0.42) / 0.58));
  }

  function getWallpaperAdaptiveToneTargets(): Array<AdaptiveToneTarget | null | undefined> {
    const externalTargets = typeof getAdaptiveToneTargets === 'function'
      ? getAdaptiveToneTargets()
      : [];
    const targets = (externalTargets || []).slice();
    targets.push({
      element: panelView.button,
      sampleElement: panelView.button,
      minWidth: 54,
      minHeight: 54,
      iconButton: true
    });
    return targets;
  }

  function refreshWallpaperEffects(animate: boolean): Promise<void> {
    if (wallpaperEffects) {
      return wallpaperEffects.refresh(animate ? undefined : { immediate: true, animate: false });
    }
    return Promise.resolve();
  }

  function getRuntimeAssetUrl(path: unknown): string {
    const value = String(path || '').trim();
    if (!value) {
      return '';
    }
    if (chrome && chrome.runtime && typeof chrome.runtime.getURL === 'function') {
      return chrome.runtime.getURL(value);
    }
    return `../../${value}`;
  }

  function getCssUrlValue(url: unknown): string {
    const safe = String(url || '')
      .replace(/\\/g, '\\\\')
      .replace(/"/g, '\\"')
      .replace(/\n/g, '')
      .replace(/\r/g, '');
    return safe ? `url("${safe}")` : 'none';
  }

  // Uploads and cached photos reach CSS as a blob URL rather than their data URL. Every style
  // recalculation re-reads the whole value of --x-nt-wallpaper-image, so a megabyte-long data URL
  // there costs ~10ms per recalc while the page builds; and Chrome drops a custom property longer
  // than 2 MB, which uploads stored before that was capped can exceed. Matches wallpaper-preload.ts.
  const WALLPAPER_CSS_INLINE_URL_MAX_LENGTH = 32 * 1024;
  let wallpaperCssObjectUrl: PreloadObjectUrl = { source: '', url: '' };

  function dataUrlToObjectUrl(dataUrl: string): string {
    const comma = dataUrl.indexOf(',');
    const meta = dataUrl.slice(5, comma);
    const isBase64 = /;base64$/i.test(meta);
    const type = meta.replace(/;base64$/i, '') || 'application/octet-stream';
    const payload = dataUrl.slice(comma + 1);
    let bytes: Uint8Array<ArrayBuffer>;
    if (isBase64 && typeof Uint8Array.fromBase64 === 'function') {
      bytes = Uint8Array.fromBase64(payload);
    } else if (isBase64) {
      const binary = windowObj.atob(payload);
      bytes = new Uint8Array(binary.length);
      for (let index = 0; index < binary.length; index += 1) {
        bytes[index] = binary.charCodeAt(index);
      }
    } else {
      bytes = new TextEncoder().encode(decodeURIComponent(payload));
    }
    return windowObj.URL.createObjectURL(new windowObj.Blob([bytes], { type }));
  }

  function revokeWallpaperCssObjectUrl(url: string): void {
    if (!url) {
      return;
    }
    // A transition layer may still be fading the old image out; free it once that is done.
    windowObj.setTimeout(() => windowObj.URL.revokeObjectURL(url),
      Math.max(WALLPAPER_VISUAL_TRANSITION_MS, WALLPAPER_FILTER_TRANSITION_MS) + 1000);
  }

  function releaseWallpaperCssObjectUrl(): void {
    const previous = wallpaperCssObjectUrl.url;
    wallpaperCssObjectUrl = { source: '', url: '' };
    revokeWallpaperCssObjectUrl(previous);
  }

  // A dynamic scene paints CSS rather than an image URL, so no object URL this page or the preload
  // holds is on screen any more. A preview keeps them: the chosen image returns when it ends.
  function releaseUnusedWallpaperCssObjectUrls(): void {
    const preloaded = takePreloadedCssObjectUrl();
    releaseWallpaperCssObjectUrl();
    revokeWallpaperCssObjectUrl(preloaded?.url || '');
  }

  function getCssSafeWallpaperUrl(url: unknown): string {
    const value = String(url || '');
    if (wallpaperCssObjectUrl.source && wallpaperCssObjectUrl.source === value) {
      return wallpaperCssObjectUrl.url;
    }
    // The preload may have painted this image through its own blob URL already; keeping that URL
    // means the background never swaps to a second, still undecoded copy. Otherwise it is released
    // like any URL this page no longer shows.
    const preloaded = takePreloadedCssObjectUrl();
    if (preloaded) {
      releaseWallpaperCssObjectUrl();
      wallpaperCssObjectUrl = preloaded;
      if (preloaded.source === value) {
        return preloaded.url;
      }
    }
    const tooLong = value.startsWith('data:') && value.length > WALLPAPER_CSS_INLINE_URL_MAX_LENGTH;
    if (!tooLong || !windowObj.URL || typeof windowObj.URL.createObjectURL !== 'function') {
      releaseWallpaperCssObjectUrl();
      return value;
    }
    let objectUrl = '';
    try {
      objectUrl = dataUrlToObjectUrl(value);
    } catch {
      releaseWallpaperCssObjectUrl();
      return value;
    }
    releaseWallpaperCssObjectUrl();
    wallpaperCssObjectUrl = { source: value, url: objectUrl };
    return objectUrl;
  }

  // The preload decoded the small copy of the wallpaper it painted; the first sample uses that
  // image. Taken once, so the page does not keep it alive after the wallpaper changes.
  function takePreloadedDecodedImage(url: string): Promise<HTMLImageElement | null> | null {
    const wallpaperPreload = readBootValue('wallpaperPreload');
    const decoded = wallpaperPreload && wallpaperPreload.decodedImage;
    if (!wallpaperPreload || !decoded) {
      return null;
    }
    wallpaperPreload.decodedImage = null;
    return decoded.url === url && decoded.ready && typeof decoded.ready.then === 'function'
      ? decoded.ready
      : null;
  }

  function takePreloadedCssObjectUrl(): PreloadObjectUrl | null {
    const wallpaperPreload = readBootValue('wallpaperPreload');
    const handed = wallpaperPreload && wallpaperPreload.cssObjectUrl;
    if (!wallpaperPreload || !handed || !handed.source || !handed.url) {
      return null;
    }
    wallpaperPreload.cssObjectUrl = null;
    return { source: String(handed.source), url: String(handed.url) };
  }

  function cacheWallpaperImageReady(url: string, promise: Promise<void>): void {
    if (!url || !promise) {
      return;
    }
    if (wallpaperImageReadyCache.has(url)) {
      wallpaperImageReadyCache.delete(url);
    }
    wallpaperImageReadyCache.set(url, promise);
    while (wallpaperImageReadyCache.size > WALLPAPER_IMAGE_READY_CACHE_LIMIT) {
      const firstKey = wallpaperImageReadyCache.keys().next().value;
      if (firstKey === undefined) {
        break;
      }
      wallpaperImageReadyCache.delete(firstKey);
    }
  }

  function waitForWallpaperImageReady(url: unknown): Promise<void> {
    const imageUrl = String(url || '').trim();
    if (!imageUrl) {
      return Promise.resolve();
    }
    const cached = wallpaperImageReadyCache.get(imageUrl);
    if (cached) {
      return cached;
    }
    const isNetwork = isNetworkWallpaperImageUrl(imageUrl);
    const load = () => new Promise<void>((resolve) => {
      const image = new Image();
      let timer = 0;
      let settled = false;
      const finish = (loaded: boolean) => {
        if (settled) {
          return;
        }
        settled = true;
        window.clearTimeout(timer);
        if (isNetwork) {
          wallpaperNetworkImageStates.set(imageUrl, loaded ? 'loaded' : 'failed');
        }
        resolve();
      };
      if (isNetwork) {
        timer = window.setTimeout(() => {
          finish(false);
          image.src = '';
        }, WALLPAPER_NETWORK_IMAGE_TIMEOUT_MS);
      }
      image.decoding = 'async';
      image.onload = () => {
        if (typeof image.decode === 'function') {
          image.decode().then(() => finish(true)).catch(() => finish(true));
          return;
        }
        finish(true);
      };
      image.onerror = () => finish(false);
      image.src = imageUrl;
    });
    const promise = isNetwork ? waitForDocumentLoad(document, window).then(load) : load();
    cacheWallpaperImageReady(imageUrl, promise);
    return promise;
  }

  // Network images start after the page has loaded, so they never hold the tab's spinner.
  let visualSeq = 0;
  let appliedVisual = { url: '', id: '' };
  let appliedWallpaper: WallpaperItem | null = null;
  let paintedDynamic: DynamicWallpaper | null = null;
  let dynamicSampleUrl = '';
  let dynamicClock: DynamicWallpaperClock | undefined;
  let artworkReady: Promise<void> | undefined;

  function refreshDynamicVisual(): void {
    if (!paintedDynamic) return;
    const frame = dynamicClock?.getFrame();
    if (!frame || frame.sampleUrl === dynamicSampleUrl) return;
    dynamicSampleUrl = frame.sampleUrl;
    const root = document.documentElement;
    root.style.setProperty('--x-nt-wallpaper-image', frame.background);
    getDynamicWallpaperArt()?.applyDynamicWallpaperMotion(root, frame.motion);
    tideline.update(frame.tideline);
    wallpaperEffectPreload?.updateSource(paintedDynamic, frame.sampleUrl, null);
    scheduleWallpaperVisualRefresh(visualSeq, false);
  }

  function applyWallpaperVisualState(wallpaper: WallpaperItem | null | undefined): string {
    const imageUrl = wallpaper ? getDisplayedWallpaperImageUrl(wallpaper) : '';
    appliedWallpaper = wallpaper || null;
    appliedVisual = { url: imageUrl, id: wallpaper?.id || '' };
    paintWallpaper();
    return imageUrl;
  }

  function refreshDynamicPreview(): void {
    if (!getDynamicPreview()) dynamicClock?.setPreviewMinute(null);
    paintWallpaper();
    scheduleWallpaperVisualRefresh(visualSeq, false);
  }

  async function waitForDynamicWallpaperReady(): Promise<void> {
    await artworkReady;
    const frame = dynamicClock?.getFrame();
    if (!frame?.waitForDecode) return;
    const preload = readBootValue('wallpaperPreload');
    if (preload?.initialImageUrl === frame.sampleUrl && preload.visualReady) {
      await preload.visualReady;
      return;
    }
    await waitForWallpaperImageReady(frame.sampleUrl);
  }

  function paintWallpaper(): void {
    const target = document.documentElement;
    const preview = getDynamicPreview();
    const wallpaper = preview || appliedWallpaper;
    const imageUrl = preview ? '' : appliedVisual.url;
    const wallpaperPreload = readBootValue('wallpaperPreload');
    if (wallpaperPreload && typeof wallpaperPreload === 'object') {
      // A copy the preload is still reading must not paint over the runtime's choice.
      wallpaperPreload.runtimeApplied = true;
    }
    const scene = getDynamicWallpaper(wallpaper?.id);
    if (scene && !dynamicClock) {
      dynamicClock = getDynamicClock();
      if (!dynamicClock) {
        artworkReady ??= loadDynamicWallpaperArt().then(() => {
          paintWallpaper();
          scheduleWallpaperVisualRefresh(visualSeq, false);
        }).catch(() => {}).finally(() => { artworkReady = undefined; });
        return;
      }
      dynamicClock.store.subscribe(refreshDynamicVisual);
    }
    if (scene !== paintedDynamic) {
      const hadDynamic = Boolean(paintedDynamic);
      paintedDynamic = null;
      dynamicClock?.setWallpaper(scene);
      paintedDynamic = scene;
      if (scene && !hadDynamic) window.addEventListener('resize', refreshDynamicVisual);
      else if (!scene) window.removeEventListener('resize', refreshDynamicVisual);
    }
    const frame = dynamicClock?.getFrame();
    dynamicSampleUrl = frame?.sampleUrl || '';
    if (frame && !preview) {
      releaseUnusedWallpaperCssObjectUrls();
    }
    if (target) {
      getDynamicWallpaperArt()?.applyDynamicWallpaperMotion(target, frame?.motion);
      tideline.update(frame?.tideline);
      target.style.setProperty('--x-nt-wallpaper-image',
        frame?.background || (imageUrl ? getCssUrlValue(getCssSafeWallpaperUrl(imageUrl)) : 'none'));
      target.style.setProperty('--x-nt-wallpaper-size', 'cover');
      target.style.setProperty('--x-nt-wallpaper-position', 'center center');
      target.setAttribute('data-wallpaper-active', wallpaper ? 'true' : 'false');
    }
    if (document.body) {
      document.body.setAttribute('data-wallpaper-active', wallpaper ? 'true' : 'false');
    }
    if (wallpaperEffectPreload && typeof wallpaperEffectPreload.updateSource === 'function') {
      wallpaperEffectPreload.updateSource(wallpaper, tideline.getSampleUrl() || dynamicSampleUrl || imageUrl,
        wallpaper ? getWallpaperSample(wallpaper) : null);
    }
  }

  function runWallpaperVisualRefresh(seq: number, animate: boolean): void {
    if (seq !== visualSeq) {
      return;
    }
    const captured = tideline.capture();
    if (captured && paintedDynamic) wallpaperEffectPreload?.updateSource(paintedDynamic, captured, null);
    events.emit('settled', null);
    void refreshWallpaperEffects(animate);
  }

  // Starts showing another wallpaper; returns its token. A change started
  // later supersedes it.
  function beginVisualChange(): number {
    visualSeq += 1;
    return visualSeq;
  }

  function isLatestVisualChange(seq: number): boolean {
    return seq === visualSeq;
  }

  // The selected wallpaper, even while a temporary preview covers it.
  function getAppliedVisual(): { url: string; id: string } {
    return appliedVisual;
  }

  function scheduleWallpaperVisualRefresh(seq: number, animate = true): void {
    if (wallpaperVisualRefreshTimer) {
      window.clearTimeout(wallpaperVisualRefreshTimer);
      wallpaperVisualRefreshTimer = 0;
    }
    wallpaperVisualRefreshTimer = window.setTimeout(() => {
      wallpaperVisualRefreshTimer = 0;
      afterNextPaint(window, () => runWallpaperVisualRefresh(seq, animate));
    }, WALLPAPER_VISUAL_REFRESH_DELAY_MS);
  }

  return {
    events,
    getWallpaperOverlayAlphaAtViewportY,
    getWallpaperAdaptiveToneTargets,
    getRuntimeAssetUrl,
    takePreloadedDecodedImage,
    waitForWallpaperImageReady,
    applyWallpaperVisualState,
    refreshDynamicPreview,
    waitForDynamicWallpaperReady,
    beginVisualChange,
    isLatestVisualChange,
    getAppliedVisual,
    scheduleWallpaperVisualRefresh
  };
}

type WallpaperVisual = ReturnType<typeof createWallpaperVisual>;

export { createWallpaperVisual };
export type { WallpaperVisual, WallpaperVisualDeps };
