// Lumno's toast in a small extension page: at the top of the toolbar popup, at
// the bottom of the read later list, as far from the edge as the page's
// --x-lumno-toast-top or --x-lumno-toast-bottom says. Its element is made on
// first use and takes the page's theme each time it shows.
import * as LumnoToast from '../ui/toast';
import type { ToastShowOptions } from '../ui/toast-screen';

class SmallPageToast {
  private readonly doc: Document;
  private readonly win: Window;
  private readonly edge: 'top' | 'bottom';
  private shown: { element: HTMLElement; controller: ReturnType<typeof LumnoToast.createToastController> } | null = null;

  constructor(doc: Document, win: Window, edge: 'top' | 'bottom') {
    this.doc = doc;
    this.win = win;
    this.edge = edge;
  }

  show(message: string, duration: number, options: Pick<ToastShowOptions, 'error' | 'hint'> = {}): void {
    const shown = this.shown || this.create();
    if (this.doc.body.getAttribute('data-theme') === 'dark') {
      shown.element.setAttribute('data-theme', 'dark');
    } else {
      shown.element.removeAttribute('data-theme');
    }
    shown.controller.show(message, { ...options, duration });
  }

  private create(): NonNullable<SmallPageToast['shown']> {
    const element = this.doc.createElement('div');
    element.className = 'x-lumno-toast';
    element.setAttribute('data-show', 'false');
    element.setAttribute('role', 'status');
    element.setAttribute('aria-live', 'polite');
    element.setAttribute('data-edge', this.edge);
    this.doc.body.appendChild(element);
    this.shown = { element, controller: LumnoToast.createToastController(element, { windowObj: this.win }) };
    return this.shown;
  }
}

export { SmallPageToast };
