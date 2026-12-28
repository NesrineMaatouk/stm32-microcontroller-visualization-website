import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { STALL, type Sim } from "../sim/sim";
import { HZ, MS } from "../sim/machine";
import { runner, useRunner } from "./runner";

export const TASK_COLOURS = ["#57c4c7", "#e688a9", "#f2a553", "#85ca82", "#f6c927", "#9db8f2", "#ee7466", "#c9a6e8"];
export const colourOf = (id: number) => (id === STALL ? "#bfe3ff" : id < 0 ? "#ee7466" : id === 0 ? "#3a5264" : TASK_COLOURS[(id - 1) % TASK_COLOURS.length]);

export const dur = (c: number) => {
  const us = c / 72;
  return us >= 1e6 ? `${+(us / 1e6).toFixed(3)} s` : us >= 1000 ? `${+(us / 1000).toFixed(us >= 1e5 ? 1 : 3)} ms` : `${+us.toFixed(us >= 100 ? 0 : 1)} µs`;
};

/** First index whose value is not below t. */
function at<T>(a: T[], t: number, of: (x: T) => number): number {
  let lo = 0;
  let hi = a.length;
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (of(a[m]) < t) lo = m + 1;
    else hi = m;
  }
  return lo;
}

interface Hover {
  x: number;
  y: number;
}
const GLYPH: Record<string, string> = { send: "▼", full: "✕", recv: "▲", give: "▼", take: "▲", inherit: "↑", timer: "●", mark: "◆", bits: "▼", timeout: "✕", exit: "✕" };
const WORD: Record<string, string> = { send: "sends to", full: "finds the queue full:", recv: "reads from", give: "gives", take: "takes", inherit: "inherits priority through", timer: "timer", mark: "mark", bits: "sets bits in", timeout: "gives up waiting for", wait: "waits for", create: "creates", exit: "ends", wake: "wakes" };

function useCanvas(draw: (g: CanvasRenderingContext2D, w: number, h: number) => void, height: number) {
  const ref = useRef<HTMLCanvasElement>(null);
  const r = useRunner();
  const d = useRef(draw);
  d.current = draw;
  useEffect(() => {
    const c = ref.current!;
    let raf = 0;
    const paint = () => {
      const w = c.clientWidth;
      const h = c.clientHeight;
      const q = Math.min(2, window.devicePixelRatio || 1);
      if (c.width !== Math.round(w * q) || c.height !== Math.round(h * q)) {
        c.width = Math.round(w * q);
        c.height = Math.round(h * q);
      }
      const g = c.getContext("2d")!;
      g.setTransform(q, 0, 0, q, 0, 0);
      g.clearRect(0, 0, w, h);
      d.current(g, w, h);
      if (r.status === "running") raf = requestAnimationFrame(paint);
    };
    paint();
    const o = new ResizeObserver(() => r.status !== "running" && paint());
    o.observe(c);
    return () => {
      cancelAnimationFrame(raf);
      o.disconnect();
    };
  });
  return { ref, height };
}

const L = 128;
const TOP = 22;

/** Time axis shared by the task and pin views. */
function axis(g: CanvasRenderingContext2D, w: number, h: number, a: number, span: number) {
  const px = (w - L) / span;
  const steps = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000, 50000, 100000, 200000, 500000, 1e6, 2e6, 5e6].map((u) => u * 72);
  const st = steps.find((s) => s * px > 86) ?? steps[steps.length - 1];
  g.font = '12.5px "Atkinson Hyperlegible Next Variable", sans-serif';
  g.textBaseline = "alphabetic";
  for (let t = Math.ceil(a / st) * st; t < a + span; t += st) {
    const x = L + (t - a) * px;
    g.fillStyle = "#22374a";
    g.fillRect(x, TOP, 1, h - TOP);
    g.fillStyle = "#9fb3c1";
    g.fillText(st >= MS * 1000 ? `${+(t / HZ).toFixed(3)} s` : st >= MS ? `${Math.round(t / MS).toLocaleString("en-US")} ms` : `${+(t / MS).toFixed(3)} ms`, x + 3, 15);
  }
}
const window_ = (s: Sim) => {
  const v = runner.view;
  const span = Math.max(720, v.span);
  const end = v.follow ? Math.max(s.m.c, s.k.trace.start + span) : v.end;
  return { a: end - span, span };
};

