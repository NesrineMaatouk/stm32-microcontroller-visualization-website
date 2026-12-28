/**
 * The virtual STM32F103C8: SRAM and flash, the registers of the peripherals used in the course,
 * and a clock that counts processor cycles at 72 MHz. Everything that happens later (a timer
 * overflow, the end of an ADC conversion, a byte on the wire) is an event at a cycle number.
 */

export const HZ = 72_000_000;
export const MS = HZ / 1000;
export const RAM0 = 0x20000000;
export const RAM_SIZE = 20480;
export const FLASH0 = 0x08000000;

export class Fault extends Error {}
export type ResetWhy = "watchdog" | "software" | "pin" | "power";
/** Time for one page and for one half-word. The datasheet allows 20 to 40 ms and 40 to 70 µs. */
export const ERASE = 25 * MS;
export const PROGRAM = Math.round(52.5 * 72);
export const PAGES = 64;

/** The part of the chip that keeps its contents: it outlives resets, restarts and the machine itself. */
export class FlashChip {
  data = new Uint8Array(65536).fill(255);
  wear = new Uint32Array(PAGES);
  /** pages taken by the program that was loaded last */
  prog = 0;
  /** goes up with every change, so that it can be drawn and saved */
  v = 0;
}

export class ResetChip extends Error {
  constructor(public why: ResetWhy) {
    super(why);
  }
}

export interface Note {
  key: string;
  line: number;
  msg: string;
  t: number;
}

interface Ev {
  t: number;
  key: string;
  fn: (t: number) => void;
}

interface Tim {
  n: number;
  on: boolean;
  cr1: number;
  psc: number;
  arr: number;
  base: number;
  cnt: number;
  seen: number;
  sr: number;
  dier: number;
  ccmr: [number, number];
  ccer: number;
  ccr: number[];
  misc: Record<number, number>;
}

export type PinName = `P${"A" | "B" | "C"}${number}`;

export const IRQ: Record<string, number> = {
  SysTick_IRQn: -1, WWDG_IRQn: 0, EXTI0_IRQn: 6, EXTI1_IRQn: 7, EXTI2_IRQn: 8, EXTI3_IRQn: 9, EXTI4_IRQn: 10, DMA1_Channel1_IRQn: 11, ADC1_2_IRQn: 18, EXTI9_5_IRQn: 23, TIM2_IRQn: 28, TIM3_IRQn: 29, TIM4_IRQn: 30, USART1_IRQn: 37, USART2_IRQn: 38, EXTI15_10_IRQn: 40,
};
export const HANDLER: Record<number, string> = Object.fromEntries(Object.entries(IRQ).map(([k, v]) => [v, v === -1 ? "SysTick_Handler" : k.replace("_IRQn", "_IRQHandler")]));
const LINES = [6, 7, 8, 9, 10, 23, 23, 23, 23, 23, 40, 40, 40, 40, 40, 40];

/** What is wired to the board: name, whether a high pin lights it. */
export const LEDS: { pin: PinName; low?: boolean; color: "green" | "red" | "yellow"; name: string }[] = [
  { pin: "PC13", low: true, color: "green", name: "on-board LED" },
  { pin: "PB12", color: "red", name: "red LED" },
  { pin: "PB13", color: "yellow", name: "yellow LED" },
  { pin: "PB14", color: "green", name: "green LED" },
  { pin: "PA7", color: "yellow", name: "lamp" },
];

export class Machine {
  /* ---- processor state used directly by compiled code */
  c = 0;
  lim = 0;
  l = 0;
  sp = RAM0 + RAM_SIZE;
  min = RAM0 + RAM_SIZE;
  lo = RAM0;
  /** next event or time limit; long-running built-ins work in chunks up to here */
  next = 0;

  buf = new ArrayBuffer(RAM_SIZE);
  dv = new DataView(this.buf);
  u8 = new Uint8Array(this.buf);
  rom: DataView;
  constructor(public chip = new FlashChip()) {
    this.rom = new DataView(chip.data.buffer);
  }

  fns = new Map<number, (...a: number[]) => Generator<number, number>>();
  onOver: (fn: string) => void = () => {};
  onChar: (ch: string) => void = () => {};
  onPin: (pin: PinName, level: number) => void = () => {};
  notes: Note[] = [];
  ev: Ev[] = [];

  /* ---- interrupts */
  enabled = new Map<number, number>();
  prio = new Map<number, number>();
  soft = new Set<number>();
  dirty = false;
  primask = 0;
  crit = 0;
  /** counts interrupt entries, so that WFI knows when to wake */
  wakes = 0;

  /* ---- peripherals */
  rcc = { cr: 0x83, cfgr: 0, ahb: 0x14, apb2: 0, apb1: 0, csr: 0x0c000000, rest: {} as Record<number, number> };
  gpio = [0, 1, 2].map(() => ({ crl: 0x44444444, crh: 0x44444444, odr: 0 }));
  /** what the outside world drives onto a pin: undefined when nothing does */
  drive = new Map<string, number>();
  volts = new Map<string, number>([["PA1", 1.65], ["PA2", 0.75]]);
  level = [0, 1, 2].map(() => new Int8Array(16).fill(-1));
  private hi = [0, 1, 2].map(() => new Float64Array(16));
  private since = [0, 1, 2].map(() => new Float64Array(16));
  private sampled = 0;
  exti = { imr: 0, emr: 0, rtsr: 0, ftsr: 0, pr: 0, cr: [0, 0, 0, 0] };
  afio: Record<number, number> = {};
  tim: Tim[] = [2, 3, 4].map((n) => ({ n, on: false, cr1: 0, psc: 0, arr: 0xffff, base: 0, cnt: 0, seen: 0, sr: 0, dier: 0, ccmr: [0, 0], ccer: 0, ccr: [0, 0, 0, 0], misc: {} }));
  adc = { sr: 0, cr1: 0, cr2: 0, smpr1: 0, smpr2: 0, sqr1: 0, sqr3: 0, dr: 0, misc: {} as Record<number, number> };
  uart = { cr1: 0, cr2: 0, cr3: 0, brr: 0, dr: 0, sr: 0, busy: 0, txe: 0, rx: [] as number[] };
  iwdg = { on: false, pr: 0, rlr: 0xfff, open: false };
  tick = { ctrl: 0, load: 0, start: 0, pend: false };
  private other = new Map<number, number>();

