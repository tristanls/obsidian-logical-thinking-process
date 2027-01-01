import { useEffect, useMemo, useRef, useState } from 'react';
import { isNecessity } from '@ltp/engine';
import type { Entity, Id, Impact, State, Tree, TreeKind } from '@ltp/engine';
import { affectedBy, decide } from './affected.ts';
import type { Affected, Decisions } from './affected.ts';
import type { Tool } from './keys.ts';
import { FOR_GOOD, resultsIn, termsOf } from './words.ts';

const toolsIn = (kind: TreeKind): { tool: Tool; name: string; sign: string }[] => [
  { tool: 'select', name: 'Select (V)', sign: '⬚' },
  { tool: 'pan', name: 'Move the view (H)', sign: '✥' },
  { tool: 'arrow', name: termsOf(kind).arrow, sign: '↗' },
  { tool: 'line', name: 'Line, or an area if it ends where it starts (L)', sign: '⌇' },
];

export function Tools({ kind, tool, onChoose }: { kind: TreeKind; tool: Tool; onChoose: (tool: Tool) => void }) {
  return (
    <div className="ltp-tools" role="toolbar">
      {toolsIn(kind).map(({ tool: one, name, sign }) => (
        <button key={one} type="button" title={name} aria-label={name} aria-pressed={one === tool} onClick={() => onChoose(one)}>{sign}</button>
      ))}
    </div>
  );
}

export function Search({ count, at, onQuery, onStep, onClose }: {
  count: number;
  /** Which of the results is shown, counted from 0. */
  at: number;
  onQuery: (query: string) => void;
  onStep: (by: 1 | -1) => void;
  onClose: () => void;
}) {
  const field = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  useEffect(() => field.current?.focus(), []);
  return (
    <div className="ltp-panel ltp-search">
      <input
        ref={field}
        type="search"
        aria-label="Search text and numbers"
        placeholder="Text or number"
        value={query}
        onChange={({ target }) => {
          setQuery(target.value);
          onQuery(target.value);
        }}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing) return;
          if (event.key === 'Enter') onStep(event.shiftKey ? -1 : 1);
          else if (event.key === 'Escape') onClose();
          else return;
          event.preventDefault();
          event.stopPropagation();
        }}
      />
      <span>{count === 0 ? (query.trim() === '' ? '' : 'None') : `${at + 1} of ${count}`}</span>
      <button type="button" aria-label="Close search" onClick={onClose}>✕</button>
    </div>
  );
}

const MEANINGS = [
  { value: 'not needed', name: 'No longer needed', means: 'it was not necessary after all, and nothing above it changes.' },
  { value: 'dropped', name: 'Cannot be had', means: 'what requires it is out of reach.' },
] as const;
const MEANINGS_OF_OBSTACLE = [
  { value: 'not needed', name: 'No longer in the way', means: 'nothing has to overcome it, and nothing above it changes.' },
  { value: 'dropped', name: 'Cannot be overcome', means: 'what it blocks is out of reach.' },
] as const;

const MEANINGS_OF_INJECTION = [
  { value: 'not needed', name: 'No longer needed', means: 'another way out was chosen, for instance.' },
  { value: 'dropped', name: 'Cannot be had', means: 'it cannot be carried out.' },
] as const;

const isInjection = ({ role }: Entity) => role === 'INJECTION';
const isObstacle = ({ role }: Entity) => role === 'OBSTACLE';

/** What dropping the entities would do to their effects, and what the author decided about those. */
function useAffected(tree: Tree, entities: readonly Entity[]) {
  const [decisions, setDecisions] = useState<Decisions>(new Map());
  const affected = useMemo(() => affectedBy(tree, entities.map(({ id }) => id), decisions), [tree, entities, decisions]);
  return {
    affected,
    checked: affected.filter(({ isChecked }) => isChecked).map(({ entity }) => entity),
    onDecide: (one: Affected, isChecked: boolean) => setDecisions(decide(decisions, one, isChecked)),
  };
}

