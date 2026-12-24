import { BluePill, Board, Box, Chip, Header, Packet, Screen, Silk, Tag, Trace, clamp, loop, span, type Mat, type V3 } from "../iso/kit";
import type { Lesson, SceneProps, Vars } from "./types";

/* ------------------------------------------------------------------ */
/* 5. Boot modes                                                       */
/* ------------------------------------------------------------------ */

const bootOf = (b0: number, b1: number) => (b0 === 0 ? 0 : b1 === 0 ? 1 : 2);
const BOOTS = ["Flash", "System memory", "SRAM"];

function JumperPost({ x, y, on, name, set, z }: { x: number; y: number; z: number; on: number; name: string; set?: () => void }) {
  return (
    <g>
      <Header x={x} y={y} z={z} n={3} pitch={26} />
      <Silk x={x + 13} y={y + 42} z={z} text="0" size={17} mono />
      <Silk x={x + 65} y={y + 42} z={z} text="1" size={17} mono />
      <Silk x={x + 39} y={y + 64} z={z} text={name} size={16} />
      <Box x={x + (on ? 27 : 1)} y={y + 3} z={z + 8} w={50} d={20} h={26} m="bus" r={3} ms={380} onClick={set} title={`${name} jumper, now ${on}`} pressed={set ? !!on : undefined} hot={!!set} />
    </g>
  );
}

function BootScene({ s, t, v, set }: SceneProps) {
  const b0 = s === 6 ? v.b0 : s === 3 || s === 4 ? 1 : 0;
  const b1 = s === 6 ? v.b1 : s === 4 ? 1 : 0;
  const sel = bootOf(b0, b1);
  const known = s >= 2;
  const mems: [string, string, Mat, number, number][] = [
    ["Flash", "0x0800 0000", "flash", -140, 40],
    ["System mem.", "0x1FFF F000", "off", -42, 16],
    ["SRAM", "0x2000 0000", "sram", 56, 26],
  ];
  const y = mems[sel][3] + 40;
  const link: V3[] = [[120, y, 14], [70, y, 14], [70, -52, 14], [30, -52, 14]];
  const k = loop(t, 5);
  const back: V3[] = [...link, [-50, -52, 30], [-150, -52, 34]];
  return (
    <>
      <Board x={-290} y={-160} w={580} d={330} h={12} />
      <Chip x={-250} y={-110} z={12} w={116} d={116} h={16} pins={7} m="chip" label="Core" size={20} dot={false} hot={s === 1 || s === 5} />
      <Trace pts={[[-118, -52], [-70, -52]]} z={12} c="var(--m-bus)" w={4} flow={-1} />
      <Box x={-70} y={-100} z={12} w={100} d={96} h={14} m={known ? mems[sel][2] : "core"} label="0x0000 0000" sub={known ? mems[sel][0] : "what is here?"} size={13.5} subSize={13} mono hot={s <= 2} />
      <Trace pts={link} z={14} c="var(--m-bus)" w={5} o={known ? 1 : 0} flow={1} casing />
      {mems.map(([n, a, m, my, h], i) => (
        <Box key={n} x={120} y={my} z={12} w={140} d={82} h={h} m={m} label={n} sub={a} size={15} subSize={13} hot={known && i === sel} o={!known || i === sel ? 1 : 0.62} />
      ))}
      <JumperPost x={-250} y={62} z={12} on={b0} name="BOOT0" set={s === 6 ? () => set("b0", b0 ? 0 : 1) : undefined} />
      <JumperPost x={-130} y={62} z={12} on={b1} name="BOOT1" set={s === 6 ? () => set("b1", b1 ? 0 : 1) : undefined} />
      {s === 1 && <Packet pts={[[-150, -52, 34], [-20, -52, 34]]} k={clamp(loop(t, 2.6) * 1.5, 0, 1)} label="read 0" m="bus" size={14} />}
      {s === 5 && (
        <>
          <Packet pts={back} k={span(k, 0.02, 0.4)} label="SP 0x20005000" m="sram" size={14} />
          <Packet pts={back} k={span(k, 0.45, 0.86)} label="PC 0x08000145" m="flash" size={14} />
          <Tag at={[-192, -110, 28]} dx={-30} dy={-46} text={k > 0.86 ? "running" : k > 0.4 ? "SP loaded" : "waiting"} anchor="middle" />
        </>
      )}
    </>
  );
}

