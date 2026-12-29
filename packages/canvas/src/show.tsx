import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Phone } from './phone.tsx';
import { TreeCanvas } from './tree-canvas.tsx';
import type { Controls, TreeProps } from './tree-canvas.tsx';
import { EDITS, REASONS } from './words.ts';

export type { Others } from './lists.tsx';
export type { MenuItem } from './tree-canvas.tsx';
export type { TreeProps };

/** A tree on the screen, which follows its store. */
export interface Shown {
  /** Passes on a key that was pressed while the tree is in use; returns whether it meant something here. */
  press(event: KeyboardEvent): boolean;
  /** Closes an open text box and keeps what is in it. */
  finish(): void;
  /** Selects the entity or note with the given number and brings it into view, or tells why it cannot. */
  visit(number: string): void;
  /** Takes the tree off the screen, after `finish`. */
  close(): void;
}

/** React Flow refers to its descriptions by an ID in the whole page, so trees shown side by side must not share theirs. */
let shown = 0;

/** Shows a tree in an element, which must have a size of its own; on a phone, one entity at a time. */
export function showTree(element: HTMLElement, { isPhone = false, ...props }: TreeProps & { isPhone?: boolean }): Shown {
  const { store, onTell } = props;
  const root = createRoot(element);
  const stop = store.subscribe((lost) => {
    if (lost.length === 0) return;
    const lines = lost.map(({ edit, refused }) => `Lost: ${EDITS[edit.name]}. ${REASONS[refused]}`);
    onTell(`The note was changed elsewhere, and not everything done here fits it.\n${lines.join('\n')}`);
  });
  const controls: Controls = { press: () => false, finish: () => {}, visit: (number) => { controls.awaited = number; } };
  const all = { id: `ltp-${++shown}`, controls, ...props };
  root.render(<StrictMode>{isPhone ? <Phone {...all} /> : <TreeCanvas {...all} />}</StrictMode>);
  return {
    press: (event) => controls.press(event),
    finish: () => controls.finish(),
    visit: (number) => controls.visit(number),
    close: () => {
      controls.finish();
      root.unmount();
      stop();
    },
  };
}
