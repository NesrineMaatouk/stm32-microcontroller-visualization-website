import { Board, Box, Chip, Cyl, Packet, Panel, Screen, Silk, Tag, Trace, clamp, loop, span, type Mat, type V3 } from "../iso/kit";
import type { Lesson, SceneProps, Vars } from "./types";

/* ------------------------------------------------------------------ */
/* 25. Low power                                                       */
/* ------------------------------------------------------------------ */

const PM: { n: string; ua: number; wake: string; amp: string }[] = [
  { n: "Run", ua: 27000, wake: "–", amp: "27 mA" },
  { n: "Sleep", ua: 5500, wake: "1.8 µs", amp: "5.5 mA" },
  { n: "Stop", ua: 14, wake: "5.4 µs", amp: "14 µA" },
  { n: "Standby", ua: 2, wake: "50 µs", amp: "2 µA" },
];
const avg = (v: Vars) => {
  const on = v.on / 1000;
  return (27000 * on + PM[v.mode].ua * (v.every - on)) / v.every;
};
const life = (ua: number) => {
  const h = 1000000 / ua;
  return h < 48 ? `${h.toFixed(1)} hours` : h < 24 * 90 ? `${Math.round(h / 24)} days` : h < 24 * 365 * 10 ? `${(h / 24 / 365).toFixed(1)} years` : "over 10 years";
};

function PowerScene({ s, t, v }: SceneProps) {
  const k = loop(t, 5);
  const awake = s === 6 ? loop(t, 4) < clamp(v.on / 1000 / v.every, 0.04, 0.9) : s === 5 ? k > 0.45 : false;
  const mode = s === 1 ? 0 : s === 2 ? 1 : s === 3 ? 2 : s === 4 ? 3 : s === 5 ? (awake ? 0 : 2) : s === 6 ? (awake ? 0 : v.mode) : 0;
  const on = { core: mode < 1, flash: mode < 2, clk: mode < 2, per: mode < 2, ram: mode < 3, rtc: true };
  const parts: [string, string, number, number, number, number, Mat, boolean][] = [
    ["Core", on.core ? "running" : mode === 3 ? "no power" : "stopped", -210, -140, 130, 110, "core", on.core],
    ["Flash", on.flash ? "ready" : "off", -70, -140, 120, 74, "flash", on.flash],
    ["72 MHz clock", on.clk ? "on" : "off", -70, -56, 120, 74, "bus", on.clk],
    ["SRAM", on.ram ? "keeps data" : "data lost", 60, -140, 130, 110, "sram", on.ram],
    ["Peripherals", on.per ? "on" : mode === 3 ? "no power" : "frozen", 60, -20, 130, 110, "periph", on.per],
    ["Backup + RTC", "always on", -210, -20, 130, 110, "time", on.rtc],
  ];
  const lv = Math.log10(PM[mode].ua) / Math.log10(27000);
  return (
    <>
      <Board x={-230} y={-160} w={440} d={290} h={12} name="power domains" />
      {parts.map(([n, d, x, y, w, dd, m, a]) => (
        <Box key={n} x={x} y={y} z={12} w={w} d={dd} h={a ? 24 : 6} m={a ? m : "off"} label={n} sub={d} size={16} subSize={14} o={a ? 1 : 0.72} ms={420} />
      ))}
      {s === 5 && <Packet pts={[[-330, 35, 30], [-230, 35, 40], [-145, 35, 46]]} k={span(k, 0.18, 0.42)} label="alarm" m="red" size={15} />}
      {/* meter */}
      <Box x={250} y={-120} w={100} d={100} h={12} m="paper" shadow />
      <Box x={262} y={-108} z={12} w={76} d={76} h={6 + lv * 150} m={mode === 0 ? "red" : mode === 1 ? "bus" : "time"} label={PM[mode].amp} size={18} ms={420} />
      <Tag at={[300, -20, 6]} dx={10} dy={70} text={PM[mode].n} sub="current, log scale" size={17} anchor="middle" />
      <Cyl x={-300} y={90} r={24} h={74} m="flash" />
      <Cyl x={-300} y={90} z={74} r={9} h={7} m="metal" />
      <Tag at={[-300, 110, 30]} dx={-14} dy={54} text="battery" anchor="middle" />
    </>
  );
}

