import { Board, Box, Chip, Cyl, Led, Packet, Panel, Silk, Tag, Trace, clamp, loop, span, type Mat } from "../iso/kit";
import type { Lesson, SceneProps, Vars } from "./types";

/* ------------------------------------------------------------------ shared pieces */

const COL: Mat[] = ["sram", "periph", "flash", "time", "bus"];
const varOf = (m: Mat) => `var(--m-${m})`;

export interface Bar {
  r: number;
  a: number;
  b: number;
  /** drawn thin: ready, but not running */
  wait?: boolean;
}
/** Upright timeline: one row per task, filled up to the moment `now`. */
export function Lanes({ x, y, w = 440, names, bars, now, len, marks = [], mats = COL, note }: { x: number; y: number; w?: number; names: string[]; bars: Bar[]; now: number; len: number; marks?: { r: number; t: number; c?: string }[]; mats?: Mat[]; note?: string }) {
  const rh = 34;
  const h = names.length * rh + (note ? 58 : 34);
  const px = (w - 116) / len;
  const X = (u: number) => 96 + u * px;
  return (
    <Panel x={x} y={y} w={w} h={h}>
      {names.map((n, i) => (
        <g key={n}>
          <text x={18} y={34 + i * rh} fontSize={16} className="t-sans" fill="var(--screen-dim)">
            {n}
          </text>
          <path d={`M${X(0)} ${40 + i * rh}H${X(len)}`} stroke="var(--screen-line)" />
        </g>
      ))}
      {bars.map((b, i) =>
        b.a < now ? <rect key={i} x={X(b.a)} y={(b.wait ? 27 : 16) + b.r * rh} width={Math.max(0, Math.min(b.b, now) - b.a) * px} height={b.wait ? 5 : 23} fill={b.wait ? "#8a6f1e" : varOf(mats[b.r % mats.length])} /> : null,
      )}
      {marks.map((m, i) => (m.t <= now ? <path key={i} d={`M${X(m.t)} ${15 + m.r * rh}l-6 -9h12Z`} fill={m.c ?? "var(--m-bus)"} /> : null))}
      <path d={`M${X(Math.min(len, now))} 12V${names.length * rh + 16}`} stroke="var(--screen-ink)" strokeWidth={1.4} />
      {note && (
        <text x={18} y={h - 16} fontSize={15} className="t-sans" fill="var(--screen-ink)">
          {note}
        </text>
      )}
    </Panel>
  );
}

/** A row of queue places. */
export function Slots({ x, y, z = 12, n, items, m = "sram", w = 46 }: { x: number; y: number; z?: number; n: number; items: (string | null)[]; m?: Mat; w?: number }) {
  return (
    <g>
      <Box x={x} y={y} z={z} w={n * (w + 6) + 8} d={62} h={6} m="dark" />
      {Array.from({ length: n }, (_, i) => (
        <Box key={i} x={x + 7 + i * (w + 6)} y={y + 7} z={z + 6} w={w} d={48} h={items[i] ? 18 : 3} m={items[i] ? m : "off"} label={items[i] ?? ""} size={15} mono ms={220} />
      ))}
    </g>
  );
}

/* ------------------------------------------------------------------ 1. tasks */

const words = (v: Vars) => v.words * 4;
const need = (v: Vars) => 136 + v.buf;

function TasksScene({ s, t, v }: SceneProps) {
  if (s === 1) {
    const k = Math.floor(t / 1.1) % 6;
    const at = k === 0 ? 0 : 1 + ((k - 1) % 2);
    return (
      <>
        <Board x={-270} y={-110} w={540} d={230} h={12} name="one task" />
        <Trace pts={[[-98, -10], [-76, -10]]} z={12} c="var(--m-bus)" w={5} />
        <Trace pts={[[170, 40], [170, 74], [0, 74], [0, 42]]} z={12} c="var(--m-bus)" w={5} flow={1} />
        <Trace pts={[[74, -10], [96, -10]]} z={12} c="var(--m-bus)" w={5} />
        {[["set up", "once"], ["work", "a few µs"], ["wait", "100 ms"]].map(([n, u], i) => (
          <Box key={n} x={-248 + i * 172} y={-60} z={12} w={150} d={100} h={at === i ? 30 : 14} m={i === 0 ? "off" : i === 1 ? "sram" : "core"} label={n} sub={u} size={22} subSize={16} hot={at === i} ms={240} />
        ))}
        <Tag at={[60, 74, 12]} dx={-50} dy={70} text="for (;;)" sub="never ends" mono anchor="middle" />
      </>
    );
  }
  if (s === 2) {
    const n = Math.min(3, Math.floor(t / 1.2));
    return (
      <>
        <Box x={-270} y={-90} w={540} d={150} h={14} m="paper" shadow side="FreeRTOS heap, 10 KB of SRAM" sideSize={17} />
        {["Sensor", "Display", "Log"].map((q, i) => (
          <g key={q}>
            <Box x={-258 + i * 176} y={-78} z={14} w={42} d={124} h={22} m="bus" label="TCB" size={15} dir="y" o={n > i ? 1 : 0} from={[-258 + i * 176, -78, 130]} fromO={0} />
            <Box x={-212 + i * 176} y={-78} z={14} w={120} d={124} h={34} m={COL[i]} label="stack" sub={q} size={19} subSize={17} o={n > i ? 1 : 0} from={[-212 + i * 176, -78, 150]} fromO={0} delay={120} />
          </g>
        ))}
        {n > 0 && <Tag at={[-236, -78, 38]} dx={-26} dy={-44} text="task control block" sub="name, priority, stack pointer" anchor="middle" />}
      </>
    );
  }
  if (s === 4) {
    const now = loop(t, 7) * 40;
    const drift = [0, 11.5, 23, 34.5];
    const exact = [0, 10, 20, 30];
    return (
      <>
        <Lanes x={-230} y={0} w={480} names={["Delay", "Until"]} len={40} now={now} bars={[...drift.map((a) => ({ r: 0, a, b: a + 1.5 })), ...exact.map((a) => ({ r: 1, a, b: a + 1.5 }))]} marks={exact.flatMap((q) => [{ r: 0, t: q }, { r: 1, t: q }])} note="triangles: where each start should be" />
        <Tag at={[250, 0, 80]} dx={24} dy={-24} text={now > 34 ? "4.5 ms late" : now > 22 ? "3 ms late" : "drifting"} sub="work + delay add up" />
      </>
    );
  }
  if (s === 5) {
    const size = words(v);
    const used = need(v);
    const over = used > size;
    const H = 190;
    const top = 2048;
    const h = (n: number) => (n / top) * H + 4;
    return (
      <>
        <Box x={-110} y={-80} w={180} d={150} h={14} m="paper" shadow side="stack of the task" sideSize={16} />
        <Box x={-100} y={-70} z={14} w={160} d={130} h={h(size)} m="off" ghost />
        <Box x={-94} y={-64} z={14} w={148} d={118} h={h(Math.min(used, top + 200))} m={over ? "red" : used / size > 0.85 ? "flash" : "sram"} label={`${used} B`} sub="used" size={26} subSize={17} ms={260} />
        <Tag at={[60, -70, 14 + h(size)]} dx={40} dy={-10} text={`${size} bytes`} sub={`${v.words} words`} />
        {over && <Tag at={[-100, 60, 14 + h(size)]} dx={-50} dy={-30} text="overflow" sub="writes over its neighbour" c="var(--bad)" />}
      </>
    );
  }
  // states
  const beat = Math.floor(t / 1.5) % 8;
  const plan: ("run" | "rdy" | "blk" | "sus")[][] = [
    ["run", "rdy", "blk"],
    ["blk", "run", "blk"],
    ["blk", "blk", "run"],
    ["rdy", "blk", "run"],
    ["run", "blk", "rdy"],
    ["blk", "blk", "run"],
    ["blk", "run", "sus"],
    ["rdy", "run", "sus"],
  ];
  const st = plan[beat];
  const spot = { run: [-52, -38], rdy: [-256, -112], blk: [118, -128], sus: [118, 28] } as const;
  const names = ["Sensor", "Display", "Log"];
  const slot = (i: number) => names.slice(0, i).filter((_, q) => st[q] === st[i]).length;
  const why = ["waits 100 ms", "waits for data", "waits for a line"];
  return (
    <>
      <Board x={-280} y={-150} w={570} d={300} h={12} />
      <Box x={-268} y={-122} z={12} w={150} d={240} h={4} m="dark" />
      <Silk x={-193} y={132} z={12} text="Ready" size={18} />
      <Chip x={-70} y={-56} z={12} w={136} d={116} h={16} pins={7} dot={false} />
      <Silk x={-2} y={94} z={12} text="Running" size={18} />
      <Box x={106} y={-138} z={12} w={170} d={146} h={4} m="dark" />
      <Silk x={250} y={-58} z={16} text="Blocked" size={18} dir="y" />
      <Box x={106} y={18} z={12} w={170} d={68} h={4} m="dark" />
      <Silk x={190} y={104} z={12} text="Suspended" size={18} />
      {names.map((n, i) => {
        const [x, y] = spot[st[i]];
        return <Box key={n} x={x} y={y + (st[i] === "blk" ? slot(i) * 64 : st[i] === "rdy" ? slot(i) * 66 : 0)} z={st[i] === "run" ? 30 : 17} w={st[i] === "run" ? 100 : 124} d={st[i] === "run" ? 80 : 52} h={st[i] === "run" ? 26 : 16} m={COL[i]} label={n} sub={st[i] === "blk" ? why[i] : undefined} size={17} subSize={13} hot={st[i] === "run"} ms={520} />;
      })}
    </>
  );
}