const boot: Lesson = {
  id: "boot-modes",
  title: "Boot modes and the yellow jumpers",
  intro: "The two jumpers on a Blue Pill decide which memory the chip starts from. They are also your way back in when a bad program locks you out.",
  minutes: 6,
  vars: { b0: 0, b1: 0 },
  Scene: BootScene,
  steps: [
    {
      title: "The core always asks for address 0",
      short: "Address 0",
      p: [
        "After power-up or reset, the core does one fixed thing: it reads from address `0x0000 0000`. It has no other knowledge of the chip.",
        "There is no memory built at that address. The STM32 decides which memory should appear there.",
      ],
    },
    {
      title: "BOOT0 = 0: start from flash",
      short: "Flash",
      p: [
        "With the BOOT0 jumper at 0, flash appears at address 0 and your program runs. This is the normal position, and BOOT1 does not matter.",
        "Flash is still at `0x0800 0000` as well. It simply answers at both addresses.",
      ],
    },
    {
      title: "BOOT0 = 1: ST's own bootloader",
      short: "Bootloader",
      p: [
        "With BOOT0 at 1 and BOOT1 at 0, the chip runs a small program that ST placed in **system memory** at the factory. You cannot erase it.",
        "It waits for commands on USART1 (PA9 and PA10), so you can load firmware with a USB-to-serial adapter and no debugger.",
      ],
    },
    {
      title: "Both at 1: start from SRAM",
      short: "SRAM",
      p: [
        "With both jumpers at 1, SRAM appears at address 0. A debugger can load code there and run it without wearing out flash.",
        "Few projects use this. SRAM is empty after a power cycle, so there is nothing to run without a debugger.",
      ],
    },
    {
      title: "The first two words",
      short: "Two words",
      p: [
        "Whatever memory appears at 0, the core reads two 32-bit values from it. The first goes into the **stack pointer**, the second into the **program counter**.",
        "The second value ends in an odd digit, such as `0x0800 0145`. That lowest bit tells the core to use Thumb instructions. The code itself is at `0x0800 0144`.",
      ],
      code: { reg: "// start of the vector table\n0x08000000: 0x20005000  // initial SP\n0x08000004: 0x08000145  // Reset_Handler" },
    },
    {
      title: "Move the jumpers",
      short: "Jumpers",
      kind: "try",
      p: [
        "Click the jumpers in the drawing or use the switches. The pins are only sampled at reset, so on a real board you move the jumper and then press the reset button.",
        "If a program ever disables the debug pins, set BOOT0 to 1, reset, and your debugger can connect again.",
      ],
      ctl: [
        { k: "b0", label: "BOOT0", type: "seg", options: [[0, "0"], [1, "1"]] },
        { k: "b1", label: "BOOT1", type: "seg", options: [[0, "0"], [1, "1"]] },
      ],
      out: (v) => [
        ["Starts from", BOOTS[bootOf(v.b0, v.b1)]],
        ["Runs", ["Your program", "ST's serial bootloader", "Code a debugger loaded"][bootOf(v.b0, v.b1)]],
      ],
    },
  ],
  quiz: {
    q: "You want to load firmware over a serial adapter, with no debugger. How do you set the jumpers?",
    a: ["BOOT0 = 0, BOOT1 = 0", "BOOT0 = 1, BOOT1 = 0", "BOOT0 = 1, BOOT1 = 1"],
    ok: 1,
    why: "That starts ST's bootloader from system memory, which listens on USART1. Remember to set BOOT0 back to 0 afterwards, or your program will not run.",
  },
};

/* ------------------------------------------------------------------ */
/* 6. From reset to main                                               */
/* ------------------------------------------------------------------ */

const FREE = 20480 - 256 - 1024 - 2048;

