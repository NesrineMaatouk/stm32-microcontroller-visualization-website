import { useEffect, useState, useSyncExternalStore } from "react";
import type { Kind } from "../sim/headers";
import { FlashChip, HZ } from "../sim/machine";
import { build, Sim, type Built, type PFile } from "../sim/sim";

export type Status = "idle" | "running" | "paused" | "halted";

/** Owns the simulation and drives it in step with the screen. */
class Runner {
  sim: Sim | null = null;
  built: Built | null = null;
  status: Status = "idle";
  speed = 1;
  /** simulated seconds per real second, as achieved */
  real = 0;
  error = "";
  /** the chip on the board, which keeps its flash when the program stops */
  chip = new FlashChip();
  private keep: ((c: FlashChip) => void) | null = null;
  private kept = 0;
  private keptAt = 0;
  /** the part of the recording on screen */
  view = { end: 0, span: 0.25 * HZ, follow: true };
  private raf = 0;
  private last = 0;
  private v = 0;
  private subs = new Set<() => void>();

  subscribe = (f: () => void) => {
    this.subs.add(f);
    return () => this.subs.delete(f);
  };
  version = () => this.v;
  touch() {
    this.v++;
    this.subs.forEach((f) => f());
  }

  /** Puts another chip on the board. `keep` stores its contents. */
  insert(chip: FlashChip, keep: (c: FlashChip) => void) {
    this.store();
    this.chip = chip;
    this.keep = keep;
    this.kept = chip.v;
    this.touch();
  }
  private store() {
    if (this.chip.v === this.kept) return;
    this.kept = this.chip.v;
    this.keep?.(this.chip);
  }
  /** Same program, but nothing saved and no wear. */
  newChip() {
    this.chip.data.fill(255, this.chip.prog * 1024);
    this.chip.wear.fill(0);
    this.chip.v++;
    this.store();
    this.touch();
  }
  reset() {
    this.sim?.reset();
    this.touch();
  }

  /** Compiles without running, to show mistakes while typing. */
  check(kind: Kind, files: PFile[]) {
    const b = build(kind, files);
    if (this.status === "idle" || !this.sim) this.built = b;
    return b;
  }

  start(kind: Kind, files: PFile[], breaks: Record<string, number[]>, inputs: { knob: number; temp: number }) {
    this.stop();
    this.built = build(kind, files);
    if (!this.built.program) {
      this.touch();
      return false;
    }
    try {
      this.sim = new Sim(this.built, this.chip);
    } catch (e) {
      this.error = (e as Error).message;
      this.touch();
      return false;
    }
    this.sim.knob(inputs.knob);
    this.sim.temp(inputs.temp);
    this.setBreaks(breaks);
    this.view = { ...this.view, end: 0, follow: true };
    this.status = "running";
    this.real = this.speed;
    this.go();
    this.touch();
    return true;
  }
  setBreaks(breaks: Record<string, number[]>) {
    const s = this.sim;
    if (!s) return;
    s.breaks.clear();
    for (const [f, ls] of Object.entries(breaks)) {
      const i = s.prog.files.indexOf(f);
      if (i >= 0) ls.forEach((l) => s.breaks.add(i * 65536 + l));
    }
  }
  private go() {
    cancelAnimationFrame(this.raf);
    this.last = performance.now();
    const f = (now: number) => {
      const s = this.sim;
      if (!s || this.status !== "running") return;
      const dt = Math.min(0.05, Math.max(0, now - this.last) / 1000);
      this.last = now;
      const a = s.m.c;
      if (dt > 0) {
        try {
          s.advance(dt * HZ * this.speed, 11);
        } catch (e) {
          this.error = `The simulator itself had a problem: ${(e as Error).message}`;
          this.status = "halted";
          this.view.follow = false;
          this.touch();
          return;
        }
        this.real += ((s.m.c - a) / HZ / dt - this.real) * 0.08;
      }
      if (this.view.follow) this.view.end = s.m.c;
      if (now - this.keptAt > 700) {
        this.keptAt = now;
        this.store();
      }
      if (s.state !== "running") {
        this.status = s.state;
        this.view.follow = false;
        this.touch();
        return;
      }
      this.raf = requestAnimationFrame(f);
    };
    this.raf = requestAnimationFrame(f);
  }
  /** Brings one moment of the recording to the middle of the timeline. */
  show(t: number, span: number) {
    this.view = { end: t + span / 2, span, follow: false };
    this.touch();
  }
  pause() {
    if (this.status !== "running" || !this.sim) return;
    this.status = "paused";
    this.sim.state = "paused";
    this.view.follow = false;
    this.touch();
  }
  resume() {
    if (this.status !== "paused" || !this.sim) return;
    this.sim.state = "running";
    this.status = "running";
    this.view.follow = true;
    this.go();
    this.touch();
  }
  step() {
    if (!this.sim || this.status !== "paused") return;
    this.sim.step();
    this.view.end = this.sim.m.c;
    if (this.sim.state === "halted") this.status = "halted";
    this.touch();
  }
  stop() {
    cancelAnimationFrame(this.raf);
    this.store();
    this.sim = null;
    this.status = "idle";
    this.error = "";
    this.touch();
  }
}
export const runner = new Runner();

export const useRunner = () => {
  useSyncExternalStore(runner.subscribe, runner.version);
  return runner;
};
/** Re-renders a few times per second while the simulation runs. */
export function useBeat(fps: number) {
  const r = useRunner();
  const [, set] = useState(0);
  useEffect(() => {
    if (r.status !== "running") return;
    let raf = 0;
    let last = 0;
    const f = (t: number) => {
      if (t - last > 1000 / fps - 4) {
        last = t;
        set((n) => n + 1);
      }
      raf = requestAnimationFrame(f);
    };
    raf = requestAnimationFrame(f);
    return () => cancelAnimationFrame(raf);
  }, [r.status, fps]);
  return r;
}