function useView(w: () => number) {
  const drag = useRef<{ x: number; end: number } | null>(null);
  const [hover, setHover] = useState<Hover | null>(null);
  const zoom = useCallback(
    (f: number, x?: number) => {
      const s = runner.sim;
      if (!s) return;
      const v = runner.view;
      const { a, span } = window_(s);
      const n = Math.min(20 * HZ, Math.max(720, v.span * f));
      if (!v.follow) {
        const k = x === undefined ? 0.5 : (x - L) / Math.max(1, w() - L);
        v.end = a + k * span - k * n + n;
      }
      v.span = n;
      runner.touch();
    },
    [w],
  );
  const pan = (d: number) => {
    const s = runner.sim;
    if (!s) return;
    const v = runner.view;
    if (v.follow) v.end = s.m.c;
    v.follow = false;
    v.end = Math.min(s.m.c + v.span * 0.2, Math.max(s.k.trace.start + v.span * 0.2, v.end + d));
    runner.touch();
  };
  const props = {
    tabIndex: 0,
    onPointerDown: (e: PointerEvent<HTMLCanvasElement>) => {
      const s = runner.sim;
      if (!s) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      const { a, span } = window_(s);
      drag.current = { x: e.nativeEvent.offsetX, end: a + span };
      setHover({ x: e.nativeEvent.offsetX, y: e.nativeEvent.offsetY });
    },
    onPointerMove: (e: PointerEvent<HTMLCanvasElement>) => {
      const x = e.nativeEvent.offsetX;
      setHover({ x, y: e.nativeEvent.offsetY });
      if (!drag.current || !runner.sim || Math.abs(x - drag.current.x) < 3) return;
      const px = Math.max(1, w() - L) / runner.view.span;
      runner.view.follow = false;
      runner.view.end = Math.min(runner.sim.m.c + runner.view.span * 0.2, drag.current.end - (x - drag.current.x) / px);
      runner.touch();
    },
    onPointerUp: () => (drag.current = null),
    onPointerLeave: () => !drag.current && setHover(null),
    onKeyDown: (e: KeyboardEvent) => {
      const v = runner.view;
      if (e.key === "ArrowLeft") pan(-v.span * 0.15);
      else if (e.key === "ArrowRight") pan(v.span * 0.15);
      else if (e.key === "+" || e.key === "=") zoom(0.6);
      else if (e.key === "-") zoom(1.6);
      else return;
      e.preventDefault();
    },
  };
  return { hover, zoom, props };
}

export function ZoomBar({ zoom }: { zoom: (f: number) => void }) {
  const r = useRunner();
  return (
    <div className="zoombar">
      <button onClick={() => zoom(0.5)} aria-label="Zoom in">
        +
      </button>
      <button onClick={() => zoom(2)} aria-label="Zoom out">
        −
      </button>
      <button
        aria-pressed={r.view.follow}
        className="wide"
        onClick={() => {
          r.view.follow = !r.view.follow;
          if (!r.view.follow && r.sim) r.view.end = r.sim.m.c;
          r.touch();
        }}
      >
        Follow
      </button>
    </div>
  );
}

function useWheel(ref: React.RefObject<HTMLCanvasElement | null>, zoom: (f: number, x?: number) => void) {
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const f = (e: WheelEvent) => {
      if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
      e.preventDefault();
      zoom(e.deltaY > 0 ? 1.25 : 0.8, e.offsetX);
    };
    c.addEventListener("wheel", f, { passive: false });
    return () => c.removeEventListener("wheel", f);
  }, [ref, zoom]);
}

