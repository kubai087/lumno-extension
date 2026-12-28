import { act } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';
import { PopupView, type PopupActionGroupModel, type PopupActionModel, type PopupHandlers, type PopupModel } from './popup-view';
import { getTags } from '../../../tests/fakes/dom';
import { queryHtmlElement, queryHtmlTag } from '../../shared/dom-lookup';

const TOOLS: PopupActionGroupModel = {
  id: 'tools',
  actions: [
    { id: 'copy', label: 'Copy link', tooltip: '⇧⌘C', iconName: 'ri-link', disabled: false },
    { id: 'clip', label: 'Web clip', tooltip: '', iconName: 'ri-screenshot-2-line', disabled: false }
  ]
};

// The model with one more tool, such as picture-in-picture.
function withTool(model: PopupModel, tool: PopupActionModel): PopupModel {
  return {
    ...model,
    actionGroups: model.actionGroups.map((group) => (
      group.id === 'tools' ? { ...group, actions: [...group.actions, tool] } : group
    ))
  };
}

function createModel(overrides: Partial<PopupModel> = {}): PopupModel {
  return {
    page: { title: 'Kyoto walk', host: 'www.bilibili.com', iconUrl: 'icon.png', iconName: 'ri-global-line' },
    actionsLabel: 'Page actions',
    actionGroups: [
      { id: 'search', actions: [{ id: 'search', label: 'Open command bar', tooltip: '⇧⌘K', iconName: 'ri-search-line', disabled: false }] },
      {
        id: 'save',
        actions: [
          { id: 'shortcut', label: 'Add shortcut', tooltip: 'Add this page to your Lumno New Tab shortcuts', iconName: 'ri-apps-2-add-line', disabled: true },
          { id: 'laterList', label: 'Open Read later', tooltip: '', iconName: 'ri-book-shelf-line', disabled: false }
        ]
      },
      TOOLS
    ],
    actionPanel: null,
    notice: null,
    settings: {
      label: 'Quick settings',
      expanded: true,
      sections: [
        {
          id: 'command-bar',
          title: 'Command bar',
          rows: [
            {
              kind: 'segmented',
              id: 'overlaySize',
              label: 'Size',
              value: 'standard',
              options: [
                { value: 'compact', label: 'Compact' },
                { value: 'standard', label: 'Standard' },
                { value: 'large', label: 'Large' }
              ]
            },
            { kind: 'switch', id: 'overlayPageTheme', label: 'Match page colors', checked: true }
          ]
        },
        {
          id: 'general',
          title: 'General',
          rows: [
            { kind: 'switch', id: 'selectionQuickActions', label: 'Selection quick actions', checked: false },
            {
              kind: 'segmented',
              id: 'theme',
              label: 'Theme',
              value: 'dark',
              options: [
                { value: 'system', label: 'System' },
                { value: 'light', label: 'Light' },
                { value: 'dark', label: 'Dark' }
              ]
            }
          ]
        }
      ]
    },
    links: [
      { id: 'release', label: 'What’s new', iconName: 'ri-sparkling-2-line' },
      { id: 'feedback', label: 'Feedback', iconName: 'ri-chat-smile-2-line' },
      { id: 'shortcuts', label: 'Shortcuts', iconName: 'ri-keyboard-box-line' },
      { id: 'settings', label: 'Settings', iconName: 'ri-settings-3-line' }
    ],
    sync: { label: 'WebDAV synced · 2 minutes ago', tone: 'ok' },
    version: 'Lumno 1.1.3',
    ...overrides
  };
}

function mount(model: PopupModel) {
  const host = document.createElement('main');
  document.body.appendChild(host);
  const handlers = {
    onAction: vi.fn<PopupHandlers['onAction']>(),
    onSwitch: vi.fn<PopupHandlers['onSwitch']>(),
    onSelect: vi.fn<PopupHandlers['onSelect']>(),
    onSettingsToggle: vi.fn<PopupHandlers['onSettingsToggle']>(),
    onActionMenuToggle: vi.fn<PopupHandlers['onActionMenuToggle']>(),
    onLink: vi.fn<PopupHandlers['onLink']>(),
    onShowTooltip: vi.fn<PopupHandlers['onShowTooltip']>(),
    onHideTooltip: vi.fn<PopupHandlers['onHideTooltip']>(),
    bindTruncationTooltip: vi.fn<PopupHandlers['bindTruncationTooltip']>()
  } satisfies PopupHandlers;
  const root = createRoot(host);
  // Draws the view again with a new model, as the popup's root does.
  const controller = {
    render: (next: PopupModel) => root.render(<PopupView handlers={handlers} model={next} />)
  };
  act(() => controller.render(model));
  return { host, handlers, controller };
}