  /* ---- flash controller */
  fl = { lock: true, dead: false, key: 0, sr: 0, cr: 0, ar: 0, acr: 0x30, busy: 0, counted: false };
  /** pages the program occupies */
  progPages = 1;
  /** is this source line in a function that was placed in SRAM? */
  ramCode: (l: number) => boolean = () => false;
  /** set by HAL functions, which always live in flash */
  fromFlash = false;
  /** the power fails during the next write or erase */
  cut = false;
  /** the processor waits for flash and cannot do anything, not even take an interrupt */
  stalled = false;
  onStall: (a: number, b: number, count: boolean) => void = () => {};
  onThaw: (a: number, b: number, erase: boolean) => void = () => {};
  onErase: (page: number) => void = () => {};
  /** received bytes that were lost while the processor was stalled */
  lostRx = 0;
  /** start of this run, and milliseconds the HAL tick has missed */
  c0 = 0;
  halLost = 0;
  private seed = 12345;

  /* ------------------------------------------------------------ time */

  at(t: number, key: string, fn: (t: number) => void) {
    this.off(key);
    const e = { t, key, fn };
    let i = this.ev.length;
    while (i > 0 && this.ev[i - 1].t > t) i--;
    this.ev.splice(i, 0, e);
    if (t < this.next) this.next = t;
    if (t < this.lim) this.lim = t;
  }
  off(key: string) {
    const i = this.ev.findIndex((e) => e.key === key);
    if (i >= 0) this.ev.splice(i, 1);
  }
  /** Return to the scheduler as soon as possible. */
  yieldNow() {
    this.lim = 0;
    this.next = Math.min(this.next, this.c);
  }
  irqChanged() {
    this.dirty = true;
    this.yieldNow();
  }

  note(key: string, msg: string) {
    if (this.notes.some((n) => n.key === key) || this.notes.length > 40) return;
    this.notes.push({ key, line: this.l, msg, t: this.c });
  }
  random() {
    this.seed = (Math.imul(this.seed, 1103515245) + 12345) & 0x7fffffff;
    return this.seed / 0x7fffffff;
  }

  /* ------------------------------------------------------------ memory */

  private bad(a: number, what: string): never {
    if (a < 0x1000) throw new Fault(`HardFault: ${what} address 0x${a.toString(16).padStart(8, "0")}. This pointer is NULL or was never set`);
    throw new Fault(`HardFault: ${what} address 0x${(a >>> 0).toString(16).toUpperCase().padStart(8, "0")}, where this chip has nothing`);
  }
  private slowR(a: number, n: number): number {
    const f = a - FLASH0;
    if (f >= 0 && f + n <= 65536) {
      if (this.fl.busy > this.c) this.stall();
      return n === 4 ? this.rom.getUint32(f, true) : n === 2 ? this.rom.getUint16(f, true) : this.rom.getUint8(f);
    }
    if (a >= 0x40000000 && a < 0x40024000) {
      const w = this.io(a & ~3) >>> 0;
      return n === 4 ? w : (w >>> ((a & 3) * 8)) & (n === 2 ? 0xffff : 0xff);
    }
    if (a >= 0xe0000000) return this.core(a, n);
    return this.bad(a, "read from");
  }
  private slowW(a: number, v: number, n: number) {
    if (a >= 0x40000000 && a < 0x40024000) {
      if (n === 4 || (a & 3) === 0) this.ioW(a & ~3, n === 4 ? v >>> 0 : v & (n === 2 ? 0xffff : 0xff));
      return;
    }
    if (a >= 0xe0000000) return this.coreW(a, v >>> 0, n);
    if (a >= FLASH0 && a < FLASH0 + 65536) return this.program(a - FLASH0, v, n);
    this.bad(a, "write to");
  }