function Effects({ tree, affected, onDecide }: {
  tree: Tree;
  affected: readonly Affected[];
  onDecide: (affected: Affected, isChecked: boolean) => void;
}) {
  const archived = new Set<Id>(tree.archive.map(({ id }) => id));
  const nameOf = ({ id, number, text }: Entity) => <span><b>{number}</b> {text}{archived.has(id) && ' (archived)'}</span>;
  if (affected.length === 0) return null;
  const results = resultsIn(tree.kind);
  return (
    <div className="ltp-effects">
      {(Object.keys(results) as Impact['result'][]).map((result) => {
        const all = affected.filter((one) => one.result === result);
        return all.length > 0 && (
          <fieldset key={result}>
            <legend>{results[result]}</legend>
            {all.map((one) => one.isChecked === undefined
              ? <div key={one.entity.id}>{nameOf(one.entity)}</div>
              : (
                <label key={one.entity.id}>
                  <input type="checkbox" checked={one.isChecked} onChange={({ target }) => onDecide(one, target.checked)} />
                  {nameOf(one.entity)}
                </label>
              ))}
          </fieldset>
        );
      })}
    </div>
  );
}

/**
 * Asks why entities are dropped, and which of their effects are dropped with them; the reason may be left empty.
 * Where everything required is needed, it first asks what is meant, because a condition that is not needed after all affects nothing above it.
 */
export function Dropping({ tree, entities, onDrop, onClose }: {
  tree: Tree;
  entities: readonly Entity[];
  onDrop: (reason: string, effects: Entity[], value: 'dropped' | 'not needed') => void;
  onClose: () => void;
}) {
  const field = useRef<HTMLInputElement>(null);
  const [reason, setReason] = useState('');
  const asksMeaning = isNecessity(tree.kind);
  const [value, setValue] = useState<'dropped' | 'not needed' | undefined>(asksMeaning ? undefined : 'dropped');
  const { affected, checked, onDecide } = useAffected(tree, entities);
  useEffect(() => field.current?.focus(), []);
  return (
    <form
      className="ltp-panel ltp-outcome"
      onSubmit={(event) => {
        event.preventDefault();
        if (value !== undefined) onDrop(reason, value === 'dropped' ? checked : [], value);
      }}
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return;
        event.stopPropagation();
        onClose();
      }}
    >
      <strong>{entities.length === 1 ? `Drop ${entities[0]!.number}` : `Drop ${entities.length} entities`}</strong>
      {asksMeaning && (
        <fieldset className="ltp-meanings">
          <legend>Which is meant?</legend>
          {(entities.every(isObstacle) ? MEANINGS_OF_OBSTACLE : entities.every(isInjection) ? MEANINGS_OF_INJECTION : MEANINGS).map((one) => (
            <label key={one.value}>
              <input type="radio" name="meaning" checked={value === one.value} onChange={() => setValue(one.value)} />
              <span><b>{one.name}</b>: {one.means}</span>
            </label>
          ))}
        </fieldset>
      )}
      <label>
        Reason
        <input ref={field} type="text" value={reason} onChange={({ target }) => setReason(target.value)} />
      </label>
      {value === 'dropped' && <Effects tree={tree} affected={affected} onDecide={onDecide} />}
      <span className="ltp-buttons">
        <button type="submit" disabled={value === undefined}>Drop</button>
        <button type="button" onClick={onClose}>Cancel</button>
      </span>
    </form>
  );
}

/** Asks which system entities belong to. */
export function Naming({ entities, onName, onClose }: { entities: readonly Entity[]; onName: (system: string) => void; onClose: () => void }) {
  const field = useRef<HTMLInputElement>(null);
  const [system, setSystem] = useState('');
  useEffect(() => field.current?.focus(), []);
  return (
    <form
      className="ltp-panel ltp-outcome"
      onSubmit={(event) => {
        event.preventDefault();
        if (system.trim() !== '') onName(system);
      }}
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return;
        event.stopPropagation();
        onClose();
      }}
    >
      <strong>{entities.length === 1 ? `System of ${entities[0]!.number}` : `System of ${entities.length} entities`}</strong>
      <input ref={field} type="text" aria-label="System" value={system} onChange={({ target }) => setSystem(target.value)} />
      <span className="ltp-buttons">
        <button type="submit" disabled={system.trim() === ''}>Set</button>
        <button type="button" onClick={onClose}>Cancel</button>
      </span>
    </form>
  );
}

