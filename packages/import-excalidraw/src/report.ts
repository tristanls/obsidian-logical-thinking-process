import { ZONES } from '@ltp/engine';
import type { Cause, Id } from '@ltp/engine';
import type { Arrow, Box, Shape } from './board.ts';
import { unknownUnder } from './causes.ts';
import type { Misfit } from './causes.ts';
import type { ImportedGoal } from './goal-board.ts';
import { writeGoalTree } from './goal-tree.ts';
import type { Imported, ImportedBoard } from './import.ts';
import type { GroupMark } from './marks.ts';
import type { Unmatched } from './mirrors.ts';
import type { ImportedPrerequisites, PlacedObstacle } from './prerequisite-board.ts';

/**
 * Writes what the author should know about an import, as a Markdown note that links to the files of the trees.
 * It has a checkbox for each thing to settle; what was only read from where things lie on a board is listed without one.
 */
export function writeReport({ crt, frt, restated, unmatched }: Imported, goal?: ImportedGoal, prerequisites?: ImportedPrerequisites): string {
  const [ofCrt, ofFrt] = [new Names(crt), new Names(frt)];
  const boards = [{ board: crt, names: ofCrt }, { board: frt, names: ofFrt }];

  const same = [...new Set(restated)].flatMap((id) =>
    frt.tree.entities
      .find((entity) => entity.id === id)!
      .sameAs.map(({ to }) => `${ofFrt.entity(id)} is a UDE that cites ${ofCrt.numbered(to.number)}, so it is recorded as the same one.`),
  );
  const toSettle = [
    ...unmatched.map((one) => (one.board === 'crt' ? unmatchedItem(one, ofCrt, ofFrt) : unmatchedItem(one, ofFrt, ofCrt))),
    ...same,
    ...boards.flatMap(({ board, names }) => [
      ...board.unresolved.map((id) => `${names.arrow(id)} does not join two boxes, so it is left out.`),
      ...board.misfits.map((misfit) => misfitItem(misfit, board, names)),
      ...board.left.map((id) => leftItem(board.rest.find((shape) => shape.id === id)!, names)),
    ]),
    ...(goal === undefined ? [] : goalToSettle(goal)),
    ...(prerequisites === undefined ? [] : prerequisitesToSettle(prerequisites)),
  ];

  const each = (itemsOf: (board: ImportedBoard, names: Names) => string[]) => boards.flatMap(({ board, names }) => itemsOf(board, names));
  const inferred = [
    part('### Arrow ends attached to no box', 'The end in bold is the box that was found for it.', each(endItems)),
    part('### New numbers', '', each(numberItems)),
    part('### Entities in several places', 'The boxes have the same number and text.', each(repeatedItems)),
    part('### Unknown causes', '', each(unknownItems)),
    part('### Loops', 'A note says that the loop is not worked out yet.', each(({ loops }, names) =>
      loops.map(([one, other]) => `${names.entity(one)} and ${names.entity(other)} cause each other.`),
    )),
    part('### Critical causes', 'A label lies beside the box.', each(({ tree }, names) =>
      tree.entities.filter(({ criticalCause }) => criticalCause).map((entity) => `${names.entity(entity.id)} ${entity.text}`),
    )),
    part('### Schwerpunkt', 'A label lies beside the box.', each(({ tree }, names) =>
      tree.entities.filter(({ schwerpunkt }) => schwerpunkt).map((entity) => `${names.entity(entity.id)} ${entity.text}`),
    )),
    part('### Dropped', 'The box is crossed out.', each(({ tree }, names) =>
      tree.entities.filter(({ state }) => state?.value === 'dropped').map((entity) => `${names.entity(entity.id)} ${entity.text}`),
    )),
    part('### Notes on outlined regions', 'They are about the entities inside the outline.', each(({ tree }, names) =>
      tree.notes
        .filter(({ about }) => about.length > 0)
        .map(({ number, text, about }) => `${names.link(number)} ${quote(text)} is about ${about.map((id) => names.entity(id)).join(', ')}.`),
    )),
    ...(goal === undefined ? [] : goalInferred(goal)),
    ...(prerequisites === undefined ? [] : [part('### Phases', 'They are notes about the entities inside the outline.', prerequisites.tree.notes
      .filter(({ about }) => about.length > 0)
      .map(({ number, text, about }) => `[[${prerequisites.tree.title}#^${number}|Prerequisite Tree ${number}]] ${quote(text)} is about ${prerequisiteLinks(prerequisites, about)}.`))]),
  ].filter((text) => text !== '');

  const goalTree = writeGoalTree([...crt.goalTree, ...frt.goalTree]);
  return [
    '# Import report',
    [...boards
      .filter(({ board }) => board.tree.title !== '')
      .map(({ board: { tree, legend } }) => `- Entities in [[${tree.title}]]: ${tree.entities.length}. Shapes in the legend of its board, which is left out: ${legend.length}.`),
    ...(goal === undefined ? [] : [`- Entities in [[${goal.tree.title}]]: ${goal.tree.entities.length}.`]),
    ...(prerequisites === undefined ? [] : [`- Entities in [[${prerequisites.tree.title}]]: ${prerequisites.tree.entities.length}.`])]
      .join('\n'),
    '## To settle',
    toSettle.length === 0 ? 'Nothing.' : toSettle.map((item) => `- [ ] ${item}`).join('\n'),
    ...(inferred.length === 0 ? [] : ['## Inferred', ...inferred]),
    ...(goalTree === '' ? [] : ['## Goal Tree', 'It uses necessity logic, so it is not part of the CRT or the FRT.', goalTree]),
  ].filter((text) => text !== '').join('\n\n') + '\n';
}

