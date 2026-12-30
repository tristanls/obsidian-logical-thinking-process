/*! The options and their icons are those of Excalidraw, Copyright (c) 2020 Excalidraw, licensed under the MIT license. */
import { useEffect, useId, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import type { Fill, Look, StrokeStyle, StrokeWidth } from '@ltp/engine';
import { fillChosen } from './colors.ts';
import { Colors, Picker } from './picker.tsx';
import type { Choosing } from './picker.tsx';
import type { Purpose } from './colors.ts';

/** What the selected curves have in common; something is missing where they differ. */
export interface Common {
  fill: Fill | undefined;
  width: StrokeWidth | undefined;
  style: StrokeStyle | undefined;
  opacity: number | undefined;
}

/** How the selected areas and boundaries look, and how that is changed. */
export function Styling({ colorings, common, canFill, isMac, open, onOpen, onFill, onLook, onFade }: {
  /** That of the background is left out if there is no area among them. */
  colorings: readonly Choosing[];
  common: Common;
  /** Whether one of them has a color that could be spread. */
  canFill: boolean;
  isMac: boolean;
  /** The color for which the picker is open. */
  open: Purpose | undefined;
  onOpen: (open: Purpose | undefined) => void;
  onFill: (fill: Fill) => void;
  onLook: (look: Partial<Look>) => void;
  /** Shows an opacity that is not chosen yet, or without one the present opacity again. */
  onFade: (opacity: number | undefined) => void;
}) {
  const { fill, width, style, opacity } = common;
  const element = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (open === undefined) return undefined;
    const page = element.current!.ownerDocument;
    const close = ({ target }: Event) => {
      if (!element.current!.contains(target as Node)) onOpen(undefined);
    };
    page.addEventListener('pointerdown', close, { capture: true });
    return () => page.removeEventListener('pointerdown', close, { capture: true });
  }, [open, onOpen]);
  const opened = colorings.find(({ purpose }) => purpose === open);
  const isBack = fill === 'zigzag';
  return (
    <div ref={element} className="ltp-panel ltp-coloring" role="group" aria-label="Look of what is selected">
      <div className="ltp-options">
        {colorings.map((coloring) => (
          <Colors key={coloring.purpose} {...coloring} isOpen={coloring === opened} onOpen={(isOpen) => onOpen(isOpen ? coloring.purpose : undefined)} />
        ))}
        {canFill && (
          <Options<Fill>
            name="Fill"
            chosen={isBack ? 'hachure' : fill}
            options={[
              { value: 'hachure', title: `${isBack ? 'Zigzag' : 'Hachure'} (${isMac ? 'Option' : 'Alt'}+click)`, icon: isBack ? ZIGZAG : HACHURE },
              { value: 'cross-hatch', title: 'Cross-hatch', icon: CROSS_HATCH },
              { value: 'solid', title: 'Solid', icon: SOLID },
            ]}
            onChoose={(value, isAlt) => onFill(fillChosen(value, isAlt, fill))}
          />
        )}
        <Options<StrokeWidth>
          name="Stroke width"
          chosen={width}
          options={[{ value: 'thin', title: 'Thin', icon: THIN }, { value: 'medium', title: 'Medium', icon: MEDIUM }, { value: 'bold', title: 'Bold', icon: BOLD }]}
          onChoose={(chosen) => onLook({ width: chosen })}
        />
        <Options<StrokeStyle>
          name="Stroke style"
          chosen={style}
          options={[{ value: 'solid', title: 'Solid', icon: THIN }, { value: 'dashed', title: 'Dashed', icon: DASHED }, { value: 'dotted', title: 'Dotted', icon: DOTTED }]}
          onChoose={(chosen) => onLook({ style: chosen })}
        />
        <Opacity opacity={opacity} onFade={onFade} onChoose={(chosen) => onLook({ opacity: chosen })} />
      </div>
      {opened && <Picker key={opened.purpose} {...opened} onClose={() => onOpen(undefined)} />}
    </div>
  );
}

