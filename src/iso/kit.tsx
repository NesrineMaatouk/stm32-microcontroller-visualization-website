import { memo, useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";

/* ------------------------------------------------------------------ */
/* Projection. x runs down-right, y runs down-left, z runs up.         */
/* ------------------------------------------------------------------ */

const C = Math.cos(Math.PI / 6);
const S = 0.5;

export type V2 = [number, number];
export type V3 = [number, number, number];

export const iso = (x: number, y: number, z = 0): V2 => [(x - y) * C, (x + y) * S - z];
const n1 = (n: number) => Math.round(n * 10) / 10;
const poly = (pts: V2[]) => pts.map(([x, y], i) => `${i ? "L" : "M"}${n1(x)} ${n1(y)}`).join("") + "Z";
const line = (pts: V2[]) => pts.map(([x, y], i) => `${i ? "L" : "M"}${n1(x)} ${n1(y)}`).join("");

/* Transforms that lay flat 2D drawing onto one of the visible planes. */
const onTopX = (x: number, y: number, z: number) => {
  const [a, b] = iso(x, y, z);
  return `matrix(${C} ${S} ${-C} ${S} ${n1(a)} ${n1(b)})`;
};
const onTopY = (x: number, y: number, z: number) => {
  const [a, b] = iso(x, y, z);
  return `matrix(${C} ${-S} ${C} ${S} ${n1(a)} ${n1(b)})`;
};
const onLeft = (x: number, y: number, z: number) => {
  const [a, b] = iso(x, y, z);
  return `matrix(${C} ${S} 0 1 ${n1(a)} ${n1(b)})`;
};
const onRight = (x: number, y: number, z: number) => {
  const [a, b] = iso(x, y, z);
  return `matrix(${C} ${-S} 0 1 ${n1(a)} ${n1(b)})`;
};

/* ------------------------------------------------------------------ */
/* Materials                                                           */
/* ------------------------------------------------------------------ */

export type Mat =
  | "board"
  | "chip"
  | "core"
  | "flash"
  | "sram"
  | "periph"
  | "time"
  | "bus"
  | "paper"
  | "metal"
  | "gold"
  | "off"
  | "red"
  | "dark";

const fillOf = (m: Mat) => `var(--m-${m})`;
const inkOf = (m: Mat) => `var(--i-${m})`;
const shade = (m: Mat, pct: number) => `color-mix(in oklab, var(--m-${m}) ${pct}%, var(--shade))`;

/* ------------------------------------------------------------------ */
/* Tweening                                                            */
/* ------------------------------------------------------------------ */

const calm = () =>
  typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function useTween(target: number[], ms: number, delay: number, from?: number[]): number[] {
  const [val, setVal] = useState<number[]>(from ?? target);
  const cur = useRef<number[]>(from ?? target);
  const key = target.join();
  useEffect(() => {
    const a = cur.current;
    if (a.join() === key) return;
    if (calm()) {
      cur.current = target;
      setVal(target);
      return;
    }
    let raf = 0;
    const t0 = performance.now() + delay;
    const tick = (now: number) => {
      const k = Math.min(1, Math.max(0, (now - t0) / ms));
      const e = 1 - Math.pow(1 - k, 3);
      const next = target.map((b, i) => a[i] + (b - a[i]) * e);
      cur.current = next;
      setVal(next);
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return val;
}

/* ------------------------------------------------------------------ */
/* Box: every solid object is one of these                             */
/* ------------------------------------------------------------------ */

const ARC = 3;
function arc(cx: number, cy: number, r: number, a0: number, a1: number): V2[] {
  if (r <= 0) return [[cx, cy]];
  const out: V2[] = [];
  for (let i = 0; i <= ARC; i++) {
    const a = ((a0 + ((a1 - a0) * i) / ARC) * Math.PI) / 180;
    out.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
  }
  return out;
}

function solid(x: number, y: number, z: number, w: number, d: number, h: number, r0: number) {
  const r = Math.max(0, Math.min(r0, w / 2, d / 2));
  const x1 = x + w;
  const y1 = y + d;
  const wl = arc(x + r, y1 - r, r, 135, 90);
  const sl = arc(x1 - r, y1 - r, r, 90, 45);
  const sr = arc(x1 - r, y1 - r, r, 45, 0);
  const er = arc(x1 - r, y + r, r, 0, -45);
  const nr = arc(x1 - r, y + r, r, -45, -90);
  const no = arc(x + r, y + r, r, 270, 180);
  const wr = arc(x + r, y1 - r, r, 180, 135);
  const up = (p: V2) => iso(p[0], p[1], z + h);
  const lo = (p: V2) => iso(p[0], p[1], z);
  const L = [...wl, ...sl];
  const R = [...sr, ...er];
  return {
    top: poly([...L, ...R, ...nr, ...no, ...wr].map(up)),
    left: poly([...L.map(up), ...L.map(lo).reverse()]),
    right: poly([...R.map(up), ...R.map(lo).reverse()]),
    all: poly([...nr.map(up), ...no.map(up), ...wr.map(up), up(wl[0]), ...L.map(lo), ...R.map(lo), up(er[er.length - 1])]),
  };
}

export interface BoxProps {
  x: number;
  y: number;
  z?: number;
  w: number;
  d: number;
  h: number;
  r?: number;
  m?: Mat;
  /** opacity 0..1, animated */
  o?: number;
  label?: string;
  sub?: string;
  size?: number;
  subSize?: number;
  /** direction the top label reads in */
  dir?: "x" | "y";
  mono?: boolean;
  /** text on the front-left face */
  side?: string;
  sideSize?: number;
  sideAt?: "start" | "middle";
  sideMono?: boolean;
  /** text on the front-right face */
  right?: string;
  rightSize?: number;
  rightMono?: boolean;
  /** draw as a dashed outline */
  ghost?: boolean;
  /** highlighted outline */
  hot?: boolean;
  shadow?: boolean;
  ms?: number;
  delay?: number;
  /** starting position when the box first appears */
  from?: V3;
  fromO?: number;
  onClick?: () => void;
  title?: string;
  pressed?: boolean;
}

export const Box = memo(function Box(p: BoxProps) {
  const {
    z = 0,
    r = 4,
    m = "paper",
    o = 1,
    size = 15,
    dir = "x",
    ms = 620,
    delay = 0,
    sideAt = "middle",
  } = p;
  const target = [p.x, p.y, z, p.w, p.d, p.h, o];
  const [x, y, zz, w, d, h, op] = useTween(
    target,
    ms,
    delay,
    p.from || p.fromO !== undefined
      ? [...(p.from ?? [p.x, p.y, z]), p.w, p.d, p.h, p.fromO ?? o]
      : undefined,
  );
  if (op < 0.01) return null;
  const g = solid(x, y, zz, w, d, Math.max(0, h), r);
  const ink = p.ghost ? "var(--ink)" : inkOf(m);
  const stroke = p.hot ? "var(--hot)" : shade(m, 42);
  const press = p.onClick
    ? {
        role: "button",
        tabIndex: 0,
        "aria-label": p.title,
        "aria-pressed": p.pressed,
        className: "hit",
        onClick: p.onClick,
        onKeyDown: (e: KeyboardEvent) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            e.stopPropagation();
            p.onClick!();
          }
        },
      }
    : {};
  const subSize = p.subSize ?? size * 0.78;
  return (
    <g opacity={op < 0.995 ? op : undefined} {...press}>
      {p.shadow && !p.ghost && (
        <path
          d={poly([iso(x + 6, y - 2), iso(x + w + 16, y - 2), iso(x + w + 16, y + d + 5), iso(x + 6, y + d + 5)])}
          fill="var(--cast)"
        />
      )}
      {p.ghost ? (
        <path d={g.all} fill="var(--ghost)" stroke="var(--ghost-line)" strokeWidth={1.4} strokeDasharray="5 4" />
      ) : (
        <>
          <path d={g.left} style={{ fill: shade(m, 84) }} />
          <path d={g.right} style={{ fill: shade(m, 68) }} />
          <path d={g.top} style={{ fill: fillOf(m) }} />
          <path d={g.all} fill="none" style={{ stroke }} strokeWidth={p.hot ? 2.8 : 1.2} strokeLinejoin="round" />
          <path d={g.top} fill="none" style={{ stroke }} strokeWidth={p.hot ? 2 : 0.9} strokeLinejoin="round" />
        </>
      )}
      {p.label !== undefined && (
        <g
          transform={(dir === "x" ? onTopX : onTopY)(x + w / 2, y + d / 2, zz + h)}
          fontSize={size}
          textAnchor="middle"
          className={p.mono ? "t-mono" : "t-sans"}
          style={{ fill: ink }}
        >
          <text dy={p.sub ? -size * 0.12 : size * 0.35}>{p.label}</text>
          {p.sub && (
            <text dy={size * 0.95} fontSize={subSize} className="t-sans t-sub">
              {p.sub}
            </text>
          )}
        </g>
      )}
      {p.side !== undefined && (
        <g
          transform={onLeft(sideAt === "start" ? x + 10 + r / 2 : x + w / 2, y + d, zz + h / 2)}
          fontSize={p.sideSize ?? 13}
          textAnchor={sideAt}
          className={p.sideMono ? "t-mono" : "t-sans"}
          style={{ fill: ink }}
        >
          <text dy="0.35em">{p.side}</text>
        </g>
      )}
      {p.right !== undefined && (
        <g
          transform={onRight(x + w, y + d / 2, zz + h / 2)}
          fontSize={p.rightSize ?? 13}
          textAnchor="middle"
          className={p.rightMono ? "t-mono" : "t-sans"}
          style={{ fill: ink }}
        >
          <text dy="0.35em">{p.right}</text>
        </g>
      )}
    </g>
  );
});

/* ------------------------------------------------------------------ */
/* Chip with leads                                                     */
/* ------------------------------------------------------------------ */

export const Chip = memo(function Chip(
  p: BoxProps & { pins?: number; dot?: boolean },
) {
  const { x, y, z = 0, w, d, h, pins = 10 } = p;
  const mid = z + h * 0.45;
  const lead: string[] = [];
  const back: string[] = [];
  for (let i = 0; i < pins; i++) {
    const fx = x + (w * (i + 1)) / (pins + 1);
    const fy = y + (d * (i + 1)) / (pins + 1);
    lead.push(line([iso(fx, y + d, mid), iso(fx, y + d + 5, mid), iso(fx, y + d + 7, z), iso(fx, y + d + 13, z)]));
    lead.push(line([iso(x + w, fy, mid), iso(x + w + 5, fy, mid), iso(x + w + 7, fy, z), iso(x + w + 13, fy, z)]));
    back.push(line([iso(fx, y, z), iso(fx, y - 13, z)]));
    back.push(line([iso(x, fy, z), iso(x - 13, fy, z)]));
  }
  const thick = Math.min(5, (Math.min(w, d) / (pins + 1)) * 0.5);
  const both = [...back, ...lead].join("");
  return (
    <g>
      <path d={both} fill="none" stroke="var(--lead-edge)" strokeWidth={thick + 1.6} strokeLinecap="square" />
      <path d={both} fill="none" stroke="var(--lead)" strokeWidth={thick} strokeLinecap="square" />
      <Box {...p} m={p.m ?? "chip"} r={p.r ?? 5} />
      {p.dot !== false && (
        <g transform={onTopX(x + 14, y + d - 14, z + h)}>
          <circle r={4.5} fill="none" stroke="var(--lead)" strokeWidth={1.2} opacity={0.7} />
        </g>
      )}
    </g>
  );
});

/* ------------------------------------------------------------------ */
/* Cylinder                                                            */
/* ------------------------------------------------------------------ */

export const Cyl = memo(function Cyl(p: {
  x: number;
  y: number;
  z?: number;
  r: number;
  h: number;
  m?: Mat;
  o?: number;
  label?: string;
  size?: number;
  ms?: number;
  hot?: boolean;
  onClick?: () => void;
  title?: string;
}) {
  const { m = "metal", o = 1, ms = 420 } = p;
  const [x, y, z, h, op] = useTween([p.x, p.y, p.z ?? 0, p.h, o], ms, 0);
  if (op < 0.01) return null;
  const [cx, cy] = iso(x, y, z);
  const rx = p.r * 1.2247;
  const ry = p.r * 0.7071;
  const press = p.onClick
    ? {
        role: "button",
        tabIndex: 0,
        "aria-label": p.title,
        className: "hit",
        onClick: p.onClick,
        onKeyDown: (e: KeyboardEvent) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            e.stopPropagation();
            p.onClick!();
          }
        },
      }
    : {};
  return (
    <g opacity={op} {...press}>
      <path
        d={`M${n1(cx - rx)} ${n1(cy - h)}V${n1(cy)}A${rx} ${ry} 0 0 0 ${n1(cx + rx)} ${n1(cy)}V${n1(cy - h)}Z`}
        style={{ fill: shade(m, 76), stroke: p.hot ? "var(--hot)" : shade(m, 42) }}
        strokeWidth={p.hot ? 2.4 : 1.2}
      />
      <ellipse
        cx={cx}
        cy={cy - h}
        rx={rx}
        ry={ry}
        style={{ fill: fillOf(m), stroke: p.hot ? "var(--hot)" : shade(m, 42) }}
        strokeWidth={p.hot ? 2.4 : 1.1}
      />
      {p.label && (
        <g transform={onTopX(x, y, z + h)} className="t-sans" fontSize={p.size ?? 12} textAnchor="middle" style={{ fill: inkOf(m) }}>
          <text dy="0.35em">{p.label}</text>
        </g>
      )}
    </g>
  );
});

