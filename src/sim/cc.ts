/**
 * A small C compiler for the simulator.
 *
 * It covers the C used in STM32, FreeRTOS and Zephyr projects and produces JavaScript generator
 * functions. Every statement adds its cost in clock cycles and gives the scheduler a chance to
 * switch, so tasks and interrupts can preempt code anywhere, as on the real chip. Variables live
 * in a simulated 20 KB SRAM, which makes pointers, structs and registers behave like real ones.
 */

/* ------------------------------------------------------------------ types */

export type CT =
  | { k: "void" }
  | { k: "int"; s: 1 | 2 | 4 | 8; u: boolean; b?: boolean }
  | { k: "flt"; s: 4 | 8 }
  | { k: "ptr"; to: CT }
  | { k: "arr"; of: CT; n: number }
  | { k: "struct"; tag: string; union: boolean; f: { n: string; t: CT; o: number }[]; s: number; a: number; done: boolean }
  | { k: "fn"; ret: CT; ps: CT[]; va: boolean };

const VOID: CT = { k: "void" };
const INT: CT = { k: "int", s: 4, u: false };
const UINT: CT = { k: "int", s: 4, u: true };
const CHAR: CT = { k: "int", s: 1, u: false };
const DBL: CT = { k: "flt", s: 8 };
const FLT: CT = { k: "flt", s: 4 };
const I64: CT = { k: "int", s: 8, u: false };
const U64: CT = { k: "int", s: 8, u: true };
const BOOL: CT = { k: "int", s: 1, u: true, b: true };
const ptr = (to: CT): CT => ({ k: "ptr", to });

export const sizeOf = (t: CT): number => {
  switch (t.k) {
    case "int":
    case "flt":
      return t.s;
    case "ptr":
    case "fn":
      return 4;
    case "arr":
      return Math.max(0, t.n) * sizeOf(t.of);
    case "struct":
      return t.s;
    default:
      return 1;
  }
};
const alignOf = (t: CT): number => (t.k === "arr" ? alignOf(t.of) : t.k === "struct" ? t.a : t.k === "void" ? 1 : Math.min(8, sizeOf(t)));
const up = (n: number, a: number) => Math.ceil(n / a) * a;

export const typeName = (t: CT): string => {
  switch (t.k) {
    case "void":
      return "void";
    case "int":
      return t.b ? "bool" : `${t.u ? "uint" : "int"}${t.s * 8}_t`;
    case "flt":
      return t.s === 4 ? "float" : "double";
    case "ptr":
      return `${typeName(t.to)} *`;
    case "arr":
      return `${typeName(t.of)}[${t.n}]`;
    case "struct":
      return `${t.union ? "union" : "struct"} ${t.tag}`;
    default:
      return "function";
  }
};

/* ------------------------------------------------------------------ diagnostics */

export interface Diag {
  file: string;
  line: number;
  msg: string;
  sev: "error" | "warning";
}
class Fatal extends Error {
  constructor(
    msg: string,
    public file: number,
    public line: number,
  ) {
    super(msg);
  }
}

/* ------------------------------------------------------------------ lexer */

interface Tok {
  t: "id" | "num" | "str" | "chr" | "p" | "eof";
  v: string;
  f: number;
  l: number;
  bol?: boolean;
  sp?: boolean;
}

const PUNCT = ["<<=", ">>=", "...", "->", "++", "--", "<<", ">>", "<=", ">=", "==", "!=", "&&", "||", "+=", "-=", "*=", "/=", "%=", "&=", "|=", "^=", "##"];

function lex(src: string, f: number): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  let l = 1;
  let bol = true;
  let sp = false;
  const n = src.length;
  const push = (t: Tok["t"], v: string, line = l) => {
    out.push({ t, v, f, l: line, bol, sp });
    bol = false;
    sp = false;
  };
  while (i < n) {
    const c = src[i];
    if (c === "\n") {
      l++;
      i++;
      bol = true;
      sp = true;
    } else if (c === "\\" && (src[i + 1] === "\n" || (src[i + 1] === "\r" && src[i + 2] === "\n"))) {
      i += src[i + 1] === "\r" ? 3 : 2;
      l++;
      sp = true;
    } else if (c === " " || c === "\t" || c === "\r" || c === "\f") {
      i++;
      sp = true;
    } else if (c === "/" && src[i + 1] === "/") {
      while (i < n && src[i] !== "\n") i++;
    } else if (c === "/" && src[i + 1] === "*") {
      const start = l;
      i += 2;
      while (i < n && !(src[i] === "*" && src[i + 1] === "/")) if (src[i++] === "\n") l++;
      if (i >= n) throw new Fatal("this comment is never closed with */", f, start);
      i += 2;
      sp = true;
    } else if (/[A-Za-z_$]/.test(c)) {
      let j = i + 1;
      while (j < n && /[\w$]/.test(src[j])) j++;
      push("id", src.slice(i, j));
      i = j;
    } else if (/[0-9]/.test(c) || (c === "." && /[0-9]/.test(src[i + 1] ?? ""))) {
      let j = i + 1;
      const hexa = c === "0" && /[xX]/.test(src[i + 1] ?? "");
      while (j < n && (/[\w.]/.test(src[j]) || (!hexa && /[+-]/.test(src[j]) && /[eE]/.test(src[j - 1])))) j++;
      push("num", src.slice(i, j));
      i = j;
    } else if (c === '"' || c === "'") {
      let j = i + 1;
      let s = "";
      while (src[j] !== c) {
        if (j >= n || src[j] === "\n") throw new Fatal(c === '"' ? 'missing closing " in a string' : "missing closing ' in a character", f, l);
        if (src[j] === "\\") {
          const e = src[j + 1];
          const map: Record<string, string> = { n: "\n", r: "\r", t: "\t", "0": "\0", a: "\x07", b: "\b", e: "\x1b", "\\": "\\", "'": "'", '"': '"', "?": "?" };
          if (e === "x") {
            const m = /^[0-9a-fA-F]{1,2}/.exec(src.slice(j + 2, j + 4));
            s += String.fromCharCode(parseInt(m?.[0] ?? "0", 16));
            j += 2 + (m?.[0].length ?? 0);
          } else if (e >= "0" && e <= "7" && /[0-7]/.test(src[j + 2] ?? "")) {
            const m = /^[0-7]{1,3}/.exec(src.slice(j + 1, j + 4))!;
            s += String.fromCharCode(parseInt(m[0], 8));
            j += 1 + m[0].length;
          } else {
            s += map[e] ?? e;
            j += 2;
          }
        } else s += src[j++];
      }
      push(c === '"' ? "str" : "chr", s);
      i = j + 1;
    } else {
      const p = PUNCT.find((q) => src.startsWith(q, i)) ?? c;
      if (p.length === 1 && !"+-*/%=<>!&|^~?:;,.(){}[]#".includes(p)) throw new Fatal(`stray '${p}' in program`, f, l);
      push("p", p);
      i += p.length;
    }
  }
  return out;
}

/* ------------------------------------------------------------------ preprocessor */

interface Macro {
  ps?: string[];
  va?: boolean;
  body: Tok[];
}

export interface Source {
  name: string;
  text: string;
  /** part of the SDK: hidden from errors and stepping */
  sys?: boolean;
}

class Pre {
  macros = new Map<string, Macro>();
  files: Source[] = [];
  included = new Set<string>();
  constructor(
    private find: (name: string) => Source | null,
    defs: Record<string, string>,
  ) {
    for (const [k, v] of Object.entries(defs)) this.macros.set(k, { body: lex(v, -1) });
  }

  run(src: Source): Tok[] {
    const f = this.files.push(src) - 1;
    return this.process(lex(src.text, f), f);
  }

  private process(toks: Tok[], f: number): Tok[] {
    const out: Tok[] = [];
    let chunk: Tok[] = [];
    const flush = () => {
      if (chunk.length) out.push(...this.expand(chunk, new Set()));
      chunk = [];
    };
    // state of nested #if: 1 active, 0 not yet, -1 already taken
    const st: number[] = [];
    const live = () => st.every((x) => x === 1);
    let i = 0;
    while (i < toks.length) {
      const t = toks[i];
      if (!(t.bol && t.v === "#" && t.t === "p")) {
        if (live()) chunk.push(t);
        i++;
        continue;
      }
      let j = i + 1;
      while (j < toks.length && !toks[j].bol) j++;
      const line = toks.slice(i + 1, j);
      i = j;
      const d = line[0]?.v;
      const rest = line.slice(1);
      if (d === "ifdef" || d === "ifndef") st.push(!live() ? -1 : this.macros.has(rest[0]?.v) === (d === "ifdef") ? 1 : 0);
      else if (d === "if") st.push(!live() ? -1 : this.test(rest) ? 1 : 0);
      else if (d === "elif") {
        const s = st.pop();
        if (s === undefined) throw new Fatal("#elif without #if", f, t.l);
        st.push(s === 0 && live() && this.test(rest) ? 1 : s === 0 ? 0 : -1);
      } else if (d === "else") {
        const s = st.pop();
        if (s === undefined) throw new Fatal("#else without #if", f, t.l);
        st.push(s === 0 ? 1 : -1);
      } else if (d === "endif") {
        if (st.pop() === undefined) throw new Fatal("#endif without #if", f, t.l);
      } else if (!live()) continue;
      else if (d === "define") {
        flush();
        const name = rest[0];
        if (!name) continue;
        const m: Macro = { body: [] };
        let k = 1;
        if (rest[1]?.v === "(" && !rest[1].sp) {
          m.ps = [];
          k = 2;
          while (rest[k] && rest[k].v !== ")") {
            if (rest[k].v === "...") m.va = true;
            else if (rest[k].v !== ",") m.ps.push(rest[k].v);
            k++;
          }
          k++;
        }
        m.body = rest.slice(k);
        this.macros.set(name.v, m);
      } else if (d === "undef") {
        flush();
        this.macros.delete(rest[0]?.v);
      } else if (d === "include") {
        flush();
        const name = rest[0]?.t === "str" ? rest[0].v : rest.slice(1, -1).map((x) => x.v).join("");
        if (this.included.has(name)) continue;
        const s = this.find(name);
        if (!s) throw new Fatal(`${name}: No such file or directory`, f, t.l);
        this.included.add(name);
        if (this.files.length > 60) throw new Fatal("too many nested includes", f, t.l);
        out.push(...this.run(s));
      } else if (d === "error") throw new Fatal(`#error ${rest.map((x) => x.v).join(" ")}`, f, t.l);
      else if (d === "pragma" || d === "warning" || d === undefined) continue;
      else throw new Fatal(`unknown directive #${d}`, f, t.l);
    }
    if (st.length) throw new Fatal("#if without #endif", f, toks[toks.length - 1]?.l ?? 1);
    flush();
    return out;
  }

  expand(toks: Tok[], hide: Set<string>): Tok[] {
    const out: Tok[] = [];
    for (let i = 0; i < toks.length; i++) {
      const t = toks[i];
      const m = t.t === "id" && !hide.has(t.v) ? this.macros.get(t.v) : undefined;
      if (!m) {
        if (t.t === "id" && t.v === "__LINE__") out.push({ ...t, t: "num", v: `${t.l}` });
        else out.push(t);
        continue;
      }
      const inner = new Set(hide).add(t.v);
      if (!m.ps) {
        out.push(...this.expand(this.paste(m.body.map((b) => ({ ...b, f: t.f, l: t.l }))), inner));
        continue;
      }
      if (toks[i + 1]?.v !== "(") {
        out.push(t);
        continue;
      }
      const args: Tok[][] = [[]];
      let depth = 1;
      let j = i + 2;
      for (; j < toks.length; j++) {
        const a = toks[j];
        if (a.t === "p") {
          if (a.v === "(" || a.v === "[" || a.v === "{") depth++;
          else if (a.v === ")" || a.v === "]" || a.v === "}") {
            if (--depth === 0) break;
          } else if (a.v === "," && depth === 1 && !(m.va && args.length > m.ps.length)) {
            args.push([]);
            continue;
          }
        }
        args[args.length - 1].push(a);
      }
      if (depth) throw new Fatal(`missing ) after ${t.v}(`, t.f, t.l);
      const need = m.ps.length;
      if (args.length < need && !(need === 1 && args.length === 1)) throw new Fatal(`macro ${t.v} needs ${need} arguments, but got ${args.length}`, t.f, t.l);
      const body: Tok[] = [];
      for (let k = 0; k < m.body.length; k++) {
        const b = m.body[k];
        const at = b.t === "id" ? (b.v === "__VA_ARGS__" ? need : m.ps.indexOf(b.v)) : -1;
        if (b.v === "#" && b.t === "p" && m.body[k + 1]?.t === "id" && m.ps.includes(m.body[k + 1].v)) {
          const a = args[m.ps.indexOf(m.body[++k].v)];
          body.push({ t: "str", v: a.map((x, q) => (q && x.sp ? " " : "") + (x.t === "str" ? JSON.stringify(x.v) : x.v)).join(""), f: t.f, l: t.l });
        } else if (at >= 0) {
          const a = args[at] ?? [];
          const glue = m.body[k + 1]?.v === "##" || m.body[k - 1]?.v === "##";
          // ", ##__VA_ARGS__" drops the comma when there are no arguments
          if (b.v === "__VA_ARGS__" && m.body[k - 1]?.v === "##") {
            body.pop();
            if (!a.length && body[body.length - 1]?.v === ",") body.pop();
            body.push(...this.expand(a, hide));
          } else body.push(...(glue ? a : this.expand(a, hide)));
        } else body.push({ ...b, f: t.f, l: t.l });
      }
      out.push(...this.expand(this.paste(body), inner));
      i = j;
    }
    return out;
  }

