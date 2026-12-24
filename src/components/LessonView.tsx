import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Stage, useClock } from "../iso/kit";
import { all } from "../lessons";
import type { Lesson, Vars } from "../lessons/types";
import { views } from "../lessons/views";
import { narration } from "../lessons/narration";
import { sentences } from "../lib/speakable";
import { getSaved, go, markDone, save, useSaved } from "../lib/store";
import { useVoice, voice } from "../lib/voice";
import { Control, Outs, QuizCard } from "./controls";
import { Left, Pause, Play, Replay, Right, Speaker } from "./icons";
import { Code, Rich } from "./text";
import { VoiceBar } from "./VoiceBar";

const plain = (s: string) => s.replace(/\*\*|`/g, "");
const ORDER = ["First", "Second", "Third", "Fourth"];

/** What the narrator says on a step; the last step reads the question and its answers. */
function script(lesson: Lesson, s: number): string[] {
  const text = narration[lesson.id]?.[s - 1];
  if (text) return sentences(text);
  const { q, a } = lesson.quiz;
  return ["Now let's see what you remember.", ...sentences(plain(q)), ...a.map((x, i) => `${ORDER[i]} answer: ${plain(x)}.`), "Which one is right?"];
}

const Player = memo(function Player({
  lesson,
  s,
  v,
  set,
  paused,
  run,
}: {
  lesson: Lesson;
  s: number;
  v: Vars;
  set: (k: string, n: number) => void;
  paused: boolean;
  run: number;
}) {
  const t = useClock(paused, `${lesson.id}/${s}/${run}`);
  const Scene = lesson.Scene;
  const title = lesson.steps[s - 1]?.title ?? "Check yourself";
  return (
    <Stage view={views[lesson.id]?.[s - 1] ?? [-430, -270, 860, 540]} label={`Drawing for: ${title}`} paused={paused}>
      <Scene s={s} t={t} v={v} set={set} />
    </Stage>
  );
});

export function LessonView({ lesson, step }: { lesson: (typeof all)[number]; step: number }) {
  const total = lesson.steps.length + 1;
  const s = Math.min(total, Math.max(1, step));
  const cur = lesson.steps[s - 1];
  const quiz = s === total;
  const idx = all.findIndex((l) => l.id === lesson.id);
  const nextLesson = all[idx + 1];
  const prevLesson = all[idx - 1];
  const { done } = useSaved();
  const talk = useVoice();
  const lines = useMemo(() => script(lesson, s), [lesson, s]);

  const [v, setV] = useState<Vars>(lesson.vars ?? {});
  const set = useCallback((k: string, n: number) => setV((o) => ({ ...o, [k]: n })), []);
  const [paused, setPaused] = useState(() => window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const [run, setRun] = useState(0);
  const [fit, setFit] = useState(false);
  const read = useRef<HTMLDivElement>(null);
  const pan = useRef<HTMLDivElement>(null);

  const prev = useCallback(() => {
    if (s > 1) go(`${lesson.id}/${s - 1}`);
    else if (prevLesson) go(`${prevLesson.id}/${prevLesson.steps.length + 1}`);
  }, [s, lesson.id, prevLesson]);
  const next = useCallback(() => {
    if (s < total) go(`${lesson.id}/${s + 1}`);
    else if (nextLesson) go(`${nextLesson.id}/1`);
    else go("");
  }, [s, total, lesson.id, nextLesson]);

  useEffect(() => {
    save({ last: `${lesson.id}/${s}` });
    read.current?.scrollTo({ top: 0 });
  }, [lesson.id, s]);

  // The narrator follows the step. It moves on by itself, but waits where there is something to try or answer.
  const waits = quiz || cur.kind === "try";
  const onRead = useRef(() => {});
  onRead.current = () => {
    if (getSaved().autoNext && !waits) next();
  };
  useEffect(() => voice.load(lines, () => onRead.current()), [lines]);

  useLayoutEffect(() => {
    const el = pan.current;
    if (el) el.scrollLeft = (el.scrollWidth - el.clientWidth) / 2;
  }, [lesson.id, fit]);

  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
      if (el.closest("input, textarea, select, dialog, pre")) return;
      if (e.key === "ArrowRight") next();
      else if (e.key === "ArrowLeft") prev();
      else if (e.key === " " && !el.closest("button, a, [role=button]")) {
        e.preventDefault();
        // the space bar pauses drawing and voice together, like a video
        if (talk.status === "off") setPaused((p) => !p);
        else {
          const stop = talk.status === "playing";
          setPaused(stop);
          if (stop) voice.pause();
          else voice.play();
        }
      }
    };
    window.addEventListener("keydown", f);
    return () => window.removeEventListener("keydown", f);
  }, [next, prev, talk.status]);

  return (
    <>
      <header className="head">
        <h1>{lesson.title}</h1>
        <p>{lesson.intro}</p>
      </header>

      <section className="scene" aria-label="Animated drawing">
        <div className="scene-pan" ref={pan}>
          <div className={`scene-in ${fit ? "fit" : ""}`}>
            <Player lesson={lesson} s={s} v={v} set={set} paused={paused} run={run} />
          </div>
        </div>
        <div className="playctl">
          {talk.status === "off" && (
            <button className="listen" onClick={voice.play}>
              <Speaker />
              Listen
            </button>
          )}
          <button onClick={() => setPaused((p) => !p)}>
            {paused ? <Play /> : <Pause />}
            {paused ? "Play" : "Pause"}
            {talk.status !== "off" && " drawing"}
          </button>
          <button onClick={() => setRun((r) => r + 1)}>
            <Replay />
            Replay
          </button>
          <button className="fitbtn" aria-pressed={fit} onClick={() => setFit((f) => !f)}>
            {fit ? "Zoom in" : "Show all"}
          </button>
        </div>
      </section>

      <div className="read" ref={read}>
        {quiz ? (
          <>
            <h2>Check yourself</h2>
            <div className="mt-4">
              <QuizCard key={lesson.id} quiz={lesson.quiz} heading onRight={() => {
                  markDone(lesson.id);
                  if (talk.status === "playing") voice.load(["That's right.", ...sentences(plain(lesson.quiz.why))], () => {});
                }}
              />
            </div>
            {done.includes(lesson.id) && (
              <div className="mt-6 border-t pt-5" style={{ borderColor: "var(--line)" }}>
                <p className="font-semibold">Lesson {idx + 1} of {all.length} is complete.</p>
                <button className="btn main mt-3" onClick={next}>
                  {nextLesson ? `Next: ${nextLesson.title}` : "Back to the course map"}
                </button>
              </div>
            )}
          </>
        ) : (
          <>
            {cur.kind && <span className={`kind kind-${cur.kind}`}>{cur.kind === "try" ? "Try it" : "Watch out"}</span>}
            <h2>{cur.title}</h2>
            <div className="prose">
              {cur.p.map((p, i) => (
                <p key={i}>
                  <Rich text={p} />
                </p>
              ))}
            </div>
            <details className="more">
              <summary>Read the full explanation</summary>
              <p>
                {lines.map((l, i) => (
                  <span key={i} className={talk.status !== "off" && i === talk.line ? "said" : undefined}>
                    {l}{" "}
                  </span>
                ))}
              </p>
            </details>
            {cur.ctl?.map((c) => <Control key={c.k} c={c} v={v} set={set} />)}
            {cur.out && <Outs rows={cur.out(v)} />}
            {cur.code && <Code {...cur.code} />}
            {cur.lab && (
              <a className={`btn labgo ${cur.kind === "try" ? "main" : ""}`} href={`#/lab/${cur.lab}`}>
                <Play />
                Open in the simulator
              </a>
            )}
          </>
        )}
      </div>

      <div className="dock">
      {talk.status !== "off" && <VoiceBar waits={waits} quiz={quiz} />}
      <nav className="steps" aria-label="Steps in this lesson">
        <button className="btn" onClick={prev} disabled={s === 1 && !prevLesson} aria-label="Previous step">
          <Left />
          <span className="word">Back</span>
        </button>
        <div className="strip">
          {Array.from({ length: total }, (_, i) => i + 1).map((i) => {
            const name = lesson.steps[i - 1]?.short ?? "Check";
            return i === s ? (
              <div key={`${lesson.id}${i}`} className="jumper" aria-current="step">
                <b>{i}</b>
                <span>{name}</span>
              </div>
            ) : (
              <button key={i} className={`pin ${i < s ? "seen" : ""}`} onClick={() => go(`${lesson.id}/${i}`)} aria-label={`Step ${i}: ${name}`} title={name}>
                <span>{i}</span>
              </button>
            );
          })}
        </div>
        <button className="btn main" onClick={next} aria-label={s === total ? "Next lesson" : "Next step"}>
          <span className="word">{s === total ? (nextLesson ? "Next lesson" : "Finish") : "Next"}</span>
          <Right />
        </button>
      </nav>
      </div>
    </>
  );
}
