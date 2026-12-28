import { Board, Box, Chip, Packet, Panel, Silk, Tag, Trace, clamp, loop, span, type Mat } from "../iso/kit";
import { Lanes, Slots, type Bar } from "./freertos";
import type { Lesson, SceneProps, Vars } from "./types";

const HX = (n: number) => `0x${n.toString(16).toUpperCase().padStart(8, "0").replace(/(.{4})$/, " $1")}`;

/* ------------------------------------------------------------------ 1. the map */

const PITCH = 38;
const X0 = -152;
function PageMap({ prog, data, hot, bad }: { prog: number; data: number[]; hot?: number; bad?: (p: number) => boolean }) {
  return (
    <g>
      <Box x={X0 - 14} y={X0 - 14} w={8 * PITCH + 24} d={8 * PITCH + 24} h={12} m="paper" shadow side="64 KB of flash" sideSize={18} right="64 pages of 1 KB" rightSize={16} />
      {Array.from({ length: 64 }, (_, i) => {
        const p = i < prog;
        const d = data.includes(i);
        const b = bad?.(i);
        return <Box key={i} x={X0 + (i % 8) * PITCH} y={X0 + Math.floor(i / 8) * PITCH} z={12} w={34} d={34} h={b ? 26 : d ? 22 : p ? 14 : 4} m={b ? "red" : d ? "sram" : p ? "flash" : "core"} label={`${i}`} size={14} mono hot={hot === i || b} ms={260} />;
      })}
    </g>
  );
}

const free = (v: Vars) => 64 - v.prog;

function MapScene({ s, t, v }: SceneProps) {
  if (s === 5) {
    const k = Math.floor(t / 2.2) % 4;
    const bits = ["11111111", "10100101", "10100000", "11111111"][k];
    const what = ["erased", "write 1010 0101", "write 1111 0000", "erase"][k];
    return (
      <>
        <Board x={-230} y={-90} w={460} d={190} h={12} name="one byte of flash" />
        {bits.split("").map((b, i) => (
          <Box key={i} x={-206 + i * 52} y={-54} z={12} w={46} d={84} h={b === "1" ? 40 : 10} m={b === "1" ? "flash" : "core"} label={b} size={32} mono ms={320} delay={i * 30} hot={k === 2 && "1111".includes(b) && i < 4 && b === "0"} />
        ))}
        <Tag at={[0, -90, 60]} dx={0} dy={-50} text={what} sub={["all bits are 1", "some bits fall to 0", "a 0 stays 0: wrong result", "only this brings back the 1"][k]} size={20} c={k === 2 ? "var(--bad)" : undefined} />
      </>
    );
  }
  if (s === 6) {
    const n = v.pages;
    const over = v.prog > 64 - n;
    return <PageMap prog={v.prog} data={Array.from({ length: n }, (_, i) => 63 - i)} bad={over ? (p) => p >= 64 - n && p < v.prog : undefined} />;
  }
  const grow = s === 3 ? 14 + Math.floor(clamp((t % 8) / 6, 0, 1) * 50) : 14;
  const fence = s === 3 && Math.floor(t / 8) % 2 === 1;
  const prog = fence ? Math.min(62, grow) : grow;
  const wall: [number, number] = [X0 + 6 * PITCH - 4, X0 + 7 * PITCH];
  return (
    <>
      <PageMap prog={prog} data={[62, 63]} hot={s === 4 ? 63 : undefined} bad={s === 3 && !fence ? (p) => p >= 62 && p < prog : undefined} />
      {fence && <Box x={wall[0]} y={wall[1] - 2} z={12} w={4} d={38} h={62} m="bus" r={1} />}
      {s === 1 && (
        <>
          <Tag at={[X0 + 90, X0, 26]} dx={-30} dy={-50} text="your program" sub="starts at page 0" anchor="middle" />
          <Tag at={[X0 + 7 * PITCH + 34, X0 + 7 * PITCH + 17, 24]} dx={90} dy={34} text="your data" sub="in the last pages" />
        </>
      )}
      {s === 2 && (
        <>
          <Tag at={[X0 + 5 * PITCH + 34, X0 + PITCH, 26]} dx={70} dy={-70} text="0x0800 3800" sub="the program ends here" mono />
          <Tag at={[X0 + 7 * PITCH + 34, X0 + 7 * PITCH + 17, 24]} dx={84} dy={34} text="0x0800 FC00" sub="page 63" mono />
        </>
      )}
      {s === 3 && <Tag at={[X0 + 7 * PITCH + 34, X0 + 7 * PITCH + 17, 24]} dx={84} dy={34} text={fence ? "LENGTH = 62K" : prog > 62 ? "data overwritten" : "program grows"} sub={fence ? "the linker stops here" : "nobody stops it"} c={prog > 62 && !fence ? "var(--bad)" : undefined} mono={fence} />}
      {s === 4 && (
        <>
          <Chip x={210} y={20} w={110} d={110} h={16} pins={7} label="Core" sub="brightness 60" size={20} subSize={14} dot={false} />
          <Trace pts={[[X0 + 8 * PITCH + 12, 130, 8], [250, 130, 8], [250, 134, 8]]} c="var(--m-bus)" w={5} casing flow={1.4} />
          <Packet pts={[[X0 + 7 * PITCH + 17, 131, 40], [265, 131, 40], [265, 75, 40]]} k={clamp(loop(t, 2.6) * 1.4, 0, 1.01)} label="60" m="sram" size={18} />
        </>
      )}
    </>
  );
}

