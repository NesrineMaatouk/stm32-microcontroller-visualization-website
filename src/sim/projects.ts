import { BOARD_DTS } from "./dts";
import type { Kind } from "./headers";
import { FLASH_PROJECTS } from "./projects-flash";
import type { PFile } from "./sim";

export interface Project {
  id: string;
  kind: Kind;
  group: string;
  title: string;
  /** what it shows, also read aloud */
  about: string[];
  /** things to try */
  tries: string[];
  files: PFile[];
  /** panel that is most useful for this project */
  tab?: "serial" | "tasks" | "pins" | "vars" | "flash";
}

export const KIND_NAME: Record<Kind, string> = { bare: "Registers", hal: "HAL", freertos: "FreeRTOS", zephyr: "Zephyr" };

export const CONFIG_H = `#ifndef FREERTOS_CONFIG_H
#define FREERTOS_CONFIG_H

#define configUSE_PREEMPTION            1
#define configUSE_TIME_SLICING          1
#define configCPU_CLOCK_HZ              72000000
#define configTICK_RATE_HZ              1000
#define configMAX_PRIORITIES            7
#define configMINIMAL_STACK_SIZE        128     /* words, not bytes */
#define configTOTAL_HEAP_SIZE           (10 * 1024)
#define configMAX_TASK_NAME_LEN         16

#define configUSE_MUTEXES               1
#define configUSE_COUNTING_SEMAPHORES   1
#define configUSE_TASK_NOTIFICATIONS    1
#define configUSE_TIMERS                1
#define configTIMER_TASK_PRIORITY       2
#define configTIMER_TASK_STACK_DEPTH    160

#define configCHECK_FOR_STACK_OVERFLOW  2

/* Interrupts that call FreeRTOS functions need priority 5 to 15. */
#define configLIBRARY_LOWEST_INTERRUPT_PRIORITY       15
#define configLIBRARY_MAX_SYSCALL_INTERRUPT_PRIORITY  5

#endif
`;

export const BOARD_H = `#ifndef BOARD_H
#define BOARD_H
#include "main.h"

/* LEDs on port B */
#define RED     GPIO_PIN_12
#define YELLOW  GPIO_PIN_13
#define GREEN   GPIO_PIN_14

/* analog inputs */
#define KNOB    ADC_CHANNEL_1
#define TEMP    ADC_CHANNEL_2

void     board_init(void);
void     led(uint16_t pin, int on);
void     led_toggle(uint16_t pin);
uint16_t adc_read(uint32_t channel);      /* 0 to 4095, takes about 21 us */
int      temp_tenths(void);               /* 253 means 25.3 degrees */
void     servo_degrees(int degrees);      /* PA6 */
void     lamp_percent(int percent);       /* PA7 */

#endif
`;
export const BOARD_C = `/* Everything that touches the hardware. main.c stays free for the tasks. */
#include "board.h"

void board_init(void)
{
    HAL_Init();
    SystemClock_Config();
    __HAL_RCC_GPIOA_CLK_ENABLE();
    __HAL_RCC_GPIOB_CLK_ENABLE();

    GPIO_InitTypeDef g = {0};
    g.Pin   = RED | YELLOW | GREEN;
    g.Mode  = GPIO_MODE_OUTPUT_PP;
    g.Speed = GPIO_SPEED_FREQ_LOW;
    HAL_GPIO_Init(GPIOB, &g);

    g.Pin  = GPIO_PIN_1 | GPIO_PIN_2;     /* knob and temperature sensor */
    g.Mode = GPIO_MODE_ANALOG;
    HAL_GPIO_Init(GPIOA, &g);
    HAL_ADC_Init(&hadc1);

    g.Pin  = GPIO_PIN_0;                  /* button to ground */
    g.Mode = GPIO_MODE_IT_FALLING;
    g.Pull = GPIO_PULLUP;
    HAL_GPIO_Init(GPIOA, &g);
    HAL_NVIC_SetPriority(EXTI0_IRQn, 6, 0);
    HAL_NVIC_EnableIRQ(EXTI0_IRQn);

    g.Pin  = GPIO_PIN_6 | GPIO_PIN_7;     /* servo and lamp, TIM3 */
    g.Mode = GPIO_MODE_AF_PP;
    g.Pull = GPIO_NOPULL;
    HAL_GPIO_Init(GPIOA, &g);
    htim3.Init.Prescaler = 72 - 1;        /* 1 us per tick */
    htim3.Init.Period    = 20000 - 1;     /* 20 ms */
    HAL_TIM_PWM_Init(&htim3);
    TIM_OC_InitTypeDef oc = { .OCMode = TIM_OCMODE_PWM1, .Pulse = 1500 };
    HAL_TIM_PWM_ConfigChannel(&htim3, &oc, TIM_CHANNEL_1);
    oc.Pulse = 0;
    HAL_TIM_PWM_ConfigChannel(&htim3, &oc, TIM_CHANNEL_2);
    HAL_TIM_PWM_Start(&htim3, TIM_CHANNEL_1);
    HAL_TIM_PWM_Start(&htim3, TIM_CHANNEL_2);
}

void led(uint16_t pin, int on)   { HAL_GPIO_WritePin(GPIOB, pin, on ? GPIO_PIN_SET : GPIO_PIN_RESET); }
void led_toggle(uint16_t pin)    { HAL_GPIO_TogglePin(GPIOB, pin); }

uint16_t adc_read(uint32_t channel)
{
    ADC_ChannelConfTypeDef c = { .Channel = channel, .Rank = 1, .SamplingTime = ADC_SAMPLETIME_239CYCLES_5 };
    HAL_ADC_ConfigChannel(&hadc1, &c);
    HAL_ADC_Start(&hadc1);
    HAL_ADC_PollForConversion(&hadc1, 10);
    return HAL_ADC_GetValue(&hadc1);
}

/* TMP36: 500 mV at 0 degrees, 10 mV per degree */
int temp_tenths(void)            { return adc_read(TEMP) * 3300 / 4096 - 500; }
void servo_degrees(int degrees)  { __HAL_TIM_SET_COMPARE(&htim3, TIM_CHANNEL_1, 1000 + degrees * 1000 / 180); }
void lamp_percent(int percent)   { __HAL_TIM_SET_COMPARE(&htim3, TIM_CHANNEL_2, percent * 200); }
`;

