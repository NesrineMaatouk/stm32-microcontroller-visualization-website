import { Board, Box, Chip, Packet, Panel, Silk, Tag, Trace, clamp, loop, span, type Mat, type V2, type V3 } from "../iso/kit";
import type { Lesson, SceneProps } from "./types";

/* ------------------------------------------------------------------ */
/* 12. Polling vs interrupts                                           */
/* ------------------------------------------------------------------ */

function PollScene({ s, t }: SceneProps) {
  const polling = s <= 2;
  const T = 6;
  const k = loop(t, T);
  const arrive = 0.42;
  const inIsr = !polling && s >= 3 && k > 0.5 && k < (s === 5 ? 0.56 : 0.76);
  const flag = k > arrive && (polling ? k < 0.62 : k < 0.52);
  const beat = Math.floor(t * 2.2);
  const work = ["sensor", "filter", "display", "log"];
  const tiles = Array.from({ length: 7 }, (_, i) => {
    const n = beat - 3 + i;
    return { n, name: polling ? (n % 2 ? "ready?" : "ready?") : work[((n % 4) + 4) % 4] };
  });
  const bell: V2[] = [[110, -96], [40, -96]];
  return (
    <>
      {s === 2 && (
        <Panel x={-200} y={-196} w={400} h={120}>
          <text x={24} y={44} fontSize={17} className="t-sans" fill="var(--screen-ink)">One byte at 115,200 baud</text>
          <rect x={24} y={62} width={348} height={16} fill="var(--screen-line)" />
          <rect x={24} y={62} width={348 * clamp(k * 1.05, 0, 1)} height={16} fill="var(--m-off)" />
          <text x={24} y={102} fontSize={16} className="t-mono" fill="var(--m-bus)">{Math.round(6250 * clamp(k * 1.05, 0, 1)).toLocaleString("en-US")} cycles spent asking</text>
        </Panel>
      )}
      {s === 6 && (
        <Panel x={-220} y={-196} w={440} h={120}>
          {[[24, 120, "main", "var(--m-core)"], [144, 40, "12", "var(--m-bus)"], [184, 92, "handler", "var(--m-time)"], [276, 40, "12", "var(--m-bus)"], [316, 100, "main", "var(--m-core)"]].map(([x, w, l, c], i) => (
            <g key={i}>
              <rect x={x as number} y={40} width={(w as number) - 2} height={32} fill={c as string} />
              <text x={(x as number) + (w as number) / 2} y={62} fontSize={15} textAnchor="middle" className="t-sans" fill="#14232f">{l as string}</text>
            </g>
          ))}
          <text x={164} y={98} fontSize={14} textAnchor="middle" className="t-sans" fill="var(--screen-dim)">enter</text>
          <text x={296} y={98} fontSize={14} textAnchor="middle" className="t-sans" fill="var(--screen-dim)">leave</text>
        </Panel>
      )}
      <Board x={-290} y={-150} w={560} d={290} h={12} />
      <Box x={-272} y={40} z={12} w={524} d={76} h={5} m="dark" />
      <Silk x={-262} y={128} z={12} text={polling ? "what the core executes" : "main program"} size={14} anchor="start" />
      {tiles.map((q, i) => {
        const x = -262 + i * 74 - (inIsr ? 0 : 0);
        const cur = i === 3;
        return (
          <Box key={q.n} x={x} y={48} z={17} w={68} d={60} h={cur && !inIsr ? 20 : 11} m={polling ? "off" : "core"} label={q.name} size={15} hot={cur && !inIsr} ms={260} o={i === 0 || i === 6 ? 0.4 : 1} from={[x + 74, 48, 17]} />
        );
      })}
      <Chip x={-120} y={-126} z={12} w={104} d={104} h={18} pins={7} label="Core" sub={inIsr ? "in handler" : polling ? "asking" : "working"} size={20} subSize={14} hot={inIsr} dot={false} />
      <Trace pts={[[-40, -8], [-40, 38]]} z={12} c="var(--m-bus)" w={4} flow={1} />
      <Box x={150} y={-130} z={12} w={96} d={84} h={24} m="periph" label="USART" sub={flag ? "byte ready" : k > arrive ? "taken" : "waiting"} size={17} subSize={14} hot={flag} />
      {polling ? (
        <Trace pts={[[-16, -86], [150, -86]]} z={12} c="var(--trace)" w={4} flow={beat % 2 ? 2 : -2} />
      ) : (
        <>
          <Trace pts={[[150, -86], [102, -86]]} z={12} c={flag ? "var(--m-red)" : "var(--trace)"} w={5} flow={flag ? 2 : 0} />
          <Box x={40} y={-112} z={12} w={62} d={52} h={14} m={flag || inIsr ? "bus" : "off"} label="NVIC" size={15} hot={flag} />
          <Trace pts={[[40, -86], [-2, -86]]} z={12} c={flag ? "var(--m-red)" : "var(--trace)"} w={5} flow={flag ? 2 : 0} />
          <Packet pts={bell} z={34} k={span(k, 0.42, 0.52)} label="IRQ" m="red" size={14} />
          <Box x={-240} y={-116} z={12} w={86} d={84} h={inIsr ? 26 : 10} m={inIsr ? "time" : "off"} label="Handler" sub={s === 5 ? "set a flag" : "read byte"} size={16} subSize={13.5} hot={inIsr} />
        </>
      )}
      {!polling && <Box x={-262 + 3 * 74 - 4} y={44} z={17} w={5} d={68} h={inIsr ? 46 : 0.1} m="bus" r={1} o={inIsr ? 1 : 0} ms={200} />}
      {inIsr && <Tag at={[-262 + 3 * 74, 112, 60]} dx={-18} dy={-50} text="resume here" anchor="end" />}
    </>
  );
}

