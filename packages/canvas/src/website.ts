import { entity as blank, isBroken, isNecessity, stateOf, tree as emptyTree } from '@ltp/engine';
import type { Entity, Id, Note, Tree } from '@ltp/engine';
import { brokenBy, isWayOut, linksOf } from './cloud.ts';
import { inDarkTheme } from './colors.ts';
import { curvePath } from './curve.ts';
import { BOX_WIDTH, draw, extent, SIGN, widthOf } from './drawing.ts';
import type { Heights, Line, Placed, Point, Shape, Side } from './drawing.ts';
import { nameOf, targetOf } from './link.ts';
import { relationsOf } from './relate.ts';
import { roundOf } from './round.ts';
import { coveredEdges } from './seat.ts';
import { barsPath, boxPath, hatch, headPath, ovalPath, radiusOf, scrawl, signPath, strokesOf } from './sketch.ts';
import { headsOf, pathUp, sizeOfHead, wayOf } from './way.ts';
import { moveAndZoom } from './website-script.ts';
import { STYLE } from './website-style.ts';
import { LOOP_NAMES, LOOP_SIGNS, nameOfState, saying } from './words.ts';
import { wrap } from './wrap.ts';
import type { Measure } from './wrap.ts';

/** How far the letters of Excalifont reach above their line and below it, as a part of their size. */
const [ASCENT, DESCENT] = [0.886, 0.374];
/** The sizes and distances are those of `canvas.css`, so that a box is as high as on the canvas. */
const PADDING: Record<Side, number> = { top: 8, right: 12, bottom: 8, left: 12 };
const COVERED = 36;
const SIZE = { number: 13, text: 16, sign: 14, small: 12, area: 18, note: 16 };
const [LINE, LINE_IN_SIGN] = [1.3, 1.25];
const ACROSS = 0.8;
const BEFORE_SMALL = 4;
const NOTE_WIDTH = 480;
/** Left free around the drawing. */
const AROUND = 40;
const MORE = 'M6 34 L6 3 M1.5 9 L6 2 L10.5 9';
const PENCIL = 'M-5 5 L-4 1 L2 -5 L5 -2 L-1 4 Z M-4 1 L-1 4';

/** One line of a text in a box, with the distance of its upper edge from that of the first one. */
interface Row {
  text: string;
  size: number;
  top: number;
  height: number;
  of: 'number' | 'says' | 'small';
}

/** What a box says, and where that stands in it. */
interface Laid {
  rows: Row[];
  middle: number;
  top: number;
  height: number;
}

/**
 * A tree as the text of a page that needs nothing else, with everything where the canvas has it.
 * An entity, and whatever else has something to tell, is a link to its details on the same page.
 * `font` is the style that brings Excalifont with it, by which `measure` measures.
 */