  ri1(a: number) {
    const o = a - RAM0;
    return o >= 0 && o < RAM_SIZE ? this.dv.getInt8(o) : (this.slowR(a, 1) << 24) >> 24;
  }
  ru1(a: number) {
    const o = a - RAM0;
    return o >= 0 && o < RAM_SIZE ? this.u8[o] : this.slowR(a, 1);
  }
  ri2(a: number) {
    const o = a - RAM0;
    return o >= 0 && o <= RAM_SIZE - 2 ? this.dv.getInt16(o, true) : (this.slowR(a, 2) << 16) >> 16;
  }
  ru2(a: number) {
    const o = a - RAM0;
    return o >= 0 && o <= RAM_SIZE - 2 ? this.dv.getUint16(o, true) : this.slowR(a, 2);
  }
  ri4(a: number) {
    const o = a - RAM0;
    return o >= 0 && o <= RAM_SIZE - 4 ? this.dv.getInt32(o, true) : this.slowR(a, 4) | 0;
  }
  ru4(a: number) {
    const o = a - RAM0;
    return o >= 0 && o <= RAM_SIZE - 4 ? this.dv.getUint32(o, true) : this.slowR(a, 4) >>> 0;
  }
  ri8(a: number) {
    return this.ri4(a + 4) * 4294967296 + this.ru4(a);
  }
  ru8(a: number) {
    return this.ru4(a + 4) * 4294967296 + this.ru4(a);
  }
  private fv = new DataView(new ArrayBuffer(8));
  rf4(a: number) {
    this.fv.setUint32(0, this.ru4(a), true);
    return this.fv.getFloat32(0, true);
  }
  rf8(a: number) {
    this.fv.setUint32(0, this.ru4(a), true);
    this.fv.setUint32(4, this.ru4(a + 4), true);
    return this.fv.getFloat64(0, true);
  }
  w1(a: number, v: number) {
    const o = a - RAM0;
    if (o >= 0 && o < RAM_SIZE) this.u8[o] = v;
    else this.slowW(a, v, 1);
    return v;
  }
  w2(a: number, v: number) {
    const o = a - RAM0;
    if (o >= 0 && o <= RAM_SIZE - 2) this.dv.setInt16(o, v, true);
    else this.slowW(a, v, 2);
    return v;
  }
  w4(a: number, v: number) {
    const o = a - RAM0;
    if (o >= 0 && o <= RAM_SIZE - 4) this.dv.setInt32(o, v, true);
    else this.slowW(a, v, 4);
    return v;
  }
  w8(a: number, v: number) {
    this.w4(a, v % 4294967296 | 0);
    this.w4(a + 4, Math.floor(v / 4294967296) | 0);
    return v;
  }
  wf4(a: number, v: number) {
    this.fv.setFloat32(0, v, true);
    this.w4(a, this.fv.getInt32(0, true));
    return v;
  }
  wf8(a: number, v: number) {
    this.fv.setFloat64(0, v, true);
    this.w4(a, this.fv.getInt32(0, true));
    this.w4(a + 4, this.fv.getInt32(4, true));
    return v;
  }
  /* loader versions, which may also write flash */
  private raw(a: number): [DataView, number] {
    return a >= RAM0 ? [this.dv, a - RAM0] : [this.rom, a - FLASH0];
  }
  i1(a: number, v: number) {
    const [d, o] = this.raw(a);
    d.setInt8(o, v);
  }
  i2(a: number, v: number) {
    const [d, o] = this.raw(a);
    d.setInt16(o, v, true);
  }
  i4(a: number, v: number) {
    const [d, o] = this.raw(a);
    d.setInt32(o, v, true);
  }
  i8(a: number, v: number) {
    this.i4(a, v % 4294967296 | 0);
    this.i4(a + 4, Math.floor(v / 4294967296) | 0);
  }
  if4(a: number, v: number) {
    const [d, o] = this.raw(a);
    d.setFloat32(o, v, true);
  }
  if8(a: number, v: number) {
    const [d, o] = this.raw(a);
    d.setFloat64(o, v, true);
  }
  cp(d: number, s: number, n: number, raw = false) {
    if (d === s) return d;
    const t = new Uint8Array(n);
    for (let i = 0; i < n; i++) t[i] = this.ru1(s + i);
    for (let i = 0; i < n; i++) raw ? this.i1(d + i, t[i]) : this.w1(d + i, t[i]);
    return d;
  }
  zero(a: number, n: number, raw = false) {
    const o = a - RAM0;
    if (o >= 0 && o + n <= RAM_SIZE) this.u8.fill(0, o, o + n);
    else if (raw) for (let i = 0; i < n; i++) this.i1(a + i, 0);
    else this.bad(a, "write to");
  }
  puts(a: number, s: string, n: number, raw = false) {
    for (let i = 0; i < n; i++) {
      const v = i < s.length ? s.charCodeAt(i) & 255 : 0;
      if (raw) this.i1(a + i, v);
      else this.w1(a + i, v);
    }
  }
  str(a: number, max = 512): string {
    let s = "";
    while (s.length < max) {
      const c = this.ru1(a++);
      if (!c) break;
      s += String.fromCharCode(c);
    }
    return s;
  }
  bytes(a: number, n: number): Uint8Array {
    const o = new Uint8Array(n);
    for (let i = 0; i < n; i++) o[i] = this.ru1(a + i);
    return o;
  }
  put(a: number, b: Uint8Array) {
    for (let i = 0; i < b.length; i++) this.w1(a + i, b[i]);
  }

  /* ------------------------------------------------------------ helpers for compiled code */

  div(a: number, b: number, u: boolean) {
    if (b === 0) {
      this.note(`div${this.l}`, "Division by zero. The Cortex-M3 returns 0 here and carries on, so the mistake stays hidden");
      return 0;
    }
    return u ? Math.floor(a / b) >>> 0 : (a / b) | 0;
  }
  mod(a: number, b: number, u: boolean) {
    if (b === 0) {
      this.note(`div${this.l}`, "Remainder of a division by zero");
      return a;
    }
    return u ? (a % b) >>> 0 : a % b | 0;
  }
  d64(a: number, b: number, rem: boolean) {
    if (b === 0) return rem ? a : 0;
    return rem ? a % b : Math.trunc(a / b);
  }
  b64(o: string, a: number, b: number, u: boolean) {
    const x = BigInt(a);
    const y = BigInt(b);
    const r = o === "&" ? x & y : o === "|" ? x | y : x ^ y;
    return Number(u ? BigInt.asUintN(64, r) : BigInt.asIntN(64, r));
  }
  sh64(a: number, n: number, left: boolean, u: boolean) {
    const r = left ? BigInt(a) << BigInt(n) : BigInt(a) >> BigInt(n);
    return Number(u ? BigInt.asUintN(64, r) : BigInt.asIntN(64, r));
  }
  u64(a: number) {
    return a < 0 ? a + 18446744073709551616 : a;
  }
  fp(a: number) {
    const f = this.fns.get(a >>> 0);
    if (!f) throw new Fault(a === 0 ? "HardFault: call through a function pointer that is NULL" : `HardFault: jump to 0x${(a >>> 0).toString(16).toUpperCase()}, which is not a function`);
    return f;
  }
  over(fn: string) {
    this.onOver(fn);
  }

  /** Spends processor time in small chunks so that interrupts and tasks can cut in. */
  *work(cycles: number): Generator<number, void> {
    let left = cycles;
    while (left > 0) {
      const n = Math.max(1, Math.min(left, this.next - this.c));
      this.c += n;
      left -= n;
      if (this.c >= this.next || this.lim === 0) yield 0;
    }
  }
  /** Waits in a loop until a moment in time, as HAL_Delay does. */
  *spin(until: number): Generator<number, void> {
    while (this.c < until) {
      this.c = Math.min(until, Math.max(this.next, this.c + 1));
      if (this.c >= this.next || this.lim === 0) yield 0;
    }
  }

  /* ------------------------------------------------------------ registers */

