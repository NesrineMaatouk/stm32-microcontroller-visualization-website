import { Board, Box, Cyl, Led, Packet, Panel, Silk, Tag, Trace, iso, loop } from "../iso/kit";
import type { Lesson, SceneProps, Vars } from "./types";

export const fmtHz = (f: number) => (f >= 1e6 ? `${+(f / 1e6).toPrecision(4)} MHz` : f >= 1e3 ? `${+(f / 1e3).toPrecision(4)} kHz` : `${+f.toPrecision(4)} Hz`);
export const fmtS = (s: number) => (s >= 1 ? `${+s.toPrecision(4)} s` : s >= 1e-3 ? `${+(s * 1e3).toPrecision(4)} ms` : s >= 1e-6 ? `${+(s * 1e6).toPrecision(4)} µs` : `${+(s * 1e9).toPrecision(4)} ns`);

/* ------------------------------------------------------------------ */
/* 16. How a timer counts                                              */
/* ------------------------------------------------------------------ */

function TimerScene({ s, t, v }: SceneProps) {
  const div = s === 1 ? 1 : 4;
  const arr = s === 1 || s === 2 ? 15 : s === 6 ? 7 : 9;
  const rate = s === 7 ? 14 : 7;
  const n = Math.floor(t * rate);
  const p = n % div;
  const c = Math.floor(n / div);
  const updown = s === 6;
  const per = updown ? arr * 2 : arr + 1;
  const ph = c % per;
  const cnt = updown && ph > arr ? per - ph : ph;
  const upd = !updown && c >= per && ph === 0;
  const H = 150;
  const hOf = (q: number) => 10 + (q / Math.max(arr, 1)) * (H - 20);
  const flag = s >= 4 && upd;
  const gx = (q: number) => 40 + q * 9.2;
  const hist = Array.from({ length: 36 }, (_, i) => {
    const q = c - 35 + i;
    if (q < 0) return null;
    const r = q % per;
    return updown && r > arr ? per - r : r;
  });
  return (
    <>
      <Board x={-310} y={-90} w={560} d={200} h={12} name="TIM2" />
      <Box x={-292} y={-40} z={12} w={92} d={90} h={18} m="bus" label="Clock" sub={s === 7 ? "72 MHz" : "ticks"} size={18} subSize={15} hot={s === 1} />
      <Trace pts={[[-200, 4], [-160, 4]]} z={12} c="var(--m-bus)" w={5} flow={2} />
      <Box x={-160} y={-40} z={12} w={110} d={90} h={18} m={div > 1 ? "time" : "off"} label="PSC" sub={div > 1 ? (s === 7 ? `÷ ${v.psc + 1}` : `÷ 4`) : "÷ 1"} size={18} subSize={16} hot={s === 2} />
      {div > 1 && s !== 7 && Array.from({ length: 4 }, (_, i) => <Box key={i} x={-152 + i * 25} y={58} z={12} w={22} d={22} h={i <= p ? 14 : 5} m={i === p ? "bus" : "core"} label={`${i}`} size={14} mono ms={90} />)}
      <Trace pts={[[-50, 4], [0, 4]]} z={12} c="var(--m-time)" w={5} flow={div > 1 ? 0.7 : 2} />
      {/* counter column */}
      <Box x={0} y={-50} z={12} w={110} d={110} h={5} m="dark" />
      <Box x={8} y={-42} z={17} w={94} d={94} h={hOf(cnt)} m="sram" label={s === 7 ? "CNT" : `${cnt}`} size={s === 7 ? 24 : 38} mono ms={110} side="CNT" sideSize={15} hot={s === 1} />
      {s >= 3 && <Box x={2} y={-48} z={17 + hOf(arr)} w={106} d={106} h={3} m="red" ghost hot />}
      {s >= 3 && <Tag at={[108, -48, 20 + hOf(arr)]} dx={30} dy={-20} text={s === 7 ? `ARR = ${v.arr}` : `ARR = ${arr}`} sub={updown ? "turns around here" : "last value"} mono />}
      <Trace pts={[[110, 4], [150, 4]]} z={12} c={flag ? "var(--m-red)" : "var(--trace)"} w={5} flow={flag ? 2 : 0} />
      <Box x={150} y={-34} z={12} w={84} d={76} h={flag ? 30 : 12} m={flag ? "red" : s >= 4 ? "core" : "off"} label="UIF" sub={flag ? "update!" : "0"} size={18} subSize={15} ms={120} hot={s === 4} o={s >= 4 ? 1 : 0.6} />
      {s >= 5 && (
        <Panel x={-150} y={262} w={420} h={150} title="CNT over time">
          {hist.map((q, i) => (q === null ? null : <rect key={i} x={gx(i)} y={132 - 8 - (q / arr) * 78} width={7} height={8 + (q / arr) * 78} fill={i === 35 ? "var(--m-bus)" : "var(--m-sram)"} />))}
          <path d="M36 134H384" stroke="var(--screen-dim)" />
        </Panel>
      )}
      <Silk x={-245} y={66} z={12} text={s === 7 ? "" : `${n % 1000} ticks`} size={14} mono />
    </>
  );
}

