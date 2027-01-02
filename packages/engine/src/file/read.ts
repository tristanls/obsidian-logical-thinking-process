import { nameByContent } from '../identity.ts';
import { ORDER } from '../lines.ts';
import type { Place } from '../lines.ts';
import { DISMISSIBLE, FILLS, entity as newEntity, inFileOrder, isNecessity, ROLES, STROKE_STYLES, STROKE_WIDTHS, tree as newTree, USUAL_LOOK, ZONES } from '../model.ts';
import type { Assumption, Cause, Curve, Elsewhere, Entity, Fill, FreeNote, Id, Look, Note, Relation, State, StrokeStyle, StrokeWidth, Tree, TreeKind, Unread, Zone, ZoneList } from '../model.ts';
import { dedent, isBlank, outline } from './outline.ts';
import type { Element, Item } from './outline.ts';
import { CITING, FORMAT, ZONE_HEADINGS } from './write.ts';

export type ReadResult = { ok: true; tree: Tree; problems: Problem[] } | { ok: false; reason: string };

/** Something the author should know about a line; the tree is usable all the same. */
export interface Problem {
  kind:
    /** The line is not understood, and is kept as it is. */
    | 'unread'
    /** The line cites an entity that is not in the file, and is kept as it is. */
    | 'unknown entity'
    | 'repeated number'
    /** The number and the block ID differ; the number is used. */
    | 'number mismatch'
    /** A counter in the header is missing its value or behind the numbers in use; it is moved forward. */
    | 'counter';
  /** Counted from 1. */
  line: number;
  text: string;
}

type SectionName = 'entities' | 'notes' | 'archive' | Zone;

const NUMBER = 'i?[1-9]\\d{0,8}';
const entityOf = (kind: TreeKind) => new RegExp(`^(?:(${ROLES[kind].join('|')}) )?(${NUMBER})(?: (.*))? \\^(\\S+)$`, 's');
const ENTITY: Record<TreeKind, RegExp> = { crt: entityOf('crt'), frt: entityOf('frt'), goal: entityOf('goal'), prt: entityOf('prt'), ec: entityOf('ec') };
const FREE_NOTE = /^(n[1-9]\d{0,8})(?: (.*))? \^(\S+)$/s;
const ELSEWHERE = new RegExp(`^\\[\\[([^\\]|#]+)#\\^(${NUMBER})\\]\\]$`);
const STATE = /^(holds|planned|dropped|not needed)(?: (\d{4}-\d{2}-\d{2}))?(?: by ([^:]+))?(?:: (.+))?$/s;
const POSITION = /^([in]?[1-9]\d{0,8}) (-?\d{1,9}) (-?\d{1,9})$/;
const POINT = '-?\\d{1,9},-?\\d{1,9}';
const CODE = 'transparent|#[\\da-f]{8}|#[\\da-f]{6}';
const LOOK = `(?: (${CODE})-line)?(?: (${STROKE_WIDTHS.join('|')})-line)?(?: (${STROKE_STYLES.join('|')})-line)?(?: (100|[1-9]?\\d)%)?`;
/** What the first files with areas say in place of a code. */
const NAMED_COLORS: Record<string, string> = { green: '#b2f2bb', blue: '#a5d8ff', red: '#ffc9c9', yellow: '#ffec99', purple: '#d0bfff', gray: '#e9ecef' };
const AREA = new RegExp(`^area (${Object.keys(NAMED_COLORS).join('|')}|${CODE})(?: (${FILLS.join('|')}))?${LOOK}(?: name-at (${POINT}))? (${POINT}(?: ${POINT}){2,})(?:: (.+))?$`, 's');
const BOUNDARY = new RegExp(`^boundary${LOOK} (${POINT}(?: ${POINT})+)$`);