const tasks: Lesson = {
  id: "freertos-tasks",
  title: "Tasks: small programs side by side",
  intro: "FreeRTOS lets you write each job as if it had the processor to itself. Meet the task, its four states and its private stack.",
  minutes: 7,
  vars: { words: 128, buf: 64 },
  Scene: TasksScene,
  steps: [
    {
      title: "A function that never returns",
      short: "Function",
      p: ["A **task** is a C function with an endless loop. It sets something up once, then works and waits, for ever.", "It takes one `void *` parameter and returns nothing. If it ever reached its closing brace, the program would crash."],
      code: { reg: "void sensor_task(void *arg)\n{\n  sensor_init();\n  for (;;) {\n    measure();\n    vTaskDelay(pdMS_TO_TICKS(100));\n  }\n}" },
    },
    {
      title: "xTaskCreate takes memory from the heap",
      short: "Create",
      p: [
        "`xTaskCreate` needs the function, a name, a stack size, the parameter, a priority and a place for the handle.",
        "FreeRTOS reserves a **stack** and a small **task control block** in its own heap. The stack size is counted in **words**: 128 means 512 bytes.",
      ],
      code: { reg: "xTaskCreate(sensor_task, \"Sensor\",\n            128,      // words!\n            NULL,     // parameter\n            3,        // priority\n            &sensor); // handle, or NULL\n\nvTaskStartScheduler();" },
    },
    {
      title: "Running, ready, blocked, suspended",
      short: "States",
      p: [
        "There is one processor, so only one task is **running**. Tasks that could run but have to wait their turn are **ready**.",
        "A **blocked** task waits for time or data and costs nothing. A **suspended** one sleeps until somebody resumes it. Healthy programs have most of their tasks blocked.",
      ],
    },
    {
      title: "Two ways to wait",
      short: "Waiting",
      p: [
        "`vTaskDelay` waits from **now**. The time the work took is added on top, so a 10 ms loop slowly drifts.",
        "`vTaskDelayUntil` waits until a fixed moment after the last start. Use it for anything that has to be regular, such as sampling.",
      ],
      code: { reg: "TickType_t last = xTaskGetTickCount();\nfor (;;) {\n  measure();\n  vTaskDelayUntil(&last, pdMS_TO_TICKS(10));\n}" },
    },
    {
      title: "How much stack does it need?",
      short: "Stack",
      kind: "try",
      p: ["Local variables, function calls and interrupts all need stack. A single `char buf[256]` can be too much. Move the sliders until it overflows.", "In your program, `uxTaskGetStackHighWaterMark` tells you how many words were never used."],
      ctl: [
        { k: "words", label: "Stack size", type: "range", min: 64, max: 512, step: 16, fmt: (n) => `${n} words` },
        { k: "buf", label: "Local buffer", type: "range", min: 0, max: 1024, step: 32, fmt: (n) => `${n} bytes` },
      ],
      out: (v) => [
        ["Reserved", `${words(v)} bytes`],
        ["Used", `${need(v)} bytes`],
        ["High-water mark", need(v) > words(v) ? "overflow" : `${(words(v) - need(v)) / 4} words free`],
      ],
      lab: "freertos-blink",
    },
    {
      title: "Three tasks from one function",
      short: "Run it",
      kind: "try",
      p: ["Three tasks can share the same function and still be independent, because each has its own stack and its own parameter.", "Open the project in the simulator, press Run, and find the three tasks in the analyzer. How much of the time is the processor idle?"],
      code: { reg: "xTaskCreate(blink_task, \"Red\", 128,\n            (void *)&red, 1, NULL);\nxTaskCreate(blink_task, \"Green\", 128,\n            (void *)&green, 3, NULL);" },
      lab: "freertos-blink",
    },
  ],
  quiz: {
    q: "`xTaskCreate(f, \"T\", 200, ...)`: how much stack does the task get on an STM32?",
    a: ["200 bytes", "800 bytes", "200 KB"],
    ok: 1,
    why: "The size is given in words, and a word on this processor has 4 bytes. 200 words are 800 bytes.",
  },
};

/* ------------------------------------------------------------------ 2. scheduler */

/** Small model: each task repeats every `per` units and needs `use` units of processor time. */
export function planTasks(ts: { pr: number; per: number; use: number; off?: number }[], len: number, slice = true): Bar[] {
  const left = ts.map(() => 0);
  const out: Bar[] = [];
  let cur = -1;
  const put = (r: number, a: number, wait: boolean) => {
    const l = out.filter((b) => b.r === r && !!b.wait === wait).pop();
    if (l && l.b === a) l.b = a + 1;
    else out.push({ r, a, b: a + 1, wait });
  };
  for (let u = 0; u < len; u++) {
    ts.forEach((q, i) => {
      if (u >= (q.off ?? 0) && (u - (q.off ?? 0)) % q.per === 0) left[i] += q.use;
    });
    const rdy = ts.map((_, i) => i).filter((i) => left[i] > 0);
    if (!rdy.length) {
      cur = -1;
      continue;
    }
    const top = Math.max(...rdy.map((i) => ts[i].pr));
    const best = rdy.filter((i) => ts[i].pr === top);
    if (!best.includes(cur)) cur = best[0];
    else if (slice && best.length > 1) cur = best[(best.indexOf(cur) + 1) % best.length];
    put(cur, u, false);
    rdy.filter((i) => i !== cur).forEach((i) => put(i, u, true));
    left[cur]--;
  }
  return out;
}

