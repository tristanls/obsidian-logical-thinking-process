import { useLayoutEffect, useRef } from 'react';
import type { MouseEvent, ReactNode } from 'react';
import { isNecessity, schwerpunkte, stateOf } from '@ltp/engine';
import type { Cause, Dismissible, Edit, Entity, Id } from '@ltp/engine';
import { Assumptions, Breaks } from './assumptions.tsx';
import { isWayOut, linkWith } from './cloud.ts';
import type { Unkept } from './details.tsx';
import { classesOf, NumberOf, Said } from './entity.tsx';
import { conflictsOf, effectsOf } from './focus.ts';
import { Neighbor, useShown } from './lists.tsx';
import { notesOf } from './notes.tsx';
import { Remarks, Section } from './phone-parts.tsx';
import type { Named } from './relate.ts';
import type { TreeProps } from './tree-canvas.tsx';
import { QUESTIONS, termsOf } from './words.ts';
import type { Writing } from './writing.ts';

/** How far down the screen the entity in focus stands, so that the nearest of its effects are seen above it. */
const DOWN = 0.35;

/** One entity with what can be done to it, its effects above and its causes below. */
export function Focus({ entity, named, history, unkept, onRun, onInject, onFollow, onWrite, onUnknown, onMenu, onDetails, onAskAgain }: {
  entity: Entity;
  /** What other trees say of it. */
  named: readonly Named[] | undefined;
  /** The buttons for undo and redo. */
  history: ReactNode;
  unkept: Unkept;
  onRun: (edit: Edit) => boolean;
  /** Writes a new injection that breaks an assumption. */
  onInject: (on: Id, assumption: Id, text: string) => boolean;
  onFollow: TreeProps['onFollow'];
  onWrite: (writing: Writing) => void;
  /** Adds a `?` to the causes of an effect or to a group. */
  onUnknown: (owner: Id) => void;
  /** Opens the menu for role, state and marks. */
  onMenu: (event: MouseEvent) => void;
  /** Opens the reservations, owner, due date, links and relations. */
  onDetails: () => void;
  onAskAgain: (question: Dismissible) => void;
}) {
  const { tree, known } = useShown();
  const page = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    page.current!.scrollTop = box.current!.offsetTop - page.current!.clientHeight * DOWN;
  }, []);

  const { id, causes, dismissed } = entity;
  const effects = effectsOf(tree, id);
  const terms = termsOf(tree.kind, entity.role);
  const conflicts = conflictsOf(tree, id);
  const isInjection = isWayOut(tree, id);
  const assumed = (on: Id) => <Assumed on={on} unkept={unkept} onRun={onRun} onInject={onInject} />;
  const remarks = [...notesOf(entity), ...tree.notes.filter(({ about }) => about.includes(id))];
  return (
    <div ref={page} className="ltp-page">
      {!isInjection && (
        <Section title={effects.length === 0 ? terms.noneAbove : terms.above}>
          <Add onTap={() => onWrite({ kind: 'entity', cause: id })}>{terms.addAbove}</Add>
          {effects.map(({ entity: effect, joined }) => <Neighbor key={effect.id} entity={effect} above={joined} />)}
        </Section>
      )}
      <div ref={box} className={`${classesOf(tree.kind, entity, stateOf(tree, entity))} ltp-selected`}>
        <NumberOf entity={entity} isProvisional={!known.has(id)} />
        <div className="ltp-text">{entity.text}</div>
        <Said kind={tree.kind} entity={entity} rivals={schwerpunkte(tree)} named={named} onFollow={onFollow} />
        <Remarks remarks={remarks} />
        {dismissed.map((question) => (
          <div key={question} className="ltp-dismissed">
            Dismissed: {QUESTIONS[question]}
            <button type="button" onClick={() => onAskAgain(question)}>Ask again</button>
          </div>
        ))}
      </div>
      <div className="ltp-doing" role="toolbar" aria-label={`Change ${entity.number}`}>
        <button type="button" onClick={() => onWrite({ kind: 'text', of: id })}>Reword</button>
        <button type="button" onClick={onMenu}>State</button>
        <button type="button" onClick={() => onWrite({ kind: 'note', on: id })}>Note</button>
        <button type="button" onClick={onDetails}>Details</button>
        <span className="ltp-ways">{history}</span>
      </div>
      {isInjection ? <div className="ltp-details"><Breaks injection={id} onRun={onRun} /></div> : (
        <Section title={causes.length === 0 ? terms.noneBeneath : causes.length === 1 ? terms.oneBeneath : terms.beneath}>
          <Causes causes={causes} assumed={assumed} onWrite={onWrite} onUnknown={onUnknown} />
          <Add onTap={() => onWrite({ kind: 'entity', causeOf: id })}>{causes.length === 0 ? terms.addFirst : terms.addBeneath}</Add>
          {!isNecessity(tree.kind) && <AddUnknown causes={causes} onTap={() => onUnknown(id)} />}
        </Section>
      )}
      {conflicts.length > 0 && (
        <Section title="Conflicts with">
          {conflicts.map(({ entity: other, relation }) => (
            <div key={relation.id}>
              <Neighbor entity={other} />
              <Remarks remarks={notesOf(relation)} />
              {assumed(relation.id)}
            </div>
          ))}
        </Section>
      )}
    </div>
  );
}

