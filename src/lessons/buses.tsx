import { Board, Box, Chip, Packet, Panel, Silk, Tag, Trace, clamp, loop, span, wave, type Mat, type V3 } from "../iso/kit";
import type { Lesson, SceneProps } from "./types";

const bin = (n: number, w = 8) => n.toString(2).padStart(w, "0");

/* ------------------------------------------------------------------ */
/* 21. UART                                                            */
/* ------------------------------------------------------------------ */

const CH = [65, 85, 53, 63];

function UartScene({ s, t, v }: SceneProps) {
  const ch = s === 6 ? CH[v.ch] : 65;
  const bits = [0, ...Array.from({ length: 8 }, (_, i) => (ch >> i) & 1), 1];
  const T = 6;
  const k = loop(t, T);
  const line = [1, 1, ...bits, 1, 1];
  const n = line.length;
  const pos = k * n;
  const cur = clamp(Math.floor(pos), 0, n - 1);
  const lvl = line[cur];
  const x0 = 24;
  const bw = 30;
  const names = ["", "", "start", "0", "1", "2", "3", "4", "5", "6", "7", "stop", "", ""];
  const off = s === 5;
  const rate = off ? 1.12 : 1;
  const got: number[] = [];
  for (let i = 1; i <= 8; i++) {
    const at = 2 + (i + 0.5) * rate;
    got.push(line[Math.min(n - 1, Math.floor(at))]);
  }
  const seen = got.filter((_, i) => pos > 2 + (i + 1.5) * rate);
  const done = pos > 2 + 9.5 * rate;
  const code = got.reduce((a, b, i) => a | (b << i), 0);
  const chr = code >= 32 && code < 127 ? String.fromCharCode(code) : `0x${code.toString(16).toUpperCase()}`;
  const txw: V3[] = [[-134, 74, 20], [-60, 74, 20], [60, 104, 20], [150, 104, 20]];
  const rxw: V3[] = [[-134, 114, 20], [-60, 114, 20], [60, 64, 20], [150, 64, 20]];
  return (
    <>
      <Panel x={-250} y={-130} w={460} h={170} depth={14} title={s === 1 ? "TX line" : `Sending “${String.fromCharCode(ch)}” = 0x${ch.toString(16).toUpperCase()}`}>
        <path d={wave(line, x0, 124, bw, 62)} fill="none" stroke="var(--m-bus)" strokeWidth={3.2} strokeLinejoin="round" />
        {s >= 2 && names.map((q, i) => <text key={i} x={x0 + (i + 0.5) * bw} y={149} fontSize={13.5} textAnchor="middle" className="t-sans" fill={i === cur ? "var(--m-bus)" : "var(--screen-dim)"}>{q}</text>)}
        {(s === 4 || s === 5) &&
          Array.from({ length: 9 }, (_, i) => {
            const at = 2 + (i + 0.5) * rate;
            const good = Math.floor(at) === i + 2;
            return at < pos && <path key={i} d={`M${x0 + at * bw} 50V132`} stroke={good ? "var(--m-sram)" : "var(--m-red)"} strokeWidth={2.4} />;
          })}
        <path d={`M${x0 + pos * bw} 40V134`} stroke="var(--screen-ink)" strokeWidth={1.4} />
      </Panel>
      <Board x={-300} y={10} w={150} d={150} h={12} />
      <Chip x={-278} y={36} z={12} w={90} d={90} h={14} pins={6} label="STM32" sub="USART1" size={18} subSize={14} dot={false} />
      <Box x={-166} y={60} z={12} w={30} d={28} h={10} m="gold" label="TX" size={13} hot={s === 1} />
      <Box x={-166} y={100} z={12} w={30} d={28} h={10} m="gold" label="RX" size={13} hot={s === 1} />
      <Trace pts={rxw} c="var(--m-sram)" w={5} casing o={0.95} />
      <Trace pts={txw} c={lvl ? "var(--m-bus)" : "var(--m-off)"} w={6} casing />
      <Trace pts={[[-150, 150, 6], [150, 150, 6]]} c="var(--m-dark)" w={5} casing />
      <Silk x={0} y={168} z={0} text="ground" size={15} c="var(--ink-2)" />
      <Board x={150} y={10} w={160} d={150} h={12} m="paper" holes={false} />
      <Box x={154} y={50} z={12} w={30} d={28} h={10} m="gold" label="TX" size={13} hot={s === 1} />
      <Box x={154} y={90} z={12} w={30} d={28} h={10} m="gold" label="RX" size={13} hot={s === 1} />
      <Box x={196} y={36} z={12} w={100} d={96} h={18} m={off && done ? "red" : "core"} label={s === 1 ? "PC" : done ? chr : `${seen.join("")}`} sub={s === 1 ? undefined : done ? "received" : "reading"} size={s === 1 || done ? 34 : 15} subSize={14} mono />
      <Packet pts={txw} k={s === 1 ? loop(t, 2) : s === 2 || s === 6 ? span(pos % 1, 0.05, 0.95) : -1} label={s === 1 ? "data" : `${lvl}`} m="bus" size={16} />
      {s === 3 && <Tag at={[-230, 36, 26]} dx={-50} dy={-40} text="BRR = 0x271" sub="72 MHz ÷ 625" mono anchor="middle" />}
      {s === 3 && <Tag at={[250, 36, 30]} dx={50} dy={-50} text="115,200 baud" sub="must match" anchor="middle" />}
    </>
  );
}

