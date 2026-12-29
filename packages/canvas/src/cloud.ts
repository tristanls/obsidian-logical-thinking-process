import { isBroken } from '@ltp/engine';
import type { Assumption, Citation, Conflict, Edit, Entity, Id, Role, Tree } from '@ltp/engine';
import { freePlace, isBox } from './around.ts';
import { BOX_WIDTH, distance, HEIGHT, heightOf, least, MARK, widthOf } from './drawing.ts';
import type { Boxes, Drawing, Heights, Line, Placed, Point, Shape, Sides } from './drawing.ts';

/** Between two boxes that an arrow or a conflict joins, with room for the number of assumptions on it. */
export const BETWEEN = 160;
/** Between an effect and the number of an archived entity that it requires. */
const TO_STUB = 90;
/** From the middle of a line to where the line of an injection ends, which leaves room for the number of assumptions. */
const SHORT = 15;

/** From left to right, as the cloud is read. */
const COLUMNS: readonly (Role | undefined)[] = ['OBJECTIVE', 'REQUIREMENT', 'PREREQUISITE'];

/** Where the entities of a role stand in a cloud that nobody has arranged: the one at `index`, counted from the top. */
export function placeInCloud(role: Role | undefined, index: number): Point {
  const column = COLUMNS.indexOf(role);
  const row = HEIGHT + BETWEEN;
  // The objective stands between its two requirements.
  return { x: (column === -1 ? COLUMNS.length : column) * (BOX_WIDTH + BETWEEN), y: index * row + (column === 0 ? row / 2 : 0) };
}

/** The entities without a position. Each has the same place whichever of the others get one, unless a box is in the way. */
export function inColumns({ entities, positions }: Tree, placed: readonly Placed[]): Placed[] {
  const columnOf = ({ role }: Entity) => COLUMNS.indexOf(role);
  const isPlaced = new Set(positions.map(({ of }) => of));
  const boxes = [...placed];
  for (const entity of entities) {
    if (isPlaced.has(entity.id)) continue;
    const index = entities.filter((other) => columnOf(other) === columnOf(entity)).indexOf(entity);
    const at = freePlace({ shapes: boxes, lines: [] }, new Map(), placeInCloud(entity.role, index), 'down');
    boxes.push({ kind: 'entity', id: `unplaced ${entity.id}`, of: entity.id, ...at });
  }
  return boxes.slice(placed.length);
}

const bottomOf = (box: Placed, heights: Heights) => box.y + heightOf(box, heights);
const centerOf = (box: Placed, heights: Heights): Point => ({ x: box.x + widthOf(box) / 2, y: box.y + heightOf(box, heights) / 2 });

/** Where a line joins two boxes of which one stands wholly above the other; nothing if neither does. */
export function sidesFacing(from: Placed, to: Placed, heights: Heights): { start: Point; end: Point; sides: Sides } | undefined {
  const [start, end] = [centerOf(from, heights), centerOf(to, heights)];
  if (bottomOf(from, heights) <= to.y) return { start: { x: start.x, y: bottomOf(from, heights) }, end: { x: end.x, y: to.y }, sides: { start: 'bottom', end: 'top' } };
  if (bottomOf(to, heights) <= from.y) return { start: { x: start.x, y: from.y }, end: { x: end.x, y: bottomOf(to, heights) }, sides: { start: 'top', end: 'bottom' } };
  return undefined;
}

/** As its two halves have the same shape, a line has its middle halfway between its ends. */
export const middleOf = ({ start, end }: Pick<Line, 'start' | 'end'>): Point => ({ x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 });

/** The arrows of a cloud, which lead from right to left, its conflicts, and the lines of its injections. */
export function arrowsInCloud(tree: Tree, boxes: Boxes, heights: Heights, conflicts: readonly Line[]): { stubs: Shape[]; lines: Line[] } {
  const numbers = new Map(tree.archive.map(({ id, number }) => [id, number]));
  const stubs: Shape[] = [];
  const arrows = tree.entities.flatMap(({ id, causes }): Line[] => {
    const citations = causes.filter((cause) => cause.kind === 'entity');
    const drawn = citations.map((cause) => {
      const pairs = boxes.get(id)!.flatMap((box) => (boxes.get(cause.entity) ?? [undefined]).map((from) => ({ box, from })));
      return { cause, ...least(pairs, ({ box, from }) => (from === undefined ? 0 : distance(box, from))) };
    });
    const height = ({ from }: { from: Placed | undefined }) => (from === undefined ? Infinity : centerOf(from, heights).y);
    return [...new Set(drawn.map(({ box }) => box))].flatMap((box) => {
      const here = drawn.filter((one) => one.box === box).sort((a, b) => (height(a) === height(b) ? 0 : height(a) - height(b)));
      return here.map(({ cause, from }, i): Line => {
        const end = { x: box.x + widthOf(box), y: box.y + heightOf(box, heights) * ((i + 1) / (here.length + 1)) };
        const start = from === undefined ? { x: end.x + TO_STUB, y: end.y } : { x: from.x, y: centerOf(from, heights).y };
        const number = numbers.get(cause.entity);
        if (from === undefined) stubs.push({ kind: 'stub', id: cause.id, cause, ...(number !== undefined && { number }), x: start.x, y: start.y - MARK.height / 2, ...MARK });
        return { kind: 'arrow', id: cause.id, of: cause, from: from?.id ?? cause.id, to: box.id, start, end, sides: { start: 'left', end: 'right' } };
      });
    });
  });
  const assumed = [...arrows, ...conflicts].map((line): Line => {
    const assumptions = (line.of as Citation | Conflict).assumptions ?? [];
    return { ...line, assumed: { count: assumptions.length, broken: assumptions.filter((one) => isBroken(tree, one)).length } };
  });
  return { stubs, lines: [...assumed, ...assumed.flatMap((line) => breaking(line, boxes, heights))] };
}

