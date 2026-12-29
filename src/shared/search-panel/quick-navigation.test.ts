import { afterEach, describe, expect, it, vi } from 'vitest';
import { QuickNavigation } from './quick-navigation';

function createNavigation(browserName?: string) {
  return new QuickNavigation({
    locale: {
      formatMessage: (_key: string, fallback: string, values?: Record<string, string>) =>
        fallback.replace(/\{(\w+)\}/g, (_match, name: string) => (values ? values[name] : ''))
    },
    getFaviconUrl: () => '',
    browserName
  });
}

// The search panels' keyword rows ("ext" opens the extensions page) point at
// the browser the page runs in, and only for the word on its own.
function keywordRowsIn(userAgent: string, input: string, browserName?: string) {
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(userAgent);
  const navigation = createNavigation(browserName);
  const rules = [{ type: 'browserPage', keys: ['ext '], path: 'extensions' }];
  return navigation.keywordRows(input, rules).map((row) => ({ url: row.url, title: row.title }));
}

describe('quick navigation keyword rows', () => {
  it('opens the browser page under the running browser and names it', () => {
    expect(keywordRowsIn('Mozilla/5.0 Chrome/149 Safari/537.36 Edg/149', 'ext'))
      .toEqual([{ url: 'edge://extensions', title: '打开 Microsoft Edge：edge://extensions' }]);
    expect(keywordRowsIn('Mozilla/5.0 Chrome/149 Safari/537.36', 'ext').map((row) => row.url))
      .toEqual(['chrome://extensions']);
  });

  it('names the browser the worker found when the page cannot tell', () => {
    expect(keywordRowsIn('Mozilla/5.0 Chrome/159 Safari/537.36', 'ext', 'Aside'))
      .toEqual([{ url: 'chrome://extensions', title: '打开 Aside：chrome://extensions' }]);
  });

  it('offers no page for a query that only starts with a rule word', () => {
    expect(keywordRowsIn('Mozilla/5.0 Chrome/149 Safari/537.36', 'ext lumno')).toEqual([]);
  });
});

describe('quick navigation file rows', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('names the file by its path', () => {
    expect(createNavigation().directUrlRow('/Users/me/设计 稿.html'))
      .toMatchObject({ type: 'directUrl', title: '打开 /Users/me/设计 稿.html', url: 'file:///Users/me/%E8%AE%BE%E8%AE%A1%20%E7%A8%BF.html' });
  });

  it('offers no file in Firefox, which refuses to open it', () => {
    vi.stubGlobal('chrome', { runtime: { getURL: (path: string) => `moz-extension://lumno/${path}` } });
    expect(createNavigation().directUrlRow('/Users/me/a.html')).toBeNull();
    expect(createNavigation().directUrlRow('example.com')).not.toBeNull();
  });
});
