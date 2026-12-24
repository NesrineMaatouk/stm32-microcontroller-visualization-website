import { Board, Box, Chip, Cyl, Led, Packet, Panel, Silk, Tag, Trace, loop, span, type V2 } from "../iso/kit";
import type { Lesson, SceneProps } from "./types";

/* ------------------------------------------------------------------ */
/* 9. Inside a GPIO pin                                                */
/* ------------------------------------------------------------------ */

const MODES: { n: string; bits: string; use: string; k: "pp" | "od" | "in" | "pu" | "pd" | "an" | "af" }[] = [
  { n: "Analog", bits: "0000", use: "ADC input", k: "an" },
  { n: "Floating input", bits: "0100", use: "Signal that is always driven", k: "in" },
  { n: "Pull-up input", bits: "1000", use: "Button to ground (ODR bit = 1)", k: "pu" },
  { n: "Push-pull output", bits: "0010", use: "LED, 2 MHz edges", k: "pp" },
  { n: "Open-drain output", bits: "0110", use: "Shared line, 2 MHz edges", k: "od" },
  { n: "Alternate push-pull", bits: "1011", use: "SPI, USART TX, 50 MHz edges", k: "af" },
];

function PinScene({ s, t, v }: SceneProps) {
  const k = loop(t, 3.6);
  const mode = s === 8 ? MODES[v.mode].k : (["pp", "pp", "pp", "od", "in", k < 0.5 ? "in" : "pu", "af", "pp", "pp"] as const)[s - 1] ?? "pp";
  const high = s === 2 ? 1 : s === 3 ? 0 : k < 0.5 ? 1 : 0;
  const out = mode === "pp" || mode === "od" || mode === "af";
  const pOn = (mode === "pp" || mode === "af") && !!high && s !== 1;
  const nOn = out && !high && s !== 1;
  const ext = mode === "od";
  const pu = mode === "pu";
  const noise = mode === "in" && s === 6;
  const noisy = noise && Math.floor(t * 11 + Math.sin(t * 23) * 2) % 2 === 0;
  const level = mode === "an" ? -1 : out ? (nOn ? 0 : 1) : pu ? 1 : s === 5 ? (k < 0.5 ? 1 : 0) : noisy ? 1 : 0;
  const volts = s === 1 ? "" : mode === "an" ? "1.21 V" : noise ? `${(1.65 + Math.sin(t * 17) * 0.9 + Math.sin(t * 41) * 0.5).toFixed(1)} V` : level ? "3.3 V" : "0 V";
  const wire = level === 1 ? "var(--m-red)" : level === 0 ? "var(--m-sram)" : "var(--m-periph)";
  const input = !out && mode !== "an";
  const lit = s === 1;
  return (
    <>
      <Board x={-270} y={-170} w={480} d={340} h={12} name="one GPIO pin, inside the chip" />
      {/* supply rails */}
      <Trace pts={[[-30, -142], [190, -142]]} z={12} c="var(--m-red)" w={7} casing />
      <Silk x={-52} y={-142} z={12} text="3.3 V" size={16} anchor="end" />
      <Trace pts={[[-30, 128], [190, 128]]} z={12} c="var(--m-sram)" w={7} casing />
      <Silk x={-52} y={128} z={12} text="0 V" size={16} anchor="end" />
      {/* branches */}
      <Trace pts={[[20, -142], [20, -100]]} z={12} c={pOn ? "var(--m-red)" : "var(--trace)"} w={5} flow={pOn ? 1 : 0} />
      <Trace pts={[[20, -44], [20, 0]]} z={12} c={pOn ? "var(--m-red)" : "var(--trace)"} w={5} flow={pOn ? 1 : 0} />
      <Trace pts={[[20, 0], [20, 30]]} z={12} c={nOn ? "var(--m-sram)" : "var(--trace)"} w={5} flow={nOn ? 1 : 0} />
      <Trace pts={[[20, 86], [20, 128]]} z={12} c={nOn ? "var(--m-sram)" : "var(--trace)"} w={5} flow={nOn ? 1 : 0} />
      <Box x={-14} y={-100} z={12} w={68} d={56} h={pOn ? 8 : 24} m={mode === "od" ? "off" : pOn ? "red" : "core"} label="P-MOS" sub={pOn ? "on" : "off"} size={15} hot={lit || pOn} o={!out ? 0.55 : 1} />
      <Box x={-14} y={30} z={12} w={68} d={56} h={nOn ? 8 : 24} m={nOn ? "sram" : "core"} label="N-MOS" sub={nOn ? "on" : "off"} size={15} hot={lit || nOn} o={!out ? 0.55 : 1} />
      {/* pull-up */}
      <Trace pts={[[104, -142], [104, -96]]} z={12} c={pu ? "var(--m-red)" : "var(--trace)"} w={3.5} flow={pu ? 0.6 : 0} />
      <Trace pts={[[104, -38], [104, 0]]} z={12} c={pu ? "var(--m-red)" : "var(--trace)"} w={3.5} flow={pu ? 0.6 : 0} />
      <Box x={90} y={-96} z={12} w={28} d={58} h={14} m={pu ? "flash" : "off"} label="40k" size={13} dir="y" o={pu ? 1 : 0.6} hot={pu} />
      <Trace pts={[[104, 0], [104, 34]]} z={12} w={3.5} />
      <Trace pts={[[104, 92], [104, 128]]} z={12} w={3.5} />
      <Box x={90} y={34} z={12} w={28} d={58} h={14} m="off" label="40k" size={13} dir="y" o={0.6} />
      {/* node to pad */}
      <Trace pts={[[-78, 0], [20, 0]]} z={12} c={input ? wire : "var(--trace)"} w={4} flow={input ? -1 : 0} />
      <Trace pts={[[20, 0], [196, 0]]} z={12} c={s === 1 ? "var(--trace)" : wire} w={6} />
      {/* logic */}
      <Box x={-132} y={-26} z={12} w={56} d={52} h={14} m={input ? "time" : "off"} label="Trigger" size={13} o={input ? 1 : 0.6} hot={s === 5} />
      <Trace pts={[[-132, 0], [-178, 0]]} z={12} c={input ? wire : "var(--trace)"} w={3.5} flow={input ? 1 : 0} />
      <Box x={-250} y={-30} z={12} w={72} d={60} h={16} m={input ? "bus" : "off"} label="IDR" sub={input ? `${level}` : "–"} size={17} subSize={19} mono o={input ? 1 : 0.6} />
      <Box x={-250} y={-126} z={12} w={72} d={60} h={16} m={mode === "af" ? "periph" : out ? "bus" : "off"} label={mode === "af" ? "USART" : "ODR"} sub={out && s !== 1 ? `${high}` : "–"} size={17} subSize={19} mono o={out ? 1 : 0.6} hot={s === 7} />
      <Trace pts={[[-178, -96], [-74, -96], [-74, -72], [-14, -72]]} z={12} c={out ? "var(--m-bus)" : "var(--trace)"} w={3} />
      <Trace pts={[[-74, -72], [-54, -72], [-54, 58], [-14, 58]]} z={12} c={out ? "var(--m-bus)" : "var(--trace)"} w={3} />
      {/* pad and outside world */}
      <Box x={196} y={-24} z={12} w={48} d={48} h={10} m="gold" label="PAD" size={14} hot={lit} />
      <Tag at={[232, -20, 24]} dx={30} dy={-44} text={volts} sub="at the pin" size={19} mono o={volts ? 1 : 0} />
      {ext && (
        <>
          <Trace pts={[[244, 0, 14], [300, 0, 14], [300, -60, 14]]} c={level ? "var(--m-red)" : "var(--m-sram)"} w={4} casing />
          <Box x={286} y={-118} w={28} d={58} h={16} m="flash" label="4.7k" size={13} dir="y" shadow />
          <Tag at={[300, -118, 16]} dx={16} dy={-34} text="3.3 V" sub="external pull-up" />
        </>
      )}
      {s === 5 && (
        <>
          <Trace pts={[[244, 0, 14], [320, 0, 14]]} c={wire} w={4} casing flow={-1} />
          <Box x={318} y={-26} w={58} d={52} h={20} m={k < 0.5 ? "red" : "sram"} label={k < 0.5 ? "3.3" : "0"} size={18} shadow />
        </>
      )}
      {noise && <Tag at={[244, 14, 14]} dx={26} dy={44} text="nothing connected" sub="picks up mains hum" />}
    </>
  );
}

