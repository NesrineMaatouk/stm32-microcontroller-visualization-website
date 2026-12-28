import type { Source } from "./cc";
import { IRQ } from "./machine";

/** The SDK, written in C and compiled together with the project. */

const bits = (reg: string, names: Record<string, number>) =>
  Object.entries(names)
    .map(([n, b]) => `#define ${reg}_${n} (1UL << ${b})\n#define ${reg}_${n}_Msk (1UL << ${b})\n#define ${reg}_${n}_Pos ${b}`)
    .join("\n");
const seq = (reg: string, name: string, pos: number, n: number) => `#define ${reg}_${name} (${(1 << n) - 1}UL << ${pos})\n${Array.from({ length: n }, (_, i) => `#define ${reg}_${name}_${i} (1UL << ${pos + i})`).join("\n")}`;
const pinBits = (reg: string, p: string) => Array.from({ length: 16 }, (_, i) => `#define ${reg}_${p}${i} (1UL << ${i})`).join("\n");

const STD: Record<string, string> = {
  "stdint.h": `typedef signed char int8_t; typedef unsigned char uint8_t; typedef short int16_t; typedef unsigned short uint16_t;
typedef int int32_t; typedef unsigned int uint32_t; typedef long long int64_t; typedef unsigned long long uint64_t;
typedef int intptr_t; typedef unsigned int uintptr_t;
#define UINT8_MAX 255
#define UINT16_MAX 65535
#define UINT32_MAX 0xFFFFFFFFUL
#define INT16_MAX 32767
#define INT32_MAX 2147483647`,
  "stddef.h": `typedef unsigned int size_t;
#define NULL ((void *)0)
#define offsetof(t, m) ((size_t)&(((t *)0)->m))`,
  "stdbool.h": `#define bool _Bool
#define true 1
#define false 0`,
  "stdio.h": `#include <stddef.h>
int printf(const char *format, ...);
int puts(const char *s);
int putchar(int c);
int sprintf(char *buffer, const char *format, ...);
int snprintf(char *buffer, size_t size, const char *format, ...);`,
  "string.h": `#include <stddef.h>
void *memcpy(void *dst, const void *src, size_t n);
void *memmove(void *dst, const void *src, size_t n);
void *memset(void *dst, int value, size_t n);
int memcmp(const void *a, const void *b, size_t n);
size_t strlen(const char *s);
char *strcpy(char *dst, const char *src);
char *strncpy(char *dst, const char *src, size_t n);
char *strcat(char *dst, const char *src);
int strcmp(const char *a, const char *b);
int strncmp(const char *a, const char *b, size_t n);
char *strchr(const char *s, int c);
char *strstr(const char *s, const char *find);`,
  "stdlib.h": `#include <stddef.h>
int atoi(const char *s);
int abs(int x);
int rand(void);
void srand(unsigned int seed);
void *malloc(size_t size);
void free(void *p);`,
  "math.h": `double sqrt(double x); double sin(double x); double cos(double x); double tan(double x); double atan2(double y, double x);
double pow(double x, double y); double exp(double x); double log(double x); double log10(double x); double fabs(double x);
double floor(double x); double ceil(double x); double round(double x); double fmod(double x, double y);
float sqrtf(float x); float sinf(float x); float cosf(float x); float fabsf(float x); float powf(float x, float y); float roundf(float x); float floorf(float x);
#define M_PI 3.14159265358979323846`,
  "inttypes.h": `#include <stdint.h>
#define PRIu32 "lu"
#define PRId32 "ld"
#define PRIx32 "lx"`,
  "limits.h": `#define INT_MAX 2147483647
#define INT_MIN (-2147483647 - 1)
#define UINT_MAX 0xFFFFFFFFU`,
  "errno.h": `#define EINVAL 22
#define EAGAIN 11
#define EBUSY 16
#define ENOMSG 35
#define ENODEV 19
#define ENOMEM 12`,
  "lab.h": `#include <stdint.h>
void work_ms(uint32_t ms);
void work_us(uint32_t us);
void lab_mark(const char *text);
void lab_stream(uint32_t bytes_per_second);`,
};

const REGS = `#ifndef STM32F1_H
#define STM32F1_H
#include <stdint.h>
#include <stddef.h>
#define __IO volatile
#define UNUSED(x) ((void)(x))
typedef enum { ${Object.entries(IRQ)
  .map(([k, v]) => `${k} = ${v}`)
  .join(", ")} } IRQn_Type;
typedef struct { __IO uint32_t CRL, CRH, IDR, ODR, BSRR, BRR, LCKR; } GPIO_TypeDef;
typedef struct { __IO uint32_t EVCR, MAPR, EXTICR[4]; } AFIO_TypeDef;
typedef struct { __IO uint32_t IMR, EMR, RTSR, FTSR, SWIER, PR; } EXTI_TypeDef;
typedef struct { __IO uint32_t CR, CFGR, CIR, APB2RSTR, APB1RSTR, AHBENR, APB2ENR, APB1ENR, BDCR, CSR; } RCC_TypeDef;
typedef struct { __IO uint32_t CR1, CR2, SMCR, DIER, SR, EGR, CCMR1, CCMR2, CCER, CNT, PSC, ARR, RCR, CCR1, CCR2, CCR3, CCR4, BDTR, DCR, DMAR; } TIM_TypeDef;
typedef struct { __IO uint32_t SR, DR, BRR, CR1, CR2, CR3, GTPR; } USART_TypeDef;
typedef struct { __IO uint32_t SR, CR1, CR2, SMPR1, SMPR2, JOFR1, JOFR2, JOFR3, JOFR4, HTR, LTR, SQR1, SQR2, SQR3, JSQR, JDR1, JDR2, JDR3, JDR4, DR; } ADC_TypeDef;
typedef struct { __IO uint32_t KR, PR, RLR, SR; } IWDG_TypeDef;
typedef struct { __IO uint32_t ACR, KEYR, OPTKEYR, SR, CR, AR, RESERVED, OBR, WRPR; } FLASH_TypeDef;
typedef struct { __IO uint32_t CPUID, ICSR, VTOR, AIRCR, SCR, CCR; } SCB_Type;
typedef struct { __IO uint32_t DHCSR, DCRSR, DCRDR, DEMCR; } CoreDebug_Type;
typedef struct { __IO uint32_t CR, CSR; } PWR_TypeDef;
typedef struct { __IO uint32_t CTRL, LOAD, VAL, CALIB; } SysTick_Type;
typedef struct { __IO uint32_t CTRL, CYCCNT; } DWT_Type;
#define GPIOA ((GPIO_TypeDef *)0x40010800)
#define GPIOB ((GPIO_TypeDef *)0x40010C00)
#define GPIOC ((GPIO_TypeDef *)0x40011000)
#define AFIO ((AFIO_TypeDef *)0x40010000)
#define EXTI ((EXTI_TypeDef *)0x40010400)
#define RCC ((RCC_TypeDef *)0x40021000)
#define TIM2 ((TIM_TypeDef *)0x40000000)
#define TIM3 ((TIM_TypeDef *)0x40000400)
#define TIM4 ((TIM_TypeDef *)0x40000800)
#define USART1 ((USART_TypeDef *)0x40013800)
#define USART2 ((USART_TypeDef *)0x40004400)
#define ADC1 ((ADC_TypeDef *)0x40012400)
#define IWDG ((IWDG_TypeDef *)0x40003000)
#define FLASH ((FLASH_TypeDef *)0x40022000)
#define PWR ((PWR_TypeDef *)0x40007000)
#define SysTick ((SysTick_Type *)0xE000E010)
#define DWT ((DWT_Type *)0xE0001000)
#define SCB ((SCB_Type *)0xE000ED00)
#define CoreDebug ((CoreDebug_Type *)0xE000EDF0)
#define CoreDebug_DEMCR_TRCENA_Msk (1UL << 24)
#define DWT_CTRL_CYCCNTENA_Msk 1UL
#define SCB_SCR_SLEEPDEEP_Msk (1UL << 2)
#define __RAM_FUNC __attribute__((section(".RamFunc")))
#define FLASH_BASE 0x08000000UL
#define SRAM_BASE 0x20000000UL
#define FLASH_KEY1 0x45670123UL
#define FLASH_KEY2 0xCDEF89ABUL
#define FLASH_PAGE_SIZE 0x400U
#define FLASH_BANK1_END 0x0800FFFFUL
${bits("FLASH_SR", { BSY: 0, PGERR: 2, WRPRTERR: 4, EOP: 5 })}
${bits("FLASH_CR", { PG: 0, PER: 1, MER: 2, STRT: 6, LOCK: 7 })}
${bits("RCC_APB2ENR", { AFIOEN: 0, IOPAEN: 2, IOPBEN: 3, IOPCEN: 4, ADC1EN: 9, TIM1EN: 11, SPI1EN: 12, USART1EN: 14 })}
${bits("RCC_APB1ENR", { TIM2EN: 0, TIM3EN: 1, TIM4EN: 2, USART2EN: 17, USART3EN: 18, I2C1EN: 21, PWREN: 28 })}
${bits("RCC_CR", { HSION: 0, HSIRDY: 1, HSEON: 16, HSERDY: 17, PLLON: 24, PLLRDY: 25 })}
${bits("RCC_CSR", { RMVF: 24, PINRSTF: 26, PORRSTF: 27, SFTRSTF: 28, IWDGRSTF: 29 })}
#define RCC_CFGR_ADCPRE_DIV6 (2UL << 14)
#define RCC_CFGR_PLLSRC (1UL << 16)
#define RCC_CFGR_PLLMULL9 (7UL << 18)
#define RCC_CFGR_SW_PLL 2UL
#define RCC_CFGR_SWS_PLL 8UL
#define RCC_CFGR_SWS 12UL
#define RCC_CFGR_PPRE1_DIV2 (4UL << 8)
#define FLASH_ACR_LATENCY_2 2UL
#define FLASH_ACR_PRFTBE (1UL << 4)
${pinBits("GPIO_ODR", "ODR")}
${pinBits("GPIO_IDR", "IDR")}
${pinBits("GPIO_BSRR", "BS")}
${Array.from({ length: 16 }, (_, i) => `#define GPIO_BSRR_BR${i} (1UL << ${i + 16})`).join("\n")}
${pinBits("EXTI_PR", "PR")}
${pinBits("EXTI_IMR", "MR")}
${pinBits("EXTI_RTSR", "TR")}
${pinBits("EXTI_FTSR", "TR")}
${bits("TIM_CR1", { CEN: 0, UDIS: 1, URS: 2, OPM: 3, DIR: 4, ARPE: 7 })}
${bits("TIM_DIER", { UIE: 0 })}
${bits("TIM_SR", { UIF: 0 })}
${bits("TIM_EGR", { UG: 0 })}
${bits("TIM_CCER", { CC1E: 0, CC1P: 1, CC2E: 4, CC3E: 8, CC4E: 12 })}
${bits("TIM_CCMR1", { OC1PE: 3, OC2PE: 11 })}
${bits("TIM_CCMR2", { OC3PE: 3, OC4PE: 11 })}
${seq("TIM_CCMR1", "OC1M", 4, 3)}
${seq("TIM_CCMR1", "OC2M", 12, 3)}
${seq("TIM_CCMR2", "OC3M", 4, 3)}
${seq("TIM_CCMR2", "OC4M", 12, 3)}
${bits("USART_SR", { ORE: 3, RXNE: 5, TC: 6, TXE: 7 })}
${bits("USART_CR1", { RE: 2, TE: 3, RXNEIE: 5, TCIE: 6, TXEIE: 7, UE: 13 })}
${bits("ADC_SR", { EOC: 1 })}
${bits("ADC_CR1", { EOCIE: 5, SCAN: 8 })}
${bits("ADC_CR2", { ADON: 0, CONT: 1, CAL: 2, RSTCAL: 3, DMA: 8, EXTTRIG: 20, SWSTART: 22, TSVREFE: 23 })}
#define ADC_CR2_EXTSEL (7UL << 17)
void NVIC_EnableIRQ(IRQn_Type irq);
void NVIC_DisableIRQ(IRQn_Type irq);
void NVIC_SetPriority(IRQn_Type irq, uint32_t priority);
void NVIC_SetPriorityGrouping(uint32_t group);
void NVIC_SetPendingIRQ(IRQn_Type irq);
void NVIC_ClearPendingIRQ(IRQn_Type irq);
void NVIC_SystemReset(void);
uint32_t SysTick_Config(uint32_t ticks);
void __disable_irq(void);
void __enable_irq(void);
uint32_t __get_PRIMASK(void);
void __set_PRIMASK(uint32_t value);
void __WFI(void);
void __NOP(void);
void __DSB(void);
void __ISB(void);
uint32_t SystemCoreClock = 72000000;
#endif`;

