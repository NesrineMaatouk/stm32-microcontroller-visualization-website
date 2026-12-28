import { makeBuiltins, type Builtins } from "./builtins";
import { compile, typeName, type CT, type Diag, type GlobalVar, type Program, type Source } from "./cc";
import { DtError, lookup } from "./dts";
import { linkHint, sdkHeader, type Kind } from "./headers";
import { Kernel, type Thread } from "./kernel";
import { Fault, FlashChip, HANDLER, HZ, Machine, MS, RAM0, RAM_SIZE, ResetChip, type ResetWhy } from "./machine";

/** row of the recording that stands for "waiting for flash" */
export const STALL = -999;
const RESET: Record<ResetWhy, string> = { watchdog: "watchdog reset", software: "software reset", pin: "reset button", power: "power lost, and back again" };

export interface PFile {
  name: string;
  text: string;
}
export interface Built {
  kind: Kind;
  diags: Diag[];
  program?: Program;
  ms: number;
}

const ROOTS = [...Object.values(HANDLER), "vApplicationStackOverflowHook", "vApplicationMallocFailedHook"];
let table: Record<Kind, Record<string, boolean>> | null = null;
/** Which built-in functions exist, and which of them can wait. */
function builtinTable(kind: Kind): Record<string, boolean> {
  if (!table) {
    const GF = Object.getPrototypeOf(function* () {}).constructor;
    const of = (k: Kind) => {
      const m = new Machine();
      const b = makeBuiltins(m, new Kernel(m, { api: "none", cfg: () => undefined, free: RAM0, nameOf: () => "" }), k, () => {});
      return Object.fromEntries(Object.entries(b).map(([n, f]) => [n, f instanceof GF]));
    };
    table = { bare: of("bare"), hal: of("hal"), freertos: of("freertos"), zephyr: of("zephyr") };
  }
  return table[kind];
}

const KNOWN_CONF = /^CONFIG_(GPIO|ADC|PWM|LOG|LOG_DEFAULT_LEVEL|LOG_MODE_\w+|PRINTK|CONSOLE|UART_CONSOLE|SERIAL|TIMESLICING|TIMESLICE_SIZE|TIMESLICE_PRIORITY|MAIN_STACK_SIZE|MAIN_THREAD_PRIORITY|SYSTEM_WORKQUEUE_STACK_SIZE|SYSTEM_WORKQUEUE_PRIORITY|SYS_CLOCK_TICKS_PER_SEC|HEAP_MEM_POOL_SIZE|THREAD_NAME|THREAD_MONITOR|THREAD_STACK_INFO|INIT_STACKS|EVENTS|ISR_STACK_SIZE|IDLE_STACK_SIZE|NUM_PREEMPT_PRIORITIES|NUM_COOP_PRIORITIES|ASSERT|DEBUG|CBPRINTF_FP_SUPPORT|FPU|REBOOT|WATCHDOG|SENSOR|INPUT|STACK_SENTINEL|NEWLIB_LIBC|PICOLIBC|MINIMAL_LIBC|SCHED_\w+|TRACING|SHELL|SPEED_OPTIMIZATIONS|SIZE_OPTIMIZATIONS)$/;