const freq = (v: Vars) => 72e6 / ((v.psc + 1) * (v.arr + 1));

const timer: Lesson = {
  id: "how-timers-count",
  title: "How a timer counts",
  intro: "A timer is just a counter wired to a clock. Two numbers decide how fast it counts and where it starts over.",
  minutes: 7,
  vars: { psc: 7199, arr: 9999 },
  Scene: TimerScene,
  steps: [
    {
      title: "A counter that never sleeps",
      short: "Count",
      p: [
        "**CNT** goes up by one on every clock tick. It happens in hardware, so the core can be busy, asleep or inside an interrupt and the count stays exact.",
        "TIM2, TIM3 and TIM4 are 16 bits wide and count from 0 to 65,535. At 72 MHz that takes less than a millisecond.",
      ],
      code: { reg: "RCC->APB1ENR |= RCC_APB1ENR_TIM2EN;\nTIM2->CR1 |= TIM_CR1_CEN;  // start", hal: "__HAL_RCC_TIM2_CLK_ENABLE();\nHAL_TIM_Base_Start(&htim2);" },
    },
    {
      title: "The prescaler slows it down",
      short: "Prescaler",
      p: [
        "**PSC** lets only every Nth tick through. Write N − 1, because the prescaler counts from zero: PSC = 3 divides by 4.",
        "With PSC = 71, a 72 MHz clock becomes 1 MHz, and CNT then counts microseconds.",
      ],
      code: { reg: "TIM2->PSC = 72 - 1;   // 1 tick = 1 µs", hal: "htim2.Init.Prescaler = 72 - 1;" },
    },
    {
      title: "ARR says where to start over",
      short: "Reload",
      p: [
        "**ARR**, the auto-reload register, is the last value of the count. After ARR the counter goes back to 0.",
        "With ARR = 9 the counter shows 0 to 9, which is **ten** steps. That is where the “plus one” in every timer formula comes from.",
      ],
      code: { reg: "TIM2->ARR = 1000 - 1; // 1000 steps", hal: "htim2.Init.Period = 1000 - 1;" },
    },
    {
      title: "The update event",
      short: "Update",
      p: [
        "Each time the counter starts over, it raises an **update event** and sets the flag **UIF**. It can call an interrupt, start a DMA transfer or trigger the ADC.",
        "This is how you run something every millisecond without waiting for it.",
      ],
      code: { reg: "TIM2->DIER |= TIM_DIER_UIE;\nNVIC_EnableIRQ(TIM2_IRQn);\n\nvoid TIM2_IRQHandler(void) {\n  TIM2->SR = ~TIM_SR_UIF;  // clear\n  led_toggle();\n}", hal: "HAL_TIM_Base_Start_IT(&htim2);\n\nvoid HAL_TIM_PeriodElapsedCallback(\n    TIM_HandleTypeDef *h) {\n  if (h == &htim2) led_toggle();\n}" },
    },
    {
      title: "One formula for everything",
      short: "Formula",
      p: [
        "Update rate = timer clock ÷ ((PSC + 1) × (ARR + 1)).",
        "For one update per second from 72 MHz, the product must be 72,000,000. PSC = 7199 and ARR = 9999 give 7,200 × 10,000. Both must fit in 16 bits.",
      ],
    },
    {
      title: "Up, down, or both",
      short: "Direction",
      p: [
        "Counting up gives a sawtooth. In **center-aligned** mode the counter goes up to ARR and back down, which gives a triangle.",
        "Motor control uses the triangle, because the pulses of several channels are then centred on the same moment and cause less electrical noise.",
      ],
      code: { reg: "// center-aligned\nTIM2->CR1 |= TIM_CR1_CMS_0;" },
    },
    {
      title: "Pick PSC and ARR",
      short: "Try it",
      kind: "try",
      p: ["Move the sliders and read the result. Try to reach 1 kHz. There are many correct answers. A larger ARR gives finer control over the period."],
      ctl: [
        { k: "psc", label: "PSC", type: "range", min: 0, max: 7199 },
        { k: "arr", label: "ARR", type: "range", min: 1, max: 9999 },
      ],
      out: (v) => [
        ["Counter ticks at", fmtHz(72e6 / (v.psc + 1))],
        ["Update rate", fmtHz(freq(v))],
        ["Period", fmtS(1 / freq(v))],
      ],
    },
  ],
  quiz: {
    q: "The timer clock is 72 MHz, PSC = 71 and ARR = 999. How often does the update event happen?",
    a: ["Every 1 ms", "Every 1 µs", "Every 72 ms"],
    ok: 0,
    why: "72 MHz ÷ 72 = 1 MHz, so one tick is 1 µs. 1000 ticks make 1 ms.",
  },
};

