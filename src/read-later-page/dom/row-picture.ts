// A row as an opaque picture, for the effects that bend it. The row in the
// page stays what is seen until it moves, so the picture need only be close.

type Rgb = [number, number, number];

interface RowPicture {
  canvas: HTMLCanvasElement;
  // The page icon's main colour; null without an icon or for a grey one.
  tint: Rgb | null;
}

const ICON_SAMPLE = 16;

function getBox(element: Element, row: DOMRect): DOMRect {
  const box = element.getBoundingClientRect();
  return new DOMRect(box.left - row.left, box.top - row.top, box.width, box.height);
}

function fitText(context: CanvasRenderingContext2D, text: string, width: number): string {
  if (context.measureText(text).width <= width + 1) return text;
  const letters = [...text];
  while (letters.length && context.measureText(`${letters.join('')}…`).width > width) letters.pop();
  return `${letters.join('')}…`;
}

function drawText(context: CanvasRenderingContext2D, text: string, style: CSSStyleDeclaration, box: DOMRect): void {
  context.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
  context.fillStyle = style.color;
  context.textBaseline = 'middle';
  context.fillText(fitText(context, text, box.width), box.left, box.top + box.height / 2);
}

function fillBox(context: CanvasRenderingContext2D, color: string, box: DOMRect, radius: number): void {
  context.beginPath();
  context.roundRect(box.left, box.top, box.width, box.height, radius);
  context.fillStyle = color;
  context.fill();
}

// The average of the icon's pixels, the colourful ones counting most.
function readTint(doc: Document, icon: HTMLImageElement): Rgb | null {
  const canvas = doc.createElement('canvas');
  canvas.width = ICON_SAMPLE;
  canvas.height = ICON_SAMPLE;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) return null;
  context.drawImage(icon, 0, 0, ICON_SAMPLE, ICON_SAMPLE);
  const { data } = context.getImageData(0, 0, ICON_SAMPLE, ICON_SAMPLE);
  const sum = [0, 0, 0];
  let total = 0;
  for (let index = 0; index < data.length; index += 4) {
    const pixel = [data[index], data[index + 1], data[index + 2]];
    const weight = (Math.max(...pixel) - Math.min(...pixel)) / 255 * data[index + 3] / 255;
    pixel.forEach((value, channel) => { sum[channel] += value * weight; });
    total += weight;
  }
  return total > ICON_SAMPLE ? [sum[0] / total / 255, sum[1] / total / 255, sum[2] / total / 255] : null;
}

function drawRowPicture(win: Window, row: Element, scale: number): RowPicture | null {
  const doc = win.document;
  const canvas = doc.createElement('canvas');
  const context = canvas.getContext('2d');
  if (!context) return null;
  const rowBox = row.getBoundingClientRect();
  canvas.width = Math.ceil(rowBox.width * scale);
  canvas.height = Math.ceil(rowBox.height * scale);
  context.scale(canvas.width / rowBox.width, canvas.height / rowBox.height);

  const whole = new DOMRect(0, 0, rowBox.width, rowBox.height);
  fillBox(context, win.getComputedStyle(doc.body).backgroundColor, whole, 0);
  fillBox(context, win.getComputedStyle(row).backgroundColor, whole, 0);
  row.querySelectorAll('.x-lumno-read-later__title, .x-lumno-read-later__host, .x-lumno-read-later__saved').forEach((element) => {
    drawText(context, element.textContent || '', win.getComputedStyle(element), getBox(element, rowBox));
  });
  row.querySelectorAll('.x-lumno-read-later__icon-button').forEach((element) => {
    const style = win.getComputedStyle(element);
    fillBox(context, style.backgroundColor, getBox(element, rowBox), Number.parseFloat(style.borderRadius) || 0);
  });
  // The icon font's glyphs are the content of a pseudo-element.
  row.querySelectorAll('.ri-icon').forEach((element) => {
    const style = win.getComputedStyle(element, '::before');
    drawText(context, style.content.replace(/^"|"$/g, ''), style, getBox(element, rowBox));
  });
  const icon = row.querySelector('img');
  const hasIcon = icon !== null && icon.complete && icon.naturalWidth > 0;
  if (hasIcon) {
    const box = getBox(icon, rowBox);
    context.drawImage(icon, box.left, box.top, box.width, box.height);
  }
  return { canvas, tint: hasIcon ? readTint(doc, icon) : null };
}

export { drawRowPicture };
export type { Rgb };