/** Asks for a doubt about an entity, which then stands among the questions until it is removed. */
export function Reserving({ entity: { number, text }, onReserve, onClose }: { entity: Entity; onReserve: (reservation: string) => void; onClose: () => void }) {
  const field = useRef<HTMLInputElement>(null);
  const [reservation, setReservation] = useState('');
  useEffect(() => field.current?.focus(), []);
  return (
    <form
      className="ltp-panel ltp-outcome"
      onSubmit={(event) => {
        event.preventDefault();
        if (reservation.trim() !== '') onReserve(reservation);
      }}
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return;
        event.stopPropagation();
        onClose();
      }}
    >
      <strong>Reservation</strong>
      <div><b>{number}</b> {text}</div>
      <input ref={field} type="text" aria-label="Reservation" value={reservation} onChange={({ target }) => setReservation(target.value)} />
      <span className="ltp-buttons">
        <button type="submit" disabled={reservation.trim() === ''}>Add</button>
        <button type="button" onClick={onClose}>Cancel</button>
      </span>
    </form>
  );
}

/** Asks which of several trees to open. */
export function Opening({ names, onOpen, onClose }: { names: readonly string[]; onOpen: (name: string) => void; onClose: () => void }) {
  return (
    <div className="ltp-panel ltp-outcome">
      <strong>Which FRT?</strong>
      {names.map((name) => <button key={name} type="button" onClick={() => onOpen(name)}>{name}</button>)}
      <span className="ltp-buttons"><button type="button" onClick={onClose}>Cancel</button></span>
    </div>
  );
}

const OUTCOMES: { value: State['value'] | ''; name: string }[] = [
  { value: '', name: 'As it is' },
  { value: 'holds', name: 'Holds' },
  { value: 'planned', name: 'Planned' },
  { value: 'dropped', name: 'Dropped' },
];

const OUTCOMES_OF_NEED: typeof OUTCOMES = [
  { value: '', name: 'As it is' },
  { value: 'holds', name: 'Met' },
  { value: 'not needed', name: 'No longer needed' },
  { value: 'dropped', name: 'Cannot be had' },
];

const OUTCOMES_OF_OBSTACLE: typeof OUTCOMES = [
  { value: '', name: 'As it is' },
  { value: 'holds', name: 'Overcome' },
  { value: 'not needed', name: 'No longer in the way' },
  { value: 'dropped', name: 'Cannot be overcome' },
];

/** Asks what became of the entities that go to the archive, and if they were dropped, which of their effects are dropped with them. */
export function Outcome({ tree, entities, onArchive, onDelete, onClose }: {
  tree: Tree;
  entities: readonly Entity[];
  /** Without a state, each entity keeps the one it has. */
  onArchive: (state: Pick<State, 'value' | 'reason'> | undefined, dropped: Entity[]) => void;
  /** For entities that were a mistake, of which nothing is to be kept. */
  onDelete: () => void;
  onClose: () => void;
}) {
  const field = useRef<HTMLSelectElement>(null);
  const [value, setValue] = useState<State['value'] | ''>('');
  const [reason, setReason] = useState('');
  const { affected, checked, onDecide } = useAffected(tree, entities);
  const outcomes = entities.every(isObstacle) ? OUTCOMES_OF_OBSTACLE : isNecessity(tree.kind) ? OUTCOMES_OF_NEED : OUTCOMES;
  useEffect(() => field.current?.focus(), []);
  return (
    <form
      className="ltp-panel ltp-outcome"
      onSubmit={(event) => {
        event.preventDefault();
        onArchive(value === '' ? undefined : { value, ...(reason.trim() !== '' && { reason }) }, value === 'dropped' ? checked : []);
      }}
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return;
        event.stopPropagation();
        onClose();
      }}
    >
      <strong>{entities.length === 1 ? `Archive ${entities[0]!.number}` : `Archive ${entities.length} entities`}</strong>
      <label>
        Outcome
        <select ref={field} value={value} onChange={({ target }) => setValue(target.value as State['value'] | '')}>
          {outcomes.map((one) => <option key={one.value} value={one.value}>{one.name}</option>)}
        </select>
      </label>
      {value !== '' && (
        <label>
          Reason
          <input type="text" value={reason} onChange={({ target }) => setReason(target.value)} />
        </label>
      )}
      {value === 'dropped' && <Effects tree={tree} affected={affected} onDecide={onDecide} />}
      <span className="ltp-buttons">
        <button type="button" className="ltp-for-good" title={FOR_GOOD} onClick={onDelete}>Delete for good</button>
        <button type="submit">Archive</button>
        <button type="button" onClick={onClose}>Cancel</button>
      </span>
    </form>
  );
}
