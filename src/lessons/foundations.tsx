import { Board, Box, Chip, Led, Packet, Panel, Silk, Tag, Trace, clamp, hex, loop, span, type Mat } from "../iso/kit";
import type { Lesson, SceneProps } from "./types";

/* ------------------------------------------------------------------ */
/* 1. What is a microcontroller                                        */
/* ------------------------------------------------------------------ */

const PKG: Record<number, [string, number, number]> = { 0: ["C", 48, 37], 1: ["R", 64, 51], 2: ["V", 100, 80] };
const FL: Record<number, [string, number]> = { 0: ["8", 64], 1: ["B", 128] };

function McuScene({ s, t, v }: SceneProps) {
  const open = s >= 2 && s <= 5;
  const cpu = s === 3;
  const per = s === 4;
  const io = s === 5;
  const part = `STM32F103${PKG[v.pkg][0]}${FL[v.fl][0]}T6`;
  const dim = (on: boolean) => (s === 2 || on ? 1 : 0.4);
  const block = (x: number, y: number, w: number, d: number, m: Mat, label: string, sub: string | undefined, on: boolean, i: number) => (
    <Box key={label} x={x} y={y} z={32} w={w} d={d} h={on && s !== 2 ? 22 : 13} m={m} label={label} sub={sub} size={13} hot={on && s !== 2} o={open ? dim(on) : 0} delay={i * 45} />
  );
  const k = loop(t, 2.4);
  return (
    <>
      <Board x={-190} y={-190} w={380} d={380} h={10} />
      {[-70, -25, 20, 65].map((a) => (
        <Trace key={a} pts={[[a, 132], [a, 168]]} z={10} />
      ))}
      {[-70, -25, 20, 65].map((a) => (
        <Trace key={a} pts={[[132, a], [168, a]]} z={10} />
      ))}
      <Trace pts={[[132, 20], [168, 20]]} z={10} c="var(--m-bus)" w={4} o={io ? 1 : 0} flow={1} />
      <Trace pts={[[20, 132], [20, 168]]} z={10} c="var(--m-bus)" w={4} o={io ? 1 : 0} flow={-1} />
      <Chip x={-120} y={-120} z={10} w={240} d={240} h={22} pins={12} m="chip" dot={!open} />
      {block(-106, -106, 98, 92, "core", "Cortex-M3", "72 MHz", cpu, 0)}
      {block(2, -106, 104, 54, "flash", "Flash", "64 KB", cpu, 1)}
      {block(2, -44, 104, 40, "sram", "SRAM 20 KB", undefined, cpu, 2)}
      {block(-106, -6, 60, 48, "time", "Timers", undefined, per, 3)}
      {block(-38, 4, 60, 48, "periph", "ADC", undefined, per, 4)}
      {block(30, 4, 76, 48, "periph", "USART", undefined, per, 5)}
      {block(-106, 50, 60, 54, "bus", "DMA", undefined, per, 6)}
      {block(-38, 60, 144, 44, "off", "GPIO pins", undefined, io, 7)}
      <Box x={-120} y={-120} z={open ? 150 : 32} w={240} d={240} h={9} m="chip" o={open ? 0 : 1} label={part} sub="Arm Cortex-M3" size={25} subSize={15} />
      <Led x={176} y={20} z={10} on={io && k < 0.5} c="green" r={7} />
      <Tag at={[176, 20, 22]} dx={36} dy={-26} text="LED" sub="output" o={io ? 1 : 0} />
      <Box x={8} y={164} z={10} w={24} d={22} h={io && k > 0.55 && k < 0.8 ? 5 : 11} m="red" ms={120} o={io ? 1 : 0} />
      <Tag at={[20, 186, 14]} dx={-34} dy={34} text="Button" sub="input" o={io ? 1 : 0} />
      {s >= 6 &&
        ["STM32", "F", "103", PKG[v.pkg][0], FL[v.fl][0], "T", "6"].map((c, i) => {
          const w = [92, 34, 62, 38, 38, 34, 34][i];
          const x = [-196, -98, -58, 10, 54, 98, 138][i];
          return <Box key={i} x={x} y={218} w={w} d={46} h={18} m={i === 3 ? "sram" : i === 4 ? "flash" : "paper"} label={c} size={22} mono shadow from={[x, 218, 60]} fromO={0} delay={i * 60} />;
        })}
    </>
  );
}

