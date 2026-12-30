import { equal } from '../difference.ts';
import type { Difference, Placed } from '../difference.ts';
import { repeatsId } from '../identity.ts';
import { linesBeneath, linesOfEntity } from '../lines.ts';
import type { Assumption, Cause, Entity, Id, Relation, Tree, Unread } from '../model.ts';
import { namedBy } from '../support.ts';
import { reanchor, refuse } from './draft.ts';
import type { Draft } from './draft.ts';

type Part = Placed['part'];

/**
 * Reverses an edit, given what has to change to get from the tree after it to the tree before it.
 * Whatever else was changed since stays, and nothing is reversed if any of the edit's own work was changed.
 */
export function revert(draft: Draft, args: Difference): void {
  const { tree } = draft;
  const withdrawn = new Set<Id>();
  const cited: Id[] = [];
  for (const { from, to } of args.changes) {
    if (from === null) {
      insert(tree, to, numbered(draft, to.part));
      cited.push(...citedIn(to.part));
      continue;
    }
    const { list, index, part } = find(tree, from.part.id) ?? refuse('gone');
    if (to === null) {
      if (list !== tree[from.in] || !equal(unnumbered(part), unnumbered(from.part))) refuse('changed');
      list.splice(index, 1);
      withdrawn.add(part.id);
      continue;
    }
    const merged = mergeParts(part, from.part, to.part);
    if ('number' in merged && 'number' in from.part && 'number' in to.part && from.part.number !== to.part.number) {
      merged.number = to.part.number;
      cited.push(part.id);
    }
    if (from.in === to.in || list === tree[to.in]) {
      list[index] = merged;
    } else {
      list.splice(index, 1);
      insert(tree, to, merged);
      cited.push(part.id);
    }
    const already = citedIn(part);
    cited.push(...citedIn(merged).filter((id) => !already.includes(id)));
  }
  for (const id of cited) draft.citable(id);
  const parts = [...tree.entities, ...tree.archive, ...tree.notes, ...tree.positions];
  if (parts.some((part) => citedIn(part).some((id) => withdrawn.has(id)))) refuse('changed');
  if (repeatsId(tree)) refuse('in use');
  for (const { in: zone, from, to } of args.zones ?? []) {
    const present = tree.zones[zone];
    const names = mergeLists(present.names, from.names, to.names) as string[];
    draft.replaceZone(zone, { names, unread: equal(present, from) ? to.unread : reanchor(present.unread, present.names, names, true) });
  }
  for (const { in: section, from, to } of args.unread) draft.moveUnread(section, from, to);
}

function find(tree: Tree, id: Id): { list: Part[]; index: number; part: Part } | undefined {
  for (const list of [tree.entities, tree.archive, tree.notes, tree.positions, tree.curves] as Part[][]) {
    const index = list.findIndex((part) => part.id === id);
    if (index !== -1) return { list, index, part: list[index]! };
  }
  return undefined;
}

/** Puts a part after the one it used to follow, or last if that one is gone. */
function insert(tree: Tree, { in: name, after }: Placed, part: Part): void {
  const list = tree[name] as Part[];
  const before = list.findIndex(({ id }) => id === after);
  list.splice(after === null ? 0 : before === -1 ? list.length : before + 1, 0, part);
}

/** A returning part with its own number, or with the next one if its own was given to another when the edits ran again. */
function numbered(draft: Draft, part: Part): Part {
  if (!('number' in part)) return part;
  const { tree } = draft;
  const [sequence] = /^[in]?/.exec(part.number)!;
  const value = Number(part.number.slice(sequence.length));
  const unused = sequence === 'n' ? Infinity : sequence === 'i' ? tree.nextInjection : tree.next;
  const taken = [...tree.entities, ...tree.archive, ...tree.notes].some(({ number }) => number === part.number);
  return taken || value >= unused ? { ...part, number: draft.nextNumber(sequence as '' | 'i' | 'n') } : part;
}

/** Without the number, which may differ from the one recorded because the edits ran again on another tree. */
function unnumbered(part: Part): Partial<Part> {
  if (!('number' in part)) return part;
  const { number: _, ...rest } = part;
  return rest;
}

function citedIn(part: Part): Id[] {
  if ('causes' in part) return namedBy(part);
  if ('about' in part) return part.about;
  return 'of' in part ? [part.of] : [];
}

/** The present value with the change from `from` to `to` made in it as well. */
function merge(now: unknown, from: unknown, to: unknown): unknown {
  if (equal(from, to) || equal(now, to)) return now;
  if (equal(now, from)) return to;
  if (Array.isArray(now) && Array.isArray(from) && Array.isArray(to)) return mergeLists(now, from, to);
  if (hasId(now) && hasId(from) && hasId(to)) return mergeParts(now, from, to);
  return refuse('changed');
}

