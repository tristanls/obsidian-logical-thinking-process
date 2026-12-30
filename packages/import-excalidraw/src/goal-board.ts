import { apply, tree as newTree } from '@ltp/engine';
import type { Edit, Id, Role, Tree, Zone } from '@ltp/engine';
import { connect } from './arrows.ts';
import { gap, isClosed, isInside, middleOf } from './board.ts';
import type { Arrow, Box, Mark, Point, Text } from './board.ts';
import type { Board } from './import.ts';

/** The tree of a Goal Tree board, and what the author should know about how it came to be. */
export interface ImportedGoal {
  tree: Tree;
  entityOf: ReadonlyMap<Box['id'], Id>;
  /** The system that the tree is about, if a label on the board names it. */
  own: string | undefined;
  /** The entities of other systems, whose names were read from where the boxes stand. */
  placed: Id[];
  /** The areas, which were outlines with a fill. */
  areas: Id[];
  /** The dashed boxes for which no name of a system was found. */
  nameless: Id[];
  /** The arrows that say nothing that the tree could hold. */
  unresolved: Arrow[];
  /** The texts and lines that say nothing that the tree could hold. */
  left: (Text | Mark)[];
}

/** What the text of a box says: the statement, its role, and what explains it. */
export interface GoalLabel {
  text: string;
  role: Role | undefined;
  /** Markdown; empty if nothing is explained. */
  note: string;
}

const ROLES: Record<string, Role> = { Goal: 'GOAL', CSF: 'CSF', NC: 'NC' };
const LABEL = /^(.*?)\s*\((?:([^()]*)\s)?(Goal|CSF|NC)\)(.*)$/s;
const HEADINGS = ['system definition', 'goal tree'];
const ZONE_LABELS = ['span of control', 'sphere of influence', 'external environment'];

/** A small arrow points from the name of a system or zone into it; on the first board it starts at most 39 from its text. */
const REACH = 60;

/** The role stands after the statement, perhaps with a word about its origin, and what follows it explains the statement. */
export function readGoalLabel(label: string): GoalLabel {
  const [, statement = label, origin = '', role = '', rest = ''] = LABEL.exec(label) ?? [];
  const note = [...(origin === '' ? [] : [`${origin} ${role}`]), rest.trim()].filter((part) => part !== '').join('\n\n');
  return { text: statement.replace(/\s+/g, ' ').trim(), role: ROLES[role], note };
}

