import { assumptionsOf, groupsOf, leavesOf, tree } from '@ltp/engine';
import type { Cause, Comparison, Entity, Id, Position, Tree, TreeKind } from '@ltp/engine';
import { distance, draw, middleOfLine, widthOf } from './drawing.ts';
import type { Line, Placed, Point } from './drawing.ts';
import { linesOf } from './seat.ts';
import { toneOf, wordForGroup, wordsFor } from './telling.ts';
import type { Tone } from './telling.ts';

/** What a picture says of the parts of its tree; all others are faded. */
export interface Marks {
  /** `was` is the wording that an entity had. */
  entities: ReadonlyMap<Id, { tone: Tone; words: string[]; was?: string }>;
  /** Of arrows, groups and conflicts, by their IDs. */
  relations: ReadonlyMap<Id, Tone>;
  /** What stands beside the marks of groups that causes joined. */
  groups: ReadonlyMap<Id, string>;
  /** What stands between the arrows of causes that were a group, by the IDs of those. */
  parted: readonly { word: string; causes: readonly Id[] }[];
}

/** A part of a tree, to be shown as it is, with marks on what changed. */
export interface Picture {
  /** Only where one picture has no room for everything are there two. */
  shows: 'both' | 'before' | 'after';
  tree: Tree;
  marks: Marks;
}

/** From a box whose text grew to what stands beneath it, and between a box that is gone and any other. */
const ROOM = 10;
/** How a box is measured before a browser does so: the letters on a line, the height of a line, and that of everything else. */
const TEXT = { letters: 26, line: 21, other: 38, said: 20 };

/** Shows an update among what surrounds it: in one picture, or if what is gone has lost its place there, in one of the tree before and one of the tree after. */
export function picturesOf(comparison: Comparison, update: ReadonlySet<Id>): Picture[] {
  const both = pictureOf(comparison, update, 'both');
  const standing = new Set(comparison.after.entities.map(({ id }) => id));
  const isGone = ({ of }: Pick<Placed, 'of'>) => !standing.has(of);
  if (![...update].some((of) => isGone({ of })) || isClear(both, isGone)) return [both];
  const pictures = [pictureOf(comparison, update, 'before'), pictureOf(comparison, update, 'after')];
  return pictures.filter(({ tree }) => tree.entities.length > 0);
}

function pictureOf(comparison: Comparison, update: ReadonlySet<Id>, shows: Picture['shows']): Picture {
  const own = shows === 'before' ? comparison.before : comparison.after;
  const part = partOf(own.kind, shows === 'both' ? overlaid(comparison) : own.entities.map((entity) => onCanvas(entity, own.entities)), update);
  const marks = marksOf(comparison, part, shows);
  const ids = new Set(part.map(({ id }) => id));
  const positions = (shows === 'both' ? placesOf(comparison, part) : own.positions).filter(({ of }) => ids.has(of));
  const whole: Tree = { ...tree({ kind: own.kind, title: own.title }), entities: part, positions };
  return { shows, tree: makeRoom({ ...whole, positions: withoutSpare(whole) }, marks), marks };
}

/** The entities on the canvas of either tree, each with the arrows and conflicts of both. */
function overlaid({ before, after, causes, conflicts }: Comparison): Entity[] {
  const later = new Map([...after.archive, ...after.entities].map((entity) => [entity.id, entity]));
  const earlier = new Map(before.entities.map((entity) => [entity.id, entity]));
  return [...causes].map(([id, merged]) => ({ ...(later.get(id) ?? earlier.get(id)!), causes: merged.causes, conflictsWith: conflicts.get(id)!.conflicts }));
}