const power: Lesson = {
  id: "low-power",
  title: "Sleep, Stop and Standby",
  intro: "A coin cell can run a sensor for years or for a day. The difference is what the chip does while it has nothing to do.",
  minutes: 7,
  vars: { mode: 2, on: 20, every: 10 },
  Scene: PowerScene,
  steps: [
    {
      title: "Run: everything is on",
      short: "Run",
      p: [
        "At 72 MHz with peripherals off, the F103 typically draws 27 mA. With all of them on it is about 36 mA.",
        "A 1,000 mAh battery lasts around 37 hours at that rate, even if your code only waits in a loop.",
      ],
    },
    {
      title: "Sleep: the core pauses",
      short: "Sleep",
      p: [
        "The instruction `WFI` (wait for interrupt) stops the core. Peripherals and clocks keep going, and any interrupt wakes it within 2 µs.",
        "It is a single line and it costs nothing. Put it in your idle loop.",
      ],
      code: { reg: "while (1) {\n  if (got_byte) handle();\n  // sleep until something happens\n  __WFI();\n}", hal: "HAL_PWR_EnterSLEEPMode(\n    PWR_MAINREGULATOR_ON,\n    PWR_SLEEPENTRY_WFI);" },
    },
    {
      title: "Stop: the clocks go quiet",
      short: "Stop",
      p: [
        "In **Stop** mode all fast clocks halt. Current falls to about 14 µA, roughly 2,000 times less than Run. SRAM and registers keep their contents.",
        "A pin interrupt or the real-time clock can wake it. After waking the chip runs from HSI, so you must set up the 72 MHz clock again.",
      ],
      code: { reg: "PWR->CR = (PWR->CR & ~PWR_CR_PDDS)\n        | PWR_CR_LPDS;\nSCB->SCR |= SCB_SCR_SLEEPDEEP_Msk;\n__WFI();\nclock_init();   // back to 72 MHz", hal: "HAL_PWR_EnterSTOPMode(\n    PWR_LOWPOWERREGULATOR_ON,\n    PWR_STOPENTRY_WFI);\nSystemClock_Config();" },
    },
    {
      title: "Standby: almost off",
      short: "Standby",
      p: [
        "**Standby** cuts power to the core, SRAM and peripherals. Only a tiny backup area stays alive. Current is about 2 µA.",
        "Waking up is like a reset: the program starts at the beginning. Keep what you need in the backup registers.",
      ],
    },
    {
      title: "What wakes it up",
      short: "Wake-up",
      p: [
        "The usual pattern is: sleep in Stop, let the RTC alarm wake you, measure, send, go back to Stop.",
        "The deeper the sleep, the slower the start. Sleep needs 1.8 µs, Stop 5.4 µs and Standby 50 µs before your code runs.",
      ],
    },
    {
      title: "How long will the battery last?",
      short: "Battery life",
      kind: "try",
      p: ["This assumes a 1,000 mAh battery and counts only the chip. Real boards also lose current in regulators and LEDs. The power LED on a Blue Pill alone draws more than the chip in Stop."],
      ctl: [
        { k: "mode", label: "Between measurements", type: "seg", options: [[0, "Run"], [1, "Sleep"], [2, "Stop"], [3, "Standby"]] },
        { k: "on", label: "Awake for", type: "range", min: 1, max: 1000, fmt: (n) => `${n} ms` },
        { k: "every", label: "Once every", type: "range", min: 1, max: 60, fmt: (n) => `${n} s` },
      ],
      out: (v) => {
        const a = avg(v);
        return [
          ["Average current", a >= 1000 ? `${(a / 1000).toFixed(1)} mA` : `${a.toFixed(a < 100 ? 1 : 0)} µA`],
          ["Battery life", life(a)],
        ];
      },
    },
  ],
  quiz: {
    q: "Your board wakes from Stop mode and the serial port sends garbage. Why?",
    a: ["SRAM was erased", "The chip is back on the 8 MHz HSI clock", "The baud rate register was cleared"],
    ok: 1,
    why: "After Stop, SYSCLK is HSI at 8 MHz. The USART divider was set for 72 MHz, so everything runs nine times too slowly until you restore the clock.",
  },
};

/* ------------------------------------------------------------------ */
/* 26. Watchdog                                                        */
/* ------------------------------------------------------------------ */