  private paste(b: Tok[]): Tok[] {
    if (!b.some((x) => x.v === "##")) return b;
    const out: Tok[] = [];
    for (let i = 0; i < b.length; i++) {
      if (b[i].v === "##" && out.length && b[i + 1]) {
        const a = out.pop()!;
        out.push({ ...a, v: a.v + b[++i].v });
      } else out.push(b[i]);
    }
    return out;
  }

  private test(toks: Tok[]): boolean {
    const r: Tok[] = [];
    for (let i = 0; i < toks.length; i++) {
      if (toks[i].v === "defined") {
        const p = toks[i + 1]?.v === "(";
        const id = toks[i + (p ? 2 : 1)];
        r.push({ ...toks[i], t: "num", v: this.macros.has(id?.v) ? "1" : "0" });
        i += p ? 3 : 1;
      } else r.push(toks[i]);
    }
    return this.num(this.expand(r, new Set())) !== 0;
  }

  /** Evaluates a constant integer expression from tokens; unknown names count as 0. */
  num(toks: Tok[]): number {
    let i = 0;
    const PREC: Record<string, number> = { "*": 10, "/": 10, "%": 10, "+": 9, "-": 9, "<<": 8, ">>": 8, "<": 7, ">": 7, "<=": 7, ">=": 7, "==": 6, "!=": 6, "&": 5, "^": 4, "|": 3, "&&": 2, "||": 1 };
    const prim = (): number => {
      const t = toks[i++];
      if (!t) return 0;
      if (t.v === "(") {
        // skip simple casts such as ( TickType_t )
        if (toks[i]?.t === "id" && /^(unsigned|signed|int|long|short|char|\w+_t|size_t)$/.test(toks[i].v)) {
          while (toks[i] && toks[i].v !== ")") i++;
          i++;
          return prim();
        }
        const v = ex(0);
        i++;
        return v;
      }
      if (t.v === "!") return prim() ? 0 : 1;
      if (t.v === "-") return -prim();
      if (t.v === "+") return prim();
      if (t.v === "~") return ~prim();
      if (t.t === "num") return Number(t.v.replace(/[uUlLfF]+$/, (m) => (/^0x/i.test(t.v) ? m.replace(/[uUlL]/g, "") : ""))) || 0;
      if (t.t === "chr") return t.v.charCodeAt(0);
      return 0;
    };
    const ex = (min: number): number => {
      let a = prim();
      for (;;) {
        const o = toks[i]?.v;
        const p = PREC[o ?? ""];
        if (!p || p < min || toks[i].t !== "p") {
          if (o === "?" && min === 0) {
            i++;
            const x = ex(0);
            i++;
            const y = ex(0);
            a = a ? x : y;
            continue;
          }
          return a;
        }
        i++;
        const b = ex(p + 1);
        const T: Record<string, () => number> = {
          "*": () => a * b, "/": () => (b ? Math.trunc(a / b) : 0), "%": () => (b ? a % b : 0), "+": () => a + b, "-": () => a - b, "<<": () => a << b, ">>": () => a >> b,
          "<": () => +(a < b), ">": () => +(a > b), "<=": () => +(a <= b), ">=": () => +(a >= b), "==": () => +(a === b), "!=": () => +(a !== b), "&": () => a & b, "^": () => a ^ b, "|": () => a | b, "&&": () => +(!!a && !!b), "||": () => +(!!a || !!b),
        };
        a = T[o!]();
      }
    };
    return ex(0);
  }

  value(name: string): number | undefined {
    const m = this.macros.get(name);
    return m && !m.ps ? this.num(this.expand(m.body, new Set([name]))) : undefined;
  }
}

/* ------------------------------------------------------------------ syntax tree */

type Ex = { l: number; f: number } & (
  | { x: "num"; v: number; t: CT }
  | { x: "str"; v: string }
  | { x: "id"; n: string }
  | { x: "un"; o: string; e: Ex }
  | { x: "post"; o: string; e: Ex }
  | { x: "bin"; o: string; a: Ex; b: Ex }
  | { x: "asg"; o: string; a: Ex; b: Ex }
  | { x: "cond"; c: Ex; a: Ex; b: Ex }
  | { x: "call"; fn: Ex; as: Ex[] }
  | { x: "idx"; a: Ex; b: Ex }
  | { x: "mem"; e: Ex; n: string; arrow: boolean }
  | { x: "cast"; t: CT; e: Ex }
  | { x: "size"; t?: CT; e?: Ex }
  | { x: "comma"; a: Ex; b: Ex }
  | { x: "init"; items: { des?: (string | number)[]; e: Ex }[] }
  | { x: "clit"; t: CT; e: Ex }
);

interface Decl {
  n: string;
  t: CT;
  init?: Ex;
  l: number;
  f: number;
  stat?: boolean;
  ext?: boolean;
  con?: boolean;
  vol?: boolean;
}

type St = { l: number; f: number } & (
  | { s: "blk"; b: St[] }
  | { s: "decl"; d: Decl[] }
  | { s: "ex"; e: Ex }
  | { s: "if"; c: Ex; a: St; b?: St }
  | { s: "while"; c: Ex; b: St }
  | { s: "do"; c: Ex; b: St }
  | { s: "for"; i?: St; c?: Ex; n?: Ex; b: St }
  | { s: "switch"; c: Ex; b: St }
  | { s: "case"; v?: Ex }
  | { s: "break" | "continue" | "nop" }
  | { s: "ret"; e?: Ex }
);

interface Func {
  n: string;
  t: Extract<CT, { k: "fn" }>;
  pn: string[];
  b: St;
  l: number;
  f: number;
  /** __RAM_FUNC, and the line of the closing brace */
  ram?: boolean;
  end?: number;
}

export interface StaticThread {
  name: string;
  stack: number;
  entry: string;
  args: number[];
  prio: number;
  delay: number;
  line: number;
}

/* ------------------------------------------------------------------ parser */

export interface DtLookup {
  /** Resolves DT_ALIAS / DT_NODELABEL / DT_PATH macros to C initialiser text, or an error message. */
  spec(kind: "gpio" | "adc" | "pwm", node: string, idx: number): { init: string } | { err: string };
}

const TYPEWORDS = new Set(["void", "char", "short", "int", "long", "float", "double", "signed", "unsigned", "struct", "union", "enum", "const", "volatile", "static", "extern", "typedef", "inline", "register", "_Bool", "__IO", "__I", "__O", "restrict"]);
const PRECS: Record<string, number> = { "*": 10, "/": 10, "%": 10, "+": 9, "-": 9, "<<": 8, ">>": 8, "<": 7, ">": 7, "<=": 7, ">=": 7, "==": 6, "!=": 6, "&": 5, "^": 4, "|": 3, "&&": 2, "||": 1 };

class Parser {
  i = 0;
  typedefs = new Map<string, CT>();
  tags = new Map<string, CT>();
  enums = new Map<string, number>();
  funcs = new Map<string, Func>();
  protos = new Map<string, { t: CT; f: number; l: number }>();
  globals: Decl[] = [];
  threads: { args: Ex[]; name: string; l: number; f: number }[] = [];
  private anon = 0;
  private toRam = false;
  /** ordinary variables that hide a typedef name inside a function */
  private shadow: Set<string>[] = [];

  constructor(
    private ts: Tok[],
    private dt: DtLookup | null,
    private reparse: (text: string, at: Tok) => Tok[],
  ) {
    // a few end markers let the parser look ahead without checking every step
    const e = this.eof;
    this.ts = [...ts, ...Array.from({ length: 6 }, () => ({ ...e }))];
  }

  get t(): Tok {
    return this.ts[this.i] ?? this.eof;
  }
  private get eof(): Tok {
    const l = this.ts[this.ts.length - 1];
    return { t: "eof", v: "end of file", f: l?.f ?? 0, l: l?.l ?? 1 };
  }
  err(msg: string, t: { f: number; l: number } = this.t): never {
    throw new Fatal(msg, t.f, t.l);
  }
  is(v: string) {
    return this.t.v === v && this.t.t !== "str" && this.t.t !== "chr";
  }
  eat(v: string) {
    if (!this.is(v)) return false;
    this.i++;
    return true;
  }
  need(v: string) {
    if (this.is(v)) return this.ts[this.i++];
    // point at the end of the previous token, where the ; is usually missing
    const p = this.ts[this.i - 1] ?? this.t;
    return this.err(`expected '${v}' ${this.t.t === "eof" ? "before the end of the file" : `before '${this.t.v}'`}`, v === ";" || v === ")" ? p : this.t);
  }
  private isType(k = 0): boolean {
    const t = this.ts[this.i + k];
    if (!t || t.t !== "id") return false;
    return TYPEWORDS.has(t.v) || (this.typedefs.has(t.v) && !this.shadow.some((s) => s.has(t.v)));
  }

  private attrs() {
    while (this.is("__attribute__") || this.is("__weak") || this.is("__packed") || this.is("ARG_UNUSED_ATTR")) {
      const w = this.ts[this.i++].v;
      if (w === "__attribute__") {
        let d = 0;
        do {
          if (this.is("(")) d++;
          if (this.is(")")) d--;
          if (this.t.t === "str" && /ram/i.test(this.t.v)) this.toRam = true;
          this.i++;
        } while (d > 0 && this.t.t !== "eof");
      }
    }
  }

  specs(): { t: CT; stat: boolean; ext: boolean; tdef: boolean; con: boolean; vol: boolean } {
    const r = { t: INT as CT, stat: false, ext: false, tdef: false, con: false, vol: false };
    let base: CT | null = null;
    let uns = false;
    let sig = false;
    let long = 0;
    let short = false;
    let any = false;
    const at = this.t;
    for (;;) {
      this.attrs();
      const v = this.t.v;
      if (this.t.t !== "id") break;
      if (v === "const") r.con = true;
      else if (v === "volatile" || v === "__IO" || v === "__O" || v === "__I") r.vol = true;
      else if (v === "static") r.stat = true;
      else if (v === "extern") r.ext = true;
      else if (v === "typedef") r.tdef = true;
      else if (v === "inline" || v === "register" || v === "restrict") {
        /* no effect here */
      } else if (v === "unsigned") (uns = true), (any = true);
      else if (v === "signed") (sig = true), (any = true);
      else if (v === "long") long++, (any = true);
      else if (v === "short") (short = true), (any = true);
      else if (v === "int") any = true;
      else if (v === "char") (base = CHAR), (any = true);
      else if (v === "void") (base = VOID), (any = true);
      else if (v === "float") (base = FLT), (any = true);
      else if (v === "double") (base = DBL), (any = true);
      else if (v === "_Bool") (base = BOOL), (any = true);
      else if (v === "struct" || v === "union") {
        this.i++;
        base = this.struct(v === "union");
        any = true;
        continue;
      } else if (v === "enum") {
        this.i++;
        this.enumdef();
        base = INT;
        any = true;
        continue;
      } else if (!any && this.typedefs.has(v) && !this.shadow.some((s) => s.has(v))) (base = this.typedefs.get(v)!), (any = true);
      else break;
      this.i++;
    }
    if (!any) {
      if (this.t.t === "id") this.err(`unknown type name '${this.t.v}'`, this.t);
      this.err(`expected a type before '${this.t.v}'`, at);
    }
    if (base === CHAR) r.t = uns ? { k: "int", s: 1, u: true } : CHAR;
    else if (base) r.t = base;
    else r.t = short ? { k: "int", s: 2, u: uns } : long > 1 ? (uns ? U64 : I64) : uns ? UINT : INT;
    void sig;
    return r;
  }

