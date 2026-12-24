import { Board, Box, Chip, Cyl, Packet, Panel, Tag, Trace, clamp, loop, type V3 } from "../iso/kit";
import type { Lesson, SceneProps } from "./types";

/* ------------------------------------------------------------------ */
/* 19. ADC                                                             */
/* ------------------------------------------------------------------ */

const toCode = (v: number) => Math.min(4095, Math.floor((v / 3.3) * 4096));

function AdcScene({ s, t, v }: SceneProps) {
  const T = 6;
  const k = loop(t, T);
  const live = s === 1;
  const volt = s === 7 ? v.mv / 1000 : live ? 1.65 + 1.4 * Math.sin(t * 0.8) : 2.17;
  const code = toCode(volt);
  const samp = s === 2 ? k < 0.6 : s === 5 ? k < 0.55 : false;
  const charge = s === 2 ? 1 - Math.exp(-k * 9) : s === 5 ? 1 - Math.exp(-Math.min(k, 0.55) * 9) : 1;
  const sar = s === 3;
  const nb = sar ? clamp(Math.floor((k - 0.06) * 15), 0, 12) : s === 1 || s >= 4 ? 12 : 0;
  // trial history
  const trials: { lo: number; hi: number; guess: number; keep: boolean }[] = [];
  let lo = 0;
  for (let i = 11; i >= 0; i--) {
    const g = lo + (1 << i);
    const keep = code >= g;
    trials.push({ lo, hi: lo + (2 << i), guess: g, keep });
    if (keep) lo = g;
  }
  const chans = s === 6;
  const ch = chans ? Math.floor(t / 1.2) % 4 : 0;
  const chV = [2.17, 0.62, 3.02, 1.4];
  const cx0 = 26;
  const yOf = (c: number) => 152 - (c / 4096) * 118;
  return (
    <>
      <Board x={-310} y={-60} w={600} d={220} h={12} name="ADC1" />
      {/* source */}
      {chans ? (
        chV.map((_, i) => <Box key={i} x={-296} y={-48 + i * 46} z={12} w={76} d={40} h={i === ch ? 22 : 10} m={i === ch ? "periph" : "off"} label={`PA${i}`} size={17} mono hot={i === ch} />)
      ) : (
        <>
          <Cyl x={-256} y={24} z={12} r={34} h={22} m="metal" />
          <Cyl x={-256} y={24} z={34} r={17} h={16} m="dark" />
          <Tag at={[-256, 24, 50]} dx={-28} dy={-62} text={`${volt.toFixed(2)} V`} sub="on PA0" anchor="middle" size={20} mono />
        </>
      )}
      <Trace pts={chans ? [[-220, -28 + ch * 46], [-205, -28 + ch * 46], [-205, 24], [-170, 24]] : [[-212, 24], [-170, 24]]} z={12} c="var(--m-periph)" w={5} flow={1} />
      {/* sample switch and capacitor */}
      <Box x={-170} y={2} z={12} w={64} d={46} h={samp ? 8 : 22} m={samp ? "time" : "core"} label={samp ? "closed" : "open"} size={15} hot={s === 2} ms={200} />
      <Trace pts={[[-106, 24], [-70, 24]]} z={12} c={samp ? "var(--m-periph)" : "var(--trace)"} w={5} flow={samp ? 1.5 : 0} />
      <Cyl x={-46} y={24} z={12} r={19} h={46} m="paper" />
      <Cyl x={-46} y={24} z={12} r={17} h={4 + 38 * charge * (volt / 3.3)} m="periph" ms={60} />
      <Trace pts={[[-22, 24], [16, 24]]} z={12} c={sar ? "var(--m-periph)" : "var(--trace)"} w={5} flow={sar ? 1 : 0} />
      <Box x={16} y={-14} z={12} w={106} d={78} h={24} m={sar ? "bus" : "core"} label="Compare" sub={sar && nb > 0 ? (trials[nb - 1].keep ? "higher: 1" : "lower: 0") : "and halve"} size={18} subSize={15} hot={sar} />
      <Trace pts={[[122, 24], [160, 24]]} z={12} c={sar ? "var(--m-bus)" : "var(--trace)"} w={5} flow={sar ? 1 : 0} />
      <Box x={160} y={-20} z={12} w={114} d={90} h={18} m="sram" label={nb === 12 ? `${chans ? toCode(chV[ch]) : code}` : "…"} sub="DR" size={30} subSize={16} mono hot={s === 4} />
      {/* result bits */}
      {Array.from({ length: 12 }, (_, i) => {
        const bit = ((chans ? toCode(chV[ch]) : code) >> (11 - i)) & 1;
        const show = i < nb;
        return <Box key={i} x={-190 + i * 38} y={102} z={12} w={34} d={42} h={show ? 10 + bit * 8 : 5} m={show ? (bit ? "bus" : "core") : "off"} label={show ? `${bit}` : "·"} size={20} mono hot={sar && i === nb - 1} ms={200} />;
      })}
      {(sar || s === 1) && (
        <Panel x={-300} y={-170} w={430} h={176}>
          <text x={18} y={26} fontSize={14} className="t-sans" fill="var(--screen-dim)">{sar ? "guess, compare, keep or drop" : "voltage in, number out"}</text>
          {sar ? (
            <>
              {trials.slice(0, Math.max(1, nb)).map((q, i) => (
                <g key={i}>
                  <rect x={cx0 + i * 31} y={yOf(q.hi)} width={29} height={Math.max(1.5, yOf(q.lo) - yOf(q.hi))} fill="var(--screen-line)" />
                  <path d={`M${cx0 + i * 31} ${yOf(q.guess)}h29`} stroke={q.keep ? "var(--m-bus)" : "var(--screen-dim)"} strokeWidth={3} />
                </g>
              ))}
              <path d={`M${cx0} ${yOf(code)}H400`} stroke="var(--m-periph)" strokeWidth={2} strokeDasharray="6 4" />
            </>
          ) : (
            <path d={Array.from({ length: 187 }, (_, i) => { const tt = t - (186 - i) * 0.025; return `${i ? "L" : "M"}${cx0 + i * 2} ${yOf(toCode(1.65 + 1.4 * Math.sin(tt * 0.8)))}`; }).join("")} fill="none" stroke="var(--m-periph)" strokeWidth={3} />
          )}
        </Panel>
      )}
      {s === 5 && (
        <Panel x={-300} y={-170} w={430} h={130}>
          {[[55.5, "sampling 55.5", "var(--m-periph)"], [12.5, "12.5", "var(--m-bus)"]].map(([c, l, f], i) => {
            const w = ((c as number) / 68) * 386;
            const x = i ? 22 + (55.5 / 68) * 386 : 22;
            return (
              <g key={i}>
                <rect x={x} y={40} width={w - 2} height={34} fill={f as string} />
                <text x={x + w / 2} y={63} fontSize={16} textAnchor="middle" className="t-sans" fill="#2a0a18">{l as string}</text>
              </g>
            );
          })}
          <path d={`M${22 + k * 386} 32V84`} stroke="var(--screen-ink)" strokeWidth={2} />
          <text x={22} y={106} fontSize={16} className="t-sans" fill="var(--screen-ink)">68 cycles at 12 MHz = 5.67 µs</text>
        </Panel>
      )}
    </>
  );
}

