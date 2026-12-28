import { act } from 'react';
import { describe, expect, it, vi } from 'vitest';
import * as settings from '../../../src/domain/settings';
import { createBrowserFake } from '../../fakes/browser';
import { bootNewtab, settle, waitFor } from './boot';

// The theme New Tab shows while it starts.

describe('the New Tab theme at startup', () => {
  it.each([
    { stored: 'dark', darkSystem: false },
    { stored: 'light', darkSystem: true }
  ])('shows no system theme before the stored $stored one is read', async ({ stored, darkSystem }) => {
    const browser = createBrowserFake({
      sync: { [settings.themeMode.key]: stored, [settings.motionEffectsEnabled.key]: false }
    });
    // Storage answers only after the page was shown.
    let open = (): void => {};
    const opened = new Promise<void>((resolve) => { open = resolve; });
    const read = browser.storage.sync.get;
    vi.spyOn(browser.storage.sync, 'get').mockImplementation((keys, callback) => {
      const answer = opened.then(async () => (await read(keys)) ?? {});
      if (!callback) return answer;
      void answer.then(callback);
      return undefined;
    });
    const shown: Array<string | null> = [];
    const observer = new MutationObserver(() => shown.push(document.body.getAttribute('data-theme')));
    observer.observe(document.body, { attributeFilter: ['data-theme'] });

    await bootNewtab(browser, { darkSystem });
    await act(async () => {
      window.dispatchEvent(new Event('pageshow'));
      window.dispatchEvent(new Event('focus'));
    });
    await settle(2);
    expect(shown).toEqual([]);

    open();
    await waitFor(() => document.body.getAttribute('data-nt-ready') === '1', 'New Tab did not mark itself ready');
    observer.disconnect();
    expect(new Set(shown)).toEqual(new Set([stored]));
  });
});
