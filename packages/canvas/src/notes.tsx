import { useLayoutEffect, useState } from 'react';
import type { Note, Unread } from '@ltp/engine';
import type { Actions } from './actions.ts';

/** A note, or lines that the engine does not understand, which have no ID and cannot be edited here. */
export interface Remark {
  id?: string;
  text: string;
}

/** The notes on a part of the tree, and the lines beneath it that the engine does not understand. */
export function notesOf({ notes, unread }: { notes: Note[]; unread: Unread[] }): Remark[] {
  return [...notes, ...unread.map(({ lines }) => ({ text: lines.join('\n').trim() }))];
}

/** A small marker that opens the notes; a double click on one of them edits it. */
export function Notes({ notes, actions, onOpened }: {
  notes: readonly Remark[];
  actions: Actions;
  /** Hears whether the notes are open, also when they close because the last one is gone. */
  onOpened?: (isOpen: boolean) => void;
}) {
  const [isOpen, setOpen] = useState(false);
  const isShown = isOpen && notes.length > 0;
  useLayoutEffect(() => {
    if (!isShown) return undefined;
    onOpened?.(true);
    return () => onOpened?.(false);
  }, [isShown]);
  if (notes.length === 0) return null;
  return (
    <span className="ltp-notes nopan nodrag" onDoubleClick={(event) => event.stopPropagation()}>
      <button type="button" aria-expanded={isOpen} aria-label="Notes" onClick={() => setOpen(!isOpen)}>✎</button>
      {isOpen && (
        <span className="ltp-notes-open nowheel">
          {notes.map(({ id, text }, i) => (
            <span key={i} onDoubleClick={({ currentTarget }) => id !== undefined && actions.editNote(id, text, currentTarget)}>{text}</span>
          ))}
        </span>
      )}
    </span>
  );
}