/* ------------------------------------------------------------------ */
/* LED                                                                 */
/* ------------------------------------------------------------------ */

export function Led({
  x,
  y,
  z = 0,
  on,
  level = 1,
  c = "green",
  r = 8,
}: {
  x: number;
  y: number;
  z?: number;
  on: boolean;
  level?: number;
  c?: "green" | "red" | "yellow";
  r?: number;
}) {
  const [cx, cy] = iso(x, y, z);
  const k = on ? level : 0;
  const rx = r * 1.22;
  const ry = r * 0.71;
  const col = `var(--led-${c})`;
  return (
    <g>
      <path
        d={`M${n1(cx - rx)} ${n1(cy)}V${n1(cy - r * 0.8)}A${n1(rx)} ${n1(rx)} 0 0 1 ${n1(cx + rx)} ${n1(cy - r * 0.8)}V${n1(cy)}A${n1(rx)} ${n1(ry)} 0 0 1 ${n1(cx - rx)} ${n1(cy)}Z`}
        style={{
          fill: `color-mix(in oklab, ${col} ${Math.round(k * 100)}%, var(--led-off))`,
          stroke: `color-mix(in oklab, ${col} 45%, var(--shade))`,
        }}
        strokeWidth={1.2}
      />
      <circle cx={cx} cy={cy - r} r={r * 5} fill={`url(#glow-${c})`} opacity={k} pointerEvents="none" />
    </g>
  );
}