function DogScene({ s, t, v }: SceneProps) {
  const T = 6;
  const hang = s === 2 || s === 3 || (s === 6 && v.loop > v.reload);
  const wwdg = s === 5;
  let level = 1;
  let state = "running";
  let kicked = false;
  let reset = false;
  if (s === 1) {
    state = loop(t, T) > 0.4 ? "stuck" : "running";
  } else if (hang) {
    const per = 6;
    const q = t % per;
    const kicks = s === 6 ? [] : [0.8, 1.6];
    const last = kicks.filter((x) => x <= q).pop() ?? 0;
    level = Math.max(0, 1 - (q - last) / 3);
    kicked = kicks.some((x) => q >= x && q < x + 0.25);
    state = q > 1.7 ? "stuck" : "running";
    if (level <= 0) {
      reset = q - last - 3 < 1;
      state = reset ? "reset!" : "running";
      if (!reset) level = 1;
    }
  } else {
    const per = s === 6 ? clamp((v.loop / v.reload) * 3, 0.4, 3) : wwdg ? 2.1 : 1.4;
    const q = t % per;
    level = 1 - q / 3;
    kicked = q < 0.25 && t > per;
  }
  const work = ["read", "compute", "output", "refresh"];
  const step = state === "running" ? Math.floor(t * 2.4) % 4 : 1;
  const dogOn = s >= 2;
  return (
    <>
      <Board x={-310} y={-130} w={590} d={260} h={12} />
      <Silk x={-280} y={104} z={12} text="main loop" size={16} anchor="start" />
      {work.map((n, i) => {
        const x = -290 + (i === 1 || i === 2 ? 132 : 0);
        const y = -108 + (i >= 2 ? 96 : 0);
        const cur = i === step;
        return <Box key={n} x={x} y={y} z={12} w={118} d={82} h={cur ? 24 : 12} m={state === "stuck" && cur ? "red" : cur ? (n === "refresh" ? "time" : "core") : "off"} label={n} sub={state === "stuck" && cur ? "stuck here" : n === "refresh" && !dogOn ? "none yet" : undefined} size={18} subSize={14.5} hot={cur} ms={200} />;
      })}
      {dogOn && (
        <>
          <Box x={70} y={-90} z={12} w={130} d={130} h={6} m="dark" />
          {wwdg && <Box x={76} y={-84} z={18} w={118} d={118} h={52} m="time" ghost />}
          <Box x={78} y={-82} z={18} w={114} d={114} h={4 + level * 140} m={reset ? "red" : level < 0.3 ? "flash" : "sram"} label={reset ? "0" : `${Math.round(level * (s === 6 ? v.reload : 1000))}`} sub={reset ? "RESET" : "ms left"} size={30} subSize={16} mono ms={90} />
          <Trace pts={[[-172, 40], [-172, 76], [134, 76], [134, 42]]} z={12} c={kicked ? "var(--m-time)" : "var(--trace)"} w={5} flow={kicked ? 2 : 0} />
          {kicked && <Tag at={[134, -90, 160]} dx={0} dy={-30} text="refresh" sub="0xAAAA" mono />}
          <Tag at={[200, 40, 12]} dx={50} dy={40} text={wwdg ? "WWDG" : "IWDG"} sub={wwdg ? "from the APB1 clock" : "own 40 kHz clock"} mono />
          {wwdg && <Tag at={[194, -84, 70]} dx={44} dy={-36} text="refresh allowed" sub="only below this line" />}
        </>
      )}
      {s === 4 && (
        <Panel x={-170} y={272} w={430} h={130}>
          {[["Bad", "timer interrupt refreshes, main is dead", "var(--m-red)"], ["Good", "refresh only if every task reported in", "var(--m-time)"]].map(([a, b, c], i) => (
            <g key={a} transform={`translate(22 ${50 + i * 40})`}>
              <rect x={-4} y={-17} width={8} height={26} fill={c} />
              <text x={16} fontSize={17} className="t-sans" fill="var(--screen-ink)">{a}</text>
              <text x={70} fontSize={16} className="t-sans" fill="var(--screen-dim)">{b}</text>
            </g>
          ))}
        </Panel>
      )}
    </>
  );
}