const mcu: Lesson = {
  id: "what-is-a-microcontroller",
  title: "What is a microcontroller?",
  intro: "A PC spreads its processor, memory and ports over a whole board. An STM32 puts all of them on one chip the size of a fingernail.",
  minutes: 5,
  vars: { pkg: 0, fl: 0 },
  Scene: McuScene,
  steps: [
    {
      title: "A computer in one package",
      short: "One chip",
      p: [
        "This black square is an STM32F103C8T6. It runs a program, remembers data and reads the outside world without any other chip helping it.",
        "It is the part on the **Blue Pill**, a cheap and very common learning board. Every example in this course uses it, and the ideas carry over to the rest of the STM32 family.",
      ],
    },
    {
      title: "Lift the lid",
      short: "Inside",
      p: [
        "Under the plastic sits one piece of silicon divided into areas, each with its own job. They are joined by internal buses.",
        "On a PC these would be separate parts: a processor, a disk, RAM sticks and expansion cards.",
      ],
    },
    {
      title: "Processor and memory",
      short: "Core + memory",
      p: [
        "The **Cortex-M3** core executes your code at up to 72 MHz. It was designed by Arm; ST builds the chip around it.",
        "**Flash** (64 KB) holds the program and keeps it without power. **SRAM** (20 KB) holds variables and is empty after every power-up.",
        "64 KB is tiny next to a PC, yet a motor controller or a weather station fits comfortably.",
      ],
    },
    {
      title: "Peripherals do the real-time work",
      short: "Peripherals",
      p: [
        "**Peripherals** are small hardware machines that work beside the core. A timer keeps counting, a USART keeps shifting out bits and an ADC keeps measuring while your code does something else.",
        "Most of learning STM32 is learning to set these up and then leave them alone.",
      ],
    },
    {
      title: "Pins connect it to the world",
      short: "Pins",
      p: [
        "This package has 48 pins. Up to 37 can be **GPIO**: general-purpose pins that your code sets high or low, or reads.",
        "The same pins can be handed to a peripheral. PA9, for example, is either a plain pin or the transmit line of USART1.",
      ],
    },
    {
      title: "Read the part number",
      short: "Part number",
      kind: "try",
      p: [
        "The name says what you are holding. **F** is the general-purpose family, **103** the product line, then come pin count, flash size, **T** for an LQFP package and **6** for −40 to 85 °C.",
        "Change the two highlighted letters and see what you would get.",
      ],
      ctl: [
        { k: "pkg", label: "Pin count letter", type: "seg", options: [[0, "C"], [1, "R"], [2, "V"]] },
        { k: "fl", label: "Flash size letter", type: "seg", options: [[0, "8"], [1, "B"]] },
      ],
      out: (v) => [
        ["Part", `STM32F103${PKG[v.pkg][0]}${FL[v.fl][0]}T6`],
        ["Pins", `${PKG[v.pkg][1]}`],
        ["Usable as GPIO", `up to ${PKG[v.pkg][2]}`],
        ["Flash", `${FL[v.fl][1]} KB`],
      ],
    },
  ],
  quiz: {
    q: "Where does your program live while the board is unplugged?",
    a: ["In SRAM", "In flash", "In the Cortex-M3 core"],
    ok: 1,
    why: "Flash keeps its contents without power. SRAM loses everything, which is why variables have to be set up again on each start.",
  },
};

/* ------------------------------------------------------------------ */
/* 2. The core                                                         */
/* ------------------------------------------------------------------ */

const PROG = ["LDR r0,[r1]", "ADDS r0,#1", "STR r0,[r1]", "CMP r0,#10", "BNE loop"];
const STAGE_X = [-205, -65, 75];