const map: Lesson = {
  id: "flash-map",
  title: "Your code and your data in one memory",
  intro: "The flash that holds your program has room to spare. You can keep your own variables there, and they stay when the power is gone.",
  minutes: 7,
  vars: { prog: 14, pages: 2 },
  Scene: MapScene,
  steps: [
    {
      title: "Program first, data last",
      short: "One memory",
      p: ["The flash of this chip has 64 KB, divided into 64 **pages** of 1 KB. Your program fills them from the front.", "The pages behind it are empty. Settings, counters and calibration values can live there, right next to your code."],
    },
    {
      title: "Find a free place",
      short: "Free space",
      p: ["The build report tells you how large the program is. A program of 14 KB covers pages 0 to 13, so everything from `0x0800 3800` is free.", "Take the **last** pages for data. The program needs many updates before it gets there."],
      code: { reg: "arm-none-eabi-size main.elf\n\n   text  data   bss\n  13980   120  2104\n// flash = text + data = 14.1 KB" },
    },
    {
      title: "Reserve it in the linker script",
      short: "Reserve",
      kind: "warn",
      p: ["Nothing protects your data by itself. If the program grows, the linker uses those pages for code, and the next update destroys what was saved.", "Tell the linker that the flash is shorter. Now the build fails instead of your customer's device."],
      code: { reg: "/* STM32F103C8Tx_FLASH.ld */\nMEMORY\n{\n  RAM   (xrw) : ORIGIN = 0x20000000, LENGTH = 20K\n  FLASH (rx)  : ORIGIN = 0x08000000, LENGTH = 62K\n}\n/* pages 62 and 63 are yours */" },
    },
    {
      title: "Reading is just a pointer",
      short: "Read",
      p: ["Flash is part of the normal address space, so reading needs no driver. Point a struct at the page and use it.", "Reading is fast, never wears anything out, and works from every task at any time."],
      code: { reg: "const settings_t *saved =\n    (const settings_t *)0x0800FC00;\n\nlamp_percent(saved->brightness);" },
    },
    {
      title: "Bits can only fall",
      short: "Bits",
      kind: "warn",
      p: ["Writing can turn a 1 into a 0, but never back. If you write over an old value, the result would be a mixture of both. This chip refuses such a write and sets the error flag **PGERR**.", "The only way back to 1 is an **erase**, and it always takes the whole page with it."],
    },
    {
      title: "Plan your pages",
      short: "Plan",
      kind: "try",
      p: ["Set the size of your program and the number of data pages. The pages turn red when they collide.", "Leave room for growth. Programs never get smaller."],
      ctl: [
        { k: "prog", label: "Program", type: "range", min: 4, max: 64, fmt: (n) => `${n} KB` },
        { k: "pages", label: "Data pages", type: "range", min: 1, max: 8 },
      ],
      out: (v) => [
        ["Data starts at", HX(0x08000000 + (64 - v.pages) * 1024)],
        ["Linker script", `LENGTH = ${64 - v.pages}K`],
        ["Room for the program to grow", free(v) - v.pages < 0 ? "none, they collide" : `${free(v) - v.pages} KB`],
      ],
      lab: "flash-settings",
    },
  ],
  quiz: {
    q: "Why do you save data in the last flash pages and not directly behind the program?",
    a: ["The last pages are faster", "The program grows with every update and would run into the data", "Only the last pages can be erased"],
    ok: 1,
    why: "All pages work the same. At the end of the flash your data has the greatest distance from the growing program, and the linker script can keep it that way.",
  },
};

/* ------------------------------------------------------------------ 2. saving */

const REC = ["CAFE", "003C", "0007", "0000", "91B4"];
const NAMES = ["magic", "bright.", "boots", "boots", "check"];

function SaveScene({ s, t }: SceneProps) {
  const k = loop(t, 6);
  if (s === 5) {
    const ok = Math.floor(t / 3) % 2 === 1;
    return (
      <>
        <Box x={-290} y={-70} w={580} d={150} h={14} m="paper" shadow side="one record in flash" sideSize={19} />
        {[["magic", "0xCAFE", "bus"], ["version", "2", "bus"], ["your values", "60, 7", "sram"], ["checksum", "0x91B4", "time"]].map(([n, v, m], i) => (
          <Box key={n} x={-276 + [0, 118, 212, 420][i]} y={-54} z={14} w={[110, 86, 200, 126][i]} d={118} h={ok ? 30 : 8} m={ok ? (m as Mat) : "off"} label={n} sub={ok ? v : "FF FF"} size={19} subSize={17} ms={300} delay={i * 70} />
        ))}
        <Tag at={[0, -70, 46]} dx={0} dy={-50} text={ok ? "valid: use it" : "all FF: first start"} sub={ok ? "magic and checksum fit" : "use the default values"} size={18} />
      </>
    );
  }
  if (s === 6) {
    const now = loop(t, 8) * 40;
    const ch = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
    return <Lanes x={-240} y={-30} w={500} names={["knob", "save"]} mats={["bus", "sram"]} len={40} now={now} bars={[...ch.map((a) => ({ r: 0, a, b: a + 0.6 })), { r: 1, a: 26, b: 27.4 }, { r: 0, a: 31, b: 31.6 }]} marks={[{ r: 1, t: 26 }]} note="wait until it is quiet, then save once" />;
  }
  const step = Math.floor(k * 9);
  const locked = s === 1 ? k < 0.62 : s === 4 ? k > 0.75 : false;
  const erased = s === 2 ? k > 0.3 && k < 0.94 : s >= 3;
  const wrote = s === 3 ? Math.min(5, step) : s === 4 ? 5 : 0;
  const busy = s === 2 && k > 0.12 && k < 0.6;
  const cell = (i: number) => (wrote > i ? REC[i] : erased ? "FFFF" : ["1C07", "0033", "0002", "0000", "77A0", "0000", "5555", "1234"][i]);
  return (
    <>
      <Board x={-320} y={-130} w={640} d={260} h={12} />
      <Box x={-304} y={-110} z={12} w={136} d={210} h={14} m="paper" />
      <Silk x={-236} y={116} z={12} text="SRAM" size={17} />
      <Silk x={204} y={118} z={12} text="page 63" size={17} />
      {NAMES.map((n, i) => (
        <Box key={i} x={-296} y={-102 + i * 40} z={26} w={120} d={35} h={s === 3 && step === i ? 18 : 9} m="sram" label={`${n} ${REC[i]}`} size={14.5} mono hot={(s === 3 && step === i) || (s === 4 && step === i)} />
      ))}
      <Box x={-90} y={-60} z={12} w={132} d={112} h={busy ? 40 : 24} m={locked ? "red" : busy ? "bus" : "time"} label="FPEC" sub={locked ? "locked" : busy ? "busy 25 ms" : s === 3 ? "PG = 1" : "open"} size={23} subSize={16} hot={s <= 2} ms={260} />
      <Trace pts={[[-168, 0], [-90, 0]]} z={12} c="var(--m-bus)" w={5} flow={s === 3 ? 1.5 : 0} />
      <Trace pts={[[42, 0], [104, 0]]} z={12} c="var(--m-bus)" w={5} flow={s === 2 || s === 3 ? 1.5 : 0} />
      <Box x={104} y={-112} z={12} w={200} d={218} h={10} m="paper" />
      {Array.from({ length: 8 }, (_, i) => (
        <Box key={i} x={112 + (i % 2) * 94} y={-104 + Math.floor(i / 2) * 51} z={22} w={88} d={46} h={wrote > i ? 18 : erased ? 4 : 12} m={wrote > i ? "sram" : erased ? "core" : "off"} label={cell(i)} size={18} mono hot={s === 4 && step === i && i < 5} ms={240} delay={s === 2 ? i * 40 : 0} />
      ))}
      {s === 1 && (
        <>
          <Packet pts={[[-230, 0, 60], [-40, 0, 60]]} k={span(k, 0.06, 0.3)} label="0x45670123" m="bus" size={16} />
          <Packet pts={[[-230, 0, 60], [-40, 0, 60]]} k={span(k, 0.34, 0.6)} label="0xCDEF89AB" m="bus" size={16} />
        </>
      )}
      {s === 2 && <Tag at={[204, -112, 34]} dx={0} dy={-40} text={busy ? "erasing…" : erased ? "every byte is FF" : "old contents"} sub="always the whole page" />}
      {s === 3 && step < 5 && <Packet pts={[[-236, -84 + step * 40, 50], [-24, 0, 60], [112 + (step % 2) * 94 + 44, -104 + Math.floor(step / 2) * 51 + 22, 46]]} k={(k * 9) % 1} label={REC[step]} m="sram" size={17} />}
      {s === 3 && <Tag at={[-24, -60, 40]} dx={0} dy={-50} text="16 bits at a time" sub="52 µs each" />}
      {s === 4 && <Tag at={[204, -112, 44]} dx={0} dy={-40} text={step < 5 ? "compare" : "saved"} sub={step < 5 ? "read it back" : "locked again"} />}
    </>
  );
}

