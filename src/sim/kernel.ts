import { Fault, HZ, MS, Machine, RAM0, RAM_SIZE } from "./machine";

/**
 * The scheduler shared by the FreeRTOS and Zephyr APIs, plus a recorder for the task analyzer.
 * A task is a JavaScript generator: it hands control back at every statement, and the kernel
 * decides who continues. Blocking calls are generators too, so they can wait inside.
 */

export type TState = "ready" | "blocked" | "suspended" | "dead" | "new";

export interface Thread {
  id: number;
  name: string;
  kind: "task" | "main" | "sys";
  prio: number;
  base: number;
  coop: boolean;
  state: TState;
  gen: Generator<number, number> | null;
  sp: number;
  lo: number;
  hi: number;
  min: number;
  l: number;
  why: string;
  on: KObj | null;
  woke: boolean;
  seq: number;
  cycles: number;
  runs: number;
  readyAt: number;
  worst: number;
  handle: number;
  heap: number[];
  note: number;
  noted: boolean;
  held: number;
  missed: number;
  waitBits?: { bits: number; all: boolean };
  /** set when a notification wait is what blocks this task */
  born: number;
  lastRun: number;
}

export interface KObj {
  id: number;
  kind: "queue" | "semaphore" | "mutex" | "events" | "timer" | "work";
  addr: number;
  name: string;
  wait: Thread[];
  send: Thread[];
  items: Uint8Array[];
  cap: number;
  size: number;
  count: number;
  max: number;
  owner: Thread | null;
  depth: number;
  bits: number;
  /** last task that took a semaphore, to recognise one used as a lock */
  taker: Thread | null;
  peak: number;
  full: number;
  binary?: boolean;
  t?: { period: number; auto: boolean; cb: number; id: number; stop: number; on: boolean; status: number };
}

/* ------------------------------------------------------------------ recorder */

export interface Seg {
  /** thread id, or -(irq + 2) for interrupts */
  r: number;
  a: number;
  b: number;
}
export interface StateMark {
  t: number;
  id: number;
  s: TState | "running";
  why: string;
}
export interface TEvent {
  t: number;
  r: number;
  k: "send" | "recv" | "give" | "take" | "wake" | "wait" | "inherit" | "create" | "exit" | "mark" | "timeout" | "full" | "timer" | "bits";
  obj: string;
  txt: string;
}
export interface PinMark {
  t: number;
  pin: string;
  v: number;
}
/** H waited for L while M ran. */
export interface Inversion {
  high: string;
  low: string;
  mid: string;
  obj: string;
  ms: number;
  t: number;
}

const CAP = 24000;
const trim = <T>(a: T[]) => a.length > CAP && a.splice(0, CAP / 4);

export class Trace {
  segs: Seg[] = [];
  marks: StateMark[] = [];
  events: TEvent[] = [];
  pins: PinMark[] = [];
  inversions = new Map<string, Inversion>();
  isr = new Map<number, { name: string; count: number; cycles: number; worst: number }>();
  isrCycles = 0;
  start = 0;

  run(r: number, a: number, b: number) {
    if (b <= a) return;
    const l = this.segs[this.segs.length - 1];
    if (l && l.r === r && a - l.b < 2) l.b = b;
    else this.segs.push({ r, a, b });
    if (trim(this.segs)) this.start = Math.max(this.start, this.segs[0].a);
  }
  mark(t: number, id: number, s: StateMark["s"], why = "") {
    this.marks.push({ t, id, s, why });
    trim(this.marks);
  }
  ev(t: number, r: number, k: TEvent["k"], obj = "", txt = "") {
    this.events.push({ t, r, k, obj, txt });
    trim(this.events);
  }
  pin(t: number, pin: string, v: number) {
    this.pins.push({ t, pin, v });
    trim(this.pins);
  }
}

/* ------------------------------------------------------------------ kernel */

export interface KernelOpts {
  api: "none" | "freertos" | "zephyr";
  cfg: (n: string) => number | undefined;
  /** first free SRAM address after the variables */
  free: number;
  nameOf: (addr: number, isHandle: boolean) => string;
}