const pin: Lesson = {
  id: "gpio-pin",
  title: "Inside a GPIO pin",
  intro: "Behind every pin sit two switches, two weak resistors and a trigger. Each GPIO mode is just a different combination of them.",
  minutes: 8,
  vars: { mode: 3 },
  Scene: PinScene,
  steps: [
    {
      title: "Two switches and a pad",
      short: "Parts",
      p: [
        "The gold **pad** is where the pin meets the outside. One transistor can connect it to 3.3 V, another can connect it to 0 V.",
        "Your output bit decides which of the two is on. The two must never conduct together, and the hardware makes sure of that.",
      ],
    },
    {
      title: "Output high",
      short: "High",
      p: [
        "Write a 1 and the upper transistor (P-MOS) turns on. Current can flow from the 3.3 V rail out through the pin.",
        "This is **push-pull**: the pin actively pushes up and pulls down. A pin can handle 25 mA at the very most, and all pins together 150 mA.",
      ],
      code: { reg: "GPIOA->BSRR = 1 << 5;", hal: "HAL_GPIO_WritePin(GPIOA,\n    GPIO_PIN_5, GPIO_PIN_SET);" },
    },
    {
      title: "Output low",
      short: "Low",
      p: [
        "Write a 0 and the lower transistor (N-MOS) connects the pad to ground. Current can now flow **into** the pin.",
        "“Low” is not the same as “off”. The pin is firmly held at 0 V.",
      ],
      code: { reg: "GPIOA->BRR = 1 << 5;", hal: "HAL_GPIO_WritePin(GPIOA,\n    GPIO_PIN_5, GPIO_PIN_RESET);" },
    },
    {
      title: "Open-drain: only pulls down",
      short: "Open-drain",
      p: [
        "In **open-drain** mode the upper transistor is never used. The pin can pull the line low or let go of it. A resistor outside brings it back up.",
        "Several chips can then share one wire without fighting, since nobody ever drives it high. I2C depends on this.",
      ],
    },
    {
      title: "Input: both switches off",
      short: "Input",
      p: [
        "As an input the pin lets go of the pad and only listens. A **Schmitt trigger** turns the voltage into a clean 0 or 1, which you read from IDR.",
        "It switches up and down at different voltages, so a slow or slightly noisy signal does not flicker.",
      ],
      code: { reg: "if (GPIOA->IDR & (1 << 0)) { /* high */ }", hal: "if (HAL_GPIO_ReadPin(GPIOA, GPIO_PIN_0)\n    == GPIO_PIN_SET) { /* high */ }" },
    },
    {
      title: "An unconnected input is random",
      short: "Floating",
      kind: "warn",
      p: [
        "With nothing attached, the pad drifts and picks up noise from anything nearby, including your finger. IDR flips between 0 and 1.",
        "The fix is a built-in **pull-up** or **pull-down** of about 40 kΩ. It is weak enough to be overruled by any real signal.",
      ],
    },
    {
      title: "Hand the pin to a peripheral",
      short: "Alternate",
      p: [
        "In **alternate function** mode the output no longer comes from ODR. A peripheral such as a USART or timer drives the switches instead.",
        "On the F103 each peripheral has fixed pins with a few remap options. Newer families let you pick from up to 16 functions per pin.",
      ],
    },
    {
      title: "Four bits choose the mode",
      short: "Modes",
      kind: "try",
      p: [
        "On the F103 each pin gets four bits: two **CNF** bits for the type and two **MODE** bits for direction and speed. Pins 0–7 are in CRL, 8–15 in CRH.",
        "Newer STM32 families use separate registers (MODER, OTYPER, PUPDR) for the same choices.",
      ],
      ctl: [{ k: "mode", label: "Mode", type: "seg", options: MODES.map((m, i) => [i, m.n] as [number, string]) }],
      out: (v) => [
        ["CNF bits", MODES[v.mode].bits.slice(0, 2)],
        ["MODE bits", MODES[v.mode].bits.slice(2)],
        ["As hex", `0x${parseInt(MODES[v.mode].bits, 2).toString(16).toUpperCase()}`],
        ["Typical use", MODES[v.mode].use],
      ],
    },
  ],
  quiz: {
    q: "Two chips share one signal wire and either may pull it low. Which output mode is safe?",
    a: ["Push-pull", "Open-drain with a pull-up resistor", "Analog"],
    ok: 1,
    why: "With push-pull, one chip driving high while the other drives low is a short circuit. Open-drain outputs only ever pull down.",
  },
};

