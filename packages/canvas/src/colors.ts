/*! The palette, the shortcuts and the colors of the dark theme are those of Excalidraw, Copyright (c) 2020 Excalidraw, licensed under the MIT license. */
import type { Color, Curve, Fill } from '@ltp/engine';

type Shades = readonly [Color, Color, Color, Color, Color];

/** In rows of five; each color but the plain ones comes in shades from light to dark. */
export const PALETTE: Readonly<Record<string, Color | Shades>> = {
  Transparent: 'transparent',
  White: '#ffffff',
  Gray: ['#f8f9fa', '#e9ecef', '#ced4da', '#868e96', '#343a40'],
  Black: '#1e1e1e',
  Bronze: ['#f8f1ee', '#eaddd7', '#d2bab0', '#a18072', '#846358'],
  Cyan: ['#e3fafc', '#99e9f2', '#3bc9db', '#15aabf', '#0c8599'],
  Blue: ['#e7f5ff', '#a5d8ff', '#4dabf7', '#228be6', '#1971c2'],
  Violet: ['#f3f0ff', '#d0bfff', '#9775fa', '#7950f2', '#6741d9'],
  Grape: ['#f8f0fc', '#eebefa', '#da77f2', '#be4bdb', '#9c36b5'],
  Pink: ['#fff0f6', '#fcc2d7', '#f783ac', '#e64980', '#c2255c'],
  Green: ['#ebfbee', '#b2f2bb', '#69db7c', '#40c057', '#2f9e44'],
  Teal: ['#e6fcf5', '#96f2d7', '#38d9a9', '#12b886', '#099268'],
  Yellow: ['#fff9db', '#ffec99', '#ffd43b', '#fab005', '#f08c00'],
  Orange: ['#fff4e6', '#ffd8a8', '#ffa94d', '#fd7e14', '#e8590c'],
  Red: ['#fff5f5', '#ffc9c9', '#ff8787', '#fa5252', '#e03131'],
};
const NAMES = Object.keys(PALETTE);
const PER_ROW = 5;
/** What a color is for: the line of a curve, or what is inside an area. */
export type Purpose = 'stroke' | 'background';

/** The shade in which the palette is offered until another one is chosen, and the colors offered without opening the picker. */
export const OFFERED: Record<Purpose, { shade: number; topPicks: readonly Color[] }> = {
  stroke: { shade: 4, topPicks: ['#1e1e1e', '#e03131', '#2f9e44', '#1971c2', '#f08c00'] },
  background: { shade: 1, topPicks: ['transparent', '#ffc9c9', '#b2f2bb', '#a5d8ff', '#ffec99'] },
};
/** The key that chooses each color of the palette, which lie on the keyboard as the colors do in the picker. */
export const KEYS = [...'qwertasdfgzxcvb'];
/** For new areas, in the order in which they are taken. */
const FOR_NEW: readonly Color[] = ['#b2f2bb', '#a5d8ff', '#ffc9c9', '#ffec99', '#d0bfff', '#e9ecef'];
const MOST_CUSTOM = 5;

export const inShade = (name: string, shade: number): Color => {
  const color = PALETTE[name]!;
  return typeof color === 'string' ? color : color[shade]!;
};

/** The name of a color in the palette, and which of its shades it is. */
export function named(color: Color | undefined): { name: string; shade?: number } | undefined {
  for (const [name, one] of Object.entries(PALETTE)) {
    if (one === color) return { name };
    const shade = typeof one === 'string' || color === undefined ? -1 : one.indexOf(color);
    if (shade !== -1) return { name, shade };
  }
  return undefined;
}

const colorsIn = (curves: readonly Curve[], purpose: Purpose) => curves.flatMap((curve) => (purpose === 'stroke' ? [curve.stroke] : curve.kind === 'area' ? [curve.color] : []));
const counted = (colors: readonly Color[], color: Color) => colors.filter((one) => one === color).length;

/** The colors that the tree has for this purpose and that are not in the palette, the most used first. */
export function customIn(curves: readonly Curve[], purpose: Purpose): Color[] {
  const custom = colorsIn(curves, purpose).filter((color) => named(color) === undefined);
  return [...new Set(custom)].sort((a, b) => counted(custom, b) - counted(custom, a)).slice(0, MOST_CUSTOM);
}

/** The color of a new area: the one that the fewest have, and the first of several. */
export function colorOfNew(curves: readonly Curve[]): Color {
  const used = colorsIn(curves, 'background');
  return [...FOR_NEW].sort((a, b) => counted(used, a) - counted(used, b))[0]!;
}

/** What a click on one of the fills chooses; the one that leads back and forth lies behind Alt, on areas that all have parallel strokes. */
export function fillChosen(clicked: Fill, isAlt: boolean, present: Fill | undefined): Fill {
  return isAlt && clicked === 'hachure' && present === 'hachure' ? 'zigzag' : clicked;
}