const poll: Lesson = {
  id: "polling-vs-interrupts",
  title: "Polling versus interrupts",
  intro: "Your program can keep asking a peripheral whether it is ready, or the peripheral can tap it on the shoulder.",
  minutes: 6,
  Scene: PollScene,
  steps: [
    {
      title: "Polling: keep asking",
      short: "Polling",
      p: [
        "The simplest way to wait for a byte is to read the status flag in a loop until it is set.",
        "It works, and for a quick test it is fine. But look at what the core executes: the same question, again and again.",
      ],
      code: { reg: "while (!(USART1->SR & USART_SR_RXNE)) { }\nuint8_t c = USART1->DR;", hal: "HAL_UART_Receive(&huart1, &c, 1,\n                 HAL_MAX_DELAY);" },
    },
    {
      title: "What the waiting costs",
      short: "The cost",
      kind: "warn",
      p: [
        "One byte at 115,200 baud takes 87 µs to arrive. At 72 MHz that is **6,250 clock cycles** spent on one question.",
        "And while it asks about the USART, it is not checking the button, the sensor or anything else.",
      ],
    },
    {
      title: "Interrupts: let it call you",
      short: "Interrupt",
      p: [
        "With interrupts, the core works on the main program. When the byte arrives, the USART raises its **interrupt request** line.",
        "The **NVIC** (nested vectored interrupt controller) passes it on, and the core stops between two instructions.",
      ],
      code: { reg: "USART1->CR1 |= USART_CR1_RXNEIE;\nNVIC_EnableIRQ(USART1_IRQn);", hal: "HAL_UART_Receive_IT(&huart1, &c, 1);" },
    },
    {
      title: "Handle it, then carry on",
      short: "Handler",
      p: [
        "The core runs a function called the **handler** or ISR, then returns to the exact instruction where it stopped.",
        "The main program cannot tell that anything happened, except that a few microseconds went missing.",
      ],
      code: { reg: "void USART1_IRQHandler(void) {\n  if (USART1->SR & USART_SR_RXNE)\n    // clears RXNE\n    buf[head++] = USART1->DR;\n}", hal: "void HAL_UART_RxCpltCallback(\n    UART_HandleTypeDef *h) {\n  buf[head++] = c;\n  HAL_UART_Receive_IT(h, &c, 1);\n}" },
      lab: "serial-commands",
    },
    {
      title: "Keep handlers short",
      short: "Short",
      p: [
        "While a handler runs, others of the same or lower priority have to wait. So do the urgent part only: save the byte, set a flag, leave.",
        "Mark shared variables `volatile`. Without it the compiler may keep a copy in a register and never notice the change.",
      ],
      code: { reg: "volatile uint8_t got_byte = 0;\n\nvoid USART1_IRQHandler(void) {\n  last = USART1->DR;\n  got_byte = 1;\n}\n// main: if (got_byte) { got_byte = 0; ... }" },
    },
    {
      title: "Fast, but not free",
      short: "Latency",
      p: [
        "Entering a handler takes 12 cycles and leaving takes about the same. At 72 MHz that is roughly 0.17 µs each way, slightly more with flash wait states.",
        "An interrupt per byte is cheap at 115,200 baud. At megabits per second it adds up, and DMA is the better tool.",
      ],
    },
  ],
  quiz: {
    q: "A flag set in an interrupt handler is tested in main(), but main() never sees it change. What is missing?",
    a: ["The variable is not `volatile`", "The handler is too short", "The PLL is off"],
    ok: 0,
    why: "Without volatile, the compiler may read the variable once and reuse that copy. volatile forces a fresh read every time.",
  },
};