function CoreScene({ s, t }: SceneProps) {
  const beat = 1.5;
  const n = Math.floor(t / beat);
  const pipe = s === 2 || s >= 6;
  const single = s === 1;
  const lsm = s === 4;
  const br = s === 5;
  const k4 = loop(t, 6.6);
  const loaded = lsm && k4 > 0.27;
  const added = lsm && k4 > 0.55;
  const stored = lsm && k4 > 0.86;
  const tiles: { key: number; name: string; stage: number }[] = [];
  if (pipe) for (let i = Math.max(0, n - 3); i <= n; i++) tiles.push({ key: i, name: PROG[i % 5], stage: n - i });
  if (single) {
    const i = Math.floor(n / 3);
    tiles.push({ key: i, name: PROG[i % 5], stage: n % 3 });
  }
  const b = br ? n % 5 : 0;
  const names = ["r0", "r1", "r2", "r3", "r4", "r5", "r6", "r7", "r8", "r9", "r10", "r11", "r12", "SP", "LR", "PC"];
  const flashHot = pipe || single ? (single ? Math.floor(n / 3) : n) % 5 : lsm ? (k4 < 0.27 ? 0 : k4 < 0.55 ? 1 : 2) : br ? (b === 0 ? 4 : b < 3 ? 0 : 1) : -1;
  return (
    <>
      <Box x={-360} y={-140} w={112} d={280} h={14} m="paper" shadow />
      <Silk x={-304} y={-122} z={14} text="Flash" size={15} c="var(--i-paper)" />
      {PROG.map((p, i) => (
        <Box key={p} x={-354} y={-104 + i * 47} z={14} w={100} d={40} h={9} m="flash" label={p} size={13} mono hot={flashHot === i} />
      ))}
      <Board x={-225} y={-140} w={450} d={280} h={12} name="Cortex-M3" />
      {names.map((r, i) => {
        const special = i > 12;
        const on = s === 3 || (lsm && (i === 0 || i === 1));
        const val = lsm && i === 0 ? (added ? "5" : loaded ? "4" : "?") : lsm && i === 1 ? "&n" : undefined;
        return (
          <Box
            key={r}
            x={-206 + (i % 8) * 52}
            y={i < 8 ? -122 : -76}
            z={12}
            w={46}
            d={40}
            h={on ? 16 : 9}
            m={special ? "bus" : "core"}
            label={r}
            sub={val}
            size={val ? 13 : 15}
            subSize={14}
            mono
            o={s === 3 || !lsm || on ? 1 : 0.55}
            hot={lsm && i === 0 && ((k4 > 0.24 && k4 < 0.4) || (k4 > 0.52 && k4 < 0.66))}
          />
        );
      })}
      {["Fetch", "Decode", "Execute"].map((nme, i) => (
        <g key={nme}>
          <Box x={STAGE_X[i]} y={-4} z={12} w={124} d={74} h={6} m="dark" />
          <Silk x={STAGE_X[i] + 62} y={88} z={12} text={nme} size={16} />
          {i < 2 && <Trace pts={[[STAGE_X[i] + 126, 33], [STAGE_X[i] + 138, 33]]} z={12} c="var(--silk)" w={3} />}
        </g>
      ))}
      <Trace pts={[[-248, 33], [-208, 33]]} z={14} c="var(--m-flash)" w={5} flow={1} />
      {tiles.map((q) => (
        <Box
          key={q.key}
          x={q.stage > 2 ? 236 : STAGE_X[q.stage] + 8}
          y={10}
          z={q.stage > 2 ? 60 : 18}
          w={108}
          d={46}
          h={12}
          m="flash"
          label={q.name}
          size={14}
          mono
          hot={q.stage === 2}
          o={q.stage > 2 ? 0 : 1}
          from={[-354, 0, 30]}
          fromO={0}
        />
      ))}
      {br &&
        [
          { n: "BNE loop", st: b < 3 ? b : -1 },
          { n: b < 3 ? "next" : "LDR r0,[r1]", st: b < 3 ? b - 1 : b - 3 },
        ].map((q, i) =>
          q.st < 0 && !(i === 1 && b < 3 && b > 0) ? null : (
            <Box key={`${i}${q.n}`} x={STAGE_X[Math.max(0, q.st)] + 8} y={10} z={18} w={108} d={46} h={12} m={q.n === "next" ? (b === 2 ? "red" : "off") : "flash"} label={q.n === "next" && b === 2 ? "discard" : q.n} size={14} mono hot={i === 0 && b === 2} />
          ),
        )}
      {br && b === 2 && <Box x={STAGE_X[0] + 8} y={10} z={18} w={108} d={46} h={12} m="red" label="discard" size={14} mono />}
      <Box x={262} y={-104} w={104} d={104} h={14} m="paper" shadow side="SRAM" sideSize={12} />
      <Box x={272} y={-92} z={14} w={84} d={78} h={16} m="sram" label={stored ? "n = 5" : "n = 4"} size={18} mono hot={lsm && (k4 < 0.1 || k4 > 0.84)} />
      {lsm && (
        <>
          <Packet pts={[[290, -50, 34], [180, -102, 60], [-183, -102, 34]]} k={span(k4, 0.04, 0.26)} label="4" m="sram" size={16} />
          <Packet pts={[[-183, -102, 34], [180, -102, 60], [290, -50, 34]]} k={span(k4, 0.66, 0.86)} label="5" m="sram" size={16} />
        </>
      )}
      {lsm && <Box x={STAGE_X[2] + 8} y={10} z={18} w={108} d={46} h={12} m="flash" mono size={14} label={PROG[k4 < 0.27 ? 0 : k4 < 0.6 ? 1 : 2]} hot />}
    </>
  );
}

