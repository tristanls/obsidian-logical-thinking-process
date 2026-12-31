import { assumptionsOf, isNecessity, stateOf } from '@ltp/engine';
import type { Entity, Id, Role, Tree } from '@ltp/engine';
import { linksOf } from './cloud.ts';
import { boundsOf } from './curve.ts';
import { BOX_WIDTH, draw, extent, heightOf, middleOfLine, widthOf } from './drawing.ts';
import type { Drawing, Heights, Line, Placed, Point, Shape, Side } from './drawing.ts';
import { edgeOf } from './seat.ts';
import { radiusOf, ROUGHNESS, WIDTHS } from './sketch.ts';
import { LOOP_SIGNS, nameOfState } from './words.ts';
import { wrap } from './wrap.ts';
import type { Measure } from './wrap.ts';

/** What Excalidraw keeps of an element; a file may leave out what it can work out itself. */
interface Element extends Point {
  id: string;
  type: 'rectangle' | 'ellipse' | 'line' | 'arrow' | 'text';
  width: number;
  height: number;
  [more: string]: unknown;
}
type Style = Partial<Record<'strokeColor' | 'backgroundColor' | 'fillStyle' | 'strokeStyle', string> & Record<'strokeWidth' | 'opacity', number>> & { groupIds?: string[] };
type Area = Point & { width: number; height: number };

/** These are the colors that Excalidraw offers itself. */
const INK = '#1e1e1e';
const WHITE = '#ffffff';
const SHADED = '#e9ecef';
const RED = '#e03131';
const GREEN = '#2f9e44';
const BLUE = '#1971c2';
const FAINT = '#868e96';
const MET = '#b2f2bb';
const FADED = 55;
const THICK = WIDTHS.bold;

const OF_ROLES: Record<Role | 'none', Style> = {
  none: { strokeColor: INK, backgroundColor: WHITE },
  UDE: { strokeColor: RED, backgroundColor: SHADED },
  DE: { strokeColor: GREEN, backgroundColor: SHADED },
  INJECTION: { strokeColor: BLUE, backgroundColor: SHADED },
  GOAL: { strokeColor: BLUE, backgroundColor: SHADED, strokeWidth: THICK },
  CSF: { strokeColor: BLUE, backgroundColor: SHADED },
  NC: { strokeColor: INK, backgroundColor: WHITE },
  OBJECTIVE: { strokeColor: BLUE, backgroundColor: SHADED, strokeWidth: THICK },
  IO: { strokeColor: INK, backgroundColor: WHITE },
  OBSTACLE: { strokeColor: '#f08c00', backgroundColor: SHADED, strokeWidth: THICK },
  REQUIREMENT: { strokeColor: BLUE, backgroundColor: SHADED },
  PREREQUISITE: { strokeColor: RED, backgroundColor: WHITE },
};
/** What stands behind the text of a box; the importer knows these words. */
const ENDINGS: Partial<Record<Role, string>> = { UDE: 'UNDESIRABLE EFFECT', DE: 'DESIRED EFFECT', GOAL: 'Goal', CSF: 'CSF', NC: 'NC' };

const SIZE = { text: 16, sign: 14, small: 12, area: 18 };
const LINE_HEIGHT = 1.25;
/** Between a box and its text; Excalidraw itself leaves less, and breaks the lines anew when the text is edited. */
const PADDING = 10;
/** What the corner of an obstacle covers of a box in front of which it lies. */
const COVERED = 36;
/** How much of a stop sign is as wide as a line of its text. */
const ACROSS = 0.8;
const NOTE_WIDTH = 480;
const LIST_WIDTH = 900;
const LIST_BELOW = 80;
const BADGE = 26;
/** How far the stroke through a dropped box reaches beyond it. */
const OUT = 8;
/** How far the edges of a MAG banner bend inwards. */
const DENT = 4;
const MORE = { at: 0.8, length: 34 };
/** Lines that lead aside less than this are drawn straight. */
const STRAIGHT = 8;