/* ------------------------------------------------------------------ */
/* 13. Inside exception entry                                          */
/* ------------------------------------------------------------------ */

const FRAME = ["xPSR", "PC", "LR", "R12", "R3", "R2", "R1", "R0"];

function StackScene({ s, t }: SceneProps) {
  const k = loop(t, 6);
  const pushed = s === 1 ? 0 : s === 2 ? clamp(Math.floor(k * 13), 0, 8) : s === 5 ? 8 - clamp(Math.floor(k * 13), 0, 8) : 8;
  const inH = s === 4 || (s === 3 && k > 0.65) || s >= 6 || (s === 2 && k > 0.9);
  const run = s === 1 || (s === 5 && k > 0.65) ? "main()" : s === 6 ? (k < 0.42 ? "EXTI0" : k < 0.55 ? "6 cycles" : "TIM2") : inH ? "EXTI0" : "saving";
  const sp = 0x20004ff0 - pushed * 4;
  const X0 = 120;
  return (
    <>
      {/* vector table */}
      {(s === 3 || s >= 6) && (
        <Panel x={-330} y={-200} w={330} h={132} title="Vector table">
          {[["0x40", "WWDG"], ["0x58", "EXTI0"], ["0xB0", "TIM2"]].map(([a, n], i) => (
            <g key={a} transform={`translate(18 ${54 + i * 24})`} fontSize={16}>
              {((s === 3 && i === 1) || (s >= 6 && i === (k < 0.5 ? 1 : 2))) && <rect x={-6} y={-16} width={300} height={22} fill="var(--jumper)" />}
              <text className="t-mono" fill={(s === 3 && i === 1) || (s >= 6 && i === (k < 0.5 ? 1 : 2)) ? "var(--jumper-ink)" : "var(--screen-dim)"}>{a}</text>
              <text x={66} className="t-mono" fill={(s === 3 && i === 1) || (s >= 6 && i === (k < 0.5 ? 1 : 2)) ? "var(--jumper-ink)" : "var(--screen-ink)"}>{n}_IRQHandler</text>
            </g>
          ))}
        </Panel>
      )}
      <Board x={-330} y={-150} w={300} d={300} h={12} name="Core registers" />
      {FRAME.map((r, i) => {
        const gone = i < pushed;
        return <Box key={r} x={-310 + (i % 2) * 132} y={-126 + Math.floor(i / 2) * 58} z={12} w={122} d={50} h={gone ? 8 : 16} m={r === "PC" ? "bus" : r === "LR" ? "bus" : "core"} label={r} sub={r === "LR" && s >= 3 && s !== 5 ? "0xFFFFFFF9" : r === "PC" ? (inH ? "handler" : "main + 0x2C") : undefined} size={17} subSize={14} mono hot={(s === 3 && r === "LR") || (s === 2 && i === pushed)} o={s === 2 && gone ? 0.6 : 1} />;
      })}
      <Box x={-306} y={106} z={12} w={250} d={24} h={6} m="dark" label={`now running: ${run}`} size={15} />
      {/* stack tower */}
      <Box x={X0} y={-60} w={190} d={130} h={14} m="paper" shadow side="Stack in SRAM" sideSize={16} />
      <Box x={X0 + 10} y={-50} z={14} w={170} d={110} h={22} m="sram" side="main's own data" sideSize={14} right="old" />
      {FRAME.map((r, i) => (
        <Box
          key={r}
          x={X0 + 10}
          y={-50}
          z={36 + i * 25}
          w={170}
          d={110}
          h={23}
          m={r === "PC" ? "bus" : r === "LR" ? "bus" : "core"}
          side={r}
          sideSize={16}
          sideMono
          right={`+${(7 - i) * 4}`}
          rightMono
          rightSize={14}
          o={i < pushed ? 1 : 0}
          from={[-120, -20, 100]}
          fromO={0}
          ms={420}
        />
      ))}
      <Tag at={[X0 + 180, -50, 36 + pushed * 25]} dx={34} dy={-22} text="SP" sub={`0x${sp.toString(16).toUpperCase()}`} mono />
      {s === 3 && <Packet pts={[[-170, -190, 70], [-120, -100, 40]]} k={span(k, 0.2, 0.62)} label="0x080002E1" m="flash" size={15} />}
    </>
  );
}

