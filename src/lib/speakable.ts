const LINE = 118;

/** Breaks a long sentence at the punctuation nearest its middle, so a caption stays within two lines. */
function clauses(s: string): string[] {
  if (s.length <= LINE) return [s];
  const mid = s.length / 2;
  let cut = -1;
  for (const m of s.matchAll(/[,:;] (?!\d)/g)) {
    if (m.index < 22 || s.length - m.index < 22) continue;
    if (cut < 0 || Math.abs(m.index - mid) < Math.abs(cut - mid)) cut = m.index;
  }
  return cut < 0 ? [s] : [...clauses(s.slice(0, cut + 1)), ...clauses(s.slice(cut + 2))];
}

/** Splits a narration into caption lines. Each one is short enough for every speech engine. */
export const sentences = (text: string): string[] =>
  text
    .replace(/\s+/g, " ")
    .split(/(?<=[.?!][”"]?) (?=[A-Z0-9“"])/)
    .filter(Boolean)
    .flatMap(clauses);

const spell = (s: string) => s.split("").join(" ");

/** Names that a voice would mispronounce, longest first. */
const WORDS: [RegExp, string][] = [
  [/\bSTM32F103C8T6\b/g, "S T M 32 F 1 0 3 C 8 T 6"],
  [/\bSTM32G4\b/g, "S T M 32 G 4"],
  [/\bSTM32\b/g, "S T M 32"],
  [/\bST-LINK\b/g, "S T link"],
  [/\bCortex-M3\b/g, "Cortex M 3"],
  [/\bCortex-M\b/g, "Cortex M"],
  [/\bThumb-2\b/g, "Thumb 2"],
  [/\bNVIC_EnableIRQ\b/g, "N vic enable I R Q"],
  [/\bSystemClock_Config\b/g, "system clock config"],
  [/\bSystemInit\b/g, "system init"],
  [/\bDefault_Handler\b/g, "default handler"],
  [/\bHAL_Delay\b/g, "hal delay"],
  [/\bHAL_GetTick\b/g, "hal get tick"],
  [/\barm-none-eabi-gcc\b/g, "arm none E A B I, G C C"],
  [/\bsnprintf\b/g, "S N print F"],
  [/\bprintf\b/g, "print F"],
  [/\bFreeRTOS\b/g, "free R T O S"],
  [/\bRTOS\b/g, "R T O S"],
  [/\bportYIELD_FROM_ISR\b/g, "port yield from I S R"],
  [/\bFromISR\b/g, "from I S R"],
  [/\bK_NO_WAIT\b/g, "K no wait"],
  [/\bK_FOREVER\b/g, "K forever"],
  [/\bk_msgq_put\b/g, "K message queue put"],
  [/\bprj\.conf\b/g, "project conf"],
  [/\bstore\.c\b/g, "store C"],
  [/\bAN2594\b/g, "A N 25 94"],
  [/\bNVS\b/g, "N V S"],
  [/\bCPI\b/g, "C P I"],
  [/\bCYCCNT\b/g, "cycle count"],
  [/\bFRAM\b/g, "F ram"],
  [/\bEEPROM\b/g, "E E prom"],
  [/\bPGERR\b/g, "P G error"],
  [/\bPREPARE\b/g, "prepare"],
  [/\bLittleFS\b/g, "little F S"],
  [/\bSSD\b/g, "S S D"],
  [/\bapp\.overlay\b/g, "app overlay"],
  [/\bzephyr\.elf\b/g, "zephyr dot elf"],
  [/\bmain\.c\b/g, "main C"],
  [/\bCMakeLists\b/g, "C make lists"],
  [/\bCONFIG\b/g, "config"],
  [/\bKconfig\b/g, "K config"],
  [/\bdevicetree\b/gi, "device tree"],
  [/\bled_red\b/g, "led red"],
  [/\bled0\b/g, "led zero"],
  [/\bmain\(\)/g, "main"],
  [/\bint count = 10\b/g, "int count equals 10"],
  [/\bC\+\+/g, "C plus plus"],
  [/\b8N1\b/g, "8 N 1"],
  [/\bUSART(\d)\b/g, "you-sart $1"],
  [/\bUSART\b/g, "you-sart"],
  [/\bUART\b/g, "you-art"],
  [/\bNVIC\b/g, "N vic"],
  [/\bSRAM\b/g, "S ram"],
  [/\bGPIO\b/g, "G P I O"],
  [/\bGPIOC\b/g, "G P I O C"],
  [/\bMOSI\b/g, "mossy"],
  [/\bMISO\b/g, "meeso"],
  [/\bHAL\b/g, "hal"],
  [/\bCAN\b/g, "can"],
  [/\bSysTick\b/g, "sis tick"],
  [/\bCubeMX\b/g, "cube M X"],
  [/\bBOOT0\b/g, "boot zero"],
  [/\bBOOT1\b/g, "boot one"],
  [/\bEXTI0\b/g, "exty zero"],
  [/\bEXTI\b/g, "exty"],
  [/\bRCC\b/g, "R C C"],
  [/\bAPB([12])\b/g, "A P B $1"],
  [/\bP([ABC])(\d{1,2})\b/g, "P $1 $2"],
  [/\bFFFFFFF9\b/g, "F F F F F F F 9"],
  [/\.ld\b/g, "dot L D"],
];

const LETTERS =
  /\b(ODR|IDR|BSRR|CRH|CRL|ARR|PSC|CCR|CNT|BRR|HSE|HSI|PLL|AHB|DMA|ADC|SPI|PWM|LED|LEDs|LR|SP|PC|USB|AFIO|ELF|BIN|ST|FF|MX|D0|6B|0C|NXP|PCs|ISR)\b/g;

const UNITS: [RegExp, string][] = [
  [/(\d) ?MHz\b/g, "$1 megahertz"],
  [/(\d) ?kHz\b/g, "$1 kilohertz"],
  [/(\d) ?KB\b/g, "$1 kilobytes"],
  [/(\d) ?mm\b/g, "$1 millimetres"],
  [/(\d) ?mA\b/g, "$1 milliamps"],
  [/(\d) ?°C/g, "$1 degrees Celsius"],
  [/(\d) ?V\b/g, "$1 volts"],
];

/** Turns caption text into something a speech engine reads naturally. */
export function speakable(text: string): string {
  let s = text;
  s = s.replace(/0x([0-9A-F]{1,8})(?: ([0-9A-F]{4}))?/g, (_, a: string, b?: string) => `hex ${spell(a)}${b ? `, ${spell(b)}` : ""}`);
  // code in quiz questions
  s = s
    .replace(/`/g, "")
    .replace(/->/g, " ")
    .replace(/<</g, "shifted left by")
    .replace(/ = /g, " equals ")
    .replace(/×/g, "times")
    .replace(/÷/g, "divided by")
    .replace(/[−–](?=\d)/g, " to ")
    .replace(/(\d) ?µs\b/g, "$1 microseconds")
    .replace(/(\d) ?ms\b/g, "$1 milliseconds")
    .replace(/(\d) ?ns\b/g, "$1 nanoseconds")
    .replace(/(\d) ?kΩ/g, "$1 kilo-ohms");
  for (const [re, to] of WORDS) s = s.replace(re, to);
  for (const [re, to] of UNITS) s = s.replace(re, to);
  s = s.replace(LETTERS, (w) => (w.endsWith("s") ? `${spell(w.slice(0, -1))}s` : spell(w)));
  return s.replace(/(\d),(?=\d{3}\b)/g, "$1").replace(/[“”]/g, '"');
}