const saving: Lesson = {
  id: "flash-save",
  title: "Saving your variables",
  intro: "Unlock, erase, write, lock. Four steps bring a variable from SRAM into flash, and a small checksum proves that it arrived.",
  minutes: 7,
  Scene: SaveScene,
  steps: [
    {
      title: "Two keys open the lock",
      short: "Unlock",
      p: ["After a reset the flash controller, called **FPEC**, is locked. A program that has gone wild cannot destroy itself that easily.", "Write two fixed keys, one after the other. A wrong key locks it until the next reset."],
      code: { reg: "FLASH->KEYR = 0x45670123;\nFLASH->KEYR = 0xCDEF89AB;", hal: "HAL_FLASH_Unlock();" },
    },
    {
      title: "Erase the page",
      short: "Erase",
      p: ["Tell the controller which page you mean and start it. After 20 to 40 ms every byte in the page is `FF`.", "**Everything** in the page is gone. If other values live there, copy them to SRAM first."],
      code: {
        reg: "FLASH->CR |= FLASH_CR_PER;\nFLASH->AR  = 0x0800FC00;\nFLASH->CR |= FLASH_CR_STRT;\nwhile (FLASH->SR & FLASH_SR_BSY) { }\nFLASH->CR &= ~FLASH_CR_PER;",
        hal: "uint32_t bad;\nFLASH_EraseInitTypeDef e = {\n  .TypeErase   = FLASH_TYPEERASE_PAGES,\n  .PageAddress = 0x0800FC00,\n  .NbPages     = 1 };\nHAL_FLASHEx_Erase(&e, &bad);",
      },
    },
    {
      title: "Write 16 bits at a time",
      short: "Write",
      p: ["This chip writes **half-words**. A struct is therefore sent in pieces of 16 bits, and each piece takes about 52 µs.", "Writing a single byte or a whole 32-bit word causes a HardFault. HAL splits larger values for you."],
      code: {
        reg: "const uint16_t *p = (const uint16_t *)&s;\nvolatile uint16_t *to =\n    (volatile uint16_t *)0x0800FC00;\n\nFLASH->CR |= FLASH_CR_PG;\nfor (unsigned i = 0; i < sizeof s / 2; i++) {\n  to[i] = p[i];\n  while (FLASH->SR & FLASH_SR_BSY) { }\n}\nFLASH->CR &= ~FLASH_CR_PG;",
        hal: "const uint16_t *p = (const uint16_t *)&s;\nfor (unsigned i = 0; i < sizeof s / 2; i++)\n  HAL_FLASH_Program(\n      FLASH_TYPEPROGRAM_HALFWORD,\n      0x0800FC00 + 2 * i, p[i]);",
      },
    },
    {
      title: "Compare, then lock",
      short: "Check",
      p: ["Read the data back and compare it with the original. If it differs, the page may be worn out, or it was not erased.", "Then lock the controller again. It should only ever be open for the short moment in which you write."],
      code: { reg: "int ok = memcmp((void *)0x0800FC00,\n                &s, sizeof s) == 0;\nFLASH->CR |= FLASH_CR_LOCK;", hal: "int ok = memcmp((void *)0x0800FC00,\n                &s, sizeof s) == 0;\nHAL_FLASH_Lock();" },
    },
    {
      title: "How do you know it is valid?",
      short: "Magic + check",
      p: ["On the first start the page is full of `FF`. A **magic number** at the beginning tells you whether anything was ever saved. A **checksum** at the end proves that it is complete.", "Add a **version** too. After an update your struct may look different, and old data must not be misread."],
      code: { reg: "typedef struct {\n  uint16_t magic;      // 0xCAFE\n  uint16_t version;    // 2\n  uint16_t brightness;\n  uint32_t boots;\n  uint16_t check;      // over all fields above\n} settings_t;\n\nif (!load(&s)) s = defaults;" },
    },
    {
      title: "When should you save?",
      short: "When",
      kind: "try",
      p: ["Not at every change. Someone turning a knob causes a hundred new values in two seconds. Wait until nothing has changed for a while, and save **once**.", "Try it: set the knob, press the button, then press Reset. Your value is still there."],
      lab: "flash-settings",
    },
  ],
  quiz: {
    q: "You write a new value to an address that already holds 0x1234. What happens on this chip?",
    a: ["The new value replaces the old one", "The write is refused and PGERR is set", "The page is erased automatically"],
    ok: 1,
    why: "The controller first checks whether the place is empty (FFFF). If it is not, it skips the write and sets PGERR. You have to erase the page first.",
  },
};

/* ------------------------------------------------------------------ 3. wear and power cuts */

const lifeS = (v: Vars) => 10000 * Math.floor(1016 / v.size) * v.pages * v.every;
const inWords = (s: number) => (s < 3600 * 48 ? `${+(s / 3600).toFixed(1)} hours` : s < 86400 * 90 ? `${Math.round(s / 86400)} days` : s < 86400 * 365 * 100 ? `${+(s / 86400 / 365).toFixed(1)} years` : "over 100 years");