  private clocked(bus: "apb1" | "apb2", bit: number, name: string): boolean {
    if ((this.rcc[bus] >> bit) & 1) return true;
    const en = `${bus.toUpperCase()}ENR`;
    this.note(`clk${name}`, `${name} has no clock, so this access does nothing. Enable it first in RCC->${en} (bit ${bit})`);
    return false;
  }

  private io(a: number): number {
    const b = a & ~0x3ff;
    const o = a & 0x3ff;
    if (b >= 0x40010800 && b <= 0x40011000) {
      const p = (b - 0x40010800) >> 10;
      if (!this.clocked("apb2", 2 + p, `GPIO${"ABC"[p]}`)) return 0;
      const g = this.gpio[p];
      return o === 0 ? g.crl : o === 4 ? g.crh : o === 8 ? this.idr(p) : o === 12 ? g.odr : 0;
    }
    switch (b) {
      case 0x40021000:
        return o === 0 ? this.rcc.cr : o === 4 ? this.rcc.cfgr : o === 0x14 ? this.rcc.ahb : o === 0x18 ? this.rcc.apb2 : o === 0x1c ? this.rcc.apb1 : o === 0x24 ? this.rcc.csr : (this.rcc.rest[o] ?? 0);
      case 0x40010000:
        return this.clocked("apb2", 0, "AFIO") ? (o >= 8 && o <= 20 ? this.exti.cr[(o - 8) / 4] : (this.afio[o] ?? 0)) : 0;
      case 0x40010400:
        return o === 0 ? this.exti.imr : o === 4 ? this.exti.emr : o === 8 ? this.exti.rtsr : o === 12 ? this.exti.ftsr : o === 0x14 ? this.exti.pr : 0;
      case 0x40000000:
      case 0x40000400:
      case 0x40000800:
        return this.timR((b - 0x40000000) >> 10, o);
      case 0x40012400:
        return this.adcR(o);
      case 0x40013800:
        return this.uartR(o);
      case 0x40022000:
        return this.flashR(o);
      case 0x40003000:
        return o === 4 ? this.iwdg.pr : o === 8 ? this.iwdg.rlr : 0;
      default:
        return this.other.get(a) ?? 0;
    }
  }

  private ioW(a: number, v: number) {
    const b = a & ~0x3ff;
    const o = a & 0x3ff;
    if (b >= 0x40010800 && b <= 0x40011000) return this.gpioW((b - 0x40010800) >> 10, o, v);
    switch (b) {
      case 0x40021000:
        if (o === 0) this.rcc.cr = (v & ~0x02020002) | (v & 1 ? 2 : 0) | (v & 0x10000 ? 0x20000 : 0) | (v & 0x1000000 ? 0x2000000 : 0);
        else if (o === 4) this.rcc.cfgr = (v & ~12) | ((v & 3) << 2);
        else if (o === 0x14) this.rcc.ahb = v;
        else if (o === 0x18) this.rcc.apb2 = v;
        else if (o === 0x1c) this.rcc.apb1 = v;
        else if (o === 0x24) this.rcc.csr = v & (1 << 24) ? 0 : v;
        else this.rcc.rest[o] = v;
        return;
      case 0x40010000:
        if (!this.clocked("apb2", 0, "AFIO")) return;
        if (o >= 8 && o <= 20) this.exti.cr[(o - 8) / 4] = v & 0xffff;
        else this.afio[o] = v;
        return;
      case 0x40010400:
        if (o === 0) this.exti.imr = v;
        else if (o === 4) this.exti.emr = v;
        else if (o === 8) this.exti.rtsr = v;
        else if (o === 12) this.exti.ftsr = v;
        else if (o === 0x10) this.exti.pr |= v & 0xffff;
        else if (o === 0x14) this.exti.pr &= ~v;
        this.irqChanged();
        return;
      case 0x40000000:
      case 0x40000400:
      case 0x40000800:
        return this.timW((b - 0x40000000) >> 10, o, v);
      case 0x40012400:
        return this.adcW(o, v);
      case 0x40013800:
        return this.uartW(o, v);
      case 0x40022000:
        return this.flashW(o, v);
      case 0x40003000:
        return this.iwdgW(o, v);
      case 0x40020000:
        this.note("dma", "DMA is not part of this simulator. The registers keep their values, but nothing is copied");
        break;
      case 0x40005400:
      case 0x40005800:
      case 0x40013000:
      case 0x40003800:
      case 0x40006400:
      case 0x40012c00:
        this.note(`io${b}`, `${{ 0x40005400: "I2C1", 0x40005800: "I2C2", 0x40013000: "SPI1", 0x40003800: "SPI2", 0x40006400: "CAN", 0x40012c00: "TIM1" }[b]} is not part of this simulator. The registers keep their values, but nothing happens`);
        break;
    }
    this.other.set(a, v);
  }

  /* ---- core registers */
  private core(a: number, n: number): number {
    if (a === 0xe0001004) return Math.floor(this.c) >>> 0;
    if (a === 0xe000e010) return this.tick.ctrl;
    if (a === 0xe000e014) return this.tick.load;
    if (a === 0xe000e018) return this.tick.ctrl & 1 ? this.tick.load - Math.floor((this.c - this.tick.start) % (this.tick.load + 1)) : 0;
    if (a >= 0xe000e400 && a < 0xe000e4f0 && n === 1) return (this.prio.get(a - 0xe000e400) ?? 0) << 4;
    return this.other.get(a & ~3) ?? 0;
  }
  private coreW(a: number, v: number, n: number) {
    if (a === 0xe000e010) {
      this.tick.ctrl = v;
      this.tick.start = this.c;
      this.startTick();
    } else if (a === 0xe000e014) this.tick.load = v & 0xffffff;
    else if (a === 0xe000e018) this.tick.start = this.c;
    else if (a >= 0xe000e100 && a < 0xe000e110) for (let i = 0; i < 32; i++) (v >>> i) & 1 && this.enable(((a - 0xe000e100) >> 2) * 32 + i, true);
    else if (a >= 0xe000e180 && a < 0xe000e190) for (let i = 0; i < 32; i++) (v >>> i) & 1 && this.enable(((a - 0xe000e180) >> 2) * 32 + i, false);
    else if (a >= 0xe000e400 && a < 0xe000e4f0 && n === 1) this.prio.set(a - 0xe000e400, (v & 255) >> 4);
    else if (a === 0xe000ed0c && v >>> 16 === 0x5fa && v & 4) throw new ResetChip("software");
    else this.other.set(a & ~3, v);
  }
  startTick() {
    this.off("systick");
    if ((this.tick.ctrl & 1) === 0 || !this.tick.load) return;
    const p = this.tick.load + 1;
    const go = (t: number) => {
      this.at(t + p, "systick", go);
      if (this.tick.ctrl & 2) {
        this.tick.pend = true;
        this.irqChanged();
      }
    };
    this.at(this.tick.start + p, "systick", go);
  }
  enable(n: number, on: boolean) {
    if (on) this.enabled.set(n, 1);
    else this.enabled.delete(n);
    this.irqChanged();
  }

