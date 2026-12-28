import { useLayoutEffect, useRef, useState } from "react";
import { Board, Box, Chip, Led, Stage, Tag, Trace, loop, useClock, type Mat } from "../iso/kit";
import { all, chapters } from "../lessons";
import { go, useSaved } from "../lib/store";

/** Each chapter is a block on the open chip. */
const SPOT: Record<string, { x: number; y: number; w: number; d: number; m: Mat; label: string }> = {
  foundations: { x: -156, y: -156, w: 146, d: 66, m: "core", label: "Core + memory" },
  flash: { x: -156, y: -82, w: 146, d: 48, m: "flash", label: "Flash memory" },
  startup: { x: 0, y: -156, w: 156, d: 66, m: "metal", label: "Boot + clocks" },
  interrupts: { x: 0, y: -80, w: 74, d: 78, m: "red", label: "NVIC" },
  timers: { x: 84, y: -80, w: 72, d: 78, m: "time", label: "Timers" },
  analog: { x: -156, y: -26, w: 146, d: 74, m: "periph", label: "ADC + DMA" },
  buses: { x: 0, y: 8, w: 156, d: 66, m: "sram", label: "Serial buses" },
  firmware: { x: -156, y: 58, w: 146, d: 46, m: "bus", label: "Your firmware" },
  freertos: { x: -156, y: 112, w: 70, d: 44, m: "time", label: "FreeRTOS" },
  zephyr: { x: -80, y: 112, w: 70, d: 44, m: "periph", label: "Zephyr" },
  pins: { x: 0, y: 84, w: 156, d: 72, m: "off", label: "GPIO pins" },
};

function MapScene({ t, over, setOver }: { t: number; over: string | null; setOver: (s: string | null) => void }) {
  const k = loop(t, 2);
  const hint = chapters.find((c) => c.id === over);
  const spot = over ? SPOT[over] : undefined;
  return (
    <>
      <Board x={-250} y={-250} w={500} d={500} h={12} name="STM32F103C8T6" />
      {[-120, -72, -24, 24, 72, 120].map((a, i) => (
        <g key={a}>
          <Trace pts={[[a, 196], [a, 232]]} z={12} c="var(--trace)" />
          <Trace pts={[[196, a], [232, a]]} z={12} c={i === 1 ? "var(--m-bus)" : "var(--trace)"} flow={i === 1 ? 1 : 0} w={i === 1 ? 4 : 3} />
        </g>
      ))}
      <Chip x={-172} y={-172} z={12} w={344} d={344} h={24} pins={12} dot={false} />
      {chapters.map((c) => {
        const p = SPOT[c.id];
        if (!p) return null;
        const hot = over === c.id;
        return (
          <g key={c.id} onMouseEnter={() => setOver(c.id)} onMouseLeave={() => setOver(null)} onFocus={() => setOver(c.id)} onBlur={() => setOver(null)}>
            <Box x={p.x} y={p.y} z={36} w={p.w} d={p.d} h={hot ? 34 : 18} m={p.m} label={p.label} size={p.w < 80 ? (p.d < 50 ? 13.5 : 16) : 18} hot={hot} ms={220} onClick={() => go(`${c.lessons[0].id}/1`)} title={`Open chapter: ${c.title}`} />
          </g>
        );
      })}
      <Led x={238} y={-72} z={12} on={k < 0.5} c="green" r={8} />
      {hint && spot && <Tag at={[spot.x + spot.w, spot.y, 70]} dx={34} dy={-40} text={hint.title} sub={`${hint.lessons.length} ${hint.lessons.length === 1 ? "lesson" : "lessons"}`} size={18} />}
    </>
  );
}

export function MapPage() {
  const { done, last } = useSaved();
  const [over, setOver] = useState<string | null>(null);
  const [calm] = useState(() => window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const t = useClock(calm, "map");
  const pan = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = pan.current;
    if (el) el.scrollLeft = (el.scrollWidth - el.clientWidth) / 2;
  }, []);
  const lastLesson = all.find((l) => l.id === last?.split("/")[0]);
  return (
    <>
      <header className="head">
        <h1>See how an STM32 works, step by step</h1>
        <p>
          {all.length} animated lessons on the STM32F103, the chip on the Blue Pill board. Click a part of the chip to open its chapter.
        </p>
      </header>
      <section className="scene map-scene" aria-label="Map of the chip">
        <div className="scene-pan" ref={pan}>
          <div className="scene-in map-in">
            <Stage view={[-450, -278, 900, 566]} label="An opened STM32 chip. Each block on it opens one chapter." paused={calm}>
              <MapScene t={t} over={over} setOver={setOver} />
            </Stage>
          </div>
        </div>
      </section>
      <div className="read">
        <h2>{lastLesson ? "Welcome back" : "Start here"}</h2>
        <div className="prose">
          <p>
            {lastLesson
              ? `You were in “${lastLesson.title}”.`
              : "New to microcontrollers? Begin with the first lesson. You need a little C, but no electronics background."}
          </p>
          <p>Prefer to listen? Press Listen in any lesson and each step is explained aloud, with captions.</p>
          <p>
            Want to write code? The <a className="underline underline-offset-4" href="#/lab">simulator</a> runs your own C, FreeRTOS and Zephyr programs on a virtual board.
          </p>
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          <a className="btn main" href={`#/${last ?? `${all[0].id}/1`}`}>
            {lastLesson ? "Continue" : "Start the first lesson"}
          </a>
          {lastLesson && (
            <a className="btn" href={`#/${all[0].id}/1`}>
              Start over
            </a>
          )}
        </div>
        <ol className="mt-7">
          {chapters.map((c, i) => {
            const n = c.lessons.filter((l) => done.includes(l.id)).length;
            return (
              <li key={c.id} className="border-t" style={{ borderColor: "var(--line)" }}>
                <a className="maprow" href={`#/${c.lessons[0].id}/1`} data-hot={over === c.id || undefined} onMouseEnter={() => setOver(c.id)} onMouseLeave={() => setOver(null)}>
                  <span className="font-semibold">
                    {i + 1}. {c.title}
                  </span>
                  <span className="float-right text-[14.5px]" style={{ color: "var(--ink-2)" }}>
                    {n}/{c.lessons.length}
                  </span>
                  <span className="block text-[15px] leading-snug" style={{ color: "var(--ink-2)" }}>
                    {c.blurb}
                  </span>
                </a>
              </li>
            );
          })}
        </ol>
      </div>
    </>
  );
}