const SCHED: Record<number, { ts: { pr: number; per: number; use: number; off?: number }[]; note: string }> = {
  1: { ts: [{ pr: 3, per: 20, use: 3 }, { pr: 2, per: 20, use: 5 }, { pr: 1, per: 20, use: 6 }], note: "the most urgent ready task runs" },
  2: { ts: [{ pr: 3, per: 10, use: 2 }, { pr: 2, per: 20, use: 5, off: 3 }, { pr: 1, per: 40, use: 8 }], note: "one step is one tick, 1 ms" },
  3: { ts: [{ pr: 3, per: 14, use: 3, off: 6 }, { pr: 2, per: 40, use: 0 }, { pr: 1, per: 40, use: 26 }], note: "Motor cuts in twice" },
  4: { ts: [{ pr: 1, per: 40, use: 12 }, { pr: 1, per: 40, use: 12 }, { pr: 1, per: 40, use: 0 }], note: "equal priority: one tick each" },
  5: { ts: [{ pr: 3, per: 40, use: 40 }, { pr: 2, per: 12, use: 3 }, { pr: 1, per: 12, use: 3 }], note: "Motor never waits" },
};
const load = (b: Bar[], r: number, len: number) => Math.round((b.filter((x) => x.r === r && !x.wait).reduce((a, x) => a + x.b - x.a, 0) / len) * 100);
const tryPlan = (v: Vars) => planTasks([{ pr: v.a, per: 10, use: 4 }, { pr: v.b, per: 20, use: 6 }, { pr: v.c, per: 20, use: 6 }], 40);

function SchedScene({ s, t, v }: SceneProps) {
  const L = 40;
  const p = s === 6 ? null : (SCHED[s] ?? SCHED[1]);
  const names = ["Motor", "Sensor", "Display"];
  const pr = p ? p.ts.map((x) => x.pr) : [v.a, v.b, v.c];
  const bars = p ? planTasks(p.ts, L) : tryPlan(v);
  const now = loop(t, 9) * (L + 4);
  const u = Math.floor(now);
  const run = bars.find((b) => !b.wait && b.a <= u && b.b > u)?.r ?? -1;
  const tick = s === 2 && now % 1 < 0.35;
  return (
    <>
      <Board x={-250} y={-170} w={500} d={160} h={12} name="priority" />
      {names.map((n, i) => {
        const idle = s === 4 && i === 2;
        const starving = s === 5 && i > 0;
        return <Box key={n} x={-228 + i * 118} y={-150} z={12} w={104} d={104} h={14 + (idle ? 0 : pr[i]) * 17} m={idle ? "off" : COL[i]} label={idle ? "Idle" : n} sub={idle ? "priority 0" : run === i ? "running" : starving ? "starving" : `priority ${pr[i]}`} size={18} subSize={15} hot={run === i || (idle && run < 0 && now < L)} ms={260} />;
      })}
      <Chip x={134} y={-142} z={12} w={92} d={92} h={16} pins={6} label="Core" sub={run >= 0 && now < L ? names[run] : "idle"} size={18} subSize={15} dot={false} />
      {s === 2 && <Tag at={[226, -96, 20]} dx={34} dy={-30} text={tick ? "tick!" : "SysTick"} sub="1,000 per second" c={tick ? "var(--bad)" : "var(--ink)"} />}
      <Lanes x={-140} y={156} w={460} names={s === 4 ? ["Motor", "Sensor", "Idle"] : names} bars={s === 4 ? [...bars, { r: 2, a: 24, b: 40 }] : bars} now={Math.min(L, now)} len={L} note={p?.note ?? "change the priorities"} mats={s === 4 ? ["sram", "periph", "off"] : COL} />
    </>
  );
}

const sched: Lesson = {
  id: "freertos-scheduler",
  title: "The scheduler: who runs next?",
  intro: "One simple rule decides everything. Learn it, and you can predict what any FreeRTOS program will do.",
  minutes: 7,
  vars: { a: 3, b: 2, c: 1 },
  Scene: SchedScene,
  steps: [
    {
      title: "The most urgent ready task runs",
      short: "The rule",
      p: ["That is the whole rule. Among all tasks that are ready, FreeRTOS runs the one with the **highest priority number**.", "A task with a lower number only runs while everything above it is blocked. There is no fairness and no average."],
    },
    {
      title: "The tick looks at the clock",
      short: "Tick",
      p: ["A timer called SysTick interrupts every millisecond. In that interrupt, FreeRTOS checks whose waiting time is over.", "So delays are counted in ticks, and `pdMS_TO_TICKS` converts for you. A delay can be up to one tick shorter than you asked for."],
      code: { reg: "// FreeRTOSConfig.h\n#define configTICK_RATE_HZ 1000\n\nvTaskDelay(pdMS_TO_TICKS(50));" },
    },
    {
      title: "Preemption: cutting in",
      short: "Preemption",
      p: ["Display is in the middle of its work when Motor wakes up. Motor is more urgent, so Display is paused at once, between two instructions.", "It continues later as if nothing had happened. You never have to write code for this."],
    },
    {
      title: "Equals take turns, and idle fills the rest",
      short: "Slices",
      p: ["Ready tasks with the **same** priority share the processor. With time slicing on, FreeRTOS changes over at every tick.", "When nobody is ready, the **idle task** runs. It has priority 0 and also cleans up deleted tasks. Idle time is good. It is your reserve."],
      code: { reg: "#define configUSE_TIME_SLICING 1" },
    },
    {
      title: "Starvation",
      short: "Starvation",
      kind: "warn",
      p: ["If an urgent task never waits, nothing below it ever runs. The program looks half dead, and no error is reported.", "Every task needs a point where it blocks. `HAL_Delay` does not count, because it keeps the processor busy."],
      lab: "bug-starving",
    },
    {
      title: "Set the priorities",
      short: "Try it",
      kind: "try",
      p: ["Motor needs 4 ms every 10 ms. Sensor and Display need 6 ms every 20 ms. Find an order in which everybody gets enough.", "Then give two tasks the same number and watch the slices."],
      ctl: [
        { k: "a", label: "Motor", type: "range", min: 1, max: 5 },
        { k: "b", label: "Sensor", type: "range", min: 1, max: 5 },
        { k: "c", label: "Display", type: "range", min: 1, max: 5 },
      ],
      out: (v) => {
        const b = tryPlan(v);
        const total = load(b, 0, 40) + load(b, 1, 40) + load(b, 2, 40);
        const first = b.filter((x) => x.r === 0 && !x.wait);
        const late = [0, 10, 20, 30].filter((q) => first.filter((x) => x.a >= q && x.a < q + 10).reduce((n, x) => n + Math.min(x.b, q + 10) - x.a, 0) < 4).length;
        return [
          ["Processor load", `${total}%`],
          ["Motor misses its 10 ms", late ? `${late} of 4 times` : "never"],
        ];
      },
      lab: "freertos-scheduler",
    },
  ],
  quiz: {
    q: "Task A has priority 4 and calls `HAL_Delay(1000)` in its loop. Task B has priority 2. When does B run?",
    a: ["While A waits in HAL_Delay", "Never", "On every second tick"],
    ok: 1,
    why: "HAL_Delay is a busy loop, so A stays ready all the time. With vTaskDelay, A would block and B could run.",
  },
};

