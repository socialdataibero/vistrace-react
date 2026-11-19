import { es, type Messages } from "./es";
import { formatNumber, LOCALE } from "./format";

export { es, LOCALE };
export type { Messages };

/** A plural entry of the catalog: `{ one: "{count} tabla", other: "{count} tablas" }`. */
export interface Plural {
  readonly one: string;
  readonly other: string;
}

type Join<Prefix extends string, Key extends string> = Prefix extends "" ? Key : `${Prefix}.${Key}`;

type LeafKeys<T, Leaf, Prefix extends string = ""> = {
  [K in keyof T & string]: T[K] extends Leaf
    ? Join<Prefix, K>
    : T[K] extends string | Plural
      ? never
      : LeafKeys<T[K], Leaf, Join<Prefix, K>>;
}[keyof T & string];

/** Every key whose value is a plain string, e.g. "common.actions.cancel". */
export type MessageKey = LeafKeys<Messages, string>;
/** Every key whose value is a `{ one, other }` plural, e.g. "common.counts.rows". */
export type PluralKey = LeafKeys<Messages, Plural>;
export type MessageParams = Record<string, string | number>;

const pluralRules = new Intl.PluralRules(LOCALE);

function lookup(key: string): unknown {
  let node: unknown = es;
  for (const part of key.split(".")) {
    if (node === null || typeof node !== "object") return undefined;
    node = (node as Record<string, unknown>)[part];
  }
  return node;
}

function warnMissing(key: string) {
  if (process.env.NODE_ENV !== "production") console.warn(`[i18n] Missing message: ${key}`);
}

/** Replaces `{name}` placeholders; numbers are formatted for es-MX; unknown placeholders stay visible. */
function interpolate(template: string, params?: MessageParams): string {
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (match, name: string) => {
    if (!(name in params)) return match;
    const value = params[name];
    return typeof value === "number" ? formatNumber(value) : value;
  });
}

export function t(key: MessageKey, params?: MessageParams): string {
  const value = lookup(key);
  if (typeof value !== "string") {
    warnMissing(key);
    return key;
  }
  return interpolate(value, params);
}

/** Plural lookup: picks `one` or `other` with Intl.PluralRules and fills `{count}`. */
export function tp(key: PluralKey, count: number, params?: MessageParams): string {
  const value = lookup(key) as Plural | undefined;
  if (!value || typeof value.other !== "string") {
    warnMissing(key);
    return key;
  }
  const template = pluralRules.select(count) === "one" ? value.one : value.other;
  return interpolate(template, { count, ...params });
}