describe('Toolbar popup', () => {
  it('shows the page and its actions with their states', () => {
    const { host, handlers } = mount(createModel());
    expect(host.querySelector('.x-lumno-popup__page-title')?.textContent).toBe('Kyoto walk');
    expect(host.querySelector('.x-lumno-popup__page-host')?.textContent).toBe('www.bilibili.com');
    expect(host.querySelector('.x-lumno-popup__page-icon img')?.getAttribute('src')).toBe('icon.png');

    const groups = Array.from(getTags(host, '.x-lumno-popup__action-group', 'div'));
    expect(groups.map((group) => [
      group.dataset.group,
      group.dataset.count,
      getTags(group, '.x-lumno-popup__action', 'button').map((button) => button.dataset.action)
    ])).toEqual([
      ['search', '1', ['search']],
      ['save', '2', ['shortcut', 'laterList']],
      ['tools', '2', ['copy', 'clip']]
    ]);
    const button = (id: string) => queryHtmlTag(host, `[data-action="${id}"]`, 'button');
    expect(button('search')?.textContent).toBe('Open command bar');
    expect(button('search')?.dataset.tooltip).toBe('⇧⌘K');
    expect(button('copy')?.textContent).toBe('Copy link');
    expect(button('copy')?.querySelector('.ri-link')).not.toBeNull();
    expect(button('copy')?.dataset.tooltip).toBe('⇧⌘C');
    expect(button('shortcut')?.dataset.tooltip).toBe('Add this page to your Lumno New Tab shortcuts');
    expect(button('shortcut')?.disabled).toBe(true);
    expect(button('clip')?.hasAttribute('data-tooltip')).toBe(false);

    ['search', 'clip', 'shortcut', 'laterList'].forEach((id) => act(() => button(id)?.click()));
    expect(handlers.onAction.mock.calls.map(([id]) => id)).toEqual(['search', 'clip', 'laterList']);
  });

  it('opens an action’s options from its chevron', () => {
    const pip = {
      id: 'pip' as const,
      label: 'Picture-in-picture',
      tooltip: 'Float this page’s video in a small window',
      iconName: 'ri-picture-in-picture-2-line' as const,
      disabled: true,
      menu: { label: 'Auto picture-in-picture', expanded: false }
    };
    const base = createModel();
    const { host, handlers, controller } = mount(withTool(base, pip));
    expect(queryHtmlElement(host, '[data-group="tools"]')?.dataset.count).toBe('3');
    const cell = queryHtmlElement(host, '[data-action="pip"]')?.parentElement;
    expect(cell?.dataset.hasMenu).toBe('true');
    expect(queryHtmlTag(host, '[data-action="pip"]', 'button')?.disabled).toBe(true);
    const chevron = (cell ? queryHtmlTag(cell, '.x-lumno-popup__action-menu', 'button') : null);
    expect(chevron?.disabled).toBe(false);
    expect(chevron?.getAttribute('aria-expanded')).toBe('false');
    expect(chevron?.getAttribute('aria-label')).toBe('Auto picture-in-picture');
    act(() => chevron?.click());
    expect(handlers.onActionMenuToggle).toHaveBeenCalledWith('pip', true);
    expect(handlers.onAction).not.toHaveBeenCalled();

    act(() => controller.render({
      ...withTool(base, { ...pip, menu: { ...pip.menu, expanded: true } }),
      actionPanel: {
        actionId: 'pip',
        expanded: true,
        rows: [{ kind: 'switch', id: 'autoPip', label: 'Auto picture-in-picture', hint: 'A playing video floats when you switch tabs', checked: true }]
      }
    }));
    const panel = queryHtmlElement(host, '.x-lumno-popup__action-panel');
    expect(panel?.id).toBe(chevron?.getAttribute('aria-controls'));
    expect(panel?.querySelector('.x-lumno-popup__row-hint')?.textContent).toBe('A playing video floats when you switch tabs');
    const toggle = (panel ? queryHtmlTag(panel, 'input[role="switch"]', 'input') : null);
    expect(toggle?.checked).toBe(true);
    act(() => toggle?.click());
    expect(handlers.onSwitch).toHaveBeenCalledWith('autoPip', false);
    expect(panel?.dataset.expanded).toBe('true');
    expect(panel?.hasAttribute('inert')).toBe(false);

    // Folding keeps the panel mounted so it can animate closed.
    act(() => controller.render({
      ...withTool(base, pip),
      actionPanel: {
        actionId: 'pip',
        expanded: false,
        rows: [{ kind: 'switch', id: 'autoPip', label: 'Auto picture-in-picture', checked: true }]
      }
    }));
    expect(host.querySelector('.x-lumno-popup__action-panel')).toBe(panel);
    expect(panel?.dataset.expanded).toBe('false');
    expect(panel?.hasAttribute('inert')).toBe(true);
  });

  it('falls back to an icon when the page has no image', () => {
    const { host } = mount(createModel({
      page: { title: 'Other extension', host: 'other', iconUrl: '', iconName: 'ri-puzzle-line' }
    }));
    expect(host.querySelector('.x-lumno-popup__page-icon .ri-puzzle-line')).not.toBeNull();
    expect(host.querySelector('.x-lumno-popup__page-icon img')).toBeNull();
  });

  it('shows an error notice', () => {
    const { host } = mount(createModel({ notice: { text: 'Couldn’t copy the link.', tone: 'error' } }));
    const notice = queryHtmlElement(host, '.x-lumno-popup__notice');
    expect(notice?.getAttribute('role')).toBe('status');
    expect(notice?.dataset.tone).toBe('error');
  });

  it('renders setting sections and reports changes by row id', () => {
    const { host, handlers } = mount(createModel());
    expect(Array.from(host.querySelectorAll('.x-lumno-popup__section-title')).map((title) => title.textContent))
      .toEqual(['Command bar', 'General']);

    const selection = queryHtmlTag(host, '[data-setting="selectionQuickActions"] input[role="switch"]', 'input');
    expect(selection?.checked).toBe(false);
    expect(host.querySelector(`label[for="${selection?.id}"]`)?.textContent).toBe('Selection quick actions');
    act(() => selection?.click());
    expect(handlers.onSwitch).toHaveBeenCalledWith('selectionQuickActions', true);

    const sizes = Array.from(getTags(host, '[data-setting="overlaySize"] [role="radio"]', 'button'));
    expect(sizes.map((option) => option.getAttribute('aria-checked'))).toEqual(['false', 'true', 'false']);
    act(() => sizes[2].click());
    expect(handlers.onSelect).toHaveBeenCalledWith('overlaySize', 'large');

    const themes = Array.from(getTags(host, '[data-setting="theme"] [role="radio"]', 'button'));
    expect(themes.map((option) => option.tabIndex)).toEqual([-1, -1, 0]);
    act(() => {
      themes[2].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    });
    expect(handlers.onSelect).toHaveBeenLastCalledWith('theme', 'system');
  });

  it('folds the settings and reports the toggle', () => {
    const { host, handlers } = mount(createModel({
      settings: { ...createModel().settings, expanded: false }
    }));
    const toggle = queryHtmlTag(host, '.x-lumno-popup__settings-toggle', 'button');
    expect(toggle?.textContent).toBe('Quick settings');
    expect(toggle?.querySelectorAll('.ri-icon')).toHaveLength(1);
    expect(toggle?.getAttribute('aria-expanded')).toBe('false');
    expect(host.querySelector('.x-lumno-popup__settings-panel')?.hasAttribute('inert')).toBe(true);
    act(() => toggle?.click());
    expect(handlers.onSettingsToggle).toHaveBeenCalledWith(true);
  });

  it('shows footer links as named icons', () => {
    const { host, handlers } = mount(createModel({
      sync: { label: 'WebDAV sync failed', tone: 'error' }
    }));
    expect(host.querySelector('.x-lumno-popup__version')?.textContent).toBe('Lumno 1.1.3');
    const links = Array.from(getTags(host, '[data-link]', 'button'));
    expect(links.map((link) => [link.getAttribute('aria-label'), link.dataset.tooltip, link.textContent]))
      .toEqual([
        ['What’s new', 'What’s new', ''],
        ['Feedback', 'Feedback', ''],
        ['Shortcuts', 'Shortcuts', ''],
        ['Settings', 'Settings', '']
      ]);
    const sync = queryHtmlTag(host, '.x-lumno-popup__sync', 'button');
    expect(sync?.getAttribute('aria-label')).toBe('WebDAV sync failed');
    expect(sync?.dataset.tone).toBe('error');
    expect(sync?.querySelector('.ri-error-warning-line')).not.toBeNull();
    act(() => links[2].click());
    act(() => sync?.click());
    act(() => links[0].click());
    expect(handlers.onLink.mock.calls.map((call) => call[0]))
      .toEqual(['shortcuts', 'sync', 'release']);
  });

  it('shows a throttled sync as waiting', () => {
    const { host } = mount(createModel({ sync: { label: 'WebDAV waiting to retry', tone: 'waiting' } }));
    const sync = queryHtmlTag(host, '.x-lumno-popup__sync', 'button');
    expect(sync?.dataset.tone).toBe('waiting');
    expect(sync?.querySelector('.ri-time-line')).not.toBeNull();
  });

  it('shows a control\'s tooltip on hover and focus, and binds the page lines for long text', () => {
    const { host, handlers } = mount(createModel());
    const copy = queryHtmlTag(host, '[data-action="copy"]', 'button');
    if (!copy) throw new Error('Expected the copy action');
    act(() => {
      copy.dispatchEvent(new MouseEvent('mouseover', { bubbles: true, relatedTarget: document.body }));
    });
    expect(handlers.onShowTooltip).toHaveBeenLastCalledWith(copy, '⇧⌘C');
    act(() => {
      copy.dispatchEvent(new MouseEvent('mouseout', { bubbles: true, relatedTarget: document.body }));
    });
    expect(handlers.onHideTooltip).toHaveBeenCalledTimes(1);
    act(() => copy.focus());
    expect(handlers.onShowTooltip).toHaveBeenCalledTimes(2);
    expect(copy.classList.contains('_x_extension_tooltip_host_2026_unique_')).toBe(true);
    expect(handlers.bindTruncationTooltip.mock.calls.map(([element]) => element?.className))
      .toEqual(['x-lumno-popup__page-title', 'x-lumno-popup__page-host']);
  });

  it('leaves the sync link out without WebDAV', () => {
    const { host } = mount(createModel({ sync: null }));
    expect(host.querySelector('.x-lumno-popup__sync')).toBeNull();
  });
});
