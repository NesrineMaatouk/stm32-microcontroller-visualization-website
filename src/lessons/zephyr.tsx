import { Board, Box, Chip, Cyl, Led, Packet, Panel, Silk, Tag, Trace, loop, span, type Mat } from "../iso/kit";
import { Lanes, Slots, planTasks } from "./freertos";
import type { Lesson, SceneProps, Vars } from "./types";

/* ------------------------------------------------------------------ 1. what is Zephyr */

const LAYERS: [string, Mat, string][] = [
  ["Hardware", "off", "STM32, nRF, ESP32"],
  ["Devicetree", "flash", "what is connected"],
  ["Drivers", "periph", "GPIO, I²C, ADC"],
  ["Kernel", "bus", "threads, queues"],
  ["Services", "sram", "logging, USB, network"],
  ["Your app", "time", "main.c"],
];

function IntroScene({ s, t }: SceneProps) {
  const k = loop(t, 5);
  if (s === 2)
    return (
      <>
        <Box x={-90} y={-150} w={180} d={110} h={26} m="time" label="main.c" sub="unchanged" size={24} subSize={17} shadow />
        {["Blue Pill", "Nucleo", "nRF52"].map((n, i) => {
          const on = Math.floor(t / 1.5) % 3 === i;
          return (
            <g key={n}>
              <Trace pts={[[0, -40, 6], [0, 0, 6], [-240 + i * 210 + 80, 0, 6], [-240 + i * 210 + 80, 40, 6]]} c={on ? "var(--m-bus)" : "var(--m-off)"} w={5} casing flow={on ? 1.4 : 0} />
              <Board x={-240 + i * 210} y={40} w={170} d={120} h={10} m={i === 1 ? "paper" : i === 2 ? "time" : "board"} holes={false} />
              <Chip x={-210 + i * 210} y={62} z={10} w={66} d={66} h={9} pins={6} label={["F103", "F446", "nRF"][i]} size={15} dot={false} />
              <Led x={-95 + i * 210} y={74} z={10} on={on && k * 10 % 2 < 1} c={(["green", "red", "yellow"] as const)[i]} r={7} />
              <Silk x={-160 + i * 210} y={180} text={n} size={18} c="var(--ink)" />
            </g>
          );
        })}
      </>
    );
  if (s === 3)
    return (
      <>
        <Box x={-288} y={-110} w={578} d={210} h={14} m="paper" shadow side="my_app" sideSize={18} />
        {([["src/main.c", "your code", "time"], ["prj.conf", "which features", "sram"], ["app.overlay", "extra hardware", "flash"], ["CMakeLists.txt", "how to build", "off"]] as [string, string, Mat][]).map(([n, u, m], i) => (
          <Box key={n} x={-276 + i * 140} y={-90} z={14} w={132} d={160} h={Math.floor(t / 1.3) % 4 === i ? 34 : 16} m={m} label={n} sub={u} size={14.5} subSize={13.5} mono hot={Math.floor(t / 1.3) % 4 === i} />
        ))}
      </>
    );
  if (s === 4) {
    const st = ["Kconfig", "devicetree", "compile", "zephyr.elf"];
    const at = Math.min(4, Math.floor(k * 6));
    return (
      <>
        <Board x={-330} y={-80} w={450} d={150} h={12} name="west build" />
        {st.map((n, i) => (
          <g key={n}>
            <Box x={-314 + i * 108} y={-52} z={12} w={96} d={80} h={at === i ? 30 : 14} m={at > i || at === i ? COLS[i] : "off"} label={n} size={15.5} hot={at === i} ms={260} />
            {i < 3 && <Trace pts={[[-218 + i * 108, -12], [-206 + i * 108, -12]]} z={12} c="var(--m-bus)" w={5} />}
          </g>
        ))}
        <Trace pts={[[106, -12, 14], [180, -12, 14]]} c={at >= 4 ? "var(--m-bus)" : "var(--m-off)"} w={6} casing flow={at >= 4 ? 2 : 0} />
        <Board x={180} y={-70} w={150} d={130} h={10} holes={false} />
        <Chip x={208} y={-48} z={10} w={76} d={76} h={10} pins={6} label="F103" size={17} dot={false} />
        <Led x={310} y={40} z={10} on={at >= 4 && k > 0.8} c="green" r={7} />
        <Tag at={[150, -12, 14]} dx={-90} dy={84} text="west flash" mono anchor="middle" />
      </>
    );
  }
  if (s === 5) {
    const at = Math.floor(k * 7);
    return (
      <>
        <Board x={-300} y={-90} w={600} d={180} h={12} name="after reset" />
        {([["clocks", "drivers start", "off"], ["kernel", "ready", "bus"], ["main", "priority 0", "time"], ["your threads", "K_THREAD_DEFINE", "sram"]] as [string, string, Mat][]).map(([n, u, m], i) => (
          <g key={n}>
            <Box x={-284 + i * 146} y={-56} z={12} w={130} d={104} h={at >= i ? 26 : 8} m={at >= i ? m : "off"} label={n} sub={u} size={18} subSize={13} hot={at === i} />
            {i < 3 && <Trace pts={[[-154 + i * 146, -4], [-138 + i * 146, -4]]} z={12} c="var(--m-bus)" w={5} />}
          </g>
        ))}
        {at >= 5 && <Tag at={[74, -56, 38]} dx={0} dy={-40} text="main may return" sub="the other threads carry on" />}
      </>
    );
  }
  if (s >= 6)
    return (
      <>
        {(
          [
            ["FreeRTOS", -250, [["kernel", "bus"], ["your drivers", "periph"], ["your app", "time"]]],
            ["Zephyr", 60, LAYERS.slice(1).map((l) => [l[0].toLowerCase(), l[1]])],
          ] as [string, number, [string, Mat][]][]
        ).map(([n, x, ls]) => (
          <g key={n}>
            <Box x={x} y={-80} w={200} d={150} h={12} m="paper" shadow side={n} sideSize={18} />
            {ls.map(([q, m], i) => (
              <Box key={q} x={x + 12} y={-68} z={12 + i * 34} w={176} d={126} h={31} m={m} side={q} sideSize={18} label={i === ls.length - 1 ? n : undefined} size={20} />
            ))}
          </g>
        ))}
        <Tag at={[-50, -80, 60]} dx={0} dy={-90} text="about 6 to 10 KB" sub="you add the rest" anchor="middle" />
        <Tag at={[248, 40, 130]} dx={64} dy={-40} text="from about 15 KB" sub="drivers included" />
      </>
    );
  const at = Math.floor(t / 1.1) % 6;
  return (
    <>
      <Box x={-140} y={-100} w={260} d={200} h={10} m="paper" shadow />
      {LAYERS.map(([n, m, u], i) => (
        <Box key={n} x={-130 + (at === i ? 16 : 0)} y={-90} z={10 + i * 42} w={240} d={180} h={38} m={m} side={n} sideSize={20} right={u} rightSize={15} hot={at === i} label={i === 5 ? "Zephyr" : undefined} size={34} ms={320} />
      ))}
    </>
  );
}
const COLS: Mat[] = ["sram", "flash", "bus", "time"];