/* ------------------------------------------------------------------ */
/* Lines, moving labels, callouts                                      */
/* ------------------------------------------------------------------ */

const at3 = (p: V2 | V3, z: number): V3 => [p[0], p[1], p.length > 2 ? (p as V3)[2] : z];

export function Trace({
  pts,
  z = 0,
  c = "var(--trace)",
  w = 3,
  o = 1,
  dash,
  flow = 0,
  casing,
}: {
  pts: (V2 | V3)[];
  z?: number;
  c?: string;
  w?: number;
  o?: number;
  dash?: string;
  /** 1 or -1 makes the line flow; bigger is faster */
  flow?: number;
  casing?: boolean;
}) {
  if (o < 0.01) return null;
  const d = line(pts.map((p) => iso(...at3(p, z))));
  return (
    <g opacity={o} fill="none" strokeLinejoin="round" strokeLinecap="round" className="fade">
      {casing && <path d={d} stroke="var(--shade)" strokeWidth={w + 2.6} />}
      <path d={d} style={{ stroke: c }} strokeWidth={w} strokeDasharray={dash} />
      {flow !== 0 && (
        <path
          d={d}
          stroke="var(--flow)"
          strokeWidth={Math.max(1.6, w * 0.62)}
          strokeDasharray="1 13"
          className="flow"
          style={{ animationDuration: `${0.9 / Math.abs(flow)}s`, animationDirection: flow < 0 ? "reverse" : "normal" }}
        />
      )}
    </g>
  );
}