export class Kernel {
  threads: Thread[] = [];
  objs = new Map<number, KObj>();
  cur: Thread | null = null;
  started = false;
  locked = 0;
  /** current interrupt number, or null in thread mode */
  isr: number | null = null;
  isrPrio = 16;
  isrYield = false;
  /** a woken task that has to wait for the next tick, because the interrupt did not ask for a switch */
  hold = false;
  t0 = 0;
  period = MS;
  trace = new Trace();
  softIsr: { name: string; gen: () => Generator<number, number> }[] = [];
  private seq = 0;
  private ids = 0;
  private oid = 0;
  private slicing: boolean;
  private slice: number;
  private preempt: boolean;
  private syscall: number;
  /* heap */
  private heapLo = 0;
  private heapSize = 0;
  private blocks: { a: number; n: number; used: boolean }[] = [];
  heapMin = 0;
  private tmrQ: { obj: KObj; cb: number }[] = [];
  private tmrT: Thread | null = null;
  private wrkQ: KObj[] = [];
  private wrkT: Thread | null = null;

  constructor(
    public m: Machine,
    public o: KernelOpts,
  ) {
    const c = o.cfg;
    this.slicing = (c("configUSE_TIME_SLICING") ?? 1) !== 0;
    this.preempt = (c("configUSE_PREEMPTION") ?? 1) !== 0;
    this.slice = o.api === "zephyr" ? (c("CONFIG_TIMESLICING") === 0 ? 0 : (c("CONFIG_TIMESLICE_SIZE") ?? 20)) * MS : 0;
    this.period = o.api === "zephyr" ? HZ / (c("CONFIG_SYS_CLOCK_TICKS_PER_SEC") ?? 10000) : HZ / (c("configTICK_RATE_HZ") ?? 1000);
    this.syscall = c("configLIBRARY_MAX_SYSCALL_INTERRUPT_PRIORITY") ?? 5;
    if (o.api === "freertos") this.heapInit(o.free, c("configTOTAL_HEAP_SIZE") ?? 10240);
    if (o.api === "zephyr") this.heapInit(o.free, (c("CONFIG_HEAP_MEM_POOL_SIZE") ?? 0) + this.stacks());
  }
  private stacks() {
    return RAM0 + RAM_SIZE - this.o.free - 64;
  }

  rank = (t: Thread) => (this.o.api === "zephyr" ? -t.prio : t.prio);
  get now() {
    return this.m.c;
  }
  ticks() {
    return Math.floor((this.now - this.t0) / this.period + 1e-9);
  }

  /* ---- heap (first fit with joining, like heap_4) */

  private heapInit(a: number, n: number) {
    this.heapLo = Math.ceil(a / 8) * 8;
    this.heapSize = Math.floor(n / 8) * 8;
    this.blocks = [{ a: this.heapLo, n: this.heapSize, used: false }];
    this.heapMin = this.heapSize;
  }
  heapFree() {
    return this.blocks.reduce((s, b) => s + (b.used ? 0 : b.n), 0);
  }
  get heapTotal() {
    return this.heapSize;
  }
  malloc(n: number): number {
    const need = Math.ceil((n + 8) / 8) * 8;
    const i = this.blocks.findIndex((b) => !b.used && b.n >= need);
    if (i < 0) return 0;
    const b = this.blocks[i];
    if (b.n > need) this.blocks.splice(i + 1, 0, { a: b.a + need, n: b.n - need, used: false });
    b.n = need;
    b.used = true;
    this.heapMin = Math.min(this.heapMin, this.heapFree());
    return b.a + 8;
  }
  free(a: number) {
    if (!a) return;
    const i = this.blocks.findIndex((b) => b.a + 8 === a && b.used);
    if (i < 0) throw new Fault("free() was called with an address that is not in use");
    this.blocks[i].used = false;
    for (let j = this.blocks.length - 1; j > 0; j--)
      if (!this.blocks[j].used && !this.blocks[j - 1].used) {
        this.blocks[j - 1].n += this.blocks[j].n;
        this.blocks.splice(j, 1);
      }
  }

  /* ---- threads */