const intro: Lesson = {
  id: "zephyr-intro",
  title: "What is Zephyr?",
  intro: "FreeRTOS gives you a scheduler. Zephyr gives you a scheduler, drivers, logging, a network stack and a build system. See how the parts fit together.",
  minutes: 7,
  Scene: IntroScene,
  steps: [
    { title: "More than a kernel", short: "Layers", p: ["**Zephyr** is a complete open-source operating system for small devices, hosted by the Linux Foundation. The kernel is only one of its layers.", "Drivers for GPIO, I²C, ADC and hundreds of sensors are included, and they look the same on every chip."] },
    { title: "One program, many boards", short: "Portable", p: ["Your code never says “PC13”. It asks for “the LED”, and a description of the board supplies the pin.", "So the same `main.c` runs on a Blue Pill, on a Nucleo or on a chip from another maker. You only change the name of the board."], code: { reg: "west build -b stm32_min_dev@blue\nwest build -b nucleo_f446re\nwest build -b nrf52840dk/nrf52840" } },
    { title: "Four files make a project", short: "Files", p: ["`src/main.c` is your code. `prj.conf` switches features on. `app.overlay` describes hardware you added. `CMakeLists.txt` tells the build system what to compile.", "The next two lessons are about the two files that are new for most people."], code: { reg: "# CMakeLists.txt\ncmake_minimum_required(VERSION 3.20.0)\nfind_package(Zephyr REQUIRED\n  HINTS $ENV{ZEPHYR_BASE})\nproject(my_app)\ntarget_sources(app PRIVATE src/main.c)" } },
    { title: "West builds and flashes", short: "West", p: ["**west** is Zephyr's command-line tool. It downloads the source code, builds your project and writes it to the board.", "In older versions this board was called `stm32_min_dev_blue`. If a build behaves strangely after a change, add `-p` to start from scratch."], code: { reg: "west build -b stm32_min_dev@blue -p\nwest flash\nwest debug" } },
    { title: "main is a thread", short: "Boot", p: ["You never start the scheduler. It is already running when `main()` begins, and `main()` is an ordinary thread with priority 0.", "It may even return. The other threads carry on. Many programs use it only to set things up."], code: { reg: "int main(void)\n{\n  setup();\n  return 0;  // that's fine here\n}" }, lab: "zephyr-blinky" },
    { title: "FreeRTOS or Zephyr?", short: "Compare", p: ["**FreeRTOS** is small, easy to add to a CubeMX project, and leaves everything else to you. It suits small chips and teams that know their hardware well.", "**Zephyr** takes longer to learn but brings drivers, networking and updates. It pays off when a product has to run on several boards or talk to the internet."] },
  ],
  quiz: { q: "What happens in Zephyr when `main()` returns?", a: ["The chip resets", "The main thread ends and the others carry on", "The scheduler starts"], ok: 1, why: "The kernel is running before main() begins. main() is just one thread, and it is allowed to finish." },
};

/* ------------------------------------------------------------------ 2. devicetree */

const ALIAS: { a: string; label: string; pin: string; port: string; low: boolean; c: "green" | "red" | "yellow" }[] = [
  { a: "led0", label: "green_led", pin: "PC13", port: "gpioc 13", low: true, c: "green" },
  { a: "led-red", label: "red_led", pin: "PB12", port: "gpiob 12", low: false, c: "red" },
  { a: "led-yellow", label: "yellow_led", pin: "PB13", port: "gpiob 13", low: false, c: "yellow" },
];

