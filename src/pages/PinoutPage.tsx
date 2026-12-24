import { useState } from "react";

interface Pin {
  n: string;
  kind: "gpio" | "power" | "gnd" | "reset";
  ft?: boolean;
  fn?: string[];
  note?: string;
}

const p = (n: string, ft: boolean, fn: string[], note?: string): Pin => ({ n, kind: "gpio", ft, fn, note });

/** USB connector at the top, left edge from top to bottom. */
const LEFT: Pin[] = [
  p("PB12", true, ["SPI2 NSS"]),
  p("PB13", true, ["SPI2 SCK", "TIM1 CH1N"]),
  p("PB14", true, ["SPI2 MISO", "TIM1 CH2N"]),
  p("PB15", true, ["SPI2 MOSI", "TIM1 CH3N"]),
  p("PA8", true, ["TIM1 CH1", "MCO clock out"]),
  p("PA9", true, ["USART1 TX", "TIM1 CH2"], "Used by ST's serial bootloader."),
  p("PA10", true, ["USART1 RX", "TIM1 CH3"], "Used by ST's serial bootloader."),
  p("PA11", true, ["USB D−", "CAN RX", "TIM1 CH4"], "Wired to the USB connector."),
  p("PA12", true, ["USB D+", "CAN TX"], "Wired to the USB connector, with a pull-up on the board."),
  p("PA15", true, ["JTDI", "TIM2 CH1 (remap)"], "A JTAG pin after reset. Turn JTAG off in AFIO before using it."),
  p("PB3", true, ["JTDO", "SPI1 SCK (remap)", "TIM2 CH2 (remap)"], "A JTAG pin after reset. Turn JTAG off in AFIO before using it."),
  p("PB4", true, ["JNTRST", "SPI1 MISO (remap)", "TIM3 CH1 (remap)"], "A JTAG pin after reset. Turn JTAG off in AFIO before using it."),
  p("PB5", false, ["SPI1 MOSI (remap)", "TIM3 CH2 (remap)"], "The only pin in this group that does not accept 5 V."),
  p("PB6", true, ["I2C1 SCL", "TIM4 CH1", "USART1 TX (remap)"]),
  p("PB7", true, ["I2C1 SDA", "TIM4 CH2", "USART1 RX (remap)"]),
  p("PB8", true, ["TIM4 CH3", "CAN RX (remap)", "I2C1 SCL (remap)"]),
  p("PB9", true, ["TIM4 CH4", "CAN TX (remap)", "I2C1 SDA (remap)"]),
  { n: "5V", kind: "power", note: "Connected straight to USB 5 V. Do not feed it from outside while USB is plugged in." },
  { n: "GND", kind: "gnd" },
  { n: "3V3", kind: "power", note: "Output of the on-board regulator, and the supply of the chip." },
];
const RIGHT: Pin[] = [
  { n: "GND", kind: "gnd" },
  { n: "GND", kind: "gnd" },
  { n: "3V3", kind: "power", note: "Output of the on-board regulator, and the supply of the chip." },
  { n: "NRST", kind: "reset", note: "Pull low to reset the chip. Connected to the reset button." },
  p("PB11", true, ["I2C2 SDA", "USART3 RX"]),
  p("PB10", true, ["I2C2 SCL", "USART3 TX"]),
  p("PB1", false, ["ADC channel 9", "TIM3 CH4"]),
  p("PB0", false, ["ADC channel 8", "TIM3 CH3"]),
  p("PA7", false, ["ADC channel 7", "SPI1 MOSI", "TIM3 CH2"]),
  p("PA6", false, ["ADC channel 6", "SPI1 MISO", "TIM3 CH1"]),
  p("PA5", false, ["ADC channel 5", "SPI1 SCK"]),
  p("PA4", false, ["ADC channel 4", "SPI1 NSS"]),
  p("PA3", false, ["ADC channel 3", "USART2 RX", "TIM2 CH4"]),
  p("PA2", false, ["ADC channel 2", "USART2 TX", "TIM2 CH3"]),
  p("PA1", false, ["ADC channel 1", "TIM2 CH2"]),
  p("PA0", false, ["ADC channel 0", "TIM2 CH1", "WKUP"], "Can wake the chip from Standby."),
  p("PC15", false, ["32 kHz crystal"], "At most 3 mA. Shared with the clock crystal."),
  p("PC14", false, ["32 kHz crystal"], "At most 3 mA. Shared with the clock crystal."),
  p("PC13", false, ["green LED", "RTC tamper"], "At most 3 mA, sink only. The LED lights when the pin is low."),
  { n: "VBAT", kind: "power", note: "Backup supply for the real-time clock, 1.8 to 3.6 V." },
];

