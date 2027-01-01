import { BaseEdge, EdgeLabelRenderer } from '@xyflow/react';
import type { Edge, EdgeProps } from '@xyflow/react';
import { useState } from 'react';
import type { ReactNode } from 'react';
import type { Actions } from './actions.ts';
import type { Line, Point } from './drawing.ts';
import { LoopSign } from './loop.tsx';
import { Notes, notesOf } from './notes.tsx';
import type { Remark } from './notes.tsx';
import { fadedClass, toneClass } from './shapes.tsx';
import { headPath, scrawl } from './sketch.ts';
import type { Tone } from './telling.ts';
import { headsOf, pathUp, sizeOfHead, wayOf } from './way.ts';

export type LineEdge = Edge<{
  line: Line;
  /** Only in a picture of what changed: how the line is colored, and each of its strands past the mark of a group. */
  tone?: Tone | 'same' | undefined;
  past?: readonly (Tone | undefined)[];
  /** Something is selected that it is not connected to. */
  isFaded: boolean;
  /** Of a line past the mark of a group, the strands that stay when others are faded. */
  kept?: readonly number[] | undefined;
  actions: Actions;
}, 'line'>;

/** Draws a line between the points computed for it, wherever the handles of its shapes are. */
export function LineView({ data, selected }: EdgeProps<LineEdge>) {
  const { line, tone, past, isFaded, kept, actions } = data!;
  const { kind, of, start, end, assumed, back } = line;
  const { path: whole, middle: { x, y } } = wayOf(line);
  if (kind === 'joint') {
    return (
      <>
        <circle className={`ltp-joint ${selected ? 'ltp-selected' : ''} ${toneClass(tone)} ${fadedClass(isFaded)}`} cx={start.x} cy={start.y} r={5} />
        <EdgeLabelRenderer>
          <LineNotes notes={notesOf(of)} isFaded={isFaded} transform={`translate(${start.x + 14}px, ${start.y}px)`} actions={actions} />
        </EdgeLabelRenderer>
      </>
    );
  }
  if (line.strands !== undefined) return <Strands line={line} tones={past} isFaded={isFaded} kept={kept} selected={selected === true} actions={actions} />;
  // The mark of a group, a `?` and the sign of a loop show their notes themselves.
  const notes = back !== undefined || ('kind' in of && (of.kind !== 'entity' || line.from === line.id)) ? [] : notesOf(of);
  // A conflict has no ends to move, and a `?` stays with its arrow.
  const grips = !selected || kind === 'conflict' || kind === 'breaks' ? [] : [
    ...('kind' in of && of.kind === 'entity' ? [{ end: 'cause' as const, at: start, fixed: end }] : []),
    { end: 'effect' as const, at: end, fixed: start },
  ];
  const classes = `ltp-line ltp-${kind} ${back === undefined ? '' : 'ltp-back'} ${selected ? 'ltp-selected' : ''} ${assumed !== undefined && assumed.broken > 0 ? 'ltp-broken' : ''} ${toneClass(tone)} ${fadedClass(isFaded)}`;
  const heads = headsOf(line, whole);
  return (
    <>
      <BaseEdge className={classes} path={scrawl(whole, line.id, kind === 'conflict' || kind === 'breaks')} />
      {heads !== '' && <path className={`react-flow__edge-path ${classes} ltp-head`} d={heads} />}
      {grips.map(({ end, at, fixed }) => (
        <Grip key={end} cause={of.id} end={end} at={at} fixed={fixed} actions={actions} />
      ))}
      {back !== undefined && line.loop !== undefined && 'kind' in of && of.kind === 'entity' && (
        <EdgeLabelRenderer><LoopSign cause={of} loop={line.loop} at={back.sign} selected={selected === true} isFaded={isFaded} actions={actions} /></EdgeLabelRenderer>
      )}
      {(notes.length > 0 || assumed !== undefined) && (
        <EdgeLabelRenderer>
          <LineNotes notes={notes} isFaded={isFaded} transform={`translate(-50%, -50%) translate(${x}px, ${y}px)`} actions={actions}>
            {assumed !== undefined && <Assumed {...assumed} onOpen={() => actions.assume(line.id)} />}
          </LineNotes>
        </EdgeLabelRenderer>
      )}
    </>
  );
}

/** The notes on a line, beside the number of its assumptions if it has one. */
function LineNotes({ notes, isFaded, transform, actions, children }: { notes: readonly Remark[]; isFaded: boolean; transform: string; actions: Actions; children?: ReactNode }) {
  const [isOpen, setOpen] = useState(false);
  return (
    <div className={`ltp-line-notes ${children === undefined || children === false ? '' : 'ltp-with-number'} ${isOpen ? 'ltp-raised' : ''} ${fadedClass(isFaded)}`} style={{ transform }}>
      {children}
      <Notes notes={notes} actions={actions} onOpened={setOpen} />
    </div>
  );
}

/** The arrows that pass the mark of a group, from there to the effect or the mark of the group around it; they are selected and moved as one. */
function Strands({ line: { kind, id, of, strands }, tones, isFaded, kept, selected, actions }: { line: Line; tones: readonly (Tone | undefined)[] | undefined; isFaded: boolean; kept: readonly number[] | undefined; selected: boolean; actions: Actions }) {
  return strands!.map(({ start, end, isBack = false }, i) => {
    const path = pathUp({ start, end });
    const classes = `ltp-line ltp-${kind} ${isBack ? 'ltp-back' : ''} ${selected ? 'ltp-selected' : ''} ${toneClass(tones && (tones[i] ?? 'same'))} ${fadedClass(isFaded || kept?.includes(i) === false)}`;
    return (
      <g key={i}>
        <BaseEdge className={classes} path={scrawl(path, `${id} ${i}`)} />
        {kind === 'arrow' && <path className={`react-flow__edge-path ${classes} ltp-head`} d={headPath(path, sizeOfHead(isBack))} />}
        {selected && <Grip cause={of.id} end="effect" at={end} fixed={start} actions={actions} />}
      </g>
    );
  });
}

/** Moves an end of an arrow. */
function Grip({ cause, end, at, fixed, actions }: { cause: string; end: 'cause' | 'effect'; at: Point; fixed: Point; actions: Actions }) {
  return <circle className="ltp-grip nopan" cx={at.x} cy={at.y} r={7} onPointerDown={(event) => actions.hold(event, { kind: 'end', cause, end, fixed })} />;
}

/** How many assumptions stand behind a line; a click shows them. */
function Assumed({ count, broken, onOpen }: { count: number; broken: number; onOpen: () => void }) {
  const said = `${count === 0 ? 'No assumptions yet' : count === 1 ? '1 assumption' : `${count} assumptions`}${broken > 0 ? `, ${broken} broken` : ''}`;
  return (
    <button type="button" className={`ltp-assumed nopan ${count === 0 ? 'ltp-none-yet' : ''} ${broken > 0 ? 'ltp-broken' : ''}`} title={said} aria-label={said} onClick={onOpen}>{count}</button>
  );
}