function TreeScene({ s, t, v }: SceneProps) {
  const pick = s === 6 ? v.alias : s === 3 ? 1 : 0;
  const A = ALIAS[pick];
  const k = loop(t, 4);
  const on = k < 0.5;
  const hot = (n: string) => (s === 1 ? false : s === 2 ? ["leds", "led", "aliases"][Math.floor(t / 1.6) % 3] === n : s >= 4 ? true : n === "led");
  const lvl = s === 5 ? (on ? (A.low ? 0 : 1) : A.low ? 1 : 0) : 0;
  return (
    <>
      <Board x={-330} y={-150} w={420} d={300} h={12} name="devicetree" />
      <Box x={-314} y={-40} z={12} w={64} d={70} h={16} m="core" label="/" size={30} mono />
      {([["soc", -130], ["leds", -40], ["aliases", 50]] as [string, number][]).map(([n, y]) => (
        <g key={n}>
          <Trace pts={[[-250, -4], [-226, -4], [-226, y + 34], [-204, y + 34]]} z={12} c={hot(n) ? "var(--m-bus)" : "var(--trace)"} w={4} />
          <Box x={-204} y={y} z={12} w={116} d={70} h={hot(n) && s === 2 ? 28 : 15} m={n === "soc" ? "off" : n === "leds" ? "flash" : "bus"} label={n} size={20} mono hot={hot(n) && s === 2} />
        </g>
      ))}
      <Trace pts={[[-88, -96], [-62, -96]]} z={12} w={4} />
      <Box x={-62} y={-130} z={12} w={136} d={66} h={14} m="off" label="gpioa…c" sub="from the chip" size={17} subSize={14} mono />
      <Trace pts={[[-88, -6], [-62, -6]]} z={12} c={hot("led") ? "var(--m-bus)" : "var(--trace)"} w={4} flow={s >= 4 ? 1 : 0} />
      <Box x={-62} y={-42} z={12} w={136} d={72} h={hot("led") ? 28 : 15} m={s === 3 ? "time" : "flash"} label={A.label} sub={`<&${A.port}>`} size={16.5} subSize={14} mono hot={hot("led")} from={s === 3 ? [-62, -42, 120] : undefined} />
      <Trace pts={[[-88, 84], [6, 84], [6, 32]]} z={12} c={hot("aliases") ? "var(--m-bus)" : "var(--trace)"} w={4} flow={s >= 4 ? 1 : 0} />
      <Silk x={-40} y={102} z={12} text={A.a} size={17} mono />
      {s === 1 && <Tag at={[-282, -40, 30]} dx={-20} dy={-50} text="a tree of nodes" sub="text, not code" anchor="middle" />}
      {s === 3 && <Tag at={[74, -42, 40]} dx={30} dy={-60} text="app.overlay" sub="adds this node" mono />}
      <Board x={150} y={-90} w={170} d={190} h={10} holes={false} />
      <Chip x={176} y={-66} z={10} w={80} d={80} h={10} pins={7} label="F103" size={17} dot={false} />
      <Led x={284} y={60} z={10} on={s >= 4 && on} c={A.c} r={11} />
      <Silk x={214} y={62} z={10} text={A.pin} size={20} mono />
      <Trace pts={[[74, -6, 14], [150, -6, 14]]} c={s >= 4 ? "var(--m-bus)" : "var(--m-off)"} w={6} casing flow={s >= 4 ? 1.4 : 0} />
      {s === 5 && <Tag at={[284, 60, 24]} dx={30} dy={50} text={on ? "set 1: on" : "set 0: off"} sub={`the pin is ${lvl ? "high" : "low"}`} />}
      {s === 4 && <Packet pts={[[-20, 84, 40], [6, 30, 44], [120, -6, 40]]} k={span(k, 0.1, 0.7)} label={`{${A.port}}`} m="flash" size={14} />}
    </>
  );
}

const tree: Lesson = {
  id: "zephyr-devicetree",
  title: "Devicetree: describe the hardware",
  intro: "The part of Zephyr that scares beginners most is really just a list: what is on the board, and which pin it uses.",
  minutes: 8,
  vars: { alias: 0 },
  Scene: TreeScene,
  steps: [
    { title: "Hardware as text", short: "Idea", p: ["Usually pin numbers are scattered through the code. Zephyr collects them in a separate file called the **devicetree**. Linux does the same.", "The compiler reads it at build time. On the chip nothing of it remains, so it costs no memory and no time."] },
    { title: "Nodes, labels and aliases", short: "Words", p: ["A **node** is one piece of hardware with its properties. A **label** such as `green_led` is a name you can point to with `&`.", "An **alias** is a role. `led0` means “the first LED of this board”, whichever pin that may be."], code: { reg: "/ {\n  leds {\n    compatible = \"gpio-leds\";\n    green_led: led {\n      gpios = <&gpioc 13 GPIO_ACTIVE_LOW>;\n    };\n  };\n  aliases {\n    led0 = &green_led;\n  };\n};" } },
    { title: "Your additions go into an overlay", short: "Overlay", p: ["The board file belongs to Zephyr, so you leave it alone. In `app.overlay` you add what **you** connected, for example a red LED on PB12.", "Both files are merged. If they disagree, the overlay wins."], code: { reg: "/ {\n  leds {\n    red_led: led_red {\n      gpios = <&gpiob 12 GPIO_ACTIVE_HIGH>;\n    };\n  };\n  aliases {\n    led-red = &red_led;\n  };\n};" } },
    { title: "From the tree into C", short: "In C", p: ["`GPIO_DT_SPEC_GET` follows the alias to the node and fills a small struct with port, pin and flags. A wrong name stops the build, not the device.", "In C, the hyphen in `led-red` becomes an underscore: `DT_ALIAS(led_red)`."], code: { reg: "static const struct gpio_dt_spec led =\n  GPIO_DT_SPEC_GET(DT_ALIAS(led0), gpios);\n\ngpio_pin_configure_dt(&led,\n                      GPIO_OUTPUT_INACTIVE);\ngpio_pin_set_dt(&led, 1);" }, lab: "zephyr-blinky" },
    { title: "1 means on", short: "Logic levels", p: ["The LED on PC13 lights when the pin is low. The devicetree knows this, because the node says `GPIO_ACTIVE_LOW`.", "So `gpio_pin_set_dt(&led, 1)` always means **on**. The driver turns it into the right voltage, and your code stays readable."] },
    { title: "Change the alias", short: "Try it", kind: "try", p: ["Point the program at another LED. Only the name changes. Port, pin and polarity come from the tree.", "Then do the same in the simulator, and add an LED of your own to the overlay."], ctl: [{ k: "alias", label: "DT_ALIAS", type: "seg", options: ALIAS.map((a, i) => [i, a.a.replace("-", "_")] as [number, string]) }], out: (v) => [["Node", ALIAS[v.alias].label], ["Pin", ALIAS[v.alias].pin], ["Lit when the pin is", ALIAS[v.alias].low ? "low" : "high"]], lab: "zephyr-blinky" },
  ],
  quiz: { q: "You solder an extra LED to PB0. Where do you tell Zephyr about it?", a: ["In the board file inside Zephyr", "In app.overlay", "In prj.conf"], ok: 1, why: "The overlay adds to the board description without changing Zephyr itself. prj.conf only switches software features on and off." },
};