/** An entity without what leads to the archive. */
function onCanvas(entity: Entity, entities: readonly Entity[]): Entity {
  const ids = new Set(entities.map(({ id }) => id));
  const known = (causes: readonly Cause[]): Cause[] => causes.flatMap((cause): Cause[] => {
    if (cause.kind === 'entity') return ids.has(cause.entity) ? [cause] : [];
    if (cause.kind === 'unknown') return [cause];
    const members = known(cause.members);
    return members.length === 0 ? [] : [{ ...cause, members }];
  });
  return { ...entity, causes: known(entity.causes), conflictsWith: entity.conflictsWith.filter(({ to }) => ids.has(to)) };
}

/** The positions without those where no arrow of the tree leads, of which an entity that stands in several places needs none. */
function withoutSpare(tree: Tree): Position[] {
  const joined = new Set(draw(tree, new Map()).lines.flatMap(({ from, to }) => [from, to]));
  return tree.positions.filter(({ id, of }, i, all) => joined.has(id) || (all.findIndex((one) => one.of === of) === i && !all.some((one) => one.of === of && joined.has(one.id))));
}

/**
 * The entities of an update with those that an arrow or a conflict joins to them, without what is said only to the author.
 * A group is shown whole or not at all, and a cloud always whole.
 */
function partOf(kind: TreeKind, entities: readonly Entity[], update: ReadonlySet<Id>): Entity[] {
  const cited = (causes: readonly Cause[]) => leavesOf(causes).flatMap((leaf) => (leaf.kind === 'entity' ? [leaf.entity] : []));
  const shown = new Set(kind === 'ec' ? entities.map(({ id }) => id) : entities.filter(({ id }) => update.has(id)).map(({ id }) => id));
  for (const { id, causes, conflictsWith } of entities) {
    const others = conflictsWith.map(({ to }) => to);
    if (update.has(id)) for (const other of [...cited(causes), ...others]) shown.add(other);
    if (others.some((other) => update.has(other))) shown.add(id);
    for (const cause of causes) if (cited([cause]).some((one) => update.has(one))) for (const one of [id, ...cited([cause])]) shown.add(one);
  }
  const isWhole = (cause: Cause) => cited([cause]).every((id) => shown.has(id));
  const has = (cause: Cause) => cited([cause]).some((id) => shown.has(id));
  return entities.filter(({ id }) => shown.has(id)).map((entity): Entity => {
    const { id, number, role, text, state, draft, criticalCause, schwerpunkt, system, servesMore, causes, conflictsWith } = entity;
    const leadsOn = entities.some((effect) => effect.causes.some((cause) => cited([cause]).includes(id) && !(shown.has(effect.id) && isWhole(cause))));
    return {
      id, number, text, draft, criticalCause, schwerpunkt, servesMore: servesMore || leadsOn,
      ...(role && { role }), ...(system !== undefined && { system }),
      ...(state && { state: { value: state.value, ...(state.date !== undefined && { date: state.date }) } }),
      causes: causes.filter((cause) => isWhole(cause) && (has(cause) || update.has(id))).map(withoutNotes),
      conflictsWith: conflictsWith.filter(({ to }) => shown.has(to)).map((conflict) => ({ ...conflict, notes: [], unread: [] })),
      sameAs: [], mirrors: [], violates: [], satisfies: [], links: [], reservations: [], dismissed: [], notes: [], unread: [],
    };
  });
}

function withoutNotes(cause: Cause): Cause {
  return { ...cause, notes: [], unread: [], ...('members' in cause && { members: cause.members.map(withoutNotes) }) };
}