const stack: Lesson = {
  id: "inside-an-interrupt",
  title: "What the hardware saves for you",
  intro: "How can a function interrupt another one anywhere and leave no trace? The core quietly pushes eight registers and pops them again.",
  minutes: 7,
  Scene: StackScene,
  steps: [
    {
      title: "Before the interrupt",
      short: "Before",
      p: [
        "`main()` is in the middle of a calculation. Its half-finished values sit in the core registers.",
        "The handler will need registers too. If it simply used them, main's values would be destroyed.",
      ],
    },
    {
      title: "Eight registers are pushed",
      short: "Push",
      p: [
        "When the interrupt is accepted, the hardware writes R0–R3, R12, LR, PC and xPSR to the stack. That is 32 bytes and takes 12 cycles including the next step. In the drawing, each new block sits at a lower address.",
        "These are exactly the registers that a C function is allowed to overwrite. That is why a handler can be plain C with no special keyword.",
      ],
    },
    {
      title: "Look up the handler",
      short: "Vector",
      p: [
        "At the same time the core reads the handler's address from the **vector table**. EXTI0 is entry 22, so its address is stored at `0x58` (22 × 4).",
        "LR gets a special value, `0xFFFFFFF9`. It is not a real address. It means “this is an interrupt, return to thread mode”.",
      ],
    },
    {
      title: "The handler runs",
      short: "Run",
      p: [
        "Now the handler has the registers to itself. If it needs R4–R11, the compiler saves those with a normal push.",
        "Each nested interrupt adds another 32-byte frame. Leave room on the stack for the worst case.",
      ],
    },
    {
      title: "Return and restore",
      short: "Return",
      p: [
        "The function ends with an ordinary return, which loads the special value from LR into PC. The core recognises it and pops the eight registers.",
        "`main()` continues at the next instruction with every value as it left it.",
      ],
    },
    {
      title: "Back to back: tail-chaining",
      short: "Tail-chain",
      p: [
        "If another interrupt is waiting when a handler ends, popping eight registers only to push them again would be a waste.",
        "The core skips both and goes straight to the next handler. The gap is **6 cycles** instead of about 24.",
      ],
    },
  ],
  quiz: {
    q: "Why can an interrupt handler on Cortex-M be an ordinary C function?",
    a: ["Interrupts never use registers", "The hardware saves the registers C functions may overwrite", "The compiler disables the main program"],
    ok: 1,
    why: "The eight stacked registers match the “caller-saved” set in Arm's calling convention, so normal compiler output just works.",
  },
};

/* ------------------------------------------------------------------ */
/* 14. NVIC priorities                                                 */
/* ------------------------------------------------------------------ */

export interface Seg {
  who: "main" | "A" | "B";
  a: number;
  b: number;
}
/** A arrives at 2 and needs 5; B arrives at 4 and needs 3. */
export function schedule(pa: number, pb: number): Seg[] {
  const left = { A: 5, B: 3 };
  const at = { A: 2, B: 4 };
  const pri = { A: pa, B: pb };
  let active: ("A" | "B")[] = [];
  const out: Seg[] = [];
  for (let t = 0; t < 14; t++) {
    (["A", "B"] as const)
      .filter((q) => at[q] <= t && left[q] > 0 && !active.includes(q))
      .sort((x, y) => pri[x] - pri[y] || (x === "A" ? -1 : 1))
      .forEach((q) => {
        const cur = active[active.length - 1];
        if (!cur || pri[q] < pri[cur]) active.push(q);
      });
    const cur = active[active.length - 1];
    const who = cur ?? "main";
    if (cur) {
      left[cur]--;
      if (left[cur] === 0) active = active.filter((q) => q !== cur);
    }
    const last = out[out.length - 1];
    if (last && last.who === who) last.b = t + 1;
    else out.push({ who, a: t, b: t + 1 });
  }
  return out;
}