/* ------------------------------------------------------------------ 3. Kconfig */

const FEAT: { k: string; n: string; o: string; kb: number; ram: number; m: Mat }[] = [
  { k: "gpio", n: "GPIO", o: "CONFIG_GPIO", kb: 2, ram: 0.1, m: "periph" },
  { k: "adc", n: "ADC", o: "CONFIG_ADC", kb: 3, ram: 0.2, m: "sram" },
  { k: "log", n: "Logging", o: "CONFIG_LOG", kb: 6, ram: 1.8, m: "flash" },
  { k: "shell", n: "Shell", o: "CONFIG_SHELL", kb: 18, ram: 3.5, m: "time" },
];
const sum = (v: Vars) => FEAT.reduce((a, f) => ({ kb: a.kb + (v[f.k] ? f.kb : 0), ram: a.ram + (v[f.k] ? f.ram : 0) }), { kb: 14, ram: 4.2 });

function KconfScene({ s, t, v }: SceneProps) {
  const auto: Vars = s === 1 ? { gpio: 1, adc: 0, log: 0, shell: 0 } : s === 3 ? { gpio: 0, adc: 0, log: 0, shell: 0 } : { gpio: 1, adc: s > 3 ? 1 : 0, log: s === 2 ? +(loop(t, 4) > 0.5) : 1, shell: 0 };
  const c = s === 6 ? v : auto;
  const m = sum(c);
  const bad = s === 3 && loop(t, 5) > 0.4;
  return (
    <>
      <Board x={-310} y={-130} w={470} d={260} h={12} name="your firmware" />
      <Box x={-294} y={-112} z={12} w={438} d={70} h={16} m="bus" label="kernel" size={24} />
      {FEAT.map((f, i) => {
        const on = !!c[f.k];
        return (
          <g key={f.k}>
            <Trace pts={[[-240 + i * 112, -42], [-240 + i * 112, -14]]} z={12} c={on ? "var(--m-bus)" : "var(--trace)"} w={5} />
            <Box x={-294 + i * 112} y={-14} z={12} w={102} d={96} h={on ? 30 : 4} m={on ? f.m : "off"} label={f.n} sub={on ? "=y" : "off"} size={19} subSize={17} hot={(s === 2 && f.k === "log") || (bad && f.k === "gpio")} ms={360} />
          </g>
        );
      })}
      {bad && <Tag at={[-243, 82, 16]} dx={-20} dy={70} text="undefined reference" sub="the driver was not built" c="var(--bad)" anchor="middle" />}
      {s === 4 && <Tag at={[100, -112, 28]} dx={20} dy={-50} text="CONFIG_MAIN_STACK_SIZE" sub="=2048" mono />}
      {([["flash", m.kb, 64, 206], ["SRAM", m.ram, 20, 296]] as [string, number, number, number][]).map(([n, x, max, px]) => (
        <g key={n}>
          <Box x={px} y={-60} w={76} d={90} h={8} m="paper" shadow />
          <Box x={px + 6} y={-54} z={8} w={64} d={78} h={(x / max) * 190 + 4} m={x > max ? "red" : n === "flash" ? "flash" : "sram"} label={`${Math.round(x)} KB`} sub={n} size={18} subSize={15} ms={360} />
        </g>
      ))}
      {s === 5 && (
        <Panel x={-220} y={-190} w={400} h={120}>
          {["[*] GPIO Drivers", "[*] ADC drivers", "[ ] Shell", "(1024) Main stack size"].map((q, i) => (
            <text key={q} x={20} y={32 + i * 24} fontSize={16} className="t-mono" fill={Math.floor(t / 1.1) % 4 === i ? "var(--m-bus)" : "var(--screen-ink)"}>
              {q}
            </text>
          ))}
        </Panel>
      )}
    </>
  );
}

const kconf: Lesson = {
  id: "zephyr-kconfig",
  title: "Kconfig: switch features on",
  intro: "Zephyr could fill a chip many times over. Kconfig decides which parts are built into your program, one line at a time.",
  minutes: 6,
  vars: { gpio: 1, adc: 0, log: 1, shell: 0 },
  Scene: KconfScene,
  steps: [
    { title: "Everything is optional", short: "Idea", p: ["Bluetooth, file systems, sensors: Zephyr has thousands of options, and a chip with 64 KB cannot hold them all. So almost everything is **off** until you ask for it.", "What you don't switch on isn't compiled. It costs nothing."] },
    { title: "One line per feature", short: "prj.conf", p: ["`prj.conf` lists what your program needs. `=y` switches something on, and other options take a number.", "Be careful with the format. Spaces around the `=` are not allowed."], code: { reg: "# prj.conf\nCONFIG_GPIO=y\nCONFIG_ADC=y\nCONFIG_LOG=y\nCONFIG_MAIN_STACK_SIZE=2048" } },
    { title: "The error everybody sees once", short: "Missing driver", kind: "warn", p: ["Your code calls a GPIO function, but `CONFIG_GPIO=y` is missing. The compiler is happy, and then the **linker** complains about an undefined reference.", "It means that the driver was never built. The fix is in `prj.conf`, not in your C file."], code: { reg: "undefined reference to\n  `gpio_pin_configure_dt'\n\n// prj.conf\nCONFIG_GPIO=y" }, lab: "zephyr-blinky" },
    { title: "Sizes are options too", short: "Sizes", p: ["The stack of the main thread, the heap, the tick rate and the log level are all set here.", "The defaults are small. If the program crashes when `main()` calls a big function, raise `CONFIG_MAIN_STACK_SIZE` first."], code: { reg: "CONFIG_MAIN_STACK_SIZE=2048\nCONFIG_HEAP_MEM_POOL_SIZE=1024\nCONFIG_LOG_DEFAULT_LEVEL=3" } },
    { title: "Finding the right option", short: "Search", p: ["`west build -t menuconfig` opens a menu with a description of every option and what it depends on. Press `/` to search.", "Changes you make there are temporary. Copy the lines you want to keep into `prj.conf`."], code: { reg: "west build -t menuconfig\nwest build -t rom_report\nwest build -t ram_report" } },
    { title: "What does it cost?", short: "Try it", kind: "try", p: ["Switch features on and watch the memory. The numbers are rough, but the proportions are realistic.", "On a chip with 20 KB of SRAM, a shell and logging together already take a good part."], ctl: FEAT.map((f) => ({ k: f.k, label: f.o, type: "seg" as const, options: [[0, "off"], [1, "=y"]] as [number, string][] })), out: (v) => [["Flash, about", `${sum(v).kb} of 64 KB`], ["SRAM, about", `${sum(v).ram.toFixed(1)} of 20 KB`]] },
  ],
  quiz: { q: "The linker reports “undefined reference” for `adc_read_dt`. What do you do?", a: ["Include another header", "Add CONFIG_ADC=y to prj.conf", "Write the function yourself"], ok: 1, why: "The header only announces the function. Its code is compiled when the driver is switched on in Kconfig." },
};

