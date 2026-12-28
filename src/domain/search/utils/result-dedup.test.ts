import { describe, expect, it } from 'vitest';
import { buildSearchDedupEntryKey, buildSearchDedupUrlKey, mergeItemsByUrl } from './result-dedup';

describe('search result dedup', () => {
  it("drops tracking parameters and hashes from the dedup URL", () => {
    const dedupUrl = buildSearchDedupUrlKey('https://www.example.com/docs/?utm_source=x&ref=abc&keep=1#section');
    expect(dedupUrl, 'dedupe URL should drop tracking params and hashes').toBe('https://example.com/docs?keep=1');
  });

  it("gives the same page under different titles one key", () => {
    expect(buildSearchDedupEntryKey({ title: 'GitHub', url: 'https://github.com/' }), 'the same page under different titles should share one dedup key').toBe(buildSearchDedupEntryKey({ title: 'GH home', url: 'https://github.com/#top' }));
  });

  it("keeps single-page app routes apart", () => {
    const appHome = 'https://designspace.example.com/covibe/';
    const project = 'https://designspace.example.com/covibe/#/container/f8c35aba';
    expect(buildSearchDedupUrlKey(project), 'a hash route is a different page').not.toBe(buildSearchDedupUrlKey(appHome));
    expect(buildSearchDedupUrlKey(project)).toBe(buildSearchDedupUrlKey(`${project}/`));
    expect(buildSearchDedupUrlKey(`${appHome}#/`), 'an empty route is the page itself').toBe(buildSearchDedupUrlKey(appHome));

    const merged = mergeItemsByUrl([[
      { title: 'Covibe', url: appHome, lastVisitTime: 1 },
      { title: 'Covibe', url: project, lastVisitTime: 2 }
    ]]);
    expect(merged.map((item) => item.url), 'the app home must not be replaced by a project visited later').toEqual([appHome, project]);
  });

});