  private struct(union: boolean): CT {
    this.attrs();
    const tag = this.t.t === "id" ? this.ts[this.i++].v : `anonymous${++this.anon}`;
    let s = this.tags.get(tag) as Extract<CT, { k: "struct" }> | undefined;
    if (!s) {
      s = { k: "struct", tag, union, f: [], s: 0, a: 1, done: false };
      this.tags.set(tag, s);
    }
    if (!this.is("{")) return s;
    if (s.done) this.err(`redefinition of 'struct ${tag}'`);
    this.i++;
    while (!this.eat("}")) {
      if (this.t.t === "eof") this.err(`struct ${tag} is not closed with }`);
      const sp = this.specs();
      if (this.eat(";")) {
        // anonymous struct or union: its members belong to the parent
        if (sp.t.k === "struct") {
          const o = s.union ? 0 : up(s.s, sp.t.a);
          for (const m of sp.t.f) s.f.push({ n: m.n, t: m.t, o: o + m.o });
          s.s = Math.max(s.s, o + sp.t.s);
          s.a = Math.max(s.a, sp.t.a);
        }
        continue;
      }
      do {
        const d = this.declarator(sp.t);
        if (this.eat(":")) this.ternary();
        this.complete(d.t, d.n);
        const a = alignOf(d.t);
        const o = s.union ? 0 : up(s.s, a);
        s.f.push({ n: d.n, t: d.t, o });
        s.s = Math.max(s.s, o + sizeOf(d.t));
        s.a = Math.max(s.a, a);
      } while (this.eat(","));
      this.need(";");
    }
    this.attrs();
    s.s = up(s.s, s.a);
    s.done = true;
    return s;
  }

  private complete(t: CT, n: string) {
    const b = t.k === "arr" ? t.of : t;
    if (b.k === "struct" && !b.done) this.err(`'${n}' has an incomplete type 'struct ${b.tag}'`);
    if (b.k === "void") this.err(`variable '${n}' declared void`);
  }

  private enumdef() {
    if (this.t.t === "id") this.i++;
    if (!this.eat("{")) return;
    let v = 0;
    while (!this.eat("}")) {
      const n = this.ts[this.i++];
      if (n.t !== "id") this.err("expected a name in enum", n);
      if (this.eat("=")) v = this.konst(this.ternary());
      this.enums.set(n.v, v++);
      if (!this.is("}")) this.need(",");
    }
  }

  declarator(base: CT, abstract = false): { n: string; t: CT; pn?: string[]; l: number; f: number; ptrs: number } {
    let t = base;
    let ptrs = 0;
    while (this.eat("*")) {
      t = ptr(t);
      ptrs++;
      while (this.is("const") || this.is("volatile") || this.is("restrict")) this.i++;
    }
    this.attrs();
    if (this.is("(") && (this.ts[this.i + 1]?.v === "*" || (this.ts[this.i + 1]?.v === "(" && !abstract))) {
      // (*name)(params) or (*name[n])(params)
      this.i++;
      const hole: CT = { k: "void" };
      const inner = this.declarator(hole, abstract);
      this.need(")");
      const outer = this.suffix(t);
      const swap = (x: CT): CT => (x === hole ? outer.t : x.k === "ptr" ? ptr(swap(x.to)) : x.k === "arr" ? { ...x, of: swap(x.of) } : x.k === "fn" ? { ...x, ret: swap(x.ret) } : x);
      return { ...inner, t: swap(inner.t), ptrs: 1 };
    }
    const at = this.t;
    let n = "";
    if (this.t.t === "id" && !this.isType()) n = this.ts[this.i++].v;
    else if (this.t.t === "id" && !abstract && !TYPEWORDS.has(this.t.v)) n = this.ts[this.i++].v;
    else if (!abstract) this.err(`expected a name before '${this.t.v}'`);
    this.attrs();
    const s = this.suffix(t);
    return { n, t: s.t, pn: s.pn, l: at.l, f: at.f, ptrs };
  }

  private suffix(t: CT): { t: CT; pn?: string[] } {
    if (this.eat("(")) {
      const ps: CT[] = [];
      const pn: string[] = [];
      let va = false;
      if (this.is("void") && this.ts[this.i + 1]?.v === ")") this.i++;
      while (!this.eat(")")) {
        if (this.eat("...")) va = true;
        else {
          const sp = this.specs();
          const d = this.declarator(sp.t, true);
          ps.push(d.t.k === "arr" ? ptr(d.t.of) : d.t.k === "fn" ? ptr(d.t) : d.t);
          pn.push(d.n);
        }
        if (!this.is(")")) this.need(",");
      }
      this.attrs();
      return { t: { k: "fn", ret: t, ps, va }, pn };
    }
    if (this.eat("[")) {
      let n = -1;
      if (!this.is("]")) n = this.konst(this.ternary());
      this.need("]");
      this.attrs();
      const inner = this.suffix(t);
      return { t: { k: "arr", of: inner.t, n } };
    }
    return { t };
  }

  konst(e: Ex): number {
    const v = this.fold(e);
    if (v === null) this.err("this value has to be a constant", e);
    return v;
  }
  /** Constant folding for sizes, enums and case labels. */
  fold(e: Ex): number | null {
    switch (e.x) {
      case "num":
        return e.v;
      case "id":
        return this.enums.get(e.n) ?? null;
      case "size":
        return e.t ? sizeOf(e.t) : null;
      case "cast": {
        const v = this.fold(e.e);
        if (v === null) return null;
        if (e.t.k === "int") return e.t.s === 1 ? (e.t.u ? v & 255 : (v << 24) >> 24) : e.t.s === 2 ? (e.t.u ? v & 65535 : (v << 16) >> 16) : e.t.s === 4 ? (e.t.u ? v >>> 0 : v | 0) : Math.trunc(v);
        return v;
      }
      case "un": {
        const v = this.fold(e.e);
        if (v === null) return null;
        return e.o === "-" ? -v : e.o === "~" ? ~v : e.o === "!" ? +!v : e.o === "+" ? v : null;
      }
      case "cond": {
        const c = this.fold(e.c);
        return c === null ? null : this.fold(c ? e.a : e.b);
      }
      case "bin": {
        const a = this.fold(e.a);
        const b = this.fold(e.b);
        if (a === null || b === null) return null;
        const whole = Number.isInteger(a) && Number.isInteger(b);
        switch (e.o) {
          case "+":
            return a + b;
          case "-":
            return a - b;
          case "*":
            return a * b;
          case "/":
            return b === 0 ? null : whole ? Math.trunc(a / b) : a / b;
          case "%":
            return b === 0 ? null : a % b;
          case "<<":
            return a * 2 ** b;
          case ">>":
            return Math.floor(a / 2 ** b);
          case "&":
            return a >= 0 && b >= 0 ? (a & b) >>> 0 : a & b;
          case "|":
            return a >= 0 && b >= 0 ? (a | b) >>> 0 : a | b;
          case "^":
            return a >= 0 && b >= 0 ? (a ^ b) >>> 0 : a ^ b;
          case "<":
            return +(a < b);
          case ">":
            return +(a > b);
          case "<=":
            return +(a <= b);
          case ">=":
            return +(a >= b);
          case "==":
            return +(a === b);
          case "!=":
            return +(a !== b);
          case "&&":
            return +(!!a && !!b);
          case "||":
            return +(!!a || !!b);
        }
        return null;
      }
      default:
        return null;
    }
  }

  /* ---- expressions */

  expr(): Ex {
    let a = this.assign();
    while (this.is(",")) {
      const t = this.ts[this.i++];
      a = { x: "comma", a, b: this.assign(), l: t.l, f: t.f };
    }
    return a;
  }
  assign(): Ex {
    const a = this.ternary();
    const t = this.t;
    if (t.t === "p" && /^([+\-*/%&|^]|<<|>>)?=$/.test(t.v)) {
      this.i++;
      return { x: "asg", o: t.v.slice(0, -1), a, b: this.assign(), l: t.l, f: t.f };
    }
    return a;
  }
  ternary(): Ex {
    const c = this.binary(0);
    if (!this.is("?")) return c;
    const t = this.ts[this.i++];
    const a = this.expr();
    this.need(":");
    return { x: "cond", c, a, b: this.ternary(), l: t.l, f: t.f };
  }
  private binary(min: number): Ex {
    let a = this.unary();
    for (;;) {
      const t = this.t;
      const p = t.t === "p" ? PRECS[t.v] : 0;
      if (!p || p < min) return a;
      this.i++;
      a = { x: "bin", o: t.v, a, b: this.binary(p + 1), l: t.l, f: t.f };
    }
  }
  private unary(): Ex {
    const t = this.t;
    const at = { l: t.l, f: t.f };
    if (t.t === "p") {
      if ("+-!~*&".includes(t.v) && t.v.length === 1) {
        this.i++;
        return { x: "un", o: t.v, e: this.unary(), ...at };
      }
      if (t.v === "++" || t.v === "--") {
        this.i++;
        return { x: "un", o: t.v, e: this.unary(), ...at };
      }
      if (t.v === "(" && this.isType(1)) {
        this.i++;
        const ty = this.typeNameTok();
        this.need(")");
        if (this.is("{")) return this.postfix({ x: "clit", t: ty, e: this.init(), ...at });
        return { x: "cast", t: ty, e: this.unary(), ...at };
      }
    }
    if (t.t === "id" && t.v === "sizeof") {
      this.i++;
      if (this.is("(") && this.isType(1)) {
        this.i++;
        const ty = this.typeNameTok();
        this.need(")");
        return { x: "size", t: ty, ...at };
      }
      return { x: "size", e: this.unary(), ...at };
    }
    return this.postfix(this.primary());
  }
  typeNameTok(): CT {
    const sp = this.specs();
    return this.declarator(sp.t, true).t;
  }
  private postfix(e: Ex): Ex {
    for (;;) {
      const t = this.t;
      const at = { l: t.l, f: t.f };
      if (this.eat("(")) {
        const as: Ex[] = [];
        while (!this.eat(")")) {
          as.push(this.assign());
          if (!this.is(")")) this.need(",");
        }
        e = { x: "call", fn: e, as, l: e.l, f: e.f };
      } else if (this.eat("[")) {
        const b = this.expr();
        this.need("]");
        e = { x: "idx", a: e, b, ...at };
      } else if (this.is(".") || this.is("->")) {
        this.i++;
        const n = this.ts[this.i++];
        if (n?.t !== "id") this.err("expected a member name", n);
        e = { x: "mem", e, n: n.v, arrow: t.v === "->", ...at };
      } else if (this.is("++") || this.is("--")) {
        this.i++;
        e = { x: "post", o: t.v, e, ...at };
      } else return e;
    }
  }
  private primary(): Ex {
    const t = this.ts[this.i++] ?? this.eof;
    const at = { l: t.l, f: t.f };
    if (t.t === "num") {
      const s = t.v;
      const isHex = /^0[xX]/.test(s);
      if (!isHex && /[.eE]/.test(s) && !/^0[bB]/.test(s)) {
        const f = /[fF]$/.test(s);
        return { x: "num", v: f ? Math.fround(parseFloat(s)) : parseFloat(s), t: f ? FLT : DBL, ...at };
      }
      const suf = /[uUlL]*$/.exec(s)![0].toLowerCase();
      const body = s.slice(0, s.length - suf.length);
      const v = /^0[bB]/.test(body) ? parseInt(body.slice(2), 2) : /^0[0-7]+$/.test(body) ? parseInt(body, 8) : Number(body);
      if (!Number.isFinite(v)) this.err(`'${s}' is not a valid number`, t);
      const u = suf.includes("u") || (v > 0x7fffffff && v <= 0xffffffff && (isHex || /^0[bB0-7]/.test(body)));
      return { x: "num", v, t: suf.includes("ll") || v > 0xffffffff || (v > 0x7fffffff && !u) ? (u ? U64 : I64) : u ? UINT : INT, ...at };
    }
    if (t.t === "chr") return { x: "num", v: (t.v.charCodeAt(0) << 24) >> 24, t: INT, ...at };
    if (t.t === "str") {
      let v = t.v;
      while (this.t.t === "str") v += this.ts[this.i++].v;
      return { x: "str", v, ...at };
    }
    if (t.t === "id") {
      const m = /^(GPIO|ADC|PWM)_DT_SPEC_GET(_BY_IDX|_OR|_BY_NAME)?$/.exec(t.v);
      if (m && this.is("(")) return this.dtSpec(m[1].toLowerCase() as "gpio", m[2] ?? "", t);
      if (TYPEWORDS.has(t.v)) this.err(`expected an expression before '${t.v}'`, t);
      return { x: "id", n: t.v, ...at };
    }
    if (t.v === "(") {
      const e = this.expr();
      this.need(")");
      return e;
    }
    if (t.v === "{") {
      this.i--;
      return this.init();
    }
    return this.err(t.t === "eof" ? "the file ends in the middle of a statement. Is a } missing?" : `expected an expression before '${t.v}'`, t);
  }

