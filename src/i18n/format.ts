import { common } from "./es/common";

export const LOCALE = "es-MX";

const numberFormat = new Intl.NumberFormat(LOCALE);
const integerFormat = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 0 });
const compactFormat = new Intl.NumberFormat(LOCALE, { notation: "compact", maximumFractionDigits: 1 });
const dateTimeFormat = new Intl.DateTimeFormat(LOCALE, { dateStyle: "medium", timeStyle: "short" });
const relativeFormat = new Intl.RelativeTimeFormat(LOCALE, { numeric: "auto" });
const listFormat = new Intl.ListFormat(LOCALE, { style: "long", type: "conjunction" });

export function formatNumber(value: number, options?: Intl.NumberFormatOptions): string {
  return options ? new Intl.NumberFormat(LOCALE, options).format(value) : numberFormat.format(value);
}

export function formatInteger(value: number): string {
  return integerFormat.format(value);
}

/** Short notation, e.g. 1200 → "1.2 k" or "1.2 mil" depending on the ICU data of the runtime. */
export function formatCompact(value: number): string {
  return compactFormat.format(value);
}

/** `ratio` is a fraction: 0.25 → "25 %". */
export function formatPercent(ratio: number, fractionDigits = 0): string {
  return new Intl.NumberFormat(LOCALE, {
    style: "percent",
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  }).format(ratio);
}

/** A list joined the Spanish way: ["A", "B", "C"] → "A, B y C". Items are used as given. */
export function formatList(items: readonly string[]): string {
  return listFormat.format(items);
}

export function formatDateTime(date: Date | number | string, options?: Intl.DateTimeFormatOptions): string {
  const value = date instanceof Date ? date : new Date(date);
  return options ? new Intl.DateTimeFormat(LOCALE, options).format(value) : dateTimeFormat.format(value);
}

const RELATIVE_STEPS: Array<[Intl.RelativeTimeFormatUnit, number]> = [
  ["minute", 60],
  ["hour", 60],
  ["day", 24],
  ["week", 7],
  ["month", 4.345],
  ["year", 12],
];

/** "hace un momento", "hace 5 minutos", "ayer", "en 2 horas"… */
export function formatRelativeTime(date: Date | number | string, now: Date | number = Date.now()): string {
  const target = date instanceof Date ? date.getTime() : new Date(date).getTime();
  const reference = now instanceof Date ? now.getTime() : now;
  let delta = (target - reference) / 1000;
  if (Math.abs(delta) < 60) return common.time.justNow;
  delta /= 60;
  for (let i = 1; i < RELATIVE_STEPS.length; i += 1) {
    const [, size] = RELATIVE_STEPS[i];
    // Compare the rounded value so 59.7 minutes reads "hace 1 hora", not "hace 60 minutos".
    const rounded = Math.round(delta);
    if (Math.abs(rounded) < size) return relativeFormat.format(rounded, RELATIVE_STEPS[i - 1][0]);
    delta /= size;
  }
  return relativeFormat.format(Math.round(delta), "year");
}