const HAL = `#ifndef HAL_H
#define HAL_H
#define HAL_USED 1
#include <stm32f1xx.h>
#include <stdbool.h>
typedef enum { HAL_OK = 0, HAL_ERROR, HAL_BUSY, HAL_TIMEOUT } HAL_StatusTypeDef;
typedef enum { GPIO_PIN_RESET = 0, GPIO_PIN_SET } GPIO_PinState;
typedef struct { uint32_t Pin, Mode, Pull, Speed; } GPIO_InitTypeDef;
${Array.from({ length: 16 }, (_, i) => `#define GPIO_PIN_${i} ((uint16_t)(1 << ${i}))`).join("\n")}
#define GPIO_PIN_All 0xFFFF
#define GPIO_MODE_INPUT 0x00
#define GPIO_MODE_OUTPUT_PP 0x01
#define GPIO_MODE_OUTPUT_OD 0x11
#define GPIO_MODE_AF_PP 0x02
#define GPIO_MODE_AF_OD 0x12
#define GPIO_MODE_ANALOG 0x03
#define GPIO_MODE_IT_RISING 0x10110000
#define GPIO_MODE_IT_FALLING 0x10210000
#define GPIO_MODE_IT_RISING_FALLING 0x10310000
#define GPIO_NOPULL 0
#define GPIO_PULLUP 1
#define GPIO_PULLDOWN 2
#define GPIO_SPEED_FREQ_LOW 2
#define GPIO_SPEED_FREQ_MEDIUM 1
#define GPIO_SPEED_FREQ_HIGH 3
#define HAL_MAX_DELAY 0xFFFFFFFFU
#define __HAL_RCC_GPIOA_CLK_ENABLE() (RCC->APB2ENR |= RCC_APB2ENR_IOPAEN)
#define __HAL_RCC_GPIOB_CLK_ENABLE() (RCC->APB2ENR |= RCC_APB2ENR_IOPBEN)
#define __HAL_RCC_GPIOC_CLK_ENABLE() (RCC->APB2ENR |= RCC_APB2ENR_IOPCEN)
#define __HAL_RCC_GPIOD_CLK_ENABLE() ((void)0)
#define __HAL_RCC_AFIO_CLK_ENABLE() (RCC->APB2ENR |= RCC_APB2ENR_AFIOEN)
#define __HAL_RCC_ADC1_CLK_ENABLE() (RCC->APB2ENR |= RCC_APB2ENR_ADC1EN)
#define __HAL_RCC_USART1_CLK_ENABLE() (RCC->APB2ENR |= RCC_APB2ENR_USART1EN)
#define __HAL_RCC_TIM2_CLK_ENABLE() (RCC->APB1ENR |= RCC_APB1ENR_TIM2EN)
#define __HAL_RCC_TIM3_CLK_ENABLE() (RCC->APB1ENR |= RCC_APB1ENR_TIM3EN)
#define __HAL_RCC_TIM4_CLK_ENABLE() (RCC->APB1ENR |= RCC_APB1ENR_TIM4EN)
HAL_StatusTypeDef HAL_Init(void);
void SystemClock_Config(void);
void HAL_Delay(uint32_t ms);
uint32_t HAL_GetTick(void);
void HAL_IncTick(void);
void Error_Handler(void);
void HAL_NVIC_SetPriority(IRQn_Type irq, uint32_t preempt, uint32_t sub) { NVIC_SetPriority(irq, preempt); }
void HAL_NVIC_EnableIRQ(IRQn_Type irq) { NVIC_EnableIRQ(irq); }
void HAL_NVIC_DisableIRQ(IRQn_Type irq) { NVIC_DisableIRQ(irq); }
void HAL_NVIC_SetPriorityGrouping(uint32_t group) { }
#define NVIC_PRIORITYGROUP_4 3
void HAL_GPIO_WritePin(GPIO_TypeDef *port, uint16_t pin, GPIO_PinState state) { port->BSRR = state ? pin : (uint32_t)pin << 16; }
void HAL_GPIO_TogglePin(GPIO_TypeDef *port, uint16_t pin) { uint32_t odr = port->ODR; port->BSRR = ((odr & pin) << 16) | (~odr & pin); }
GPIO_PinState HAL_GPIO_ReadPin(GPIO_TypeDef *port, uint16_t pin) { return (port->IDR & pin) ? GPIO_PIN_SET : GPIO_PIN_RESET; }
void HAL_GPIO_Init(GPIO_TypeDef *port, GPIO_InitTypeDef *init) {
  for (int i = 0; i < 16; i++) {
    if (!(init->Pin & (1 << i))) continue;
    uint32_t cfg = 4;
    uint32_t m = init->Mode;
    if (m == GPIO_MODE_OUTPUT_PP) cfg = init->Speed ? init->Speed : 2;
    else if (m == GPIO_MODE_OUTPUT_OD) cfg = 4 | (init->Speed ? init->Speed : 2);
    else if (m == GPIO_MODE_AF_PP) cfg = 8 | (init->Speed ? init->Speed : 2);
    else if (m == GPIO_MODE_AF_OD) cfg = 12 | (init->Speed ? init->Speed : 2);
    else if (m == GPIO_MODE_ANALOG) cfg = 0;
    else if (init->Pull) { cfg = 8; port->BSRR = init->Pull == GPIO_PULLUP ? (1u << i) : (1u << (i + 16)); }
    if (i < 8) port->CRL = (port->CRL & ~(0xFu << (i * 4))) | (cfg << (i * 4));
    else port->CRH = (port->CRH & ~(0xFu << ((i - 8) * 4))) | (cfg << ((i - 8) * 4));
    if (m & 0x10000000) {
      RCC->APB2ENR |= RCC_APB2ENR_AFIOEN;
      uint32_t p = ((uint32_t)port - 0x40010800) >> 10;
      uint32_t s = (i & 3) * 4;
      AFIO->EXTICR[i >> 2] = (AFIO->EXTICR[i >> 2] & ~(0xFu << s)) | (p << s);
      if (m & 0x00100000) EXTI->RTSR |= 1 << i; else EXTI->RTSR &= ~(1 << i);
      if (m & 0x00200000) EXTI->FTSR |= 1 << i; else EXTI->FTSR &= ~(1 << i);
      EXTI->IMR |= 1 << i;
    }
  }
}
void HAL_GPIO_EXTI_Callback(uint16_t GPIO_Pin) { }
void HAL_GPIO_EXTI_IRQHandler(uint16_t pin) { if (EXTI->PR & pin) { EXTI->PR = pin; HAL_GPIO_EXTI_Callback(pin); } }
void EXTI0_IRQHandler(void) { HAL_GPIO_EXTI_IRQHandler(GPIO_PIN_0); }
void EXTI1_IRQHandler(void) { HAL_GPIO_EXTI_IRQHandler(GPIO_PIN_1); }
void EXTI9_5_IRQHandler(void) { for (int i = 5; i < 10; i++) HAL_GPIO_EXTI_IRQHandler(1 << i); }
void EXTI15_10_IRQHandler(void) { for (int i = 10; i < 16; i++) HAL_GPIO_EXTI_IRQHandler(1 << i); }

