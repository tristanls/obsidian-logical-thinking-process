import { useLayoutEffect, useMemo, useRef } from 'react';
import type { FocusEvent, KeyboardEvent, ReactNode, RefObject } from 'react';
import type { Edit, Elsewhere, Entity } from '@ltp/engine';
import { Breaks } from './assumptions.tsx';
import { isWayOut } from './cloud.ts';
import { nameOf, targetOf } from './link.ts';
import { LinkField } from './linking.tsx';
import type { Others } from './lists.tsx';
import { useShown } from './lists.tsx';
import { canBeOfOthers, canMirror, canSatisfy, canViolate, namedElsewhere, relationsOf } from './relate.ts';
import type { Kinship } from './relate.ts';
import type { TreeProps } from './tree-canvas.tsx';

/** What keeps the text of each field that is being typed in; whoever leaves the entity or closes the tree calls them all. */
export type Unkept = RefObject<Set<() => void>>;

export const useUnkept = (): Unkept => useRef(new Set<() => void>());

/** What can be said of an entity besides its text, role, state and marks; each change is an edit of its own. */
export function Details({ entity, others, unkept, listNotes, onRun, onRelate, onFollow, onOpen }: {
  entity: Entity;
  others: Others | undefined;
  unkept: Unkept;
  listNotes: TreeProps['listNotes'];
  /** Returns whether the edit was accepted. */
  onRun: (edit: Edit) => boolean;
  /** Asks for the entity in another tree. */
  onRelate: (as: Kinship) => void;
  onFollow: TreeProps['onFollow'];
  onOpen: TreeProps['onOpen'];
}) {
  const { tree } = useShown();
  const { id, system, reservations, owner, due, links } = entity;
  const elsewhere = useMemo(() => others?.(tree), [others, tree]);
  const named = useMemo(() => (elsewhere === undefined ? [] : namedElsewhere(tree, elsewhere).get(entity.number) ?? []), [elsewhere, tree, entity.number]);
  const textOf = ({ file, number }: Elsewhere) => {
    const other = elsewhere?.find(file, tree);
    return other && [...other.entities, ...other.archive].find((one) => one.number === number)?.text;
  };
  const field = { unkept };
  return (
    <>
      {isWayOut(tree, id) && <Breaks injection={id} onRun={onRun} />}
      <Part title="Reservations">
        {unique(reservations).map((reservation) => (
          <Row key={reservation} action="Remove" label={`Remove the reservation: ${reservation}`} onAct={() => onRun({ name: 'removeReservation', args: { entity: id, reservation } })}>
            {reservation}
          </Row>
        ))}
        <Field {...field} label="New reservation" placeholder="What is doubtful about it?" onKeep={(reservation) => onRun({ name: 'addReservation', args: { entity: id, reservation } })} />
      </Part>
      {canBeOfOthers(tree, entity) && (
        <Part title="System">
          <Field {...field} key={system} label="System" placeholder="Only if it is another one" value={system ?? ''} onKeep={(text) => onRun({ name: 'setSystems', args: { entities: [id], system: text || null } })} />
        </Part>
      )}
      <Part title="Owner">
        <Field {...field} key={owner} label="Owner" value={owner ?? ''} onKeep={(text) => onRun({ name: 'setOwner', args: { entity: id, owner: text || null } })} />
      </Part>
      <Part title="Due">
        <Field {...field} key={due} type="date" label="Due" value={due ?? ''} onKeep={(text) => onRun({ name: 'setDue', args: { entity: id, due: text || null } })} />
      </Part>
      <Part title="Links">
        {unique(links).map((link) => {
          const target = targetOf(link);
          return (
            <Row key={link} action="Remove" label={`Remove ${nameOf(link)}`} onAct={() => onRun({ name: 'removeLink', args: { entity: id, link } })}>
              {target === undefined ? link : <button type="button" className="ltp-link" onClick={() => onOpen(target)}>{nameOf(link)}</button>}
            </Row>
          );
        })}
        <LinkField {...field} listNotes={listNotes} onKeep={(link) => onRun({ name: 'addLink', args: { entity: id, link } })} />
      </Part>
      <Part title="In other trees">
        {relationsOf(entity).map(({ id: relation, word, to }) => (
          <Row key={relation} action="Remove" label={`Remove ${word} ${to.file} ${to.number}`} onAct={() => onRun({ name: 'removeRelation', args: { relation } })}>
            {word} <button type="button" className="ltp-link" onClick={() => onFollow(to.file, to.number)}>{to.file} {to.number}</button> {textOf(to)}
          </Row>
        ))}
        {named.map(({ word, to: from }) => (
          <div key={`${word} ${from.file} ${from.number}`} className="ltp-row">
            <span>{word} <button type="button" className="ltp-link" onClick={() => onFollow(from.file, from.number)}>{from.file} {from.number}</button> {textOf(from)}</span>
          </div>
        ))}
        <span className="ltp-ways">
          {canMirror(tree, entity) && <button type="button" onClick={() => onRelate('mirrors')}>Mirrors…</button>}
          {canViolate(tree, entity) && <button type="button" onClick={() => onRelate('violates')}>Violates…</button>}
          {canSatisfy(tree, entity) && <button type="button" onClick={() => onRelate('satisfies')}>Satisfies…</button>}
          <button type="button" onClick={() => onRelate('same as')}>Same as…</button>
        </span>
      </Part>
    </>
  );
}

