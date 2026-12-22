import { useId, useRef, type KeyboardEvent } from 'react';
import { useSegmentedIndicator } from '../../shared/react/segmented-indicator';
import { queryHtmlTags } from '../../shared/dom-lookup';
import type { RemixIconName } from '../../shared/ui/remix-icon';
import { RemixIcon } from '../../shared/react/remix-icon';

export interface SegmentedControlItemModel {
  iconName?: RemixIconName;
  label: string;
  labelKey: string;
  // What the option means, in the floating tooltip.
  tooltip?: string;
  tooltipKey?: string;
  value: string;
}

export interface SegmentedControlSelectModel {
  id: string;
}

export interface SegmentedControlRenderModel {
  activeValue: string;
  dataAttribute: `data-${string}`;
  disabled?: boolean;
  items: SegmentedControlItemModel[];
  select?: SegmentedControlSelectModel;
}

export function SegmentedControl({
  model,
  onSelect
}: {
  model: SegmentedControlRenderModel;
  onSelect(value: string): void;
}) {
  const indicatorRef = useRef<HTMLSpanElement>(null);
  const descriptionId = useId();
  const hasActiveItem = model.items.some((item) => item.value === model.activeValue);
  const itemSignature = model.items
    .map((item) => `${item.value}\u0000${item.label}`)
    .join('\u0001');

  useSegmentedIndicator(
    indicatorRef,
    `${model.activeValue}\u0002${model.dataAttribute}\u0002${itemSignature}`
  );

  const handleKeyDown = (
    event: KeyboardEvent<HTMLButtonElement>,
    currentIndex: number
  ) => {
    if (model.disabled || model.items.length < 2) {
      return;
    }
    // Radio group keys: arrows move the selection, wrapping; Home/End jump.
    const { key } = event;
    const step = key === 'ArrowRight' || key === 'ArrowDown'
      ? 1
      : key === 'ArrowLeft' || key === 'ArrowUp' ? -1 : 0;
    if (!step && key !== 'Home' && key !== 'End') {
      return;
    }
    event.preventDefault();
    const nextIndex = key === 'Home'
      ? 0
      : key === 'End'
        ? model.items.length - 1
        : (currentIndex + step + model.items.length) % model.items.length;
    const nextItem = model.items[nextIndex];
    const buttonGroup = event.currentTarget.parentElement;
    onSelect(nextItem.value);
    window.requestAnimationFrame(() => {
      const buttons = (buttonGroup ? queryHtmlTags(buttonGroup, `button[${model.dataAttribute}]`, 'button') : []);
      buttons?.[nextIndex]?.focus();
    });
  };

  return (
    <>
      <span
        aria-hidden="true"
        className="_x_extension_theme_indicator_2024_unique_"
        data-ready="false"
        ref={indicatorRef}
      />
      {model.items.map((item, index) => {
        const active = item.value === model.activeValue;
        // Roving tab stop: only the selected option (or the first, when none
        // is selected) is in the tab order; arrows move between options.
        const tabStop = active || (index === 0 && !hasActiveItem);
        const dataProps = {
          [model.dataAttribute]: item.value
        };
        return (
          <button
            {...dataProps}
            aria-checked={active}
            aria-describedby={item.tooltip ? `${descriptionId}-${item.value}` : undefined}
            className={item.tooltip
              ? '_x_extension_theme_option_2024_unique_ _x_extension_tooltip_host_2026_unique_'
              : '_x_extension_theme_option_2024_unique_'}
            data-active={active ? 'true' : 'false'}
            data-i18n-tooltip={item.tooltipKey}
            data-tooltip={item.tooltip}
            disabled={model.disabled}
            key={item.value}
            onClick={() => onSelect(item.value)}
            onKeyDown={(event) => handleKeyDown(event, index)}
            role="radio"
            tabIndex={tabStop ? 0 : -1}
            type="button"
          >
            {item.iconName ? <RemixIcon name={item.iconName} /> : null}
            <span data-i18n={item.labelKey}>{item.label}</span>
            {item.tooltip ? <span hidden id={`${descriptionId}-${item.value}`}>{item.tooltip}</span> : null}
          </button>
        );
      })}
      {model.select ? (
        <select
          aria-hidden="true"
          className="_x_extension_select_2024_unique_"
          id={model.select.id}
          onChange={(event) => onSelect(event.currentTarget.value)}
          disabled={model.disabled}
          style={{ display: 'none' }}
          tabIndex={-1}
          value={model.activeValue}
        >
          {model.items.map((item) => (
            <option data-i18n={item.labelKey} key={item.value} value={item.value}>
              {item.label}
            </option>
          ))}
        </select>
      ) : null}
    </>
  );
}
