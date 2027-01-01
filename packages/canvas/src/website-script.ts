/**
 * Lets the reader of a website move the drawing and come closer. Without it, the page shows the whole drawing, and a click still opens what is said of an entity.
 * The website gets the text of this function, so nothing outside of it can be used here except for what every browser has.
 */
export function moveAndZoom(page: Document): void {
  const window = page.defaultView!;
  const drawing = page.querySelector<SVGSVGElement>('.drawing')!;
  const links = [...drawing.querySelectorAll('a')];
  const whole = drawing.viewBox.baseVal;
  const { x: left, y: top, width, height } = whole;
  /** The place in the drawing at the upper left corner of the window, and how many pixels a unit of the drawing has. */
  let view = { x: left, y: top, scale: 1 };
  /** Nothing was moved yet, so a window of another size shows everything again. */
  let isWhole = true;

  const show = ({ x, y, scale }: typeof view) => {
    view = { x, y, scale };
    isWhole = false;
    drawing.setAttribute('viewBox', `${x} ${y} ${drawing.clientWidth / scale} ${drawing.clientHeight / scale}`);
  };
  /** The scale at which everything is seen, but nothing is larger than usual. */
  const least = () => Math.min(1, drawing.clientWidth / width, drawing.clientHeight / height);
  const fit = () => {
    const scale = least();
    show({ scale, x: left - (drawing.clientWidth / scale - width) / 2, y: top - (drawing.clientHeight / scale - height) / 2 });
    isWhole = true;
  };
  /** Comes closer or goes away, while the place under the given point of the window stays there. */
  const zoom = (by: number, clientX: number, clientY: number) => {
    const { left: fromLeft, top: fromTop } = drawing.getBoundingClientRect();
    const scale = Math.max(least(), Math.min(3, view.scale * by));
    const [across, down] = [clientX - fromLeft, clientY - fromTop];
    show({ scale, x: view.x + across / view.scale - across / scale, y: view.y + down / view.scale - down / scale });
  };
  const move = (across: number, down: number) => show({ ...view, x: view.x - across / view.scale, y: view.y - down / view.scale });

  /** Brings a part of the drawing to the middle of what the details leave free, unless all of it is seen there already. */
  const reach = (link: Element) => {
    const area = drawing.getBoundingClientRect();
    const details = page.querySelector('section:target')?.getBoundingClientRect();
    const isBeside = details !== undefined && details.top <= area.top + 80;
    const right = isBeside ? details.left : area.right;
    const bottom = details !== undefined && !isBeside ? details.top : area.bottom;
    // What is too small to be read says nothing in the middle either.
    if (view.scale < 0.6) zoom(0.6 / view.scale, area.left, area.top);
    const box = link.getBoundingClientRect();
    if (box.left >= area.left && box.top >= area.top && box.right <= right && box.bottom <= bottom) return;
    move((area.left + right) / 2 - (box.left + box.right) / 2, (area.top + bottom) / 2 - (box.top + box.bottom) / 2);
  };
  const choose = () => {
    const { hash } = window.location;
    const chosen = links.filter((link) => hash.length > 1 && link.getAttribute('href') === hash);
    for (const link of links) link.classList.toggle('chosen', chosen.includes(link));
    return chosen;
  };

  /** Every finger or button that is down, and where it is. */
  const down = new Map<number, { x: number; y: number }>();
  let isMoved = false;
  drawing.addEventListener('pointerdown', ({ pointerId, button, clientX, clientY }) => {
    if (button !== 0) return;
    if (down.size === 0) isMoved = false;
    down.set(pointerId, { x: clientX, y: clientY });
  });
  drawing.addEventListener('pointermove', ({ pointerId, clientX, clientY }) => {
    const from = down.get(pointerId);
    if (from === undefined) return;
    // A click seldom keeps still.
    if (!isMoved && Math.hypot(clientX - from.x, clientY - from.y) < 5) return;
    // From here on it is no click, which would otherwise be taken from the link beneath.
    if (!isMoved) for (const id of down.keys()) drawing.setPointerCapture(id);
    isMoved = true;
    const to = { x: clientX, y: clientY };
    const other = [...down].find(([id]) => id !== pointerId)?.[1];
    down.set(pointerId, to);
    if (other === undefined) return move(to.x - from.x, to.y - from.y);
    move((to.x - from.x) / 2, (to.y - from.y) / 2);
    const before = Math.hypot(from.x - other.x, from.y - other.y);
    if (before > 0) zoom(Math.hypot(to.x - other.x, to.y - other.y) / before, (to.x + other.x) / 2, (to.y + other.y) / 2);
  });
  const lift = ({ pointerId }: PointerEvent) => void down.delete(pointerId);
  window.addEventListener('pointerup', lift);
  window.addEventListener('pointercancel', lift);
  drawing.addEventListener('click', (event) => {
    if (isMoved) event.preventDefault();
  }, true);
  // A browser would take a link along as if it were a file.
  drawing.addEventListener('dragstart', (event) => event.preventDefault());
  drawing.addEventListener('wheel', (event) => {
    event.preventDefault();
    // Some mice count in lines instead of pixels.
    const [across, along] = [event.deltaX, event.deltaY].map((delta) => (event.deltaMode === 1 ? delta * 20 : delta)) as [number, number];
    // Two fingers that are spread on a trackpad arrive as a wheel with Ctrl.
    if (event.ctrlKey || event.metaKey) zoom(2 ** (-Math.max(-50, Math.min(50, along)) / 50), event.clientX, event.clientY);
    else if (event.shiftKey && across === 0) move(-along, 0);
    else move(-across, -along);
  }, { passive: false });

  const near = (by: number) => {
    const { left: fromLeft, top: fromTop, width: wide, height: high } = drawing.getBoundingClientRect();
    zoom(by, fromLeft + wide / 2, fromTop + high / 2);
  };
  const buttons = page.querySelector<HTMLElement>('.buttons')!;
  buttons.hidden = false;
  buttons.addEventListener('click', ({ target }) => {
    const does = (target as Element).closest('button')?.value;
    if (does === 'fit') fit();
    else if (does !== undefined) near(does === 'closer' ? 1.5 : 1 / 1.5);
  });
  page.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && window.location.hash.length > 1) window.location.hash = '';
  });
  // Tab leads through the entities, also through those that are out of sight.
  // Chromium lets an SVG take the focus, with a frame around it, as soon as it listens for that itself.
  page.addEventListener('focusin', ({ target }) => {
    const link = (target as Element).closest('.drawing a');
    if (link?.matches(':focus-visible')) reach(link);
  });
  window.addEventListener('hashchange', () => {
    const [first, ...others] = choose();
    if (first !== undefined && !others.some((link) => link === page.activeElement)) reach(first);
  });

  window.addEventListener('resize', () => (isWhole ? fit() : show(view)));
  drawing.classList.add('moving');
  fit();
  const [first] = choose();
  if (first !== undefined) reach(first);
}