/** Turns a board with a Goal Tree, and perhaps the definition of its system, into a tree. */
export function importGoalBoard({ name, shapes }: Board): ImportedGoal {
  const boxes = shapes.filter((shape) => shape.kind === 'box');
  const arrows = shapes.filter((shape) => shape.kind === 'arrow');
  const texts = shapes.filter((shape) => shape.kind === 'text');
  const lines = shapes.filter((shape): shape is Mark => shape.kind === 'line' || shape.kind === 'ellipse');
  const says = ({ text }: Text) => text.trim().toLowerCase();

  let tree = newTree({ kind: 'goal', title: name });
  const run = (edit: Edit): boolean => {
    const applied = apply(tree, edit);
    if (applied.ok) tree = applied.tree;
    return applied.ok;
  };

  // The goal is number 1, and the others follow as they are read.
  const entityOf = new Map<Box['id'], Id>();
  const inOrder = boxes
    .map((box) => ({ box, label: readGoalLabel(box.text) }))
    .sort((a, b) => Number(isGoal(b)) - Number(isGoal(a)) || a.box.y - b.box.y || a.box.x - b.box.x);
  for (const { box, label: { text, role, note } } of inOrder) {
    const id = `box ${box.id}`;
    entityOf.set(box.id, id);
    run({ name: 'createEntity', args: { id, text, ...(role !== undefined && { role }), at: { id: `place ${box.id}`, x: box.x, y: box.y } } });
    if (note !== '') run({ name: 'addNote', args: { id: `note ${box.id}`, on: id, text: note } });
    if (box.link !== undefined) run({ name: 'addLink', args: { entity: id, link: box.link } });
  }

  // Lines are borders here and never marks over arrows.
  const { links, conflicts, unresolved } = connect([...boxes, ...arrows]);
  const refused: Arrow['id'][] = [];
  for (const { arrow, cause, effect } of links) {
    if (!run({ name: 'addCause', args: { id: `arrow ${arrow}`, owner: entityOf.get(effect)!, entity: entityOf.get(cause)! } })) refused.push(arrow);
  }
  for (const { arrow, between: [one, other] } of conflicts) {
    if (!run({ name: 'addConflict', args: { id: `arrow ${arrow}`, entity: entityOf.get(one)!, with: entityOf.get(other)! } })) refused.push(arrow);
  }

  const pointers: { text: Text; to: Point }[] = [];
  for (const { id, from, to, path } of arrows.filter(({ id }) => unresolved.includes(id))) {
    const [tail, tip] = [path[0]!, path.at(-1)!];
    const text = from === undefined && to === undefined ? nearest(tail, texts) : undefined;
    if (text !== undefined) pointers.push({ text, to: tip });
    else if (from !== undefined && to === undefined && tip.y < tail.y) run({ name: 'setServesMore', args: { entities: [entityOf.get(from)!], servesMore: true } });
    else refused.push(id);
  }

  const isZone = (text: Text) => ZONE_LABELS.includes(says(text));
  const names = pointers.filter(({ text }) => !isZone(text)).map(({ text, to }) => ({ system: text.text.replace(/\s+/g, ' ').trim(), to }));
  // A filled outline is an area of the author's, and only the others can be zones of the system definition.
  const filled = lines.filter((line) => line.fill !== undefined && isClosed(line));
  const titles = new Set<Text>();
  const areas: Id[] = [];
  for (const line of filled) {
    const isIn = (text: Text, outline: Mark) => isInside(middleOf(text), outline.path);
    // A text that lies in several of them says nothing of which it is the name.
    const name = texts.filter((text) => isIn(text, line) && !isZone(text) && !filled.some((other) => other !== line && isIn(text, other))).sort((a, b) => a.y - b.y)[0];
    const id = `area ${line.id}`;
    if (!run({ name: 'drawArea', args: { id, name: name?.text ?? '', ...(name !== undefined && { nameAt: middleOf(name) }), color: line.fill!, fill: line.fillStyle ?? 'hachure', ...line.look, points: line.points ?? line.path } })) continue;
    areas.push(id);
    if (name !== undefined) titles.add(name);
  }
  const outlines = lines.filter((line) => isClosed(line) && !filled.includes(line)).sort((a, b) => b.width * b.height - a.width * a.height).slice(0, 2);
  const borders = lines.filter((line) => !isClosed(line));
  const seenFrom = (box: Box, but?: string): string | undefined => {
    const middle = middleOf(box);
    return names
      .filter(({ system, to }) => system !== but && !borders.some(({ path }) => crosses(to, middle, path)))
      .sort((a, b) => distance(a.to, middle) - distance(b.to, middle))[0]?.system;
  };
  const own = names.length === 0 ? undefined : inOrder.flatMap(({ box }) => (box.isDashed ? [] : (seenFrom(box) ?? [])))[0];
  const placed: Id[] = [];
  const nameless: Id[] = [];
  for (const { box } of inOrder) {
    if (!box.isDashed) continue;
    const entity = entityOf.get(box.id)!;
    const system = seenFrom(box, own);
    if (system === undefined) nameless.push(entity);
    else if (run({ name: 'setSystems', args: { entities: [entity], system } })) placed.push(entity);
  }

  const isDefined = texts.some(isZone);
  const isLabel = (text: Text) => titles.has(text) || isZone(text) || HEADINGS.includes(says(text)) || pointers.some((pointer) => pointer.text === text);
  const [influence, control] = outlines.length === 2 ? outlines : [undefined, outlines[0]];
  const zoneOf = (text: Text): Zone => {
    const isIn = (outline: Mark | undefined) => outline !== undefined && isInside(middleOf(text), outline.path);
    return isIn(control) ? 'span of control' : isIn(influence) ? 'sphere of influence' : 'external environment';
  };
  const left: ImportedGoal['left'] = lines.filter((line) => isClosed(line) && !areas.includes(`area ${line.id}`) && !(isDefined && outlines.includes(line)));
  for (const { id, path, points = path, look } of borders) run({ name: 'drawBoundary', args: { id: `border ${id}`, ...look, points } });
  for (const text of [...texts].sort((a, b) => a.y - b.y)) {
    if (isLabel(text)) continue;
    const isKept = isDefined
      ? run({ name: 'addToZone', args: { zone: zoneOf(text), name: text.text } })
      : run({ name: 'createNote', args: { id: `text ${text.id}`, text: text.text, about: [], at: { id: `place ${text.id}`, x: text.x, y: text.y } } });
    if (!isKept) left.push(text);
  }
  return { tree, entityOf, own, placed, areas, nameless, unresolved: arrows.filter(({ id }) => refused.includes(id)), left };
}

const isGoal = ({ box, label }: { box: Box; label: GoalLabel }) => label.role === 'GOAL' && !box.isDashed;

function nearest(point: Point, texts: readonly Text[]): Text | undefined {
  const at = { ...point, width: 0, height: 0 };
  return texts.filter((text) => gap(at, text) <= REACH).sort((a, b) => gap(at, a) - gap(at, b))[0];
}

function distance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/** Whether a straight line between two points crosses a path. */
function crosses(from: Point, to: Point, path: readonly Point[]): boolean {
  const side = (a: Point, b: Point, c: Point) => Math.sign((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x));
  return path.some((a, i) => {
    const b = path[i + 1];
    return b !== undefined && side(from, to, a) !== side(from, to, b) && side(a, b, from) !== side(a, b, to);
  });
}