const dog: Lesson = {
  id: "watchdog",
  title: "Watchdogs: recovering from a crash",
  intro: "Firmware in the field has nobody to press reset. A watchdog timer does it, unless your program proves that it is still alive.",
  minutes: 6,
  vars: { loop: 300, reload: 1000 },
  Scene: DogScene,
  steps: [
    {
      title: "Stuck forever",
      short: "Stuck",
      p: [
        "A sensor stops answering, and your code waits for a flag that never comes. The loop ends there. A thermostat or pump would now stay in its last state.",
        "Power cycling would fix it, but nobody is there.",
      ],
    },
    {
      title: "A countdown you must refresh",
      short: "Countdown",
      p: [
        "The **independent watchdog** (IWDG) counts down. A healthy program refreshes it on every pass through the loop, and the count jumps back up.",
        "If the program hangs, the refresh does not come. At zero the chip resets and starts fresh.",
      ],
      code: { reg: "IWDG->KR  = 0x5555;  // unlock settings\nIWDG->PR  = 3;       // 40 kHz / 32\nIWDG->RLR = 1250;    // about 1 s\nIWDG->KR  = 0xCCCC;  // start\n\n// refresh in the loop\nIWDG->KR  = 0xAAAA;", hal: "hiwdg.Instance = IWDG;\nhiwdg.Init.Prescaler = IWDG_PRESCALER_32;\nhiwdg.Init.Reload = 1250;\nHAL_IWDG_Init(&hiwdg);\n\nHAL_IWDG_Refresh(&hiwdg);" },
    },
    {
      title: "It has its own clock",
      short: "Own clock",
      p: [
        "The IWDG runs from LSI, a separate 40 kHz oscillator. If the main crystal fails, the watchdog still works.",
        "Once started it cannot be stopped, not even in Stop mode. LSI is only accurate to between 30 and 60 kHz, so leave a generous margin.",
      ],
    },
    {
      title: "Refresh in the right place",
      short: "Placement",
      kind: "warn",
      p: [
        "Do not refresh from a timer interrupt. Interrupts often keep running while main() is dead, and the watchdog would never notice.",
        "Refresh once, at the end of the main loop, after everything important has been done.",
      ],
      lab: "app-climate",
    },
    {
      title: "The window watchdog",
      short: "Window",
      p: [
        "A program can also go wrong by running too **fast**, for example by skipping half its work. The **WWDG** resets if you refresh too early or too late.",
        "It runs from the APB1 clock and suits short, precise loops of a few milliseconds.",
      ],
    },
    {
      title: "Choose a timeout",
      short: "Try it",
      kind: "try",
      p: ["Set how long one loop takes in the worst case and how long the watchdog waits. The board should survive your slowest loop, but not much more."],
      ctl: [
        { k: "loop", label: "Slowest loop", type: "range", min: 50, max: 2000, step: 50, fmt: (n) => `${n} ms` },
        { k: "reload", label: "Watchdog timeout", type: "range", min: 100, max: 2000, step: 50, fmt: (n) => `${n} ms` },
      ],
      out: (v) => [
        ["RLR at 40 kHz ÷ 32", `${Math.round(v.reload * 1.25)}`],
        ["Result", v.loop > v.reload ? "Resets during normal work" : v.reload < v.loop * 1.5 ? "Works, but too tight" : "Works"],
      ],
    },
  ],
  quiz: {
    q: "Why is refreshing the watchdog inside a timer interrupt a bad idea?",
    a: ["Interrupts are too slow", "The interrupt keeps running even when main() hangs", "The IWDG cannot be refreshed from an interrupt"],
    ok: 1,
    why: "The watchdog would be kept happy while the actual program is dead, which defeats its purpose.",
  },
};

/* ------------------------------------------------------------------ */
/* 27. RTOS                                                            */
/* ------------------------------------------------------------------ */

const TASKS: [string, Mat, number][] = [
  ["Sensor", "sram", 3],
  ["Display", "periph", 1],
  ["Radio", "flash", 2],
];