function StartScene({ s, t, v }: SceneProps) {
  const k = loop(t, 4.6);
  const copied = s > 3 || (s === 3 && k > 0.55);
  const zeroed = s > 4 || (s === 4 && k > 0.4);
  const stackUse = s === 6 ? v.stack : s >= 2 ? 700 : 0;
  const scale = 148 / (20480 - 1280);
  const heapTop = 2048;
  const stackD = Math.max(s >= 2 ? 16 : 0, stackUse * scale);
  const crash = s === 6 && stackUse > FREE;
  const sects: [string, string][] = [
    [".isr_vector", "vector table"],
    [".text", "your code"],
    [".rodata", "constants"],
    [".data", "initial values"],
  ];
  const pc = s === 1 ? -1 : s === 2 ? 0 : 1;
  const doing = ["", "", "Reset_Handler", "Reset_Handler", "Reset_Handler", k < 0.35 ? "SystemInit()" : k < 0.6 ? "constructors" : "main()", "main()", "main()"][s];
  return (
    <>
      <Box x={-280} y={-150} w={210} d={300} h={14} m="paper" shadow side="Flash, kept without power" sideSize={14} />
      {sects.map(([n, d], i) => (
        <Box
          key={n}
          x={-268}
          y={-138 + i * 71}
          z={14}
          w={186}
          d={64}
          h={i === 1 ? 26 : 16}
          m="flash"
          label={n}
          sub={d}
          size={18}
          subSize={14}
          mono
          hot={(s === 1 && Math.floor(t / 1.3) % 4 === i) || (s === 2 && i === 0) || (s === 3 && i === 3) || (s === 5 && i === 1)}
          o={s === 1 || pc === i || (s === 3 && i === 3) || s >= 6 ? 1 : 0.6}
        />
      ))}
      <Box x={60} y={-150} w={210} d={300} h={14} m="paper" shadow side="SRAM, empty at power-up" sideSize={14} />
      <Box x={72} y={-138} z={14} w={186} d={34} h={copied ? 18 : 6} m={copied ? "sram" : "off"} label={copied ? ".data" : "random"} size={16} mono hot={s === 3 && k > 0.55} />
      <Box x={72} y={-100} z={14} w={186} d={42} h={zeroed ? 14 : 6} m={zeroed ? "core" : "off"} label={zeroed ? ".bss = 0" : "random"} size={16} mono hot={s === 4 && k > 0.4} />
      <Box x={72} y={-54} z={14} w={186} d={heapTop * scale + 22} h={10} m="time" label="heap" size={16} mono o={s >= 5 ? 1 : 0} />
      <Box x={72} y={138 - stackD} z={14} w={186} d={Math.max(0.1, stackD)} h={20} m={crash ? "red" : "periph"} label={stackD > 22 ? "stack" : undefined} size={16} mono o={s >= 2 ? 1 : 0} hot={s === 2 || crash} />
      <Tag at={[258, 138 - stackD, 34]} dx={34} dy={-18} text="SP" sub={crash ? "past the heap" : s === 2 ? "0x2000 5000" : undefined} o={s >= 2 ? 1 : 0} mono />
      {s === 3 && [0, 1, 2].map((i) => <Packet key={i} pts={[[-175, 107, 34], [0, 0, 120], [165, -121, 30]]} k={span(k, 0.05 + i * 0.1, 0.42 + i * 0.1)} label={["count=10", "gain=3", "mode=1"][i]} m="flash" size={14} />)}
      {doing && s < 6 && <Tag at={[-268, pc === 0 && s === 2 ? -106 : -35, 34]} dx={-26} dy={-62} text={doing} sub="running now" anchor="middle" mono />}
    </>
  );
}

