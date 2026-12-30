import { loops } from '@ltp/engine';
import type { Area as Enclosed, Boundary, Cause, Citation, Entity, FreeNote, Group, Id, Loop, Relation, Tree } from '@ltp/engine';
import { arrowsInCloud, inColumns, sidesFacing } from './cloud.ts';
import { boundsOf, placeOfName, trace } from './curve.ts';
import { turnOf } from './route.ts';
import type { Turn } from './route.ts';
import { edgeOf, isObstacle, jointOf, linesOf, seated, sideOf } from './seat.ts';
import type { Seat } from './seat.ts';
import { around, leaning, spread } from './spread.ts';

export interface Point {
  x: number;
  y: number;
}

interface Area extends Point {
  width: number;
  height: number;
}

/** Something drawn at a place; `x` and `y` are its upper left corner. */
export type Shape =
  /**
   * An appearance of an entity or a free note. Its height follows from its text, so it is measured,
   * except that of an obstacle, which is as high as it is wide and has a `side` for both.
   */
  | ({ kind: 'entity' | 'note'; id: Id; of: Id; side?: number; seat?: Seat } & Point)
  /** The AND oval or MAG mark of a group. */
  | ({ kind: 'mark'; id: Id; group: Group } & Area)
  /** A cause without a box: a `?`, or an archived entity by its number. */
  | ({ kind: 'stub'; id: Id; cause: Cause; number?: string } & Area)
  /**
   * Stands beneath an effect for a cause above it, where a line would have to lead back down through the loop that it closes.
   * `from` and `to` are the boxes of the cause and the effect, and `says` is the text of the cause, or what the author wrote on the arrow.
   */
  | ({ kind: 'return'; id: Id; cause: Citation; from: string; to: string; loop: Loop['kind']; says: string } & Area)
  /** Drawn around the entities that a free note is about. */
  | ({ kind: 'outline'; id: string } & Area)
  /** An area or a boundary that the author drew; `name` is where the name of an area stands, or would stand if it had one. */
  | ({ kind: 'area'; id: Id; curve: Enclosed; name: Area } & Area)
  | ({ kind: 'boundary'; id: Id; curve: Boundary } & Area);

/** A line between two shapes, given by their IDs. */
export interface Line {
  /**
   * An `arrow` ends at an effect, a `member` at the mark of its group, and a `joint` is only a point, because an obstacle overlaps the box.
   * One that `breaks` leads from an injection to the middle of the line whose assumption it makes untrue.
   */
  kind: 'arrow' | 'member' | 'conflict' | 'joint' | 'breaks';
  /** That of what the line stands for, except where one cause has several lines. */
  id: string;
  of: Cause | Relation<Id>;
  from: string;
  to: string;
  start: Point;
  end: Point;
  /** Only the line that leads on from the mark of a group has them: one for each arrow that passes the mark, from left to right. */
  strands?: Strand[];
  /** Only a line that leads upwards has one. */
  turn?: Turn;
  /** The sides of the two shapes at which it starts and ends; without them it leads upwards, or a conflict from left to right or back. */
  sides?: Sides;
  /** The kind of loop that it is a part of. */
  loop?: Loop['kind'];
  /** What is assumed behind it, in an Evaporating Cloud. */
  assumed?: { count: number; broken: number };
}

/** The part of an arrow above the mark that it passes; `start` and `end` of the whole line are in the middle of all of them. */
export interface Strand {
  start: Point;
  end: Point;
  loop?: Loop['kind'];
}

export type Side = 'top' | 'right' | 'bottom' | 'left';
export interface Sides {
  start: Side;
  end: Side;
}

export interface Drawing {
  shapes: Shape[];
  lines: Line[];
  /** The arrows lead from right to left, as in an Evaporating Cloud. */
  isSideways?: true;
}

