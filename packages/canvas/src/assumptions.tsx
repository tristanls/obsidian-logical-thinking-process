import { isBroken, stateOf } from '@ltp/engine';
import type { Assumption, Edit, Entity, Id } from '@ltp/engine';
import { brokenBy } from './cloud.ts';
import type { Link } from './cloud.ts';
import { Field, Part, Row } from './details.tsx';
import type { Unkept } from './details.tsx';
import { useShown } from './lists.tsx';

/** What an entity says, or its number as long as it says nothing. */
export const saying = ({ number, text }: Entity) => (text === '' ? number : text.replace(/[.\s]+$/, ''));

/** What is assumed behind an arrow or a conflict, read aloud as Dettmer does, and the injections that break it. */
export function Assumptions({ link: { kind, on, entity, other }, unkept, onRun, onInject }: {
  link: Link;
  unkept: Unkept;
  /** Returns whether the edit was accepted; without it, the assumptions can only be read. */
  onRun?: ((edit: Edit) => boolean) | undefined;
  /** Writes a new injection that breaks an assumption, and places it. */
  onInject: (on: Id, assumption: Id, text: string) => boolean;
}) {
  const { tree } = useShown();
  const { assumptions = [] } = on;
  return (
    <>
      <p className="ltp-aloud">
        {kind === 'requires'
          ? <>In order to have <b>{saying(entity)}</b>, we must have <b>{saying(other)}</b>, because…</>
          : <>We cannot have both <b>{saying(entity)}</b> and <b>{saying(other)}</b>, because…</>}
      </p>
      {assumptions.length === 0 && onRun === undefined && <p className="ltp-hint">Nothing is written down yet.</p>}
      {assumptions.map((assumption) => (
        <div key={assumption.id} className={`ltp-assumption ${isBroken(tree, assumption) ? 'ltp-broken' : ''}`}>
          {onRun === undefined ? <span>{assumption.text}</span> : (
            <Field
              // The field follows the text, as when a change of it is undone.
              key={assumption.text}
              unkept={unkept}
              label="Assumption"
              value={assumption.text}
              isLong
              onKeep={(text) => onRun(text === '' ? { name: 'removeAssumption', args: { assumption: assumption.id } } : { name: 'setAssumptionText', args: { assumption: assumption.id, text } })}
            />
          )}
          <Injections assumption={assumption} unkept={unkept} onRun={onRun} onInject={(text) => onInject(on.id, assumption.id, text)} />
        </div>
      ))}
      {onRun !== undefined && (
        <div className="ltp-adding">
          <Field unkept={unkept} label="New assumption" placeholder="Add an assumption" isLong onKeep={(text) => text !== '' && onRun({ name: 'addAssumption', args: { id: crypto.randomUUID(), on: on.id, text } })} />
        </div>
      )}
    </>
  );
}

/** What breaks one assumption, and the ways to say that something else does. */
function Injections({ assumption, unkept, onRun, onInject }: { assumption: Assumption; unkept: Unkept; onRun?: ((edit: Edit) => boolean) | undefined; onInject: (text: string) => boolean }) {
  const { tree, onVisit } = useShown();
  const byId = new Map([...tree.entities, ...tree.archive].map((entity) => [entity.id, entity]));
  const archived = new Set(tree.archive.map(({ id }) => id));
  const breaking = assumption.brokenBy.map(({ to }) => to);
  const left = tree.entities.filter(({ id, role }) => role === 'INJECTION' && !breaking.includes(id));
  return (
    <>
      {assumption.brokenBy.map(({ id, to }) => {
        const injection = byId.get(to)!;
        const isIdle = ['dropped', 'not needed'].includes(stateOf(tree, injection) ?? '');
        const text = <span className={isIdle ? 'ltp-idle' : undefined}>{injection.number} {injection.text}</span>;
        return (
          <Row key={id} {...(onRun && { action: 'Remove', label: `${injection.number} does not break it`, onAct: () => onRun({ name: 'removeRelation', args: { relation: id } }) })}>
            broken by {archived.has(to) ? <>{text} (archived)</> : <button type="button" className="ltp-link" onClick={() => onVisit(to)}>{text}</button>}
          </Row>
        );
      })}
      {onRun !== undefined && left.length > 0 && (
        <select aria-label="Broken by an injection that is there already" value="" onChange={({ target }) => onRun({ name: 'breakAssumption', args: { id: crypto.randomUUID(), assumption: assumption.id, injection: target.value } })}>
          <option value="">Broken by…</option>
          {left.map(({ id, number, text }) => <option key={id} value={id}>{number} {text}</option>)}
        </select>
      )}
      {onRun !== undefined && <Field unkept={unkept} label="New injection that breaks it" placeholder="New injection that breaks it" onKeep={(text) => text !== '' && onInject(text)} />}
    </>
  );
}

/** What an injection breaks, with the arrow or conflict behind which it is assumed. */
export function Breaks({ injection, onRun }: { injection: Id; onRun: (edit: Edit) => boolean }) {
  const { tree } = useShown();
  const broken = brokenBy(tree, injection);
  return (
    <Part title="Breaks">
      {broken.length === 0 && <p className="ltp-hint">Nothing yet. Choose it where the assumption is written, at an arrow or a conflict.</p>}
      {broken.map(({ relation, assumption, link: { kind, entity, other } }) => (
        <Row key={relation} action="Remove" label={`Does not break: ${assumption.text}`} onAct={() => onRun({ name: 'removeRelation', args: { relation } })}>
          {assumption.text} <small>({entity.number} {kind} {other.number})</small>
        </Row>
      ))}
    </Part>
  );
}