function SafeScene({ s, t, v }: SceneProps) {
  if (s === 1) {
    const k = clamp(loop(t, 7) * 1.25, 0, 1);
    const dead = k >= 1;
    return (
      <>
        <Box x={-250} y={-70} w={150} d={140} h={12} m="paper" shadow side="erases" sideSize={12} />
        <Box x={-238} y={-58} z={12} w={126} d={116} h={6 + k * 150} m={dead ? "red" : k > 0.8 ? "flash" : "sram"} label={`${Math.round(k * 10000).toLocaleString("en-US")}`} sub={dead ? "end of guarantee" : "of 10,000"} size={27} subSize={16} mono ms={60} />
        <Panel x={-40} y={-20} w={330} h={190} title="one erase…">
          {[["every second", "2.8 hours"], ["every minute", "7 days"], ["every hour", "14 months"], ["every day", "27 years"]].map(([a, b], i) => (
            <g key={a} transform={`translate(18 ${64 + i * 33})`} fontSize={20}>
              {Math.floor(t / 1.6) % 4 === i && <rect x={-6} y={-22} width={308} height={30} fill="var(--jumper)" />}
              <text className="t-sans" fill={Math.floor(t / 1.6) % 4 === i ? "var(--jumper-ink)" : "var(--screen-ink)"}>
                {a}
              </text>
              <text x={296} textAnchor="end" className="t-mono" fill={Math.floor(t / 1.6) % 4 === i ? "var(--jumper-ink)" : i < 2 ? "#ff9d92" : "var(--m-time)"}>
                {b}
              </text>
            </g>
          ))}
        </Panel>
      </>
    );
  }
  if (s === 5)
    return (
      <>
        <Board x={-310} y={-90} w={620} d={180} h={12} />
        {([["store.c", "in the simulator", "bus"], ["AN2594", "by ST", "flash"], ["NVS", "Zephyr", "periph"], ["LittleFS", "whole files", "sram"]] as [string, string, Mat][]).map(([n, u, m], i) => (
          <Box key={n} x={-294 + i * 150} y={-58} z={12} w={138} d={116} h={Math.floor(t / 1.4) % 4 === i ? 40 : 20} m={m} label={n} sub={u} size={22} subSize={13} hot={Math.floor(t / 1.4) % 4 === i} ms={280} />
        ))}
      </>
    );
  if (s === 6) {
    const L = lifeS(v) / 86400 / 365;
    const h = clamp(Math.log10(Math.max(L, 1e-4)) + 4, 0, 6.3) * 28;
    return (
      <>
        <Box x={-90} y={-80} w={180} d={160} h={12} m="paper" shadow side="expected life" sideSize={12} />
        <Box x={-76} y={-66} z={12} w={152} d={132} h={6 + h} m={L < 1 ? "red" : L < 10 ? "flash" : "time"} label={inWords(lifeS(v))} size={25} ms={300} />
        <Tag at={[90, -80, 12 + 6 + 5 * 28]} dx={40} dy={0} text="10 years" sub="a good goal" />
      </>
    );
  }
  const N = 12;
  const period = s === 2 ? 9 : 8;
  const k = loop(t, period);
  const f = Math.floor(k * (N + 3));
  const slot = (x: number, y: number, i: number, val: string | null, m: Mat, hot = false) => <Box key={`${x}${i}`} x={x + 8 + (i % 4) * 58} y={y + 8 + Math.floor(i / 4) * 56} z={22} w={52} d={50} h={val ? 16 : 3} m={val ? m : "core"} label={val ?? "FF"} size={17} mono hot={hot} ms={200} />;
  if (s === 2) {
    const n = Math.min(N, f);
    return (
      <>
        <Box x={-130} y={-96} w={248} d={184} h={22} m="paper" shadow side="page 62" sideSize={18} right="1 erase" rightSize={16} />
        {Array.from({ length: N }, (_, i) => slot(-130, -96, i, i < n ? `${20 + ((i * 7) % 13)}` : null, i === n - 1 ? "bus" : "off", i === n - 1))}
        <Tag at={[-130 + 8 + ((Math.max(1, n) - 1) % 4) * 58 + 26, -96 + 8 + Math.floor((Math.max(1, n) - 1) / 4) * 56, 40]} dx={90} dy={-70} text="the last one counts" sub={n >= N ? "full: now erase once" : `${n} saves, no erase`} />
      </>
    );
  }
  if (s === 3) {
    const move = k > 0.4 && k < 0.72;
    const er = k >= 0.78;
    const vals = [["a 7", 0], ["b 3", 1], ["a 8", 2], ["c 5", 3], ["b 4", 4], ["a 9", 5], ["a 10", 6], ["a 11", 7]] as [string, number][];
    const keep = ["c 5", "b 4", "a 11"];
    const m = move ? Math.floor(((k - 0.4) / 0.32) * 3) : k >= 0.72 ? 3 : 0;
    return (
      <>
        <Box x={-290} y={-70} w={248} d={128} h={22} m={er ? "paper" : "time"} shadow side={er ? "page 62: empty" : "page 62: valid"} sideSize={17} />
        <Box x={40} y={-70} w={248} d={128} h={22} m={er ? "time" : "paper"} shadow side={er ? "page 63: valid" : "page 63: empty"} sideSize={17} />
        {Array.from({ length: 8 }, (_, i) => slot(-290, -70, i, er ? null : vals[i][0], keep.includes(vals[i][0]) ? "bus" : "off"))}
        {Array.from({ length: 8 }, (_, i) => slot(40, -70, i, i < m ? keep[i] : null, "bus"))}
        {move && <Packet pts={[[-120, 0, 50], [70, -20, 70], [70 + m * 58, -40, 46]]} k={(((k - 0.4) / 0.32) * 3) % 1} label={keep[Math.min(2, m)]} m="bus" size={17} />}
        <Tag at={[-166, -70, 40]} dx={0} dy={-46} text={k < 0.4 ? "full" : move ? "newest values move" : er ? "now erase the old page" : "copy is complete"} sub={k < 0.4 ? "a, b and c, saved again and again" : undefined} />
      </>
    );
  }
  // 4: power cut
  const cut = k > 0.45;
  const back = k > 0.62;
  return (
    <>
      <Box x={-130} y={-96} w={248} d={184} h={22} m={cut && !back ? "off" : "paper"} shadow side={back ? "after the restart" : cut ? "no power" : "page 62"} sideSize={18} />
      {Array.from({ length: N }, (_, i) => {
        const half = i === 6 && k > 0.3;
        return slot(-130, -96, i, i < 6 ? `${41 + i}` : half ? (cut ? "2?" : "47") : null, half ? "red" : i === 5 && back ? "time" : "off", (i === 5 && back) || (i === 6 && k > 0.3 && !cut));
      })}
      {k > 0.3 && k < 0.5 && <Packet pts={[[180, -40, 80], [6, 24, 44]]} k={clamp((k - 0.3) / 0.2, 0, 0.95)} label="47" m="sram" size={19} />}
      {cut && !back && <Tag at={[-10, 0, 44]} dx={110} dy={-90} text="power is gone" sub="in the middle of a write" c="var(--bad)" />}
      {back && <Tag at={[-130 + 8 + 58 + 26, -96 + 8 + 56, 40]} dx={-120} dy={-90} text="46 is valid" sub="47 has a wrong checksum" anchor="middle" />}
    </>
  );
}