  spawn(p: { name: string; prio: number; lo: number; size: number; kind?: Thread["kind"]; handle?: number; heap?: number[]; run: () => Generator<number, number>; delay?: number }): Thread {
    const t: Thread = {
      id: ++this.ids, name: p.name, kind: p.kind ?? "task", prio: p.prio, base: p.prio, coop: this.o.api === "zephyr" && p.prio < 0, state: "new", gen: null, sp: p.lo + p.size, lo: p.lo, hi: p.lo + p.size, min: p.lo + p.size - 64, l: this.m.l, why: "", on: null, woke: false, seq: 0, cycles: 0, runs: 0, readyAt: 0, worst: 0, handle: p.handle ?? 0, heap: p.heap ?? [], note: 0, noted: false, held: 0, missed: 0, born: this.now, lastRun: this.now,
    };
    t.sp -= 32;
    t.gen = p.run();
    this.threads.push(t);
    this.trace.ev(this.now, this.where(), "create", "", t.name);
    if (p.delay) {
      t.state = "blocked";
      t.why = "start delay";
      this.trace.mark(this.now, t.id, "blocked", t.why);
      if (p.delay > 0) this.m.at(this.now + p.delay, `wake${t.id}`, () => this.ready(t));
    } else this.ready(t);
    return t;
  }
  where() {
    return this.isr !== null ? -(this.isr + 2) : (this.cur?.id ?? 0);
  }

  ready(t: Thread) {
    if (t.state === "ready" || t.state === "dead") return;
    this.m.off(`wake${t.id}`);
    t.state = "ready";
    t.why = "";
    t.on = null;
    t.seq = ++this.seq;
    t.readyAt = this.now;
    this.trace.mark(this.now, t.id, "ready");
    if (!this.cur || this.cur.state !== "ready" || this.rank(t) > this.rank(this.cur)) {
      if (this.isr !== null && this.o.api === "freertos" && this.started && this.cur?.state === "ready") this.hold = true;
      this.m.yieldNow();
    }
  }

  /** The task that should run now. */
  pick(): Thread | null {
    const c = this.cur;
    if (c && c.state === "ready") {
      if (!this.started && this.o.api === "freertos") return c;
      if (this.locked || this.m.crit || this.m.primask || this.hold) return c;
    }
    let best: Thread | null = null;
    for (const t of this.threads) {
      if (t.state !== "ready") continue;
      if (!this.started && t.kind !== "main") continue;
      if (!best || this.rank(t) > this.rank(best) || (this.rank(t) === this.rank(best) && t.seq < best.seq)) best = t;
    }
    if (c && c.state === "ready" && best && best !== c && (c.coop || !this.preempt) && !this.giveUp) return c;
    this.giveUp = false;
    return best;
  }
  giveUp = false;

  yieldCpu() {
    const c = this.cur;
    if (!c) return;
    c.seq = ++this.seq;
    this.giveUp = true;
    this.hold = false;
    this.m.yieldNow();
  }

  /** ticks that were lost while the processor could not answer */
  lost = 0;
  /**
   * SysTick remembers one interrupt and forgets the rest, so FreeRTOS time stands still during a
   * long stall. Every delay that is running gets longer by the lost ticks.
   */
  freeze(a: number, b: number) {
    if (this.o.api !== "freertos" || !this.started) return;
    const n = Math.floor((b - this.t0) / this.period) - Math.floor((a - this.t0) / this.period) - 1;
    if (n <= 0) return;
    this.lost += n;
    this.shift(n);
  }
  /** Moves the time of the kernel back by n ticks, or forward when n is negative. */
  shift(n: number) {
    this.t0 += n * this.period;
    for (const e of this.m.ev) if (/^(wake|ktm)/.test(e.key)) e.t += n * this.period;
    this.m.ev.sort((x, y) => x.t - y.t);
    this.m.yieldNow();
  }

