import { loops } from '@ltp/engine';
import type { Area as Enclosed, Boundary, Cause, Citation, Entity, FreeNote, Group, Id, Loop, Relation, Tree } from '@ltp/engine';
import { arrowsInCloud, inColumns, sidesFacing } from './cloud.ts';
import { boundsOf, placeOfName, trace } from './curve.ts';
import { detour, pointsAround, roomiest } from './detour.ts';
import type { End, Piece } from './detour.ts';
import { turnOf } from './route.ts';
import type { Obstacle, Turn } from './route.ts';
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
  /** Only an arrow that closes a loop has it, because its cause stands above its effect: it leads back around everything else. */
  back?: Back;
  /** What is assumed behind it, in an Evaporating Cloud. */
  assumed?: { count: number; broken: number };
}

/** The corners of the way, with its two ends, and the middle of the sign on it that names the kind of loop. */
export interface Back {
  points: Point[];
  sign: Point;
}

/** The part of an arrow above the mark that it passes; `start` and `end` of the whole line are in the middle of all of them. */
export interface Strand {
  start: Point;
  end: Point;
  loop?: Loop['kind'];
  /** It goes on from an arrow that leads back, and looks like it. */
  isBack?: true;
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
/** The sign on an arrow that closes a loop, which is wider and higher if the author worded that arrow; a longer text is cut off. */
export const SIGN = { width: 48, head: 24, worded: 180, line: 17, lines: 3 };
/** How many letters of the wording fit on a line. */
const LETTERS = 24;

export type Placed = Extract<Shape, { kind: 'entity' | 'note' }>;
/** The measured height of each appearance. */
export type Heights = ReadonlyMap<string, number>;

export const widthOf = (shape: Shape) => ('width' in shape ? shape.width : shape.side ?? BOX_WIDTH);
export const heightOf = (shape: Shape, heights: Heights) => ('height' in shape ? shape.height : shape.side ?? heights.get(shape.id) ?? HEIGHT);

/** The smallest rectangle around all shapes and the arrows that lead back around them; without any, one with the size of a box. */
export function extent({ shapes, lines }: Drawing, heights: Heights): Point & { width: number; height: number } {
  if (shapes.length === 0) return { x: 0, y: 0, width: BOX_WIDTH, height: HEIGHT };
  const around = lines.flatMap(({ back }) => back?.points ?? []);
  const x = Math.min(...[...shapes, ...around].map((one) => one.x));
  const y = Math.min(...[...shapes, ...around].map((one) => one.y));
  return {
    x,
    y,
    width: Math.max(...shapes.map((shape) => shape.x + widthOf(shape)), ...around.map((point) => point.x)) - x,
    height: Math.max(...shapes.map((shape) => shape.y + heightOf(shape, heights)), ...around.map((point) => point.y)) - y,
  };
}

/** Where the middle of a line is seen. */
export const middleOfLine = ({ start, end, back }: Line): Point => back?.sign ?? middleOf([start, end]);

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
  const straight = causes.lines.map((line) => (line.kind === 'joint' || causes.returning.has(line) ? line : { ...line, turn: turnOf(line.start, line.end, obstacles.filter(({ id }) => id !== line.from && id !== line.to)) }));

  const opposed = tree.entities.flatMap((entity) => conflicts(entity, boxes, heights));
  const lines = leadBack(straight, causes.returning, opposed, obstacles);

