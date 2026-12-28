import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { isNode } from '../../shared/dom-guards';
import { RemixIcon } from '../../shared/react/remix-icon';
import type { RemixIconName } from '../../shared/ui/remix-icon';

export interface FeedbackSupportQr {
  alt: string;
  closeLabel: string;
  imageUrl: string;
  title: string;
}

export interface FeedbackSupportItem {
  href: string;
  iconName: RemixIconName;
  key: string;
  label: string;
  labelKey: string;
  /** Shows this QR code in a popover instead of opening the link. */
  qr?: FeedbackSupportQr | null;
}

export interface FeedbackSupportHelpCopy {
  description?: string;
  descriptionKey?: string;
  title: string;
  titleKey: string;
}

export interface FeedbackSupportAskDemoResult {
  detail: string;
  title: string;
}

/** The hover demo of asking the Help Center from the search box: lm, the key that enters it, then a question. */
export interface FeedbackSupportAskDemo {
  caption: string;
  captionKey: string;
  /** The Help Center description with an {ask} slot, where the demo's trigger sits. */
  descriptionTemplate: string;
  iconUrl: string;
  /** The key that enters the site search. */
  keyLabel: string;
  label: string;
  labelKey: string;
  prefix: string;
  providerName: string;
  query: string;
  results: FeedbackSupportAskDemoResult[];
}

export interface FeedbackSupportHelp extends FeedbackSupportHelpCopy {
  ask?: FeedbackSupportAskDemo | null;
  href: string;
  label: string;
  labelKey: string;
}

export interface FeedbackSupportRenderModel {
  /** Channels drawn as cards beside the Help Center rather than as tiles under it. */
  cards?: FeedbackSupportItem[];
  heading: string;
  headingKey: string;
  help?: FeedbackSupportHelp | null;
  items: FeedbackSupportItem[];
}

/** A tile after the channels that runs an action in the extension rather than opening a link, e.g. the onboarding guide. */
export interface FeedbackSupportAction {
  iconName: RemixIconName;
  id?: string;
  label: string;
  labelKey?: string;
  onClick(): void;
}


const TILE_CLASS = '_x_extension_feedback_support_link_2026_unique_';
const HELP_CARD_CLASS = '_x_extension_feedback_support_help_card_2026_unique_';
const HELP_TITLE_CLASS = '_x_extension_feedback_support_help_title_2026_unique_';

function FeedbackSupportActionTile({ action }: { action: FeedbackSupportAction }) {
  return (
    <button className={TILE_CLASS} id={action.id} onClick={action.onClick} type="button">
      <RemixIcon name={action.iconName} size={16} />
      <span data-i18n={action.labelKey}>{action.label}</span>
    </button>
  );
}

// A channel's icon and label, as a tile under the Help Center or as a card beside it.
function FeedbackSupportItemFace({ card, item }: { card?: boolean; item: FeedbackSupportItem }) {
  return card ? (
    <>
      <span className="_x_extension_feedback_support_help_icon_2026_unique_" aria-hidden="true">
        <RemixIcon name={item.iconName} size={20} />
      </span>
      <span className={HELP_TITLE_CLASS} data-i18n={item.labelKey}>{item.label}</span>
    </>
  ) : (
    <>
      <RemixIcon name={item.iconName} size={16} />
      <span data-i18n={item.labelKey}>{item.label}</span>
    </>
  );
}

function FeedbackSupportItemLink({ card, item }: { card?: boolean; item: FeedbackSupportItem }) {
  return item.qr ? (
    <FeedbackSupportQrButton card={card} item={item} qr={item.qr} />
  ) : (
    <a
      className={card ? HELP_CARD_CLASS : TILE_CLASS}
      data-feedback-support={item.key}
      href={item.href}
      rel="noreferrer noopener"
      target="_blank"
    >
      <FeedbackSupportItemFace card={card} item={item} />
    </a>
  );
}