const start: Lesson = {
  id: "reset-to-main",
  title: "From reset to main()",
  intro: "main() is not the first code that runs. A short startup routine prepares memory first, and knowing it explains many strange crashes.",
  minutes: 7,
  vars: { stack: 3000 },
  Scene: StartScene,
  steps: [
    {
      title: "What the linker put in flash",
      short: "Flash layout",
      p: [
        "The linker sorts your program into **sections**. The vector table comes first because the core looks for it there. Then your code, your constants and a list of starting values for variables.",
        "SRAM holds random garbage at this point.",
      ],
    },
    {
      title: "Stack first, then jump",
      short: "Set SP",
      p: [
        "The hardware loads the stack pointer with `0x2000 5000`, the first address past the end of SRAM, and jumps to `Reset_Handler`.",
        "The stack is ready before a single instruction runs. It grows **downwards** from the top.",
      ],
    },
    {
      title: "Copy .data into SRAM",
      short: "Copy .data",
      p: [
        "`int count = 10;` needs its 10 from somewhere. The value is stored in flash and the startup code copies it to the variable's place in SRAM.",
        "So an initialised variable costs space twice: once in flash, once in SRAM.",
      ],
      code: { reg: "uint32_t *src = &_sidata;  // in flash\nuint32_t *dst = &_sdata;   // in SRAM\nwhile (dst < &_edata)\n  *dst++ = *src++;" },
    },
    {
      title: "Fill .bss with zeros",
      short: "Zero .bss",
      p: [
        "C promises that a global without a starting value is zero. These variables are grouped in **.bss** and cleared in one loop.",
        "They take no flash at all. Only the start and end of the area are stored.",
      ],
      code: { reg: "dst = &_sbss;\nwhile (dst < &_ebss)\n  *dst++ = 0;" },
    },
    {
      title: "SystemInit, constructors, main",
      short: "Call main",
      p: [
        "`SystemInit()` puts clock settings into a known state, C++ constructors run, and then `main()` is called. The exact order varies a little between firmware versions.",
        "`main()` must never return. There is no operating system to return to, so firmware ends in a `while (1)` loop.",
      ],
    },
    {
      title: "When the stack grows too far",
      short: "Overflow",
      kind: "try",
      p: [
        "The stack grows down while the heap sits below it. Nothing stops them from meeting. When they do, variables change for no visible reason, and usually a HardFault follows.",
        "Drag the slider. Large local arrays such as `char buf[8192]` are the usual cause.",
      ],
      ctl: [{ k: "stack", label: "Stack in use", type: "range", min: 500, max: 19000, step: 100, fmt: (n) => `${n.toLocaleString("en-US")} bytes` }],
      out: (v) => [
        ["SP", `0x${(0x20005000 - v.stack).toString(16).toUpperCase()}`],
        ["Free before the heap", v.stack > FREE ? "none" : `${(FREE - v.stack).toLocaleString("en-US")} bytes`],
        ["Result", v.stack > FREE ? "Memory overwritten" : "Safe"],
      ],
    },
  ],
  quiz: {
    q: "Where does the 10 in `int count = 10;` come from after a power cycle?",
    a: ["It stayed in SRAM", "The startup code copied it from flash", "The compiler writes it when the board is plugged in"],
    ok: 1,
    why: "SRAM is lost at power-off. The initial value lives in flash, and the .data copy loop puts it in place before main() runs.",
  },
};

/* ------------------------------------------------------------------ */
/* 7. Clock tree                                                       */
/* ------------------------------------------------------------------ */

export function clocks(v: Vars) {
  const src = v.src ? 8 : 4;
  const sys = v.mul === 0 ? 8 : src * v.mul;
  const ahb = sys;
  const apb1 = ahb / v.d1;
  const apb2 = ahb;
  const tim = v.d1 === 1 ? apb1 : apb1 * 2;
  return { sys, ahb, apb1, apb2, tim, adc: apb2 / 6 };
}
const FIX: Record<number, Vars> = {
  1: { src: 0, mul: 0, d1: 1 },
  2: { src: 1, mul: 0, d1: 1 },
  3: { src: 1, mul: 9, d1: 2 },
  4: { src: 1, mul: 9, d1: 2 },
  5: { src: 1, mul: 9, d1: 2 },
  6: { src: 1, mul: 9, d1: 2 },
  8: { src: 1, mul: 9, d1: 2 },
};
const mhz = (n: number) => `${Math.round(n * 100) / 100} MHz`;

