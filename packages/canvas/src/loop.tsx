import type { Edit, Entity, Id, Loop } from '@ltp/engine';
import type { Actions } from './actions.ts';
import { saying } from './assumptions.tsx';
import { Field, Part } from './details.tsx';
import type { Unkept } from './details.tsx';
import type { Round } from './round.ts';

const SIGNS: Record<Loop['kind'], string> = { positive: '↻ +', negative: '↻ −' };
export const LOOP_NAMES: Record<Loop['kind'], string> = { positive: 'Positive loop', negative: 'Negative loop' };

/** Where the upper end of an arrow that closes a loop leads. */
export interface Back {
  cause: Id;
  loop: Loop['kind'];
  /** The box at the other end, and the number in it. */
  to: string;
  number: string;
}

/** At the top of a box, one for each entity beneath it to which a loop leads back. */
export function Backs({ backs, actions }: { backs: readonly Back[]; actions: Actions }) {
  if (backs.length === 0) return null;
  return (
    <span className="ltp-backs nopan nodrag" onDoubleClick={(event) => event.stopPropagation()}>
      {backs.map(({ cause, loop, to, number }) => (
        <button key={cause} type="button" className={`ltp-${loop}`} title={`${LOOP_NAMES[loop]}: leads back to ${number}`} onClick={() => actions.visit(to)}>{SIGNS[loop]} to {number}</button>
      ))}
    </span>
  );
}

/** What the sign beneath the effect says above its text: the kind of loop, which opens the reading, and the cause, which leads there. */
export function From({ cause, loop, from, number, actions }: { cause: Id; loop: Loop['kind']; from: string; number: string; actions: Actions }) {
  return (
    <div className="ltp-from nopan nodrag">
      <button type="button" title={`${LOOP_NAMES[loop]}: read it aloud`} aria-label={`${LOOP_NAMES[loop]}: read it aloud`} onClick={() => actions.read(cause)}>{SIGNS[loop]}</button>
      <button type="button" className="ltp-link" title={`Go to ${number}`} onClick={() => actions.visit(from)}>from {number}</button>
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