/* ------------------------------------------------------------------ */
/* 10. Blink                                                           */
/* ------------------------------------------------------------------ */

function BlinkScene({ s, t }: SceneProps) {
  const k = loop(t, 3);
  const clk = s > 2 || (s === 2 && t > 1);
  const cfg = s > 3 || (s === 3 && t > 1);
  const drive = s >= 4;
  const low = s === 4 ? k < 0.55 : s >= 5 ? k < 0.5 : false;
  const lit = drive && low;
  const crh = ["4", "4", cfg ? "2" : "4", "4", "4", "4", "4", "4"];
  return (
    <>
      <Board x={-300} y={-170} w={600} d={340} h={12} />
      <Box x={-280} y={-150} z={12} w={330} d={300} h={12} m="chip" r={8} />
      <Silk x={-262} y={132} z={24} text="inside the STM32" size={14} anchor="start" />
      <Box x={-262} y={-132} z={24} w={92} d={76} h={18} m="core" label="Core" sub={s === 6 ? "busy waiting" : "running"} size={18} subSize={13} hot={s === 6} />
      <Trace pts={[[-170, -94], [-134, -94]]} z={24} c="var(--m-bus)" w={4} flow={s >= 2 ? 1 : 0} />
      <Trace pts={[[-216, -56], [-216, 10], [-190, 10]]} z={24} c="var(--m-bus)" w={4} flow={s >= 3 ? 1 : 0} />
      <Box x={-134} y={-132} z={24} w={160} d={76} h={16} m={clk ? "time" : "off"} label="RCC" sub={`IOPCEN = ${clk ? 1 : 0}`} size={18} subSize={15} hot={s === 2} />
      <Trace pts={[[-54, -56], [-54, -26]]} z={24} c={clk ? "var(--m-time)" : "var(--trace)"} w={4} flow={clk ? 1.4 : 0} />
      <Box x={-190} y={-26} z={24} w={220} d={140} h={10} m={clk ? "board" : "off"} label="" />
      <Silk x={-178} y={-13} z={34} text={clk ? "GPIOC" : "GPIOC, no clock"} size={15} anchor="start" />
      {crh.map((c, i) => (
        <Box key={i} x={-182 + i * 26} y={16} z={34} w={24} d={30} h={i === 2 && cfg ? 16 : 8} m={i === 2 && cfg ? "bus" : "core"} label={c} size={17} mono hot={s === 3 && i === 2} o={clk ? 1 : 0.5} />
      ))}
      <Silk x={-80} y={57} z={34} text="CRH, one digit per pin 15…8" size={13} />
      <Box x={-182} y={76} z={34} w={94} d={33} h={10} m={drive ? "bus" : "core"} label="BSRR" size={16} mono hot={s === 4 || s === 5} o={clk ? 1 : 0.5} />
      <Box x={-76} y={76} z={34} w={98} d={33} h={10} m={cfg ? (low ? "sram" : "red") : "core"} label={`ODR13=${low ? 0 : drive ? 1 : 0}`} size={14.5} mono o={clk ? 1 : 0.5} />
      {/* outside */}
      <Trace pts={[[22, 90, 34], [66, 85, 14], [120, 85, 12]]} z={12} c={lit ? "var(--m-sram)" : drive ? "var(--m-red)" : "var(--trace)"} w={5} flow={lit ? -1 : 0} />
      <Box x={108} y={70} z={12} w={36} d={30} h={8} m="gold" label="PC13" size={11.5} hot={s === 1} />
      <Trace pts={[[144, 85], [200, 85], [200, 40]]} z={12} c={lit ? "var(--m-sram)" : "var(--trace)"} w={5} flow={lit ? -1 : 0} />
      <Trace pts={[[200, 10], [200, -30]]} z={12} c={lit ? "var(--m-red)" : "var(--trace)"} w={5} flow={lit ? -1 : 0} />
      <Led x={200} y={24} z={12} on={lit} c="green" r={15} />
      <Box x={184} y={-82} z={12} w={32} d={52} h={12} m="flash" label="1k" size={15} dir="y" />
      <Trace pts={[[200, -82], [200, -134]]} z={12} c="var(--m-red)" w={5} flow={lit ? -1 : 0} />
      <Silk x={200} y={-148} z={12} text="3.3 V" size={16} />
      <Tag at={[212, 30, 22]} dx={104} dy={70} text={lit ? "LED on" : "LED off"} sub={drive ? (low ? "pin low, current flows" : "both ends at 3.3 V") : "pin not driven"} />
      {s === 2 && <Packet pts={[[-216, -94, 46], [-60, -94, 44]]} k={span(t, 0.1, 1)} label="bit 4" m="time" size={15} />}
      {s === 3 && <Packet pts={[[-216, -60, 46], [-216, 10, 46], [-118, 24, 54]]} k={span(t, 0.1, 1)} label="0010" m="bus" size={15} />}
      {(s === 4 || s === 5) && <Packet pts={[[-216, -60, 46], [-216, 85, 46], [-136, 85, 50]]} k={s === 4 ? span(k, 0.55, 0.78) : span(k, k < 0.5 ? 0.02 : 0.52, k < 0.5 ? 0.24 : 0.74)} label={(s === 4 ? false : k < 0.5) ? "reset" : "set"} m="bus" size={15} />}
      {s === 6 && <Tag at={[-216, -132, 42]} dx={-40} dy={-34} text={`${(5000000 - Math.floor((t % 1.5) * 3300000)).toLocaleString("en-US")}`} sub="counting down, nothing else" mono anchor="middle" />}
    </>
  );
}