export function along(pts: (V2 | V3)[], z: number, k: number): V3 {
  const ps = pts.map((p) => at3(p, z));
  const seg = ps.slice(1).map((b, i) => Math.hypot(b[0] - ps[i][0], b[1] - ps[i][1], b[2] - ps[i][2]));
  let L = seg.reduce((a, b) => a + b, 0) * Math.min(1, Math.max(0, k));
  for (let i = 0; i < seg.length; i++) {
    if (L <= seg[i] || i === seg.length - 1) {
      const f = seg[i] ? Math.min(1, L / seg[i]) : 0;
      return [0, 1, 2].map((j) => ps[i][j] + (ps[i + 1][j] - ps[i][j]) * f) as V3;
    }
    L -= seg[i];
  }
  return ps[0];
}

/** A small labelled token travelling along a path. Hidden outside 0..1. */
export function Packet({
  pts,
  z = 0,
  k,
  label = "",
  m = "bus",
  size = 13,
}: {
  pts: (V2 | V3)[];
  z?: number;
  k: number;
  label?: string;
  m?: Mat;
  size?: number;
}) {
  if (k < 0 || k > 1) return null;
  const [x, y, zz] = along(pts, z, k);
  const [px, py] = iso(x, y, zz);
  const w = label ? label.length * size * 0.62 + 14 : size;
  const h = size + 9;
  const o = Math.min(1, k * 9, (1 - k) * 9 + 0.05);
  return (
    <g transform={`translate(${n1(px)} ${n1(py)})`} opacity={o}>
      <rect
        x={-w / 2}
        y={-h / 2}
        width={w}
        height={h}
        rx={3}
        style={{ fill: fillOf(m), stroke: shade(m, 42) }}
        strokeWidth={1.3}
      />
      <text className="t-mono" fontSize={size} textAnchor="middle" dy="0.35em" style={{ fill: inkOf(m) }}>
        {label}
      </text>
    </g>
  );
}