const core: Lesson = {
  id: "cortex-m3-core",
  title: "The Cortex-M3 core",
  intro: "How the processor turns bytes in flash into work: a three-stage pipeline, sixteen registers and a strict rule about touching memory.",
  minutes: 7,
  Scene: CoreScene,
  steps: [
    {
      title: "One instruction at a time",
      short: "The job",
      p: [
        "Your C code becomes a list of small **instructions** stored in flash. The core takes them in order and does what each one says.",
        "Each instruction goes through three stages: **fetch** it from flash, **decode** what it means, **execute** it.",
      ],
    },
    {
      title: "Three in flight",
      short: "Pipeline",
      p: [
        "Waiting for one instruction to finish all three stages would leave two of them idle. So the core overlaps them, like a car wash.",
        "While one instruction executes, the next is being decoded and the one after is being fetched. Most simple instructions then finish at a rate of **one per clock cycle**: 13.9 ns at 72 MHz.",
      ],
    },
    {
      title: "Sixteen registers",
      short: "Registers",
      p: [
        "**Registers** are the core's own workspace, faster than any memory. `r0` to `r12` hold whatever your code needs.",
        "Three have fixed jobs. **SP** points at the top of the stack, **LR** remembers where to return after a function call, and **PC** points at the next instruction.",
        "A separate status register, xPSR, records results such as “the last comparison was equal”.",
      ],
    },
    {
      title: "Load, change, store",
      short: "Load / store",
      p: [
        "The core never does arithmetic directly in memory. `n++` looks like one step in C but takes three instructions: **load** the value into a register, **add** one, **store** it back.",
        "Keep this in mind for the interrupt lessons. Something can happen between those steps.",
      ],
      code: { reg: "n++;\n\n// becomes\nLDR  r0, [r1]   // read n\nADDS r0, #1     // add one\nSTR  r0, [r1]   // write n back" },
    },
    {
      title: "Branches cost a refill",
      short: "Branches",
      kind: "warn",
      p: [
        "`BNE loop` means “jump back if not equal”. By the time it executes, the core has already fetched the instructions after it. If the jump is taken, those are thrown away.",
        "Refilling the pipeline adds 1 to 3 cycles. That is why counting instructions is a poor way to make an exact delay. Use a timer.",
      ],
    },
    {
      title: "Small instructions, small programs",
      short: "Thumb-2",
      p: [
        "Cortex-M3 runs the **Thumb-2** instruction set, which mixes 16-bit and 32-bit instructions. Common operations take only two bytes, so more program fits into 64 KB.",
        "It also has single-cycle multiplication and a hardware divide. It has no floating-point unit, so `float` maths runs as library code. Cortex-M4F parts such as the STM32F4 add that hardware.",
      ],
    },
  ],
  quiz: {
    q: "Why can an interrupt corrupt `n++`?",
    a: ["Because n++ is three instructions and an interrupt can land between them", "Because the pipeline is flushed", "Because SRAM is slower than flash"],
    ok: 0,
    why: "If an interrupt changes n after the load but before the store, the store overwrites that change with a stale result.",
  },
};

/* ------------------------------------------------------------------ */
/* 3. Memory map                                                       */
/* ------------------------------------------------------------------ */

