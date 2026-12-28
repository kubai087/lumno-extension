import { describe, expect, it } from 'vitest';
import { findPrefillProvider, getPrefillRef, listPrefillProviders } from './search-prefill';
import type { SiteSearchProvider } from './types';
import { getDefaultSiteSearchProviders, mergeCustomProviders } from './utils/site-search-providers';

const defaults = getDefaultSiteSearchProviders();
const without = (key: string) => defaults.filter((provider) => provider.key !== key);
const intranet: SiteSearchProvider = { id: 'source-1', key: 'in', name: 'Intranet', template: 'https://intranet.example.com/?q={query}' };

describe('the search engine a New Tab opens with', () => {
  it('can be a built-in search engine or a custom one, not another site or an AI', () => {
    const keys = listPrefillProviders(mergeCustomProviders(defaults, [intranet])).map((provider) => provider.key);
    expect(keys).toEqual(['in', 'bd', 'bi', 'gg', 'kg', 'ddg', 'br', 'eco', 'sg', 'yh', 'yx', 'sm', 'ybs']);
  });

  it('is found again by its reference', () => {
    const providers = mergeCustomProviders(defaults, [intranet]);
    for (const key of ['bi', 'in']) {
      const provider = providers.find((item) => item.key === key);
      expect(findPrefillProvider(getPrefillRef(provider), providers)).toBe(provider);
    }
    expect(getPrefillRef(providers.find((item) => item.key === 'bi'))).toBe('builtin:bi');
  });

  it('stays chosen when it is edited or its trigger renamed', () => {
    const edited = { ...intranet, id: 'source-2', key: 'bing2', name: 'My Bing', builtinKey: 'bi' };
    expect(findPrefillProvider('builtin:bi', mergeCustomProviders(without('bi'), [edited]))?.name).toBe('My Bing');
    expect(findPrefillProvider('custom:source-1', mergeCustomProviders(defaults, [{ ...intranet, key: 'work' }]))?.key).toBe('work');
  });

  it('is none when nothing is chosen, or the chosen one was deleted, turned off or cannot be chosen', () => {
    expect(findPrefillProvider('', defaults)).toBeNull();
    expect(findPrefillProvider('builtin:bi', without('bi'))).toBeNull();
    expect(findPrefillProvider('custom:source-1', defaults)).toBeNull();
    expect(findPrefillProvider('builtin:gpt', defaults)).toBeNull();
  });
});