const blink: Lesson = {
  id: "blink",
  title: "Blink, one register at a time",
  intro: "The “hello world” of hardware takes three register writes. Follow each one from the core to the light.",
  minutes: 7,
  Scene: BlinkScene,
  steps: [
    {
      title: "Start with the circuit",
      short: "Circuit",
      p: [
        "On the Blue Pill, the green LED sits between 3.3 V and pin **PC13**, with a resistor in line.",
        "So it lights when the pin is **low**. When the pin is high, both ends are at 3.3 V and no current flows. This is called active-low.",
      ],
    },
    {
      title: "1. Give port C a clock",
      short: "Clock",
      p: ["GPIO port C is asleep after reset. Setting bit 4 (IOPCEN) of `RCC->APB2ENR` switches its clock on. Without this line, nothing that follows has any effect."],
      code: { reg: "RCC->APB2ENR |= RCC_APB2ENR_IOPCEN;", hal: "__HAL_RCC_GPIOC_CLK_ENABLE();" },
    },
    {
      title: "2. Make PC13 an output",
      short: "Mode",
      p: [
        "Every pin starts as a floating input, which is the digit 4 in the mode register. Pin 13 is the third digit from the left in **CRH**.",
        "We clear those four bits and write `0010`: push-pull output with 2 MHz edges.",
      ],
      code: {
        reg: "// clear pin 13\nGPIOC->CRH &= ~(0xF << 20);\n// output, 2 MHz\nGPIOC->CRH |=  (0x2 << 20);",
        hal: "GPIO_InitTypeDef g = {0};\ng.Pin   = GPIO_PIN_13;\ng.Mode  = GPIO_MODE_OUTPUT_PP;\ng.Speed = GPIO_SPEED_FREQ_LOW;\nHAL_GPIO_Init(GPIOC, &g);",
      },
    },
    {
      title: "3. Drive it",
      short: "Drive",
      p: [
        "The output bit is 0 after reset, so the LED lights as soon as the pin becomes an output. Setting the bit turns it off.",
        "Watch the current: it flows from 3.3 V through the LED and **into** the pin.",
      ],
      code: { reg: "// high: off\nGPIOC->BSRR = 1 << 13;\nGPIOC->BSRR = 1 << (13 + 16); // low: on", hal: "HAL_GPIO_WritePin(GPIOC,\n    GPIO_PIN_13, GPIO_PIN_SET);   // off\nHAL_GPIO_WritePin(GPIOC,\n    GPIO_PIN_13, GPIO_PIN_RESET); // on" },
    },
    {
      title: "Repeat forever",
      short: "Loop",
      p: ["Flip the pin, wait, flip it again. Without the wait it would toggle more than a million times per second and look half-bright."],
      code: { reg: "while (1) {\n  GPIOC->ODR ^= 1 << 13;\n  for (volatile int i = 0; i < 500000; i++) { }\n}", hal: "while (1) {\n  HAL_GPIO_TogglePin(GPIOC, GPIO_PIN_13);\n  HAL_Delay(500);\n}" },
      lab: "blink-registers",
    },
    {
      title: "Waiting is not working",
      short: "Busy wait",
      kind: "warn",
      p: [
        "While it counts, the core can do nothing else. A button press in that half second goes unnoticed.",
        "The length also depends on compiler settings and wait states. The chapters on interrupts and timers show how to wait without blocking.",
      ],
    },
  ],
  quiz: {
    q: "The LED on PC13 is active-low. What turns it on?",
    a: ["`GPIOC->BSRR = 1 << 13`", "`GPIOC->BSRR = 1 << 29`", "`GPIOC->IDR = 0`"],
    ok: 1,
    why: "Bit 29 is 13 + 16, in the reset half of BSRR. It drives PC13 low, which lets current flow through the LED.",
  },
};

