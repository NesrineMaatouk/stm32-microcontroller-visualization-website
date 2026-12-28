import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Bench } from "../lab/Bench";
import { Editor } from "../lab/Editor";
import { FlashPanel } from "../lab/FlashPanel";
import { PinsPanel, ProblemsPanel, SerialPanel, TasksPanel, VarsPanel } from "../lab/Panels";
import { useBeat, useRunner } from "../lab/runner";
import { create, loadChip, original, project, remove, restore, saveChip, setFiles, setLast, useLab } from "../lab/store";
import { Pause, Play, Replay, Speaker } from "../components/icons";
import { Rich } from "../components/text";
import { VoiceBar } from "../components/VoiceBar";
import { sentences } from "../lib/speakable";
import { go } from "../lib/store";
import { useVoice, voice } from "../lib/voice";
import type { Kind } from "../sim/headers";
import { KIND_NAME, PROJECTS, TEMPLATES } from "../sim/projects";
import type { Diag } from "../sim/cc";

type Tab = "serial" | "tasks" | "pins" | "vars" | "flash" | "problems";
const GROUPS = [...new Set(PROJECTS.map((p) => p.group))];

function Clock() {
  const r = useBeat(8);
  if (!r.sim) return null;
  const word = { idle: "", running: "Running", paused: "Paused", halted: "Stopped by an error" }[r.status];
  const slow = r.status === "running" && r.real < r.speed * 0.85 && r.sim.seconds > 1;
  const here = r.status === "paused" ? r.sim.at(r.sim.m.l) : null;
  return (
    <p className="clock" data-bad={r.status === "halted" || undefined}>
      <b>{word}</b> {r.sim.seconds.toFixed(r.speed < 0.5 || r.status !== "running" ? 4 : 1)} s{slow && <span>, {r.real.toFixed(2)}× real time</span>}
      {here?.file && (
        <span>
          , {r.sim.who()} at {here.file}:{here.line}
        </span>
      )}
      {r.sim.resets.length > 0 && <span>, {r.sim.resets.length} reset{r.sim.resets.length > 1 ? "s" : ""}</span>}
    </p>
  );
}

function NewProject({ close, from }: { close: () => void; from: string }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [name, setName] = useState("");
  const [kind, setKind] = useState<Kind | "copy">("freertos");
  useEffect(() => ref.current?.showModal(), []);
  const src = project(from);
  return (
    <dialog ref={ref} className="finder newproj" onClose={close} onClick={(e) => e.target === ref.current && close()} aria-label="New project">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const id = kind === "copy" ? create(name.trim() || `Copy of ${src.title}`, src.kind, src.files) : create(name.trim() || "My project", kind);
          close();
          go(`lab/${id}`);
        }}
      >
        <h2>New project</h2>
        <label>
          Name
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} placeholder="My project" autoFocus />
        </label>
        <div className="ctl" role="group" aria-label="Start from">
          <div className="ctl-row">
            <span>Start from</span>
          </div>
          <div className="seg">
            {TEMPLATES.map((t) => (
              <button type="button" key={t.kind} aria-pressed={kind === t.kind} onClick={() => setKind(t.kind)}>
                {t.name}
              </button>
            ))}
            <button type="button" aria-pressed={kind === "copy"} onClick={() => setKind("copy")}>
              Copy of “{src.title}”
            </button>
          </div>
        </div>
        <div className="mt-6 flex gap-2">
          <button className="btn main">Create</button>
          <button type="button" className="btn" onClick={close}>
            Cancel
          </button>
        </div>
      </form>
    </dialog>
  );
}