function readConf(f: PFile, diags: Diag[]): Record<string, string> {
  const out: Record<string, string> = {};
  f.text.split("\n").forEach((raw, i) => {
    const s = raw.replace(/#.*/, "").trim();
    if (!s) return;
    const m = /^(\w+)\s*=\s*(.+)$/.exec(s);
    const bad = (msg: string, sev: Diag["sev"] = "error") => diags.push({ file: f.name, line: i + 1, msg, sev });
    if (!m) return bad(`expected CONFIG_NAME=value, but found '${s}'`);
    if (/\s=|=\s/.test(s)) return bad("Kconfig does not allow spaces around the =");
    if (!m[1].startsWith("CONFIG_")) return bad(`option names start with CONFIG_, so this should be CONFIG_${m[1]}`);
    if (!KNOWN_CONF.test(m[1])) bad(`'${m[1]}' is not known to the simulator, so it has no effect here`, "warning");
    if (m[2] !== "n") out[m[1]] = m[2] === "y" ? "1" : m[2];
    else if (m[1] === "CONFIG_TIMESLICING") out[m[1]] = "0";
  });
  return out;
}

export function build(kind: Kind, files: PFile[]): Built {
  const t0 = performance.now();
  const extra: Diag[] = [];
  const get = (n: string) => files.find((f) => f.name === n);
  let defs: Record<string, string> = { __STM32F1__: "1", STM32F103xB: "1" };
  let dt = null;
  if (kind === "zephyr") {
    const conf = get("prj.conf");
    if (conf) defs = { ...defs, ...readConf(conf, extra) };
    const ov = get("app.overlay");
    try {
      dt = lookup(ov?.text ?? "");
    } catch (e) {
      if (!(e instanceof DtError)) throw e;
      extra.push({ file: "app.overlay", line: e.line, msg: `devicetree: ${e.message}`, sev: "error" });
    }
  }
  if (extra.some((d) => d.sev === "error")) return { kind, diags: extra, ms: performance.now() - t0 };
  const src: Source[] = files.filter((f) => f.name.endsWith(".c"));
  const opts = {
    sources: src,
    find: (n: string) => {
      const own = files.find((f) => f.name === n && f.name.endsWith(".h"));
      return own ?? sdkHeader(n, kind);
    },
    defs,
    dt,
    builtins: builtinTable(kind),
    roots: ROOTS,
    hint: kind === "zephyr" ? linkHint : undefined,
    extraFlash: { bare: 700, hal: 3600, freertos: 9200, zephyr: 17500 }[kind],
    extraRam: (c: (n: string) => number | undefined) =>
      kind === "freertos" ? (c("configTOTAL_HEAP_SIZE") ?? 10240) + 1024 : kind === "zephyr" ? (c("CONFIG_MAIN_STACK_SIZE") ?? 1024) + (c("CONFIG_SYSTEM_WORKQUEUE_STACK_SIZE") ?? 1024) + (c("CONFIG_ISR_STACK_SIZE") ?? 2048) + 320 + (c("CONFIG_HEAP_MEM_POOL_SIZE") ?? 0) : 1536,
  };
  let r: ReturnType<typeof compile>;
  try {
    r = compile(opts);
  } catch (e) {
    r = { diags: [{ file: src[0]?.name ?? "main.c", line: 1, sev: "error", msg: e instanceof RangeError ? "This code is nested too deeply for the simulator" : `The compiler cannot handle something in this file (${(e as Error).message})` }] };
  }
  return { kind, diags: [...extra, ...r.diags], program: r.program, ms: performance.now() - t0 };
}

/* ------------------------------------------------------------------ running */

interface Isr {
  irq: number;
  name: string;
  prio: number;
  gen: Generator<number, number>;
  sp: number;
  lo: number;
  min: number;
  l: number;
  t0: number;
}

export interface Crash {
  msg: string;
  file: string;
  line: number;
  where: string;
}

export class Sim {
  m!: Machine;
  k!: Kernel;
  state: "running" | "paused" | "halted" = "running";
  crash: Crash | null = null;
  serial = "";
  serialV = 0;
  resets: { why: string; t: number }[] = [];
  breaks = new Set<number>();
  /** cycles spent with nothing to do */
  idle = 0;
  private isrs: Isr[] = [];
  private segAt = 0;
  private segId = 0;
  private storm = 0;
  private get inRam() {
    return new Set(this.prog.ramFns.map((f) => f.name));
  }
  private b!: Builtins;
  private held: { l: number; id: number } | null = null;
  private inputs = { down: false, knob: 1.65, temp: 25 };

  /** what flash did to this program */
  flash = { erases: 0, writes: 0, worst: 0, lostTicks: 0, lostRx: 0, line: 0, when: 0 };
  /** erases per page since the start, to work out how long the chip will last */
  erased = new Map<number, { n: number; first: number; last: number }>();

  constructor(
    public built: Built,
    public chip = new FlashChip(),
  ) {
    // the programmer erases the pages it needs and leaves the others alone
    const need = Math.max(1, Math.ceil(built.program!.flash / 1024));
    const over = chip.data.subarray(chip.prog * 1024, need * 1024).some((x) => x !== 255);
    chip.data.fill(255, 0, Math.max(chip.prog, need) * 1024);
    chip.prog = need;
    chip.v++;
    this.boot(0);
    if (over) this.m.note("grow", `Your program has grown and now covers a page that held saved data (it uses pages 0 to ${need - 1}). Reserve space for data in the linker script`);
  }
  get prog(): Program {
    return this.built.program!;
  }

  private boot(at: number) {
    const p = this.prog;
    const kind = this.built.kind;
    const m = new Machine(this.chip);
    m.c = at;
    m.c0 = at;
    m.progPages = this.chip.prog;
    m.ramCode = (l) => p.ramFns.some((f) => f.f === l >> 16 && (l & 0xffff) >= f.a && (l & 0xffff) <= f.b);
    this.m = m;
    const api = kind === "freertos" ? "freertos" : kind === "zephyr" ? "zephyr" : "none";
    const k = new Kernel(m, { api, cfg: p.config, free: RAM0 + p.data, nameOf: (a, h) => this.nameOf(a, h) });
    this.k = k;
    k.trace.start = at;
    this.isrs = [];
    this.segAt = at;
    this.segId = 0;
    this.held = null;
    m.onChar = (c) => {
      this.serial = (this.serial + c).slice(-24000);
      this.serialV++;
    };
    m.onPin = (pin, v) => k.trace.pin(m.c, pin, v);
    m.onErase = (page) => {
      this.flash.erases++;
      this.flash.line = m.l;
      const e = this.erased.get(page);
      if (e) e.n++, (e.last = m.c);
      else this.erased.set(page, { n: 1, first: m.c, last: m.c });
    };
    m.onStall = (a, b, count) => {
      this.close();
      if (!count) return;
      const was = k.lost;
      k.freeze(a, b);
      this.flash.lostTicks += k.lost - was;
      m.halLost += Math.max(0, Math.floor(b / MS) - Math.floor(a / MS) - 1) * MS;
    };
    m.onThaw = (a, b, erase) => {
      k.trace.run(STALL, a, b);
      this.segAt = b;
      const s = k.trace.isr.get(STALL) ?? { name: "flash busy", count: 0, cycles: 0, worst: 0 };
      s.count++;
      s.cycles += b - a;
      s.worst = Math.max(s.worst, b - a);
      k.trace.isr.set(STALL, s);
      // before the scheduler starts nobody is waiting, so that is the right moment to erase
      if (api === "none" ? m.lostRx > 0 : k.started) {
        this.flash.worst = Math.max(this.flash.worst, b - a);
        if (erase) this.flash.when = (a + b) / 2;
      }
      if (!erase) this.flash.writes++;
      this.flash.lostRx += m.lostRx;
      m.lostRx = 0;
    };
    m.onOver = (fn) => {
      const who = this.who();
      const t = this.isrs.length ? null : k.cur;
      const size = t ? t.hi - t.lo : 0;
      throw new Fault(`Stack overflow in ${who}, inside ${fn}(). ${t && t.kind === "task" ? `Its stack has ${size.toLocaleString("en-US")} bytes. Give it more in ${api === "zephyr" ? "K_THREAD_DEFINE" : "xTaskCreate"}, or use smaller local arrays` : "Use smaller local arrays or less recursion"}`);
    };
    this.b = makeBuiltins(m, k, kind, () => {});
    let mod: { init(): void; fns: Record<string, (...a: number[]) => Generator<number, number>> };
    try {
      mod = new Function("S", "B", p.js)(m, this.b);
    } catch (e) {
      throw new Error(e instanceof EvalError ? "This page is not allowed to run generated code, so the simulator cannot start here" : `internal compiler error: ${(e as Error).message}`);
    }
    for (const s of p.strings) for (let i = 0; i <= s.text.length; i++) m.i1(s.addr + i, i < s.text.length ? s.text.charCodeAt(i) & 255 : 0);
    mod.init();
    for (const [n, a] of p.fnAddr) {
      const own = mod.fns[n];
      const bi = this.b[n];
      if (own) m.fns.set(a, own);
      else if (bi) m.fns.set(a, function* (...x: number[]) {
          const r = bi(...x);
          return Number(typeof r === "object" && r ? yield* r : (r ?? 0));
        });
    }
    this.fns = mod.fns;
    this.knob(this.inputs.knob);
    this.temp(this.inputs.temp);
    if (this.inputs.down) this.press(true);
    m.drive.set("PA10", 1);
    const top = RAM0 + RAM_SIZE;
    if (api === "zephyr") {
      k.started = true;
      const c = p.config;
      const ms = c("CONFIG_MAIN_STACK_SIZE") ?? 1024;
      k.spawn({ name: "main", kind: "main", prio: c("CONFIG_MAIN_THREAD_PRIORITY") ?? 0, lo: k.malloc(ms), size: ms, run: () => mod.fns.main() });
      k.startWork(c("CONFIG_SYSTEM_WORKQUEUE_STACK_SIZE") ?? 1024);
      for (const t of p.threads) {
        const g = p.globals.find((x) => x.name === t.name)!;
        m.i4(g.addr, g.addr);
        k.spawn({ name: t.name, prio: t.prio, lo: k.malloc(t.stack), size: t.stack, handle: g.addr, run: () => mod.fns[t.entry](...t.args), delay: t.delay < 0 ? -1 : t.delay * MS });
      }
    } else {
      const lo = api === "freertos" ? top - 1024 : RAM0 + p.data;
      k.spawn({ name: "main", kind: "main", prio: 0, lo, size: top - lo, run: () => mod.fns.main() });
    }
  }
  private fns: Record<string, (...a: number[]) => Generator<number, number>> = {};

  private nameOf(a: number, handle: boolean): string {
    for (const g of this.prog.globals) {
      if (g.sys) continue;
      if (handle ? g.t.k === "ptr" && this.m.ru4(g.addr) === a : g.addr === a || (g.t.k === "struct" && a > g.addr && a < g.addr + g.t.s)) return g.name.replace(/^\w+\./, "");
      if (handle && g.t.k === "arr" && g.t.of.k === "ptr") for (let i = 0; i < g.t.n; i++) if (this.m.ru4(g.addr + i * 4) === a) return `${g.name}[${i}]`;
      if (handle && g.t.k === "struct") for (const f of g.t.f) if (f.t.k === "ptr" && this.m.ru4(g.addr + f.o) === a) return `${g.name}.${f.n}`;
    }
    return "";
  }
  who(): string {
    const i = this.isrs[this.isrs.length - 1];
    return i ? i.name : (this.k.cur?.name ?? "idle");
  }
  at(l: number): { file: string; line: number } {
    return { file: this.prog.files[l >> 16] || "", line: l & 0xffff };
  }

  /* ---- inputs */

  press(down: boolean) {
    this.inputs.down = down;
    this.m.set("PA0", down ? 0 : undefined);
  }
  knob(v: number) {
    this.inputs.knob = v;
    this.m.volts.set("PA1", v);
  }
  temp(c: number) {
    this.inputs.temp = c;
    this.m.volts.set("PA2", 0.5 + c / 100);
  }
  send(s: string) {
    this.m.receive(s);
  }

  /* ---- scheduling */

  private close() {
    const t = this.m.c;
    const d = t - this.segAt;
    if (d > 0) {
      const id = this.segId;
      const tr = this.k.trace;
      tr.run(id, this.segAt, t);
      if (id > 0) {
        const th = this.k.threads.find((x) => x.id === id)!;
        th.cycles += d;
        th.lastRun = t;
        this.invert(th, d);
      } else if (id === 0) this.idle += d;
      else {
        tr.isrCycles += d;
        const s = tr.isr.get(id);
        if (s) s.cycles += d;
      }
    }
    this.segAt = t;
  }
  /** Looks for a task that waits for a lock whose owner cannot run because of this one. */
  private invert(run: Thread, d: number) {
    const k = this.k;
    for (const h of k.threads) {
      if (h.state !== "blocked" || !h.on || k.rank(h) <= k.rank(run)) continue;
      const own = h.on.owner ?? (h.on.kind === "semaphore" ? h.on.taker : null);
      if (!own || own === run || own === h || own.state !== "ready" || k.rank(own) >= k.rank(run)) continue;
      const key = `${h.name}|${own.name}|${run.name}`;
      const e = k.trace.inversions.get(key);
      if (e) e.ms += d / MS;
      else k.trace.inversions.set(key, { high: h.name, low: own.name, mid: run.name, obj: h.on.name, ms: d / MS, t: this.m.c });
    }
  }
  private save() {
    const i = this.isrs[this.isrs.length - 1];
    const c = i ?? this.k.cur;
    if (!c) return;
    c.sp = this.m.sp;
    c.min = Math.min(c.min, this.m.min);
    c.l = this.m.l;
  }
  private load(c: { sp: number; min: number; lo: number; l: number }) {
    this.m.sp = c.sp;
    this.m.min = c.min;
    this.m.lo = c.lo;
    this.m.l = c.l;
  }

  private takeIrq(): boolean {
    const m = this.m;
    const k = this.k;
    const top = this.isrs[this.isrs.length - 1];
    const act = top ? top.prio : 16;
    let best = 99;
    let bp = act;
    let any = false;
    if (m.request(-1)) {
      any = true;
      if (15 < bp) (best = -1), (bp = 15);
    }
    for (const n of m.enabled.keys()) {
      if (!m.request(n)) continue;
      any = true;
      const p = m.prio.get(n) ?? 0;
      if (p < bp || (p === bp && best !== 99 && n < best)) (best = n), (bp = p);
    }
    const sw = k.softIsr.length > 0 && act > 14;
    if (!any && !k.softIsr.length) m.dirty = false;
    if (m.primask || (m.crit && bp >= 5)) return false;
    if (best === 99 && !sw) return false;
    // the vector table and the handler are read from flash, unless both were moved to SRAM
    if (m.fl.busy > m.c && !(m.vtorInRam && best !== 99 && this.inRam.has(HANDLER[best]))) m.stall();
    this.close();
    this.save();
    let gen: Generator<number, number>;
    let name: string;
    if (best === 99) {
      const s = k.softIsr.shift()!;
      best = 1000;
      bp = 14;
      name = s.name;
      gen = s.gen();
    } else {
      if (best === -1) m.tick.pend = false;
      m.soft.delete(best);
      name = HANDLER[best] ?? `IRQ ${best}`;
      const h = this.fns[name];
      if (!h) throw new Fault(`An interrupt arrived, but there is no ${name}(). The chip is now stuck in Default_Handler. Check the spelling of the function`);
      gen = h();
    }
    if (++this.storm === 400) m.note(`storm${best}`, `${name} runs again and again without a break. Its flag is probably never cleared, so nothing else gets a turn`);
    m.c += 12;
    m.wakes++;
    // handlers use the main stack: on top of main() in a bare program, their own area with an RTOS
    const main = k.threads[0];
    const own = this.built.kind === "zephyr" ? 2048 : 1024;
    const base = this.isrs.length ? this.m.sp - 32 : this.built.kind === "bare" || this.built.kind === "hal" ? main.sp - 32 : RAM0 + RAM_SIZE - 8;
    const lo = this.built.kind === "bare" || this.built.kind === "hal" ? main.lo : RAM0 + RAM_SIZE - own;
    const i: Isr = { irq: best, name, prio: bp, gen, sp: base, lo, min: base, l: m.l, t0: m.c };
    this.isrs.push(i);
    this.load(i);
    k.isr = best;
    k.isrPrio = bp;
    this.segId = -(best + 2);
    const s = k.trace.isr.get(this.segId) ?? { name, count: 0, cycles: 0, worst: 0 };
    s.count++;
    k.trace.isr.set(this.segId, s);
    return true;
  }
  private endIsr() {
    this.m.c += 12;
    this.close();
    const i = this.isrs.pop()!;
    const s = this.k.trace.isr.get(-(i.irq + 2));
    if (s) s.worst = Math.max(s.worst, this.m.c - i.t0);
    const p = this.isrs[this.isrs.length - 1];
    this.k.isr = p ? p.irq : null;
    this.k.isrPrio = p ? p.prio : 16;
    if (p) this.load(p);
    else if (this.k.cur) this.load(this.k.cur);
    this.segId = p ? -(p.irq + 2) : (this.k.cur?.id ?? 0);
    this.m.dirty = true;
  }

  private switchTo(t: Thread | null) {
    const k = this.k;
    if (k.cur === t) return;
    this.save();
    if (k.started && k.o.api !== "none") this.m.c += 84;
    this.close();
    const old = k.cur;
    if (old && old.state === "ready") {
      old.readyAt = this.m.c;
      k.trace.mark(this.m.c, old.id, "ready", "preempted");
    }
    k.cur = t;
    this.segId = t?.id ?? 0;
    if (!t) return;
    t.runs++;
    t.worst = Math.max(t.worst, this.m.c - t.readyAt);
    k.trace.mark(this.m.c, t.id, "running");
    this.load(t);
    k.switched();
  }

  /** One decision: handle what is due, choose who runs, and let it run until the next event. */
  private turn(end: number, slow: boolean) {
    const m = this.m;
    const k = this.k;
    while (m.ev.length && m.ev[0].t <= m.c) {
      const e = m.ev.shift()!;
      e.fn(e.t);
    }
    if (m.dirty || k.softIsr.length) this.takeIrq();
    let gen: Generator<number, number> | null;
    if (this.isrs.length) gen = this.isrs[this.isrs.length - 1].gen;
    else {
      const t = k.pick();
      this.switchTo(t);
      if (!t) {
        // nothing is ready: jump to the next event
        const n = Math.min(end, m.ev[0]?.t ?? Infinity);
        if (n > m.c) m.c = n;
        this.close();
        this.storm = 0;
        return;
      }
      gen = t.gen;
      this.storm = 0;
    }
    if (m.fl.busy > m.c && !m.ramCode(m.l)) m.stall();
    m.next = Math.min(m.ev[0]?.t ?? Infinity, end, m.c + 250000);
    m.lim = slow || m.fl.busy > m.c ? 0 : m.next;
    const r = gen!.next();
    if (r.done) {
      if (this.isrs.length) this.endIsr();
      else {
        const t = k.cur!;
        if (t.kind === "task" && k.o.api === "freertos") throw new Fault(`The task ${t.name} returned from its function. A task has to loop for ever, or end with vTaskDelete(NULL)`);
        this.save();
        if (k.o.api === "none") {
          m.note("mainend", "main() ended. On a real chip there is nothing to return to, so firmware normally stays in while (1)");
          this.close();
          t.state = "dead";
        } else k.kill(t);
      }
    } else if (r.value === 2) {
      // WFI: the time counts as sleep and not as work
      this.k.trace.run(0, this.segAt, m.c);
      this.idle += m.c - this.segAt;
      this.segAt = m.c;
    }
  }

  /** The reset button on the board: memory is cleared, flash stays. */
  reset() {
    if (this.state === "halted") return;
    this.guard(() => {
      throw new ResetChip("pin");
    });
  }

  /** Runs for a number of cycles, or until the time budget (real milliseconds) is used up. */
  advance(cycles: number, budget = 12) {
    const end = this.m.c + cycles;
    const t0 = performance.now();
    const slow = this.breaks.size > 0;
    let n = 0;
    this.guard(() => {
      while (this.m.c < end && this.state === "running") {
        this.turn(end, slow);
        if (slow && this.breaks.has(this.m.l)) {
          const id = this.segId;
          if (!(this.held && this.held.l === this.m.l && this.held.id === id)) {
            this.held = { l: this.m.l, id };
            this.state = "paused";
            break;
          }
        } else if (this.held && this.m.l !== this.held.l) this.held = null;
        if ((++n & 31) === 0 && performance.now() - t0 > budget) break;
      }
      this.close();
    });
    return this.m.c;
  }

  /** Executes one line, wherever the processor is. */
  step() {
    if (this.state === "halted") return;
    const l = this.m.l;
    const id = this.segId;
    const end = this.m.c + 5 * HZ;
    const t0 = performance.now();
    this.state = "running";
    this.guard(() => {
      do this.turn(end, true);
      while (this.m.c < end && this.state === "running" && ((this.m.l === l && this.segId === id) || this.segId === 0) && performance.now() - t0 < 400);
      this.close();
    });
    this.held = { l: this.m.l, id: this.segId };
    if (this.state === "running") this.state = "paused";
  }

  private guard(f: () => void) {
    try {
      f();
    } catch (e) {
      if (e instanceof ResetChip) {
        const t = this.m.c;
        this.resets.push({ why: e.why, t });
        this.serial += `\n[${RESET[e.why]}]\n`;
        this.serialV++;
        const csr = { watchdog: 1 << 29, software: 1 << 28, power: 1 << 27, pin: 0 }[e.why];
        this.boot(t + MS);
        this.m.rcc.csr |= csr;
        return;
      }
      const msg = e instanceof Fault ? e.message : e instanceof RangeError ? "The program calls itself too deeply" : null;
      if (msg === null) throw e;
      this.close();
      this.state = "halted";
      this.crash = { msg, ...this.at(this.m.l), where: this.who() };
    }
  }

  /** Where each task stands in the source. */
  lineOf(t: Thread) {
    return this.at(t === this.k.cur && !this.isrs.length ? this.m.l : t.l);
  }
  get seconds() {
    return this.m.c / HZ;
  }

  /* ---- variables */

  vars(): { name: string; type: string; value: string }[] {
    return this.prog.globals
      .filter((g) => !g.sys && !g.con)
      .map((g) => ({ name: g.name.replace(/^(\w+)\./, "$1(): "), type: typeName(g.t), value: this.show(g) }));
  }
  private show(g: GlobalVar) {
    return this.val(g.t, g.addr, 0);
  }
  private val(t: CT, a: number, d: number): string {
    const m = this.m;
    try {
      switch (t.k) {
        case "int": {
          if (t.b) return m.ru1(a) ? "true" : "false";
          const v = t.s === 1 ? (t.u ? m.ru1(a) : m.ri1(a)) : t.s === 2 ? (t.u ? m.ru2(a) : m.ri2(a)) : t.s === 4 ? (t.u ? m.ru4(a) : m.ri4(a)) : m.ri8(a);
          return `${v}`;
        }
        case "flt":
          return `${+(t.s === 4 ? m.rf4(a) : m.rf8(a)).toPrecision(6)}`;
        case "ptr": {
          const v = m.ru4(a);
          if (!v) return "NULL";
          const th = this.k.threads.find((x) => x.handle === v);
          if (th) return `task ${th.name}`;
          const o = this.k.objs.get(v);
          if (o) return o.kind === "queue" ? `queue, ${o.items.length} of ${o.cap}` : o.kind === "semaphore" ? `semaphore, ${o.count}` : o.kind === "mutex" ? `mutex, ${o.owner ? `held by ${o.owner.name}` : "free"}` : o.kind;
          return `0x${v.toString(16).toUpperCase()}`;
        }
        case "arr": {
          if (t.of.k === "int" && t.of.s === 1 && !t.of.u) return JSON.stringify(m.str(a, Math.min(40, t.n)));
          const n = Math.min(t.n, d ? 4 : 8);
          const s = Array.from({ length: n }, (_, i) => this.val(t.of, a + i * size(t.of), d + 1));
          return `{ ${s.join(", ")}${t.n > n ? ", …" : ""} }`;
        }
        case "struct": {
          const o = this.k.objs.get(a);
          if (o) return o.kind === "queue" ? `${o.items.length} of ${o.cap}` : o.kind === "semaphore" ? `count ${o.count}` : o.kind === "mutex" ? (o.owner ? `held by ${o.owner.name}` : "free") : o.kind;
          return d > 1 ? "{…}" : `{ ${t.f.slice(0, 5).map((f) => `${f.n} = ${this.val(f.t, a + f.o, d + 1)}`).join(", ")}${t.f.length > 5 ? ", …" : ""} }`;
        }
        default:
          return "";
      }
    } catch {
      return "?";
    }
  }
}
const size = (t: CT): number => (t.k === "arr" ? t.n * size(t.of) : t.k === "struct" || t.k === "int" || t.k === "flt" ? t.s : 4);
