import { Fragment, type ReactNode } from "react";
import { save, useSaved } from "../lib/store";

/** Renders **bold** and `code` inside plain strings. */
export function Rich({ text }: { text: string }) {
  return (
    <>
      {text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).map((s, i) => {
        if (s.startsWith("**")) return <strong key={i}>{s.slice(2, -2)}</strong>;
        if (s.startsWith("`")) return <code key={i}>{s.slice(1, -1)}</code>;
        return <Fragment key={i}>{s}</Fragment>;
      })}
    </>
  );
}

const TOKEN =
  /(\/\/[^\n]*|\/\*[\s\S]*?\*\/)|("[^"\n]*")|\b(0x[0-9A-Fa-f]+|\d+(?:\.\d+)?[uUfFlL]*)\b|\b(if|else|while|for|return|void|volatile|uint32_t|uint16_t|uint8_t|int|int16_t|float|static|const|extern|switch|case|break|do|char)\b|\b([A-Z][A-Z0-9]+(?:_[A-Za-z0-9]+)*(?=->|\b))/g;

function paint(src: string): ReactNode[] {
  const out: ReactNode[] = [];
  let last = 0;
  for (const m of src.matchAll(TOKEN)) {
    const at = m.index;
    if (at > last) out.push(src.slice(last, at));
    const cls = m[1] ? "c" : m[2] || m[3] ? "n" : m[4] ? "k" : "r";
    out.push(
      <span key={at} className={cls}>
        {m[0]}
      </span>,
    );
    last = at + m[0].length;
  }
  out.push(src.slice(last));
  return out;
}

export function Code({ reg, hal }: { reg: string; hal?: string }) {
  const { api } = useSaved();
  const show = hal && api === "hal" ? hal : reg;
  return (
    <div className="code">
      {hal && (
        <div className="code-tabs" role="group" aria-label="Code style">
          <button aria-pressed={api === "reg"} onClick={() => save({ api: "reg" })}>
            Registers
          </button>
          <button aria-pressed={api === "hal"} onClick={() => save({ api: "hal" })}>
            HAL library
          </button>
        </div>
      )}
      <pre tabIndex={0}>
        <code>{paint(show)}</code>
      </pre>
    </div>
  );
}
