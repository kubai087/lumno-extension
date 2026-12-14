import { createStore } from '../../../shared/state/store';
import { getLocalWallpaperMinute, MINUTES_PER_DAY } from '../dynamic-wallpapers';
import type { DynamicWallpaper, DynamicWallpaperFrame } from '../dynamic-wallpapers';
import type { renderDynamicWallpaper } from '../dynamic-wallpaper-art';

// Owns the clock and temporary slider value for one New Tab. The slider value
// belongs to the open time preview, not to one wallpaper: it carries over while
// the preview moves between dynamic wallpapers, and the preview clears it on close.
function createDynamicWallpaperClock(document: Document, window: Window, render: typeof renderDynamicWallpaper) {
  const store = createStore({ minute: getLocalWallpaperMinute(), previewing: false });
  let wallpaper: DynamicWallpaper | null = null;
  let preview: number | null = null;
  let timer = 0;
  let frameCache: { width: number; height: number; frame: DynamicWallpaperFrame } | null = null;

  function refresh(now: Date): void {
    const minute = preview ?? getLocalWallpaperMinute(now);
    if (minute !== store.getSnapshot().minute) frameCache = null;
    store.setState({ minute, previewing: preview !== null });
  }

  function reschedule(): void {
    window.clearTimeout(timer);
    timer = 0;
    if (!wallpaper) return;
    const now = new Date();
    refresh(now);
    if (!document.hidden && preview === null) {
      timer = window.setTimeout(reschedule, 60_000 - now.getSeconds() * 1000 - now.getMilliseconds());
    }
  }

  function setWallpaper(next: DynamicWallpaper | null): void {
    if (next === wallpaper) return;
    const wasActive = Boolean(wallpaper);
    wallpaper = next;
    frameCache = null;
    if (next && !wasActive) {
      document.addEventListener('visibilitychange', reschedule);
      window.addEventListener('focus', reschedule);
      window.addEventListener('pageshow', reschedule);
    } else if (!next) {
      document.removeEventListener('visibilitychange', reschedule);
      window.removeEventListener('focus', reschedule);
      window.removeEventListener('pageshow', reschedule);
      store.setState({ previewing: preview !== null });
    }
    reschedule();
  }

  function setPreviewMinute(minute: number | null): void {
    // Clearing always applies: the preview may close while no dynamic wallpaper is shown.
    if (minute !== null && (!wallpaper || !Number.isFinite(minute))) return;
    const next = minute === null ? null : Math.max(0, Math.min(MINUTES_PER_DAY - 1, Math.round(minute)));
    if (preview === next) return;
    preview = next;
    reschedule();
  }

  function getFrame(id: string | undefined = wallpaper?.id): DynamicWallpaperFrame | null {
    if (!wallpaper || wallpaper.id !== id) return null;
    const width = Math.max(1, window.innerWidth);
    const height = Math.max(1, window.innerHeight);
    if (!frameCache || frameCache.width !== width || frameCache.height !== height) {
      const frame = render(wallpaper.id, store.getSnapshot().minute, width, height);
      frameCache = { width, height, frame };
    }
    return frameCache.frame;
  }

  return { store, setWallpaper, setPreviewMinute, getFrame };
}

type DynamicWallpaperClock = ReturnType<typeof createDynamicWallpaperClock>;

export { createDynamicWallpaperClock };
export type { DynamicWallpaperClock };
