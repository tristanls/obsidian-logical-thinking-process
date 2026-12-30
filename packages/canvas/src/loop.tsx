import type { Citation, Edit, Entity, Id, Loop } from '@ltp/engine';
import type { Actions } from './actions.ts';
import { saying } from './assumptions.tsx';
import { Field, Part } from './details.tsx';
import type { Unkept } from './details.tsx';
import { SIGN } from './drawing.ts';
import type { Point } from './drawing.ts';
import { Notes, notesOf } from './notes.tsx';
import type { Round } from './round.ts';

const SIGNS: Record<Loop['kind'], string> = { positive: '↻ +', negative: '↻ −' };
export const LOOP_NAMES: Record<Loop['kind'], string> = { positive: 'Positive loop', negative: 'Negative loop' };

/** Stands on the arrow that leads back in a loop: a click reads the loop aloud, and the wording of the author stands beneath the kind of loop. */
export function LoopSign({ cause: { id, notes, unread }, loop, at, selected, actions }: { cause: Citation; loop: Loop['kind']; at: Point; selected: boolean; actions: Actions }) {
  const [wording, ...others] = notes;
  const says = `${LOOP_NAMES[loop]}: read it aloud`;
  return (
    <div className={`ltp-loop-sign ${selected ? 'ltp-selected' : ''} nopan nodrag`} style={{ transform: `translate(-50%, -50%) translate(${at.x}px, ${at.y}px)`, ...(wording && { width: SIGN.worded }) }}>
      <button type="button" title={says} aria-label={says} onClick={() => actions.read(id)}>{SIGNS[loop]}</button>
      {wording !== undefined && (
        <div className="ltp-says" style={{ WebkitLineClamp: SIGN.lines, lineHeight: `${SIGN.line}px` }} title={wording.text} onDoubleClick={({ currentTarget }) => actions.editNote(wording.id, wording.text, currentTarget)}>{wording.text}</div>
      )}
      <Notes notes={notesOf({ notes: others, unread })} actions={actions} />
    </div>
  );
}

/** A loop read aloud, one step after another; how the last one is put is up to the author. */
export function Reading({ closing, round: { steps, wording }, unkept, onRun }: {
  /** The arrow that closes the loop. */
  closing: Id;
  round: Round;
  unkept: Unkept;
  /** Returns whether the edit was accepted; without it, the loop can only be read. */
  onRun?: ((edit: Edit) => boolean) | undefined;
}) {
  // A field has one line of text; a note that has more must not change by being looked at.
  const said = wording?.text.replace(/\s+/g, ' ').trim();
  const keep = (text: string) => onRun!(
    wording === undefined ? { name: 'addNote', args: { id: crypto.randomUUID(), on: closing, text } }
      : text === '' ? { name: 'removeNote', args: { note: wording.id } }
        : { name: 'setNoteText', args: { note: wording.id, text } },
  );
  return (
    <>
      <Part title="Read aloud">
        {steps.slice(0, wording === undefined ? undefined : -1).map(({ causes, effect }) => (
          <p key={effect.id} className="ltp-aloud">If {causes.map((cause, i) => <Said key={cause.id} entity={cause} isFirst={i === 0} />)}, then <b>{saying(effect)}</b>.</p>
        ))}
        {wording !== undefined && <p className="ltp-aloud"><b>{wording.text}</b></p>}
      </Part>
      {onRun !== undefined && (
        <Part title="Last step in other words">
          <div className="ltp-adding">
            <Field key={said} unkept={unkept} label="Last step in other words" placeholder="How the loop closes, as it should be read" value={said ?? ''} isLong onKeep={keep} />
          </div>
        </Part>
      )}
    </>
  );
}

const Said = ({ entity, isFirst }: { entity: Entity; isFirst: boolean }) => <>{!isFirst && ' and '}<b>{saying(entity)}</b></>;
