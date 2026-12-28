import type { Kernel, KObj, Thread } from "./kernel";
import { Fault, HZ, Machine, MS, ResetChip } from "./machine";

/**
 * Functions the simulator provides itself: the C library, a few core functions, and the calls of
 * FreeRTOS and Zephyr. Their prototypes are in headers.ts. Generators can wait; plain functions cannot.
 */

type Fn = (...a: number[]) => number | void | Generator<number, number | void>;
export type Builtins = Record<string, Fn>;

export function format(m: Machine, fmt: string, args: number[]): string {
  let i = 0;
  return fmt.replace(/%([-+ 0#]*)(\*|\d+)?(?:\.(\*|\d+))?(hh|h|ll|l|z|t)?([a-zA-Z%])/g, (all, fl: string, w: string, p: string, _len: string, c: string) => {
    if (c === "%") return "%";
    let width = w === "*" ? args[i++] : w ? Number(w) : 0;
    const prec = p === "*" ? args[i++] : p !== undefined ? Number(p) : -1;
    const v = args[i++] ?? 0;
    let s: string;
    let sign = "";
    const num = (x: number) => {
      if (x < 0) sign = "-";
      else if (fl.includes("+")) sign = "+";
      else if (fl.includes(" ")) sign = " ";
      return Math.abs(x);
    };
    switch (c) {
      case "d":
      case "i":
        s = `${num(Math.trunc(v))}`;
        if (prec >= 0) s = s.padStart(prec, "0");
        break;
      case "u":
        s = `${v < 0 ? v + 4294967296 : v}`;
        if (prec >= 0) s = s.padStart(prec, "0");
        break;
      case "x":
      case "X":
      case "p":
        s = (v < 0 ? v + 4294967296 : v).toString(16);
        if (c === "X") s = s.toUpperCase();
        if (prec >= 0) s = s.padStart(prec, "0");
        if (fl.includes("#") || c === "p") sign = "0x";
        break;
      case "o":
        s = (v >>> 0).toString(8);
        break;
      case "c":
        s = String.fromCharCode(v & 255);
        break;
      case "s":
        s = v ? m.str(v) : "(null)";
        if (prec >= 0) s = s.slice(0, prec);
        break;
      case "f":
      case "F":
        s = Number.isFinite(v) ? num(v).toFixed(prec < 0 ? 6 : prec) : `${v}`.toLowerCase();
        break;
      case "e":
      case "E":
        s = num(v).toExponential(prec < 0 ? 6 : prec).replace(/e([+-])(\d)$/, "e$10$2");
        break;
      case "g":
      case "G":
        s = `${Number(num(v).toPrecision(prec < 0 ? 6 : prec || 1))}`;
        break;
      default:
        return all;
    }
    const left = fl.includes("-") || width < 0;
    width = Math.abs(width);
    if (sign.length + s.length >= width) return sign + s;
    if (left) return (sign + s).padEnd(width);
    if (fl.includes("0") && c !== "s" && c !== "c") return sign + s.padStart(width - sign.length, "0");
    return (sign + s).padStart(width);
  });
}

export function makeBuiltins(m: Machine, k: Kernel, kind: string, spawnMain: () => void): Builtins {
  /** Sending text over a 115200 baud line keeps the processor busy for 87 µs per character. */
  function* print(s: string): Generator<number, number> {
    m.c += 200 + s.length * 12;
    for (const c of s) {
      yield* m.work(6250);
      m.onChar(c);
    }
    return s.length;
  }
  const outStr = (dst: number, size: number, s: string) => {
    if (size > 0) m.puts(dst, s.slice(0, size - 1), Math.min(size, s.length + 1));
    m.c += 200 + s.length * 12;
    return s.length;
  };
  const f32 = Math.fround;

  const lib: Builtins = {
    *printf(f, ...a) {
      return yield* print(format(m, m.str(f), a));
    },
    *puts(s) {
      return yield* print(`${m.str(s)}\n`);
    },
    *putchar(c) {
      yield* print(String.fromCharCode(c & 255));
      return c;
    },
    sprintf: (d, f, ...a) => outStr(d, 1e6, format(m, m.str(f), a)),
    snprintf: (d, n, f, ...a) => outStr(d, n, format(m, m.str(f), a)),
    memcpy: (d, s, n) => ((m.c += n), m.cp(d, s, n)),
    memmove: (d, s, n) => ((m.c += n), m.cp(d, s, n)),
    memset(d, v, n) {
      for (let i = 0; i < n; i++) m.w1(d + i, v);
      m.c += n;
      return d;
    },
    memcmp(a, b, n) {
      for (let i = 0; i < n; i++) if (m.ru1(a + i) !== m.ru1(b + i)) return m.ru1(a + i) - m.ru1(b + i);
      return 0;
    },
    strlen: (s) => m.str(s, 20000).length,
    strcpy(d, s) {
      const t = m.str(s, 20000);
      m.puts(d, t, t.length + 1);
      return d;
    },
    strncpy(d, s, n) {
      m.puts(d, m.str(s, n), n);
      return d;
    },
    strcat(d, s) {
      const t = m.str(s, 20000);
      m.puts(d + m.str(d, 20000).length, t, t.length + 1);
      return d;
    },
    strcmp(a, b) {
      const [x, y] = [m.str(a), m.str(b)];
      return x < y ? -1 : x > y ? 1 : 0;
    },
    strncmp(a, b, n) {
      const [x, y] = [m.str(a, n), m.str(b, n)];
      return x < y ? -1 : x > y ? 1 : 0;
    },
    strchr(s, c) {
      const i = m.str(s).indexOf(String.fromCharCode(c));
      return i < 0 ? 0 : s + i;
    },
    strstr(s, t) {
      const i = m.str(s).indexOf(m.str(t));
      return i < 0 ? 0 : s + i;
    },
    atoi: (s) => parseInt(m.str(s), 10) | 0,
    abs: (x) => Math.abs(x) | 0,
    rand: () => Math.floor(m.random() * 0x7fffffff),
    srand: () => {},
    malloc: (n) => k.malloc(n),
    free: (a) => k.free(a),
    sqrt: Math.sqrt, sin: Math.sin, cos: Math.cos, tan: Math.tan, atan2: Math.atan2, pow: Math.pow, exp: Math.exp, log: Math.log, log10: Math.log10, fabs: Math.abs, floor: Math.floor, ceil: Math.ceil,
    round: (x) => Math.sign(x) * Math.round(Math.abs(x)),
    fmod: (a, b) => a % b,
    sqrtf: (x) => f32(Math.sqrt(x)), sinf: (x) => f32(Math.sin(x)), cosf: (x) => f32(Math.cos(x)), fabsf: (x) => Math.abs(x), powf: (x, y) => f32(x ** y), roundf: (x) => Math.sign(x) * Math.round(Math.abs(x)), floorf: Math.floor,

    *work_ms(n) {
      yield* m.work(n * MS);
    },
    *work_us(n) {
      yield* m.work(n * 72);
    },
    lab_mark: (s) => k.trace.ev(m.c, k.where(), "mark", "", m.str(s)),

    NVIC_EnableIRQ: (n) => m.enable(n, true),
    NVIC_DisableIRQ: (n) => m.enable(n, false),
    NVIC_SetPriority(n, p) {
      if (p > 15) m.note(`prio${n}`, `Priority ${p} does not exist. This chip has 0 to 15`);
      m.prio.set(n, p & 15);
    },
    NVIC_SetPriorityGrouping: () => {},
    NVIC_SetPendingIRQ(n) {
      m.soft.add(n);
      m.irqChanged();
    },
    NVIC_ClearPendingIRQ: (n) => void m.soft.delete(n),
    NVIC_SystemReset() {
      throw new ResetChip("software");
    },
    SysTick_Config(n) {
      if (n > 0x1000000) return 1;
      m.tick.load = n - 1;
      m.tick.ctrl = 7;
      m.tick.start = m.c;
      m.startTick();
      return 0;
    },
    __disable_irq: () => void (m.primask = 1),
    __enable_irq() {
      m.primask = 0;
      m.irqChanged();
    },
    __get_PRIMASK: () => m.primask,
    __set_PRIMASK(v) {
      m.primask = v & 1;
      if (!m.primask) m.irqChanged();
    },
    /** Sleeps until the next interrupt. */
    *__WFI() {
      const n = m.wakes;
      while (m.wakes === n) {
        m.c = Math.max(m.next, m.c + 1);
        yield 2;
      }
    },
    __NOP: () => void m.c++,
    __DSB: () => {},
    __ISB: () => {},

    HAL_Init: () => 0,
    SystemClock_Config: () => {},
    *HAL_Delay(n) {
      if (k.isr !== null) throw new Fault("HAL_Delay() was called from an interrupt. The tick it waits for cannot arrive, so the program hangs here");
      if (k.started && kind === "freertos") m.note("haldelay", `HAL_Delay() keeps the processor busy inside a task, so lower priorities cannot run. Use vTaskDelay() instead`);
      yield* m.spin(m.c + (n + 1) * MS - (m.c % MS));
    },
    HAL_GetTick: () => Math.floor((m.c - m.c0 - m.halLost) / MS) >>> 0,
    __flash_code: () => void (m.fromFlash = true),
    lab_stream: (n) => m.stream(n),
    HAL_IncTick: () => {},
    Error_Handler() {
      throw new Fault("Error_Handler() was called");
    },
    __configASSERT(line) {
      throw new Fault(`Assertion failed in line ${line}`);
    },
    __adc_read: (ch) => ((m.c += 1512), m.sample(ch)),
  };
  if (kind === "freertos") Object.assign(lib, freertos(m, k));
  if (kind === "zephyr") Object.assign(lib, zephyr(m, k, print));
  void spawnMain;
  return lib;
}

/* ------------------------------------------------------------------ FreeRTOS */

const FOREVER = 0xffffffff;

function freertos(m: Machine, k: Kernel): Builtins {
  const wait = (t: number) => (t >>> 0 === FOREVER ? Infinity : t >>> 0);
  const task = (h: number, what: string): Thread => {
    if (h === 0) {
      if (k.isr !== null || !k.cur) throw new Fault(`${what} was called with NULL. The task handle was never set`);
      return k.cur;
    }
    const t = k.threads.find((x) => x.handle === h);
    if (!t) throw new Fault(`${what} was called with something that is not a task handle`);
    if (t.state === "dead") m.note(`gone${h}`, `${what} was called for ${t.name}, which has already been deleted`);
    return t;
  };
  const strict = (h: number, what: string): Thread => {
    if (h === 0) throw new Fault(`${what} was called with NULL. The task handle was not set. Was the task created before this ran?`);
    return task(h, what);
  };
  const Q: KObj["kind"][] = ["queue"];
  const make = (kind: KObj["kind"], bytes: number, p: Partial<KObj>): number => {
    const a = k.malloc(80 + bytes);
    if (!a) {
      m.note("heap", `The FreeRTOS heap is full, so creating a ${kind} returned NULL. Raise configTOTAL_HEAP_SIZE or use smaller stacks`);
      return 0;
    }
    k.obj(kind, a, p);
    return a;
  };
  /** Runs a FromISR call and reports whether a more urgent task became ready. */
  const fromIsr = (what: string, woken: number, f: () => boolean): number => {
    k.isrCheck(what);
    const was = k.hold;
    k.hold = false;
    const ok = f();
    if (k.hold && woken) m.w4(woken, 1);
    k.hold = k.hold || was;
    return ok ? 1 : 0;
  };
  /** Finishes a call that never waits. */
  const now = (g: Generator<number, boolean>): boolean => {
    const r = g.next();
    if (!r.done) throw new Fault("internal: a FromISR call tried to wait");
    return r.value;
  };
  const sem = (h: number, what: string) => k.get(h, ["semaphore", "mutex"], what);

  return {
    xTaskCreate(fn, name, words, param, prio, out) {
      const n = m.str(name).slice(0, (k.o.cfg("configMAX_TASK_NAME_LEN") ?? 16) - 1);
      const max = k.o.cfg("configMAX_PRIORITIES") ?? 7;
      if (prio >= max) {
        m.note(`maxp${n}`, `Priority ${prio} of ${n} is limited to ${max - 1}, because configMAX_PRIORITIES is ${max}`);
        prio = max - 1;
      }
      m.c += 900;
      const stack = k.malloc(words * 4);
      const tcb = stack ? k.malloc(92) : 0;
      if (!stack || !tcb) {
        if (stack) k.free(stack);
        m.note("heap", `There is not enough heap for the task ${n}, so xTaskCreate() failed. ${k.heapFree().toLocaleString("en-US")} bytes are left. Check its return value`);
        return -1;
      }
      if (out) m.w4(out, tcb);
      k.spawn({ name: n, prio, lo: stack, size: words * 4, handle: tcb, heap: [stack, tcb], run: () => m.fp(fn)(param) });
      return 1;
    },
    *vTaskDelete(h) {
      const t = task(h, "vTaskDelete()");
      k.kill(t);
      if (t === k.cur) yield 1;
    },
    *vTaskDelay(n) {
      k.noIsr("vTaskDelay", "a software timer or a notification. An interrupt can never wait");
      m.c += 80;
      if (n === 0) {
        k.yieldCpu();
        yield 1;
        return;
      }
      yield* k.sleepUntil(k.until(wait(n)), `delay ${n} ticks`, "vTaskDelay()");
    },
    *xTaskDelayUntil(p, inc) {
      return yield* delayUntil(p, inc);
    },
    *vTaskDelayUntil(p, inc) {
      yield* delayUntil(p, inc);
    },
    *vTaskSuspend(h) {
      const t = task(h, "vTaskSuspend()");
      k.suspend(t);
      if (t === k.cur) yield 1;
    },
    vTaskResume(h) {
      const t = task(h, "vTaskResume()");
      if (t.state === "suspended") k.ready(t);
    },
    xTaskResumeFromISR(h) {
      k.isrCheck("xTaskResumeFromISR");
      const t = task(h, "xTaskResumeFromISR()");
      if (t.state !== "suspended") return 0;
      k.ready(t);
      return k.hold ? 1 : 0;
    },
    vTaskPrioritySet(h, p) {
      const t = task(h, "vTaskPrioritySet()");
      k.setPrio(t, t.held && t.prio !== t.base ? Math.max(t.prio, p) : p, true);
      t.base = p;
    },
    uxTaskPriorityGet: (h) => task(h, "uxTaskPriorityGet()").prio,
    eTaskGetState(h) {
      const t = task(h, "eTaskGetState()");
      return t === k.cur ? 0 : { ready: 1, blocked: 2, suspended: 3, dead: 4, new: 1 }[t.state];
    },
    pcTaskGetName(h) {
      const t = task(h, "pcTaskGetName()");
      const a = t.handle ? t.handle + 40 : 0;
      if (a) m.puts(a, t.name, 16);
      return a;
    },
    xTaskGetCurrentTaskHandle: () => k.cur?.handle ?? 0,
    xTaskGetTickCount: () => (k.started ? k.ticks() >>> 0 : 0),
    xTaskGetTickCountFromISR: () => (k.started ? k.ticks() >>> 0 : 0),
    xTaskCatchUpTicks(n) {
      if (n > 0) k.shift(-n);
      return 1;
    },
    uxTaskGetNumberOfTasks: () => k.threads.filter((t) => t.state !== "dead" && t.kind !== "main").length + 1,
    uxTaskGetStackHighWaterMark(h) {
      const t = task(h, "uxTaskGetStackHighWaterMark()");
      if (t === k.cur) t.min = Math.min(t.min, m.min);
      return Math.max(0, (t.min - t.lo) >> 2);
    },
    *vTaskStartScheduler() {
      if (k.isr !== null) throw new Fault("vTaskStartScheduler() was called from an interrupt");
      const main = k.cur!;
      if (!k.threads.some((t) => t.kind === "task")) m.note("notask", "The scheduler starts, but no task exists. Create tasks with xTaskCreate() first");
      k.start();
      k.kill(main);
      yield 1;
    },
    vTaskSuspendAll: () => void k.locked++,
    xTaskResumeAll() {
      if (k.locked) k.locked--;
      m.yieldNow();
      return 0;
    },
    *taskYIELD() {
      k.yieldCpu();
      yield 1;
    },
    taskENTER_CRITICAL: () => void m.crit++,
    taskEXIT_CRITICAL() {
      if (m.crit) m.crit--;
      if (!m.crit) m.irqChanged();
    },
    taskENTER_CRITICAL_FROM_ISR: () => (m.crit++, 0),
    taskEXIT_CRITICAL_FROM_ISR() {
      if (m.crit) m.crit--;
      m.irqChanged();
    },
    taskDISABLE_INTERRUPTS: () => void (m.crit = 1),
    taskENABLE_INTERRUPTS() {
      m.crit = 0;
      m.irqChanged();
    },
    portYIELD_FROM_ISR(w) {
      if (w) k.hold = false;
    },
    pvPortMalloc(n) {
      const a = k.malloc(n);
      if (!a) m.note("heap", `pvPortMalloc(${n}) returned NULL, because only ${k.heapFree()} bytes of heap are left`);
      return a;
    },
    vPortFree: (a) => k.free(a),
    malloc: (n) => k.malloc(n),
    xPortGetFreeHeapSize: () => k.heapFree(),
    xPortGetMinimumEverFreeHeapSize: () => k.heapMin,

    /* notifications */
    xTaskNotifyGive(h) {
      k.noIsr("xTaskNotifyGive", "vTaskNotifyGiveFromISR");
      const t = strict(h, "xTaskNotifyGive()");
      m.c += 90;
      t.note++;
      k.trace.ev(m.c, k.where(), "give", t.name, "notification");
      k.notify(t);
      return 1;
    },
    vTaskNotifyGiveFromISR(h, w) {
      const t = strict(h, "vTaskNotifyGiveFromISR()");
      fromIsr("vTaskNotifyGiveFromISR", w, () => {
        t.note++;
        k.trace.ev(m.c, k.where(), "give", t.name, "notification");
        k.notify(t);
        return true;
      });
    },
    *ulTaskNotifyTake(clear, n) {
      const t = k.cur!;
      m.c += 90;
      if (t.note === 0 && n !== 0) yield* waitNote(k.until(wait(n)), "ulTaskNotifyTake()");
      const v = t.note;
      if (v) t.note = clear ? 0 : v - 1;
      t.noted = false;
      return v;
    },
    xTaskNotify: (h, v, a) => notify(strict(h, "xTaskNotify()"), v, a),
    xTaskNotifyFromISR: (h, v, a, w) => fromIsr("xTaskNotifyFromISR", w, () => !!notify(strict(h, "xTaskNotifyFromISR()"), v, a)),
    *xTaskNotifyWait(pre, post, out, n) {
      const t = k.cur!;
      if (!t.noted) {
        t.note = (t.note & ~pre) >>> 0;
        if (n !== 0) yield* waitNote(k.until(wait(n)), "xTaskNotifyWait()");
      }
      if (out) m.w4(out, t.note);
      if (!t.noted) return 0;
      t.note = (t.note & ~post) >>> 0;
      t.noted = false;
      return 1;
    },

    /* queues */
    xQueueCreate: (n, size) => make("queue", n * size, { cap: n, size }),
    *xQueueSend(q, a, n) {
      k.noIsr("xQueueSend", "xQueueSendFromISR");
      return +(yield* k.send(k.get(q, Q, "xQueueSend()"), a, wait(n), "xQueueSend()"));
    },
    *xQueueSendToBack(q, a, n) {
      k.noIsr("xQueueSendToBack", "xQueueSendToBackFromISR");
      return +(yield* k.send(k.get(q, Q, "xQueueSendToBack()"), a, wait(n), "xQueueSendToBack()"));
    },
    *xQueueSendToFront(q, a, n) {
      k.noIsr("xQueueSendToFront", "xQueueSendToFrontFromISR");
      return +(yield* k.send(k.get(q, Q, "xQueueSendToFront()"), a, wait(n), "xQueueSendToFront()", true));
    },
    *xQueueOverwrite(q, a) {
      const o = k.get(q, Q, "xQueueOverwrite()");
      o.items.length = 0;
      return +(yield* k.send(o, a, 0, "xQueueOverwrite()"));
    },
    xQueueSendFromISR: (q, a, w) => fromIsr("xQueueSendFromISR", w, () => now(k.send(k.get(q, Q, "xQueueSendFromISR()"), a, 0, ""))),
    xQueueSendToBackFromISR: (q, a, w) => fromIsr("xQueueSendToBackFromISR", w, () => now(k.send(k.get(q, Q, "xQueueSendToBackFromISR()"), a, 0, ""))),
    *xQueueReceive(q, a, n) {
      k.noIsr("xQueueReceive", "xQueueReceiveFromISR");
      return +(yield* k.recv(k.get(q, Q, "xQueueReceive()"), a, wait(n), "xQueueReceive()"));
    },
    *xQueuePeek(q, a, n) {
      return +(yield* k.recv(k.get(q, Q, "xQueuePeek()"), a, wait(n), "xQueuePeek()", true));
    },
    xQueueReceiveFromISR: (q, a, w) => fromIsr("xQueueReceiveFromISR", w, () => now(k.recv(k.get(q, Q, "xQueueReceiveFromISR()"), a, 0, ""))),
    uxQueueMessagesWaiting(q) {
      const o = k.get(q, ["queue", "semaphore"], "uxQueueMessagesWaiting()");
      return o.kind === "queue" ? o.items.length : o.count;
    },
    uxQueueSpacesAvailable(q) {
      const o = k.get(q, Q, "uxQueueSpacesAvailable()");
      return o.cap - o.items.length;
    },
    xQueueReset(q) {
      k.get(q, Q, "xQueueReset()").items.length = 0;
      return 1;
    },
    vQueueDelete: (q) => del(q),
    vQueueAddToRegistry(q, n) {
      const o = k.objs.get(q);
      if (o) o.name = m.str(n);
    },

    /* semaphores and mutexes */
    xSemaphoreCreateBinary: () => make("semaphore", 0, { max: 1, count: 0, binary: true }),
    xSemaphoreCreateCounting: (max, n) => make("semaphore", 0, { max, count: n }),
    xSemaphoreCreateMutex: () => make("mutex", 0, {}),
    xSemaphoreCreateRecursiveMutex: () => make("mutex", 0, {}),
    *xSemaphoreTake(h, n) {
      k.noIsr("xSemaphoreTake", "xSemaphoreTakeFromISR");
      const o = sem(h, "xSemaphoreTake()");
      return +(o.kind === "mutex" ? yield* k.lock(o, wait(n), "xSemaphoreTake()", false) : yield* k.take(o, wait(n), "xSemaphoreTake()"));
    },
    xSemaphoreGive(h) {
      k.noIsr("xSemaphoreGive", "xSemaphoreGiveFromISR");
      const o = sem(h, "xSemaphoreGive()");
      return +(o.kind === "mutex" ? k.unlock(o, "xSemaphoreGive") : k.give(o));
    },
    *xSemaphoreTakeRecursive(h, n) {
      return +(yield* k.lock(sem(h, "xSemaphoreTakeRecursive()"), wait(n), "xSemaphoreTakeRecursive()", true));
    },
    xSemaphoreGiveRecursive: (h) => +k.unlock(sem(h, "xSemaphoreGiveRecursive()"), "xSemaphoreGiveRecursive"),
    xSemaphoreGiveFromISR: (h, w) =>
      fromIsr("xSemaphoreGiveFromISR", w, () => {
        const o = sem(h, "xSemaphoreGiveFromISR()");
        if (o.kind === "mutex") throw new Fault("xSemaphoreGiveFromISR() was called with a mutex. An interrupt can only give a semaphore");
        return k.give(o);
      }),
    xSemaphoreTakeFromISR: (h, w) => fromIsr("xSemaphoreTakeFromISR", w, () => now(k.take(sem(h, "xSemaphoreTakeFromISR()"), 0, ""))),
    uxSemaphoreGetCount(h) {
      const o = sem(h, "uxSemaphoreGetCount()");
      return o.kind === "mutex" ? (o.owner ? 0 : 1) : o.count;
    },
    xSemaphoreGetMutexHolder: (h) => sem(h, "xSemaphoreGetMutexHolder()").owner?.handle ?? 0,
    vSemaphoreDelete: (h) => del(h),

    /* event groups */
    xEventGroupCreate: () => make("events", 0, {}),
    xEventGroupSetBits(h, b) {
      k.noIsr("xEventGroupSetBits", "xEventGroupSetBitsFromISR");
      const o = k.get(h, ["events"], "xEventGroupSetBits()");
      k.setBits(o, b);
      return o.bits;
    },
    xEventGroupSetBitsFromISR: (h, b, w) =>
      fromIsr("xEventGroupSetBitsFromISR", w, () => {
        k.setBits(k.get(h, ["events"], "xEventGroupSetBitsFromISR()"), b);
        return true;
      }),
    xEventGroupClearBits(h, b) {
      const o = k.get(h, ["events"], "xEventGroupClearBits()");
      const v = o.bits;
      o.bits = (o.bits & ~b) >>> 0;
      return v;
    },
    xEventGroupGetBits: (h) => k.get(h, ["events"], "xEventGroupGetBits()").bits,
    *xEventGroupWaitBits(h, b, clear, all, n) {
      return yield* k.waitBits(k.get(h, ["events"], "xEventGroupWaitBits()"), b, !!clear, !!all, wait(n), "xEventGroupWaitBits()");
    },

    /* software timers */
    xTimerCreate(name, period, auto, id, cb) {
      const a = make("timer", 0, { t: { period, auto: !!auto, cb, id, stop: 0, on: false, status: 0 } });
      if (a) k.objs.get(a)!.name = m.str(name);
      if (period === 0) m.note("tmr0", "A software timer with a period of 0 ticks is not allowed");
      return a;
    },
    xTimerStart: (h) => tstart(h, "xTimerStart()"),
    xTimerReset: (h) => tstart(h, "xTimerReset()"),
    xTimerStartFromISR: (h) => (k.isrCheck("xTimerStartFromISR"), tstart(h, "xTimerStartFromISR()")),
    xTimerResetFromISR: (h) => (k.isrCheck("xTimerResetFromISR"), tstart(h, "xTimerResetFromISR()")),
    xTimerStop(h) {
      k.disarm(k.get(h, ["timer"], "xTimerStop()"));
      return 1;
    },
    xTimerChangePeriod(h, p) {
      k.get(h, ["timer"], "xTimerChangePeriod()").t!.period = p;
      return tstart(h, "xTimerChangePeriod()");
    },
    xTimerIsTimerActive: (h) => +k.get(h, ["timer"], "xTimerIsTimerActive()").t!.on,
    pvTimerGetTimerID: (h) => k.get(h, ["timer"], "pvTimerGetTimerID()").t!.id,
  };

  function tstart(h: number, what: string): number {
    const o = k.get(h, ["timer"], what);
    const p = o.t!.period * k.period;
    const go = () => k.arm(o, k.t0 + (k.ticks() + o.t!.period) * k.period, o.t!.auto ? p : 0);
    if (k.started) go();
    // timers started before the scheduler begin to count when it runs
    else m.at(m.c, `tm0${o.id}`, function later() {
      if (k.started) go();
      else m.at(m.c + MS, `tm0${o.id}`, later);
    });
    return 1;
  }
  function del(h: number) {
    k.objs.delete(h);
    k.free(h);
  }
  function notify(t: Thread, v: number, a: number): number {
    m.c += 90;
    if (a === 4 && t.noted) return 0;
    if (a === 1) t.note = (t.note | v) >>> 0;
    else if (a === 2) t.note++;
    else if (a >= 3) t.note = v >>> 0;
    k.trace.ev(m.c, k.where(), "give", t.name, "notification");
    k.notify(t);
    return 1;
  }
  function* waitNote(until: number, what: string): Generator<number, boolean> {
    if (k.isr !== null) throw new Fault(`${what} was called from an interrupt. An interrupt can never wait`);
    if (!k.started) throw new Fault(`${what} was called before the scheduler was started`);
    return yield* k.block("notification", null, null, until);
  }
  function* delayUntil(p: number, inc: number): Generator<number, number> {
    m.c += 80;
    const next = (m.ru4(p) + inc) >>> 0;
    m.w4(p, next);
    if (next <= k.ticks()) {
      k.cur!.missed++;
      return 0;
    }
    yield* k.sleepUntil(k.t0 + next * k.period, `period of ${inc} ticks`, "vTaskDelayUntil()");
    return 1;
  }
}

/* ------------------------------------------------------------------ Zephyr */

const EAGAIN = -11;
const EBUSY = -16;
const ENOMSG = -35;

function zephyr(m: Machine, k: Kernel, print: (s: string) => Generator<number, number>): Builtins {
  const us = (t: number) => (t < 0 ? Infinity : t);
  const th = (a: number, what: string): Thread => {
    const t = k.threads.find((x) => x.handle === a);
    if (!t) throw new Fault(`${what} was called with a thread that does not exist`);
    return t;
  };
  /** Objects defined with K_..._DEFINE exist from the start; the kernel meets them on first use. */
  const sem = (a: number, what: string) => {
    if (a === 0) throw new Fault(`${what} was called with NULL`);
    let o = k.objs.get(a);
    if (!o) o = k.obj("semaphore", a, { count: m.ru4(a), max: m.ru4(a + 4) });
    if (o.max === 0) m.note(`sem${a}`, "This semaphore has a limit of 0, so it can never be given. Was it initialised?");
    return k.get(a, ["semaphore"], what);
  };
  const mtx = (a: number, what: string) => {
    if (a === 0) throw new Fault(`${what} was called with NULL`);
    if (!k.objs.has(a)) k.obj("mutex", a);
    return k.get(a, ["mutex"], what);
  };
  const msgq = (a: number, what: string) => {
    if (a === 0) throw new Fault(`${what} was called with NULL`);
    if (!k.objs.has(a)) {
      if (!m.ru4(a + 8)) throw new Fault(`${what}: this message queue was never initialised. Use K_MSGQ_DEFINE or k_msgq_init()`);
      k.obj("queue", a, { size: m.ru4(a), cap: m.ru4(a + 4) });
    }
    return k.get(a, ["queue"], what);
  };
  const evt = (a: number, what: string) => {
    if (!k.objs.has(a)) k.obj("events", a);
    return k.get(a, ["events"], what);
  };
  const tmr = (a: number) => {
    if (!k.objs.has(a)) k.obj("timer", a, { t: { period: 0, auto: false, cb: m.ru4(a), id: 0, stop: m.ru4(a + 4), on: false, status: 0 } });
    return k.get(a, ["timer"], "k_timer");
  };
  function* sleep(u: number, what: string): Generator<number, number> {
    if (u === 0) {
      k.yieldCpu();
      yield 1;
      return 0;
    }
    yield* k.sleepUntil(k.untilUs(u), u < 0 ? "sleeping for ever" : `sleep ${u >= 1000 ? `${u / 1000} ms` : `${u} µs`}`, what);
    return 0;
  }
  const stamp = () => {
    const u = Math.floor((m.c - m.c0) / 72);
    const p = (n: number, l: number) => `${n}`.padStart(l, "0");
    const s = Math.floor(u / 1e6);
    return `[${p(Math.floor(s / 3600), 2)}:${p(Math.floor(s / 60) % 60, 2)}:${p(s % 60, 2)}.${p(Math.floor(u / 1000) % 1000, 3)},${p(u % 1000, 3)}]`;
  };

  return {
    *printk(f, ...a) {
      yield* print(format(m, m.str(f), a));
    },
    *__log(lvl, mod, f, ...a) {
      if (!k.o.cfg("CONFIG_LOG")) {
        m.note("log", "LOG_ messages are switched off. Add CONFIG_LOG=y to prj.conf");
        return;
      }
      if (lvl > (k.o.cfg("CONFIG_LOG_DEFAULT_LEVEL") ?? 3)) return;
      yield* print(`${stamp()} <${["", "err", "wrn", "inf", "dbg"][lvl]}> ${m.str(mod)}: ${format(m, m.str(f), a)}\n`);
    },
    k_thread_create(t, stack, size, fn, a, b, c, prio, _o, delay) {
      m.c += 800;
      k.spawn({ name: k.o.nameOf(t, false) || "thread", prio, lo: stack, size, handle: t, run: () => m.fp(fn)(a, b, c), delay: delay < 0 ? -1 : delay * 72 });
      return t;
    },
    k_thread_name_set(t, n) {
      (t ? th(t, "k_thread_name_set()") : k.cur!).name = m.str(n);
      return 0;
    },
    k_thread_name_get(t) {
      const a = k.malloc(32);
      if (a) m.puts(a, th(t, "k_thread_name_get()").name, 24);
      return a;
    },
    k_thread_start: (t) => k.ready(th(t, "k_thread_start()")),
    *k_thread_suspend(t) {
      const x = th(t, "k_thread_suspend()");
      k.suspend(x);
      if (x === k.cur) yield 1;
    },
    k_thread_resume(t) {
      const x = th(t, "k_thread_resume()");
      if (x.state === "suspended") k.ready(x);
    },
    *k_thread_abort(t) {
      const x = th(t, "k_thread_abort()");
      k.kill(x);
      if (x === k.cur) yield 1;
    },
    k_thread_priority_set(t, p) {
      k.setPrio(th(t, "k_thread_priority_set()"), p, true);
    },
    k_thread_priority_get: (t) => th(t, "k_thread_priority_get()").prio,
    *k_thread_join(t, n) {
      const x = th(t, "k_thread_join()");
      const end = us(n) === Infinity ? Infinity : k.untilUs(n);
      while (x.state !== "dead") {
        if (m.c >= end) return EAGAIN;
        yield* k.sleepUntil(Math.min(end, m.c + MS), `${x.name} to end`, "k_thread_join()");
      }
      return 0;
    },
    k_thread_stack_space_get(t, out) {
      const x = th(t, "k_thread_stack_space_get()");
      if (x === k.cur) x.min = Math.min(x.min, m.min);
      m.w4(out, Math.max(0, x.min - x.lo));
      return 0;
    },
    k_current_get: () => k.cur?.handle ?? 0,
    *k_msleep(n) {
      return yield* sleep(n * 1000, "k_msleep()");
    },
    *k_usleep(n) {
      return yield* sleep(n, "k_usleep()");
    },
    *k_sleep(t) {
      return yield* sleep(t, "k_sleep()");
    },
    *k_busy_wait(n) {
      yield* m.spin(m.c + n * 72);
    },
    *k_yield() {
      k.yieldCpu();
      yield 1;
    },
    k_wakeup(t) {
      const x = th(t, "k_wakeup()");
      if (x.state === "blocked" && !x.on) k.ready(x);
    },
    k_sched_lock: () => void k.locked++,
    k_sched_unlock() {
      if (k.locked) k.locked--;
      m.yieldNow();
    },
    k_sched_time_slice_set: (ms) => k.setSlice(ms),
    k_uptime_get: () => Math.floor((m.c - m.c0) / MS),
    k_uptime_get_32: () => Math.floor((m.c - m.c0) / MS) >>> 0,
    k_cycle_get_32: () => Math.floor(m.c) >>> 0,

    k_sem_init(a, n, max) {
      m.w4(a, n);
      m.w4(a + 4, max);
      k.obj("semaphore", a, { count: n, max });
      return 0;
    },
    *k_sem_take(a, t) {
      if (yield* k.take(sem(a, "k_sem_take()"), us(t) === Infinity ? -1 : t, "k_sem_take()", true)) return 0;
      return t === 0 ? EBUSY : EAGAIN;
    },
    k_sem_give: (a) => void k.give(sem(a, "k_sem_give()")),
    k_sem_reset: (a) => void (sem(a, "k_sem_reset()").count = 0),
    k_sem_count_get: (a) => sem(a, "k_sem_count_get()").count,

    k_mutex_init(a) {
      k.obj("mutex", a);
      return 0;
    },
    *k_mutex_lock(a, t) {
      if (yield* k.lock(mtx(a, "k_mutex_lock()"), t, "k_mutex_lock()", true, true)) return 0;
      return t === 0 ? EBUSY : EAGAIN;
    },
    k_mutex_unlock: (a) => (k.unlock(mtx(a, "k_mutex_unlock()"), "k_mutex_unlock") ? 0 : -1),

    k_msgq_init(a, buf, size, max) {
      m.w4(a, size);
      m.w4(a + 4, max);
      m.w4(a + 8, buf);
      k.obj("queue", a, { size, cap: max });
    },
    *k_msgq_put(a, d, t) {
      return (yield* k.send(msgq(a, "k_msgq_put()"), d, t, "k_msgq_put()", false, true)) ? 0 : t === 0 ? ENOMSG : EAGAIN;
    },
    *k_msgq_get(a, d, t) {
      return (yield* k.recv(msgq(a, "k_msgq_get()"), d, t, "k_msgq_get()", false, true)) ? 0 : t === 0 ? ENOMSG : EAGAIN;
    },
    *k_msgq_peek(a, d) {
      return (yield* k.recv(msgq(a, "k_msgq_peek()"), d, 0, "k_msgq_peek()", true, true)) ? 0 : ENOMSG;
    },
    k_msgq_purge: (a) => void (msgq(a, "k_msgq_purge()").items.length = 0),
    k_msgq_num_used_get: (a) => msgq(a, "k_msgq_num_used_get()").items.length,
    k_msgq_num_free_get(a) {
      const o = msgq(a, "k_msgq_num_free_get()");
      return o.cap - o.items.length;
    },

    k_event_init: (a) => void k.obj("events", a),
    k_event_post(a, b) {
      const o = evt(a, "k_event_post()");
      const v = o.bits;
      k.setBits(o, b);
      return v & b;
    },
    k_event_set(a, b) {
      const o = evt(a, "k_event_set()");
      const v = o.bits;
      o.bits = 0;
      k.setBits(o, b);
      return v;
    },
    k_event_clear(a, b) {
      const o = evt(a, "k_event_clear()");
      const v = o.bits;
      o.bits = (o.bits & ~b) >>> 0;
      return v & b;
    },
    *k_event_wait(a, b, reset, t) {
      const o = evt(a, "k_event_wait()");
      if (reset) o.bits = 0;
      return yield* k.waitBits(o, b, false, false, t, "k_event_wait()", true);
    },
    *k_event_wait_all(a, b, reset, t) {
      const o = evt(a, "k_event_wait_all()");
      if (reset) o.bits = 0;
      return yield* k.waitBits(o, b, false, true, t, "k_event_wait_all()", true);
    },

    k_timer_init(a, cb, stop) {
      m.w4(a, cb);
      m.w4(a + 4, stop);
      k.obj("timer", a, { t: { period: 0, auto: false, cb, id: 0, stop, on: false, status: 0 } });
    },
    k_timer_start(a, d, p) {
      const o = tmr(a);
      o.t!.status = 0;
      k.arm(o, k.untilUs(Math.max(0, d)), p > 0 ? p * 72 : 0);
    },
    *k_timer_stop(a) {
      const o = tmr(a);
      if (!o.t!.on) return;
      k.disarm(o);
      if (o.t!.stop) yield* m.fp(o.t!.stop)(a);
    },
    k_timer_status_get(a) {
      const o = tmr(a);
      const v = o.t!.status;
      o.t!.status = 0;
      return v;
    },
    *k_timer_status_sync(a) {
      const o = tmr(a);
      if (!o.t!.status && o.t!.on) yield* k.block(o.name, o, o.wait, Infinity);
      const v = o.t!.status;
      o.t!.status = 0;
      return v;
    },

    k_work_init(a, h) {
      m.w4(a, h);
    },
    k_work_submit(a) {
      if (!m.ru4(a)) throw new Fault("k_work_submit() was called with work that has no handler. Use K_WORK_DEFINE or k_work_init()");
      return k.submit(a);
    },
    k_work_init_delayable(a, h) {
      m.w4(a, h);
    },
    k_work_schedule(a, d) {
      if (m.ev.some((e) => e.key === `wk${a}`)) return 0;
      m.at(d === 0 ? m.c : k.untilUs(d), `wk${a}`, () => void k.submit(a));
      return 1;
    },
    k_work_reschedule(a, d) {
      m.at(d === 0 ? m.c : k.untilUs(d), `wk${a}`, () => void k.submit(a));
      return 1;
    },
    k_work_cancel_delayable(a) {
      m.off(`wk${a}`);
      return 0;
    },
    irq_lock() {
      const v = m.primask;
      m.primask = 1;
      return v;
    },
    irq_unlock(v) {
      m.primask = v & 1;
      if (!m.primask) m.irqChanged();
    },
    k_is_in_isr: () => +(k.isr !== null),
    k_malloc: (n) => ((k.o.cfg("CONFIG_HEAP_MEM_POOL_SIZE") ?? 0) > 0 ? k.malloc(n) : (m.note("kheap", "k_malloc() returned NULL, because the heap is off. Set CONFIG_HEAP_MEM_POOL_SIZE in prj.conf"), 0)),
    k_free: (a) => k.free(a),
  };
}
export const SECOND = HZ;