  /** Called on every tick once the scheduler runs. */
  private onTick = (t: number) => {
    this.m.at(t + this.period, "tick", this.onTick);
    if (this.m.stalled) return;
    // the tick handler is in flash: if flash is busy, everything waits here
    if (this.m.fl.busy > this.m.c && !this.m.crit && !this.m.primask) this.m.stall();
    this.m.c += 55;
    this.trace.isrCycles += 55;
    this.hold = false;
    const c = this.cur;
    if (c && c.state === "ready" && this.slicing && this.preempt && !this.locked) {
      if (this.threads.some((x) => x !== c && x.state === "ready" && x.prio === c.prio)) c.seq = ++this.seq;
    }
    this.m.yieldNow();
  };
  /** Zephyr only interrupts a thread when another one of the same priority is waiting. */
  switched() {
    if (this.o.api !== "zephyr" || !this.slice) return;
    this.m.off("slice");
    const c = this.cur;
    if (!c || c.coop || c.prio < (this.o.cfg("CONFIG_TIMESLICE_PRIORITY") ?? 0)) return;
    this.m.at(this.now + this.slice, "slice", () => {
      if (this.cur === c && c.state === "ready") {
        if (this.threads.some((x) => x !== c && x.state === "ready" && x.prio === c.prio)) c.seq = ++this.seq;
        this.m.yieldNow();
        this.switched();
      }
    });
  }
  setSlice(ms: number) {
    this.slice = ms * MS;
    this.switched();
  }

  start() {
    this.started = true;
    this.t0 = this.now;
    if (this.o.api !== "freertos") return;
    this.m.at(this.now + this.period, "tick", this.onTick);
    if ((this.o.cfg("configUSE_TIMERS") ?? 1) !== 0) {
      const size = (this.o.cfg("configTIMER_TASK_STACK_DEPTH") ?? 160) * 4;
      const lo = this.malloc(size);
      if (lo) this.tmrT = this.spawn({ name: "Tmr Svc", kind: "sys", prio: this.o.cfg("configTIMER_TASK_PRIORITY") ?? 2, lo, size, heap: [lo], run: () => this.timerTask() });
    }
  }

  /* ---- waiting */

  private canWait(what: string) {
    if (this.isr !== null) throw new Fault(`${what} was called inside an interrupt and tried to wait. An interrupt can never block${this.o.api === "freertos" ? ". Use the FromISR version" : ". Use K_NO_WAIT here"}`);
    if (!this.started || !this.cur) throw new Fault(`${what} has to wait, but the scheduler is not running yet. Call it from a task`);
    if (this.m.crit) this.m.note(`crit${what}`, `${what} waits inside a critical section. Interrupts stay off for the whole time`);
    if (this.locked) throw new Fault(`${what} was called while the scheduler is suspended`);
  }

  /** Blocks the running task until it is woken or the time is over. Returns true when woken. */
  *block(why: string, obj: KObj | null, list: Thread[] | null, until: number): Generator<number, boolean> {
    const t = this.cur!;
    t.state = "blocked";
    t.why = why;
    t.on = obj;
    t.woke = false;
    this.trace.mark(this.now, t.id, "blocked", why);
    if (obj) this.trace.ev(this.now, t.id, "wait", obj.name, why);
    list?.push(t);
    if (until !== Infinity)
      this.m.at(Math.max(this.now + 1, until), `wake${t.id}`, () => {
        const i = list?.indexOf(t) ?? -1;
        if (i >= 0) list!.splice(i, 1);
        if (obj) this.trace.ev(this.now, t.id, "timeout", obj.name, why);
        this.ready(t);
      });
    this.m.yieldNow();
    yield 1;
    this.m.c += 90;
    return t.woke;
  }
  /** Wakes the most urgent waiting task; the longest wait wins a tie. */
  private wake(list: Thread[]): Thread | null {
    if (!list.length) return null;
    let b = 0;
    list.forEach((t, i) => this.rank(t) > this.rank(list[b]) && (b = i));
    const t = list.splice(b, 1)[0];
    t.woke = true;
    this.ready(t);
    return t;
  }
  private drop(t: Thread) {
    for (const o of this.objs.values()) {
      o.wait = o.wait.filter((x) => x !== t);
      o.send = o.send.filter((x) => x !== t);
    }
  }

