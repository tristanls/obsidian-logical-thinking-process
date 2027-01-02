import { isNecessity } from '@ltp/engine';
import type { AssumptionChange, Cause, Comparison, Entity, EntityChange, Fate, Group, Id, Merged, TreeKind, What } from '@ltp/engine';
import { nameOfState } from './words.ts';

/** How a change is colored: what came, what went, and what is there as before but says something else. */
export type Tone = 'new' | 'gone' | 'changed';

const isGone = ({ what, state }: EntityChange) =>
  what.includes('removed') || what.includes('archived') || (what.includes('state') && (state === 'dropped' || state === 'not needed'));

export function toneOf(change: EntityChange): Tone {
  if (isGone(change)) return 'gone';
  return change.what.includes('new') || change.what.includes('restored') ? 'new' : 'changed';
}

/** What happened to an entity in a few words each, as they stand on its box. */
export function wordsFor(kind: TreeKind, change: EntityChange): string[] {
  return change.what
    // Why it was taken off the canvas says more than that it was.
    .filter((what) => what !== 'archived' || !change.what.includes('state') || !isGone({ ...change, what: ['state'] }))
    .map((what) => wordFor(kind, change, what));
}

function wordFor(kind: TreeKind, { after, state }: EntityChange, what: What): string {
  if (what === 'state') return stateIn(kind, after?.role, state!);
  if (what === 'role') return after?.role === undefined ? 'without a role' : `now ${after.role}`;
  if (what === 'finished') return 'no longer a draft';
  if (what === 'not critical') return 'no longer a critical cause';
  if (what === 'schwerpunkt') return 'now the Schwerpunkt';
  if (what === 'not schwerpunkt') return 'no longer the Schwerpunkt';
  if (what === 'draft') return 'a draft again';
  if (what === 'restored') return 'back from the archive';
  return what;
}

function stateIn(kind: TreeKind, role: Entity['role'], state: NonNullable<EntityChange['state']>): string {
  if (isNecessity(kind)) return nameOfState(kind, role, state);
  if (kind === 'crt') return { holds: 'true again', planned: 'planned', dropped: 'no longer true', 'not needed': 'not needed' }[state];
  return { holds: role === 'INJECTION' ? 'done' : 'achieved', planned: 'planned', dropped: 'dropped', 'not needed': 'not needed' }[state];
}

/** What is said of a group whose causes were there before, but not in this way. */
export function wordForGroup({ kind }: Group, fate: Fate): string {
  const [name, other] = kind === 'all of' ? ['AND', 'MAG'] : ['MAG', 'AND'];
  return { new: `now ${name}`, gone: `no longer ${name}`, changed: `${name} instead of ${other}` }[fate];
}

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** The entity that an update is named after: one with a role if there is any, and of these one that leads to no other. */
export function subjectOf({ entities, causes }: Comparison, update: ReadonlySet<Id>): Id {
  const changed = [...update].filter((id) => entities.has(id));
  const all = changed.length > 0 ? changed : [...update];
  const cited = new Set(all.flatMap((id) => citedIn(causes.get(id)?.causes ?? []).filter((cause) => cause !== id)));
  const last = all.filter((id) => !cited.has(id));
  const from = last.length > 0 ? last : all;
  return from.find((id) => (entities.get(id)?.after ?? entities.get(id)?.before)?.role !== undefined) ?? from[0]!;
}

function citedIn(causes: readonly Cause[]): Id[] {
  return causes.flatMap((cause) => ('members' in cause ? citedIn(cause.members) : cause.kind === 'entity' ? [cause.entity] : []));
}

/** An update as Markdown for a post: a line for each thing that changed, in which an entity is quoted once and then goes by its number. */
export function tell(comparison: Comparison, update: ReadonlySet<Id>): string {
  const { before, after, entities } = comparison;
  const { kind, title } = after;
  const known = new Map([...before.entities, ...before.archive, ...after.entities, ...after.archive].map((entity) => [entity.id, entity]));
  const quoted = new Set<Id>();
  const cite = (id: Id): string => {
    const { role, number, text } = known.get(id)!;
    const name = role === undefined ? number : `${role} ${number}`;
    if (quoted.has(id)) return name;
    quoted.add(id);
    return `(${name} ${text})`;
  };
  const subject = subjectOf(comparison, update);
  const heading = `**${title} update: ${cite(subject)}**`;
  // The heading may be left out of a post, so the text says everything again.
  quoted.clear();

  const changes = [...update].flatMap((id) => {
    const change = entities.get(id);
    return change === undefined ? [] : [{ id, change }];
  });
  const said = new Map<string, string[]>();
  const say = (label: string, item: string) => said.set(label, [...(said.get(label) ?? []), item]);
  const order: Tone[] = ['gone', 'changed', 'new'];
  for (const { id, change } of changes.toSorted((a, b) => order.indexOf(toneOf(a.change)) - order.indexOf(toneOf(b.change)))) {
    for (const word of wordsFor(kind, change)) {
      const { date, reason } = change.after?.state ?? {};
      const isState = change.what.includes('state') && word === wordFor(kind, change, 'state');
      const label = `${capital(word)}${isState && date !== undefined ? ` ${date}` : ''}`;
      const more = word === 'reworded' ? `, before: “${change.before!.text}”` : isState && reason !== undefined ? `, because: ${reason}` : '';
      say(label, `${cite(id)}${more}`);
    }
  }
  const lines = [...said].flatMap(([label, items]) => (items.length === 1 ? [`- ${label}: ${items[0]}`] : [`- ${label}:`, ...items.map((item) => `  - ${item}`)]));
  for (const id of update) lines.push(...tellCauses(comparison, id, cite, known));
  for (const id of update) {
    const { conflicts, fates } = comparison.conflicts.get(id) ?? { conflicts: [], fates: new Map<Id, Tone>() };
    for (const conflict of conflicts) {
      const fate = fates.get(conflict.id);
      if (fate === 'new') lines.push(`- New conflict: ${cite(id)} and ${cite(conflict.to)}`);
      if (fate === 'gone' && !hasLeft(comparison, id) && !hasLeft(comparison, conflict.to)) lines.push(`- No longer in conflict: ${cite(id)} and ${cite(conflict.to)}`);
    }
  }
  const ASSUMED: Record<AssumptionChange['what'], string> = { new: 'New assumption', gone: 'No longer assumed', broken: 'Assumption broken', unbroken: 'Assumption no longer broken' };
  for (const { what, of, to, assumption } of comparison.assumptions) {
    if (update.has(of)) lines.push(`- ${ASSUMED[what]} between ${cite(of)} and ${cite(to)}: “${assumption.text}”`);
  }
  return `${heading}\n\n${lines.join('\n')}\n`;
}