typedef struct { uint32_t Prescaler, CounterMode, Period, ClockDivision, AutoReloadPreload; } TIM_Base_InitTypeDef;
typedef struct { TIM_TypeDef *Instance; TIM_Base_InitTypeDef Init; } TIM_HandleTypeDef;
typedef struct { uint32_t OCMode, Pulse, OCPolarity, OCFastMode; } TIM_OC_InitTypeDef;
#define TIM_CHANNEL_1 0
#define TIM_CHANNEL_2 4
#define TIM_CHANNEL_3 8
#define TIM_CHANNEL_4 12
#define TIM_COUNTERMODE_UP 0
#define TIM_OCMODE_PWM1 0x60
#define TIM_OCPOLARITY_HIGH 0
TIM_HandleTypeDef htim2 = { .Instance = TIM2 };
TIM_HandleTypeDef htim3 = { .Instance = TIM3 };
TIM_HandleTypeDef htim4 = { .Instance = TIM4 };
static void __tim_clock(TIM_HandleTypeDef *h) { RCC->APB1ENR |= h->Instance == TIM2 ? 1 : h->Instance == TIM3 ? 2 : 4; }
HAL_StatusTypeDef HAL_TIM_Base_Init(TIM_HandleTypeDef *h) { __tim_clock(h); h->Instance->PSC = h->Init.Prescaler; h->Instance->ARR = h->Init.Period; return HAL_OK; }
HAL_StatusTypeDef HAL_TIM_PWM_Init(TIM_HandleTypeDef *h) { return HAL_TIM_Base_Init(h); }
HAL_StatusTypeDef HAL_TIM_Base_Start(TIM_HandleTypeDef *h) { h->Instance->CR1 |= 1; return HAL_OK; }
HAL_StatusTypeDef HAL_TIM_Base_Start_IT(TIM_HandleTypeDef *h) { h->Instance->SR = 0; h->Instance->DIER |= 1; h->Instance->CR1 |= 1; return HAL_OK; }
HAL_StatusTypeDef HAL_TIM_Base_Stop_IT(TIM_HandleTypeDef *h) { h->Instance->DIER &= ~1; h->Instance->CR1 &= ~1; return HAL_OK; }
HAL_StatusTypeDef HAL_TIM_PWM_ConfigChannel(TIM_HandleTypeDef *h, TIM_OC_InitTypeDef *oc, uint32_t ch) {
  __IO uint32_t *m = ch < 8 ? &h->Instance->CCMR1 : &h->Instance->CCMR2;
  uint32_t s = (ch & 4) ? 8 : 0;
  *m = (*m & ~(0xFFu << s)) | ((oc->OCMode | 8) << s);
  (&h->Instance->CCR1)[ch >> 2] = oc->Pulse;
  return HAL_OK;
}
HAL_StatusTypeDef HAL_TIM_PWM_Start(TIM_HandleTypeDef *h, uint32_t ch) { h->Instance->CCER |= 1 << ch; h->Instance->CR1 |= 1; return HAL_OK; }
HAL_StatusTypeDef HAL_TIM_PWM_Stop(TIM_HandleTypeDef *h, uint32_t ch) { h->Instance->CCER &= ~(1 << ch); return HAL_OK; }
#define __HAL_TIM_SET_COMPARE(h, ch, v) ((&(h)->Instance->CCR1)[(ch) >> 2] = (v))
#define __HAL_TIM_GET_COUNTER(h) ((h)->Instance->CNT)
#define __HAL_TIM_SET_COUNTER(h, v) ((h)->Instance->CNT = (v))
void HAL_TIM_PeriodElapsedCallback(TIM_HandleTypeDef *htim) { }
void HAL_TIM_IRQHandler(TIM_HandleTypeDef *h) { if (h->Instance->SR & 1) { h->Instance->SR = ~1; HAL_TIM_PeriodElapsedCallback(h); } }
void TIM2_IRQHandler(void) { HAL_TIM_IRQHandler(&htim2); }
void TIM3_IRQHandler(void) { HAL_TIM_IRQHandler(&htim3); }
void TIM4_IRQHandler(void) { HAL_TIM_IRQHandler(&htim4); }