const goalLink = ({ tree }: ImportedGoal, id: Id): string => {
  const { number } = tree.entities.find((entity) => entity.id === id)!;
  return `[[${tree.title}#^${number}|Goal Tree ${number}]]`;
};

const prerequisiteLinks = ({ tree }: ImportedPrerequisites, ids: readonly Id[]): string =>
  tree.entities.filter(({ id }) => ids.includes(id)).map(({ number }) => `[[${tree.title}#^${number}|Prerequisite Tree ${number}]]`).join(', ');

function prerequisitesToSettle(prerequisites: ImportedPrerequisites): string[] {
  const at = ({ x, y }: { x: number; y: number }) => `on the Prerequisite Tree board at ${Math.round(x)}, ${Math.round(y)}`;
  const obstacle = ({ obstacle: id, blocks, overcomeBy }: PlacedObstacle): string => {
    const { text } = prerequisites.tree.entities.find((entity) => entity.id === id)!;
    const blocked = blocks.length === 0 ? 'blocks nothing' : `blocks ${prerequisiteLinks(prerequisites, blocks)}`;
    const overcome = overcomeBy.length === 0 ? 'is overcome by nothing' : `is overcome by ${prerequisiteLinks(prerequisites, overcomeBy)}`;
    return `The obstacle ${prerequisiteLinks(prerequisites, [id])} ${quote(text)} ${blocked} and ${overcome}, as far as the boxes that it touches tell.`;
  };
  return [
    ...prerequisites.placed.map(obstacle),
    ...prerequisites.unresolved.map((arrow) => `The arrow ${at(arrow)} joins no two entities, or says the same as another one, so it is left out.`),
    ...prerequisites.left.map((shape) => (shape.kind === 'text'
      ? `The text ${quote(shape.text)} ${at(shape)} could not be recorded, so it is left out.`
      : `The line ${at(shape)} is neither an obstacle nor a phase with a title, so it is left out.`)),
  ];
}

function goalToSettle(goal: ImportedGoal): string[] {
  const at = ({ x, y }: { x: number; y: number }) => `on the Goal Tree board at ${Math.round(x)}, ${Math.round(y)}`;
  return [
    ...goal.nameless.map((id) => `${goalLink(goal, id)} has a dashed edge, but no name of another system was found for it.`),
    ...goal.unresolved.map((arrow) => `The arrow ${at(arrow)} joins no two entities, so it is left out.`),
    ...goal.left.map((shape) => (shape.kind === 'text'
      ? `The text ${quote(shape.text)} ${at(shape)} could not be recorded, so it is left out.`
      : `The line ${at(shape)} is no zone of the system definition, so it is left out.`)),
  ];
}