/* ------------------------------------------------------------------ 3. queues */

const lost = (v: Vars) => {
  let q = 0;
  let l = 0;
  let r = 0;
  for (let ms = 0; ms < 3000; ms += 10) {
    if (ms % 100 === 0) q < v.len ? q++ : l++;
    if (ms % v.read === 0 && q) q--, r++;
  }
  return { l, r };
};

function QueueScene({ s, t, v }: SceneProps) {
  if (s === 1) {
    const k = loop(t, 6);
    const half = k > 0.3 && k < 0.72;
    const done = k >= 0.72;
    return (
      <>
        <Board x={-300} y={-120} w={600} d={250} h={12} />
        <Box x={-284} y={-60} z={12} w={130} d={110} h={k < 0.35 || done ? 28 : 14} m="sram" label="Sensor" sub={half ? "interrupted" : "writes"} size={20} subSize={15} hot={k < 0.35 || done} />
        <Box x={154} y={-60} z={12} w={130} d={110} h={half ? 28 : 14} m="periph" label="Display" sub={half ? "reads" : "waits"} size={20} subSize={15} hot={half} />
        <Box x={-110} y={-70} z={12} w={110} d={130} h={18} m={k > 0.15 ? "time" : "core"} label={k > 0.15 ? "22:00" : "21:59"} sub="time" size={24} subSize={15} mono />
        <Box x={6} y={-70} z={12} w={110} d={130} h={18} m={done ? "time" : half ? "red" : "core"} label={done ? "18.4" : "25.1"} sub="temperature" size={24} subSize={15} mono />
        {half && <Tag at={[60, -70, 34]} dx={0} dy={-46} text="new time, old temperature" sub="a reading that never existed" c="var(--bad)" />}
      </>
    );
  }
  const full = s === 4;
  const many = s === 5;
  const per = s === 6 ? 1 : 1.15;
  const len = s === 6 ? v.len : 5;
  const rate = s === 6 ? v.read / 100 : full ? 3 : 1;
  const T = 14;
  const u = (t % T) / per;
  let q = 0;
  let sent = 0;
  let miss = 0;
  let got = 0;
  let next = 0.6;
  for (let i = 0; i <= Math.floor(u); i++) {
    while (next < i) {
      if (q) q--, got++;
      next += rate;
    }
    if (q < len) q++, sent++;
    else miss++;
  }
  while (next <= u) {
    if (q) q--, got++;
    next += rate;
  }
  const f = u % 1;
  const wait = s === 3 && q === 0;
  const nm = many ? ["Sensor", "Button", "Alarm"] : ["Sensor"];
  const W = Math.min(46, 260 / len);
  const x0 = -125;
  return (
    <>
      <Board x={-310} y={-140} w={640} d={270} h={12} />
      {nm.map((n, i) => (
        <g key={n}>
          <Box x={-294} y={many ? -126 + i * 82 : -52} z={12} w={128} d={many ? 72 : 96} h={(many ? Math.floor(u) % 3 === i : true) && f < 0.3 ? 28 : 14} m={COL[i]} label={n} size={19} hot={(many ? Math.floor(u) % 3 === i : true) && f < 0.3} ms={200} />
          <Trace pts={[[-166, many ? -90 + i * 82 : -4], [-146, many ? -90 + i * 82 : -4], [-146, -4], [-128, -4]]} z={12} c="var(--m-bus)" w={4} />
        </g>
      ))}
      <Slots x={x0} y={-36} n={len} w={W} items={Array.from({ length: len }, (_, i) => (i < q ? `${(got + i) % 90 + 10}` : null))} m={full && q === len ? "flash" : "sram"} />
      <Silk x={x0 + 130} y={48} z={12} text={many ? "one queue of lines" : "queue"} size={17} />
      <Trace pts={[[x0 + len * (W + 6) + 10, -4], [192, -4]]} z={12} c="var(--m-bus)" w={4} />
      <Box x={192} y={-56} z={12} w={124} d={104} h={wait ? 14 : 24} m={wait ? "off" : "periph"} label={many ? "Log" : "Display"} sub={wait ? "blocked" : full ? "slow" : many ? "prints" : "reads"} size={20} subSize={15} hot={!wait} ms={240} />
      <Packet pts={[[-230, many ? -90 + (Math.floor(u) % 3) * 82 : -4, 52], [x0 + 20, -4, 60]]} k={span(f, 0, 0.3)} label={`${(sent + 9) % 90 + 10}`} m="sram" size={16} />
      {(full || s === 6) && miss > 0 && <Tag at={[-230, -52, 40]} dx={-10} dy={-50} text={`${miss} lost`} sub="the queue is full" c="var(--bad)" anchor="middle" />}
      {s === 2 && <Tag at={[x0 + 30, -36, 36]} dx={0} dy={-60} text="a copy of the data" sub="the sender may change its own" />}
      {many && <Cyl x={254} y={98} z={12} r={13} h={10} m="metal" />}
    </>
  );
}

const queues: Lesson = {
  id: "freertos-queues",
  title: "Queues: passing data safely",
  intro: "Two tasks that share a variable will sooner or later read nonsense. A queue hands data over in one piece.",
  minutes: 7,
  vars: { len: 5, read: 150 },
  Scene: QueueScene,
  steps: [
    {
      title: "Half old, half new",
      short: "The danger",
      kind: "warn",
      p: ["Sensor writes a time and a temperature. Right between the two, Display takes over and reads both. The result is a reading that never existed.", "This happens rarely, which makes it so hard to find. Anything larger than one 32-bit value can be torn apart like this."],
    },
    {
      title: "A queue copies the data",
      short: "Copy",
      p: ["`xQueueSend` copies the whole item into the queue in one protected step. `xQueueReceive` copies it out again.", "Afterwards the sender can reuse its variable. You pass the **address** of the item, and the queue knows its size."],
      code: { reg: "typedef struct {\n  uint32_t ms;\n  int      temp;\n} reading_t;\n\nq = xQueueCreate(5, sizeof(reading_t));\n\nreading_t r = { now, temp };\nxQueueSend(q, &r, 0);" },
    },
    {
      title: "Sleep until something arrives",
      short: "Receive",
      p: ["The last parameter says how long to wait. With `portMAX_DELAY` the task blocks until there is data and wakes up in the same moment.", "So the reader needs no delay and no polling. The queue sets its rhythm."],
      code: { reg: "reading_t r;\nfor (;;) {\n  xQueueReceive(q, &r, portMAX_DELAY);\n  show(&r);\n}" },
      lab: "freertos-queue",
    },
    {
      title: "When the reader is too slow",
      short: "Full",
      kind: "warn",
      p: ["A queue smooths out short delays. It cannot help when the reader is slower **on average**. Then it fills up and `xQueueSend` returns `errQUEUE_FULL`.", "Decide what should happen: wait, drop the new value, or keep only the newest with `xQueueOverwrite`. And always look at the return value."],
      code: { reg: "if (xQueueSend(q, &r, 0) != pdTRUE)\n  lost++;" },
    },
    {
      title: "Many senders, one owner",
      short: "Gatekeeper",
      p: ["Only one task should print. The others send it their lines through a queue. This **gatekeeper** owns the serial port, so lines never get mixed.", "The same pattern works for a display, a memory card or an I²C bus, and you need no lock at all."],
      code: { reg: "void log_task(void *arg)\n{\n  char line[40];\n  for (;;) {\n    xQueueReceive(lines, line, portMAX_DELAY);\n    printf(\"%s\\n\", line);\n  }\n}" },
      lab: "app-climate",
    },
    {
      title: "Size a queue",
      short: "Try it",
      kind: "try",
      p: ["The sensor sends every 100 ms. Change how often the display reads and how long the queue is.", "Notice what a longer queue does when the reader is too slow. It only delays the first loss."],
      ctl: [
        { k: "len", label: "Queue length", type: "range", min: 1, max: 8, fmt: (n) => `${n} items` },
        { k: "read", label: "Display reads every", type: "range", min: 50, max: 300, step: 10, fmt: (n) => `${n} ms` },
      ],
      out: (v) => [
        ["Read in 3 s", `${lost(v).r} of 30`],
        ["Lost in 3 s", `${lost(v).l}`],
        ["Works for ever?", v.read <= 100 ? "Yes" : "No, the reader is too slow"],
      ],
      lab: "freertos-queue",
    },
  ],
  quiz: {
    q: "What does `xQueueSend(q, &r, 0)` store in the queue?",
    a: ["The address of r", "A copy of r", "Nothing until somebody receives"],
    ok: 1,
    why: "The item is copied byte by byte. That is why the sender may change or lose r right afterwards.",
  },
};

