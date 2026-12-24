import type { ComponentType } from "react";

export type Vars = Record<string, number>;

export interface SceneProps {
  /** current step, starting at 1 */
  s: number;
  /** seconds since the step opened */
  t: number;
  v: Vars;
  set: (k: string, val: number) => void;
}

export interface Ctl {
  k: string;
  label: string;
  /** range slider, segmented choice */
  type: "range" | "seg";
  min?: number;
  max?: number;
  step?: number;
  options?: [number, string][];
  fmt?: (n: number, v: Vars) => string;
}

export interface Step {
  /** heading in the explanation panel */
  title: string;
  /** label on the step header, two or three words */
  short: string;
  kind?: "try" | "warn";
  /** paragraphs; **bold** and `code` are supported */
  p: string[];
  code?: { reg: string; hal?: string };
  ctl?: Ctl[];
  /** simulator project that shows this step in running code */
  lab?: string;
  /** live results computed from the controls */
  out?: (v: Vars) => [string, string][];
}

export interface Quiz {
  q: string;
  a: string[];
  ok: number;
  why: string;
}

export interface Lesson {
  id: string;
  title: string;
  intro: string;
  minutes: number;
  vars?: Vars;
  steps: Step[];
  quiz: Quiz;
  Scene: ComponentType<SceneProps>;
}

export interface Chapter {
  id: string;
  title: string;
  blurb: string;
  lessons: Lesson[];
}
