import { useSyncExternalStore } from "react";
import type { Kind } from "../sim/headers";
import { PROJECTS, TEMPLATES, type Project } from "../sim/projects";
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
  put({ own: state.own.filter((o) => o.id !== id), files });
}