  const held = new Set(appearances.filter(isHeld).map(({ id }) => id));
  return {
    shapes: [...curves, ...tree.notes.flatMap((note) => outline(note, boxes, heights)), ...appearances.map((box) => (isHeld(box) ? { ...box, ...moved.get(box.id) } : box)), ...causes.shapes],
    lines: [...lines.filter(({ from, to }) => !held.has(from) && !held.has(to)), ...opposed],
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
}

const middleOf = (points: readonly Point[]): Point => ({ x: (points[0]!.x + points.at(-1)!.x) / 2, y: (points[0]!.y + points.at(-1)!.y) / 2 });
/** A mark is as wide as the arrows that pass it need. */
const widthOfMark = (arrows: number) => Math.max(MARK.width, (arrows - 1) * PASSING + 2 * RIM);

/** Draws the causes of one effect after another. */
class Causes {
  readonly shapes: Shape[] = [];
  readonly lines: Line[] = [];
  /** Those of the lines that lead back in a loop, whose way depends on all others. */
  readonly returning = new Set<Line>();
  readonly #boxes: Boxes;
  readonly #byId: ReadonlyMap<string, Placed>;
  readonly #heights: Heights;
  readonly #entities: ReadonlyMap<Id, Entity>;
  readonly #loops: ReadonlyMap<Id, Loop>;
  /** The obstacles at each box that they overlap. */
  readonly #signs = new Map<string, Placed[]>();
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