  /* ---- interrupt requests are levels: a flag that is not cleared asks again */
  request(n: number): boolean {
    if (this.soft.has(n)) return true;
    const e = this.exti.pr & this.exti.imr;
    if (n >= 6 && n <= 10) return ((e >> (n - 6)) & 1) === 1;
    if (n === 23) return (e & 0x3e0) !== 0;
    if (n === 40) return (e & 0xfc00) !== 0;
    if (n >= 28 && n <= 30) {
      const t = this.tim[n - 28];
      this.flow(t);
      return (t.sr & t.dier & 1) === 1;
    }
    if (n === 18) return (this.adc.sr & 2) !== 0 && (this.adc.cr1 & 32) !== 0;
    if (n === 37) {
      const u = this.uart;
      return ((u.sr & 0x20) !== 0 && (u.cr1 & 0x20) !== 0) || ((u.cr1 & 0x80) !== 0 && this.c >= u.txe) || ((u.cr1 & 0x40) !== 0 && this.c >= u.busy);
    }
    if (n === -1) return this.tick.pend;
    return false;
  }

  /* ---- GPIO */

  cfg(p: number, i: number) {
    const g = this.gpio[p];
    return ((i < 8 ? g.crl : g.crh) >>> ((i & 7) * 4)) & 15;
  }
  /** Timer channel that can drive a pin. */
  private pwmOf(p: number, i: number): { t: Tim; ch: number } | null {
    if (p === 0 && i < 4) return { t: this.tim[0], ch: i };
    if (p === 0 && (i === 6 || i === 7)) return { t: this.tim[1], ch: i - 6 };
    if (p === 1 && i < 2) return { t: this.tim[1], ch: i + 2 };
    if (p === 1 && i >= 6 && i <= 9) return { t: this.tim[2], ch: i - 6 };
    return null;
  }
  /** Duty cycle and timing when a pin is driven by a timer. */
  pwm(p: number, i: number): { duty: number; hz: number; high: number } | null {
    const c = this.cfg(p, i);
    if ((c & 3) === 0 || c < 8) return null;
    const q = this.pwmOf(p, i);
    if (!q || !q.t.on || !((q.t.ccer >> (q.ch * 4)) & 1)) return null;
    const mode = (q.t.ccmr[q.ch >> 1] >> (q.ch & 1 ? 12 : 4)) & 7;
    if (mode !== 6 && mode !== 7) return null;
    const per = q.t.arr + 1;
    let d = Math.min(1, q.t.ccr[q.ch] / per);
    if (mode === 7) d = 1 - d;
    if ((q.t.ccer >> (q.ch * 4)) & 2) d = 1 - d;
    const hz = HZ / ((q.t.psc + 1) * per);
    return { duty: d, hz, high: d / hz };
  }
  /** Voltage level on a pin: 0, 1, or -1 when nothing defines it. */
  private lv(p: number, i: number): number {
    const c = this.cfg(p, i);
    const ext = this.drive.get(`P${"ABC"[p]}${i}`);
    const odr = (this.gpio[p].odr >> i) & 1;
    if (c & 3) {
      if (c >= 8) return p === 0 && i === 9 ? 1 : -1;
      if (c & 4) return odr ? (ext ?? -1) : 0;
      return odr;
    }
    if (ext !== undefined) return ext;
    return c === 8 ? odr : -1;
  }
  private idr(p: number): number {
    let v = 0;
    for (let i = 0; i < 16; i++) {
      const c = this.cfg(p, i);
      if (c === 0) continue; // analog mode reads as 0
      const l = this.lv(p, i);
      if (l === 1) v |= 1 << i;
      else if (l === -1) {
        if (p === 0 && i === 0 && c === 4) this.note("float", "PA0 is a floating input. With the button open nothing holds the pin, so it reads random values. Use the pull-up mode");
        if (this.random() > 0.5) v |= 1 << i;
      }
    }
    return v;
  }

  private gpioW(p: number, o: number, v: number) {
    if (!this.clocked("apb2", 2 + p, `GPIO${"ABC"[p]}`)) return;
    const g = this.gpio[p];
    if (o === 0) g.crl = v;
    else if (o === 4) g.crh = v;
    else if (o === 12) g.odr = v & 0xffff;
    else if (o === 16) g.odr = (g.odr & ~(v >>> 16)) | (v & 0xffff);
    else if (o === 20) g.odr &= ~v & 0xffff;
    else return;
    this.pins(p);
  }
  pins(p: number) {
    const L = this.level[p];
    for (let i = 0; i < 16; i++) {
      const n = this.lv(p, i);
      const was = L[i];
      if (n === was) continue;
      if (was === 1) this.hi[p][i] += this.c - this.since[p][i];
      this.since[p][i] = this.c;
      L[i] = n;
      if (n >= 0 || was >= 0) this.onPin(`P${"ABC"[p] as "A"}${i}`, n);
      if (((this.exti.cr[i >> 2] >> ((i & 3) * 4)) & 15) !== p) continue;
      const up = n === 1 && was !== 1;
      const dn = n === 0 && was !== 0;
      if ((up && (this.exti.rtsr >> i) & 1) || (dn && (this.exti.ftsr >> i) & 1)) {
        this.exti.pr |= 1 << i;
        this.irqChanged();
      }
    }
  }
  set(pin: PinName, v: number | undefined) {
    if (v === undefined) this.drive.delete(pin);
    else this.drive.set(pin, v);
    this.pins("ABC".indexOf(pin[1]));
  }
  /** Brightness of each LED, averaged since the last call. */
  lamps(): number[] {
    const dt = this.c - this.sampled;
    const out = LEDS.map((d) => {
      const p = "ABC".indexOf(d.pin[1]);
      const i = Number(d.pin.slice(2));
      const w = this.pwm(p, i);
      if (w) return d.low ? 1 - w.duty : w.duty;
      const L = this.level[p][i];
      if (d.low) {
        // lit while the pin is low
        const c = this.cfg(p, i) & 3;
        if (!c) return 0;
      }
      if (dt <= 0) return L === (d.low ? 0 : 1) ? 1 : 0;
      const high = (this.hi[p][i] + (L === 1 ? this.c - this.since[p][i] : 0)) / dt;
      return Math.max(0, Math.min(1, d.low ? (L === -1 ? 0 : 1 - high) : high));
    });
    this.sampled = this.c;
    for (let p = 0; p < 3; p++)
      for (let i = 0; i < 16; i++) {
        this.hi[p][i] = 0;
        this.since[p][i] = this.c;
      }
    return out;
  }
  extiIrq = (i: number) => LINES[i];