/* ------------------------------------------------------------------ */
/* 17. PWM                                                             */
/* ------------------------------------------------------------------ */

function PwmScene({ s, t, v }: SceneProps) {
  const servo = s === 4 || (s === 6 && v.load === 1);
  const pos = s === 4 ? 0.5 - 0.5 * Math.cos(t * 1.2) : v.duty / 100;
  // a servo pulse is 1 to 2 ms out of a 20 ms period
  const duty = servo ? 0.05 + pos * 0.05 : s === 6 ? v.duty / 100 : s === 1 ? [0.15, 0.5, 0.9][Math.floor(t / 1.8) % 3] : s === 3 ? 0.25 + 0.5 * (0.5 - 0.5 * Math.cos(t * 0.9)) : 0.4;
  const periods = 4;
  const W = 356;
  const pw = W / periods;
  const x0 = 58;
  const sweep = (t * 0.5) % 1;
  const sawY = 104;
  const amp = 72;
  const ccrY = sawY - duty * amp;
  const out: string[] = [];
  const saw: string[] = [];
  for (let i = 0; i < periods; i++) {
    const a = x0 + i * pw;
    saw.push(`M${a} ${sawY}L${a + pw} ${sawY - amp}V${sawY}`);
    out.push(`${i ? "L" : "M"}${a} ${172}V${132}H${a + pw * duty}V172H${a + pw}`);
  }
  const xs = x0 + sweep * W;
  const nowIn = (sweep * periods) % 1;
  const on = nowIn < duty;
  const ang = -Math.PI * 0.75 + pos * Math.PI * 0.9;
  return (
    <>
      <Panel x={-300} y={-110} w={440} h={194} depth={14}>
        <text x={18} y={sawY - amp / 2 + 4} fontSize={14} className="t-mono" fill="var(--screen-dim)">CNT</text>
        <path d={saw.join("")} fill="none" stroke="var(--m-sram)" strokeWidth={2.6} />
        <path d={`M${x0} ${ccrY}H${x0 + W}`} stroke="var(--m-bus)" strokeWidth={2.4} strokeDasharray="7 5" />
        <text x={18} y={157} fontSize={14} className="t-mono" fill="var(--screen-dim)">PIN</text>
        {Array.from({ length: periods }, (_, i) => <rect key={i} x={x0 + i * pw} y={132} width={pw * duty} height={40} fill="var(--m-bus)" opacity={0.22} />)}
        <path d={out.join("")} fill="none" stroke="var(--m-bus)" strokeWidth={3.2} strokeLinejoin="round" />
        <path d={`M${xs} 24V180`} stroke="var(--screen-ink)" strokeWidth={1.4} />
        {s >= 2 && <circle cx={xs} cy={sawY - nowIn * amp} r={5} fill={on ? "var(--m-bus)" : "var(--screen-ink)"} />}
      </Panel>
      {s >= 2 && <Tag at={[140, -96, 194 - ccrY]} dx={26} dy={-34} text={servo ? `CCR1 = ${Math.round(1000 + pos * 1000)}` : s === 5 ? "CCR1 = 1440" : `CCR1 = ${Math.round(duty * 1000)}`} sub={servo ? "of 20,000 ticks" : s === 5 ? "of 3,600 steps" : "of 1,000 steps"} mono />}
      <Board x={-300} y={40} w={580} d={150} h={12} />
      <Box x={-280} y={66} z={12} w={96} d={90} h={16} m="time" label="TIM3" sub="channel 1" size={18} subSize={14.5} hot={s === 2} />
      <Trace pts={[[-184, 110], [-120, 110]]} z={12} c={on ? "var(--m-bus)" : "var(--trace)"} w={6} flow={on ? 2 : 0} />
      <Box x={-120} y={90} z={12} w={44} d={42} h={10} m="gold" label="PA6" size={14} />
      <Trace pts={[[-76, 110], [40, 110], [40, 116], [96, 116]]} z={12} c={on ? "var(--m-bus)" : "var(--trace)"} w={6} flow={on ? 2 : 0} />
      {!servo ? (
        <>
          <Led x={150} y={116} z={12} on level={duty} c="yellow" r={26} />
          <Tag at={[176, 116, 40]} dx={42} dy={-16} text={`${Math.round(duty * 100)}% on`} sub={`${(3.3 * duty).toFixed(2)} V on average`} size={17} />
        </>
      ) : (
        <>
          <Box x={96} y={70} z={12} w={120} d={86} h={46} m="board" side="servo" sideSize={18} />
          <Cyl x={156} y={112} z={58} r={16} h={10} m="core" />
          {(() => {
            const [ax, ay] = iso(156, 112, 72);
            const [bx, by] = iso(156 + Math.cos(ang) * 62, 112 + Math.sin(ang) * 62, 72);
            return <path d={`M${ax} ${ay}L${bx} ${by}`} stroke="var(--m-core)" strokeWidth={13} strokeLinecap="round" style={{ filter: "drop-shadow(0 2px 0 rgb(0 0 0 / .35))" }} />;
          })()}
          <Tag at={[216, 112, 50]} dx={36} dy={-20} text={`${(1 + pos).toFixed(2)} ms pulse`} sub={`${Math.round(pos * 180)}°, 50 times a second`} size={16} />
        </>
      )}
    </>
  );
}

