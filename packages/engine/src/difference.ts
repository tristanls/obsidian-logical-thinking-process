import { ZONES } from './model.ts';
import type { Curve, Entity, FreeNote, Id, Position, Tree, Unread, Zone, ZoneList } from './model.ts';

/** A part of the tree and where it stands; `after` is the part before it in the same list. */
export type Placed =
  | { in: 'entities' | 'archive'; after: Id | null; part: Entity }
  | { in: 'notes'; after: Id | null; part: FreeNote }
  | { in: 'positions'; after: Id | null; part: Position }
  | { in: 'curves'; after: Id | null; part: Curve };

/** One part before and after; `null` where it does not exist. */
export type Change = { from: Placed; to: Placed | null } | { from: null; to: Placed };

/** The lists of the tree between whose parts the file can hold unread lines. */
export type Section = 'entities' | 'archive' | 'notes';

/** Unread lines and the part they follow. */
export interface Loose {
  after: Id | null;
  lines: string[];
}

/** What tells one tree from another, as plain JSON; the counters are left out, because they only move forward. */
export interface Difference {
  changes: Change[];
  unread: { in: Section; from: Loose[]; to: Loose[] }[];
  /** Left out if there are none. */
  zones?: { in: Zone; from: ZoneList; to: ZoneList }[];
}

const LISTS = ['entities', 'archive', 'notes', 'positions', 'curves'] as const;
const SECTIONS = ['entities', 'archive', 'notes'] as const;

/** What has to change to get from one tree to the other, or nothing if they say the same. */
export function difference(from: Tree, to: Tree): Difference | undefined {
  const earlier = placed(from);
  const later = placed(to);
  const changes: Change[] = [];
  for (const [id, now] of later) {
    const before = earlier.get(id);
    if (before === undefined) changes.push({ from: null, to: now });
    else if (before.in !== now.in || !equal(before.part, now.part)) changes.push({ from: before, to: now });
  }
  for (const [id, before] of earlier) if (!later.has(id)) changes.push({ from: before, to: null });
  const unread = SECTIONS.map((section) => ({ in: section, from: loose(from, section), to: loose(to, section) }))
    .filter((lines) => !equal(lines.from, lines.to));
  const zones = ZONES.map((zone) => ({ in: zone, from: from.zones[zone], to: to.zones[zone] })).filter((change) => !equal(change.from, change.to));
  if (changes.length === 0 && unread.length === 0 && zones.length === 0) return undefined;
  return { changes, unread, ...(zones.length > 0 && { zones }) };
}

/** The unread lines of a section, each with the part it follows. */
export function loose(tree: Tree, section: Section): Loose[] {
  const parts = tree[section];
  return tree.unread[section].map(({ at, lines }: Unread) => ({
    after: parts[Math.min(at, parts.length) - 1]?.id ?? null,
    lines,
  }));
}

/** Whether two values are the same JSON, whatever the order of their keys. */
export function equal(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const entries = Object.entries(a);
  const other = b as Record<string, unknown>;
  return (
    entries.length === Object.keys(b).length &&
    entries.every(([key, value]) => Object.hasOwn(b, key) && equal(value, other[key]))
  );
}

function placed(tree: Tree): Map<Id, Placed> {
  return new Map(
    LISTS.flatMap((list) =>
      tree[list].map((part, i) => [part.id, { in: list, after: tree[list][i - 1]?.id ?? null, part } as Placed]),
    ),
  );
}