function NvicScene({ s, t, v }: SceneProps) {
  const [pa, pb] = s === 7 ? [v.pa, v.pb] : s === 4 ? [2, 2] : s === 3 ? [5, 1] : [5, 1];
  const segs = schedule(pa, pb);
  const masked = s === 6;
  const chart = s === 3 || s === 4 || s === 6 || s >= 7;
  const now = (t % 5.6) * 2.5;
  const X = (u: number) => 74 + u * 24;
  const lanes: Record<string, [number, string]> = { B: [44, "var(--m-periph)"], A: [86, "var(--m-sram)"], main: [128, "var(--m-core)"] };
  const vis: Seg[] = masked
    ? [
        { who: "main", a: 0, b: 8 },
        { who: "B", a: 8, b: 11 },
        { who: "main", a: 11, b: 14 },
      ]
    : segs;
  const irqs: [string, string, number, Mat][] = [
    ["USART1", "IRQ 37", pb, "periph"],
    ["TIM2", "IRQ 28", pa, "sram"],
    ["SysTick", "system", 15, "off"],
  ];
  const y0 = chart ? -150 : -90; // leave room for the chart in front
  return (
    <>
      {s === 1 ? (
        <>
          <Box x={-260} y={-110} w={240} d={210} h={12} m="paper" shadow />
          {[["Initial SP", "0x00"], ["Reset", "0x04"], ["HardFault", "0x0C"], ["SysTick", "0x3C"], ["EXTI0", "0x58"], ["TIM2", "0xB0"], ["USART1", "0xD4"]].map(([n, a], i) => (
            <Box key={n} x={-250} y={-100 + i * 28} z={12} w={220} d={25} h={i === Math.floor(t / 1.1) % 7 ? 18 : 9} m={i < 3 ? "off" : i === 3 ? "bus" : "flash"} label={`${a}   ${n}`} size={15} mono hot={i === Math.floor(t / 1.1) % 7} />
          ))}
          <Chip x={90} y={-60} w={130} d={130} h={18} pins={8} label="NVIC" sub="43 inputs" size={22} subSize={15} dot={false} />
          <Trace pts={[[76, 0], [-16, 0]]} z={6} c="var(--m-bus)" w={5} flow={1} casing />
          <Packet pts={[[300, 0, 14], [236, 0, 14]]} k={loop(t, 1.1)} label={["reset", "reset", "fault", "tick", "PA0", "timer", "byte"][Math.floor(t / 1.1) % 7]} m="red" size={14} />
        </>
      ) : (
        <>
          <Board x={-260} y={y0 - 20} w={480} d={170} h={12} name="NVIC priorities" />
          {irqs.map(([n, q, p, m], i) => {
            const h = s === 5 ? 16 + (3 - (p >> 2)) * 24 : 14 + (15 - p) * 4;
            return <Box key={n} x={-236 + i * 150} y={y0} z={12} w={132} d={110} h={h} m={m} label={n} sub={s === 5 ? `group ${p >> 2}, sub ${p & 3}` : `priority ${p}`} size={19} subSize={15.5} side={q} sideSize={14} hot={s === 2 && i === 0} />;
          })}
          {s === 2 && <Tag at={[-170, y0, 84]} dx={0} dy={-36} text="most urgent" sub="lowest number" />}
          {masked && <Box x={-250} y={y0 - 6} z={98} w={460} d={124} h={2} m="red" o={now < 8 ? 0.32 : 0} r={2} />}
          {masked && <Tag at={[210, y0 + 40, 100]} dx={44} dy={-34} text={now < 8 ? "PRIMASK = 1" : "PRIMASK = 0"} sub={now < 8 ? "everything waits" : "open again"} mono />}
        </>
      )}
      {chart && (
        <Panel x={-150} y={190} w={440} h={176}>
          {Object.entries(lanes).map(([n, [y]]) => (
            <g key={n}>
              <text x={20} y={y + 17} fontSize={15} className="t-sans" fill="var(--screen-dim)">
                {n === "A" ? "TIM2" : n === "B" ? "USART" : "main"}
              </text>
              <path d={`M${X(0)} ${y + 26}H${X(14)}`} stroke="var(--screen-line)" />
            </g>
          ))}
          {vis.map((g, i) => (
            <rect key={i} x={X(g.a)} y={lanes[g.who][0]} width={Math.max(0, Math.min(g.b, now) - g.a) * 24} height={24} fill={lanes[g.who][1]} />
          ))}
          {(masked ? [["B", 4]] : [["A", 2], ["B", 4]]).map(([n, at]) => (
            <g key={n} opacity={now >= (at as number) ? 1 : 0.25}>
              <path d={`M${X(at as number)} ${lanes[n as string][0] - 8}l-6 -9h12Z`} fill="var(--m-bus)" />
            </g>
          ))}
          <path d={`M${X(Math.min(14, now))} 26V158`} stroke="var(--screen-ink)" strokeWidth={1.5} />
        </Panel>
      )}
    </>
  );
}