function RtosScene({ s, t }: SceneProps) {
  const beat = s === 3 ? 2.4 : 1.1;
  const n = Math.floor(t / beat);
  const f = (t % beat) / beat;
  let run = n % 3;
  let states = ["ready", "ready", "ready"];
  if (s === 1) run = 1;
  if (s === 4) {
    const q = n % 6;
    // sensor blocks most of the time, wakes on 0; radio on 3
    run = q === 0 ? 0 : q === 3 ? 2 : 1;
    states = [q === 0 ? "running" : "blocked", "ready", q === 3 ? "running" : "blocked"];
  }
  if (s === 5) {
    const q = n % 4;
    run = q < 2 ? 0 : 2;
    states = [q < 2 ? "running" : "blocked", "ready", q < 2 ? "blocked" : "running"];
  }
  if (s >= 6) run = n % 3;
  states = states.map((q, i) => (i === run ? "running" : q));
  const switching = s === 3 && f > 0.55;
  const next = (run + 1) % 3;
  const tick = f < 0.16;
  const hist = Array.from({ length: 14 }, (_, i) => n - 13 + i);
  const who = (m: number) => {
    if (m < 0) return -1;
    if (s === 4) return m % 6 === 0 ? 0 : m % 6 === 3 ? 2 : 1;
    if (s === 5) return m % 4 < 2 ? 0 : 2;
    return m % 3;
  };
  const q5 = s === 5 ? (n % 4) + f : 0;
  return (
    <>
      <Board x={-310} y={-150} w={600} d={280} h={12} />
      {s === 1 ? (
        <>
          {["read sensor", "draw display", "check radio"].map((nm, i) => (
            <Box key={nm} x={-290 + i * 190} y={-60} z={12} w={176} d={110} h={i === 1 ? 26 : 12} m={i === 1 ? "red" : "core"} label={nm} sub={i === 1 ? "takes 80 ms" : i === 2 ? "waits" : "1 ms"} size={20} subSize={16} hot={i === 1} />
          ))}
          <Trace pts={[[250, 68], [250, 96], [-260, 96], [-260, 68]]} z={12} c="var(--m-bus)" w={5} flow={1} />
          <Tag at={[190, -60, 26]} dx={40} dy={-46} text="byte missed" sub="radio checked too late" c="var(--bad)" />
        </>
      ) : (
        <>
          {TASKS.map(([nm, m, pr], i) => {
            const act = i === run && !(switching && f > 0.8);
            const blocked = states[i] === "blocked";
            return (
              <g key={nm}>
                <Box x={-296 + i * 128} y={-138} z={12} w={116} d={128} h={act ? 26 : 12} m={blocked ? "off" : m} label={nm} sub={s >= 4 ? `${states[i]}` : act ? "running" : "ready"} size={18} subSize={15} hot={act} ms={260} />
                <Box x={-296 + i * 128} y={4} z={12} w={116} d={44} h={16} m="paper" label={s === 4 || s === 5 ? `priority ${pr}` : "own stack"} size={15} />
                {s === 3 && [0, 1].map((j) => <Box key={j} x={-290 + i * 128 + j * 54} y={10} z={28} w={50} d={32} h={12} m={i === run ? "bus" : m} label="regs" size={13} o={i === run ? (f > 0.6 ? 1 : 0) : i === next ? (f > 0.82 ? 0 : 1) : 1} ms={200} />)}
              </g>
            );
          })}
          <Chip x={130} y={-120} z={12} w={124} d={124} h={18} pins={8} label="Core" sub={switching ? "PendSV" : TASKS[run][0]} size={22} subSize={16} dot={false} m={switching ? "bus" : "chip"} />
          {s === 3 && <Packet pts={[[190, -20, 46], [100, 26, 60], [-238 + run * 128, 26, 40]]} k={span(f, 0.55, 0.68)} label="save r4-r11" m="bus" size={14} />}
          {s === 3 && <Packet pts={[[-238 + next * 128, 26, 40], [100, 26, 60], [190, -20, 46]]} k={span(f, 0.74, 0.92)} label="load r4-r11" m={TASKS[next][1]} size={14} />}
          {(s === 2 || s === 3 || s >= 6) && <Tag at={[254, 4, 14]} dx={36} dy={30} text={tick ? "tick!" : "SysTick"} sub="every 1 ms" c={tick ? "var(--bad)" : "var(--ink)"} />}
          {s === 5 && (
            <>
              <Box x={-296} y={70} z={12} w={372} d={44} h={10} m="dark" />
              {[0, 1, 2].map((j) => {
                const cnt = q5 < 2 ? Math.min(3, Math.floor(q5 * 1.6) + 1) : Math.max(0, 3 - Math.floor((q5 - 2) * 1.6) - 1);
                return <Box key={j} x={-284 + j * 116} y={76} z={22} w={106} d={32} h={14} m="sram" label={`${23 + j}.4 °C`} size={15} mono o={j < cnt ? 1 : 0} ms={220} />;
              })}
              <Tag at={[76, 114, 14]} dx={50} dy={34} text="queue" sub="Sensor writes, Radio reads" />
            </>
          )}
        </>
      )}
      {s >= 2 && s !== 3 && (
        <Panel x={-180} y={246} w={440} h={104}>
          {TASKS.map(([nm], i) => (
            <text key={nm} x={18} y={34 + i * 23} fontSize={15} className="t-sans" fill="var(--screen-dim)">
              {nm}
            </text>
          ))}
          {hist.map((m, i) => {
            const w = who(m);
            return w < 0 ? null : <rect key={i} x={86 + i * 24} y={20 + w * 23} width={22 * (i === 13 ? f : 1)} height={18} fill={`var(--m-${TASKS[w][1]})`} />;
          })}
        </Panel>
      )}
    </>
  );
}

