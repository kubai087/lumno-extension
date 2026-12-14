import { afterEach, expect, it, vi } from 'vitest';
import { createSolarGradient, SOLAR_WALLPAPER_ID } from '../solar-gradients';
import { getDynamicWallpaper } from '../dynamic-wallpapers';
import { createClock, renderDynamicWallpaper } from '../dynamic-wallpaper-art';
import { applyDynamicWallpaperMotion } from '../dynamic-wallpaper-motion';

afterEach(() => vi.useRealTimers());

it('follows local minute boundaries, suspends during preview and stops when switched off', () => {
  vi.useFakeTimers();
  vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
  vi.setSystemTime(new Date(2026, 11, 4, 23, 59, 59));
  const clock = createClock(document, window);

  clock.setWallpaper(getDynamicWallpaper(SOLAR_WALLPAPER_ID));
  try {
    expect(clock.store.getSnapshot()).toEqual({ minute: 1439, previewing: false });
    vi.advanceTimersByTime(1000);
    expect(clock.getFrame()?.background).toBe(createSolarGradient(0).background);

    clock.setPreviewMinute(720);
    vi.advanceTimersByTime(120_000);
    expect(clock.store.getSnapshot()).toEqual({ minute: 720, previewing: true });
    expect(vi.getTimerCount()).toBe(0);

    clock.setPreviewMinute(null);
    expect(clock.store.getSnapshot()).toEqual({ minute: 2, previewing: false });
    expect(vi.getTimerCount()).toBe(1);
  } finally {
    clock.setWallpaper(null);
  }

  expect(vi.getTimerCount()).toBe(0);
  expect(clock.getFrame()).toBeNull();
  vi.setSystemTime(new Date(2026, 11, 5, 14));
  window.dispatchEvent(new Event('focus'));
  expect(clock.store.getSnapshot().minute).toBe(2);
});

it('holds a time across dynamic wallpapers, and while none is shown, until it is cleared', () => {
  vi.useFakeTimers();
  vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
  vi.setSystemTime(new Date(2026, 11, 4, 9, 30));
  const clock = createClock(document, window);
  try {
    clock.setWallpaper(getDynamicWallpaper(SOLAR_WALLPAPER_ID));
    clock.setPreviewMinute(1336);
    clock.setWallpaper(getDynamicWallpaper('distant-mountains'));
    expect(clock.store.getSnapshot()).toEqual({ minute: 1336, previewing: true });
    // Between two tiles the shown wallpaper may briefly be a photo.
    clock.setWallpaper(null);
    expect(clock.store.getSnapshot().previewing).toBe(true);
    clock.setWallpaper(getDynamicWallpaper('leaf-shadows'));
    expect(clock.store.getSnapshot()).toEqual({ minute: 1336, previewing: true });

    // Auto clears it even while no dynamic wallpaper is shown.
    clock.setWallpaper(null);
    clock.setPreviewMinute(null);
    clock.setWallpaper(getDynamicWallpaper(SOLAR_WALLPAPER_ID));
    expect(clock.store.getSnapshot()).toEqual({ minute: 570, previewing: false });

    // A stored time arrives before the wallpaper it is shown on.
    clock.setWallpaper(null);
    clock.setPreviewMinute(720);
    clock.setWallpaper(getDynamicWallpaper('leaf-shadows'));
    expect(clock.store.getSnapshot()).toEqual({ minute: 720, previewing: true });
  } finally {
    clock.setWallpaper(null);
  }
});