const adc: Lesson = {
  id: "adc",
  title: "The ADC: turning volts into numbers",
  intro: "Sensors speak in voltages. The analog-to-digital converter plays a fast guessing game to turn each one into a 12-bit number.",
  minutes: 8,
  vars: { mv: 1650 },
  Scene: AdcScene,
  steps: [
    {
      title: "0 to 3.3 V becomes 0 to 4095",
      short: "Range",
      p: [
        "The ADC divides the range from 0 V to the supply voltage into 4,096 steps. One step is 3.3 V ÷ 4096, about 0.8 mV.",
        "The knob gives a voltage, and the register follows as a number. Never put more than 3.3 V on an analog pin.",
      ],
      code: { reg: "ADC1->CR2 |= ADC_CR2_ADON;     // start\nwhile (!(ADC1->SR & ADC_SR_EOC)) { }\nuint16_t raw = ADC1->DR;", hal: "HAL_ADC_Start(&hadc1);\nHAL_ADC_PollForConversion(&hadc1, 10);\nuint16_t raw = HAL_ADC_GetValue(&hadc1);" },
    },
    {
      title: "First, hold the voltage still",
      short: "Sample",
      p: [
        "A switch closes and a tiny capacitor charges up to the pin's voltage. Then the switch opens and the capacitor holds that value.",
        "A weak source, such as a large resistor divider, needs more time to fill the capacitor. If you cut it short, the reading is too low or depends on the previous channel.",
      ],
      code: { reg: "// ch 0: 55.5 cycles\nADC1->SMPR2 |= 5 << 0;", hal: "cfg.SamplingTime =\n    ADC_SAMPLETIME_55CYCLES_5;" },
    },
    {
      title: "Then guess, twelve times",
      short: "Guessing",
      p: [
        "Is it more than half? Yes: write 1 and stay in the upper half. More than three quarters? No: write 0. Each answer gives one bit.",
        "Twelve questions narrow it down to one of 4,096 steps. This is called **successive approximation**.",
      ],
    },
    {
      title: "Read the result",
      short: "Result",
      p: [
        "The number lands in the data register **DR**. Reading it clears the “conversion done” flag.",
        "To get volts, multiply by 3.3 and divide by 4096. Stay in integers where you can, since this chip has no floating-point unit.",
      ],
      code: { reg: "uint32_t mv = raw * 3300UL / 4096;" },
    },
    {
      title: "How long does it take?",
      short: "Timing",
      p: [
        "Sampling time plus 12.5 cycles. With 55.5 cycles of sampling at 12 MHz, that is 5.67 µs, or 176,000 readings per second.",
        "The ADC clock must stay at or below 14 MHz. From 72 MHz, dividing by 6 gives 12 MHz.",
      ],
      code: { reg: "RCC->CFGR |= RCC_CFGR_ADCPRE_DIV6;", hal: "clk.PeriphClockSelection = RCC_PERIPHCLK_ADC;\nclk.AdcClockSelection = RCC_ADCPCLK2_DIV6;\nHAL_RCCEx_PeriphCLKConfig(&clk);" },
    },
    {
      title: "Many channels, one register",
      short: "Scan",
      kind: "warn",
      p: [
        "In **scan mode** the ADC works through a list of channels by itself. But there is only one DR, and each result overwrites the one before.",
        "The core is easily too slow to collect them all. The next lesson, DMA, solves this.",
      ],
    },
    {
      title: "Measure something",
      short: "Try it",
      kind: "try",
      p: ["Set the input voltage and read the result the way your code would. The last bits of a real reading always flicker a little. Averaging helps."],
      ctl: [{ k: "mv", label: "Voltage on PA0", type: "range", min: 0, max: 3300, step: 5, fmt: (n) => `${(n / 1000).toFixed(3)} V` }],
      out: (v) => {
        const c = toCode(v.mv / 1000);
        return [
          ["DR", `${c}`],
          ["Hex", `0x${c.toString(16).toUpperCase().padStart(3, "0")}`],
          ["Back in millivolts", `${Math.floor((c * 3300) / 4096)} mV`],
        ];
      },
      lab: "knob-pwm",
    },
  ],
  quiz: {
    q: "A 12-bit reading is 2048 with a 3.3 V supply. What is the voltage?",
    a: ["About 2.05 V", "About 1.65 V", "About 0.8 V"],
    ok: 1,
    why: "2048 is half of 4096, so the input is half of 3.3 V.",
  },
};

