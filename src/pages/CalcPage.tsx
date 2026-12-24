import { useId, useState, type ReactNode } from "react";
import { Outs } from "../components/controls";
import { Code } from "../components/text";
import { fmtHz, fmtS } from "../lessons/timers";

function Field({ label, unit, value, set, min, max, step }: { label: string; unit?: string; value: string; set: (s: string) => void; min: number; max: number; step?: number }) {
  const id = useId();
  const n = Number(value);
  const bad = value.trim() === "" || !Number.isFinite(n) || n < min || n > max;
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="fieldbox" data-bad={bad || undefined}>
        <input id={id} inputMode="decimal" type="number" min={min} max={max} step={step ?? "any"} value={value} onChange={(e) => set(e.target.value)} aria-invalid={bad} aria-describedby={bad ? `${id}e` : undefined} />
        {unit && <span>{unit}</span>}
      </div>
      {bad && (
        <p id={`${id}e`} className="mt-1 text-[14px]" style={{ color: "var(--bad)" }}>
          Enter a number from {min.toLocaleString("en-US")} to {max.toLocaleString("en-US")}.
        </p>
      )}
    </div>
  );
}

const Tool = ({ title, about, id, children }: { title: string; about: string; id: string; children: ReactNode }) => (
  <section className="tool" id={id}>
    <div>
      <h2 className="text-[22px] font-bold leading-tight">{title}</h2>
      <p className="mt-2 max-w-[46ch] leading-relaxed" style={{ color: "var(--ink-2)" }}>
        {about}
      </p>
    </div>
    {children}
  </section>
);

const ok = (s: string, a: number, b: number) => s.trim() !== "" && Number.isFinite(Number(s)) && Number(s) >= a && Number(s) <= b;

/** Smallest PSC that lets ARR fit in 16 bits gives the finest duty control; then look for an exact match nearby. */
export function solveTimer(clk: number, f: number) {
  const ticks = clk / f;
  let best = { psc: 0, arr: 0, err: Infinity };
  const lo = Math.max(1, Math.ceil(ticks / 65536));
  for (let p = lo; p <= Math.min(65536, lo + 4000); p++) {
    const a = Math.round(ticks / p);
    if (a < 2 || a > 65536) continue;
    const err = Math.abs(clk / (p * a) - f) / f;
    if (err < best.err - 1e-12) best = { psc: p - 1, arr: a - 1, err };
    if (best.err < 1e-9) break;
  }
  return best;
}

function Timer() {
  const [clk, setClk] = useState("72");
  const [f, setF] = useState("1000");
  const [duty, setDuty] = useState("25");
  const good = ok(clk, 0.1, 72) && ok(f, 0.02, 1e6) && ok(duty, 0, 100);
  const r = good ? solveTimer(Number(clk) * 1e6, Number(f)) : null;
  const real = r ? (Number(clk) * 1e6) / ((r.psc + 1) * (r.arr + 1)) : 0;
  const ccr = r ? Math.round(((r.arr + 1) * Number(duty)) / 100) : 0;
  const found = r && Number.isFinite(r.err);
  return (
    <Tool id="timer" title="Timer and PWM" about="Enter the frequency you want. The calculator picks PSC and ARR with the finest steps that still hit it.">
      <div>
        <div className="fields">
          <Field label="Timer clock" unit="MHz" value={clk} set={setClk} min={0.1} max={72} />
          <Field label="Wanted frequency" unit="Hz" value={f} set={setF} min={0.02} max={1000000} />
          <Field label="Duty cycle" unit="%" value={duty} set={setDuty} min={0} max={100} />
        </div>
        {found && r && (
          <>
            <Outs
              rows={[
                ["PSC", `${r.psc}`],
                ["ARR", `${r.arr}`],
                ["CCR", `${ccr}`],
                ["Actual frequency", fmtHz(real)],
                ["Error", r.err < 1e-9 ? "none" : `${(r.err * 100).toPrecision(2)}%`],
                ["Duty steps", `${(r.arr + 1).toLocaleString("en-US")}`],
              ]}
            />
            <Code reg={`TIM3->PSC  = ${r.psc};\nTIM3->ARR  = ${r.arr};\nTIM3->CCR1 = ${ccr};`} />
          </>
        )}
        {good && !found && <p className="mt-4">No setting reaches that frequency from this clock. Try a slower timer clock or another frequency.</p>}
      </div>
    </Tool>
  );
}

function Baud() {
  const [clk, setClk] = useState("72");
  const [b, setB] = useState("115200");
  const good = ok(clk, 1, 72) && ok(b, 300, 4500000);
  const f = Number(clk) * 1e6;
  const brr = good ? Math.round(f / Number(b)) : 0;
  const valid = good && brr >= 16 && brr <= 65535;
  const real = valid ? f / brr : 0;
  const err = valid ? (real - Number(b)) / Number(b) : 0;
  return (
    <Tool id="baud" title="UART baud rate" about="USART1 runs from APB2 (72 MHz). USART2 and USART3 run from APB1 (36 MHz). Keep the error below about 2%.">
      <div>
        <div className="fields">
          <Field label="USART clock" unit="MHz" value={clk} set={setClk} min={1} max={72} />
          <Field label="Baud rate" value={b} set={setB} min={300} max={4500000} />
        </div>
        {valid && (
          <>
            <Outs
              rows={[
                ["BRR", `${brr} = 0x${brr.toString(16).toUpperCase()}`],
                ["Actual rate", `${Math.round(real).toLocaleString("en-US")} baud`],
                ["Error", Math.abs(err) < 1e-9 ? "none" : `${(err * 100).toFixed(2)}%`],
                ["One bit lasts", fmtS(1 / real)],
              ]}
            />
            {Math.abs(err) > 0.02 && <p className="mt-3 font-semibold" style={{ color: "var(--bad)" }}>This error is too large for a reliable link.</p>}
            <Code reg={`USART1->BRR = ${brr};`} />
          </>
        )}
        {good && !valid && <p className="mt-4">This rate is out of range for that clock. The divider must be between 16 and 65,535.</p>}
      </div>
    </Tool>
  );
}