export function readTree(text: string): ReadResult {
  const lines = text.replace(/^\uFEFF/, '').replaceAll('\r\n', '\n').split('\n');
  const header = readHeader(lines);
  if (typeof header === 'string') return { ok: false, reason: header };

  const problems: Problem[] = [];
  const missing: string[] = [];
  const report = (kind: Problem['kind'], line: number) => {
    const text = lines[line]!.trim();
    problems.push({ kind, line: line + 1, text });
    if (kind === 'unknown entity') missing.push(text.split(/\s+/).find((word) => /^[in]?\d+$/.test(word))!);
  };

  const parts = split(lines, header.end, header.kind);
  const ids = new Map<Element, Id>();
  const byNumber = new Map<string, Id>();
  const identify = (elements: Element[], pattern: RegExp, group: number) => {
    const seen = new Map<string, number>();
    for (const element of elements) {
      const match = element.kind === 'item' ? pattern.exec(element.content.trimEnd()) : null;
      if (match === null) continue;
      const number = match[group]!;
      let count = seen.get(number) ?? (byNumber.has(number) ? 1 : 0);
      seen.set(number, ++count);
      const id = count === 1 ? number : `${number}~${count}`;
      if (count === 1) byNumber.set(number, id);
      else report('repeated number', element.start);
      if (match.at(-1) !== number) report('number mismatch', element.start);
      ids.set(element, id);
    }
  };
  identify([...parts.entities, ...parts.archive], ENTITY[header.kind], 2);
  identify(parts.notes, FREE_NOTE, 1);

  const reader = new Reader(header.kind, lines, ids, byNumber, report);
  const entities = reader.entities(parts.entities);
  const notes = reader.freeNotes(parts.notes);
  const archive = reader.entities(parts.archive);

  const tree = newTree({
    kind: header.kind,
    title: parts.title,
    entities: entities.read,
    archive: archive.read,
    notes: notes.read,
    zones: {
      'span of control': reader.zone(parts['span of control']),
      'sphere of influence': reader.zone(parts['sphere of influence']),
      'external environment': reader.zone(parts['external environment']),
    },
    unread: {
      header: header.unread,
      entities: entities.unread,
      archive: archive.unread,
      notes: notes.unread,
      layout: [],
    },
  });

  // Those that share a number get one place each, before the first of them gets any further one.
  const unplaced = new Map<string, Id[]>();
  for (const { id, number } of [...tree.entities, ...tree.notes]) unplaced.set(number, [...(unplaced.get(number) ?? []), id]);
  for (const line of parts.layout) {
    const curve = readCurve(lines[line]!.trim());
    if (curve !== undefined) {
      tree.curves.push(curve);
      continue;
    }
    const [, number = '', x, y] = POSITION.exec(lines[line]!.trim()) ?? [];
    const of = unplaced.get(number)?.shift() ?? byNumber.get(number);
    if (of === undefined) {
      report(number === '' ? 'unread' : 'unknown entity', line);
      tree.unread.layout.push(lines[line]!.trim());
    } else {
      tree.positions.push({ id: UNNAMED, of, x: Number(x) || 0, y: Number(y) || 0 });
    }
  }
  tree.positions = inFileOrder(tree);

  const counter = (prefix: string, { value, line }: Counter): number => {
    // A missing number counts as used: a new entity must not become the target of an old citation.
    const used = [...tree.entities, ...tree.archive]
      .map(({ number }) => number)
      .concat(missing)
      .filter((number) => /^[in]?/.exec(number)![0] === prefix)
      .map((number) => Number(number.slice(prefix.length)));
    const least = Math.max(0, ...used) + 1;
    if (value !== undefined && value >= least) return value;
    if (line !== undefined) report('counter', line);
    return least;
  };
  tree.next = counter('', header.next);
  tree.nextInjection = counter('i', header.nextInjection);

  problems.sort((a, b) => a.line - b.line);
  return { ok: true, tree: nameByContent(tree), problems };
}

function readCurve(line: string): Curve | undefined {
  const pointsIn = (text: string) => text.split(' ').map((point) => {
    const [x, y] = point.split(',').map((coordinate) => Number(coordinate) || 0) as [number, number];
    return { x, y };
  });
  const look = (stroke: string | undefined, width: string | undefined, style: string | undefined, opacity: string | undefined): Look => ({
    stroke: stroke ?? USUAL_LOOK.stroke,
    width: (width ?? USUAL_LOOK.width) as StrokeWidth,
    style: (style ?? USUAL_LOOK.style) as StrokeStyle,
    opacity: opacity === undefined ? USUAL_LOOK.opacity : Number(opacity),
  });
  const [, color = '', fill = 'hachure', stroke, width, style, opacity, nameAt, around, name = ''] = AREA.exec(line) ?? [];
  if (around !== undefined) return { kind: 'area', id: UNNAMED, name, color: NAMED_COLORS[color] ?? color, fill: fill as Fill, ...(nameAt !== undefined && { nameAt: pointsIn(nameAt)[0]! }), ...look(stroke, width, style, opacity), points: pointsIn(around) };
  const [, inked, wide, styled, faded, along] = BOUNDARY.exec(line) ?? [];
  return along === undefined ? undefined : { kind: 'boundary', id: UNNAMED, ...look(inked, wide, styled, faded), points: pointsIn(along) };
}