/* ------------------------------------------------------------------ */
/* 11. Button and debounce                                             */
/* ------------------------------------------------------------------ */

/** contact level (1 = open) over milliseconds, with bounce after 10 ms and release at 60 ms */
const EDGES = [10, 10.9, 11.6, 13.1, 13.7, 15.6, 16.1, 60, 60.7, 61.5, 62.8, 63.4];
const levelAt = (ms: number) => (EDGES.filter((e) => e <= ms).length % 2 ? 0 : 1);
function counted(db: number) {
  let last = 1;
  let n = 0;
  let quietUntil = -1;
  for (let ms = 0; ms < 90; ms += 0.1) {
    const l = levelAt(ms);
    if (ms >= quietUntil && l !== last) {
      last = l;
      if (l === 0) n++;
      quietUntil = ms + db;
    }
  }
  return n;
}
const contactPath = (x0: number, y0: number, pxPerMs: number, amp: number, max = 86) => {
  let l = 1;
  let d = `M${x0} ${y0 - amp}`;
  EDGES.forEach((e) => {
    d += `L${x0 + e * pxPerMs} ${y0 - l * amp}`;
    l = 1 - l;
    d += `L${x0 + e * pxPerMs} ${y0 - l * amp}`;
  });
  return d + `L${x0 + max * pxPerMs} ${y0 - l * amp}`;
};

