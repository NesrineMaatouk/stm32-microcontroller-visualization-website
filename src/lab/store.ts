import { useSyncExternalStore } from "react";
import type { Kind } from "../sim/headers";
import { PROJECTS, TEMPLATES, type Project } from "../sim/projects";
import { FlashChip, PAGES } from "../sim/machine";
import type { PFile } from "../sim/sim";

/** Edited examples and the visitor's own projects, kept in this browser. */
interface Saved {
  files: Record<string, PFile[]>;
  own: { id: string; name: string; kind: Kind }[];
  last: string;
}
const KEY = "stm32-lab";
const okFiles = (f: unknown): f is PFile[] => Array.isArray(f) && f.length > 0 && f.every((x) => typeof x?.name === "string" && typeof x?.text === "string");

function read(): Saved {
  try {
    const r = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    const files = Object.fromEntries(Object.entries(r.files ?? {}).filter(([, f]) => okFiles(f))) as Saved["files"];
    return { files, own: Array.isArray(r.own) ? r.own.filter((o: { id?: string }) => o?.id && files[o.id]) : [], last: typeof r.last === "string" ? r.last : "" };
  } catch {
    return { files: {}, own: [], last: "" };
  }
}
let state = read();
const subs = new Set<() => void>();
function put(p: Partial<Saved>) {
  state = { ...state, ...p };
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    /* storage full or blocked: edits last for this visit */
  }
  subs.forEach((f) => f());
}
/* ---- saved flash contents, one chip per project */
const CHIP = "stm32-flash:";
export function loadChip(id: string): FlashChip {
  const c = new FlashChip();
  try {
    const r = JSON.parse(localStorage.getItem(CHIP + id) ?? "null");
    if (r) {
      c.prog = Math.min(PAGES, Number(r.prog) || 0);
      for (const [p, n] of Object.entries(r.wear ?? {})) if (Number(p) < PAGES) c.wear[Number(p)] = Number(n) || 0;
      for (const [p, s] of Object.entries(r.pages ?? {})) {
        const b = atob(String(s));
        if (Number(p) < PAGES && b.length === 1024) for (let i = 0; i < 1024; i++) c.data[Number(p) * 1024 + i] = b.charCodeAt(i);
      }
    }
  } catch {
    /* unreadable: start with a new chip */
  }
  return c;
}
export function saveChip(id: string, c: FlashChip) {
  const pages: Record<number, string> = {};
  const wear: Record<number, number> = {};
  for (let p = 0; p < PAGES; p++) {
    if (c.wear[p]) wear[p] = c.wear[p];
    const d = c.data.subarray(p * 1024, p * 1024 + 1024);
    if (p >= c.prog && d.some((x) => x !== 255)) pages[p] = btoa(String.fromCharCode(...d));
  }
  try {
    if (Object.keys(pages).length || Object.keys(wear).length) localStorage.setItem(CHIP + id, JSON.stringify({ prog: c.prog, wear, pages }));
    else localStorage.removeItem(CHIP + id);
  } catch {
    /* storage blocked: the data lasts for this visit */
  }
}

export const useLab = () =>
  useSyncExternalStore(
    (f) => {
      subs.add(f);
      return () => subs.delete(f);
    },
    () => state,
  );

export function project(id: string): Project {
  const own = state.own.find((o) => o.id === id);
  if (own) return { id, kind: own.kind, group: "My projects", title: own.name, about: ["Your own project. It is saved in this browser."], tries: [], files: state.files[id] };
  const p = PROJECTS.find((x) => x.id === id) ?? PROJECTS.find((x) => x.id === state.last) ?? PROJECTS.find((x) => x.id === "freertos-blink")!;
  return { ...p, files: state.files[p.id] ?? p.files };
}
export const original = (id: string) => PROJECTS.find((x) => x.id === id)?.files;
export const setFiles = (id: string, files: PFile[]) => put({ files: { ...state.files, [id]: files } });
export function restore(id: string) {
  const files = { ...state.files };
  delete files[id];
  put({ files });
}
export const setLast = (last: string) => state.last !== last && put({ last });
export function create(name: string, kind: Kind, files?: PFile[]): string {
  const id = `my-${Date.now().toString(36)}`;
  put({ own: [...state.own, { id, name, kind }], files: { ...state.files, [id]: files ?? TEMPLATES.find((t) => t.kind === kind)!.files } });
  return id;
}
export function remove(id: string) {
  const files = { ...state.files };
  delete files[id];
  try {
    localStorage.removeItem(CHIP + id);
  } catch {
    /* nothing was stored */
  }
  put({ own: state.own.filter((o) => o.id !== id), files });
}