const uart: Lesson = {
  id: "uart",
  title: "UART: two wires and an agreement",
  intro: "The oldest serial link is still the easiest way to print from your board. There is no clock wire, so both sides must agree on the speed.",
  minutes: 7,
  vars: { ch: 0 },
  Scene: UartScene,
  steps: [
    {
      title: "TX goes to RX",
      short: "Wires",
      p: [
        "Each side has a transmit pin and a receive pin, and the wires **cross**: TX to RX in both directions. Ground must be connected too.",
        "On the Blue Pill, USART1 uses PA9 for TX and PA10 for RX. Use a 3.3 V adapter on the PC side.",
      ],
    },
    {
      title: "One byte, ten bits",
      short: "Frame",
      p: [
        "The idle line is high. A low **start bit** announces a byte, then eight data bits follow with the lowest bit first, then a high **stop bit**.",
        "The letter A is `0x41`, or 0100 0001. On the wire it appears as 1 0 0 0 0 0 1 0.",
      ],
      code: { reg: "while (!(USART1->SR & USART_SR_TXE)) { }\nUSART1->DR = 'A';", hal: "uint8_t c = 'A';\nHAL_UART_Transmit(&huart1, &c, 1, 100);" },
    },
    {
      title: "Agree on the speed",
      short: "Baud rate",
      p: [
        "**Baud rate** is the number of bits per second. At 115,200 baud, one bit lasts 8.7 µs and a byte takes 87 µs.",
        "BRR holds the clock divided by the baud rate. USART1 runs from 72 MHz, so 72,000,000 ÷ 115,200 = 625 exactly.",
      ],
      code: { reg: "USART1->BRR = 72000000 / 115200; // 625\nUSART1->CR1 = USART_CR1_UE\n            | USART_CR1_TE | USART_CR1_RE;", hal: "huart1.Init.BaudRate   = 115200;\nhuart1.Init.WordLength = UART_WORDLENGTH_8B;\nHAL_UART_Init(&huart1);" },
    },
    {
      title: "The receiver samples the middle",
      short: "Sampling",
      p: [
        "The falling edge of the start bit starts the receiver's stopwatch. It then reads each bit in the **middle**, where the level is stable.",
        "Internally it looks 16 times per bit and takes a majority vote of three samples to ignore short spikes.",
      ],
    },
    {
      title: "When the speeds differ",
      short: "Mismatch",
      kind: "warn",
      p: [
        "Here the receiver is 12% slow. Each sample lands a little later until it reads the neighbouring bit, and the wrong character arrives.",
        "Keep the total error under about 2%. If you see garbage instead of text, check the baud rate and the clock setup first.",
      ],
    },
    {
      title: "Send a character",
      short: "Try it",
      kind: "try",
      p: ["Choose a character and find its bits on the line. “U” is handy for testing: it gives a perfectly regular pattern that is easy to measure."],
      ctl: [{ k: "ch", label: "Character", type: "seg", options: CH.map((c, i) => [i, String.fromCharCode(c)] as [number, string]) }],
      out: (v) => [
        ["ASCII code", `0x${CH[v.ch].toString(16).toUpperCase()}`],
        ["Binary", bin(CH[v.ch])],
        ["On the wire", `0 ${bin(CH[v.ch]).split("").reverse().join("")} 1`],
      ],
      lab: "serial-commands",
    },
  ],
  quiz: {
    q: "Your terminal shows random symbols instead of text. What should you check first?",
    a: ["That both sides use the same baud rate", "That TX is connected to TX", "That the pull-ups are fitted"],
    ok: 0,
    why: "With TX and RX swapped you would see nothing at all. Garbage means bits arrive but are sampled at the wrong times.",
  },
};

/* ------------------------------------------------------------------ */
/* 22. SPI                                                             */
/* ------------------------------------------------------------------ */

