import { compareNumbers, entity as newEntity } from '@ltp/engine';
import type { Entity, Id, Position } from '@ltp/engine';
import type { Box, Shape } from './board.ts';
import { readLabel } from './label.ts';
import type { Citation, Label } from './label.ts';

/** Something the importer settled that the author should confirm. */
export type Inference =
  /** The statement had no number of its own yet; it was given one and is a draft. */
  | { kind: 'numbered'; entity: Id }
  /** Another statement on the board has the number `from`, so this one was given a new number. */
  | { kind: 'renumbered'; entity: Id; from: string }
  /** Another box says the same under the same number, and is a further appearance of the entity. */
  | { kind: 'repeated'; entity: Id };

export interface Entered {
  /** Sorted by number. */
  entities: Entity[];
  /** One for each box that is an entity. */
  positions: Position[];
  /** The entity that each box stands for. */
  entityOf: ReadonlyMap<Box['id'], Id>;
  /** The boxes that stand for causes not yet considered. */
  unknowns: ReadonlySet<Box['id']>;
  next: number;
  nextInjection: number;
  inferred: Inference[];
}

/** Everything that the boxes on a board cite on the other one. */
export function citationsOf(shapes: readonly Shape[]): Citation[] {
  return shapes.flatMap((shape) => (shape.kind === 'box' ? readLabel(shape.text).cites : []));
}

/**
 * Turns the boxes on a board into entities, without causes and relations.
 * `caused` has the boxes that arrows lead to, and `cited` what the other board cites on this one.
 */
export function enter(shapes: readonly Shape[], caused: ReadonlySet<Box['id']>, cited: readonly Citation[]): Entered {
  const boxes = shapes.filter((shape) => shape.kind === 'box').map((box) => ({ box, label: readLabel(box.text) }));

  const used = [...boxes.map(({ label }) => label), ...cited].flatMap(({ number }) => number ?? []);
  let next = after(used.filter((number) => !number.startsWith('i')));
  let nextInjection = after(used.filter((number) => number.startsWith('i')).map((number) => number.slice(1)));
  const newNumber = ({ role }: Label) => (role === 'INJECTION' ? `i${nextInjection++}` : String(next++));

  /** For each number the statement that keeps it. */
  const keepers = new Map<string, Label>();
  for (const { label } of boxes) {
    if (label.number === undefined) continue;
    const isCited = ({ number, role }: Label) => cited.some((one) => one.number === number && one.role === role);
    const keeper = keepers.get(label.number);
    if (keeper === undefined || (!isCited(keeper) && isCited(label))) keepers.set(label.number, label);
  }

  const entities: Entity[] = [];
  const positions: Position[] = [];
  const entityOf = new Map<Box['id'], Id>();
  const unknowns = new Set<Box['id']>();
  const inferred: Inference[] = [];
  const byStatement = new Map<string, Entity>();

  for (const { box, label } of boxes) {
    if (label.isPlaceholder && !caused.has(box.id)) {
      unknowns.add(box.id);
      continue;
    }
    const statement = label.number === undefined ? undefined : statementOf(label);
    let entity = statement === undefined ? undefined : byStatement.get(statement);
    if (entity === undefined) {
      const keeps = label.number !== undefined && statementOf(keepers.get(label.number)!) === statement;
      const number = keeps ? label.number! : newNumber(label);
      entity = newEntity({ id: number, number, text: label.text, draft: label.number === undefined });
      if (label.role !== undefined && label.role !== 'GOAL' && label.role !== 'CSF') entity.role = label.role;
      entities.push(entity);
      if (statement !== undefined) byStatement.set(statement, entity);
      if (label.number === undefined) inferred.push({ kind: 'numbered', entity: entity.id });
      else if (!keeps) inferred.push({ kind: 'renumbered', entity: entity.id, from: label.number });
    } else {
      inferred.push({ kind: 'repeated', entity: entity.id });
    }
    if (box.link !== undefined && !entity.links.includes(box.link)) entity.links.push(box.link);
    entityOf.set(box.id, entity.id);
    positions.push({ id: `box ${box.id}`, of: entity.id, x: Math.round(box.x), y: Math.round(box.y) });
  }

  entities.sort((one, other) => compareNumbers(one.number, other.number));
  return { entities, positions, entityOf, unknowns, next, nextInjection, inferred };
}

function after(numbers: string[]): number {
  return Math.max(0, ...numbers.map(Number)) + 1;
}

/** Boxes with the same statement are the same entity. */
function statementOf({ number, role, text }: Label): string {
  return JSON.stringify([number, role, text]);
}
