// The icon of a button: with Kubai Icons the line icon that moves while the
// button is hovered, else the Remix glyph. The moving icons and their runtime
// load once the page is idle, off its initial route; line.css draws the glyph
// in the same shape, so it holds the place until they are here.
import { Suspense, lazy, type ReactNode } from 'react';
import { iconStyle, motionEffectsEnabled } from '../../domain/settings/appearance';
import type { RemixIconSpec } from '../ui/remix-icon';
import { RemixIcon } from './remix-icon';
import { useSetting, type SettingSource } from './use-setting';

interface MovingIconProps {
  icon: RemixIconSpec;
  // Without motion the icon stays still.
  motion: boolean;
}

function whenIdle(): Promise<void> {
  return new Promise((resolve) => {
    if (typeof requestIdleCallback === 'function') {
      requestIdleCallback(() => resolve(), { timeout: 2000 });
    } else {
      setTimeout(resolve, 0);
    }
  });
}

const LoadedMovingIcon = lazy(async () => {
  await whenIdle();
  try {
    const { KubaiLineMotionIcon, findKubaiLineMotionIcon } = await import('./kubai-line-motion-icon');
    return {
      default({ icon, motion }: MovingIconProps) {
        const moving = findKubaiLineMotionIcon(icon.name);
        const classes = ['ri-icon', icon.size ? `ri-size-${icon.size}` : '', icon.className || ''].filter(Boolean).join(' ');
        return moving
          ? <KubaiLineMotionIcon className={classes} icon={moving} motion={motion} />
          : <RemixIcon {...icon} />;
      }
    };
  } catch {
    // Without the chunk the button keeps its still icon.
    return { default: ({ icon }: MovingIconProps) => <RemixIcon {...icon} /> };
  }
});

// The Kubai line icon, for a view that knows the icon style itself.
export function KubaiMovingIcon({ icon, motion }: MovingIconProps) {
  return <Suspense fallback={<RemixIcon {...icon} />}><LoadedMovingIcon icon={icon} motion={motion} /></Suspense>;
}

export function HoverMotionIcon({ settings, ...icon }: RemixIconSpec & { settings: SettingSource }) {
  const kubaiIcons = useSetting(settings, iconStyle) === 'kubai-line';
  const motion = useSetting(settings, motionEffectsEnabled);
  return kubaiIcons ? <KubaiMovingIcon icon={icon} motion={motion} /> : <RemixIcon {...icon} />;
}

// Draws icons for a view shared with the overlay, whose script cannot load
// the moving icons on demand.
export function createHoverMotionIconRenderer(settings: SettingSource): (icon: RemixIconSpec) => ReactNode {
  return (icon) => <HoverMotionIcon {...icon} settings={settings} />;
}
