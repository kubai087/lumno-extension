// A Kubai line icon that moves on hover: the drawing (with the layers the
// motion animates), the variant it is drawn in, and the icon module whose
// motion the Kubai runtime plays on it.
import type { KubaiIconData, KubaiLineVariant } from 'kubai-icons';
import type { SvgNode } from './svg-tree';

export interface KubaiLineMotionIcon {
  icon: KubaiIconData;
  variant: KubaiLineVariant;
  node: SvgNode;
}
