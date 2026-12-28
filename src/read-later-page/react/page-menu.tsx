// The one menu every page in the list shares, opened by a right click at the
// pointer or by a page's More button. The shared select menu places itself
// against its trigger, so its host moves to the pointer or over the button.
import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { queryHtmlTag } from '../../shared/dom-lookup';
import { SelectMenu, type SelectMenuControls } from '../../shared/react/select-menu';
import type { SelectMenuOption } from '../../shared/react/select-menu/menu-options';

export interface PageMenuAnchor {
  // At the pointer, or under the More button it covers.
  kind: 'pointer' | 'button';
  left: number;
  top: number;
  width: number;
  height: number;
  // Takes the focus back when the menu closes.
  source: HTMLElement | null;
}

const MENU_MIN_WIDTH_PX = 124;
const MENU_MAX_WIDTH_PX = 240;
const MENU_Z_INDEX = 10040;
const POINTER_OFFSET_PX = -6;
const BUTTON_OFFSET_PX = 4;

export function PageMenu({ anchor, label, open, options, onAction, onClose }: {
  anchor: PageMenuAnchor | null;
  label: string;
  open: boolean;
  options: SelectMenuOption[];
  onAction(action: string): void;
  onClose(): void;
}) {
  const [host, setHost] = useState<HTMLDivElement | null>(null);
  const controlsRef = useRef<SelectMenuControls | null>(null);
  const registerControls = useCallback((controls: SelectMenuControls) => {
    controlsRef.current = controls;
  }, []);

  // The arrow keys work through the trigger, so it holds the focus while the
  // menu is open.
  useLayoutEffect(() => {
    if (!host || !anchor) return;
    controlsRef.current?.setOpen(open);
    if (open) {
      queryHtmlTag(host, '._x_extension_select_trigger_2024_unique_', 'button')?.focus({ preventScroll: true });
    } else if (host.contains(document.activeElement)) {
      anchor.source?.focus({ preventScroll: true });
    }
  }, [anchor, host, open]);

  // A click in the page beside the panel only takes the window's focus.
  useLayoutEffect(() => {
    if (!open) return undefined;
    window.addEventListener('blur', onClose);
    return () => window.removeEventListener('blur', onClose);
  }, [onClose, open]);

  const atPointer = anchor?.kind === 'pointer';
  return (
    <div
      className="_x_extension_select_wrap_2024_unique_ _x_extension_custom_select_2024_unique_ x-lumno-read-later__menu-anchor"
      data-anchor={anchor?.kind}
      data-icon-only="true"
      inert={!open}
      onContextMenu={(event) => event.preventDefault()}
      ref={setHost}
      style={anchor ? { left: anchor.left, top: anchor.top, width: anchor.width, height: anchor.height } : undefined}
    >
      {host ? (
        <SelectMenu
          config={{
            ariaLabel: label,
            iconOnly: true,
            id: 'x-lumno-read-later-page-menu',
            menuAlign: atPointer ? 'middle' : 'right',
            menuMaxWidth: MENU_MAX_WIDTH_PX,
            menuMinWidth: MENU_MIN_WIDTH_PX,
            menuPortal: true,
            menuPortalOffset: atPointer ? POINTER_OFFSET_PX : BUTTON_OFFSET_PX,
            menuPortalZIndex: MENU_Z_INDEX,
            menuWidth: 'content',
            onAction: ({ action }) => onAction(action),
            onClose,
            options,
            triggerIconName: 'ri-more-line'
          }}
          documentObj={host.ownerDocument}
          host={host}
          registerControls={registerControls}
          windowObj={window}
        />
      ) : null}
    </div>
  );
}
