import { gap } from './board.ts';
import type { Arrow, Mark, Point, Shape } from './board.ts';

/** An AND oval or a MAG mark, which joins the arrows that it is drawn across. */
export interface GroupMark {
  kind: 'all of' | 'partly';
  id: Mark['id'];
  arrows: ReadonlySet<Arrow['id']>;
}

/** The marks on a board that has its legend set aside; every ellipse on it is an AND oval. */
export function readMarks(shapes: readonly Shape[]): GroupMark[] {
  const arrows = shapes.filter((shape) => shape.kind === 'arrow');
  const ovals = shapes.filter((shape): shape is Mark => shape.kind === 'ellipse');
  const lines = shapes.filter((shape): shape is Mark => shape.kind === 'line');
  const banners = new Set(shapes.filter(isMag).flatMap((text) => bannerOf(text, lines) ?? []));

  // Comparing the areas first spares nearly all comparisons of paths, which take seconds for a whole board.
  const isAcross = (mark: Mark) => (arrow: Arrow) => gap(arrow, mark) === 0 && cross(arrow.path, mark.path);
  const across = (mark: Mark) => new Set(arrows.filter(isAcross(mark)).map(({ id }) => id));
  return [
    ...ovals.map((oval): GroupMark => ({ kind: 'all of', id: oval.id, arrows: across(oval) })),
    ...[...banners].map((banner): GroupMark => ({ kind: 'partly', id: banner.id, arrows: across(banner) })),
  ];
}

function isMag(shape: Shape): boolean {
  return shape.kind === 'text' && shape.text.trim() === 'MAG';
}

/** The smallest outline around the text, because an outlined region may be around both. */
function bannerOf(text: Shape, lines: readonly Mark[]): Mark | undefined {
  const x = text.x + text.width / 2;
  const y = text.y + text.height / 2;
  return lines
    .filter((line) => line.x <= x && x <= line.x + line.width && line.y <= y && y <= line.y + line.height)
    .sort((one, other) => one.width * one.height - other.width * other.height)[0];
}

function cross(one: readonly Point[], other: readonly Point[]): boolean {
  return one.some((a, i) => {
    const b = one[i + 1];
    return b !== undefined && other.some((c, j) => {
      const d = other[j + 1];
      return d !== undefined && side(a, b, c) * side(a, b, d) <= 0 && side(c, d, a) * side(c, d, b) <= 0;
    });
  });
}

/** Positive on one side of the line from `a` to `b`, negative on the other, and zero on it. */
function side(a: Point, b: Point, point: Point): number {
  return (b.x - a.x) * (point.y - a.y) - (b.y - a.y) * (point.x - a.x);
}