function Options<Value extends string>({ name, options, chosen, onChoose }: {
  name: string;
  options: readonly { value: Value; title: string; icon: ReactNode }[];
  chosen: Value | undefined;
  onChoose: (value: Value, isAlt: boolean) => void;
}) {
  return (
    <>
      <span className="ltp-heading">{name}</span>
      <div className="ltp-choices" role="group" aria-label={name}>
        {options.map(({ value, title, icon }) => (
          <button key={value} type="button" title={title} aria-label={title} aria-pressed={value === chosen} onClick={({ altKey }) => onChoose(value, altKey)}>
            <svg viewBox="0 0 20 20" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{icon}</svg>
          </button>
        ))}
      </div>
    </>
  );
}

const STEP = 10;

/** While the slider is dragged, the opacity is only shown; it is chosen on release, so that a drag is one undo step. */
function Opacity({ opacity, onFade, onChoose }: { opacity: number | undefined; onFade: (opacity: number | undefined) => void; onChoose: (opacity: number) => void }) {
  const field = useRef<HTMLInputElement>(null);
  const [sliding, setSliding] = useState<number>();
  const value = sliding ?? opacity ?? 100;
  const now = useRef({ onFade, onChoose });
  useEffect(() => {
    now.current = { onFade, onChoose };
  });
  useEffect(() => {
    const element = field.current!;
    // React calls `onChange` for every step of the slider; the event of that name comes on release, and after each key.
    const keep = () => {
      setSliding(undefined);
      now.current.onFade(undefined);
      now.current.onChoose(Number(element.value));
    };
    element.addEventListener('change', keep);
    return () => {
      element.removeEventListener('change', keep);
      now.current.onFade(undefined);
    };
  }, []);
  return (
    <label className="ltp-heading">
      Opacity
      <span className={`ltp-range ${opacity === undefined && sliding === undefined ? 'ltp-mixed' : ''}`} style={{ '--ltp-progress': value / 100 } as CSSProperties}>
        <input
          ref={field}
          type="range"
          min={0}
          max={100}
          step={STEP}
          value={value}
          onChange={({ target }) => {
            const next = Number(target.value);
            setSliding(next);
            onFade(next);
          }}
        />
        {value !== 0 && <span className="ltp-bubble">{value}</span>}
        <span className="ltp-zero">0</span>
      </span>
    </label>
  );
}

const EDGE = 'M5.879 2.625h8.242a3.254 3.254 0 0 1 3.254 3.254v8.242a3.254 3.254 0 0 1-3.254 3.254H5.88a3.254 3.254 0 0 1-3.254-3.254V5.88a3.254 3.254 0 0 1 3.254-3.254Z';

/** A tile with strokes that end at its edge. */
function Tile({ strokes }: { strokes: string }) {
  const id = useId();
  return (
    <>
      <clipPath id={id}><path d={EDGE} /></clipPath>
      <path d={EDGE} />
      <path d={strokes} clipPath={`url(#${id})`} />
    </>
  );
}

const HACHURE = <Tile strokes="M2.258 15.156 15.156 2.258M7.324 20.222 20.222 7.325m-20.444 5.35L12.675-.222m-8.157 18.34L17.416 5.22" />;
const CROSS_HATCH = <Tile strokes="M2.426 15.044 15.044 2.426M7.383 20 20 7.383M0 12.617 12.617 0m-7.98 17.941L17.256 5.324m-2.211 12.25L2.426 4.956M20 12.617 7.383 0m5.234 20L0 7.383m17.941 7.98L5.324 2.745" />;
const SOLID = <path d="M4.91 2.625h10.18a2.284 2.284 0 0 1 2.285 2.284v10.182a2.284 2.284 0 0 1-2.284 2.284H4.909a2.284 2.284 0 0 1-2.284-2.284V4.909a2.284 2.284 0 0 1 2.284-2.284Z" fill="currentColor" />;
const ZIGZAG = <Tile strokes="M4.518 16.118l7.608-12.83m.198 13.934 5.051-9.897M2.778 9.675l9.348-6.387m-7.608 12.83 12.857-8.793" />;
const THIN = <path d="M4.167 10h11.666" />;
const MEDIUM = <path d="M5 10h10" strokeWidth="2.5" />;
const BOLD = <path d="M5 10h10" strokeWidth="3.75" />;
// These two are drawn in a square of 24.
const DASHED = <path d="M5 12h2M17 12h2M11 12h2" strokeWidth="2" transform="scale(0.8333)" />;
const DOTTED = <path d="M4 12v.01M8 12v.01M12 12v.01M16 12v.01M20 12v.01" strokeWidth="2" transform="scale(0.8333)" />;
