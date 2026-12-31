import type { PointerEvent } from 'react';
import type { Id } from '@ltp/engine';
import type { Held } from './arrow.tsx';

/** What the shapes and lines ask of the canvas; it stays the same object, so that they are not drawn again for it. */
export interface Actions {
  /** Follows a link to an entity in another tree. */
  follow: (file: string, number: string) => void;
  /** Starts to draw an arrow, or to move the end of one. */
  hold: (event: PointerEvent, held: Held) => void;
  /** Starts to move the name of an area within it. */
  holdName: (event: PointerEvent, area: Id) => void;
  /** Shows what is assumed behind an arrow or a conflict, by the ID of its line. */
  assume: (line: string) => void;
  /** Reads a loop aloud, by the arrow that closes it. */
  read: (cause: Id) => void;
  /** Reports whether the notes on a shape are open, which must then lie above its neighbors. */
  opened: (shape: string, isOpen: boolean) => void;
  /** Reports what is in the open text box. */
  typed: (text: string) => void;
  /** Closes the open text box and keeps what is in it. */
  finish: () => void;
  /** Opens a text box for a note attached to a part, where its text now stands. */
  editNote: (note: string, text: string, element: Element) => void;
}
