import { apply, tree as newTree } from '@ltp/engine';
import type { Edit, Id, Role, Tree } from '@ltp/engine';
import { connect } from './arrows.ts';
import type { Link } from './arrows.ts';
import { gap, isClosed, isInside, middleOf } from './board.ts';
import type { Arrow, Box, Mark, Shape, Text } from './board.ts';
import type { Board } from './import.ts';
import { addLoose } from './loose.ts';

/** How an obstacle was placed in the logic, for the author to confirm. */
export interface PlacedObstacle {
  obstacle: Id;
  blocks: Id[];
  overcomeBy: Id[];
}

/** The tree of a Prerequisite Tree board, and what the author should know about how it came to be. */
export interface ImportedPrerequisites {
  tree: Tree;
  entityOf: ReadonlyMap<Box['id'], Id>;
  /** The obstacles that no arrow leads to or from, so that their place follows from the boxes they touch. */
  placed: PlacedObstacle[];
  /** The arrows that say nothing that the tree could hold. */
  unresolved: Arrow[];
  /** The texts and lines that say nothing that the tree could hold. */
  left: (Text | Mark)[];
}

const LABEL = /^\s*(OBJECTIVE|IO|OBSTACLE)\b[\s:]*(.*)$/s;

/** Half the width of an obstacle with a short text. */
const HALF = 100;

/** The role stands before the statement; a box without one is an intermediate objective. */
export function readPrerequisiteLabel(label: string): { text: string; role: Role } {
  const [, role = 'IO', statement = label] = LABEL.exec(label) ?? [];
  return { text: statement.replace(/\s+/g, ' ').trim(), role: role as Role };
}

/** Turns a board with a Prerequisite Tree into a tree. */
export function importPrerequisiteBoard({ name, shapes: drawn }: Board): ImportedPrerequisites {
  const { shapes, outlined } = readObstacles(drawn);
  const boxes = shapes.filter((shape) => shape.kind === 'box');
  const arrows = shapes.filter((shape) => shape.kind === 'arrow');
  // Lines are outlines here and never marks over arrows.
  const { links, conflicts, unresolved } = connect([...boxes, ...arrows]);

  const labels = new Map(boxes.map((box) => {
    const label = readPrerequisiteLabel(box.text);
    return [box.id, outlined.has(box.id) ? { ...label, role: 'OBSTACLE' as const } : label];
  }));
  const isObstacle = ({ id }: Box) => labels.get(id)!.role === 'OBSTACLE';
  const between = boxes
    .filter((box) => isObstacle(box) && !links.some(({ cause, effect }) => cause === box.id || effect === box.id))
    .map((box) => ({ box, ...placeOf(box, boxes.filter((one) => one === box || !isObstacle(one)), links) }));
  // The canvas puts an obstacle at the nearest corner of what it belongs to, so its own place is only a hint.
  const placeFor = (box: Box) => ({ x: isObstacle(box) ? middleOf(box).x - HALF : box.x, y: box.y });

  let tree = newTree({ kind: 'prt', title: name });
  const run = (edit: Edit): boolean => {
    const applied = apply(tree, edit);
    if (applied.ok) tree = applied.tree;
    return applied.ok;
  };

  // The objectives have the first numbers, and the others follow as they are read.
  const entityOf = new Map<Box['id'], Id>();
  const isObjective = ({ id }: Box) => Number(labels.get(id)!.role === 'OBJECTIVE');
  for (const box of [...boxes].sort((a, b) => isObjective(b) - isObjective(a) || a.y - b.y || a.x - b.x)) {
    const id = `box ${box.id}`;
    entityOf.set(box.id, id);
    run({ name: 'createEntity', args: { id, ...labels.get(box.id)!, at: { id: `place ${box.id}`, ...placeFor(box) } } });
    if (box.link !== undefined) run({ name: 'addLink', args: { entity: id, link: box.link } });
  }

  const refused = [...unresolved];
  const entity = (box: Box['id']) => entityOf.get(box)!;
  for (const { box, blocks, overcomeBy } of between) {
    for (const { id } of blocks) run({ name: 'addCause', args: { id: `${id} blocked by ${box.id}`, owner: entity(id), entity: entity(box.id) } });
    for (const { id } of overcomeBy) run({ name: 'addCause', args: { id: `${box.id} overcome by ${id}`, owner: entity(box.id), entity: entity(id) } });
  }
  for (const { arrow, cause, effect } of links) {
    // The way past an obstacle takes the place of the arrow beside it.
    const isPast = between.some(({ blocks, overcomeBy }) => blocks.some(({ id }) => id === effect) && overcomeBy.some(({ id }) => id === cause));
    if (!isPast && !run({ name: 'addCause', args: { id: `arrow ${arrow}`, owner: entity(effect), entity: entity(cause) } })) refused.push(arrow);
  }
  for (const { arrow, between: [one, other] } of conflicts) {
    if (!run({ name: 'addConflict', args: { id: `arrow ${arrow}`, entity: entity(one), with: entity(other) } })) refused.push(arrow);
  }

  const loose = addLoose(tree, entityOf, shapes, []);
  const ids = (some: Box[]) => some.map(({ id }) => entity(id));
  return {
    tree: loose.tree,
    entityOf,
    placed: between.map(({ box, blocks, overcomeBy }) => ({ obstacle: entity(box.id), blocks: ids(blocks), overcomeBy: ids(overcomeBy) })),
    unresolved: arrows.filter(({ id }) => refused.includes(id)),
    left: shapes.filter((shape): shape is Text | Mark => loose.left.includes(shape.id)),
  };
}

/** The shapes with a box in place of each outline around a text; an outline around boxes is a region. */
function readObstacles(shapes: readonly Shape[]): { shapes: Shape[]; outlined: Set<Box['id']> } {
  const texts = shapes.filter((shape) => shape.kind === 'text');
  const outlined = new Set<Box['id']>();
  const inside = new Set<Text['id']>();
  const read = shapes.map((shape): Shape => {
    if ((shape.kind !== 'line' && shape.kind !== 'ellipse') || !isClosed(shape)) return shape;
    const holds = (one: Shape) => isInside(middleOf(one), shape.path);
    const said = texts.filter(holds);
    if (said.length === 0 || shapes.some((one) => one.kind === 'box' && holds(one))) return shape;
    outlined.add(shape.id);
    for (const { id } of said) inside.add(id);
    const { id, x, y, width, height } = shape;
    return { kind: 'box', id, x, y, width, height, text: said.map(({ text }) => text).join(' ') };
  });
  return { shapes: read.filter(({ id }) => !inside.has(id)), outlined };
}

/**
 * What an obstacle belongs to, by the boxes that it touches; the shapes stand in their order on the board, the rearmost first.
 * A box in front of it overcomes it, and it blocks what that leads to. As long as there is none, it blocks the boxes behind it.
 */
function placeOf(obstacle: Box, boxes: readonly Box[], links: readonly Link[]): { blocks: Box[]; overcomeBy: Box[] } {
  const touched = boxes.filter((box) => box !== obstacle && gap(obstacle, box) === 0);
  const inFront = touched.filter((box) => boxes.indexOf(box) > boxes.indexOf(obstacle));
  if (inFront.length === 0) return { blocks: touched, overcomeBy: [] };
  const leads = (from: Box, to: Box) => links.some(({ cause, effect }) => cause === from.id && effect === to.id);
  const above = boxes.filter((box) => !inFront.includes(box) && inFront.some((other) => leads(other, box)));
  const shared = above.filter((box) => inFront.every((other) => leads(other, box)));
  return { blocks: shared.length > 0 ? shared : above, overcomeBy: inFront };
}