/** Narrow enough for neighbors on the first boards, whose boxes had widths of their own. */
export const BOX_WIDTH = 270;
/** Stands in for the height of a box until it is measured. */
export const HEIGHT = 100;
export const MARK = { width: 48, height: 26 };
/** From an effect to the marks beneath it, and from a mark to those of its members. */
export const GAP = 34;
/** Between marks that belong to one group. */
const BETWEEN = 12;
/** Between arrows that pass the same mark, and between the same arrows where they reach the effect. */
const PASSING = 16;
const REACHING = 20;
/** From the outermost arrows that pass a mark to its sides. */
const RIM = 16;
/** How far a line leads into a mark, so that no gap shows at an outline drawn by hand. */
const INTO = 2;
/** Between arrows that start at the same box. */
const STARTING = 24;
/** From the corner of a box to the first place where an arrow can start; an obstacle has its upper edge between cut corners. */
const CORNER = 16;
const CUT = 0.32;
const MARGIN = 30;
/** The sign of a loop; a longer text is cut off. */
export const RETURN = { width: 230, head: 28, line: 17, lines: 3, foot: 8 };
/** How many letters of its text fit on a line. */
const LETTERS = 30;
/** From the line of such a sign to the side of it that faces the other causes. */
const INSET = 16;
/** Between signs beneath each other. */
const STACK = 10;

export type Placed = Extract<Shape, { kind: 'entity' | 'note' }>;
/** The measured height of each appearance. */
export type Heights = ReadonlyMap<string, number>;

export const widthOf = (shape: Shape) => ('width' in shape ? shape.width : shape.side ?? BOX_WIDTH);
export const heightOf = (shape: Shape, heights: Heights) => ('height' in shape ? shape.height : shape.side ?? heights.get(shape.id) ?? HEIGHT);

/** The smallest rectangle around all shapes; without any, one with the size of a box. */
export function extent({ shapes }: Drawing, heights: Heights): Point & { width: number; height: number } {
  if (shapes.length === 0) return { x: 0, y: 0, width: BOX_WIDTH, height: HEIGHT };
  const x = Math.min(...shapes.map((shape) => shape.x));
  const y = Math.min(...shapes.map((shape) => shape.y));
  return {
    x,
    y,
    width: Math.max(...shapes.map((shape) => shape.x + widthOf(shape))) - x,
    height: Math.max(...shapes.map((shape) => shape.y + heightOf(shape, heights))) - y,
  };
}

/**
 * Everything that the canvas shows of a tree, given the measured height of each appearance.
 * `moved` holds places that the tree does not know yet.
 * While these are being dragged, an obstacle that is taken from a box leaves everything else as it was, because only its release says what it belongs to.
 */
export function draw(tree: Tree, heights: Heights, moved: ReadonlyMap<string, Point> = new Map(), isDragging = false): Drawing {
  const appearances = seated(tree, place(tree).map((box): Placed => (isDragging && box.side !== undefined ? box : { ...box, ...moved.get(box.id) })), heights)
    .map((box): Placed => (box.seat === undefined ? { ...box, ...moved.get(box.id) } : box));
  const boxes = new Map<Id, Placed[]>();
  for (const box of appearances) boxes.set(box.of, [...(boxes.get(box.of) ?? []), box]);
  const curves = curvesOf(tree, appearances.map((box) => ({ x: box.x, y: box.y, width: widthOf(box), height: heightOf(box, heights) })), moved);

  if (tree.kind === 'ec') {
    const { stubs, lines } = arrowsInCloud(tree, boxes, heights, tree.entities.flatMap((entity) => conflicts(entity, boxes, heights, true)));
    return { shapes: [...curves, ...tree.notes.flatMap((note) => outline(note, boxes, heights)), ...appearances, ...stubs], lines, isSideways: true };
  }

  const isHeld = (box: Placed) => isDragging && box.seat !== undefined && moved.has(box.id);
  const causes = new Causes(boxes, heights, tree, new Map(tree.archive.map(({ id, number }) => [id, number])));
  for (const entity of tree.entities) causes.add(entity);
  causes.start();

  const obstacles = [...appearances.map((box) => ({ ...box, width: widthOf(box), height: heightOf(box, heights) })), ...causes.shapes.filter((shape) => 'height' in shape)];
  const lines = causes.lines.map((line) => (line.kind === 'joint' ? line : { ...line, turn: turnOf(line.start, line.end, obstacles.filter(({ id }) => id !== line.from && id !== line.to)) }));

  const held = new Set(appearances.filter(isHeld).map(({ id }) => id));
  return {
    shapes: [...curves, ...tree.notes.flatMap((note) => outline(note, boxes, heights)), ...appearances.map((box) => (isHeld(box) ? { ...box, ...moved.get(box.id) } : box)), ...causes.shapes],
    lines: [...lines.filter(({ from, to }) => !held.has(from) && !held.has(to)), ...tree.entities.flatMap((entity) => conflicts(entity, boxes, heights))],
  };
}