let pen: CanvasRenderingContext2D | null = null;
const widths = new Map<string, number>();
function textWidth(text: string, size: number, mono: boolean, weight: number): number {
  const key = `${size}|${mono}|${weight}|${text}`;
  const hit = widths.get(key);
  if (hit !== undefined) return hit;
  pen ??= document.createElement("canvas").getContext("2d");
  if (!pen) return text.length * size * 0.56;
  // measured large, because browsers round glyph widths at text sizes
  pen.font = `${weight} 200px "Atkinson Hyperlegible ${mono ? "Mono" : "Next"} Variable", sans-serif`;
  const w = (pen.measureText(text).width / 200) * size * 1.01;
  if (widths.size > 600) widths.clear();
  // until the web font has loaded the measurement is only a stand-in, so keep it out of the cache
  if (document.fonts.check(pen.font)) widths.set(key, w);
  return w;
}

/** Upright callout on a small plate with a leader line. */
export function Tag({
  at,
  dx = 0,
  dy = -40,
  text,
  sub,
  anchor,
  o = 1,
  size = 15,
  mono = false,
  c = "var(--ink)",
}: {
  at: V3;
  dx?: number;
  dy?: number;
  text: string;
  sub?: string;
  anchor?: "start" | "middle" | "end";
  o?: number;
  size?: number;
  mono?: boolean;
  c?: string;
}) {
  if (o < 0.01) return null;
  const [x, y] = iso(...at);
  const a = anchor ?? (Math.abs(dx) < 12 ? "middle" : dx > 0 ? "start" : "end");
  const s2 = size * 0.88;
  const w = Math.max(textWidth(text, size, mono, 650), sub ? textWidth(sub, s2, false, 500) : 0) + 16;
  const h = size * 1.3 + (sub ? s2 * 1.22 : 0) + 7;
  const px = x + dx;
  const py = y + dy;
  const left = a === "start" ? px : a === "end" ? px - w : px - w / 2;
  const top = a === "middle" ? (dy < 0 ? py - h : py) : py - h / 2;
  return (
    <g className="fade" opacity={o} pointerEvents="none">
      <path d={`M${n1(x)} ${n1(y)}L${n1(px)} ${n1(py)}`} stroke="var(--leader)" strokeWidth={1.4} fill="none" />
      <circle cx={x} cy={y} r={2.8} fill="var(--leader)" />
      <rect x={n1(left)} y={n1(top)} width={n1(w)} height={n1(h)} rx={3} fill="var(--panel)" stroke="var(--leader)" strokeWidth={1.1} />
      <text x={n1(left + 8)} y={n1(top + 3.5 + size * 0.98)} fontSize={size} className={mono ? "t-mono" : "t-sans"} style={{ fill: c }}>
        {text}
      </text>
      {sub && (
        <text x={n1(left + 8)} y={n1(top + 3.5 + size * 1.3 + s2 * 0.86)} fontSize={s2} className="t-sans t-sub" style={{ fill: "var(--ink-2)" }}>
          {sub}
        </text>
      )}
    </g>
  );
}

