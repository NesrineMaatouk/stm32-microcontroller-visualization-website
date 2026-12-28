import type { Thread } from "./kernel";
import { HZ, MS } from "./machine";
import { STALL, type Sim } from "./sim";

export interface Finding {
  sev: "bad" | "warn" | "tip";
  title: string;
  text: string;
  /** lesson that explains it */
  link?: string;
  line?: { file: string; line: number };
  /** moment in the recording, in cycles */
  at?: number;
}

export interface Row {
  id: number;
  name: string;
  kind: Thread["kind"];
  prio: string;
  state: string;
  why: string;
  load: number;
  runs: number;
  worst: number;
  stack: number;
  used: number;
  line: { file: string; line: number };
}

/** Share of processor time in a stretch of the recording. */
export function loads(sim: Sim, a: number, b: number): Map<number, number> {
  const out = new Map<number, number>();
  const segs = sim.k.trace.segs;
  let i = segs.length - 1;
  for (; i >= 0 && segs[i].b > a; i--) {
    const s = segs[i];
    const d = Math.min(b, s.b) - Math.max(a, s.a);
    if (d > 0) out.set(s.r, (out.get(s.r) ?? 0) + d);
  }
  const n = Math.max(1, b - a);
  for (const [k, v] of out) out.set(k, v / n);
  return out;
}

export function rows(sim: Sim, a: number, b: number): Row[] {
  const l = loads(sim, a, b);
  return sim.k.threads
    .filter((t) => t.state !== "dead" || (t.kind === "task" && t.lastRun > a))
    .map((t) => {
      const min = t === sim.k.cur ? Math.min(t.min, sim.m.min >= t.lo && sim.m.min <= t.hi ? sim.m.min : t.min) : t.min;
      const run = t === sim.k.cur && t.state === "ready";
      return {
        id: t.id,
        name: t.name,
        kind: t.kind,
        prio: t.prio !== t.base ? `${t.base}, now ${t.prio}` : `${t.prio}`,
        state: run ? "running" : t.state === "dead" ? "ended" : t.state,
        why: t.why,
        load: l.get(t.id) ?? 0,
        runs: t.runs,
        worst: t.worst / MS,
        stack: t.hi - t.lo,
        used: t.hi - min,
        line: sim.lineOf(t),
      };
    });
}