const safe: Lesson = {
  id: "flash-safe",
  title: "Wear and power cuts",
  intro: "A flash page survives about 10,000 erases, and power can fail at the worst moment. Two simple ideas protect your data from both.",
  minutes: 8,
  vars: { every: 60, size: 8, pages: 2 },
  Scene: SafeScene,
  steps: [
    {
      title: "10,000 erases, then no promise",
      short: "Wear",
      kind: "warn",
      p: ["Each erase damages the page a tiny bit. ST guarantees **10,000** cycles. After that, bits may no longer hold.", "It sounds like a lot. Save once per second with an erase each time, and you are there after 2.8 hours. Reading costs nothing."],
      lab: "bug-wear",
    },
    {
      title: "Write behind, not over",
      short: "Append",
      p: ["Why erase at all? Put the new value **behind** the old one and let the last one count. A page has room for 127 small records, so you need one erase for 127 saves.", "The page now lasts 127 times longer. This is called **wear levelling**."],
      code: { reg: "typedef struct {\n  uint16_t id;      // which variable\n  uint16_t lo, hi;  // its value\n  uint16_t check;   // written last\n} slot_t;           // 8 bytes" },
      lab: "flash-store",
    },
    {
      title: "Two pages take turns",
      short: "Two pages",
      p: ["When the page is full, copy the newest value of each variable to the second page. Only when the copy is complete do you erase the first one.", "So at **every** moment there is one complete set of data somewhere. Never erase your only copy."],
      code: { reg: "mark(B, FILLING);\ncopy_newest(A, B);\nerase(A);\nmark(B, VALID);" },
    },
    {
      title: "When the power fails halfway",
      short: "Power cut",
      p: ["Someone pulls the plug in the middle of a write. The record is half finished and contains nonsense.", "Because the checksum is written **last**, the program notices this at the next start, skips the damaged record and uses the one before."],
      lab: "flash-store",
    },
    {
      title: "Ready-made solutions",
      short: "Libraries",
      p: ["You don't have to write this yourself. ST describes the method in application note **AN2594** and supplies code. Zephyr has **NVS**. **LittleFS** gives you real files.", "The simulator project contains a small version, `store.c`, that you can read in ten minutes and copy into your own program."],
      code: { reg: "// store.c\nstore_init();\nstore_read(ID_SPEED, &speed);\nstore_write(ID_SPEED, speed);\n\n// Zephyr\nnvs_write(&fs, ID_SPEED,\n          &speed, sizeof speed);" },
      lab: "flash-store",
    },
    {
      title: "How long will it last?",
      short: "Life",
      kind: "try",
      p: ["Choose how often you save, how large a record is and how many pages share the work. Aim for ten years or more.", "If you need a value every second for years, use an FRAM or EEPROM chip on the I²C bus instead."],
      ctl: [
        { k: "every", label: "Save every", type: "seg", options: [[1, "1 s"], [10, "10 s"], [60, "1 min"], [600, "10 min"], [3600, "1 h"]] },
        { k: "size", label: "Record size", type: "seg", options: [[1016, "whole page"], [64, "64 B"], [16, "16 B"], [8, "8 B"]] },
        { k: "pages", label: "Pages", type: "range", min: 1, max: 8 },
      ],
      out: (v) => [
        ["Saves per erase", `${Math.floor(1016 / v.size)}`],
        ["Each page is erased every", inWords(Math.floor(1016 / v.size) * v.pages * v.every)],
        ["Reaches 10,000 erases after", inWords(lifeS(v))],
      ],
      lab: "bug-wear",
    },
  ],
  quiz: {
    q: "Why does a record get its checksum as the very last step?",
    a: ["Because it is the smallest part", "If the power fails earlier, the record is recognised as incomplete", "The flash controller requires it"],
    ok: 1,
    why: "As long as the checksum is missing, the record does not count. Everything before it can be interrupted without harm.",
  },
};

/* ------------------------------------------------------------------ 4. CPI */

const waits = (mhz: number) => (mhz <= 24 ? 0 : mhz <= 48 ? 1 : 2);
/** A model of the Cortex-M3 with 8-byte flash reads: average cycles per instruction. */
export function cpiOf(v: Vars) {
  const ws = waits(v.mhz);
  const bytes = 2 + (2 * v.wide) / 100;
  const straight = v.pre ? Math.max(1, (bytes / 8) * (1 + ws)) : 1 + (bytes / 8) * ws;
  return straight + (v.br / 100) * (2 + ws);
}

const CPU: Record<number, { bars: Bar[]; note: string; len: number }> = {
  1: { len: 16, note: "one instruction per cycle: CPI = 1", bars: Array.from({ length: 16 }, (_, i) => ({ r: 1, a: i, b: i + 0.86 })) },
  2: { len: 16, note: "1 cycle of work, 2 of waiting: CPI = 3", bars: Array.from({ length: 5 }, (_, i) => [{ r: 0, a: i * 3, b: i * 3 + 2.86 }, { r: 1, a: i * 3 + 3, b: i * 3 + 3.86 }]).flat() },
  3: { len: 16, note: "each fetch brings 4 instructions: CPI = 1", bars: [...Array.from({ length: 4 }, (_, i) => ({ r: 0, a: i * 4, b: i * 4 + 2.86 })), ...Array.from({ length: 13 }, (_, i) => ({ r: 1, a: i + 3, b: i + 3.86 }))] },
  4: { len: 16, note: "after the jump: 4 cycles without work", bars: [{ r: 0, a: 0, b: 2.86 }, { r: 0, a: 7, b: 9.86 }, { r: 0, a: 11, b: 13.86 }, ...[3, 4, 5].map((a) => ({ r: 1, a, b: a + 0.86 })), { r: 1, a: 6, b: 6.86 }, ...[11, 12, 13, 14, 15].map((a) => ({ r: 1, a, b: a + 0.86 }))] },
};

