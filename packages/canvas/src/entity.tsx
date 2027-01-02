import type { ReactNode } from 'react';
import type { Entity, Id, State, TreeKind } from '@ltp/engine';
import { relationsOf } from './relate.ts';
import type { Named } from './relate.ts';
import { radiusOf } from './sketch.ts';
import { nameOfState } from './words.ts';

/** The CSS classes that say what kind of entity it is in its tree, which in a list may be another than the one shown, given its state or the default for it. */
export function classesOf(kind: TreeKind, { role, draft, criticalCause, schwerpunkt, system }: Entity, state: State['value'] | undefined): string {
  return [
    'ltp-entity', `ltp-role-${(role ?? 'none').toLowerCase()}`, `ltp-state-${(state ?? 'none').replace(' ', '-')}`,
    ...(draft ? ['ltp-draft'] : []), ...(criticalCause || schwerpunkt ? ['ltp-critical'] : []),
    ...(system === undefined ? [] : ['ltp-elsewhere']),
    ...(radiusOf(kind) === 0 ? ['ltp-sharp'] : []),
  ].join(' ');
}

export function NumberOf({ entity: { role, number }, isProvisional }: { entity: Entity; isProvisional: boolean }) {
  return <div className={`ltp-number ${isProvisional ? 'ltp-provisional' : ''}`}>{role === undefined ? number : `${role} ${number}`}</div>;
}

/** What is said about an entity besides its text, in small print beneath it. */
export function Said({ kind, entity, rivals = [], named = [], onFollow }: {
  kind: TreeKind;
  entity: Entity;
  /** Those of the tree; more than one is a problem, which each of them shows. */
  rivals?: readonly Id[] | undefined;
  /** What other trees say of it. */
  named?: readonly Named[] | undefined;
  onFollow: (file: string, number: string) => void;
}) {
  const { role, state, draft, criticalCause, schwerpunkt, system, owner, due, reservations } = entity;
  const said: ReactNode[] = [
    ...(system === undefined ? [] : [<strong>{system}</strong>]),
    ...(state === undefined ? [] : [[nameOfState(kind, role, state.value), state.date, state.by && `by ${state.by}`].filter(Boolean).join(' ')]),
    ...(draft ? ['draft'] : []),
    ...(criticalCause ? [<strong>critical cause</strong>] : []),
    ...(schwerpunkt ? [rivals.length > 1 && rivals.includes(entity.id) ? <strong className="ltp-problem">{`Schwerpunkt, one of ${rivals.length}`}</strong> : <strong>Schwerpunkt</strong>] : []),
    ...(owner === undefined ? [] : [`owner ${owner}`]),
    ...(due === undefined ? [] : [`due ${due}`]),
    ...reservations.map((reservation) => `reservation: ${reservation}`),
    ...[...relationsOf(entity), ...named].map(({ word, to }) => (
      <button type="button" className="nopan nodrag" onClick={() => onFollow(to.file, to.number)}>{`${word} ${to.file} ${to.number}`}</button>
    )),
  ];
  if (said.length === 0) return null;
  return <div className="ltp-said">{said.map((one, i) => <span key={i}>{one}</span>)}</div>;
}