/* ------------------------------------------------------------------ 4. threads */

function ThreadScene({ s, t }: SceneProps) {
  if (s === 5) {
    const now = loop(t, 7) * 40;
    return (
      <>
        <Lanes x={-240} y={-50} w={500} names={["sleep", "timer"]} mats={["sram", "bus"]} len={40} now={now} bars={[0, 11.6, 23.4, 35].map((a) => ({ r: 0, a, b: a + 1.6 })).concat([0, 10, 20, 30].map((a) => ({ r: 1, a, b: a + 1.6 })))} marks={[0, 10, 20, 30].flatMap((q) => [{ r: 0, t: q }, { r: 1, t: q }])} note="k_msleep drifts, k_timer does not" />
      </>
    );
  }
  const names = s === 3 ? ["radio", "sensor", "display"] : ["alarm", "sensor", "display"];
  const pr = s === 3 ? [-1, 2, 7] : s === 4 ? [2, 5, 5] : [1, 5, 9];
  const L = 40;
  const now = loop(t, 9) * (L + 4);
  const plans: Record<number, ReturnType<typeof planTasks>> = {
    3: [{ r: 2, a: 0, b: 5 }, { r: 0, a: 5, b: 20 }, { r: 1, a: 9, b: 20, wait: true }, { r: 2, a: 5, b: 27, wait: true }, { r: 1, a: 20, b: 27 }, { r: 2, a: 27, b: 40 }],
    4: planTasks([{ pr: 9, per: 40, use: 0 }, { pr: 1, per: 40, use: 18 }, { pr: 1, per: 40, use: 18 }], L).map((b) => b),
  };
  const bars = plans[s] ?? planTasks([{ pr: 3, per: 13, use: 2, off: 4 }, { pr: 2, per: 20, use: 5 }, { pr: 1, per: 40, use: 18 }], L);
  const u = Math.floor(now);
  const run = bars.find((b) => !b.wait && b.a <= u && b.b > u)?.r ?? -1;
  const M: Mat[] = ["periph", "sram", "flash"];
  return (
    <>
      <Board x={-250} y={-170} w={500} d={160} h={12} name={s === 1 ? "created at build time" : "smaller number = more urgent"} />
      {names.map((n, i) => (
        <Box key={n} x={-228 + i * 118} y={-150} z={12} w={104} d={104} h={s === 1 ? 24 : 18 + (9 - pr[i]) * 8} m={M[i]} label={n} sub={run === i ? "running" : `priority ${pr[i]}`} size={18} subSize={15} hot={run === i} ms={260} from={s === 1 ? [-228 + i * 118, -150, 140] : undefined} fromO={s === 1 ? 0 : undefined} delay={i * 260} />
      ))}
      <Chip x={134} y={-142} z={12} w={92} d={92} h={16} pins={6} label="Core" size={19} dot={false} />
      {s === 3 && <Tag at={[-176, -150, 110]} dx={-10} dy={-30} text="cooperative" sub="nobody can cut in" anchor="middle" />}
      <Lanes x={-140} y={156} w={460} names={names} mats={M} bars={bars} now={Math.min(L, now)} len={L} note={s === 3 ? "sensor has to wait until radio lets go" : s === 4 ? "equal priority: 20 ms each" : s === 1 ? "all three run without any setup in main" : "alarm cuts in, whatever the others do"} />
    </>
  );
}