function SpiScene({ s, t, v }: SceneProps) {
  const T = 7;
  const k = loop(t, T);
  const active = s >= 2;
  const M = 0xa5;
  const S0 = 0x3c;
  const clk = s === 1 || s === 6 ? 0 : clamp(Math.floor((k - 0.08) * 10), 0, 8);
  const m = ((M << clk) | (S0 >> (8 - clk))) & 0xff;
  const sl = ((S0 << clk) | (M >> (8 - clk))) & 0xff;
  const cpol = s === 4 ? v.cpol : 0;
  const cpha = s === 4 ? v.cpha : 0;
  const shifting = clk > 0 && clk < 8 && (s === 3 || s === 5);
  const sel = s === 6 ? Math.floor(t / 2.2) % 3 : 0;
  const ring = s === 3 || s === 5;
  const wires: [string, number, string][] = [
    ["SCK", 0, "var(--m-bus)"],
    ["MOSI", 1, "var(--m-sram)"],
    ["MISO", 2, "var(--m-periph)"],
    ["CS", 3, "var(--m-core)"],
  ];
  const f = ((k - 0.08) * 10) % 1;
  const sckReal = Array.from({ length: 20 }, (_, i) => (i < 2 || i >= 18 ? cpol : (i - 2) % 2 === 0 ? cpol : 1 - cpol));
  const dataBits = Array.from({ length: 8 }, (_, i) => (M >> (7 - i)) & 1);
  const x0 = 62;
  const hw = 18;
  const dataShift = cpha === 0 ? 0 : hw;
  const cells = (y: number, x: number, val: number, mat: Mat, keyp: string) =>
    Array.from({ length: 8 }, (_, i) => {
      const b = (val >> (7 - i)) & 1;
      return <Box key={keyp + i} x={x + i * 27} y={y} z={24} w={24} d={40} h={b ? 16 : 8} m={b ? mat : "core"} label={`${b}`} size={17} mono ms={180} />;
    });
  return (
    <>
      {s === 4 && (
        <Panel x={-240} y={-150} w={430} h={150}>
          <text x={16} y={50} fontSize={14} className="t-mono" fill="var(--screen-dim)">SCK</text>
          <path d={wave(sckReal, x0, 62, hw, 34)} fill="none" stroke="var(--m-bus)" strokeWidth={3} />
          <text x={16} y={106} fontSize={14} className="t-mono" fill="var(--screen-dim)">MOSI</text>
          {dataBits.map((b, i) => {
            const x = x0 + 2 * hw + i * 2 * hw + dataShift;
            return (
              <g key={i}>
                <rect x={x} y={86} width={2 * hw - 2} height={28} fill={b ? "var(--m-sram)" : "var(--screen-line)"} />
                <text x={x + hw - 1} y={106} fontSize={15} textAnchor="middle" className="t-mono" fill={b ? "var(--i-sram)" : "var(--screen-ink)"}>{b}</text>
                <path d={`M${x + hw} 22V124`} stroke="var(--m-red)" strokeWidth={1.8} strokeDasharray="4 4" />
              </g>
            );
          })}
        </Panel>
      )}
      {s !== 6 ? (
        <>
          <Board x={-330} y={-90} w={262} d={190} h={12} />
          <Box x={-318} y={-78} z={12} w={238} d={92} h={12} m="chip" />
          <Silk x={-306} y={-4} z={24} text="STM32 (master)" size={15} anchor="start" />
          {cells(-68, -308, m, "sram", "m")}
          <Board x={70} y={-90} w={262} d={190} h={12} m="paper" holes={false} />
          <Box x={82} y={-78} z={12} w={238} d={92} h={12} m="chip" />
          <Silk x={94} y={-4} z={24} text="sensor (slave)" size={15} anchor="start" />
          {cells(-68, 92, sl, "periph", "s")}
          {wires.map(([n, i, c]) => {
            const y = 36 + i * 18;
            const on = n === "CS" ? active && k > 0.05 && k < 0.93 : n === "SCK" ? shifting && f < 0.5 : shifting;
            return (
              <g key={n}>
                <Box x={-88} y={y - 7} z={12} w={16} d={14} h={6} m="gold" r={1} />
                <Box x={76} y={y - 7} z={12} w={16} d={14} h={6} m="gold" r={1} />
                <Trace pts={[[-76, y, 18], [80, y, 18]]} c={n === "CS" ? (on ? "var(--m-red)" : "var(--m-off)") : c} w={5} casing flow={n === "MISO" ? (on ? -1.6 : 0) : n === "CS" ? 0 : on ? 1.6 : 0} />
                <Silk x={-100} y={y} z={12} text={n} size={14} anchor="end" mono />
              </g>
            );
          })}
          {ring && shifting && (
            <>
              <Packet pts={[[-296, -48, 50], [-200, 54, 40], [80, 54, 34], [290, -48, 50]]} k={f} label={`${(M >> (8 - clk)) & 1}`} m="sram" size={16} />
              <Packet pts={[[104, -48, 50], [80, 72, 34], [-76, 72, 34], [-110, -48, 50]]} k={f} label={`${(S0 >> (8 - clk)) & 1}`} m="periph" size={16} />
            </>
          )}
          {ring && <Tag at={[-200, -68, 40]} dx={0} dy={-40} text={`0x${m.toString(16).toUpperCase().padStart(2, "0")}`} sub={clk === 8 ? "received" : `clock ${clk} of 8`} mono size={18} />}
          {ring && <Tag at={[200, -68, 40]} dx={0} dy={-40} text={`0x${sl.toString(16).toUpperCase().padStart(2, "0")}`} sub={clk === 8 ? "received" : undefined} mono size={18} />}
          {s === 2 && <Tag at={[0, 90, 18]} dx={-40} dy={56} text={k > 0.05 && k < 0.93 ? "CS low: selected" : "CS high: ignored"} anchor="middle" />}
        </>
      ) : (
        <>
          <Board x={-330} y={-80} w={180} d={190} h={12} />
          <Chip x={-300} y={-46} z={12} w={110} d={110} h={16} pins={7} label="STM32" size={20} dot={false} />
          {[0, 1, 2].map((i) => {
            const y = -170 + i * 120;
            const on = i === sel;
            const c = on ? "var(--m-bus)" : "var(--m-off)";
            return (
              <g key={i}>
                <Trace pts={[[-150, 0, 14], [-30, 0, 14], [-30, y + 32, 14], [96, y + 32, 14]]} c="var(--m-sram)" w={7} casing flow={on ? 1.5 : 0} />
                <Trace pts={[[-150, 44 + i * 12, 14], [20 + i * 16, 44 + i * 12, 14], [20 + i * 16, y + 62, 14], [96, y + 62, 14]]} c={on ? "var(--m-red)" : c} w={4} casing />
                <Board x={96} y={y} w={170} d={86} h={12} m="paper" holes={false} />
                <Box x={116} y={y + 14} z={12} w={130} d={58} h={on ? 24 : 12} m={on ? "periph" : "off"} label={["display", "SD card", "sensor"][i]} size={18} hot={on} />
              </g>
            );
          })}
          <Tag at={[-30, 0, 14]} dx={14} dy={-128} text="SCK, MOSI, MISO" sub="shared by all" anchor="middle" />
          <Tag at={[20, 56, 14]} dx={-80} dy={90} text="one CS each" sub="low = selected" anchor="middle" />
        </>
      )}
    </>
  );
}

