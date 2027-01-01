import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { MouseEvent } from 'react';
import type { Edit, Entity, Id } from '@ltp/engine';
import { Details, useUnkept } from './details.tsx';
import { inject } from './cloud.ts';
import { draw } from './drawing.ts';
import { path } from './focus.ts';
import { Questions, ShownContext, useLeft } from './lists.tsx';
import type { Shown } from './lists.tsx';
import { dropWith, forEntities } from './menu.ts';
import { Dropping } from './panels.tsx';
import { Find } from './phone-find.tsx';
import { Focus } from './phone-focus.tsx';
import { History } from './phone-parts.tsx';
import { Write } from './phone-write.tsx';
import { namedElsewhere } from './relate.ts';
import type { Kinship } from './relate.ts';
import { Relating } from './relating.tsx';
import { linked } from './search.ts';
import { today } from './today.ts';
import { TreeCanvas } from './tree-canvas.tsx';
import type { Controls, TreeProps } from './tree-canvas.tsx';
import { EDITS, REASONS } from './words.ts';
import { editOf, onItsOwn } from './writing.ts';
import type { Writing } from './writing.ts';
import { Zones } from './zones.tsx';

type Page = 'focus' | 'whole' | 'search' | 'questions' | 'details' | 'system';

/** Shows one entity with its effects above and its causes below, the ways to choose another, and buttons to change the tree. */
export function Phone(props: TreeProps & { id: string; controls: Controls }) {
  const { store, onFollow, onOpen, listNotes, onTell, onMenu, controls } = props;
  const subscribe = useCallback((changed: () => void) => store.subscribe(changed), [store]);
  const tree = useSyncExternalStore(subscribe, () => store.tree);
  const confirmed = useSyncExternalStore(subscribe, () => store.confirmed);
  const [visited, setVisited] = useState<readonly Id[]>([]);
  const [page, setPage] = useState<Page>('focus');
  // These outlast their pages, so that the author can go through a list entity by entity.
  const [query, setQuery] = useState('');
  const placeInSearch = useRef(0);
  const [left, loadOthers] = useLeft(props);
  // What violates or satisfies a goal is shown on it, and only other trees know that.
  const isGoalTree = tree.kind === 'goal';
  useEffect(() => {
    if (isGoalTree) void loadOthers();
  }, [isGoalTree]);
  const named = useMemo(() => {
    const others = left.others?.(tree);
    return others === undefined || !isGoalTree ? undefined : namedElsewhere(tree, others);
  }, [left.others, tree, isGoalTree]);
  /** How many undone edits can be redone. */
  const [undone, setUndone] = useState(0);
  const [dropping, setDropping] = useState<Entity>();
  /** What the entity in focus is about to be related as. */
  const [relating, setRelating] = useState<Kinship>();
  const unkept = useUnkept();
  const keepDetails = () => [...unkept.current].forEach((keep) => keep());

  const run = (edit: Edit): boolean => {
    const applied = store.run(edit);
    if (applied.ok) setUndone(0);
    else onTell(REASONS[applied.refused]);
    return applied.ok;
  };
  const reverse = (word: 'undo' | 'redo') => {
    const done = store[word]();
    if (done === undefined) onTell(`There is nothing to ${word}.`);
    else if (!done.ok) onTell(`Could not ${word} ${EDITS[done.edit.name]}. ${REASONS[done.refused]}`);
    // What was changed may not be on this page.
    else onTell(`${word === 'undo' ? 'Undone' : 'Done again'}: ${EDITS[done.edit.name]}.`);
    if (done?.ok) setUndone(undone + (word === 'undo' ? 1 : -1));
  };

  // The text is also kept outside the state, because it is needed at once when the tree is closed.
  const [writing, setWriting] = useState<Writing>();
  const open = useRef<{ writing: Writing; text: string }>(undefined);
  const write = (next: Writing) => {
    const text = next.kind === 'text' ? tree.entities.find(({ id }) => id === next.of)!.text : '';
    open.current = { writing: next, text };
    setWriting(next);
  };
  const stopWriting = () => {
    open.current = undefined;
    setWriting(undefined);
  };
  /** Returns whether the text is kept; if what it was for is gone, it is offered again on its own. */
  const save = (): boolean => {
    if (open.current === undefined) return true;
    const { writing, text } = open.current;
    const edit = editOf(store.tree, writing, text, newId);
    const applied = edit && store.run(edit);
    if (applied?.ok === false) {
      const instead = onItsOwn(writing);
      open.current = { writing: instead, text };
      setWriting(instead);
      onTell(`${REASONS[applied.refused]} The text can still be kept on its own.`);
      return false;
    }
    if (edit !== undefined) setUndone(0);
    // Nothing leads to it from the entity in focus.
    if (edit?.name === 'createEntity' && writing.kind === 'entity' && writing.cause === undefined && writing.causeOf === undefined) visit(edit.args.id);
    stopWriting();
    return true;
  };
  useLayoutEffect(() => {
    controls.visit = (number) => {
      controls.finish();
      const at = linked(store.tree, number);
      if ('refused' in at) return onTell(at.refused);
      if (store.tree.entities.some(({ id }) => id === at.id)) return visit(at.id);
      // A note is never in focus, but the search shows it.
      setQuery(number);
      setPage('search');
    };
  });
  useEffect(() => {
    const { awaited } = controls;
    controls.awaited = undefined;
    if (awaited !== undefined) controls.visit(awaited);
  }, []);
  useLayoutEffect(() => {
    // The drawing of the whole tree has controls of its own.
    if (page === 'whole' && writing === undefined) return;
    controls.press = () => false;
    // On its own, a text is always kept.
    controls.finish = () => {
      keepDetails();
      if (!save()) save();
    };
  });

  const way = useMemo(() => path(tree, visited), [tree, visited]);
  const entity = way.at(-1);
  const ids = way.map(({ id }) => id);
  // Otherwise an edit could move the focus, because it can change on which entity the tree would open.
  if (entity !== undefined && entity.id !== visited.at(-1)) setVisited(ids);
  const visit = (id: Id) => {
    setPage('focus');
    if (id !== entity?.id) setVisited([...ids, id]);
  };
  const shown: Shown = { tree, known: useMemo(() => new Set(confirmed.entities.map(({ id }) => id)), [confirmed]), onVisit: visit };

  const openMenu = (event: MouseEvent) => {
    const items = forEntities(store.tree, [entity!], today()).filter(({ section, does }) => ['number', 'role', 'system', 'state', 'mark'].includes(section) && !(does && 'system' in does));
    onMenu(items.map((choice) => ({
      ...choice,
      choose: () => {
        if (choice.does === undefined) return;
        if ('edit' in choice.does) run(choice.does.edit);
        else if ('drop' in choice.does) setDropping(choice.does.drop[0]);
      },
    })), event.nativeEvent);
  };
  const openWithOthers = (page: 'questions' | 'details') => {
    setPage(page);
    void loadOthers();
  };

  const history = <History canRedo={undone > 0} onReverse={reverse} />;
  const content = () => {
    if (writing !== undefined) {
      return (
        <Write
          writing={writing}
          initial={open.current?.text ?? ''}
          onTyped={(text) => {
            if (open.current !== undefined) open.current = { ...open.current, text };
          }}
          onSave={save}
          onUse={(edit) => {
            if (run(edit)) stopWriting();
          }}
          onCancel={stopWriting}
        />
      );
    }
    if (entity === undefined) {
      return (
        <div className="ltp-page">
          <p className="ltp-none">This tree has no entities yet.</p>
          <div className="ltp-doing">
            <button type="button" onClick={() => write({ kind: 'entity' })}>New entity</button>
            <span className="ltp-ways">{history}</span>
          </div>
        </div>
      );
    }
    if (dropping !== undefined) {
      return (
        <div className="ltp-page">
          <Dropping
            tree={tree}
            entities={[dropping]}
            onDrop={(reason, effects, value) => {
              setDropping(undefined);
              run(dropWith([dropping, ...effects], reason, today(), value));
            }}
            onClose={() => setDropping(undefined)}
          />
        </div>
      );
    }
    const others = relating && left.others?.(tree);
    if (relating !== undefined && others !== undefined) {
      return (
        <div className="ltp-page">
          <Relating
            tree={tree}
            others={others}
            entity={entity}
            kinship={relating}
            onRelate={(to) => {
              if (run({ name: 'addRelation', args: { id: newId(), entity: entity.id, kind: relating, to } })) setRelating(undefined);
            }}
            onClose={() => setRelating(undefined)}
          />
        </div>
      );
    }
    const before = way.at(-2);
    return (
      <>
        <div className="ltp-bar" role="toolbar">
          {page !== 'focus' && <button type="button" aria-label={`Back to ${entity.number}`} onClick={() => {
            keepDetails();
            setPage('focus');
          }}>‹ {entity.number}</button>}
          {(page === 'questions' || page === 'details' || page === 'system') && <span className="ltp-ways">{history}</span>}
          {page === 'focus' && (
            <>
              {before && <button type="button" aria-label={`Back to ${before.number}`} onClick={() => setVisited(ids.slice(0, -1))}>‹ {before.number}</button>}
              <span className="ltp-ways">
                {isGoalTree && <button type="button" onClick={() => setPage('system')}>System</button>}
                <button type="button" onClick={() => setPage('search')}>Search</button>
                <button type="button" onClick={() => openWithOthers('questions')}>Questions</button>
                <button type="button" onClick={() => setPage('whole')}>Whole tree</button>
              </span>
            </>
          )}
        </div>
        {page === 'focus' && (
          <Focus
            key={entity.id}
            entity={entity}
            named={named?.get(entity.number)}
            history={history}
            onFollow={onFollow}
            onWrite={write}
            unkept={unkept}
            onRun={run}
            onInject={(on, assumption, text) => run(inject(draw(store.tree, new Map()), new Map(), on, assumption, text, newId))}
            onUnknown={(owner) => run({ name: 'addUnknown', args: { id: newId(), owner } })}
            onMenu={openMenu}
            onDetails={() => openWithOthers('details')}
            onAskAgain={(question) => run({ name: 'reopenQuestion', args: { entity: entity.id, question } })}
          />
        )}
        {page === 'details' && (
          <div className="ltp-page ltp-details">
            <Details
              key={entity.id}
              entity={entity}
              others={left.others}
              unkept={unkept}
              listNotes={listNotes}
              onRun={run}
              onRelate={(as) => {
                keepDetails();
                void loadOthers().then((others) => others && setRelating(as));
              }}
              onFollow={onFollow}
              onOpen={onOpen}
            />
          </div>
        )}
        {page === 'system' && <div className="ltp-page ltp-system"><Zones unkept={unkept} onRun={run} /></div>}
        {page === 'whole' && <div className="ltp-whole"><TreeCanvas {...props} isReadOnly picking={{ from: entity.id, onPick: visit }} /></div>}
        {page === 'search' && (
          <Find
            query={query}
            place={placeInSearch}
            onQuery={(next) => {
              placeInSearch.current = 0;
              setQuery(next);
            }}
          />
        )}
        {page === 'questions' && (
          <Questions
            {...left}
            onRemove={({ id }, reservation) => run({ name: 'removeReservation', args: { entity: id, reservation } })}
            onRenumber={({ id }) => run({ name: 'renumberNote', args: { note: id } })}
            onDismiss={({ id }, question) => run({ name: 'dismissQuestion', args: { entity: id, question } })}
          />
        )}
      </>
    );
  };
  return (
    <ShownContext value={shown}>
      <div className={`ltp-tree ltp-of-${tree.kind} ltp-phone`}>{content()}</div>
    </ShownContext>
  );
}

const newId = (): Id => crypto.randomUUID();
