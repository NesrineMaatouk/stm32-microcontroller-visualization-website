import { autocompletion, closeBrackets, closeBracketsKeymap, completionKeymap, type CompletionContext } from "@codemirror/autocomplete";
import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands";
import { cpp } from "@codemirror/lang-cpp";
import { bracketMatching, HighlightStyle, indentOnInput, indentUnit, syntaxHighlighting } from "@codemirror/language";
import { lintGutter, setDiagnostics } from "@codemirror/lint";
import { EditorState, RangeSet, StateEffect, StateField } from "@codemirror/state";
import { Decoration, drawSelection, EditorView, gutter, GutterMarker, highlightActiveLine, keymap, lineNumbers } from "@codemirror/view";
import { tags as T } from "@lezer/highlight";
import { useEffect, useRef } from "react";
import { symbols, type Diag } from "../sim/cc";
import { editorHeaders, sdkHeader, type Kind } from "../sim/headers";

const cache = new Map<Kind, { label: string; detail?: string; type: string; boost?: number }[]>();
function names(kind: Kind) {
  let c = cache.get(kind);
  if (!c) {
    const find = (n: string) => (n === "FreeRTOSConfig.h" ? { name: n, text: "", sys: true } : sdkHeader(n, kind));
    const hs = editorHeaders(kind).map((h) => sdkHeader(h, kind)).filter((h) => !!h);
    c = symbols(hs, find).map((s) => ({ label: s.name, detail: s.detail.length > 74 ? `${s.detail.slice(0, 72)}…` : s.detail, type: s.kind, boost: s.kind === "function" ? 1 : 0 }));
    for (const k of ["return", "while", "for", "if", "else", "switch", "case", "break", "static", "volatile", "const", "struct", "typedef", "uint8_t", "uint16_t", "uint32_t", "int32_t"]) c.push({ label: k, type: "keyword" });
    cache.set(kind, c);
  }
  return c;
}

const colours = HighlightStyle.define([
  { tag: T.comment, color: "#93a7b4" },
  { tag: [T.keyword, T.controlKeyword, T.modifier, T.typeName, T.definitionKeyword], color: "#f6a9c4" },
  { tag: [T.number, T.string, T.character, T.bool], color: "#8fe0e2" },
  { tag: [T.function(T.variableName), T.function(T.definition(T.variableName))], color: "#ffd860" },
  { tag: [T.processingInstruction, T.meta], color: "#f2b27a" },
]);
const look = EditorView.theme(
  {
    "&": { height: "100%", backgroundColor: "var(--code-bg)", color: "var(--code-ink)", fontSize: "14px" },
    ".cm-scroller": { fontFamily: "var(--font-mono)", lineHeight: "1.55" },
    ".cm-gutters": { backgroundColor: "var(--code-bg)", color: "#7f95a3", border: "none" },
    ".cm-activeLine": { backgroundColor: "#ffffff0d" },
    ".cm-activeLineGutter": { backgroundColor: "transparent", color: "#dfe8ec" },
    ".cm-cursor": { borderLeftColor: "#f6c927", borderLeftWidth: "2px" },
    "&.cm-focused .cm-selectionBackground, .cm-selectionBackground": { backgroundColor: "#2c5a86 !important" },
    ".cm-matchingBracket": { backgroundColor: "#f6c92744 !important", outline: "none" },
    "&.cm-focused": { outline: "none" },
    ".cm-tooltip": { backgroundColor: "#1c2c39", color: "#dfe8ec", border: "1px solid #48606f", borderRadius: "4px" },
    ".cm-tooltip-autocomplete ul li[aria-selected]": { backgroundColor: "#f6c927", color: "#2a2000" },
    ".cm-completionDetail": { fontStyle: "normal", opacity: "0.75", marginLeft: "10px" },
    ".cm-diagnostic": { fontFamily: "var(--font-sans)", fontSize: "14.5px", padding: "6px 10px" },
  },
  { dark: true },
);

class Dot extends GutterMarker {
  toDOM() {
    const d = document.createElement("i");
    d.className = "bp-dot";
    return d;
  }
}
const dot = new Dot();
const setMarks = StateEffect.define<number[]>();
const marks = StateField.define<RangeSet<GutterMarker>>({
  create: () => RangeSet.empty,
  update(v, tr) {
    let r = v.map(tr.changes);
    for (const e of tr.effects) if (e.is(setMarks)) r = RangeSet.of(e.value.filter((l) => l <= tr.state.doc.lines).sort((a, b) => a - b).map((l) => dot.range(tr.state.doc.line(l).from)));
    return r;
  },
});
const setHere = StateEffect.define<number | null>();
const here = StateField.define({
  create: () => Decoration.none,
  update(v, tr) {
    let r = v.map(tr.changes);
    for (const e of tr.effects) if (e.is(setHere)) r = e.value && e.value <= tr.state.doc.lines ? Decoration.set([Decoration.line({ class: "cm-here" }).range(tr.state.doc.line(e.value).from)]) : Decoration.none;
    return r;
  },
  provide: (f) => EditorView.decorations.from(f),
});