const rtos: Lesson = {
  id: "rtos",
  title: "An RTOS: many tasks on one core",
  intro: "When a single main loop gets crowded, a small operating system such as FreeRTOS can give each job its own loop.",
  minutes: 8,
  Scene: RtosScene,
  steps: [
    {
      title: "One slow job delays them all",
      short: "Super loop",
      p: [
        "Most small programs are one endless loop that does each job in turn. This is easy to understand and often enough.",
        "The trouble starts when one job takes long. Drawing the display for 80 ms means the radio is not checked for 80 ms.",
      ],
    },
    {
      title: "Give each job its own loop",
      short: "Tasks",
      p: [
        "An **RTOS** (real-time operating system) lets you write each job as a **task** with its own endless loop and its own stack.",
        "The core still does one thing at a time. A timer called **SysTick** interrupts every millisecond so that the scheduler can pick another task.",
      ],
      code: { reg: "void sensor_task(void *arg) {\n  while (1) {\n    read_sensor();\n    vTaskDelay(pdMS_TO_TICKS(100));\n  }\n}\n\nxTaskCreate(sensor_task, \"sensor\",\n            128, NULL, 3, NULL);\nvTaskStartScheduler();" },
    },
    {
      title: "How a switch works",
      short: "Switching",
      p: [
        "The interrupt already pushes eight registers. The scheduler, running in the **PendSV** interrupt, saves the other eight (R4–R11) on the task's stack and loads those of the next one.",
        "Then it returns from the interrupt, but into the other task. This takes a few microseconds or less.",
      ],
    },
    {
      title: "Blocked tasks cost nothing",
      short: "Blocking",
      p: [
        "A task that waits for time or data is **blocked** and gets no core time at all. That leaves the rest for others.",
        "Among tasks that are ready, the highest priority runs first. In FreeRTOS a **higher** number is more urgent, the opposite of the NVIC.",
      ],
    },
    {
      title: "Pass data through a queue",
      short: "Queues",
      p: [
        "Two tasks that share a variable can catch each other halfway through a change. A **queue** copies data safely from one to the other.",
        "The reader blocks while the queue is empty and wakes up as soon as something arrives.",
      ],
      code: { reg: "// sensor\nxQueueSend(q, &temp, 0);\n// radio\nxQueueReceive(q, &t, portMAX_DELAY);\n\n// from an interrupt, use the ISR version\nxQueueSendFromISR(q, &temp, &woken);" },
    },
    {
      title: "Do you need one?",
      short: "When to use",
      kind: "warn",
      p: [
        "Each task needs its own stack, often 500 bytes or more, and this chip has 20 KB in total. New kinds of bugs come with it: deadlocks, stack overflows, forgotten locks.",
        "A main loop with interrupts and DMA handles more than people expect. Use an RTOS when several jobs have clearly different timing.",
      ],
      lab: "freertos-blink",
    },
  ],
  quiz: {
    q: "A FreeRTOS task calls `vTaskDelay(100)`. What does the core do during that time?",
    a: ["It counts down in a loop", "It runs other tasks that are ready", "It resets"],
    ok: 1,
    why: "The task is blocked and the scheduler runs something else. That is the difference from a busy-wait delay.",
  },
};

export const firmware = [power, dog, rtos];

/* ------------------------------------------------------------------ */
/* 28. Capstone                                                        */
/* ------------------------------------------------------------------ */

