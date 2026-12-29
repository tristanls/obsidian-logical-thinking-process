import type { ReactNode } from 'react';
import type { Elsewhere, Entity, State, TreeKind } from '@ltp/engine';
import { nameOfState } from './words.ts';

/** The CSS classes that say what kind of entity it is in its tree, which in a list may be another than the one shown, given its state or the default for it. */
export function classesOf(kind: TreeKind, { role, draft, criticalCause, system }: Entity, state: State['value'] | undefined): string {
  return [
    'ltp-entity', `ltp-role-${(role ?? 'none').toLowerCase()}`, `ltp-state-${(state ?? 'none').replace(' ', '-')}`,
    ...(draft ? ['ltp-draft'] : []), ...(criticalCause ? ['ltp-critical'] : []),
    ...(system === undefined ? [] : ['ltp-elsewhere']),
    ...(radiusOf(kind) === 0 ? ['ltp-sharp'] : []),
  ].join(' ');
}

/** The radius of the corners of an entity's box: those of a Goal Tree and of a Prerequisite Tree are sharp. */
export function radiusOf(kind: TreeKind, usual = 8): number {
  return kind === 'goal' || kind === 'prt' ? 0 : usual;
}

export function NumberOf({ entity: { role, number }, isProvisional }: { entity: Entity; isProvisional: boolean }) {
  return <div className={`ltp-number ${isProvisional ? 'ltp-provisional' : ''}`}>{role === undefined ? number : `${role} ${number}`}</div>;
}

/** What is said about an entity besides its text, in small print beneath it. */
export function Said({ kind, entity, violatedBy = [], onFollow }: {
  kind: TreeKind;
  entity: Entity;
  /** The UDEs in other trees that violate it. */
  violatedBy?: readonly Elsewhere[] | undefined;
  onFollow: (file: string, number: string) => void;
}) {
  const { role, state, draft, criticalCause, system, owner, due, reservations, sameAs, mirrors, violates } = entity;
  const related = [
    ...mirrors.map((one) => ({ ...one, word: 'mirrors' })),
    ...violates.map((one) => ({ ...one, word: 'violates' })),
    ...sameAs.map((one) => ({ ...one, word: 'same as' })),
    ...violatedBy.map((to) => ({ to, word: 'violated by' })),
  ];
  const said: ReactNode[] = [
    ...(system === undefined ? [] : [<strong>{system}</strong>]),
    ...(state === undefined ? [] : [[nameOfState(kind, role, state.value), state.date, state.by && `by ${state.by}`].filter(Boolean).join(' ')]),
    ...(draft ? ['draft'] : []),
    ...(criticalCause ? [<strong>critical cause</strong>] : []),
    ...(owner === undefined ? [] : [`owner ${owner}`]),
    ...(due === undefined ? [] : [`due ${due}`]),
    ...reservations.map((reservation) => `reservation: ${reservation}`),
    ...related.map(({ word, to }) => (
      <button type="button" className="nopan nodrag" onClick={() => onFollow(to.file, to.number)}>{`${word} ${to.file} ${to.number}`}</button>
    )),
  ];
  if (said.length === 0) return null;
  return <div className="ltp-said">{said.map((one, i) => <span key={i}>{one}</span>)}</div>;
}