const spi: Lesson = {
  id: "spi",
  title: "SPI: two registers in a ring",
  intro: "The fast choice for displays, SD cards and flash chips. Sending and receiving are the same action.",
  minutes: 7,
  vars: { cpol: 0, cpha: 0 },
  Scene: SpiScene,
  steps: [
    {
      title: "Four wires",
      short: "Wires",
      p: [
        "**SCK** is the clock, **MOSI** carries data out of the master, **MISO** carries data back, and **CS** selects a chip.",
        "The clock wire removes the guessing that UART needs. SPI1 uses PA5, PA6 and PA7, plus any free pin for CS.",
      ],
    },
    {
      title: "Pull CS low to begin",
      short: "Select",
      p: [
        "While its CS line is high, a device ignores the bus and lets go of MISO. Pulling CS low wakes it and marks the start of a message.",
        "Keep it low for the whole message. Many devices act on the command when CS goes high again.",
      ],
      code: { reg: "GPIOA->BRR  = 1 << 4;  // CS low\n/* transfer bytes */\nGPIOA->BSRR = 1 << 4;  // CS high", hal: "HAL_GPIO_WritePin(GPIOA, GPIO_PIN_4,\n                  GPIO_PIN_RESET);" },
    },
    {
      title: "Every clock swaps one bit",
      short: "Swap",
      p: [
        "Each side has an 8-bit shift register. Together they form a ring. On each clock, one bit leaves the master and one bit comes back.",
        "After eight clocks the two bytes have traded places. To **read** a byte you must send one, usually a dummy `0xFF`.",
      ],
      code: { reg: "uint8_t swap(uint8_t out) {\n  while (!(SPI1->SR & SPI_SR_TXE)) { }\n  SPI1->DR = out;\n  while (!(SPI1->SR & SPI_SR_RXNE)) { }\n  return SPI1->DR;\n}", hal: "HAL_SPI_TransmitReceive(&hspi1,\n    &out, &in, 1, 100);" },
    },
    {
      title: "Four clock modes",
      short: "Modes",
      kind: "try",
      p: [
        "**CPOL** is the level of the idle clock. **CPHA** says whether data is read on the first or the second edge. The dashed lines mark when each bit is read.",
        "The device's datasheet tells you which mode it needs. With the wrong one, bytes often look shifted by one bit.",
      ],
      ctl: [
        { k: "cpol", label: "CPOL (idle level)", type: "seg", options: [[0, "0, low"], [1, "1, high"]] },
        { k: "cpha", label: "CPHA (read on)", type: "seg", options: [[0, "0, first edge"], [1, "1, second edge"]] },
      ],
      out: (v) => [
        ["Mode", `${v.cpol * 2 + v.cpha}`],
        ["Data is read on the", v.cpol === v.cpha ? "rising edge" : "falling edge"],
      ],
    },
    {
      title: "Fast, because it is simple",
      short: "Speed",
      p: [
        "SPI1 divides the 72 MHz bus clock by 4 or more, for up to 18 Mbit/s. A byte then takes less than half a microsecond.",
        "Long wires spoil fast edges. On jumper wires, start with 1 Mbit/s and raise it once things work.",
      ],
      code: { reg: "// ÷4\nSPI1->CR1 = SPI_CR1_MSTR | SPI_CR1_BR_0\n          | SPI_CR1_SSM | SPI_CR1_SSI\n          | SPI_CR1_SPE;", hal: "hspi1.Init.BaudRatePrescaler =\n    SPI_BAUDRATEPRESCALER_4;" },
    },
    {
      title: "Several devices, one bus",
      short: "Sharing",
      p: [
        "All devices share the clock and data lines. Each has its own CS line, and only one may be low at a time.",
        "If two are selected together, both drive MISO and the data is ruined. Set every CS high before you configure SPI.",
      ],
    },
  ],
  quiz: {
    q: "You want to read one byte from an SPI sensor. What must the master do?",
    a: ["Wait until the sensor sends it", "Send a byte, because the clock only runs while sending", "Pull MISO low"],
    ok: 1,
    why: "The master makes the clock, and it only ticks when a byte is written to DR. The sensor's byte comes back during those same eight clocks.",
  },
};

/* ------------------------------------------------------------------ */
/* 23. I2C                                                             */
/* ------------------------------------------------------------------ */

const DEV: [string, number][] = [
  ["display", 0x3c],
  ["motion", 0x68],
  ["pressure", 0x76],
];
const ASK = [0x3c, 0x68, 0x76, 0x50];