typedef struct { uint32_t DataAlign, ScanConvMode, ContinuousConvMode, NbrOfConversion, DiscontinuousConvMode, ExternalTrigConv; } ADC_InitTypeDef;
typedef struct { ADC_TypeDef *Instance; ADC_InitTypeDef Init; } ADC_HandleTypeDef;
typedef struct { uint32_t Channel, Rank, SamplingTime; } ADC_ChannelConfTypeDef;
${Array.from({ length: 18 }, (_, i) => `#define ADC_CHANNEL_${i} ${i}`).join("\n")}
#define ADC_REGULAR_RANK_1 1
#define ADC_SAMPLETIME_1CYCLE_5 0
#define ADC_SAMPLETIME_55CYCLES_5 5
#define ADC_SAMPLETIME_239CYCLES_5 7
#define ADC_SOFTWARE_START 0
#define ADC_DATAALIGN_RIGHT 0
#define ADC_SCAN_DISABLE 0
#define DISABLE 0
#define ENABLE 1
ADC_HandleTypeDef hadc1 = { .Instance = ADC1 };
HAL_StatusTypeDef HAL_ADC_Init(ADC_HandleTypeDef *h) { RCC->APB2ENR |= RCC_APB2ENR_ADC1EN; h->Instance->CR2 = h->Init.ContinuousConvMode ? 2 : 0; return HAL_OK; }
HAL_StatusTypeDef HAL_ADCEx_Calibration_Start(ADC_HandleTypeDef *h) { h->Instance->CR2 |= 4; return HAL_OK; }
HAL_StatusTypeDef HAL_ADC_ConfigChannel(ADC_HandleTypeDef *h, ADC_ChannelConfTypeDef *c) {
  h->Instance->SQR3 = c->Channel;
  if (c->Channel < 10) h->Instance->SMPR2 = (h->Instance->SMPR2 & ~(7u << (c->Channel * 3))) | (c->SamplingTime << (c->Channel * 3));
  return HAL_OK;
}
HAL_StatusTypeDef HAL_ADC_Start(ADC_HandleTypeDef *h) { h->Instance->SR = 0; h->Instance->CR2 |= 1; h->Instance->CR2 |= (7u << 17) | ADC_CR2_EXTTRIG | ADC_CR2_SWSTART; return HAL_OK; }
HAL_StatusTypeDef HAL_ADC_Stop(ADC_HandleTypeDef *h) { h->Instance->CR2 &= ~1; return HAL_OK; }
HAL_StatusTypeDef HAL_ADC_PollForConversion(ADC_HandleTypeDef *h, uint32_t timeout) {
  uint32_t t = HAL_GetTick();
  while (!(h->Instance->SR & ADC_SR_EOC)) if (timeout != HAL_MAX_DELAY && HAL_GetTick() - t > timeout) return HAL_TIMEOUT;
  return HAL_OK;
}
uint32_t HAL_ADC_GetValue(ADC_HandleTypeDef *h) { return h->Instance->DR; }

typedef struct { uint32_t BaudRate, WordLength, StopBits, Parity, Mode, HwFlowCtl, OverSampling; } UART_InitTypeDef;
typedef struct { USART_TypeDef *Instance; UART_InitTypeDef Init; uint8_t *rxp; uint16_t rxn; } UART_HandleTypeDef;
#define UART_WORDLENGTH_8B 0
#define UART_STOPBITS_1 0
#define UART_PARITY_NONE 0
#define UART_MODE_TX_RX 12
#define UART_HWCONTROL_NONE 0
#define UART_OVERSAMPLING_16 0
UART_HandleTypeDef huart1 = { .Instance = USART1, .Init = { .BaudRate = 115200 } };
HAL_StatusTypeDef HAL_UART_Init(UART_HandleTypeDef *h) {
  RCC->APB2ENR |= RCC_APB2ENR_USART1EN | RCC_APB2ENR_IOPAEN;
  GPIOA->CRH = (GPIOA->CRH & ~0xFF0u) | 0x4B0;
  h->Instance->BRR = 72000000 / (h->Init.BaudRate ? h->Init.BaudRate : 115200);
  h->Instance->CR1 |= USART_CR1_UE | USART_CR1_TE | USART_CR1_RE;
  return HAL_OK;
}
HAL_StatusTypeDef HAL_UART_Transmit(UART_HandleTypeDef *h, const uint8_t *data, uint16_t size, uint32_t timeout) {
  for (uint16_t i = 0; i < size; i++) { while (!(h->Instance->SR & USART_SR_TXE)) { } h->Instance->DR = data[i]; }
  while (!(h->Instance->SR & USART_SR_TC)) { }
  return HAL_OK;
}
HAL_StatusTypeDef HAL_UART_Receive(UART_HandleTypeDef *h, uint8_t *data, uint16_t size, uint32_t timeout) {
  uint32_t t = HAL_GetTick();
  for (uint16_t i = 0; i < size; i++) { while (!(h->Instance->SR & USART_SR_RXNE)) if (timeout != HAL_MAX_DELAY && HAL_GetTick() - t > timeout) return HAL_TIMEOUT; data[i] = h->Instance->DR; }
  return HAL_OK;
}
HAL_StatusTypeDef HAL_UART_Receive_IT(UART_HandleTypeDef *h, uint8_t *data, uint16_t size) { h->rxp = data; h->rxn = size; h->Instance->CR1 |= USART_CR1_RXNEIE; return HAL_OK; }
void HAL_UART_RxCpltCallback(UART_HandleTypeDef *huart) { }
void HAL_UART_IRQHandler(UART_HandleTypeDef *h) {
  if (h->Instance->SR & USART_SR_RXNE) {
    uint8_t c = h->Instance->DR;
    if (h->rxn) { *h->rxp++ = c; if (--h->rxn == 0) { h->Instance->CR1 &= ~USART_CR1_RXNEIE; HAL_UART_RxCpltCallback(h); } }
  }
}
void USART1_IRQHandler(void) { HAL_UART_IRQHandler(&huart1); }

typedef struct { uint32_t TypeErase, Banks, PageAddress, NbPages; } FLASH_EraseInitTypeDef;
#define FLASH_TYPEERASE_PAGES 0
#define FLASH_BANK_1 1
#define FLASH_TYPEPROGRAM_HALFWORD 1
#define FLASH_TYPEPROGRAM_WORD 2
#define FLASH_TYPEPROGRAM_DOUBLEWORD 3
#define HAL_FLASH_ERROR_NONE 0
#define HAL_FLASH_ERROR_PROG 1
#define HAL_FLASH_ERROR_WRP 2
void __flash_code(void);
static uint32_t __flash_error;
uint32_t HAL_FLASH_GetError(void) { return __flash_error; }
HAL_StatusTypeDef HAL_FLASH_Unlock(void) {
  if (FLASH->CR & FLASH_CR_LOCK) { FLASH->KEYR = FLASH_KEY1; FLASH->KEYR = FLASH_KEY2; }
  return (FLASH->CR & FLASH_CR_LOCK) ? HAL_ERROR : HAL_OK;
}
HAL_StatusTypeDef HAL_FLASH_Lock(void) { FLASH->CR |= FLASH_CR_LOCK; return HAL_OK; }
HAL_StatusTypeDef HAL_FLASH_Program(uint32_t type, uint32_t address, uint64_t data) {
  if (FLASH->CR & FLASH_CR_LOCK) return HAL_ERROR;
  int n = type == FLASH_TYPEPROGRAM_HALFWORD ? 1 : type == FLASH_TYPEPROGRAM_WORD ? 2 : 4;
  __flash_error = 0;
  for (int i = 0; i < n; i++) {
    FLASH->CR |= FLASH_CR_PG;
    __flash_code();
    *(__IO uint16_t *)(address + 2 * i) = (uint16_t)(data >> (16 * i));
    while (FLASH->SR & FLASH_SR_BSY) { }
    FLASH->CR &= ~FLASH_CR_PG;
    if (FLASH->SR & FLASH_SR_PGERR) { FLASH->SR = FLASH_SR_PGERR; __flash_error = HAL_FLASH_ERROR_PROG; return HAL_ERROR; }
  }
  return HAL_OK;
}
HAL_StatusTypeDef HAL_FLASHEx_Erase(FLASH_EraseInitTypeDef *e, uint32_t *pageError) {
  if (pageError) *pageError = 0xFFFFFFFF;
  if (FLASH->CR & FLASH_CR_LOCK) return HAL_ERROR;
  for (uint32_t i = 0; i < e->NbPages; i++) {
    FLASH->CR |= FLASH_CR_PER;
    FLASH->AR = e->PageAddress + i * FLASH_PAGE_SIZE;
    __flash_code();
    FLASH->CR |= FLASH_CR_STRT;
    while (FLASH->SR & FLASH_SR_BSY) { }
    FLASH->CR &= ~FLASH_CR_PER;
  }
  return HAL_OK;
}

typedef struct { uint32_t Prescaler, Reload; } IWDG_InitTypeDef;
typedef struct { IWDG_TypeDef *Instance; IWDG_InitTypeDef Init; } IWDG_HandleTypeDef;
#define IWDG_PRESCALER_4 0
#define IWDG_PRESCALER_16 2
#define IWDG_PRESCALER_32 3
#define IWDG_PRESCALER_64 4
#define IWDG_PRESCALER_256 6
IWDG_HandleTypeDef hiwdg = { .Instance = IWDG };
HAL_StatusTypeDef HAL_IWDG_Init(IWDG_HandleTypeDef *h) { h->Instance->KR = 0x5555; h->Instance->PR = h->Init.Prescaler; h->Instance->RLR = h->Init.Reload; h->Instance->KR = 0xCCCC; return HAL_OK; }
HAL_StatusTypeDef HAL_IWDG_Refresh(IWDG_HandleTypeDef *h) { h->Instance->KR = 0xAAAA; return HAL_OK; }
#endif`;

