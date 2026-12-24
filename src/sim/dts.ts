import type { DtLookup } from "./cc";

/** What Zephyr's own files say about this board. Projects add to it with app.overlay. */
export const BOARD_DTS = `/ {
    leds {
        compatible = "gpio-leds";
        green_led: led {
            gpios = <&gpioc 13 GPIO_ACTIVE_LOW>;
        };
    };
    aliases {
        led0 = &green_led;
    };
};
`;

interface Node {
  name: string;
  props: Map<string, string>;
  kids: Node[];
}

export class DtError extends Error {
  constructor(
    msg: string,
    public line: number,
  ) {
    super(msg);
  }
}

export function parseDts(text: string, root: Node = { name: "/", props: new Map(), kids: [] }, labels = new Map<string, Node>()) {
  const src = text.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " ")).replace(/\/\/[^\n]*/g, "").replace(/^\s*#include[^\n]*/gm, "");
  let i = 0;
  const line = () => src.slice(0, i).split("\n").length;
  const ws = () => {
    while (/\s/.test(src[i] ?? "")) i++;
  };
  const word = () => {
    const m = /^[\w,@+.#&/-]+/.exec(src.slice(i));
    if (!m) throw new DtError(`unexpected '${src[i] ?? "end of file"}'`, line());
    i += m[0].length;
    return m[0];
  };
  const body = (n: Node) => {
    for (;;) {
      ws();
      if (src[i] === "}") {
        i++;
        ws();
        if (src[i] !== ";") throw new DtError("a ; is missing after }", line());
        i++;
        return;
      }
      if (i >= src.length) throw new DtError("a { is never closed", line());
      let label = "";
      let name = word();
      ws();
      if (src[i] === ":") {
        i++;
        ws();
        label = name;
        name = word();
        ws();
      }
      if (src[i] === "{") {
        i++;
        let k = n.kids.find((x) => x.name === name);
        if (!k) n.kids.push((k = { name, props: new Map(), kids: [] }));
        if (label) labels.set(label, k);
        body(k);
      } else if (src[i] === "=") {
        const e = src.indexOf(";", i);
        const nl = src.slice(i, e < 0 ? undefined : e);
        if (e < 0 || /\n\s*[\w,-]+\s*(=|\{)/.test(nl)) throw new DtError(`a ; is missing after '${name}'`, line());
        n.props.set(name, src.slice(i + 1, e).trim());
        i = e + 1;
      } else if (src[i] === ";") {
        n.props.set(name, "true");
        i++;
      } else throw new DtError(`unexpected '${src[i] ?? "end of file"}' after '${name}'`, line());
    }
  };
  for (;;) {
    ws();
    if (i >= src.length) return { root, labels };
    const w = word();
    ws();
    if (src[i] !== "{") throw new DtError(`expected { after '${w}'`, line());
    i++;
    if (w === "/") body(root);
    else if (w.startsWith("&")) {
      let n = labels.get(w.slice(1));
      if (!n) {
        // &adc1, &pwm3 and similar nodes come from the chip's own description
        if (!/^&(gpio[a-c]|adc1|timers[2-4]|pwm[2-4]|usart[1-3]|i2c[12]|spi[12]|iwdg)$/.test(w)) throw new DtError(`there is no node with the label '${w.slice(1)}'`, line());
        labels.set(w.slice(1), (n = { name: w.slice(1), props: new Map(), kids: [] }));
      }
      body(n);
    } else throw new DtError(`expected / or a label such as &adc1 before {`, line());
  }
}

export function lookup(overlay: string): DtLookup {
  const { root, labels } = parseDts(BOARD_DTS);
  parseDts(overlay, root, labels);
  const same = (a: string, b: string) => a.replace(/[-,@.]/g, "_") === b.replace(/[-,@.]/g, "_");
  const find = (ref: string): Node | string => {
    const m = /^DT_(ALIAS|NODELABEL|PATH|CHOSEN)\((.*)\)$/.exec(ref);
    if (!m) return `'${ref}' is not a devicetree node. Use DT_ALIAS(...) or DT_NODELABEL(...)`;
    if (m[1] === "ALIAS") {
      const al = root.kids.find((k) => k.name === "aliases");
      const p = [...(al?.props ?? [])].find(([k]) => same(k, m[2]));
      if (!p) return `the devicetree has no alias '${m[2]}'. Add it under aliases in app.overlay`;
      const n = labels.get(p[1].replace(/^&/, ""));
      return n ?? `the alias '${m[2]}' points to ${p[1]}, which does not exist`;
    }
    if (m[1] === "NODELABEL") return labels.get(m[2]) ?? `the devicetree has no node with the label '${m[2]}'`;
    let n: Node | undefined = root;
    for (const part of m[2].split(",")) n = n?.kids.find((k) => same(k.name, part));
    return n ?? `the devicetree has no node /${m[2]}`;
  };
  const cells = (v: string): string[][] =>
    [...v.matchAll(/<([^>]*)>/g)].flatMap((m) => {
      const t = m[1].match(/\([^)]*(?:\([^)]*\)[^)]*)*\)|&?[\w,-]+(?:\([^)]*\))?/g) ?? [];
      const out: string[][] = [];
      for (const x of t) if (x.startsWith("&")) out.push([x]);
      else out[out.length - 1]?.push(x);
      return out;
    });
  return {
    spec(kind, ref, idx) {
      const n = find(ref);
      if (typeof n === "string") return { err: n };
      const prop = { gpio: "gpios", adc: "io-channels", pwm: "pwms" }[kind];
      const v = n.props.get(prop);
      if (!v) return { err: `the node '${n.name}' has no '${prop}' property` };
      const c = cells(v)[idx];
      if (!c || c.length < 2) return { err: `'${prop}' of '${n.name}' has no entry ${idx}` };
      if (kind === "gpio") {
        const p = /^&gpio([abc])$/.exec(c[0]);
        if (!p) return { err: `${c[0]} is not a GPIO port of this board` };
        return { init: `{ &__dev_gpio${p[1]}, ${c[1]}, ${c[2] ?? 0} }` };
      }
      if (kind === "adc") return c[0] === "&adc1" ? { init: `{ &__dev_adc1, ${c[1]}, 3300, 12 }` } : { err: `${c[0]} does not exist on this board. Use &adc1` };
      if (c[0] !== "&pwm3") return { err: `the simulator wires PWM to &pwm3 only (PA6 and PA7)` };
      return { init: `{ &__dev_pwm3, ${c[1]}, ${c[2] ?? "PWM_MSEC(20)"}, 0 }` };
    },
  };
}
