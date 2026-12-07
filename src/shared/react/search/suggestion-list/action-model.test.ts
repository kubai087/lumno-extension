// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { getSuggestionUrlLineText } from './action-model';
import { normalizeOptions } from './surface-options';
import { getTestPortals } from '../../../../../tests/fakes/portals';

function urlLine(url: string): string {
  const options = normalizeOptions({ portals: getTestPortals(), container: document.createElement('div') });
  if (!options) {
    throw new Error('the suggestion options should normalize');
  }
  return getSuggestionUrlLineText(options, { type: 'history', title: 'Page', url });
}

describe('suggestion URL line', () => {
  it('shows a single-page app route but not an in-page anchor', () => {
    expect(urlLine('https://designspace.example.com/covibe/#/container/f8c35aba'), 'the route tells this page from the app home')
      .toBe('designspace.example.com/covibe/#/container/f8c35aba');
    expect(urlLine('https://mail.example.com/#!/inbox/')).toBe('mail.example.com/#!/inbox');
    expect(urlLine('https://designspace.example.com/covibe/')).toBe('designspace.example.com/covibe');
    expect(urlLine('https://designspace.example.com/covibe/#/')).toBe('designspace.example.com/covibe');
    expect(urlLine('https://www.example.com/docs#install')).toBe('example.com/docs');
  });
});