/** Text written flat on the ground or on a board. */
export function Silk({
  x,
  y,
  z = 0,
  text,
  size = 13,
  c = "var(--silk)",
  dir = "x",
  anchor = "middle",
  mono,
  o = 1,
}: {
  x: number;
  y: number;
  z?: number;
  text: string;
  size?: number;
  c?: string;
  dir?: "x" | "y";
  anchor?: "start" | "middle" | "end";
  mono?: boolean;
  o?: number;
}) {
  return (
    <g
      transform={(dir === "x" ? onTopX : onTopY)(x, y, z)}
      className={`${mono ? "t-mono" : "t-sans"} fade`}
      fontSize={size}
      textAnchor={anchor}
      opacity={o}
      style={{ fill: c }}
    >
      <text dy="0.35em">{text}</text>
    </g>
  );
}

/** Flat drawing on a horizontal surface; children use local x (along x) and y (along y). */
export const Flat = ({ x, y, z = 0, children }: { x: number; y: number; z?: number; children: ReactNode }) => (
  <g transform={onTopX(x, y, z)}>{children}</g>
);

/** Upright screen. Children draw in a w by h box with the origin at its top-left corner. */
export function Panel({
  x,
  y,
  z = 0,
  w,
  h,
  title,
  children,
  m = "chip",
  o = 1,
  depth = 12,
}: {
  x: number;
  y: number;
  z?: number;
  w: number;
  h: number;
  title?: string;
  children?: ReactNode;
  m?: Mat;
  o?: number;
  depth?: number;
}) {
  if (o < 0.01) return null;
  return (
    <g opacity={o} className="fade">
      <Box x={x} y={y} z={z} w={w} d={depth} h={h} m={m} r={3} shadow={z === 0} />
      <g transform={onLeft(x, y + depth, z + h)}>
        <rect x={7} y={7} width={w - 14} height={h - 14} rx={2} fill="var(--screen)" stroke="var(--screen-line)" />
        {title && (
          <text x={18} y={27} fontSize={14} className="t-sans" fill="var(--screen-ink)">
            {title}
          </text>
        )}
        {children}
      </g>
    </g>
  );
}

