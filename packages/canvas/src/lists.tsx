import { createContext, useContext, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode, RefObject } from 'react';
import { DISMISSIBLE, questions, stateOf } from '@ltp/engine';
import type { Dismissible, Entity, FreeNote, Id, OtherTrees, Question, Tree } from '@ltp/engine';
import { classesOf, NumberOf } from './entity.tsx';
import type { TreeProps } from './tree-canvas.tsx';
import { sectionsOf } from './unfinished.ts';
import { QUESTIONS } from './words.ts';

/** The other trees, as seen from the current state of this one. */
export type Others = (tree: Tree) => OtherTrees & {
  /** What a link in this tree calls the file of another. */
  nameOf: (other: Tree) => string;
};

/** What every list and every page of the phone shows a part of. */
export interface Shown {
  tree: Tree;
  /** The entities that the note has already; the number of any other may still change. */
  known: ReadonlySet<Id>;
  /** Goes to an entity: on the phone it comes into focus, in the drawing it is selected. */
  onVisit: (id: Id) => void;
  /** The entities that are selected in the drawing. */
  chosen?: ReadonlySet<Id>;
}

export const ShownContext = createContext<Shown | undefined>(undefined);
export const useShown = (): Shown => useContext(ShownContext)!;

/** An entity in a list; a click or tap goes to it, unless it does something else here. */
export function Neighbor({ entity, above = [], onTap }: {
  entity: Entity;
  above?: readonly string[];
  onTap?: () => void;
}) {
  const { tree, known, onVisit, chosen } = useShown();
  return (
    <button type="button" className={`${classesOf(tree.kind, entity, stateOf(tree, entity))} ${chosen?.has(entity.id) ? 'ltp-selected' : ''}`} onClick={onTap ?? (() => onVisit(entity.id))}>
      {above.map((one, i) => <div key={i} className="ltp-joined">{one}</div>)}
      <NumberOf entity={entity} isProvisional={!known.has(entity.id)} />
      <div className="ltp-text">{entity.text}</div>
      {entity.system !== undefined && <div className="ltp-said"><strong>{entity.system}</strong></div>}
    </button>
  );
}

/** A free note in a list, with the entities that it is about. */
export function Remark({ note: { text, about } }: { note: FreeNote }) {
  const { tree, onVisit } = useShown();
  return (
    <>
      <div className="ltp-note">{text}</div>
      <div className="ltp-about">
        {about.length === 0 ? 'A note in the whole tree' : 'A note about'}
        {about.flatMap((one) => tree.entities.find(({ id }) => id === one) ?? []).map(({ id, number }) => <button key={id} type="button" onClick={() => onVisit(id)}>{number}</button>)}
      </div>
    </>
  );
}

/** A list that is found again where it was left. */
export function List({ place, children }: { place: RefObject<number>; children: ReactNode }) {
  const list = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    list.current!.scrollTop = place.current;
  }, [place]);
  return <div ref={list} className="ltp-page" onScroll={({ currentTarget }) => { place.current = currentTarget.scrollTop; }}>{children}</div>;
}

/** How the author left the list of questions; it outlasts the list, so that it can be gone through entity by entity. */
export interface Left {
  others: Others | undefined;
  opened: ReadonlySet<Question['kind']>;
  place: RefObject<number>;
  onToggle: (kind: Question['kind']) => void;
}

/** Also returns what reads the other trees anew, for whenever something is opened that depends on them. */
export function useLeft({ loadOthers, onTell }: Pick<TreeProps, 'loadOthers' | 'onTell'>): [Left, () => Promise<Others | undefined>] {
  const [others, setOthers] = useState<Others>();
  const [opened, setOpened] = useState<Left['opened']>(new Set());
  const place = useRef(0);
  const onToggle = (kind: Question['kind']) => setOpened(new Set(opened.has(kind) ? [...opened].filter((one) => one !== kind) : [...opened, kind]));
  const load = async () => {
    try {
      const loaded = await loadOthers?.();
      if (loaded !== undefined) setOthers(() => loaded);
      return loaded;
    } catch {
      onTell('The other trees could not be read, so what depends on them is missing.');
      return undefined;
    }
  };
  return [{ others, opened, place, onToggle }, load];
}

/** What is unfinished or doubtful in the tree, by kind. */
export function Questions({ others, opened, place, onToggle, onDismiss, onRemove, onRenumber }: Left & {
  /** Without it, the questions can only be read. */
  onDismiss?: ((entity: Entity, question: Dismissible) => void) | undefined;
  /** Removes a reservation; without it, they too can only be read. */
  onRemove?: ((entity: Entity, reservation: string) => void) | undefined;
  /** Gives a free note a number of its own; without it, its number can only be read. */
  onRenumber?: ((note: FreeNote) => void) | undefined;
}) {
  const { tree } = useShown();
  const sections = useMemo(() => sectionsOf(tree, questions(tree, others?.(tree))), [tree, others]);
  return (
    <List place={place}>
      {sections.length === 0 && <p className="ltp-none">Nothing is unfinished or questioned.</p>}
      {sections.map(({ kind, items }) => {
        const dismissible = DISMISSIBLE.find((one) => one === kind);
        return (
          <details key={kind} className="ltp-kind" open={opened.has(kind)}>
            <summary onClick={(event) => {
              event.preventDefault();
              onToggle(kind);
            }}>{QUESTIONS[kind]}{'\u00a0'}<b>{items.length}</b></summary>
            {opened.has(kind) && items.map(({ entities, notes = [], reservations }) => (
              <div key={[...entities, ...notes].map(({ id }) => id).join(' ')} className={entities.length + notes.length > 1 ? 'ltp-group' : undefined}>
                {entities.map((entity) => <Neighbor key={entity.id} entity={entity} />)}
                {notes.map((note) => <Remark key={note.id} note={note} />)}
                {/* Nothing names a free note by its number, so it does not matter which of them gets the new one. */}
                {notes.length > 0 && onRenumber && <button type="button" className="ltp-dismiss" onClick={() => onRenumber(notes.at(-1)!)}>Give one a new number</button>}
                {reservations.map((reservation) => (
                  <div key={reservation} className="ltp-reservation">
                    {reservation}
                    {onRemove && <button type="button" className="ltp-dismiss" onClick={() => onRemove(entities[0]!, reservation)}>Remove</button>}
                  </div>
                ))}
                {dismissible && onDismiss && <button type="button" className="ltp-dismiss" onClick={() => onDismiss(entities[0]!, dismissible)}>Dismiss</button>}
              </div>
            ))}
          </details>
        );
      })}
    </List>
  );
}
