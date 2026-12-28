import { describe, expect, it } from 'vitest';
import { serializeAggregateSearches } from '../../../src/domain/search/aggregate-search-store';
import { aggregateSearches, lastSiteSearch, lastSiteSearchPrefillEnabled, searchPrefill, siteSearchDisabled } from '../../../src/domain/settings';
import { getElement } from '../../fakes/dom';
import { SURFACES, openSearchSurface, type SearchSurface, type SurfaceName } from './surfaces';

// With its setting on, the tag last searched under is in the search box of
// the next overlay or New Tab, until it is taken out by hand.
const LAST = lastSiteSearch.key;
const BING = { [searchPrefill.key]: 'builtin:bi' };
const RESEARCH = { [aggregateSearches.key]: serializeAggregateSearches([
  { id: 'research', key: 'rs', name: 'Research', sourceRefs: ['builtin:gg', 'builtin:bi'] }
]) };

interface OpenOptions {
  on?: boolean;
  last?: string;
  settings?: Record<string, unknown>;
}

async function open(name: SurfaceName, { on = true, last, settings }: OpenOptions = {}): Promise<SearchSurface> {
  const surface = await openSearchSurface(name, {
    settings: { [lastSiteSearchPrefillEnabled.key]: on, ...settings },
    local: last ? { [LAST]: last } : {}
  });
  await surface.settle(200);
  return surface;
}

const tag = (surface: SearchSurface) => (
  getElement(surface.root(), '[data-search-input-mode-prefix]').style.display === 'none' ? '' : surface.scopeLabel()
);
// The overlay's storage answers on its fake timers, which settle() moves on.
async function kept(surface: SearchSurface): Promise<unknown> {
  const read = chrome.storage.local.get(LAST);
  await surface.settle(10);
  return (await read)[LAST] ?? '';
}

async function enterTag(surface: SearchSurface, trigger: string): Promise<void> {
  await surface.type(trigger);
  await surface.settle(150);
  surface.press('Tab');
  await surface.settle(100);
}

async function search(surface: SearchSurface, query = 'lumno'): Promise<void> {
  await surface.type(query);
  await surface.settle(150);
  surface.press('Enter');
  await surface.settle(100);
}

describe.each(SURFACES)('%s last site search', (name) => {
  it('keeps nothing while the setting is off', async () => {
    const surface = await open(name, { on: false });
    await enterTag(surface, 'yt');
    await search(surface);
    expect(await kept(surface)).toBe('');
  });

  it('ignores a kept tag while the setting is off', async () => {
    expect(tag(await open(name, { on: false, last: 'builtin:yt' }))).toBe('');
  });

  it('keeps the tag once a search runs under it, not when it is only entered', async () => {
    const surface = await open(name);
    await enterTag(surface, 'yt');
    expect([tag(surface), await kept(surface)]).toEqual(['YouTube', '']);
    await search(surface);
    expect(await kept(surface)).toBe('builtin:yt');
  });

  it('keeps nothing from a search without a tag', async () => {
    const surface = await open(name);
    await search(surface);
    expect(await kept(surface)).toBe('');
  });

  it('keeps an aggregate search', async () => {
    const surface = await open(name, { settings: RESEARCH });
    await enterTag(surface, 'rs');
    await search(surface);
    expect(await kept(surface)).toBe('aggregate:research');
  });

  it('opens with the kept aggregate search', async () => {
    expect(tag(await open(name, { last: 'aggregate:research', settings: RESEARCH }))).toBe('Research');
  });

  it('opens with the kept tag before the chosen engine, and searches with it', async () => {
    const surface = await open(name, { last: 'builtin:yt', settings: BING });
    expect([tag(surface), surface.input().value]).toEqual(['YouTube', '']);
    await search(surface);
    expect(JSON.stringify(surface.navigation())).toContain('youtube.com/results?search_query=lumno');
    expect(await kept(surface)).toBe('builtin:yt');
  });

  it('forgets the tag when Backspace takes it out', async () => {
    const surface = await open(name, { last: 'builtin:yt' });
    surface.press('Backspace');
    await surface.settle(100);
    expect([tag(surface), await kept(surface)]).toEqual(['', '']);
  });

  it('leaves the chosen engine to its setting: searching under its tag keeps nothing', async () => {
    const surface = await open(name, { settings: BING });
    expect(tag(surface)).toBe('Bing');
    await search(surface);
    expect(await kept(surface)).toBe('');
  });

  it.each([
    ['was turned off', { [siteSearchDisabled.key]: ['yt'] }, 'builtin:yt'],
    ['was deleted', {}, 'custom:source-1']
  ])('opens with the chosen engine when the kept search %s', async (_name, settings, last) => {
    expect(tag(await open(name, { last, settings: { ...BING, ...settings } }))).toBe('Bing');
  });
});