  /** Each independent cause has its own place on the lower edge of the effect, except one from which a loop leads back to its side. */
  add(effect: Entity): void {
    const beneath = new Map<Placed, Cause[]>();
    for (const cause of effect.causes) {
      if (this.#join(cause, effect.id)) continue;
      const cited = this.#cited(cause);
      const box = least(this.#boxes.get(effect.id)!, (at) => cited.reduce((sum, id) => sum + distance(at, this.#nearest(id, at)), 0));
      beneath.set(box, [...(beneath.get(box) ?? []), cause]);
    }
    for (const [box, causes] of beneath) {
      for (const cause of causes) if (cause.kind === 'entity' && this.#returns(cause, box)) this.#leadBack(cause, 'arrow', box.id, { x: middle(box), y: box.y + heightOf(box, this.#heights) }, box);
      const ordered = this.#inOrder(causes.filter((cause) => !this.#returns(cause, box)), box);
      const { from, to } = this.#free(box, 'bottom');
      const counts = ordered.map((cause) => this.#arrowsOf(cause, box));
      const apart = (to - from) / (counts.reduce((sum, count) => sum + count, 0) + 1);
      const floor = box.y + heightOf(box, this.#heights);
      ordered.forEach((cause, i) => {
        const at = from + apart * (counts.slice(0, i).reduce((sum, count) => sum + count, 0) + (counts[i]! + 1) / 2);
        const ends = around(at, counts[i]!, Math.min(REACHING, apart)).map((x) => ({ x, y: floor }));
        this.#draw(cause, { kind: 'arrow', to: box.id, ends, floor, at, near: box });
      });
    }
  }

  /** Lets the arrows from each box start beside each other, each on the side to which it leads. */
  start(): void {
    const leaving = new Map<Placed, Line[]>();
    for (const line of this.lines) {
      const box = this.#byId.get(line.from);
      if (box !== undefined && line.kind !== 'joint' && !this.returning.has(line)) leaving.set(box, [...(leaving.get(box) ?? []), line]);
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
    return Math.max(1, this.#past(cause.entity, near.of).length);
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

  /** Draws a cause with everything beneath it; returns for each of its arrows what a strand says of it. */
  #draw(cause: Cause, { kind, to, ends, floor, at, near }: Beneath): Pick<Strand, 'loop' | 'isBack'>[] {
    const loop = this.#loopWith(cause, near);
    const part = loop && { loop: loop.kind };
    const end = middleOf(ends);
    if (cause.kind === 'entity' && this.#returns(cause, near)) {
      this.#leadBack(cause, kind, to, end, near);
      return [{ ...part, isBack: true }];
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
      return sources.map(() => ({ ...part }));
    }
    const isGroup = 'members' in cause;
    const width = isGroup ? widthOfMark(ends.length) : MARK.width;
    const area = { x: at - width / 2, y: floor + GAP, width, height: MARK.height };
    const line: Line = { kind, id: cause.id, of: cause, from: cause.id, to, start: { x: at, y: area.y }, end, ...part };
    this.lines.push(line);
    if (!isGroup) {
      const number = cause.kind === 'entity' ? this.#archived.get(cause.entity) : undefined;
      this.shapes.push({ kind: 'stub', id: cause.id, cause, ...(number !== undefined && { number }), ...area });
      return [{ ...part }];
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
    const said = members.map((): Pick<Strand, 'loop' | 'isBack'>[] => []);
    members.forEach((member, i) => {
      const first = counts.slice(0, i).reduce((sum, count) => sum + count, 0);
      const own = passing.slice(first, first + counts[i]!).map(({ x, beneath }) => ({ x, y: beneath }));
      said[i] = this.#draw(member, { kind: 'member', to: cause.id, ends: own, floor: area.y + area.height, at: places[i]!, near });
    });
    const each = said.flat();
    line.strands = passing.map(({ x, above }, i): Strand => ({ start: { x, y: above }, end: ends[i]!, ...each[i] }));
    return each;
  }

  /** The middles of the marks and stubs that the members of a group may need; the lines that come straight from boxes share one place among them, which leaves them clear of those. */
  #sideBySide(members: readonly Cause[], near: Placed, at: number): number[] {
    const isDirect = (member: Cause | undefined) => member?.kind === 'entity' && this.#boxes.has(member.entity);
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
  #returns(cause: Cause, near: Placed): boolean {
    return cause.kind === 'entity' && this.#loopWith(cause, near) !== undefined && isHigher(this.#nearest(cause.entity, near), near);
  }

  /** Adds the arrow of a cause that stands above its effect; its way is found once everything else is drawn. */
  #leadBack(cause: Citation, kind: Line['kind'], to: string, end: Point, near: Placed): void {
    const box = this.#nearest(cause.entity, near);
    const line: Line = { kind, id: cause.id, of: cause, from: box.id, to, start: { x: middle(box), y: box.y }, end, loop: this.#loopWith(cause, near)!.kind };
    this.lines.push(line);
    this.returning.add(line);
  }

  /** Whether the causes that have lines come from the right of `at` on the whole. */
  #leansRight(causes: readonly Cause[], near: Placed, at: number): boolean {
    const cited = causes.filter((cause) => !this.#returns(cause, near)).flatMap((cause) => this.#cited(cause));
    return cited.length > 0 && cited.reduce((sum, id) => sum + middle(this.#nearest(id, near)), 0) / cited.length > at;
  }

  /**
   * From left to right as their entities stand, so that fewer lines cross.
   * Those without any go to the side of `at` where fewer lines come from, and arrows that lead back in a loop to the outside there.
   */
  #inOrder(all: readonly Cause[], near: Placed, at = Infinity): Cause[] {
    const returning: Cause[] = all.filter((cause) => this.#returns(cause, near));
    const causes = all.filter((cause) => !returning.includes(cause));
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
    return this.#leansRight(causes, near, at === Infinity ? middle(near) : at) ? [...returning, ...ordered] : [...ordered, ...returning];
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

type Flank = 'left' | 'right';
/** A side of a box that arrows of loops share with each other. */
interface Meeting { line: Line; isStart: boolean; box: Obstacle; side: Flank; lane: number; isHigher: boolean }

/** Gives the arrows that close loops their way back, from side to side as a hand would draw it, or to the lower edge of a mark. */
function leadBack(lines: readonly Line[], returning: ReadonlySet<Line>, conflicts: readonly Line[], obstacles: readonly (Obstacle & { id: string })[]): Line[] {
  if (returning.size === 0) return [...lines];
  const boxOf = new Map(obstacles.map((one) => [one.id, one]));
  const flank = ({ x, y, width, height }: Obstacle, side: Flank, part = 0.5): End =>
    ({ at: { x: x + (side === 'left' ? 0 : width), y: y + part * height }, out: { x: side === 'left' ? -1 : 1, y: 0 } });
  const both = (box: Obstacle) => [flank(box, 'left'), flank(box, 'right')];
  const crossed = [...lines.filter((line) => !returning.has(line)), ...conflicts].flatMap(piecesOf);
  // The shortest first, so that a longer one leads around it.
  const height = ({ from, to }: Line) => Math.abs((boxOf.get(from)?.y ?? 0) - (boxOf.get(to)?.y ?? 0));
  const ordered = [...returning].sort((a, b) => height(a) - height(b));
  const waysFor = (endsOf: (line: Line) => { starts: End[]; ends: End[] }) => {
    const passed: Obstacle[] = [];
    return new Map(ordered.map((line) => {
      const { starts, ends } = endsOf(line);
      const points = detour(starts, ends, [...obstacles, ...passed], crossed);
      points.slice(1).forEach((to, i) => {
        const from = points[i]!;
        passed.push({ x: Math.min(from.x, to.x), y: Math.min(from.y, to.y), width: Math.abs(to.x - from.x), height: Math.abs(to.y - from.y) });
      });
      return [line, points];
    }));
  };
  const beneath = ({ end }: Line): End[] => [{ at: end, out: { x: 0, y: 1 } }];
  let ways = waysFor((line) => ({ starts: both(boxOf.get(line.from)!), ends: line.kind === 'member' ? beneath(line) : both(boxOf.get(line.to)!) }));

  const meetings = new Map<string, Meeting[]>();
  for (const [line, points] of ways) {
    for (const isStart of [true, false]) {
      if (!isStart && line.kind === 'member') continue;
      const box = boxOf.get(isStart ? line.from : line.to)!;
      const [at, next] = isStart ? [points[0]!, points[1]!] : [points.at(-1)!, points.at(-2)!];
      const side = at.x === box.x ? 'left' : 'right';
      const key = `${box.id} ${side}`;
      meetings.set(key, [...(meetings.get(key) ?? []), { line, isStart, box, side, lane: Math.abs(next.x - at.x), isHigher: !isStart }]);
    }
  }
  const isOpposed = (box: Obstacle, side: Flank) => conflicts.some(({ start, end }) => [start, end].some(({ x, y }) => x === flank(box, side).at.x && y > box.y && y < box.y + box.height));
  const places = new Map<Line, { start?: End; end?: End }>();
  let isMoved = false;
  for (const met of meetings.values()) {
    const [{ box, side }] = met as [Meeting];
    // The line of a conflict has the middle.
    const room = isOpposed(box, side) ? 0.4 : 1;
    isMoved ||= met.length > 1 || room < 1;
    // What arrives comes from above and what leaves goes down, and the outermost lies around the others.
    met.sort((a, b) => Number(b.isHigher) - Number(a.isHigher) || (a.isStart ? b.lane - a.lane : a.lane - b.lane));
    met.forEach(({ line, isStart }, i) => places.set(line, { ...places.get(line), [isStart ? 'start' : 'end']: flank(box, side, (room * (i + 1)) / (met.length + 1)) }));
  }
  if (isMoved) ways = waysFor((line) => ({ starts: [places.get(line)!.start!], ends: [places.get(line)!.end ?? beneath(line)[0]!] }));

  return lines.map((line) => {
    const points = ways.get(line);
    if (points === undefined) return line;
    const [wording] = 'notes' in line.of ? line.of.notes : [];
    const size = wording === undefined ? { width: SIGN.width, height: SIGN.head } : { width: SIGN.worded, height: SIGN.head + Math.min(SIGN.lines, linesOf(wording.text, LETTERS)) * SIGN.line };
    return { ...line, start: points[0]!, end: points.at(-1)!, back: { points, sign: roomiest(pointsAround(points), size, obstacles) } };
  });
}

/** Roughly where a line is, as pieces that others can cross. */
function piecesOf({ kind, start, end, turn, strands, loop }: Line): Piece[] {
  if (kind === 'joint') return [];
  if (strands !== undefined) return strands.map(({ start, end, loop }) => ({ from: start, to: end, inLoop: loop !== undefined }));
  if (turn === undefined) return [{ from: start, to: end }];
  const [lower, upper] = [{ x: start.x, y: turn.from }, { x: end.x, y: turn.to }];
  return [{ from: start, to: lower }, { from: lower, to: upper }, { from: upper, to: end }].map((piece) => ({ ...piece, inLoop: loop !== undefined }));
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
