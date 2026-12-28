import { useState } from "react";
import { PAGES } from "../sim/machine";
import { useBeat } from "./runner";

const hex = (n: number, l: number) => n.toString(16).toUpperCase().padStart(l, "0");
const LIFE = 10000;

/** The 64 pages of the chip. They keep their contents through resets, restarts and reloads. */
export function FlashPanel() {
  const r = useBeat(5);
  const [pick, setPick] = useState<number | null>(null);
  const chip = r.chip;
  const used = Array.from({ length: PAGES }, (_, p) => chip.data.subarray(p * 1024, p * 1024 + 1024).some((x) => x !== 255));
  const prog = r.sim ? chip.prog : Math.max(chip.prog, r.built?.program ? Math.ceil(r.built.program.flash / 1024) : 0);
  const data = used.map((u, p) => u && p >= prog);
  const sel = pick ?? (data.lastIndexOf(true) >= 0 ? data.lastIndexOf(true) : PAGES - 1);
  const base = 0x08000000 + sel * 1024;
  const bytes = chip.data.subarray(sel * 1024, sel * 1024 + 1024);
  let end = 1024;
  while (end > 0 && bytes[end - 1] === 255) end--;
  const rows = Math.ceil(end / 16);
  const wear = chip.wear[sel];
  const armed = !!r.sim?.m.cut;
  return (
    <div className="flashtab">
      <div className="flashmap">
        <div className="pages" role="group" aria-label="Flash pages, 1 KB each">
          {used.map((_, p) => (
            <button key={p} className={p < prog ? "prog" : data[p] ? "data" : ""} aria-pressed={p === sel} onClick={() => setPick(p)} aria-label={`Page ${p}: ${p < prog ? "program" : data[p] ? "saved data" : "empty"}`}>
              {p}
            </button>
          ))}
        </div>
        <p className="flashkey">
          <span>
            <i className="prog" /> program
          </span>
          <span>
            <i className="data" /> your data
          </span>
          <span>
            <i /> empty
          </span>
        </p>
        <div className="flex flex-wrap gap-2">
          <button
            className="btn small"
            aria-pressed={armed}
            disabled={!r.sim || r.status === "halted"}
            onClick={() => {
              if (r.sim) r.sim.m.cut = !armed;
              r.touch();
            }}
          >
            {armed ? "Waiting for the next write…" : "Cut the power at the next write"}
          </button>
          <button className="btn small" disabled={!data.some(Boolean) && !chip.wear.some(Boolean)} onClick={() => r.newChip()}>
            Use a new chip
          </button>
        </div>
      </div>
      <div className="flashpage">
        <h2>
          Page {sel}, 0x{hex(base, 8)}
        </h2>
        {sel < prog ? (
          <p>This page belongs to your program. If your code erases it, the chip stops working.</p>
        ) : (
          <>
            <p>
              Erased {wear.toLocaleString("en-US")} {wear === 1 ? "time" : "times"} of {LIFE.toLocaleString("en-US")} guaranteed.
            </p>
            {rows > 0 ? (
              <pre tabIndex={0} aria-label={`Contents of page ${sel}`}>
                {Array.from({ length: rows }, (_, i) => {
                  const b = [...bytes.subarray(i * 16, i * 16 + 16)];
                  return `${hex(base + i * 16, 8)}  ${b.map((x) => hex(x, 2)).join(" ")}  ${b.map((x) => (x > 31 && x < 127 ? String.fromCharCode(x) : ".")).join("")}\n`;
                }).join("")}
                {end < 1024 && `${"".padStart(10)}the other ${(1024 - rows * 16).toLocaleString("en-US")} bytes are empty (FF)`}
              </pre>
            ) : (
              <p>Empty. Every byte is FF, so it can be written without an erase.</p>
            )}
          </>
        )}
      </div>
    </div>
  );
}