/** What is assumed behind an arrow or a conflict of a cloud, closed at first; nothing in other trees. */
function Assumed({ on, unkept, onRun, onInject }: { on: Id; unkept: Unkept; onRun: (edit: Edit) => boolean; onInject: (on: Id, assumption: Id, text: string) => boolean }) {
  const { tree } = useShown();
  const link = linkWith(tree, on);
  if (link === undefined) return null;
  const count = link.on.assumptions?.length ?? 0;
  return (
    <details className="ltp-remarks">
      <summary>{count === 0 ? 'No assumptions yet' : count === 1 ? '1 assumption' : `${count} assumptions`}</summary>
      <div className="ltp-details"><section><Assumptions link={link} unkept={unkept} onRun={onRun} onInject={onInject} /></section></div>
    </details>
  );
}

function Add({ onTap, children }: { onTap: () => void; children: ReactNode }) {
  return <button type="button" className="ltp-add" onClick={onTap}>+ {children}</button>;
}

/** Says that there may be more causes, unless that is said already. */
function AddUnknown({ causes, onTap }: { causes: readonly Cause[]; onTap: () => void }) {
  return causes.some(({ kind }) => kind === 'unknown') ? null : <Add onTap={onTap}>Add a ?</Add>;
}

function Causes({ causes, assumed, onWrite, onUnknown }: { causes: readonly Cause[]; assumed: (on: Id) => ReactNode; onWrite: (writing: Writing) => void; onUnknown: (owner: Id) => void }) {
  const { tree } = useShown();
  const viewOf = (cause: Cause) => {
    if (cause.kind === 'unknown') return <div className="ltp-entity ltp-draft">? <span className="ltp-number">Causes not yet considered</span></div>;
    if (cause.kind === 'entity') {
      const cited = tree.entities.find(({ id }) => id === cause.entity);
      if (cited !== undefined) return <Neighbor entity={cited} />;
      const archived = tree.archive.find(({ id }) => id === cause.entity)!;
      return (
        <div className={classesOf(tree.kind, archived, stateOf(tree, archived))}>
          <NumberOf entity={archived} isProvisional={false} />
          <div className="ltp-text">{archived.text}</div>
          <div className="ltp-said">in the archive</div>
        </div>
      );
    }
    const isAll = cause.kind === 'all of';
    return (
      <div className="ltp-group">
        <h3>{isAll ? 'AND: all of these together' : 'MAG: each contributes a part'}</h3>
        <Causes causes={cause.members} assumed={assumed} onWrite={onWrite} onUnknown={onUnknown} />
        <Add onTap={() => onWrite({ kind: 'entity', causeOf: cause.id })}>Add to this {isAll ? 'AND' : 'MAG'}</Add>
        <AddUnknown causes={cause.members} onTap={() => onUnknown(cause.id)} />
      </div>
    );
  };
  return causes.map((cause) => (
    <div key={cause.id}>
      {viewOf(cause)}
      <Remarks remarks={notesOf(cause)} />
      {assumed(cause.id)}
    </div>
  ));
}