function I2cScene({ s, t, v }: SceneProps) {
  const target = s === 6 ? ASK[v.addr] : 0x68;
  const T = s === 2 ? 4 : 7;
  const k = loop(t, T);
  const exists = DEV.some((d) => d[1] === target);
  const addrBits = bin(target, 7).split("").map(Number);
  const frame: { b: number; l: string; c: string }[] = [
    { b: 1, l: "", c: "" },
    { b: 0, l: "S", c: "var(--m-time)" },
    ...addrBits.map((b) => ({ b, l: `${b}`, c: "var(--m-bus)" })),
    { b: 0, l: "W", c: "var(--m-periph)" },
    { b: exists ? 0 : 1, l: exists ? "ACK" : "NACK", c: exists ? "var(--m-sram)" : "var(--m-red)" },
    ...(s === 4 ? bin(0x6b).split("").map((b) => ({ b: +b, l: b, c: "var(--m-flash)" })) : []),
    ...(s === 4 ? [{ b: 0, l: "ACK", c: "var(--m-sram)" }] : []),
    { b: 0, l: "", c: "" },
    { b: 1, l: "P", c: "var(--m-time)" },
  ];
  const n = frame.length;
  const talk = s === 3 || s === 4 || s === 6;
  const pos = Math.min(n - 0.01, k * (n + 3));
  const cur = Math.floor(pos);
  const noPull = s === 5;
  const pull = s === 2 ? (k > 0.3 && k < 0.7 ? 1 : 0) : 0;
  const sda = noPull ? 0 : s === 2 ? 1 - pull : talk ? frame[cur].b : 1;
  const ackAt = 10;
  const ackNow = talk && cur === ackAt;
  const heard = talk && cur > 8;
  const x0 = 18;
  const bw = (s === 4 ? 424 : 420) / n;
  const C1 = sda ? "var(--m-sram)" : "var(--m-dark)";
  return (
    <>
      {(talk || s === 5) && (
        <Panel x={-190} y={-172} w={s === 4 ? 460 : 456} h={126}>
          <text x={x0} y={30} fontSize={14} className="t-mono" fill="var(--screen-dim)">SDA</text>
          {s === 5 ? (
            <>
              <path d={`M${x0} 96H436`} stroke="var(--m-red)" strokeWidth={3} />
              <text x={120} y={66} fontSize={17} className="t-sans" fill="var(--screen-ink)">stuck low, bus busy</text>
            </>
          ) : (
            frame.map((q, i) =>
              i > pos ? null : (
                <g key={i}>
                  {q.l && <rect x={x0 + i * bw + 1} y={q.b ? 42 : 62} width={bw - 2} height={q.b ? 54 : 34} fill={q.c} opacity={i === cur ? 1 : 0.72} />}
                  {q.l && (
                    <text x={x0 + (i + 0.5) * bw} y={86} fontSize={q.l.length > 1 ? (s === 4 ? 9.5 : 12.5) : s === 4 ? 14 : 17} textAnchor="middle" className="t-mono" fill="#0b1a2a">
                      {q.l}
                    </text>
                  )}
                </g>
              ),
            )
          )}
        </Panel>
      )}
      {/* rail */}
      <Trace pts={[[-300, -110, 6], [300, -110, 6]]} c="var(--m-red)" w={7} casing />
      <Silk x={-318} y={-110} z={0} text="3.3 V" size={16} c="var(--ink)" anchor="end" />
      <Trace pts={[[-300, 10, 8], [300, 10, 8]]} c={C1} w={8} casing flow={talk ? 1 : 0} />
      <Trace pts={[[-300, 44, 8], [300, 44, 8]]} c={noPull ? "var(--m-dark)" : "var(--m-bus)"} w={8} casing flow={talk ? 1 : 0} />
      <Silk x={318} y={10} z={0} text="SDA" size={16} c="var(--ink)" anchor="start" mono />
      <Silk x={318} y={44} z={0} text="SCL" size={16} c="var(--ink)" anchor="start" mono />
      {[-272, -232].map((x, i) => (
        <g key={x} opacity={noPull ? 0.25 : 1}>
          <Trace pts={[[x, -110, 8], [x, -92, 8]]} c="var(--m-red)" w={4} casing />
          <Trace pts={[[x, -34, 8], [x, i ? 44 : 10, 8]]} c={i ? "var(--m-bus)" : C1} w={4} casing />
          <Box x={x - 14} y={-92} w={28} d={58} h={16} m="flash" label="4.7k" size={13} dir="y" ghost={noPull} hot={s === 2} />
        </g>
      ))}
      {/* master in front */}
      <Trace pts={[[-120, 10, 8], [-120, 100, 14]]} c={C1} w={5} casing />
      <Trace pts={[[-90, 44, 8], [-90, 100, 14]]} c="var(--m-bus)" w={5} casing />
      <Board x={-190} y={96} w={180} d={120} h={12} />
      <Chip x={-160} y={112} z={12} w={86} d={80} h={14} pins={6} label="STM32" sub="I2C1" size={17} subSize={14} dot={false} hot={talk && !ackNow} />
      {DEV.map(([name, a], i) => {
        const x = -130 + i * 146;
        const me = a === target;
        const on = talk && heard && me;
        const pd = (s === 2 && i === 1 && pull) || (ackNow && me);
        return (
          <g key={name}>
            <Trace pts={[[x + 40, -20, 14], [x + 40, 10, 8]]} c={C1} w={5} casing />
            <Trace pts={[[x + 72, -20, 14], [x + 72, 44, 8]]} c="var(--m-bus)" w={5} casing />
            <Board x={x} y={-104} w={122} d={86} h={12} m="paper" holes={false} />
            <Box x={x + 12} y={-92} z={12} w={98} d={62} h={on || pd ? 24 : 12} m={pd ? "sram" : on ? "periph" : talk && heard ? "off" : "core"} label={name} sub={pd ? "pulls low" : `0x${a.toString(16).toUpperCase()}`} size={16} subSize={15} hot={on || !!pd} />
          </g>
        );
      })}
      {s === 2 && <Tag at={[240, 10, 8]} dx={20} dy={110} text={pull ? "one device pulls: 0" : "nobody pulls: 1"} sub={pull ? "everyone sees it" : "the resistor lifts the line"} />}
    </>
  );
}

