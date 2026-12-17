type Primitive = string | number | boolean | bigint | symbol | null | undefined;

type BrowserNativeObject = Date | FileList | File | Blob | RegExp;

type AnyIsNever<T> = [T] extends [never] ? true : false;

// Caps recursion: deep generic forms otherwise hit TS2589 (instantiation too deep).
type Prev = [never, 0, 1, 2, 3, 4, 5, 6, 7, 8];

type IsTuple<T extends readonly unknown[]> = number extends T['length'] ? false : true;

type TupleKeys<T extends readonly unknown[]> = Exclude<keyof T, keyof unknown[]>;

type PathImpl<K extends string | number, V, D extends number> = V extends
  Primitive | BrowserNativeObject
  ? `${K}`
  : `${K}` | `${K}.${FieldPathInternal<V, D>}`;

type FieldPathInternal<T, D extends number> = [D] extends [never]
  ? never
  : T extends readonly (infer U)[]
    ? IsTuple<T & readonly unknown[]> extends true
      ? {
          [K in TupleKeys<T & readonly unknown[]> & string]-?: PathImpl<
            K,
            (T & readonly unknown[])[K & keyof (T & readonly unknown[])],
            Prev[D]
          >;
        }[TupleKeys<T & readonly unknown[]> & string]
      : PathImpl<number, U, Prev[D]>
    : T extends object
      ? {
          [K in keyof T & string]-?: PathImpl<K, T[K], Prev[D]>;
        }[keyof T & string]
      : never;

type ArrayPathImpl<K extends string | number, V, D extends number> = V extends
  Primitive | BrowserNativeObject
  ? never
  : V extends readonly unknown[]
    ? `${K}` | `${K}.${ArrayPathInternal<V, D>}`
    : `${K}.${ArrayPathInternal<V, D>}`;

type ArrayPathInternal<T, D extends number> = [D] extends [never]
  ? never
  : T extends readonly (infer U)[]
    ? IsTuple<T & readonly unknown[]> extends true
      ? {
          [K in TupleKeys<T & readonly unknown[]> & string]-?: ArrayPathImpl<
            K,
            (T & readonly unknown[])[K & keyof (T & readonly unknown[])],
            Prev[D]
          >;
        }[TupleKeys<T & readonly unknown[]> & string]
      : ArrayPathImpl<number, U, Prev[D]>
    : T extends object
      ? {
          [K in keyof T & string]-?: ArrayPathImpl<K, T[K], Prev[D]>;
        }[keyof T & string]
      : never;

/**
 * The paths of `T` that hold an array, an optional or nullable one included.
 * Built by its own walk: filtering `FieldPath<T>` through `FieldValue` costs one
 * instantiation per path and overflows the compiler on large generated DTOs.
 */
export type ArrayFieldPath<T> = ArrayPathInternal<T, 6>;

/** The item type of the array at `P`, with `null` and `undefined` taken off the array. */
export type ArrayItem<T, P extends string> =
  NonNullable<FieldValue<T, P>> extends readonly (infer U)[] ? U : never;

/** Every dot path into `T`, array items addressed by index: `'items.0.name'`. */
export type FieldPath<T> =
  AnyIsNever<FieldPathInternal<T, 6>> extends true ? string : FieldPathInternal<T, 6>;

// A null or undefined container adds nothing: `unknown` from it would swallow the union,
// so every path through an optional array or object would resolve to `unknown`.
type FieldValueImpl<T, P extends string, D extends number> = [D] extends [never]
  ? unknown
  : T extends null | undefined
    ? never
    : P extends `${infer Head}.${infer Rest}`
      ? T extends readonly (infer U)[]
        ? IsTuple<T & readonly unknown[]> extends true
          ? Head extends keyof T
            ? FieldValueImpl<T[Head & keyof T], Rest, Prev[D]>
            : unknown
          : FieldValueImpl<U, Rest, Prev[D]>
        : T extends object
          ? Head extends keyof T
            ? FieldValueImpl<T[Head], Rest, Prev[D]>
            : unknown
          : unknown
      : T extends readonly (infer U)[]
        ? P extends `${number}`
          ? IsTuple<T & readonly unknown[]> extends true
            ? P extends keyof T
              ? T[P & keyof T]
              : unknown
            : U
          : unknown
        : T extends object
          ? P extends keyof T
            ? T[P]
            : unknown
          : unknown;

/** The type of the value at `P` inside `T`. */
export type FieldValue<T, P extends string> = FieldValueImpl<T, P, 6>;

// Only canonical indices become numbers, so an object key such as "007" stays a string key.
const ARRAY_INDEX = /^(0|[1-9]\d*)$/;
const toSegment = (seg: string): string | number =>
  ARRAY_INDEX.test(seg) && Number.isSafeInteger(Number(seg)) ? Number(seg) : seg;

// Paths come from a fixed set of field names, so the cache stays as small as the form.
const segmentCache = new Map<string, ReadonlyArray<string | number>>();

function parseSegments(path: string): ReadonlyArray<string | number> {
  let segments = segmentCache.get(path);
  if (!segments) {
    segments = path.length === 0 ? [] : path.split('.').map(toSegment);
    segmentCache.set(path, segments);
  }
  return segments;
}

export function getAtPath(obj: unknown, path: string): unknown {
  let current: unknown = obj;
  for (const seg of parseSegments(path)) {
    if (current == null || typeof current !== 'object') return undefined;
    current = (current as Record<string | number, unknown>)[seg];
  }
  return current;
}

/** True when every segment of `path` exists on the way down, even if the leaf is `undefined`. */
export function hasAtPath(obj: unknown, path: string): boolean {
  let current: unknown = obj;
  for (const seg of parseSegments(path)) {
    if (current == null || typeof current !== 'object' || !(seg in (current as object))) {
      return false;
    }
    current = (current as Record<string | number, unknown>)[seg];
  }
  return true;
}