/** Problems the recording shows. Each one says what happened, to whom, and what to change. */
export function findings(sim: Sim): Finding[] {
  const out: Finding[] = [];
  const { k, m } = sim;
  const rtos = k.o.api !== "none";
  const now = m.c;
  const ms = (n: number) => (n >= 100 ? `${Math.round(n)} ms` : `${+n.toFixed(1)} ms`);
  const live = k.threads.filter((t) => t.state !== "dead");

  // a circle of tasks, each waiting for a mutex the next one holds
  const seen = new Set<number>();
  for (const t of live) {
    const path: Thread[] = [];
    let c: Thread | null = t;
    while (c && c.state === "blocked" && c.on?.kind === "mutex" && c.on.owner && !path.includes(c)) {
      path.push(c);
      c = c.on.owner;
    }
    if (c && path.includes(c) && !seen.has(c.id)) {
      const ring = path.slice(path.indexOf(c));
      ring.forEach((x) => seen.add(x.id));
      out.push({ sev: "bad", title: "Deadlock", text: `${ring.map((x) => `${x.name} waits for '${x.on!.name}', held by ${x.on!.owner!.name}`).join(". ")}. Nobody can continue. Take the mutexes in the same order in every task.`, link: "freertos-mutexes/6", line: sim.lineOf(ring[0]) });
    }
  }
  for (const v of k.trace.inversions.values())
    if (v.ms > 3) out.push({ sev: "bad", title: "Priority inversion", text: `${v.high} waited ${ms(v.ms)} for '${v.obj}', which ${v.low} holds, because ${v.mid} kept ${v.low} from running. Protect shared things with a mutex. It lends the owner the higher priority.`, link: "freertos-mutexes/4", at: v.t });
  if (rtos && k.started)
    for (const t of live) {
      if (t.state !== "ready" || t === k.cur || t.kind === "main") continue;
      const w = now - Math.max(t.readyAt, t.lastRun);
      if (w > 0.4 * HZ) {
        const l = loads(sim, Math.max(k.trace.start, now - HZ / 2), now);
        const hog = [...k.threads].filter((x) => x !== t && k.rank(x) >= k.rank(t)).sort((a, b) => (l.get(b.id) ?? 0) - (l.get(a.id) ?? 0))[0];
        const same = hog && k.rank(hog) === k.rank(t);
        out.push({ sev: "bad", title: `${t.name} is starving`, text: `It has been ready for ${ms(w / MS)}, but does not get the processor. ${hog ? `${hog.name} (priority ${hog.prio}) uses ${Math.round((l.get(hog.id) ?? 0) * 100)}% and ${same ? "never gives way to a task of the same priority" : "never waits"}. Let it wait for something, or change the priorities.` : ""}`, link: "freertos-scheduler/5", line: hog ? sim.lineOf(hog) : undefined });
      }
    }
  const f = sim.flash;
  if (f.worst > MS) {
    const hurt = [f.lostTicks > 0 ? `FreeRTOS lost ${f.lostTicks} ticks, so every delay got longer` : "", f.lostRx > 0 ? `${f.lostRx} received bytes were lost` : ""].filter(Boolean);
    out.push({ sev: rtos || f.lostRx ? "bad" : "warn", title: `Flash stopped everything for ${ms(f.worst / MS)}`, text: `While a page was erased, no task and no interrupt could run, whatever its priority. ${hurt.length ? `${hurt.join(", and ")}. ` : ""}Erase at a quiet moment, ahead of time.`, link: "flash-freertos/1", line: f.line ? sim.at(f.line) : undefined, at: f.when });
  }
  for (const [page, e] of sim.erased) {
    if (e.n < 3) continue;
    const h = ((10000 - e.n) * (e.last - e.first)) / (e.n - 1) / HZ / 3600;
    if (h < 24 * 365 * 5) out.push({ sev: h < 24 * 60 ? "bad" : "warn", title: `Page ${page} wears out`, text: `It was erased ${e.n} times. At this rate it reaches the guaranteed 10,000 erases after ${h < 48 ? `${+h.toFixed(1)} hours` : `${Math.round(h / 24)} days`}. Save less often, or write new records behind the old ones.`, link: "flash-safe/2", line: f.line ? sim.at(f.line) : undefined });
  }
  for (const t of live) {
    const size = t.hi - t.lo;
    if (t.kind !== "task" || !size) continue;
    const used = t.hi - (t === k.cur ? Math.min(t.min, m.min) : t.min);
    if (used / size > 0.85) out.push({ sev: "warn", title: `${t.name}: the stack is almost full`, text: `${used} of ${size} bytes have been used. One deeper call and it overflows. Give it more room.`, link: "freertos-tasks/5" });
    if (t.missed > 0) out.push({ sev: "warn", title: `${t.name} misses its period`, text: `The next start was already over ${t.missed} ${t.missed === 1 ? "time" : "times"} when it asked to wait. Its work takes too long, or something more urgent is in the way.`, link: "freertos-tasks/4" });
  }
  for (const o of k.objs.values()) if (o.kind === "queue" && o.full > 0) out.push({ sev: "warn", title: `${o.name || "A queue"} was full ${o.full} ${o.full === 1 ? "time" : "times"}`, text: `Data was lost, because the reader is too slow. Make the queue longer than ${o.cap}, read faster, or let the sender wait.`, link: "freertos-queues/4" });
  const span = Math.min(now - k.trace.start, HZ);
  if (rtos && k.started && span > 0.3 * HZ) {
    const l = loads(sim, now - span, now);
    if ((l.get(0) ?? 0) < 0.005) out.push({ sev: "warn", title: "The processor never rests", text: "There was no idle time in the last second. Low priorities may not run at all, and the chip cannot save power.", link: "freertos-scheduler/4" });
    const heavy = [...k.trace.isr].find(([id]) => id !== STALL && (l.get(id) ?? 0) > 0.3);
    if (heavy) out.push({ sev: "warn", title: `${heavy[1].name} takes ${Math.round((l.get(heavy[0]) ?? 0) * 100)}% of the time`, text: "Interrupts block every task. Do less in the handler and wake a task instead.", link: "freertos-signals/2" });
  }
  if (k.o.api === "freertos" && k.started && k.heapTotal && k.heapMin / k.heapTotal < 0.05) out.push({ sev: "tip", title: "The FreeRTOS heap is nearly used up", text: `Only ${k.heapMin} of ${k.heapTotal.toLocaleString("en-US")} bytes were left at the lowest point.` });
  return out;
}
