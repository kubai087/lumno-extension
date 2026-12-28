import { describe, expect, it } from 'vitest';
import { MAX_READ_LATER_PAGES, OPENED_PAGE_LIFETIME_MS, addReadLaterPage, dropExpiredPages, getNextReadLaterPage, getReadLaterUrl, listReadLaterPages,
  markReadLaterPage, mergeReadLaterPages, normalizeReadLaterPages, removeReadLaterPages } from './read-later';
import type { ReadLaterPages } from './read-later';

const A = 'https://a.example/one';
const B = 'https://a.example/two';
const C = 'https://c.example/';
const page = (url: string, addedAt: number, openedAt = 0) => ({ url, title: url, addedAt, openedAt });
const list = (...pages: Array<ReturnType<typeof page>>): ReadLaterPages => Object.fromEntries(pages.map((item) => [item.url, item]));
const urls = (pages: ReadLaterPages) => listReadLaterPages(pages, 0).unread.map((item) => item.url);

describe('the read later list', () => {
  it('saves web pages only, and keeps several pages of one site', () => {
    expect(getReadLaterUrl('https://A.example')).toBe('https://a.example/');
    expect(getReadLaterUrl('chrome://settings')).toBe('');
    expect(getReadLaterUrl('javascript:alert(1)')).toBe('');
    expect(addReadLaterPage({}, { url: 'file:///x' }, 1).status).toBe('invalid');
    const saved = addReadLaterPage(addReadLaterPage({}, { url: A, title: ' One\n page ' }, 1).pages, { url: B }, 2);
    expect(urls(saved.pages)).toEqual([B, A]);
    expect(saved.pages[A].title).toBe('One page');
    expect(saved.pages[B].title).toBe(B);
  });

  it('brings a page saved again to the top, unread, under its known title', () => {
    const pages = { ...list(page(B, 2)), [A]: { ...page(A, 1, 5), title: 'One' } };
    const saved = addReadLaterPage(pages, { url: A }, 9).pages;

    expect(urls(saved)).toEqual([A, B]);
    expect(saved[A]).toEqual({ url: A, title: 'One', addedAt: 9, openedAt: 0 });
  });

  it('refuses a new page once full, but still renews a saved one', () => {
    const full = list(...Array.from({ length: MAX_READ_LATER_PAGES }, (_, index) => page(`https://a.example/${index}`, index + 1)));

    expect(addReadLaterPage(full, { url: C }, 9999)).toEqual({ status: 'limit', pages: full });
    expect(addReadLaterPage(full, { url: 'https://a.example/3' }, 9999).status).toBe('added');
  });

  it('drops an opened page after a week and never an unread one', () => {
    const pages = list(page(A, 1), page(B, 1, 1000));

    expect(dropExpiredPages(pages, 1000 + OPENED_PAGE_LIFETIME_MS - 1)).toBe(pages);
    expect(Object.keys(dropExpiredPages(pages, 1000 + OPENED_PAGE_LIFETIME_MS))).toEqual([A]);
  });

  it('marks, unmarks and removes pages, and goes on with the one below', () => {
    const pages = list(page(A, 3), page(B, 2), page(C, 1));
    const opened = markReadLaterPage(pages, B, 50);

    expect(listReadLaterPages(opened, 60)).toMatchObject({ unread: [{ url: A }, { url: C }], opened: [{ url: B }] });
    expect(markReadLaterPage(opened, B, 0)).toEqual(pages);
    expect(getNextReadLaterPage(opened, B, 60)?.url).toBe(C);
    expect(getNextReadLaterPage(pages, C, 60)?.url).toBe(A);
    expect(getNextReadLaterPage(list(page(A, 3)), A, 60)).toBeNull();
    expect(urls(removeReadLaterPages(pages, [A, C]))).toEqual([B]);
  });

  it('reads a stored list without its broken entries', () => {
    expect(normalizeReadLaterPages([])).toEqual({});
    expect(normalizeReadLaterPages({ x: null, y: { url: 'ftp://a' }, z: { url: A, title: 'One', addedAt: 'x', openedAt: -1 } }))
      .toEqual({ [A]: { url: A, title: 'One', addedAt: 0, openedAt: 0 } });
  });
});

describe('merging two devices’ read later lists', () => {
  const base = list(page(A, 1), page(B, 2));

  it('keeps what each device added and what each removed', () => {
    expect(mergeReadLaterPages(base, list(page(A, 1), page(B, 2), page(C, 5)), list(page(B, 2)))).toEqual(list(page(B, 2), page(C, 5)));
    expect(Object.keys(mergeReadLaterPages(undefined, list(page(A, 1)), list(page(B, 2)))).sort()).toEqual([A, B]);
  });

  it('lets a removal win over opening the page, but not over saving it again', () => {
    expect(mergeReadLaterPages(base, list(page(B, 2)), list(page(A, 1, 9), page(B, 2)))).toEqual(list(page(B, 2)));
    expect(mergeReadLaterPages(base, list(page(B, 2)), list(page(A, 9), page(B, 2)))[A]).toEqual(page(A, 9));
  });

  it('settles a page both devices changed by the last save, then the last opening', () => {
    expect(mergeReadLaterPages(base, list(page(A, 1, 5)), list(page(A, 8)))[A]).toEqual(page(A, 8));
    expect(mergeReadLaterPages(base, list(page(A, 1, 5)), list(page(A, 1, 7)))[A]).toEqual(page(A, 1, 7));
  });

  it('comes to the same list from either side', () => {
    const left = list(page(A, 1, 5), page(C, 3));
    const right = list(page(A, 4), page(B, 2, 6));

    expect(mergeReadLaterPages(base, left, right)).toEqual(mergeReadLaterPages(base, right, left));
  });
});
