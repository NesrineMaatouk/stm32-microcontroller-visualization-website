import { useEffect, useMemo, useRef, useState } from "react";
import { all } from "../lessons";
import { go } from "../lib/store";
import { KIND_NAME, PROJECTS } from "../sim/projects";

interface Hit {
  to: string;
  title: string;
  where: string;
  text: string;
}

const strip = (s: string) => s.replace(/\*\*|`/g, "");

export function Finder({ open, onClose }: { open: boolean; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [q, setQ] = useState("");
  const [sel, setSel] = useState(0);

  const index = useMemo<Hit[]>(
    () => [
      ...all.flatMap((l) => [
        { to: `${l.id}/1`, title: l.title, where: l.chapter.title, text: `${l.intro} ${l.id.replace(/-/g, " ")}` },
        ...l.steps.map((s, i) => ({ to: `${l.id}/${i + 1}`, title: s.title, where: `${l.title}, step ${i + 1}`, text: strip(`${s.short} ${s.p.join(" ")} ${s.code?.reg ?? ""} ${s.code?.hal ?? ""}`) })),
      ]),
      { to: "pinout", title: "Blue Pill pinout", where: "Pinout", text: "pins header PA0 PB6 PC13 5 V tolerant alternate functions" },
      ...PROJECTS.map((p) => ({ to: `lab/${p.id}`, title: p.title, where: `Simulator, ${p.group}`, text: `${p.about.join(" ")} ${KIND_NAME[p.kind]} project code run` })),
      { to: "calculators", title: "Timer, baud rate, ADC and GPIO calculators", where: "Calculators", text: "PSC ARR CCR BRR baud CRL CRH sampling time" },
    ],
    [],
  );

  const hits = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return index.filter((h) => h.to.endsWith("/1") && h.where !== "" && !h.where.includes("step")).slice(0, 40);
    return index
      .map((h) => {
        const title = h.title.toLowerCase();
        const body = `${title} ${h.where.toLowerCase()} ${h.text.toLowerCase()}`;
        if (!words.every((w) => body.includes(w))) return null;
        return { h, score: words.reduce((a, w) => a + (title.startsWith(w) ? 5 : title.includes(w) ? 3 : 1), 0) + (h.where.includes("step") ? 0 : 0.5) };
      })
      .filter((x): x is { h: Hit; score: number } => !!x)
      .sort((a, b) => b.score - a.score)
      .slice(0, 20)
      .map((x) => x.h);
  }, [q, index]);

  useEffect(() => setSel(0), [q]);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      setQ("");
      d.showModal();
    } else if (!open && d.open) d.close();
  }, [open]);

  const choose = (h: Hit) => {
    go(h.to);
    onClose();
  };

  return (
    <dialog ref={ref} className="finder" onClose={onClose} onClick={(e) => e.target === ref.current && onClose()} aria-label="Search lessons">
      <input
        autoFocus
        value={q}
        placeholder="Search, for example BSRR or debounce"
        aria-label="Search lessons"
        onChange={(e) => setQ(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setSel((n) => Math.min(hits.length - 1, n + 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setSel((n) => Math.max(0, n - 1));
          } else if (e.key === "Enter" && hits[sel]) choose(hits[sel]);
        }}
      />
      {hits.length ? (
        <ul className="overflow-y-auto py-2">
          {hits.map((h, i) => (
            <li key={h.to + h.title}>
              <a
                href={`#/${h.to}`}
                aria-selected={i === sel}
                ref={(el) => {
                  if (i === sel) el?.scrollIntoView({ block: "nearest" });
                }}
                onMouseMove={() => sel !== i && setSel(i)}
                onClick={(e) => {
                  e.preventDefault();
                  choose(h);
                }}
              >
                <span className="font-semibold">{h.title}</span>
                <span className="block text-[14.5px]" style={{ color: "var(--ink-2)" }}>
                  {h.where}
                </span>
              </a>
            </li>
          ))}
        </ul>
      ) : (
        <p className="px-[18px] py-6">Nothing matches “{q}”. Try a register name such as CRH, or a topic such as PWM.</p>
      )}
    </dialog>
  );
}
