import { afterEach, expect, it, vi } from 'vitest';
import { createSolarGradient, SOLAR_WALLPAPER_ID } from '../solar-gradients';
import { getDynamicWallpaper } from '../dynamic-wallpapers';
import { applyDynamicWallpaperMotion } from '../dynamic-wallpaper-motion';
import { createDynamicWallpaperClock } from './dynamic-wallpaper-clock';

afterEach(() => vi.useRealTimers());

it('follows local minute boundaries, suspends during preview and stops when switched off', () => {
  vi.useFakeTimers();
  vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
  vi.setSystemTime(new Date(2026, 11, 4, 23, 59, 59));
  const clock = createDynamicWallpaperClock(document, window);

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

it('keeps the high clouds, ridge-masked mist and night stars in place when preview time changes', () => {
  const page = document.implementation.createHTMLDocument();
  const host = page.createElement('div');
  host.className = 'x-nt-wallpaper-scene-motion';
  page.body.append(host);
  const mountains = getDynamicWallpaper('distant-mountains');
  applyDynamicWallpaperMotion(page.documentElement, mountains?.frame(700, 1600, 900).motion);
  const field = host.firstElementChild;
  const noon = page.documentElement.style.getPropertyValue('--x-nt-wallpaper-motion-color');
  expect(field?.querySelectorAll(':scope > .x-nt-wallpaper-mountain-cloud')).toHaveLength(2);
  expect(field?.querySelector('.x-nt-wallpaper-mountain-valley .x-nt-wallpaper-mountain-cloud')).toBeTruthy();
  expect(page.documentElement.style.getPropertyValue('--x-nt-mountain-sky-mask')).toContain('skyline');
  const stars = field?.querySelector('.x-nt-wallpaper-mountain-stars');
  expect(stars?.childElementCount).toBe(5);
  expect(page.documentElement.style.getPropertyValue('--x-nt-wallpaper-starlight')).toBe('0.000');
  expect(page.documentElement.style.getPropertyValue('--x-nt-star-play-state')).toBe('paused');
  applyDynamicWallpaperMotion(page.documentElement, mountains?.frame(0, 1600, 900).motion);
  expect(host.firstElementChild).toBe(field);
  expect(field?.querySelector('.x-nt-wallpaper-mountain-stars')).toBe(stars);
  expect(Number(page.documentElement.style.getPropertyValue('--x-nt-wallpaper-starlight'))).toBeGreaterThan(0);
  expect(page.documentElement.style.getPropertyValue('--x-nt-star-play-state')).toBe('running');
  expect(page.documentElement.style.getPropertyValue('--x-nt-wallpaper-motion-color')).not.toBe(noon);

  applyDynamicWallpaperMotion(page.documentElement);
  expect(host.firstElementChild).toBeNull();
  expect(page.documentElement.hasAttribute('data-wallpaper-motion-scene')).toBe(false);
  expect(page.documentElement.style.getPropertyValue('--x-nt-mountain-sky-mask')).toBe('');
  expect(page.documentElement.style.getPropertyValue('--x-nt-wallpaper-starlight')).toBe('');
});

it('samples the complete canopy while displaying one moving branch-and-leaf silhouette', () => {
  const tree = getDynamicWallpaper('leaf-shadows')?.frame(720, 1600, 900);
  expect(tree?.sampleUrl).toContain('penumbra');
  expect(tree?.motion?.kind).toBe('tree');
  if (tree?.motion?.kind !== 'tree') return;
  expect(tree.motion.mask).toContain('penumbra');
  expect(tree.motion.background).not.toContain('penumbra');
});