function goalInferred(goal: ImportedGoal): string[] {
  const { tree, own } = goal;
  const entities = (ids: readonly Id[]) => tree.entities.filter(({ id }) => ids.includes(id));
  const zones = ZONES.filter((zone) => tree.zones[zone].names.length > 0);
  return [
    part('### Systems', `The boxes have a dashed edge, and the name of the system points to where they stand.${own === undefined ? '' : ` The tree itself is about ${quote(own)}.`}`,
      entities(goal.placed).map(({ id, system, text }) => `${goalLink(goal, id)} is of ${quote(system!)}: ${quote(text)}`)),
    part('### Serves something not shown', 'An arrow leads up from the box and ends at nothing.',
      tree.entities.filter(({ servesMore }) => servesMore).map(({ id, text }) => `${goalLink(goal, id)} ${quote(text)}`)),
    part('### Areas', 'The outline is filled, and a text inside it is its name.', tree.curves.flatMap((curve) => (curve.kind === 'area' ? [curve.name === '' ? `One without a name, ${curve.color}.` : `${quote(curve.name)}, ${curve.color}.`] : []))),
    part('### System definition', 'The names lie inside or outside the two outlines.', zones.map((zone) => `The ${zone}: ${tree.zones[zone].names.join(', ')}.`)),
  ];
}

/** How the report names what is on a board. */
class Names {
  readonly #board: ImportedBoard;
  readonly kind: string;

  constructor(board: ImportedBoard) {
    this.#board = board;
    this.kind = board.tree.kind.toUpperCase();
  }

  /** A link to an entity or a free note. */
  link(number: string): string {
    return `[[${this.#board.tree.title}#^${number}|${this.kind} ${number}]]`;
  }