  /* ---- timers */

  /** Works out how often a running timer has started over since we last looked. */
  private flow(t: Tim) {
    if (!t.on) return;
    const per = (t.psc + 1) * (t.arr + 1);
    const n = Math.floor((this.c - t.base) / per);
    if (n > t.seen) {
      t.seen = n;
      t.sr |= 1;
      if (t.cr1 & 8) {
        t.on = false;
        t.cr1 &= ~1;
        t.cnt = 0;
      }
    }
  }
  private rebase(t: Tim) {
    if (t.on) {
      const cnt = Math.min(t.arr, t.cnt);
      t.base = this.c - cnt * (t.psc + 1);
      t.seen = 0;
    }
    this.plan(t);
  }
  private plan(t: Tim) {
    this.off(`tim${t.n}`);
    if (!t.on || !(t.dier & 1) || t.arr === 0) return;
    const per = (t.psc + 1) * (t.arr + 1);
    if (per < 200) this.note(`fast${t.n}`, `TIM${t.n} asks for an interrupt every ${per} cycles. The processor cannot keep up with that`);
    const go = () => {
      this.flow(t);
      this.irqChanged();
      if (t.on) this.at(t.base + (t.seen + 1) * per, `tim${t.n}`, go);
    };
    this.at(t.base + (t.seen + 1) * per, `tim${t.n}`, go);
  }
  private count(t: Tim) {
    return t.on ? Math.floor((this.c - t.base) / (t.psc + 1)) % (t.arr + 1) : t.cnt;
  }
  private timR(i: number, o: number): number {
    if (!this.clocked("apb1", i, `TIM${i + 2}`)) return 0;
    const t = this.tim[i];
    this.flow(t);
    switch (o) {
      case 0:
        return t.cr1;
      case 0x0c:
        return t.dier;
      case 0x10:
        return t.sr;
      case 0x18:
        return t.ccmr[0];
      case 0x1c:
        return t.ccmr[1];
      case 0x20:
        return t.ccer;
      case 0x24:
        return this.count(t);
      case 0x28:
        return t.psc;
      case 0x2c:
        return t.arr;
      case 0x34:
      case 0x38:
      case 0x3c:
      case 0x40:
        return t.ccr[(o - 0x34) >> 2];
      default:
        return t.misc[o] ?? 0;
    }
  }
  private timW(i: number, o: number, v: number) {
    if (!this.clocked("apb1", i, `TIM${i + 2}`)) return;
    const t = this.tim[i];
    this.flow(t);
    t.cnt = this.count(t);
    switch (o) {
      case 0:
        t.cr1 = v;
        t.on = (v & 1) === 1;
        return this.rebase(t);
      case 0x0c:
        t.dier = v;
        if (v & 0x1e) this.note(`cc${i}`, `Capture and compare interrupts of TIM${i + 2} are not simulated. The update interrupt and PWM are`);
        this.plan(t);
        return this.irqChanged();
      case 0x10:
        t.sr &= v;
        return this.irqChanged();
      case 0x14:
        if (v & 1) {
          t.cnt = 0;
          t.sr |= 1;
          this.rebase(t);
          this.irqChanged();
        }
        return;
      case 0x18:
        t.ccmr[0] = v;
        return;
      case 0x1c:
        t.ccmr[1] = v;
        return;
      case 0x20:
        t.ccer = v;
        return;
      case 0x24:
        t.cnt = v & 0xffff;
        return this.rebase(t);
      case 0x28:
        t.psc = v & 0xffff;
        return this.rebase(t);
      case 0x2c:
        t.arr = v & 0xffff;
        if (v > 0xffff) this.note(`arr${i}`, `ARR of TIM${i + 2} has 16 bits, so ${v} becomes ${v & 0xffff}`);
        return this.rebase(t);
      case 0x34:
      case 0x38:
      case 0x3c:
      case 0x40:
        t.ccr[(o - 0x34) >> 2] = v & 0xffff;
        return;
      default:
        t.misc[o] = v;
        if (o === 8 && v & 7) this.note(`smcr${i}`, "Encoder and slave modes of the timers are not simulated");
    }
  }

  /* ---- ADC */