function ClockScene({ s, t, v }: SceneProps) {
  const cfg = s === 7 ? v : FIX[s] ?? FIX[8];
  const c = clocks(cfg);
  const pll = cfg.mul !== 0;
  const hse = !!cfg.src;
  const sp = (f: number) => (s >= 9 ? 0 : Math.max(0.25, f / 24));
  const over = (f: number, max: number) => f > max;
  const k = loop(t, 3.2);
  const gated = s === 6 && k < 0.45;
  const line = "var(--m-bus)";
  return (
    <>
      <Board x={-330} y={-170} w={660} d={340} h={12} />
      <Box x={-305} y={-130} z={12} w={86} d={66} h={14} m={hse ? "off" : "bus"} label="HSI" sub="8 MHz RC" size={19} subSize={15} hot={s === 1} />
      <Box x={-305} y={40} z={12} w={86} d={66} h={14} m={hse ? "bus" : "off"} label="HSE" sub="8 MHz" size={19} subSize={15} hot={s === 2} />
      <Box x={-288} y={122} z={12} w={52} d={20} h={13} m="metal" r={9} />
      <Silk x={-206} y={132} z={12} text="crystal" size={14} />
      <Trace pts={[[-219, -97], [-170, -97], [-170, -36]]} z={12} c={hse ? "var(--trace)" : line} w={4} flow={hse ? 0 : sp(8)} />
      <Trace pts={[[-219, 73], [-170, 73], [-170, 14]]} z={12} c={hse ? line : "var(--trace)"} w={4} flow={hse ? sp(8) : 0} />
      <Box x={-200} y={-36} z={12} w={84} d={52} h={pll ? 24 : 12} m={pll ? "time" : "off"} label="PLL" sub={pll ? `×${cfg.mul}${hse ? "" : " of 4"}` : "off"} size={18} subSize={15} hot={s === 3} />
      <Trace pts={[[-116, -10], [-76, -10]]} z={12} c={line} w={5} flow={sp(c.sys)} />
      <Box x={-76} y={-42} z={12} w={92} d={64} h={20} m={over(c.sys, 72) ? "red" : "core"} label="SYSCLK" sub={mhz(c.sys)} size={19} subSize={17} hot={s === 3 || over(c.sys, 72)} />
      <Trace pts={[[16, -10], [56, -10], [56, -112], [92, -112]]} z={12} c={line} w={4} flow={sp(c.ahb)} />
      <Trace pts={[[56, -10], [92, -10]]} z={12} c={line} w={4} flow={sp(c.apb1)} />
      <Trace pts={[[56, -10], [56, 92], [92, 92]]} z={12} c={line} w={4} flow={sp(c.apb2)} />
      {([
        ["AHB", c.ahb, 72, -142, "Core, DMA, memory"],
        ["APB1", c.apb1, 36, -40, "TIM2-4, I2C, USART2"],
        ["APB2", c.apb2, 72, 62, "GPIO, ADC, SPI1, USART1"],
      ] as [string, number, number, number, string][]).map(([n, f, max, y, who]) => (
        <g key={n}>
          <Box x={92} y={y} z={12} w={86} d={60} h={16} m={over(f, max) ? "red" : "sram"} label={n} sub={mhz(f)} size={19} subSize={17} hot={s === 4 || over(f, max)} />
          <Trace pts={[[178, y + 30], [204, y + 30]]} z={12} c={gated && n === "APB2" ? "var(--trace)" : line} w={4} flow={gated && n === "APB2" ? 0 : sp(f)} />
          <Box x={204} y={y} z={12} w={108} d={60} h={gated && n === "APB2" ? 6 : 12} m={gated && n === "APB2" ? "off" : "periph"} label={n === "AHB" ? "Core, DMA" : n === "APB1" ? "TIM2, I2C" : "GPIO, ADC"} sub={n === "AHB" ? "memory" : n === "APB1" ? "USART2" : gated ? "no clock" : "SPI1, USART1"} size={17} subSize={15} hot={s === 6 && n === "APB2"} o={s === 5 && n !== "AHB" ? 0.5 : 1} />
          <title>{who}</title>
        </g>
      ))}
      {s === 5 && <Tag at={[258, -142, 24]} dx={34} dy={-40} text="Flash: 2 wait states" sub="above 48 MHz" />}
      {s === 6 && <Tag at={[312, 100, 20]} dx={34} dy={46} text={gated ? "IOPCEN = 0" : "IOPCEN = 1"} sub={gated ? "writes are ignored" : "port C responds"} mono anchor="start" />}
    </>
  );
}