interface Counter {
  value?: number;
  line?: number;
}

interface Header {
  kind: Tree['kind'];
  next: Counter;
  nextInjection: Counter;
  unread: string[];
  /** The first line after the header. */
  end: number;
}

/** The header, or why the file is not a tree this version can read. */
function readHeader(lines: string[]): Header | string {
  const end = lines[0]?.trimEnd() === '---' ? lines.findIndex((line, i) => i > 0 && line.trimEnd() === '---') : -1;
  if (end === -1) return 'The file has no front matter.';
  const known = new Map<string, { value: string; line: number }>();
  const unread: string[] = [];
  for (let line = 1; line < end; line++) {
    const [, key, value] = /^(ltp|format|next|next-injection):(.*)$/s.exec(lines[line]!) ?? [];
    if (key === undefined || value === undefined) unread.push(lines[line]!);
    else if (!known.has(key)) known.set(key, { value: value.trim(), line });
  }
  const kind = known.get('ltp')?.value;
  if (kind === undefined) return 'The front matter does not say which kind of tree this is.';
  if (!isKind(kind)) return `Trees of the kind "${kind}" are not supported.`;
  const format = known.get('format')?.value;
  if (format !== String(FORMAT)) return `The file is in format ${format ?? '(none)'}; this version reads ${FORMAT}.`;
  const counter = (key: string): Counter => {
    const found = known.get(key);
    if (found === undefined) return {};
    return /^\d{1,10}$/.test(found.value) ? { value: Number(found.value), line: found.line } : { line: found.line };
  };
  return { kind, next: counter('next'), nextInjection: counter('next-injection'), unread, end: end + 1 };
}

function isKind(kind: string): kind is TreeKind {
  return Object.hasOwn(ROLES, kind);
}

interface Parts extends Record<SectionName, Element[]> {
  title: string;
  /** Indexes of the lines inside the layout block. */
  layout: number[];
}

/** Divides the body at its headings and layout block; a section that occurs twice is joined. */
function split(lines: string[], from: number, kind: TreeKind): Parts {
  const parts: Parts = {
    title: '', entities: [], notes: [], archive: [], layout: [],
    'span of control': [], 'sphere of influence': [], 'external environment': [],
  };
  const headings = new Map<string, SectionName>([
    ['## Notes', 'notes'], ['## Archive', 'archive'],
    ...(kind === 'goal' ? ZONES.map((zone) => [ZONE_HEADINGS[zone], zone] as const) : []),
  ]);
  let section: SectionName = 'entities';
  let start = from;
  const close = (end: number) => {
    parts[section].push(...outline(lines, start, end));
    start = end + 1;
  };
  for (let i = from; i < lines.length; i++) {
    const line = lines[i]!.trimEnd();
    const heading = headings.get(line);
    const title = /^# +(\S.*)$/s.exec(line);
    if (title !== null && parts.title === '') {
      close(i);
      parts.title = title[1]!;
    } else if (heading !== undefined) {
      close(i);
      section = heading;
    } else if (line === '%% ltp-layout') {
      close(i);
      for (i++; i < lines.length && lines[i]!.trimEnd() !== '%%'; i++) if (!isBlank(lines[i]!)) parts.layout.push(i);
      start = i + 1;
    }
  }
  close(lines.length);
  return parts;
}

/** Stands in until the whole tree is read, because a part's ID is made from its content. */
const UNNAMED = '';

