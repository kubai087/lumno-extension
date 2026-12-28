// A row's menu, opened by its button or a right click, at the pointer or
// under the button and kept inside the panel.
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { queryHtmlTags } from '../../shared/dom-lookup';
import { RemixIcon } from '../../shared/react/remix-icon';
import type { RemixIconName } from '../../shared/ui/remix-icon';

export interface RowMenuItem {
  id: string;
  label: string;
  iconName: RemixIconName;
  onSelect(): void;
}

export interface RowMenuPosition {
  x: number;
  y: number;
}

const EDGE_GAP_PX = 8;

export function RowMenu({ items, label, position, onClose }: {
  items: readonly RowMenuItem[];
  label: string;
  position: RowMenuPosition;
  onClose(): void;
}) {
  const menuRef = useRef<HTMLDivElement>(null);
  const [offset, setOffset] = useState<{ left: number; top: number } | null>(null);

  useLayoutEffect(() => {
    const menu = menuRef.current;
    if (!menu) return;
    setOffset({
      left: Math.max(EDGE_GAP_PX, Math.min(position.x, window.innerWidth - menu.offsetWidth - EDGE_GAP_PX)),
      top: Math.max(EDGE_GAP_PX, Math.min(position.y, window.innerHeight - menu.offsetHeight - EDGE_GAP_PX))
    });
    queryHtmlTags(menu, 'button', 'button')[0]?.focus({ preventScroll: true });
  }, [position]);

  useEffect(() => {
    const closeOutside = (event: Event): void => {
      if (!(event.target instanceof Node) || !menuRef.current?.contains(event.target)) onClose();
    };
    document.addEventListener('pointerdown', closeOutside, true);
    document.addEventListener('scroll', onClose, true);
    window.addEventListener('blur', onClose);
    window.addEventListener('resize', onClose);
    return () => {
      document.removeEventListener('pointerdown', closeOutside, true);
      document.removeEventListener('scroll', onClose, true);
      window.removeEventListener('blur', onClose);
      window.removeEventListener('resize', onClose);
    };
  }, [onClose]);

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (event.key === 'Escape' || event.key === 'Tab') {
      event.preventDefault();
      onClose();
      return;
    }
    const step = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const buttons = queryHtmlTags(event.currentTarget, 'button', 'button');
    const index = buttons.findIndex((button) => button === document.activeElement);
    buttons[(index + step + buttons.length) % buttons.length]?.focus();
  };

  return (
    <div
      aria-label={label}
      className="x-lumno-read-later__menu _x_extension_menu_surface_2024_unique_"
      data-open={offset ? 'true' : 'false'}
      onKeyDown={handleKeyDown}
      ref={menuRef}
      role="menu"
      style={offset || { left: 0, top: 0 }}
    >
      {items.map((item) => (
        <button
          key={item.id}
          onClick={() => {
            onClose();
            item.onSelect();
          }}
          role="menuitem"
          type="button"
        >
          <RemixIcon name={item.iconName} />
          <span>{item.label}</span>
        </button>
      ))}
    </div>
  );
}