  entity(id: Id): string {
    return this.link(this.#board.tree.entities.find((entity) => entity.id === id)!.number);
  }

  /** The entity with a number, if there is one. */
  find(number: string) {
    return this.#board.tree.entities.find((entity) => entity.number === number);
  }

  numbered(number: string): string {
    return this.find(number) === undefined ? `${this.kind} ${number}` : this.link(number);
  }

  box(id: Box['id'] | undefined): string {
    const entity = this.#board.entityOf.get(id ?? '');
    if (entity !== undefined) return this.entity(entity);
    const { legend, goalTree, rest } = this.#board;
    const box = [...rest, ...goalTree, ...legend].find((shape): shape is Box => shape.kind === 'box' && shape.id === id);
    return box === undefined ? 'no box' : `the box ${quote(box.text)}`;
  }

  /** The boxes that an arrow joins, as far as they are known. */
  ends(id: Arrow['id']): [tail: Box['id'] | undefined, tip: Box['id'] | undefined] {
    const { links, conflicts, rest } = this.#board;
    const link = links.find(({ arrow }) => arrow === id);
    if (link !== undefined) return [link.cause, link.effect];
    const conflict = conflicts.find(({ arrow }) => arrow === id);
    if (conflict !== undefined) return conflict.between;
    const arrow = rest.find((shape): shape is Arrow => shape.kind === 'arrow' && shape.id === id);
    return [arrow?.from, arrow?.to];
  }

  arrow(id: Arrow['id']): string {
    const [tail, tip] = this.ends(id);
    const place = tail === undefined || tip === undefined ? ` ${this.place(id)}` : '';
    return `The arrow from ${this.box(tail)} to ${this.box(tip)}${place}`;
  }

  mark({ kind, id, arrows }: GroupMark): string {
    const name = kind === 'all of' ? 'The AND oval' : 'The MAG mark';
    const ends = [...arrows].map((arrow) => this.ends(arrow));
    if (ends.length === 0) return `${name} over no arrow ${this.place(id)}`;
    const all = (boxes: (Box['id'] | undefined)[]) => [...new Set(boxes.map((box) => this.box(box)))].join(', ');
    return `${name} from ${all(ends.map(([tail]) => tail))} to ${all(ends.map(([, tip]) => tip))}`;
  }

  /** Where a shape without a name of its own is on the board, in the units of the layout. */
  place(id: Shape['id']): string {
    const { x, y } = this.#board.rest.find((shape) => shape.id === id)!;
    return `on the ${this.kind} board at ${Math.round(x)}, ${Math.round(y)}`;
  }
}

function part(heading: string, about: string, items: readonly string[]): string {
  if (items.length === 0) return '';
  return [heading, about, items.map((item) => `- ${item}`).join('\n')].filter((text) => text !== '').join('\n\n');
}

/** Text of a board on one line. */
function quote(text: string): string {
  return `"${text.replace(/\s+/g, ' ').trim()}"`;
}

function unmatchedItem({ box, cites: { role, number } }: Unmatched, from: Names, to: Names): string {
  const cites = `${from.box(box)} cites ${role} ${number}`;
  const cited = to.find(number);
  if (cited === undefined) return `${cites}, which the ${to.kind} does not have.`;
  if (cited.role !== role) return `${cites}, but ${to.link(number)} is no ${role}: ${quote(cited.text)}`;
  return `${cites}, but only a DE or UDE in the FRT can be related to a UDE in the CRT.`;
}

const ARROW_MISFITS: Partial<Record<Misfit['why'], string>> = {
  'own cause': 'leads from an entity to itself',
  'already there': 'says the same as another one',
  gone: 'is a conflict with a placeholder',
  'not allowed': 'is a conflict of an entity with itself',
};
const MARK_MISFITS: Partial<Record<Misfit['why'], string>> = {
  'too few causes': 'covers too few causes',
  'several effects': 'covers arrows to several effects',
  overlap: 'covers only a part of another group',
  'not allowed': 'covers an unknown cause',
};

function misfitItem({ shape, why }: Misfit, { marks }: ImportedBoard, names: Names): string {
  const mark = marks.find(({ id }) => id === shape);
  const reason = (mark === undefined ? ARROW_MISFITS : MARK_MISFITS)[why] ?? `cannot be recorded (${why})`;
  return `${mark === undefined ? names.arrow(shape) : names.mark(mark)} ${reason}, so it is left out.`;
}

function leftItem(shape: Shape, names: Names): string {
  switch (shape.kind) {
    case 'box':
      return `The placeholder ${quote(shape.text)} ${names.place(shape.id)} is the cause of nothing, so it is left out.`;
    case 'text':
      return `The text ${quote(shape.text)} ${names.place(shape.id)} belongs to no entity, so it is left out.`;
    default:
      return `The line ${names.place(shape.id)} is neither a region with a text and entities nor across a box, so it is left out.`;
  }
}

function endItems({ inferredEnds }: ImportedBoard, names: Names): string[] {
  return [...new Set(inferredEnds.map(({ arrow }) => arrow))].map((id) => {
    const [tail, tip] = names.ends(id);
    const name = (box: Box['id'] | undefined, end: 'tail' | 'tip') =>
      inferredEnds.some((one) => one.arrow === id && one.end === end) ? `**${names.box(box)}**` : names.box(box);
    return `${name(tail, 'tail')} to ${name(tip, 'tip')}`;
  });
}

function numberItems({ tree, inferred }: ImportedBoard, names: Names): string[] {
  return inferred.flatMap((one) => {
    if (one.kind === 'repeated') return [];
    const before = one.kind === 'renumbered' ? `shared the number ${one.from} with another entity` : 'had no number';
    return `${names.entity(one.entity)} ${before}: ${quote(tree.entities.find(({ id }) => id === one.entity)!.text)}`;
  });
}

function repeatedItems({ inferred }: ImportedBoard, names: Names): string[] {
  const repeated = inferred.filter(({ kind }) => kind === 'repeated').map(({ entity }) => entity);
  return [...new Set(repeated)].map((id) => names.entity(id));
}

function unknownItems({ tree, unknowns, rest, links, marks }: ImportedBoard, names: Names): string[] {
  const placeholders = links
    .filter(({ cause }) => unknowns.has(cause))
    .map(({ cause, effect }) => `${quote(rest.find((shape): shape is Box => shape.id === cause)!.text)} became a \`?\` beneath ${names.box(effect)}.`);
  const added = new Set(tree.entities.flatMap(({ causes }) => unknownsIn(causes)));
  const single = marks
    .filter((mark) => added.has(unknownUnder(mark)))
    .map((mark) => `${names.mark(mark)} covers a single ${mark.arrows.size > 1 ? 'group' : 'cause'}, so it gained a \`?\`.`);
  return [...placeholders, ...single];
}

function unknownsIn(causes: readonly Cause[]): Id[] {
  return causes.flatMap((cause) => ('members' in cause ? unknownsIn(cause.members) : cause.kind === 'unknown' ? [cause.id] : []));
}