const REG: [string, string, Mat][] = [
  ["Code", "0x0000 0000", "flash"],
  ["SRAM", "0x2000 0000", "sram"],
  ["Peripherals", "0x4000 0000", "periph"],
  ["External RAM", "0x6000 0000", "off"],
  ["External RAM", "0x8000 0000", "off"],
  ["Ext. devices", "0xA000 0000", "off"],
  ["Ext. devices", "0xC000 0000", "off"],
  ["Core private", "0xE000 0000", "bus"],
];
const DETAIL: Record<number, { m: Mat; rows: [string, string][] }> = {
  0: { m: "flash", rows: [["0x0000 0000", "Alias of boot memory"], ["0x0800 0000", "Flash, 64 KB"], ["0x1FFF F000", "ST bootloader, 2 KB"], ["0x1FFF F800", "Option bytes"]] },
  1: { m: "sram", rows: [["0x2000 0000", "First byte"], ["0x2000 4FFF", "Last byte (20 KB)"], ["0x2200 0000", "Bit-band alias"]] },
  2: { m: "periph", rows: [["0x4000 0000", "APB1: TIM2-4, I2C, USART2"], ["0x4001 0000", "APB2: GPIO, ADC, USART1"], ["0x4002 0000", "AHB: DMA, RCC, flash control"]] },
  7: { m: "bus", rows: [["0xE000 E010", "SysTick timer"], ["0xE000 E100", "NVIC interrupts"], ["0xE000 ED00", "System control"]] },
};
const ADDR: { a: number; r: number; row: number; what: string; act: string }[] = [
  { a: 0x08000100, r: 0, row: 1, what: "Flash", act: "Reads part of your program" },
  { a: 0x20000010, r: 1, row: 0, what: "SRAM", act: "Reads or writes a variable" },
  { a: 0x4001100c, r: 2, row: 1, what: "GPIOC output register", act: "Changes the voltage on a pin" },
  { a: 0xe000e010, r: 7, row: 0, what: "SysTick control", act: "Starts or stops the tick" },
  { a: 0x60000000, r: 3, row: -1, what: "Nothing on this chip", act: "Bus error, then a fault handler" },
];

function MapScene({ s, t, v }: SceneProps) {
  const pick = ADDR[v.addr];
  const act = s === 2 ? 0 : s === 3 ? 1 : s === 4 ? 2 : s === 5 ? 7 : s === 6 ? pick.r : -1;
  const det = DETAIL[act];
  const z0 = (i: number) => i * 34;
  return (
    <>
      {REG.map(([name, a, m], i) => (
        <Box
          key={i}
          x={-250 + (act === i ? 26 : 0)}
          y={-60}
          z={z0(i)}
          w={180}
          d={150}
          h={30}
          m={act < 0 || act === i ? m : "off"}
          side={name}
          sideSize={15}
          right={a}
          rightSize={14}
          rightMono
          hot={act === i}
          shadow={i === 0}
          label={i === 7 ? "4 GB of addresses" : undefined}
          size={16}
        />
      ))}
      {act >= 0 && <Trace pts={[[-44, 60, z0(act) + 15], [40, 60, z0(act) + 15], [40, 60, 40], [62, 60, 40]]} c="var(--leader)" w={1.6} dash="4 5" />}
      {det?.rows.map(([a, n], i) => (
        <Box
          key={`${act}-${i}`}
          x={64}
          y={-40}
          z={i * 44}
          w={316}
          d={110}
          h={38}
          m={det.m}
          side={`${a.slice(2)}  ${n}`}
          sideSize={14.5}
          sideAt="start"
          shadow={i === 0}
          hot={s === 6 && pick.row === i}
          from={[64, -40, i * 44 + 50]}
          fromO={0}
          delay={i * 70}
        />
      ))}
      {s === 6 && !det && <Box x={64} y={-40} w={286} d={110} h={38} m="red" side="No memory here: BusFault" sideSize={16} shadow from={[64, -40, 50]} fromO={0} />}
      {s === 6 && <Packet pts={[[-330, 90, 40], [-250, 90, z0(act) + 15], [-160, 90, z0(act) + 15]]} k={clamp(loop(t, 3) * 1.6, 0, 1)} label={hex(pick.a)} m="bus" size={14} />}
    </>
  );
}

