import { isBox } from './around.ts';
import { heightOf, widthOf } from './drawing.ts';
import type { Drawing, Point } from './drawing.ts';
import type { Sizes } from './arrange.ts';
import { routeOf } from './route.ts';
import type { Obstacle } from './route.ts';

/** How far a box may be moved for a line, in small steps; half its width brings it off any that rises behind it. */
const ASIDE = [0, 20, -20, 40, -40, 60, -60, 80, -80, 100, -100, 120, -120, 140, -140, 160, -160];
const UP_OR_DOWN = [0, 20, -20];
/** How far a box is moved at most for what a line gains by 1. */
const WORTH = 12;
/** What is left between boxes at least, sideways or in height. */
const APART = 30;
/** From a box, with the marks beneath it, to its causes. */
const ROOM = 60;

/** Something drawn that moves as one: a box with the marks beneath it. */
interface Piece {
  id: string;
  by: Point;
  /** The box itself comes first. */
  areas: (Obstacle & { id: string })[];
}

/**
 * Moves boxes slightly where that keeps a line from running behind one, or lets it curve as it would by itself.
 * Only the given boxes move, and none of them past another cause of the same effect.
 */
export function nudge({ shapes, lines }: Drawing, sizes: Sizes, movable: ReadonlySet<string>): Map<string, Point> {
  const pieces = new Map<string, Piece>();
  for (const box of shapes.filter(isBox)) {
    const { width = widthOf(box), height = heightOf(box, new Map()) } = sizes.get(box.id) ?? {};
    pieces.set(box.id, { id: box.id, by: { x: 0, y: 0 }, areas: [{ id: box.id, x: box.x, y: box.y, width, height }] });
  }
  // An arrow that leads back in a loop finds its way around the boxes, wherever they go.
  const rising = lines.filter(({ kind, back }) => kind !== 'conflict' && back === undefined);
  const effectOf = new Map(rising.map(({ from, to }) => [from, to]));
  /** The piece that something belongs to; a mark belongs to the effect above it. */
  const pieceOf = (id: string): Piece => pieces.get(id) ?? pieceOf(effectOf.get(id)!);
  for (const shape of shapes) if (shape.kind === 'mark' || shape.kind === 'stub') pieceOf(shape.id).areas.push(shape);

  const links = rising.map((line) => ({ ...line, cause: pieceOf(line.from), effect: pieceOf(line.to) }))
    .filter(({ cause, effect }) => cause !== effect);
  type Link = (typeof links)[number];
  const all = [...pieces.values()];
  const moved = ({ x, y }: Point, { by }: Piece) => ({ x: x + by.x, y: y + by.y });
  const areasOf = (piece: Piece) => piece.areas.map((area) => ({ ...area, ...moved(area, piece) }));
  const FARTHEST = Math.max(...ASIDE);
  /** What a line costs while one piece moves and all others stand still. */
  const costWhile = (piece: Piece, link: Link) => {
    const { from, to, start, end, cause, effect } = link;
    const isOwn = cause === piece || effect === piece;
    const [first, last] = [moved(start, cause), moved(end, effect)];
    const around = isOwn ? 2 * FARTHEST : APART;
    const [left, right] = [Math.min(first.x, last.x) - around, Math.max(first.x, last.x) + around];
    const others = all.flatMap((other) => other === piece ? [] : areasOf(other).filter((at) =>
      at.id !== from && at.id !== to && at.x <= right && at.x + at.width >= left && at.y <= first.y + APART && at.y + at.height >= last.y - APART));
    /** The least it can cost, wherever the piece goes. */
    const least = isOwn ? 0 : routeOf(first, last, others).cost;
    const now = () => {
      const areas = areasOf(piece).filter((at) => at.id !== from && at.id !== to);
      const isAway = !isOwn && areas.every((at) => at.x > right || at.x + at.width < left || at.y > first.y || at.y + at.height < last.y);
      return isAway ? least : routeOf(moved(start, cause), moved(end, effect), others.concat(areas)).cost;
    };
    return { least, now };
  };
  /** The lines that may change with a piece: its own, and those that pass it. */
  const concerned = (piece: Piece): Link[] => {
    const areas = areasOf(piece);
    const reach = FARTHEST + APART;
    return links.filter(({ start, end, cause, effect }) => {
      if (cause === piece || effect === piece) return true;
      const [first, last] = [moved(start, cause), moved(end, effect)];
      return areas.some(({ x, y, width, height }) =>
        Math.min(first.x, last.x) < x + width + reach && Math.max(first.x, last.x) > x - reach && last.y < y + height + APART && first.y > y - APART);
    });
  };
  const isApart = (a: Obstacle, b: Obstacle) =>
    a.x + a.width + APART <= b.x || b.x + b.width + APART <= a.x || a.y + a.height + APART <= b.y || b.y + b.height + APART <= a.y;
  const middle = (piece: Piece) => piece.areas[0]!.x + piece.by.x;
  const bottom = (piece: Piece) => Math.max(...piece.areas.map(({ y, height }) => y + height)) + piece.by.y;
  const top = (piece: Piece) => piece.areas[0]!.y + piece.by.y;

  for (let round = 0; round < 3; round++) {
    let isChanged = false;
    for (const id of movable) {
      const piece = pieces.get(id)!;
      const near = concerned(piece);
      const costs = near.map((link) => costWhile(piece, link));
      const before = costs.reduce((sum, { now }) => sum + now(), 0);
      const least = costs.reduce((sum, cost) => sum + cost.least, 0);
      if (before === least) continue;
      const others = all.flatMap((other) => (other === piece ? [] : areasOf(other))).filter((one) => areasOf(piece).some((area) =>
        Math.abs(one.x - area.x) < one.width + area.width + 2 * FARTHEST + APART && Math.abs(one.y - area.y) < one.height + area.height + 2 * FARTHEST));
      const own = near.filter(({ cause, effect }) => cause === piece || effect === piece);
      const siblings = own.filter(({ cause }) => cause === piece).flatMap(({ effect }) => links.filter((link) => link.effect === effect && link.cause !== piece).map(({ cause }) => cause));
      const start = piece.by;
      const sides = siblings.map((other) => Math.sign(middle(other) - middle(piece)));
      let best = { by: start, value: before * WORTH };
      for (const y of UP_OR_DOWN) {
        for (const x of ASIDE) {
          const far = Math.hypot(start.x + x, start.y + y);
          if ((x === 0 && y === 0) || Math.abs(start.x + x) > FARTHEST || Math.abs(start.y + y) > Math.max(...UP_OR_DOWN) || least * WORTH + far >= best.value) continue;
          piece.by = { x: start.x + x, y: start.y + y };
          const isInOrder = siblings.every((other, i) => Math.sign(middle(other) - middle(piece)) === sides[i]);
          const hasRoom = own.every(({ cause, effect }) => y === 0 || top(cause) < top(effect) || top(cause) >= bottom(effect) + ROOM);
          if (!isInOrder || !hasRoom || !areasOf(piece).every((area) => others.every((other) => isApart(area, other)))) continue;
          let value = far;
          for (const { now } of costs) if (value < best.value) value += now() * WORTH;
          if (value < best.value) best = { by: piece.by, value };
        }
      }
      piece.by = best.by;
      isChanged ||= best.by !== start;
    }
    if (!isChanged) break;
  }
  return new Map([...movable].map((id) => [id, moved(pieces.get(id)!.areas[0]!, pieces.get(id)!)]));
}