const clock: Lesson = {
  id: "clock-tree",
  title: "The clock tree",
  intro: "Every part of the chip moves in step with a clock. Learn where 72 MHz comes from, and why a peripheral with no clock looks broken.",
  minutes: 8,
  vars: { src: 1, mul: 9, d1: 2 },
  Scene: ClockScene,
  steps: [
    {
      title: "It starts on HSI",
      short: "HSI",
      p: [
        "After reset the chip runs from **HSI**, an 8 MHz oscillator built into the silicon. It needs no outside parts and starts within microseconds.",
        "Its accuracy is about 1% at room temperature and worse at the extremes. That is fine for blinking an LED, risky for serial communication.",
      ],
    },
    {
      title: "A crystal keeps better time",
      short: "HSE",
      p: [
        "The metal can on the board is a quartz crystal. It drives **HSE**, which is accurate to a few tens of parts per million.",
        "USB and CAN need it. Your code turns HSE on, waits for its ready flag, then switches over.",
      ],
      code: { reg: "RCC->CR |= RCC_CR_HSEON;\nwhile (!(RCC->CR & RCC_CR_HSERDY)) { }", hal: "RCC_OscInitTypeDef osc = {0};\nosc.OscillatorType = RCC_OSCILLATORTYPE_HSE;\nosc.HSEState = RCC_HSE_ON;" },
    },
    {
      title: "The PLL multiplies it",
      short: "PLL ×9",
      p: [
        "A crystal at 72 MHz would be awkward, so the **PLL** (phase-locked loop) multiplies the 8 MHz input by 9.",
        "72 MHz is the maximum for this chip. The result is called **SYSCLK**.",
      ],
      code: { reg: "RCC->CFGR |= RCC_CFGR_PLLSRC\n           | RCC_CFGR_PLLMULL9;\nRCC->CR |= RCC_CR_PLLON;", hal: "osc.PLL.PLLState  = RCC_PLL_ON;\nosc.PLL.PLLSource = RCC_PLLSOURCE_HSE;\nosc.PLL.PLLMUL    = RCC_PLL_MUL9;\nHAL_RCC_OscConfig(&osc);" },
    },
    {
      title: "Three buses, three limits",
      short: "Buses",
      p: [
        "SYSCLK feeds the **AHB** bus, which splits into **APB1** and **APB2** through dividers called prescalers.",
        "APB1 may not go above 36 MHz, so it is divided by 2. When an APB prescaler is not 1, the timers on that bus get **twice** the bus clock. TIM2 therefore still counts at 72 MHz.",
      ],
    },
    {
      title: "Flash cannot keep up",
      short: "Wait states",
      kind: "warn",
      p: [
        "Flash needs about 40 ns to answer. At 72 MHz a cycle is 14 ns, so the core must wait two extra cycles. A prefetch buffer hides most of the cost.",
        "Set the wait states **before** raising the clock. Do it afterwards and the core reads garbage and crashes.",
      ],
      code: { reg: "FLASH->ACR = FLASH_ACR_PRFTBE\n           | FLASH_ACR_LATENCY_2;", hal: "HAL_RCC_ClockConfig(&clk, FLASH_LATENCY_2);" },
    },
    {
      title: "Every peripheral starts switched off",
      short: "Clock enable",
      kind: "warn",
      p: [
        "To save power, each peripheral's clock is off after reset. Until you enable it in **RCC**, writes to its registers do nothing and reads return zero.",
        "This is the most common first bug on STM32. If a peripheral seems dead, check its clock first.",
      ],
      code: { reg: "RCC->APB2ENR |= RCC_APB2ENR_IOPCEN;", hal: "__HAL_RCC_GPIOC_CLK_ENABLE();" },
    },
    {
      title: "Build your own clock",
      short: "Tune it",
      kind: "try",
      p: ["Choose a source, a multiplier and the APB1 divider. Anything above its limit turns red. When HSI feeds the PLL it is halved to 4 MHz first, so it can reach 64 MHz at most."],
      ctl: [
        { k: "src", label: "Source", type: "seg", options: [[0, "HSI"], [1, "HSE crystal"]] },
        { k: "mul", label: "PLL", type: "seg", options: [[0, "off"], [2, "×2"], [4, "×4"], [6, "×6"], [9, "×9"], [12, "×12"], [16, "×16"]] },
        { k: "d1", label: "APB1 divider", type: "seg", options: [[1, "÷1"], [2, "÷2"], [4, "÷4"]] },
      ],
      out: (v) => {
        const c = clocks(v);
        return [
          ["SYSCLK (max 72)", mhz(c.sys)],
          ["APB1 (max 36)", mhz(c.apb1)],
          ["Timer clock on APB1", mhz(c.tim)],
          ["ADC clock at ÷6 (max 14)", mhz(c.adc)],
        ];
      },
    },
  ],
  quiz: {
    q: "You configure PC13 as an output, but the LED never changes and CRH reads back as 0. What is the likely cause?",
    a: ["The PLL is set too high", "The GPIOC clock was never enabled", "Flash wait states are missing"],
    ok: 1,
    why: "A peripheral without a clock ignores writes and reads as zero. Set IOPCEN in RCC->APB2ENR first.",
  },
};