/** What a box says, broken into lines, and where that stands. */
interface Laid {
  text: string;
  small: string[];
  width: number;
  top: number;
  left: number;
  height: number;
  align: 'top' | 'middle' | 'bottom';
}

/**
 * The drawing of a tree as the text of an `.excalidraw` file, with everything at the same place and arrows that follow their boxes.
 * The wording and the marks are those of the boards that the importer reads. What the drawing shows only on a click is left out, except for the assumptions of a cloud.
 */
export function toExcalidraw(tree: Tree, measure: Measure): string {
  const entities = new Map(tree.entities.map((entity) => [entity.id, entity]));
  const notes = new Map(tree.notes.map((note) => [note.id, wrap(note.text, NOTE_WIDTH, SIZE.text, measure)]));
  const said = new Map<string, Laid>();
  /** Which edges an obstacle in front covers is known only once the boxes are drawn, and may change their heights. */
  const measured = ({ shapes }: Drawing, coveredOf: (box: Placed) => ReadonlySet<Side>): Heights => new Map(shapes.flatMap((shape): [string, number][] => {
    if (shape.kind === 'note') return [[shape.id, linesIn(notes.get(shape.of)!) * SIZE.text * LINE_HEIGHT]];
    if (shape.kind !== 'entity') return [];
    const laid = layOut(tree, entities.get(shape.of)!, shape, coveredOf(shape), measure);
    said.set(shape.id, laid);
    return [[shape.id, laid.height]];
  }));
  const alone = measured(draw(tree, new Map()), () => new Set());
  const seated = draw(tree, alone);
  const heights = measured(seated, (box) => coveredEdges(seated, box, alone));
  const drawing = draw(tree, heights);

  const board = new Board(measure);
  const boxes = new Map(drawing.shapes.map((shape) => [shape.id, { x: shape.x, y: shape.y, width: widthOf(shape), height: heightOf(shape, heights) }]));
  /** Only what has an ID here can hold the end of an arrow. */
  const ids = new Map(drawing.shapes.filter((shape) => shape.kind === 'stub' || (shape.kind === 'entity' && shape.side === undefined)).map(({ id }) => [id, board.newId()]));
  const isBehind = (shape: Shape) => 'seat' in shape && shape.seat?.plane === 'back';
  const placed = drawing.shapes.filter((shape): shape is Placed & { kind: 'entity' } => shape.kind === 'entity');

  for (const shape of drawing.shapes) if (shape.kind === 'area' || shape.kind === 'boundary') addCurve(board, shape);
  for (const shape of drawing.shapes) if (shape.kind === 'outline') board.line(cornersOf(shape), { strokeColor: FAINT, strokeStyle: 'dashed' });

  const held = new Map<string, { id: string; type: string }[]>();
  /** An end on the edge of a box, which follows the box when that is moved. */
  const bind = (arrow: string, shape: string | undefined, { x, y }: Point) => {
    const [id, box] = [ids.get(shape ?? ''), boxes.get(shape ?? '')];
    if (id === undefined || box === undefined) return null;
    held.set(id, [...(held.get(id) ?? []), { id: arrow, type: 'arrow' }]);
    // Excalidraw takes exactly the middle for a place that it may choose anew.
    const part = (value: number) => (Math.abs(value - 0.5) < 0.0001 ? 0.5001 : Math.max(0, Math.min(1, value)));
    return { elementId: id, mode: 'orbit', fixedPoint: [part((x - box.x) / box.width), part((y - box.y) / box.height)] };
  };
  for (const { line, points, to, isBack } of arrowsIn(drawing)) {
    const id = board.newId();
    const isConflict = line.kind === 'conflict';
    const isBroken = (line.assumed?.broken ?? 0) > 0;
    const sign = line.back && line.loop && [LOOP_SIGNS[line.loop], ...('notes' in line.of ? line.of.notes.slice(0, 1).map(({ text }) => text) : [])].join('\n');
    const label = sign === undefined ? undefined : board.newId();
    board.arrow(id, points, {
      strokeColor: isConflict ? RED : line.kind === 'breaks' ? BLUE : INK,
      strokeStyle: isConflict ? 'dashed' : line.kind === 'breaks' ? 'dotted' : 'solid',
      strokeWidth: isBack ? THICK : WIDTHS.medium,
      opacity: isBroken ? 40 : 100,
    }, {
      startBinding: bind(id, line.from, points[0]!), endBinding: bind(id, to, points.at(-1)!),
      startArrowhead: isConflict ? 'triangle' : null, endArrowhead: 'triangle',
      // The way of an arrow that leads back has corners, and every other one is a curve.
      roundness: isBack ? null : { type: 2 }, boundElements: label === undefined ? [] : [{ id: label, type: 'text' }],
    });
    if (sign !== undefined) board.text(wrap(sign, 180, SIZE.sign, measure), SIZE.sign, { middle: line.back!.sign }, {}, { id: label!, containerId: id, originalText: sign });
  }
  for (const shape of placed) {
    if (entities.get(shape.of)!.servesMore) {
      const { x, y, width } = boxes.get(shape.id)!;
      const [id, start] = [board.newId(), { x: x + width * MORE.at, y }];
      board.arrow(id, [start, { x: start.x, y: y - MORE.length }], { strokeStyle: 'dashed' }, { startBinding: bind(id, shape.id, start), endBinding: null, startArrowhead: null, endArrowhead: 'triangle', roundness: null, boundElements: [] });
    }
  }

  const addEntity = (shape: Placed) => {
    const entity = entities.get(shape.of)!;
    addBox(board, tree, entity, boxes.get(shape.id)!, said.get(shape.id)!, ids.get(shape.id), held.get(ids.get(shape.id) ?? '') ?? []);
  };
  placed.filter(isBehind).forEach(addEntity);
  placed.filter(({ side }) => side === undefined).forEach(addEntity);
  placed.filter((shape) => shape.side !== undefined && !isBehind(shape)).forEach(addEntity);

  for (const shape of drawing.shapes) {
    if (shape.kind === 'note') board.text(notes.get(shape.of)!, SIZE.text, shape, {}, { originalText: tree.notes.find(({ id }) => id === shape.of)!.text });
    if (shape.kind === 'mark') addMark(board, shape, shape.group.kind === 'all of');
    if (shape.kind === 'stub') {
      const id = ids.get(shape.id)!;
      board.box(id, shape, shape.number ?? '?', { strokeStyle: 'dashed', backgroundColor: WHITE }, { size: SIZE.small, isSharp: radiusOf(tree.kind) === 0, arrows: held.get(id) ?? [] });
    }
  }
  if (tree.kind === 'ec') addAssumptions(board, tree, drawing, heights, measure);
  return board.toString();
}

