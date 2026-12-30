import { useEffect, useRef, useState } from 'react';
import type { Area, Id, Role } from '@ltp/engine';
import type { Actions } from './actions.ts';
import type { Point } from './drawing.ts';

/** An open text box; `at` is where it stands, or where its text goes if what it belongs to disappears. */
export type Typing = { text: string; at: Point } & (
  /** `shape` is the appearance in which the box is open. */
  | { kind: 'entity' | 'note' | 'area'; of: Id; shape: string }
  /** A line that was just closed is drawn as an area already, although the tree does not have it yet. */
  | { kind: 'new area'; shape: string; area: Area }
  | { kind: 'attached note'; of: Id }
  | { kind: 'new entity'; role?: Role; cause?: Id; causeOf?: Id }
  | { kind: 'new note'; on?: Id; about: Id[] }
);

/** A text box that grows with its text; a click elsewhere finishes it, and so do the keys that the canvas is told of. */
export function Editor({ text, label, actions }: { text: string; label: string; actions: Actions }) {
  const [typed, setTyped] = useState(text);
  const field = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    field.current?.focus({ preventScroll: true });
    field.current?.select();
  }, []);
  return (
    // The copy of the text gives the box its size.
    <div className="ltp-editor nodrag nopan nowheel" data-text={`${typed} `}>
      <textarea
        ref={field}
        rows={1}
        aria-label={label}
        value={typed}
        onChange={({ target }) => {
          setTyped(target.value);
          actions.typed(target.value);
        }}
        onBlur={({ target }) => {
          // It stays the active element when the whole window loses the focus.
          if (target.ownerDocument.activeElement !== target) actions.finish();
        }}
      />
    </div>
  );
}