const i2c: Lesson = {
  id: "i2c",
  title: "I²C: many devices on two wires",
  intro: "Displays, sensors and clocks can all share the same two pins. Each has an address and answers only when called.",
  minutes: 8,
  vars: { addr: 1 },
  Scene: I2cScene,
  steps: [
    {
      title: "One bus for everything",
      short: "Two wires",
      p: [
        "**SDA** carries data and **SCL** carries the clock. Every device connects to the same two lines.",
        "On the F103, I2C1 is on PB6 (SCL) and PB7 (SDA). Standard speed is 100 kHz, fast mode 400 kHz.",
      ],
    },
    {
      title: "Nobody drives the line high",
      short: "Pull-ups",
      p: [
        "All I²C pins are open-drain. A device can pull the line to 0 or let go. Two **pull-up resistors** bring it back to 3.3 V.",
        "So nothing can short out, and a slow device can hold SCL low to ask for more time.",
      ],
    },
    {
      title: "Call an address, wait for ACK",
      short: "Address",
      p: [
        "The master pulls SDA low while SCL is high. That is the **start** condition. Then it sends a 7-bit address and one bit for write or read.",
        "The device with that address pulls SDA low for one clock. This **ACK** says “I am here”.",
      ],
      code: { reg: "I2C1->CR1 |= I2C_CR1_START;\nwhile (!(I2C1->SR1 & I2C_SR1_SB)) { }\n// address + write\nI2C1->DR = 0x68 << 1;\nwhile (!(I2C1->SR1 & I2C_SR1_ADDR)) { }\n(void)I2C1->SR2;        // clears ADDR", hal: "// HAL wants the address shifted left by one\nHAL_I2C_Master_Transmit(&hi2c1,\n    0x68 << 1, data, len, 100);" },
    },
    {
      title: "Every byte is confirmed",
      short: "Data",
      p: [
        "Data follows in bytes, highest bit first, each answered with an ACK. A **stop** condition ends the message.",
        "Most sensors treat the first byte as a register number. Here `0x6B` is the power register of an MPU-6050 motion sensor.",
      ],
      code: { reg: "I2C1->DR = 0x6B;\nwhile (!(I2C1->SR1 & I2C_SR1_BTF)) { }\nI2C1->CR1 |= I2C_CR1_STOP;", hal: "uint8_t zero = 0;\nHAL_I2C_Mem_Write(&hi2c1, 0x68 << 1,\n    0x6B, 1, &zero, 1, 100);" },
    },
    {
      title: "No pull-ups, no bus",
      short: "Stuck bus",
      kind: "warn",
      p: [
        "Without pull-up resistors the lines never go high. The peripheral sees a busy bus and your code hangs or times out.",
        "Many breakout boards include them. If you wire a bare chip, add 4.7 kΩ from SDA and from SCL to 3.3 V.",
      ],
    },
    {
      title: "Who is there?",
      short: "Scan",
      kind: "try",
      p: ["Call an address and see who answers. A scanner does this for all 112 usable addresses. It is the first thing to run when a sensor stays silent."],
      ctl: [{ k: "addr", label: "Address to call", type: "seg", options: ASK.map((a, i) => [i, `0x${a.toString(16).toUpperCase()}`] as [number, string]) }],
      out: (v) => {
        const d = DEV.find((q) => q[1] === ASK[v.addr]);
        return [
          ["First byte sent", `0x${(ASK[v.addr] << 1).toString(16).toUpperCase()}`],
          ["Answer", d ? "ACK" : "NACK"],
          ["Device", d ? d[0] : "none"],
        ];
      },
    },
  ],
  quiz: {
    q: "The datasheet gives the address as 0x68. Your HAL call with 0x68 gets no answer. Why?",
    a: ["HAL expects the address shifted left: 0x68 << 1", "0x68 is a reserved address", "The bus must run at 400 kHz"],
    ok: 0,
    why: "HAL takes the 8-bit form, where the lowest bit is read/write. The 7-bit address 0x68 becomes 0xD0.",
  },
};

/* ------------------------------------------------------------------ */
/* 24. CAN                                                             */
/* ------------------------------------------------------------------ */

const IDS = [0x65c, 0x246, 0x247];

