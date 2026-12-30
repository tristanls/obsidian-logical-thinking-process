import { along, BENEATH, BESIDE, isBox } from './around.ts';
import type { Box } from './around.ts';
import { BOX_WIDTH, HEIGHT, widthOf } from './drawing.ts';
import type { Drift } from './drift.ts';
import type { Drawing, Point } from './drawing.ts';
import { pointsAlong, routeOf, runsBehind, TURN } from './route.ts';
import { leaning } from './spread.ts';

export interface Arranged {
  /** Where the boxes of the branch go, also those that stand there already. */
  places: Map<string, Point>;
  /** How many boxes of the branch stay because they also support something outside it. */
  stayed: number;
}

/** The measured size of each box. */
export type Sizes = ReadonlyMap<string, { width?: number; height?: number }>;

/** How far something that is drawn at a box, but moves with it, reaches above and beneath it. */
export type Reaching = ReadonlyMap<string, { above: number; beneath: number }>;

/** Something that stays where it is. */
type Area = Point & { id: string; width: number; height: number };

/** Boxes in their final order, with places relative to each other. */
interface Block {
  x: Map<string, number>;
  /** Counted from the topmost row of the block. */
  row: Map<string, number>;
  /** How far the block reaches in each row, beginning with its topmost. */
  rows: { left: number; right: number }[];
}

/**
 * Arranges what stands beneath a box in rows, each cause beneath the lowest of its effects.
 * The box itself stays where it is, and so does whatever also supports something outside the branch, directly or not.
 * Nothing stands quite in line, by as much as `drift` says, because exact rows look as if a machine had made them.
 * What moves is placed around what stays, and if the way is not far, so that no line in the branch runs behind a box.
 */
