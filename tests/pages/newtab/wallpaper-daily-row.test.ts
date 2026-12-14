import { describe, expect, it } from 'vitest';
import { parseStylesheet, readRepoFile } from '../../fakes/css';

// newtab.html links this sheet beside its own.
const remoteContentCss = parseStylesheet('src/newtab/remote-content.css');

describe('the daily wallpaper row', () => {
  it('keeps its label on the left and the switch on the right, centered on one line', () => {
    const source = readRepoFile('src/newtab/react/wallpaper-panel/wallpaper-tiles.tsx');
    expect(source).toContain('className="x-nt-wallpaper-daily"');
    expect(source).toContain('className="x-nt-wallpaper-daily-title"');

    const row = remoteContentCss.rule('.x-nt-wallpaper-daily');
    expect([row?.get('display'), row?.get('align-items'), row?.get('justify-content')])
      .toEqual(['flex', 'center', 'space-between']);
    expect(remoteContentCss.rule('.x-nt-wallpaper-daily-title')?.get('font-weight')).toBe('400');
  });
});