function TripScene({ s, t }: SceneProps) {
  const act = (a: number) => s === a || s >= 8;
  const T = s >= 7 ? 9 : 3;
  const k = loop(t, T);
  const P: Record<string, V3> = {
    sensor: [-330, 40, 40],
    adc: [-190, 40, 50],
    dma: [-60, 40, 50],
    ram: [70, 40, 50],
    core: [70, -90, 60],
    uart: [200, -90, 50],
    pc: [330, -90, 40],
  };
  const tripPath: V3[] = [P.sensor, P.adc, P.dma, P.ram, P.core, P.uart, P.pc];
  const lab = k < 0.17 ? "0.75 V" : k < 0.68 ? "930" : k < 0.84 ? "24.9" : "“24.9”";
  const seg: Record<number, [V3[], string, Mat]> = {
    1: [[P.sensor, P.adc], "0.75 V", "periph"],
    3: [[P.adc, P.dma, P.ram], "930", "periph"],
    4: [[P.ram, P.core], "930", "sram"],
    5: [[P.core, P.uart], "“24.9”", "bus"],
    6: [[P.uart, P.pc], "0x32", "bus"],
  };
  const chars = Math.floor(s === 6 ? k * 8 : 8);
  return (
    <>
      <Board x={-270} y={-170} w={540} d={300} h={12} name="STM32F103" />
      <Board x={-400} y={-10} w={96} d={100} h={12} m="paper" holes={false} />
      <Cyl x={-352} y={40} z={12} r={22} h={24} m="dark" />
      <Tag at={[-352, 40, 36]} dx={-10} dy={-56} text="25 °C" sub="TMP36 sensor" anchor="middle" size={17} />
      <Trace pts={[[-310, 40, 14], [-250, 40, 14]]} c="var(--m-periph)" w={5} casing flow={act(1) ? 1 : 0} />
      <Box x={-250} y={-4} z={12} w={108} d={88} h={act(1) || act(2) ? 26 : 14} m="periph" label="ADC1" sub={s >= 2 ? "930" : "PA0"} size={19} subSize={17} hot={s === 1 || s === 2} />
      <Trace pts={[[-142, 40], [-114, 40]]} z={12} c="var(--m-bus)" w={5} flow={act(3) ? 1 : 0} />
      <Box x={-114} y={-4} z={12} w={104} d={88} h={act(3) ? 26 : 14} m="bus" label="DMA1" sub="channel 1" size={19} subSize={14.5} hot={s === 3} />
      <Trace pts={[[-10, 40], [18, 40]]} z={12} c="var(--m-bus)" w={5} flow={act(3) ? 1 : 0} />
      <Box x={18} y={-4} z={12} w={108} d={88} h={act(3) || act(4) ? 26 : 14} m="sram" label="SRAM" sub={s >= 3 ? "buf[8]" : "empty"} size={19} subSize={15} hot={s === 3 || s === 4} />
      <Trace pts={[[70, -4], [70, -40]]} z={12} c="var(--m-bus)" w={5} flow={act(4) ? 1 : 0} />
      <Chip x={14} y={-154} z={12} w={112} d={108} h={18} pins={7} label="Core" sub={s === 4 ? "converting" : s >= 5 ? "asleep" : "asleep"} size={20} subSize={15} dot={false} hot={s === 4} />
      <Trace pts={[[140, -96], [160, -96]]} z={12} c="var(--m-bus)" w={5} flow={act(5) ? 1 : 0} />
      <Box x={160} y={-146} z={12} w={98} d={100} h={act(5) || act(6) ? 26 : 14} m="flash" label="USART1" sub="PA9" size={18} subSize={15} hot={s === 5 || s === 6} />
      <Trace pts={[[270, -96, 14], [398, -96, 14], [398, -116, 14]]} c="var(--m-bus)" w={5} casing flow={act(6) ? 1.4 : 0} />
      <Box x={-240} y={-140} z={12} w={120} d={90} h={s === 1 || s >= 8 ? 26 : 14} m="time" label="TIM3" sub="100 Hz" size={19} subSize={15} hot={s === 1} />
      <Trace pts={[[-190, -50], [-190, -4]]} z={12} c="var(--m-time)" w={4} flow={act(1) ? 1 : 0} />
      <Screen x={322} y={-150} w={150} h={96}>
        <text x={18} y={42} fontSize={18} className="t-mono" fill="var(--m-time)">{s >= 7 ? (k > 0.95 || t > T ? "24.9 C" : "") : s === 6 ? "24.9 C".slice(0, chars) : ""}</text>
        <text x={18} y={68} fontSize={14} className="t-mono" fill="var(--screen-dim)">{s >= 6 ? "115200 8N1" : ""}</text>
      </Screen>
      {seg[s] && <Packet pts={seg[s][0]} k={clamp(k * 1.3, 0, 1)} label={seg[s][1]} m={seg[s][2]} size={17} />}
      {s >= 7 && <Packet pts={tripPath} k={clamp(k * 1.05, 0, 1)} label={lab} m={k < 0.6 ? "periph" : "bus"} size={18} />}
      {s === 2 && <Tag at={[-196, -4, 38]} dx={0} dy={-60} text="0.75 ÷ 3.3 × 4096" sub="= 930" mono />}
      {s === 4 && <Tag at={[126, -154, 30]} dx={26} dy={-46} text="(749 mV − 500) ÷ 10" sub="= 24.9 °C" mono />}
    </>
  );
}