/* ------------------------------------------------------------------ */
/* 8. Flash and debug                                                  */
/* ------------------------------------------------------------------ */

const SRC = ["int main(void) {", "  led_init();", "  while (1) {", "    n++;", "    led_toggle();", "  }", "}"];

function DebugScene({ s, t }: SceneProps) {
  const k = loop(t, 6);
  const wires: [string, string, number][] = [
    ["SWDIO", "var(--m-sram)", 0],
    ["SWCLK", "var(--m-bus)", 1],
    ["GND", "var(--m-off)", 2],
    ["3V3", "var(--m-red)", 3],
  ];
  const lost = s === 6;
  const ln = s === 4 ? Math.min(3, Math.floor(k * 9)) : s === 5 ? 3 : -1;
  const usb: V3[] = [[-250, -70, 14], [-250, 40, 14], [-226, 40, 14]];
  const swd: V3[] = [[-120, 46, 20], [-60, 46, 20], [-60, -30, 20], [330, -30, 20], [330, 58, 34], [300, 58, 34]];
  return (
    <>
      <Screen x={-390} y={-120} w={250} h={176}>
        {s === 1 ? (
          <g className="t-mono" fontSize={15} fill="var(--screen-ink)">
            {["main.c", "compile", "link", "main.elf", "main.bin  4.2 KB"].map((l, i) => (
              <text key={l} x={24} y={42 + i * 27} opacity={t * 1.4 > i ? 1 : 0.15} fill={i > 2 ? "var(--m-flash)" : "var(--screen-ink)"}>
                {l}
              </text>
            ))}
          </g>
        ) : s === 5 ? (
          <g className="t-mono" fontSize={15} fill="var(--screen-ink)">
            {[["n", "27"], ["PC", "0x080001A6"], ["SP", "0x20004FE8"], ["GPIOC->ODR", "0x00002000"], ["TIM2->CNT", "0x00001A3F"]].map(([a, b], i) => (
              <g key={a} transform={`translate(20 ${44 + i * 26})`}>
                <text fill="var(--screen-dim)">{a}</text>
                <text x={212} textAnchor="end">{b}</text>
              </g>
            ))}
          </g>
        ) : (
          <g className="t-mono" fontSize={13.5} fill="var(--screen-ink)">
            {SRC.map((l, i) => (
              <g key={i} transform={`translate(28 ${30 + i * 21})`}>
                {i === ln && <rect x={-8} y={-14} width={208} height={20} fill="var(--jumper)" />}
                {i === 3 && s >= 4 && s < 6 && <circle cx={-13} cy={-4} r={5} fill="var(--m-red)" />}
                <text fill={i === ln ? "var(--jumper-ink)" : "var(--screen-ink)"} xmlSpace="preserve">
                  {l}
                </text>
              </g>
            ))}
          </g>
        )}
      </Screen>
      <Trace pts={usb} c="var(--m-dark)" w={6} casing o={s === 1 ? 0.25 : 1} />
      <Box x={-226} y={14} w={106} d={62} h={20} m="core" label="ST-LINK" size={16} shadow r={7} hot={s === 2} />
      <g transform="translate(0 0)">
        <BluePill x={-90} y={24} led={s >= 4 && s < 6 ? (s === 4 ? k < 0.4 && Math.floor(k * 20) % 2 === 0 : false) : false} led2 hotChip={s === 4 && k > 0.4} />
      </g>
      {wires.map(([n, c, i]) => (
        <Trace key={n} pts={swd.map(([a, b, z], j) => (j === 0 || j === 1 ? [a, b - 18 + i * 12, z] : j === 2 || j === 3 ? [a + (j === 3 ? i * 7 : i * 7), b - i * 9, z] : [a + (j === 4 ? i * 7 : -30 + 0), b + 28 + i * 15, z]) as V3)} c={lost && i < 2 ? "var(--m-off)" : c} w={3.4} casing o={s === 1 ? 0.25 : 1} flow={!lost && s > 1 && i < 2 ? (s === 3 || s === 5 ? 1.6 : 0.8) : 0} />
      ))}
      {s === 2 && wires.map(([n, , i]) => <Tag key={n} at={[40 + i * 70, -30 - i * 9, 20]} dx={18 + i * 4} dy={-46 + i * 2} text={n} sub={["PA13", "PA14", "ground", "voltage sense"][i]} size={15} />)}
      {s === 3 &&
        Array.from({ length: 8 }, (_, i) => {
          const er = k > 0.08 + i * 0.03;
          const wr = k > 0.45 + i * 0.05;
          return <Box key={i} x={-150 + i * 62} y={250} w={56} d={52} h={wr ? 20 : er ? 6 : 14} m={wr ? "flash" : er ? "core" : "off"} label={wr ? "new" : er ? "FF" : "old"} size={17} mono shadow />;
        })}
      {s === 3 && <Tag at={[-150, 302, 6]} dx={-20} dy={26} text={k < 0.4 ? "1. erase pages" : "2. write 16 bits at a time"} anchor="middle" />}
      {s === 4 && <Tag at={[60, 149, 18]} dx={-120} dy={76} text={k > 0.4 ? "core halted" : "running"} sub={k > 0.4 ? "at the breakpoint" : undefined} />}
      {lost && <Tag at={[285, 96, 34]} dx={46} dy={104} text="no answer" sub="PA13 is now a GPIO" c="var(--bad)" />}
    </>
  );
}