/* ------------------------------------------------------------------ 4. signals */

function SignalScene({ s, t }: SceneProps) {
  if (s === 3) {
    const now = loop(t, 8) * 40;
    return (
      <>
        <Lanes x={-240} y={-60} w={500} names={["ISR", "Button", "Display"]} mats={["red", "sram", "flash"]} len={40} now={now} bars={[{ r: 2, a: 0, b: 11 }, { r: 0, a: 11, b: 12.5 }, { r: 2, a: 12.5, b: 20 }, { r: 1, a: 12.5, b: 20, wait: true }, { r: 1, a: 20, b: 25 }, { r: 2, a: 25, b: 40 }]} marks={[{ r: 0, t: 11 }]} note="without the yield: Button waits for the next tick" />
        <Lanes x={-60} y={150} w={500} names={["ISR", "Button", "Display"]} mats={["red", "sram", "flash"]} len={40} now={now} bars={[{ r: 2, a: 0, b: 11 }, { r: 0, a: 11, b: 12.5 }, { r: 1, a: 12.5, b: 17.5 }, { r: 2, a: 17.5, b: 40 }]} marks={[{ r: 0, t: 11 }]} note="with portYIELD_FROM_ISR: at once" />
      </>
    );
  }
  if (s === 4)
    return (
      <>
        <Board x={-300} y={-120} w={610} d={220} h={12} name="NVIC priority" />
        {Array.from({ length: 16 }, (_, i) => {
          const no = i < 5;
          return <Box key={i} x={-284 + i * 36} y={-80} z={12} w={32} d={90} h={70 - i * 3.6} m={no ? "red" : i === 15 ? "off" : "time"} label={`${i}`} size={19} mono hot={i === 5 || (i === 0 && Math.floor(t) % 2 === 0)} />;
        })}
        <Tag at={[-200, -80, 80]} dx={-10} dy={-44} text="no FreeRTOS calls" sub="never delayed by the kernel" c="var(--bad)" anchor="middle" />
        <Tag at={[60, -80, 50]} dx={20} dy={-60} text="…FromISR allowed" sub="5 to 15" anchor="middle" />
        <Tag at={[272, 10, 24]} dx={30} dy={40} text="the kernel itself" sub="SysTick, PendSV" />
      </>
    );
  if (s === 6) {
    const b = Math.floor(t / 1.4) % 6;
    const bits = [b >= 1, b >= 2, b >= 3];
    const go = bits.every(Boolean) && b < 5;
    return (
      <>
        <Board x={-300} y={-140} w={600} d={270} h={12} />
        {["Sensor", "Network", "Storage"].map((n, i) => (
          <g key={n}>
            <Box x={-284} y={-126 + i * 82} z={12} w={128} d={70} h={bits[i] ? 24 : 14} m={COL[i]} label={n} sub={bits[i] ? "ready" : "starting"} size={18} subSize={14} />
            <Trace pts={[[-156, -91 + i * 82], [-116, -91 + i * 82], [-116, -40 + i * 36], [-92, -40 + i * 36]]} z={12} c={bits[i] ? "var(--m-bus)" : "var(--trace)"} w={4} flow={bits[i] ? 1 : 0} />
            <Box x={-92} y={-56 + i * 36} z={12} w={130} d={32} h={bits[i] ? 18 : 6} m={bits[i] ? "bus" : "off"} label={`bit ${i}: ${bits[i] ? 1 : 0}`} size={16} mono />
          </g>
        ))}
        <Trace pts={[[38, -4], [110, -4]]} z={12} c={go ? "var(--m-bus)" : "var(--trace)"} w={5} flow={go ? 1.5 : 0} />
        <Box x={110} y={-60} z={12} w={160} d={112} h={go ? 34 : 14} m={go ? "time" : "off"} label="Main app" sub={go ? "starts" : "waits for all"} size={21} subSize={16} hot={go} />
      </>
    );
  }
  const T = s === 5 ? 6 : 4.4;
  const k = loop(t, T);
  const count = s === 5;
  const n = count ? (k < 0.12 ? 0 : k < 0.22 ? 1 : k < 0.32 ? 2 : k < 0.5 ? 3 : k < 0.66 ? 2 : k < 0.82 ? 1 : 0) : k > 0.3 && k < 0.42 ? 1 : 0;
  const isr = count ? (k > 0.08 && k < 0.14) || (k > 0.18 && k < 0.24) || (k > 0.28 && k < 0.34) : k > 0.16 && k < 0.32;
  const work = count ? k > 0.36 : k > 0.42 && k < 0.86;
  const direct = false;
  return (
    <>
      <Board x={-310} y={-120} w={630} d={240} h={12} />
      <Box x={-294} y={-46} z={12} w={64} d={64} h={12} m="metal" r={6} />
      <Cyl x={-262} y={-14} z={24} r={17} h={isr ? 4 : 15} m="red" ms={90} />
      <Trace pts={[[-230, -14], [-200, -14]]} z={12} c={isr ? "var(--m-red)" : "var(--trace)"} w={5} flow={isr ? 2 : 0} />
      <Box x={-200} y={-62} z={12} w={130} d={96} h={isr ? 34 : 12} m={isr ? "red" : "off"} label="Interrupt" sub={s === 2 ? (isr ? "1 µs" : "idle") : isr ? "gives" : "idle"} size={19} subSize={15} hot={isr} ms={130} />
      <Trace pts={[[-70, -14], [-34, -14]]} z={12} c="var(--trace)" w={4} />
      {!direct && (
        <>
          <Box x={-34} y={-58} z={12} w={count ? 150 : 96} d={90} h={8} m="dark" />
          {Array.from({ length: count ? 3 : 1 }, (_, i) => (
            <Box key={i} x={-24 + i * 46} y={-44} z={20} w={count ? 40 : 76} d={62} h={n > i ? 20 : 3} m={n > i ? "bus" : "off"} label={count ? "" : `${n}`} size={24} mono ms={160} />
          ))}
          <Silk x={count ? 40 : 14} y={50} z={12} text={count ? "counting semaphore" : "semaphore"} size={16} />
        </>
      )}
      <Trace pts={[[count ? 116 : 62, -14], [166, -14]]} z={12} c={work ? "var(--m-bus)" : "var(--trace)"} w={4} flow={work ? 1 : 0} />
      <Box x={166} y={-66} z={12} w={138} d={104} h={work ? 34 : 14} m={work ? "sram" : "off"} label="Task" sub={work ? (s === 2 ? "40 ms of work" : "working") : "blocked"} size={22} subSize={16} hot={work} ms={220} />
      {s === 2 && <Tag at={[-130, -62, 40]} dx={-10} dy={-50} text="save, give, leave" sub="everything else waits here" anchor="middle" />}
      {count && <Tag at={[40, -58, 40]} dx={10} dy={-60} text={`${n} waiting`} sub="no press is forgotten" anchor="middle" />}
    </>
  );
}

