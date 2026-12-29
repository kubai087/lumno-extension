import { describe, expect, it } from 'vitest';
import { getDirectNavigationUrl, isUrlLikeSearchQuery } from './direct-navigation';
import { getLocalFileUrl, readLocalFilePath } from './local-file-path';

describe('local file paths', () => {
  it.each([
    ['/Users/me/tea-app/index.html', 'file:///Users/me/tea-app/index.html'],
    ['  /Users/me/report.pdf  ', 'file:///Users/me/report.pdf'],
    ['/Users/me/', 'file:///Users/me/'],
    ['/Users/me/My Files/设计 稿.html', 'file:///Users/me/My%20Files/%E8%AE%BE%E8%AE%A1%20%E7%A8%BF.html'],
    // As a terminal writes a dropped file, and as Windows copies a path.
    ['/Users/me/My\\ Files/a\\(1\\).pdf', 'file:///Users/me/My%20Files/a(1).pdf'],
    ['"C:\\Users\\me\\My Files\\a.pdf"', 'file:///C:/Users/me/My%20Files/a.pdf'],
    ['D:/docs/a.html', 'file:///D:/docs/a.html'],
    // These signs are part of the file's name.
    ['/Users/me/C# 100%?.pdf', 'file:///Users/me/C%23%20100%25%3F.pdf']
  ])('opens %s', (input, url) => {
    expect(getLocalFileUrl(input)).toBe(url);
    expect(getDirectNavigationUrl(input)).toBe(url);
    expect(isUrlLikeSearchQuery(input), 'a path is never sent to a suggestion service').toBe(true);
  });

  it.each(['/', '/set', '/mode', '/mode a/b', '//example.com/a', 'c://a', 'and/or/not', 'example.com/a/b', '"quoted words"', ''])(
    'takes %j for no path', (input) => {
      expect(readLocalFilePath(input)).toBe('');
      expect(getLocalFileUrl(input)).toBe('');
    }
  );
});