/** Digital waveform path from a list of levels. */
export function wave(bits: number[], x0: number, y0: number, bw: number, amp: number): string {
  let d = "";
  bits.forEach((b, i) => {
    const y = y0 - b * amp;
    d += i ? `L${n1(x0 + i * bw)} ${n1(y)}` : `M${n1(x0)} ${n1(y)}`;
    d += `L${n1(x0 + (i + 1) * bw)} ${n1(y)}`;
  });
  return d;
}

/* ------------------------------------------------------------------ */
/* Board props used in several lessons                                 */
/* ------------------------------------------------------------------ */

export const Board = memo(function Board(p: BoxProps & { holes?: boolean; name?: string }) {
  const { x, y, z = 0, w, d, h } = p;
  const holes: V2[] = [
    [x + 13, y + 13],
    [x + w - 13, y + 13],
    [x + w - 13, y + d - 13],
    [x + 13, y + d - 13],
  ];
  return (
    <g>
      <Box {...p} m={p.m ?? "board"} r={p.r ?? 9} shadow={p.shadow ?? true} />
      {p.holes !== false &&
        holes.map(([hx, hy], i) => {
          const [cx, cy] = iso(hx, hy, z + h);
          return (
            <ellipse key={i} cx={cx} cy={cy} rx={5.4} ry={3.1} fill="var(--ground)" stroke="var(--m-gold)" strokeWidth={2.4} />
          );
        })}
      {p.name && <Silk x={x + 28} y={y + d - 15} z={z + h} text={p.name} anchor="start" size={12} />}
    </g>
  );
});

export const Header = memo(function Header({
  x,
  y,
  z = 0,
  n,
  dir = "x",
  pitch = 15,
}: {
  x: number;
  y: number;
  z?: number;
  n: number;
  dir?: "x" | "y";
  pitch?: number;
}) {
  const L = n * pitch;
  const pins: string[] = [];
  for (let i = 0; i < n; i++) {
    const px = dir === "x" ? x + (i + 0.5) * pitch : x + pitch / 2;
    const py = dir === "x" ? y + pitch / 2 : y + (i + 0.5) * pitch;
    pins.push(line([iso(px, py, z + 9), iso(px, py, z + 19)]));
  }
  return (
    <g>
      <Box x={x} y={y} z={z} w={dir === "x" ? L : pitch} d={dir === "x" ? pitch : L} h={9} m="dark" r={2} />
      <path d={pins.join("")} stroke="var(--shade)" strokeWidth={4.6} />
      <path d={pins.join("")} stroke="var(--m-gold)" strokeWidth={3} />
    </g>
  );
});

/** A simplified Blue Pill, 380 x 170 units. */
export function BluePill({
  x,
  y,
  z = 0,
  led = false,
  led2 = false,
  hotChip = false,
}: {
  x: number;
  y: number;
  z?: number;
  led?: boolean;
  led2?: boolean;
  hotChip?: boolean;
}) {
  const t = z + 10;
  return (
    <g>
      <Board x={x} y={y} z={z} w={380} d={170} h={10} holes={false} />
      <Header x={x + 40} y={y + 6} z={t} n={20} />
      <Box x={x - 8} y={y + 60} z={t} w={52} d={50} h={18} m="metal" r={3} />
      <Box x={x + 66} y={y + 60} z={t} w={44} d={18} h={12} m="metal" r={8} />
      <Box x={x + 66} y={y + 100} z={t} w={24} d={24} h={6} m="metal" r={2} />
      <Cyl x={x + 78} y={y + 112} z={t + 6} r={7} h={4} m="red" />
      <Chip x={x + 145} y={y + 47} z={t} w={78} d={78} h={9} pins={9} label="STM32" sub="F103C8T6" size={15} hot={hotChip} />
      <Box x={x + 262} y={y + 62} z={t} w={18} d={30} h={8} m="metal" r={6} />
      <Led x={x + 300} y={y + 62} z={t} on={led} c="green" r={6} />
      <Silk x={x + 300} y={y + 84} z={t} text="PC13" size={12} />
      <Led x={x + 300} y={y + 110} z={t} on={led2} c="red" r={6} />
      <Header x={x + 352} y={y + 55} z={t} n={4} dir="y" />
      <Header x={x + 40} y={y + 149} z={t} n={20} />
    </g>
  );
}

