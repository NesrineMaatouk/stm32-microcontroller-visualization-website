import type { Project } from "./projects";
import type { PFile } from "./sim";

const STORE_H = `#ifndef STORE_H
#define STORE_H
#include <stdint.h>

/* Keeps variables in the last two flash pages. Each one has a number (id).
   Copy store.c and store.h into your own project to use them. */

void store_init(void);                          /* call once, at start */
int  store_read(uint16_t id, uint32_t *value);  /* 1 = found, 0 = never saved */
int  store_write(uint16_t id, uint32_t value);  /* 1 = saved, takes about 0.2 ms */
int  store_free(void);                          /* records left before a cleanup */
void store_cleanup(void);                       /* erases a page: stops the CPU for 20 to 40 ms */

#endif
`;
const STORE_C = `/* A small key-value store in flash.

   New values are written behind the old ones, so nothing has to be erased.
   When the page is full, the newest value of each id moves to the other page.
   At every moment one complete page exists, so a power cut cannot hurt. */
#include "store.h"
#include "main.h"
#include <string.h>

#define PAGE_A   0x0800F800u                     /* page 62 */
#define PAGE_B   0x0800FC00u                     /* page 63 */
#define SLOTS    128                             /* slot 0 holds the page state */

/* page states: bits only go from 1 to 0 */
#define ERASED   0xFFFF
#define FILLING  0xEEEE
#define VALID    0x0000

typedef struct {
    uint16_t id;                                 /* 0xFFFF: empty */
    uint16_t lo, hi;
    uint16_t check;                              /* written last */
} slot_t;

static const slot_t *page;                       /* the page in use */
static int used;                                 /* first slot that is still empty */

static uint16_t check_of(const slot_t *s)
{
    uint16_t c = (uint16_t)(s->id ^ (s->lo << 1 | s->lo >> 15) ^ (s->hi << 2 | s->hi >> 14) ^ 0xA5A5);
    return c == 0xFFFF ? 0 : c;                  /* never the same as "not written yet" */
}
static uint16_t state(const slot_t *p)  { return p->id; }
/* the change from FILLING to VALID was cut off: only bits of FILLING are left */
static int half_valid(const slot_t *p)  { return (p->id & (uint16_t)~FILLING) == 0; }
static const slot_t *other(void)        { return (const slot_t *)((uint32_t)page == PAGE_A ? PAGE_B : PAGE_A); }

static int put16(const void *address, uint16_t v)
{
    return HAL_FLASH_Program(FLASH_TYPEPROGRAM_HALFWORD, (uint32_t)address, v) == HAL_OK;
}
static void erase(const slot_t *p)
{
    uint32_t bad;
    FLASH_EraseInitTypeDef e = { .TypeErase = FLASH_TYPEERASE_PAGES, .PageAddress = (uint32_t)p, .NbPages = 1 };
    HAL_FLASHEx_Erase(&e, &bad);
}
static int blank(const slot_t *s, int count)
{
    const uint16_t *p = (const uint16_t *)s;
    for (int i = 0; i < count * 4; i++)
        if (p[i] != 0xFFFF) return 0;
    return 1;
}
static int put(const slot_t *to, uint16_t id, uint32_t value)
{
    slot_t s = { id, (uint16_t)value, (uint16_t)(value >> 16), 0 };
    s.check = check_of(&s);
    return put16(&to->id, s.id) && put16(&to->lo, s.lo) && put16(&to->hi, s.hi) && put16(&to->check, s.check);
}
static const slot_t *newest(uint16_t id)
{
    for (int i = used - 1; i > 0; i--)           /* from the end: the last one counts */
        if (page[i].id == id && page[i].check == check_of(&page[i])) return &page[i];
    return NULL;
}

void store_init(void)
{
    const slot_t *a = (const slot_t *)PAGE_A, *b = (const slot_t *)PAGE_B;

    HAL_FLASH_Unlock();
    if (state(a) == VALID)        page = a;
    else if (state(b) == VALID)   page = b;
    else if (state(a) == FILLING) page = a;      /* power failed after the old page was erased */
    else if (state(b) == FILLING) page = b;
    else if (half_valid(a))       page = a;      /* power failed while it was marked */
    else if (half_valid(b))       page = b;
    else {                                       /* first start ever */
        page = a;
        if (!blank(a, SLOTS)) erase(a);
    }
    if (state(page) != VALID) put16(&page->id, VALID);
    if (!blank(other(), SLOTS)) erase(other());  /* left over from a power cut */
    HAL_FLASH_Lock();

    for (used = SLOTS; used > 1 && blank(&page[used - 1], 1); used--) { }
}

int store_read(uint16_t id, uint32_t *value)
{
    const slot_t *s = newest(id);
    if (s) *value = s->lo | (uint32_t)s->hi << 16;
    return s != NULL;
}

int store_write(uint16_t id, uint32_t value)
{
    uint32_t old;
    if (store_read(id, &old) && old == value) return 1;   /* nothing new: save the flash */
    if (used >= SLOTS) store_cleanup();
    if (used >= SLOTS) return 0;

    HAL_FLASH_Unlock();
    int ok = put(&page[used++], id, value);
    HAL_FLASH_Lock();
    return ok;
}

int store_free(void) { return SLOTS - used; }

void store_cleanup(void)
{
    const slot_t *from = page, *to = other();
    int n = 1;

    HAL_FLASH_Unlock();
    put16(&to->id, FILLING);
    for (int i = used - 1; i > 0; i--) {
        const slot_t *s = &from[i];
        int done = s->check != check_of(s);      /* skip damaged records */
        for (int k = 1; k < n && !done; k++) done = to[k].id == s->id;
        if (!done) put(&to[n++], s->id, s->lo | (uint32_t)s->hi << 16);
    }
    erase(from);                                 /* the copy is complete, so this is safe */
    put16(&to->id, VALID);
    HAL_FLASH_Lock();
    page = to;
    used = n;
}
`;
const STORE: PFile[] = [
  { name: "store.c", text: STORE_C },
  { name: "store.h", text: STORE_H },
];