const signals: Lesson = {
  id: "freertos-signals",
  title: "Semaphores: signals from interrupts",
  intro: "An interrupt should be over in microseconds, but the work it starts may take much longer. A semaphore wakes a task to do the rest.",
  minutes: 8,
  Scene: SignalScene,
  steps: [
    {
      title: "A flag that a task can sleep on",
      short: "Signal",
      p: ["A **binary semaphore** is either empty or full. One side **gives** it, the other side **takes** it.", "A task that tries to take an empty semaphore is blocked until somebody gives it. It is like a `volatile` flag, but nobody has to keep looking at it."],
      code: { reg: "SemaphoreHandle_t button =\n    xSemaphoreCreateBinary();\n\n// in the task\nxSemaphoreTake(button, portMAX_DELAY);\nhandle_press();" },
      lab: "freertos-button",
    },
    {
      title: "Keep the interrupt short",
      short: "Short ISR",
      p: ["While an interrupt runs, no task runs, not even the most urgent one. So the handler only notes what happened and gives the semaphore.", "The slow part moves into a task. There it can be interrupted, it has a priority, and it may wait."],
    },
    {
      title: "FromISR, and the yield at the end",
      short: "FromISR",
      p: ["Inside an interrupt you need the functions that end in **FromISR**. They never wait and they report whether they woke a more urgent task.", "`portYIELD_FROM_ISR` then switches to it straight away. Leave it out and the task has to wait for the next tick, up to 1 ms."],
      code: { reg: "void EXTI0_IRQHandler(void)\n{\n  BaseType_t woken = pdFALSE;\n  EXTI->PR = 1 << 0;\n  xSemaphoreGiveFromISR(button, &woken);\n  portYIELD_FROM_ISR(woken);\n}" },
      lab: "freertos-button",
    },
    {
      title: "Only from priority 5 to 15",
      short: "Priority 5",
      kind: "warn",
      p: ["FreeRTOS protects its lists by blocking interrupts with priority 5 and above in number. More urgent interrupts, 0 to 4, are never blocked, so they must not call FreeRTOS at all.", "After a reset every interrupt has priority **0**. Forget to change it, and the first `FromISR` call stops the program."],
      code: { reg: "NVIC_SetPriority(EXTI0_IRQn, 6);\nNVIC_EnableIRQ(EXTI0_IRQn);", hal: "HAL_NVIC_SetPriority(EXTI0_IRQn, 6, 0);\nHAL_NVIC_EnableIRQ(EXTI0_IRQn);" },
      lab: "bug-interrupt",
    },
    {
      title: "Counting, or notifying directly",
      short: "Counting",
      p: ["A **counting semaphore** remembers how often it was given. Three quick presses give three rounds of work.", "If only one task is waiting, a **task notification** does the same job without any extra object. It is faster and needs no memory."],
      code: { reg: "// interrupt\nvTaskNotifyGiveFromISR(worker, &woken);\n\n// task: returns how many arrived\nuint32_t n = ulTaskNotifyTake(pdTRUE,\n                          portMAX_DELAY);" },
    },
    {
      title: "Wait for several things",
      short: "Event groups",
      p: ["An **event group** holds up to 24 bits. Each part of the system sets its own bit, and a task can wait for all of them or for any of them.", "Typical uses are waiting until everything has started, or checking that every task is still alive."],
      code: { reg: "xEventGroupSetBits(ev, SENSOR_OK);\n\nxEventGroupWaitBits(ev,\n    SENSOR_OK | NET_OK | DISK_OK,\n    pdFALSE,   // keep the bits\n    pdTRUE,    // wait for all\n    portMAX_DELAY);" },
      lab: "app-climate",
    },
  ],
  quiz: {
    q: "Your program stops in `configASSERT` the first time a button interrupt calls `xSemaphoreGiveFromISR`. What is the usual reason?",
    a: ["The interrupt still has priority 0", "The semaphore is full", "The task has too little stack"],
    ok: 0,
    why: "Interrupts that call FreeRTOS need a priority number of 5 or higher. After reset every interrupt has 0.",
  },
};

/* ------------------------------------------------------------------ 5. mutexes */

const INV: Bar[] = [{ r: 0, a: 0, b: 6 }, { r: 2, a: 6, b: 8 }, { r: 0, a: 8, b: 10 }, { r: 1, a: 10, b: 26 }, { r: 0, a: 10, b: 26, wait: true }, { r: 0, a: 26, b: 30 }, { r: 2, a: 30, b: 35 }, { r: 0, a: 35, b: 40 }];
const INH: Bar[] = [{ r: 0, a: 0, b: 6 }, { r: 2, a: 6, b: 8 }, { r: 0, a: 8, b: 14 }, { r: 2, a: 14, b: 19 }, { r: 1, a: 10, b: 19, wait: true }, { r: 1, a: 19, b: 35 }, { r: 0, a: 35, b: 40 }];