export function LabPage({ id }: { id: string }) {
  const lab = useLab();
  const r = useRunner();
  const talk = useVoice();
  const p = useMemo(() => project(id), [id, lab]);
  const [file, setFile] = useState("main.c");
  const [breaks, setBreaks] = useState<Record<string, number[]>>({});
  const [tab, setTab] = useState<Tab>(p.tab ?? "serial");
  const [tall, setTall] = useState(false);
  const [fresh, setFresh] = useState(false);
  const [goTo, setGoTo] = useState<{ line: number; n: number } | null>(null);
  const [knob, setKnob] = useState(1.65);
  const [temp, setTemp] = useState(25);
  const [down, setDown] = useState(false);
  const [asked, setAsked] = useState(false);
  /** what is running now, to notice later edits */
  const [ran, setRan] = useState<string | null>(null);
  const [diags, setDiags] = useState<Diag[]>([]);
  const text = JSON.stringify(p.files);
  const cur = p.files.find((f) => f.name === file) ?? p.files[0];

  /* another project: stop, and show its most useful panel */
  useEffect(() => {
    setLast(p.id);
    r.stop();
    r.insert(loadChip(p.id), (c) => saveChip(p.id, c));
    setFile(p.files[0].name);
    setBreaks({});
    setTab(p.tab ?? "serial");
    setRan(null);
    setAsked(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.id]);
  useEffect(() => () => (r.stop(), voice.clear()), [r]);

  /* compile while typing */
  useEffect(() => {
    const t = setTimeout(() => setDiags(r.check(p.kind, p.files).diags), 350);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text, p.kind]);

  const open = useCallback((f: string, line: number) => {
    setFile(f);
    setGoTo((g) => ({ line, n: (g?.n ?? 0) + 1 }));
  }, []);
  const run = useCallback(() => {
    const ok = r.start(p.kind, p.files, breaks, { knob, temp });
    setDiags(r.built?.diags ?? []);
    if (ok) {
      setRan(JSON.stringify(p.files));
      setTab((t) => (t === "problems" ? (p.tab ?? "serial") : t));
    } else {
      setTab("problems");
      const e = r.built?.diags.find((d) => d.sev === "error");
      if (e) open(e.file, e.line);
    }
  }, [r, p, breaks, knob, temp, open]);

  /* stopped by an error: show it */
  useEffect(() => {
    if (r.status !== "halted") return;
    setTab("problems");
    if (r.sim?.crash?.file) open(r.sim.crash.file, r.sim.crash.line);
  }, [r.status, r.sim, open]);
  const at = r.status === "paused" || r.status === "halted" ? r.sim?.at(r.sim.m.l) : null;
  useEffect(() => {
    if (r.status === "paused" && at?.file) setFile(at.file);
  }, [r.status, at?.file, at?.line]);

  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if (e.key === "F5" || ((e.ctrlKey || e.metaKey) && e.key === "Enter")) {
        if (e.defaultPrevented) return;
        e.preventDefault();
        run();
      } else if (e.key === "F10" && r.status === "paused") {
        e.preventDefault();
        r.step();
      }
    };
    window.addEventListener("keydown", f);
    return () => window.removeEventListener("keydown", f);
  }, [run, r]);

  const press = useCallback(
    (d: boolean) => {
      setDown(d);
      r.sim?.press(d);
    },
    [r],
  );
  useEffect(() => {
    if (!down) return;
    const f = () => press(false);
    window.addEventListener("pointerup", f);
    window.addEventListener("pointercancel", f);
    return () => {
      window.removeEventListener("pointerup", f);
      window.removeEventListener("pointercancel", f);
    };
  }, [down, press]);

  const words = useMemo(() => sentences([...p.about, ...(p.tries.length ? ["Here is what you can try.", ...p.tries] : [])].join(" ").replace(/`/g, "")), [p.about, p.tries]);
  useEffect(() => voice.load(words, () => {}), [words]);

  const edited = !!original(p.id) && !!lab.files[p.id];
  const own = lab.own.some((o) => o.id === p.id);
  const changed = ran !== null && ran !== text && r.status !== "idle";
  const errs = diags.filter((d) => d.sev === "error").length;
  const notes = (r.sim?.m.notes.length ?? 0) + (r.sim?.crash ? 1 : 0);
  const b = r.built?.program;
  const count = diags.length + notes;

  return (
    <main className={`lab ${tall ? "tall" : ""}`}>
      <div className="labbar">
        <button className="btn main run" onClick={run} title="Ctrl + Enter">
          {r.status === "idle" ? <Play /> : <Replay />}
          {r.status === "idle" ? "Run" : changed ? "Run changes" : "Restart"}
        </button>
        {r.status === "running" && (
          <button className="btn" onClick={() => r.pause()}>
            <Pause />
            Pause
          </button>
        )}
        {r.status === "paused" && (
          <>
            <button className="btn" onClick={() => r.resume()}>
              <Play />
              Continue
            </button>
            <button className="btn" onClick={() => r.step()} title="F10">
              Step
            </button>
          </>
        )}
        <label className="speed">
          <span>Speed</span>
          <select
            aria-label="Speed"
            value={r.speed}
            onChange={(e) => {
              r.speed = Number(e.target.value);
              r.touch();
            }}
          >
            <option value={0.001}>1/1000</option>
            <option value={0.01}>1/100</option>
            <option value={0.1}>1/10</option>
            <option value={1}>real time</option>
            <option value={5}>5×</option>
          </select>
        </label>
        <Clock />
        {b && (
          <p className="size">
            SRAM {(b.ram / 1024).toFixed(1)} of 20 KB, flash about {Math.round(b.flash / 1024)} of 64 KB
          </p>
        )}
      </div>

      <section className="labside" aria-label="Project">
        <label className="pick">
          <span className="sr-only">Project</span>
          <select value={p.id} onChange={(e) => go(`lab/${e.target.value}`)}>
            {lab.own.length > 0 && (
              <optgroup label="My projects">
                {lab.own.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </optgroup>
            )}
            {GROUPS.map((g) => (
              <optgroup key={g} label={g}>
                {PROJECTS.filter((x) => x.group === g).map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.title}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </label>
        <div className="flex flex-wrap gap-2">
          <button className="btn small" onClick={() => setFresh(true)}>
            New project
          </button>
          {edited && (
            <button
              className="btn small"
              onClick={() => {
                restore(p.id);
                setBreaks({});
              }}
            >
              Restore original
            </button>
          )}
          {own && (
            <button
              className="btn small"
              onClick={() => {
                if (!asked) return setAsked(true);
                remove(p.id);
                go("lab/freertos-blink");
              }}
              onBlur={() => setAsked(false)}
            >
              {asked ? "Really delete?" : "Delete"}
            </button>
          )}
        </div>
        <div className="guide">
          <h1>{p.title}</h1>
          <p className="kindline">{KIND_NAME[p.kind]}</p>
          {talk.status === "off" && (
            <button className="btn small listenbtn" onClick={voice.play}>
              <Speaker />
              Listen
            </button>
          )}
          {p.about.map((a) => (
            <p key={a}>
              <Rich text={a} />
            </p>
          ))}
          {p.tries.length > 0 && (
            <>
              <h2>Try this</h2>
              <ul>
                {p.tries.map((a) => (
                  <li key={a}>
                    <Rich text={a} />
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      </section>

      <section className="labcode" aria-label="Code">
        <div className="filetabs" role="tablist" aria-label="Files">
          {p.files.map((f) => {
            const bad = diags.some((d) => d.file === f.name && d.sev === "error");
            return (
              <button key={f.name} role="tab" aria-selected={f.name === cur.name} onClick={() => setFile(f.name)} data-bad={bad || undefined}>
                {f.name}
              </button>
            );
          })}
        </div>
        <Editor
          id={`${p.id}/${cur.name}`}
          text={cur.text}
          kind={p.kind}
          diags={useMemo(() => diags.filter((d) => d.file === cur.name), [diags, cur.name])}
          breaks={useMemo(() => breaks[cur.name] ?? [], [breaks, cur.name])}
          current={at && at.file === cur.name ? at.line : null}
          goTo={goTo}
          onRun={run}
          onChange={(t) => t !== cur.text && setFiles(p.id, p.files.map((f) => (f.name === cur.name ? { ...f, text: t } : f)))}
          onBreaks={(l) => {
            const n = { ...breaks, [cur.name]: l };
            setBreaks(n);
            r.setBreaks(n);
          }}
        />
      </section>

      <section className="labbench" aria-label="Virtual board">
        <div className="benchscene">
          <Bench knob={knob} temp={temp} down={down} onPress={press} />
        </div>
        <div className="benchctl">
          <button
            className="btn hold"
            data-down={down || undefined}
            onPointerDown={() => press(true)}
            onKeyDown={(e) => (e.key === " " || e.key === "Enter") && !e.repeat && (e.preventDefault(), press(true))}
            onKeyUp={(e) => (e.key === " " || e.key === "Enter") && press(false)}
            onBlur={() => down && press(false)}
          >
            Button PA0
          </button>
          <button className="btn" onClick={() => r.reset()} disabled={!r.sim || r.status === "halted"} title="The reset button on the board. Flash keeps its contents">
            Reset
          </button>
          <label>
            <span>
              Knob PA1 <output>{knob.toFixed(2)} V</output>
            </span>
            <input
              type="range"
              min={0}
              max={3.3}
              step={0.01}
              value={knob}
              style={{ "--fill": `${(knob / 3.3) * 100}%` } as React.CSSProperties}
              onChange={(e) => {
                const v = Number(e.target.value);
                setKnob(v);
                r.sim?.knob(v);
              }}
            />
          </label>
          <label>
            <span>
              Temp. PA2 <output>{temp.toFixed(1)} °C</output>
            </span>
            <input
              type="range"
              min={0}
              max={60}
              step={0.5}
              value={temp}
              style={{ "--fill": `${(temp / 60) * 100}%` } as React.CSSProperties}
              onChange={(e) => {
                const v = Number(e.target.value);
                setTemp(v);
                r.sim?.temp(v);
              }}
            />
          </label>
        </div>
      </section>

      <section className="labdock" aria-label="Output and analysis">
        <div className="docktabs" role="tablist" aria-label="Output and analysis">
          {(
            [
              ["serial", "Serial"],
              ["tasks", "Task analyzer"],
              ["pins", "Pins"],
              ["vars", "Variables"],
              ["flash", "Flash"],
              ["problems", "Problems"],
            ] as [Tab, string][]
          ).map(([t, n]) => (
            <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)}>
              {n}
              {t === "problems" && count > 0 && (
                <b className="badge" data-bad={errs > 0 || !!r.sim?.crash || undefined}>
                  {count}
                </b>
              )}
            </button>
          ))}
          <button className="growbtn" onClick={() => setTall((x) => !x)} aria-pressed={tall}>
            {tall ? "Smaller" : "Larger"}
          </button>
        </div>
        <div className="dockbody" role="tabpanel">
          {tab === "serial" && <SerialPanel />}
          {tab === "tasks" && <TasksPanel open={open} />}
          {tab === "pins" && <PinsPanel />}
          {tab === "vars" && <VarsPanel />}
          {tab === "flash" && <FlashPanel />}
          {tab === "problems" && <ProblemsPanel diags={diags} open={open} />}
        </div>
      </section>

      {talk.status !== "off" && (
        <div className="labvoice">
          <VoiceBar waits quiz={false} done="Your turn. Press Run and try it." />
        </div>
      )}
      {fresh && <NewProject close={() => setFresh(false)} from={p.id} />}
    </main>
  );
}
