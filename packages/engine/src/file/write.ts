import { inFileOrder, ROLES, USUAL_LOOK, ZONES } from '../model.ts';
import { ORDER } from '../lines.ts';
import type { Place } from '../lines.ts';
import type { Assumption, Cause, Curve, Elsewhere, Entity, FreeNote, Id, Note, Relation, Role, State, Tree, TreeKind, Unread, Zone } from '../model.ts';
import { isBlank } from './outline.ts';

export const FORMAT = 1;

/** Only a Goal Tree has these. */
export const ZONE_HEADINGS: Record<Zone, string> = {
  'span of control': '## Span of control',
  'sphere of influence': '## Sphere of influence',
  'external environment': '## External environment',
};

/** What a line that cites an entity beneath begins with in each kind of tree. */
export const CITING = {
  crt: ['because'],
  frt: ['because'],
  goal: ['requires'],
  prt: ['requires', 'blocked by', 'overcome by'],
  ec: ['requires'],
} as const satisfies Record<TreeKind, readonly string[]>;

type Lines = string[];

export function writeTree(tree: Tree): string {
  const numbers = new Map<Id, string>();
  for (const { id, number } of [...tree.entities, ...tree.archive, ...tree.notes]) numbers.set(id, number);
  const numberOf = (id: Id): string => {
    const number = numbers.get(id);
    if (number === undefined) throw new Error(`The tree cites ${id}, which is not in it.`);
    return number;
  };

  const roles = new Map([...tree.entities, ...tree.archive].map(({ id, role }) => [id, role]));
  const entities = (all: Entity[], unread: Unread[]) =>
    section(
      all.map((entity) => writeEntity(entity, (cause) => wordOf(tree.kind, entity.role, cause.kind === 'entity' ? roles.get(cause.entity) : undefined), numberOf)),
      unread,
    );
  const layout = inFileOrder(tree)
    .map(({ of, x, y }) => `${numberOf(of)} ${x} ${y}`)
    .concat(tree.curves.map(writeCurve), tree.unread.layout);

  return (
    [
      [
        '---',
        `ltp: ${tree.kind}`,
        `format: ${FORMAT}`,
        `next: ${tree.next}`,
        ...(!ROLES[tree.kind].includes('INJECTION') && tree.nextInjection === 1 ? [] : [`next-injection: ${tree.nextInjection}`]),
        ...tree.unread.header,
        '---',
      ],
      tree.title === '' ? [] : [`# ${tree.title}`],
      entities(tree.entities, tree.unread.entities),
      ...ZONES.map((zone) => {
        const { names, unread } = tree.zones[zone];
        return headed(ZONE_HEADINGS[zone], section(names.map((name) => item(name)), unread));
      }),
      headed('## Notes', section(tree.notes.map((note) => writeFreeNote(note, numberOf)), tree.unread.notes)),
      headed('## Archive', entities(tree.archive, tree.unread.archive)),
      layout.length === 0 ? [] : ['%% ltp-layout', ...layout, '%%'],
    ]
      .filter((part) => part.length > 0)
      .map((part) => part.join('\n'))
      .join('\n\n') + '\n'
  );
}

function writeCurve(curve: Curve): string {
  const points = curve.points.map(({ x, y }) => `${x},${y}`).join(' ');
  const { stroke, width, style, opacity } = curve;
  // An area can be solid too, so what is said of the line names it.
  const look = [
    ...(stroke === USUAL_LOOK.stroke ? [] : [`${stroke}-line`]),
    ...(width === USUAL_LOOK.width ? [] : [`${width}-line`]),
    ...(style === USUAL_LOOK.style ? [] : [`${style}-line`]),
    ...(opacity === USUAL_LOOK.opacity ? [] : [`${opacity}%`]),
  ];
  if (curve.kind === 'boundary') return ['boundary', ...look, points].join(' ');
  return `${['area', curve.color, ...(curve.fill === 'hachure' ? [] : [curve.fill]), ...look, ...(curve.nameAt === undefined ? [] : [`name-at ${curve.nameAt.x},${curve.nameAt.y}`]), points].join(' ')}${curve.name === '' ? '' : `: ${curve.name}`}`;
}

/** List items at the margin, with the unread lines between them set apart by blank lines. */
function section(blocks: Lines[], unread: Unread[]): Lines {
  const lines = place(blocks, unread, (kept) => ['', ...kept, '']);
  if (lines[0] === '') lines.shift();
  if (lines.at(-1) === '') lines.pop();
  return lines;
}

function headed(heading: string, lines: Lines): Lines {
  return lines.length === 0 ? [] : [heading, '', ...lines];
}

/** How an entity cites one beneath it; in a Prerequisite Tree the roles of the two decide. */
function wordOf(kind: TreeKind, citing: Role | undefined, cited: Role | undefined): (typeof CITING)[TreeKind][number] {
  if (citing === 'OBSTACLE') return 'overcome by';
  if (cited === 'OBSTACLE') return 'blocked by';
  return CITING[kind][0];
}