const map: Lesson = {
  id: "memory-map",
  title: "The memory map",
  intro: "Flash, variables and hardware all share one list of addresses. Learn the four numbers that tell you what an address points to.",
  minutes: 6,
  vars: { addr: 2 },
  Scene: MapScene,
  steps: [
    {
      title: "Four billion addresses",
      short: "One space",
      p: [
        "A 32-bit core can name 2³² bytes, which is 4 GB. The chip has 84 KB of memory, so nearly all of that range is empty.",
        "Arm splits it into eight blocks of 512 MB and gives each one a purpose. Every Cortex-M3 chip follows the same plan.",
      ],
    },
    {
      title: "0x0800 0000 is flash",
      short: "Code",
      p: [
        "Your program starts at `0x0800 0000` and runs up to 64 KB from there. When a debugger shows a function at `0x0800 01A4`, it is in flash.",
        "Address zero has no memory of its own. It shows whichever memory the chip is told to boot from, usually flash.",
      ],
    },
    {
      title: "0x2000 0000 is SRAM",
      short: "SRAM",
      p: [
        "Variables live between `0x2000 0000` and `0x2000 4FFF`. That is 20,480 bytes, which run out faster than you would think. One 128×64 display buffer takes 1 KB.",
        "On this core, each bit in SRAM also has its own word address in the **bit-band** alias, so a single bit can be written in one access.",
      ],
    },
    {
      title: "0x4000 0000 is hardware",
      short: "Peripherals",
      p: [
        "Addresses from `0x4000 0000` are not memory. They are wired to control registers. Write there and a pin changes or a timer starts.",
        "Peripherals sit on three buses. **APB1** runs at up to 36 MHz, **APB2** at up to 72 MHz, and **AHB** carries DMA and clock control.",
      ],
    },
    {
      title: "0xE000 0000 belongs to the core",
      short: "Core private",
      p: [
        "The top block holds hardware that Arm put inside the core: the SysTick timer, the NVIC interrupt controller and the debug units.",
        "Because Arm defined it, code for these parts is almost identical on every Cortex-M chip from every maker.",
      ],
    },
    {
      title: "Follow an address",
      short: "Follow one",
      kind: "try",
      p: ["Pick an address and see where it lands. The first digit after `0x` is usually all you need."],
      ctl: [{ k: "addr", label: "Address", type: "seg", options: ADDR.map((a, i) => [i, hex(a.a)] as [number, string]) }],
      out: (v) => [
        ["Points to", ADDR[v.addr].what],
        ["Using it", ADDR[v.addr].act],
      ],
    },
  ],
  quiz: {
    q: "A crash report shows the address 0x2000 4F80. What is stored there?",
    a: ["A GPIO register", "Program code", "Data in SRAM, near the top"],
    ok: 2,
    why: "0x2000 0000 is SRAM, and it ends at 0x2000 4FFF on this chip. An address so close to the top is typically on the stack.",
  },
};

/* ------------------------------------------------------------------ */
/* 4. Registers                                                        */
/* ------------------------------------------------------------------ */