  /** Time at which a wait ends: FreeRTOS counts whole ticks, Zephyr rounds up to its finer tick. */
  until(ticks: number): number {
    if (ticks === Infinity) return Infinity;
    return this.t0 + (this.ticks() + ticks) * this.period;
  }
  untilUs(us: number): number {
    if (us < 0) return Infinity;
    return this.t0 + (Math.ceil((this.now - this.t0 + us * 72) / this.period) + 1) * this.period;
  }

  sleepUntil = function* (this: Kernel, t: number, why: string, what: string): Generator<number, boolean> {
    this.canWait(what);
    return yield* this.block(why, null, null, t);
  };

  /* ---- objects */

  obj(kind: KObj["kind"], addr: number, p: Partial<KObj> = {}): KObj {
    const o: KObj = { id: ++this.oid, kind, addr, name: "", wait: [], send: [], items: [], cap: 0, size: 0, count: 0, max: 1, owner: null, depth: 0, bits: 0, taker: null, peak: 0, full: 0, ...p };
    this.objs.set(addr, o);
    return o;
  }
  get(addr: number, kind: KObj["kind"][], what: string): KObj {
    const o = this.objs.get(addr);
    if (!o) throw new Fault(addr === 0 ? `${what} was called with NULL. The object was not created, or creating it failed because the heap is full` : `${what} was called with something that is not a ${kind[0]}`);
    if (!kind.includes(o.kind)) throw new Fault(`${what} needs a ${kind[0]}, but was given a ${o.kind}`);
    if (!o.name) o.name = this.o.nameOf(addr, this.o.api === "freertos") || `${o.kind} ${o.id}`;
    return o;
  }

  isrCheck(what: string) {
    if (this.isr === null) return;
    if (this.o.api === "freertos" && this.isrPrio < this.syscall)
      throw new Fault(`configASSERT failed: the interrupt has priority ${this.isrPrio}, but interrupts that call FreeRTOS functions need ${this.syscall} or a higher number. Set it with NVIC_SetPriority before enabling the interrupt (${what})`);
  }
  noIsr(what: string, alt: string) {
    if (this.isr !== null && this.o.api === "freertos") throw new Fault(`${what}() was called from an interrupt. Use ${alt}() there`);
  }

  *send(o: KObj, addr: number, ticks: number, what: string, front = false, zephyr = false): Generator<number, boolean> {
    const data = this.m.bytes(addr, o.size);
    this.m.c += 180;
    const end = ticks === 0 ? this.now : zephyr ? this.untilUs(ticks) : this.until(ticks);
    for (;;) {
      if (o.items.length < o.cap) {
        if (front) o.items.unshift(data);
        else o.items.push(data);
        o.peak = Math.max(o.peak, o.items.length);
        this.trace.ev(this.now, this.where(), "send", o.name, `${o.items.length} of ${o.cap}`);
        this.wake(o.wait);
        return true;
      }
      if (ticks === 0 || this.now >= end) {
        o.full++;
        this.trace.ev(this.now, this.where(), "full", o.name, "queue is full");
        return false;
      }
      this.canWait(what);
      yield* this.block(`space in ${o.name}`, o, o.send, end);
    }
  }
  *recv(o: KObj, addr: number, ticks: number, what: string, peek = false, zephyr = false): Generator<number, boolean> {
    this.m.c += 180;
    const end = ticks === 0 ? this.now : zephyr ? this.untilUs(ticks) : this.until(ticks);
    for (;;) {
      if (o.items.length) {
        const d = peek ? o.items[0] : o.items.shift()!;
        this.m.put(addr, d);
        if (!peek) {
          this.trace.ev(this.now, this.where(), "recv", o.name, `${o.items.length} of ${o.cap}`);
          this.wake(o.send);
        }
        return true;
      }
      if (ticks === 0 || this.now >= end) return false;
      this.canWait(what);
      yield* this.block(`${o.name} (empty)`, o, o.wait, end);
    }
  }
  give(o: KObj): boolean {
    this.m.c += 120;
    if (o.count >= o.max && !o.wait.length) return false;
    this.trace.ev(this.now, this.where(), "give", o.name);
    o.count++;
    if (o.taker === this.cur && this.isr === null) o.taker = null;
    this.wake(o.wait);
    return true;
  }
  *take(o: KObj, ticks: number, what: string, zephyr = false): Generator<number, boolean> {
    this.m.c += 120;
    const end = ticks === 0 ? this.now : zephyr ? this.untilUs(ticks) : this.until(ticks);
    for (;;) {
      if (o.count > 0) {
        o.count--;
        if (this.isr === null) o.taker = this.cur;
        this.trace.ev(this.now, this.where(), "take", o.name);
        return true;
      }
      if (ticks === 0 || this.now >= end) return false;
      this.canWait(what);
      yield* this.block(o.name, o, o.wait, end);
    }
  }

