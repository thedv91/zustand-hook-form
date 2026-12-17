import { useRef, useSyncExternalStore } from 'react';
import type { StoreApi } from 'zustand/vanilla';

/**
 * `useStore` with an equality function, without zustand/traditional's
 * `use-sync-external-store` dependency. The last selected value is returned
 * again while `equalityFn` says nothing changed, so a selector that builds a
 * new object or array does not re-render the component on every notify.
 */
export function useStoreSelector<S, U>(
  store: StoreApi<S>,
  selector: (state: S) => U,
  equalityFn: (a: U, b: U) => boolean = Object.is
): U {
  const cache = useRef<{ value: U } | null>(null);
  const getSnapshot = (): U => {
    const next = selector(store.getState());
    const cached = cache.current;
    if (cached && equalityFn(cached.value, next)) return cached.value;
    cache.current = { value: next };
    return next;
  };
  return useSyncExternalStore(store.subscribe, getSnapshot, getSnapshot);
}

export function shallowEqual<U>(a: U, b: U): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== 'object' || a === null || typeof b !== 'object' || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const keysA = Object.keys(a);
  if (keysA.length !== Object.keys(b).length) return false;
  return keysA.every(
    (k) =>
      Object.hasOwn(b, k) &&
      Object.is((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k])
  );
}
