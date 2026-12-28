import { useEffect, useRef, useState } from "react";
import { findings, rows, type Finding } from "../sim/analyze";
import type { Diag } from "../sim/cc";
import { HZ } from "../sim/machine";
import { STALL } from "../sim/sim";
import { all } from "../lessons";
import { runner, useBeat } from "./runner";
import { colourOf, PinView, TaskTimeline } from "./Timeline";

const Empty = ({ children }: { children: string }) => <p className="empty">{children}</p>;

export function SerialPanel() {
  const r = useBeat(12);
  const [text, setText] = useState("");
  const out = useRef<HTMLPreElement>(null);
  const stick = useRef(true);
  const serial = r.sim?.serial ?? "";
  useEffect(() => {
    const e = out.current;
    if (e && stick.current) e.scrollTop = e.scrollHeight;
  }, [serial]);
  return (
    <div className="serial">
      <pre
        ref={out}
        tabIndex={0}
        aria-label="Output of the serial port"
        onScroll={(e) => {
          const t = e.currentTarget;
          stick.current = t.scrollHeight - t.scrollTop - t.clientHeight < 24;
        }}
      >
        {serial || (r.sim ? "Nothing printed yet." : "Text from printf and printk appears here when the program runs.")}
      </pre>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          r.sim?.send(`${text}\n`);
          setText("");
        }}
      >
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Send text to the board" aria-label="Text to send to the board" disabled={!r.sim} />
        <button className="btn" disabled={!r.sim || !text}>
          Send
        </button>
      </form>
    </div>
  );
}

function FindingCard({ f, open }: { f: Finding; open: (file: string, line: number) => void }) {
  const lesson = f.link ? all.find((l) => l.id === f.link!.split("/")[0]) : undefined;
  return (
    <li className={`finding ${f.sev}`}>
      <strong>{f.title}</strong>
      <p>{f.text}</p>
      <p className="acts">
        {f.line?.file && (
          <button onClick={() => open(f.line!.file, f.line!.line)}>
            Show {f.line.file}, line {f.line.line}
          </button>
        )}
        {f.at !== undefined && <button onClick={() => runner.show(f.at!, 0.07 * HZ)}>Show it in the timeline</button>}
        {lesson && <a href={`#/${f.link}`}>Lesson: {lesson.title}</a>}
      </p>
    </li>
  );
}