it('keeps the high clouds, ridge-masked mist and night stars in place when preview time changes', () => {
  const page = document.implementation.createHTMLDocument();
  const host = page.createElement('div');
  host.className = 'x-nt-wallpaper-scene-motion';
  page.body.append(host);
  applyDynamicWallpaperMotion(page.documentElement, renderDynamicWallpaper('distant-mountains', 700, 1600, 900)?.motion);
  const field = host.firstElementChild;
  const noon = page.documentElement.style.getPropertyValue('--x-nt-wallpaper-motion-color');
  expect(field?.querySelectorAll(':scope > .x-nt-wallpaper-mountain-cloud')).toHaveLength(2);
  const valleyMist = field?.querySelector('.x-nt-wallpaper-mountain-valley .x-nt-wallpaper-valley-mist');
  expect(valleyMist).toBeTruthy();
  expect(page.documentElement.style.getPropertyValue('--x-nt-mountain-valley-mask')).toContain('valley-occlusion');
  const stars = field?.querySelector('.x-nt-wallpaper-mountain-stars');
  expect(stars?.childElementCount).toBe(5);
  expect(page.documentElement.style.getPropertyValue('--x-nt-wallpaper-starlight')).toBe('0.000');
  expect(page.documentElement.style.getPropertyValue('--x-nt-star-play-state')).toBe('paused');
  applyDynamicWallpaperMotion(page.documentElement, renderDynamicWallpaper('distant-mountains', 0, 1600, 900)?.motion);
  expect(host.firstElementChild).toBe(field);
  expect(field?.querySelector('.x-nt-wallpaper-valley-mist')).toBe(valleyMist);
  expect(field?.querySelector('.x-nt-wallpaper-mountain-stars')).toBe(stars);
  expect(Number(page.documentElement.style.getPropertyValue('--x-nt-wallpaper-starlight'))).toBeGreaterThan(0);
  expect(page.documentElement.style.getPropertyValue('--x-nt-star-play-state')).toBe('running');
  expect(page.documentElement.style.getPropertyValue('--x-nt-wallpaper-motion-color')).not.toBe(noon);

  applyDynamicWallpaperMotion(page.documentElement);
  expect(host.firstElementChild).toBeNull();
  expect(page.documentElement.hasAttribute('data-wallpaper-motion-scene')).toBe(false);
  expect(page.documentElement.style.getPropertyValue('--x-nt-mountain-valley-mask')).toBe('');
  expect(page.documentElement.style.getPropertyValue('--x-nt-mountain-valley-opacity')).toBe('');
  expect(page.documentElement.style.getPropertyValue('--x-nt-wallpaper-starlight')).toBe('');
});

function parseMountainSvg(source: string): Document {
  const encoded = source.match(/data:image\/svg\+xml,([^"\s]+)/)?.[1] || '';
  return new DOMParser().parseFromString(decodeURIComponent(encoded), 'image/svg+xml');
}

it('places still mist above the far ridge and masks moving mist using only the ridges in front', () => {
  const frame = renderDynamicWallpaper('distant-mountains', 388, 1600, 900);
  expect(frame?.motion?.kind).toBe('mountains');
  if (frame?.motion?.kind !== 'mountains') return;
  const svg = parseMountainSvg(frame.sampleUrl);
  const layers = Array.from(svg.documentElement.children, (node) => node.id).filter(Boolean);
  expect(layers).toEqual(['far-ridge', 'still-valley-mist', 'middle-ridge', 'near-ridge', 'foreground-ridge']);
  const mask = parseMountainSvg(frame.motion.valleyMask);
  const occluders = Array.from(mask.querySelectorAll('mask path'), (node) => node.getAttribute('d'));
  expect(occluders).toEqual(['middle-ridge', 'near-ridge', 'foreground-ridge']
    .map((id) => svg.getElementById(id)?.getAttribute('d')));
  expect(parseMountainSvg(frame.motion.background).getElementById('still-valley-mist')).toBeNull();
});

it('lights the left shoulder in the morning and the right shoulder at dusk, with both off at noon and midnight', () => {
  const shouldersAt = (minute: number) => {
    const frame = renderDynamicWallpaper('distant-mountains', minute, 1600, 900);
    const svg = parseMountainSvg(frame?.sampleUrl || '');
    return ['far-morning-facet', 'far-evening-facet'].map((id) => Number(svg.getElementById(id)?.getAttribute('opacity')));
  };
  expect(shouldersAt(388)).toEqual([.55, 0]);
  expect(shouldersAt(1063)).toEqual([0, .55]);
  expect(shouldersAt(720)).toEqual([0, 0]);
  expect(shouldersAt(0)).toEqual([0, 0]);
});

it('samples the complete canopy while displaying one moving branch-and-leaf silhouette', () => {
  const tree = renderDynamicWallpaper('leaf-shadows', 720, 1600, 900);
  expect(tree?.sampleUrl).toContain('penumbra');
  expect(tree?.motion?.kind).toBe('tree');
  if (tree?.motion?.kind !== 'tree') return;
  expect(tree.motion.mask).toContain('penumbra');
  expect(tree.motion.background).not.toContain('penumbra');
});