const FREERTOS: Record<string, string> = {
  "FreeRTOS.h": `#ifndef INC_FREERTOS_H
#define INC_FREERTOS_H
#include <stdint.h>
#include <stddef.h>
#include "FreeRTOSConfig.h"
typedef int BaseType_t;
typedef unsigned int UBaseType_t;
typedef uint32_t TickType_t;
typedef uint32_t StackType_t;
typedef uint16_t configSTACK_DEPTH_TYPE;
#ifndef configTICK_RATE_HZ
#define configTICK_RATE_HZ 1000
#endif
#ifndef configMINIMAL_STACK_SIZE
#define configMINIMAL_STACK_SIZE 128
#endif
#ifndef configMAX_PRIORITIES
#define configMAX_PRIORITIES 7
#endif
#define pdFALSE 0
#define pdTRUE 1
#define pdFAIL 0
#define pdPASS 1
#define errQUEUE_FULL 0
#define errQUEUE_EMPTY 0
#define errCOULD_NOT_ALLOCATE_REQUIRED_MEMORY (-1)
#define portMAX_DELAY 0xFFFFFFFFUL
#define portTICK_PERIOD_MS (1000 / configTICK_RATE_HZ)
#define pdMS_TO_TICKS(ms) ((TickType_t)(((uint64_t)(ms) * configTICK_RATE_HZ) / 1000))
#define pdTICKS_TO_MS(t) ((TickType_t)(((uint64_t)(t) * 1000) / configTICK_RATE_HZ))
#define configASSERT(x) do { if (!(x)) __configASSERT(__LINE__); } while (0)
void __configASSERT(int line);
void *pvPortMalloc(size_t size);
void vPortFree(void *p);
size_t xPortGetFreeHeapSize(void);
size_t xPortGetMinimumEverFreeHeapSize(void);
void portYIELD_FROM_ISR(BaseType_t woken);
#define portEND_SWITCHING_ISR(x) portYIELD_FROM_ISR(x)
#endif`,
  "task.h": `#ifndef INC_TASK_H
#define INC_TASK_H
#ifndef INC_FREERTOS_H
#error "include FreeRTOS.h" must appear in source files before "include task.h"
#endif
typedef void *TaskHandle_t;
typedef void (*TaskFunction_t)(void *);
typedef enum { eRunning = 0, eReady, eBlocked, eSuspended, eDeleted, eInvalid } eTaskState;
typedef enum { eNoAction = 0, eSetBits, eIncrement, eSetValueWithOverwrite, eSetValueWithoutOverwrite } eNotifyAction;
#define tskIDLE_PRIORITY 0
BaseType_t xTaskCreate(TaskFunction_t task, const char *name, uint32_t stackWords, void *parameter, UBaseType_t priority, TaskHandle_t *handle);
void vTaskDelete(TaskHandle_t task);
void vTaskDelay(TickType_t ticks);
BaseType_t xTaskDelayUntil(TickType_t *previousWake, TickType_t increment);
void vTaskDelayUntil(TickType_t *previousWake, TickType_t increment);
void vTaskSuspend(TaskHandle_t task);
void vTaskResume(TaskHandle_t task);
BaseType_t xTaskResumeFromISR(TaskHandle_t task);
void vTaskPrioritySet(TaskHandle_t task, UBaseType_t priority);
UBaseType_t uxTaskPriorityGet(TaskHandle_t task);
eTaskState eTaskGetState(TaskHandle_t task);
char *pcTaskGetName(TaskHandle_t task);
TaskHandle_t xTaskGetCurrentTaskHandle(void);
TickType_t xTaskGetTickCount(void);
TickType_t xTaskGetTickCountFromISR(void);
BaseType_t xTaskCatchUpTicks(TickType_t ticks);
UBaseType_t uxTaskGetNumberOfTasks(void);
UBaseType_t uxTaskGetStackHighWaterMark(TaskHandle_t task);
void vTaskStartScheduler(void);
void vTaskSuspendAll(void);
BaseType_t xTaskResumeAll(void);
void taskYIELD(void);
void taskENTER_CRITICAL(void);
void taskEXIT_CRITICAL(void);
UBaseType_t taskENTER_CRITICAL_FROM_ISR(void);
void taskEXIT_CRITICAL_FROM_ISR(UBaseType_t saved);
void taskDISABLE_INTERRUPTS(void);
void taskENABLE_INTERRUPTS(void);
#define portYIELD() taskYIELD()
#define portENTER_CRITICAL() taskENTER_CRITICAL()
#define portEXIT_CRITICAL() taskEXIT_CRITICAL()
BaseType_t xTaskNotifyGive(TaskHandle_t task);
void vTaskNotifyGiveFromISR(TaskHandle_t task, BaseType_t *woken);
uint32_t ulTaskNotifyTake(BaseType_t clearOnExit, TickType_t wait);
BaseType_t xTaskNotify(TaskHandle_t task, uint32_t value, eNotifyAction action);
BaseType_t xTaskNotifyFromISR(TaskHandle_t task, uint32_t value, eNotifyAction action, BaseType_t *woken);
BaseType_t xTaskNotifyWait(uint32_t clearOnEntry, uint32_t clearOnExit, uint32_t *value, TickType_t wait);
#endif`,
  "queue.h": `#ifndef INC_QUEUE_H
#define INC_QUEUE_H
#ifndef INC_FREERTOS_H
#error "include FreeRTOS.h" must appear in source files before "include queue.h"
#endif
typedef void *QueueHandle_t;
QueueHandle_t xQueueCreate(UBaseType_t length, UBaseType_t itemSize);
BaseType_t xQueueSend(QueueHandle_t queue, const void *item, TickType_t wait);
BaseType_t xQueueSendToBack(QueueHandle_t queue, const void *item, TickType_t wait);
BaseType_t xQueueSendToFront(QueueHandle_t queue, const void *item, TickType_t wait);
BaseType_t xQueueOverwrite(QueueHandle_t queue, const void *item);
BaseType_t xQueueSendFromISR(QueueHandle_t queue, const void *item, BaseType_t *woken);
BaseType_t xQueueSendToBackFromISR(QueueHandle_t queue, const void *item, BaseType_t *woken);
BaseType_t xQueueReceive(QueueHandle_t queue, void *buffer, TickType_t wait);
BaseType_t xQueuePeek(QueueHandle_t queue, void *buffer, TickType_t wait);
BaseType_t xQueueReceiveFromISR(QueueHandle_t queue, void *buffer, BaseType_t *woken);
UBaseType_t uxQueueMessagesWaiting(QueueHandle_t queue);
UBaseType_t uxQueueSpacesAvailable(QueueHandle_t queue);
BaseType_t xQueueReset(QueueHandle_t queue);
void vQueueDelete(QueueHandle_t queue);
void vQueueAddToRegistry(QueueHandle_t queue, const char *name);
#endif`,
  "semphr.h": `#ifndef INC_SEMPHR_H
#define INC_SEMPHR_H
#include "queue.h"
typedef void *SemaphoreHandle_t;
SemaphoreHandle_t xSemaphoreCreateBinary(void);
SemaphoreHandle_t xSemaphoreCreateCounting(UBaseType_t max, UBaseType_t initial);
SemaphoreHandle_t xSemaphoreCreateMutex(void);
SemaphoreHandle_t xSemaphoreCreateRecursiveMutex(void);
BaseType_t xSemaphoreTake(SemaphoreHandle_t semaphore, TickType_t wait);
BaseType_t xSemaphoreGive(SemaphoreHandle_t semaphore);
BaseType_t xSemaphoreTakeRecursive(SemaphoreHandle_t mutex, TickType_t wait);
BaseType_t xSemaphoreGiveRecursive(SemaphoreHandle_t mutex);
BaseType_t xSemaphoreGiveFromISR(SemaphoreHandle_t semaphore, BaseType_t *woken);
BaseType_t xSemaphoreTakeFromISR(SemaphoreHandle_t semaphore, BaseType_t *woken);
UBaseType_t uxSemaphoreGetCount(SemaphoreHandle_t semaphore);
TaskHandle_t xSemaphoreGetMutexHolder(SemaphoreHandle_t mutex);
void vSemaphoreDelete(SemaphoreHandle_t semaphore);
#endif`,
  "event_groups.h": `#ifndef INC_EVENT_H
#define INC_EVENT_H
typedef void *EventGroupHandle_t;
typedef TickType_t EventBits_t;
EventGroupHandle_t xEventGroupCreate(void);
EventBits_t xEventGroupSetBits(EventGroupHandle_t group, EventBits_t bits);
BaseType_t xEventGroupSetBitsFromISR(EventGroupHandle_t group, EventBits_t bits, BaseType_t *woken);
EventBits_t xEventGroupClearBits(EventGroupHandle_t group, EventBits_t bits);
EventBits_t xEventGroupGetBits(EventGroupHandle_t group);
EventBits_t xEventGroupWaitBits(EventGroupHandle_t group, EventBits_t bits, BaseType_t clearOnExit, BaseType_t waitForAll, TickType_t wait);
#endif`,
  "timers.h": `#ifndef INC_TIMERS_H
#define INC_TIMERS_H
typedef void *TimerHandle_t;
typedef void (*TimerCallbackFunction_t)(TimerHandle_t timer);
TimerHandle_t xTimerCreate(const char *name, TickType_t period, BaseType_t autoReload, void *id, TimerCallbackFunction_t callback);
BaseType_t xTimerStart(TimerHandle_t timer, TickType_t wait);
BaseType_t xTimerStop(TimerHandle_t timer, TickType_t wait);
BaseType_t xTimerReset(TimerHandle_t timer, TickType_t wait);
BaseType_t xTimerChangePeriod(TimerHandle_t timer, TickType_t period, TickType_t wait);
BaseType_t xTimerStartFromISR(TimerHandle_t timer, BaseType_t *woken);
BaseType_t xTimerResetFromISR(TimerHandle_t timer, BaseType_t *woken);
BaseType_t xTimerIsTimerActive(TimerHandle_t timer);
void *pvTimerGetTimerID(TimerHandle_t timer);
#endif`,
  "cmsis_os.h": `#ifndef CMSIS_OS_H
#define CMSIS_OS_H
#include "FreeRTOS.h"
#include "task.h"
#include "queue.h"
#include "semphr.h"
typedef TaskHandle_t osThreadId_t;
typedef void (*osThreadFunc_t)(void *);
typedef struct { const char *name; uint32_t stack_size; uint32_t priority; } osThreadAttr_t;
#define osPriorityLow 1
#define osPriorityBelowNormal 2
#define osPriorityNormal 3
#define osPriorityAboveNormal 4
#define osPriorityHigh 5
#define osWaitForever 0xFFFFFFFFU
#define osOK 0
static void osKernelInitialize(void) { }
static void osKernelStart(void) { vTaskStartScheduler(); }
static void osDelay(uint32_t ms) { vTaskDelay(ms); }
static osThreadId_t osThreadNew(osThreadFunc_t f, void *arg, const osThreadAttr_t *a) { TaskHandle_t h = NULL; xTaskCreate(f, a ? a->name : "thread", a && a->stack_size ? a->stack_size / 4 : 128, arg, a && a->priority ? a->priority : osPriorityNormal, &h); return h; }
#endif`,
};