export function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2>{title}</h2>
      {children}
    </section>
  );
}

/** Something said, with a button if anything can be done about it. */
export function Row({ action, label, onAct, children }: { action?: string; label?: string; onAct?: () => void; children: ReactNode }) {
  return (
    <div className="ltp-row">
      <span>{children}</span>
      {onAct && <button type="button" aria-label={label} onClick={onAct}>{action}</button>}
    </div>
  );
}

/** A line of text that is kept when it is left or Enter is pressed; one without a `value` adds something and is then empty again. */
export function Field({ label, placeholder, type = 'text', value, isLong = false, unkept, onKeep }: {
  label: string;
  placeholder?: string;
  type?: 'text' | 'date';
  value?: string;
  /** The text is shown whole, over several lines if it needs them. */
  isLong?: boolean;
  unkept: Unkept;
  /** Returns whether the text was accepted; one that was not stays in the field. */
  onKeep: (text: string) => boolean;
}) {
  const { field, onBlur, onKeyDown } = useField({ value, unkept, onKeep });
  const shared = {
    ref: field,
    'aria-label': label,
    placeholder,
    defaultValue: value,
    enterKeyHint: 'done' as const,
    onBlur,
    onKeyDown,
  };
  return isLong ? <textarea {...shared} rows={1} className="ltp-long" /> : <input {...shared} type={type} {...(type === 'date' && { max: '9999-12-31' })} />;
}

/** Keeps the text of a field as `Field` describes it; `take` keeps another text in its place. */
export function useField({ value, unkept, onKeep, onLeave = () => true }: {
  value?: string | undefined;
  unkept: Unkept;
  onKeep: (text: string) => boolean;
  /** Returns whether a text is kept although Enter was not pressed; one that is not is gone. */
  onLeave?: (text: string) => boolean;
}) {
  const field = useRef<HTMLInputElement & HTMLTextAreaElement>(null);
  const take = (text: string) => {
    if (onKeep(text) && value === undefined) field.current!.value = '';
  };
  const typed = () => field.current!.value.replace(/\s+/g, ' ').trim();
  const keep = () => {
    const text = typed();
    if (text !== (value ?? '')) take(text);
  };
  const leave = () => {
    if (onLeave(typed())) keep();
    else field.current!.value = value ?? '';
  };
  useLayoutEffect(() => {
    const fields = unkept.current;
    fields.add(leave);
    return () => void fields.delete(leave);
  });
  return {
    field,
    take,
    onBlur: ({ target }: FocusEvent<HTMLElement>) => {
      // It stays the active element when the whole window loses the focus.
      if (target.ownerDocument.activeElement !== target) leave();
    },
    onKeyDown: (event: KeyboardEvent) => {
      if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
      event.preventDefault();
      keep();
    },
  };
}

/** A line that a note says twice is shown once, because an edit finds it by its text. */
const unique = (lines: readonly string[]) => [...new Set(lines)];