/** Desktop screen with a keyboard-free stand. Children draw on the screen. */
export function Screen({
  x,
  y,
  w = 190,
  h = 120,
  children,
}: {
  x: number;
  y: number;
  w?: number;
  h?: number;
  children?: ReactNode;
}) {
  return (
    <g>
      <Box x={x + w * 0.25} y={y - 24} w={w * 0.5} d={64} h={7} m="metal" shadow />
      <Box x={x + w * 0.42} y={y} z={7} w={w * 0.16} d={10} h={24} m="metal" />
      <Panel x={x} y={y} z={26} w={w} h={h} depth={12}>
        {children}
      </Panel>
    </g>
  );
}

/* ------------------------------------------------------------------ */
/* Stage                                                               */
/* ------------------------------------------------------------------ */

export function Stage({
  view,
  label,
  paused,
  children,
}: {
  view: [number, number, number, number];
  label: string;
  paused: boolean;
  children: ReactNode;
}) {
  const cam = useTween(view, 700, 0);
  const [vx, vy, vw, vh] = cam;
  return (
    <svg
      viewBox={cam.map((n) => Math.round(n * 10) / 10).join(" ")}
      className={`stage${paused ? " paused" : ""}`}
      role="group"
      aria-label={label}
      preserveAspectRatio="xMidYMid meet"
    >
      <defs>
        {(["green", "red", "yellow"] as const).map((c) => (
          <radialGradient key={c} id={`glow-${c}`}>
            <stop offset="0" stopColor={`var(--led-${c})`} stopOpacity="0.85" />
            <stop offset="0.35" stopColor={`var(--led-${c})`} stopOpacity="0.3" />
            <stop offset="1" stopColor={`var(--led-${c})`} stopOpacity="0" />
          </radialGradient>
        ))}
        <pattern id="perf" width="30" height="30" patternUnits="userSpaceOnUse" patternTransform={`matrix(${C} ${S} ${-C} ${S} 0 0)`}>
          <circle cx="15" cy="15" r="2.1" fill="var(--perf)" />
        </pattern>
        <radialGradient id="fade">
          <stop offset="0.45" stopColor="#fff" />
          <stop offset="1" stopColor="#000" />
        </radialGradient>
        <mask id="perf-mask">
          <rect x={vx - vw} y={vy - vh} width={vw * 3} height={vh * 3} fill="#000" />
          <ellipse cx={vx + vw / 2} cy={vy + vh / 2} rx={vw * 0.62} ry={vh * 0.62} fill="url(#fade)" />
        </mask>
      </defs>
      <rect x={vx - vw} y={vy - vh} width={vw * 3} height={vh * 3} fill="url(#perf)" mask="url(#perf-mask)" />
      <g data-content>{children}</g>
    </svg>
  );
}

/* ------------------------------------------------------------------ */
/* Clock                                                               */
/* ------------------------------------------------------------------ */

/** Seconds since `key` last changed, frozen while paused. */
export function useClock(paused: boolean, key: string): number {
  const [t, setT] = useState(0);
  const acc = useRef(0);
  useEffect(() => {
    acc.current = 0;
    setT(0);
  }, [key]);
  useEffect(() => {
    if (paused) return;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      // rAF timestamps can predate the effect, so never step backwards
      acc.current += Math.min(0.1, Math.max(0, now - last) / 1000);
      last = now;
      setT(acc.current);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [paused, key]);
  return t;
}

export const loop = (t: number, period: number) => (t % period) / period;
/** Progress of a sub-interval a..b inside k, or -1 outside it. */
export const span = (k: number, a: number, b: number) => (k < a || k > b ? -1 : (k - a) / (b - a));
export const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
export const hex = (v: number, n = 8) => {
  const s = (v >>> 0).toString(16).toUpperCase().padStart(n, "0");
  return n === 8 ? `0x${s.slice(0, 4)} ${s.slice(4)}` : `0x${s}`;
};