const pwm: Lesson = {
  id: "pwm",
  title: "PWM: dimming with a digital pin",
  intro: "A pin can only be on or off. Switch it fast enough and it dims lights, steers servos and drives motors.",
  minutes: 7,
  vars: { duty: 35, load: 0 },
  Scene: PwmScene,
  steps: [
    {
      title: "On and off, faster than you can see",
      short: "Idea",
      p: [
        "**Pulse-width modulation** switches a pin at a steady rate and changes how long it stays on in each cycle.",
        "Your eye averages the light. An LED that is on 15% of the time looks dim, although it is never actually dimmed.",
      ],
    },
    {
      title: "Compare the count with CCR",
      short: "Compare",
      p: [
        "The timer keeps comparing CNT with **CCR**, the compare register. While CNT is below CCR the pin is high. Once it reaches CCR the pin goes low.",
        "The core is not involved. After setup, the waveform runs by itself.",
      ],
      code: { reg: "TIM3->CCMR1 |= (6 << 4)   // PWM mode 1\n             | TIM_CCMR1_OC1PE;\nTIM3->CCER  |= TIM_CCER_CC1E;\nTIM3->CR1   |= TIM_CR1_CEN;", hal: "HAL_TIM_PWM_Start(&htim3,\n                  TIM_CHANNEL_1);" },
    },
    {
      title: "CCR sets the duty cycle",
      short: "Duty",
      p: [
        "Duty cycle = CCR ÷ (ARR + 1). With ARR = 999, a CCR of 250 means 25% on.",
        "Move CCR up and down and the dashed line cuts the ramp earlier or later. That one write is all it takes to change the brightness.",
      ],
      code: { reg: "TIM3->CCR1 = 250;  // 25 %", hal: "__HAL_TIM_SET_COMPARE(&htim3,\n    TIM_CHANNEL_1, 250);" },
    },
    {
      title: "Pick the frequency for the load",
      short: "Frequency",
      p: [
        "LEDs need more than about 200 Hz to stop flickering. Motors often run near 20 kHz, above what you can hear.",
        "Hobby servos are different. They expect a pulse of about 1 to 2 ms, 50 times per second, and the pulse **length** is the angle.",
      ],
      code: { reg: "// 1 µs per tick\nTIM3->PSC  = 72 - 1;\nTIM3->ARR  = 20000 - 1;  // 20 ms\nTIM3->CCR1 = 1500;       // centre" },
    },
    {
      title: "Speed costs resolution",
      short: "Resolution",
      kind: "warn",
      p: [
        "At 20 kHz from a 72 MHz clock, one period is 3,600 ticks. So there are 3,600 brightness steps.",
        "At 1 MHz only 72 ticks remain, and each step changes the duty by more than 1%. You cannot have both.",
      ],
    },
    {
      title: "Turn the knob",
      short: "Try it",
      kind: "try",
      p: ["Change the duty cycle and compare what an LED and a servo make of it. For the servo, the slider moves the pulse between 1 and 2 ms."],
      ctl: [
        { k: "load", label: "Connected part", type: "seg", options: [[0, "LED"], [1, "Servo"]] },
        { k: "duty", label: "Position", type: "range", min: 0, max: 100, fmt: (n) => `${n}%` },
      ],
      out: (v) =>
        v.load
          ? [
              ["ARR (1 µs ticks)", "19999"],
              ["CCR1", `${1000 + v.duty * 10}`],
              ["Angle", `about ${Math.round(v.duty * 1.8)}°`],
            ]
          : [
              ["ARR", "999"],
              ["CCR1", `${v.duty * 10}`],
              ["Average voltage", `${((3.3 * v.duty) / 100).toFixed(2)} V`],
            ],
      lab: "knob-pwm",
    },
  ],
  quiz: {
    q: "ARR = 999 and you want the pin high 75% of the time. What goes into CCR?",
    a: ["75", "250", "750"],
    ok: 2,
    why: "Duty = CCR ÷ (ARR + 1), so CCR = 0.75 × 1000 = 750.",
  },
};