/* ------------------------------------------------------------------ */
/* 20. DMA                                                             */
/* ------------------------------------------------------------------ */

function DmaScene({ s, t }: SceneProps) {
  const cpuCopies = s === 1;
  const N = 8;
  const beat = 0.75;
  const circular = s >= 5;
  const beats = Math.floor(t / beat);
  // one-shot transfers rest for a few beats, then start over
  const q = circular ? beats : beats % (N + 5);
  const f = (t % beat) / beat;
  const idx = circular ? q % N : Math.min(q, N);
  const moving = s === 2 ? false : circular || q < N;
  const val = (i: number) => 2000 + ((i * 137) % 190);
  const filled = (i: number) => (s === 2 ? false : circular ? true : i < Math.min(q, N) || (i === q && f > 0.9));
  const label = (i: number) => {
    const lap = circular ? Math.floor(q / N) - (i >= idx ? 1 : 0) : 0;
    const n = lap * N + i;
    return n < 0 ? "0" : `${val(n)}`;
  };
  const cndtr = s === 2 ? N : circular ? N - idx : N - Math.min(q, N);
  const half = s >= 4 && (circular ? idx >= 4 && idx < 6 : q >= 4 && q < 6);
  const full = s >= 4 && (circular ? q >= N && idx < 2 : q >= N);
  const direct: V3[] = [[-216, 30, 44], [-60, 30, 60], [20, 30, 60], [80 + (idx % 4) * 56, 20 + Math.floor((idx % N) / 4) * 66, 46]];
  const viaCpu: V3[] = [[-216, 30, 44], [-60, -96, 60], [80 + (idx % 4) * 56, 20 + Math.floor((idx % N) / 4) * 66, 46]];
  const work = ["PID loop", "display", "PID loop", "logging"][Math.floor(t / 1.5) % 4];
  return (
    <>
      <Board x={-310} y={-170} w={620} d={330} h={12} />
      <Box x={-290} y={-14} z={12} w={104} d={90} h={22} m="periph" label="ADC1" sub="DR" size={20} subSize={16} hot={moving && f < 0.2} />
      <Chip x={-110} y={-150} z={12} w={110} d={110} h={18} pins={7} m="chip" label="Core" sub={cpuCopies ? "copying" : s === 6 ? "asleep" : work} size={20} subSize={15} hot={cpuCopies || half || full} dot={false} />
      <Box x={-110} y={-10} z={12} w={110} d={86} h={20} m={cpuCopies ? "off" : "bus"} label="DMA1" sub={cpuCopies ? "idle" : `CNDTR = ${cndtr}`} size={20} subSize={15} hot={s === 2} o={cpuCopies ? 0.65 : 1} />
      {!cpuCopies && (
        <>
          <Trace pts={[[-186, 32], [-110, 32]]} z={12} c="var(--m-bus)" w={5} flow={moving ? 1.4 : 0} />
          <Trace pts={[[0, 32], [46, 32]]} z={12} c="var(--m-bus)" w={5} flow={moving ? 1.4 : 0} />
        </>
      )}
      {cpuCopies && <Trace pts={[[-238, -14], [-238, -95], [-126, -95]]} z={12} c="var(--m-bus)" w={5} flow={1.4} />}
      {cpuCopies && <Trace pts={[[16, -95], [160, -95], [160, -20]]} z={12} c="var(--m-bus)" w={5} flow={1.4} />}
      <Box x={46} y={-20} z={12} w={248} d={156} h={20} m="paper" side="buffer in SRAM" sideSize={15} />
      {Array.from({ length: N }, (_, i) => (
        <Box
          key={i}
          x={56 + (i % 4) * 58}
          y={-8 + Math.floor(i / 4) * 70}
          z={32}
          w={52}
          d={62}
          h={filled(i) ? 18 : 6}
          m={filled(i) ? (s >= 4 && i < 4 ? "sram" : s >= 4 ? "time" : "sram") : "off"}
          label={filled(i) ? label(i) : `${i}`}
          size={16.5}
          mono
          hot={moving && i === idx % N && f > 0.7}
          ms={180}
        />
      ))}
      {moving && <Packet pts={cpuCopies ? viaCpu : direct} k={clamp(f * 1.15, 0, 1)} label={`${val(circular ? q : idx)}`} m="periph" size={15} />}
      {s === 2 && (
        <>
          <Tag at={[-238, -14, 34]} dx={-16} dy={-64} text="CPAR" sub="from here" mono anchor="middle" />
          <Tag at={[84, -8, 40]} dx={150} dy={-84} text="CMAR" sub="to here" mono />
          <Tag at={[-55, 76, 24]} dx={-70} dy={112} text="CNDTR = 8" sub="this many" mono anchor="middle" />
        </>
      )}
      {(half || full) && <Tag at={[-55, -150, 30]} dx={0} dy={-26} text={half ? "Half full" : "Full"} sub="interrupt from DMA" c="var(--bad)" size={16} />}
    </>
  );
}