  /** GPIO_DT_SPEC_GET(DT_ALIAS(led0), gpios) becomes a struct initialiser taken from the devicetree. */
  private dtSpec(kind: "gpio" | "adc" | "pwm", variant: string, t: Tok): Ex {
    this.need("(");
    let node = "";
    let depth = 0;
    while (this.t.t !== "eof" && !(depth === 0 && (this.is(",") || this.is(")")))) {
      if (this.is("(")) depth++;
      if (this.is(")")) depth--;
      node += this.ts[this.i++].v;
    }
    let idx = 0;
    while (this.eat(",")) {
      const e = this.ternary();
      if (variant === "_BY_IDX" && e.x === "num") idx = e.v;
    }
    this.need(")");
    if (!this.dt) this.err(`${t.v} only works in a Zephyr project`, t);
    const r = this.dt.spec(kind, node, idx);
    if ("err" in r) this.err(r.err, t);
    const save = [this.ts, this.i] as const;
    this.ts = this.reparse(r.init, t);
    this.i = 0;
    const e = this.init();
    [this.ts, this.i] = save;
    return e;
  }

  init(): Ex {
    const t = this.t;
    if (!this.is("{")) return this.assign();
    this.i++;
    const items: { des?: (string | number)[]; e: Ex }[] = [];
    while (!this.eat("}")) {
      const des: (string | number)[] = [];
      while (this.is(".") || this.is("[")) {
        if (this.eat(".")) des.push(this.ts[this.i++].v);
        else {
          this.i++;
          des.push(this.konst(this.ternary()));
          this.need("]");
        }
      }
      if (des.length) this.need("=");
      items.push({ des: des.length ? des : undefined, e: this.init() });
      if (!this.is("}")) this.need(",");
    }
    return { x: "init", items, l: t.l, f: t.f };
  }

  /* ---- statements */

  block(): St {
    const t = this.need("{");
    this.shadow.push(new Set());
    const b: St[] = [];
    while (!this.eat("}")) {
      if (this.t.t === "eof") this.err("a { is never closed with }", t);
      b.push(this.stmt());
    }
    this.shadow.pop();
    return { s: "blk", b, l: t.l, f: t.f };
  }

  private localDecl(): St {
    const t = this.t;
    const sp = this.specs();
    const d: Decl[] = [];
    if (sp.tdef) {
      do {
        const x = this.declarator(sp.t);
        this.typedefs.set(x.n, x.t);
      } while (this.eat(","));
      this.need(";");
      return { s: "nop", l: t.l, f: t.f };
    }
    if (this.eat(";")) return { s: "nop", l: t.l, f: t.f };
    do {
      const x = this.declarator(sp.t);
      this.complete(x.t, x.n);
      if (this.typedefs.has(x.n)) this.shadow[this.shadow.length - 1]?.add(x.n);
      const init = this.eat("=") ? this.init() : undefined;
      d.push({ n: x.n, t: this.sized(x.t, init), init, l: x.l, f: x.f, stat: sp.stat, ext: sp.ext, con: sp.con && !x.ptrs, vol: sp.vol });
    } while (this.eat(","));
    this.need(";");
    return { s: "decl", d, l: t.l, f: t.f };
  }

  /** int a[] = {1,2,3} takes its length from the initialiser. */
  sized(t: CT, init?: Ex): CT {
    if (t.k !== "arr" || t.n >= 0) return t;
    if (!init) return t;
    if (init.x === "str") return { ...t, n: init.v.length + 1 };
    if (init.x === "init") {
      let n = 0;
      let at = 0;
      for (const it of init.items) {
        if (typeof it.des?.[0] === "number") at = it.des[0];
        n = Math.max(n, ++at);
      }
      return { ...t, n };
    }
    return t;
  }

  stmt(): St {
    const t = this.t;
    const at = { l: t.l, f: t.f };
    if (t.t === "p") {
      if (t.v === "{") return this.block();
      if (this.eat(";")) return { s: "nop", ...at };
    }
    if (t.t === "id") {
      switch (t.v) {
        case "if": {
          this.i++;
          this.need("(");
          const c = this.expr();
          this.need(")");
          const a = this.stmt();
          const b = this.eat("else") ? this.stmt() : undefined;
          return { s: "if", c, a, b, ...at };
        }
        case "while": {
          this.i++;
          this.need("(");
          const c = this.expr();
          this.need(")");
          return { s: "while", c, b: this.stmt(), ...at };
        }
        case "do": {
          this.i++;
          const b = this.stmt();
          this.need("while");
          this.need("(");
          const c = this.expr();
          this.need(")");
          this.need(";");
          return { s: "do", c, b, ...at };
        }
        case "for": {
          this.i++;
          this.need("(");
          this.shadow.push(new Set());
          let i: St | undefined;
          if (!this.eat(";")) {
            if (this.isType()) i = this.localDecl();
            else {
              i = { s: "ex", e: this.expr(), ...at };
              this.need(";");
            }
          }
          const c = this.is(";") ? undefined : this.expr();
          this.need(";");
          const n = this.is(")") ? undefined : this.expr();
          this.need(")");
          const b = this.stmt();
          this.shadow.pop();
          return { s: "for", i, c, n, b, ...at };
        }
        case "switch": {
          this.i++;
          this.need("(");
          const c = this.expr();
          this.need(")");
          return { s: "switch", c, b: this.stmt(), ...at };
        }
        case "case": {
          this.i++;
          const v = this.ternary();
          this.need(":");
          return { s: "case", v, ...at };
        }
        case "default":
          this.i++;
          this.need(":");
          return { s: "case", ...at };
        case "break":
        case "continue":
          this.i++;
          this.need(";");
          return { s: t.v, ...at };
        case "return": {
          this.i++;
          const e = this.is(";") ? undefined : this.expr();
          this.need(";");
          return { s: "ret", e, ...at };
        }
        case "goto":
          return this.err("goto is not supported in the simulator");
        case "asm":
        case "__asm":
        case "__asm__":
          return this.err("inline assembly is not supported in the simulator");
      }
      if (this.isType() && this.ts[this.i + 1]?.v !== ":") return this.localDecl();
      if (this.ts[this.i + 1]?.v === ":" && this.ts[this.i + 1].t === "p") {
        this.i += 2;
        return { s: "nop", ...at };
      }
      // "unit8_t x = 1;" is far more likely a misspelt type than an expression
      const nx = this.ts[this.i + 1];
      if (nx?.t === "id" && !nx.bol) this.err(`unknown type name '${t.v}'`, t);
    }
    const e = this.expr();
    this.need(";");
    return { s: "ex", e, ...at };
  }

  /* ---- file scope */

  unit() {
    while (this.t.t !== "eof") {
      if (this.eat(";")) continue;
      const t = this.t;
      if (t.t === "id" && t.v === "K_THREAD_DEFINE") {
        this.i++;
        const c = this.postfix({ x: "id", n: t.v, l: t.l, f: t.f });
        if (c.x !== "call" || c.as.length < 9 || c.as[0].x !== "id") this.err("K_THREAD_DEFINE needs: name, stack size, entry, p1, p2, p3, priority, options, delay", t);
        this.threads.push({ args: c.as, name: c.as[0].n, l: t.l, f: t.f });
        this.globals.push({ n: c.as[0].n, t: UINT, l: t.l, f: t.f });
        this.eat(";");
        continue;
      }
      if (t.t === "id" && t.v !== "__attribute__" && !this.isType() && this.ts[this.i + 1]?.v === "(") {
        // a macro-like call or a function without a return type
        this.err(this.ts[this.i + 1] && /^[A-Z_0-9]+$/.test(t.v) ? `'${t.v}' is not known here. Is an #include missing?` : `'${t.v}(...)' cannot stand outside a function`, t);
      }
      this.toRam = false;
      const sp = this.specs();
      if (this.eat(";")) continue;
      for (;;) {
        const d = this.declarator(sp.t);
        if (sp.tdef) this.typedefs.set(d.n, d.t);
        else if (d.t.k === "fn") {
          if (this.is("{")) {
            if (this.funcs.has(d.n) && !this.weak(d.n)) this.err(`redefinition of '${d.n}'`, d);
            this.shadow = [new Set()];
            const f: Func = { n: d.n, t: d.t, pn: d.pn ?? [], b: { s: "nop", l: 0, f: 0 }, l: d.l, f: d.f, ram: this.toRam };
            this.protos.set(d.n, { t: d.t, f: d.f, l: d.l });
            f.b = this.block();
            f.end = this.ts[this.i - 1].l;
            this.funcs.set(d.n, f);
            break;
          }
          if (!this.protos.has(d.n)) this.protos.set(d.n, { t: d.t, f: d.f, l: d.l });
        } else {
          const init = this.eat("=") ? this.init() : undefined;
          const ty = this.sized(d.t, init);
          if (ty.k === "arr" && ty.n < 0 && !sp.ext) this.err(`array size missing in '${d.n}'`, d);
          if (!sp.ext) this.complete(ty, d.n);
          const old = this.globals.findIndex((g) => g.n === d.n);
          const decl: Decl = { n: d.n, t: ty, init, l: d.l, f: d.f, stat: sp.stat, ext: sp.ext, con: sp.con && !d.ptrs, vol: sp.vol };
          if (old < 0) this.globals.push(decl);
          else if (this.globals[old].ext || (!this.globals[old].init && init)) this.globals[old] = decl;
          else if (init && this.globals[old].init) this.err(`redefinition of '${d.n}'`, d);
        }
        if (!this.eat(",")) {
          this.need(";");
          break;
        }
      }
    }
  }
  weakFiles = new Set<number>();
  private weak(n: string) {
    return this.weakFiles.has(this.funcs.get(n)!.f);
  }
}

/* ------------------------------------------------------------------ code generation */

interface R {
  /** JavaScript for the value; for arrays, structs and functions this is the address */
  j: string;
  t: CT;
  /** address, when the expression is something in memory */
  a?: string;
  /** JavaScript variable, when it is a register-allocated local */
  v?: string;
  con?: boolean;
}

export interface GlobalVar {
  name: string;
  t: CT;
  addr: number;
  con: boolean;
  sys: boolean;
  line: number;
}

export interface Program {
  js: string;
  globals: GlobalVar[];
  strings: { addr: number; text: string }[];
  fnAddr: Map<string, number>;
  defined: Set<string>;
  threads: StaticThread[];
  /** functions placed in SRAM, with their lines */
  ramFns: { name: string; f: number; a: number; b: number }[];
  /** bytes of SRAM taken by variables; stacks and heap follow */
  data: number;
  ram: number;
  flash: number;
  config: (name: string) => number | undefined;
  files: string[];
}

export interface CompileInput {
  sources: Source[];
  find: (name: string) => Source | null;
  defs?: Record<string, string>;
  dt?: DtLookup | null;
  /** functions implemented by the simulator; true when they can block */
  builtins: Record<string, boolean>;
  /** user functions the simulator itself calls */
  roots: string[];
  extraRam?: (cfg: (n: string) => number | undefined) => number;
  extraFlash?: number;
  /** explains why a declared function does not exist */
  hint?: (fn: string) => string | null;
}

const RAM0 = 0x20000000;
const RAM_SIZE = 20480;
const FLASH0 = 0x08000000;
/** constants start here, behind the vector table and the function addresses */
const CONST0 = 0x800;

const scalar = (t: CT) => t.k === "int" || t.k === "flt" || t.k === "ptr";
const arith = (t: CT) => t.k === "int" || t.k === "flt";
const isU = (t: CT) => t.k === "ptr" || t.k === "arr" || t.k === "fn" || (t.k === "int" && t.u);

