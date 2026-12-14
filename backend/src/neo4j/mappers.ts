import neo4j, { DateTime, Integer, isDateTime, isInt, isNode, isRelationship } from 'neo4j-driver';

/**
 * Conversions between JavaScript values and what Neo4j stores. Three traps they exist for:
 *
 * 1. A plain JS number is sent as a FLOAT: `{id: 7}` stores 7.0. Integers must go through int().
 * 2. Neo4j integers are 64-bit; JS numbers are exact only up to 2^53 - 1. The driver returns an Integer object,
 *    and Integer.toNumber() silently rounds beyond that. toNumber() here refuses instead.
 * 3. A Date sent with DateTime.fromStandardDate() keeps the server's local offset (+01:00 here). fromDate() stores
 *    UTC, so what is stored does not depend on where the backend runs.
 */

/** A JS integer as a Neo4j INTEGER parameter. Throws for fractions and unsafe integers. */
export function int(n: number): Integer {
  if (!Number.isSafeInteger(n)) {
    throw new RangeError(`not a safe integer: ${n}`);
  }
  return neo4j.int(n);
}

/** A Neo4j INTEGER (or a float, or null) as a JS number. Throws instead of rounding an integer beyond 2^53 - 1. */
export function toNumber(value: Integer | number | null | undefined): number | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'number') return value;
  if (!neo4j.integer.inSafeRange(value)) {
    throw new RangeError(`integer ${value.toString()} does not fit in a JS number`);
  }
  return value.toNumber();
}

/** A JS Date as a Neo4j DATETIME in UTC, with millisecond precision (all a Date has). */
export function fromDate(date: Date | null | undefined): DateTime<number> | null {
  if (!date) return null;
  if (Number.isNaN(date.getTime())) {
    throw new RangeError('invalid Date (its time is NaN), e.g. from new Date() of text that is not a date');
  }
  return new DateTime(
    date.getUTCFullYear(),
    date.getUTCMonth() + 1,
    date.getUTCDate(),
    date.getUTCHours(),
    date.getUTCMinutes(),
    date.getUTCSeconds(),
    date.getUTCMilliseconds() * 1_000_000,
    0,
  );
}

/** A Neo4j DATETIME as a JS Date (the same instant; nanoseconds beyond milliseconds are dropped). */
export function toDate(value: DateTime<Integer | number> | null | undefined): Date | null {
  if (!value) return null;
  return value.toStandardDate();
}

/**
 * Any value read from Neo4j, as plain JS: Integers as numbers (checked), DATETIMEs as Dates, nodes and
 * relationships as their properties, lists and maps recursively. Repositories use it on whole records.
 */
export function toPlain(value: unknown): unknown {
  if (value === null || value === undefined) return null;
  if (isInt(value)) return toNumber(value as Integer);
  if (isDateTime(value)) return toDate(value as DateTime<Integer | number>);
  if (isNode(value) || isRelationship(value)) return toPlain((value as { properties: unknown }).properties);
  if (Array.isArray(value)) return value.map(toPlain);
  if (typeof value === 'object') {
    return Object.fromEntries(Object.entries(value as Record<string, unknown>).map(([k, v]) => [k, toPlain(v)]));
  }
  return value;
}

/**
 * Codecs: one typed parser per property, so repositories describe a record without `as` casts of their own.
 * recordMapper builds a reader from these; its return type is derived from the parsers, so a repository can
 * put `const ok: Same<Row, ReturnType<typeof reader>> = true` next to it and a missing or mistyped property
 * fails the build (the same guard pgUserRepository.ts has against the Drizzle row type).
 */
export type FieldParser<T> = (value: unknown) => T;

const isNullish = (value: unknown): value is null | undefined => value === null || value === undefined;

/** A required INTEGER property as a JS number. Throws when it is missing, null or not a number. */
export const numberField: FieldParser<number> = (value) => {
  if (isNullish(value) || typeof value !== 'number') throw new TypeError('field is missing, null or not a number');
  return value;
};

/** An optional INTEGER property as a JS number, or null. */
export const numberOrNullField: FieldParser<number | null> = (value) => (isNullish(value) ? null : numberField(value));

/** A required STRING property. Throws when it is missing, null or not a string. */
export const stringField: FieldParser<string> = (value) => {
  if (isNullish(value) || typeof value !== 'string') throw new TypeError('field is missing, null or not a string');
  return value;
};

/** An optional STRING property, or null. */
export const stringOrNullField: FieldParser<string | null> = (value) => (isNullish(value) ? null : stringField(value));

/** A required DATETIME property as a Date. Throws when it is missing or not a Date. */
export const dateField: FieldParser<Date> = (value) => {
  if (!(value instanceof Date)) throw new TypeError('field is missing or not a Date');
  return value;
};

/** An optional DATETIME property as a Date, or null. */
export const dateOrNullField: FieldParser<Date | null> = (value) => (isNullish(value) ? null : dateField(value));

/** A BOOLEAN property: absent or null takes the fallback (Neo4j has no column defaults). */
export const booleanField = (fallback: boolean): FieldParser<boolean> => (value) => (isNullish(value) ? fallback : Boolean(value));

/**
 * Reads a map from Neo4j as a typed record: toPlain once, then each parser on its property. The casts live
 * here and only here — the one place that crosses from the driver's unknowns into typed code. Properties
 * the parsers do not mention are dropped, as before.
 */
export function recordMapper<F extends Record<string, (value: unknown) => unknown>>(fields: F) {
  type Row = { [K in keyof F]: ReturnType<F[K]> };
  return (value: unknown): Row => {
    const plain = toPlain(value);
    if (typeof plain !== 'object' || plain === null) throw new TypeError('expected a map read from Neo4j');
    const src = plain as Record<string, unknown>;
    return Object.fromEntries(Object.entries(fields).map(([k, parse]) => [k, parse(src[k])])) as Row;
  };
}