/** The areas and boundaries, which lie behind everything else. */
function curvesOf({ curves }: Tree, boxes: readonly Area[], moved: ReadonlyMap<string, Point>): Shape[] {
  const placed = curves.map((curve) => {
    const [traced, to] = [trace(curve.points, curve.kind === 'area'), moved.get(curve.id)];
    if (to === undefined) return { curve, traced };
    const { x, y } = boundsOf(traced);
    const by = (point: Point) => ({ x: point.x + to.x - x, y: point.y + to.y - y });
    const nameAt = curve.kind === 'area' ? curve.nameAt : undefined;
    return { curve: { ...curve, points: curve.points.map(by), ...(nameAt && { nameAt: by(nameAt) }) }, traced: traced.map(by) };
  });
  return placed.map(({ curve, traced }): Shape => {
    const bounds = boundsOf(traced);
    if (curve.kind === 'boundary') return { kind: 'boundary', id: curve.id, curve, ...bounds };
    const others = placed.filter((other) => other.curve !== curve && other.curve.kind === 'area').map((other) => other.traced);
    return { kind: 'area', id: curve.id, curve, name: placeOfName(curve.name, traced, boxes, others, curve.nameAt), ...bounds };
  });
}

/** The appearances of entities and free notes; those without a position stand in a row beneath the others, or in an Evaporating Cloud where their role belongs. */
function place(tree: Tree): Placed[] {
  const { entities, notes, positions } = tree;
  const kinds = new Map<Id, Placed['kind']>([
    ...entities.map(({ id }) => [id, 'entity'] as const),
    ...notes.map(({ id }) => [id, 'note'] as const),
  ]);
  const sides = new Map(entities.filter((entity) => isObstacle(tree, entity)).map((entity) => [entity.id, { side: sideOf(entity) }]));
  const known = positions.flatMap(({ id, of, x, y }): Placed[] => {
    const kind = kinds.get(of);
    return kind === undefined ? [] : [{ kind, id, of, x, y, ...sides.get(of) }];
  });
  const placed = tree.kind === 'ec' ? [...known, ...inColumns(tree, known)] : known;
  const left = placed.length === 0 ? 0 : Math.min(...placed.map(({ x }) => x));
  const below = placed.length === 0 ? 0 : Math.max(...placed.map(({ y }) => y)) + 4 * HEIGHT;
  const isPlaced = new Set(placed.map(({ of }) => of));
  const row = [...kinds]
    .filter(([id]) => !isPlaced.has(id))
    .map(([of, kind], i): Placed => ({ kind, id: `unplaced ${of}`, of, x: left + i * (BOX_WIDTH + 2 * MARGIN), y: below, ...sides.get(of) }));
  return [...placed, ...row];
}

export type Boxes = ReadonlyMap<Id, Placed[]>;

const middle = (box: Placed) => box.x + widthOf(box) / 2;
export const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

export function least<Item>(items: readonly Item[], value: (item: Item) => number): Item {
  return items.reduce((best, item) => (value(item) < value(best) ? item : best));
}

/** Orders any two boxes, also those that stand at the same height or place. */
const isHigher = (one: Placed, other: Placed) => (one.y - other.y || one.x - other.x || (one.id < other.id ? -1 : Number(one.id > other.id))) < 0;

/** What a cause is drawn beneath. */
interface Beneath {
  kind: Line['kind'];
  /** The effect or the mark that its arrows lead to, and where each of them ends there. */
  to: string;
  ends: Point[];
  /** The lower edge of that. */
  floor: number;
  /** The middle of the mark or stub that the cause may need. */
  at: number;
  /** The appearance of the effect in question. */
  near: Placed;
  /** The sign of a loop reaches to the left of `at`, and otherwise to the right. */
  isLeft: boolean;
}

const middleOf = (points: readonly Point[]): Point => ({ x: (points[0]!.x + points.at(-1)!.x) / 2, y: (points[0]!.y + points.at(-1)!.y) / 2 });
/** A mark is as wide as the arrows that pass it need. */
const widthOfMark = (arrows: number) => Math.max(MARK.width, (arrows - 1) * PASSING + 2 * RIM);