class Gen {
  diags: Diag[] = [];
  globals = new Map<string, GlobalVar & { decl: Decl }>();
  strings = new Map<string, number>();
  fnAddr = new Map<string, number>();
  ram = 0;
  rom = CONST0;
  init: string[] = [];
  private scopes: Map<string, { v?: string; off?: number; g?: string; t: CT; con?: boolean }>[] = [];
  private uid = 0;
  private frame = 0;
  private temps: string[] = [];
  private cost = 0;
  private fn: Func | null = null;
  private inMem = new Set<string>();
  want: string[] = [];
  private wanted = new Set<string>();
  writes = new Map<string, Set<string>>();
  loopReads = new Map<string, { fn: string; l: number; f: number }>();
  private inLoopCond = false;
  constructor(
    private p: Parser,
    private files: Source[],
    private builtins: Record<string, boolean>,
    private hint: (fn: string) => string | null,
  ) {}

  private missing(n: string) {
    const h = this.hint(n);
    return `undefined reference to '${n}'${h ? `. ${h}` : ""}`;
  }

  diag(sev: Diag["sev"], msg: string, at: { l: number; f: number }) {
    const file = this.files[at.f];
    if (file?.sys && sev === "warning") return;
    if (!this.diags.some((d) => d.line === at.l && d.msg === msg)) this.diags.push({ file: file?.name ?? "main.c", line: at.l, msg, sev });
  }
  bad(msg: string, at: { l: number; f: number }): never {
    throw new Fatal(msg, at.f, at.l);
  }

  use(n: string) {
    if (!this.wanted.has(n)) {
      this.wanted.add(n);
      this.want.push(n);
    }
  }
  address(n: string) {
    let a = this.fnAddr.get(n);
    if (a === undefined) {
      a = FLASH0 + 0x150 + this.fnAddr.size * 4 + 1;
      this.fnAddr.set(n, a);
    }
    return a;
  }
  str(s: string) {
    let a = this.strings.get(s);
    if (a === undefined) {
      a = FLASH0 + this.rom;
      this.rom += up(s.length + 1, 4);
      this.strings.set(s, a);
    }
    return a;
  }

  global(d: Decl) {
    if (d.ext && !d.init) {
      if (!this.globals.has(d.n)) this.globals.set(d.n, { name: d.n, t: d.t, addr: 0, con: !!d.con, sys: !!this.files[d.f]?.sys, line: d.l, decl: d });
      return;
    }
    const flash = !!d.con && (d.t.k === "arr" || d.t.k === "struct" || !!d.init);
    const size = Math.max(1, sizeOf(d.t));
    let addr: number;
    if (flash) {
      this.rom = up(this.rom, Math.max(4, alignOf(d.t)));
      addr = FLASH0 + this.rom;
      this.rom += size;
    } else {
      this.ram = up(this.ram, Math.max(alignOf(d.t), size >= 4 ? 4 : 1));
      addr = RAM0 + this.ram;
      this.ram += size;
    }
    this.globals.set(d.n, { name: d.n, t: d.t, addr, con: flash, sys: !!this.files[d.f]?.sys, line: d.l, decl: d });
  }

  private find(n: string) {
    for (let i = this.scopes.length - 1; i >= 0; i--) {
      const s = this.scopes[i].get(n);
      if (s) return s;
    }
    return null;
  }
  private tmp() {
    const t = `t${++this.uid}`;
    this.temps.push(t);
    return t;
  }

  /* ---- memory access */
  private load(a: string, t: CT): string {
    this.cost += 2;
    if (t.k === "flt") return `S.rf${t.s}(${a})`;
    if (t.k === "int") return `S.r${t.u ? "u" : "i"}${t.s}(${a})`;
    return `S.ru4(${a})`;
  }
  private store(a: string, v: string, t: CT, raw = false): string {
    this.cost += 2;
    const p = raw ? "S.i" : "S.w";
    if (t.k === "flt") return `${p}f${t.s}(${a},${v})`;
    return `${p}${t.k === "int" ? t.s : 4}(${a},${v})`;
  }
  private val(r: R): R {
    if (r.a !== undefined && scalar(r.t)) return { j: this.load(r.a, r.t), t: r.t };
    if (r.t.k === "arr") return { j: r.j, t: ptr(r.t.of) };
    if (r.t.k === "fn") return { j: r.j, t: ptr(r.t) };
    return r;
  }

  conv(j: string, from: CT, to: CT): string {
    if (to.k === "void") return j;
    if (to.k === "flt") return to.s === 4 && !(from.k === "flt" && from.s === 4) ? `Math.fround(${j})` : j;
    if (to.k === "ptr") return isU(from) && !(from.k === "int" && from.s === 8) ? j : /^\d+$/.test(j) ? j : `(${j}>>>0)`;
    if (to.k !== "int") return j;
    if (to.b) return from.k === "int" && from.b ? j : `(${j}?1:0)`;
    if (/^\d+$/.test(j)) {
      const n = Number(j);
      if (n < 2 ** (to.s * 8 - (to.u ? 0 : 1))) return j;
    }
    if (from.k === "int") {
      if (from.s < to.s && (from.u || !to.u)) return j;
      if (from.s === to.s && from.u === to.u) return j;
    }
    switch (to.s) {
      case 1:
        return to.u ? `(${j}&255)` : `(${j}<<24>>24)`;
      case 2:
        return to.u ? `(${j}&65535)` : `(${j}<<16>>16)`;
      case 4:
        return to.u ? `(${j}>>>0)` : `(${j}|0)`;
      default:
        return from.k === "flt" ? `Math.trunc(${j})` : to.u && from.k === "int" && !from.u ? `S.u64(${j})` : j;
    }
  }

  private fits(to: CT, from: CT, e: Ex, what: string) {
    if (to.k === "struct" || from.k === "struct") {
      if (to !== from) this.bad(`incompatible types when ${what}: '${typeName(to)}' from '${typeName(from)}'`, e);
      return;
    }
    if (from.k === "void") this.bad("this function returns nothing, so its value cannot be used", e);
    if (to.k === "ptr" && from.k === "ptr") {
      const v = (t: CT) => t.k === "void" || (t.k === "int" && t.s === 1);
      if (!v(to.to) && !v(from.to) && typeName(to.to) !== typeName(from.to)) this.diag("warning", `${what} makes '${typeName(to)}' from the incompatible pointer '${typeName(from)}'`, e);
    } else if (to.k === "ptr" && from.k === "flt") this.bad(`incompatible types when ${what}: pointer from ${typeName(from)}`, e);
    else if (to.k === "ptr" && from.k === "int" && !(e.x === "num" && e.v === 0) && e.x !== "cast") this.diag("warning", `${what} makes a pointer from an integer without a cast`, e);
    else if (to.k === "int" && from.k === "ptr" && !to.b) this.diag("warning", `${what} makes an integer from a pointer without a cast`, e);
  }

  private common(a: CT, b: CT): CT {
    if (a.k === "flt" || b.k === "flt") return (a.k === "flt" && a.s === 8) || (b.k === "flt" && b.s === 8) ? DBL : FLT;
    if (a.k !== "int" || b.k !== "int") return UINT;
    if (a.s === 8 || b.s === 8) return (a.s === 8 && a.u) || (b.s === 8 && b.u) ? U64 : I64;
    return (a.s === 4 && a.u) || (b.s === 4 && b.u) ? UINT : INT;
  }

  /* ---- expressions */

  /** JavaScript condition (truthy or falsy). */
  cond(e: Ex): string {
    if (e.x === "bin" && /^(==|!=|<=?|>=?)$/.test(e.o)) return this.compare(e);
    if (e.x === "bin" && (e.o === "&&" || e.o === "||")) return `(${this.cond(e.a)}${e.o}${this.cond(e.b)})`;
    if (e.x === "un" && e.o === "!") return `!${this.cond(e.e)}`;
    if (e.x === "asg" && e.o === "" && e.b.x === "num") this.diag("warning", "this '=' assigns a value. Did you mean '=='?", e);
    const r = this.val(this.ex(e));
    if (r.t.k === "void" || r.t.k === "struct") this.bad(`a ${r.t.k === "void" ? "void value" : "struct"} cannot be used as a condition`, e);
    return `(${r.j})`;
  }

  private compare(e: Extract<Ex, { x: "bin" }>): string {
    const a = this.val(this.ex(e.a));
    const b = this.val(this.ex(e.b));
    this.cost++;
    if (a.t.k === "struct" || b.t.k === "struct" || a.t.k === "void" || b.t.k === "void") this.bad(`invalid operands to '${e.o}'`, e);
    const t = arith(a.t) && arith(b.t) ? this.common(a.t, b.t) : UINT;
    const o = e.o === "==" ? "===" : e.o === "!=" ? "!==" : e.o;
    return `(${this.conv(a.j, a.t, t)}${o}${this.conv(b.j, b.t, t)})`;
  }

  private arithop(o: string, a: R, b: R, e: Ex): R {
    this.cost++;
    if ((o === "+" || o === "-") && (a.t.k === "ptr" || b.t.k === "ptr")) {
      if (a.t.k === "ptr" && b.t.k === "ptr") {
        if (o === "+") this.bad("two pointers cannot be added", e);
        return { j: `((${a.j}-${b.j})/${sizeOf(a.t.to) || 1}|0)`, t: INT };
      }
      const [p, n] = a.t.k === "ptr" ? [a, b] : [b, a];
      if (n.t.k !== "int" || p.t.k !== "ptr" || (o === "-" && p === b)) this.bad(`invalid operands to '${o}'`, e);
      const s = sizeOf(p.t.to) || 1;
      return { j: `(${p.j}${o}${s === 1 ? n.j : `${n.j}*${s}`}>>>0)`, t: p.t };
    }
    if (!arith(a.t) || !arith(b.t)) this.bad(`invalid operands to '${o}' ('${typeName(a.t)}' and '${typeName(b.t)}')`, e);
    if (o === "<<" || o === ">>") {
      const t = this.common(a.t, INT);
      if (t.k === "flt" || b.t.k === "flt") this.bad(`invalid operands to '${o}'`, e);
      if (t.k === "int" && t.s === 8) return { j: `S.sh64(${this.conv(a.j, a.t, t)},${b.j},${o === "<<"},${t.u})`, t };
      const l = this.conv(a.j, a.t, t);
      return { j: o === "<<" ? (isU(t) ? `(${l}<<${b.j}>>>0)` : `(${l}<<${b.j})`) : isU(t) ? `(${l}>>>${b.j})` : `(${l}>>${b.j})`, t };
    }
    const t = this.common(a.t, b.t);
    const x = this.conv(a.j, a.t, t);
    const y = this.conv(b.j, b.t, t);
    if (t.k === "flt") {
      if ("%&|^".includes(o)) this.bad(`invalid operands to '${o}' (floating-point)`, e);
      // no FPU on this chip: floating-point maths is done in software
      this.cost += t.s === 8 ? 60 : 30;
      return { j: t.s === 4 ? `Math.fround(${x}${o}${y})` : `(${x}${o}${y})`, t };
    }
    const u = isU(t);
    if (t.k === "int" && t.s === 8) {
      this.cost += 3;
      if ("&|^".includes(o)) return { j: `S.b64(${JSON.stringify(o)},${x},${y},${u})`, t };
      if (o === "/" || o === "%") return { j: `S.d64(${x},${y},${o === "%"})`, t };
      return { j: `(${x}${o}${y})`, t };
    }
    switch (o) {
      case "*":
        return { j: u ? `(Math.imul(${x},${y})>>>0)` : `Math.imul(${x},${y})`, t };
      case "/":
        this.cost += 6;
        return { j: `S.div(${x},${y},${u})`, t };
      case "%":
        this.cost += 8;
        return { j: `S.mod(${x},${y},${u})`, t };
      default:
        return { j: `(${x}${o}${y}${u ? ">>>0" : o === "+" || o === "-" ? "|0" : ""})`, t };
    }
  }

  private assignTo(l: R, v: string, e: Ex): R {
    if (l.con) this.bad("this variable is const and cannot be changed", e);
    if (l.v) return { j: `(${l.v}=${v})`, t: l.t };
    if (l.a === undefined) this.bad("the left side of '=' cannot be assigned to", e);
    return { j: this.store(l.a, v, l.t), t: l.t };
  }

  private note(e: Ex) {
    if (e.x === "id" && !this.find(e.n) && this.globals.has(e.n) && this.fn) {
      if (!this.writes.has(e.n)) this.writes.set(e.n, new Set());
      this.writes.get(e.n)!.add(this.fn.n);
    }
  }