  setPrio(t: Thread, p: number, base: boolean) {
    if (base) t.base = p;
    t.prio = p;
    if (this.o.api === "zephyr") t.coop = p < 0;
    this.m.yieldNow();
  }
  *lock(o: KObj, ticks: number, what: string, recursive: boolean, zephyr = false): Generator<number, boolean> {
    if (this.isr !== null) throw new Fault(`${what}() was called from an interrupt. A mutex belongs to a task, so an interrupt can never use it`);
    this.m.c += 140;
    const c = this.cur!;
    if (!o.owner || o.owner === c) {
      if (o.owner === c && !recursive) {
        if (ticks !== 0) throw new Fault(`Deadlock: ${c.name} takes the mutex '${o.name}' again while it already holds it. It would wait for itself for ever. Use a recursive mutex, or take it only once`);
        return false;
      }
      o.owner = c;
      o.depth++;
      if (o.depth === 1) c.held++;
      this.trace.ev(this.now, c.id, "take", o.name);
      return true;
    }
    if (ticks === 0) return false;
    this.canWait(what);
    const own = o.owner;
    if (this.rank(own) < this.rank(c)) {
      this.trace.ev(this.now, own.id, "inherit", o.name, `${own.name} runs with priority ${c.prio} for now`);
      this.setPrio(own, c.prio, false);
    }
    const ok = yield* this.block(`mutex ${o.name}`, o, o.wait, zephyr ? this.untilUs(ticks) : this.until(ticks));
    return ok;
  }
  unlock(o: KObj, what: string): boolean {
    if (this.isr !== null) throw new Fault(`${what}() was called from an interrupt. A mutex belongs to a task, so an interrupt can never use it`);
    this.m.c += 140;
    const c = this.cur!;
    if (o.owner !== c) {
      this.m.note(`own${o.id}`, `${c.name} gives back the mutex '${o.name}', but ${o.owner ? `${o.owner.name} holds it` : "nobody holds it"}. Only the owner may do that`);
      return false;
    }
    if (--o.depth > 0) return true;
    c.held--;
    this.trace.ev(this.now, c.id, "give", o.name);
    if (c.held === 0 && c.prio !== c.base) this.setPrio(c, c.base, false);
    o.owner = null;
    const n = this.wake(o.wait);
    if (n) {
      // the mutex goes straight to the next task
      o.owner = n;
      o.depth = 1;
      n.held++;
      this.trace.ev(this.now, n.id, "take", o.name);
    }
    return true;
  }

  /* ---- event groups */

  setBits(o: KObj, bits: number) {
    this.m.c += 150;
    o.bits = (o.bits | bits) >>> 0;
    this.trace.ev(this.now, this.where(), "bits", o.name, `0x${o.bits.toString(16)}`);
    for (const t of [...o.wait]) {
      const w = t.waitBits!;
      if (w.all ? (o.bits & w.bits) >>> 0 === w.bits : o.bits & w.bits) {
        o.wait.splice(o.wait.indexOf(t), 1);
        t.woke = true;
        this.ready(t);
      }
    }
  }
  *waitBits(o: KObj, bits: number, clear: boolean, all: boolean, ticks: number, what: string, zephyr = false): Generator<number, number> {
    this.m.c += 150;
    const ok = () => (all ? (o.bits & bits) >>> 0 === bits : (o.bits & bits) !== 0);
    if (!ok()) {
      if (ticks === 0) return o.bits;
      this.canWait(what);
      this.cur!.waitBits = { bits, all };
      yield* this.block(`${all ? "all" : "any"} of 0x${bits.toString(16)} in ${o.name}`, o, o.wait, zephyr ? this.untilUs(ticks) : this.until(ticks));
    }
    const r = o.bits;
    if (clear && ok()) o.bits = (o.bits & ~bits) >>> 0;
    return zephyr ? (ok() || r & bits ? (r & bits) >>> 0 : 0) : r;
  }