function RegScene({ s, t, v, set }: SceneProps) {
  const k = loop(t, 6);
  const fixed: Record<number, number> = { 1: 0x2000, 2: 0x2000, 7: 0x2000 };
  let odr = fixed[s] ?? 0x2005;
  if (s === 3) odr = k > 0.6 ? 0x2005 : 0x0005;
  if (s === 4) odr = k < 0.45 ? 0x0001 : k < 0.72 ? 0x0021 : 0x2001;
  if (s === 5) odr = k < 0.55 ? 0x0021 : 0x2020;
  if (s === 6) odr = v.odr;
  const X = (bit: number) => -248 + (15 - bit) * 31;
  const row = (y: number, z: number, h: number, val: number, m: Mat, o: number, keyp: string, click = false) =>
    Array.from({ length: 16 }, (_, b) => 15 - b).map((b) => {
      const on = (val >> b) & 1;
      return (
        <Box
          key={keyp + b}
          x={X(b)}
          y={y}
          z={z}
          w={27}
          d={38}
          h={h + (on ? 6 : 0)}
          m={on ? m : "core"}
          label={`${on}`}
          size={19}
          mono
          o={o}
          ms={300}
          onClick={click ? () => set("odr", v.odr ^ (1 << b)) : undefined}
          title={click ? `Bit ${b}, now ${on}` : undefined}
          pressed={click ? !!on : undefined}
        />
      );
    });
  const lanes = s === 4;
  return (
    <>
      {s === 2 && (
        <Panel x={-200} y={-160} w={330} h={196} title="GPIOC, base 0x4001 1000">
          {[["+0x00", "CRL", "mode, pins 0-7"], ["+0x04", "CRH", "mode, pins 8-15"], ["+0x08", "IDR", "read the pins"], ["+0x0C", "ODR", "drive the pins"], ["+0x10", "BSRR", "set / reset bits"], ["+0x14", "BRR", "reset bits"]].map((r, i) => (
            <g key={r[0]} transform={`translate(18 ${54 + i * 23})`} fontSize={15}>
              {i === 3 && <rect x={-6} y={-16} width={300} height={22} fill="var(--jumper)" />}
              <text className="t-mono" fill={i === 3 ? "var(--jumper-ink)" : "var(--screen-dim)"}>{r[0]}</text>
              <text x={66} className="t-mono" fill={i === 3 ? "var(--jumper-ink)" : "var(--screen-ink)"}>{r[1]}</text>
              <text x={128} className="t-sans" fill={i === 3 ? "var(--jumper-ink)" : "var(--screen-dim)"}>{r[2]}</text>
            </g>
          ))}
        </Panel>
      )}
      {lanes && (
        <Panel x={-225} y={-160} w={440} h={172}>
          {[
            [0.05, 0, "main", "read ODR into r0", "0x0001"],
            [0.3, 1, "interrupt", "sets bit 5", "0x0021"],
            [0.5, 0, "main", "r0 | bit 13", "0x2001"],
            [0.72, 2, "main", "write r0 to ODR", "bit 5 lost"],
          ].map(([at, c, who, what, val], i) => (
            <g key={i} transform={`translate(22 ${42 + i * 33})`} fontSize={16} opacity={k > (at as number) ? 1 : 0.22}>
              <rect x={-8} y={-18} width={6} height={24} fill={c === 1 ? "var(--m-sram)" : c === 2 ? "var(--m-red)" : "var(--m-bus)"} />
              <text className="t-sans" fill="var(--screen-dim)" x={6}>{who as string}</text>
              <text className="t-sans" x={92} fill="var(--screen-ink)">{what as string}</text>
              <text className="t-mono" x={400} textAnchor="end" fill={c === 2 ? "var(--m-red)" : "var(--screen-ink)"}>{val as string}</text>
            </g>
          ))}
        </Panel>
      )}
      <Board x={-275} y={-110} w={550} d={210} h={12} name="GPIOC" />
      {Array.from({ length: 16 }, (_, b) => (
        <g key={b}>
          <Trace pts={[[X(b) + 13, 2], [X(b) + 13, -52]]} z={12} c={(odr >> b) & 1 ? "var(--m-bus)" : "var(--trace)"} w={3} />
          <Led x={X(b) + 13} y={-64} z={12} on={!!((odr >> b) & 1)} c="yellow" r={6} />
        </g>
      ))}
      {row(6, 12, 10, odr, "bus", 1, "o", s === 6)}
      {Array.from({ length: 16 }, (_, b) => (
        <Silk key={b} x={X(b) + 13} y={56} z={12} text={`${b}`} size={13} mono />
      ))}
      <Silk x={0} y={-88} z={12} text="Pins PC15 to PC0" size={14} />
      {s === 3 && row(6, k < 0.6 ? 74 : 30, 8, 0x2000, "sram", k < 0.62 ? 1 : 0, "m")}
      {s === 3 && k < 0.6 && <Tag at={[X(13) + 13, 10, 88]} dx={56} dy={-44} text="1 << 13" sub="the mask" mono />}
      {s === 5 && row(118, 0, 10, k > 0.2 ? 0x2000 : 0, "time", 1, "bs")}
      {s === 5 && row(166, 0, 10, k > 0.2 ? 0x0001 : 0, "red", 1, "br")}
      {s === 5 && (
        <>
          <Tag at={[X(0) + 27, 137, 10]} dx={46} dy={-8} text="set bits" sub="BSRR 15:0" />
          <Tag at={[X(0) + 27, 185, 10]} dx={46} dy={30} text="reset bits" sub="BSRR 31:16" />
          <Packet pts={[[X(13) + 13, 137, 20], [X(13) + 13, 25, 32]]} k={span(k, 0.3, 0.55)} label="1" m="time" size={16} />
          <Packet pts={[[X(0) + 13, 185, 20], [X(0) + 13, 25, 32]]} k={span(k, 0.3, 0.55)} label="1" m="red" size={16} />
        </>
      )}
      <Tag at={[X(15), 25, 24]} dx={-26} dy={-50} text={hex(odr)} sub="ODR" mono size={17} anchor="middle" />
    </>
  );
}

