import { Controls as ViewControls, getViewportForBounds, Panel, ReactFlow, ViewportPortal } from '@xyflow/react';
import type { Node, OnEdgesChange, OnNodeDrag, OnNodesChange, ReactFlowInstance, Viewport } from '@xyflow/react';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { CSSProperties, MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent } from 'react';
import { equal, schwerpunkte, stateOf, USUAL_LOOK } from '@ltp/engine';
import type { Area, Color, Curve, Edit, Entity, Fill, Id, Look, Role, Store, TreeKind } from '@ltp/engine';
import type { Actions } from './actions.ts';
import { Bends, Drawn } from './bending.tsx';
import type { Stroke } from './bending.tsx';
import { Assumptions } from './assumptions.tsx';
import { clearOfNotes, connected, isBox, neighbor } from './around.ts';
import { partUnder, Preview } from './arrow.tsx';
import type { Arrow, Held } from './arrow.tsx';
import { inject, linkWith } from './cloud.ts';
import { colorOfNew, customIn } from './colors.ts';
import type { Purpose } from './colors.ts';
import { boundsOf, canHoldName, trace } from './curve.ts';
import type { Rectangle } from './curve.ts';
import { BOX_WIDTH, draw, extent, HEIGHT, heightOf, middleOfLine, widthOf } from './drawing.ts';
import type { Drawing, Placed, Point, Shape } from './drawing.ts';
import { Details, useUnkept } from './details.tsx';
import { drift } from './drift.ts';
import { Frame } from './frame.tsx';
import { Editor } from './editor.tsx';
import type { Typing } from './editor.tsx';
import { connect, joinWithAnd, joinWithMag, landing, move, noteOn, putObstacle, reconnect, refusesNew, removal, separate } from './gestures.ts';
import type { Planned } from './gestures.ts';
import { askedWhileTyping, commandOf } from './keys.ts';
import type { Command, Direction, Tool } from './keys.ts';
import type { Target } from './link.ts';
import { LineView } from './line.tsx';
import type { LineEdge } from './line.tsx';
import { Reading } from './loop.tsx';
import { Questions, ShownContext, useLeft } from './lists.tsx';
import type { Others, Shown } from './lists.tsx';
import { dropWith, forCanvas, forCurves, forEntities, forGroup, forNotes } from './menu.ts';
import type { Choice } from './menu.ts';
import { Dropping, Naming, Opening, Outcome, Reserving, Search, Tools } from './panels.tsx';
import { findCause, isCurve, partsOf } from './parts.ts';
import type { Part } from './parts.ts';
import { copy, paste } from './paste.ts';
import type { Clip, Home } from './paste.ts';
import { tonesPast, wordsBetween } from './picture.ts';
import type { Marks } from './picture.ts';
import { frtsFor, namedElsewhere } from './relate.ts';
import type { Kinship } from './relate.ts';
import { Relating } from './relating.tsx';
import { restore } from './restore.ts';
import { Archive } from './restoring.tsx';
import { linked, search } from './search.ts';
import { edgeOf } from './seat.ts';
import { boxPath, radiusOf } from './sketch.ts';
import { roundOf } from './round.ts';
import { CurveView, EntityView, MarkView, NoteView, OutlineView, StubView } from './shapes.tsx';
import type { ShapeNode } from './shapes.tsx';
import { stretch } from './stretch.ts';
import { Styling } from './styling.tsx';
import type { Linkable } from './suggest.ts';
import { tidy } from './tidy.ts';
import { today } from './today.ts';
import { vicinity } from './vicinity.ts';
import { EDITS, LOOP_NAMES, REASONS } from './words.ts';
import { Zones } from './zones.tsx';
import { roleOfNew } from './writing.ts';

/** A choice in the menu that a right click opens. */
export interface MenuItem extends Pick<Choice, 'title' | 'section' | 'isChecked'> {
  choose: () => void;
}

export interface TreeProps {
  store: Store;
  /** Follows a link to an entity in another tree. */
  onFollow: (file: string, number: string) => void;
  /** Opens the drawing of another tree, by what a link in this one calls its file. */
  onOpenTree?: ((file: string) => void) | undefined;
  /** Opens what a link in the tree leads to. */
  onOpen: (target: Target) => void;
  /** The notes that a link can lead to, which are suggested while one is typed. */
  listNotes?: (() => readonly Linkable[]) | undefined;
  /** Tells the author what has no place in the drawing, such as an edit that was lost. */
  onTell: (text: string) => void;
  /** Shows a menu where the author clicked; items of one section belong together. */
  onMenu: (items: MenuItem[], event: MouseEvent) => void;
  /** The note of the tree among others; without it, nothing can be taken from one tree to another. */
  home?: Home | undefined;
  /** Reads the other trees anew, for the questions that depend on them. */
  loadOthers?: (() => Promise<Others>) | undefined;
  /** Shows the tree without a way to change it. */
  isReadOnly?: boolean;
  /** Whether shortcuts use Cmd instead of Ctrl, as on every device by Apple. */
  isMac: boolean;
  /** Shows the whole tree as a picture that nothing in it responds to, as high as its width asks for unless the page says otherwise. */
  isStill?: boolean;
  /** What is said of the parts of a tree that was composed to show what changed; all others are faded, except for what is added here. */
  marks?: Marks | undefined;
}

/** An entity marked in the drawing, around which it opens, and what a tap on any entity does. */
export interface Picking {
  from: Id;
  onPick: (entity: Id) => void;
}

/** What the canvas offers to the page around it. */
export interface Controls {
  press(event: KeyboardEvent): boolean;
  /** Keeps what is being typed. */
  finish(): void;
  /** Goes to the entity or note with the given number. */
  visit(number: string): void;
  /** The number to go to as soon as the tree is on the screen. */
  awaited?: string | undefined;
}

const nodeTypes = { entity: EntityView, note: NoteView, mark: MarkView, stub: StubView, outline: OutlineView, area: CurveView, boundary: CurveView };
const edgeTypes = { line: LineView };
const WITHOUT_NAME = { hideAttribution: true };
/** Commands that change nothing in the tree. */
const VIEWING: readonly Command['kind'][] = ['search', 'questions', 'archive', 'system', 'show tree', 'show selection', 'cancel'];
/** Commands for the lists beside a tree, which a composed one does not have. */
const LISTING: readonly Command['kind'][] = ['search', 'questions', 'details', 'archive', 'system'];
/** How far the pointer moves, in pixels, before a press on the edge of an entity becomes an arrow. */
const HOLD = 4;
/** How near to its first point, in pixels, a click closes a line. */
const CLOSE = 12;
/** The ID of an area whose name is being typed before the tree has it. */
const NEW_AREA = 'new area';
const TOLD = 5000;
/** What was copied last, for every tree on any page. */
let clip: Clip | undefined;
/** Shows about three boxes side by side on a phone, so that an entity is seen among its neighbors. */
const PICKING_ZOOM = 0.4;
const LEAST_ZOOM = 0.02;
/** Left free around a still picture, in units of the drawing; lines may lead a little around the outermost boxes. */
const AROUND = 40;
/** At this zoom, the text in a box is easy to read. */
const READABLE = 0.6;

/** What is asked in a panel about one entity, or about the way to another tree. */
type Asked = { reserve: Id } | { system: readonly Id[] } | { relate: Id; as: Kinship } | { open: readonly string[] };

type Sizes = ReadonlyMap<string, NonNullable<Node['measured']>>;
type Flow = ReactFlowInstance<ShapeNode, LineEdge>;

/** Above all shapes. */
const JOINTS = 4;
const HELD = 5;
/** Where React Flow puts what is selected, and thus above everything else. */
const RAISED = 1001;
/** Only the line and the name of a curve respond, so that a click inside it means the canvas; React Flow would raise a selected one above the boxes. */
const CURVE_STYLE = { pointerEvents: 'none', zIndex: -2 } as const;

/** Obstacles that are overcome lie behind what overcomes them, and all others in front of what they block. */
function planeOf(shape: Shape): number {
  if (shape.kind === 'area' || shape.kind === 'boundary') return -2;
  if (shape.kind === 'outline') return -1;
  if (!('side' in shape) || shape.side === undefined) return 2;
  return shape.seat?.plane === 'back' ? 1 : 3;
}