  sample(ch: number): number {
    const pin = ch < 8 ? `PA${ch}` : ch === 8 ? "PB0" : ch === 9 ? "PB1" : "";
    const v = ch === 16 ? 1.43 - (this.volts.get("PA2")! * 100 - 50 - 25) * 0.0043 : ch === 17 ? 1.2 : (this.volts.get(pin) ?? this.random() * 0.4);
    const noise = (this.random() + this.random() - 1) * 2.2;
    return Math.max(0, Math.min(4095, Math.round((v / 3.3) * 4096 + noise)));
  }
  convTime(ch: number) {
    const s = ch < 10 ? (this.adc.smpr2 >> (ch * 3)) & 7 : (this.adc.smpr1 >> ((ch - 10) * 3)) & 7;
    return ([1.5, 7.5, 13.5, 28.5, 41.5, 55.5, 71.5, 239.5][s] + 12.5) * 6;
  }
  private convert() {
    const ch = this.adc.sqr3 & 31;
    this.at(this.c + this.convTime(ch), "adc", () => {
      this.adc.dr = this.sample(ch);
      this.adc.sr |= 2;
      this.irqChanged();
      if (this.adc.cr2 & 2) this.convert();
    });
  }
  private adcR(o: number): number {
    if (!this.clocked("apb2", 9, "ADC1")) return 0;
    const a = this.adc;
    if (o === 0x4c) {
      a.sr &= ~2;
      return a.dr;
    }
    return o === 0 ? a.sr : o === 4 ? a.cr1 : o === 8 ? a.cr2 : o === 12 ? a.smpr1 : o === 16 ? a.smpr2 : o === 0x2c ? a.sqr1 : o === 0x34 ? a.sqr3 : (a.misc[o] ?? 0);
  }
  private adcW(o: number, v: number) {
    if (!this.clocked("apb2", 9, "ADC1")) return;
    const a = this.adc;
    if (o === 0) a.sr &= v;
    else if (o === 4) a.cr1 = v;
    else if (o === 8) {
      const old = a.cr2;
      a.cr2 = v & ~0x40000c; // calibration and start bits clear themselves
      const start = (v & 0x400000 && v & 0x100000) || (v & 1 && old & 1 && (v & ~1) === (old & ~1));
      if (start) this.convert();
      else if (v & 0x400000 && !(v & 0x100000)) this.note("exttrig", "SWSTART has no effect while EXTTRIG is 0. Set both bits in ADC1->CR2");
    } else if (o === 12) a.smpr1 = v;
    else if (o === 16) a.smpr2 = v;
    else if (o === 0x2c) a.sqr1 = v;
    else if (o === 0x34) a.sqr3 = v;
    else a.misc[o] = v;
  }

  /* ---- USART1 */

  private uartR(o: number): number {
    if (!this.clocked("apb2", 14, "USART1")) return 0;
    const u = this.uart;
    if (o === 0) return (u.sr & 0x28) | (this.c >= u.txe ? 0x80 : 0) | (this.c >= u.busy ? 0x40 : 0);
    if (o === 4) {
      u.sr &= ~0x28;
      return u.dr;
    }
    return o === 8 ? u.brr : o === 12 ? u.cr1 : o === 16 ? u.cr2 : o === 20 ? u.cr3 : 0;
  }
  private uartW(o: number, v: number) {
    if (!this.clocked("apb2", 14, "USART1")) return;
    const u = this.uart;
    if (o === 0) u.sr &= v;
    else if (o === 8) u.brr = v & 0xffff;
    else if (o === 12) {
      u.cr1 = v;
      this.irqChanged();
      this.feed();
    } else if (o === 16) u.cr2 = v;
    else if (o === 20) u.cr3 = v;
    else if (o === 4) {
      if ((u.cr1 & 0x2008) !== 0x2008) return this.note("uart", "USART1 is not switched on. Set UE and TE in USART1->CR1 before sending");
      if (u.brr < 16) return this.note("brr", "USART1->BRR is not set, so there is no baud rate. For 115200 baud write 625");
      if (this.cfg(0, 9) < 8 || !(this.cfg(0, 9) & 3)) return this.note("pa9", "PA9 is not in alternate function mode, so USART1 cannot reach the pin. Set it to alternate push-pull (0xB)");
      const start = Math.max(this.c, u.busy);
      u.txe = start;
      u.busy = start + 10 * u.brr;
      const off = Math.abs(u.brr / 625 - 1) > 0.03;
      if (off) this.note("baud", `The serial monitor listens at 115200 baud, but USART1 sends at ${Math.round(HZ / u.brr).toLocaleString("en-US")}. That is why the text is unreadable`);
      const ch = off ? "\ufffd" : String.fromCharCode(v & 255);
      this.at(u.busy, `tx${u.busy}`, () => {
        this.onChar(ch);
        this.irqChanged();
      });
      if (u.cr1 & 0x80 && start > this.c) this.at(start, "txe", () => this.irqChanged());
    }
  }
  /** Bytes typed into the serial monitor. */
  receive(s: string) {
    for (const c of s) this.uart.rx.push(c.charCodeAt(0) & 255);
    this.feed();
  }
  private feed() {
    const u = this.uart;
    if (!u.rx.length || (u.cr1 & 0x2004) !== 0x2004 || !u.brr || this.ev.some((e) => e.key === "rx")) return;
    this.at(this.c + 10 * u.brr, "rx", () => {
      this.arrive(u.rx.shift()!);
      this.feed();
    });
  }
  /** One byte has come in on PA10. The receiver holds a single byte. */
  private arrive(b: number) {
    const u = this.uart;
    if (u.sr & 0x20) {
      u.sr |= 8;
      if (this.stalled) this.lostRx++;
      this.note("ore", "A received byte was lost, because the one before it had not been read yet (overrun)");
    } else {
      u.dr = b;
      u.sr |= 0x20;
    }
    this.irqChanged();
  }
  /** Another device that keeps sending 0, 1, 2, ... whether or not anybody listens. */
  stream(perSecond: number) {
    this.off("ext");
    if (perSecond <= 0) return;
    const p = HZ / Math.min(11520, perSecond);
    let x = 0;
    const go = (t: number) => {
      this.at(t + p, "ext", go);
      if ((this.uart.cr1 & 0x2004) === 0x2004) this.arrive(x & 255);
      x++;
    };
    this.at(this.c + p, "ext", go);
  }

  /* ---- flash controller (FPEC) */