function marksOf({ before, after, entities, causes, conflicts, assumptions }: Comparison, part: readonly Entity[], shows: Picture['shows']): Marks {
  const stands = new Set(after.entities.map(({ id }) => id));
  const isMarked = (id: Id) => shows === 'both' || (shows === 'before') === !stands.has(id);
  const marked = new Map(part.flatMap(({ id }) => {
    const change = entities.get(id);
    if (change === undefined || !isMarked(id)) return [];
    // A stop sign has no room for more than its text.
    const was = change.what.includes('reworded') && change.after!.role !== 'OBSTACLE' ? { was: change.before!.text } : {};
    return [[id, { tone: toneOf(change), words: wordsFor(after.kind, change), ...was }] as const];
  }));
  const relations = new Map<Id, Tone>();
  const groups = new Map<Id, string>();
  for (const { id } of part) {
    for (const [relation, fate] of [...causes.get(id)!.fates, ...conflicts.get(id)!.fates]) relations.set(relation, fate);
    for (const group of groupsOf(causes.get(id)!.causes)) {
      const fate = causes.get(id)!.fates.get(group.id);
      if (fate !== undefined && leavesOf([group]).some((leaf) => causes.get(id)!.fates.get(leaf.id) === 'changed')) groups.set(group.id, wordForGroup(group, fate));
    }
    // A cause that is no longer true supports nothing, although its arrows are still there.
    for (const leaf of leavesOf(causes.get(id)!.causes)) if (leaf.kind === 'entity' && marked.get(leaf.entity)?.tone === 'gone') relations.set(leaf.id, 'gone');
    for (const cause of causes.get(id)!.causes) if (cause.kind === 'entity' && assumptions.some((one) => one.of === id && one.to === cause.entity) && !relations.has(cause.id)) relations.set(cause.id, 'changed');
    for (const { id: relation, to } of conflicts.get(id)!.conflicts) if (assumptions.some((one) => one.of === id && one.to === to) && !relations.has(relation)) relations.set(relation, 'changed');
  }
  const broke = new Set(before.entities.flatMap(assumptionsOf).flatMap(({ brokenBy }) => brokenBy.map(({ id }) => id)));
  for (const { brokenBy } of part.flatMap(assumptionsOf)) for (const { id } of brokenBy) if (!broke.has(id)) relations.set(id, 'new');
  const parted = shows === 'before' ? [] : part.flatMap(({ id }) => causes.get(id)!.parted.map((one) => ({ word: wordForGroup(one.group, 'gone'), causes: one.causes })));
  return { entities: marked, relations, groups, parted };
}

/**
 * What is gone stands where it stood, moved along with what it was joined to.
 * Without that, it would be left behind wherever its surroundings were moved since.
 */
function placesOf({ before, after }: Comparison, part: readonly Entity[]): Position[] {
  const stands = new Set(after.entities.map(({ id }) => id));
  const [was, is] = [before, after].map(({ positions }) => new Map(positions.toReversed().map((position) => [position.of, position]))) as [Map<Id, Position>, Map<Id, Position>];
  const gone = new Set(part.filter(({ id }) => !stands.has(id)).map(({ id }) => id));
  const joined = part.flatMap(({ id, causes }) => leavesOf(causes).flatMap((leaf) => (leaf.kind === 'entity' ? [[id, leaf.entity] as const] : [])));
  const moved = new Map<Id, Point>();
  for (const start of gone) {
    if (moved.has(start)) continue;
    const together = new Set([start]);
    const beside = new Set<Id>();
    for (const id of together) {
      for (const pair of joined) {
        if (!pair.includes(id)) continue;
        for (const other of pair) (gone.has(other) ? together : beside).add(other);
      }
    }
    const steps = [...together].flatMap((one) => [...beside].flatMap((other) => {
      const [from, at, now] = [was.get(one), was.get(other), is.get(other)];
      return from && at && now ? [{ far: distance(from, at), by: { x: now.x - at.x, y: now.y - at.y } }] : [];
    }));
    const { by } = steps.reduce((best, step) => (step.far < best.far ? step : best), { far: Infinity, by: { x: 0, y: 0 } });
    for (const id of together) moved.set(id, by);
  }
  const left = before.positions.filter(({ of }) => gone.has(of)).map((position) => ({ ...position, x: position.x + moved.get(position.of)!.x, y: position.y + moved.get(position.of)!.y }));
  const taken = new Set(after.positions.map(({ id }) => id));
  return [...after.positions.filter(({ of }) => stands.has(of)), ...left.map((position) => (taken.has(position.id) ? { ...position, id: `gone ${position.id}` } : position))];
}