function MutexScene({ s, t }: SceneProps) {
  if (s <= 3) {
    const k = loop(t, 7);
    const mixed = s === 1;
    const A = "Temp: 21";
    const B = "Door open";
    const step = Math.floor(k * 22);
    const text = mixed ? Array.from({ length: 17 }, (_, i) => (i % 4 < 2 ? A[Math.floor(i / 4) * 2 + (i % 4)] : B[Math.floor(i / 4) * 2 + (i % 4) - 2]) ?? "").join("").slice(0, step) : (A + " | " + B).slice(0, step);
    const own = mixed ? -1 : step < 9 ? 0 : step < 21 ? 1 : -1;
    const sem = s === 3;
    return (
      <>
        <Panel x={-220} y={-160} w={440} h={96} title={mixed ? "serial port, no lock" : "serial port"}>
          <text x={18} y={66} fontSize={24} className="t-mono" fill={mixed ? "#ff9d92" : "var(--m-time)"}>
            {text}
          </text>
        </Panel>
        <Board x={-280} y={-80} w={560} d={210} h={12} />
        {["Sensor", "Alarm"].map((n, i) => (
          <Box key={n} x={-262 + i * 390} y={-30} z={12} w={136} d={104} h={own === i || (mixed && step % 4 < 2 === (i === 0)) ? 32 : 14} m={COL[i]} label={n} sub={mixed ? "prints" : own === i ? "prints" : own === 1 - i && i === 1 ? "blocked" : "waits"} size={21} subSize={16} hot={own === i || (mixed && step % 4 < 2 === (i === 0))} ms={160} />
        ))}
        {!mixed && (
          <>
            <Box x={-66} y={-36} z={12} w={132} d={112} h={6} m="dark" />
            <Box x={own === 0 ? -112 : own === 1 ? 86 : -44} y={-16} z={own >= 0 ? 46 : 18} w={88} d={72} h={18} m="bus" label={sem ? "semaphore" : "mutex"} sub={sem ? "no owner" : own < 0 ? "free" : "owned"} size={16} subSize={14} ms={420} />
            {sem && <Tag at={[0, -36, 40]} dx={0} dy={-30} text="anyone can give it back" sub="no priority help" />}
          </>
        )}
      </>
    );
  }
  if (s >= 6 && s < 7) {
    const k = loop(t, 6);
    const a = k > 0.12;
    const b = k > 0.24;
    const stuck = k > 0.42;
    return (
      <>
        <Board x={-300} y={-130} w={600} d={260} h={12} />
        <Box x={-284} y={-50} z={12} w={130} d={104} h={stuck ? 14 : 28} m={stuck ? "off" : "sram"} label="Save" sub={stuck ? "blocked" : "running"} size={22} subSize={16} />
        <Box x={154} y={-50} z={12} w={130} d={104} h={stuck ? 14 : 28} m={stuck ? "off" : "periph"} label="Show" sub={stuck ? "blocked" : "running"} size={22} subSize={16} />
        <Box x={-70} y={-114} z={12} w={140} d={78} h={20} m={a ? "sram" : "core"} label="card" sub={a ? "held by Save" : "free"} size={20} subSize={15} />
        <Box x={-70} y={40} z={12} w={140} d={78} h={20} m={b ? "periph" : "core"} label="display" sub={b ? "held by Show" : "free"} size={20} subSize={15} />
        <Trace pts={[[-220, -50], [-220, -76], [-72, -76]]} z={12} c={a ? "var(--m-sram)" : "var(--trace)"} w={6} />
        <Trace pts={[[220, 54], [220, 80], [72, 80]]} z={12} c={b ? "var(--m-periph)" : "var(--trace)"} w={6} />
        <Trace pts={[[-220, 54], [-220, 80], [-72, 80]]} z={12} c="var(--m-red)" w={5} o={stuck ? 1 : 0} dash="8 8" />
        <Trace pts={[[220, -50], [220, -76], [72, -76]]} z={12} c="var(--m-red)" w={5} o={stuck ? 1 : 0} dash="8 8" />
        {stuck && <Tag at={[0, -114, 34]} dx={0} dy={-40} text="each waits for the other" sub="for ever" c="var(--bad)" />}
      </>
    );
  }
  const fix = s === 5 || s >= 7;
  const now = loop(t, 9) * 44;
  const bars = fix ? INH : INV;
  const run = bars.find((b) => !b.wait && b.a <= now && b.b > now)?.r ?? -1;
  const lent = fix && now >= 8 && now < 14;
  const names = ["Low", "Medium", "High"];
  const holds = now < (fix ? 14 : 30) ? 0 : 2;
  return (
    <>
      <Board x={-250} y={-170} w={500} d={160} h={12} name="priority" />
      {names.map((n, i) => {
        const pr = lent && i === 0 ? 3 : i + 1;
        const wait = i === 2 && now >= 8 && now < (fix ? 14 : 30);
        return <Box key={n} x={-228 + i * 130} y={-150} z={12} w={114} d={104} h={14 + pr * 17} m={wait ? "off" : COL[i]} label={n} sub={lent && i === 0 ? "lent 3" : wait ? "waits" : run === i ? "running" : `priority ${pr}`} size={20} subSize={16} hot={run === i} ms={260} />;
      })}
      <Box x={176} y={-128} z={12} w={62} d={62} h={18} m="bus" label="lock" sub={names[holds]} size={17} subSize={15} />
      <Lanes x={-140} y={156} w={460} names={names} bars={bars} now={Math.min(40, now)} len={40} marks={[{ r: 2, t: 8, c: "#ff9d92" }]} note={fix ? "High waits 6 ms" : "High waits 22 ms, mostly for Medium"} />
    </>
  );
}

const mutexes: Lesson = {
  id: "freertos-mutexes",
  title: "Mutexes, inversion and deadlock",
  intro: "Some things can only be used by one task at a time. A mutex guards them, and it has a trick that once saved a Mars mission.",
  minutes: 8,
  Scene: MutexScene,
  steps: [
    {
      title: "Two tasks, one serial port",
      short: "Collision",
      kind: "warn",
      p: ["Both tasks print. The scheduler switches in the middle of a line, and the texts are mixed.", "With an SPI bus or a file it gets worse, because half a command can destroy data. We need a rule: one at a time."],
    },
    {
      title: "A mutex has an owner",
      short: "Mutex",
      p: ["A **mutex** is like the key of a bathroom. A task takes it before it uses the shared thing, and gives it back afterwards. Everybody else waits.", "Hold it as briefly as possible, and never wait for something slow while you have it."],
      code: { reg: "SemaphoreHandle_t uart =\n    xSemaphoreCreateMutex();\n\nxSemaphoreTake(uart, portMAX_DELAY);\nprintf(\"Temp: %d\\n\", t);\nxSemaphoreGive(uart);" },
    },
    {
      title: "Why not use a semaphore?",
      short: "Not a semaphore",
      p: ["A binary semaphore looks the same in code, but it has no owner. Any task can give it, and FreeRTOS does not know who is holding things up.", "So use a **semaphore to signal** and a **mutex to protect**. An interrupt can never use a mutex."],
    },
    {
      title: "Priority inversion",
      short: "Inversion",
      kind: "warn",
      p: ["Low holds the lock. High needs it and waits. Then Medium becomes ready, and since it is above Low, Low cannot finish. High now waits for Medium, which has nothing to do with the lock.", "In 1997 this made the Mars Pathfinder restart again and again."],
      lab: "freertos-inversion",
    },
    {
      title: "The mutex lends priority",
      short: "Inheritance",
      p: ["With a mutex, FreeRTOS sees that High is waiting for Low, and gives Low the priority of High for a while. Low finishes quickly and returns the lock.", "This is **priority inheritance**. It makes the wait short, but not zero, so keep the protected part small."],
      lab: "freertos-inversion",
    },
    {
      title: "Deadlock",
      short: "Deadlock",
      kind: "warn",
      p: ["Save holds the card and wants the display. Show holds the display and wants the card. Neither will ever continue.", "The cure is an agreement: everybody takes the mutexes in the **same order**. A timeout instead of `portMAX_DELAY` at least lets you notice the problem."],
      code: { reg: "if (xSemaphoreTake(card,\n        pdMS_TO_TICKS(100)) != pdTRUE) {\n  xSemaphoreGive(display); // step back\n  return;\n}" },
      lab: "bug-deadlock",
    },
  ],
  quiz: {
    q: "What does priority inheritance do?",
    a: ["It gives the waiting task a lower priority", "It raises the owner of the mutex to the priority of the task that waits", "It lets interrupts take a mutex"],
    ok: 1,
    why: "The owner temporarily runs with the higher priority, so tasks in between cannot keep it from giving the mutex back.",
  },
};