function CpiScene({ s, t, v }: SceneProps) {
  if (s === 6) {
    const c = cpiOf(v);
    const mips = v.mhz / c;
    return (
      <>
        <Box x={-190} y={-80} w={150} d={160} h={12} m="paper" shadow side="CPI" sideSize={12} />
        <Box x={-178} y={-68} z={12} w={126} d={136} h={c * 44} m={c > 2 ? "red" : c > 1.5 ? "flash" : "time"} label={c.toFixed(2)} sub="cycles" size={32} subSize={17} ms={280} />
        <Box x={40} y={-80} w={150} d={160} h={12} m="paper" shadow side="speed" sideSize={12} />
        <Box x={52} y={-68} z={12} w={126} d={136} h={mips * 2.6} m="sram" label={mips.toFixed(0)} sub="million/s" size={32} subSize={17} ms={280} />
      </>
    );
  }
  const worst = s === 5;
  const k = loop(t, 7);
  const cyc = worst ? Math.round(clamp((k - 0.15) / 0.75, 0, 1) * 1800000) : 0;
  const frozen = worst && k > 0.15 && k < 0.9;
  const now = loop(t, 8) * 18;
  const beat = Math.floor(now);
  const lane = CPU[s];
  const run = lane ? lane.bars.some((b) => b.r === 1 && b.a <= now && b.b > now) : !frozen;
  const fetch = lane?.bars.some((b) => b.r === 0 && b.a <= now && b.b > now);
  return (
    <>
      <Board x={-320} y={-170} w={640} d={170} h={12} />
      <Box x={-304} y={-146} z={12} w={136} d={118} h={frozen ? 40 : 24} m={frozen ? "red" : "flash"} label="Flash" sub={frozen ? "erasing" : s >= 2 ? "2 wait states" : "your code"} size={22} subSize={15} hot={fetch || frozen} ms={180} />
      <Trace pts={[[-168, -88], [-120, -88]]} z={12} c="var(--m-bus)" w={6} flow={fetch ? 2 : 0} />
      <Box x={-120} y={-146} z={12} w={196} d={118} h={8} m="dark" />
      {Array.from({ length: 4 }, (_, i) => {
        const full = !frozen && (s === 1 || (s >= 3 && !(s === 4 && now > 6.9 && now < 10)) || i === 0);
        return <Box key={i} x={-112 + i * 47} y={-136} z={20} w={43} d={98} h={full ? 14 : 2} m={full ? "flash" : "off"} label={full ? ["LDR", "ADD", "CMP", s === 4 ? "BNE" : "STR"][i] : ""} size={15} mono dir="y" ms={160} hot={!frozen && run && beat % 4 === i} />;
      })}
      <Trace pts={[[76, -88], [140, -88]]} z={12} c="var(--m-bus)" w={6} flow={run ? 2 : 0} />
      <Chip x={150} y={-150} z={12} w={130} d={126} h={18} pins={7} label="Core" sub={frozen ? "waits" : run ? "works" : "waits"} size={24} subSize={18} dot={false} hot={run && !frozen} />
      {s >= 3 && !worst && <Silk x={-22} y={-14} z={12} text="prefetch buffer, 8 bytes per fetch" size={15} />}
      {lane && <Lanes x={-200} y={170} w={480} names={["fetch", "execute"]} mats={["flash", "sram"]} bars={lane.bars} now={Math.min(lane.len, now)} len={lane.len} note={lane.note} />}
      {worst && (
        <Panel x={-200} y={170} w={480} h={130}>
          <text x={24} y={50} fontSize={34} className="t-mono" fill={frozen ? "#ff9d92" : "var(--screen-ink)"}>
            {cyc.toLocaleString("en-US")}
          </text>
          <text x={250} y={48} fontSize={19} className="t-sans" fill="var(--screen-ink)">
            cycles
          </text>
          <text x={24} y={92} fontSize={19} className="t-sans" fill="var(--screen-dim)">
            {frozen ? "for the next single instruction" : k >= 0.9 ? "the erase is over, the core goes on" : "an erase begins…"}
          </text>
        </Panel>
      )}
    </>
  );
}

const cpu: Lesson = {
  id: "flash-cpu",
  title: "What flash does to the CPU",
  intro: "Your program runs straight out of flash, so a slow flash means a slow processor. CPI tells you how slow, and an erase shows the worst case.",
  minutes: 8,
  vars: { mhz: 72, pre: 1, br: 15, wide: 30 },
  Scene: CpiScene,
  steps: [
    {
      title: "CPI: cycles per instruction",
      short: "CPI",
      p: ["**CPI** is the average number of clock cycles the processor needs for one instruction. The pipeline of the Cortex-M3 can finish a simple one in every cycle, so the ideal is **1**.", "At 72 MHz and CPI 1 that is 72 million instructions per second. With CPI 2 it is only half."],
    },
    {
      title: "Flash is slower than the core",
      short: "Wait states",
      p: ["Flash cannot deliver in one cycle at 72 MHz. The core has to wait two more cycles, the **wait states**. If every instruction were fetched on its own, CPI would be 3.", "Up to 24 MHz no waiting is needed, up to 48 MHz one cycle."],
      code: { reg: "// 0 to 24 MHz: 0 wait states\n// 24 to 48 MHz: 1\n// 48 to 72 MHz: 2\nFLASH->ACR = FLASH_ACR_PRFTBE\n           | FLASH_ACR_LATENCY_2;" },
    },
    {
      title: "The prefetch buffer hides it",
      short: "Prefetch",
      p: ["Each read brings **8 bytes** at once, enough for four short instructions. While the core works on them, the next 8 bytes are already on their way.", "As long as the code runs straight ahead, the core hardly notices that flash is slow."],
    },
    {
      title: "Jumps and tables cost cycles",
      short: "Jumps",
      p: ["A jump makes the prefetched bytes useless. The core waits for the new ones and refills its pipeline, which takes about four cycles at 72 MHz.", "Constants in flash are another cost. While a table is read, no instruction can be fetched. Real programs therefore often end up between 1.3 and 2."],
    },
    {
      title: "The worst case: an erase",
      short: "Erase",
      kind: "warn",
      p: ["During an erase or a write, flash answers **nobody**. The next instruction is in flash, so the core stands still. Not slowly, but completely.", "25 ms are 1,800,000 cycles for one instruction. No interrupt helps, because its handler is in flash too."],
      lab: "flash-freeze",
    },
    {
      title: "Work out your CPI",
      short: "Try it",
      kind: "try",
      p: ["Change the clock and the kind of code. This is a simple model, but it shows the main effects. Is 72 MHz really three times as fast as 24 MHz?", "To measure the real value, read `DWT->CYCCNT` before and after your code."],
      ctl: [
        { k: "mhz", label: "Clock", type: "seg", options: [[24, "24 MHz"], [48, "48 MHz"], [72, "72 MHz"]] },
        { k: "pre", label: "Prefetch buffer", type: "seg", options: [[1, "on"], [0, "off"]] },
        { k: "br", label: "Jumps that are taken", type: "range", min: 0, max: 40, fmt: (n) => `${n}%` },
        { k: "wide", label: "32-bit instructions", type: "range", min: 0, max: 100, step: 5, fmt: (n) => `${n}%` },
      ],
      out: (v) => [
        ["Wait states", `${waits(v.mhz)}`],
        ["CPI", cpiOf(v).toFixed(2)],
        ["Million instructions per second", (v.mhz / cpiOf(v)).toFixed(0)],
      ],
    },
  ],
  quiz: {
    q: "Why can't even the most urgent interrupt run while a flash page is being erased?",
    a: ["Interrupts are switched off by the erase", "Its handler and the vector table are in flash, and flash does not answer", "The NVIC has no clock"],
    ok: 1,
    why: "The interrupt request is remembered, but the core cannot read the address or the code of the handler until the erase is over. If both are in SRAM, it works.",
  },
};