const nvic: Lesson = {
  id: "nvic-priorities",
  title: "Priorities and nesting",
  intro: "When two interrupts arrive together, the NVIC decides who goes first and who may interrupt whom.",
  minutes: 7,
  vars: { pa: 5, pb: 1 },
  Scene: NvicScene,
  steps: [
    {
      title: "Every interrupt has a slot",
      short: "Vector table",
      p: [
        "The **vector table** is a list of function addresses at the start of flash. The first 16 entries belong to the core, the rest to the chip's peripherals. The F103C8 has 43 of those.",
        "Name your function exactly as in the startup file, for example `TIM2_IRQHandler`. A typo compiles without complaint and the interrupt ends in an endless default loop.",
      ],
    },
    {
      title: "Lower number, more urgent",
      short: "Priority",
      p: [
        "Each interrupt gets a priority from 0 to 15. **0 is the most urgent.** It reads backwards until you get used to it.",
        "The columns show urgency as height. After reset everything is at 0, so nothing can interrupt anything else.",
      ],
      code: { reg: "NVIC_SetPriority(USART1_IRQn, 1);\nNVIC_SetPriority(TIM2_IRQn, 5);\nNVIC_EnableIRQ(USART1_IRQn);", hal: "HAL_NVIC_SetPriority(USART1_IRQn, 1, 0);\nHAL_NVIC_SetPriority(TIM2_IRQn, 5, 0);\nHAL_NVIC_EnableIRQ(USART1_IRQn);" },
    },
    {
      title: "Urgent interrupts nest",
      short: "Preemption",
      p: [
        "TIM2's handler is running when the USART calls. The USART is more urgent, so TIM2 is paused, the USART is handled, and TIM2 continues.",
        "This is **preemption**. The triangles mark when each request arrives.",
      ],
    },
    {
      title: "Equal priority waits its turn",
      short: "Equal",
      p: [
        "With the same priority, the running handler finishes first. The other request stays **pending** and is served right after.",
        "Nothing is lost, unless the same interrupt fires twice while it waits. The NVIC remembers only one.",
      ],
    },
    {
      title: "Groups and sub-priorities",
      short: "Groups",
      p: [
        "The four priority bits can be split. The upper part is the **group** and decides who may interrupt whom. The lower part only orders requests that are waiting together.",
        "Shown here is a 2 + 2 split. HAL and FreeRTOS expect all four bits as group priority, which is the easiest choice.",
      ],
      code: { reg: "// all 4 bits: group\nNVIC_SetPriorityGrouping(3);", hal: "HAL_NVIC_SetPriorityGrouping(\n    NVIC_PRIORITYGROUP_4);" },
    },
    {
      title: "Hold everything for a moment",
      short: "Masking",
      p: [
        "Sometimes a few lines must not be interrupted, such as a read-modify-write on shared data. `__disable_irq()` sets **PRIMASK** and all interrupts wait.",
        "Requests stay pending and run as soon as you enable again. Keep the gap to a few microseconds.",
      ],
      code: { reg: "uint32_t old = __get_PRIMASK();\n__disable_irq();\nshared += 5;\n// restore, not just enable\n__set_PRIMASK(old);" },
    },
    {
      title: "Set the priorities",
      short: "Try both",
      kind: "try",
      p: ["TIM2 needs 5 units of time and arrives first. USART1 needs 3 and arrives while TIM2 is running. Find the settings that let USART1 cut in."],
      ctl: [
        { k: "pa", label: "TIM2 priority", type: "range", min: 0, max: 15 },
        { k: "pb", label: "USART1 priority", type: "range", min: 0, max: 15 },
      ],
      out: (v) => {
        const g = schedule(v.pa, v.pb);
        const end = Math.max(...g.filter((x) => x.who === "B").map((x) => x.b));
        return [
          ["USART1 interrupts TIM2?", v.pb < v.pa ? "Yes" : "No, it waits"],
          ["USART1 done after", `${end - 4} units`],
        ];
      },
    },
  ],
  quiz: {
    q: "TIM2 has priority 3 and USART1 has priority 6. TIM2 fires while USART1's handler is running. What happens?",
    a: ["TIM2 interrupts the USART1 handler", "TIM2 waits until USART1 is done", "TIM2's request is lost"],
    ok: 0,
    why: "3 is a lower number, so TIM2 is more urgent and preempts the running handler.",
  },
};

/* ------------------------------------------------------------------ */
/* 15. EXTI                                                            */
/* ------------------------------------------------------------------ */