/** Who had the processor, when, and why the others did not. */
export function TaskTimeline() {
  const size = useRef(600);
  const { hover, zoom, props } = useView(() => size.current);
  const r = useRunner();
  const s = r.sim;
  const isr = s ? [...s.k.trace.isr].map(([id, i]) => ({ id, name: i.name.replace("_IRQHandler", "") })) : [];
  const list = s ? [...isr, ...s.k.threads.filter((t) => t.state !== "dead" || t.kind === "task").map((t) => ({ id: t.id, name: t.name })), { id: 0, name: "idle" }] : [];
  const RH = Math.max(20, Math.min(30, 260 / Math.max(6, list.length)));
  const [info, setInfo] = useState("");

  const { ref } = useCanvas((g, w, h) => {
    size.current = w;
    const sim = runner.sim;
    if (!sim) return;
    const tr = sim.k.trace;
    const { a, span } = window_(sim);
    const b = a + span;
    const px = (w - L) / span;
    const X = (t: number) => L + (t - a) * px;
    axis(g, w, h, a, span);
    const y = new Map(list.map((q, i) => [q.id, TOP + i * RH]));
    g.textBaseline = "middle";
    // while a task is ready but not running it waits for the processor
    const st = new Map<number, { s: string; t: number; why: string }>();
    const i0 = at(tr.marks, a, (m) => m.t);
    for (let i = i0 - 1, n = 0; i >= 0 && n < 4000 && st.size < sim.k.threads.length; i--, n++) if (!st.has(tr.marks[i].id)) st.set(tr.marks[i].id, tr.marks[i]);
    const bar = (id: number, from: number, to: number, k: string) => {
      const yy = y.get(id);
      if (yy === undefined || to <= from || k === "running" || k === "dead") return;
      const x0 = Math.max(L, X(from));
      const x1 = Math.min(w, X(to));
      if (x1 < L) return;
      if (k === "ready") {
        g.fillStyle = "#8a6f1e";
        g.fillRect(x0, yy + RH / 2 - 3, Math.max(0.6, x1 - x0), 6);
      } else {
        g.fillStyle = "#33495a";
        g.fillRect(x0, yy + RH / 2, Math.max(0.6, x1 - x0), 1);
      }
    };
    for (let i = i0; i < tr.marks.length && tr.marks[i].t < b; i++) {
      const m = tr.marks[i];
      const o = st.get(m.id);
      if (o) bar(m.id, Math.max(a, o.t), m.t, o.s);
      st.set(m.id, m);
    }
    for (const [id, o] of st) bar(id, Math.max(a, o.t), Math.min(b, sim.m.c), o.s);
    // running
    const seen = new Map<number, number>();
    for (let i = at(tr.segs, a, (q) => q.b); i < tr.segs.length && tr.segs[i].a < b; i++) {
      const q = tr.segs[i];
      const yy = y.get(q.r);
      if (yy === undefined) continue;
      const x0 = Math.max(L, X(q.a));
      const x1 = Math.min(w, X(q.b));
      const last = seen.get(q.r) ?? -1;
      if (x1 - last < 0.5) continue;
      seen.set(q.r, x1);
      if (q.r === STALL) {
        // nothing at all can run here
        g.fillStyle = "#bfe3ff2e";
        g.fillRect(x0, TOP, x1 - x0, h - TOP);
      }
      g.fillStyle = colourOf(q.r);
      g.fillRect(x0, yy + 3, Math.max(1.2, x1 - x0), RH - 6);
    }
    // what happened
    if (span < 0.6 * HZ) {
      g.font = '11px "Atkinson Hyperlegible Next Variable", sans-serif';
      g.textAlign = "center";
      let n = 0;
      for (let i = at(tr.events, a, (e) => e.t); i < tr.events.length && tr.events[i].t < b && n < 500; i++) {
        const e = tr.events[i];
        const c = GLYPH[e.k];
        const yy = y.get(e.r);
        if (!c || yy === undefined) continue;
        n++;
        g.fillStyle = e.k === "full" || e.k === "timeout" || e.k === "inherit" ? "#ff9d92" : "#ffffff";
        g.fillText(c, X(e.t), yy + 6);
      }
      g.textAlign = "left";
    }
    // names
    g.fillStyle = "#101c26";
    g.fillRect(0, 0, L - 2, h);
    g.font = '600 14px "Atkinson Hyperlegible Next Variable", sans-serif';
    for (const q of list) {
      const yy = y.get(q.id)!;
      g.fillStyle = colourOf(q.id);
      g.fillRect(8, yy + RH / 2 - 5, 10, 10);
      g.fillStyle = q.id === 0 ? "#8ba0ad" : "#e6eef2";
      g.fillText(q.name.length > 13 ? `${q.name.slice(0, 12)}…` : q.name, 25, yy + RH / 2 + 1);
    }
    // under the pointer
    if (hover && hover.x > L) {
      g.fillStyle = "#ffffff66";
      g.fillRect(hover.x, TOP, 1, h - TOP);
      const t = a + (hover.x - L) / px;
      const row = list[Math.floor((hover.y - TOP) / RH)];
      let msg = `${(t / MS).toFixed(3)} ms`;
      if (row) {
        const near = 5 / px;
        const ev = tr.events.filter((e) => e.r === row.id && Math.abs(e.t - t) < near && GLYPH[e.k]).sort((p, q) => Math.abs(p.t - t) - Math.abs(q.t - t))[0];
        const sg = tr.segs[at(tr.segs, t - near / 2, (q) => q.b)];
        const hit = sg && sg.r === row.id && sg.a <= t + near / 2 ? sg : null;
        if (ev) msg += `: ${row.name} ${WORD[ev.k]} ${ev.obj || ev.txt}${ev.obj && ev.txt ? ` (${ev.txt})` : ""}`;
        else if (hit && row.id === STALL) msg += `: flash is busy for ${dur(hit.b - hit.a)}, and nothing else can run`;
        else if (hit) msg += `: ${row.name} ${row.id === 0 ? "for" : "runs for"} ${dur(hit.b - hit.a)}`;
        else if (row.id > 0) {
          let m = null;
          for (let i = at(tr.marks, t, (q) => q.t) - 1; i >= 0; i--)
            if (tr.marks[i].id === row.id) {
              m = tr.marks[i];
              break;
            }
          if (m) msg += `: ${row.name} ${m.s === "ready" ? "is ready, but something more urgent runs" : m.s === "blocked" ? `waits: ${m.why}` : m.s}`;
        }
      }
      if (msg !== info) queueMicrotask(() => setInfo(msg));
    }
  }, 0);
  useWheel(ref, zoom);
  return (
    <div className="tl">
      <canvas ref={ref} {...props} style={{ height: TOP + Math.max(6, list.length) * RH + 4 }} role="img" aria-label="Timeline of tasks. The table beside it holds the same information as text." />
      <div className="tlfoot">
        <ZoomBar zoom={zoom} />
        <p>{hover && info ? info : <Legend />}</p>
      </div>
    </div>
  );
}
const Legend = () => (
  <span className="legend">
    <span>
      <i className="run" /> running
    </span>
    <span>
      <i className="rdy" /> ready, has to wait
    </span>
    <span>
      <i className="blk" /> blocked
    </span>
  </span>
);