function CanScene({ s, t }: SceneProps) {
  const arb = s === 4;
  const T = arb ? 9 : 5;
  const k = loop(t, T);
  const idBits = IDS.map((i) => bin(i, 11).split("").map(Number));
  const step = arb ? clamp(Math.floor((k - 0.05) * 14), -1, 11) : -1;
  const lost = [99, 99, 99];
  for (let b = 0; b < 11; b++) {
    const alive = [0, 1, 2].filter((i) => lost[i] > 90);
    const bus = Math.min(...alive.map((i) => idBits[i][b]));
    alive.forEach((i) => {
      if (idBits[i][b] !== bus) lost[i] = b;
    });
  }
  const names = ["window", "brakes", "engine"];
  const dom = s === 2 ? k > 0.35 && k < 0.7 : arb && step >= 0 && step < 11 ? Math.min(...[0, 1, 2].filter((i) => lost[i] >= step).map((i) => idBits[i][step])) === 0 : s === 1 || s === 5 ? k < 0.6 && Math.floor(t * 9) % 2 === 0 : false;
  const hi = "var(--m-bus)";
  const lo = "var(--m-time)";
  const nodeX = [-250, -60, 130];
  const accept = s === 5;
  return (
    <>
      {s === 2 && (
        <Panel x={-200} y={-196} w={380} h={176}>
          {[["3.5 V", 40], ["2.5 V", 84], ["1.5 V", 128]].map(([l, y]) => (
            <g key={l}>
              <text x={16} y={(y as number) + 5} fontSize={14} className="t-mono" fill="var(--screen-dim)">{l}</text>
              <path d={`M66 ${y}H364`} stroke="var(--screen-line)" strokeDasharray="3 5" />
            </g>
          ))}
          <path d="M66 82H168V40H272V82H364" fill="none" stroke={hi} strokeWidth={3.2} />
          <path d="M66 86H168V128H272V86H364" fill="none" stroke={lo} strokeWidth={3.2} />
          <text x={220} y={156} fontSize={15} textAnchor="middle" className="t-sans" fill="var(--screen-ink)">dominant, 0</text>
          <text x={114} y={156} fontSize={15} textAnchor="middle" className="t-sans" fill="var(--screen-dim)">recessive, 1</text>
          <path d={`M${66 + k * 298} 26V140`} stroke="var(--screen-ink)" strokeWidth={1.4} />
        </Panel>
      )}
      {s === 3 && (
        <Panel x={-250} y={-196} w={500} h={124}>
          {[["ID", 11, "var(--m-bus)"], ["ctrl", 7, "var(--m-off)"], ["data, 0 to 8 bytes", 22, "var(--m-flash)"], ["CRC", 9, "var(--m-sram)"], ["ACK", 6, "var(--m-time)"], ["end", 6, "var(--m-off)"]].map(([l, w, c], i, a) => {
            const x = 20 + a.slice(0, i).reduce((q, r) => q + (r[1] as number), 0) * 7.5;
            const on = k * 61 > a.slice(0, i).reduce((q, r) => q + (r[1] as number), 0);
            return (
              <g key={l as string} opacity={on ? 1 : 0.2}>
                <rect x={x} y={42} width={(w as number) * 7.5 - 3} height={42} fill={c as string} />
                <text x={x + ((w as number) * 7.5 - 3) / 2} y={69} fontSize={15} textAnchor="middle" className="t-sans" fill="#0b1a2a">{l as string}</text>
              </g>
            );
          })}
        </Panel>
      )}
      {arb && (
        <Panel x={-220} y={-196} w={440} h={184}>
          {names.map((n, i) => (
            <g key={n} transform={`translate(0 ${30 + i * 36})`}>
              <text x={16} y={18} fontSize={15} className="t-sans" fill={lost[i] < step ? "var(--screen-dim)" : "var(--screen-ink)"}>{n}</text>
              {idBits[i].map((b, j) =>
                j > step || j > lost[i] ? null : (
                  <g key={j}>
                    <rect x={92 + j * 29} y={0} width={26} height={26} fill={j === lost[i] ? "var(--m-red)" : b ? "var(--screen-line)" : "var(--m-bus)"} />
                    <text x={105 + j * 29} y={19} fontSize={16} textAnchor="middle" className="t-mono" fill={b && j !== lost[i] ? "var(--screen-ink)" : "#2a2000"}>{b}</text>
                  </g>
                ),
              )}
            </g>
          ))}
          <text x={16} y={160} fontSize={15} className="t-sans" fill="var(--m-bus)">bus</text>
          {Array.from({ length: 11 }, (_, j) => {
            if (j > step) return null;
            const b = Math.min(...[0, 1, 2].filter((i) => lost[i] >= j).map((i) => idBits[i][j]));
            return <text key={j} x={105 + j * 29} y={160} fontSize={16} textAnchor="middle" className="t-mono" fill="var(--screen-ink)">{b}</text>;
          })}
        </Panel>
      )}
      <Trace pts={[[-320, 40, 8], [330, 40, 8]]} c={hi} w={7} casing flow={dom ? 1.5 : 0} />
      <Trace pts={[[-320, 60, 8], [330, 60, 8]]} c={lo} w={7} casing flow={dom ? 1.5 : 0} />
      <Silk x={-10} y={86} text="CANH and CANL, twisted together" size={16} c="var(--ink-2)" />
      {[-336, 316].map((x) => (
        <Box key={x} x={x} y={30} w={26} d={42} h={18} m="flash" label="120" size={12.5} dir="y" shadow hot={s === 1} />
      ))}
      {names.map((n, i) => {
        const x = nodeX[i];
        const out = arb && step >= 0 && lost[i] < step;
        const win = arb && step >= 11 && lost[i] > 90;
        const sender = !arb && i === 2;
        const rx = accept && i !== 2;
        const takes = rx && i === 1 && k > 0.62;
        const drops = rx && i === 0 && k > 0.62;
        return (
          <g key={n}>
            <Trace pts={[[x + 60, -10, 14], [x + 60, 40, 8]]} c={hi} w={5} casing />
            <Trace pts={[[x + 86, -10, 14], [x + 86, 60, 8]]} c={lo} w={5} casing />
            <Board x={x} y={-140} w={146} d={134} h={12} holes={false} />
            <Box x={x + 12} y={-130} z={12} w={122} d={64} h={win || takes ? 30 : 16} m={out || drops ? "off" : win || takes ? "time" : "chip"} label={n} sub={arb ? `0x${IDS[i].toString(16).toUpperCase()}` : drops ? "filtered" : takes ? "accepted" : sender ? "sends" : "listens"} size={18} subSize={15} hot={win || takes || (sender && k < 0.6 && s !== 6)} />
            <Box x={x + 40} y={-52} z={12} w={68} d={34} h={12} m={s === 6 ? "red" : "metal"} label={s === 6 ? "transceiver" : "driver"} size={s === 6 ? 11.5 : 13} hot={s === 6} />
          </g>
        );
      })}
      {(s === 1 || s === 5) && (
        <>
          <Packet pts={[[203, 0, 20], [203, 50, 16], [-177, 50, 16], [-177, 0, 20]]} k={span(k, 0, 0.6)} label="0x247" m="bus" size={15} />
          <Packet pts={[[203, 0, 20], [203, 50, 16], [13, 50, 16], [13, 0, 20]]} k={span(k, 0, 0.4)} label="0x247" m="bus" size={15} />
        </>
      )}
    </>
  );
}