/** Draws the causes of one effect after another. */
class Causes {
  readonly shapes: Shape[] = [];
  readonly lines: Line[] = [];
  readonly #boxes: Boxes;
  readonly #byId: ReadonlyMap<string, Placed>;
  readonly #heights: Heights;
  readonly #entities: ReadonlyMap<Id, Entity>;
  readonly #loops: ReadonlyMap<Id, Loop>;
  /** The obstacles at each box that they overlap. */
  readonly #signs = new Map<string, Placed[]>();
  /** The lower edge of the last sign beneath the effect that is being drawn. */
  #lowest = -Infinity;
  /** The number of each archived entity. */
  readonly #archived: ReadonlyMap<Id, string>;

  constructor(boxes: Boxes, heights: Heights, tree: Tree, archived: ReadonlyMap<Id, string>) {
    this.#boxes = boxes;
    this.#byId = new Map([...boxes.values()].flat().map((box) => [box.id, box]));
    this.#heights = heights;
    this.#entities = new Map(tree.entities.map((entity) => [entity.id, entity]));
    this.#loops = new Map(loops(tree).flatMap((loop) => loop.entities.map((id) => [id, loop] as const)));
    this.#archived = archived;
    for (const sign of [...boxes.values()].flat()) for (const on of sign.seat?.on ?? []) this.#signs.set(on, [...(this.#signs.get(on) ?? []), sign]);
  }