export function arrange(drawing: Drawing, sizes: Sizes, root: string, drift: Drift, reaching: Reaching = new Map()): Arranged | { refused: string } {
  const boxes = new Map(drawing.shapes.filter(isBox).map((box) => [box.id, box]));
  const start = boxes.get(root);
  if (start === undefined) return { refused: 'Select an entity.' };
  const { order, causes } = branchBeneath(drawing, start);
  if (order.length === 1) return { refused: 'There is nothing beneath this entity.' };
  const own = supportingOnly(drawing, root, order);
  if (own.size === 0) return { refused: 'Everything beneath this entity also supports something outside the branch, so it stays where it is.' };

  const depth = new Map([[root, 0]]);
  const above = new Map<string, string>();
  for (const effect of order) {
    for (const { id } of causes.get(effect)!) {
      if (!own.has(id) || (depth.get(id) ?? 0) > depth.get(effect)!) continue;
      depth.set(id, depth.get(effect)! + 1);
      above.set(id, effect);
    }
  }
  const under = new Map(order.map((id) => [id, causes.get(id)!.filter((cause) => above.get(cause.id) === id).map((cause) => cause.id)]));
  const entityOf = (id: string) => boxes.get(id)!.of;
  const { x: wanted, row } = arrangeAll(root, order.filter((id) => depth.has(id)), under, (word, id) => drift(word, entityOf(id)), (id) => causes.get(id)!.map((cause) => cause.id).filter((cause) => own.has(cause)));

  const heightOf = (id: string) => sizes.get(id)?.height ?? boxes.get(id)?.side ?? HEIGHT;
  /** The height of a box with the marks beneath it. */
  const reach = new Map([...row.keys()].map((id) => [id, heightOf(id) + roomForMarks(drawing, boxes.get(id)!, heightOf(id))]));
  const rows: string[][] = [];
  for (const [id, at] of row) (rows[at] ??= []).push(id);
  const tops = [start.y];
  const farthest = (ids: readonly string[] = [], way: 'above' | 'beneath') => Math.max(0, ...ids.map((id) => reaching.get(id)?.[way] ?? 0));
  rows.forEach((inRow, i) => {
    const between = farthest(inRow, 'beneath') + farthest(rows[i + 1], 'above');
    const room = between === 0 ? 0 : Math.max(0, between + APART - BENEATH);
    tops.push(tops.at(-1)! + room + Math.max(...inRow.map((id) => Math.max(heightOf(id) + BENEATH, reach.get(id)! + TURN))));
  });
  const topOf = (id: string) => tops[row.get(id)!]! + (id === root ? 0
    : LOOSE.together * drift('together', entityOf(above.get(id)!)) + LOOSE.alone * drift('alone', entityOf(id)));
  const x = new Map([[root, start.x]]);
  const staying = drawing.shapes.flatMap((shape): Area[] => {
    if (shape.kind === 'outline') return [];
    if (isBox(shape)) return row.has(shape.id) ? [] : [{ id: shape.id, x: shape.x, y: shape.y, width: sizes.get(shape.id)?.width ?? widthOf(shape), height: heightOf(shape.id) }];
    return along(drawing, shape.id, 'up').some(({ id }) => row.has(id)) ? [] : [shape];
  });
  const linesIn = drawing.lines.flatMap(({ kind, from, to, start, end, back }) => {
    if (kind === 'conflict' || back !== undefined || !boxes.has(from) || row.has(from)) return [];
    const effect = boxes.get(to) ?? along(drawing, to, 'up')[0];
    return effect !== undefined && row.has(effect.id) ? [{ effect, start, end }] : [];
  });
  const linesOf = new Map([...own].map((id) => [id, drawing.lines.flatMap(({ kind, from, to, end, back }) => {
    if (kind === 'conflict' || back !== undefined || from !== id) return [];
    const effect = boxes.get(to) ?? along(drawing, to, 'up')[0]!;
    return row.get(effect.id)! < row.get(id)! ? [{ effect, end }] : [];
  })]));
  rows.slice(1).forEach((inRow, i) => {
    const standing = [...staying, ...rows.slice(1, i + 1).flat().map((id) => ({ id, x: x.get(id)!, y: topOf(id), width: BOX_WIDTH, height: heightOf(id) }))];
    const curves = linesIn.filter(({ effect }) => row.get(effect.id)! <= i).map(({ effect, start, end }) =>
      rising(start, { x: end.x + x.get(effect.id)! - effect.x, y: end.y + topOf(effect.id) - effect.y }));
    const items = inRow.sort((a, b) => wanted.get(a)! - wanted.get(b)!).map((id): Item => {
      const effect = above.get(id)!;
      const y = topOf(id);
      const around = staying.filter((area) => area.y < y + reach.get(id)! + MARGIN && y < area.y + area.height + MARGIN);
      const beside = causes.get(effect)!.filter((cause) => !row.has(cause.id));
      const now = boxes.get(id)!.x;
      const lines = linesOf.get(id)!.map(({ effect: { id: to, x: left, y: top }, end }) => {
        const at = { x: end.x + x.get(to)! - left, y: end.y + topOf(to) - top };
        return { end: at, over: standing.filter((area) => area.id !== to && area.y < y && area.y + area.height > at.y) };
      });
      return {
        // It follows its effect if that had to make way.
        wanted: wanted.get(id)! + x.get(effect)! - wanted.get(effect)!,
        blocked: around.map((area) => ({ from: area.x - BOX_WIDTH - BESIDE, to: area.x + area.width + BESIDE })),
        // Beside something above it, its own line can rise.
        clear: lines.flatMap(({ end, over }) => over.flatMap((area) => [COARSE * Math.floor(startingAt(area.x - CLEAR, y, end) / COARSE), COARSE * Math.ceil(startingAt(area.x + area.width + CLEAR, y, end) / COARSE)])),
        hidden: (at) => lines.reduce((sum, { end, over }) => sum + runsBehind(routeOf(startOf(at, y, end), end, over)), 0),
        crossed: curves.flatMap((points) => {
          const near = points.filter((point) => y - CLEAR < point.y && point.y < y + heightOf(id) + CLEAR).map((point) => point.x);
          return near.length === 0 ? [] : [{ from: Math.min(...near) - BOX_WIDTH - CLEAR, to: Math.max(...near) + CLEAR }];
        }),
        rightOf: beside.filter((cause) => cause.x < now).map((cause) => cause.x),
        leftOf: beside.filter((cause) => cause.x > now).map((cause) => cause.x),
      };
    });
    makeWay(items).forEach((at, i) => x.set(inRow[i]!, at));
  });

  const places = new Map([...own].map((id) => [id, { x: Math.round(x.get(id)!), y: Math.round(topOf(id)) }]));
  return { places, stayed: order.length - 1 - own.size };
}