/** The elements of a board, the rearmost first. */
class Board {
  readonly #elements: Element[] = [];
  readonly #measure: Measure;
  #ids = 0;

  constructor(measure: Measure) {
    this.#measure = measure;
  }

  newId(): string {
    return `ltp${++this.#ids}`;
  }

  /** What belongs together is selected and moved as one. */
  newGroup(): Style {
    return { groupIds: [this.newId()] };
  }

  rectangle(id: string, area: Area, style: Style, isSharp: boolean, boundElements: unknown[]): void {
    this.#add({ id, type: 'rectangle', ...only(area), roundness: isSharp ? null : { type: 3 }, boundElements }, style);
  }

  /** A box with its text in the middle. */
  box(id: string, area: Area, text: string, style: Style, { size, isSharp, arrows }: { size: number; isSharp: boolean; arrows: unknown[] }): void {
    const label = this.newId();
    this.rectangle(id, area, style, isSharp, [{ id: label, type: 'text' }, ...arrows]);
    this.text(text, size, { middle: middleOf(area) }, {}, { id: label, containerId: id });
  }

  ellipse(area: Area, style: Style): void {
    this.#add({ id: this.newId(), type: 'ellipse', ...only(area), roundness: { type: 2 } }, style);
  }

  /** An open line, or a closed one if it ends where it starts. */
  line(points: readonly Point[], style: Style, isCurved = false): void {
    const [first, last] = [points[0]!, points.at(-1)!];
    const polygon = points.length > 3 && first.x === last.x && first.y === last.y;
    this.#add({ id: this.newId(), type: 'line', ...along(points), roundness: isCurved ? { type: 2 } : null, polygon, startBinding: null, endBinding: null, startArrowhead: null, endArrowhead: null }, style);
  }

