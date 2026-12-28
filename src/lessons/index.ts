import { analog } from "./analog";
import { buses } from "./buses";
import { capstone, firmware } from "./firmware";
import { flash } from "./flash";
import { foundations } from "./foundations";
import { freertos } from "./freertos";
import { interrupts } from "./interrupts";
import { pins } from "./pins";
import { startup } from "./startup";
import { timers } from "./timers";
import { zephyr } from "./zephyr";
import type { Chapter } from "./types";

export const chapters: Chapter[] = [
  { id: "foundations", title: "Foundations", blurb: "What is inside the chip, and how code reaches it.", lessons: foundations },
  { id: "startup", title: "Starting up", blurb: "Boot jumpers, clocks and getting your program on board.", lessons: startup },
  { id: "pins", title: "Pins", blurb: "Outputs, inputs and the first blinking LED.", lessons: pins },
  { id: "interrupts", title: "Interrupts", blurb: "Reacting to events without waiting for them.", lessons: interrupts },
  { id: "timers", title: "Timers", blurb: "Exact timing, dimming, servos and measuring pulses.", lessons: timers },
  { id: "analog", title: "Analog and DMA", blurb: "Reading voltages and moving data for free.", lessons: analog },
  { id: "buses", title: "Serial buses", blurb: "UART, SPI, I²C and CAN.", lessons: buses },
  { id: "firmware", title: "Real firmware", blurb: "Battery life, crash recovery and multitasking.", lessons: firmware },
  { id: "freertos", title: "FreeRTOS", blurb: "Tasks, queues and mutexes, up to a finished application.", lessons: freertos },
  { id: "zephyr", title: "Zephyr RTOS", blurb: "Devicetree, Kconfig, threads and a data logger.", lessons: zephyr },
  { id: "flash", title: "Flash memory", blurb: "Saving your own data, and what an erase does to FreeRTOS.", lessons: flash },
  { id: "capstone", title: "Putting it together", blurb: "One measurement, from sensor to screen.", lessons: capstone },
];

export const all = chapters.flatMap((c, ci) => c.lessons.map((l) => ({ ...l, chapter: c, chapterNo: ci + 1 })));