/**
 * Writes `value` at `path` on a mutable target (an Immer draft). A missing
 * container addressed by an index becomes an array, as react-hook-form's `set`
 * does, so rows never turn into `{ 0: … }` objects.
 */
export function setAtPath(draft: object, path: string, value: unknown): void {
  const segments = parseSegments(path);
  if (segments.length === 0) return;
  let current = draft as Record<string | number, unknown>;
  for (let i = 0; i < segments.length - 1; i++) {
    const seg = segments[i]!;
    const existing = current[seg];
    if (existing == null || typeof existing !== 'object') {
      const fresh = typeof segments[i + 1] === 'number' ? [] : {};
      current[seg] = fresh;
      current = fresh as Record<string | number, unknown>;
    } else {
      current = existing as Record<string | number, unknown>;
    }
  }
  current[segments[segments.length - 1]!] = value;
}

export function isSelfOrDescendant(path: string, ancestor: string): boolean {
  return path === ancestor || path.startsWith(ancestor + '.');
}

/** `a` equals `b`, or one is an ancestor of the other. */
export function pathsIntersect(a: string, b: string): boolean {
  if (a === '' || b === '') return true;
  return isSelfOrDescendant(a, b) || isSelfOrDescendant(b, a);
}

/** One name, several names, or none (all): the argument shape of most form APIs. */
export function toPaths(name: string | ReadonlyArray<string> | undefined): string[] | undefined {
  if (name === undefined) return undefined;
  return typeof name === 'string' ? [name] : [...name];
}

/** Copy-on-write `setAtPath`: returns a new tree, sharing every branch it did not write. */
export function setInCopy<T>(obj: T, path: string, value: unknown): T {
  if (path === '') return value as T;
  return writeCopy(obj, parseSegments(path), 0, value) as T;
}

function writeCopy(
  obj: unknown,
  segments: ReadonlyArray<string | number>,
  i: number,
  value: unknown,
): unknown {
  const seg = segments[i]!;
  const base = obj ?? (typeof seg === 'number' ? [] : {});
  const child =
    i === segments.length - 1
      ? value
      : writeCopy((base as Record<string | number, unknown>)[seg], segments, i + 1, value);
  if (Array.isArray(base)) {
    const copy = base.slice();
    copy[seg as number] = child;
    return copy;
  }
  return { ...(base as object), [seg]: child };
}

export function deepEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (a == null || b == null) return false;
  if (typeof a !== 'object' || typeof b !== 'object') return Number.isNaN(a) && Number.isNaN(b);

  const aIsArray = Array.isArray(a);
  if (aIsArray !== Array.isArray(b)) return false;

  if (aIsArray) {
    const arrA = a as unknown[];
    const arrB = b as unknown[];
    if (arrA.length !== arrB.length) return false;
    // An index loop, not every(): every() skips the holes of a sparse array.
    for (let i = 0; i < arrA.length; i++) {
      if (!deepEqual(arrA[i], arrB[i])) return false;
    }
    return true;
  }

  // Date, dayjs, Moment and boxed primitives compare by valueOf(), so two
  // instances of the same instant are equal.
  const aPrim = primitiveOf(a);
  const bPrim = primitiveOf(b);
  if (aPrim !== a || bPrim !== b) return aPrim === bPrim;

  // Map, Set and other class instances have no reliable key walk; treat them as different.
  if (!isPlainObject(a) || !isPlainObject(b)) return false;

  const objA = a as Record<string, unknown>;
  const objB = b as Record<string, unknown>;
  const keysA = Object.keys(objA);
  if (keysA.length !== Object.keys(objB).length) return false;
  return keysA.every((k) => Object.hasOwn(objB, k) && deepEqual(objA[k], objB[k]));
}

function primitiveOf(x: object): unknown {
  const valueOf = (x as { valueOf?: unknown }).valueOf;
  return typeof valueOf === 'function' ? valueOf.call(x) : x;
}

export function isPlainObject(x: unknown): x is Record<string, unknown> {
  if (x === null || typeof x !== 'object') return false;
  const proto = Object.getPrototypeOf(x);
  return proto === null || proto === Object.prototype;
}

/**
 * Copies plain objects and arrays; a Date gets a new instance; any other
 * object (dayjs, File, Map, class instances) is kept by reference, because
 * `structuredClone` would strip its prototype and methods.
 */
export function clonePlain<T>(value: T): T {
  if (Array.isArray(value)) return value.map((item) => clonePlain(item)) as T;
  if (value instanceof Date) return new Date(value.getTime()) as T;
  if (isPlainObject(value)) {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(value)) out[key] = clonePlain(value[key]);
    return out as T;
  }
  return value;
}

/**
 * Paths whose value in `next` differs from `base`, as deep as both sides are
 * plain containers. Unchanged sub-trees that share a reference are skipped.
 */
export function diffPaths(next: unknown, base: unknown, prefix = ''): string[] {
  if (next === base) return [];
  const bothArrays = Array.isArray(next) && Array.isArray(base);
  const bothObjects = isPlainObject(next) && isPlainObject(base);
  if (!bothArrays && !bothObjects) return deepEqual(next, base) ? [] : [prefix];
  const out: string[] = [];
  const keys = new Set([...Object.keys(next as object), ...Object.keys(base as object)]);
  for (const key of keys) {
    const childPath = prefix === '' ? key : `${prefix}.${key}`;
    out.push(
      ...diffPaths(
        (next as Record<string, unknown>)[key],
        (base as Record<string, unknown>)[key],
        childPath,
      ),
    );
  }
  return out;
}