const rtos = (main: string, config = CONFIG_H): PFile[] => [
  { name: "main.c", text: main },
  { name: "board.c", text: BOARD_C },
  { name: "board.h", text: BOARD_H },
  { name: "FreeRTOSConfig.h", text: config },
];

const OVERLAY = `/* The hardware on this bench, added to what Zephyr knows about the board. */
/ {
    leds {
        red_led: led_red {
            gpios = <&gpiob 12 GPIO_ACTIVE_HIGH>;
        };
        yellow_led: led_yellow {
            gpios = <&gpiob 13 GPIO_ACTIVE_HIGH>;
        };
        green_ext: led_green {
            gpios = <&gpiob 14 GPIO_ACTIVE_HIGH>;
        };
    };

    buttons {
        compatible = "gpio-keys";
        button: button_0 {
            gpios = <&gpioa 0 (GPIO_PULL_UP | GPIO_ACTIVE_LOW)>;
        };
    };

    zephyr,user {
        io-channels = <&adc1 1>, <&adc1 2>;    /* knob, temperature */
    };

    aliases {
        led-red    = &red_led;
        led-yellow = &yellow_led;
        led-green  = &green_ext;
        sw0        = &button;
    };
};
`;
const zephyr = (main: string, conf: string, overlay = OVERLAY): PFile[] => [
  { name: "main.c", text: main },
  { name: "prj.conf", text: conf },
  { name: "app.overlay", text: overlay },
];