const dma: Lesson = {
  id: "dma",
  title: "DMA: copying without the core",
  intro: "Moving bytes from a peripheral into memory is dull work. The DMA controller does it, and the core gets on with your program.",
  minutes: 7,
  Scene: DmaScene,
  steps: [
    {
      title: "The core as a courier",
      short: "The problem",
      p: [
        "Without help, every ADC reading interrupts the core. It loads the value, stores it in an array and goes back.",
        "At 176,000 readings per second that is one interrupt every 400 cycles, only to carry numbers around.",
      ],
    },
    {
      title: "Tell the DMA three things",
      short: "Setup",
      p: [
        "**DMA** (direct memory access) is a second bus master that can move data by itself. It needs a source, a destination and a count.",
        "The peripheral address stays fixed. The memory address goes up after each transfer, so values land one after another.",
      ],
      code: { reg: "RCC->AHBENR |= RCC_AHBENR_DMA1EN;\nDMA1_Channel1->CPAR  = (uint32_t)&ADC1->DR;\nDMA1_Channel1->CMAR  = (uint32_t)buf;\nDMA1_Channel1->CNDTR = 8;\nDMA1_Channel1->CCR   = DMA_CCR_MINC\n  | DMA_CCR_PSIZE_0 | DMA_CCR_MSIZE_0\n  | DMA_CCR_EN;", hal: "HAL_ADC_Start_DMA(&hadc1,\n                  (uint32_t *)buf, 8);" },
    },
    {
      title: "Each result moves itself",
      short: "Transfer",
      p: [
        "When a conversion finishes, the ADC sends the DMA a request. The DMA copies the value and counts CNDTR down by one.",
        "The core keeps running your control loop. The two share the bus, so the core may lose a cycle now and then.",
      ],
    },
    {
      title: "It tells you when to look",
      short: "Interrupts",
      p: [
        "The DMA can interrupt when the buffer is **half full** and when it is **full**. That is two interrupts for eight values instead of eight.",
        "With a buffer of 1,000 values the saving is huge.",
      ],
      code: { reg: "void DMA1_Channel1_IRQHandler(void) {\n  if (DMA1->ISR & DMA_ISR_HTIF1) use(buf, 4);\n  if (DMA1->ISR & DMA_ISR_TCIF1) use(buf + 4, 4);\n  DMA1->IFCR = DMA_IFCR_CGIF1;\n}", hal: "void HAL_ADC_ConvHalfCpltCallback(\n    ADC_HandleTypeDef *h) { use(buf, 4); }\nvoid HAL_ADC_ConvCpltCallback(\n    ADC_HandleTypeDef *h) { use(buf + 4, 4); }" },
    },
    {
      title: "Circular mode never stops",
      short: "Circular",
      p: [
        "In **circular mode** the DMA goes back to the first slot after the last and carries on.",
        "Work on the first half while the second is being filled, then swap. This is how audio and motor control run without gaps.",
      ],
      code: { reg: "DMA1_Channel1->CCR |= DMA_CCR_CIRC;", hal: "hdma_adc1.Init.Mode = DMA_CIRCULAR;" },
    },
    {
      title: "Wired channels, sleeping core",
      short: "Channels",
      p: [
        "On the F103 each request is wired to one channel. ADC1 always uses channel 1, USART1 transmit channel 4 and USART1 receive channel 5. Two peripherals on one channel cannot run together.",
        "DMA also works while the core is in Sleep mode, which saves a lot of battery.",
      ],
    },
  ],
  quiz: {
    q: "Your ADC buffer is processed while DMA is still writing into it, and values look mixed up. What helps?",
    a: ["Work on one half while DMA fills the other", "Lower the interrupt priority", "Read DR twice"],
    ok: 0,
    why: "The half-full and full interrupts tell you which half is finished. Touch only that one and the data stays consistent.",
  },
};

export const analog = [adc, dma];
