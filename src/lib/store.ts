import { useCallback, useEffect, useState, useSyncExternalStore } from "react";

const KEY = "stm32-visualized";

interface Saved {
  done: string[];
  last?: string;
  theme?: "light" | "dark";
  api: "reg" | "hal";
  /** speech speed, 1 is normal */
  rate: number;
  /** voiceURI of the chosen voice */
  voice?: string;
  /** move on by itself when a step has been read */
  autoNext: boolean;
}

function read(): Saved {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    return {
      done: Array.isArray(raw.done) ? raw.done : [],
      last: raw.last,
      theme: raw.theme,
      api: raw.api === "hal" ? "hal" : "reg",
      rate: typeof raw.rate === "number" && raw.rate >= 0.5 && raw.rate <= 2 ? raw.rate : 1,
      voice: raw.voice,
      autoNext: raw.autoNext !== false,
    };
  } catch {
    return { done: [], api: "reg", rate: 1, autoNext: true };
  }
}

let state = read();
const subs = new Set<() => void>();

export function save(patch: Partial<Saved>) {
  state = { ...state, ...patch };
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    /* private mode: progress lasts for this visit only */
  }
  subs.forEach((f) => f());
}

export const getSaved = () => state;

export const useSaved = () =>
  useSyncExternalStore(
    (f) => {
      subs.add(f);
      return () => subs.delete(f);
    },
    () => state,
  );

export function markDone(id: string) {
  if (!state.done.includes(id)) save({ done: [...state.done, id] });
}

export function useTheme(): ["light" | "dark", () => void] {
  const { theme } = useSaved();
  const [sys, setSys] = useState(() => window.matchMedia("(prefers-color-scheme: dark)").matches);
  useEffect(() => {
    const q = window.matchMedia("(prefers-color-scheme: dark)");
    const f = () => setSys(q.matches);
    q.addEventListener("change", f);
    return () => q.removeEventListener("change", f);
  }, []);
  const now = theme ?? (sys ? "dark" : "light");
  useEffect(() => {
    document.documentElement.dataset.theme = now;
  }, [now]);
  const flip = useCallback(() => save({ theme: now === "dark" ? "light" : "dark" }), [now]);
  return [now, flip];
}

export function useHash(): string {
  return useSyncExternalStore(
    (f) => {
      window.addEventListener("hashchange", f);
      return () => window.removeEventListener("hashchange", f);
    },
    () => window.location.hash.replace(/^#\/?/, ""),
  );
}

export const go = (path: string) => {
  window.location.hash = `/${path}`;
};