export const PROJECTS: Project[] = [
  /* ---------------------------------------------------------------- first steps */
  {
    id: "blink-registers",
    kind: "bare",
    group: "First steps",
    title: "Blink with registers",
    tab: "pins",
    about: [
      "The smallest useful program. Three register writes make PC13 blink, and there is no library in between.",
      "The LED sits between 3.3 V and the pin, so it lights when the pin is low.",
    ],
    tries: ["Delete the line that enables the clock and run again. The Problems panel tells you what happened.", "Change the delay and measure the new period under Pins."],
    files: [
      {
        name: "main.c",
        text: `#include "stm32f1xx.h"

static void wait(volatile uint32_t n)
{
    while (n--) { }
}

int main(void)
{
    RCC->APB2ENR |= RCC_APB2ENR_IOPCEN;      /* 1. give port C a clock */

    GPIOC->CRH &= ~(0xFu << 20);             /* 2. PC13: output, 2 MHz */
    GPIOC->CRH |=  (0x2u << 20);

    while (1) {
        GPIOC->BSRR = 1u << (13 + 16);       /* 3. low: LED on */
        wait(800000);
        GPIOC->BSRR = 1u << 13;              /*    high: LED off */
        wait(800000);
    }
}
`,
      },
    ],
  },
  {
    id: "button-interrupt",
    kind: "bare",
    group: "First steps",
    title: "Button interrupt",
    tab: "pins",
    about: [
      "The button pulls PA0 to ground. EXTI turns that falling edge into an interrupt, and the handler only sets a flag.",
      "Between presses the processor sleeps with WFI, so it uses almost no time at all.",
    ],
    tries: ["Remove the line that clears EXTI->PR. The handler then never stops running.", "Remove the word volatile and read the warning."],
    files: [
      {
        name: "main.c",
        text: `#include "stm32f1xx.h"
#include <stdio.h>

static volatile uint8_t  pressed;
static uint32_t presses;

void EXTI0_IRQHandler(void)
{
    EXTI->PR = 1u << 0;                      /* clear the flag first */
    pressed = 1;
}

int main(void)
{
    RCC->APB2ENR |= RCC_APB2ENR_IOPAEN | RCC_APB2ENR_IOPBEN | RCC_APB2ENR_AFIOEN;

    /* PA0: input with pull-up */
    GPIOA->CRL = (GPIOA->CRL & ~0xFu) | 0x8u;
    GPIOA->ODR |= 1u << 0;

    /* PB12: output, red LED */
    GPIOB->CRH = (GPIOB->CRH & ~(0xFu << 16)) | (0x2u << 16);

    /* line 0 listens to port A, falling edge */
    AFIO->EXTICR[0] &= ~0xFu;
    EXTI->FTSR |= 1u << 0;
    EXTI->IMR  |= 1u << 0;
    NVIC_EnableIRQ(EXTI0_IRQn);

    printf("Press the button.\\n");
    while (1) {
        if (pressed) {
            pressed = 0;
            presses++;
            GPIOB->ODR ^= 1u << 12;
            printf("press %lu\\n", presses);
        }
        __WFI();                             /* sleep until something happens */
    }
}
`,
      },
    ],
  },
  {
    id: "knob-pwm",
    kind: "hal",
    group: "First steps",
    title: "Knob, servo and lamp",
    tab: "serial",
    about: [
      "The knob sets a voltage on PA1. The ADC turns it into a number, and TIM3 turns that number into two PWM signals.",
      "PA6 moves the servo and PA7 dims the lamp. This version uses the HAL library.",
    ],
    tries: ["Turn the knob and watch both outputs.", "Change the prescaler from 71 to 35. The servo stops working, because the pulses are only half as long."],
    files: [
      {
        name: "main.c",
        text: `#include "main.h"
#include <stdio.h>

int main(void)
{
    HAL_Init();
    SystemClock_Config();
    __HAL_RCC_GPIOA_CLK_ENABLE();

    GPIO_InitTypeDef g = {0};
    g.Pin  = GPIO_PIN_1;                     /* knob */
    g.Mode = GPIO_MODE_ANALOG;
    HAL_GPIO_Init(GPIOA, &g);
    g.Pin  = GPIO_PIN_6 | GPIO_PIN_7;        /* servo, lamp */
    g.Mode = GPIO_MODE_AF_PP;
    HAL_GPIO_Init(GPIOA, &g);

    /* TIM3: 1 us per tick, 20 ms per period */
    htim3.Init.Prescaler = 72 - 1;
    htim3.Init.Period    = 20000 - 1;
    HAL_TIM_PWM_Init(&htim3);
    TIM_OC_InitTypeDef oc = { .OCMode = TIM_OCMODE_PWM1, .Pulse = 1500 };
    HAL_TIM_PWM_ConfigChannel(&htim3, &oc, TIM_CHANNEL_1);
    HAL_TIM_PWM_ConfigChannel(&htim3, &oc, TIM_CHANNEL_2);
    HAL_TIM_PWM_Start(&htim3, TIM_CHANNEL_1);
    HAL_TIM_PWM_Start(&htim3, TIM_CHANNEL_2);

    ADC_ChannelConfTypeDef ch = { .Channel = ADC_CHANNEL_1, .Rank = 1,
                                  .SamplingTime = ADC_SAMPLETIME_55CYCLES_5 };
    HAL_ADC_Init(&hadc1);
    HAL_ADCEx_Calibration_Start(&hadc1);
    HAL_ADC_ConfigChannel(&hadc1, &ch);

    uint32_t n = 0;
    while (1) {
        HAL_ADC_Start(&hadc1);
        HAL_ADC_PollForConversion(&hadc1, 10);
        uint32_t raw = HAL_ADC_GetValue(&hadc1);

        __HAL_TIM_SET_COMPARE(&htim3, TIM_CHANNEL_1, 1000 + raw * 1000 / 4095);
        __HAL_TIM_SET_COMPARE(&htim3, TIM_CHANNEL_2, raw * 20000 / 4095);

        if (n++ % 10 == 0)
            printf("raw %4lu  %lu mV\\n", raw, raw * 3300 / 4096);
        HAL_Delay(50);
    }
}
`,
      },
    ],
  },
  {
    id: "serial-commands",
    kind: "hal",
    group: "First steps",
    title: "Serial commands",
    tab: "serial",
    about: [
      "Type a command in the serial monitor. Each byte raises an interrupt, and a complete line is handled in the main loop.",
      "Known commands are red, yellow, green and off.",
    ],
    tries: ["Send “red” and then “off”.", "Add a command of your own, such as “blink”."],
    files: [
      {
        name: "main.c",
        text: `#include "main.h"
#include <stdio.h>
#include <string.h>

static uint8_t rx;
static char line[32];
static volatile uint8_t len, ready;

/* one byte has arrived */
void HAL_UART_RxCpltCallback(UART_HandleTypeDef *huart)
{
    if (!ready) {
        if (rx == '\\n' || rx == '\\r') {
            line[len] = 0;
            ready = len > 0;
            len = 0;
        } else if (len < sizeof line - 1) {
            line[len++] = rx;
        }
    }
    HAL_UART_Receive_IT(huart, &rx, 1);      /* ask for the next one */
}

int main(void)
{
    HAL_Init();
    SystemClock_Config();
    __HAL_RCC_GPIOB_CLK_ENABLE();
    GPIO_InitTypeDef g = { .Pin = GPIO_PIN_12 | GPIO_PIN_13 | GPIO_PIN_14,
                           .Mode = GPIO_MODE_OUTPUT_PP, .Speed = GPIO_SPEED_FREQ_LOW };
    HAL_GPIO_Init(GPIOB, &g);

    HAL_UART_Init(&huart1);
    HAL_NVIC_SetPriority(USART1_IRQn, 5, 0);
    HAL_NVIC_EnableIRQ(USART1_IRQn);
    HAL_UART_Receive_IT(&huart1, &rx, 1);

    printf("Commands: red, yellow, green, off\\n");
    while (1) {
        if (ready) {
            uint16_t pin = 0;
            if (strcmp(line, "red") == 0)         pin = GPIO_PIN_12;
            else if (strcmp(line, "yellow") == 0) pin = GPIO_PIN_13;
            else if (strcmp(line, "green") == 0)  pin = GPIO_PIN_14;

            if (pin)                          HAL_GPIO_TogglePin(GPIOB, pin);
            else if (strcmp(line, "off") == 0) HAL_GPIO_WritePin(GPIOB, g.Pin, GPIO_PIN_RESET);
            printf("%s: %s\\n", line, pin || strcmp(line, "off") == 0 ? "ok" : "unknown");
            ready = 0;
        }
        __WFI();
    }
}
`,
      },
    ],
  },

  /* ---------------------------------------------------------------- FreeRTOS */
  {
    id: "freertos-blink",
    kind: "freertos",
    group: "FreeRTOS",
    title: "Three tasks, three LEDs",
    tab: "tasks",
    about: [
      "One function, three tasks. Each task gets its own LED and its own period through the parameter.",
      "All of them wait nearly all the time. Look at the timeline: the processor is idle for more than 99 percent.",
    ],
    tries: ["Replace vTaskDelay with HAL_Delay and see how the load jumps to 100%.", "Give all three tasks the same priority."],
    files: rtos(`#include "board.h"
#include "FreeRTOS.h"
#include "task.h"

typedef struct {
    uint16_t   pin;
    TickType_t period;
} blink_t;

static const blink_t red    = { RED,    pdMS_TO_TICKS(500) };
static const blink_t yellow = { YELLOW, pdMS_TO_TICKS(300) };
static const blink_t green  = { GREEN,  pdMS_TO_TICKS(125) };

static void blink_task(void *arg)
{
    const blink_t *b = arg;
    for (;;) {
        led_toggle(b->pin);
        vTaskDelay(b->period);
    }
}

int main(void)
{
    board_init();

    xTaskCreate(blink_task, "Red",    128, (void *)&red,    1, NULL);
    xTaskCreate(blink_task, "Yellow", 128, (void *)&yellow, 2, NULL);
    xTaskCreate(blink_task, "Green",  128, (void *)&green,  3, NULL);

    vTaskStartScheduler();
    while (1) { }                            /* never reached */
}
`),
  },
  {
    id: "freertos-scheduler",
    kind: "freertos",
    group: "FreeRTOS",
    title: "Who runs when",
    tab: "tasks",
    about: [
      "Three tasks with real work to do. High runs every 20 ms and always cuts in. The two workers share priority 1 and take turns on every tick.",
      "Zoom into the timeline to see the time slices.",
    ],
    tries: ["Set configUSE_TIME_SLICING to 0 in FreeRTOSConfig.h. Worker B then never runs.", "Raise the priority of Worker B to 2."],
    files: rtos(`#include "board.h"
#include "FreeRTOS.h"
#include "task.h"
#include "lab.h"                             /* work_ms(): pretend to be busy */

static void high_task(void *arg)
{
    TickType_t last = xTaskGetTickCount();
    for (;;) {
        led(RED, 1);
        work_ms(4);
        led(RED, 0);
        vTaskDelayUntil(&last, pdMS_TO_TICKS(20));
    }
}

static void worker_task(void *arg)
{
    uint16_t pin = (uint32_t)arg;
    for (;;) {
        work_ms(1);
        led_toggle(pin);
    }
}

int main(void)
{
    board_init();
    xTaskCreate(high_task,   "High",     128, NULL,           3, NULL);
    xTaskCreate(worker_task, "Worker A", 128, (void *)YELLOW, 1, NULL);
    xTaskCreate(worker_task, "Worker B", 128, (void *)GREEN,  1, NULL);
    vTaskStartScheduler();
    while (1) { }
}
`),
  },
  {
    id: "freertos-queue",
    kind: "freertos",
    group: "FreeRTOS",
    title: "Sensor to display through a queue",
    tab: "tasks",
    about: [
      "The Sensor task measures ten times per second and puts each reading into a queue. The Display task sleeps until something arrives.",
      "Printing takes about 2 ms, because every character needs 87 µs on the wire. The queue keeps the sensor independent of that.",
    ],
    tries: ["Make Display slower with vTaskDelay(300). The queue fills up, and the analyzer reports lost data.", "Turn the knob and watch the printed value."],
    files: rtos(`#include "board.h"
#include "FreeRTOS.h"
#include "task.h"
#include "queue.h"
#include <stdio.h>

typedef struct {
    uint32_t ms;
    uint16_t raw;
} reading_t;

static QueueHandle_t readings;

static void sensor_task(void *arg)
{
    TickType_t last = xTaskGetTickCount();
    for (;;) {
        reading_t r = { .ms = xTaskGetTickCount(), .raw = adc_read(KNOB) };
        if (xQueueSend(readings, &r, 0) != pdTRUE)
            led(RED, 1);                     /* queue full: a reading is lost */
        vTaskDelayUntil(&last, pdMS_TO_TICKS(100));
    }
}

static void display_task(void *arg)
{
    reading_t r;
    for (;;) {
        xQueueReceive(readings, &r, portMAX_DELAY);
        led_toggle(GREEN);
        printf("%6lu ms: %4u\\n", r.ms, r.raw);
    }
}

int main(void)
{
    board_init();
    readings = xQueueCreate(5, sizeof(reading_t));
    configASSERT(readings);

    xTaskCreate(sensor_task,  "Sensor",  160, NULL, 3, NULL);
    xTaskCreate(display_task, "Display", 256, NULL, 1, NULL);
    vTaskStartScheduler();
    while (1) { }
}
`),
  },
  {
    id: "freertos-button",
    kind: "freertos",
    group: "FreeRTOS",
    title: "Interrupt wakes a task",
    tab: "tasks",
    about: [
      "The interrupt handler gives a semaphore and leaves. The Button task, which was blocked, does the real work.",
      "portYIELD_FROM_ISR makes sure that the switch happens at once, and not at the next tick.",
    ],
    tries: ["Press the button and find the moment in the timeline.", "Remove the portYIELD_FROM_ISR line. The task then starts up to 1 ms later."],
    files: rtos(`#include "board.h"
#include "FreeRTOS.h"
#include "task.h"
#include "semphr.h"
#include "lab.h"
#include <stdio.h>

static SemaphoreHandle_t button;

/* called by the HAL from EXTI0_IRQHandler */
void HAL_GPIO_EXTI_Callback(uint16_t pin)
{
    BaseType_t woken = pdFALSE;
    xSemaphoreGiveFromISR(button, &woken);
    portYIELD_FROM_ISR(woken);               /* switch now if needed */
}

static void button_task(void *arg)
{
    int n = 0;
    for (;;) {
        xSemaphoreTake(button, portMAX_DELAY);
        led_toggle(RED);
        printf("press %d\\n", ++n);
        vTaskDelay(pdMS_TO_TICKS(200));      /* debounce */
        xSemaphoreTake(button, 0);           /* forget bounces */
    }
}

static void busy_task(void *arg)
{
    for (;;) {
        work_ms(5);
        led_toggle(GREEN);
        vTaskDelay(1);
    }
}

int main(void)
{
    board_init();
    button = xSemaphoreCreateBinary();
    xTaskCreate(button_task, "Button", 200, NULL, 3, NULL);
    xTaskCreate(busy_task,   "Busy",   128, NULL, 1, NULL);
    vTaskStartScheduler();
    while (1) { }
}
`),
  },
  {
    id: "freertos-inversion",
    kind: "freertos",
    group: "FreeRTOS",
    title: "Priority inversion, live",
    tab: "tasks",
    about: [
      "Low takes a lock. High needs the same lock and waits. Then Medium starts, which needs no lock at all, and keeps Low from finishing. So High waits for Medium, although it is more important.",
      "This happened on the Mars Pathfinder in 1997. A mutex solves it, because it lends Low the priority of High.",
    ],
    tries: ["Run it and read the finding in the analyzer.", "Set USE_MUTEX to 1 and compare the timeline."],
    files: rtos(`#include "board.h"
#include "FreeRTOS.h"
#include "task.h"
#include "semphr.h"
#include "lab.h"

#define USE_MUTEX  0                         /* set to 1 to fix it */

static SemaphoreHandle_t bus;

static void low_task(void *arg)
{
    for (;;) {
        xSemaphoreTake(bus, portMAX_DELAY);
        led(YELLOW, 1);
        work_ms(10);                         /* uses the shared bus */
        led(YELLOW, 0);
        xSemaphoreGive(bus);
        vTaskDelay(pdMS_TO_TICKS(100));
    }
}

static void medium_task(void *arg)
{
    vTaskDelay(pdMS_TO_TICKS(5));
    for (;;) {
        led(GREEN, 1);
        work_ms(40);                         /* needs no bus */
        led(GREEN, 0);
        vTaskDelay(pdMS_TO_TICKS(110));
    }
}

static void high_task(void *arg)
{
    vTaskDelay(pdMS_TO_TICKS(3));
    for (;;) {
        xSemaphoreTake(bus, portMAX_DELAY);
        led(RED, 1);
        work_ms(2);
        led(RED, 0);
        xSemaphoreGive(bus);
        vTaskDelay(pdMS_TO_TICKS(50));
    }
}

int main(void)
{
    board_init();
#if USE_MUTEX
    bus = xSemaphoreCreateMutex();
#else
    bus = xSemaphoreCreateBinary();
    xSemaphoreGive(bus);
#endif
    xTaskCreate(low_task,    "Low",    128, NULL, 1, NULL);
    xTaskCreate(medium_task, "Medium", 128, NULL, 2, NULL);
    xTaskCreate(high_task,   "High",   128, NULL, 3, NULL);
    vTaskStartScheduler();
    while (1) { }
}
`),
  },

  /* ---------------------------------------------------------------- Zephyr */
  {
    id: "zephyr-blinky",
    kind: "zephyr",
    group: "Zephyr",
    title: "Blinky",
    tab: "tasks",
    about: [
      "The classic first program of Zephyr. The code never names a pin. It asks the devicetree for the alias led0, and the board file says that this is PC13, active low.",
      "gpio_pin_set_dt works with logical values. 1 means on, whatever the wiring.",
    ],
    tries: ["Change led0 to led_red. Now PB12 blinks, and no other line changes.", "Remove CONFIG_GPIO=y from prj.conf and read the error."],
    files: zephyr(
      `#include <zephyr/kernel.h>
#include <zephyr/drivers/gpio.h>

/* "led0" is an alias in the devicetree */
#define LED0_NODE DT_ALIAS(led0)

static const struct gpio_dt_spec led = GPIO_DT_SPEC_GET(LED0_NODE, gpios);

int main(void)
{
    int on = 0;

    if (!gpio_is_ready_dt(&led)) {
        return 0;
    }
    gpio_pin_configure_dt(&led, GPIO_OUTPUT_INACTIVE);

    while (1) {
        on = !on;
        gpio_pin_set_dt(&led, on);           /* 1 = on, also when active low */
        printk("LED is %s\\n", on ? "on" : "off");
        k_msleep(500);
    }
}
`,
      `CONFIG_GPIO=y
`,
    ),
  },
  {
    id: "zephyr-threads",
    kind: "zephyr",
    group: "Zephyr",
    title: "Threads and a message queue",
    tab: "tasks",
    about: [
      "K_THREAD_DEFINE creates a thread at build time, with its stack and priority. The sampler sends readings through a message queue, and the logger prints them.",
      "In Zephyr a smaller number means more urgent. That is the opposite of FreeRTOS.",
    ],
    tries: ["Give the logger priority 3 and the sampler 5. What changes in the timeline?", "Set the delay of the logger thread to 1000 and see the queue fill."],
    files: zephyr(
      `#include <zephyr/kernel.h>
#include <zephyr/drivers/gpio.h>
#include <zephyr/drivers/adc.h>
#include <zephyr/logging/log.h>

LOG_MODULE_REGISTER(app, LOG_LEVEL_INF);

struct reading {
    int64_t ms;
    int32_t mv;
};

K_MSGQ_DEFINE(readings, sizeof(struct reading), 8, 4);

static const struct gpio_dt_spec led  = GPIO_DT_SPEC_GET(DT_ALIAS(led_green), gpios);
static const struct adc_dt_spec  knob = ADC_DT_SPEC_GET_BY_IDX(DT_PATH(zephyr_user), 0);

static void sampler(void *a, void *b, void *c)
{
    int16_t raw;
    struct adc_sequence seq = { .buffer = &raw, .buffer_size = sizeof(raw) };

    adc_channel_setup_dt(&knob);
    adc_sequence_init_dt(&knob, &seq);

    while (1) {
        struct reading r = { .ms = k_uptime_get() };

        adc_read_dt(&knob, &seq);
        r.mv = raw;
        adc_raw_to_millivolts_dt(&knob, &r.mv);

        if (k_msgq_put(&readings, &r, K_NO_WAIT) != 0) {
            LOG_WRN("queue full");
        }
        k_msleep(200);
    }
}

static void logger(void *a, void *b, void *c)
{
    struct reading r;

    gpio_pin_configure_dt(&led, GPIO_OUTPUT_INACTIVE);
    while (1) {
        k_msgq_get(&readings, &r, K_FOREVER);
        gpio_pin_toggle_dt(&led);
        LOG_INF("%d ms: %d mV", (int)r.ms, r.mv);
    }
}

/*              name        stack  entry                  prio opt delay */
K_THREAD_DEFINE(sampler_id, 768,  sampler, NULL, NULL, NULL, 3, 0, 0);
K_THREAD_DEFINE(logger_id,  1024, logger,  NULL, NULL, NULL, 7, 0, 0);

int main(void)
{
    LOG_INF("started");
    return 0;                                /* the other threads carry on */
}
`,
      `CONFIG_GPIO=y
CONFIG_ADC=y
CONFIG_LOG=y
CONFIG_THREAD_NAME=y
`,
    ),
  },
  {
    id: "zephyr-button",
    kind: "zephyr",
    group: "Zephyr",
    title: "Button, callback and work queue",
    tab: "tasks",
    about: [
      "The callback runs inside the interrupt, so it only schedules work for 30 ms later. Each bounce moves that moment, and the work runs once when the contact is quiet.",
      "The handler runs in the system work queue. That is a thread Zephyr starts for you.",
    ],
    tries: ["Press the button and find the interrupt, the pause and the work item in the timeline.", "Replace k_work_reschedule with k_work_submit and give up debouncing."],
    files: zephyr(
      `#include <zephyr/kernel.h>
#include <zephyr/drivers/gpio.h>

static const struct gpio_dt_spec led    = GPIO_DT_SPEC_GET(DT_ALIAS(led_red), gpios);
static const struct gpio_dt_spec button = GPIO_DT_SPEC_GET(DT_ALIAS(sw0), gpios);

static struct gpio_callback button_cb;
static int presses;

/* runs in the system work queue, 30 ms after the last edge */
static void button_work(struct k_work *work)
{
    if (gpio_pin_get_dt(&button)) {
        gpio_pin_toggle_dt(&led);
        printk("press %d\\n", ++presses);
    }
}
K_WORK_DELAYABLE_DEFINE(debounce, button_work);

/* runs in the interrupt: only pass the job on */
static void button_isr(const struct device *port, struct gpio_callback *cb, uint32_t pins)
{
    k_work_reschedule(&debounce, K_MSEC(30));
}

int main(void)
{
    gpio_pin_configure_dt(&led, GPIO_OUTPUT_INACTIVE);
    gpio_pin_configure_dt(&button, GPIO_INPUT);
    gpio_pin_interrupt_configure_dt(&button, GPIO_INT_EDGE_BOTH);
    gpio_init_callback(&button_cb, button_isr, BIT(button.pin));
    gpio_add_callback(button.port, &button_cb);

    printk("Press the button.\\n");
    return 0;
}
`,
      `CONFIG_GPIO=y
`,
    ),
  },

  ...FLASH_PROJECTS(rtos, [
    { name: "board.c", text: BOARD_C },
    { name: "board.h", text: BOARD_H },
  ]),

  /* ---------------------------------------------------------------- applications */
  {
    id: "app-climate",
    kind: "freertos",
    group: "Applications",
    title: "Climate controller (FreeRTOS)",
    tab: "tasks",
    about: [
      "A complete small product. It measures the temperature, opens a vent with the servo, warns with the red LED and takes commands over the serial port.",
      "Five tasks share the work. Sensor fills a queue, Control decides, Console listens, Log is the only one that prints, and Supervisor feeds the watchdog only when all the others have reported in.",
      "Read it from the bottom: main() shows the whole design in a few lines.",
    ],
    tries: ["Move the temperature above the target and watch the vent open.", "Type “set 30” in the serial monitor.", "Type “hang”. Control stops, the supervisor notices and the watchdog restarts the chip."],
    files: rtos(`#include "board.h"
#include "FreeRTOS.h"
#include "task.h"
#include "queue.h"
#include "semphr.h"
#include "event_groups.h"
#include "timers.h"
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

/* every task sets its bit to show that it is alive */
#define ALIVE_SENSOR   (1 << 0)
#define ALIVE_CONTROL  (1 << 1)
#define ALIVE_ALL      (ALIVE_SENSOR | ALIVE_CONTROL)

static QueueHandle_t      temps;             /* int, tenths of a degree */
static QueueHandle_t      lines;             /* text for the Log task */
static QueueHandle_t      keys;              /* bytes from the serial port */
static SemaphoreHandle_t  lock;              /* protects target */
static EventGroupHandle_t alive;
static int target = 260;                     /* 26.0 degrees */
static volatile int hang;
static uint8_t rx;

static void say(const char *text)
{
    char buf[40];
    strncpy(buf, text, sizeof buf - 1);
    buf[sizeof buf - 1] = 0;
    xQueueSend(lines, buf, 0);
}

/* ---- tasks, most urgent first */

static void sensor_task(void *arg)
{
    TickType_t last = xTaskGetTickCount();
    for (;;) {
        int sum = 0;
        for (int i = 0; i < 8; i++) sum += temp_tenths();
        int t = sum / 8;
        xQueueOverwrite(temps, &t);          /* only the newest value counts */
        xEventGroupSetBits(alive, ALIVE_SENSOR);
        vTaskDelayUntil(&last, pdMS_TO_TICKS(100));
    }
}

static void control_task(void *arg)
{
    int t, was = -100;
    char buf[40];
    for (;;) {
        xQueueReceive(temps, &t, portMAX_DELAY);
        while (hang) { }                     /* a bug on purpose, see "hang" */

        xSemaphoreTake(lock, portMAX_DELAY);
        int goal = target;
        xSemaphoreGive(lock);

        int open = (t - goal) * 3;           /* 3 degrees of vent per 0.1 degree */
        if (open < 0)   open = 0;
        if (open > 180) open = 180;
        servo_degrees(open);
        led(RED, t > goal + 50);

        if (abs(open - was) > 9) {           /* only report real changes */
            was = open;
            snprintf(buf, sizeof buf, "%d.%d C, vent %d", t / 10, abs(t % 10), open);
            say(buf);
        }
        xEventGroupSetBits(alive, ALIVE_CONTROL);
    }
}

static void console_task(void *arg)
{
    char cmd[24];
    unsigned n = 0;
    uint8_t c;
    for (;;) {
        xQueueReceive(keys, &c, portMAX_DELAY);
        if (c != '\\n' && c != '\\r') {
            if (n < sizeof cmd - 1) cmd[n++] = c;
            continue;
        }
        cmd[n] = 0;
        n = 0;
        if (strncmp(cmd, "set ", 4) == 0) {
            xSemaphoreTake(lock, portMAX_DELAY);
            target = atoi(cmd + 4) * 10;
            xSemaphoreGive(lock);
            say("new target set");
        } else if (strcmp(cmd, "hang") == 0) {
            say("Control hangs now");
            hang = 1;
        } else if (cmd[0]) {
            say("use: set <degrees>, hang");
        }
    }
}

static void log_task(void *arg)
{
    char buf[40];
    for (;;) {
        xQueueReceive(lines, buf, portMAX_DELAY);
        printf("%s\\n", buf);
    }
}

static void supervisor_task(void *arg)
{
    for (;;) {
        EventBits_t b = xEventGroupWaitBits(alive, ALIVE_ALL, pdTRUE, pdTRUE, pdMS_TO_TICKS(500));
        if ((b & ALIVE_ALL) == ALIVE_ALL)
            HAL_IWDG_Refresh(&hiwdg);        /* everybody is alive */
        else
            printf("a task is missing, no refresh\\n");
        vTaskDelay(pdMS_TO_TICKS(200));
    }
}

static void heartbeat(TimerHandle_t t) { led_toggle(GREEN); }

/* a byte from the serial port */
void HAL_UART_RxCpltCallback(UART_HandleTypeDef *huart)
{
    BaseType_t woken = pdFALSE;
    xQueueSendFromISR(keys, &rx, &woken);
    HAL_UART_Receive_IT(huart, &rx, 1);
    portYIELD_FROM_ISR(woken);
}

int main(void)
{
    board_init();

    temps = xQueueCreate(1, sizeof(int));
    lines = xQueueCreate(6, 40);
    keys  = xQueueCreate(32, 1);
    lock  = xSemaphoreCreateMutex();
    alive = xEventGroupCreate();

    HAL_UART_Init(&huart1);
    HAL_NVIC_SetPriority(USART1_IRQn, 6, 0);
    HAL_NVIC_EnableIRQ(USART1_IRQn);
    HAL_UART_Receive_IT(&huart1, &rx, 1);

    hiwdg.Init.Prescaler = IWDG_PRESCALER_32;
    hiwdg.Init.Reload    = 1875;             /* about 1.5 s */
    HAL_IWDG_Init(&hiwdg);

    xTaskCreate(supervisor_task, "Supervisor", 192, NULL, 5, NULL);
    xTaskCreate(sensor_task,     "Sensor",     160, NULL, 4, NULL);
    xTaskCreate(control_task,    "Control",    224, NULL, 3, NULL);
    xTaskCreate(console_task,    "Console",    192, NULL, 2, NULL);
    xTaskCreate(log_task,        "Log",        224, NULL, 1, NULL);

    TimerHandle_t beat = xTimerCreate("heartbeat", pdMS_TO_TICKS(500), pdTRUE, NULL, heartbeat);
    xTimerStart(beat, 0);

    printf("Climate controller. Try: set 30\\n");
    vTaskStartScheduler();
    while (1) { }
}
`),
  },
  {
    id: "app-datalogger",
    kind: "zephyr",
    group: "Applications",
    title: "Data logger (Zephyr)",
    tab: "tasks",
    about: [
      "A logger that samples the temperature with an exact timer, keeps statistics and prints a summary. The button sets a mark in the log.",
      "It uses one of everything Zephyr offers: a kernel timer, a semaphore, a message queue, a mutex, a work item and three threads.",
    ],
    tries: ["Press the button to add a mark.", "Change SAMPLE_MS to 20 and watch the load.", "Find the timer interrupt that releases the sampler in the timeline."],
    files: zephyr(
      `#include <zephyr/kernel.h>
#include <zephyr/drivers/gpio.h>
#include <zephyr/drivers/adc.h>
#include <zephyr/logging/log.h>

LOG_MODULE_REGISTER(logger, LOG_LEVEL_INF);

#define SAMPLE_MS 100

static const struct gpio_dt_spec led    = GPIO_DT_SPEC_GET(DT_ALIAS(led_green), gpios);
static const struct gpio_dt_spec alarm  = GPIO_DT_SPEC_GET(DT_ALIAS(led_red), gpios);
static const struct gpio_dt_spec button = GPIO_DT_SPEC_GET(DT_ALIAS(sw0), gpios);
static const struct adc_dt_spec  temp   = ADC_DT_SPEC_GET_BY_IDX(DT_PATH(zephyr_user), 1);

struct stats {
    int min, max, sum, n;
};

K_SEM_DEFINE(tick, 0, 1);
K_MSGQ_DEFINE(samples, sizeof(int), 16, 4);
K_MUTEX_DEFINE(stats_lock);
static struct stats st = { .min = 9999, .max = -9999 };
static int marks;

/* ---- timer interrupt: exact rhythm */
static void on_tick(struct k_timer *t)
{
    k_sem_give(&tick);
}
K_TIMER_DEFINE(sample_timer, on_tick, NULL);

/* ---- button: interrupt, then work item */
static void mark_work(struct k_work *w)
{
    LOG_INF("--- mark %d ---", ++marks);
}
K_WORK_DELAYABLE_DEFINE(mark, mark_work);

static struct gpio_callback cb;
static void pressed(const struct device *port, struct gpio_callback *c, uint32_t pins)
{
    k_work_reschedule(&mark, K_MSEC(20));
}

/* ---- threads */
static void sampler(void *a, void *b, void *c)
{
    int16_t raw;
    struct adc_sequence seq = { .buffer = &raw, .buffer_size = sizeof(raw) };

    adc_channel_setup_dt(&temp);
    adc_sequence_init_dt(&temp, &seq);
    while (1) {
        k_sem_take(&tick, K_FOREVER);
        adc_read_dt(&temp, &seq);
        int32_t mv = raw;
        adc_raw_to_millivolts_dt(&temp, &mv);
        int tenths = mv - 500;               /* TMP36 */
        k_msgq_put(&samples, &tenths, K_NO_WAIT);
    }
}

static void analyser(void *a, void *b, void *c)
{
    int t;

    while (1) {
        k_msgq_get(&samples, &t, K_FOREVER);
        k_mutex_lock(&stats_lock, K_FOREVER);
        st.min = MIN(st.min, t);
        st.max = MAX(st.max, t);
        st.sum += t;
        st.n++;
        k_mutex_unlock(&stats_lock);
        gpio_pin_set_dt(&alarm, t > 350);
        gpio_pin_toggle_dt(&led);
    }
}

static void reporter(void *a, void *b, void *c)
{
    while (1) {
        k_sleep(K_SECONDS(1));
        k_mutex_lock(&stats_lock, K_FOREVER);
        struct stats s = st;                 /* copy quickly, print later */
        st.min = 9999;
        st.max = -9999;
        st.sum = 0;
        st.n = 0;
        k_mutex_unlock(&stats_lock);
        if (s.n)
            LOG_INF("n=%d min=%d avg=%d max=%d", s.n, s.min, s.sum / s.n, s.max);
    }
}

K_THREAD_DEFINE(sampler_id,  768,  sampler,  NULL, NULL, NULL, 2, 0, 0);
K_THREAD_DEFINE(analyser_id, 768,  analyser, NULL, NULL, NULL, 4, 0, 0);
K_THREAD_DEFINE(reporter_id, 1024, reporter, NULL, NULL, NULL, 8, 0, 0);

int main(void)
{
    gpio_pin_configure_dt(&led, GPIO_OUTPUT_INACTIVE);
    gpio_pin_configure_dt(&alarm, GPIO_OUTPUT_INACTIVE);
    gpio_pin_configure_dt(&button, GPIO_INPUT);
    gpio_pin_interrupt_configure_dt(&button, GPIO_INT_EDGE_TO_ACTIVE);
    gpio_init_callback(&cb, pressed, BIT(button.pin));
    gpio_add_callback(button.port, &cb);

    k_timer_start(&sample_timer, K_MSEC(SAMPLE_MS), K_MSEC(SAMPLE_MS));
    LOG_INF("logging every %d ms", SAMPLE_MS);
    return 0;
}
`,
      `CONFIG_GPIO=y
CONFIG_ADC=y
CONFIG_LOG=y
CONFIG_THREAD_NAME=y
CONFIG_MAIN_STACK_SIZE=1024
`,
    ),
  },

  /* ---------------------------------------------------------------- find the bug */
  {
    id: "bug-starving",
    kind: "freertos",
    group: "Find the bug",
    title: "The silent LED",
    tab: "tasks",
    about: ["The green LED should blink twice per second, but it stays dark. The code compiles without a warning, and the red LED works.", "Use the analyzer to find out which task is to blame, then repair it."],
    tries: ["Look at the states: who is ready, but never running?", "There are at least two good repairs. Which one would you choose?"],
    files: rtos(`#include "board.h"
#include "FreeRTOS.h"
#include "task.h"
#include <stdio.h>

static void monitor_task(void *arg)
{
    uint32_t start = xTaskGetTickCount();
    for (;;) {
        /* check the knob, warn when it is too high */
        led(RED, adc_read(KNOB) > 2000);
        if (xTaskGetTickCount() - start > 1000) {
            start = xTaskGetTickCount();
            printf("monitor is alive\\n");
        }
    }
}

static void blink_task(void *arg)
{
    for (;;) {
        led_toggle(GREEN);
        vTaskDelay(pdMS_TO_TICKS(250));
    }
}

int main(void)
{
    board_init();
    xTaskCreate(monitor_task, "Monitor", 256, NULL, 2, NULL);
    xTaskCreate(blink_task,   "Blink",   128, NULL, 1, NULL);
    vTaskStartScheduler();
    while (1) { }
}
`),
  },
  {
    id: "bug-deadlock",
    kind: "freertos",
    group: "Find the bug",
    title: "Works, then freezes",
    tab: "tasks",
    about: ["Two tasks share a display and a memory card. Everything runs for a moment, and then both stop for ever. The heartbeat LED still blinks, so the chip is alive.", "Find out what each task is waiting for."],
    tries: ["Look at the column that says what a task waits for.", "Repair it without removing a mutex."],
    files: rtos(`#include "board.h"
#include "FreeRTOS.h"
#include "task.h"
#include "semphr.h"
#include "lab.h"
#include <stdio.h>

static SemaphoreHandle_t display, card;

static void save_task(void *arg)
{
    for (;;) {
        xSemaphoreTake(card, portMAX_DELAY);
        work_ms(3);                          /* write a file */
        xSemaphoreTake(display, portMAX_DELAY);
        printf("saved\\n");
        xSemaphoreGive(display);
        xSemaphoreGive(card);
        vTaskDelay(pdMS_TO_TICKS(70));
    }
}

static void show_task(void *arg)
{
    for (;;) {
        xSemaphoreTake(display, portMAX_DELAY);
        work_ms(4);                          /* draw a picture */
        xSemaphoreTake(card, portMAX_DELAY);
        printf("shown\\n");
        xSemaphoreGive(card);
        xSemaphoreGive(display);
        vTaskDelay(pdMS_TO_TICKS(45));
    }
}

static void heartbeat_task(void *arg)
{
    for (;;) {
        led_toggle(GREEN);
        vTaskDelay(pdMS_TO_TICKS(200));
    }
}

int main(void)
{
    board_init();
    display = xSemaphoreCreateMutex();
    card    = xSemaphoreCreateMutex();
    xTaskCreate(save_task,      "Save",      200, NULL, 3, NULL);
    xTaskCreate(show_task,      "Show",      200, NULL, 2, NULL);
    xTaskCreate(heartbeat_task, "Heartbeat", 128, NULL, 1, NULL);
    vTaskStartScheduler();
    while (1) { }
}
`),
  },
  {
    id: "bug-interrupt",
    kind: "freertos",
    group: "Find the bug",
    title: "Crash on button press",
    tab: "serial",
    about: ["The program runs fine until somebody presses the button. Then it stops at once.", "Press the button, read the message, and repair one number."],
    tries: ["Which priorities may call FreeRTOS functions? The answer is in FreeRTOSConfig.h."],
    files: rtos(`#include "board.h"
#include "FreeRTOS.h"
#include "task.h"
#include <stdio.h>

static TaskHandle_t worker;

void HAL_GPIO_EXTI_Callback(uint16_t pin)
{
    BaseType_t woken = pdFALSE;
    vTaskNotifyGiveFromISR(worker, &woken);
    portYIELD_FROM_ISR(woken);
}

static void worker_task(void *arg)
{
    for (;;) {
        uint32_t n = ulTaskNotifyTake(pdTRUE, portMAX_DELAY);
        led_toggle(RED);
        printf("%lu event(s)\\n", n);
    }
}

static void blink_task(void *arg)
{
    for (;;) {
        led_toggle(GREEN);
        vTaskDelay(pdMS_TO_TICKS(300));
    }
}

int main(void)
{
    board_init();
    /* the button is important, so give it the best priority */
    HAL_NVIC_SetPriority(EXTI0_IRQn, 0, 0);

    xTaskCreate(worker_task, "Worker", 200, NULL, 3, &worker);
    xTaskCreate(blink_task,  "Blink",  128, NULL, 1, NULL);
    vTaskStartScheduler();
    while (1) { }
}
`),
  },
];