/* ------------------------------------------------------------------ 5. FreeRTOS */

const lostBytes = (v: Vars) => Math.max(0, Math.floor((v.ms / 1000) * (v.baud / 10)) - 1);

function FreezeScene({ s, t, v }: SceneProps) {
  const k = loop(t, 7);
  if (s === 1 || s === 3) {
    const ice = k > 0.35 && k < 0.8;
    const beat = Math.floor(t * 2.4) % 4;
    const names = ["Save", "Display", "Comm", "Motor"];
    const pr = s === 3 ? [5, 1, 3, 4] : [1, 2, 3, 4];
    return (
      <>
        <Board x={-310} y={-120} w={630} d={240} h={12} name={ice ? "everything waits" : "FreeRTOS is running"} />
        {names.map((n, i) => (
          <Box key={n} x={-294 + i * 96} y={-96} z={12} w={86} d={96} h={16 + pr[i] * 14} m={ice ? "off" : (["sram", "periph", "flash", "time"] as Mat[])[i]} label={n} sub={ice ? "frozen" : beat === i ? "running" : `priority ${pr[i]}`} size={17} subSize={13.5} hot={!ice && beat === i} ms={ice ? 120 : 260} />
        ))}
        <Box x={-294} y={24} z={12} w={374} d={62} h={ice ? 14 : 26} m={ice ? "off" : "red"} label="all interrupts" sub={ice ? "remembered, but not served" : "tick, USART, button"} size={18} subSize={14.5} ms={160} />
        <Box x={116} y={-96} z={12} w={186} d={182} h={ice ? 62 : 18} m={ice ? "red" : "flash"} label="Flash" sub={ice ? "erasing, 25 ms" : "answers"} size={28} subSize={18} hot={ice} ms={300} />
        {ice && <Tag at={[-160, -96, 90]} dx={0} dy={-40} text={s === 3 ? "priority 5 froze as well" : "nothing runs"} sub={s === 3 ? "the core itself stands still" : "1,800,000 cycles"} c="var(--bad)" />}
      </>
    );
  }
  if (s === 2 || s >= 7) {
    const ms = s >= 7 ? v.ms : 25;
    const lb = s >= 7 ? lostBytes(v) : 287;
    const e = s >= 7 ? 1 : clamp((k - 0.12) / 0.55, 0, 1);
    const wd = clamp(1 - (e * ms) / 100, 0, 1);
    const M: [string, string, number, Mat][] = [
      ["ticks", `${Math.round(e * (ms - 1))}`, (e * (ms - 1)) / 40, "bus"],
      ["bytes", `${Math.round(e * lb)}`, clamp((e * lb) / 500, 0, 1.3), "periph"],
      ["turns", `${Math.floor((e * ms) / 5)}`, (e * ms) / 45, "time"],
    ];
    return (
      <>
        <Board x={-310} y={-110} w={620} d={220} h={12} name={`during ${Math.round(e * ms)} ms`} />
        {M.map(([n, val, h, m], i) => (
          <Box key={n} x={-290 + i * 138} y={-80} z={12} w={122} d={130} h={12 + h * 90} m={m} label={val} sub={`${n} lost`} size={34} subSize={17} ms={80} />
        ))}
        <Box x={140} y={-80} z={12} w={150} d={130} h={12 + wd * 100} m={wd < 0.3 ? "red" : "sram"} label={wd <= 0 ? "reset" : `${Math.round(wd * 100)} ms`} sub="on the watchdog" size={26} subSize={16} ms={80} />
      </>
    );
  }
  if (s === 4) {
    const n = Math.floor(k * 9);
    return (
      <>
        <Board x={-320} y={-140} w={640} d={270} h={12} />
        {["Knob", "Button", "Console"].map((q, i) => (
          <g key={q}>
            <Box x={-304} y={-126 + i * 82} z={12} w={124} d={70} h={n % 3 === i ? 28 : 14} m={(["bus", "periph", "time"] as Mat[])[i]} label={q} size={19} hot={n % 3 === i} ms={180} />
            <Trace pts={[[-180, -91 + i * 82], [-152, -91 + i * 82], [-152, -4], [-126, -4]]} z={12} c="var(--m-bus)" w={4} />
          </g>
        ))}
        <Slots x={-126} y={-36} n={3} w={48} items={Array.from({ length: 3 }, (_, i) => (i < n % 4 ? "Δ" : null))} />
        <Silk x={-40} y={48} z={12} text="changes" size={17} />
        <Trace pts={[[42, -4], [78, -4]]} z={12} c="var(--m-bus)" w={5} flow={1} />
        <Box x={78} y={-60} z={12} w={116} d={110} h={34} m="sram" label="Storage" sub="the only writer" size={20} subSize={14.5} hot />
        <Trace pts={[[194, -4], [226, -4]]} z={12} c="var(--m-bus)" w={5} flow={k > 0.7 ? 2 : 0} />
        <Box x={226} y={-60} z={12} w={84} d={110} h={k > 0.7 ? 34 : 18} m="flash" label="Flash" size={19} dir="y" ms={240} />
      </>
    );
  }
  if (s === 5) {
    const now = loop(t, 9) * 42;
    const beats = (r: number, skip: (a: number) => boolean) => Array.from({ length: 11 }, (_, i) => i * 4).filter((a) => !skip(a)).map((a) => ({ r, a, b: a + 1 }));
    return (
      <>
        <Lanes x={-240} y={-60} w={500} names={["Motor", "flash"]} mats={["time", "red"]} len={42} now={now} bars={[...beats(0, (a) => a > 11 && a < 29), { r: 1, a: 12, b: 29 }]} note="erase when a value has to be saved" />
        <Lanes x={-60} y={150} w={500} names={["Motor", "flash"]} mats={["time", "red"]} len={42} now={now} bars={[...beats(0, (a) => a < 10), { r: 1, a: 0, b: 10 }, { r: 1, a: 18, b: 18.5 }, { r: 1, a: 30, b: 30.5 }]} note="erase before the start, then only write" />
      </>
    );
  }
  // 6: keep going without flash
  const ice = k > 0.2 && k < 0.85;
  const n = Math.floor(t * 5) % 8;
  return (
    <>
      <Board x={-320} y={-150} w={640} d={300} h={12} />
      <Box x={-304} y={-40} z={12} w={104} d={84} h={24} m="periph" label="USART" sub="keeps receiving" size={18} subSize={12.5} hot />
      <Trace pts={[[-200, 0], [-150, 0], [-150, -86], [-110, -86]]} z={12} c="var(--m-bus)" w={5} flow={1.6} />
      <Trace pts={[[-150, 0], [-150, 86], [-110, 86]]} z={12} c="var(--m-sram)" w={5} flow={1.6} />
      <Box x={-110} y={-126} z={12} w={130} d={80} h={26} m="bus" label="DMA" sub="needs no code" size={20} subSize={14} hot />
      <Box x={-110} y={46} z={12} w={130} d={80} h={26} m="sram" label="handler" sub="in SRAM" size={20} subSize={14} hot />
      <Trace pts={[[20, -86], [60, -86], [60, -20], [84, -20]]} z={12} c="var(--m-bus)" w={5} flow={1.6} />
      <Trace pts={[[20, 86], [60, 86], [60, 20], [84, 20]]} z={12} c="var(--m-sram)" w={5} flow={1.6} />
      <Box x={84} y={-54} z={12} w={110} d={108} h={10} m="dark" />
      {Array.from({ length: 8 }, (_, i) => (
        <Box key={i} x={90 + (i % 4) * 26} y={-46 + Math.floor(i / 4) * 48} z={22} w={22} d={42} h={i <= n ? 16 : 4} m={i <= n ? "sram" : "off"} size={12} ms={120} />
      ))}
      <Silk x={139} y={68} z={12} text="buffer in SRAM" size={15} />
      <Box x={214} y={-126} z={12} w={92} d={108} h={ice ? 50 : 18} m={ice ? "red" : "flash"} label="Flash" sub={ice ? "erasing" : ""} size={18} subSize={14} ms={260} />
      <Box x={214} y={6} z={12} w={92} d={108} h={ice ? 12 : 26} m={ice ? "off" : "time"} label="Tasks" sub={ice ? "frozen" : "running"} size={18} subSize={14} ms={200} />
    </>
  );
}