  arrow(id: string, points: readonly Point[], style: Style, more: Record<'startBinding' | 'endBinding' | 'startArrowhead' | 'endArrowhead' | 'roundness' | 'boundElements', unknown>): void {
    this.#add({ id, type: 'arrow', ...along(points), elbowed: false, ...more }, style);
  }

  /** A text whose lines are broken already, from its upper left corner or around its middle. */
  text(text: string, fontSize: number, at: Point | { middle: Point }, style: Style, { id = this.newId(), containerId = null, originalText = text, align = 'middle' }: { id?: string; containerId?: string | null; originalText?: string; align?: Laid['align'] } = {}): void {
    const width = Math.max(1, ...text.split('\n').map((line) => this.#measure(line, fontSize)));
    const height = linesIn(text) * fontSize * LINE_HEIGHT;
    const isCentered = 'middle' in at;
    const corner = isCentered ? { x: at.middle.x - width / 2, y: at.middle.y - height / 2 } : { x: at.x, y: at.y };
    this.#add({
      id, type: 'text', ...corner, width, height, text, originalText, fontSize, fontFamily: EXCALIFONT, lineHeight: LINE_HEIGHT, roundness: null,
      textAlign: isCentered ? 'center' : 'left', verticalAlign: containerId === null ? 'top' : align, containerId,
      // One that was broken here keeps its width when it is edited; a box or an arrow sees to that itself.
      autoResize: containerId !== null || text === originalText,
    }, style);
  }

  toString(): string {
    return JSON.stringify({ type: 'excalidraw', version: 2, source: 'https://excalidraw.com', elements: this.#elements, appState: { viewBackgroundColor: WHITE }, files: {} }, null, 2);
  }

  #add(element: Element, style: Style): void {
    const seed = this.#elements.length + 1;
    this.#elements.push({
      angle: 0, strokeColor: INK, backgroundColor: 'transparent', fillStyle: 'solid', strokeWidth: WIDTHS.medium, strokeStyle: 'solid', roughness: ROUGHNESS, opacity: 100,
      groupIds: [], frameId: null, boundElements: [], seed, version: 1, versionNonce: seed, isDeleted: false, updated: 1, link: null, locked: false, ...style, ...element,
    });
  }
}

/** The number that Excalidraw has for its handwriting. */
const EXCALIFONT = 5;

const only = ({ x, y, width, height }: Area): Area => ({ x, y, width, height });
const middleOf = ({ x, y, width, height }: Area): Point => ({ x: x + width / 2, y: y + height / 2 });
const linesIn = (text: string) => text.split('\n').length;
const cornersOf = ({ x, y, width, height }: Area): Point[] => [{ x, y }, { x: x + width, y }, { x: x + width, y: y + height }, { x, y: y + height }, { x, y }];

/** The place and size of a line, whose points are given from the first one. */
function along(points: readonly Point[]): Area & { points: [number, number][] } {
  const { width, height } = boundsOf(points);
  const { x, y } = points[0]!;
  const round = (value: number) => Math.round(value * 100) / 100;
  return { x, y, width, height, points: points.map((point) => [round(point.x - x), round(point.y - y)]) };
}

/** What stands in a box as its text: the number, the wording and the role, in the order in which boards of this kind have them. */
export function labelOf({ kind }: Pick<Tree, 'kind'>, { role, number, text }: Entity): string {
  if (kind === 'prt' || kind === 'ec') return role === undefined ? `${number} ${text}` : `${role} ${number}\n${text}`;
  if (role === 'INJECTION') return `Injection #${number.replace(/^i/, '')} ${text}`;
  const ending = role && ENDINGS[role];
  return `${number} ${text}${ending === undefined ? '' : `\n(${ending})`}`;
}