const threads: Lesson = {
  id: "zephyr-threads",
  title: "Threads and priorities",
  intro: "Zephyr's threads work like FreeRTOS tasks, with two surprises: the numbers run the other way, and some threads cannot be interrupted.",
  minutes: 7,
  Scene: ThreadScene,
  steps: [
    { title: "One line creates a thread", short: "Define", p: ["`K_THREAD_DEFINE` reserves the stack, sets the priority and starts the thread when the system boots. Nothing can fail at run time, because the memory is fixed when you build.", "The stack size is given in **bytes**, not in words as in FreeRTOS."], code: { reg: "K_THREAD_DEFINE(sensor_id,\n    1024,           // stack in bytes\n    sensor,         // function\n    NULL, NULL, NULL, // 3 parameters\n    5,              // priority\n    0,              // options\n    0);             // start delay in ms" }, lab: "zephyr-threads" },
    { title: "Small number, urgent thread", short: "Priorities", p: ["In Zephyr, priority **1 beats 9**. That is the same direction as in the NVIC, and the opposite of FreeRTOS.", "Everything else is familiar. The most urgent ready thread runs, and it cuts in at once."] },
    { title: "Negative means cooperative", short: "Cooperative", p: ["A thread with a **negative** priority cannot be interrupted by any other thread, not even by a more urgent one. It runs until it waits or calls `k_yield()`. Interrupts still work.", "Use this for short jobs that must not be disturbed. The system work queue runs at −1."], code: { reg: "k_thread_create(&t, stack,\n    K_THREAD_STACK_SIZEOF(stack),\n    radio, NULL, NULL, NULL,\n    K_PRIO_COOP(7), 0, K_NO_WAIT);" } },
    { title: "Time slices depend on the version", short: "Slices", p: ["Threads with equal priority take turns only when the time slice is greater than zero. Up to version 4.1 the default was **0**, so the first thread kept the processor. Since 4.2 it is **20 ms**.", "Set it yourself, and your program behaves the same everywhere."], code: { reg: "# prj.conf\nCONFIG_TIMESLICING=y\nCONFIG_TIMESLICE_SIZE=10" }, lab: "zephyr-threads" },
    { title: "Sleep or timer?", short: "Timing", p: ["`k_msleep` counts from now, so the work adds up and the rhythm drifts. A **k_timer** fires from an interrupt at exact intervals.", "Its function runs in the interrupt, so let it give a semaphore and do the work in a thread."], code: { reg: "static void on_tick(struct k_timer *t)\n{\n  k_sem_give(&tick);\n}\nK_TIMER_DEFINE(timer, on_tick, NULL);\n\nk_timer_start(&timer, K_MSEC(10),\n              K_MSEC(10));" }, lab: "app-datalogger" },
    { title: "Watch it happen", short: "Run it", kind: "try", p: ["Open the project and run it. The sampler has priority 3, the logger 7. Find both in the analyzer.", "Then make the logger more urgent than the sampler. Does the order of the bars change? And does it matter here?"], lab: "zephyr-threads" },
  ],
  quiz: { q: "A Zephyr thread has priority 3, another one has priority 8. Both are ready. Which one runs?", a: ["The one with priority 8", "The one with priority 3", "Both take turns"], ok: 1, why: "In Zephyr a smaller number is more urgent. In FreeRTOS it would be the other way round." },
};

/* ------------------------------------------------------------------ 5. kernel objects */

const PAIRS: [string, string][] = [["xSemaphoreGive", "k_sem_give"], ["xQueueSend", "k_msgq_put"], ["mutex", "k_mutex_lock"], ["xTimerStart", "k_timer_start"], ["vTaskDelay", "k_msleep"], ["…FromISR", "K_NO_WAIT"]];

function ObjScene({ s, t }: SceneProps) {
  const k = loop(t, 5);
  if (s === 6)
    return (
      <>
        <Panel x={-250} y={0} w={500} h={246} title="FreeRTOS">
          <text x={300} y={27} fontSize={14} className="t-sans" fill="var(--screen-ink)">
            Zephyr
          </text>
          {PAIRS.map(([a, b], i) => {
            const on = Math.floor(t / 1.2) % 6 === i;
            return (
              <g key={a} transform={`translate(18 ${60 + i * 30})`} fontSize={18}>
                {on && <rect x={-6} y={-20} width={468} height={28} fill="var(--jumper)" />}
                <text className="t-mono" fill={on ? "var(--jumper-ink)" : "var(--m-sram)"}>
                  {a}
                </text>
                <text x={282} className="t-mono" fill={on ? "var(--jumper-ink)" : "var(--m-flash)"}>
                  {b}
                </text>
              </g>
            );
          })}
        </Panel>
      </>
    );
  const isr = s === 1 || s === 4 || s === 5;
  const fire = isr && k > 0.12 && k < 0.24;
  const work = k > 0.42 && k < 0.8;
  const q = s === 2 ? Math.max(0, Math.min(4, Math.round(2 + 2 * Math.sin(t * 1.3)))) : 0;
  const own = s === 3 ? (k < 0.45 ? 0 : k < 0.9 ? 1 : -1) : -1;
  return (
    <>
      <Board x={-310} y={-110} w={630} d={230} h={12} />
      <Box x={-294} y={-58} z={12} w={132} d={104} h={fire || (s === 2 && k < 0.3) || own === 0 ? 32 : 14} m={isr ? (fire ? "red" : "off") : "sram"} label={isr ? "Interrupt" : s === 3 ? "analyser" : "sampler"} sub={fire ? "gives" : isr ? "idle" : own === 0 ? "changes it" : undefined} size={19} subSize={15} hot={fire || own === 0} ms={160} />
      {s === 2 ? (
        <Slots x={-120} y={-36} n={4} w={50} items={Array.from({ length: 4 }, (_, i) => (i < q ? `${21 + i}` : null))} m="sram" />
      ) : s === 3 ? (
        <Box x={-90} y={-52} z={12} w={170} d={92} h={22} m={own === 0 ? "sram" : own === 1 ? "flash" : "core"} label="statistics" sub={own < 0 ? "free" : "locked"} size={20} subSize={16} />
      ) : (
        <>
          <Box x={-100} y={-46} z={12} w={190} d={84} h={8} m="dark" />
          <Box x={-88} y={-34} z={20} w={s === 4 ? 78 : 166} d={60} h={k > 0.24 && k < 0.44 ? 20 : 3} m={k > 0.24 && k < 0.44 ? "bus" : "off"} label={s === 4 ? "job" : s === 5 ? "K_NO_WAIT" : `${k > 0.24 && k < 0.44 ? 1 : 0}`} size={s === 1 ? 24 : 17} mono ms={160} />
          {s === 4 && <Box x={0} y={-34} z={20} w={78} d={60} h={3} m="off" />}
        </>
      )}
      <Silk x={-4} y={66} z={12} text={["", "k_sem", "k_msgq", "k_mutex", "work queue", "k_msgq"][s] ?? "k_sem"} size={19} mono />
      <Trace pts={[[-162, -6], [-122, -6]]} z={12} c={fire ? "var(--m-red)" : "var(--m-bus)"} w={5} flow={fire || s === 2 ? 1.4 : 0} />
      <Trace pts={[[s === 2 ? 112 : 92, -6], [172, -6]]} z={12} c="var(--m-bus)" w={5} flow={work || s === 2 ? 1 : 0} />
      <Box x={172} y={-62} z={12} w={136} d={112} h={work || s === 2 || own === 1 ? 32 : 14} m={work || s === 2 || own === 1 ? "flash" : "off"} label={s === 4 ? "sysworkq" : s === 3 ? "reporter" : "thread"} sub={own === 0 ? "waits" : work || s === 2 || own === 1 ? "running" : "sleeps"} size={19} subSize={15} hot={work || own === 1} ms={220} />
      {s === 4 && <Tag at={[240, -62, 46]} dx={10} dy={-46} text="a thread that is already there" sub="priority −1" anchor="middle" />}
      {s === 5 && <Tag at={[-228, -58, 44]} dx={0} dy={-46} text="never K_FOREVER here" sub="an interrupt cannot wait" c="var(--bad)" />}
      {s === 3 && <Cyl x={-5} y={-6} z={34} r={14} h={own >= 0 ? 22 : 8} m="bus" />}
    </>
  );
}