export const TEMPLATES: { kind: Kind; name: string; files: PFile[] }[] = [
  { kind: "bare", name: "Registers only", files: [{ name: "main.c", text: `#include "stm32f1xx.h"\n#include <stdio.h>\n\nint main(void)\n{\n    printf("Hello\\n");\n\n    while (1) {\n        /* your code */\n    }\n}\n` }] },
  { kind: "hal", name: "HAL library", files: [{ name: "main.c", text: `#include "board.h"\n#include <stdio.h>\n\nint main(void)\n{\n    board_init();\n    printf("Hello\\n");\n\n    while (1) {\n        led_toggle(GREEN);\n        HAL_Delay(500);\n    }\n}\n` }, { name: "board.c", text: BOARD_C }, { name: "board.h", text: BOARD_H }] },
  { kind: "freertos", name: "FreeRTOS", files: rtos(`#include "board.h"\n#include "FreeRTOS.h"\n#include "task.h"\n#include <stdio.h>\n\nstatic void my_task(void *arg)\n{\n    for (;;) {\n        led_toggle(GREEN);\n        vTaskDelay(pdMS_TO_TICKS(500));\n    }\n}\n\nint main(void)\n{\n    board_init();\n    xTaskCreate(my_task, "My task", 128, NULL, 1, NULL);\n    vTaskStartScheduler();\n    while (1) { }\n}\n`) },
  { kind: "zephyr", name: "Zephyr", files: zephyr(`#include <zephyr/kernel.h>\n#include <zephyr/drivers/gpio.h>\n\nstatic const struct gpio_dt_spec led = GPIO_DT_SPEC_GET(DT_ALIAS(led_green), gpios);\n\nint main(void)\n{\n    gpio_pin_configure_dt(&led, GPIO_OUTPUT_INACTIVE);\n    printk("Hello\\n");\n\n    while (1) {\n        gpio_pin_toggle_dt(&led);\n        k_msleep(500);\n    }\n}\n`, "CONFIG_GPIO=y\n") },
];
export { BOARD_DTS };