/** What the drawing says in small print beneath the text, except for the owner, who is nobody else's concern; a critical cause has a line of its own, by which the importer knows it. */
function smallPrint(tree: Tree, entity: Entity): string[] {
  const { role, state, draft, criticalCause, system, due, reservations, sameAs, mirrors, violates } = entity;
  const isMet = isMarkedMet(tree, entity);
  // An obstacle can be overcome without anyone saying so.
  const value = state?.value ?? (isMet ? 'holds' : undefined);
  const relations = [...mirrors.map(({ to }) => ['mirrors', to] as const), ...violates.map(({ to }) => ['violates', to] as const), ...sameAs.map(({ to }) => ['same as', to] as const)];
  const others = [
    ...(system === undefined ? [] : [system]),
    ...(value === undefined ? [] : [[isMet && '✓', nameOfState(tree.kind, role, value), state?.date, state?.by && `by ${state.by}`].filter(Boolean).join(' ')]),
    ...(draft ? ['draft'] : []),
    ...(due === undefined ? [] : [`due ${due}`]),
    ...reservations.map((reservation) => `reservation: ${reservation}`),
    ...relations.map(([word, { file, number }]) => `${word} ${file} ${number}`),
  ];
  return [...(criticalCause ? ['(Critical Cause)'] : []), ...(others.length === 0 ? [] : [others.join(' · ')])];
}

/** Whether an entity is marked as met or overcome, which only trees do that ask what is needed. */
const isMarkedMet = (tree: Tree, entity: Entity) => isNecessity(tree.kind) && stateOf(tree, entity) === 'holds';

function coveredEdges({ shapes }: Drawing, box: Placed, heights: Heights): Set<Side> {
  return new Set(shapes.flatMap((sign) => ('seat' in sign && sign.seat?.plane === 'front' && sign.seat.on.includes(box.id) ? [edgeOf(sign, box, heights)] : [])));
}

function layOut(tree: Tree, entity: Entity, { side }: Placed, covered: ReadonlySet<Side>, measure: Measure): Laid {
  const label = labelOf(tree, entity);
  const size = side === undefined ? SIZE.text : SIZE.sign;
  const [top, right, bottom, left] = (['top', 'right', 'bottom', 'left'] as const).map((edge) => (covered.has(edge) ? COVERED : PADDING)) as [number, number, number, number];
  const width = side === undefined ? BOX_WIDTH - left - right : side * ACROSS;
  const text = wrap(label, width, size, measure);
  const small = smallPrint(tree, entity).map((one) => wrap(one, width, SIZE.small, measure));
  const high = linesIn(text) * size * LINE_HEIGHT + small.reduce((sum, one) => sum + linesIn(one), 0) * SIZE.small * LINE_HEIGHT;
  if (side !== undefined) return { text, small, width, top: (side - high) / 2, left: (side - width) / 2, height: side, align: 'middle' };
  return { text, small, width, top, left, height: top + high + bottom, align: small.length > 0 || bottom > top ? 'top' : top > bottom ? 'bottom' : 'middle' };
}