const hasLeft = ({ entities }: Comparison, id: Id) => entities.get(id)?.what.some((what) => what === 'archived' || what === 'removed') === true;

/** What came and went among the causes of an effect, without the arrows that went with one of their ends. */
function tellCauses(comparison: Comparison, effect: Id, cite: (id: Id) => string, known: ReadonlyMap<Id, Entity>): string[] {
  const merged: Merged | undefined = comparison.causes.get(effect);
  if (merged === undefined || hasLeft(comparison, effect)) return [];
  const { causes, fates, isRegrouped } = merged;
  const { kind } = comparison.after;
  const lines: string[] = [];
  const isObstacle = (id: Id) => known.get(id)?.role === 'OBSTACLE';
  for (const fate of ['gone', 'new'] as const) {
    const some = only(causes, (leaf) => fates.get(leaf.id) === fate && (leaf.kind !== 'entity' || !hasLeft(comparison, leaf.entity)));
    const [cited, unknown] = [only(some, (leaf) => leaf.kind === 'entity'), only(some, (leaf) => leaf.kind === 'unknown')];
    const isNew = fate === 'new';
    if (isNecessity(kind)) {
      const blocking = isObstacle(effect) ? [] : only(cited, (leaf) => leaf.kind === 'entity' && isObstacle(leaf.entity));
      const required = cited.filter((cause) => !blocking.includes(cause));
      if (blocking.length > 0) lines.push(`- ${isNew ? 'Now' : 'No longer'} in the way of ${cite(effect)}: ${describe(blocking, cite, ' and ')}`);
      if (required.length > 0) lines.push(`- ${cite(effect)} ${isObstacle(effect) ? `is ${isNew ? 'now' : 'no longer'} overcome by` : `${isNew ? 'now' : 'no longer'} requires`}: ${describe(required, cite, ' and ')}`);
      continue;
    }
    if (cited.length > 0) lines.push(`- ${isNew ? 'New cause of' : 'No longer a cause of'} ${cite(effect)}: ${describe(cited, cite, isNew ? '; or ' : ' and ')}`);
    if (unknown.length > 0) lines.push(isNew ? `- ${cite(effect)} may have other causes, not yet considered` : `- No other causes of ${cite(effect)} are left to consider`);
  }
  const now = only(causes, (leaf) => fates.get(leaf.id) !== 'gone');
  if (isRegrouped && !isNecessity(kind)) lines.push(`- Causes of ${cite(effect)} as they stand now: ${describe(now, cite)}`);
  return lines;
}

type Leaf = Exclude<Cause, { members: Cause[] }>;

/** The causes as far as they consist of what is asked for. */
function only(causes: readonly Cause[], isAsked: (leaf: Leaf) => boolean): Cause[] {
  return causes.flatMap((cause): Cause[] => {
    if (!('members' in cause)) return isAsked(cause) ? [cause] : [];
    const members = only(cause.members, isAsked);
    return members.length === 0 ? [] : [{ ...cause, members }];
  });
}

/** Causes in words; independent ones are joined by `between`. */
function describe(causes: readonly Cause[], cite: (id: Id) => string, between = '; or '): string {
  return causes.map((cause): string => {
    if (cause.kind === 'unknown') return 'something not yet considered';
    if (cause.kind === 'entity') return cite(cause.entity);
    const [first] = cause.members;
    if (cause.members.length === 1) return `${cause.kind === 'partly' ? 'in part ' : ''}${describe([first!], cite)}`;
    const members = cause.members.map((member) => ('members' in member && member.members.length > 1 ? `[${describe([member], cite)}]` : describe([member], cite)));
    const list = `${members.slice(0, -1).join(', ')} and ${members.at(-1)}`;
    return cause.kind === 'all of' ? `${list} together` : `in part each ${list}`;
  }).join(between);
}