export const FLASH_PROJECTS = (rtos: (main: string) => PFile[], board: PFile[]): Project[] => [
  {
    id: "flash-settings",
    kind: "hal",
    group: "Flash memory",
    title: "Save settings in flash",
    tab: "flash",
    about: [
      "The smallest useful version. One struct lives in the last page of the flash, far behind the program. It is read at start and written when you press the button.",
      "The Flash tab shows all 64 pages. Orange pages hold the program. Your data is in page 63.",
    ],
    tries: ["Turn the knob, press the button, then press Reset. The lamp keeps its brightness.", "Press Restart, or even reload this website. The data is still there.", "Change PAGE_ADDR to 0x08000000 and read what happens."],
    files: [
      {
        name: "main.c",
        text: `#include "board.h"
#include <stdio.h>
#include <string.h>

#define PAGE_ADDR  0x0800FC00u               /* page 63, the last one */
#define MAGIC      0xCAFE

typedef struct {
    uint16_t magic;                          /* is there anything at all? */
    uint16_t brightness;                     /* 0 to 100 */
    uint32_t boots;
    uint16_t check;                          /* made from all the fields above */
} settings_t;

static volatile int pressed;
void HAL_GPIO_EXTI_Callback(uint16_t pin) { pressed = 1; }

static uint16_t checksum(const settings_t *s)
{
    const uint16_t *p = (const uint16_t *)s;
    uint16_t sum = 0x5A5A;
    for (unsigned i = 0; i < offsetof(settings_t, check) / 2; i++)
        sum = (uint16_t)(sum << 1 | sum >> 15) ^ p[i];
    return sum;
}

static int load(settings_t *s)
{
    const settings_t *f = (const settings_t *)PAGE_ADDR;    /* flash is read like SRAM */
    if (f->magic != MAGIC || f->check != checksum(f)) return 0;
    *s = *f;
    return 1;
}

static int save(settings_t *s)
{
    s->magic = MAGIC;
    s->check = checksum(s);

    HAL_FLASH_Unlock();

    uint32_t bad;                            /* 1. erase the whole page */
    FLASH_EraseInitTypeDef e = { .TypeErase = FLASH_TYPEERASE_PAGES,
                                 .PageAddress = PAGE_ADDR, .NbPages = 1 };
    int ok = HAL_FLASHEx_Erase(&e, &bad) == HAL_OK;

    const uint16_t *p = (const uint16_t *)s; /* 2. write 16 bits at a time */
    for (unsigned i = 0; ok && i < sizeof *s / 2; i++)
        ok = HAL_FLASH_Program(FLASH_TYPEPROGRAM_HALFWORD, PAGE_ADDR + 2 * i, p[i]) == HAL_OK;

    HAL_FLASH_Lock();                        /* 3. lock, then compare */
    return ok && memcmp((const void *)PAGE_ADDR, s, sizeof *s) == 0;
}

int main(void)
{
    settings_t s;

    board_init();
    if (load(&s)) {
        printf("Found: brightness %u, start number %lu\\n", s.brightness, s.boots + 1);
    } else {
        printf("Nothing saved yet, using defaults\\n");
        memset(&s, 0, sizeof s);
        s.brightness = 20;
    }
    s.boots++;
    save(&s);

    while (1) {
        lamp_percent(s.brightness);
        if (pressed) {
            pressed = 0;
            s.brightness = adc_read(KNOB) * 100 / 4095;
            printf("Saving %u: %s\\n", s.brightness, save(&s) ? "ok" : "FAILED");
        }
        HAL_Delay(20);
    }
}
`,
      },
      ...board,
    ],
  },
  {
    id: "flash-store",
    kind: "hal",
    group: "Flash memory",
    title: "Many variables, power-cut safe",
    tab: "flash",
    about: [
      "Three variables are saved with a small module, store.c. New values go behind the old ones, so 127 saves need a single erase.",
      "Two pages take turns. One of them is always complete, so the data survives even when the power fails in the middle of a write.",
    ],
    tries: ["In the Flash tab, press “Cut the power at the next write”. The counter goes on from the last good value.", "Set the speed to 5× and wait until page 62 is full. Watch the data move to page 63.", "Add a variable of your own. It only needs a new id."],
    files: [
      {
        name: "main.c",
        text: `#include "board.h"
#include "store.h"
#include <stdio.h>

/* give every variable a number and never reuse it */
enum { ID_COUNTER = 1, ID_KNOB = 2, ID_PRESSES = 3 };

static volatile uint32_t presses;
void HAL_GPIO_EXTI_Callback(uint16_t pin) { presses++; }

int main(void)
{
    uint32_t counter = 0, knob = 0, n = 0;

    board_init();
    store_init();

    /* a variable that was never saved keeps its default */
    store_read(ID_COUNTER, &counter);
    store_read(ID_KNOB, &knob);
    if (store_read(ID_PRESSES, &n)) presses = n;
    printf("Start: counter %lu, knob %lu, presses %lu\\n", counter, knob, presses);

    while (1) {
        counter++;
        store_write(ID_COUNTER, counter);
        store_write(ID_KNOB, adc_read(KNOB) / 100);   /* only written when it changes */
        store_write(ID_PRESSES, presses);

        if (counter % 20 == 0)
            printf("counter %lu, %d records free\\n", counter, store_free());
        led_toggle(GREEN);
        HAL_Delay(200);
    }
}
`,
      },
      ...STORE,
      ...board,
    ],
  },
  {
    id: "flash-freeze",
    kind: "freertos",
    group: "Flash memory",
    title: "The erase that stops FreeRTOS",
    tab: "tasks",
    about: [
      "Motor runs every 5 ms with the highest priority. Another device sends 5,000 bytes per second. Save has the lowest priority and stores one value per second.",
      "Each erase stops the processor for 25 ms. The light blue bars in the timeline show it. Motor misses its turns, bytes are lost and the clock of FreeRTOS falls behind.",
      "The cure is to erase ahead of time. A write takes only 52 µs.",
    ],
    tries: ["Run it and zoom into a light blue bar.", "Set PREPARE to 1. The pages are erased before the work begins, and the losses are gone.", "Give Save the highest priority, or the lowest. It makes no difference."],
    files: rtos(`#include "board.h"
#include "FreeRTOS.h"
#include "task.h"
#include "lab.h"
#include <stdio.h>

#define PREPARE    0                         /* 1: erase before the work starts */

#define DATA_PAGE  0x0800F800u               /* pages 62 and 63 */
#define DATA_END   0x08010000u

static volatile uint32_t lost, received;
static uint32_t next = DATA_PAGE;

/* no FreeRTOS calls in here: just count what is missing */
void USART1_IRQHandler(void)
{
    static uint8_t expected;
    if (USART1->SR & USART_SR_RXNE) {
        uint8_t b = USART1->DR;
        lost += (uint8_t)(b - expected);
        expected = b + 1;
        received++;
    }
}

static void erase(uint32_t address, uint32_t pages)
{
    uint32_t bad;
    FLASH_EraseInitTypeDef e = { .TypeErase = FLASH_TYPEERASE_PAGES,
                                 .PageAddress = address, .NbPages = pages };
    HAL_FLASHEx_Erase(&e, &bad);             /* nothing else runs until this is done */
}

static void motor_task(void *arg)            /* must run every 5 ms */
{
    TickType_t last = xTaskGetTickCount();
    for (;;) {
        led_toggle(YELLOW);
        work_us(400);
        vTaskDelayUntil(&last, pdMS_TO_TICKS(5));
    }
}

static void save_task(void *arg)
{
    for (uint32_t n = 1;; n++) {
        vTaskDelay(pdMS_TO_TICKS(1000));
        HAL_FLASH_Unlock();
        if (!PREPARE) {
            erase(DATA_PAGE, 1);             /* same place again and again */
            next = DATA_PAGE;
        }
        if (next < DATA_END) {
            HAL_FLASH_Program(FLASH_TYPEPROGRAM_WORD, next, n);
            next += 4;                       /* the next value goes behind it */
        }
        HAL_FLASH_Lock();
    }
}

static void report_task(void *arg)
{
    uint32_t t0 = DWT->CYCCNT, k0 = xTaskGetTickCount();
    for (;;) {
        vTaskDelay(pdMS_TO_TICKS(990));
        uint32_t real = (DWT->CYCCNT - t0) / 72000;
        uint32_t seen = xTaskGetTickCount() - k0;
        int late = real > seen ? real - seen : 0;
        printf("%lu bytes, %lu lost, FreeRTOS is %d ms late\\n", received, lost, late);
    }
}

int main(void)
{
    board_init();
    CoreDebug->DEMCR |= CoreDebug_DEMCR_TRCENA_Msk;     /* count cycles */
    DWT->CTRL |= DWT_CTRL_CYCCNTENA_Msk;

    HAL_FLASH_Unlock();
    if (PREPARE) erase(DATA_PAGE, 2);        /* nobody is waiting yet */
    HAL_FLASH_Lock();

    HAL_UART_Init(&huart1);
    USART1->CR1 |= USART_CR1_RXNEIE;
    HAL_NVIC_SetPriority(USART1_IRQn, 2, 0);
    HAL_NVIC_EnableIRQ(USART1_IRQn);
    lab_stream(5000);                        /* another device starts to send */

    xTaskCreate(motor_task,  "Motor",  128, NULL, 4, NULL);
    xTaskCreate(report_task, "Report", 256, NULL, 2, NULL);
    xTaskCreate(save_task,   "Save",   192, NULL, 1, NULL);
    vTaskStartScheduler();
    while (1) { }
}
`),
  },
  {
    id: "flash-ram",
    kind: "freertos",
    group: "Flash memory",
    title: "Stay awake during an erase",
    tab: "tasks",
    about: [
      "Sometimes an erase cannot wait. Then the code that has to go on must not be in flash. Here the erase loop, the receive interrupt and the vector table are all in SRAM.",
      "The interrupt has priority 2, so FreeRTOS never holds it back. It must not call FreeRTOS, so it only fills a ring buffer. No byte is lost.",
      "Tasks still have to wait, because they are in flash. Afterwards xTaskCatchUpTicks tells FreeRTOS how much time has passed.",
    ],
    tries: ["Remove __RAM_FUNC in front of the interrupt handler and count the lost bytes.", "Comment out vectors_to_ram() in main(). The handler alone is not enough.", "Remove the call of xTaskCatchUpTicks and watch the clock fall behind."],
    files: rtos(`#include "board.h"
#include "FreeRTOS.h"
#include "task.h"
#include "lab.h"
#include <stdio.h>
#include <string.h>

#define DATA_PAGE  0x0800F800u

/* 16 entries of the core and 43 of the chip, on a multiple of 256 */
static uint32_t ram_vectors[59] __attribute__((aligned(256)));

static uint8_t ring[512];                    /* room for 100 ms at 5,000 bytes per second */
static volatile uint16_t head, tail;
static uint32_t lost, received;

/* in SRAM, priority 2: runs even while flash is busy */
__RAM_FUNC void USART1_IRQHandler(void)
{
    if (USART1->SR & USART_SR_RXNE) {
        ring[head % sizeof ring] = USART1->DR;
        head++;
    }
}

static void vectors_to_ram(void)
{
    memcpy(ram_vectors, (const void *)FLASH_BASE, sizeof ram_vectors);
    __disable_irq();
    SCB->VTOR = (uint32_t)ram_vectors;
    __DSB();
    __enable_irq();
}

/* waits in SRAM, so the processor does not need flash */
__RAM_FUNC static void erase_from_ram(uint32_t address)
{
    FLASH->CR |= FLASH_CR_PER;
    FLASH->AR = address;
    FLASH->CR |= FLASH_CR_STRT;
    while (FLASH->SR & FLASH_SR_BSY) { }
    FLASH->CR &= ~FLASH_CR_PER;
}

static void erase(uint32_t address)
{
    HAL_FLASH_Unlock();
    uint32_t c0 = DWT->CYCCNT;
    uint32_t k0 = xTaskGetTickCount();

    taskENTER_CRITICAL();                    /* the tick handler is in flash: keep it out */
    erase_from_ram(address);
    taskEXIT_CRITICAL();

    int missed = (DWT->CYCCNT - c0) / 72000 - (xTaskGetTickCount() - k0);
    if (missed > 0) xTaskCatchUpTicks(missed);
    HAL_FLASH_Lock();
}

static void motor_task(void *arg)
{
    TickType_t last = xTaskGetTickCount();
    for (;;) {
        led_toggle(YELLOW);
        work_us(400);
        vTaskDelayUntil(&last, pdMS_TO_TICKS(5));
    }
}

static void receive_task(void *arg)
{
    uint8_t expected = 0;
    for (;;) {
        while (tail != head) {
            uint8_t b = ring[tail % sizeof ring];
            tail++;
            lost += (uint8_t)(b - expected);
            expected = b + 1;
            received++;
        }
        vTaskDelay(pdMS_TO_TICKS(10));
    }
}

static void save_task(void *arg)
{
    for (uint32_t n = 1;; n++) {
        vTaskDelay(pdMS_TO_TICKS(1000));
        erase(DATA_PAGE);
        HAL_FLASH_Unlock();
        HAL_FLASH_Program(FLASH_TYPEPROGRAM_WORD, DATA_PAGE, n);
        HAL_FLASH_Lock();
    }
}

static void report_task(void *arg)
{
    uint32_t t0 = DWT->CYCCNT, k0 = xTaskGetTickCount();
    for (;;) {
        vTaskDelay(pdMS_TO_TICKS(990));
        uint32_t real = (DWT->CYCCNT - t0) / 72000;
        uint32_t seen = xTaskGetTickCount() - k0;
        int late = real > seen ? real - seen : 0;
        printf("%lu bytes, %lu lost, FreeRTOS is %d ms late\\n", received, lost, late);
    }
}

int main(void)
{
    board_init();
    CoreDebug->DEMCR |= CoreDebug_DEMCR_TRCENA_Msk;
    DWT->CTRL |= DWT_CTRL_CYCCNTENA_Msk;
    vectors_to_ram();

    HAL_UART_Init(&huart1);
    USART1->CR1 |= USART_CR1_RXNEIE;
    HAL_NVIC_SetPriority(USART1_IRQn, 2, 0); /* above FreeRTOS, so no FreeRTOS calls */
    HAL_NVIC_EnableIRQ(USART1_IRQn);
    lab_stream(5000);

    xTaskCreate(motor_task,   "Motor",   128, NULL, 4, NULL);
    xTaskCreate(receive_task, "Receive", 128, NULL, 3, NULL);
    xTaskCreate(report_task,  "Report",  256, NULL, 2, NULL);
    xTaskCreate(save_task,    "Save",    192, NULL, 1, NULL);
    vTaskStartScheduler();
    while (1) { }
}
`),
  },
  {
    id: "app-settings",
    kind: "freertos",
    group: "Flash memory",
    title: "A settings service for FreeRTOS",
    tab: "flash",
    about: [
      "This is the design I recommend for a real product. One task owns the flash. All others send it their changes through a queue and never touch the flash themselves.",
      "The Storage task waits until nothing has changed for half a second and then saves only the last value. Turning a knob therefore costs one write and not a hundred.",
      "The long erase happens only when Storage decides that it is a good moment, here when the motor stands still.",
    ],
    tries: ["Turn the knob quickly and count the new records in the Flash tab.", "Press the button a few times, wait a second and press Reset.", "Find the place where the page is cleaned up, and change the condition."],
    files: [
      ...rtos(`#include "board.h"
#include "store.h"
#include "FreeRTOS.h"
#include "task.h"
#include "queue.h"
#include <stdio.h>

/* ---- the settings of this device */
enum { ID_SPEED = 1, ID_PRESSES = 2, ID_COUNT };

typedef struct {
    uint16_t id;
    uint32_t value;
} change_t;

static QueueHandle_t changes;
static TaskHandle_t  button;
static volatile uint32_t speed = 30;         /* 0 to 100 */

/* any task may call this: it never waits and never touches the flash */
static void setting_save(uint16_t id, uint32_t value)
{
    change_t c = { id, value };
    xQueueSend(changes, &c, 0);
}

/* ---- the only task that writes to flash */
static void storage_task(void *arg)
{
    change_t c;
    uint32_t value[ID_COUNT];
    for (;;) {
        uint32_t dirty = 0;
        xQueueReceive(changes, &c, portMAX_DELAY);
        do {                                 /* collect until it is quiet for 500 ms */
            value[c.id] = c.value;
            dirty |= 1u << c.id;
        } while (xQueueReceive(changes, &c, pdMS_TO_TICKS(500)) == pdTRUE);

        for (uint16_t id = 1; id < ID_COUNT; id++)
            if (dirty & (1u << id)) {
                store_write(id, value[id]);
                printf("saved %u = %lu, %d records free\\n", id, value[id], store_free());
            }

        /* 25 ms without any task or interrupt: only while the motor stands still */
        if (store_free() < 100 && speed == 0) {
            printf("motor is off, cleaning up\\n");
            store_cleanup();
        }
    }
}

static void knob_task(void *arg)
{
    for (;;) {
        uint32_t s = adc_read(KNOB) * 100 / 4095;
        if (s + 1 < speed || s > speed + 1) {
            speed = s;
            setting_save(ID_SPEED, s);
        }
        vTaskDelay(pdMS_TO_TICKS(50));
    }
}

static void button_task(void *arg)
{
    uint32_t presses = (uint32_t)arg;
    for (;;) {
        ulTaskNotifyTake(pdTRUE, portMAX_DELAY);
        setting_save(ID_PRESSES, ++presses);
        led_toggle(RED);
        vTaskDelay(pdMS_TO_TICKS(200));      /* debounce */
        ulTaskNotifyTake(pdTRUE, 0);
    }
}

static void motor_task(void *arg)            /* most urgent */
{
    TickType_t last = xTaskGetTickCount();
    for (;;) {
        lamp_percent(speed);
        servo_degrees(speed * 180 / 100);
        vTaskDelayUntil(&last, pdMS_TO_TICKS(10));
    }
}

void HAL_GPIO_EXTI_Callback(uint16_t pin)
{
    BaseType_t woken = pdFALSE;
    vTaskNotifyGiveFromISR(button, &woken);
    portYIELD_FROM_ISR(woken);
}

int main(void)
{
    uint32_t v, presses = 0;

    board_init();
    changes = xQueueCreate(8, sizeof(change_t));

    /* read and clean up before the scheduler starts: nobody is waiting yet */
    store_init();
    if (store_free() < 40) store_cleanup();
    if (store_read(ID_SPEED, &v)) speed = v;
    store_read(ID_PRESSES, &presses);
    printf("speed %lu, %lu presses so far\\n", speed, presses);

    xTaskCreate(motor_task,   "Motor",   128, NULL, 4, NULL);
    xTaskCreate(button_task,  "Button",  128, (void *)presses, 3, &button);
    xTaskCreate(knob_task,    "Knob",    160, NULL, 2, NULL);
    xTaskCreate(storage_task, "Storage", 288, NULL, 1, NULL);
    vTaskStartScheduler();
    while (1) { }
}
`),
      ...STORE,
    ],
  },
  {
    id: "bug-wear",
    kind: "hal",
    group: "Find the bug",
    title: "Dead after a few hours",
    tab: "flash",
    about: ["A counter of operating hours, saved so that it survives a power cut. On the desk it works perfectly. In the field, the first devices lose their data after a few hours.", "Run it for some seconds and look at the task analyzer and the Flash tab."],
    tries: ["How many times is the page erased per minute? How many times can it be?", "Repair it. The project “Many variables, power-cut safe” shows one way."],
    files: [
      {
        name: "main.c",
        text: `#include "board.h"
#include <stdio.h>

#define PAGE_ADDR  0x0800FC00u

static void save(uint32_t seconds)
{
    uint32_t bad;
    FLASH_EraseInitTypeDef e = { .TypeErase = FLASH_TYPEERASE_PAGES,
                                 .PageAddress = PAGE_ADDR, .NbPages = 1 };
    HAL_FLASH_Unlock();
    HAL_FLASHEx_Erase(&e, &bad);
    HAL_FLASH_Program(FLASH_TYPEPROGRAM_WORD, PAGE_ADDR, seconds);
    HAL_FLASH_Lock();
}

int main(void)
{
    board_init();

    uint32_t seconds = *(const uint32_t *)PAGE_ADDR;
    if (seconds == 0xFFFFFFFF) seconds = 0;  /* never saved */
    printf("running for %lu s in total\\n", seconds);

    while (1) {
        HAL_Delay(1000);
        seconds++;
        save(seconds);                       /* never lose a second! */
        led_toggle(GREEN);
    }
}
`,
      },
      ...board,
    ],
  },
];