const linesIn = (text: string) => linesOf(text, TEXT.letters) * TEXT.line;
const heightOf = ({ text, state, criticalCause, schwerpunkt, draft, system }: Entity) => linesIn(text) + TEXT.other + (state !== undefined || criticalCause || schwerpunkt || draft || system !== undefined ? TEXT.said : 0);

/** Moves down what stands beneath a box that shows its earlier wording too, as far as the box is higher for it. */
function makeRoom(tree: Tree, { entities }: Marks): Tree {
  const byId = new Map(tree.entities.map((entity) => [entity.id, entity]));
  const grown = tree.positions.flatMap(({ of, y }) => {
    const was = entities.get(of)?.was;
    return was === undefined || tree.kind === 'ec' ? [] : [{ below: y + heightOf(byId.get(of)!) - ROOM, by: linesIn(was) }];
  });
  // Boxes side by side grow into the same room.
  const rows = grown.toSorted((a, b) => a.below - b.below).reduce<typeof grown>((all, one) => {
    const last = all.at(-1);
    if (last === undefined || one.below - last.below > TEXT.other) return [...all, one];
    return [...all.slice(0, -1), { below: last.below, by: Math.max(last.by, one.by) }];
  }, []);
  return { ...tree, positions: tree.positions.map((position) => ({ ...position, y: position.y + rows.reduce((sum, { below, by }) => (position.y >= below ? sum + by : sum), 0) })) };
}

/** Whether nothing that is gone lies on another box; obstacles overlap boxes by their nature. */
function isClear({ tree, marks }: Picture, isGone: (box: Placed) => boolean): boolean {
  const byId = new Map(tree.entities.map((entity) => [entity.id, entity]));
  const heights = new Map(tree.positions.map(({ id, of }) => {
    const was = marks.entities.get(of)?.was;
    return [id, heightOf(byId.get(of)!) + (was === undefined ? 0 : linesIn(was))];
  }));
  const boxes = draw(tree, heights).shapes.filter((shape): shape is Placed => shape.kind === 'entity' && shape.side === undefined)
    .map((box) => ({ box, x: box.x, y: box.y, right: box.x + widthOf(box), bottom: box.y + (heights.get(box.id) ?? 0) }));
  return boxes.every((one) => !isGone(one.box) || boxes.every((other) => (
    other === one || one.right + ROOM <= other.x || other.right + ROOM <= one.x || one.bottom + ROOM <= other.y || other.bottom + ROOM <= one.y
  )));
}

/** Where to say that causes are no longer a group: in the middle between their arrows. */
export function wordsBetween(lines: readonly Line[], { parted }: Marks): (Point & { word: string })[] {
  return parted.flatMap(({ word, causes }) => {
    const middles = lines.filter(({ kind, of }) => kind !== 'joint' && causes.includes(of.id)).map(middleOfLine);
    const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
    return middles.length === 0 ? [] : [{ word, x: mean(middles.map(({ x }) => x)), y: mean(middles.map(({ y }) => y)) }];
  });
}

/** The tone of each arrow that passes the mark of a group, which is that of the arrow which it goes on from beneath the mark. */
export function tonesPast(line: Line, lines: readonly Line[], marks: Marks): (Tone | undefined)[] {
  return (line.strands ?? []).map(({ start }) => {
    for (const member of lines) {
      if (member.to !== line.id) continue;
      if (member.strands === undefined) {
        if (member.end.x === start.x) return marks.relations.get(member.of.id);
        continue;
      }
      const at = member.strands.findIndex(({ end }) => end.x === start.x);
      if (at !== -1) return tonesPast(member, lines, marks)[at];
    }
    return undefined;
  });
}