function ButtonScene({ s, t, v }: SceneProps) {
  const period = 5;
  const ms = ((t % period) / period) * 100 - 6;
  const down = s <= 2 ? loop(t, 3) > 0.5 : ms > 10 && ms < 62;
  const lvl = s <= 2 ? (down ? 0 : 1) : levelAt(ms);
  const scope = s >= 3;
  const rc = s === 5;
  const db = s === 6 ? v.db : s === 4 ? 20 : 0;
  const total = counted(db);
  const sofar = s < 3 ? 0 : s === 5 ? (ms > 16 ? 1 : 0) : db ? (ms > 10 ? total : 0) : EDGES.slice(0, 7).filter((e, i) => e <= ms && i % 2 === 0).length;
  const px = 4.1;
  const x0 = 26;
  const wireC = lvl ? "var(--m-red)" : "var(--m-sram)";
  const ry = (m: number) => {
    // RC filtered voltage, tau about 3 ms
    let val = 1;
    for (let q = 0; q < m; q += 0.25) val += (levelAt(q) - val) * (0.25 / 3);
    return val;
  };
  const pathRC = rc ? Array.from({ length: 172 }, (_, i) => i / 2).map((m, i) => `${i ? "L" : "M"}${x0 + m * px} ${150 - ry(m) * 74}`).join("") : "";
  const pts: V2[] = [[-120, 70], [40, 70], [40, 20], [86, 20]];
  return (
    <>
      <Board x={-250} y={-60} w={470} d={210} h={12} />
      <Silk x={-120} y={-44} z={12} text="3.3 V" size={15} />
      <Trace pts={[[-120, -32], [-120, -12]]} z={12} c="var(--m-red)" w={4} />
      <Box x={-134} y={-12} z={12} w={28} d={50} h={12} m="flash" label="40k" size={13} dir="y" hot={s === 1} />
      <Trace pts={[[-120, 38], [-120, 70]]} z={12} c={wireC} w={4} />
      <Trace pts={pts} z={12} c={wireC} w={5} flow={lvl ? 0 : -0.6} />
      <Trace pts={[[-120, 70], [-186, 70]]} z={12} c={wireC} w={5} />
      <Box x={-234} y={46} z={12} w={54} d={54} h={12} m="metal" r={6} />
      <Cyl x={-207} y={73} z={24} r={17} h={down ? 5 : 16} m="red" ms={90} />
      <Trace pts={[[-207, 100], [-207, 124]]} z={12} c="var(--m-sram)" w={4} />
      <Silk x={-207} y={135} z={12} text="0 V" size={15} />
      {rc && (
        <>
          <Trace pts={[[-40, 70], [-40, 92]]} z={12} c={wireC} w={4} />
          <Cyl x={-40} y={102} z={12} r={11} h={22} m="flash" />
          <Tag at={[-40, 108, 24]} dx={-8} dy={52} text="100 nF" sub="and a resistor" />
        </>
      )}
      <Chip x={92} y={-24} z={12} w={96} d={96} h={16} pins={7} label="PA0" sub={`reads ${rc ? (ry(ms) > 0.5 ? 1 : 0) : lvl}`} size={20} subSize={17} hot={s === 2} dot={false} />
      {scope && (
        <Panel x={-250} y={-150} z={0} w={400} h={190} title={rc ? "PA0 with a filter" : "PA0"}>
          <path d={contactPath(x0, 150, px, 74)} fill="none" stroke="var(--m-bus)" strokeWidth={rc ? 1.6 : 3} opacity={rc ? 0.4 : 1} />
          {rc && <path d={pathRC} fill="none" stroke="var(--m-sram)" strokeWidth={3} />}
          {rc && <path d={`M${x0} 113H378`} stroke="var(--screen-dim)" strokeDasharray="3 5" />}
          {db > 0 &&
            (() => {
              const starts = [10, 60];
              return starts.map((a) => <rect key={a} x={x0 + a * px} y={66} width={Math.min(db, 86 - a) * px} height={92} fill="var(--m-time)" opacity={0.25} />);
            })()}
          <path d={`M${x0 + Math.max(0, Math.min(86, ms)) * px} 50V160`} stroke="var(--screen-ink)" strokeWidth={1.5} />
          <text x={x0} y={176} fontSize={13} className="t-sans" fill="var(--screen-dim)">0 ms</text>
          <text x={x0 + 60 * px} y={176} fontSize={13} className="t-sans" fill="var(--screen-dim)" textAnchor="middle">60 ms</text>
        </Panel>
      )}
      {scope && <Box x={236} y={-30} w={96} d={96} h={26} m={(ms > 17 ? total : sofar) > 1 && !rc ? "red" : "time"} label={`${s === 6 || s === 4 ? sofar : sofar}`} sub={sofar === 1 ? "press" : "presses"} size={40} subSize={15} shadow />}
      {s <= 2 && <Tag at={[-207, 73, 40]} dx={-30} dy={-56} text={down ? "pressed" : "released"} anchor="middle" />}
    </>
  );
}