/** A box of a row that is to be placed; every number is the left edge of a box. */
interface Item {
  wanted: number;
  /** Where it would touch something that stays. */
  blocked: { from: number; to: number }[];
  /** Where it would cover a line. */
  crossed: { from: number; to: number }[];
  /** Places where nothing directly above is in the way of its own lines. */
  clear: number[];
  /** Behind how many boxes its own lines would run. */
  hidden: (at: number) => number;
  /** Causes of the same effect that stay, and on whose side it is to remain. */
  rightOf: number[];
  leftOf: number[];
}

/** From the left edge of a box to that of the next. */
const STEP = BOX_WIDTH + BESIDE;
/** How far a box goes out of its way for a line, or to keep its side; as distances, it counts as a square. */
const DETOUR = (3 * STEP) ** 2;
/** Between a box and a line that it avoids. */
const CLEAR = 20;
/** Between places beside something at which a box is tried; every line starts elsewhere, and exact places would be too many. */
const COARSE = 20;
/** Between what reaches into the space between two rows and the other row, also where boxes stray from it. */
const APART = 50;
/** Above and below what stays. */
const MARGIN = 34;
/**
 * How far boxes stray from an exact arrangement, at most: in height, together with the other causes of their effect and alone,
 * by an additional gap to the left, and sideways from the middle of several causes or from a single one.
 * On boards drawn by hand they stray more.
 */
const LOOSE = { together: 12, alone: 10, gap: 60, middle: 24, single: 45 };
/** What is seen at once while the text is still easy to read, and the usual distance from one row to the next. */
const SCREEN = { width: 2000, height: 1200 };
const ROW = HEIGHT + BENEATH;
/** How much larger an effect and its causes must be seen for causes to stand on one more level, which is harder to follow. */
const GAIN = 1.15;

/** Places the boxes of a row in their order, clear of each other and of what stays, as close as possible to where they are wanted. */
function makeWay(items: readonly Item[]): number[] {
  const edges = [...new Set(items.flatMap(({ blocked, crossed, clear, rightOf, leftOf }) => [...clear, ...[...blocked, ...crossed].flatMap(({ from, to }) => [from, to]), ...rightOf, ...leftOf]))];
  /** The best way to place the boxes so far, if the last of them stands at `at`. */
  interface Way { at: number; cost: number; before?: Way }
  let ways: Way[] = [{ at: -Infinity, cost: 0 }];
  items.forEach(({ wanted, blocked, crossed, hidden, rightOf, leftOf }, i) => {
    // In the best row, each box is where it is wanted, or at an edge, or right beside another box of which that is true.
    const options = new Set(items.flatMap((other, j) => [other.wanted, ...edges].map((at) => at + (i - j) * STEP)));
    const free = [...options].filter((at) => !blocked.some(({ from, to }) => from < at && at < to)).sort((a, b) => a - b);
    const next: Way[] = [];
    let best: Way | undefined;
    let seen = 0;
    for (const at of free) {
      for (; seen < ways.length && ways[seen]!.at + STEP <= at; seen++) if (best === undefined || ways[seen]!.cost < best.cost) best = ways[seen];
      if (best === undefined) continue;
      // Farther away, the distance alone costs more than a detour is worth.
      const wrong = (Math.abs(at - wanted) > 4 * STEP ? 0 : hidden(at)) + crossed.filter(({ from, to }) => from < at && at < to).length + rightOf.filter((other) => at < other).length + leftOf.filter((other) => at > other).length;
      next.push({ at, cost: best.cost + (at - wanted) ** 2 + wrong * DETOUR, before: best });
    }
    ways = next;
  });
  const places: number[] = [];
  let way: Way | undefined = ways.reduce((best, one) => (one.cost < best.cost ? one : best));
  for (; way?.before !== undefined; way = way.before) places.unshift(way.at);
  return places;
}