  /* ---- notifications */

  notify(t: Thread) {
    t.noted = true;
    if (t.state === "blocked" && t.why === "notification") {
      t.woke = true;
      this.ready(t);
    }
  }

  /* ---- software timers */

  private *timerTask(): Generator<number, number> {
    for (;;) {
      while (!this.tmrQ.length) yield* this.block("next timer", null, null, Infinity);
      const j = this.tmrQ.shift()!;
      this.trace.ev(this.now, this.cur!.id, "timer", j.obj.name);
      yield* this.m.fp(j.cb)(j.obj.addr);
    }
  }
  arm(o: KObj, first: number, period: number) {
    const t = o.t!;
    t.on = true;
    const fire = (at: number) => {
      t.status++;
      if (period > 0) this.m.at(at + period, `ktm${o.id}`, fire);
      else t.on = false;
      if (!o.name) o.name = this.o.nameOf(o.addr, false) || `timer ${o.id}`;
      if (this.o.api === "freertos") {
        this.tmrQ.push({ obj: o, cb: t.cb });
        if (this.tmrT) {
          this.tmrT.woke = true;
          this.ready(this.tmrT);
        }
      } else {
        this.trace.ev(this.now, 0, "timer", o.name);
        this.wake(o.wait);
        if (t.cb) {
          this.softIsr.push({ name: "timer", gen: () => this.m.fp(t.cb)(o.addr) });
          this.m.irqChanged();
        }
      }
    };
    this.m.at(first, `ktm${o.id}`, fire);
  }
  disarm(o: KObj) {
    o.t!.on = false;
    this.m.off(`ktm${o.id}`);
  }

  /* ---- Zephyr system work queue */

  private *workTask(): Generator<number, number> {
    for (;;) {
      while (!this.wrkQ.length) yield* this.block("work items", null, null, Infinity);
      const w = this.wrkQ.shift()!;
      this.trace.ev(this.now, this.cur!.id, "timer", w.name);
      yield* this.m.fp(this.m.ru4(w.addr))(w.addr);
    }
  }
  startWork(size: number) {
    const lo = this.malloc(size);
    this.wrkT = this.spawn({ name: "sysworkq", kind: "sys", prio: this.o.cfg("CONFIG_SYSTEM_WORKQUEUE_PRIORITY") ?? -1, lo, size, run: () => this.workTask() });
  }
  submit(addr: number): number {
    const w = this.objs.get(addr) ?? this.obj("work", addr);
    if (!w.name) w.name = this.o.nameOf(addr, false) || "work";
    if (this.wrkQ.includes(w)) return 0;
    this.wrkQ.push(w);
    if (this.wrkT?.state === "blocked") {
      this.wrkT.woke = true;
      this.ready(this.wrkT);
    }
    return 1;
  }

  /* ---- ending */

  kill(t: Thread) {
    if (t.state === "dead") return;
    if (t.held) this.m.note(`dead${t.id}`, `${t.name} ended while it still holds a mutex. Nobody can take that mutex any more`);
    t.state = "dead";
    this.m.off(`wake${t.id}`);
    this.drop(t);
    this.trace.mark(this.now, t.id, "dead");
    this.trace.ev(this.now, this.where(), "exit", "", t.name);
    t.heap.forEach((h) => this.free(h));
    t.heap = [];
    this.m.yieldNow();
  }
  suspend(t: Thread) {
    if (t.state === "dead") return;
    this.m.off(`wake${t.id}`);
    this.drop(t);
    t.state = "suspended";
    t.why = "suspended";
    this.trace.mark(this.now, t.id, "suspended");
    this.m.yieldNow();
  }
}