function ExtiScene({ s, t, v }: SceneProps) {
  const T = 5;
  const k = loop(t, T);
  const high = k > 0.12 && k < 0.56;
  const rising = s === 6 ? !!(v.edge & 1) : s !== 2 || Math.floor(t / T) % 2 === 0;
  const falling = s === 6 ? !!(v.edge & 2) : s === 2 && !rising;
  const f1 = rising ? k - 0.12 : -1;
  const f2 = falling ? k - 0.56 : -1;
  const p = f2 >= 0 ? f2 : f1;
  const stuck = s === 5;
  const pend = stuck ? k > 0.18 : p > 0.05 && p < 0.27;
  const run = stuck ? k > 0.3 && Math.floor(t * 4) % 2 === 0 : p > 0.17 && p < 0.27;
  const port = s === 1 ? Math.floor(t / 2.2) % 3 : 0;
  const ports = ["PA0", "PB0", "PC0"];
  const lineC = high ? "var(--m-red)" : "var(--m-sram)";
  const path: V3[] = [[-80, 4, 30], [44, 4, 34], [150, 4, 34], [256, 4, 40]];
  return (
    <>
      {(s === 2 || s === 6) && (
        <Panel x={-190} y={-176} w={400} h={126} title="PA0">
          <path d={`M26 98H${26 + 0.12 * 350}V48H${26 + 0.56 * 350}V98H376`} fill="none" stroke="var(--m-bus)" strokeWidth={3} />
          {rising && <circle cx={26 + 0.12 * 350} cy={73} r={8} fill="none" stroke="var(--m-red)" strokeWidth={3} />}
          {falling && <circle cx={26 + 0.56 * 350} cy={73} r={8} fill="none" stroke="var(--m-red)" strokeWidth={3} />}
          <path d={`M${26 + k * 350} 38V108`} stroke="var(--screen-ink)" strokeWidth={1.5} />
        </Panel>
      )}
      <Board x={-330} y={-130} w={650} d={260} h={12} name="EXTI line 0" />
      {ports.map((n, i) => (
        <g key={n}>
          <Box x={-312} y={-104 + i * 76} z={12} w={60} d={56} h={12} m={i === port ? "gold" : "off"} label={n} size={18} mono hot={s === 1 && i === port} o={i === port ? 1 : 0.65} />
          <Trace pts={[[-252, -76 + i * 76], [-218, -76 + i * 76], [-218, 0], [-196, 0]]} z={12} c={i === port ? lineC : "var(--trace)"} w={4} flow={i === port ? 1 : 0} o={i === port ? 1 : 0.5} />
        </g>
      ))}
      <Box x={-196} y={-32} z={12} w={86} d={66} h={16} m="bus" label="EXTICR" sub={ports[port].slice(0, 2)} size={16} subSize={15} mono hot={s === 1} />
      <Trace pts={[[-110, 0], [-84, 0]]} z={12} c={lineC} w={5} flow={1} />
      <Box x={-84} y={-32} z={12} w={86} d={66} h={16} m="time" label="Edge" sub={rising && falling ? "both" : rising ? "rising" : falling ? "falling" : "none"} size={17} subSize={15} hot={s === 2 || s === 6} />
      <Trace pts={[[2, 0], [30, 0]]} z={12} c={p > 0 && p < 0.08 ? "var(--m-red)" : "var(--trace)"} w={5} />
      <Box x={30} y={-32} z={12} w={78} d={66} h={pend ? 26 : 12} m={pend ? "red" : "core"} label="PR" sub={pend ? "pending" : "0"} size={18} subSize={15} hot={s === 3 || s === 5} ms={160} />
      <Trace pts={[[108, 0], [134, 0]]} z={12} c={pend ? "var(--m-red)" : "var(--trace)"} w={5} flow={pend ? 2 : 0} />
      <Box x={134} y={-32} z={12} w={72} d={66} h={16} m={pend ? "bus" : "off"} label="NVIC" size={17} hot={s === 4} />
      <Trace pts={[[206, 0], [230, 0]]} z={12} c={run ? "var(--m-red)" : "var(--trace)"} w={5} flow={run ? 2 : 0} />
      <Box x={230} y={-40} z={12} w={80} d={82} h={run ? 30 : 12} m={run ? "time" : "core"} label="Handler" sub={stuck ? `${Math.max(0, Math.floor((k - 0.3) * T * 2) + 1)} runs` : run ? "running" : "idle"} size={16} subSize={14.5} hot={run} ms={140} />
      {!stuck && <Packet pts={path} k={p > 0 ? clamp(p / 0.18, 0, 1.01) : -1} label="edge" m="red" size={14} />}
      {s === 4 && (
        <>
          {[["Line 0", "own"], ["Line 1", "own"], ["2", "own"], ["3", "own"], ["4", "own"], ["5 to 9", "shared"], ["10 to 15", "shared"]].map(([n, q], i) => {
            const x = [-270, -198, -126, -78, -30, 18, 114][i];
            const w = [68, 68, 44, 44, 44, 92, 116][i];
            return <Box key={n} x={x} y={176} w={w} d={52} h={14} m={q === "own" ? "flash" : "periph"} label={n} size={15} shadow />;
          })}
          <Tag at={[-160, 228, 14]} dx={-20} dy={42} text="one handler each" anchor="middle" />
          <Tag at={[130, 228, 14]} dx={-10} dy={42} text="one shared handler" anchor="middle" />
        </>
      )}
    </>
  );
}