/** Shows a tree and changes it by running edits in its store; selection, typing and dragging are held here. */
export function TreeCanvas({ id, store, onFollow, onOpenTree, onOpen, listNotes, onTell, onMenu, home, loadOthers, isMac, isStill = false, isReadOnly = isStill, marks, picking, controls }: TreeProps & { id: string; picking?: Picking; controls: Controls }) {
  const subscribe = useCallback((changed: () => void) => store.subscribe(changed), [store]);
  const tree = useSyncExternalStore(subscribe, () => store.tree);
  const confirmed = useSyncExternalStore(subscribe, () => store.confirmed);

  const container = useRef<HTMLDivElement>(null);
  const flow = useRef<Flow>(undefined);
  /** Where the pointer was last, on the screen. */
  const pointer = useRef<Point>(undefined);
  const [sizes, setSizes] = useState<Sizes>(new Map());
  const [selection, setSelection] = useState<ReadonlySet<string>>(
    () => new Set(picking && draw(store.tree, new Map()).shapes.filter((shape) => 'of' in shape && shape.of === picking.from).map(({ id }) => id)),
  );
  const [dragged, setDragged] = useState<ReadonlyMap<string, Point>>(new Map());
  const [tool, setTool] = useState<Tool>('select');
  const [arrow, setArrow] = useState<Arrow>();
  /** The line that is being drawn, also kept outside the state, because one click can come before the last is shown. */
  const [stroke, setStroke] = useState<Stroke>();
  const stroked = useRef<Stroke>(undefined);
  /** A curve with a point that is being dragged. */
  const [bent, setBent] = useState<Curve>();
  const [told, setTold] = useState<{ text: string; at: Point; isNews: boolean }>();
  const [archiving, setArchiving] = useState<readonly Entity[]>([]);
  const [dropping, setDropping] = useState<readonly Entity[]>([]);
  const [asked, setAsked] = useState<Asked>();
  const [searching, setSearching] = useState<{ found: Id[]; at: number }>();
  const [isAsking, setIsAsking] = useState(false);
  const [isDetailing, setIsDetailing] = useState(false);
  /** New with every click on a number of assumptions, because the panel may be open already and is typed in from then on. */
  const [assumed, setAssumed] = useState<object>();
  const [isRecalling, setIsRecalling] = useState(false);
  const [isDefining, setIsDefining] = useState(false);
  /** The color for which the picker is open. */
  const [coloring, setColoring] = useState<Purpose>();
  /** What was chosen last, which new areas and boundaries have too. */
  const [lastLook, setLastLook] = useState<Look & { fill: Fill }>({ ...USUAL_LOOK, fill: 'hachure' });
  /** An opacity that is only tried out on what is selected. */
  const [faded, setFaded] = useState<number>();
  const unkept = useUnkept();
  const [left, readOthers] = useLeft({ loadOthers, onTell });

  const heights = useMemo(() => new Map([...sizes].flatMap(([id, { height }]) => (height === undefined ? [] : [[id, height]]))), [sizes]);
  // The text is also kept outside the state, because it is needed at once when the tree is closed.
  const [typing, setTyping] = useState<Typing>();
  const newArea = typing?.kind === 'new area' ? typing.area : undefined;
  const shownTree = useMemo(() => {
    if (bent === undefined && newArea === undefined && faded === undefined) return tree;
    const curves = tree.curves.map((curve) => (curve.id === bent?.id ? bent : faded !== undefined && selection.has(curve.id) ? { ...curve, opacity: faded } : curve));
    return { ...tree, curves: [...curves, ...(newArea === undefined ? [] : [newArea])] };
  }, [tree, bent, newArea, faded, selection]);
  const drawing = useMemo(() => draw(shownTree, heights, dragged, true), [shownTree, heights, dragged]);

  /** In an empty tree, React Flow would wait for the first entity and then zoom in on it. */
  const [isFitted] = useState(() => drawing.shapes.length > 0);

  const [view, setView] = useState<Viewport>();
  const { x, y, width, height } = useMemo(() => extent(drawing, heights), [drawing, heights]);
  useLayoutEffect(() => {
    const element = container.current;
    if (!isStill || element === null) return undefined;
    const all = { x: x - AROUND, y: y - AROUND, width: width + 2 * AROUND, height: height + 2 * AROUND };
    const place = () => {
      const { clientWidth, clientHeight } = element;
      if (clientWidth > 0 && clientHeight > 0) setView(getViewportForBounds(all, clientWidth, clientHeight, LEAST_ZOOM, 1, 0));
    };
    place();
    const observer = new ResizeObserver(place);
    observer.observe(element);
    return () => observer.disconnect();
  }, [isStill, x, y, width, height]);

  /** What releasing an obstacle that is dragged alone would come to, and the box that it would be released on. */
  const landed = useMemo(() => {
    const [id] = dragged.size === 1 ? [...dragged.keys()] : [];
    const sign = drawing.shapes.find((shape): shape is Placed => shape.id === id && shape.kind === 'entity' && shape.side !== undefined);
    if (sign === undefined) return undefined;
    const on = landing(drawing, sign, heights);
    const planned = putObstacle(tree, sign, on, sign, newId);
    return planned && { planned, on: on!.id };
  }, [dragged, drawing, tree, heights]);

  /** Says something beside the pointer for a while: why something cannot be done, or only what came of it. */
  const tell = (text: string, isNews = false) => {
    const { left, top, width } = container.current!.getBoundingClientRect();
    const at = pointer.current ?? { x: left + width / 2, y: top + 40 };
    setTold({ text, at: { x: at.x - left, y: at.y - top }, isNews });
  };
  useEffect(() => {
    if (told === undefined) return undefined;
    const timer = window.setTimeout(() => setTold(undefined), TOLD);
    return () => window.clearTimeout(timer);
  }, [told]);

  const run = (edit: Edit): boolean => {
    const applied = store.run(edit);
    if (!applied.ok) tell(REASONS[applied.refused]);
    return applied.ok;
  };
  const carryOut = (planned: Planned): boolean => {
    if ('edit' in planned) return run(planned.edit);
    tell(planned.refused);
    return false;
  };

  const open = useRef<Typing>(undefined);
  const keepDetails = () => [...unkept.current].forEach((keep) => keep());
  const start = (next: Typing) => {
    finish();
    // The text before it may have lost its place, and is offered first.
    if (open.current !== undefined) return;
    open.current = next;
    setTyping(next);
  };
  const finish = () => {
    keepDetails();
    endStroke();
    const done = open.current;
    if (done === undefined) return;
    open.current = undefined;
    setTyping(undefined);
    keep(done);
  };
  /** Runs the edit that the typed text comes to; if its place is gone, the text is offered as something new. */
  const keep = (done: Typing) => {
    const { at, text } = done;
    const isEmpty = text.trim() === '';
    const place = { id: newId(), ...at };
    const runOrOffer = (edit: Edit, instead: Typing) => {
      const applied = store.run(edit);
      if (applied.ok) return;
      if (!isEmpty) start(instead);
      tell(isEmpty ? REASONS[applied.refused] : `${REASONS[applied.refused]} The text can still be kept on its own.`);
    };
    switch (done.kind) {
      case 'entity': {
        const before = store.tree.entities.find(({ id }) => id === done.of);
        if (before?.text === text.replace(/\s+/g, ' ').trim()) return;
        return runOrOffer({ name: 'setText', args: { entity: done.of, text } }, { kind: 'new entity', at, text });
      }
      case 'note':
      case 'attached note': {
        if (store.tree.notes.some(({ id, text: before }) => id === done.of && before === text)) return;
        const edit: Edit = isEmpty ? { name: 'removeNote', args: { note: done.of } } : { name: 'setNoteText', args: { note: done.of, text } };
        return runOrOffer(edit, { kind: 'new note', about: [], at, text });
      }
      case 'area': {
        if (store.tree.curves.some((curve) => curve.id === done.of && curve.kind === 'area' && curve.name === text.replace(/\s+/g, ' ').trim())) return;
        return void run({ name: 'setAreaName', args: { area: done.of, name: text } });
      }
      case 'new area': {
        // It was drawn, so it stays without a name too.
        const { color, fill, stroke, width, style, opacity, points } = done.area;
        const id = newId();
        if (run({ name: 'drawArea', args: { id, name: text, color, fill, stroke, width, style, opacity, points } })) setSelection(new Set([id]));
        return;
      }
      case 'new entity': {
        if (isEmpty) return;
        const { role = roleOfNew(store.tree, done), cause, causeOf } = done;
        const isMade = run({
          name: 'createEntity',
          args: {
            id: newId(), text, at: place,
            ...(role !== undefined && { role }),
            ...(cause !== undefined && { causes: [{ id: newId(), entity: cause }] }),
            ...(causeOf !== undefined && { causeOf: { id: newId(), owner: causeOf } }),
          },
        });
        if (isMade) setSelection(new Set([place.id]));
        return;
      }
      case 'new note': {
        if (isEmpty) return;
        const { on, about } = done;
        if (on !== undefined) return runOrOffer({ name: 'addNote', args: { id: newId(), on, text } }, { kind: 'new note', about: [], at, text });
        if (run({ name: 'createNote', args: { id: newId(), text, about, at: place } })) setSelection(new Set([place.id]));
      }
    }
  };
  useEffect(() => {
    const typed = open.current;
    if (typed?.kind !== 'entity' && typed?.kind !== 'note') return;
    const parts: { id: Id }[] = typed.kind === 'entity' ? tree.entities : tree.notes;
    if (parts.some(({ id }) => id === typed.of)) return;
    // Its text box went with it.
    const { at, text } = typed;
    open.current = typed.kind === 'entity' ? { kind: 'new entity', at, text } : { kind: 'new note', about: [], at, text };
    setTyping(open.current);
    tell('What was being edited here is gone. The text can still be kept on its own.');
  }, [tree]);

  const placeOf = (part: Part): Point => {
    const shape = drawing.shapes.find(({ id }) => id === ('shape' in part ? part.shape : part.id));
    if (shape !== undefined) return { x: shape.x + widthOf(shape), y: shape.y };
    return middleOfLine(drawing.lines.find(({ of }) => of.id === part.id)!);
  };
  const pointed = (): Point => {
    const { left, top, width, height } = container.current!.getBoundingClientRect();
    return flow.current!.screenToFlowPosition(pointer.current ?? { x: left + width / 2, y: top + height / 2 });
  };

  const editText = (part: Part | undefined): boolean => {
    if (part?.kind === 'area') {
      const area = tree.curves.find((curve): curve is Area => curve.id === part.id && curve.kind === 'area');
      if (area !== undefined) start({ kind: 'area', of: area.id, shape: area.id, at: area.points[0]!, text: area.name });
      return area !== undefined;
    }
    if (part?.kind !== 'entity' && part?.kind !== 'note') return false;
    const all: { id: Id; text: string }[] = part.kind === 'entity' ? tree.entities : tree.notes;
    const shape = drawing.shapes.find(({ id }) => id === part.shape)!;
    start({ kind: part.kind, of: part.id, shape: part.shape, at: { x: shape.x, y: shape.y }, text: all.find(({ id }) => id === part.id)!.text });
    return true;
  };
  /** A note about nothing starts where the pointer is, or was when a menu was opened. */
  const addNote = (parts: readonly Part[], where = pointed) => {
    const target = noteOn(parts);
    if ('refused' in target) return tell(target.refused);
    if (target.on !== undefined) return start({ kind: 'new note', ...target, at: placeOf(parts.find(({ kind }) => kind !== 'note')!), text: '' });
    const places = parts.filter(({ kind }) => kind === 'entity').map(placeOf);
    const wanted = target.about.length === 0
      ? where()
      : { x: Math.max(...places.map(({ x }) => x)) + 50, y: Math.min(...places.map(({ y }) => y)) };
    const at = clearOfNotes(drawing, sizes, wanted);
    start({ kind: 'new note', ...target, at, text: '' });
    if (at.y !== wanted.y) show([at]);
  };
  const remove = (parts: readonly Part[]) => {
    const { edits, archive } = removal(tree, parts);
    for (const edit of edits) {
      const applied = store.run(edit);
      // One of them may have taken another along.
      if (!applied.ok && !(applied.refused === 'gone' && edits.length > 1)) tell(REASONS[applied.refused]);
    }
    setDropping([]);
    setAsked(undefined);
    setArchiving(archive);
  };
  const appearAgain = (parts: readonly Part[]): boolean => {
    const boxes = drawing.shapes.filter((shape) => (shape.kind === 'entity' || shape.kind === 'note') && parts.some((part) => 'shape' in part && part.shape === shape.id));
    if (boxes.length === 0) return false;
    const second = boxes.map((shape) => ({ id: newId(), of: (shape as { of: Id }).of, x: shape.x + 40, y: shape.y + 40 }));
    const first = boxes.filter((shape) => !tree.positions.some(({ of }) => of === (shape as { of: Id }).of))
      .map((shape) => ({ id: newId(), of: (shape as { of: Id }).of, x: shape.x, y: shape.y }));
    if (run({ name: 'moveTo', args: { moves: [], places: [...first, ...second] } })) setSelection(new Set(second.map(({ id }) => id)));
    return true;
  };
  const copyParts = (parts: readonly Part[], isWhole = false) => {
    const copied = copy(tree, drawing, heights, parts, home!.path, isWhole);
    if ('refused' in copied) return tell(copied.refused);
    clip = copied;
    const { size } = copied.entities;
    tell(`${size === 1 ? 'One entity is' : `${size} entities are`} copied. ${isMac ? 'Cmd' : 'Ctrl'}+V in another CRT or FRT pastes ${size === 1 ? 'it' : 'them'} there.`, true);
  };
  const pasteAt = (at: Point) => {
    if (clip === undefined) return tell('Nothing is copied yet. Select entities in another CRT or FRT and copy them first.');
    const pasted = paste(tree, drawing, heights, clip, home!, at, newId);
    if ('refused' in pasted) {
      const { present = [] } = pasted;
      if (present.length > 0) setSelection(new Set(drawing.shapes.filter((shape) => 'of' in shape && present.includes(shape.of)).map(({ id }) => id)));
      return tell(pasted.refused);
    }
    if (!run(pasted.edit)) return;
    setSelection(new Set(pasted.places));
    showWhole(pasted.around);
    if (pasted.told !== undefined) tell(pasted.told, true);
  };
  const reverse = (word: 'undo' | 'redo') => {
    const done = store[word]();
    if (done === undefined) tell(`There is nothing to ${word}.`);
    else if (!done.ok) tell(`Could not ${word} ${EDITS[done.edit.name]}. ${REASONS[done.refused]}`);
  };
  const createConnected = (part: Part | undefined, direction: Direction) => {
    const place = part === undefined ? { refused: 'Select an entity.' } : refusesNew(tree, part.id) ?? connected(drawing, heights, part, direction);
    if ('refused' in place) return tell(place.refused);
    start({ kind: 'new entity', text: '', ...place });
    show([{ x: place.at.x, y: place.at.y }]);
  };

  /** How much of the right side lies under the panels there, in pixels. */
  const covered = (): number => {
    const column = container.current!.querySelector('.ltp-wide');
    return column === null ? 0 : container.current!.getBoundingClientRect().right - column.getBoundingClientRect().left;
  };
  /** Zooms to the given shapes, or to the whole tree. */
  const fit = (options: { nodes?: { id: string }[]; maxZoom?: number } = {}) => {
    const right = covered();
    void flow.current!.fitView({ ...options, duration: 200, ...(right > 0 && { padding: { x: '20px', y: '20px', right: `${right + 20}px` } }) });
  };
  /** Brings places into view if they are outside it; the zoom changes only if it is below `least`. */
  const show = (places: readonly Point[], least = 0) => {
    const { left, right: edge, top, bottom } = container.current!.getBoundingClientRect();
    const right = edge - covered();
    const { getZoom, flowToScreenPosition, setCenter } = flow.current!;
    const zoom = Math.max(getZoom(), least);
    const isVisible = zoom === getZoom() && places.every((place) => {
      const from = flowToScreenPosition(place);
      const to = flowToScreenPosition({ x: place.x + BOX_WIDTH, y: place.y + HEIGHT });
      return from.x >= left && to.x <= right && from.y >= top && to.y <= bottom;
    });
    const [first] = places;
    if (!isVisible && first !== undefined) void setCenter(first.x + BOX_WIDTH / 2 + covered() / 2 / zoom, first.y + HEIGHT / 2, { zoom, duration: 200 });
  };
  /** Brings an area into view as a whole if a part of it is outside; the zoom changes only if there is no room for it. */
  const showWhole = ({ x, y, width, height }: ReturnType<typeof extent>) => {
    const { left, right: edge, top, bottom } = container.current!.getBoundingClientRect();
    const [wide, high] = [edge - covered() - left, bottom - top];
    const { getZoom, flowToScreenPosition, setCenter } = flow.current!;
    const [from, to] = [flowToScreenPosition({ x, y }), flowToScreenPosition({ x: x + width, y: y + height })];
    if (from.x >= left && to.x <= left + wide && from.y >= top && to.y <= bottom) return;
    const zoom = Math.max(LEAST_ZOOM, Math.min(getZoom(), wide / (width + 2 * AROUND), high / (height + 2 * AROUND)));
    void setCenter(x + width / 2 + covered() / 2 / zoom, y + height / 2, { zoom, duration: 200 });
  };
  const select = (shape: string | undefined, least?: number) => {
    const found = drawing.shapes.find(({ id }) => id === shape);
    if (found === undefined) return;
    setSelection(new Set([found.id]));
    show([found], least);
  };
  const showResult = ({ found, at }: { found: Id[]; at: number }) => {
    setSearching({ found, at });
    selectFirst(found[at]);
  };
  /** Selects the first appearance of an entity or note. */
  const selectFirst = (of: Id | undefined, least?: number) => select(drawing.shapes.find((shape) => 'of' in shape && shape.of === of)?.id, least);

  const openSearch = () => {
    const field = container.current!.querySelector<HTMLInputElement>('.ltp-search input');
    if (field === null) return setSearching({ found: [], at: 0 });
    field.focus();
    field.select();
  };

  const toggleQuestions = () => {
    if (!isAsking) void readOthers();
    setIsAsking(!isAsking);
  };
  const setDetails = (isOpen: boolean) => {
    if (isOpen && !isDetailing) void readOthers();
    if (!isOpen) keepDetails();
    setIsDetailing(isOpen);
  };
  const defineSystem = (isOpen: boolean) => {
    if (!isOpen) keepDetails();
    setIsDefining(isOpen && tree.kind === 'goal');
  };
  // What violates or satisfies a goal is shown on it, and only other trees know that.
  const isGoalTree = tree.kind === 'goal';
  useEffect(() => {
    if (isGoalTree) void readOthers();
  }, [isGoalTree]);
  const shown: Shown = {
    tree,
    known: useMemo(() => new Set([...confirmed.entities, ...confirmed.archive].map(({ id }) => id)), [confirmed]),
    chosen: useMemo(() => new Set(drawing.shapes.flatMap((shape) => ('of' in shape && selection.has(shape.id) ? [shape.of] : []))), [drawing, selection]),
    onVisit: (entity) => {
      selectFirst(entity, READABLE);
      // After a click, the next key is meant for the entity; whoever came by keyboard goes on in the list.
      const active = container.current!.ownerDocument.activeElement as HTMLElement | null;
      if (active?.matches(':focus-visible') === false) active.blur();
    },
  };

  const detailed = tree.entities.filter(({ id }) => shown.chosen!.has(id));
  const [only] = detailed.length === 1 ? detailed : [];
  const [selected, ...more] = partsOf(drawing, selection);
  /** The arrow or conflict whose assumptions can be shown. */
  const link = selected === undefined || more.length > 0 ? undefined : linkWith(tree, selected.id);
  /** The arrow that leads back in a loop, if it is selected, and the loop as it is read. */
  const closing = more.length > 0 ? undefined : drawing.lines.find(({ id, back }) => back !== undefined && id === selected?.id);
  const round = useMemo(() => closing && roundOf(tree, closing.id), [tree, closing?.id]);
  const read = (cause: Id) => {
    if (picking) return picking.onPick(findCause(tree, cause)!.list.effect.id);
    finish();
    setSelection(new Set([cause]));
    setAssumed({});
    setDetails(true);
  };
  const visitNumber = (number: string) => {
    if (flow.current === undefined) {
      controls.awaited = number;
      return;
    }
    finish();
    const at = linked(store.tree, number);
    if ('refused' in at) return onTell(at.refused);
    const shape = drawing.shapes.find((shape) => 'of' in shape && shape.of === at.id);
    if (shape === undefined) return;
    setSelection(new Set([shape.id]));
    // A tree that was just opened is about to be fitted to the screen, and only another fitting takes the place of that.
    fit({ nodes: [{ id: shape.id }], maxZoom: READABLE });
  };
  const assume = (line: string) => {
    const at = linkWith(store.tree, line);
    if (at === undefined) return;
    if (picking) return picking.onPick(at.entity.id);
    finish();
    setSelection(new Set([line]));
    setAssumed({});
    setDetails(true);
  };
  useEffect(() => {
    if (!isDetailing) return;
    // The panel may have come to lie over the entity that it is about.
    const ends = drawing.lines.filter(({ id }) => selection.has(id)).flatMap(({ from, to }) => [to, from]);
    const shapes = drawing.shapes.filter(({ id }) => selection.has(id) || ends.includes(id));
    if (closing === undefined) show(shapes);
    else showWhole(extent({ shapes, lines: [closing] }, heights));
    const { current } = container;
    (current!.querySelector<HTMLElement>('.ltp-adding textarea') ?? current!.querySelector<HTMLElement>('.ltp-details input'))?.focus({ preventScroll: true });
  }, [isDetailing, assumed]);

  const bringBack = ({ id }: Entity) => {
    const { left, top, width, height } = container.current!.getBoundingClientRect();
    const middle = flow.current!.screenToFlowPosition({ x: left + (width - covered()) / 2, y: top + height / 2 });
    const edit = restore(tree, drawing, heights, id, middle, newId);
    if (!run(edit) || edit.name !== 'restoreEntity') return;
    const at = edit.args.at!;
    setSelection(new Set([at.id]));
    show([at], READABLE);
  };

  const drawStroke = (next: Stroke | undefined) => {
    stroked.current = next;
    setStroke(next);
  };
  /** Keeps a line that does not end where it starts; a single point is none. */
  const endStroke = () => {
    const done = stroked.current;
    if (done === undefined) return;
    drawStroke(undefined);
    setTool('select');
    if (done.points.length < 2) return;
    const id = newId();
    const { fill: _, ...look } = lastLook;
    if (run({ name: 'drawBoundary', args: { id, points: done.points, ...look } })) setSelection(new Set([id]));
  };
  const isNear = (at: Point, to: Point | undefined) => to !== undefined && Math.hypot(at.x - to.x, at.y - to.y) * flow.current!.getZoom() <= CLOSE;
  const closes = (at: Point, points: readonly Point[]) => points.length > 2 && isNear(at, points[0]);
  const followStroke = (at: Point) => {
    const now = stroked.current;
    if (now === undefined) return;
    const pointer = flow.current!.screenToFlowPosition(at);
    drawStroke({ ...now, pointer, isClosing: closes(pointer, now.points) });
  };
  /** Adds a point to the line, closes it at its first point or, with a second click on its last one, ends it. */
  const addToStroke = (at: Point) => {
    const pointer = flow.current!.screenToFlowPosition(at);
    const points = stroked.current?.points ?? [];
    if (closes(pointer, points)) {
      drawStroke(undefined);
      setTool('select');
      const area: Area = { kind: 'area', id: NEW_AREA, name: '', color: colorOfNew(tree.curves), ...lastLook, points: points.map(({ x, y }) => ({ x: Math.round(x), y: Math.round(y) })) };
      return start({ kind: 'new area', shape: NEW_AREA, area, at: points[0]!, text: '' });
    }
    if (isNear(pointer, points.at(-1))) return points.length > 1 ? endStroke() : undefined;
    drawStroke({ points: [...points, pointer], pointer, isClosing: false });
  };
  const takeBack = () => {
    const { points, pointer } = stroked.current!;
    drawStroke(points.length === 1 ? undefined : { points: points.slice(0, -1), pointer, isClosing: false });
  };

  const letGo = useRef<() => void>(undefined);
  const releaseOn = (held: Held, over: Part | undefined): Planned | undefined => {
    if (over === undefined) return held.kind === 'new' ? refusesNew(tree, held.from) : { refused: 'An arrow leads from one entity to another. Delete removes it.' };
    if (held.kind === 'end') return reconnect(tree, held.cause, held.end, over);
    return over.kind === 'entity' && over.id === held.from ? undefined : connect(tree, held.from, over, newId);
  };
  const hold = (event: ReactPointerEvent, held: Held) => {
    if (isReadOnly || event.button !== 0) return;
    finish();
    grasp(event, (at) => follow(at, held), (at) => drop(at, held), () => setArrow(undefined));
  };
  /** Moves a point of a curve, or pulls a new one out of it. */
  const bend = (event: ReactPointerEvent, curve: Curve, index: number, isNew: boolean) => {
    const at = (place: Point): Curve => {
      const { x, y } = flow.current!.screenToFlowPosition(place);
      const points = [...curve.points];
      points.splice(index, isNew ? 0 : 1, { x: Math.round(x), y: Math.round(y) });
      return { ...curve, points };
    };
    grasp(event, (place) => setBent(at(place)), (place) => {
      pointer.current = place;
      run({ name: 'setPoints', args: { curve: curve.id, points: at(place).points } });
    }, () => setBent(undefined));
  };
  /** Moves the name of an area, which stays at the last place that can hold it. */
  const holdName = (event: ReactPointerEvent, id: Id) => {
    const shape = drawing.shapes.find((one) => one.id === id);
    if (!isEditable || event.button !== 0 || shape?.kind !== 'area') return;
    finish();
    const isAdded = event.shiftKey;
    setSelection((before) => (isAdded ? new Set(before.has(id) ? [...before].filter((one) => one !== id) : [...before, id]) : before.has(id) ? before : new Set([id])));
    const { curve, name } = shape;
    const pressed = flow.current!.screenToFlowPosition({ x: event.clientX, y: event.clientY });
    const outline = trace(curve.points, true);
    const boxes = drawing.shapes.filter(isBox).map((box) => ({ x: box.x, y: box.y, width: widthOf(box), height: heightOf(box, heights) }));
    let last: Point | undefined;
    const follow = (place: Point) => {
      const { x, y } = flow.current!.screenToFlowPosition(place);
      const at = { x: Math.round(name.x + name.width / 2 + x - pressed.x), y: Math.round(name.y + name.height / 2 + y - pressed.y) };
      if (canHoldName(at, outline, boxes)) last = at;
      if (last !== undefined) setBent({ ...curve, nameAt: last });
    };
    grasp(event, follow, (place) => {
      follow(place);
      setBent(undefined);
      if (last !== undefined) run({ name: 'placeAreaName', args: { area: id, at: last } });
    }, () => setBent(undefined));
  };
  /** Follows the pointer from a press until it is released; one that hardly moves comes to nothing. */
  const grasp = (event: ReactPointerEvent, onMove: (at: Point) => void, onRelease: (at: Point) => void, onEnd: () => void) => {
    if (event.button !== 0) return;
    // Neither a drag of the box nor a selection may start.
    event.preventDefault();
    event.stopPropagation();
    const from = { x: event.clientX, y: event.clientY };
    const page = container.current!.ownerDocument;
    const listening = new AbortController();
    let isMoving = false;
    letGo.current = () => {
      listening.abort();
      letGo.current = undefined;
      onEnd();
    };
    const move = ({ clientX: x, clientY: y }: PointerEvent) => {
      isMoving ||= Math.hypot(x - from.x, y - from.y) > HOLD;
      if (isMoving) onMove({ x, y });
    };
    const release = ({ clientX: x, clientY: y }: PointerEvent) => {
      letGo.current?.();
      if (isMoving) onRelease({ x, y });
    };
    page.addEventListener('pointermove', move, { signal: listening.signal });
    page.addEventListener('pointerup', release, { signal: listening.signal });
    page.addEventListener('pointercancel', () => letGo.current?.(), { signal: listening.signal });
  };
  const follow = useLatest((at: Point, held: Held) => {
    const over = partUnder(container.current!, drawing, at);
    const planned = over && releaseOn(held, over);
    setArrow({ held, pointer: flow.current!.screenToFlowPosition(at), over, refused: planned && 'refused' in planned ? planned.refused : undefined });
  });
  const drop = useLatest((at: Point, held: Held) => {
    pointer.current = at;
    const over = partUnder(container.current!, drawing, at);
    const planned = releaseOn(held, over);
    if (tool === 'arrow') setTool('select');
    if (planned !== undefined) carryOut(planned);
    else if (over === undefined && held.kind === 'new') {
      const { x, y } = flow.current!.screenToFlowPosition(at);
      start({ kind: 'new entity', text: '', at: { x: x - BOX_WIDTH / 2, y: y - HEIGHT }, cause: held.from });
    }
  });
  useEffect(() => () => letGo.current?.(), []);

  const cancel = (): boolean => {
    if (letGo.current !== undefined) letGo.current();
    else if (stroked.current !== undefined) endStroke();
    else if (archiving.length > 0) setArchiving([]);
    else if (dropping.length > 0) setDropping([]);
    else if (asked !== undefined) setAsked(undefined);
    else if (searching !== undefined) setSearching(undefined);
    else if (coloring !== undefined) setColoring(undefined);
    else if (tool !== 'select') setTool('select');
    else if (selection.size > 0) setSelection(new Set());
    else if (isDetailing) setDetails(false);
    else if (isAsking) setIsAsking(false);
    else if (isRecalling) setIsRecalling(false);
    else if (isDefining) defineSystem(false);
    else return false;
    return true;
  };
  /** Returns whether the command meant something. */
  const carry = (command: Command): boolean => {
    const parts = partsOf(drawing, selection);
    const only = parts.length === 1 ? parts[0] : undefined;
    setTold(undefined);
    if (stroked.current !== undefined) {
      if (command.kind === 'delete' || command.kind === 'undo') {
        takeBack();
        return true;
      }
      if (!VIEWING.includes(command.kind)) endStroke();
      if (command.kind === 'edit text') return true;
    }
    switch (command.kind) {
      case 'edit text':
        return editText(only);
      case 'cancel':
        return cancel();
      case 'delete':
        if (parts.length > 0) remove(parts);
        return parts.length > 0;
      case 'note':
        addNote(parts);
        return true;
      case 'undo':
      case 'redo':
        reverse(command.kind);
        return true;
      case 'search':
        openSearch();
        return true;
      case 'questions':
        toggleQuestions();
        return true;
      case 'details':
        setDetails(!isDetailing);
        return true;
      case 'archive':
        setIsRecalling(!isRecalling);
        return true;
      case 'system':
        defineSystem(!isDefining);
        return tree.kind === 'goal';
      case 'appear again':
        return appearAgain(parts);
      case 'copy':
        if (home === undefined || parts.length === 0) return false;
        copyParts(parts);
        return true;
      case 'paste':
        if (home === undefined) return false;
        pasteAt(pointed());
        return true;
      case 'join with AND':
        carryOut(joinWithAnd(tree, parts, newId));
        return true;
      case 'join with MAG':
        carryOut(joinWithMag(tree, parts, newId));
        return true;
      case 'separate':
        carryOut(separate(tree, parts));
        return true;
      case 'show tree':
        fit();
        return true;
      case 'show selection': {
        const { lines, shapes } = drawing;
        const ends = lines.filter(({ id }) => selection.has(id)).flatMap(({ from, to }) => [from, to]);
        const nodes = shapes.filter(({ id }) => selection.has(id) || ends.includes(id)).map(({ id }) => ({ id }));
        if (nodes.length > 0) fit({ nodes, maxZoom: 1 });
        return nodes.length > 0;
      }
      case 'connected':
        createConnected(only, command.direction);
        return true;
      case 'follow':
        if (only === undefined) return false;
        select(neighbor(drawing, 'shape' in only ? only.shape : only.id, command.direction));
        return true;
      case 'tool':
        setTool(command.tool);
        return true;
    }
  };
  const press = (event: KeyboardEvent): boolean => {
    const target = event.target as Partial<Element> | null;
    const asked = target?.closest?.('.ltp-editor') && !event.isComposing ? askedWhileTyping(event, isMac) : undefined;
    if (asked !== undefined) {
      finish();
      // A text that lost its place is offered again, and the search would take the focus from it.
      if (asked === 'search' && open.current === undefined) openSearch();
      return true;
    }
    // Only these keys move the slider, and all others still mean what is selected.
    const isSlider = target?.matches?.('input[type="range"]') === true;
    if (isSlider ? /^(Arrow|Page|Home|End)/.test(event.key) : target?.closest?.('input, textarea, select, [contenteditable="true"]')) return false;
    // Plain keys are shortcuts of the picker while it is open.
    if (target?.closest?.('.ltp-picker') && !event.ctrlKey && !event.metaKey) return false;
    if (target?.closest?.('button') && (event.key === 'Enter' || event.key === ' ')) return false;
    const command = commandOf(event, isMac);
    // A text that is marked on the page is what is meant then.
    if (command?.kind === 'copy' && container.current!.ownerDocument.getSelection()?.isCollapsed === false) return false;
    if (command === undefined || (isReadOnly && !VIEWING.includes(command.kind)) || (marks && LISTING.includes(command.kind))) return false;
    return carry(command);
  };

  useLayoutEffect(() => {
    controls.press = press;
    controls.finish = finish;
    // Around a drawing in which an entity is picked, the page goes there itself.
    if (!picking) controls.visit = visitNumber;
  });
  const now = useRef({ hold, holdName, finish, onFollow, start, assume, read });
  useLayoutEffect(() => {
    now.current = { hold, holdName, finish, onFollow, start, assume, read };
  });
  /** The shapes whose notes are open. */
  const [reading, setReading] = useState<ReadonlySet<string>>(new Set());
  const actions = useMemo<Actions>(
    () => ({
      follow: (file, number) => now.current.onFollow(file, number),
      hold: (event, held) => now.current.hold(event, held),
      holdName: (event, area) => now.current.holdName(event, area),
      assume: (line) => now.current.assume(line),
      read: (cause) => now.current.read(cause),
      opened: (shape, isOpen) => setReading((before) => new Set(isOpen ? [...before, shape] : [...before].filter((id) => id !== shape))),
      typed: (text) => {
        if (open.current !== undefined) open.current = { ...open.current, text };
      },
      finish: () => now.current.finish(),
      editNote: (note, text, element) => {
        const { left, top } = element.getBoundingClientRect();
        const { x, y } = flow.current!.screenToFlowPosition({ x: left, y: top });
        // The border and padding of the text box, so that the text stays where it is.
        now.current.start({ kind: 'attached note', of: note, text, at: { x: x - 9, y: y - 7 } });
      },
    }),
    [],
  );

  const isEditable = !isReadOnly && tool === 'select';
  const [chosen, ...besides] = selection;
  const styled = !isEditable || typing !== undefined ? [] : tree.curves.filter(({ id }) => selection.has(id));
  const colored = styled.filter((curve): curve is Area => curve.kind === 'area');
  const changeLook = (look: Partial<Look>) => {
    setLastLook({ ...lastLook, ...look });
    const curves = styled.filter((curve) => !equal({ ...curve, ...look }, curve)).map(({ id }) => id);
    if (curves.length > 0) run({ name: 'setLooks', args: { curves, ...look } });
  };
  const canColor = coloring === 'background' ? colored.length > 0 : styled.length > 0;
  useEffect(() => {
    if (!canColor) setColoring(undefined);
  }, [canColor]);
  /** The curve whose points can be moved. */
  const bendable = !isEditable || typing !== undefined || besides.length > 0 || dragged.size > 0 ? undefined : shownTree.curves.find(({ id }) => id === chosen);
  const target = arrow?.over;
  const others = useMemo(() => left.others?.(tree), [left.others, tree]);
  const namedBy = useMemo(() => (others === undefined || !isGoalTree ? undefined : namedElsewhere(tree, others)), [others, tree, isGoalTree]);
  const composed = useMemo(() => {
    const { shapes, lines } = marks ? draw(confirmed, new Map()) : { shapes: [], lines: [] };
    return new Set([...shapes.map((shape) => ('of' in shape ? shape.of : shape.id)), ...lines.map(({ of }) => of.id)]);
  }, [marks, confirmed]);
  /** What is selected, and its arrows, must not leave its plane: in a Prerequisite Tree it has a meaning, and in a cloud the arrows would cross out the numbers on them. */
  const keepsPlanes = tree.kind === 'prt' || tree.kind === 'ec';
  /** Only these trees grow so large that what is around a box gets lost; a picture of what changed fades what is the same instead. */
  const near = useMemo(
    () => ((tree.kind === 'crt' || tree.kind === 'frt') && !isReadOnly && !marks ? vicinity(drawing, tree.notes, selection) : undefined),
    [tree, drawing, selection, isReadOnly, marks],
  );
  const nodes = useKept(useMemo(() => {
    const entities = new Map(tree.entities.map((entity) => [entity.id, entity]));
    const notes = new Map(tree.notes.map((note) => [note.id, note]));
    const covered = new Map<string, string>();
    for (const shape of drawing.shapes) {
      if (!('seat' in shape) || shape.seat?.plane !== 'front') continue;
      for (const on of shape.seat.on) covered.set(on, `${covered.get(on) ?? ''} ltp-covered-${edgeOf(shape, drawing.shapes.find((box): box is Placed => box.id === on)!, heights)}`);
    }
    // A picture also shows what is no longer there, which is no rival.
    const rivals = marks ? [] : schwerpunkte(tree);
    const dataOf = (shape: Shape): ShapeNode['data'] => {
      const of = 'of' in shape ? shape.of : '';
      const entity = entities.get(of);
      return {
        shape, kind: tree.kind, entity, note: notes.get(of), actions,
        rivals: entity?.schwerpunkt ? rivals : undefined,
        named: entity && namedBy?.get(entity.number),
        state: entity && stateOf(tree, entity),
        isProvisional: entity !== undefined && !shown.known.has(of),
        typing: typing !== undefined && 'shape' in typing && typing.shape === shape.id ? typing.text : undefined,
        isTarget: landed?.on === shape.id || (target !== undefined && ('shape' in target ? target.shape : target.id) === shape.id),
        covered: covered.get(shape.id) ?? '',
        isSource: !isReadOnly && tool !== 'pan',
        change: marks && marks.entities.get(of),
        word: marks?.groups.get(shape.id),
        isFaded: near?.ids.has(shape.id) === false,
        tone: marks && (marks.entities.get(of)?.tone ?? toneIn(marks, composed, of === '' ? shape.id : of)),
      };
    };
    return drawing.shapes.map((shape): ShapeNode => {
      const measured = sizes.get(shape.id);
      const isPlaced = shape.kind === 'entity' || shape.kind === 'note' || shape.kind === 'area' || shape.kind === 'boundary';
      return {
        id: shape.id,
        type: shape.kind,
        position: { x: shape.x, y: shape.y },
        data: dataOf(shape),
        ...('width' in shape ? { width: shape.width, height: shape.height } : shape.side !== undefined ? { width: shape.side, height: shape.side } : shape.kind === 'entity' ? { width: BOX_WIDTH } : {}),
        ...(measured && { measured }),
        selected: selection.has(shape.id),
        draggable: isPlaced && isEditable,
        selectable: shape.kind !== 'outline' && !isReadOnly && tool !== 'pan',
        ...((shape.kind === 'area' || shape.kind === 'boundary') && { style: CURVE_STYLE }),
        zIndex: keepsPlanes && reading.has(shape.id) ? RAISED : dragged.has(shape.id) && ('side' in shape || (drawing.isSideways && 'of' in shape)) ? HELD : planeOf(shape),
      };
    });
  }, [tree, shown.known, namedBy, drawing, dragged, heights, sizes, selection, typing, target, landed, tool, isEditable, isReadOnly, marks, composed, near, actions, keepsPlanes, reading]));
  const edges = useKept(useMemo(
    () =>
      drawing.lines.map((line): LineEdge => ({
        id: line.id,
        type: 'line',
        source: line.from,
        target: line.to,
        data: { line, actions, isFaded: near?.ids.has(line.id) === false, kept: near?.strands.get(line.id), ...(marks && { tone: toneIn(marks, composed, line.of.id), past: tonesPast(line, drawing.lines, marks) }) },
        selected: selection.has(line.id),
        ...(line.kind === 'joint' && { zIndex: JOINTS }),
      })),
    [drawing, selection, marks, composed, near, actions],
  ));

  /** A box drawn on the canvas selects entities and notes, not all the lines and marks that it crosses. */
  const isBoxing = useRef(false);
  const mark = useCallback((changed: readonly { id: string; selected?: boolean }[]) => {
    if (changed.length === 0) return;
    setSelection((before) => {
      const after = new Set(before);
      for (const { id, selected } of changed) {
        if (selected) after.add(id);
        else after.delete(id);
      }
      return after;
    });
  }, []);
  const onNodesChange: OnNodesChange<ShapeNode> = useCallback(
    (changes) => {
      const before = new Map(nodes.map((node) => [node.id, node]));
      const after = changes.applyTo(nodes);
      setSizes((sizes) => {
        const changed = after.filter(({ id, measured }) => {
          const known = sizes.get(id);
          return measured !== undefined && (known?.width !== measured.width || known?.height !== measured.height);
        });
        return changed.length === 0 ? sizes : new Map([...sizes, ...changed.map(({ id, measured }) => [id, measured!] as const)]);
      });
      mark(after.filter(({ id, selected, type }) => {
        if (selected === before.get(id)?.selected) return false;
        return !selected || !isBoxing.current || type === 'entity' || type === 'note';
      }));
      const moving = after.filter(({ dragging }) => dragging);
      if (moving.length > 0) setDragged(new Map(moving.map(({ id, position }) => [id, position])));
    },
    [nodes, mark],
  );
  const onEdgesChange: OnEdgesChange<LineEdge> = useCallback(
    (changes) => {
      const before = new Map(edges.map(({ id, selected }) => [id, selected]));
      mark(changes.applyTo(edges).filter(({ id, selected }) => selected !== before.get(id) && !(selected && isBoxing.current)));
    },
    [edges, mark],
  );
  const onNodeDragStop: OnNodeDrag<ShapeNode> = (_, __, moved) => {
    setDragged(new Map());
    if (landed !== undefined) return void carryOut(landed.planned);
    const boxes = moved.flatMap(({ id, position, data: { shape } }) => ('of' in shape && !shape.seat?.isCopy ? [{ id, of: shape.of, ...position }] : []));
    const isMoved = new Set(boxes.map(({ id }) => id));
    // An obstacle goes along with the box that it overlaps, or else it could change to another corner.
    const along = drawing.shapes.filter((shape): shape is Placed => 'seat' in shape && !shape.seat.isCopy && !isMoved.has(shape.id) && shape.seat.on.some((id) => isMoved.has(id)));
    const curves = moved.flatMap(({ id, position }) => {
      const curve = tree.curves.find((one) => one.id === id);
      if (curve === undefined) return [];
      const { x, y } = boundsOf(trace(curve.points, curve.kind === 'area'));
      const by = (point: Point) => ({ x: Math.round(point.x + position.x - x), y: Math.round(point.y + position.y - y) });
      const nameAt = curve.kind === 'area' ? curve.nameAt : undefined;
      return [{ curve: id, points: curve.points.map(by), ...(nameAt && { nameAt: by(nameAt) }) }];
    });
    moveBoxes([...boxes, ...along.map(({ id, of, x, y }) => ({ id, of, x, y }))], curves);
  };
  const moveBoxes = (boxes: readonly { id: string; of: Id; x: number; y: number }[], curves: Parameters<typeof move>[3] = []): boolean => {
    const { edit, renamed } = move(tree, boxes, newId, curves);
    if (edit === undefined) return true;
    if (!run(edit)) return false;
    setSelection((before) => new Set([...before].map((id) => renamed.get(id) ?? id)));
    return true;
  };
  const tidyBeneath = (root: string) => {
    // The ID of a new entity changes when the note is read again, but its number does not.
    const numbers = new Map(tree.entities.map(({ id, number }) => [id, number]));
    // It asks for many drawings, and curves are nothing to it.
    const bare = { ...tree, curves: [] };
    const tidied = tidy((places) => draw(bare, heights, places), sizes, root, (way, entity) => drift(way, numbers.get(entity)!));
    if ('refused' in tidied) return tell(tidied.refused);
    const { places, stayed } = tidied;
    const boxes = drawing.shapes.filter(isBox);
    // The root would otherwise not stay, if it only stands in the row of those without a place.
    const moved = boxes.filter(({ id }) => places.has(id) || (id === root && places.size > 0)).map((box) => ({ ...box, ...places.get(box.id) }));
    // An area holds the same entities afterwards; only the author moves them in and out.
    const standing = (at: ReadonlyMap<string, Point>) => new Map(draw(bare, heights, at).shapes.filter(isBox)
      .map((box): [string, Rectangle] => [box.id, { x: box.x, y: box.y, width: sizes.get(box.id)?.width ?? widthOf(box), height: heightOf(box, heights) }]));
    const [before, after] = [standing(new Map()), standing(places)];
    const areas = tree.curves.flatMap((curve) => (curve.kind === 'area' ? [{ curve, ...stretch(curve.points, before, after, curve.nameAt) }] : []));
    if (!moveBoxes(moved, areas.map(({ curve, points, nameAt }) => ({ curve: curve.id, points, ...(nameAt && { nameAt }) })))) return;
    const changed = areas.filter(({ isKept }) => !isKept).map(({ curve }) => (curve.name === '' ? 'an area without a name' : `"${curve.name}"`));
    const lines = [
      ...(places.size === 0 ? ['Everything that can move is tidy already.'] : []),
      ...(stayed > 0 ? [`${stayed} beneath it did not move, because ${stayed === 1 ? 'it also supports' : 'they also support'} something outside the branch.`] : []),
      ...(changed.length > 0 ? [`Not the same entities as before stand in ${changed.join(' and ')}, because the outline finds no way around them.`] : []),
    ];
    if (lines.length > 0) tell(lines.join(' '));
  };

  const onDoubleClick = (event: ReactMouseEvent) => {
    if (isReadOnly || tool !== 'select' || !(event.target as Element).classList.contains('react-flow__pane')) return;
    createAt({ x: event.clientX, y: event.clientY });
  };
  const createAt = (at: Point, role?: Role) => {
    const { x, y } = flow.current!.screenToFlowPosition(at);
    start({ kind: 'new entity', text: '', at: { x: x - BOX_WIDTH / 2, y: y - HEIGHT / 2 }, ...(role !== undefined && { role }) });
  };
  const choose = useLatest(({ does }: Choice, at: Point, shape: string | undefined) => {
    setTold(undefined);
    if (does === undefined) return;
    if ('edit' in does) run(does.edit);
    else if ('create' in does) createAt(at, does.create);
    else if ('tidy' in does) tidyBeneath(shape!);
    else if ('copy' in does) copyParts(partsOf(drawing, selection), does.copy === 'whole');
    else if ('paste' in does) pasteAt(flow.current!.screenToFlowPosition(at));
    else if ('details' in does) setDetails(true);
    else if ('color' in does) setColoring(does.color);
    else if ('name' in does) editText({ kind: 'area', id: does.name, shape: does.name });
    else if ('note' in does) addNote(partsOf(drawing, selection).filter(({ id }) => does.note.includes(id)), () => flow.current!.screenToFlowPosition(at));
    else if ('unknown' in does) run({ name: 'addUnknown', args: { id: newId(), owner: does.unknown } });
    else if ('conflict' in does) run({ name: 'addConflict', args: { id: newId(), entity: does.conflict[0].id, with: does.conflict[1].id } });
    else {
      setArchiving([]);
      setDropping('drop' in does ? does.drop : []);
      setAsked('reserve' in does ? { reserve: does.reserve.id } : 'system' in does ? { system: does.system.map(({ id }) => id) } : undefined);
      if ('relate' in does) relate(does.relate.id, does.as);
      if ('open' in does) void readOthers().then((others) => others && toFrt(others));
    }
  });
  const relate = (entity: Id, as: Kinship) => void readOthers().then((others) => others && setAsked({ relate: entity, as }));
  const toFrt = (others: Others) => {
    const now = others(store.tree);
    const names = frtsFor(store.tree, now).map(now.nameOf);
    if (names.length === 0) tell('There is no other note with an FRT.');
    else if (names.length === 1) onOpenTree?.(names[0]!);
    else setAsked({ open: names });
  };
  const askedId = asked && ('reserve' in asked ? asked.reserve : 'relate' in asked ? asked.relate : undefined);
  const askedAbout = tree.entities.find(({ id }) => id === askedId);
  const named = asked && 'system' in asked ? tree.entities.filter(({ id }) => asked.system.includes(id)) : [];
  const onContextMenu = (event: ReactMouseEvent) => {
    const target = event.target as Element;
    if (!isEditable || target.closest('.react-flow__panel, textarea')) return;
    const at = { x: event.clientX, y: event.clientY };
    const part = partUnder(container.current!, drawing, at, true);
    const isEmpty = part === undefined && target.classList.contains('react-flow__pane');
    if (part?.kind !== 'entity' && part?.kind !== 'note' && part?.kind !== 'mark' && !(part && isCurve(part)) && !isEmpty) return;
    event.preventDefault();
    // What was being typed may change what the menu says.
    finish();
    let choices = forCanvas(store.tree, clip !== undefined && home !== undefined && clip.path !== home.path);
    if (part?.kind === 'mark') {
      setSelection(new Set([part.id]));
      choices = forGroup(store.tree, part.id);
    } else if (part?.kind === 'area' || part?.kind === 'boundary') {
      const isSelected = selection.has(part.id);
      if (!isSelected) setSelection(new Set([part.id]));
      choices = forCurves(store.tree.curves.filter(({ id }) => (isSelected ? selection.has(id) : id === part.id)));
    } else if (part?.kind === 'entity' || part?.kind === 'note') {
      const isSelected = selection.has(part.shape);
      if (!isSelected) setSelection(new Set([part.shape]));
      const chosen = new Set((isSelected ? partsOf(drawing, selection) : [part]).map(({ id }) => id));
      const entities = store.tree.entities.filter(({ id }) => chosen.has(id));
      const notes = store.tree.notes.filter(({ id }) => chosen.has(id));
      choices = [...forNotes(notes, entities), ...(part.kind === 'entity' ? forEntities(store.tree, entities, today()) : [])].filter(({ section }) => section !== 'copy' || home !== undefined);
    }
    if (choices.length === 0) return;
    onMenu(choices.map((choice) => ({ ...choice, choose: () => choose(choice, at, part && 'shape' in part ? part.shape : undefined) })), event.nativeEvent);
  };
  /** With the arrow tool, an arrow starts anywhere on an entity. */
  const onPointerDown = (event: ReactPointerEvent) => {
    // The panel may turn to another entity before its field says that it was left.
    if ((event.target as Element).closest('.ltp-details, .ltp-system') === null) keepDetails();
    // On a Mac this is a right click, although it says that the left button is down.
    if (event.button === 0 && event.ctrlKey && isMac) return event.stopPropagation();
    if (tool === 'line' && event.button === 0) {
      if ((event.target as Element).closest('.react-flow__panel, textarea') !== null) return;
      const from = { x: event.clientX, y: event.clientY };
      if (open.current !== undefined) finish();
      // Whoever draws with a pen lifts it where the next point is to be.
      grasp(event, followStroke, (at) => stroked.current && addToStroke(at), () => {});
      addToStroke(from);
      return;
    }
    if (tool !== 'arrow') return;
    const part = partUnder(container.current!, drawing, { x: event.clientX, y: event.clientY });
    if (part?.kind !== 'entity') return;
    const shape = drawing.shapes.find(({ id }) => id === part.shape)!;
    hold(event, { kind: 'new', from: part.id, fixed: drawing.isSideways ? { x: shape.x, y: shape.y + heightOf(shape, heights) / 2 } : { x: shape.x + widthOf(shape) / 2, y: shape.y } });
  };

  const canvas = (
    <ReactFlow<ShapeNode, LineEdge>
      ref={container}
      id={id}
      className={`ltp-tree ltp-of-${tree.kind} ltp-tool-${tool} ${marks ? 'ltp-picture' : ''}`}
      nodes={nodes}
      edges={edges}
      nodeTypes={nodeTypes}
      edgeTypes={edgeTypes}
      onInit={(instance) => {
        flow.current = instance;
        const { awaited } = controls;
        controls.awaited = undefined;
        if (awaited !== undefined) controls.visit(awaited);
      }}
      onNodesChange={onNodesChange}
      onEdgesChange={onEdgesChange}
      onNodeDragStop={onNodeDragStop}
      onNodeDoubleClick={(_, { data: { shape } }) => {
        if (isEditable && 'of' in shape) editText({ kind: shape.kind, id: shape.of, shape: shape.id });
        else if (isEditable && shape.kind === 'area') editText({ kind: 'area', id: shape.id, shape: shape.id });
      }}
      {...(picking && {
        onNodeClick: ({ target }: ReactMouseEvent, { data: { shape } }: ShapeNode) => {
          if (shape.kind === 'entity' && (target as Element).closest('button, .ltp-notes') === null) picking.onPick(shape.of);
        },
        fitViewOptions: { nodes: [...selection].map((id) => ({ id })), maxZoom: PICKING_ZOOM },
      })}
      onSelectionStart={() => { isBoxing.current = true; }}
      onSelectionEnd={() => { isBoxing.current = false; }}
      onDoubleClick={onDoubleClick}
      onContextMenu={onContextMenu}
      onPointerDownCapture={onPointerDown}
      onPointerMove={({ clientX: x, clientY: y }) => {
        pointer.current = { x, y };
        followStroke({ x, y });
      }}
      nodesDraggable={isEditable}
      nodesConnectable={false}
      nodesFocusable={false}
      edgesFocusable={false}
      edgesReconnectable={false}
      zIndexMode={keepsPlanes ? 'manual' : 'basic'}
      elementsSelectable={!isReadOnly && tool !== 'pan'}
      disableKeyboardA11y
      deleteKeyCode={null}
      selectionKeyCode={null}
      multiSelectionKeyCode="Shift"
      selectionOnDrag={isEditable}
      panOnDrag={isReadOnly || tool === 'pan' ? true : [1]}
      panOnScroll
      zoomOnDoubleClick={false}
      minZoom={LEAST_ZOOM}
      maxZoom={2}
      fitView={isFitted && !isStill}
      {...(view && { viewport: view })}
      proOptions={WITHOUT_NAME}
    >
      {!isStill && <ViewControls showInteractive={false} onFitView={() => fit()} />}
      <ViewportPortal>
        {marks && wordsBetween(drawing.lines, marks).map(({ word, x, y }, i) => (
          <div key={i} className="ltp-tag ltp-between ltp-tone-gone" style={{ transform: `translate(-50%, -50%) translate(${x}px, ${y}px)` }}>{word}</div>
        ))}
        {stroke && <Drawn stroke={stroke} />}
        {bendable && (
          <Bends
            curve={bendable}
            onHold={(event, index, isNew) => bend(event, bendable, index, isNew)}
            onRemove={(index) => run({ name: 'setPoints', args: { curve: bendable.id, points: bendable.points.filter((_, i) => i !== index) } })}
          />
        )}
        {arrow && <ArrowPreview arrow={arrow} isSideways={drawing.isSideways} />}
        {typing && !('shape' in typing) && <Pending key={`${typing.kind} ${typing.at.x} ${typing.at.y}`} kind={tree.kind} typing={typing} drawing={drawing} actions={actions} />}
      </ViewportPortal>
      {!isReadOnly && (
        <Panel position="top-left" className="ltp-corner">
          <Tools
            kind={tree.kind}
            tool={tool}
            onChoose={(next) => {
              endStroke();
              setTool(next);
            }}
          />
          {styled.length > 0 && (
            <Styling
              colorings={[
                { purpose: 'stroke', color: common(styled, 'stroke'), custom: customIn(tree.curves, 'stroke'), onChoose: (stroke) => changeLook({ stroke }) },
                ...(colored.length === 0 ? [] : [{
                  purpose: 'background' as const,
                  color: common(colored, 'color'),
                  custom: customIn(tree.curves, 'background'),
                  onChoose: (color: Color) => {
                    const areas = colored.filter((area) => area.color !== color).map(({ id }) => id);
                    if (areas.length > 0) run({ name: 'setAreaColors', args: { areas, color } });
                  },
                }]),
              ]}
              common={{ fill: common(colored, 'fill'), width: common(styled, 'width'), style: common(styled, 'style'), opacity: common(styled, 'opacity') }}
              canFill={colored.some(({ color }) => color !== 'transparent')}
              isMac={isMac}
              open={coloring}
              onOpen={setColoring}
              onFill={(fill) => {
                setLastLook({ ...lastLook, fill });
                const areas = colored.filter((area) => area.fill !== fill).map(({ id }) => id);
                if (areas.length > 0) run({ name: 'setAreaFills', args: { areas, fill } });
              }}
              onLook={changeLook}
              onFade={setFaded}
            />
          )}
        </Panel>
      )}
      {!picking && !isStill && !marks && (
        <Panel position="top-right" className={`ltp-side ${isAsking || isDetailing || isRecalling || isDefining ? 'ltp-wide' : ''}`}>
          {searching && (
            <Search
              count={searching.found.length}
              at={searching.at}
              onQuery={(query) => showResult({ found: search(tree, query), at: 0 })}
              onStep={(by) => {
                const { found, at } = searching;
                if (found.length > 0) showResult({ found, at: (at + by + found.length) % found.length });
              }}
              onClose={() => setSearching(undefined)}
            />
          )}
          {isDetailing && (!isReadOnly || link !== undefined || round !== undefined) && (
            <div
              className="ltp-panel ltp-list ltp-details"
              role="region"
              aria-label="Details"
              onKeyDown={(event) => {
                if (event.key !== 'Escape') return;
                event.stopPropagation();
                setDetails(false);
              }}
            >
              <header>
                <strong>{closing !== undefined ? LOOP_NAMES[closing.loop!] : link !== undefined ? `Assumptions: ${link.entity.number} ${link.kind} ${link.other.number}` : only === undefined ? 'Details' : `Details of ${only.number}`}</strong>
                <button type="button" aria-label="Close details" onClick={() => setDetails(false)}>✕</button>
              </header>
              <div className="ltp-page">
                {closing !== undefined && round !== undefined ? (
                  <Reading key={closing.id} closing={closing.id} round={round} unkept={unkept} onRun={isReadOnly ? undefined : run} />
                ) : link !== undefined ? (
                  <ShownContext value={shown}>
                    <Assumptions
                      key={link.on.id}
                      link={link}
                      unkept={unkept}
                      onRun={isReadOnly ? undefined : run}
                      onInject={(on, assumption, text) => run(inject(drawing, heights, on, assumption, text, newId))}
                    />
                  </ShownContext>
                ) : only === undefined ? <p className="ltp-hint">{tree.kind === 'ec' ? 'Select a single entity, arrow or conflict.' : 'Select a single entity.'}</p> : (
                  <ShownContext value={shown}>
                    <Details
                      key={only.id}
                      entity={only}
                      others={left.others}
                      unkept={unkept}
                      listNotes={listNotes}
                      onRun={run}
                      onRelate={(as) => {
                        setArchiving([]);
                        setDropping([]);
                        relate(only.id, as);
                      }}
                      onFollow={onFollow}
                      onOpen={onOpen}
                    />
                  </ShownContext>
                )}
              </div>
            </div>
          )}
          {isAsking && (
            <div className="ltp-panel ltp-list ltp-questions" role="region" aria-label="Questions">
              <header>
                <strong>Questions</strong>
                <button type="button" aria-label="Close questions" onClick={toggleQuestions}>✕</button>
              </header>
              <ShownContext value={shown}>
                <Questions
                  {...left}
                  onRemove={isReadOnly ? undefined : ({ id: entity }, reservation) => run({ name: 'removeReservation', args: { entity, reservation } })}
                  onRenumber={isReadOnly ? undefined : ({ id: note }) => run({ name: 'renumberNote', args: { note } })}
                  onDismiss={isReadOnly ? undefined : ({ id: entity }, question) => run({ name: 'dismissQuestion', args: { entity, question } })}
                />
              </ShownContext>
            </div>
          )}
          {isRecalling && (
            <div
              className="ltp-panel ltp-list ltp-archive"
              role="region"
              aria-label="Archive"
              onKeyDown={(event) => {
                if (event.key !== 'Escape') return;
                event.stopPropagation();
                setIsRecalling(false);
              }}
            >
              <header>
                <strong>Archive</strong>
                <button type="button" aria-label="Close archive" onClick={() => setIsRecalling(false)}>✕</button>
              </header>
              <ShownContext value={shown}>
                <Archive
                  onRestore={isReadOnly ? undefined : bringBack}
                  onDelete={isReadOnly ? undefined : ({ id }) => run({ name: 'deleteEntities', args: { entities: [id] } })}
                  onFollow={onFollow}
                />
              </ShownContext>
            </div>
          )}
          {isDefining && (
            <div
              className="ltp-panel ltp-list ltp-system"
              role="region"
              aria-label="System definition"
              onKeyDown={(event) => {
                if (event.key !== 'Escape') return;
                event.stopPropagation();
                defineSystem(false);
              }}
            >
              <header>
                <strong>System definition</strong>
                <button type="button" aria-label="Close the system definition" onClick={() => defineSystem(false)}>✕</button>
              </header>
              <div className="ltp-page">
                <ShownContext value={shown}><Zones unkept={unkept} onRun={isReadOnly ? undefined : run} /></ShownContext>
              </div>
            </div>
          )}
          <span className="ltp-buttons">
            {isGoalTree && !isDefining && <button type="button" title="What the owner of the system controls, influences or only finds given (S)" onClick={() => defineSystem(true)}>System</button>}
            {!isReadOnly && !isDetailing && <button type="button" title={`${tree.kind === 'ec' ? 'Assumptions, reservations' : 'Reservations'}, owner, due date, links and relations (I)`} onClick={() => setDetails(true)}>Details</button>}
            {!isAsking && <button type="button" title="What is unfinished or doubtful (Q)" onClick={toggleQuestions}>Questions</button>}
            {!isRecalling && <button type="button" title="What was taken off the drawing (E)" onClick={() => setIsRecalling(true)}>Archive</button>}
          </span>
        </Panel>
      )}
      {archiving.length > 0 && (
        <Panel position="top-center">
          <Outcome
            key={archiving.map(({ id }) => id).join(' ')}
            tree={tree}
            entities={archiving}
            onArchive={(outcome, effects) => {
              setArchiving([]);
              const isDone = archiving.map(({ id }) => run({ name: 'archiveEntity', args: { entity: id, ...(outcome && { state: { ...outcome, date: today() } }) } }));
              // The effects were chosen on the understanding that all of these are dropped.
              if (effects.length > 0 && isDone.every(Boolean)) run(dropWith(effects, outcome?.reason ?? '', today()));
            }}
            onDelete={() => {
              setArchiving([]);
              run({ name: 'deleteEntities', args: { entities: archiving.map(({ id }) => id) } });
            }}
            onClose={() => setArchiving([])}
          />
        </Panel>
      )}
      {dropping.length > 0 && (
        <Panel position="top-center">
          <Dropping
            key={dropping.map(({ id }) => id).join(' ')}
            tree={tree}
            entities={dropping}
            onDrop={(reason, effects, value) => {
              setDropping([]);
              run(dropWith([...dropping, ...effects], reason, today(), value));
            }}
            onClose={() => setDropping([])}
          />
        </Panel>
      )}
      {asked && (
        <Panel position="top-center" className="ltp-asked">
          {'reserve' in asked && askedAbout && (
            <Reserving
              key={askedAbout.id}
              entity={askedAbout}
              onReserve={(reservation) => {
                if (run({ name: 'addReservation', args: { entity: askedAbout.id, reservation } })) setAsked(undefined);
              }}
              onClose={() => setAsked(undefined)}
            />
          )}
          {named.length > 0 && (
            <Naming
              entities={named}
              onName={(system) => {
                if (run({ name: 'setSystems', args: { entities: named.map(({ id }) => id), system } })) setAsked(undefined);
              }}
              onClose={() => setAsked(undefined)}
            />
          )}
          {'relate' in asked && askedAbout && others && (
            <Relating
              key={`${asked.as} ${askedAbout.id}`}
              tree={tree}
              others={others}
              entity={askedAbout}
              kinship={asked.as}
              onRelate={(to) => {
                if (run({ name: 'addRelation', args: { id: newId(), entity: askedAbout.id, kind: asked.as, to } })) setAsked(undefined);
              }}
              onClose={() => setAsked(undefined)}
            />
          )}
          {'open' in asked && (
            <Opening
              names={asked.open}
              onOpen={(name) => {
                setAsked(undefined);
                onOpenTree?.(name);
              }}
              onClose={() => setAsked(undefined)}
            />
          )}
        </Panel>
      )}
      {told && !arrow && <div className={`ltp-told ${told.isNews ? 'ltp-news' : ''}`} role="status" style={{ left: told.at.x, top: told.at.y }}>{told.text}</div>}
    </ReactFlow>
  );
  // React Flow always takes the whole size of what it stands in.
  return isStill ? <div className="ltp-still" style={{ '--ltp-width': width + 2 * AROUND, '--ltp-height': height + 2 * AROUND } as CSSProperties}>{canvas}</div> : canvas;
}