/** Where the line of a box starts, given the left edge of the box. */
function startOf(left: number, y: number, end: Point): Point {
  const middle = { x: left + BOX_WIDTH / 2, y };
  return { x: middle.x + leaning(middle, end, BOX_WIDTH), y };
}

/** The left edge of a box whose line starts at `x`, nearly. */
function startingAt(x: number, y: number, end: Point): number {
  // Where a box is farther to the right, so is the start of its line.
  let [left, right] = [x - BOX_WIDTH, x];
  for (let i = 0; i < 16; i++) {
    const middle = (left + right) / 2;
    if (startOf(middle, y, end).x < x) left = middle;
    else right = middle;
  }
  return (left + right) / 2;
}

/** The points of a line that turns only just beneath its effect, for which there is a way wherever there is one between the boxes. */
function rising(start: Point, end: Point): Point[] {
  return pointsAlong(start, end, { from: Math.min(start.y, end.y + TURN), to: end.y });
}

/** Every box beneath another and itself, each effect before its causes; a line that closes a loop is left out. */
function branchBeneath(drawing: Drawing, start: Box): { order: string[]; causes: Map<string, Box[]> } {
  const order: string[] = [];
  const causes = new Map<string, Box[]>();
  const open = new Set<string>();
  const visit = ({ id }: Box): void => {
    open.add(id);
    const beneath = along(drawing, id, 'down').filter((cause) => !open.has(cause.id));
    causes.set(id, beneath);
    for (const cause of beneath) if (!causes.has(cause.id)) visit(cause);
    open.delete(id);
    order.unshift(id);
  };
  visit(start);
  return { order, causes };
}

/** The boxes of a branch from which every way up leads to its root. */
function supportingOnly(drawing: Drawing, root: string, branch: readonly string[]): Set<string> {
  const own = new Set(branch.filter((id) => id !== root));
  const effects = new Map([...own].map((id) => [id, along(drawing, id, 'up')]));
  let before;
  do {
    before = own.size;
    for (const id of own) if (effects.get(id)!.some((effect) => effect.id !== root && !own.has(effect.id))) own.delete(id);
  } while (own.size < before);
  return own;
}

/** From the lower edge of an effect past the ovals, marks and `?` beneath it. */
function roomForMarks({ shapes, lines }: Drawing, effect: Box, height: number): number {
  const bottomOf = (id: string): number[] =>
    lines.filter(({ kind, to, back }) => kind !== 'conflict' && back === undefined && to === id).flatMap(({ from }) => {
      const shape = shapes.find((one) => one.id === from);
      return shape !== undefined && 'height' in shape ? [shape.y + shape.height, ...bottomOf(from)] : [];
    });
  const bottoms = bottomOf(effect.id);
  return bottoms.length === 0 ? 0 : Math.max(...bottoms) - (effect.y + height);
}

/**
 * Arranges boxes beneath each other. A cause of several effects has to end up beneath all of them;
 * where lowered causes prevent that, the branch concerned is arranged in plain rows.
 */
