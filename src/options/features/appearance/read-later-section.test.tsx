import { act } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import * as Settings from '../../../domain/settings';
import { cleanUpOptionsViews, renderOptionsView } from '../../../../tests/fakes/options-page';
import { getTags } from '../../../../tests/fakes/dom';
import { ReadLaterSection } from './read-later-section';

function setUp() {
  const view = renderOptionsView(<ReadLaterSection />);
  return { ...view, getOptions: () => getTags(view.host, '[data-read-later-removal-effect]', 'button') };
}

afterEach(cleanUpOptionsViews);

describe('Options Appearance Read later list section', () => {
  it('offers the removal effects and saves the chosen one', async () => {
    const { getOptions, writes, settings } = setUp();
    expect(getOptions().map((option) => [option.dataset.readLaterRemovalEffect, option.dataset.active])).toEqual([['peel', 'true'], ['burn', 'false']]);
    act(() => getOptions()[1].click());
    await settings.settle();
    expect(writes).toEqual([{ [Settings.readLaterRemovalEffect.key]: 'burn' }]);
  });

  it('is turned off along with the motion effects', async () => {
    const { getOptions, settings } = setUp();
    expect(getOptions().some((option) => option.disabled)).toBe(false);
    await act(async () => {
      await settings.store.set(Settings.motionEffectsEnabled, false);
      await settings.settle();
    });
    expect(getOptions().every((option) => option.disabled)).toBe(true);
  });
});