const debug: Lesson = {
  id: "flash-and-debug",
  title: "Flashing and debugging over SWD",
  intro: "Two wires are enough to load your program, stop it on any line and read every register while the chip is frozen.",
  minutes: 7,
  Scene: DebugScene,
  steps: [
    {
      title: "From C to a binary",
      short: "Build",
      p: [
        "Your PC compiles C into Arm instructions. This is **cross-compiling**: the program is built on one kind of processor for another.",
        "The result is an `.elf` file with code plus debug information, and a `.bin` with just the bytes for flash.",
      ],
      code: { reg: "arm-none-eabi-gcc -mcpu=cortex-m3 -mthumb \\\n  -Os main.c startup.s -T f103c8.ld -o main.elf\narm-none-eabi-objcopy -O binary main.elf main.bin" },
    },
    {
      title: "ST-LINK and four wires",
      short: "ST-LINK",
      p: [
        "The **ST-LINK** adapter turns USB into **SWD** (Serial Wire Debug). It needs a data line, a clock line and ground, plus 3.3 V so it knows the board's voltage.",
        "SWDIO is always PA13 and SWCLK is always PA14. Keep them free.",
      ],
    },
    {
      title: "Erase, then write",
      short: "Program flash",
      p: [
        "Flash bits can only be changed from 1 to 0. To get back to 1, a whole **page** of 1 KB has to be erased, which sets every byte to `0xFF`.",
        "Then the new program is written 16 bits at a time. Each page is rated for at least 10,000 erase cycles.",
      ],
    },
    {
      title: "Stop on a line",
      short: "Breakpoint",
      p: [
        "A breakpoint tells a comparator inside the chip to watch one address. When the core is about to execute it, everything halts.",
        "Cortex-M3 has six of these hardware breakpoints. Interrupts stop too, but timers keep counting unless you freeze them in the debug settings.",
      ],
    },
    {
      title: "Look inside while it is frozen",
      short: "Inspect",
      p: [
        "With the core halted, the debugger can read any address: variables, stack, peripheral registers.",
        "This answers most questions faster than printing. Is the clock enabled? Is the counter moving? Look at the register.",
      ],
    },
    {
      title: "When the board stops answering",
      short: "Locked out",
      kind: "warn",
      p: [
        "If your program uses PA13 or PA14 as normal pins, or enters deep sleep at once, the debugger cannot connect any more.",
        "The chip is not broken. Choose **connect under reset** in your tool, or set BOOT0 to 1 and press reset so your program does not start. Then erase it.",
      ],
    },
  ],
  quiz: {
    q: "Why must a flash page be erased before it is written?",
    a: ["Writing can only change bits from 1 to 0", "To make the write faster", "To protect the bootloader"],
    ok: 0,
    why: "Only an erase returns bits to 1, and an erase works on a whole 1 KB page.",
  },
};

export const startup = [boot, start, clock, debug];
