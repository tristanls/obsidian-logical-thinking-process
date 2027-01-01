import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { useField } from './details.tsx';
import type { Unkept } from './details.tsx';
import { linkOf } from './link.ts';
import { suggested } from './suggest.ts';
import type { Linkable } from './suggest.ts';

/** Asks for a link, and shows the notes that the typed name may mean. */
export function LinkField({ unkept, listNotes, onKeep }: {
  unkept: Unkept;
  listNotes: (() => readonly Linkable[]) | undefined;
  /** Returns whether the link was accepted. */
  onKeep: (link: string) => boolean;
}) {
  const id = useId();
  const list = useRef<HTMLUListElement>(null);
  const [notes, setNotes] = useState<readonly Linkable[]>([]);
  /** What the suggestions are for; empty while none are wanted. */
  const [typed, setTyped] = useState('');
  const [marked, setMarked] = useState(0);
  const ask = (text: string) => {
    setTyped(text);
    setMarked(0);
  };
  const { field, take, onBlur, onKeyDown } = useField({
    unkept,
    onKeep: (text) => {
      const isKept = onKeep(linkOf(text));
      if (isKept) ask('');
      return isKept;
    },
    // A name that no note has is most likely unfinished or mistyped, so only Enter or a click makes a link of it.
    onLeave: (text) => {
      const isMeant = listNotes === undefined || !suggested(listNotes(), text).some(({ isNew }) => isNew);
      if (!isMeant) ask('');
      return isMeant;
    },
  });
  const found = useMemo(() => (listNotes === undefined ? [] : suggested(notes, typed)), [listNotes, notes, typed]);
  const isOpen = found.length > 0;
  useEffect(() => {
    list.current?.scrollIntoView({ block: 'nearest' });
    list.current?.children[marked]?.scrollIntoView({ block: 'nearest' });
  }, [found, marked]);

  const press = (event: KeyboardEvent) => {
    if (!isOpen || event.nativeEvent.isComposing) return onKeyDown(event);
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') setMarked((marked + (event.key === 'ArrowDown' ? 1 : found.length - 1)) % found.length);
    else if (event.key === 'Enter') take(found[marked]!.link);
    else if (event.key === 'Escape') ask('');
    else return;
    event.preventDefault();
    // Escape would close the panel too.
    event.stopPropagation();
  };
  return (
    <>
      <input
        ref={field}
        type="text"
        role="combobox"
        aria-label="New link"
        aria-expanded={isOpen}
        aria-controls={id}
        aria-autocomplete="list"
        aria-activedescendant={isOpen ? `${id}-${marked}` : undefined}
        placeholder="Name of a note, or a web address"
        autoComplete="off"
        enterKeyHint="done"
        onFocus={({ target }) => {
          setNotes(listNotes?.() ?? []);
          ask(target.value);
        }}
        onChange={({ target }) => ask(target.value)}
        onBlur={(event) => {
          onBlur(event);
          ask('');
        }}
        onKeyDown={press}
      />
      {isOpen && (
        // Without this, a press would take the focus from the field, which would end the typing before the click counts.
        <ul ref={list} id={id} role="listbox" aria-label="Notes" className="ltp-suggested" onMouseDown={(event) => event.preventDefault()}>
          {found.map(({ name, folder, link, isNew }, index) => (
            <li key={isNew ? 'new' : `${folder}/${name}`} id={`${id}-${index}`} role="option" aria-selected={index === marked} onMouseMove={() => setMarked(index)} onClick={() => take(link)}>
              {name}
              {(isNew || folder !== '') && <small>{isNew ? 'No note has this name yet' : folder}</small>}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
