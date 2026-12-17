import { deepEqual, getAtPath, type FieldPath, type FieldValue } from '../core/paths';
import type { ValuesFor } from '../react/hooks';
import { shallowEqual, useStoreSelector } from '../react/useStoreSelector';
import { useControl } from './context';
import type { Control, FieldValues } from './types';

interface UseWatchBase<T, M> {
  control?: Control<T, M>;
  disabled?: boolean;
  exact?: boolean;
}

// Overloads with `compute` come first: with explicit type arguments, an earlier
// overload whose type parameters also fit would win and leave `compute` untyped.
export function useWatch<
  T extends FieldValues,
  P extends FieldPath<T>,
  R,
  M = Record<string, unknown>,
>(
  props: UseWatchBase<T, M> & {
    name: P;
    defaultValue?: FieldValue<T, P>;
    compute: (value: FieldValue<T, P>) => R;
  }
): R;
export function useWatch<T extends FieldValues, R, M = Record<string, unknown>>(
  props: UseWatchBase<T, M> & { name?: undefined; compute: (values: T) => R }
): R;
export function useWatch<T extends FieldValues, M = Record<string, unknown>>(
  props?: UseWatchBase<T, M> & { name?: undefined; defaultValue?: T }
): T;
export function useWatch<
  T extends FieldValues,
  P extends FieldPath<T>,
  M = Record<string, unknown>,
>(props: UseWatchBase<T, M> & { name: P; defaultValue?: FieldValue<T, P> }): FieldValue<T, P>;
export function useWatch<
  T extends FieldValues,
  const P extends readonly FieldPath<T>[],
  M = Record<string, unknown>,
>(props: UseWatchBase<T, M> & { name: P }): ValuesFor<T, P>;
/**
 * Subscribes to the value at `name` (several names, or the whole form).
 * With `compute`, re-renders only when the computed result changes.
 */
export function useWatch(
  props: UseWatchBase<any, any> & {
    name?: string | readonly string[];
    defaultValue?: unknown;
    compute?: (value: any) => unknown;
  } = {}
): unknown {
  const { store } = useControl(props.control, 'useWatch');
  const { name, defaultValue, compute } = props;

  const select = (values: unknown): unknown => {
    if (name === undefined) return values;
    if (typeof name === 'string') {
      const value = getAtPath(values, name);
      return value === undefined ? defaultValue : value;
    }
    return name.map((n) => getAtPath(values, n));
  };

  return useStoreSelector(
    store,
    (s) => (compute ? compute(select(s.values)) : select(s.values)),
    compute ? deepEqual : Array.isArray(name) ? shallowEqual : Object.is
  );
}