/* ------------------------------------------------------------------ 6. application */

const APP: { n: string; x: number; y: number; m: Mat; pr: number; st: number }[] = [
  { n: "Sensor", x: -270, y: -120, m: "sram", pr: 4, st: 160 },
  { n: "Control", x: -70, y: -120, m: "periph", pr: 3, st: 224 },
  { n: "Console", x: -270, y: 20, m: "flash", pr: 2, st: 192 },
  { n: "Log", x: 130, y: 20, m: "time", pr: 1, st: 224 },
  { n: "Supervisor", x: 130, y: -120, m: "bus", pr: 5, st: 192 },
];
function AppScene({ s, t }: SceneProps) {
  const k = loop(t, 5);
  const flow = s === 2 || s >= 6;
  const hang = s === 5 && k > 0.45;
  const reset = s === 5 && k > 0.9;
  return (
    <>
      <Board x={-300} y={-160} w={620} d={300} h={12} name="climate controller" />
      {APP.map((a, i) => {
        const on = s === 1 ? Math.floor(t / 1.1) % 5 === i : s >= 6 ? Math.floor(t * 1.4) % 5 === i : false;
        const h = s === 3 ? 12 + a.pr * 15 : s === 4 ? a.st / 5 : on ? 30 : 16;
        const bad = hang && a.n === "Control";
        return <Box key={a.n} x={a.x} y={a.y} z={12} w={150} d={92} h={h} m={bad ? "red" : a.m} label={a.n} sub={s === 1 ? ["measures", "decides", "listens", "prints", "checks"][i] : s === 3 ? `priority ${a.pr}` : s === 4 ? `${a.st * 4} bytes` : bad ? "stuck" : s === 5 && a.n === "Supervisor" ? (hang ? "no refresh" : "refreshes") : undefined} size={19} subSize={15} hot={on || bad} ms={300} />;
      })}
      <Trace pts={[[-120, -74], [-70, -74]]} z={12} c="var(--m-bus)" w={5} flow={flow ? 1 : 0} o={s === 2 || s >= 5 ? 1 : 0.35} />
      <Trace pts={[[-120, 66], [-20, 66], [-20, -28]]} z={12} c="var(--m-bus)" w={5} flow={flow ? 1 : 0} o={s === 2 || s >= 5 ? 1 : 0.35} />
      <Trace pts={[[40, -28], [40, 66], [130, 66]]} z={12} c="var(--m-bus)" w={5} flow={flow ? 1 : 0} o={s === 2 || s >= 5 ? 1 : 0.35} />
      <Trace pts={[[80, -74], [130, -74]]} z={12} c="var(--m-time)" w={4} flow={s === 5 && !hang ? 1 : 0} o={s >= 5 ? 1 : 0} dash="6 6" />
      {s === 2 && (
        <>
          <Packet pts={[[-160, -74, 46], [-40, -74, 46]]} k={span(k, 0.05, 0.3)} label="25.3" m="sram" size={16} />
          <Packet pts={[[-160, 66, 46], [-20, 66, 46], [-20, -40, 46]]} k={span(k, 0.35, 0.65)} label="target" m="flash" size={15} />
          <Packet pts={[[40, -40, 46], [40, 66, 46], [170, 66, 46]]} k={span(k, 0.65, 0.95)} label="text" m="periph" size={15} />
          <Tag at={[-95, -74, 14]} dx={-20} dy={-90} text="queue of 1" sub="only the newest counts" anchor="middle" />
        </>
      )}
      {s === 5 && (
        <>
          <Trace pts={[[280, -74, 14], [380, -74, 14]]} c={hang ? "var(--m-off)" : "var(--m-time)"} w={5} casing flow={hang ? 0 : 1} />
          <Box x={376} y={-114} w={84} d={84} h={16 + (hang ? clamp(1 - (k - 0.45) / 0.45, 0, 1) : 1) * 90} m={reset ? "red" : "sram"} label={reset ? "reset" : "IWDG"} size={19} shadow ms={90} />
        </>
      )}
      {(s === 1 || s >= 6) && <Led x={300} y={-140} z={12} on={k < 0.5} c="green" r={9} />}
    </>
  );
}

const app: Lesson = {
  id: "freertos-app",
  title: "Application: a climate controller",
  intro: "From an idea to a working FreeRTOS program: choose the tasks, connect them, set priorities, count memory and make it survive its own bugs.",
  minutes: 8,
  Scene: AppScene,
  steps: [
    {
      title: "One task per rhythm",
      short: "Split",
      p: ["The device measures a temperature, moves a vent, listens to commands and prints messages. These jobs have different rhythms, so each becomes a task.", "A good question to ask: does this have to wait for something the others don't? If not, it can live in an existing task."],
    },
    {
      title: "Draw the arrows first",
      short: "Connect",
      p: ["Write down who sends what to whom. Every arrow becomes a queue. Here the temperature queue holds a single value, because an old temperature is worthless.", "Tasks with no arrow between them know nothing about each other. That makes them easy to test."],
      code: { reg: "temps = xQueueCreate(1, sizeof(int));\nlines = xQueueCreate(6, 40);\nkeys  = xQueueCreate(32, 1);\nlock  = xSemaphoreCreateMutex();" },
    },
    {
      title: "Short deadline, high priority",
      short: "Priorities",
      p: ["Order the tasks by how long they can wait, not by how important they feel. The sensor has to be on time. Printing can wait.", "Tasks that only run for microseconds can safely sit at the top. Long-running ones belong at the bottom."],
    },
    {
      title: "Count the memory",
      short: "Memory",
      p: ["Five tasks with 768 bytes of stack on average, plus queues and control blocks, come to about 6 KB. The FreeRTOS heap here has 10 KB, half of the chip's SRAM.", "Start generously. Then measure with the high-water mark and reduce."],
      code: { reg: "printf(\"%u words never used\\n\",\n  uxTaskGetStackHighWaterMark(NULL));\nprintf(\"%u bytes of heap left\\n\",\n  xPortGetFreeHeapSize());" },
    },
    {
      title: "Survive a stuck task",
      short: "Supervise",
      p: ["Each working task sets a bit in an event group. The Supervisor refreshes the watchdog only when **all** bits are there.", "If one task hangs, its bit is missing, the refresh stops, and the chip restarts. A refresh from a timer would hide exactly this fault."],
      code: { reg: "EventBits_t b = xEventGroupWaitBits(\n    alive, ALIVE_ALL, pdTRUE, pdTRUE,\n    pdMS_TO_TICKS(500));\nif ((b & ALIVE_ALL) == ALIVE_ALL)\n  HAL_IWDG_Refresh(&hiwdg);" },
    },
    {
      title: "Run it and look inside",
      short: "Analyze",
      kind: "try",
      p: ["The whole application is ready in the simulator. Warm up the sensor, type “set 30”, and then type “hang” to see the watchdog at work.", "In the task analyzer, check three things: is there idle time, how full are the stacks, and how long does each task have to wait?"],
      lab: "app-climate",
    },
  ],
  quiz: {
    q: "Which task should get the highest priority?",
    a: ["The one with the most important job", "The one that uses the most processor time", "The one with the shortest deadline"],
    ok: 2,
    why: "Priorities are about time. A task that must react within a millisecond has to run before one that can wait for a second.",
  },
};

export const freertos = [tasks, sched, queues, signals, mutexes, app];