  ex(e: Ex): R {
    switch (e.x) {
      case "num":
        return { j: e.v < 0 || Object.is(e.v, -0) ? `(${e.v})` : `${e.v}`, t: e.t };
      case "str":
        return { j: `${this.str(e.v)}`, t: { k: "arr", of: CHAR, n: e.v.length + 1 } };
      case "id": {
        const s = this.find(e.n);
        if (s) {
          if (s.v) return { j: s.v, t: s.t, v: s.v, con: s.con };
          if (s.g) return this.gvar(s.g, s.con);
          const a = `($b-${s.off})`;
          return { j: a, t: s.t, a: scalar(s.t) ? a : a, con: s.con };
        }
        const en = this.p.enums.get(e.n);
        if (en !== undefined) return { j: en < 0 ? `(${en})` : `${en}`, t: INT };
        const g = this.globals.get(e.n);
        if (g) {
          if (this.inLoopCond && !g.decl.vol && scalar(g.t)) this.loopReads.set(e.n, { fn: this.fn?.n ?? "", l: e.l, f: e.f });
          return this.gvar(e.n, g.decl.con);
        }
        const f = this.p.funcs.get(e.n);
        const pr = this.p.protos.get(e.n);
        if (f || pr) {
          if (f) this.use(e.n);
          else if (!(e.n in this.builtins)) this.bad(this.missing(e.n), e);
          return { j: `${this.address(e.n)}`, t: (f?.t ?? pr!.t) as CT };
        }
        return this.bad(`'${e.n}' undeclared${this.suggest(e.n)}`, e);
      }
      case "un":
        return this.unary(e);
      case "post": {
        const l = this.ex(e.e);
        if (!scalar(l.t) || (!l.v && l.a === undefined)) this.bad(`'${e.o}' needs a variable`, e);
        if (l.con) this.bad("this variable is const and cannot be changed", e);
        this.note(e.e);
        const o = e.o === "++" ? "+" : "-";
        const one: R = { j: "1", t: INT };
        const old = this.tmp();
        if (l.v) {
          const n = this.arithop(o, { j: old, t: l.t }, one, e);
          return { j: `(${old}=${l.v},${l.v}=${this.conv(n.j, n.t, l.t)},${old})`, t: l.t };
        }
        const at = this.tmp();
        const n = this.arithop(o, { j: old, t: l.t }, one, e);
        const st = this.store(at, this.conv(n.j, n.t, l.t), l.t);
        return { j: `(${at}=${l.a},${old}=${this.load(at, l.t)},${this.gap()}${st},${old})`, t: l.t };
      }
      case "bin": {
        if (/^(==|!=|<=?|>=?)$/.test(e.o)) return { j: `(${this.compare(e)}?1:0)`, t: INT };
        if (e.o === "&&" || e.o === "||") return { j: `(${this.cond(e.a)}${e.o}${this.cond(e.b)}?1:0)`, t: INT };
        const f = this.p.fold(e);
        if (f !== null && Number.isInteger(f) && Math.abs(f) < 2 ** 32) {
          const t = this.quiet(() => this.arithop(e.o, this.val(this.ex(e.a)), this.val(this.ex(e.b)), e).t);
          if (t.k === "int") {
            const v = t.s === 4 ? (t.u ? f >>> 0 : f | 0) : f;
            return { j: v < 0 ? `(${v})` : `${v}`, t };
          }
        }
        return this.arithop(e.o, this.val(this.ex(e.a)), this.val(this.ex(e.b)), e);
      }
      case "asg": {
        const l = this.ex(e.a);
        this.note(e.a);
        if (l.t.k === "struct") {
          const r = this.ex(e.b);
          this.fits(l.t, r.t, e, "assigning");
          this.cost += l.t.s / 2;
          return { j: `S.cp(${l.j},${r.j},${l.t.s})`, t: l.t, a: l.a };
        }
        if (l.t.k === "arr") this.bad("an array cannot be assigned. Copy its elements, or use strcpy or memcpy", e);
        if (l.t.k === "fn") this.bad("a function cannot be assigned to", e);
        if (e.o === "") {
          const r = this.val(this.ex(e.b));
          this.fits(l.t, r.t, e.b, "assignment");
          const v = this.conv(r.j, r.t, l.t);
          // n = n + 1 on shared memory can be interrupted between the read and the write
          if (l.a !== undefined && e.a.x === "id" && this.mentions(e.b, e.a.n)) {
            const k = this.tmp();
            return this.assignTo(l, `(${k}=${v},${this.gap()}${k})`, e);
          }
          return this.assignTo(l, v, e);
        }
        const r = this.val(this.ex(e.b));
        if (l.con) this.bad("this variable is const and cannot be changed", e);
        if (l.v) {
          const n = this.arithop(e.o, { j: l.v, t: l.t }, r, e);
          return { j: `(${l.v}=${this.conv(n.j, n.t, l.t)})`, t: l.t };
        }
        if (l.a === undefined) this.bad(`the left side of '${e.o}=' cannot be assigned to`, e);
        const at = this.tmp();
        const k = this.tmp();
        const n = this.arithop(e.o, { j: this.load(at, l.t), t: l.t }, r, e);
        return { j: `(${at}=${l.a},${k}=${this.conv(n.j, n.t, l.t)},${this.gap()}${this.store(at, k, l.t)})`, t: l.t };
      }
      case "cond": {
        const c = this.cond(e.c);
        const a = this.val(this.ex(e.a));
        const b = this.val(this.ex(e.b));
        const t = a.t.k === "void" || b.t.k === "void" ? VOID : arith(a.t) && arith(b.t) ? this.common(a.t, b.t) : a.t.k === "ptr" ? a.t : b.t;
        return { j: `(${c}?${this.conv(a.j, a.t, t)}:${this.conv(b.j, b.t, t)})`, t };
      }
      case "comma":
        return { j: `(${this.val(this.ex(e.a)).j},${this.val(this.ex(e.b)).j})`, t: this.quiet(() => this.val(this.ex(e.b)).t) };
      case "size":
        return { j: `${sizeOf(e.t ?? this.quiet(() => this.ex(e.e!).t))}`, t: UINT };
      case "cast": {
        const r = this.val(this.ex(e.e));
        if (e.t.k === "void") return { j: r.j, t: VOID };
        if (r.t.k === "void") this.bad("a void value cannot be converted", e);
        if (e.t.k === "struct" || r.t.k === "struct") {
          if (e.t !== r.t) this.bad("a struct cannot be converted to another type", e);
          return r;
        }
        return { j: this.conv(r.j, r.t, e.t), t: e.t };
      }
      case "idx": {
        const a = this.val(this.ex(e.a));
        const b = this.val(this.ex(e.b));
        const [p, i] = a.t.k === "ptr" ? [a, b] : [b, a];
        if (p.t.k !== "ptr" || i.t.k !== "int") this.bad("[ ] needs an array or a pointer, and a whole number", e);
        if (e.a.x === "id" && e.b.x === "num") {
          const at = this.quiet(() => this.ex(e.a).t);
          if (at.k === "arr" && e.b.v >= at.n) this.diag("warning", `index ${e.b.v} is outside '${e.a.n}', which has ${at.n} elements`, e);
        }
        const s = sizeOf(p.t.to);
        this.cost++;
        const adr = `(${p.j}+${s === 1 ? i.j : `${i.j}*${s}`}>>>0)`;
        return { j: adr, a: adr, t: p.t.to };
      }
      case "mem": {
        const r = this.ex(e.e);
        let base: string;
        let st: CT;
        if (e.arrow) {
          const v = this.val(r);
          if (v.t.k !== "ptr") this.bad(v.t.k === "struct" ? "use '.' here, because this is a struct and not a pointer" : "'->' needs a pointer to a struct", e);
          st = v.t.to;
          base = v.j;
        } else {
          if (r.t.k === "ptr" && r.t.to.k === "struct") this.bad("use '->' here, because this is a pointer", e);
          st = r.t;
          base = r.j;
        }
        if (st.k !== "struct") this.bad(`'.${e.n}' needs a struct`, e);
        const m = st.f.find((x) => x.n === e.n);
        if (!m) this.bad(`'${typeName(st)}' has no member named '${e.n}'${near(e.n, st.f.map((x) => x.n))}`, e);
        const adr = /^\d+$/.test(base) ? `${Number(base) + m.o}` : m.o ? `(${base}+${m.o})` : base;
        return { j: adr, a: adr, t: m.t };
      }
      case "clit": {
        const t = this.p.sized(e.t, e.e);
        const off = this.alloc(t);
        const code: string[] = [];
        this.initTo(`($b-${off})`, t, e.e, code, false, true);
        return { j: `(${[...code, `($b-${off})`].join(",")})`, a: `($b-${off})`, t };
      }
      case "call":
        return this.call(e);
      case "init":
        return this.bad("{ } can only be used to initialise a variable", e);
    }
  }

  private mentions(e: Ex, n: string): boolean {
    switch (e.x) {
      case "id":
        return e.n === n;
      case "bin":
        return this.mentions(e.a, n) || this.mentions(e.b, n);
      case "un":
      case "cast":
        return this.mentions(e.e, n);
      default:
        return false;
    }
  }
  /** A point inside one C statement where an interrupt or a higher task may cut in. */
  private gap() {
    return "(S.c+=2)>=S.lim&&(yield 0),";
  }
  private quiet<T>(f: () => T): T {
    const [c, n, u] = [this.cost, this.temps.length, this.uid];
    const r = f();
    this.cost = c;
    this.temps.length = n;
    this.uid = u;
    return r;
  }

  private gvar(n: string, con?: boolean): R {
    const g = this.globals.get(n)!;
    if (g.addr === 0) this.bad(`undefined reference to '${n}'`, g.decl);
    return { j: `${g.addr}`, a: `${g.addr}`, t: g.t, con };
  }

  private unary(e: Extract<Ex, { x: "un" }>): R {
    if (e.o === "&") {
      const r = this.ex(e.e);
      if (r.t.k === "fn") return { j: r.j, t: ptr(r.t) };
      if (r.a === undefined && r.t.k !== "arr" && r.t.k !== "struct") this.bad("'&' needs a variable", e);
      this.note(e.e);
      return { j: r.j && r.a === undefined ? r.j : r.a!, t: ptr(r.t) };
    }
    if (e.o === "++" || e.o === "--") {
      return this.ex({ x: "asg", o: e.o === "++" ? "+" : "-", a: e.e, b: { x: "num", v: 1, t: INT, l: e.l, f: e.f }, l: e.l, f: e.f });
    }
    if (e.o === "*") {
      const r = this.val(this.ex(e.e));
      if (r.t.k !== "ptr") this.bad(`'*' needs a pointer, but this is '${typeName(r.t)}'`, e);
      if (r.t.to.k === "fn") return { j: r.j, t: r.t.to };
      if (r.t.to.k === "void") this.bad("a void pointer has to be cast before it is read", e);
      return { j: r.j, a: r.j, t: r.t.to };
    }
    if (e.o === "!") return { j: `(${this.cond(e.e)}?0:1)`, t: INT };
    const r = this.val(this.ex(e.e));
    if (!arith(r.t)) this.bad(`invalid operand to '${e.o}'`, e);
    this.cost++;
    const t = r.t.k === "flt" ? r.t : this.common(r.t, INT);
    const v = this.conv(r.j, r.t, t);
    if (e.o === "+") return { j: v, t };
    if (e.o === "-") return { j: t.k === "flt" || (t.k === "int" && t.s === 8) ? `(-${v})` : isU(t) ? `(-${v}>>>0)` : `(-${v}|0)`, t };
    if (t.k === "flt") this.bad("invalid operand to '~'", e);
    return { j: isU(t) ? `(~${v}>>>0)` : `(~${v})`, t };
  }

  private suggest(n: string) {
    return near(n, [...this.scopes.flatMap((x) => [...x.keys()]), ...this.globals.keys(), ...this.p.protos.keys(), ...this.p.funcs.keys(), ...this.p.enums.keys()]);
  }