const can: Lesson = {
  id: "can",
  title: "CAN: how cars talk",
  intro: "Dozens of controllers share one pair of wires in every car. Nobody is in charge, yet the most urgent message always wins.",
  minutes: 8,
  Scene: CanScene,
  steps: [
    {
      title: "Everyone hears everything",
      short: "Broadcast",
      p: [
        "All nodes hang on one pair of wires. A message has no destination address. It carries an **identifier** that says what it is about, such as engine speed.",
        "A 120 Ω resistor at each end stops signals from bouncing back. With power off you should measure about 60 Ω between the wires.",
      ],
    },
    {
      title: "Two wires, one difference",
      short: "Signal",
      p: [
        "For a 1 both wires rest at 2.5 V. This is **recessive**. For a 0 the wires are driven apart to 3.5 V and 1.5 V. This is **dominant**.",
        "Receivers only look at the difference. Noise hits both wires alike and cancels out, which matters next to an ignition coil.",
      ],
    },
    {
      title: "The frame",
      short: "Frame",
      p: [
        "A frame holds the 11-bit identifier, up to 8 bytes of data and a checksum. Any node that received it correctly answers in the ACK slot.",
        "If nobody answers, the sender tries again. That is why a single node alone on a bench never succeeds.",
      ],
      code: { reg: "CAN1->sTxMailBox[0].TIR  = 0x247 << 21;\n// two bytes\nCAN1->sTxMailBox[0].TDTR = 2;\nCAN1->sTxMailBox[0].TDLR = rpm;\nCAN1->sTxMailBox[0].TIR |= CAN_TI0R_TXRQ;", hal: "tx.StdId = 0x247;\ntx.IDE   = CAN_ID_STD;\ntx.RTR   = CAN_RTR_DATA;\ntx.DLC   = 2;\nHAL_CAN_AddTxMessage(&hcan, &tx, data, &mb);" },
    },
    {
      title: "Lowest identifier wins",
      short: "Arbitration",
      p: [
        "Three nodes start at the same time. Each sends its identifier bit by bit and listens. A 0 overrides a 1 on the wire.",
        "A node that sends 1 but hears 0 knows that someone more important is talking, and stops. The winner never notices, so no time is lost.",
      ],
    },
    {
      title: "Filters spare the core",
      short: "Filters",
      p: [
        "A busy bus carries thousands of frames per second, most of them irrelevant to you. Hardware **filters** compare the identifier and keep only what you asked for.",
        "The F103 has 14 filter banks and two receive queues with room for three messages each. You must set up at least one filter, or nothing is received.",
      ],
    },
    {
      title: "You need a transceiver",
      short: "Transceiver",
      kind: "warn",
      p: [
        "The STM32 speaks CAN logic on PA11 and PA12 (or PB8 and PB9), but its pins cannot drive the bus. A **transceiver** chip such as the SN65HVD230 does that.",
        "On the F103, CAN and USB share the same 512 bytes of memory, so you cannot use both at once.",
      ],
    },
  ],
  quiz: {
    q: "Two nodes start sending together, one with ID 0x120 and one with ID 0x300. What happens?",
    a: ["Both messages are destroyed", "0x120 goes through, 0x300 is sent afterwards", "0x300 goes through, 0x120 is dropped"],
    ok: 1,
    why: "The lower identifier has its 0 bit first and wins without damage. The other node waits and retries by itself.",
  },
};

export const buses = [uart, spi, i2c, can];