const exti: Lesson = {
  id: "exti",
  title: "EXTI: from a pin edge to your handler",
  intro: "Follow one button press through five small blocks, and learn which single line of code everybody forgets.",
  minutes: 6,
  vars: { edge: 1 },
  Scene: ExtiScene,
  steps: [
    {
      title: "Sixteen lines, one per pin number",
      short: "Pick a port",
      p: [
        "**EXTI** (external interrupt) has one line per pin number. Line 0 listens to PA0, PB0 **or** PC0, and `AFIO->EXTICR` selects which.",
        "So PA0 and PB0 cannot both raise interrupts. Pick pins with different numbers.",
      ],
      code: { reg: "RCC->APB2ENR |= RCC_APB2ENR_AFIOEN;\n// line 0: port A\nAFIO->EXTICR[0] &= ~0xF;", hal: "g.Pin  = GPIO_PIN_0;\ng.Mode = GPIO_MODE_IT_RISING;\ng.Pull = GPIO_NOPULL;\nHAL_GPIO_Init(GPIOA, &g);" },
    },
    {
      title: "Which edge counts?",
      short: "Edge",
      p: [
        "The edge detector reacts to a **change**, not a level. RTSR enables rising edges, FTSR falling edges, and you may enable both.",
        "A button with a pull-up goes low when pressed, so the press is a falling edge.",
      ],
      code: { reg: "EXTI->RTSR |= 1 << 0;  // rising\nEXTI->FTSR |= 1 << 0;  // falling", hal: "g.Mode = GPIO_MODE_IT_RISING_FALLING;" },
    },
    {
      title: "Mask and pending",
      short: "Pending",
      p: [
        "A detected edge sets the line's bit in **PR**, the pending register. If the same bit is open in **IMR**, the mask register, the request goes on to the NVIC.",
        "The pending bit is a memory. It stays set until your code clears it.",
      ],
      code: { reg: "// let line 0 through\nEXTI->IMR |= 1 << 0;\nNVIC_EnableIRQ(EXTI0_IRQn);", hal: "HAL_NVIC_EnableIRQ(EXTI0_IRQn);" },
    },
    {
      title: "Some lines share a handler",
      short: "Shared",
      p: [
        "Lines 0 to 4 have their own handlers. Lines 5–9 share one and lines 10–15 share another.",
        "In a shared handler, check PR to find out which pin it was.",
      ],
      code: { reg: "void EXTI9_5_IRQHandler(void) {\n  if (EXTI->PR & (1 << 5)) { /* pin 5 */ }\n  if (EXTI->PR & (1 << 7)) { /* pin 7 */ }\n}", hal: "void EXTI9_5_IRQHandler(void) {\n  HAL_GPIO_EXTI_IRQHandler(GPIO_PIN_5);\n  HAL_GPIO_EXTI_IRQHandler(GPIO_PIN_7);\n}" },
    },
    {
      title: "Clear the flag, or never leave",
      short: "Clear PR",
      kind: "warn",
      p: [
        "If the handler does not clear the pending bit, the request is still there when it returns. The core enters it again, forever, and main() appears frozen.",
        "PR is cleared by writing a **1** to the bit. Write it directly. `|=` would also clear other lines that are pending.",
      ],
      code: { reg: "void EXTI0_IRQHandler(void) {\n  EXTI->PR = 1 << 0;   // clear first\n  pressed = 1;\n}", hal: "void EXTI0_IRQHandler(void) {\n  // clears PR, then calls your callback\n  HAL_GPIO_EXTI_IRQHandler(GPIO_PIN_0);\n}" },
      lab: "button-interrupt",
    },
    {
      title: "Choose the edges",
      short: "Try edges",
      kind: "try",
      p: ["The pin goes high and low once per cycle. Pick the edges and count how often the handler runs."],
      ctl: [{ k: "edge", label: "React to", type: "seg", options: [[1, "Rising"], [2, "Falling"], [3, "Both"], [0, "Neither"]] }],
      out: (v) => [
        ["RTSR bit 0", `${v.edge & 1}`],
        ["FTSR bit 0", `${v.edge >> 1}`],
        ["Handler runs per pulse", `${(v.edge & 1) + (v.edge >> 1)}`],
      ],
    },
  ],
  quiz: {
    q: "Your EXTI handler works once, then main() never runs again. What did you forget?",
    a: ["To write 1 to the bit in EXTI->PR", "To write 0 to the bit in EXTI->PR", "To set BOOT0"],
    ok: 0,
    why: "The pending bit is cleared by writing 1. Until then the interrupt fires again the moment the handler returns.",
  },
};

export const interrupts = [poll, stack, nvic, exti];