/* ------------------------------------------------------------------ */
/* 18. Input capture and encoder                                       */
/* ------------------------------------------------------------------ */

function CaptureScene({ s, t, v }: SceneProps) {
  const enc = s >= 5 && s < 7;
  const T = 5;
  const k = loop(t, T);
  const span = 1200;
  const now = k * span;
  const e1 = 180;
  const e2 = 520;
  const e3 = 880;
  const wrap = s === 4;
  const base = wrap ? 65000 : 1000;
  const val = (q: number) => (base + q) % 65536;
  const cnt = val(Math.floor(now));
  const c1 = now >= e3 ? val(e3) : now >= e1 ? val(e1) : null;
  const old = now >= e3 ? val(e1) : null;
  const c2 = now >= e2 ? val(e2) : null;
  const x0 = 24;
  const px = 392 / span;
  const flash = (e: number) => now >= e && now < e + 90;
  const dir = s === 6 ? (v.dir ? -1 : 1) : Math.floor(t / 6) % 2 ? -1 : 1;
  const speed = 1.6;
  const pos = enc ? (s === 6 ? t * speed * dir : (() => { const q = t % 12; return speed * (q < 6 ? q : 12 - q); })()) : 0;
  const A = (q: number) => (((q % 1) + 1) % 1 < 0.5 ? 1 : 0);
  const B = (q: number) => A(q - 0.25);
  const ecnt = Math.floor(pos * 4);
  const pts = (fn: (q: number) => number, y: number) => {
    let d = "";
    for (let i = 0; i <= 196; i++) {
      const tt = t - (196 - i) * 0.02;
      const q = s === 6 ? tt * speed * dir : (() => { const m = ((tt % 12) + 12) % 12; return speed * (m < 6 ? m : 12 - m); })();
      d += `${i ? "L" : "M"}${x0 + i * 2} ${y - fn(q) * 34}`;
    }
    return d;
  };
  return (
    <>
      <Panel x={-300} y={-120} w={440} h={178} depth={14} title={enc ? undefined : "Signal on PA0"}>
        {!enc ? (
          <>
            <path d={`M${x0} 128H${x0 + e1 * px}V62H${x0 + e2 * px}V128H${x0 + e3 * px}V62H${x0 + span * px}`} fill="none" stroke="var(--m-bus)" strokeWidth={3} />
            <path d={`M${x0 + now * px} 40V146`} stroke="var(--screen-ink)" strokeWidth={1.5} />
            {[e1, e2, e3].map((e, i) => (now >= e && (i !== 1 || s >= 3) ? (
              <g key={e}>
                <circle cx={x0 + e * px} cy={95} r={7} fill={i === 1 ? "var(--m-periph)" : "var(--m-sram)"} />
                <text x={x0 + e * px} y={150} fontSize={14} textAnchor="middle" className="t-mono" fill="var(--screen-ink)">{val(e)}</text>
              </g>
            ) : null))}
          </>
        ) : (
          <>
            <text x={16} y={30} fontSize={14} className="t-mono" fill="var(--screen-dim)">A</text>
            <path d={pts(A, 78)} fill="none" stroke="var(--m-bus)" strokeWidth={2.8} />
            <text x={16} y={104} fontSize={14} className="t-mono" fill="var(--screen-dim)">B</text>
            <path d={pts(B, 152)} fill="none" stroke="var(--m-sram)" strokeWidth={2.8} />
          </>
        )}
      </Panel>
      <Board x={-300} y={30} w={580} d={160} h={12} name="TIM2" />
      {!enc ? (
        <>
          <Box x={-280} y={56} z={12} w={150} d={86} h={18} m="bus" label={`${cnt}`} sub="CNT, 1 µs ticks" size={26} subSize={14} mono hot={s === 1} />
          <Trace pts={[[-130, 98], [-70, 98]]} z={12} c={flash(e1) || flash(e3) ? "var(--m-sram)" : "var(--trace)"} w={6} />
          <Box x={-70} y={56} z={12} w={124} d={86} h={flash(e1) || flash(e3) ? 32 : 16} m={c1 !== null ? "sram" : "off"} label={c1 !== null ? `${c1}` : "–"} sub="CCR1, rising" size={24} subSize={14} mono hot={flash(e1) || flash(e3)} ms={160} />
          {s >= 3 && <Box x={64} y={56} z={12} w={128} d={86} h={flash(e2) ? 32 : 16} m={c2 !== null ? "periph" : "off"} label={c2 !== null ? `${c2}` : "–"} sub="CCR2, falling" size={24} subSize={14} mono hot={flash(e2)} ms={160} />}
          <Packet pts={[[-205, 98, 50], [-8, 98, 50]]} k={flash(e1) ? (now - e1) / 90 : flash(e3) ? (now - e3) / 90 : -1} label="copy" m="sram" size={14} />
          {s >= 2 && s !== 3 && old !== null && (
            <Tag at={[-8, 142, 14]} dx={-60} dy={78} anchor="middle" text={`${c1} − ${old} = ${(c1! - old + 65536) % 65536} µs`} sub={wrap ? "still right after the wrap" : `period, ${fmtHz(1e6 / 700)}`} mono size={16} />
          )}
          {s === 3 && c2 !== null && <Tag at={[122, 142, 14]} dx={-110} dy={74} anchor="middle" text={`${val(e2)} − ${val(e1)} = 340 µs`} sub="pulse width" mono size={16} />}
        </>
      ) : (
        <>
          <Cyl x={-190} y={108} z={12} r={50} h={26} m="metal" />
          {(() => {
            const a = pos * 0.5;
            const [ax, ay] = iso(-190, 108, 38);
            const [bx, by] = iso(-190 + Math.cos(a) * 40, 108 + Math.sin(a) * 40, 38);
            return <path d={`M${ax} ${ay}L${bx} ${by}`} stroke="var(--m-red)" strokeWidth={7} strokeLinecap="round" />;
          })()}
          <Trace pts={[[-134, 84], [-40, 84]]} z={12} c={A(pos) ? "var(--m-bus)" : "var(--trace)"} w={5} />
          <Trace pts={[[-134, 124], [-40, 124]]} z={12} c={B(pos) ? "var(--m-sram)" : "var(--trace)"} w={5} />
          <Silk x={-86} y={70} z={12} text="A" size={15} />
          <Silk x={-86} y={140} z={12} text="B" size={15} />
          <Box x={-40} y={56} z={12} w={170} d={94} h={20} m="bus" label={`${((ecnt % 65536) + 65536) % 65536}`} sub="CNT" size={30} subSize={16} mono />
          <Tag at={[130, 100, 32]} dx={50} dy={-40} text={dir > 0 ? "counting up" : "counting down"} sub={dir > 0 ? "A leads B" : "B leads A"} />
        </>
      )}
    </>
  );
}