  private call(e: Extract<Ex, { x: "call" }>): R {
    this.cost += 5;
    let ft: CT | undefined;
    let head = "";
    let name = "";
    if (e.fn.x === "id" && !this.find(e.fn.n) && !this.globals.has(e.fn.n)) {
      name = e.fn.n;
      const f = this.p.funcs.get(name);
      const pr = this.p.protos.get(name);
      if (!f && !pr) {
        // dead code after a wrong name is worse than a clear message
        this.bad(`implicit declaration of function '${name}'${this.suggest(name) || (HINTS[name] ? `. ${HINTS[name]}` : "")}`, e);
      }
      ft = f?.t ?? pr!.t;
      if (f) {
        this.use(name);
        head = `(yield*f_${name}(`;
      } else if (name in this.builtins) head = this.builtins[name] ? `(yield*B.${name}(` : `(B.${name}(`;
      else this.bad(this.missing(name), e);
    } else {
      const r = this.val(this.ex(e.fn));
      if (r.t.k !== "ptr" || r.t.to.k !== "fn") this.bad("this is not a function, so it cannot be called", e);
      ft = r.t.to;
      head = `(yield*S.fp(${r.j})(`;
    }
    if (ft?.k !== "fn") return this.bad(`'${name}' is not a function`, e);
    const need = ft.ps.length;
    if (e.as.length < need || (e.as.length > need && !ft.va)) this.bad(`too ${e.as.length < need ? "few" : "many"} arguments to '${name || "function"}': it takes ${need}, and ${e.as.length} ${e.as.length === 1 ? "was" : "were"} given`, e);
    const js = e.as.map((a, i) => {
      if (i < need) {
        const r = this.val(this.ex(a));
        const to = (ft as Extract<CT, { k: "fn" }>).ps[i];
        this.fits(to, r.t, a, `passing argument ${i + 1} of '${name || "function"}'`);
        return this.conv(r.j, r.t, to);
      }
      const r = this.val(this.ex(a));
      if (r.t.k === "struct" || r.t.k === "void") this.bad("this value cannot be passed here", a);
      return r.t.k === "flt" ? r.j : r.j;
    });
    if (ft.va && name && /printf|printk|^LOG_|__log/.test(name)) this.format(e, need);
    return { j: `${head}${js.join(",")}))`, t: ft.ret, a: ft.ret.k === "struct" ? "0" : undefined };
  }

