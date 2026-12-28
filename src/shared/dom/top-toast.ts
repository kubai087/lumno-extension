// Lumno's top toast at the top of a small extension page (the toolbar popup,
// the read later list). Its element is made on first use and takes the page's
// theme each time it shows.
import * as LumnoToast from '../ui/toast';

class TopToast {
  private readonly doc: Document;
  private readonly win: Window;
  private shown: { element: HTMLElement; controller: ReturnType<typeof LumnoToast.createToastController> } | null = null;

  constructor(doc: Document, win: Window) {
    this.doc = doc;
    this.win = win;
  }

  show(message: string, duration: number, options: { error?: boolean } = {}): void {
    const shown = this.shown || this.create();
    if (this.doc.body.getAttribute('data-theme') === 'dark') {
      shown.element.setAttribute('data-theme', 'dark');
    } else {
      shown.element.removeAttribute('data-theme');
    }
    shown.controller.show(message, { ...options, duration });
  }

  private create(): NonNullable<TopToast['shown']> {
    const element = this.doc.createElement('div');
    element.className = 'x-lumno-toast';
    element.setAttribute('data-show', 'false');
    element.setAttribute('role', 'status');
    element.setAttribute('aria-live', 'polite');
    element.style.setProperty('--x-lumno-toast-top', '12px');
    this.doc.body.appendChild(element);
    this.shown = { element, controller: LumnoToast.createToastController(element, { windowObj: this.win }) };
    return this.shown;
  }
}

export { TopToast };