/** Logic analyzer for the pins that did something. */
export function PinView() {
  const size = useRef(600);
  const { hover, zoom, props } = useView(() => size.current);
  const r = useRunner();
  const s = r.sim;
  const pwm: { pin: string; p: number; i: number }[] = [{ pin: "PA6", p: 0, i: 6 }, { pin: "PA7", p: 0, i: 7 }, { pin: "PB0", p: 1, i: 0 }, { pin: "PB1", p: 1, i: 1 }];
  const active = s ? [...new Set(s.k.trace.pins.map((p) => p.pin))].filter((p) => p !== "PA10") : [];
  const list = [...active.filter((p) => !pwm.some((q) => q.pin === p && s?.m.pwm(q.p, q.i))), ...pwm.filter((q) => s?.m.pwm(q.p, q.i)).map((q) => q.pin)].sort();
  const RH = 34;
  const { ref } = useCanvas((g, w, h) => {
    size.current = w;
    const sim = runner.sim;
    if (!sim) return;
    const { a, span } = window_(sim);
    const b = Math.min(a + span, sim.m.c);
    const px = (w - L) / span;
    const X = (t: number) => L + (t - a) * px;
    axis(g, w, h, a, span);
    g.textBaseline = "middle";
    const pins = sim.k.trace.pins;
    const i0 = at(pins, a, (p) => p.t);
    list.forEach((name, row) => {
      const y0 = TOP + row * RH + RH - 8;
      const amp = RH - 15;
      const c = TASK_COLOURS[row % TASK_COLOURS.length];
      g.fillStyle = "#e6eef2";
      const q = pwm.find((x) => x.pin === name);
      const pw = q && sim.m.pwm(q.p, q.i);
      g.strokeStyle = c;
      g.lineWidth = 1.6;
      g.beginPath();
      if (pw) {
        const per = HZ / pw.hz;
        if (per * px > 5) {
          for (let t = Math.floor(a / per) * per; t < b; t += per) {
            const x = X(t);
            g.moveTo(Math.max(L, x), y0);
            g.lineTo(Math.max(L, x), y0 - amp);
            g.lineTo(Math.max(L, X(t + per * pw.duty)), y0 - amp);
            g.lineTo(Math.max(L, X(t + per * pw.duty)), y0);
            g.lineTo(Math.max(L, X(t + per)), y0);
          }
        } else {
          g.fillStyle = `${c}44`;
          g.fillRect(L, y0 - amp, X(b) - L, amp);
        }
      } else {
        let v = -1;
        for (let i = i0 - 1; i >= 0; i--)
          if (pins[i].pin === name) {
            v = pins[i].v;
            break;
          }
        const Y = (l: number) => (l === 1 ? y0 - amp : l === 0 ? y0 : y0 - amp / 2);
        let lx = -9;
        g.moveTo(L, Y(v));
        for (let i = i0; i < pins.length && pins[i].t < b; i++) {
          if (pins[i].pin !== name) continue;
          const x = X(pins[i].t);
          if (x - lx > 0.4 || pins[i].v !== v) {
            g.lineTo(x, Y(v));
            g.lineTo(x, Y(pins[i].v));
            lx = x;
          }
          v = pins[i].v;
        }
        g.lineTo(X(b), Y(v));
      }
      g.stroke();
    });
    g.fillStyle = "#101c26";
    g.fillRect(0, 0, L - 2, h);
    list.forEach((name, row) => {
      g.fillStyle = TASK_COLOURS[row % TASK_COLOURS.length];
      g.fillRect(8, TOP + row * RH + RH / 2 - 5, 10, 10);
      g.fillStyle = "#e6eef2";
      g.font = '600 14px "Atkinson Hyperlegible Mono Variable", monospace';
      g.fillText(name, 25, TOP + row * RH + RH / 2 + 1);
    });
    if (hover && hover.x > L) {
      g.fillStyle = "#ffffff66";
      g.fillRect(hover.x, TOP, 1, h - TOP);
    }
  }, 0);
  useWheel(ref, zoom);

  /** Period and duty from the last full cycle on screen. */
  const measure = (name: string): string => {
    const q = pwm.find((x) => x.pin === name);
    const pw = q && s?.m.pwm(q.p, q.i);
    if (pw) return `${+pw.hz.toPrecision(4)} Hz, ${(pw.duty * 100).toFixed(1)}% high, pulse ${dur(pw.high * HZ)}`;
    const e = s ? s.k.trace.pins.filter((p) => p.pin === name && p.v >= 0).slice(-5) : [];
    const up = e.filter((p) => p.v === 1);
    if (up.length < 2) return e.length ? (e[e.length - 1].v ? "high" : "low") : "";
    const [p1, p2] = up.slice(-2);
    const dn = e.find((p) => p.v === 0 && p.t > p1.t);
    return `${+(HZ / (p2.t - p1.t)).toPrecision(4)} Hz${dn ? `, high for ${dur(dn.t - p1.t)}` : ""}`;
  };
  return (
    <div className="tl">
      <canvas ref={ref} {...props} style={{ height: TOP + Math.max(4, list.length) * RH }} role="img" aria-label="Pin levels over time" />
      <div className="tlfoot">
        <ZoomBar zoom={zoom} />
        <dl className="pinnotes">
          {list.map((n) => (
            <div key={n}>
              <dt>{n}</dt>
              <dd>{measure(n)}</dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  );
}
