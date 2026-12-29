import type { ReactNode } from 'react';
import type { Remark } from './notes.tsx';

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2>{title}</h2>
      {children}
    </section>
  );
}

export function Remarks({ remarks }: { remarks: readonly Remark[] }) {
  if (remarks.length === 0) return null;
  return (
    <details className="ltp-remarks">
      <summary>{remarks.length === 1 ? 'Note' : `${remarks.length} notes`}</summary>
      {remarks.map(({ text }, i) => <p key={i}>{text}</p>)}
    </details>
  );
}

/** Undo, and redo after an undo. */
export function History({ canRedo, onReverse }: { canRedo: boolean; onReverse: (word: 'undo' | 'redo') => void }) {
  return (
    <>
      <button type="button" onClick={() => onReverse('undo')}>Undo</button>
      {canRedo && <button type="button" onClick={() => onReverse('redo')}>Redo</button>}
    </>
  );
}