/** One line for each injection on the canvas and each assumption behind the given line that it breaks. */
function breaking(line: Line, boxes: Boxes, heights: Heights): Line[] {
  const middle = middleOf(line);
  return ((line.of as Citation | Conflict).assumptions ?? []).flatMap(({ brokenBy }) => brokenBy).flatMap((relation): Line[] => {
    const all = boxes.get(relation.to);
    if (all === undefined) return [];
    const box = least(all, (one) => distance(centerOf(one, heights), middle));
    const start = edgeTowards(box, middle, heights);
    const length = Math.max(1, distance(start, middle));
    const rest = Math.min(1, SHORT / length);
    const end = { x: middle.x + (start.x - middle.x) * rest, y: middle.y + (start.y - middle.y) * rest };
    return [{ kind: 'breaks', id: relation.id, of: relation, from: box.id, to: line.to, start, end }];
  });
}

/** The middle of the side of a box that faces a point. */
function edgeTowards(box: Placed, { x, y }: Point, heights: Heights): Point {
  const center = centerOf(box, heights);
  if (y > bottomOf(box, heights)) return { x: center.x, y: bottomOf(box, heights) };
  if (y < box.y) return { x: center.x, y: box.y };
  return { x: x < center.x ? box.x : box.x + widthOf(box), y: center.y };
}

/** Something behind which assumptions stand: that `entity` requires `other`, which may be archived, or that the two conflict. */
export interface Link {
  kind: 'requires' | 'conflicts with';
  on: Citation | Conflict;
  entity: Entity;
  other: Entity;
}

/** Every arrow and conflict of a cloud; other trees have none, because nothing is assumed there. */
export function linksOf({ kind, entities, archive }: Tree): Link[] {
  if (kind !== 'ec') return [];
  const byId = new Map([...entities, ...archive].map((entity) => [entity.id, entity]));
  return entities.flatMap((entity) => [
    ...entity.causes.flatMap((on): Link[] => (on.kind === 'entity' ? [{ kind: 'requires', on, entity, other: byId.get(on.entity)! }] : [])),
    ...entity.conflictsWith.map((on): Link => ({ kind: 'conflicts with', on, entity, other: byId.get(on.to)! })),
  ]);
}

/** The arrow or conflict with the given ID, or the one that a relation with this ID leads to from an injection. */
export function linkWith(tree: Tree, id: Id): Link | undefined {
  return linksOf(tree).find(({ on }) => on.id === id || on.assumptions?.some(({ brokenBy }) => brokenBy.some((relation) => relation.id === id)));
}

/** What an injection breaks, each with the arrow or conflict behind which it is assumed. */
export function brokenBy(tree: Tree, injection: Id): { link: Link; assumption: Assumption; relation: Id }[] {
  return linksOf(tree).flatMap((link) => (link.on.assumptions ?? []).flatMap((assumption) =>
    assumption.brokenBy.filter(({ to }) => to === injection).map(({ id }) => ({ link, assumption, relation: id }))));
}

/** Where a new injection stands: beside a conflict, and otherwise on the outer side of the arrow, clear of every box. */
export function placeOfInjection(drawing: Drawing, heights: Heights, on: Id): Point | undefined {
  const line = drawing.lines.find(({ of, kind }) => of.id === on && kind !== 'breaks');
  if (line === undefined) return undefined;
  const middle = middleOf(line);
  if (line.kind === 'conflict') return freePlace(drawing, heights, { x: middle.x + BOX_WIDTH / 2 + BETWEEN, y: middle.y - HEIGHT / 2 }, 'down');
  const boxes = drawing.shapes.filter(isBox);
  // Injections stand around the cloud, so they do not count towards its middle.
  const joined = new Set(drawing.lines.filter(({ kind }) => kind !== 'breaks').flatMap(({ from, to }) => [from, to]));
  const centers = boxes.filter(({ id }) => joined.has(id)).map((box) => centerOf(box, heights).y);
  const isAbove = middle.y <= (Math.min(...centers) + Math.max(...centers)) / 2;
  const x = middle.x - BOX_WIDTH / 2;
  // Boxes beside the arrow are passed as a whole, or the injection would touch them.
  const near = boxes.filter((box) => box.x < x + BOX_WIDTH && x < box.x + widthOf(box));
  const y = isAbove
    ? Math.min(middle.y, ...near.filter((box) => box.y <= middle.y).map((box) => box.y)) - HEIGHT - BETWEEN / 2
    : Math.max(middle.y, ...near.filter((box) => bottomOf(box, heights) >= middle.y).map((box) => bottomOf(box, heights))) + BETWEEN / 2;
  return freePlace(drawing, heights, { x, y }, isAbove ? 'up' : 'down');
}

/** Writes an injection that breaks an assumption, as one step. */
export function inject(drawing: Drawing, heights: Heights, on: Id, assumption: Id, text: string, newId: () => Id): Edit {
  const at = placeOfInjection(drawing, heights, on);
  return { name: 'createEntity', args: { id: newId(), text, role: 'INJECTION', ...(at && { at: { id: newId(), ...at } }), breaks: { id: newId(), assumption } } };
}

/** Whether an entity is a way out of the conflict, which nothing requires and which requires nothing. */
export function isWayOut(tree: Tree, id: Id | undefined): boolean {
  return tree.kind === 'ec' && tree.entities.some((entity) => entity.id === id && entity.role === 'INJECTION');
}
