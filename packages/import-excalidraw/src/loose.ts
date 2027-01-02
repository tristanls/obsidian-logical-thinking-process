import { apply } from '@ltp/engine';
import type { Edit, Id, Tree } from '@ltp/engine';
import { gap, isClosed, isInside, middleOf } from './board.ts';
import type { Area, Mark, Point, Shape, Text } from './board.ts';
import type { Entered } from './entities.ts';
import type { GroupMark } from './marks.ts';

export interface Attached {
  tree: Tree;
  /** The IDs of the texts and lines that say nothing about any entity and are no note, for the author to settle. */
  left: string[];
}

const CRITICAL_CAUSE = '(Critical Cause)';
const SCHWERPUNKT = '(Schwerpunkt)';

/**
 * A text belongs to the nearest box or region within this distance.
 * On the first boards a label is at most 13 from its box, and a title at most 17 from its region.
 */
const REACH = 40;

/** Gives a tree what the texts and lines on its board say that are neither boxes nor marks over arrows. */
export function addLoose(
  before: Tree,
  entityOf: Entered['entityOf'],
  shapes: readonly Shape[],
  marks: readonly GroupMark[],
): Attached {
  let tree = before;
  const left: Attached['left'] = [];
  const run = (edit: Edit) => {
    const applied = apply(tree, edit);
    if (applied.ok) tree = applied.tree;
    return applied.ok;
  };

  const boxes = shapes.filter((shape) => shape.kind === 'box' && entityOf.has(shape.id));
  const isBanner = ({ id }: Shape) => marks.some((mark) => mark.id === id);
  const banners = shapes.filter(isBanner);
  const lines = shapes.filter((shape): shape is Mark => shape.kind === 'line' && !isBanner(shape));
  const entitiesWhere = (isMeant: (middle: Point) => boolean): Id[] =>
    boxes.filter((box) => isMeant(middleOf(box))).map(({ id }) => entityOf.get(id)!);

  const regions = lines.filter(isClosed).map((line) => ({
    line,
    about: entitiesWhere((middle) => isInside(middle, line.path)),
    isTitled: false,
  }));

  for (const text of shapes) {
    if (text.kind !== 'text') continue;
    const says = text.text.trim();
    if (says === 'MAG' && banners.some((banner) => gap(text, banner) === 0)) continue;
    if (says === CRITICAL_CAUSE || says === SCHWERPUNKT) {
      const box = nearest(text, boxes, (one) => one);
      const entities = box ? [entityOf.get(box.id)!] : [];
      const isMarked = box && run(says === SCHWERPUNKT
        ? { name: 'setSchwerpunkt', args: { entities, schwerpunkt: true } }
        : { name: 'setCriticalCauses', args: { entities, criticalCause: true } });
      if (!isMarked) left.push(text.id);
      continue;
    }
    const region = nearest(text, regions, ({ line }) => line);
    const at = { id: `place ${text.id}`, x: text.x, y: text.y };
    const isNote = run({ name: 'createNote', args: { id: `text ${text.id}`, text: text.text, about: region?.about ?? [], at } });
    if (!isNote) left.push(text.id);
    else if (region) region.isTitled = true;
  }
  for (const { line, about, isTitled } of regions) if (!isTitled || about.length === 0) left.push(line.id);

  for (const line of lines) {
    if (isClosed(line)) continue;
    // A stroke is longer than the box that it crosses out, but both have the same middle.
    const stroke = middleOf(line);
    const crossed = boxes.filter((box) => gap({ ...stroke, width: 0, height: 0 }, box) === 0);
    for (const { id } of crossed) run({ name: 'setState', args: { entity: entityOf.get(id)!, state: { value: 'dropped' } } });
    if (crossed.length === 0) left.push(line.id);
  }
  return { tree, left };
}

function nearest<T>(text: Text, all: readonly T[], areaOf: (one: T) => Area): T | undefined {
  return all
    .map((one) => ({ one, distance: gap(text, areaOf(one)) }))
    .filter(({ distance }) => distance <= REACH)
    .sort((a, b) => a.distance - b.distance)[0]?.one;
}