function mergeParts<Merged extends { id: Id }>(now: Merged, from: Merged, to: Merged): Merged {
  const [present, earlier, later] = [now, from, to] as Record<string, unknown>[] as [
    Record<string, unknown>, Record<string, unknown>, Record<string, unknown>,
  ];
  const merged = { ...present };
  for (const key of new Set([...Object.keys(earlier), ...Object.keys(later)])) {
    if (key === 'id' || key === 'number' || key === 'unread') continue;
    const values = [present[key], earlier[key], later[key]] as const;
    const value = key === 'assumptions' ? mergeAssumptions(...values) : key === 'points' ? mergeWhole(...values) : merge(...values);
    if (value === undefined) delete merged[key];
    else merged[key] = value;
  }
  if (merged['kind'] === 'all of' || merged['kind'] === 'partly') {
    const { members } = merged as unknown as { members: Cause[] };
    // A group that was too small before the edit is given back as it was.
    const least = Math.min(merged['kind'] === 'all of' ? 2 : 1, (later['members'] as Cause[]).length);
    if (members.length < least) refuse('changed');
  }
  if ('unread' in merged) {
    const [before, earlierLines, after] = [present, earlier, merged].map(linesOf) as [string[], string[], string[]];
    const untouched = equal(present['unread'], earlier['unread']) && equal(before, earlierLines);
    merged['unread'] = untouched ? later['unread'] : reanchor(present['unread'] as Unread[], before, after, false);
  }
  return merged as unknown as Merged;
}

/** Like `merge` for what makes sense only as a whole, such as the points of a curve. */
function mergeWhole(now: unknown, from: unknown, to: unknown): unknown {
  if (equal(from, to) || equal(now, to)) return now;
  return equal(now, from) ? to : refuse('changed');
}

/** Where there are no assumptions, the list is left out, which must not count as a change to all of it. */
function mergeAssumptions(...lists: [now: unknown, from: unknown, to: unknown]): unknown[] | undefined {
  const [now, from, to] = lists.map((list) => (list ?? []) as unknown[]) as [unknown[], unknown[], unknown[]];
  const merged = merge(now, from, to) as unknown[];
  return merged.length === 0 ? undefined : merged;
}

/** Items are matched by ID, or by what they say if they have none. */
function mergeLists(now: unknown[], from: unknown[], to: unknown[]): unknown[] {
  const [present, earlier, later] = [keyed(now), keyed(from), keyed(to)];
  const merged = [...present];
  for (const [key, item] of earlier) {
    const goal = later.get(key);
    if (later.has(key) && equal(item, goal)) continue;
    const index = merged.findIndex(([other]) => other === key);
    if (index === -1) refuse('gone');
    if (later.has(key)) merged[index] = [key, merge(present.get(key), item, goal)];
    else if (equal(present.get(key), item)) merged.splice(index, 1);
    else refuse('changed');
  }
  const added = [...present].filter(([key]) => !earlier.has(key)).map(([, item]) => meaning(item));
  const order = [...later.keys()];
  for (const [key, item] of later) {
    if (earlier.has(key)) continue;
    if (present.has(key) || added.some((other) => equal(other, meaning(item)))) refuse('already there');
    const previous = order.slice(0, order.indexOf(key)).findLast((other) => merged.some(([left]) => left === other));
    merged.splice(merged.findIndex(([other]) => other === previous) + 1, 0, [key, item]);
  }
  return merged.map(([, item]) => item);
}

function keyed(items: unknown[]): Map<string, unknown> {
  const all = new Map<string, unknown>();
  for (const item of items) {
    const name = hasId(item) ? item.id : String(item);
    let key = name;
    for (let count = 2; all.has(key); count++) key = `${name}\n${count}`;
    all.set(key, item);
  }
  return all;
}

const SAID_ABOUT = ['id', 'notes', 'unread', 'assumptions', 'brokenBy'];

/** What an item says, apart from what is said about it. */
function meaning(item: unknown): unknown {
  if (!hasId(item)) return item;
  return Object.fromEntries(Object.entries(item).filter(([key]) => !SAID_ABOUT.includes(key)));
}

function linesOf(part: unknown): string[] {
  const owner = part as Entity | Cause | Relation<unknown> | Assumption;
  return 'number' in owner ? linesOfEntity(owner) : linesBeneath(owner);
}

function hasId(value: unknown): value is { id: Id } {
  return typeof value === 'object' && value !== null && 'id' in value;
}