type Recognized =
  /** Nothing can be said about the line itself, so what stands beneath it is read as if it stood beside it. */
  | { place: Place; beneath?: Element[] }
  /** The line says word for word what another said before, and is not needed. */
  | { restated: true; beneath: Element[] }
  /** The line says again, in other words, something that can be said once. */
  | { repeats: Place }
  | { problem: 'unread' | 'unknown entity' };

const UNREAD: Recognized = { problem: 'unread' };

class Reader {
  readonly #kind: TreeKind;
  readonly #lines: string[];
  readonly #ids: Map<Element, Id>;
  readonly #byNumber: Map<string, Id>;
  readonly #report: (kind: Problem['kind'], line: number) => void;

  constructor(
    kind: TreeKind,
    lines: string[],
    ids: Map<Element, Id>,
    byNumber: Map<string, Id>,
    report: (kind: Problem['kind'], line: number) => void,
  ) {
    this.#kind = kind;
    this.#lines = lines;
    this.#ids = ids;
    this.#byNumber = byNumber;
    this.#report = report;
  }

  entities(elements: Element[]): { read: Entity[]; unread: Unread[] } {
    const read: Entity[] = [];
    const unread = this.#siblings(elements, 0, (item) => {
      const id = this.#ids.get(item);
      if (id === undefined) return UNREAD;
      read.push(this.#entity(id, item));
      return { place: 'cause' };
    });
    return { read, unread };
  }

  freeNotes(elements: Element[]): { read: FreeNote[]; unread: Unread[] } {
    const read: FreeNote[] = [];
    const unread = this.#siblings(elements, 0, (item) => {
      const id = this.#ids.get(item);
      if (id === undefined) return UNREAD;
      const [, number, first = ''] = FREE_NOTE.exec(item.content.trimEnd())!;
      const about: Id[] = [];
      const lines = this.#text(first, item, (line, index) => {
        const cited = new RegExp(`^\\t- about (${NUMBER})\\s*$`).exec(line)?.[1];
        if (cited === undefined) return false;
        const target = this.#byNumber.get(cited);
        if (target === undefined) this.#report('unknown entity', index);
        else about.push(target);
        return target !== undefined;
      }).split('\n');
      // The writer puts a blank line there that is not part of the text.
      if (lines[1] === '') lines.splice(1, 1);
      read.push({ id, number: number!, text: lines.join('\n'), about });
      return { place: 'note' };
    });
    return { read, unread };
  }

  /** A name beneath another is read as if it stood beside it. */
  zone(elements: Element[]): ZoneList {
    const names: string[] = [];
    const unread = this.#siblings(elements, 0, (item) => {
      const name = item.content.replace(/\s+/g, ' ').trim();
      if (name === '') return UNREAD;
      if (names.includes(name)) return { restated: true, beneath: item.children };
      names.push(name);
      return { place: 'cause', beneath: item.children };
    });
    return { names, unread };
  }

  #entity(id: Id, item: Item): Entity {
    const [, role, number, text = ''] = ENTITY[this.#kind].exec(item.content.trimEnd())!;
    const entity = newEntity({ id, number: number!, text: text.trim() });
    if (role !== undefined) entity.role = role as NonNullable<Entity['role']>;
    entity.unread = this.#siblings(item.children, 1, (child) => this.#aboutEntity(entity, child));
    return entity;
  }

  #aboutEntity(entity: Entity, item: Item): Recognized {
    const content = item.content.trim();
    const beneath = item.children;

    const state = STATE.exec(content);
    if (state !== null && (state[1] !== 'not needed' || isNecessity(this.#kind))) {
      if (entity.state !== undefined) return { repeats: 'state' };
      const [, value, date, by, reason] = state;
      entity.state = { value: value as State['value'] };
      if (date !== undefined) entity.state.date = date;
      if (by !== undefined) entity.state.by = by.trim();
      if (reason !== undefined) entity.state.reason = reason.trim();
      return { place: 'state', beneath };
    }
    if (content === 'draft') {
      if (entity.draft) return { restated: true, beneath };
      entity.draft = true;
      return { place: 'draft', beneath };
    }
    if (content === 'critical cause') {
      if (entity.criticalCause) return { restated: true, beneath };
      entity.criticalCause = true;
      return { place: 'critical cause', beneath };
    }
    if (content === 'schwerpunkt') {
      if (entity.schwerpunkt) return { restated: true, beneath };
      entity.schwerpunkt = true;
      return { place: 'schwerpunkt', beneath };
    }

    if (content === 'serves more') {
      if (entity.servesMore) return { restated: true, beneath };
      entity.servesMore = true;
      return { place: 'serves more', beneath };
    }

    const [, word, rest] =
      /^(same as|mirrors|violates|satisfies|conflicts with|system|owner|due|link|reservation|dismissed|because|requires|blocked by|overcome by) +(\S.*)$/s.exec(content) ?? [];
    if (word === undefined || rest === undefined) return this.#note(entity.notes, item);
    switch (word) {
      case 'same as':
      case 'mirrors':
      case 'violates':
      case 'satisfies': {
        const [, file, number] = ELSEWHERE.exec(rest) ?? [];
        if (file === undefined || number === undefined) return UNREAD;
        const relation: Relation<Elsewhere> = { id: UNNAMED, to: { file, number }, ...this.#beneath(item) };
        (word === 'same as' ? entity.sameAs : entity[word]).push(relation);
        return { place: word };
      }
      case 'conflicts with': {
        const to = this.#cited(rest);
        if (typeof to !== 'string') return to;
        entity.conflictsWith.push({ id: UNNAMED, to, ...this.#assumed(item) });
        return { place: word };
      }
      case 'system':
        if (entity.system !== undefined) return { repeats: word };
        entity.system = rest;
        return { place: word, beneath };
      case 'owner':
        if (entity.owner !== undefined) return { repeats: word };
        entity.owner = rest;
        return { place: word, beneath };
      case 'due':
        if (!/^\d{4}-\d{2}-\d{2}$/.test(rest)) return UNREAD;
        if (entity.due !== undefined) return { repeats: word };
        entity.due = rest;
        return { place: word, beneath };
      case 'link':
        entity.links.push(rest);
        return { place: word, beneath };
      case 'reservation':
        entity.reservations.push(rest);
        return { place: word, beneath };
      case 'dismissed': {
        const question = DISMISSIBLE.find((known) => known === rest);
        if (question === undefined) return UNREAD;
        if (entity.dismissed.includes(question)) return { restated: true, beneath };
        entity.dismissed.push(question);
        return { place: word, beneath };
      }
      default:
        // Which of the words it is follows from the roles, so the writer puts it right.
        if (!CITING[this.#kind].some((one) => one === word)) return UNREAD;
        return this.#cause(entity.causes, rest, item);
    }
  }

  #cause(into: Cause[], content: string, item: Item): Recognized {
    // Where everything required is needed, there are no groups.
    if (isNecessity(this.#kind)) {
      const entity = this.#cited(content);
      if (typeof entity !== 'string') return entity;
      into.push({ kind: 'entity', id: UNNAMED, entity, ...this.#assumed(item) });
    } else if (content === '?') {
      into.push({ kind: 'unknown', id: UNNAMED, ...this.#beneath(item) });
    } else if (content === 'all of' || content === 'partly') {
      const members: Cause[] = [];
      const notes: Note[] = [];
      const unread = this.#siblings(item.children, 1, (child) =>
        this.#isNote(child) ? this.#note(notes, child) : this.#cause(members, child.content.trim(), child),
      );
      into.push({ kind: content, id: UNNAMED, members, notes, unread });
    } else {
      const entity = this.#cited(content);
      if (typeof entity !== 'string') return entity;
      into.push({ kind: 'entity', id: UNNAMED, entity, ...this.#beneath(item) });
    }
    return { place: 'cause' };
  }

  #cited(content: string): Id | Recognized {
    if (!new RegExp(`^${NUMBER}$`).test(content)) return UNREAD;
    return this.#byNumber.get(content) ?? { problem: 'unknown entity' };
  }

  /** What may stand beneath any cause or relation. */
  #beneath(item: Item): { notes: Note[]; unread: Unread[] } {
    const notes: Note[] = [];
    const unread = this.#siblings(item.children, 1, (child) => this.#note(notes, child));
    return { notes, unread };
  }

  /** What may stand beneath an arrow or a conflict, which in an Evaporating Cloud also has assumptions. */
  #assumed(item: Item): { assumptions?: Assumption[]; notes: Note[]; unread: Unread[] } {
    if (this.#kind !== 'ec') return this.#beneath(item);
    const assumptions: Assumption[] = [];
    const notes: Note[] = [];
    const unread = this.#siblings(item.children, 1, (child) => {
      const text = /^assuming +(\S.*)$/s.exec(child.content.trim())?.[1];
      if (text === undefined) return this.#note(notes, child);
      const brokenBy: Relation<Id>[] = [];
      const unread = this.#siblings(child.children, 1, (one) => {
        const injection = /^broken by +(i.*)$/s.exec(one.content.trim())?.[1];
        const to = injection === undefined ? UNREAD : this.#cited(injection);
        if (typeof to !== 'string') return to;
        brokenBy.push({ id: UNNAMED, to, ...this.#beneath(one) });
        return { place: 'cause' };
      });
      assumptions.push({ id: UNNAMED, text, brokenBy, unread });
      return { place: 'cause' };
    });
    return { ...(assumptions.length > 0 && { assumptions }), notes, unread };
  }

  #isNote(item: Item): boolean {
    return /^note( |$)/.test(item.content);
  }

  #note(into: Note[], item: Item): Recognized {
    if (!this.#isNote(item)) return UNREAD;
    into.push({ id: UNNAMED, text: this.#text(item.content.slice('note '.length), item) });
    return { place: 'note' };
  }

  /** Everything beneath the item is Markdown of the note, except the lines that `skip` takes. */
  #text(first: string, item: Item, skip: (line: string, index: number) => boolean = () => false): string {
    const text = [isBlank(first) ? '' : first];
    for (let i = item.start + 1; i < item.end; i++) {
      const line = dedent(this.#lines[i]!, item.indent);
      if (!skip(line, i)) text.push(dedent(line, 2));
    }
    return text.join('\n').replace(/\n+$/, '');
  }

  /**
   * Reads the children of one owner and returns the lines that `recognize` did not take.
   * Each stays with the recognized line it followed, wherever that line is written.
   */
  #siblings(elements: Element[], depth: 0 | 1, recognize: (item: Item) => Recognized): Unread[] {
    const places: Place[] = [];
    const kept = new Map<number, { lines: string[]; last: Element }>();

    const keep = (element: Element, anchor: number, tabs: number) => {
      const chunk = kept.get(anchor);
      if (chunk === undefined) {
        kept.set(anchor, { lines: this.#kept(element, tabs, anchor === -1), last: element });
      } else {
        for (let i = chunk.last.end; i < element.start && isBlank(this.#lines[i]!); i++) chunk.lines.push('');
        chunk.lines.push(...this.#kept(element, tabs, chunk.last.kind === 'text'));
        chunk.last = element;
      }
    };

    const waiting = [...elements];
    for (let element = waiting.shift(); element !== undefined; element = waiting.shift()) {
      const found = element.kind === 'item' ? recognize(element) : UNREAD;
      if ('problem' in found) {
        this.#report(found.problem, element.start);
        keep(element, places.length - 1, depth);
      } else if ('repeats' in found) {
        this.#report('unread', element.start);
        keep(element, places.indexOf(found.repeats), depth);
      } else {
        if ('place' in found) places.push(found.place);
        waiting.unshift(...(found.beneath ?? []));
      }
    }

    const written = places.map((_, i) => i).sort((a, b) => ORDER.indexOf(places[a]!) - ORDER.indexOf(places[b]!));
    return [...kept]
      .map(([anchor, { lines }]) => ({ at: written.indexOf(anchor) + 1, lines }))
      .sort((a, b) => a.at - b.at);
  }

  /** The lines of an element nobody recognized, indented by `tabs` relative to its owner. */
  #kept(element: Element, tabs: number, verbatim: boolean): string[] {
    const lines = this.#lines.slice(element.start, element.end);
    if (element.kind === 'item') {
      return lines.map((line) => dedent(line, element.indent)).map((line) => (line === '' ? '' : '\t'.repeat(tabs) + line));
    }
    if (tabs === 0) return verbatim ? lines : lines.map((line) => line.trimStart());
    return lines.map((line) => `${'\t'.repeat(tabs - 1)}  ${line.trimStart()}`);
  }
}