const FILTERS: [string, string, (q: Pin) => boolean][] = [
  ["all", "All pins", () => true],
  ["adc", "Analog input", (q) => !!q.fn?.some((f) => f.startsWith("ADC"))],
  ["pwm", "Timer / PWM", (q) => !!q.fn?.some((f) => /^TIM\d CH\dN?$/.test(f))],
  ["uart", "USART", (q) => !!q.fn?.some((f) => f.startsWith("USART"))],
  ["spi", "SPI", (q) => !!q.fn?.some((f) => f.startsWith("SPI"))],
  ["i2c", "I²C", (q) => !!q.fn?.some((f) => f.startsWith("I2C"))],
  ["can", "CAN and USB", (q) => !!q.fn?.some((f) => /^(CAN|USB)/.test(f))],
  ["5v", "Accepts 5 V", (q) => !!q.ft],
];

const tone = (q: Pin) => (q.kind === "power" ? ["var(--m-red)", "var(--i-red)"] : q.kind === "gnd" ? ["var(--m-dark)", "var(--i-dark)"] : q.kind === "reset" ? ["var(--m-metal)", "var(--i-metal)"] : ["var(--m-gold)", "var(--i-gold)"]);

function Row({ q, side, on, sel, pick }: { q: Pin; side: "l" | "r"; on: boolean; sel: boolean; pick: () => void }) {
  const [bg, ink] = tone(q);
  return (
    <button className={`pinrow ${side}`} data-off={!on || undefined} aria-pressed={sel} onClick={pick}>
      <span className="fn">{q.fn ? q.fn.slice(0, 2).join(", ") : q.kind === "gnd" ? "ground" : q.kind === "reset" ? "reset" : "supply"}</span>
      <span className="padname" style={{ background: bg, color: ink }}>
        {q.n}
      </span>
    </button>
  );
}

export function PinoutPage() {
  const [filter, setFilter] = useState("all");
  const [sel, setSel] = useState<Pin>(RIGHT[18]);
  const test = FILTERS.find((f) => f[0] === filter)![2];
  return (
    <main className="page">
      <div className="wrap">
        <h1>Blue Pill pinout</h1>
        <p className="mt-2 max-w-[62ch]" style={{ color: "var(--ink-2)" }}>
          Seen from above with the USB connector at the top. Choose a function to find its pins, or a pin to see everything it can do.
        </p>
        <div className="seg mt-5" role="group" aria-label="Show pins for">
          {FILTERS.map(([id, n]) => (
            <button key={id} aria-pressed={filter === id} onClick={() => setFilter(id)}>
              {n}
            </button>
          ))}
        </div>
        <div className="pinlayout">
          <div className="pinboard">
            <div className="col">
              {LEFT.map((q, i) => (
                <Row key={i} q={q} side="l" on={test(q)} sel={sel === q} pick={() => setSel(q)} />
              ))}
            </div>
            <div className="pcb" aria-hidden="true">
              <i className="usb" />
              <i className="chipmark">
                STM32
                <br />
                F103
              </i>
              <i className="swd">SWD</i>
            </div>
            <div className="col">
              {RIGHT.map((q, i) => (
                <Row key={i} q={q} side="r" on={test(q)} sel={sel === q} pick={() => setSel(q)} />
              ))}
            </div>
          </div>
          <section className="pininfo" aria-live="polite">
            <h2 className="text-[26px] font-bold leading-tight">{sel.n}</h2>
            {sel.kind === "gpio" && (
              <dl className="outs">
                <div>
                  <dt>5 V on an input</dt>
                  <dd>{sel.ft ? "accepted" : "not allowed"}</dd>
                </div>
                <div>
                  <dt>Interrupt line</dt>
                  <dd>EXTI{sel.n.slice(2)}</dd>
                </div>
                <div>
                  <dt>Mode register</dt>
                  <dd>
                    GPIO{sel.n[1]}-&gt;{Number(sel.n.slice(2)) > 7 ? "CRH" : "CRL"}
                  </dd>
                </div>
              </dl>
            )}
            {sel.fn && (
              <>
                <h3 className="mt-5 font-semibold">Other functions</h3>
                <ul className="mt-1">
                  {sel.fn.map((f) => (
                    <li key={f} className="font-mono text-[15px] leading-7" style={{ fontFamily: "var(--font-mono)" }}>
                      {f}
                    </li>
                  ))}
                </ul>
              </>
            )}
            {sel.kind === "gnd" && <p className="mt-3">Ground. Every device you connect must share it.</p>}
            {sel.note && <p className="mt-4 leading-relaxed">{sel.note}</p>}
            <p className="aside mt-6 text-[14.5px] leading-relaxed" style={{ color: "var(--ink-2)" }}>
              “Remap” means the function is moved there by a setting in AFIO. PA13 and PA14 (SWDIO, SWCLK) are on the four-pin debug header at the bottom.
            </p>
          </section>
        </div>
      </div>
    </main>
  );
}