/** What was typed as a hex code, with or without `#` and in its short form too. */
export function readHex(typed: string): Color | undefined {
  const [, digits] = /^#?([\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/.exec(typed.trim().toLowerCase()) ?? [];
  if (digits === undefined) return typed.trim().toLowerCase() === 'transparent' ? 'transparent' : undefined;
  return `#${digits.length < 6 ? [...digits].map((digit) => digit + digit).join('') : digits}`;
}

const partsOf = (color: Color) => [1, 3, 5].map((at) => parseInt(color.slice(at, at + 2), 16)) as [number, number, number];

/** Whether a color is so dark that what is written on it has to be light, or that it needs no line around it. */
export function isDark(color: Color, threshold = 160): boolean {
  if (color === 'transparent') return false;
  const [red, green, blue] = partsOf(color);
  return (red * 299 + green * 587 + blue * 114) / 1000 < threshold;
}

/** The color that stands for another one in a dark theme: inverted, but with its own hue. */
export function inDarkTheme(color: Color): Color {
  if (color === 'transparent') return color;
  const [r, g, b] = partsOf(color).map((part) => Math.round(part * 0.07 + (255 - part) * 0.93)) as [number, number, number];
  // Half a turn of the hue, as the CSS filter `hue-rotate` does it.
  const turned = [
    -0.574 * r + 1.43 * g + 0.144 * b,
    0.426 * r + 0.43 * g + 0.144 * b,
    0.426 * r + 1.43 * g - 0.856 * b,
  ];
  return `#${turned.map((part) => Math.round(Math.max(0, Math.min(255, part))).toString(16).padStart(2, '0')).join('')}${color.slice(7)}`;
}

/** The part of the picker in which the arrow keys move. */
export type Section = 'custom' | 'colors' | 'shades' | 'hex';

export function sectionOf(color: Color | undefined, custom: readonly Color[]): Section {
  if (color !== undefined && custom.includes(color)) return 'custom';
  return named(color)?.shade === undefined ? 'colors' : 'shades';
}

type Pressed = Pick<KeyboardEvent, 'key' | 'code' | 'shiftKey'>;

/** What a key means in the picker: another color, another section or both; nothing if it means nothing there. */
export function pressedInPicker({ key, code, shiftKey }: Pressed, { color, shade, section, custom }: {
  color: Color | undefined;
  /** In which the colors of the palette are shown. */
  shade: number;
  section: Section;
  custom: readonly Color[];
}): { color?: Color; section?: Section } | undefined {
  const known = named(color);
  if (key === 'Tab') {
    const sections: Section[] = [...(custom.length > 0 ? ['custom' as const] : []), 'colors', ...(known?.shade === undefined ? [] : ['shades' as const]), 'hex'];
    const next = sections[(sections.indexOf(section) + (shiftKey ? -1 : 1) + sections.length) % sections.length]!;
    if (next === 'custom') return { section: next, color: custom[0]! };
    return next === 'colors' && known === undefined ? { section: next, color: inShade('Black', shade) } : { section: next };
  }
  const digit = Number(/^Digit([1-5])$/.exec(code)?.[1] ?? 0);
  if (digit > 0 && shiftKey) return known?.shade === undefined ? undefined : { color: inShade(known.name, digit - 1), section: 'shades' };
  if (/^[1-5]$/.test(key)) return custom[Number(key) - 1] === undefined ? undefined : { color: custom[Number(key) - 1]!, section: 'custom' };
  const at = KEYS.indexOf(key.toLowerCase());
  if (at !== -1) return { color: inShade(NAMES[at]!, shade), section: 'colors' };

  const list = section === 'custom' ? custom : section === 'shades' && known !== undefined ? Array.from({ length: PER_ROW }, (_, i) => inShade(known.name, i)) : section === 'colors' ? NAMES.map((name) => inShade(name, shade)) : [];
  const from = section === 'colors' ? NAMES.indexOf(known?.name ?? '') : list.indexOf(color ?? '');
  const to = moved(key, from, list.length);
  return to === undefined || list[to] === undefined ? undefined : { color: list[to] };
}

/** Where an arrow key leads in rows of five, round at every edge. */
function moved(key: string, from: number, length: number): number | undefined {
  const rows = Math.ceil(length / PER_ROW);
  switch (key) {
    case 'ArrowLeft': return from <= 0 ? length - 1 : from - 1;
    case 'ArrowRight': return length === 0 ? undefined : (from + 1) % length;
    case 'ArrowDown': return from + PER_ROW >= length ? Math.max(0, from) % PER_ROW : from + PER_ROW;
    case 'ArrowUp': return from < PER_ROW ? Math.max(0, from) + PER_ROW * (rows - 1) : from - PER_ROW;
    default: return undefined;
  }
}
