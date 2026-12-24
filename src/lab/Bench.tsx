import { Board, BluePill, Box, Cyl, iso, Led, Silk, Stage, Trace } from "../iso/kit";
import { useBeat } from "./runner";

const RED = { x: -205, y: 92 };
const wire = (x: number, on: boolean, c: string) => (
  <Trace pts={[[x, 20, 26], [x, 44, 26], [x, 62, 14], [x, 78, 14]]} c={on ? c : "var(--m-off)"} w={3.4} casing />
);

/** The board and the parts wired to it. */
export function Bench({ knob, temp, down, onPress }: { knob: number; temp: number; down: boolean; onPress: (d: boolean) => void }) {
  const r = useBeat(30);
  const s = r.sim;
  const on = !!s;
  const lit = s ? s.m.lamps() : [0, 0, 0, 0, 0];
  const pw = s?.m.pwm(0, 6);
  // a servo only follows pulses of 1 to 2 ms, about 50 times per second
  const good = !!pw && pw.hz > 40 && pw.hz < 70 && pw.high > 0.0008 && pw.high < 0.0023;
  const deg = good ? Math.max(0, Math.min(1, (pw.high - 0.001) / 0.001)) : 0;
  const a = -Math.PI * 0.8 + deg * Math.PI * 0.95;
  const [ax, ay] = iso(182, 118, 62);
  const [bx, by] = iso(182 + Math.cos(a) * 40, 118 + Math.sin(a) * 40, 62);
  const k = -2.3 + (knob / 3.3) * 4.6;
  const [kx, ky] = iso(62 + Math.cos(k) * 16, 118 + Math.sin(k) * 16, 40);
  const [cx, cy] = iso(62, 118, 40);
  return (
    <Stage view={[-364, -204, 676, 424]} label="Virtual board with LEDs, button, knob, temperature sensor and servo" paused={r.status !== "running"}>
      <BluePill x={-190} y={-150} led={lit[0] > 0.02} led2={on} hotChip={r.status === "halted"} />
      <Board x={-232} y={56} w={468} d={122} h={12} m="paper" holes={false} />
      {wire(RED.x, lit[1] > 0.02, "var(--led-red)")}
      {wire(RED.x + 40, lit[2] > 0.02, "var(--led-yellow)")}
      {wire(RED.x + 80, lit[3] > 0.02, "var(--led-green)")}
      {wire(-68, lit[4] > 0.02, "var(--led-yellow)")}
      {wire(0, down, "var(--m-sram)")}
      {wire(62, on, "var(--m-periph)")}
      {wire(120, on, "var(--m-periph)")}
      {wire(182, good, "var(--m-bus)")}
      <Led x={RED.x} y={RED.y + 12} z={12} on={lit[1] > 0.01} level={lit[1]} c="red" r={10} />
      <Led x={RED.x + 40} y={RED.y + 12} z={12} on={lit[2] > 0.01} level={lit[2]} c="yellow" r={10} />
      <Led x={RED.x + 80} y={RED.y + 12} z={12} on={lit[3] > 0.01} level={lit[3]} c="green" r={10} />
      <Led x={-68} y={RED.y + 12} z={12} on={lit[4] > 0.01} level={lit[4]} c="yellow" r={17} />
      <g onPointerDown={() => onPress(true)} style={{ cursor: "pointer", touchAction: "none" }}>
        <Box x={-19} y={99} z={12} w={38} d={38} h={9} m="metal" r={5} />
        <Cyl x={0} y={118} z={21} r={12} h={down ? 3 : 11} m="red" ms={70} />
      </g>
      <Cyl x={62} y={118} z={12} r={23} h={14} m="metal" />
      <Cyl x={62} y={118} z={26} r={14} h={14} m="dark" />
      <path d={`M${cx} ${cy}L${kx} ${ky}`} stroke="var(--m-bus)" strokeWidth={4} strokeLinecap="round" />
      <Cyl x={120} y={118} z={12} r={12} h={18} m={temp > 35 ? "red" : "dark"} />
      <Box x={156} y={94} z={12} w={54} d={48} h={36} m="board" r={4} />
      <Cyl x={182} y={118} z={48} r={10} h={9} m="core" />
      <path d={`M${ax} ${ay}L${bx} ${by}`} stroke="var(--m-core)" strokeWidth={9} strokeLinecap="round" />
      {[
        [RED.x, "PB12"],
        [RED.x + 40, "PB13"],
        [RED.x + 80, "PB14"],
        [-68, "PA7"],
        [0, "PA0"],
        [62, "PA1"],
        [120, "PA2"],
        [182, "PA6"],
      ].map(([x, n]) => (
        <Silk key={n} x={x as number} y={161} z={12} text={n as string} size={14} mono c="var(--i-paper)" />
      ))}
    </Stage>
  );
}