  /** Each independent cause has its own place on the lower edge of the effect. */
  add(effect: Entity): void {
    const beneath = new Map<Placed, Cause[]>();
    for (const cause of effect.causes) {
      if (this.#join(cause, effect.id)) continue;
      const cited = this.#cited(cause);
      const box = least(this.#boxes.get(effect.id)!, (at) => cited.reduce((sum, id) => sum + distance(at, this.#nearest(id, at)), 0));
      beneath.set(box, [...(beneath.get(box) ?? []), cause]);
    }
    for (const [box, causes] of beneath) {
      this.#lowest = -Infinity;
      const ordered = this.#inOrder(causes, box);
      const { from, to } = this.#free(box, 'bottom');
      const counts = ordered.map((cause) => this.#arrowsOf(cause, box));
      const apart = (to - from) / (counts.reduce((sum, count) => sum + count, 0) + 1);
      const floor = box.y + heightOf(box, this.#heights);
      this.#fromOutside(ordered, box, middle(box), (cause, i, isLeft) => {
        const at = from + apart * (counts.slice(0, i).reduce((sum, count) => sum + count, 0) + (counts[i]! + 1) / 2);
        const ends = around(at, counts[i]!, Math.min(REACHING, apart)).map((x) => ({ x, y: floor }));
        this.#draw(cause, { kind: 'arrow', to: box.id, ends, floor, at, near: box, isLeft });
      });
    }
  }

  /** Lets the arrows from each box start beside each other, each on the side to which it leads. */
  start(): void {
    const leaving = new Map<Placed, Line[]>();
    for (const line of this.lines) {
      const box = this.#byId.get(line.from);
      if (box !== undefined && line.kind !== 'joint') leaving.set(box, [...(leaving.get(box) ?? []), line]);
    }
    for (const [box, lines] of leaving) {
      const width = widthOf(box);
      const free = this.#free(box, 'top');
      const inset = Math.min(box.side === undefined ? CORNER : box.side * CUT, (free.to - free.from) / 2);
      const wanted = lines.map(({ start, end }) => start.x + leaning(start, end, Math.min(width, free.to - free.from)));
      spread(wanted, STARTING, free.from + inset, free.to - inset).forEach((x, i) => (lines[i]!.start = { x, y: box.y }));
    }
  }

  /** How many arrows reach the effect for one cause: one for each member of a group, and for each entity that overcomes an obstacle. */
  #arrowsOf(cause: Cause, near: Placed): number {
    if ('members' in cause) return Math.max(1, cause.members.reduce((sum, member) => sum + this.#arrowsOf(member, near), 0));
    if (cause.kind !== 'entity' || !this.#boxes.has(cause.entity)) return 1;
    // Beside a sign no arrow is drawn, whatever its cause is.
    const past = this.#past(cause.entity, near.of).length;
    return this.#returns(cause, near) ? 1 : Math.max(1, past);
  }

  /** Marks where an obstacle overlaps a box that it belongs to, which has no arrow; returns whether it does. */
  #join(cause: Cause, effect: Id): boolean {
    if (cause.kind !== 'entity') return false;
    const [causes, effects] = [this.#boxes.get(cause.entity) ?? [], this.#boxes.get(effect)!];
    for (const from of causes) {
      for (const to of effects) {
        const [sign, box] = to.seat?.plane === 'back' ? [to, from] : [from, to];
        if (sign.seat?.on.includes(box.id) !== true || (sign === from && sign.seat.plane === 'back')) continue;
        const at = jointOf(sign, box, this.#heights);
        this.lines.push({ kind: 'joint', id: cause.id, of: cause, from: from.id, to: to.id, start: at, end: at });
        return true;
      }
    }
    return false;
  }

  /** The entities from which arrows lead past an obstacle: those that overcome it, except where one of them leads to another. */
  #past(obstacle: Id, effect: Id): Placed[] {
    const signs = this.#boxes.get(obstacle)!.filter(({ seat }) => seat?.plane === 'back');
    const hosts = [...new Set(signs.flatMap(({ seat }) => seat!.on))].map((id) => this.#byId.get(id)!).filter(({ of }) => of !== effect);
    const last = hosts.filter((host) => !hosts.some((other) => other.of !== host.of && this.#requires(other.of, host.of)));
    return last.length > 0 ? last : hosts;
  }

  /** Whether an entity requires another, directly or through others. */
  #requires(one: Id, other: Id): boolean {
    const seen = new Set([one]);
    for (const id of seen) for (const cause of this.#entities.get(id)?.causes ?? []) if (cause.kind === 'entity') seen.add(cause.entity);
    return seen.has(other);
  }

  /** The widest part of an edge that no obstacle overlaps. */
  #free(box: Placed, edge: 'top' | 'bottom'): { from: number; to: number } {
    let best = { from: box.x, to: box.x };
    let from = box.x;
    const end = box.x + widthOf(box);
    const signs = (this.#signs.get(box.id) ?? []).filter((sign) => edgeOf(sign, box, this.#heights) === edge).map((sign) => ({ from: sign.x, to: sign.x + widthOf(sign) }));
    for (const sign of [...signs.sort((a, b) => a.from - b.from), { from: end, to: end }]) {
      if (Math.min(sign.from, end) - from > best.to - best.from) best = { from, to: Math.min(sign.from, end) };
      from = Math.max(from, sign.to);
    }
    return best;
  }

  /** Draws a cause with everything beneath it; returns for each of its arrows the kind of loop that it is a part of. */
  #draw(cause: Cause, { kind, to, ends, floor, at, near, isLeft }: Beneath): (Loop['kind'] | undefined)[] {
    const loop = this.#loopWith(cause, near);
    const part = loop && { loop: loop.kind };
    const end = middleOf(ends);
    if (loop !== undefined && this.#returns(cause, near)) {
      const says = this.#saidBy(cause);
      const height = RETURN.head + Math.min(RETURN.lines, linesOf(says, LETTERS)) * RETURN.line + RETURN.foot;
      const area = { x: isLeft ? at + INSET - RETURN.width : at - INSET, y: Math.max(floor + GAP, this.#lowest + STACK), width: RETURN.width, height };
      this.#lowest = area.y + height;
      this.lines.push({ kind, id: cause.id, of: cause, from: cause.id, to, start: { x: at, y: area.y }, end, ...part });
      this.shapes.push({ kind: 'return', id: cause.id, cause, from: this.#nearest(cause.entity, near).id, to: near.id, loop: loop.kind, says, ...area });
      return [loop.kind];
    }
    if (cause.kind === 'entity' && this.#boxes.has(cause.entity)) {
      const box = this.#nearest(cause.entity, near);
      // What overcomes an obstacle is what the effect requires, and the obstacle behind it says why.
      const overcoming = this.#past(cause.entity, near.of);
      const sources = overcoming.length > 0 ? overcoming : [box];
      const fromLeft = [...sources].sort((a, b) => middle(a) - middle(b));
      sources.forEach((one, i) => {
        const { from, to: until } = this.#free(one, 'top');
        this.lines.push({ kind, id: i === 0 ? cause.id : `${cause.id} from ${one.id}`, of: cause, from: one.id, to, start: { x: (from + until) / 2, y: one.y }, end: ends[fromLeft.indexOf(one)]!, ...part });
      });
      return sources.map(() => loop?.kind);
    }
    const isGroup = 'members' in cause;
    const width = isGroup ? widthOfMark(ends.length) : MARK.width;
    const area = { x: at - width / 2, y: floor + GAP, width, height: MARK.height };
    const line: Line = { kind, id: cause.id, of: cause, from: cause.id, to, start: { x: at, y: area.y }, end, ...part };
    this.lines.push(line);
    if (!isGroup) {
      const number = cause.kind === 'entity' ? this.#archived.get(cause.entity) : undefined;
      this.shapes.push({ kind: 'stub', id: cause.id, cause, ...(number !== undefined && { number }), ...area });
      return [loop?.kind];
    }
    this.shapes.push({ kind: 'mark', id: cause.id, group: cause, ...area });
    const passing = around(at, ends.length, PASSING).map((x) => {
      // An oval is lower towards its sides.
      const dip = INTO + (cause.kind === 'all of' ? (area.height / 2) * (1 - Math.sqrt(1 - ((x - at) / (width / 2)) ** 2)) : 0);
      return { x, above: area.y + dip, beneath: area.y + area.height - dip };
    });
    const members = this.#inOrder(cause.members, near, at);
    const counts = members.map((member) => this.#arrowsOf(member, near));
    const places = this.#sideBySide(members, near, at);
    const loops = members.map((): (Loop['kind'] | undefined)[] => []);
    this.#fromOutside(members, near, at, (member, i, isLeft) => {
      const first = counts.slice(0, i).reduce((sum, count) => sum + count, 0);
      const own = passing.slice(first, first + counts[i]!).map(({ x, beneath }) => ({ x, y: beneath }));
      loops[i] = this.#draw(member, { kind: 'member', to: cause.id, ends: own, floor: area.y + area.height, at: places[i]!, near, isLeft });
    });
    const inLoop = loops.flat();
    line.strands = passing.map(({ x, above }, i): Strand => ({ start: { x, y: above }, end: ends[i]!, ...(inLoop[i] !== undefined && { loop: inLoop[i] }) }));
    return inLoop;
  }

  /** The middles of the marks and stubs that the members of a group may need; the lines that come straight from boxes share one place among them, which leaves them clear of those. */
  #sideBySide(members: readonly Cause[], near: Placed, at: number): number[] {
    const isDirect = (member: Cause | undefined) => member?.kind === 'entity' && this.#boxes.has(member.entity) && !this.#returns(member, near);
    const widths = members.map((member) => ('members' in member ? widthOfMark(this.#arrowsOf(member, near)) : MARK.width));
    let last = 0;
    const places = members.map((member, i) => {
      if (i > 0 && !(isDirect(member) && isDirect(members[i - 1]))) last += (widths[i - 1]! + widths[i]!) / 2 + BETWEEN;
      return last;
    });
    return places.map((place) => at + place - last / 2);
  }

  /** The loop to which the way from a cause to an effect belongs. */
  #loopWith(cause: Cause, { of }: Placed): Loop | undefined {
    const loop = this.#loops.get(of);
    return loop && this.#cited(cause).some((id) => this.#loops.get(id) === loop) ? loop : undefined;
  }

  /** Whether a cause stands above an effect that leads back to it; every loop has at least one such cause, since arrows cannot lead up all the way round. */
  #returns(cause: Cause, near: Placed): cause is Citation {
    return cause.kind === 'entity' && this.#loopWith(cause, near) !== undefined && isHigher(this.#nearest(cause.entity, near), near);
  }

  #saidBy({ entity, notes }: Citation): string {
    return notes[0]?.text ?? this.#entities.get(entity)!.text;
  }

  /** Draws ordered causes from the side to which the signs of loops reach, so that each sign stands beneath those that reach farther out, and no line crosses one. */
  #fromOutside(ordered: readonly Cause[], near: Placed, at: number, draw: (cause: Cause, place: number, isLeft: boolean) => void): void {
    const isLeft = this.#leansRight(ordered, near, at);
    const places = ordered.map((_, i) => i);
    // Tidying depends on the order of the lines, so it stays from left to right where there can be no sign.
    for (const i of isLeft || !this.#loops.has(near.of) ? places : places.reverse()) draw(ordered[i]!, i, isLeft);
  }

  /** Whether the causes that have lines come from the right of `at` on the whole. */
  #leansRight(causes: readonly Cause[], near: Placed, at: number): boolean {
    const cited = causes.filter((cause) => !this.#returns(cause, near)).flatMap((cause) => this.#cited(cause));
    return cited.length > 0 && cited.reduce((sum, id) => sum + middle(this.#nearest(id, near)), 0) / cited.length > at;
  }

  /**
   * From left to right as their entities stand, so that fewer lines cross.
   * Those without any go to the side of `at` where fewer lines come from, and signs of loops to the outside there.
   */
  #inOrder(all: readonly Cause[], near: Placed, at = Infinity): Cause[] {
    const signs: Cause[] = all.filter((cause) => this.#returns(cause, near));
    const causes = all.filter((cause) => !signs.includes(cause));
    const mean = (numbers: number[]) => numbers.reduce((sum, x) => sum + x, 0) / numbers.length;
    const places = new Map(
      causes.flatMap((cause) => {
        const cited = this.#cited(cause);
        return cited.length === 0 ? [] : [[cause, mean(cited.map((id) => middle(this.#nearest(id, near))))] as const];
      }),
    );
    const cited = [...places.keys()].sort((a, b) => places.get(a)! - places.get(b)!);
    const others = causes.filter((cause) => !places.has(cause));
    const ordered = mean([...places.values()]) > at ? [...others, ...cited] : [...cited, ...others];
    return this.#leansRight(causes, near, at === Infinity ? middle(near) : at) ? [...signs, ...ordered] : [...ordered, ...signs];
  }

  /** The entities with a box that a cause cites, at any depth of grouping. */
  #cited(cause: Cause): Id[] {
    if ('members' in cause) return cause.members.flatMap((member) => this.#cited(member));
    return cause.kind === 'entity' && this.#boxes.has(cause.entity) ? [cause.entity] : [];
  }

  #nearest(id: Id, to: Point): Placed {
    return least(this.#boxes.get(id)!, (box) => distance(box, to));
  }
}

/** A line between the facing sides of the nearest boxes; an archived entity has none. */
function conflicts({ id: one, conflictsWith }: Entity, boxes: Boxes, heights: Heights, isSideways = false): Line[] {
  return conflictsWith.flatMap((conflict): Line[] => {
    const pairs = (boxes.get(conflict.to) ?? []).flatMap((to) => boxes.get(one)!.map((from) => ({ from, to })));
    if (pairs.length === 0) return [];
    const { from, to } = least(pairs, (pair) => distance(pair.from, pair.to));
    // In a cloud, what conflicts stands above each other.
    const facing = isSideways ? sidesFacing(from, to, heights) : undefined;
    if (facing !== undefined) return [{ kind: 'conflict', id: conflict.id, of: conflict, from: from.id, to: to.id, ...facing }];
    const isLeft = from.x < to.x;
    const side = (box: Placed, isRight: boolean) => ({ x: box.x + (isRight ? widthOf(box) : 0), y: box.y + heightOf(box, heights) / 2 });
    return [{ kind: 'conflict', id: conflict.id, of: conflict, from: from.id, to: to.id, start: side(from, isLeft), end: side(to, !isLeft) }];
  });
}

function outline({ id, about }: FreeNote, boxes: Boxes, heights: Heights): Shape[] {
  const inside = about.flatMap((entity) => boxes.get(entity)?.slice(0, 1) ?? []);
  if (inside.length === 0) return [];
  const x = Math.min(...inside.map((box) => box.x)) - MARGIN;
  const y = Math.min(...inside.map((box) => box.y)) - MARGIN;
  const width = Math.max(...inside.map((box) => box.x + widthOf(box))) + MARGIN - x;
  const height = Math.max(...inside.map((box) => box.y + heightOf(box, heights))) + MARGIN - y;
  return [{ kind: 'outline', id: `outline ${id}`, x, y, width, height }];
}