const ZEPHYR: Record<string, string> = {
  "zephyr/kernel.h": `#ifndef ZEPHYR_KERNEL_H
#define ZEPHYR_KERNEL_H
#include <stdint.h>
#include <stddef.h>
#include <stdbool.h>
#include <errno.h>
#include <zephyr/device.h>
#include <zephyr/sys/printk.h>
typedef long long k_timeout_t;
typedef int k_spinlock_key_t;
struct k_thread { uint32_t _id; };
typedef struct k_thread *k_tid_t;
typedef char k_thread_stack_t;
typedef void (*k_thread_entry_t)(void *p1, void *p2, void *p3);
struct k_sem { uint32_t count, limit, _w[2]; };
struct k_mutex { uint32_t _owner, lock_count, _w[2]; };
struct k_msgq { uint32_t msg_size, max_msgs; char *buffer; uint32_t used_msgs; };
struct k_event { uint32_t events, _w[2]; };
struct k_timer;
typedef void (*k_timer_expiry_t)(struct k_timer *timer);
struct k_timer { k_timer_expiry_t expiry_fn; k_timer_expiry_t stop_fn; void *user_data; uint32_t status; };
struct k_work;
typedef void (*k_work_handler_t)(struct k_work *work);
struct k_work { k_work_handler_t handler; uint32_t flags; };
struct k_work_delayable { struct k_work work; uint32_t _w[2]; };
#define K_FOREVER ((k_timeout_t)-1)
#define K_NO_WAIT ((k_timeout_t)0)
#define K_USEC(x) ((k_timeout_t)(x))
#define K_MSEC(x) ((k_timeout_t)(x) * 1000)
#define K_SECONDS(x) ((k_timeout_t)(x) * 1000000)
#define K_MINUTES(x) ((k_timeout_t)(x) * 60000000)
#define K_PRIO_COOP(x) (-(16 - (x)))
#define K_PRIO_PREEMPT(x) (x)
#define K_ESSENTIAL 1
#define K_THREAD_STACK_DEFINE(name, size) static k_thread_stack_t name[size]
#define K_KERNEL_STACK_DEFINE(name, size) static k_thread_stack_t name[size]
#define K_THREAD_STACK_SIZEOF(s) sizeof(s)
#define K_SEM_DEFINE(name, initial, max) struct k_sem name = { .count = (initial), .limit = (max) }
#define K_MUTEX_DEFINE(name) struct k_mutex name = { 0 }
#define K_EVENT_DEFINE(name) struct k_event name = { 0 }
#define K_MSGQ_DEFINE(name, size, max, align) static char __msgq_##name[(size) * (max)]; struct k_msgq name = { .msg_size = (size), .max_msgs = (max), .buffer = __msgq_##name }
#define K_TIMER_DEFINE(name, expiry, stop) struct k_timer name = { .expiry_fn = expiry, .stop_fn = stop }
#define K_WORK_DEFINE(name, fn) struct k_work name = { .handler = fn }
#define K_WORK_DELAYABLE_DEFINE(name, fn) struct k_work_delayable name = { .work = { .handler = fn } }
#define ARG_UNUSED(x) ((void)(x))
#define ARRAY_SIZE(a) (sizeof(a) / sizeof((a)[0]))
#define BIT(n) (1UL << (n))
#define MIN(a, b) ((a) < (b) ? (a) : (b))
#define MAX(a, b) ((a) > (b) ? (a) : (b))
#define CLAMP(v, lo, hi) ((v) < (lo) ? (lo) : (v) > (hi) ? (hi) : (v))
#define CONTAINER_OF(p, type, field) ((type *)((char *)(p) - offsetof(type, field)))
#define __ASSERT(test, ...) do { if (!(test)) __configASSERT(__LINE__); } while (0)
#define __ASSERT_NO_MSG(test) __ASSERT(test)
#define MSEC_PER_SEC 1000
void __configASSERT(int line);
k_tid_t k_thread_create(struct k_thread *thread, k_thread_stack_t *stack, size_t stackSize, k_thread_entry_t entry, void *p1, void *p2, void *p3, int priority, uint32_t options, k_timeout_t delay);
int k_thread_name_set(k_tid_t thread, const char *name);
const char *k_thread_name_get(k_tid_t thread);
void k_thread_start(k_tid_t thread);
void k_thread_suspend(k_tid_t thread);
void k_thread_resume(k_tid_t thread);
void k_thread_abort(k_tid_t thread);
void k_thread_priority_set(k_tid_t thread, int priority);
int k_thread_priority_get(k_tid_t thread);
int k_thread_join(struct k_thread *thread, k_timeout_t timeout);
int k_thread_stack_space_get(k_tid_t thread, size_t *unused);
k_tid_t k_current_get(void);
int k_msleep(int ms);
int k_usleep(int us);
int k_sleep(k_timeout_t timeout);
void k_busy_wait(uint32_t us);
void k_yield(void);
void k_wakeup(k_tid_t thread);
void k_sched_lock(void);
void k_sched_unlock(void);
void k_sched_time_slice_set(int ms, int priority);
int64_t k_uptime_get(void);
uint32_t k_uptime_get_32(void);
uint32_t k_cycle_get_32(void);
int k_sem_init(struct k_sem *sem, unsigned int initial, unsigned int limit);
int k_sem_take(struct k_sem *sem, k_timeout_t timeout);
void k_sem_give(struct k_sem *sem);
void k_sem_reset(struct k_sem *sem);
unsigned int k_sem_count_get(struct k_sem *sem);
int k_mutex_init(struct k_mutex *mutex);
int k_mutex_lock(struct k_mutex *mutex, k_timeout_t timeout);
int k_mutex_unlock(struct k_mutex *mutex);
void k_msgq_init(struct k_msgq *queue, char *buffer, size_t msgSize, uint32_t maxMsgs);
int k_msgq_put(struct k_msgq *queue, const void *data, k_timeout_t timeout);
int k_msgq_get(struct k_msgq *queue, void *data, k_timeout_t timeout);
int k_msgq_peek(struct k_msgq *queue, void *data);
void k_msgq_purge(struct k_msgq *queue);
uint32_t k_msgq_num_used_get(struct k_msgq *queue);
uint32_t k_msgq_num_free_get(struct k_msgq *queue);
void k_event_init(struct k_event *event);
uint32_t k_event_post(struct k_event *event, uint32_t events);
uint32_t k_event_set(struct k_event *event, uint32_t events);
uint32_t k_event_clear(struct k_event *event, uint32_t events);
uint32_t k_event_wait(struct k_event *event, uint32_t events, bool reset, k_timeout_t timeout);
uint32_t k_event_wait_all(struct k_event *event, uint32_t events, bool reset, k_timeout_t timeout);
void k_timer_init(struct k_timer *timer, k_timer_expiry_t expiry, k_timer_expiry_t stop);
void k_timer_start(struct k_timer *timer, k_timeout_t duration, k_timeout_t period);
void k_timer_stop(struct k_timer *timer);
uint32_t k_timer_status_get(struct k_timer *timer);
uint32_t k_timer_status_sync(struct k_timer *timer);
void k_work_init(struct k_work *work, k_work_handler_t handler);
int k_work_submit(struct k_work *work);
void k_work_init_delayable(struct k_work_delayable *work, k_work_handler_t handler);
int k_work_schedule(struct k_work_delayable *work, k_timeout_t delay);
int k_work_reschedule(struct k_work_delayable *work, k_timeout_t delay);
int k_work_cancel_delayable(struct k_work_delayable *work);
struct k_work_delayable *k_work_delayable_from_work(struct k_work *work) { return (struct k_work_delayable *)work; }
unsigned int irq_lock(void);
void irq_unlock(unsigned int key);
bool k_is_in_isr(void);
void *k_malloc(size_t size);
void k_free(void *p);
#endif`,
  "zephyr/device.h": `#ifndef ZEPHYR_DEVICE_H
#define ZEPHYR_DEVICE_H
#include <stdint.h>
#include <stdbool.h>
#include <stddef.h>
struct device { const char *name; uint32_t base; };
const struct device __dev_gpioa = { "gpio@40010800", 0x40010800 };
const struct device __dev_gpiob = { "gpio@40010c00", 0x40010C00 };
const struct device __dev_gpioc = { "gpio@40011000", 0x40011000 };
const struct device __dev_adc1 = { "adc@40012400", 0x40012400 };
const struct device __dev_pwm3 = { "pwm3", 0x40000400 };
static bool device_is_ready(const struct device *dev) { return dev != NULL; }
#endif`,
  "zephyr/sys/printk.h": `void printk(const char *format, ...);`,
  "zephyr/logging/log.h": `#ifndef ZEPHYR_LOG_H
#define ZEPHYR_LOG_H
#define LOG_LEVEL_DBG 4
#define LOG_LEVEL_INF 3
#define LOG_LEVEL_WRN 2
#define LOG_LEVEL_ERR 1
void __log(int level, const char *module, const char *format, ...);
#define LOG_MODULE_REGISTER(name, ...) static const char __log_module[] = #name
#define LOG_MODULE_DECLARE(name, ...) static const char __log_module[] = #name
#define LOG_ERR(...) __log(1, __log_module, __VA_ARGS__)
#define LOG_WRN(...) __log(2, __log_module, __VA_ARGS__)
#define LOG_INF(...) __log(3, __log_module, __VA_ARGS__)
#define LOG_DBG(...) __log(4, __log_module, __VA_ARGS__)
#endif`,
  "zephyr/drivers/gpio.h": `#ifndef ZEPHYR_GPIO_H
#define ZEPHYR_GPIO_H
#include <zephyr/device.h>
#include <stm32f1xx.h>
typedef uint8_t gpio_pin_t;
typedef uint16_t gpio_dt_flags_t;
typedef uint32_t gpio_flags_t;
typedef uint32_t gpio_port_pins_t;
struct gpio_dt_spec { const struct device *port; gpio_pin_t pin; gpio_dt_flags_t dt_flags; };
struct gpio_callback;
typedef void (*gpio_callback_handler_t)(const struct device *port, struct gpio_callback *cb, gpio_port_pins_t pins);
struct gpio_callback { struct gpio_callback *next; gpio_callback_handler_t handler; gpio_port_pins_t pin_mask; const struct device *port; };
#define GPIO_ACTIVE_LOW 1
#define GPIO_ACTIVE_HIGH 0
#define GPIO_OPEN_DRAIN 6
#define GPIO_PULL_UP 16
#define GPIO_PULL_DOWN 32
#define GPIO_INPUT (1UL << 16)
#define GPIO_OUTPUT (1UL << 17)
#define GPIO_OUTPUT_INACTIVE (GPIO_OUTPUT | (1UL << 18))
#define GPIO_OUTPUT_ACTIVE (GPIO_OUTPUT | (1UL << 19))
#define GPIO_INT_DISABLE 0
#define GPIO_INT_EDGE_RISING 1
#define GPIO_INT_EDGE_FALLING 2
#define GPIO_INT_EDGE_BOTH 3
#define GPIO_INT_EDGE_TO_ACTIVE 5
#define GPIO_INT_EDGE_TO_INACTIVE 6
static struct gpio_callback *__gpio_cbs = NULL;
#ifdef CONFIG_GPIO
static bool gpio_is_ready_dt(const struct gpio_dt_spec *spec) { return spec->port != NULL; }
static int gpio_pin_set_raw(const struct device *port, gpio_pin_t pin, int value) { ((GPIO_TypeDef *)port->base)->BSRR = value ? 1u << pin : 1u << (pin + 16); return 0; }
int gpio_pin_configure(const struct device *port, gpio_pin_t pin, gpio_flags_t flags) {
  GPIO_TypeDef *g = (GPIO_TypeDef *)port->base;
  RCC->APB2ENR |= 4u << ((port->base - 0x40010800) >> 10);
  uint32_t cfg = 4;
  if (flags & GPIO_OUTPUT) {
    cfg = (flags & 2) ? 6 : 2;
    if (flags & (3u << 18)) gpio_pin_set_raw(port, pin, ((flags >> 19) & 1) ^ (flags & 1));
  } else if (flags & (GPIO_PULL_UP | GPIO_PULL_DOWN)) { cfg = 8; gpio_pin_set_raw(port, pin, (flags & GPIO_PULL_UP) != 0); }
  if (pin < 8) g->CRL = (g->CRL & ~(0xFu << (pin * 4))) | (cfg << (pin * 4));
  else g->CRH = (g->CRH & ~(0xFu << ((pin - 8) * 4))) | (cfg << ((pin - 8) * 4));
  return 0;
}
int gpio_pin_configure_dt(const struct gpio_dt_spec *spec, gpio_flags_t extra) { return gpio_pin_configure(spec->port, spec->pin, spec->dt_flags | extra); }
int gpio_pin_set_dt(const struct gpio_dt_spec *spec, int value) { return gpio_pin_set_raw(spec->port, spec->pin, (value != 0) ^ (spec->dt_flags & 1)); }
int gpio_pin_get_dt(const struct gpio_dt_spec *spec) { return ((((GPIO_TypeDef *)spec->port->base)->IDR >> spec->pin) & 1) ^ (spec->dt_flags & 1); }
int gpio_pin_toggle_dt(const struct gpio_dt_spec *spec) { GPIO_TypeDef *g = (GPIO_TypeDef *)spec->port->base; uint32_t m = 1u << spec->pin; g->BSRR = (g->ODR & m) ? m << 16 : m; return 0; }
int gpio_pin_interrupt_configure_dt(const struct gpio_dt_spec *spec, gpio_flags_t flags) {
  uint32_t i = spec->pin, m = 1u << i, s = (i & 3) * 4;
  uint32_t edge = flags;
  if (flags == GPIO_INT_EDGE_TO_ACTIVE) edge = (spec->dt_flags & 1) ? 2 : 1;
  if (flags == GPIO_INT_EDGE_TO_INACTIVE) edge = (spec->dt_flags & 1) ? 1 : 2;
  RCC->APB2ENR |= 1;
  AFIO->EXTICR[i >> 2] = (AFIO->EXTICR[i >> 2] & ~(0xFu << s)) | (((spec->port->base - 0x40010800) >> 10) << s);
  if (edge & 1) EXTI->RTSR |= m; else EXTI->RTSR &= ~m;
  if (edge & 2) EXTI->FTSR |= m; else EXTI->FTSR &= ~m;
  if (edge) EXTI->IMR |= m; else EXTI->IMR &= ~m;
  NVIC_SetPriority(i < 5 ? 6 + i : i < 10 ? 23 : 40, 5);
  NVIC_EnableIRQ(i < 5 ? 6 + i : i < 10 ? 23 : 40);
  return 0;
}
void gpio_init_callback(struct gpio_callback *cb, gpio_callback_handler_t handler, gpio_port_pins_t mask) { cb->handler = handler; cb->pin_mask = mask; }
int gpio_add_callback(const struct device *port, struct gpio_callback *cb) { cb->port = port; cb->next = __gpio_cbs; __gpio_cbs = cb; return 0; }
int gpio_add_callback_dt(const struct gpio_dt_spec *spec, struct gpio_callback *cb) { return gpio_add_callback(spec->port, cb); }
static void __gpio_isr(uint32_t lines) {
  uint32_t p = EXTI->PR & lines;
  EXTI->PR = p;
  for (struct gpio_callback *cb = __gpio_cbs; cb; cb = cb->next) if (cb->pin_mask & p) cb->handler(cb->port, cb, cb->pin_mask & p);
}
void EXTI0_IRQHandler(void) { __gpio_isr(1); }
void EXTI1_IRQHandler(void) { __gpio_isr(2); }
void EXTI2_IRQHandler(void) { __gpio_isr(4); }
void EXTI3_IRQHandler(void) { __gpio_isr(8); }
void EXTI4_IRQHandler(void) { __gpio_isr(16); }
void EXTI9_5_IRQHandler(void) { __gpio_isr(0x3E0); }
void EXTI15_10_IRQHandler(void) { __gpio_isr(0xFC00); }
#else
bool gpio_is_ready_dt(const struct gpio_dt_spec *spec);
int gpio_pin_configure_dt(const struct gpio_dt_spec *spec, gpio_flags_t extra);
int gpio_pin_set_dt(const struct gpio_dt_spec *spec, int value);
int gpio_pin_get_dt(const struct gpio_dt_spec *spec);
int gpio_pin_toggle_dt(const struct gpio_dt_spec *spec);
int gpio_pin_interrupt_configure_dt(const struct gpio_dt_spec *spec, gpio_flags_t flags);
void gpio_init_callback(struct gpio_callback *cb, gpio_callback_handler_t handler, gpio_port_pins_t mask);
int gpio_add_callback(const struct device *port, struct gpio_callback *cb);
#endif
#endif`,
  "zephyr/drivers/adc.h": `#ifndef ZEPHYR_ADC_H
#define ZEPHYR_ADC_H
#include <zephyr/device.h>
struct adc_dt_spec { const struct device *dev; uint8_t channel_id; uint16_t vref_mv; uint8_t resolution; };
struct adc_sequence { uint32_t channels; void *buffer; size_t buffer_size; uint8_t resolution; };
#ifdef CONFIG_ADC
int __adc_read(int channel);
static bool adc_is_ready_dt(const struct adc_dt_spec *spec) { return spec->dev != NULL; }
int adc_channel_setup_dt(const struct adc_dt_spec *spec) { return 0; }
int adc_sequence_init_dt(const struct adc_dt_spec *spec, struct adc_sequence *seq) { seq->channels = 1u << spec->channel_id; seq->resolution = spec->resolution; return 0; }
int adc_read_dt(const struct adc_dt_spec *spec, struct adc_sequence *seq) { if (seq->buffer_size < 2) return -12; *(int16_t *)seq->buffer = __adc_read(spec->channel_id); return 0; }
int adc_raw_to_millivolts_dt(const struct adc_dt_spec *spec, int32_t *value) { *value = *value * spec->vref_mv / (1 << spec->resolution); return 0; }
#else
bool adc_is_ready_dt(const struct adc_dt_spec *spec);
int adc_channel_setup_dt(const struct adc_dt_spec *spec);
int adc_sequence_init_dt(const struct adc_dt_spec *spec, struct adc_sequence *seq);
int adc_read_dt(const struct adc_dt_spec *spec, struct adc_sequence *seq);
int adc_raw_to_millivolts_dt(const struct adc_dt_spec *spec, int32_t *value);
#endif
#endif`,
  "zephyr/drivers/pwm.h": `#ifndef ZEPHYR_PWM_H
#define ZEPHYR_PWM_H
#include <zephyr/device.h>
#include <stm32f1xx.h>
struct pwm_dt_spec { const struct device *dev; uint32_t channel; uint32_t period; uint16_t flags; };
#define PWM_USEC(x) ((x) * 1000UL)
#define PWM_MSEC(x) ((x) * 1000000UL)
#define PWM_POLARITY_NORMAL 0
#ifdef CONFIG_PWM
static bool pwm_is_ready_dt(const struct pwm_dt_spec *spec) { return spec->dev != NULL; }
int pwm_set_dt(const struct pwm_dt_spec *spec, uint32_t period, uint32_t pulse) {
  uint32_t ch = spec->channel - 1;
  RCC->APB2ENR |= ch < 2 ? 4 : 8;
  RCC->APB1ENR |= 2;
  uint32_t pin = ch < 2 ? 6 + ch : ch - 2;
  GPIO_TypeDef *g = ch < 2 ? GPIOA : GPIOB;
  g->CRL = (g->CRL & ~(0xFu << (pin * 4))) | (0xAu << (pin * 4));
  uint32_t us = period / 1000;
  TIM3->PSC = 71;
  TIM3->ARR = us ? us - 1 : 0;
  if (ch < 2) TIM3->CCMR1 |= 0x68u << (ch * 8); else TIM3->CCMR2 |= 0x68u << ((ch - 2) * 8);
  (&TIM3->CCR1)[ch] = pulse / 1000;
  TIM3->CCER |= 1u << (ch * 4);
  if (!(TIM3->CR1 & 1)) TIM3->CR1 |= 1;
  return 0;
}
int pwm_set_pulse_dt(const struct pwm_dt_spec *spec, uint32_t pulse) { return pwm_set_dt(spec, spec->period, pulse); }
#else
bool pwm_is_ready_dt(const struct pwm_dt_spec *spec);
int pwm_set_dt(const struct pwm_dt_spec *spec, uint32_t period, uint32_t pulse);
int pwm_set_pulse_dt(const struct pwm_dt_spec *spec, uint32_t pulse);
#endif
#endif`,
  "zephyr/devicetree.h": "",
  "zephyr/sys/util.h": "",
};

