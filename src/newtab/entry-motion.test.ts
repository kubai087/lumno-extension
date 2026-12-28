import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createEntryMotion } from './entry-motion';
import { ViewportActivity } from './viewport-activity';

// The New Tab's visible order: the wallpaper first, then the content entering.
interface EntrySetup {
  wallpaperActive?: boolean;
  // How long ago the wallpaper showed; null when it has not.
  shownAgoMs?: number | null;
  focusResume?: boolean;
  onEntryDone?: () => void;
  finishWordmarkEntryAnimation?: () => void;
}

// An animation as the document lists it; finish() lands it.
function fakeAnimation(endTime = 300) {
  const animation = {
    playState: 'running',
    effect: { getComputedTiming: () => ({ endTime }) },
    finish: vi.fn(() => { animation.playState = 'finished'; })
  };
  return animation;
}

// jsdom has no animations, so a test lists the page's own.
function playOnPage(...animations: Array<ReturnType<typeof fakeAnimation>>): void {
  Object.defineProperty(document, 'getAnimations', { configurable: true, value: () => animations });
}

function setup({
  wallpaperActive = true,
  shownAgoMs = 0,
  focusResume = false,
  onEntryDone = () => {},
  finishWordmarkEntryAnimation = () => {}
}: EntrySetup = {}) {
  if (focusResume) document.documentElement.setAttribute('data-nt-focus-resume', 'true');
  if (wallpaperActive) document.body.setAttribute('data-wallpaper-active', 'true');
  const shownAt = shownAgoMs === null ? 0 : performance.now() - shownAgoMs;
  const viewport = { width: 1280, height: 800 };
  return createEntryMotion({
    root: document.createElement('div'),
    getWallpaperShownAt: () => shownAt,
    shouldSkipNewtabEntryMotion: () => false,
    updateBookmarkSectionPosition() {},
    finishWordmarkEntryAnimation,
    rememberSearchEntryViewport() {},
    getSearchEntryViewportSnapshot: () => viewport,
    hasSearchEntryViewportChanged: () => false,
    viewport: new ViewportActivity(),
    onEntryDone
  });
}

const ready = () => document.body.getAttribute('data-nt-ready');
const enter = () => document.body.getAttribute('data-nt-enter');

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame', 'performance'] });
  vi.advanceTimersByTime(1000);
});

afterEach(() => {
  vi.useRealTimers();
  Array.from(document.body.attributes).forEach((attribute) => document.body.removeAttribute(attribute.name));
  document.documentElement.removeAttribute('data-nt-focus-resume');
  Reflect.deleteProperty(document, 'getAnimations');
});

describe('the New Tab entry', () => {
  it('waits for the wallpaper to lead, so the two never land in one moment', () => {
    const motion = setup();
    motion.markNewtabReady();
    vi.advanceTimersByTime(20);
    expect(ready()).toBeNull();
    // A second request waits for the same lead.
    motion.markNewtabReady();
    vi.advanceTimersByTime(80);
    expect(ready()).toBe('1');
    expect(document.body.getAttribute('data-nt-enter')).toBe('run');
  });

  it.each([
    ['a wallpaper shown long ago', { shownAgoMs: 400 }],
    ['no wallpaper', { wallpaperActive: false }],
    // The search shortcut reload holds the old page until this one is ready.
    ['the search shortcut reload', { focusResume: true }],
    ['a wallpaper not shown yet', { shownAgoMs: null }]
  ])('adds no wait after %s', (_name, options: EntrySetup) => {
    setup(options).markNewtabReady();
    // One frame, well inside the 60 ms lead.
    vi.advanceTimersByTime(20);
    expect(ready()).toBe('1');
  });
});

describe('a press during the New Tab entry', () => {
  it('lands everything that still moves, the wordmark included, and leaves endless scenes playing', () => {
    const onEntryDone = vi.fn();
    const finishWordmarkEntryAnimation = vi.fn();
    const motion = setup({ wallpaperActive: false, onEntryDone, finishWordmarkEntryAnimation });
    const tile = fakeAnimation();
    const scene = fakeAnimation(Infinity);
    playOnPage(tile, scene);
    motion.markNewtabReady();
    vi.advanceTimersByTime(20);
    expect(enter()).toBe('run');

    motion.interruptNewtabEntry();

    expect(enter()).toBe('done');
    expect(tile.finish).toHaveBeenCalledTimes(1);
    expect(scene.finish).not.toHaveBeenCalled();
    expect(finishWordmarkEntryAnimation).toHaveBeenCalledTimes(1);
    expect(onEntryDone).toHaveBeenCalledTimes(1);
  });

  it('shows a page still waiting for its wallpaper lead at once, without motion', () => {
    const motion = setup();
    motion.markNewtabReady();
    vi.advanceTimersByTime(20);
    expect(ready()).toBeNull();

    motion.interruptNewtabEntry();

    expect([ready(), enter()]).toEqual(['1', 'done']);
    vi.advanceTimersByTime(200);
    expect(enter()).toBe('done');
  });

  it('shows a page pressed before it was ready without motion once it is', () => {
    const motion = setup();
    motion.interruptNewtabEntry();
    expect(ready()).toBeNull();

    motion.markNewtabReady();

    expect([ready(), enter()]).toEqual(['1', 'done']);
  });

  it('lands what outlasts the entry, and keeps late content still until startup is over', () => {
    const motion = setup({ wallpaperActive: false });
    const settling = fakeAnimation(600);
    playOnPage(settling);
    motion.markNewtabReady();
    vi.advanceTimersByTime(400);
    expect(enter()).toBe('done');

    motion.interruptNewtabEntry();

    expect(settling.finish).toHaveBeenCalledTimes(1);
    expect(document.body.getAttribute('data-nt-entry-interrupted')).toBe('true');
    vi.advanceTimersByTime(1000);
    expect(document.body.hasAttribute('data-nt-entry-interrupted')).toBe(false);
  });

  it('leaves later motion alone: after the first press, and once startup is over', () => {
    const pressed = setup({ wallpaperActive: false });
    pressed.markNewtabReady();
    vi.advanceTimersByTime(20);
    pressed.interruptNewtabEntry();
    const results = fakeAnimation();
    playOnPage(results);
    pressed.interruptNewtabEntry();
    expect(results.finish).not.toHaveBeenCalled();

    vi.advanceTimersByTime(2000);
    document.body.removeAttribute('data-nt-ready');
    const settled = setup({ wallpaperActive: false });
    settled.markNewtabReady();
    vi.advanceTimersByTime(2000);
    settled.interruptNewtabEntry();
    expect(results.finish).not.toHaveBeenCalled();
    expect(document.body.hasAttribute('data-nt-entry-interrupted')).toBe(false);
  });
});