const regs: Lesson = {
  id: "registers",
  title: "Talking to hardware through registers",
  intro: "Every STM32 feature is controlled the same way: write the right bits to the right address. Once this clicks, the reference manual becomes readable.",
  minutes: 7,
  vars: { odr: 0x2005 },
  Scene: RegScene,
  steps: [
    {
      title: "A register is a row of switches",
      short: "Bits",
      p: [
        "This is **ODR**, the output data register of GPIO port C. Each bit is wired to one pin. Put a 1 in bit 13 and pin PC13 goes to 3.3 V.",
        "There is no function call hidden underneath. The bit is the hardware.",
      ],
      code: { reg: "GPIOC->ODR = 0x2000;   // bit 13 = 1", hal: "HAL_GPIO_WritePin(GPIOC,\n    GPIO_PIN_13, GPIO_PIN_SET);" },
    },
    {
      title: "Base address plus offset",
      short: "Address",
      p: [
        "Each peripheral has a **base address** and its registers follow at fixed **offsets**. Port C starts at `0x4001 1000` and ODR is 12 bytes further on, so it sits at `0x4001 100C`.",
        "ST's header files turn this into names. `GPIOC->ODR` is a pointer to that exact address, nothing more.",
      ],
      code: { reg: "// these two lines are the same\nGPIOC->ODR = 0x2000;\n*(volatile uint32_t *)0x4001100C = 0x2000;" },
    },
    {
      title: "Change one bit, keep the rest",
      short: "Masks",
      p: [
        "Assigning a whole register overwrites every bit. To change only one, combine the old value with a **mask**.",
        "OR turns bits on, AND with an inverted mask turns them off, XOR flips them.",
      ],
      code: { reg: "GPIOC->ODR |=  (1 << 13);  // on\nGPIOC->ODR &= ~(1 << 13);  // off\nGPIOC->ODR ^=  (1 << 13);  // flip" },
    },
    {
      title: "Read-modify-write can lose data",
      short: "Lost update",
      kind: "warn",
      p: [
        "`|=` reads, changes and writes back. If an interrupt changes the register in between, the last write puts the old value back.",
        "Here the interrupt sets bit 5, then main writes its stale copy and bit 5 is gone. The bug may appear once a day.",
      ],
    },
    {
      title: "BSRR: write a 1, nothing else moves",
      short: "BSRR",
      p: [
        "GPIO has a register made for this. In **BSRR**, a 1 in the low half sets that pin and a 1 in the high half resets it. Zeros do nothing.",
        "It is a single write, so nothing can slip in between. Prefer it over `ODR |=`.",
      ],
      code: { reg: "// set PC13\nGPIOC->BSRR = (1 << 13)\n            // reset PC0\n            | (1 << (0 + 16));", hal: "HAL_GPIO_WritePin(GPIOC,\n    GPIO_PIN_13, GPIO_PIN_SET);\nHAL_GPIO_WritePin(GPIOC,\n    GPIO_PIN_0, GPIO_PIN_RESET);" },
    },
    {
      title: "Set the bits yourself",
      short: "Flip bits",
      kind: "try",
      p: ["Click any bit in the drawing to flip it, or load a pattern. Watch how the hex value is just the 16 bits read in groups of four."],
      ctl: [{ k: "odr", label: "Load a value", type: "seg", options: [[0, "0x0000"], [0x2000, "0x2000"], [0x00ff, "0x00FF"], [0xaaaa, "0xAAAA"]] }],
      out: (v) => [
        ["Hex", hex(v.odr, 4)],
        ["Binary", v.odr.toString(2).padStart(16, "0").replace(/(.{4})(?=.)/g, "$1 ")],
        ["Pins high", `${v.odr.toString(2).split("1").length - 1} of 16`],
      ],
    },
  ],
  quiz: {
    q: "What does `GPIOC->BSRR = 1 << 13` do to the other 15 pins of port C?",
    a: ["Sets them all low", "Leaves them as they are", "Sets them all high"],
    ok: 1,
    why: "Zeros written to BSRR have no effect. Writing the same value to ODR would have pulled every other output low.",
  },
};

export const foundations = [mcu, core, map, regs];