const ALIAS: Record<string, string> = {
  "stm32f1xx.h": "regs", "stm32f103xb.h": "regs", "stm32f10x.h": "regs", "core_cm3.h": "regs", "stm32f1xx_hal.h": "hal", "main.h": "hal", "cmsis_os2.h": "cmsis_os.h",
};

export type Kind = "bare" | "hal" | "freertos" | "zephyr";

/** Finds an SDK header. Each kind of project only sees the headers it really has. */
export function sdkHeader(name: string, kind: Kind): Source | null {
  const n = ALIAS[name] ?? name;
  const text = STD[n] ?? (n === "regs" ? REGS : n === "hal" && kind !== "zephyr" ? HAL : kind === "freertos" ? FREERTOS[n] : kind === "zephyr" ? ZEPHYR[n] : undefined);
  return text === undefined ? null : { name, text, sys: true };
}

/** Headers whose names the editor offers. */
export const editorHeaders = (kind: Kind): string[] =>
  ["stdio.h", "string.h", "stdlib.h", "lab.h", ...(kind === "zephyr" ? Object.keys(ZEPHYR) : ["main.h"]), ...(kind === "freertos" ? ["FreeRTOS.h", "task.h", "queue.h", "semphr.h", "event_groups.h", "timers.h"] : [])];

/** Why a function is missing, for link errors in Zephyr projects. */
export const linkHint = (fn: string): string | null => (/^gpio_/.test(fn) ? "Add CONFIG_GPIO=y to prj.conf" : /^adc_/.test(fn) ? "Add CONFIG_ADC=y to prj.conf" : /^pwm_/.test(fn) ? "Add CONFIG_PWM=y to prj.conf" : null);