const objs: Lesson = {
  id: "zephyr-objects",
  title: "Semaphores, queues and work items",
  intro: "The same ideas as in FreeRTOS under new names, plus a ready-made thread for small jobs.",
  minutes: 7,
  Scene: ObjScene,
  steps: [
    { title: "k_sem: one signal", short: "k_sem", p: ["`K_SEM_DEFINE` creates a semaphore with a start value and a limit. A limit of 1 makes it binary.", "The same function works in threads and in interrupts, and the switch to the woken thread happens by itself. There is no `FromISR` and no yield."], code: { reg: "K_SEM_DEFINE(ready, 0, 1);\n\n// interrupt or thread\nk_sem_give(&ready);\n\n// thread\nk_sem_take(&ready, K_FOREVER);" } },
    { title: "k_msgq: a queue of copies", short: "k_msgq", p: ["A **message queue** copies items of a fixed size, just like a FreeRTOS queue. The last number is the alignment of the buffer, usually 4.", "The functions return **0** on success and a negative number on failure. In FreeRTOS, success is 1, so be careful when you translate code."], code: { reg: "K_MSGQ_DEFINE(samples, sizeof(int), 16, 4);\n\nif (k_msgq_put(&samples, &v,\n               K_NO_WAIT) != 0) {\n  LOG_WRN(\"queue full\");\n}\nk_msgq_get(&samples, &v, K_FOREVER);" }, lab: "zephyr-threads" },
    { title: "k_mutex: protect shared data", short: "k_mutex", p: ["A mutex has an owner and lends its priority, exactly as you know it. It can also be locked twice by the same thread.", "Copy what you need while you hold it, unlock, and do the slow part afterwards."], code: { reg: "K_MUTEX_DEFINE(lock);\n\nk_mutex_lock(&lock, K_FOREVER);\nstruct stats copy = st;\nk_mutex_unlock(&lock);\n\nprint(&copy);  // slow, but unlocked" } },
    { title: "Work items: borrow a thread", short: "Work", p: ["Small jobs don't need a thread of their own. Hand a **work item** to the system work queue, and its thread calls your function.", "`k_work_reschedule` starts it after a pause, and every new call moves that moment. This is a complete debounce in one line."], code: { reg: "K_WORK_DELAYABLE_DEFINE(debounce, on_press);\n\n// in the button interrupt\nk_work_reschedule(&debounce, K_MSEC(30));" }, lab: "zephyr-button" },
    { title: "Rules inside an interrupt", short: "In an ISR", kind: "warn", p: ["An interrupt can never wait. So every timeout there has to be `K_NO_WAIT`. Mutexes are forbidden, because an interrupt cannot own anything.", "If something needs more than a few microseconds, give a semaphore or submit work."] },
    { title: "A small dictionary", short: "Dictionary", p: ["If you know one system, you know most of the other. The words differ, the ideas are the same.", "Three traps when you move code: priorities run the other way, stacks are counted in bytes, and success is 0."] },
  ],
  quiz: { q: "What does `k_msgq_put` return when the message was stored?", a: ["1", "0", "The number of messages"], ok: 1, why: "Zephyr follows the Linux habit: 0 means success and negative numbers are errors. In FreeRTOS, pdTRUE is 1." },
};

/* ------------------------------------------------------------------ 6. application */