const freeze: Lesson = {
  id: "flash-freertos",
  title: "Flash and FreeRTOS: the big freeze",
  intro: "One erase of one page stops every task and every interrupt for 25 ms. See what that breaks, and how to design around it.",
  minutes: 9,
  vars: { ms: 25, baud: 115200 },
  Scene: FreezeScene,
  steps: [
    {
      title: "One erase stops them all",
      short: "The freeze",
      kind: "warn",
      p: ["Your lowest task erases a page to save a setting. The processor can no longer read any code, and **the whole system stands still** for 20 to 40 ms.", "Not one task runs, not one interrupt. On larger chips it is worse. A 128 KB sector of an STM32F4 takes about a **second**."],
      lab: "flash-freeze",
    },
    {
      title: "What gets lost",
      short: "Losses",
      kind: "warn",
      p: ["**Time:** the tick interrupt can only be remembered once. FreeRTOS loses 24 of 25 ticks, and every delay gets longer. **Data:** at 115,200 baud 288 bytes arrive, and the USART holds one.", "**Safety:** a watchdog keeps counting, and a control loop misses its turns. Timers, PWM and DMA carry on, because they need no code."],
    },
    {
      title: "Priorities don't help",
      short: "Priority",
      p: ["It makes no difference whether the task that erases has the highest or the lowest priority. FreeRTOS decides who gets the processor, and here the processor itself is stuck.", "`taskENTER_CRITICAL` or `vTaskSuspendAll` don't help either. You can only choose **when** it happens."],
    },
    {
      title: "One task owns the flash",
      short: "One owner",
      p: ["Two tasks that use the flash controller at the same time disturb each other. Give it to a single **Storage** task. All others send their changes through a queue.", "This task can also collect: it waits until it has been quiet for half a second and then saves only the last value."],
      code: { reg: "void setting_save(uint16_t id, uint32_t v)\n{\n  change_t c = { id, v };\n  xQueueSend(changes, &c, 0);\n}\n\n// Storage task, lowest priority\nxQueueReceive(changes, &c, portMAX_DELAY);\nstore_write(c.id, c.value);" },
      lab: "app-settings",
    },
    {
      title: "Erase early, write often",
      short: "Erase early",
      p: ["A write stops the processor for only **52 µs**. The erase is the problem, and it can be done ahead of time.", "Erase before the scheduler starts, or while the motor stands still. During operation, only write behind the old data. This one idea solves most cases."],
      code: { reg: "int main(void)\n{\n  board_init();\n  store_init();\n  if (store_free() < 40)\n    store_cleanup();   // 25 ms, nobody waits\n  xTaskCreate(...);\n  vTaskStartScheduler();\n}" },
      lab: "flash-freeze",
    },
    {
      title: "What must go on without flash",
      short: "Keep going",
      p: ["For receiving, let **DMA** fill a buffer in SRAM. It needs no instructions, so an erase does not disturb it.", "If code has to run, put it into SRAM: the handler, the erase loop **and** the vector table. The handler needs a priority of 0 to 4 and must not call FreeRTOS. Afterwards, `xTaskCatchUpTicks` corrects the time."],
      code: { reg: "__RAM_FUNC void USART1_IRQHandler(void)\n{\n  ring[head++ % 512] = USART1->DR;\n}\n\nSCB->VTOR = (uint32_t)ram_vectors;\n\ntaskENTER_CRITICAL();\nerase_from_ram(page);  // __RAM_FUNC\ntaskEXIT_CRITICAL();\nxTaskCatchUpTicks(missed);" },
      lab: "flash-ram",
    },
    {
      title: "Work out the damage",
      short: "Try it",
      kind: "try",
      p: ["Choose the erase time of your chip and your baud rate. Then open the simulator and compare: set `PREPARE` to 0 and to 1, and look at the light blue bars.", "Other ways out are a chip with two flash banks, or a small FRAM or EEPROM next to the processor."],
      ctl: [
        { k: "ms", label: "Erase time", type: "range", min: 20, max: 40, fmt: (n) => `${n} ms` },
        { k: "baud", label: "Baud rate", type: "seg", options: [[9600, "9,600"], [115200, "115,200"], [921600, "921,600"]] },
      ],
      out: (v) => [
        ["Cycles without an instruction", (v.ms * 72000).toLocaleString("en-US")],
        ["Ticks lost at 1 kHz", `${v.ms - 1}`],
        ["Received bytes lost", `${lostBytes(v)}`],
        ["A 5 ms control loop misses", `${Math.floor(v.ms / 5)} turns`],
      ],
      lab: "flash-freeze",
    },
  ],
  quiz: {
    q: "A FreeRTOS task with priority 1 erases a flash page. What happens to a motor task with priority 5?",
    a: ["It keeps running, because it is more urgent", "It stands still until the erase is over", "FreeRTOS moves the erase to idle time"],
    ok: 1,
    why: "The processor cannot fetch any instruction from flash, so no task can run. Priorities only decide between tasks when the processor works.",
  },
};

export const flash = [map, saving, safe, cpu, freeze];