export function toWebsite(whole: Tree, measure: Measure, font: string): string {
  const tree = published(whole);
  const byId = new Map(tree.entities.map((entity) => [entity.id, entity]));
  const notes = new Map(tree.notes.map(({ id, text }) => [id, wrap(text, NOTE_WIDTH, SIZE.note, measure).split('\n')]));
  const said = new Map<string, Laid>();
  const measured = (shapes: readonly Shape[], coveredOf: (box: Placed) => ReadonlySet<Side>): Heights => new Map(shapes.flatMap((shape): [string, number][] => {
    if (shape.kind === 'note') return [[shape.id, notes.get(shape.of)!.length * SIZE.note * LINE]];
    if (shape.kind !== 'entity') return [];
    const laid = layOut(tree, byId.get(shape.of)!, shape, coveredOf(shape), measure);
    said.set(shape.id, laid);
    return [[shape.id, laid.height]];
  }));
  // Which edges an obstacle covers is known only once the boxes are drawn, and may change their heights.
  const alone = measured(draw(tree, new Map()).shapes, () => new Set());
  const seated = draw(tree, alone).shapes;
  const heights = measured(seated, (box) => coveredEdges(seated, box, alone));
  const drawing = draw(tree, heights);

  const details = new Details(tree);
  const boxOf = (shape: Placed) => boxIn(tree, byId.get(shape.of)!, shape, said.get(shape.id)!, details);
  const inPlane = (isIn: (box: Placed) => boolean) => drawing.shapes.flatMap((shape) => (shape.kind === 'entity' && isIn(shape) ? [boxOf(shape)] : []));
  const isBehind = ({ seat }: Placed) => seat?.plane === 'back';
  const parts = [
    ...drawing.shapes.flatMap((shape) => (shape.kind === 'area' || shape.kind === 'boundary' ? [curveOf(shape, measure)] : [])),
    ...drawing.shapes.flatMap((shape) => (shape.kind === 'outline' ? [at(shape, 'outline broken', frame(boxPath(shape.width, shape.height, 16), shape.id, false))] : [])),
    ...drawing.lines.filter(({ kind }) => kind !== 'joint').map(lineOf),
    ...inPlane(isBehind),
    ...inPlane(({ side }) => side === undefined),
    ...drawing.shapes.flatMap((shape) => markOf(tree, shape, details)),
    ...drawing.shapes.flatMap((shape) => (shape.kind === 'note' ? [notes.get(shape.of)!.map((line, i) => write(line, SIZE.note, { x: shape.x, y: shape.y + i * SIZE.note * LINE }, LINE, '', 'start')).join('')] : [])),
    ...inPlane((box) => box.side !== undefined && !isBehind(box)),
    ...drawing.lines.filter(({ kind }) => kind === 'joint').map(({ start }) => `<circle class="joint" cx="${say(start.x)}" cy="${say(start.y)}" r="5"/>`),
    ...drawing.lines.map((line) => badgeOf(tree, line, details, measure)),
  ];

  const { x, y, width, height } = extent(drawing, heights);
  // A note can be wider than a box, and the sign of a loop than the way on which it stands.
  const right = Math.max(x + width, ...drawing.shapes.flatMap((shape) => (shape.kind === 'note' ? notes.get(shape.of)!.map((line) => shape.x + measure(line, SIZE.note)) : [])), ...drawing.lines.flatMap(({ back }) => (back ? [back.sign.x + SIGN.worded / 2] : [])));
  const left = Math.min(x, ...drawing.lines.flatMap(({ back }) => (back ? [back.sign.x - SIGN.worded / 2] : [])));
  const box = [left - AROUND, y - AROUND, right - left + 2 * AROUND, height + 2 * AROUND].map(say).join(' ');
  const title = escaped(tree.title);
  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<style>
/*! Excalifont, Copyright (c) 2024 by Excalidraw. All rights reserved. Licensed under the SIL Open Font License, Version 1.1: https://openfontlicense.org */
${font}
${STYLE}
</style>
</head>
<body>
<h1>${title}</h1>
<main>
<svg class="drawing" viewBox="${box}" role="group" aria-label="${title}">
${parts.filter((part) => part !== '').join('\n')}
</svg>
<div class="buttons" hidden><button type="button" value="closer" title="Zoom in" aria-label="Zoom in">+</button><button type="button" value="away" title="Zoom out" aria-label="Zoom out">−</button><button type="button" value="fit" title="Show everything" aria-label="Show everything"><svg viewBox="0 0 18 18" aria-hidden="true"><path d="M2 6V2h4M12 2h4v4M16 12v4h-4M6 16H2v-4"/></svg></button></div>
${details.toString()}
</main>
<script>(${moveAndZoom.toString()})(document);</script>
</body>
</html>
`;
}

/**
 * The part of a tree that anyone may see. Whatever is not named here stays with the author: who owns, decided or doubts something, what is due, what the archive says, and what the engine cannot read.
 * Of an archived entity only its number is left, where something still cites it, and the state by which an injection there breaks an assumption.
 */
function published({ kind, title, entities, archive, notes, positions, curves }: Tree): Tree {
  return emptyTree({
    kind, title, notes, positions, curves,
    entities: entities.map(({ id, number, text, role, state, sameAs, mirrors, violates, satisfies, conflictsWith, draft, criticalCause, schwerpunkt, system, servesMore, links, causes, notes }) => blank({
      id, number, text, sameAs, mirrors, violates, satisfies, conflictsWith, draft, criticalCause, schwerpunkt, servesMore, links, causes, notes,
      ...(role && { role }), ...(system !== undefined && { system }), ...(state && { state: { value: state.value, ...(state.date !== undefined && { date: state.date }) } }),
    })),
    archive: archive.map(({ id, number, role, state }) => blank({ id, number, text: '', ...(role && { role }), ...(state && { state: { value: state.value } }) })),
  });
}

const escaped = (text: string) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const say = (value: number) => String(Math.round(value * 100) / 100);
const at = ({ x, y }: Point, name: string, inside: string) => `<g class="${name}" transform="translate(${say(x)} ${say(y)})">${inside}</g>`;

/** A line of text beneath the given place. */
function write(text: string, size: number, { x, y }: Point, line: number, name: string, anchor: 'start' | 'middle' = 'middle'): string {
  if (text.trim() === '') return '';
  const base = y + (size * (line - ASCENT - DESCENT)) / 2 + size * ASCENT;
  return `<text${name && ` class="${name}"`} x="${say(x)}" y="${say(base)}" font-size="${size}"${anchor === 'middle' ? ' text-anchor="middle"' : ''} xml:space="preserve">${escaped(text)}</text>`;
}

/** An outline drawn by hand, with its inside and what shows that it is chosen. */
function frame(path: string, of: string, isFilled = true, isBroken = false): string {
  const drawn = shortened(scrawl(path, of, isBroken));
  return `${isFilled ? `<path class="halo" d="${drawn}"/><path class="fill" d="${shortened(path)}"/>` : ''}<path class="ink" d="${drawn}"/>`;
}

/** A path with as many decimals as can be seen. */
const shortened = (path: string) => path.replace(/-?\d+\.\d+(?:e-?\d+)?/g, (number) => say(Number(number)));

function layOut(tree: Tree, entity: Entity, { side }: Placed, covered: ReadonlySet<Side>, measure: Measure): Laid {
  const rim = side === undefined ? inkOf(entity) : 0;
  const { top, right, bottom, left } = Object.fromEntries(Object.entries(PADDING).map(([edge, padding]) => [edge, rim + (covered.has(edge as Side) ? COVERED : padding)])) as typeof PADDING;
  const width = side === undefined ? BOX_WIDTH - left - right : side * ACROSS;
  const line = side === undefined ? LINE : LINE_IN_SIGN;
  const rows: Row[] = [];
  let below = 0;
  const add = (of: Row['of'], text: string, size: number) => {
    if (text === '') return;
    for (const one of wrap(text, width, size, measure).split('\n')) {
      rows.push({ text: one, size, top: below, height: size * line, of });
      below += size * line;
    }
  };
  add('number', nameIn(tree, entity), SIZE.number);
  add('says', entity.text, side === undefined ? SIZE.text : SIZE.sign);
  const small = smallPrint(tree, entity).join(' · ');
  if (small !== '') below += BEFORE_SMALL;
  add('small', small, SIZE.small);
  if (side !== undefined) return { rows, middle: side / 2, top: (side - below) / 2, height: side };
  return { rows, middle: left + width / 2, top, height: top + below + bottom };
}

/** The width of the outline of a box, which is a part of its size. */
const inkOf = ({ role, criticalCause, schwerpunkt }: Entity) => (criticalCause || schwerpunkt ? 4 : role === 'GOAL' || role === 'OBJECTIVE' ? 3 : role === 'OBSTACLE' ? 3 : 1.5);

const isMet = (tree: Tree, entity: Entity) => isNecessity(tree.kind) && stateOf(tree, entity) === 'holds';
const nameIn = (tree: Tree, entity: Entity) => `${isMet(tree, entity) ? '✓ ' : ''}${entity.role === undefined ? '' : `${entity.role} `}${entity.number}`;

/** What is said about an entity beneath its text. */
function smallPrint({ kind }: Tree, entity: Entity): string[] {
  const { role, state, draft, criticalCause, schwerpunkt, system } = entity;
  return [
    ...(system === undefined ? [] : [system]),
    ...(state === undefined ? [] : [[nameOfState(kind, role, state.value), state.date].filter(Boolean).join(' ')]),
    ...(draft ? ['draft'] : []),
    ...(criticalCause ? ['critical cause'] : []),
    ...(schwerpunkt ? ['Schwerpunkt'] : []),
    ...relationsOf(entity).map(({ word, to }) => `${word} ${to.file} ${to.number}`),
  ];
}

function boxIn(tree: Tree, entity: Entity, shape: Placed, { rows, middle, top, height }: Laid, details: Details): string {
  const { role, draft, system, servesMore, notes, text } = entity;
  const isIdle = ['dropped', 'not needed'].includes(stateOf(tree, entity) ?? '');
  const isBroken = draft || system !== undefined;
  const width = widthOf(shape);
  const classes = ['entity', ...(role ? [role] : []), ...(draft ? ['draft'] : []), ...(isMet(tree, entity) ? ['met'] : []), ...(isIdle ? ['idle'] : []), ...(isBroken ? ['broken'] : [])].join(' ');
  const inside = [
    frame(shape.side === undefined ? boxPath(width, height, radiusOf(tree.kind)) : signPath(shape.side), shape.id, true, isBroken),
    ...rows.map((row) => {
      const written = write(row.text, row.size, { x: middle, y: top + row.top }, row.height / row.size, row.of === 'number' ? 'small' : row.of);
      return row.of === 'number' ? written.replace('✓', '<tspan class="check">✓</tspan>') : written;
    }),
    ...(servesMore ? [`<g class="more" transform="translate(${say(width * 0.8)} -34)"><title>Also serves something not shown</title><path class="ink" d="${shortened(scrawl(MORE, 'more', true))}"/></g>`] : []),
    ...(notes.length > 0 ? [pencilAt({ x: width - 2.5, y: 2.5 })] : []),
  ].join('');
  return `<a href="#${details.ofEntity(entity)}" aria-label="${escaped(`${nameIn(tree, entity)} ${text}`)}" style="--width:${inkOf(entity)}px">${at(shape, classes, inside)}</a>`;
}

const pencilAt = ({ x, y }: Point) => at({ x, y }, 'badge', `<circle class="around" r="11"/><path class="pencil" d="${PENCIL}"/>`);

/** The mark of a group, or a cause without a box. */
function markOf(tree: Tree, shape: Shape, details: Details): string[] {
  if (shape.kind !== 'mark' && shape.kind !== 'stub') return [];
  const { width, height } = shape;
  const isGroup = shape.kind === 'mark';
  const path = !isGroup ? boxPath(width, height, radiusOf(tree.kind, 6)) : shape.group.kind === 'all of' ? ovalPath(width, height) : barsPath(width, height);
  const [name, says] = !isGroup ? [shape.number === undefined ? 'Causes not yet considered' : 'An archived entity', shape.number ?? '?'] : shape.group.kind === 'all of' ? ['AND', ''] : ['MAG', 'MAG'];
  const { notes } = isGroup ? shape.group : shape.cause;
  const inside = [
    `<title>${name}</title>`, frame(path, shape.id, true, !isGroup), write(says, SIZE.small, { x: width / 2, y: (height - SIZE.small * LINE) / 2 }, LINE, ''),
    ...(notes.length > 0 ? [pencilAt({ x: width - 1, y: 1 })] : []),
  ].join('');
  const drawn = at(shape, `mark${isGroup ? '' : ' broken'}`, inside);
  return [notes.length === 0 ? drawn : `<a href="#${details.ofNotes(`Notes: ${name}`, notes)}">${drawn}</a>`];
}

function lineOf(line: Line): string {
  const { kind, id, back, strands, assumed } = line;
  if (strands !== undefined) {
    return strands.map(({ start, end, isBack = false }, i) => {
      const path = pathUp({ start, end });
      return stroke(`line ${kind}${isBack ? ' back' : ''}`, scrawl(path, `${id} ${i}`), kind === 'arrow' ? headPath(path, sizeOfHead(isBack)) : '');
    }).join('');
  }
  const { path } = wayOf(line);
  return stroke(`line ${kind}${back === undefined ? '' : ' back'}${assumed !== undefined && assumed.broken > 0 ? ' weak' : ''}`, scrawl(path, id, kind === 'conflict' || kind === 'breaks'), headsOf(line, path));
}

const stroke = (name: string, path: string, heads: string) => `<g class="${name}"><path class="ink" d="${shortened(path)}"/>${heads === '' ? '' : `<path class="head" d="${shortened(heads)}"/>`}</g>`;

/** What stands on a line and can be opened there: its assumptions, its notes, or the loop that it closes. */
function badgeOf(tree: Tree, line: Line, details: Details, measure: Measure): string {
  const { kind, id, of, from, back, loop, strands, assumed, start } = line;
  if (strands !== undefined) return '';
  if (back !== undefined && loop !== undefined && 'kind' in of && of.kind === 'entity') {
    const [wording, ...others] = of.notes;
    const says = wrap(wording?.text ?? '', SIGN.worded - 12, SIZE.number, measure).split('\n').filter((one) => one.trim() !== '');
    const shown = says.slice(0, SIGN.lines).map((one, i) => (i === SIGN.lines - 1 && says.length > SIGN.lines ? `${one}…` : one));
    const lines = shown.length * SIGN.line;
    const [top, wide] = [-(22 + lines) / 2, Math.max(0, ...shown.map((one) => measure(one, SIZE.number))) + 12];
    const inside = [
      ...(shown.length > 0 ? [`<rect class="behind" x="${say(-wide / 2)}" y="${say(top + 23)}" width="${say(wide)}" height="${lines}" rx="6"/>`] : []),
      `<rect class="around" x="-24" y="${say(top)}" width="48" height="22" rx="11"/>`,
      write(LOOP_SIGNS[loop], SIZE.sign, { x: 0, y: top + (22 - SIZE.sign * LINE) / 2 }, LINE, 'kind'),
      ...shown.map((one, i) => write(one, SIZE.number, { x: 0, y: top + 23 + i * SIGN.line }, SIGN.line / SIZE.number, '')),
      ...(others.length > 0 ? [pencilAt({ x: 39, y: top + 11 })] : []),
    ].join('');
    return `<a href="#${details.ofLoop(LOOP_NAMES[loop], id, others)}" aria-label="${LOOP_NAMES[loop]}">${at(back.sign, 'sign', inside)}</a>`;
  }
  // The mark of a group and a `?` show their notes themselves.
  const notes = 'kind' in of && (of.kind !== 'entity' || from === id) ? [] : of.notes;
  const { middle } = wayOf(line);
  if (assumed !== undefined && assumed.count > 0) {
    const link = linksOf(tree).find(({ on }) => on.id === of.id)!;
    const inside = `<rect class="around" x="-12" y="-12" width="24" height="24" rx="12"/>${write(String(assumed.count), SIZE.number, { x: 0, y: -(SIZE.number * LINE) / 2 }, LINE, '')}`;
    return `<a href="#${details.ofAssumptions(link)}" aria-label="Assumptions: ${link.entity.number} ${link.kind} ${link.other.number}">${at(middle, `badge${assumed.broken > 0 ? ' weak' : ''}`, inside)}${notes.length > 0 ? pencilAt({ x: middle.x + 27, y: middle.y }) : ''}</a>`;
  }
  if (notes.length === 0) return '';
  return `<a href="#${details.ofNotes(kind === 'conflict' ? 'Notes on the conflict' : 'Notes on the arrow', notes)}" aria-label="Notes">${pencilAt(kind === 'joint' ? { x: start.x + 25, y: start.y + 11 } : middle)}</a>`;
}

function curveOf(shape: Extract<Shape, { kind: 'area' | 'boundary' }>, measure: Measure): string {
  const { id, curve } = shape;
  const isArea = curve.kind === 'area';
  const path = curvePath(curve.points, isArea, shape);
  const { line, dashes, filling } = strokesOf(curve);
  const color = isArea ? curve.color : 'transparent';
  const fill = color === 'transparent' || !isArea ? ''
    : curve.fill === 'solid' ? `<path class="solid" d="${shortened(path)}"/>` : `<path class="hatching" stroke-width="${filling}" d="${shortened(hatch(path, id, curve.fill, curve.width))}"/>`;
  const drawn = `<g opacity="${curve.opacity / 100}">${fill}<path class="ink"${dashes === undefined ? '' : ` stroke-dasharray="${dashes}"`} d="${shortened(scrawl(path, id, curve.style !== 'solid'))}"/></g>`;
  const colors = `--width:${line}px;--light:${curve.stroke};--dark:${inDarkTheme(curve.stroke)};--light-fill:${color};--dark-fill:${inDarkTheme(color)}`;
  const name = isArea ? curve.name : '';
  const inside = shape.kind !== 'area' || name === '' ? drawn : (() => {
    const [middle, top, wide] = [shape.name.x + shape.name.width / 2 - shape.x, shape.name.y - shape.y, measure(name, SIZE.area) + 12];
    return `${drawn}<rect class="name" x="${say(middle - wide / 2)}" y="${say(top)}" width="${say(wide)}" height="28" rx="6"/>${write(name, SIZE.area, { x: middle, y: top }, 28 / SIZE.area, '')}`;
  })();
  return `<g style="${colors}">${at(shape, 'curve', inside)}</g>`;
}

/** What opens on a click, each part once, under the name by which the drawing links to it. */
class Details {
  readonly #tree: Tree;
  readonly #sections = new Map<string, string>();
  /** The entities by the part of the address that leads to them, which is their number. */
  readonly #names = new Map<Id, string>();

  constructor(tree: Tree) {
    this.#tree = tree;
    const taken = new Set<string>();
    for (const { id, number } of tree.entities) {
      let name = number;
      for (let more = 2; taken.has(name); more++) name = `${number}~${more}`;
      taken.add(name);
      this.#names.set(id, name);
    }
  }

  ofEntity(entity: Entity): string {
    const name = this.#names.get(entity.id)!;
    if (this.#sections.has(name)) return name;
    const tree = this.#tree;
    const small = smallPrint(tree, entity);
    const links = [...new Set(entity.links)].flatMap(linkIn);
    const breaks = isWayOut(tree, entity.id) ? brokenBy(tree, entity.id).map(({ assumption, link }) => `<p>${escaped(assumption.text)} <small>(${link.entity.number} ${link.kind} ${link.other.number})</small></p>`) : [];
    return this.#add(name, nameIn(tree, entity), [
      `<p class="text">${escaped(entity.text)}</p>`,
      ...(small.length > 0 ? [`<p>${escaped(small.join(' · '))}</p>`] : []),
      ...titled('Breaks', breaks), ...titled('Links', links), ...titled('Notes', entity.notes.map(noteIn)),
    ]);
  }

  ofNotes(title: string, notes: readonly Note[]): string {
    return this.#add(this.#newName(), title, notes.map(noteIn));
  }

  /** What is assumed behind an arrow or a conflict, read aloud as Dettmer does, and the injections that break it. */
  ofAssumptions({ kind, on, entity, other }: ReturnType<typeof linksOf>[number]): string {
    const [one, another] = [entity, other].map((of) => `<b>${escaped(saying(of))}</b>`);
    const byId = new Map(this.#tree.entities.map((injection) => [injection.id, injection]));
    const numbers = new Map(this.#tree.archive.map(({ id, number }) => [id, number]));
    return this.#add(this.#newName(), `Assumptions: ${entity.number} ${kind} ${other.number}`, [
      `<p>${kind === 'requires' ? `In order to have ${one}, we must have ${another}, because…` : `We cannot have both ${one} and ${another}, because…`}</p>`,
      ...(on.assumptions ?? []).map((assumption) => {
        const breaking = assumption.brokenBy.map(({ to }) => {
          const injection = byId.get(to);
          return `<br><small>broken by ${injection === undefined ? `${numbers.get(to)} (archived)` : `<a href="#${this.#names.get(to)}">${escaped(`${injection.number} ${injection.text}`)}</a>`}</small>`;
        });
        return `<p><span${isBroken(this.#tree, assumption) ? ' class="weak"' : ''}>${escaped(assumption.text)}</span>${breaking.join('')}</p>`;
      }),
      ...titled('Notes', on.notes.map(noteIn)),
    ]);
  }

  /** The loop that an arrow closes, read aloud; `others` are the notes besides the wording of its last step. */
  ofLoop(title: string, closing: Id, others: readonly Note[]): string {
    const { steps, wording } = roundOf(this.#tree, closing) ?? { steps: [] };
    return this.#add(this.#newName(), title, [
      ...steps.slice(0, wording === undefined ? undefined : -1).map(({ causes, effect }) => `<p>If ${causes.map((cause) => `<b>${escaped(saying(cause))}</b>`).join(' and ')}, then <b>${escaped(saying(effect))}</b>.</p>`),
      ...(wording === undefined ? [] : [`<p><b>${escaped(wording.text)}</b></p>`]),
      ...titled('Notes', others.map(noteIn)),
    ]);
  }

  toString(): string {
    return [...this.#sections].map(([name, inside]) => `<section id="${name}">${inside}</section>`).join('\n');
  }

  /** No entity has such a number. */
  #newName(): string {
    return `on-${this.#sections.size + 1}`;
  }

  #add(name: string, title: string, inside: readonly string[]): string {
    this.#sections.set(name, `<a class="close" href="#" aria-label="Close">×</a><h2>${escaped(title)}</h2>${inside.join('')}`);
    return name;
  }
}

const noteIn = ({ text }: Note) => `<p class="note">${escaped(text)}</p>`;
const titled = (title: string, inside: readonly string[]) => (inside.length === 0 ? [] : [`<h3>${title}</h3>`, ...inside]);

/** Only an address in the web leads anywhere for a reader; the name of a note is words, and an address in Obsidian would only tell of the author's vault. */
function linkIn(link: string): string[] {
  const target = targetOf(link);
  if (target === undefined || 'note' in target) return [`<p>${escaped(nameOf(link))}</p>`];
  return /^https?:/i.test(target.url) ? [`<p><a href="${escaped(target.url)}" rel="noreferrer">${escaped(nameOf(link))}</a></p>`] : [];
}