function arrangeAll(root: string, ids: readonly string[], under: ReadonlyMap<string, string[]>, drift: Drift, causesOf: (id: string) => string[]): Block {
  const plain = new Set<string>();
  const above = new Map([...under].flatMap(([id, causes]) => causes.map((cause) => [cause, id] as const)));
  const pathTo = (id: string): string[] => [id, ...(above.has(id) ? pathTo(above.get(id)!) : [])];
  const blockOf = (id: string): Block => {
    const { x, row, rows } = sideBySide(under.get(id)!.map(blockOf), under.get(id)!.map((cause) => LOOSE.gap * Math.abs(drift('gap', cause))), !plain.has(id));
    const beneath = under.get(id)!.map((cause) => x.get(cause)!);
    const aside = (beneath.length === 1 ? LOOSE.single : LOOSE.middle) * drift('aside', id);
    const left = beneath.length === 0 ? 0 : (beneath[0]! + beneath.at(-1)!) / 2 + aside;
    return { x: x.set(id, left), row: new Map([[id, 0], ...[...row].map(([one, at]) => [one, at + 1] as const)]), rows: [{ left, right: left + BOX_WIDTH }, ...rows] };
  };
  for (;;) {
    const block = blockOf(root);
    const before = plain.size;
    for (const effect of ids) {
      for (const cause of causesOf(effect)) {
        if (block.row.get(cause)! > block.row.get(effect)!) continue;
        const [up, other] = [pathTo(effect), pathTo(cause)];
        const shared = up.find((id) => other.includes(id))!;
        for (const id of [...up.slice(0, up.indexOf(shared) + 1), ...other.slice(0, other.indexOf(shared))]) plain.add(id);
      }
    }
    if (plain.size === before) return block;
  }
}

/**
 * Puts the causes of one effect as close together as what is beneath them allows.
 * If they do not fit on a screen in one row, some of them are lowered, so that others stand above what is beneath those.
 */
function sideBySide(blocks: readonly Block[], gaps: readonly number[], mayLower: boolean): Block {
  const plain = pack(blocks, gaps, blocks.map(() => 0));
  const seenAt = ({ x }: Block, lowest: number): number => {
    const all = blocks.map(({ row, x: own }) => x.get([...own.keys()].find((id) => row.get(id) === 0)!)!);
    return Math.min(1, SCREEN.width / (Math.max(...all) - Math.min(...all) + BOX_WIDTH), SCREEN.height / ((lowest + 1) * ROW + HEIGHT));
  };
  if (blocks.length < 2 || !mayLower) return plain;
  let best = { block: plain, scale: seenAt(plain, 0) };
  const deepest = Math.max(...blocks.map(({ rows }) => rows.length));
  for (const levels of [2, 3]) {
    let found = { block: plain, scale: 0 };
    for (let by = 1; by <= deepest; by++) {
      for (let first = 0; first < levels; first++) {
        const drops = blocks.map((_, i) => ((i + first) % levels) * by);
        const block = pack(blocks, gaps, drops);
        const scale = seenAt(block, Math.max(...drops));
        if (scale > found.scale) found = { block, scale };
      }
    }
    if (found.scale > best.scale * GAIN) best = found;
  }
  return best.block;
}

/** Puts blocks as close together as their rows allow, with a gap added before each, and each lowered by a number of rows. */
function pack(blocks: readonly Block[], gaps: readonly number[], drops: readonly number[]): Block {
  const x = new Map<string, number>();
  const row = new Map<string, number>();
  const rows: Block['rows'] = [];
  blocks.forEach((block, i) => {
    const drop = drops[i]!;
    const middle = (block.rows[0]!.left + block.rows[0]!.right) / 2;
    // The line of a lowered cause rises between its neighbors.
    const own = [...Array.from({ length: drop }, () => ({ left: middle, right: middle })), ...block.rows];
    const by = rows.length === 0 ? 0 : Math.max(...own.slice(0, rows.length).map(({ left }, at) => rows[at]!.right + BESIDE + gaps[i]! - left));
    for (const [id, left] of block.x) x.set(id, left + by);
    for (const [id, at] of block.row) row.set(id, at + drop);
    own.forEach(({ left, right }, at) => {
      const before = rows[at];
      rows[at] = { left: Math.min(before?.left ?? Infinity, left + by), right: Math.max(before?.right ?? -Infinity, right + by) };
    });
  });
  return { x, row, rows };
}