function ArrowPreview({ arrow: { held, pointer, refused }, isSideways }: { arrow: Arrow; isSideways: boolean | undefined }) {
  const isStart = held.kind === 'end' && held.end === 'cause';
  return (
    <>
      <Preview start={isStart ? pointer : held.fixed} end={isStart ? held.fixed : pointer} isSideways={isSideways} isRefused={refused !== undefined} />
      {refused !== undefined && <div className="ltp-told" style={{ left: pointer.x, top: pointer.y }}>{refused}</div>}
    </>
  );
}

/** A text box for something that is not in the tree yet, or that has no box of its own. */
function Pending({ kind: treeKind, typing, drawing, actions }: { kind: TreeKind; typing: Typing; drawing: Drawing; actions: Actions }) {
  const { at, kind, text } = typing;
  const isEntity = kind === 'new entity';
  const role = isEntity ? typing.role : undefined;
  const boxOf = (id: Id | undefined) => drawing.shapes.find((shape) => id !== undefined && (shape.id === id || ('of' in shape && shape.of === id)));
  const cause = isEntity ? boxOf(typing.cause) : undefined;
  const effect = isEntity ? boxOf(typing.causeOf) : undefined;
  const middle = (shape: Shape) => shape.x + widthOf(shape) / 2;
  const bottom = (shape: Shape) => drawing.lines.find(({ to }) => to === shape.id)?.end.y ?? shape.y + heightOf(shape, new Map());
  const center = (shape: Shape) => shape.y + heightOf(shape, new Map()) / 2;
  const [height, setHeight] = useState(HEIGHT);
  const measure = useCallback((element: HTMLElement | null) => {
    if (element === null) return undefined;
    const observer = new ResizeObserver(() => setHeight(element.offsetHeight));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  // The new box is as high as its text, which is not known yet.
  const own = at.y + HEIGHT / 4;
  return (
    <>
      {cause && (drawing.isSideways
        ? <Preview start={{ x: cause.x, y: center(cause) }} end={{ x: at.x + BOX_WIDTH, y: own }} isSideways />
        : <Preview start={{ x: middle(cause), y: cause.y }} end={{ x: at.x + BOX_WIDTH / 2, y: at.y + HEIGHT / 2 }} />)}
      {effect && (drawing.isSideways
        ? <Preview start={{ x: at.x, y: own }} end={{ x: effect.x + widthOf(effect), y: center(effect) }} isSideways />
        : <Preview start={{ x: at.x + BOX_WIDTH / 2, y: at.y }} end={{ x: middle(effect), y: bottom(effect) }} />)}
      <div ref={measure} className={`ltp-pending ${isEntity ? `ltp-entity ltp-role-${(role ?? 'none').toLowerCase()}` : 'ltp-note'} ltp-selected`} style={{ left: at.x, top: at.y, ...(isEntity && { width: BOX_WIDTH }) }}>
        {isEntity && <Frame path={boxPath(BOX_WIDTH, height, radiusOf(treeKind))} of="pending" />}
        {role !== undefined && <div className="ltp-number">{role}</div>}
        <Editor text={text} label={isEntity ? 'Text of the new entity' : 'Note'} actions={actions} />
      </div>
    </>
  );
}

/** What all of the items have in this place, or nothing if they differ. */
function common<Item, Key extends keyof Item>(items: readonly Item[], key: Key): Item[Key] | undefined {
  return items.every((item) => item[key] === items[0]![key]) ? items[0]?.[key] : undefined;
}

/** The latest version of a function, for listeners that outlast the drawing they were made in. */
function useLatest<Args extends unknown[]>(callback: (...args: Args) => void): (...args: Args) => void {
  const latest = useRef(callback);
  useLayoutEffect(() => {
    latest.current = callback;
  });
  return useCallback((...args: Args) => latest.current(...args), []);
}

/** The items, with the same objects as before for those that say the same, so that React Flow leaves them alone. */
function useKept<Item extends { id: string }>(items: Item[]): Item[] {
  const kept = useRef(new Map<string, Item>());
  return useMemo(() => {
    const next = items.map((item) => {
      const before = kept.current.get(item.id);
      return before !== undefined && equal(before, item) ? before : item;
    });
    kept.current = new Map(next.map((item) => [item.id, item]));
    return next;
  }, [items]);
}

/** What was not composed was added by hand to explain it, and is not faded. */
const toneIn = ({ relations }: Marks, composed: ReadonlySet<Id>, id: Id) => relations.get(id) ?? (composed.has(id) ? 'same' : undefined);

const newId = (): Id => crypto.randomUUID();
