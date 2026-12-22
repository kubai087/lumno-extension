// A Kubai line icon drawn as SVG that plays its motion while the control
// around it is hovered or focused.
import { useLayoutEffect, useRef, type HTMLAttributes } from 'react';
import { animate, bindTrigger } from 'kubai-icons/runtime';
import type { KubaiLineMotionIcon as KubaiLineMotionIconData } from '../ui/kubai-line-motion-icon';
import { KUBAI_LINE_MOTION_ICONS } from '../ui/kubai-line-motion-icons.generated';
import type { RemixIconName } from '../ui/remix-icon';
import { SvgTree } from './svg-tree';

// The controls whose hover and focus play the motion.
const TRIGGER_SELECTOR = 'button, a[href], [role="button"], [role="tab"], [role="menuitem"]';

// The moving Kubai icon that replaces a Remix glyph, when there is one.
export function findKubaiLineMotionIcon(name: RemixIconName): KubaiLineMotionIconData | null {
  return Object.entries(KUBAI_LINE_MOTION_ICONS).find(([remixName]) => remixName === name)?.[1] ?? null;
}

type KubaiLineMotionIconProps = Omit<HTMLAttributes<HTMLSpanElement>, 'children'> & {
  icon: KubaiLineMotionIconData;
  // Without motion the icon stays still.
  motion: boolean;
};

export function KubaiLineMotionIcon({ icon, motion, ...attributes }: KubaiLineMotionIconProps) {
  const frameRef = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const svg = frameRef.current?.firstElementChild;
    if (!motion || !svg) {
      return undefined;
    }
    const controller = animate(svg, icon.icon, { variant: icon.variant });
    const unbind = bindTrigger(svg.closest(TRIGGER_SELECTOR) || svg, controller, icon.icon);
    return () => {
      unbind();
      controller.destroy();
    };
  }, [icon, motion]);
  return (
    <span aria-hidden="true" {...attributes} ref={frameRef}>
      <SvgTree node={icon.node} />
    </span>
  );
}