export function TasksPanel({ open }: { open: (file: string, line: number) => void }) {
  const r = useBeat(5);
  const s = r.sim;
  if (!s) return <Empty>Run a program to record its tasks. The timeline shows who uses the processor and who has to wait.</Empty>;
  const end = r.view.follow ? s.m.c : Math.min(s.m.c, r.view.end);
  const from = Math.max(s.k.trace.start, r.view.follow ? end - Math.max(HZ, r.view.span) : end - r.view.span);
  const list = rows(s, from, end);
  const found = findings(s);
  const rtos = s.k.o.api !== "none";
  const isr = [...s.k.trace.isr].filter(([id]) => id !== STALL).map(([, i]) => i);
  const busy = s.k.trace.isr.get(STALL);
  return (
    <div className="tasks">
      <TaskTimeline />
      <div className="taskside">
        {found.length > 0 && (
          <ul className="findings" aria-label="Findings">
            {found.map((f) => (
              <FindingCard key={f.title} f={f} open={open} />
            ))}
          </ul>
        )}
        <div className="tablewrap">
          <table>
            <thead>
              <tr>
                <th>{rtos ? "Task" : "Program"}</th>
                <th>Priority</th>
                <th>State</th>
                <th className="num">Load</th>
                <th>Stack</th>
                <th className="num">Max. wait</th>
                <th>Now at</th>
              </tr>
            </thead>
            <tbody>
              {list.map((t) => (
                <tr key={t.id}>
                  <th scope="row">
                    <i style={{ background: colourOf(t.id) }} />
                    {t.name}
                  </th>
                  <td>{rtos ? t.prio : "–"}</td>
                  <td>
                    {t.state}
                    {t.why && t.state === "blocked" && <small>{t.why}</small>}
                  </td>
                  <td className="num">{t.load > 0 && t.load < 0.001 ? "<0.1" : (t.load * 100).toFixed(1)}%</td>
                  <td>
                    <span className="meterbar" data-hot={t.used / t.stack > 0.85 || undefined}>
                      <i style={{ width: `${Math.min(100, (t.used / t.stack) * 100)}%` }} />
                    </span>
                    <small>
                      {t.used.toLocaleString("en-US")} of {t.stack.toLocaleString("en-US")} B
                    </small>
                  </td>
                  <td className="num">{t.worst < 0.01 ? "<0.01" : t.worst < 10 ? t.worst.toFixed(2) : Math.round(t.worst)} ms</td>
                  <td>
                    {t.line.line > 0 && t.line.file && t.state !== "ended" && t.kind !== "sys" ? (
                      <button onClick={() => open(t.line.file, t.line.line)}>
                        {t.line.file}:{t.line.line}
                      </button>
                    ) : (
                      "–"
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {isr.length > 0 && (
          <p className="isrline">
            {isr.map((i) => `${i.name}: ${i.count.toLocaleString("en-US")}×, longest ${(i.worst / 72).toFixed(1)} µs`).join(". ")}
          </p>
        )}
        {busy && (
          <p className="isrline">
            Flash was busy {busy.count.toLocaleString("en-US")}×, longest {(busy.worst / 72000).toFixed(busy.worst > 720000 ? 0 : 2)} ms{s.flash.lostTicks > 0 && `. ${s.flash.lostTicks} ticks were lost`}
          </p>
        )}
        {rtos && s.k.heapTotal > 0 && s.k.o.api === "freertos" && (
          <p className="isrline">
            FreeRTOS heap: {(s.k.heapTotal - s.k.heapFree()).toLocaleString("en-US")} of {s.k.heapTotal.toLocaleString("en-US")} bytes used
          </p>
        )}
      </div>
    </div>
  );
}

export function PinsPanel() {
  const r = useBeat(5);
  if (!r.sim) return <Empty>Run a program to record its pins, like a logic analyzer.</Empty>;
  return <PinView />;
}

export function VarsPanel() {
  const r = useBeat(6);
  if (!r.sim) return <Empty>Global and static variables appear here while the program runs.</Empty>;
  const v = r.sim.vars();
  if (!v.length) return <Empty>This program has no global variables.</Empty>;
  return (
    <div className="tablewrap vars">
      <table>
        <thead>
          <tr>
            <th>Variable</th>
            <th>Value</th>
            <th>Type</th>
          </tr>
        </thead>
        <tbody>
          {v.map((x) => (
            <tr key={x.name}>
              <th scope="row">{x.name}</th>
              <td className="mono">{x.value}</td>
              <td className="mono dim">{x.type}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function ProblemsPanel({ diags, open }: { diags: Diag[]; open: (file: string, line: number) => void }) {
  const r = useBeat(4);
  const s = r.sim;
  const items = [
    ...(r.error ? [{ sev: "error", file: "", line: 0, msg: r.error }] : []),
    ...(s?.crash ? [{ sev: "error", file: s.crash.file, line: s.crash.line, msg: `${s.crash.msg} (in ${s.crash.where})` }] : []),
    ...diags,
    ...(s ? s.m.notes.map((n) => ({ sev: "note", ...s.at(n.line), msg: n.msg })) : []),
  ];
  if (!items.length) return <Empty>No problems. Mistakes in the code and warnings from the running chip appear here.</Empty>;
  return (
    <ul className="problems">
      {items.map((d, i) => (
        <li key={i} className={d.sev}>
          <span className="sev">{d.sev === "error" ? "Error" : d.sev === "warning" ? "Warning" : "While running"}</span>
          <span className="msg">{d.msg}</span>
          {d.file && d.line > 0 && (
            <button onClick={() => open(d.file, d.line)}>
              {d.file}:{d.line}
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}