const capture: Lesson = {
  id: "input-capture",
  title: "Measuring time with input capture",
  intro: "Timers can also listen. They note the exact moment an edge arrives, to the microsecond, even while your code is busy.",
  minutes: 7,
  vars: { dir: 0 },
  Scene: CaptureScene,
  steps: [
    {
      title: "An edge takes a snapshot",
      short: "Snapshot",
      p: [
        "Connect a signal to a timer channel. When an edge arrives, the hardware copies CNT into the **capture register** CCR1.",
        "The copy happens at that instant. Your code can read it later and the value is still exact.",
      ],
      code: { reg: "// CC1 = input TI1\nTIM2->CCMR1 |= 1 << 0;\n// rising edge\nTIM2->CCER  |= TIM_CCER_CC1E;\nTIM2->CR1   |= TIM_CR1_CEN;", hal: "HAL_TIM_IC_Start_IT(&htim2,\n                    TIM_CHANNEL_1);" },
    },
    {
      title: "Two snapshots make a period",
      short: "Period",
      p: [
        "Subtract the previous capture from the new one and you have the time between two rising edges. Here it is 700 ticks of 1 µs.",
        "One divided by that is the frequency. The same method reads fan speed, flow meters and engine sensors.",
      ],
      code: { reg: "void TIM2_IRQHandler(void) {\n  // clears CC1IF\n  uint16_t now = TIM2->CCR1;\n  period = (uint16_t)(now - last);\n  last = now;\n}", hal: "void HAL_TIM_IC_CaptureCallback(\n    TIM_HandleTypeDef *h) {\n  uint16_t now = HAL_TIM_ReadCapturedValue(\n      h, TIM_CHANNEL_1);\n  period = (uint16_t)(now - last);\n  last = now;\n}" },
    },
    {
      title: "Two channels measure the width",
      short: "Width",
      p: [
        "One pin can feed two channels. Channel 1 catches the rising edge, channel 2 the falling edge, and the difference is the pulse width.",
        "An ultrasonic sensor sends such a pulse. 340 µs of echo is about 5.8 cm of distance.",
      ],
    },
    {
      title: "What if the counter wraps?",
      short: "Wrap-around",
      p: [
        "The 16-bit counter falls back to 0 after 65,535, possibly between two captures. Then the new value is smaller than the old one.",
        "Subtracting as `uint16_t` still gives the right answer, as long as less than one full turn has passed. For slower signals, raise the prescaler.",
      ],
      code: { reg: "uint16_t old = 65180, now = 344;\nuint16_t d = now - old;  // 700, correct" },
    },
    {
      title: "Encoder mode",
      short: "Encoder",
      p: [
        "A rotary encoder sends two signals a quarter turn apart. Which one leads tells you the direction.",
        "In encoder mode the timer reads both and counts up or down by itself. CNT is simply the position.",
      ],
      code: { reg: "// encoder mode 3\nTIM2->SMCR |= 3;\nTIM2->CR1  |= TIM_CR1_CEN;\nint16_t pos = TIM2->CNT;", hal: "HAL_TIM_Encoder_Start(&htim2,\n                      TIM_CHANNEL_ALL);" },
    },
    {
      title: "Turn it both ways",
      short: "Try it",
      kind: "try",
      p: ["Reverse the direction and watch which signal rises first. Going below zero wraps to 65,535, so read CNT as a signed `int16_t`."],
      ctl: [{ k: "dir", label: "Turn", type: "seg", options: [[0, "Clockwise"], [1, "Counter-clockwise"]] }],
      out: (v) => [
        ["Leading signal", v.dir ? "B" : "A"],
        ["Counts per slot", "4"],
        ["CNT", v.dir ? "goes down" : "goes up"],
      ],
    },
  ],
  quiz: {
    q: "Why is a captured time exact even if the interrupt handler runs late?",
    a: ["The hardware stores CNT at the moment of the edge", "The handler pauses the timer", "Edges wait for the handler"],
    ok: 0,
    why: "The capture register holds the count from the edge itself. The handler only collects it afterwards.",
  },
};

export const timers = [timer, pwm, capture];
