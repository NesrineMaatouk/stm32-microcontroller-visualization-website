import { useEffect, useState } from "react";
import { all, chapters } from "../lessons";
import { useSaved } from "../lib/store";
import { Down } from "./icons";

export const PAGES = [
  ["", "Course"],
  ["lab", "Simulator"],
  ["pinout", "Pinout"],
  ["calculators", "Calculators"],
  ["practice", "Practice"],
] as const;

export function Sidebar({ current, open, onNavigate }: { current?: string; open: boolean; onNavigate: () => void }) {
  const { done } = useSaved();
  const here = all.find((l) => l.id === current)?.chapter.id;
  const [shown, setShown] = useState<string[]>([here ?? chapters[0].id]);
  useEffect(() => {
    if (here) setShown((s) => (s.includes(here) ? s : [...s, here]));
  }, [here]);
  const pct = (done.length / all.length) * 100;
  return (
    <aside className={`side ${open ? "open" : ""}`} aria-label="Course contents">
      <nav className="mb-3 grid grid-cols-2 gap-1 border-b pb-3 min-[761px]:hidden" style={{ borderColor: "var(--line)" }} aria-label="Sections">
        {PAGES.map(([p, n]) => (
          <a key={p} href={`#/${p}`} onClick={onNavigate} className="btn justify-start!">
            {n}
          </a>
        ))}
      </nav>
      <div className="px-2 pb-3">
        <div className="flex justify-between text-[15px]">
          <span className="font-semibold">
            {done.length} of {all.length} lessons done
          </span>
        </div>
        <div className="mt-2 h-2 overflow-hidden rounded-[2px]" style={{ background: "var(--line)" }}>
          <div className="h-full" style={{ width: `${pct}%`, background: "var(--good)" }} />
        </div>
      </div>
      {chapters.map((c, i) => {
        const isOpen = shown.includes(c.id);
        const n = c.lessons.filter((l) => done.includes(l.id)).length;
        return (
          <div key={c.id}>
            <button className="chap" aria-expanded={isOpen} onClick={() => setShown((s) => (isOpen ? s.filter((x) => x !== c.id) : [...s, c.id]))}>
              <Down open={isOpen} />
              <span>
                {i + 1}. {c.title}
              </span>
              <span className="count">
                {n}/{c.lessons.length}
              </span>
            </button>
            {isOpen && (
              <ul className="mb-2">
                {c.lessons.map((l) => (
                  <li key={l.id}>
                    <a className="leslink" href={`#/${l.id}/1`} aria-current={l.id === current ? "page" : undefined} onClick={onNavigate}>
                      <span className={`pad ${done.includes(l.id) ? "done" : ""}`} />
                      <span>
                        {l.title}
                        {done.includes(l.id) && <span className="sr-only"> (done)</span>}
                      </span>
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </div>
        );
      })}
      <p className="mt-5 px-2 text-[13.5px] leading-snug" style={{ color: "var(--ink-2)" }}>
        Independent learning site, not affiliated with STMicroelectronics or Arm.
      </p>
    </aside>
  );
}