const SMP = [1.5, 7.5, 13.5, 28.5, 41.5, 55.5, 71.5, 239.5];
function Adc() {
  const [raw, setRaw] = useState("2048");
  const [vref, setVref] = useState("3.3");
  const [div, setDiv] = useState(6);
  const [smp, setSmp] = useState(5);
  const good = ok(raw, 0, 4095) && ok(vref, 2.4, 3.6);
  const clk = 72e6 / div;
  const time = (SMP[smp] + 12.5) / clk;
  return (
    <Tool id="adc" title="ADC reading and speed" about="Convert a raw 12-bit value to volts, and see how long one conversion takes from a 72 MHz bus.">
      <div>
        <div className="fields">
          <Field label="Raw value" value={raw} set={setRaw} min={0} max={4095} step={1} />
          <Field label="Supply (VDDA)" unit="V" value={vref} set={setVref} min={2.4} max={3.6} />
        </div>
        <Pick label="ADC clock divider" value={div} set={setDiv} opts={[2, 4, 6, 8].map((d) => [d, `÷${d}`])} />
        <Pick label="Sampling time in cycles" value={smp} set={setSmp} opts={SMP.map((d, i) => [i, `${d}`])} />
        <Outs
          rows={[
            ["Voltage", good ? `${((Number(raw) * Number(vref)) / 4096).toFixed(4)} V` : "–"],
            ["ADC clock (max 14 MHz)", fmtHz(clk)],
            ["One conversion", fmtS(time)],
            ["Conversions per second", Math.round(1 / time).toLocaleString("en-US")],
          ]}
        />
        {clk > 14e6 && <p className="mt-3 font-semibold" style={{ color: "var(--bad)" }}>This clock is above the 14 MHz limit. Choose ÷6 or ÷8.</p>}
        <Code reg={`RCC->CFGR   |= RCC_CFGR_ADCPRE_DIV${div};\nADC1->SMPR2 |= ${smp} << 0;  // channel 0`} />
      </div>
    </Tool>
  );
}

const Pick = ({ label, value, set, opts }: { label: string; value: number; set: (n: number) => void; opts: [number, string][] }) => {
  const id = useId();
  return (
    <div className="ctl" role="group" aria-labelledby={id}>
      <div className="ctl-row">
        <span id={id}>{label}</span>
      </div>
      <div className="seg">
        {opts.map(([n, l]) => (
          <button key={n} aria-pressed={value === n} onClick={() => set(n)}>
            {l}
          </button>
        ))}
      </div>
    </div>
  );
};

const GM: [number, string][] = [
  [0x0, "Analog"],
  [0x4, "Floating input"],
  [0x8, "Pull-up / pull-down input"],
  [0x0 + 0x10, "Push-pull output"],
  [0x4 + 0x10, "Open-drain output"],
  [0x8 + 0x10, "Alternate push-pull"],
  [0xc + 0x10, "Alternate open-drain"],
];
function Gpio() {
  const [port, setPort] = useState(2);
  const [pin, setPin] = useState(13);
  const [mode, setMode] = useState(0x10);
  const [speed, setSpeed] = useState(2);
  const out = mode >= 0x10;
  const nib = (mode & 0xf) | (out ? speed : 0);
  const reg = pin > 7 ? "CRH" : "CRL";
  const sh = (pin % 8) * 4;
  const P = "ABC"[port];
  return (
    <Tool id="gpio" title="GPIO mode bits" about="Build the four configuration bits for one pin and get the code to write them, clock enable included.">
      <div>
        <Pick label="Port" value={port} set={setPort} opts={[[0, "A"], [1, "B"], [2, "C"]]} />
        <Pick label="Pin" value={pin} set={setPin} opts={Array.from({ length: 16 }, (_, i) => [i, `${i}`])} />
        <Pick label="Mode" value={mode} set={setMode} opts={GM} />
        {out && <Pick label="Edge speed" value={speed} set={setSpeed} opts={[[2, "2 MHz"], [1, "10 MHz"], [3, "50 MHz"]]} />}
        <Outs
          rows={[
            ["Register", `GPIO${P}->${reg}`],
            ["Bits", `${sh + 3} to ${sh}`],
            ["Value", `${nib.toString(2).padStart(4, "0")} = 0x${nib.toString(16).toUpperCase()}`],
          ]}
        />
        <Code reg={`RCC->APB2ENR |= RCC_APB2ENR_IOP${P}EN;\nGPIO${P}->${reg} = (GPIO${P}->${reg} & ~(0xFUL << ${sh}))\n           | (0x${nib.toString(16).toUpperCase()}UL << ${sh});${mode === 8 ? `\nGPIO${P}->BSRR = 1UL << ${pin};  // pull-up` : ""}`} />
      </div>
    </Tool>
  );
}

export function CalcPage() {
  return (
    <main className="page">
      <div className="wrap">
        <h1>Calculators</h1>
        <p className="mt-2 max-w-[62ch]" style={{ color: "var(--ink-2)" }}>
          Register values for the STM32F103, worked out and ready to copy.
        </p>
        <Timer />
        <Baud />
        <Gpio />
        <Adc />
      </div>
    </main>
  );
}
