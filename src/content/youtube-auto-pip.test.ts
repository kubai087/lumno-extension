import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AUTO_PIP_KEY, openAutoPipPage } from '../../tests/fakes/auto-pip-page';
import type { AutoPipPage } from '../../tests/fakes/auto-pip-page';
import type { ContentChromeOptions } from '../../tests/fakes/content-chrome';
import { youtubePipRecoveryReloadAt } from '../domain/settings/page-cache';

let current: AutoPipPage | null = null;

async function loadYoutubeAutoPip(url: string, options: ContentChromeOptions = {}): Promise<AutoPipPage> {
  const page = openAutoPipPage({ url, ...options });
  current = page;
  vi.resetModules();
  await import('./youtube-auto-pip');
  await vi.advanceTimersByTimeAsync(10);
  return page;
}

function released(page: AutoPipPage): boolean {
  return page.messages.some((message) => message.action === 'pipReleaseOwnership');
}

// Both recovery reloads note the time before they navigate.
function reloaded(): boolean {
  return sessionStorage.getItem(youtubePipRecoveryReloadAt.key) !== null;
}

function hideVideo(page: AutoPipPage): void {
  page.video.getBoundingClientRect = () => DOMRect.fromRect({ x: 0, y: 0, width: 0, height: 0 });
}

const exitInMainWorld = (page: () => AutoPipPage) => ({
  replies: { ytForceExitPiPInMainWorld: () => { page().page.pipElement = null; return { ok: true }; } }
});

beforeEach(() => {
  vi.useFakeTimers();
  sessionStorage.clear();
});

afterEach(() => {
  if (current) current.close();
  current = null;
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('YouTube auto PiP', () => {
  it('enters when hidden, leaves when shown, and surrenders to another tab', async () => {
    const page = await loadYoutubeAutoPip('https://www.youtube.com/watch?v=abc&lumno_pip_recover=1', {
      replies: { ytForceExitPiPInMainWorld: () => { page.page.pipElement = null; return { ok: true }; } }
    });
    // The recovery marker is removed from the address on load.
    expect(window.location.search).toBe('?v=abc');
    expect(document.querySelector('script')).toBeNull();
    expect(page.takeActions()).toEqual([]);

    page.setVisibility('hidden');
    await page.waitFor(() => page.page.pipElement === page.video, 'YouTube to enter PiP');
    expect(page.takeActions()).toEqual(['pipRequestOwnership']);

    page.setVisibility('visible');
    await page.waitFor(() => released(page), 'YouTube to release ownership');
    await vi.advanceTimersByTimeAsync(20);
    expect(page.page.pipElement).toBeNull();
    expect(page.takeActions()).toEqual(['ytForceExitPiPInMainWorld', 'pipReleaseOwnership']);

    await vi.advanceTimersByTimeAsync(1500);
    page.setVisibility('hidden');
    await page.waitFor(() => page.page.pipElement === page.video, 'YouTube to enter PiP again');
    page.takeActions();
    const surrendered = page.surrender();
    await page.waitFor(() => released(page), 'the surrender to finish');
    await expect(surrendered).resolves.toEqual({ ok: true, reason: 'other-tab' });
    expect(page.page.pipElement).toBeNull();
    // Surrendering while hidden pauses the media.
    expect(page.video.paused).toBe(true);
    expect(page.takeActions()).toEqual(['ytForceExitPiPInMainWorld', 'pipReleaseOwnership']);
  });

  it('gives the ownership back when the user closes PiP', async () => {
    const page = await loadYoutubeAutoPip('https://www.youtube.com/watch?v=abc');
    page.setVisibility('hidden');
    await page.waitFor(() => page.page.pipElement === page.video, 'YouTube to enter PiP');
    page.takeActions();
    page.setPaused(true);
    page.video.dispatchEvent(new Event('pause'));
    page.page.pipElement = null;
    await vi.advanceTimersByTimeAsync(20);
    expect(page.takeActions()).toEqual(['pipReleaseOwnership']);
  });

  it('leaves YouTube Music alone when its video was already out of sight', async () => {
    const page = await loadYoutubeAutoPip('https://music.youtube.com/watch?v=abc', exitInMainWorld(() => page));
    // Song mode, or the player page closed: the video plays unseen.
    hideVideo(page);
    page.setVisibility('hidden');
    await page.waitFor(() => page.page.pipElement === page.video, 'YouTube Music to enter PiP');
    page.setVisibility('visible');
    await page.waitFor(() => released(page), 'YouTube Music to release ownership');
    await vi.advanceTimersByTimeAsync(5000);
    window.dispatchEvent(new Event('focus'));
    await vi.advanceTimersByTimeAsync(5000);
    expect(reloaded()).toBe(false);
    expect(page.video.paused).toBe(false);
  });

  it('still reloads when PiP leaves a video that was on show out of sight', async () => {
    const page = await loadYoutubeAutoPip('https://www.youtube.com/watch?v=abc', exitInMainWorld(() => page));
    page.setVisibility('hidden');
    await page.waitFor(() => page.page.pipElement === page.video, 'YouTube to enter PiP');
    hideVideo(page);
    page.setVisibility('visible');
    await page.waitFor(() => reloaded(), 'the recovery reload', 5000);
  });

  it('stays off when the stored setting is false and writes nothing', async () => {
    const page = await loadYoutubeAutoPip('https://www.youtube.com/watch?v=abc', { sync: { [AUTO_PIP_KEY]: false } });
    expect(page.storageWrites).toEqual([]);
    page.setVisibility('hidden');
    await vi.advanceTimersByTimeAsync(100);
    expect(page.page.pipElement).toBeNull();
    expect(page.takeActions()).toEqual([]);
  });
});
