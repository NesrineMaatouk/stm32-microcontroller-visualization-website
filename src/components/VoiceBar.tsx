import { useEffect, useId, useRef, useState } from "react";
import { save, useSaved } from "../lib/store";
import { pickedVoice, useVoice, voice } from "../lib/voice";
import { Close, Pause, Play, Replay, Sliders } from "./icons";

const RATES = [0.75, 0.9, 1, 1.25, 1.5];

export function VoiceBar({ waits, quiz, done }: { waits: boolean; quiz: boolean; done?: string }) {
  const v = useVoice();
  const { autoNext } = useSaved();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const main = useRef<HTMLButtonElement>(null);

  // The Listen button disappears when the bar opens, so keep keyboard users in place.
  useEffect(() => main.current?.focus({ preventScroll: true }), []);

  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("pointerdown", away);
    window.addEventListener("keydown", esc);
    return () => {
      window.removeEventListener("pointerdown", away);
      window.removeEventListener("keydown", esc);
    };
  }, [open]);

  const playing = v.status === "playing" && !v.ended;
  const after = done ? done : quiz ? "Pick your answer." : waits ? "Your turn. Press Next when you are done." : !autoNext ? "Press Next to go on." : null;
  const note = v.ended ? after : v.silent ? "This device has no voice, so only the captions play." : null;

  return (
    <div className="voiceroot" ref={box}>
      {open && <Settings />}
      <section className="voicebar" aria-label="Spoken explanation">
        <button ref={main} className="go" onClick={playing ? voice.pause : voice.play} aria-label={playing ? "Pause voice" : v.ended ? "Repeat this explanation" : "Resume voice"}>
          {playing ? <Pause /> : v.ended ? <Replay /> : <Play />}
        </button>
        <div className="say">
          <span>{v.lines[v.line]}</span>
          {note && <small>{note}</small>}
        </div>
        <button onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-label="Voice settings" title="Voice settings">
          <Sliders />
        </button>
        <button onClick={voice.stop} aria-label="Stop voice" title="Stop voice">
          <Close />
        </button>
        <div className="meter" aria-hidden="true">
          <i style={{ width: `${v.lines.length ? ((v.ended ? v.lines.length : v.line + 0.5) / v.lines.length) * 100 : 0}%` }} />
        </div>
      </section>
    </div>
  );
}

function Settings() {
  const v = useVoice();
  const { rate, autoNext } = useSaved();
  const id = useId();
  return (
    <div className="voiceset" role="group" aria-label="Voice settings">
      <label htmlFor={id} className="font-semibold">
        Voice
      </label>
      {v.voices.length ? (
        <select id={id} value={pickedVoice()?.voiceURI} onChange={(e) => voice.setVoice(e.target.value)}>
          {v.voices.map((x) => (
            <option key={x.voiceURI} value={x.voiceURI}>
              {x.name.replace(/^Microsoft /, "").replace(/ - English/, "")}
            </option>
          ))}
        </select>
      ) : (
        <p className="mt-1 text-[15px] leading-snug" style={{ color: "var(--ink-2)" }}>
          This browser lists no English voices. You can add one in your device's speech settings, or try Chrome, Edge or Safari.
        </p>
      )}
      <div className="ctl" role="group" aria-labelledby={`${id}r`}>
        <div className="ctl-row">
          <span id={`${id}r`}>Speed</span>
        </div>
        <div className="seg">
          {RATES.map((r) => (
            <button key={r} aria-pressed={rate === r} onClick={() => voice.setRate(r)}>
              {r}×
            </button>
          ))}
        </div>
      </div>
      <label className="check">
        <input type="checkbox" checked={autoNext} onChange={(e) => save({ autoNext: e.target.checked })} />
        Go to the next step by itself
      </label>
    </div>
  );
}