function addBox(board: Board, tree: Tree, entity: Entity, area: Area, { text, small, width, top, left, align }: Laid, id: string | undefined, arrows: unknown[]): void {
  const state = stateOf(tree, entity);
  const isDropped = state === 'dropped' || state === 'not needed';
  const isMet = isMarkedMet(tree, entity);
  const opacity = isDropped ? FADED : 100;
  // An arrow never ends at a stop sign, which is a line because Excalidraw has no octagon.
  const isSign = id === undefined;
  const group = isSign || isDropped || small.length > 0 ? board.newGroup() : {};
  const style: Style = {
    ...OF_ROLES[entity.role ?? 'none'], ...(entity.criticalCause && { strokeWidth: THICK }), ...(isMet && { backgroundColor: MET }),
    ...((entity.draft || entity.system !== undefined) && { strokeStyle: 'dashed' }), opacity, ...group,
  };
  const size = isSign ? SIZE.sign : SIZE.text;
  const x = area.x + left + width / 2;
  let y = area.y + top;
  const write = (lines: string, fontSize: number, more: Parameters<Board['text']>[4]) => {
    const height = linesIn(lines) * fontSize * LINE_HEIGHT;
    board.text(lines, fontSize, { middle: { x, y: y + height / 2 } }, { opacity, ...group }, more);
    y += height;
  };
  const originalText = labelOf(tree, entity);
  if (isSign) {
    board.line(signOf(area), style);
    write(text, size, { originalText });
  } else {
    const label = board.newId();
    board.rectangle(id, area, style, radiusOf(tree.kind) === 0, [{ id: label, type: 'text' }, ...arrows]);
    write(text, size, { id: label, containerId: id, originalText, align });
  }
  const said = smallPrint(tree, entity);
  small.forEach((one, i) => write(one, SIZE.small, { originalText: said[i]! }));
  if (isDropped) board.line([{ x: area.x - OUT, y: area.y + area.height + OUT }, { x: area.x + area.width + OUT, y: area.y - OUT }], { opacity, ...group });
}

/** The corners of a stop sign. */
function signOf({ x, y, width }: Area): Point[] {
  const cut = width * (1 - Math.SQRT1_2);
  const [near, low, high, far] = [0, cut, width - cut, width];
  return ([[low, near], [high, near], [far, low], [far, high], [high, far], [low, far], [near, high], [near, low], [low, near]] as const).map(([dx, dy]) => ({ x: x + dx, y: y + dy }));
}

/** An oval for AND, and for MAG a banner with that word. */
function addMark(board: Board, area: Area, isAll: boolean): void {
  if (isAll) return board.ellipse(area, { backgroundColor: WHITE });
  const { x, y, width, height } = area;
  const group = board.newGroup();
  const middle = x + width / 2;
  board.line([{ x, y }, { x: middle, y: y + DENT }, { x: x + width, y }, { x: x + width, y: y + height }, { x: middle, y: y + height - DENT }, { x, y: y + height }, { x, y }], { backgroundColor: WHITE, ...group });
  board.text('MAG', SIZE.small, { middle: middleOf(area) }, group);
}

function addCurve(board: Board, shape: Extract<Shape, { kind: 'area' | 'boundary' }>): void {
  const { points, stroke, width, style, opacity } = shape.curve;
  const line: Style = { strokeColor: stroke, strokeWidth: WIDTHS[width], strokeStyle: style, opacity };
  if (shape.kind === 'boundary') return board.line(points, line, true);
  const { name, color, fill } = shape.curve;
  board.line([...points, points[0]!], { ...line, backgroundColor: color, fillStyle: fill }, true);
  if (name !== '') board.text(name, SIZE.area, { middle: middleOf(shape.name) }, {});
}

/** The number of assumptions on each line of a cloud, and beneath the cloud what they are, because nothing on a board opens on a click. */
function addAssumptions(board: Board, tree: Tree, drawing: Drawing, heights: Heights, measure: Measure): void {
  for (const line of drawing.lines) {
    if (line.assumed === undefined || line.assumed.count === 0) continue;
    const { x, y } = middleOfLine(line);
    const [group, isBroken] = [board.newGroup(), line.assumed.broken > 0];
    board.ellipse({ x: x - BADGE / 2, y: y - BADGE / 2, width: BADGE, height: BADGE }, { ...(isBroken ? { strokeColor: BLUE, backgroundColor: BLUE } : { backgroundColor: WHITE }), ...group });
    board.text(String(line.assumed.count), SIZE.sign, { middle: { x, y } }, { strokeColor: isBroken ? WHITE : INK, ...group });
  }
  if (!tree.entities.some((entity) => assumptionsOf(entity).length > 0)) return;
  const numbers = new Map<Id, string>([...tree.entities, ...tree.archive].map(({ id, number }) => [id, number]));
  const list = linksOf(tree).flatMap(({ kind, on, entity, other }) => (on.assumptions === undefined ? [] : [[
    `${entity.number} ${kind} ${other.number}, because`,
    ...on.assumptions.map(({ text, brokenBy }) => `• ${text}${brokenBy.length === 0 ? '' : ` (broken by ${brokenBy.map(({ to }) => numbers.get(to)).join(', ')})`}`),
  ].join('\n')])).join('\n\n');
  const { x, y, height } = extent(drawing, heights);
  board.text(wrap(list, LIST_WIDTH, SIZE.text, measure), SIZE.text, { x, y: y + height + LIST_BELOW }, {}, { originalText: list });
}