const trip: Lesson = {
  id: "life-of-a-reading",
  title: "The life of one temperature reading",
  intro: "Everything from this course in one trip: follow a single measurement from a warm sensor to a line of text on your PC.",
  minutes: 8,
  Scene: TripScene,
  steps: [
    {
      title: "A timer says “now”",
      short: "Trigger",
      p: [
        "The sensor, a TMP36, turns temperature into voltage: 0.75 V at 25 °C. It is connected to PA0.",
        "TIM3 produces an update event 100 times per second and starts the ADC directly, with no code in between. The spacing is exact to the clock cycle.",
      ],
      code: { reg: "TIM3->PSC = 7200 - 1;     // 10 kHz\nTIM3->ARR = 100 - 1;      // 100 Hz\n// TRGO = update\nTIM3->CR2 = TIM_CR2_MMS_1;" },
    },
    {
      title: "Volts become a number",
      short: "Convert",
      p: [
        "The ADC samples the voltage for 239.5 cycles, because the sensor is slow to fill the capacitor. Then it makes twelve comparisons.",
        "0.75 V out of 3.3 V gives 930. The ADC raises a DMA request.",
      ],
      code: { reg: "ADC1->SMPR2 |= 7 << 0;   // 239.5 cycles\nADC1->CR2   |= ADC_CR2_DMA\n             | ADC_CR2_EXTTRIG\n             | (4 << 17); // TIM3 TRGO" },
    },
    {
      title: "DMA carries it to memory",
      short: "DMA",
      p: [
        "DMA channel 1 copies the value into an array in SRAM. The core is still asleep.",
        "After eight readings the buffer is full, and only then does the DMA raise an interrupt.",
      ],
    },
    {
      title: "The core wakes up briefly",
      short: "Compute",
      p: [
        "The interrupt ends `WFI`. The main loop averages eight values and converts them: 930 is 749 mV, and the TMP36 has 500 mV at 0 °C and 10 mV per degree.",
        "This takes a few microseconds out of every 80 milliseconds.",
      ],
      code: { reg: "uint32_t sum = 0;\nfor (int i = 0; i < 8; i++) sum += buf[i];\nint mv = sum * 3300 / 8 / 4096;\nint tenths = mv - 500;   // 249 = 24.9 C" },
    },
    {
      title: "Number to text",
      short: "Format",
      p: [
        "A terminal expects characters, so the number becomes the text “24.9 C”. A second DMA channel feeds it to USART1 byte by byte.",
        "The core starts that transfer and goes straight back to sleep.",
      ],
      code: { reg: "int n = snprintf(txt, sizeof txt, \"%d.%d C\\r\\n\",\n                 tenths / 10, tenths % 10);\nDMA1_Channel4->CNDTR = n;\nDMA1_Channel4->CCR  |= DMA_CCR_EN;", hal: "int n = snprintf(txt, sizeof txt, \"%d.%d C\\r\\n\",\n                 tenths / 10, tenths % 10);\nHAL_UART_Transmit_DMA(&huart1,\n                      (uint8_t *)txt, n);" },
    },
    {
      title: "Out on the wire",
      short: "Send",
      p: [
        "Each character leaves PA9 as ten bits. Eight characters at 115,200 baud take 0.7 ms.",
        "On the PC a serial terminal shows the line. The next measurement is already in progress.",
      ],
    },
    {
      title: "The whole trip",
      short: "All together",
      p: [
        "A timer, the ADC, DMA, one interrupt and a USART, joined together. The core works for well under 1% of the time.",
        "This is the pattern of good STM32 firmware: let the hardware do the steady work, and let your code make the decisions.",
        "From here, build it. Every register used here is in the reference manual **RM0008**.",
      ],
    },
  ],
  quiz: {
    q: "In this design, how often does the core have to wake up for new measurements?",
    a: ["100 times per second", "12.5 times per second", "Never"],
    ok: 1,
    why: "The ADC runs 100 times per second, but DMA collects eight readings before it raises an interrupt: 100 ÷ 8 = 12.5.",
  },
};

export const capstone = [trip];
