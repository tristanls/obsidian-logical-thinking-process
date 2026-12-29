import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { Cause, Edit, Entity, Id, Tree } from '@ltp/engine';
import { Neighbor, useShown } from './lists.tsx';
import { findCause } from './parts.ts';
import { Section } from './phone-parts.tsx';
import { termsOf } from './words.ts';
import { existing } from './writing.ts';
import type { Writing } from './writing.ts';

/** A page for one text, because the keyboard covers half of the screen. */
export function Write({ writing, initial, onTyped, onSave, onUse, onCancel }: {
  writing: Writing;
  initial: string;
  onTyped: (text: string) => void;
  onSave: () => void;
  /** Connects an entity that is in the tree already, in place of a new one. */
  onUse: (edit: Edit) => void;
  onCancel: () => void;
}) {
  const { tree } = useShown();
  const field = useRef<HTMLTextAreaElement>(null);
  const [text, setText] = useState(initial);
  // Within the tap that opened the page, or a phone would not bring up its keyboard.
  useLayoutEffect(() => {
    const { length } = field.current!.value;
    field.current!.focus();
    field.current!.setSelectionRange(length, length);
  }, []);
  const { title, near } = useMemo(() => about(tree, writing), [tree, writing]);
  const found = useMemo(() => existing(tree, writing, text, () => crypto.randomUUID()), [tree, writing, text]);
  const isLine = writing.kind !== 'note';
  return (
    <>
      <div className="ltp-bar" role="toolbar">
        <button type="button" onClick={onCancel}>Cancel</button>
        <span className="ltp-ways"><button type="button" className="mod-cta" disabled={text.trim() === ''} onClick={onSave}>Save</button></span>
      </div>
      <div className="ltp-page">
        <Section title={title}>
          {near !== undefined && writing.kind !== 'text' && <div className="ltp-near">{near.text}</div>}
          <textarea
            ref={field}
            rows={4}
            aria-label={title}
            value={text}
            {...(isLine && { enterKeyHint: 'done' })}
            onChange={({ target }) => {
              setText(target.value);
              onTyped(target.value);
            }}
            onKeyDown={(event) => {
              // The text of an entity is a single line, so a new line would mean nothing.
              if (!isLine || event.key !== 'Enter' || event.nativeEvent.isComposing) return;
              event.preventDefault();
              if (text.trim() !== '') onSave();
            }}
          />
        </Section>
        {found.length > 0 && (
          <Section title="Or use one that is in the tree already">
            {found.map(({ entity, edit }) => <Neighbor key={entity.id} entity={entity} onTap={() => onUse(edit)} />)}
          </Section>
        )}
      </div>
    </>
  );
}

/** What is being written, and the entity that it concerns. */
function about(tree: Tree, writing: Writing): { title: string; near?: Entity } {
  const find = (id: Id | undefined) => tree.entities.find((entity) => entity.id === id);
  const named = (words: string, near: Entity | undefined) => (near === undefined ? { title: words } : { title: `${words} ${near.number}`, near });
  switch (writing.kind) {
    case 'text':
      return named('Wording of', find(writing.of));
    case 'note':
      return writing.on === undefined ? { title: 'New note' } : named('New note on', find(writing.on));
    case 'entity': {
      if (writing.cause !== undefined) return named(termsOf(tree.kind, find(writing.cause)?.role).newAbove, find(writing.cause));
      if (writing.causeOf === undefined) return { title: 'New entity' };
      const effect = find(writing.causeOf);
      if (effect !== undefined) return named(termsOf(tree.kind, effect.role).newBeneath, effect);
      const group = findCause(tree, writing.causeOf);
      return group === undefined ? { title: 'New cause' } : named(`New cause in the ${signOf(group.cause)} of`, group.list.effect);
    }
  }
}

const signOf = ({ kind }: Cause) => (kind === 'all of' ? 'AND' : 'MAG');