/** The arrows of a drawing; one that passes the marks of groups is drawn there in pieces and is one here. */
function arrowsIn({ lines }: Drawing): { line: Line; points: Point[]; to: string | undefined; isBack: boolean }[] {
  const fromMark = new Map(lines.filter(({ strands }) => strands !== undefined).map((line) => [line.from, line]));
  return lines.filter(({ kind, strands }) => kind !== 'joint' && strands === undefined).map((line) => {
    const points = pointsOf(line);
    let to = line.to;
    for (let above = fromMark.get(to); above !== undefined; above = fromMark.get(to)) {
      const tip = points.at(-1)!;
      const { start, end } = above.strands!.reduce((near, one) => (Math.abs(one.start.x - tip.x) < Math.abs(near.start.x - tip.x) ? one : near));
      points.push(...curved(start, end, 'top', 'bottom'));
      to = above.to;
    }
    // One that breaks an assumption ends at the middle of another line.
    return { line, points, to: line.kind === 'breaks' ? undefined : to, isBack: line.back !== undefined };
  });
}

function pointsOf({ kind, start, end, turn, sides, back }: Line): Point[] {
  if (back !== undefined) return [...back.points];
  if (kind === 'breaks') return [start, end];
  if (sides !== undefined) return curved(start, end, sides.start, sides.end);
  if (kind === 'conflict') return start.x < end.x ? curved(start, end, 'right', 'left') : curved(start, end, 'left', 'right');
  if (turn === undefined) return curved(start, end, 'top', 'bottom');
  const [lower, upper] = [{ x: start.x, y: turn.from }, { x: end.x, y: turn.to }];
  return [...(turn.from === start.y ? [] : [start]), ...curved(lower, upper, 'top', 'bottom'), ...(turn.to === end.y ? [] : [end])];
}

const OUTWARDS: Record<Side, Point> = { top: { x: 0, y: -1 }, right: { x: 1, y: 0 }, bottom: { x: 0, y: 1 }, left: { x: -1, y: 0 } };

/** Places on the curve that the canvas draws from one side of a shape to that of another, enough for Excalidraw to draw nearly the same. */
function curved(start: Point, end: Point, from: Side, to: Side): Point[] {
  const aside = from === 'top' || from === 'bottom' ? end.x - start.x : end.y - start.y;
  if (Math.abs(aside) < STRAIGHT) return [start, end];
  /** As far as React Flow lets a curve go on in the direction in which it leaves a shape. */
  const onward = (at: Point, other: Point, side: Side): Point => {
    const { x, y } = OUTWARDS[side];
    const ahead = (other.x - at.x) * x + (other.y - at.y) * y;
    const far = ahead >= 0 ? ahead / 2 : 6.25 * Math.sqrt(-ahead);
    return { x: at.x + x * far, y: at.y + y * far };
  };
  const [first, second] = [onward(start, end, from), onward(end, start, to)];
  const on = (t: number, axis: 'x' | 'y') => (1 - t) ** 3 * start[axis] + 3 * (1 - t) ** 2 * t * first[axis] + 3 * (1 - t) * t ** 2 * second[axis] + t ** 3 * end[axis];
  return [start, ...[0.2, 0.8].map((t) => ({ x: on(t, 'x'), y: on(t, 'y') })), end];
}