  private flashR(o: number): number {
    const f = this.fl;
    return o === 0 ? f.acr : o === 0x0c ? f.sr | (f.busy > this.c ? 1 : 0) : o === 0x10 ? f.cr | (f.lock ? 0x80 : 0) : o === 0x14 ? f.ar : 0;
  }
  private flashW(o: number, v: number) {
    const f = this.fl;
    if (o === 0) f.acr = v & 0x3f;
    else if (o === 4) {
      if (!f.lock) return;
      if (!f.dead && f.key === 0 && v === 0x45670123) f.key = 1;
      else if (!f.dead && f.key === 1 && v === 0xcdef89ab) (f.lock = false), (f.key = 0);
      else {
        f.dead = true;
        this.note("fkey", "Wrong key in FLASH->KEYR. The flash controller stays locked until the next reset. First 0x45670123, then 0xCDEF89AB");
      }
    } else if (o === 0x0c) f.sr &= ~(v & 0x34);
    else if (o === 0x14) f.ar = v;
    else if (o === 0x10) {
      if (f.lock) return this.note("flock", "FLASH->CR is locked, so this has no effect. Write the two keys to FLASH->KEYR first, or call HAL_FLASH_Unlock()");
      f.cr = v & 0x1637;
      if (v & 0x80) f.lock = true;
      else if (v & 0x40) {
        if (v & 4) throw new Fault("This would erase the whole flash, including the program that is running. Erase single pages instead");
        if (v & 2) this.erasePage(f.ar - FLASH0);
      }
    }
  }
  private erasePage(off: number) {
    const page = off >> 10;
    if (off < 0 || page >= PAGES) throw new Fault(`HardFault: 0x${((off + FLASH0) >>> 0).toString(16).toUpperCase()} is not a flash page of this chip. Pages go from 0x08000000 to 0x0800FC00`);
    if (page < this.progPages) throw new Fault(`Page ${page} holds your program, and it has just been erased. The chip cannot run any more. This program uses pages 0 to ${this.progPages - 1}, so save data behind them, best at the very end (0x0800FC00)`);
    const d = this.chip.data;
    this.chip.wear[page]++;
    this.onErase(page);
    this.operate(
      ERASE,
      () => d.fill(255, page * 1024, page * 1024 + 1024),
      () => {
        // an interrupted erase leaves some bits behind
        for (let i = page * 1024; i < page * 1024 + 1024; i++) d[i] |= Math.floor(this.random() * 256);
      },
    );
  }
  private program(f: number, v: number, n: number) {
    const at = `0x${(f + FLASH0).toString(16).toUpperCase().padStart(8, "0")}`;
    if (this.fl.lock || !(this.fl.cr & 1)) throw new Fault(`HardFault: write to flash at ${at}. Constants and text in quotes cannot be changed. To save data, unlock the flash and set the PG bit first`);
    if (n !== 2) throw new Fault(`HardFault: this flash can only be written 16 bits at a time, but the code writes ${n * 8} bits to ${at}. Use a uint16_t pointer or HAL_FLASH_Program()`);
    if (f & 1) throw new Fault(`HardFault: ${at} is an odd address. Flash is written in half-words`);
    const old = this.rom.getUint16(f, true);
    v &= 0xffff;
    if (old !== 0xffff && v !== 0) {
      this.fl.sr |= 4;
      this.note(`pgerr${f >> 10}`, `${at} was not erased, so the write did nothing (PGERR). Erase page ${f >> 10} first. Bits can only go from 1 to 0`);
      return;
    }
    if (f >> 10 < this.progPages) throw new Fault(`HardFault: ${at} belongs to your program (pages 0 to ${this.progPages - 1})`);
    this.operate(
      PROGRAM,
      () => this.rom.setUint16(f, v, true),
      () => this.rom.setUint16(f, v | Math.floor(this.random() * 65536), true),
    );
  }
  /** Starts a write or erase. Code in flash stops here until it is finished; code in SRAM goes on. */
  private operate(cycles: number, done: () => void, torn: () => void) {
    const f = this.fl;
    if (f.busy > this.c) this.stall();
    if (this.cut) {
      this.cut = false;
      this.c += cycles / 2;
      torn();
      this.chip.v++;
      throw new ResetChip("power");
    }
    done();
    this.chip.v++;
    f.sr |= 0x20;
    f.busy = this.c + cycles;
    f.counted = false;
    const ram = this.ramCode(this.l) && !this.fromFlash;
    this.fromFlash = false;
    if (!ram) return this.stall();
    if (this.crit || this.primask) {
      // ticks are lost here as well, because the tick interrupt is masked
      this.onStall(this.c, f.busy, true);
      f.counted = true;
    }
    this.at(f.busy, "flash", () => this.irqChanged());
  }
  /** The next instruction is in flash, and flash does not answer. Only the hardware around the processor goes on. */
  stall() {
    const a = this.c;
    const b = this.fl.busy;
    if (b <= a) return;
    this.onStall(a, b, !this.fl.counted);
    this.stalled = true;
    try {
      while (this.ev.length && this.ev[0].t <= b) {
        const e = this.ev.shift()!;
        this.c = Math.max(this.c, e.t);
        e.fn(e.t);
      }
    } finally {
      this.stalled = false;
    }
    this.c = Math.max(this.c, b);
    this.onThaw(a, this.c, b - a > PROGRAM * 2);
    this.yieldNow();
  }
  get vtorInRam() {
    return (this.other.get(0xe000ed08 | 0) ?? 0) >= RAM0;
  }

  /* ---- independent watchdog */

  private iwdgW(o: number, v: number) {
    const w = this.iwdg;
    if (o === 0) {
      if (v === 0x5555) w.open = true;
      else if (v === 0xcccc) (w.on = true), (w.open = false), this.kick();
      else if (v === 0xaaaa) (w.open = false), this.kick();
    } else if (!w.open) this.note("iwdg", "The watchdog settings are locked. Write 0x5555 to IWDG->KR first");
    else if (o === 4) w.pr = v & 7;
    else if (o === 8) w.rlr = v & 0xfff;
  }
  kick() {
    const w = this.iwdg;
    if (!w.on) return;
    const s = ((w.rlr + 1) * 4 * 2 ** Math.min(6, w.pr)) / 40000;
    this.at(this.c + s * HZ, "iwdg", () => {
      throw new ResetChip("watchdog");
    });
  }
}
