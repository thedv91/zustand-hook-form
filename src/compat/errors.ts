import { getAtPath, isPlainObject, setAtPath } from '../core/paths';
import type { FieldError, FieldErrors as FlatErrors, PathSet } from '../core/types';

const ERROR_KEYS = new Set(['type', 'message', 'ref', 'types']);

function isErrorLike(value: Record<string, unknown>): boolean {
  return typeof value.type === 'string' || typeof value.message === 'string';
}

/**
 * Turns a resolver's errors into the store's flat, path-keyed map. Accepts
 * react-hook-form's nested shape (`@hookform/resolvers`) and flat dot-path keys.
 */
export function flattenErrors(errors: unknown, prefix = '', out: Record<string, FieldError> = {}) {
  if (!errors || typeof errors !== 'object') return out;
  for (const [key, value] of Object.entries(errors as Record<string, unknown>)) {
    if (!value || typeof value !== 'object') continue;
    const path = prefix === '' ? key : `${prefix}.${key}`;
    const record = value as Record<string, unknown>;
    if (!Array.isArray(value) && isErrorLike(record)) {
      out[path] = {
        type: String(record.type ?? ''),
        ...(record.message !== undefined && { message: String(record.message) }),
        ...(isPlainObject(record.types) && { types: record.types as FieldError['types'] }),
      };
    }
    const children = Array.isArray(value)
      ? value
      : Object.fromEntries(Object.entries(record).filter(([k]) => !ERROR_KEYS.has(k)));
    flattenErrors(children, path, out);
  }
  return out;
}

/**
 * Moves a resolver error on a field array under `root` (`lines.root`), as `@hookform/resolvers`
 * does: a path is a field array when a field name below it continues with an index
 * (`lines.0.amount`). An array field with no indexed names, such as a multi-select, keeps its path.
 */
export function withFieldArrayRoots(
  errors: Record<string, FieldError>,
  names: ReadonlyArray<string>,
): Record<string, FieldError> {
  const isFieldArray = (path: string) =>
    names.some((name) => name.startsWith(`${path}.`) && /^\d/.test(name.slice(path.length + 1)));
  return Object.fromEntries(
    Object.entries(errors).map(([path, error]) => [
      isFieldArray(path) ? `${path}.root` : path,
      error,
    ]),
  );
}

const nestedCache = new WeakMap<object, unknown>();

/** The flat map as a tree shaped like the values. Cached per map, so the result keeps its identity. */
export function nestErrors<T>(flat: FlatErrors<unknown>): T {
  const cached = nestedCache.get(flat);
  if (cached) return cached as T;
  const out: Record<string, unknown> = {};
  const paths = Object.keys(flat).sort((a, b) => a.length - b.length);
  for (const path of paths) {
    const error = flat[path];
    if (!error) continue;
    const existing = getAtPath(out, path);
    if (existing && typeof existing === 'object') Object.assign(existing, error);
    else setAtPath(out, path, { ...error });
  }
  nestedCache.set(flat, out);
  return out as T;
}

const boolCache = new WeakMap<object, unknown>();

export function nestPathSet<T>(paths: PathSet | ReadonlyArray<string>): T {
  const key = paths as object;
  const cached = boolCache.get(key);
  if (cached) return cached as T;
  const out: Record<string, unknown> = {};
  const list = Array.isArray(paths) ? paths : Object.keys(paths);
  for (const path of [...list].sort((a, b) => b.length - a.length)) {
    if (getAtPath(out, path) === undefined) setAtPath(out, path, true);
  }
  boolCache.set(key, out);
  return out as T;
}
