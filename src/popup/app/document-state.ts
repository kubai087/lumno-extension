// Whether the popup document scrolls, which follows its height.

const OVERFLOW_TOLERANCE_PX = 2;

// The browser sizes the popup to the page, up to 600px tall. Fractional
// line heights can leave the page a pixel taller than that window, which
// should not draw a scrollbar; content past the limit still scrolls.
function syncOverflow(doc: Document, win: Window): void {
  const page = doc.documentElement;
  page.style.overflowY = page.scrollHeight - win.innerHeight > OVERFLOW_TOLERANCE_PX ? 'auto' : 'hidden';
}

// Measures whenever the window or the popup's content changes height. A
// folding panel changes height in one step, after its rows fade on closing;
// measure once either settles.
function followOverflow(host: HTMLElement, doc: Document, win: Window): void {
  win.addEventListener('resize', () => syncOverflow(doc, win));
  host.addEventListener('transitionend', (event) => {
    if (event.propertyName === 'height' || event.propertyName === 'opacity') syncOverflow(doc, win);
  });
}

export { followOverflow, syncOverflow };