function FeedbackSupportQrButton({ card, item, qr }: { card?: boolean; item: FeedbackSupportItem; qr: FeedbackSupportQr }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const popoverId = `_x_extension_feedback_support_qr_${item.key}_2026_unique_`;

  useEffect(() => {
    if (!open) {
      return undefined;
    }
    const handlePointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(isNode(event.target) ? event.target : null)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    document.addEventListener('pointerdown', handlePointerDown, true);
    document.addEventListener('keydown', handleKeyDown, true);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown, true);
      document.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [open]);

  return (
    <div className="_x_extension_feedback_support_qr_anchor_2026_unique_" ref={rootRef}>
      <button
        aria-controls={popoverId}
        aria-expanded={open ? 'true' : 'false'}
        aria-haspopup="dialog"
        className={card ? HELP_CARD_CLASS : TILE_CLASS}
        data-feedback-support={item.key}
        data-open={open ? 'true' : 'false'}
        onClick={() => setOpen((value) => !value)}
        ref={buttonRef}
        type="button"
      >
        <FeedbackSupportItemFace card={card} item={item} />
        <RemixIcon name="ri-qr-code-line" size={card ? 16 : undefined} />
      </button>
      <div
        aria-hidden={open ? undefined : 'true'}
        aria-label={qr.title}
        className="_x_extension_menu_surface_2024_unique_ _x_extension_feedback_support_qr_popover_2026_unique_"
        data-open={open ? 'true' : 'false'}
        id={popoverId}
        role="dialog"
      >
        <div className="_x_extension_feedback_support_qr_header_2026_unique_">
          <p>{qr.title}</p>
          <button
            aria-label={qr.closeLabel}
            className="_x_extension_feedback_support_qr_close_2026_unique_"
            onClick={() => {
              setOpen(false);
              buttonRef.current?.focus();
            }}
            tabIndex={open ? 0 : -1}
            type="button"
          >
            <RemixIcon name="ri-close-line" size={16} />
          </button>
        </div>
        <img
          alt={qr.alt}
          className="_x_extension_feedback_support_qr_image_2026_unique_"
          height="1596"
          loading="lazy"
          src={qr.imageUrl}
          width="1080"
        />
      </div>
    </div>
  );
}

type AskDemoPhase = 'idle' | 'prefix' | 'tab' | 'question' | 'results';

interface AskDemoFrame {
  chars: number;
  duration: number;
  phase: AskDemoPhase;
}

// One loop of the demo: type the keyword, press the key, type the question, then show the pages.
export function buildAskDemoFrames(prefix: string, query: string): AskDemoFrame[] {
  const prefixChars = Array.from(prefix);
  const queryChars = Array.from(query);
  const queryStep = Math.max(50, Math.min(130, Math.round(1500 / Math.max(1, queryChars.length))));
  return [
    { phase: 'idle', chars: 0, duration: 700 },
    ...prefixChars.map((_, index) => ({ phase: 'prefix' as const, chars: index + 1, duration: 200 })),
    { phase: 'tab', chars: prefixChars.length, duration: 700 },
    { phase: 'question', chars: 0, duration: 450 },
    ...queryChars.map((_, index) => ({ phase: 'question' as const, chars: index + 1, duration: queryStep })),
    { phase: 'results', chars: queryChars.length, duration: 2800 }
  ];
}