export function Editor({
  id,
  text,
  kind,
  diags,
  breaks,
  current,
  goTo,
  onChange,
  onBreaks,
  onRun,
}: {
  /** changes when another file is shown */
  id: string;
  text: string;
  kind: Kind;
  diags: Diag[];
  breaks: number[];
  current: number | null;
  goTo: { line: number; n: number } | null;
  onChange: (t: string) => void;
  onBreaks: (l: number[]) => void;
  onRun: () => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  const cb = useRef({ onChange, onBreaks, onRun });
  cb.current = { onChange, onBreaks, onRun };

  useEffect(() => {
    const isC = /\.[ch]$/.test(id);
    const complete = (c: CompletionContext) => {
      const w = c.matchBefore(/\w+/);
      if (!w || (w.text.length < 2 && !c.explicit)) return null;
      const own = new Set(c.state.doc.toString().match(/\b[A-Za-z_]\w{3,}\b/g));
      own.delete(w.text);
      const base = names(kind);
      const known = new Set(base.map((b) => b.label));
      return { from: w.from, options: [...base, ...[...own].filter((x) => !known.has(x)).map((x) => ({ label: x, type: "variable" }))], validFor: /^\w*$/ };
    };
    const v = new EditorView({
      parent: box.current!,
      state: EditorState.create({
        doc: text,
        extensions: [
          marks,
          here,
          ...(isC
            ? [
                gutter({
                  class: "cm-bp",
                  renderEmptyElements: true,
                  markers: (x) => x.state.field(marks),
                  initialSpacer: () => dot,
                  domEventHandlers: {
                    mousedown(x, line) {
                      const n = x.state.doc.lineAt(line.from).number;
                      const at: number[] = [];
                      x.state.field(marks).between(0, x.state.doc.length, (from) => void at.push(x.state.doc.lineAt(from).number));
                      cb.current.onBreaks(at.includes(n) ? at.filter((q) => q !== n) : [...at, n]);
                      return true;
                    },
                  },
                }),
              ]
            : []),
          lineNumbers(),
          lintGutter(),
          history(),
          drawSelection(),
          indentOnInput(),
          indentUnit.of("    "),
          bracketMatching(),
          closeBrackets(),
          highlightActiveLine(),
          ...(isC ? [cpp(), autocompletion({ override: [complete], icons: false })] : []),
          syntaxHighlighting(colours),
          look,
          EditorView.contentAttributes.of({ "aria-label": `Code of ${id.split("/").pop()}`, spellcheck: "false" }),
          keymap.of([
            { key: "Mod-Enter", run: () => (cb.current.onRun(), true) },
            {
              key: "F9",
              run: (x) => {
                const n = x.state.doc.lineAt(x.state.selection.main.head).number;
                const at: number[] = [];
                x.state.field(marks).between(0, x.state.doc.length, (from) => void at.push(x.state.doc.lineAt(from).number));
                cb.current.onBreaks(at.includes(n) ? at.filter((q) => q !== n) : [...at, n]);
                return true;
              },
            }, ...closeBracketsKeymap, ...completionKeymap, ...defaultKeymap, ...historyKeymap, indentWithTab]),
          EditorView.updateListener.of((u) => {
            if (u.docChanged) cb.current.onChange(u.state.doc.toString());
          }),
        ],
      }),
    });
    view.current = v;
    return () => v.destroy();
    // the editor is rebuilt only when another file opens
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, kind]);

  // text replaced from outside, for example by "restore the original"
  useEffect(() => {
    const v = view.current;
    if (v && v.state.doc.toString() !== text) v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: text } });
  }, [text]);
  useEffect(() => {
    view.current?.dispatch({ effects: setMarks.of(breaks) });
  }, [breaks, id]);
  useEffect(() => {
    const v = view.current;
    if (!v) return;
    v.dispatch({ effects: [setHere.of(current), ...(current && current <= v.state.doc.lines ? [EditorView.scrollIntoView(v.state.doc.line(current).from, { y: "center" })] : [])] });
  }, [current, id]);
  useEffect(() => {
    const v = view.current;
    if (!v) return;
    v.dispatch(
      setDiagnostics(
        v.state,
        diags
          .filter((d) => d.line >= 1 && d.line <= v.state.doc.lines)
          .map((d) => {
            const l = v.state.doc.line(d.line);
            const from = l.from + (l.text.length - l.text.trimStart().length);
            return { from, to: Math.max(from, l.to), severity: d.sev, message: d.msg };
          }),
      ),
    );
  }, [diags, id]);
  useEffect(() => {
    const v = view.current;
    if (!v || !goTo || goTo.line > v.state.doc.lines) return;
    const p = v.state.doc.line(goTo.line).from;
    v.dispatch({ selection: { anchor: p }, effects: EditorView.scrollIntoView(p, { y: "center" }) });
    v.focus();
  }, [goTo, id]);

  return <div className="editor" ref={box} />;
}
