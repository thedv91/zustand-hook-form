import { deepEqual, diffPaths, getAtPath, isSelfOrDescendant } from './paths';
import type { FieldError, FieldErrors, FieldState, FormStoreState } from './types';

type AnyState = Pick<
  FormStoreState<unknown, unknown>,
  'values' | 'defaultValues' | 'dirty' | 'errors' | 'touched'
>;

/** The value at `path` differs from its default, compared deeply. */
export function isFieldDirty(
  state: Pick<AnyState, 'values' | 'defaultValues'>,
  path: string
): boolean {
  return !deepEqual(getAtPath(state.values, path), getAtPath(state.defaultValues, path));
}

export function isFormDirty(state: Pick<AnyState, 'dirty'>): boolean {
  return hasAnyKey(state.dirty);
}

export function hasAnyKey(map: object): boolean {
  for (const key in map) if (Object.hasOwn(map, key)) return true;
  return false;
}

/** `path` is one of `paths` or below one of them; no `paths` means everything. */
export function isUnderAny(path: string, paths: ReadonlyArray<string> | undefined): boolean {
  return !paths || paths.some((p) => isSelfOrDescendant(path, p));
}

/** The entries of a path-keyed map at or below `paths`. */
export function entriesUnder<V>(
  map: Partial<Record<string, V>>,
  paths: ReadonlyArray<string>
): Partial<Record<string, V>> {
  const out: Partial<Record<string, V>> = {};
  for (const key of Object.keys(map)) {
    if (map[key] !== undefined && isUnderAny(key, paths)) out[key] = map[key];
  }
  return out;
}

/** The map without the entries at or below `paths`; the same map when nothing matches. */
export function withoutEntriesUnder<V>(
  map: Partial<Record<string, V>>,
  paths: ReadonlyArray<string>
): Partial<Record<string, V>> {
  let next: Partial<Record<string, V>> | null = null;
  for (const key of Object.keys(map)) {
    if (isUnderAny(key, paths)) {
      next ??= { ...map };
      delete next[key];
    }
  }
  return next ?? map;
}

export function hasErrorUnder(errors: FieldErrors<unknown>, path: string): boolean {
  for (const key of Object.keys(errors)) {
    if (errors[key] !== undefined && isSelfOrDescendant(key, path)) return true;
  }
  return false;
}

export function selectFieldState(state: AnyState, path: string): FieldState {
  return {
    error: state.errors[path],
    invalid: hasErrorUnder(state.errors, path),
    touched: state.touched[path] === true,
    dirty: isFieldDirty(state, path),
  };
}

/** The deepest paths whose value differs from the default. */
export function dirtyLeafPaths(values: unknown, defaults: unknown): string[] {
  return diffPaths(values, defaults).filter((p) => p !== '');
}

const sameError = (a: FieldError | undefined, b: FieldError | undefined): boolean =>
  a === b ||
  (a !== undefined &&
    b !== undefined &&
    a.type === b.type &&
    a.message === b.message &&
    deepEqual(a.types, b.types));

export function errorsEqual(a: FieldErrors<unknown>, b: FieldErrors<unknown>): boolean {
  if (a === b) return true;
  const keysA = Object.keys(a).filter((k) => a[k] !== undefined);
  const keysB = Object.keys(b).filter((k) => b[k] !== undefined);
  return keysA.length === keysB.length && keysA.every((k) => sameError(a[k], b[k]));
}