function writeEntity(entity: Entity, wordFor: (cause: Cause) => string, numberOf: (id: Id) => string): Lines {
  const elsewhere = ({ file, number }: Elsewhere) => `[[${file}#^${number}]]`;
  const related = <Target>(word: Place, all: (Relation<Target> & { assumptions?: Assumption[] })[], cite: (to: Target) => string) =>
    all.map(({ to, assumptions = [], notes, unread }) =>
      item(`${word} ${cite(to)}`, [...assumptions.map((one) => writeAssumption(one, numberOf)), ...notes.map(writeNote)], unread));
  const said: Record<Place, Lines[]> = {
    state: entity.state === undefined ? [] : [item(writeState(entity.state))],
    'same as': related('same as', entity.sameAs, elsewhere),
    mirrors: related('mirrors', entity.mirrors, elsewhere),
    violates: related('violates', entity.violates, elsewhere),
    satisfies: related('satisfies', entity.satisfies, elsewhere),
    'conflicts with': related('conflicts with', entity.conflictsWith, numberOf),
    draft: entity.draft ? [item('draft')] : [],
    'critical cause': entity.criticalCause ? [item('critical cause')] : [],
    schwerpunkt: entity.schwerpunkt ? [item('schwerpunkt')] : [],
    system: entity.system === undefined ? [] : [item(`system ${entity.system}`)],
    'serves more': entity.servesMore ? [item('serves more')] : [],
    owner: entity.owner === undefined ? [] : [item(`owner ${entity.owner}`)],
    due: entity.due === undefined ? [] : [item(`due ${entity.due}`)],
    link: entity.links.map((link) => item(`link ${link}`)),
    reservation: entity.reservations.map((reservation) => item(`reservation ${reservation}`)),
    dismissed: entity.dismissed.map((question) => item(`dismissed ${question}`)),
    cause: entity.causes.map((cause) => writeCause(cause, `${wordFor(cause)} `, numberOf)),
    note: entity.notes.map(writeNote),
  };
  const role = entity.role === undefined ? '' : `${entity.role} `;
  const text = entity.text === '' ? '' : ` ${entity.text}`;
  return item(
    `${role}${entity.number}${text} ^${entity.number}`,
    ORDER.flatMap((place) => said[place]),
    entity.unread,
  );
}

function writeState({ value, date, by, reason }: State): string {
  return (
    value +
    (date === undefined ? '' : ` ${date}`) +
    (by === undefined ? '' : ` by ${by}`) +
    (reason === undefined ? '' : `: ${reason}`)
  );
}

function writeCause(cause: Cause, prefix: string, numberOf: (id: Id) => string): Lines {
  const notes = cause.notes.map(writeNote);
  switch (cause.kind) {
    case 'entity':
      return item(prefix + numberOf(cause.entity), [...(cause.assumptions ?? []).map((one) => writeAssumption(one, numberOf)), ...notes], cause.unread);
    case 'unknown':
      return item(`${prefix}?`, notes, cause.unread);
    case 'all of':
    case 'partly':
      return item(
        prefix + cause.kind,
        [...cause.members.map((member) => writeCause(member, '', numberOf)), ...notes],
        cause.unread,
      );
  }
}

function writeAssumption({ text, brokenBy, unread }: Assumption, numberOf: (id: Id) => string): Lines {
  return item(`assuming ${text}`, brokenBy.map((one) => item(`broken by ${numberOf(one.to)}`, one.notes.map(writeNote), one.unread)), unread);
}

function writeNote({ text }: Note): Lines {
  const [first = '', ...rest] = text.split('\n');
  return [`- note${first === '' ? '' : ` ${first}`}`, ...continuation(rest)];
}

/**
 * The text is indented by two spaces and the `about` lines by a tab,
 * which tells them apart when the text itself has a line that looks like one.
 * A blank line that is not part of the text ends the paragraph of the first line, because a block ID works only at the end of one.
 */
function writeFreeNote({ number, text, about }: FreeNote, numberOf: (id: Id) => string): Lines {
  const [first = '', ...rest] = text.split('\n');
  return [
    `- ${number}${first === '' ? '' : ` ${first}`} ^${number}`,
    ...(rest.length === 0 ? [] : ['', ...continuation(rest)]),
    ...about.map((id) => `\t- about ${numberOf(id)}`),
  ];
}

function continuation(lines: Lines): Lines {
  return lines.map((line) => (isBlank(line) ? '' : `  ${line}`));
}

function item(content: string, children: Lines[] = [], unread: Unread[] = []): Lines {
  const indented = children.map((child) => child.map((line) => (line === '' ? '' : `\t${line}`)));
  // Without a blank line, Markdown would join text to the item above it and break that item's block ID.
  const apart = (kept: Lines) => (/^\s*-( |$)/.test(kept[0] ?? '') ? kept : ['', ...kept]);
  return [`- ${content}`, ...place(indented, unread, apart)];
}

function place(blocks: Lines[], unread: Unread[], dress: (kept: Lines) => Lines): Lines {
  const lines: Lines = [];
  for (let i = 0; i <= blocks.length; i++) {
    for (const kept of unread) if (Math.min(kept.at, blocks.length) === i) lines.push(...dress(kept.lines));
    lines.push(...(blocks[i] ?? []));
  }
  return lines;
}
