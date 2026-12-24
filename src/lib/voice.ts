import { useSyncExternalStore } from "react";
import { speakable } from "./speakable";
import { getSaved, save } from "./store";

/**
 * Reads lessons aloud with the browser's own voices.
 *
 * Text is spoken one sentence at a time. That avoids Chrome cutting off long speech, gives
 * captions for free, and lets pause work on Android, where the browser's own pause() does not:
 * pausing cancels the sentence and resuming starts it again.
 */

export interface VoiceState {
  /** playing keeps going from step to step; paused remembers the sentence */
  status: "off" | "playing" | "paused";
  lines: string[];
  line: number;
  voices: SpeechSynthesisVoice[];
  /** the last sentence of this step has been read */
  ended: boolean;
  /** no usable voice on this device: captions advance on a timer instead */
  silent: boolean;
}

const synth = typeof window !== "undefined" && "speechSynthesis" in window ? window.speechSynthesis : null;

let state: VoiceState = { status: "off", lines: [], line: 0, voices: [], ended: false, silent: !synth };
const subs = new Set<() => void>();
const set = (p: Partial<VoiceState>) => {
  state = { ...state, ...p };
  subs.forEach((f) => f());
};

let run = 0;
let cancelled = -1000;
let timer = 0;
let guard = 0;
let onDone: (() => void) | null = null;
// Browsers can garbage-collect an utterance while it is speaking and then never report its end.
const keep: { utterance: SpeechSynthesisUtterance | null } = { utterance: null };

/* ---------------------------------------------------------------- voices */

const rank = (v: SpeechSynthesisVoice) => {
  const n = v.name.toLowerCase();
  let r = 0;
  if (n.includes("natural")) r += 60;
  if (n.includes("premium") || n.includes("enhanced")) r += 50;
  if (n.includes("google")) r += 35;
  if (/\b(samantha|ava|allison|serena|daniel|karen|moira)\b/.test(n)) r += 25;
  if (/en[-_](us|gb)/i.test(v.lang)) r += 10;
  if (v.default) r += 4;
  // novelty voices that ship with macOS
  if (/\b(albert|bad news|bahh|bells|boing|bubbles|cellos|good news|jester|organ|superstar|trinoids|whisper|wobble|zarvox|fred|junior|kathy|ralph)\b/.test(n)) r -= 80;
  if (n.includes("espeak")) r -= 20;
  return r;
};

function loadVoices() {
  if (!synth) return;
  const en = synth
    .getVoices()
    .filter((v) => /^en/i.test(v.lang))
    .sort((a, b) => rank(b) - rank(a) || a.name.localeCompare(b.name));
  if (en.length !== state.voices.length || en.some((v, i) => v.voiceURI !== state.voices[i]?.voiceURI)) set({ voices: en });
}
if (synth) {
  loadVoices();
  synth.addEventListener?.("voiceschanged", loadVoices);
  // Safari before 16 has no voiceschanged event
  [300, 1200, 3000].forEach((ms) => setTimeout(loadVoices, ms));
  // speech otherwise continues after the page is closed or reloaded
  window.addEventListener("pagehide", () => synth.cancel());
}

export const pickedVoice = () => state.voices.find((v) => v.voiceURI === getSaved().voice) ?? state.voices[0];

/** Voices that failed on this visit, for example online voices without a connection. */
const broken = new Set<string>();
const usableVoice = () => {
  const v = pickedVoice();
  return v && !broken.has(v.voiceURI) ? v : state.voices.find((x) => !broken.has(x.voiceURI));
};

/* ---------------------------------------------------------------- playback */

function halt() {
  run++;
  clearTimeout(timer);
  clearTimeout(guard);
  if (synth && (synth.speaking || synth.pending)) {
    synth.cancel();
    cancelled = performance.now();
  }
  keep.utterance = null;
}

function advance(id: number) {
  if (id !== run) return;
  clearTimeout(guard);
  if (state.line + 1 < state.lines.length) {
    // a shorter breath inside a sentence than between two
    const breath = /[.?!][”"]?$/.test(state.lines[state.line]) ? 160 : 20;
    set({ line: state.line + 1 });
    timer = window.setTimeout(() => id === run && speakLine(), breath);
  } else {
    set({ ended: true });
    timer = window.setTimeout(() => id === run && onDone?.(), 900);
  }
}

/** Shows the current sentence for as long as reading it takes. */
function showLine() {
  const id = ++run;
  const words = state.lines[state.line]?.split(" ").length ?? 0;
  timer = window.setTimeout(() => advance(id), (900 + words * 330) / getSaved().rate);
}

function speakLine() {
  const text = state.lines[state.line];
  if (text === undefined) return;
  if (!synth || state.silent) return showLine();
  const id = ++run;
  const u = new SpeechSynthesisUtterance(speakable(text));
  const v = usableVoice();
  if (v) {
    u.voice = v;
    u.lang = v.lang.replace("_", "-");
  } else u.lang = "en-US";
  u.rate = getSaved().rate;
  let started = false;
  /** Try the next voice, and only fall back to captions when none is left. */
  const failed = () => {
    halt();
    if (v) broken.add(v.voiceURI);
    if (v && usableVoice()) begin();
    else {
      set({ silent: true });
      showLine();
    }
  };
  u.onstart = () => {
    started = true;
  };
  u.onend = () => advance(id);
  u.onerror = (e) => {
    if (id !== run || e.error === "canceled" || e.error === "interrupted") return;
    if (e.error === "not-allowed") {
      // needs a fresh click; keep the place
      halt();
      set({ status: "paused" });
      return;
    }
    failed();
  };
  keep.utterance = u;
  synth.speak(u);
  // Some systems accept speech and then neither speak nor report anything.
  const check = () => {
    if (id !== run) return;
    const busy = synth.speaking || synth.pending;
    if (!started && !busy) failed();
    else if (started && !busy) advance(id);
    else guard = window.setTimeout(check, 2000);
  };
  guard = window.setTimeout(check, 4000);
}

function begin() {
  halt();
  // Some engines drop speech requested straight after cancel(), so leave a gap.
  // With nothing to cancel, speak now: iOS only allows the first sentence inside the click itself.
  const gap = 90 - (performance.now() - cancelled);
  if (gap > 0) {
    const id = run;
    timer = window.setTimeout(() => id === run && speakLine(), gap);
  } else speakLine();
}

export const voice = {
  /** Give the narrator the text of a step. If it is playing, it carries on with the new text. */
  load(lines: string[], done: () => void) {
    onDone = done;
    if (lines.join() === state.lines.join()) return;
    const playing = state.status === "playing";
    halt();
    set({ lines, line: 0, ended: false });
    if (playing) begin();
    else if (state.status === "paused") set({ status: "off" });
  },
  play() {
    broken.clear();
    set({ status: "playing", silent: !synth, ...(state.ended ? { ended: false, line: 0 } : {}) });
    begin();
  },
  pause() {
    halt();
    set({ status: "paused" });
  },
  stop() {
    halt();
    set({ status: "off", line: 0, ended: false });
  },
  /** The narrator has left the lessons. */
  clear() {
    halt();
    onDone = null;
    set({ status: "off", line: 0, lines: [], ended: false });
  },
  setRate(rate: number) {
    save({ rate });
    if (state.status === "playing" && !state.ended) begin();
  },
  setVoice(uri: string) {
    save({ voice: uri });
    broken.delete(uri);
    if (state.status === "playing" && !state.ended) begin();
  },
};

export const useVoice = () =>
  useSyncExternalStore(
    (f) => {
      subs.add(f);
      return () => subs.delete(f);
    },
    () => state,
  );
