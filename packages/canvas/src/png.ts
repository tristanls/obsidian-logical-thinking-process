import { FileStore } from '@ltp/engine';
import type { Picture } from './picture.ts';
import { showTree } from './show.tsx';

/** How many pixels there are for each unit of the drawing, unless the picture would be too large for a browser. */
const SCALE = 2;
const LARGEST = 8000;

/** What the styles of the canvas have in their selectors or names, and those of the page around it do not. */
const OWN = /ltp-|react-flow|Excalifont/;

/** How long to wait until the browser has measured every box, in milliseconds, and between two looks. */
const PATIENCE = 10_000;
const LOOK = 50;

/** Draws a composed tree as a PNG in its full size, in a place of the page that nobody sees. */
export async function toPng({ tree, marks }: Pick<Picture, 'tree' | 'marks'>, page: Document): Promise<Blob> {
  const element = page.createElement('div');
  element.className = 'ltp-unseen';
  page.body.append(element);
  const ignore = () => {};
  const shown = showTree(element, { store: new FileStore(tree), marks, isStill: true, isMac: false, onFollow: ignore, onOpen: ignore, onTell: ignore, onMenu: ignore });
  try {
    await isDrawn(element);
    return await copied(element.querySelector<HTMLElement>('.ltp-still')!);
  } finally {
    shown.close();
    element.remove();
  }
}

/** Waits until every box is measured, before which it stays hidden, and nothing moves any more. */
async function isDrawn(element: HTMLElement): Promise<void> {
  let last = '';
  for (let waited = 0; waited < PATIENCE; waited += LOOK) {
    await new Promise((done) => window.setTimeout(done, LOOK));
    const nodes = [...element.querySelectorAll<HTMLElement>('.react-flow__node')];
    const now = element.innerHTML;
    if (nodes.length > 0 && nodes.every(({ style }) => style.visibility !== 'hidden') && now === last) return;
    last = now;
  }
  throw new Error('The browser did not draw it, perhaps because the window is hidden.');
}

/** An image of a still picture, made from a copy that brings its styles with it, because a browser gives no page an image of itself. */
async function copied(shown: HTMLElement): Promise<Blob> {
  const document = shown.ownerDocument;
  const [width, height] = ['--ltp-width', '--ltp-height'].map((name) => Math.ceil(Number(shown.style.getPropertyValue(name)))) as [number, number];
  const copy = shown.cloneNode(true) as HTMLElement;
  copy.classList.add('ltp-copied');
  // As shown, the drawing is scaled to the size of the element and stands in the middle of it.
  const viewport = copy.querySelector<HTMLElement>('.react-flow__viewport')!;
  const { a, e, f } = new DOMMatrix(viewport.style.transform);
  const [left, top] = [(shown.clientWidth - width * a) / 2, (shown.clientHeight - height * a) / 2];
  viewport.style.transform = `translate(${(e - left) / a}px, ${(f - top) / a}px) scale(1)`;

  const styles = [...document.styleSheets].flatMap(rulesOf).filter((rule) => OWN.test(rule)).join('\n');
  const escaped = styles.replaceAll('&', '&amp;').replaceAll('<', '&lt;');
  const body = `<div xmlns="http://www.w3.org/1999/xhtml"><style>${escaped}</style>${new XMLSerializer().serializeToString(copy)}</div>`;
  const scale = Math.min(SCALE, LARGEST / Math.max(width, height));
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width * scale}" height="${height * scale}" viewBox="0 0 ${width} ${height}"><foreignObject width="${width}" height="${height}">${body}</foreignObject></svg>`;

  const image = document.createElement('img');
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  await image.decode();
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const context = canvas.getContext('2d')!;
  context.fillStyle = '#fff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  return new Promise((done, fail) => canvas.toBlob((blob) => (blob === null ? fail(new Error('The browser made no picture.')) : done(blob)), 'image/png'));
}

/** The rules of a style sheet as text; one from elsewhere does not show them. */
function rulesOf(sheet: CSSStyleSheet): string[] {
  try {
    return [...sheet.cssRules].map(({ cssText }) => cssText);
  } catch {
    return [];
  }
}