function prefersReducedMotion() {
  return typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function FeedbackSupportAskDemoView({ demo, playing }: { demo: FeedbackSupportAskDemo; playing: boolean }) {
  const frames = useMemo(() => buildAskDemoFrames(demo.prefix, demo.query), [demo.prefix, demo.query]);
  const [frameIndex, setFrameIndex] = useState(0);
  const reducedMotion = useMemo(prefersReducedMotion, []);

  useEffect(() => {
    if (!playing || reducedMotion) {
      setFrameIndex(reducedMotion ? frames.length - 1 : 0);
      return undefined;
    }
    const timer = window.setTimeout(() => {
      setFrameIndex((index) => (index + 1) % frames.length);
    }, frames[frameIndex]?.duration ?? 400);
    return () => window.clearTimeout(timer);
  }, [frameIndex, frames, playing, reducedMotion]);

  const frame = frames[Math.min(frameIndex, frames.length - 1)];
  const inProvider = frame.phase === 'question' || frame.phase === 'results';
  const text = inProvider
    ? Array.from(demo.query).slice(0, frame.chars).join('')
    : Array.from(demo.prefix).slice(0, frame.chars).join('');

  return (
    <div className="_x_extension_help_ask_demo_2026_unique_" data-phase={frame.phase} aria-hidden="true">
      <div className="_x_extension_help_ask_demo_field_2026_unique_">
        <RemixIcon name="ri-search-line" />
        {inProvider ? (
          <span className="_x_extension_help_ask_demo_chip_2026_unique_">
            <img alt="" src={demo.iconUrl} />
            <span>{demo.providerName}</span>
          </span>
        ) : null}
        <span className="_x_extension_help_ask_demo_text_2026_unique_">
          <span>
            {text}
            <span className="_x_extension_help_ask_demo_caret_2026_unique_" />
          </span>
        </span>
        <kbd
          className="_x_extension_help_ask_demo_key_2026_unique_"
          data-visible={frame.phase === 'prefix' || frame.phase === 'tab' ? 'true' : 'false'}
          data-pressed={frame.phase === 'tab' ? 'true' : 'false'}
        >
          {demo.keyLabel}
        </kbd>
      </div>
      {/* Placeholder rows hold the space while the question is typed; the pages fade in over them. */}
      <div
        className="_x_extension_help_ask_demo_results_2026_unique_"
        data-visible={frame.phase === 'results' ? 'true' : 'false'}
      >
        <ul className="_x_extension_help_ask_demo_skeleton_2026_unique_">
          {demo.results.map((result) => (
            <li key={result.title}>
              <span />
              <span className="_x_extension_help_ask_demo_result_title_2026_unique_" />
              <span className="_x_extension_help_ask_demo_result_detail_2026_unique_" />
            </li>
          ))}
        </ul>
        <ul className="_x_extension_help_ask_demo_list_2026_unique_">
          {demo.results.map((result, index) => (
            <li key={result.title} style={{ '--help-ask-demo-row': index }}>
              <img alt="" src={demo.iconUrl} />
              <span className="_x_extension_help_ask_demo_result_title_2026_unique_">{result.title}</span>
              <span className="_x_extension_help_ask_demo_result_detail_2026_unique_">{result.detail}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

// Inline words in the Help Center description: hover or focus shows how to ask from the search box, playing while open.
function FeedbackSupportAskHint({ demo }: { demo: FeedbackSupportAskDemo }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLSpanElement>(null);
  const popoverRef = useRef<HTMLSpanElement>(null);
  const timerRef = useRef(0);
  const [shift, setShift] = useState(0);
  const popoverId = '_x_extension_help_ask_popover_2026_unique_';

  const schedule = (next: boolean, delay: number) => {
    window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => setOpen(next), delay);
  };

  useEffect(() => () => window.clearTimeout(timerRef.current), []);

  // The popover opens under the words; near the window's right edge it slides left to stay in view.
  useLayoutEffect(() => {
    if (!open || !rootRef.current || !popoverRef.current) {
      return;
    }
    const start = rootRef.current.getBoundingClientRect().left;
    const room = document.documentElement.clientWidth - 16 - (start + popoverRef.current.offsetWidth);
    setShift(Math.max(0, Math.min(start - 16, -room)));
  }, [open]);

  useEffect(() => {
    if (!open) {
      return undefined;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        window.clearTimeout(timerRef.current);
        setOpen(false);
      }
    };
    const handlePointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(isNode(event.target) ? event.target : null)) {
        window.clearTimeout(timerRef.current);
        setOpen(false);
      }
    };
    document.addEventListener('keydown', handleKeyDown, true);
    document.addEventListener('pointerdown', handlePointerDown, true);
    return () => {
      document.removeEventListener('keydown', handleKeyDown, true);
      document.removeEventListener('pointerdown', handlePointerDown, true);
    };
  }, [open]);

  return (
    <span
      className="_x_extension_help_ask_anchor_2026_unique_"
      onBlur={(event) => {
        if (!rootRef.current?.contains(isNode(event.relatedTarget) ? event.relatedTarget : null)) {
          schedule(false, 0);
        }
      }}
      onFocus={() => schedule(true, 0)}
      onMouseEnter={() => schedule(true, 120)}
      onMouseLeave={() => schedule(false, 160)}
      ref={rootRef}
    >
      <button
        aria-controls={popoverId}
        aria-describedby={popoverId}
        aria-expanded={open ? 'true' : 'false'}
        className="_x_extension_help_ask_trigger_2026_unique_"
        data-feedback-support="help-center-ask"
        data-open={open ? 'true' : 'false'}
        onClick={() => {
          window.clearTimeout(timerRef.current);
          setOpen((value) => !value);
        }}
        type="button"
      >
        <span data-i18n={demo.labelKey}>{demo.label}</span>
      </button>
      <span
        className="_x_extension_menu_surface_2024_unique_ _x_extension_help_ask_popover_2026_unique_"
        data-open={open ? 'true' : 'false'}
        id={popoverId}
        ref={popoverRef}
        role="tooltip"
        style={shift ? { left: -shift } : undefined}
      >
        <FeedbackSupportAskDemoView demo={demo} playing={open} />
        <span className="_x_extension_help_ask_caption_2026_unique_" data-i18n={demo.captionKey}>
          {demo.caption}
        </span>
      </span>
    </span>
  );
}

// The description with the trigger in its {ask} slot; a translation without the slot gets it at the end.
function FeedbackSupportAskDescription({ demo }: { demo: FeedbackSupportAskDemo }) {
  const [before, ...rest] = demo.descriptionTemplate.split('{ask}');
  const after = rest.join('{ask}');
  const trigger = <FeedbackSupportAskHint demo={demo} />;
  return rest.length ? <>{before}{trigger}{after}</> : <>{before} {trigger}</>;
}

// The Help Center leads the section as a stronger card. The whole card opens
// it, while the ask hint in its description stays a control of its own.
function FeedbackSupportHelpCard({ help }: { help: FeedbackSupportHelp }) {
  return (
    <div className={HELP_CARD_CLASS}>
      <span className="_x_extension_feedback_support_help_icon_2026_unique_" aria-hidden="true">
        <RemixIcon name="ri-book-open-line" size={20} />
      </span>
      <div className="_x_extension_feedback_support_copy_2026_unique_">
        <a
          aria-label={help.label}
          className="_x_extension_feedback_support_help_link_2026_unique_"
          data-feedback-support="help-center"
          href={help.href}
          rel="noreferrer noopener"
          target="_blank"
        >
          <span className={HELP_TITLE_CLASS} data-i18n={help.titleKey}>{help.title}</span>
        </a>
        {help.ask ? (
          // A div, since the description holds a popover; no data-i18n, as it mixes copy and markup.
          <div className="_x_extension_feedback_support_help_desc_2026_unique_">
            <FeedbackSupportAskDescription demo={help.ask} />
          </div>
        ) : help.description ? (
          <p className="_x_extension_feedback_support_help_desc_2026_unique_" data-i18n={help.descriptionKey}>
            {help.description}
          </p>
        ) : null}
      </div>
    </div>
  );
}

export function FeedbackSupportView({ actions = [], cards = [], heading, headingKey, help, items }: FeedbackSupportRenderModel & {
  /** Tiles after the channels. */
  actions?: FeedbackSupportAction[];
}) {
  // Both rows share one column grid, so the cards beside the Help Center line up with the tiles.
  const columns = { '--feedback-support-columns': Math.max(2, items.length + actions.length) };
  return (
    // No visible title: the cards lead the tab, and the heading only names the section for screen readers.
    <section
      className="_x_extension_feedback_support_section_2026_unique_"
      aria-label={heading}
      data-i18n-aria-label={headingKey}
    >
      <div className="_x_extension_feedback_support_cards_2026_unique_" style={columns}>
        {help?.href || cards.length ? (
          <div className="_x_extension_feedback_support_help_row_2026_unique_">
            {help?.href ? <FeedbackSupportHelpCard help={help} /> : null}
            {cards.map((item) => <FeedbackSupportItemLink card item={item} key={item.key} />)}
          </div>
        ) : null}
        {items.length || actions.length ? (
          <nav
            className="_x_extension_feedback_support_links_2026_unique_"
            aria-label={heading}
            data-i18n-aria-label={headingKey}
          >
            {items.map((item) => <FeedbackSupportItemLink item={item} key={item.key} />)}
            {actions.map((action) => <FeedbackSupportActionTile action={action} key={action.id || action.label} />)}
          </nav>
        ) : null}
      </div>
    </section>
  );
}
