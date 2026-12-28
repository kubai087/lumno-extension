import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createMemorySettings } from '../../../tests/fakes/memory-settings';
import { iconStyle } from '../../domain/settings/appearance';
import { HoverMotionIcon } from './hover-motion-icon';

let root: Root | null = null;

async function mount(style?: string) {
  const settings = createMemorySettings(style ? { sync: { [iconStyle.key]: style } } : {});
  const host = document.createElement('button');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => {
    root?.render(<HoverMotionIcon name="ri-t-shirt-2-line" settings={settings.store} size={20} />);
  });
  return { host, settings };
}

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.replaceChildren();
});

describe('Hover motion icon', () => {
  it('draws the Remix glyph with Remix Icon chosen', async () => {
    const { host } = await mount('remix');
    expect(host.querySelector('i.ri-t-shirt-2-line')).not.toBeNull();
    expect(host.querySelector('svg')).toBeNull();
  });

  it('draws the moving line icon by default, and the glyph once switched to Remix Icon', async () => {
    const { host, settings } = await mount();
    await vi.waitFor(async () => {
      await act(async () => {});
      expect(host.querySelector('.ri-icon.ri-size-20 > svg.kubai-icon-shirt')).not.toBeNull();
    });
    expect(host.querySelector('i')).toBeNull();

    await act(async () => settings.receive('sync', iconStyle.key, 'remix'));
    expect(host.querySelector('i.ri-t-shirt-2-line')).not.toBeNull();
    expect(host.querySelector('svg')).toBeNull();
  });
});