function LogScene({ s, t }: SceneProps) {
  const k = loop(t, 5);
  const hot = (n: number) => (s === n || s >= 6 ? true : false);
  const btn = s === 4 && k > 0.1 && k < 0.2;
  const P: [string, string, number, number, Mat, boolean][] = [
    ["timer", "every 100 ms", -290, -120, "bus", hot(1)],
    ["sampler", "priority 2", -130, -120, "sram", hot(1) || hot(2)],
    ["analyser", "priority 4", 90, -120, "periph", hot(2) || hot(3)],
    ["reporter", "priority 8", 90, 30, "flash", hot(3) || hot(5)],
    ["work queue", "priority −1", -130, 30, "time", hot(4)],
  ];
  return (
    <>
      <Board x={-310} y={-160} w={590} d={310} h={12} name="data logger" />
      {P.map(([n, u, x, y, m, on]) => (
        <Box key={n} x={x} y={y} z={12} w={128} d={90} h={on ? 26 : 13} m={on ? m : "off"} label={n} sub={u} size={18} subSize={14.5} hot={on && s < 6} ms={300} />
      ))}
      <Trace pts={[[-162, -75], [-130, -75]]} z={12} c="var(--m-bus)" w={5} flow={hot(1) ? 1 : 0} />
      <Slots x={14} y={-106} n={1} w={52} items={[hot(2) ? "249" : null]} />
      <Trace pts={[[-2, -75], [14, -75]]} z={12} c="var(--m-bus)" w={5} flow={hot(2) ? 1 : 0} />
      <Trace pts={[[154, -30], [154, 30]]} z={12} c="var(--m-bus)" w={5} flow={hot(3) ? 1 : 0} />
      <Cyl x={154} y={0} z={12} r={17} h={hot(3) ? 20 : 8} m={hot(3) ? "bus" : "off"} label="lock" size={12} />
      <Box x={-284} y={44} z={12} w={56} d={56} h={12} m="metal" r={6} />
      <Cyl x={-256} y={72} z={24} r={15} h={btn ? 4 : 14} m="red" ms={90} />
      <Trace pts={[[-228, 72], [-130, 72]]} z={12} c={btn ? "var(--m-red)" : "var(--m-bus)"} w={5} flow={hot(4) ? 1 : 0} />
      {s === 1 && <Packet pts={[[-226, -75, 44], [-70, -75, 44]]} k={span(k, 0.1, 0.4)} label="give" m="bus" size={15} />}
      {s === 2 && <Packet pts={[[-66, -75, 44], [40, -75, 50], [150, -75, 44]]} k={span(k, 0.1, 0.8)} label="24.9" m="sram" size={16} />}
      {s === 3 && <Tag at={[171, 0, 26]} dx={70} dy={0} text="k_mutex" sub="copy, then print" mono />}
      {s === 4 && <Tag at={[-66, 30, 40]} dx={-30} dy={-46} text="mark 1" sub="20 ms after the press" anchor="middle" o={k > 0.35 ? 1 : 0} />}
      {(s === 5 || s >= 6) && (
        <Panel x={330} y={-150} w={300} h={120}>
          {["<inf> logger: n=10", "min=248 avg=249", "max=251"].map((q, i) => (
            <text key={q} x={18} y={36 + i * 28} fontSize={17} className="t-mono" fill="var(--m-time)" opacity={k * 5 > i ? 1 : 0.15}>
              {q}
            </text>
          ))}
        </Panel>
      )}
      {(s === 5 || s >= 6) && <Trace pts={[[218, 75, 14], [400, 75, 14], [400, -136, 14]]} c="var(--m-bus)" w={5} casing flow={1} />}
    </>
  );
}

const zapp: Lesson = {
  id: "zephyr-app",
  title: "Application: a data logger",
  intro: "A timer, three threads, a queue, a mutex and a work item become a small instrument that measures, summarises and reports.",
  minutes: 7,
  Scene: LogScene,
  steps: [
    { title: "Start with the rhythm", short: "Rhythm", p: ["A logger is only as good as its timing. A `k_timer` fires every 100 ms from an interrupt and gives a semaphore.", "The sampler sleeps on that semaphore. Even if it is late once, the next sample is on time again."], code: { reg: "static void on_tick(struct k_timer *t)\n{\n  k_sem_give(&tick);\n}\nK_TIMER_DEFINE(sample_timer, on_tick, NULL);" } },
    { title: "Hand the samples over", short: "Pipeline", p: ["The sampler reads the ADC through the devicetree and puts the value into a message queue with room for 16.", "It is the most urgent thread, and it is finished after about 30 µs. Everything slow happens behind the queue."], code: { reg: "k_sem_take(&tick, K_FOREVER);\nadc_read_dt(&temp, &seq);\nadc_raw_to_millivolts_dt(&temp, &mv);\nk_msgq_put(&samples, &tenths, K_NO_WAIT);" } },
    { title: "Share results with care", short: "Lock", p: ["The analyser updates minimum, maximum and sum. The reporter needs all of them together, so a mutex protects the struct.", "The reporter copies it and unlocks at once. Printing takes several milliseconds, and nobody should have to wait for that."], code: { reg: "k_mutex_lock(&stats_lock, K_FOREVER);\nstruct stats s = st;\nst = (struct stats){ 9999, -9999 };\nk_mutex_unlock(&stats_lock);\nLOG_INF(\"n=%d avg=%d\", s.n, s.sum / s.n);" } },
    { title: "A mark on demand", short: "Button", p: ["Pressing the button writes a mark into the log. The interrupt only reschedules a work item, and the system work queue does the rest.", "No extra thread, no extra stack, and the contact is debounced as a bonus."], code: { reg: "static void pressed(...)\n{\n  k_work_reschedule(&mark, K_MSEC(20));\n}" } },
    { title: "Logging that says when and where", short: "Logging", p: ["`LOG_INF` adds the time, the level and the module to every line. You can raise or lower the level without touching the code.", "On a real chip, logging can also be deferred. The text is then written later by a low-priority thread, so it hardly disturbs your timing."], code: { reg: "LOG_MODULE_REGISTER(logger, LOG_LEVEL_INF);\n\n[00:00:01.004,907] <inf> logger:\n  n=10 min=248 avg=249 max=251" } },
    { title: "Run it and look inside", short: "Analyze", kind: "try", p: ["Open the logger in the simulator. Zoom in until you see one sample: the timer interrupt, the sampler, then the analyser.", "Press the button and find the work item. Then set `SAMPLE_MS` to 20 and look at the load again."], lab: "app-datalogger" },
  ],
  quiz: { q: "Why does the reporter copy the statistics before it prints them?", a: ["Because printing changes them", "So that it can give the mutex back before the slow part", "Because LOG_INF needs a copy"], ok: 1, why: "While it holds the mutex, the analyser has to wait. A copy takes microseconds, printing takes milliseconds." },
};

export const zephyr = [intro, tree, kconf, threads, objs, zapp];
