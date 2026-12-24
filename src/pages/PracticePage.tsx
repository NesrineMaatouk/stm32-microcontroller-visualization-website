import { useMemo, useState } from "react";
import { QuizCard } from "../components/controls";
import { all, chapters } from "../lessons";
import { markDone, useSaved } from "../lib/store";

export function PracticePage() {
  const { done } = useSaved();
  const [chap, setChap] = useState("all");
  const [at, setAt] = useState(0);
  const [round, setRound] = useState(0);
  const list = useMemo(() => all.filter((l) => chap === "all" || l.chapter.id === chap), [chap]);
  const over = at >= list.length;
  const cur = list[Math.min(at, list.length - 1)];
  const solved = list.filter((l) => done.includes(l.id)).length;

  const choose = (c: string) => {
    setChap(c);
    setAt(0);
    setRound((r) => r + 1);
  };

  return (
    <main className="page">
      <div className="wrap max-w-[860px]!">
        <h1>Practice</h1>
        <p className="mt-2 max-w-[62ch]" style={{ color: "var(--ink-2)" }}>
          One question per lesson. A right answer also marks the lesson as done.
        </p>
        <div className="seg mt-5" role="group" aria-label="Chapter">
          <button aria-pressed={chap === "all"} onClick={() => choose("all")}>
            All chapters
          </button>
          {chapters.map((c) => (
            <button key={c.id} aria-pressed={chap === c.id} onClick={() => choose(c.id)}>
              {c.title}
            </button>
          ))}
        </div>

        <div className="mt-8 border-t-2 pt-6" style={{ borderColor: "var(--ink)" }}>
          {over ? (
            <>
              <h2 className="text-[23px] font-bold">That was the last one</h2>
              <p className="mt-2">
                {solved} of {list.length} lessons in this set are done.
              </p>
              <div className="mt-5 flex flex-wrap gap-2">
                <button className="btn main" onClick={() => choose(chap)}>
                  Go through them again
                </button>
                {solved < list.length && (
                  <a className="btn" href={`#/${list.find((l) => !done.includes(l.id))!.id}/1`}>
                    Open an unfinished lesson
                  </a>
                )}
              </div>
            </>
          ) : (
            <>
              <p style={{ color: "var(--ink-2)" }}>
                Question {at + 1} of {list.length}, from{" "}
                <a className="underline underline-offset-4" style={{ color: "var(--ink)" }} href={`#/${cur.id}/1`}>
                  {cur.title}
                </a>
              </p>
              <div className="mt-3">
                <QuizCard key={`${cur.id}${round}`} quiz={cur.quiz} heading onRight={() => markDone(cur.id)} />
              </div>
              <div className="mt-6 flex gap-2">
                <button className="btn" disabled={at === 0} onClick={() => setAt(at - 1)}>
                  Back
                </button>
                <button className="btn main" onClick={() => setAt(at + 1)}>
                  {at === list.length - 1 ? "Finish" : "Next question"}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </main>
  );
}