  /** Checks printf formats, the mistake that prints garbage most often. */
  private format(e: Extract<Ex, { x: "call" }>, need: number) {
    const f = e.as[need - 1];
    if (f?.x !== "str") return;
    const specs = [...f.v.matchAll(/%[-+ 0#]*(\*|\d+)?(?:\.(\*|\d+))?(hh|h|ll|l|z|t)?([a-zA-Z%])/g)].filter((m) => m[4] !== "%");
    const args = e.as.slice(need);
    let i = 0;
    for (const m of specs) {
      if (m[1] === "*") i++;
      if (m[2] === "*") i++;
      const a = args[i++];
      if (!a) {
        this.diag("warning", `the format '${m[0]}' has no matching argument`, e);
        return;
      }
      const t = this.quiet(() => this.val(this.ex(a)).t);
      const c = m[4];
      if ("fFeEgG".includes(c) && t.k !== "flt") this.diag("warning", `'${m[0]}' expects a floating-point value, but argument ${need + i - 0} is '${typeName(t)}'`, a);
      else if ("diuxXc".includes(c) && t.k === "flt") this.diag("warning", `'${m[0]}' expects a whole number, but argument ${need + i} is '${typeName(t)}'`, a);
      else if (c === "s" && t.k !== "ptr") this.diag("warning", `'%s' expects a string, but argument ${need + i} is '${typeName(t)}'`, a);
    }
    if (i < args.length) this.diag("warning", "there are more arguments than the format uses", e);
  }

  /* ---- initialisers */

  private alloc(t: CT): number {
    this.frame = up(this.frame + Math.max(4, sizeOf(t)), Math.max(4, alignOf(t)));
    return this.frame;
  }

  initTo(addr: string, t: CT, e: Ex, out: string[], raw: boolean, zero: boolean) {
    const at = (o: number) => (/^\d+$/.test(addr) ? `${Number(addr) + o}` : o ? `(${addr}+${o})` : addr);
    if (t.k === "arr" && e.x === "str" && t.of.k === "int" && t.of.s === 1) {
      if (e.v.length > t.n) this.diag("warning", `the string is longer than the array (${t.n})`, e);
      out.push(`S.puts(${addr},${JSON.stringify(e.v)},${t.n},${raw})`);
      return;
    }
    if (t.k === "arr" || (t.k === "struct" && e.x === "init")) {
      if (e.x !== "init") this.bad("an array needs { } to be initialised", e);
      if (zero) out.push(`S.zero(${addr},${sizeOf(t)},${raw})`);
      this.initList(at, 0, t, e.items, 0, out, raw, true);
      return;
    }
    const one = e.x === "init" ? e.items[0]?.e : e;
    if (!one) {
      if (scalar(t)) out.push(this.store(addr, "0", t, raw));
      return;
    }
    if (t.k === "struct") {
      const r = this.ex(one);
      this.fits(t, r.t, one, "initialisation");
      out.push(`S.cp(${addr},${r.j},${t.s},${raw})`);
      return;
    }
    const r = this.val(this.ex(one));
    this.fits(t, r.t, one, "initialisation");
    out.push(this.store(addr, this.conv(r.j, r.t, t), t, raw));
  }

  /** Fills an array or struct from a flat or nested list; returns how many items it used. */
  private initList(at: (o: number) => string, base: number, t: CT, items: { des?: (string | number)[]; e: Ex }[], from: number, out: string[], raw: boolean, top: boolean): number {
    let i = from;
    const members = t.k === "arr" ? Array.from({ length: t.n }, (_, q) => ({ t: t.of, o: q * sizeOf(t.of), n: "" })) : t.k === "struct" ? t.f : [];
    let m = 0;
    while (i < items.length) {
      const it = items[i];
      if (it.des) {
        if (!top) return i;
        let cur: CT = t;
        let o = base;
        let first = 0;
        it.des.forEach((d, q) => {
          if (typeof d === "number") {
            if (cur.k !== "arr") this.bad("[ ] in an initialiser needs an array", it.e);
            if (d >= cur.n) this.bad(`index ${d} is outside the array`, it.e);
            if (!q) first = d;
            o += d * sizeOf(cur.of);
            cur = cur.of;
          } else {
            const st = cur;
            if (st.k !== "struct") this.bad(`.${d} in an initialiser needs a struct`, it.e);
            const x = st.f.findIndex((y) => y.n === d);
            if (x < 0) this.bad(`'${typeName(st)}' has no member named '${d}'${near(d, st.f.map((y) => y.n))}`, it.e);
            if (!q) first = x;
            o += st.f[x].o;
            cur = st.f[x].t;
          }
        });
        this.initTo(at(o), cur, it.e, out, raw, false);
        m = first + 1;
        i++;
        continue;
      }
      if (m >= members.length || (t.k === "struct" && t.union && m > 0)) {
        if (top) this.diag("warning", "there are more values than the variable has room for", it.e);
        return top ? items.length : i;
      }
      const mem = members[m++];
      const agg = mem.t.k === "arr" || mem.t.k === "struct";
      if (agg && it.e.x !== "init" && !(it.e.x === "str" && mem.t.k === "arr") && !(mem.t.k === "struct" && this.quiet(() => this.isStruct(it.e)))) {
        i = this.initList(at, base + mem.o, mem.t, items, i, out, raw, false);
        continue;
      }
      this.initTo(at(base + mem.o), mem.t, it.e, out, raw, false);
      i++;
      if (!top && m >= members.length) return i;
    }
    return i;
  }
  private isStruct(e: Ex) {
    try {
      return this.ex(e).t.k === "struct";
    } catch {
      return false;
    }
  }

  /* ---- statements */

  private sys = false;
  /** Every statement charges its cycles and offers a preemption point. */
  private tick(at: { l: number; f: number }, code: () => string): string {
    this.cost = 1;
    const c = code();
    return `${this.sys ? "" : `S.l=${at.f * 65536 + at.l};`}if((S.c+=${Math.ceil(this.cost)})>=S.lim)yield 0;${c}`;
  }

  private scanAddr(s: St | undefined, set: Set<string>) {
    const ex = (e?: Ex): void => {
      if (!e) return;
      if (e.x === "un") {
        if (e.o === "&") {
          let q = e.e;
          while ((q.x === "mem" && !q.arrow) || q.x === "idx") q = q.x === "mem" ? q.e : q.a;
          if (q.x === "id") set.add(q.n);
        }
        ex(e.e);
      } else if (e.x === "post" || e.x === "mem" || e.x === "cast") ex(e.e);
      else if (e.x === "size") ex(e.e);
      else if (e.x === "clit") ex(e.e);
      else if (e.x === "bin" || e.x === "asg" || e.x === "comma" || e.x === "idx") ex(e.a), ex(e.b);
      else if (e.x === "cond") ex(e.c), ex(e.a), ex(e.b);
      else if (e.x === "call") ex(e.fn), e.as.forEach(ex);
      else if (e.x === "init") e.items.forEach((i) => ex(i.e));
    };
    if (!s) return;
    switch (s.s) {
      case "blk":
        s.b.forEach((x) => this.scanAddr(x, set));
        break;
      case "decl":
        s.d.forEach((d) => ex(d.init));
        break;
      case "ex":
        ex(s.e);
        break;
      case "if":
        ex(s.c), this.scanAddr(s.a, set), this.scanAddr(s.b, set);
        break;
      case "while":
      case "do":
      case "switch":
        ex(s.c), this.scanAddr(s.b, set);
        break;
      case "for":
        this.scanAddr(s.i, set), ex(s.c), ex(s.n), this.scanAddr(s.b, set);
        break;
      case "ret":
        ex(s.e);
        break;
    }
  }

  func(f: Func): string {
    this.fn = f;
    this.sys = !!this.files[f.f]?.sys;
    this.scopes = [new Map()];
    this.frame = 0;
    this.temps = [];
    this.inMem = new Set();
    this.scanAddr(f.b, this.inMem);
    const ps: string[] = [];
    const pre: string[] = [];
    f.t.ps.forEach((t, i) => {
      const n = f.pn[i] || `unused${i}`;
      const v = `p${++this.uid}_${n}`;
      ps.push(v);
      if (t.k === "struct" || this.inMem.has(n)) {
        const off = this.alloc(t);
        this.scopes[0].set(n, { off, t });
        pre.push(t.k === "struct" ? `S.cp(($b-${off}),${v},${t.s});` : `${this.store(`($b-${off})`, v, t)};`);
      } else {
        this.frame += 4;
        this.scopes[0].set(n, { v, t });
      }
    });
    if (f.t.va) this.bad("functions with '...' are not supported in the simulator", f);
    const body = this.stmt(f.b);
    const tmp = this.temps.length ? `let ${this.temps.join(",")};` : "";
    // return address, saved registers and locals
    const size = up(this.frame, 8) + 24;
    const at = this.sys ? "" : `S.l=${f.f * 65536 + f.l};`;
    const guard = `${at}if((S.sp-=${size})<S.min){S.min=S.sp;if(S.sp<S.lo)S.over(${JSON.stringify(f.n)});}S.c+=6;`;
    return `function*f_${f.n}(${ps.join(",")}){const $b=S.sp;${guard}${tmp}${pre.join("")}${body}S.sp=$b;return 0;}`;
  }

  private local(d: Decl): string {
    const scope = this.scopes[this.scopes.length - 1];
    if (scope.has(d.n)) this.bad(`redeclaration of '${d.n}'`, d);
    if (d.t.k === "fn") return "";
    if (d.t.k === "arr" && d.t.n < 0) this.bad(`array size missing in '${d.n}'`, d);
    if (d.stat) {
      const g = `${this.fn!.n}.${d.n}`;
      this.global({ ...d, n: g });
      scope.set(d.n, { g, t: d.t, con: d.con });
      if (d.init) this.initTo(`${this.globals.get(g)!.addr}`, d.t, d.init, this.init, true, false);
      return "";
    }
    if (d.ext) return "";
    if (scalar(d.t) && !this.inMem.has(d.n)) {
      const v = `v${++this.uid}_${d.n}`;
      this.frame += 4;
      let j = "0";
      if (d.init) {
        const e = d.init.x === "init" ? (d.init.items[0]?.e ?? ({ x: "num", v: 0, t: INT, l: d.l, f: d.f } as Ex)) : d.init;
        const r = this.val(this.ex(e));
        this.fits(d.t, r.t, e, "initialisation");
        j = this.conv(r.j, r.t, d.t);
      }
      scope.set(d.n, { v, t: d.t, con: d.con });
      return `let ${v}=${j};`;
    }
    const off = this.alloc(d.t);
    const out: string[] = [];
    if (d.init) this.initTo(`($b-${off})`, d.t, d.init, out, false, true);
    scope.set(d.n, { off, t: d.t, con: d.con });
    return out.map((x) => `${x};`).join("");
  }

  stmt(s: St): string {
    switch (s.s) {
      case "blk": {
        this.scopes.push(new Map());
        const b = s.b.map((x) => this.safe(x)).join("\n");
        this.scopes.pop();
        return `{${b}}`;
      }
      case "decl":
        return s.d.map((d) => (d.init ? this.tick(d, () => this.local(d)) : this.local(d))).join("");
      case "ex":
        return this.tick(s, () => {
          if (s.e.x === "bin" || s.e.x === "id" || s.e.x === "num") this.diag("warning", "this statement has no effect", s);
          return `${this.ex(s.e).j};`;
        });
      case "if": {
        const c = this.tick(s, () => `if(${this.cond(s.c)})`);
        return `${c}{${this.stmt(s.a)}}${s.b ? `else{${this.stmt(s.b)}}` : ""}`;
      }
      case "while": {
        this.inLoopCond = true;
        this.cost = 3;
        const c = this.cond(s.c);
        this.inLoopCond = false;
        const k = `${this.sys ? "" : `S.l=${s.f * 65536 + s.l};`}if((S.c+=${this.cost})>=S.lim)yield 0;`;
        return `for(;;){${k}if(!${c})break;${this.stmt(s.b)}}`;
      }
      case "do": {
        this.cost = 3;
        const c = this.cond(s.c);
        const k = `${this.sys ? "" : `S.l=${s.f * 65536 + s.l};`}if((S.c+=${this.cost})>=S.lim)yield 0;`;
        return `do{${this.stmt(s.b)}${k}}while(${c});`;
      }
      case "for": {
        this.scopes.push(new Map());
        const i = s.i ? this.stmt(s.i) : "";
        this.cost = 3;
        const c = s.c ? this.cond(s.c) : "true";
        const n = s.n ? this.ex(s.n).j : "";
        const k = `${this.sys ? "" : `S.l=${s.f * 65536 + s.l};`}if((S.c+=${this.cost})>=S.lim)yield 0;`;
        const r = `{${i}for(;${c};${n}){${k}${this.stmt(s.b)}}}`;
        this.scopes.pop();
        return r;
      }
      case "switch": {
        const c = this.tick(s, () => {
          const r = this.val(this.ex(s.c));
          if (r.t.k !== "int") this.bad("switch needs a whole number", s);
          return `switch(${r.j})`;
        });
        if (s.b.s !== "blk") this.bad("switch needs { }", s);
        this.scopes.push(new Map());
        const b = s.b.b.map((x) => this.safe(x)).join("\n");
        this.scopes.pop();
        return `${c}{${b}}`;
      }
      case "case":
        return s.v ? `case ${this.p.konst(s.v)}:` : "default:";
      case "break":
      case "continue":
        return `${s.s};`;
      case "ret":
        return this.tick(s, () => {
          const t = this.fn!.t.ret;
          if (!s.e) return "S.sp=$b;return 0;";
          const r = this.val(this.ex(s.e));
          if (t.k === "void") {
            if (r.t.k !== "void") this.diag("warning", `'${this.fn!.n}' returns nothing, but this 'return' has a value`, s);
            return `${r.j};S.sp=$b;return 0;`;
          }
          this.fits(t, r.t, s.e, "return");
          const v = this.tmp();
          return `${v}=${this.conv(r.j, r.t, t)};S.sp=$b;return ${v};`;
        });
      case "nop":
        return "";
    }
  }
  /** Reports an error and carries on with the next statement, so one build shows several mistakes. */
  private safe(s: St): string {
    const depth = this.scopes.length;
    try {
      return this.stmt(s);
    } catch (e) {
      if (!(e instanceof Fatal)) throw e;
      this.scopes.length = depth;
      this.inLoopCond = false;
      this.diag("error", e.message, { f: e.file, l: e.line });
      // keep the names declared here, or every later use would be reported too
      if (s.s === "decl") for (const d of s.d) if (!this.scopes[depth - 1].has(d.n)) this.scopes[depth - 1].set(d.n, { v: `v${++this.uid}_${d.n}`, t: d.t });
      return "";
    }
  }
}

const HINTS: Record<string, string> = {
  digitalWrite: "That is an Arduino function. Here you would write HAL_GPIO_WritePin(...) or GPIOx->BSRR",
  delay: "That is an Arduino function. Use HAL_Delay(ms), vTaskDelay(...) or k_msleep(ms)",
  pinMode: "That is an Arduino function. Use HAL_GPIO_Init(...) or gpio_pin_configure_dt(...)",
  sleep: "Use HAL_Delay(ms), vTaskDelay(...) or k_msleep(ms)",
};

function near(n: string, names: string[]): string {
  const dist = (a: string, b: string) => {
    if (Math.abs(a.length - b.length) > 3) return 9;
    const d = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      let p = d[0];
      d[0] = i;
      for (let j = 1; j <= b.length; j++) {
        const q = d[j];
        d[j] = Math.min(d[j] + 1, d[j - 1] + 1, p + (a[i - 1] === b[j - 1] ? 0 : 1));
        p = q;
      }
    }
    return d[b.length];
  };
  let best = "";
  let bd = Math.min(4, Math.ceil(n.length / 3) + 1);
  for (const x of names) {
    const d = x.toLowerCase() === n.toLowerCase() ? 0.5 : dist(n, x);
    if (d < bd) (bd = d), (best = x);
  }
  return best ? `. Did you mean '${best}'?` : "";
}

/* ------------------------------------------------------------------ driver */

export function compile(inp: CompileInput): { diags: Diag[]; program?: Program } {
  const pre = new Pre(inp.find, inp.defs ?? {});
  const name = (f: number) => pre.files[f]?.name ?? inp.sources[0].name;
  let gen: Gen | null = null;
  try {
    const toks: Tok[] = [];
    for (const s of inp.sources) toks.push(...pre.run(s));
    const parser = new Parser(toks, inp.dt ?? null, (text, at) =>
      pre.expand(
        lex(text, at.f).map((x) => ({ ...x, l: at.l })),
        new Set(),
      ),
    );
    pre.files.forEach((f, i) => f.sys && parser.weakFiles.add(i));
    parser.unit();
    const g = new Gen(parser, pre.files, inp.builtins, inp.hint ?? (() => null));
    gen = g;
    const fail = (e: unknown) => {
      if (!(e instanceof Fatal)) throw e;
      g.diag("error", e.message, { f: e.file, l: e.line });
    };
    // SDK globals only take memory when something uses them, so place user variables first
    const order = [...parser.globals].sort((a, b) => +!!pre.files[a.f]?.sys - +!!pre.files[b.f]?.sys);
    for (const d of order) g.global(d);
    for (const d of order) {
      if (!d.init) continue;
      try {
        const v = g.globals.get(d.n)!;
        g.initTo(`${v.addr}`, d.t, d.init, g.init, true, false);
      } catch (e) {
        fail(e);
      }
    }
    if (!parser.funcs.has("main")) g.diag("error", "undefined reference to 'main'. Every program needs a main() function", { f: 0, l: 1 });
    for (const [n, f] of parser.funcs) if (!pre.files[f.f]?.sys) g.use(n);
    for (const r of inp.roots) if (parser.funcs.has(r)) g.use(r);
    const threads: StaticThread[] = [];
    for (const t of parser.threads) {
      try {
        const [, st, en, a, b, c, pr, , dl] = t.args;
        if (en.x !== "id" || !parser.funcs.has(en.n)) throw new Fatal(`the entry function of thread '${t.name}' does not exist`, t.f, t.l);
        g.use(en.n);
        const num = (e: Ex) => {
          const v = parser.fold(e);
          if (v !== null) return v;
          const r = g.ex(e);
          return Number(r.j) || 0;
        };
        threads.push({ name: t.name, stack: num(st), entry: en.n, args: [num(a), num(b), num(c)], prio: num(pr), delay: num(dl), line: t.l });
      } catch (e) {
        fail(e);
      }
    }
    const code: string[] = [];
    const defined = new Set<string>();
    while (g.want.length) {
      const n = g.want.shift()!;
      const f = parser.funcs.get(n);
      if (!f) continue;
      defined.add(n);
      try {
        code.push(g.func(f));
      } catch (e) {
        fail(e);
      }
    }
    // a flag set in an interrupt and tested in a loop has to be volatile
    for (const [v, r] of g.loopReads) {
      const w = [...(g.writes.get(v) ?? [])].filter((f) => f !== r.fn && /(_IRQHandler|Callback|_isr|_handler|_cb|^isr_?)/i.test(f));
      if (w.length) g.diag("warning", `'${v}' is changed in ${w[0]}() and tested here. Declare it volatile, or the compiler may never look at it again`, r);
    }
    const cfg = (n: string) => pre.value(n);
    const extra = inp.extraRam?.(cfg) ?? 0;
    const bytes = (c: string) => (c.match(/S\.c\+=(\d+)/g) ?? []).reduce((q, m) => q + Number(m.slice(5)) * 2.2, 12);
    const ramFns = [...defined].map((n) => parser.funcs.get(n)!).filter((f) => f.ram && !pre.files[f.f]?.sys);
    const inRam = code.filter((c) => ramFns.some((f) => c.startsWith(`function*f_${f.n}(`))).reduce((a, c) => a + bytes(c), 0);
    const ram = up(g.ram, 8) + extra + threads.reduce((a, t) => a + t.stack, 0) + up(inRam, 8);
    if (ram > RAM_SIZE) g.diag("error", `region 'RAM' overflowed by ${(ram - RAM_SIZE).toLocaleString("en-US")} bytes. The chip has 20,480 bytes in total`, { f: 0, l: 1 });
    const text = code.reduce((a, c) => a + bytes(c), 0);
    const flash = Math.round(text + (g.rom - CONST0) + (inp.extraFlash ?? 0) + 1800);
    if (flash > 65536) g.diag("error", `region 'FLASH' overflowed by ${flash - 65536} bytes`, { f: 0, l: 1 });
    const errs = g.diags.some((d) => d.sev === "error");
    if (errs) return { diags: sortD(g.diags) };
    const table = [...defined].map((n) => `${JSON.stringify(n)}:f_${n}`).join(",");
    const js = `"use strict";\n${code.join("\n")}\nreturn{init(){${g.init.join(";")}},fns:{${table}}};`;
    return {
      diags: sortD(g.diags),
      program: {
        js,
        globals: [...g.globals.values()].filter((v) => v.addr).map(({ decl: _d, ...v }) => v),
        strings: [...g.strings].map(([t, addr]) => ({ addr, text: t })),
        fnAddr: g.fnAddr,
        defined,
        threads,
        ramFns: ramFns.map((f) => ({ name: f.n, f: f.f, a: f.l, b: f.end ?? f.l })),
        data: up(g.ram, 8),
        ram,
        flash,
        config: cfg,
        files: pre.files.map((f) => (f.sys ? "" : f.name)),
      },
    };
  } catch (e) {
    if (!(e instanceof Fatal)) throw e;
    const sys = pre.files[e.file]?.sys;
    return { diags: sortD([...(gen?.diags ?? []), { file: sys ? inp.sources[0].name : name(e.file), line: sys ? 1 : e.line, msg: sys ? `${e.message} (in ${name(e.file)})` : e.message, sev: "error" }]) };
  }
}
const sortD = (d: Diag[]) => d.sort((a, b) => (a.sev === b.sev ? a.line - b.line : a.sev === "error" ? -1 : 1));

/** Every name an editor can offer: SDK functions with their prototypes, macros and constants. */
export function symbols(headers: Source[], find: (n: string) => Source | null): { name: string; detail: string; kind: "function" | "constant" }[] {
  const out: { name: string; detail: string; kind: "function" | "constant" }[] = [];
  const pre = new Pre(find, {});
  for (const h of headers) {
    try {
      pre.run(h);
    } catch {
      /* a header that needs project files */
    }
  }
  for (const f of pre.files) {
    for (const m of f.text.matchAll(/^(?!typedef|#|static|\s)([\w \t]+?[ *]+)(\w+)\(([^;{]*)\)\s*;/gm)) out.push({ name: m[2], detail: `${m[1].trim()} (${m[3]})`, kind: "function" });
  }
  for (const k of pre.macros.keys()) if (!k.startsWith("_") && !/_H$/.test(k)) out.push({ name: k, detail: "", kind: "constant" });
  return out;
}