const button: Lesson = {
  id: "button-debounce",
  title: "Reading a button that bounces",
  intro: "A button looks like the simplest input there is. Then one press counts as four. Here is what the metal really does.",
  minutes: 7,
  vars: { db: 0 },
  Scene: ButtonScene,
  steps: [
    {
      title: "Pull-up and a switch to ground",
      short: "Circuit",
      p: [
        "While the button is open, the pull-up resistor holds PA0 at 3.3 V. Pressing it connects the pin straight to 0 V.",
        "So a pressed button reads as **0**. The internal pull-up saves you a part.",
      ],
      code: { reg: "GPIOA->CRL &= ~(0xF << 0);\n// input with pull\nGPIOA->CRL |=  (0x8 << 0);\n// choose pull-up\nGPIOA->ODR |=  (1 << 0);", hal: "g.Pin  = GPIO_PIN_0;\ng.Mode = GPIO_MODE_INPUT;\ng.Pull = GPIO_PULLUP;\nHAL_GPIO_Init(GPIOA, &g);" },
    },
    {
      title: "Read the bit",
      short: "Read",
      p: ["Bit 0 of **IDR** follows the pin. Compare with zero to test for “pressed”. To react once per press, look for the change from 1 to 0 instead of the level."],
      code: { reg: "uint32_t now = GPIOA->IDR & 1;\nif (last == 1 && now == 0) presses++;\nlast = now;", hal: "GPIO_PinState now =\n  HAL_GPIO_ReadPin(GPIOA, GPIO_PIN_0);\nif (last == GPIO_PIN_SET &&\n    now == GPIO_PIN_RESET) presses++;\nlast = now;" },
    },
    {
      title: "The contacts bounce",
      short: "Bounce",
      kind: "warn",
      p: [
        "Two pieces of metal hit each other and spring apart several times before they settle. That takes a few milliseconds.",
        "Your finger does not notice. A core that checks millions of times per second counts every bounce as a press.",
      ],
    },
    {
      title: "Debounce in software",
      short: "Software",
      p: [
        "Accept the first change, then ignore the pin for about 20 ms. The bounces fall inside the quiet time and are never seen.",
        "Release bounces too, so the same rule applies in both directions.",
      ],
      code: { reg: "if (now != last && ms - t_change > 20) {\n  t_change = ms;\n  last = now;\n  if (now == 0) presses++;\n}" },
    },
    {
      title: "Or debounce in hardware",
      short: "Hardware",
      p: [
        "A capacitor across the button cannot change its voltage at once. The bounces are smoothed into one slow ramp.",
        "The Schmitt trigger in the pin turns that ramp into a single clean edge. This costs two parts but no code.",
      ],
    },
    {
      title: "How long is long enough?",
      short: "Tune it",
      kind: "try",
      p: ["Change the quiet time and see how many presses are counted for one real press. Too short lets bounces through. Too long and fast double presses are missed."],
      ctl: [{ k: "db", label: "Quiet time", type: "range", min: 0, max: 40, fmt: (n) => `${n} ms` }],
      out: (v) => {
        const n = counted(v.db);
        return [
          ["Real presses", "1"],
          ["Counted", `${n}`],
          ["Verdict", n === 1 ? "Correct" : `${n - 1} false ${n === 2 ? "press" : "presses"}`],
        ];
      },
    },
  ],
  quiz: {
    q: "A button connects PA0 to ground and the pull-up is on. What does IDR bit 0 read while it is pressed?",
    a: ["0", "1", "It floats"],
    ok: 0,
    why: "The switch pulls the pin to 0 V much more strongly than the 40 kΩ pull-up holds it high.",
  },
};

export const pins = [pin, blink, button];
