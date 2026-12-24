import { useId, useState, type CSSProperties } from "react";
import type { Ctl, Quiz as Q, Vars } from "../lessons/types";
import { Rich } from "./text";

export function Control({ c, v, set }: { c: Ctl; v: Vars; set: (k: string, n: number) => void }) {
  const id = useId();
  const val = v[c.k] ?? 0;
  if (c.type === "seg")
    return (
      <div className="ctl" role="group" aria-labelledby={id}>
        <div className="ctl-row">
          <span id={id}>{c.label}</span>
        </div>
        <div className="seg">
          {c.options!.map(([n, l]) => (
            <button key={n} aria-pressed={val === n} onClick={() => set(c.k, n)}>
              {l}
            </button>
          ))}
        </div>
      </div>
    );
  const min = c.min ?? 0;
  const max = c.max ?? 100;
  const fill = `${((val - min) / (max - min)) * 100}%`;
  return (
    <div className="ctl">
      <div className="ctl-row">
        <label htmlFor={id}>{c.label}</label>
        <output htmlFor={id}>{c.fmt ? c.fmt(val, v) : val}</output>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={c.step ?? 1}
        value={val}
        aria-valuetext={c.fmt ? c.fmt(val, v) : undefined}
        style={{ "--fill": fill } as CSSProperties}
        onChange={(e) => set(c.k, Number(e.target.value))}
      />
    </div>
  );
}

export function Outs({ rows }: { rows: [string, string][] }) {
  return (
    <dl className="outs" aria-live="polite">
      {rows.map(([k, val]) => (
        <div key={k}>
          <dt>{k}</dt>
          <dd>{val}</dd>
        </div>
      ))}
    </dl>
  );
}

export function QuizCard({ quiz, onRight, heading }: { quiz: Q; onRight?: () => void; heading?: boolean }) {
  const [picked, setPicked] = useState<number[]>([]);
  const solved = picked.includes(quiz.ok);
  const last = picked[picked.length - 1];
  const pick = (i: number) => {
    setPicked((p) => [...p, i]);
    if (i === quiz.ok) onRight?.();
  };
  return (
    <div className="inline">
      <p className={heading ? "text-lg font-semibold leading-snug" : "font-semibold leading-snug"}>
        <Rich text={quiz.q} />
      </p>
      <div className="mt-3">
        {quiz.a.map((a, i) => {
          const tried = picked.includes(i);
          const right = tried && i === quiz.ok;
          return (
            <button key={i} className={`opt ${right ? "right" : tried ? "wrong" : ""}`} disabled={solved || tried} onClick={() => pick(i)}>
              <span className="flex-1">
                <Rich text={a} />
              </span>
              {tried && (
                <span className="font-semibold" style={{ color: right ? "var(--good)" : "var(--bad)" }}>
                  {right ? "Correct" : "Not this"}
                </span>
              )}
            </button>
          );
        })}
      </div>
      <div aria-live="polite" className="mt-4 leading-relaxed">
        {solved ? <Rich text={quiz.why} /> : last !== undefined ? "Try another answer. The steps before this one cover it." : null}
      </div>
    </div>
  );
}
