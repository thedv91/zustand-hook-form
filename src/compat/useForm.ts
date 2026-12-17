import { useEffect, useLayoutEffect, useState } from 'react';
import { getAtPath } from '../core/paths';
import type { FormStoreApi } from '../core/store';
import { shallowEqual, useStoreSelector } from '../react/useStoreSelector';
import { createControl, resolveOptions } from './control';
import { useTrackedFormState } from './formState';
import type { FieldValues, UseFormProps, UseFormReturn, UseFormWatch } from './types';

const useIsomorphicLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

/**
 * react-hook-form's `useForm` over a Zustand form store. Fields subscribe to
 * their own path, so typing re-renders only the field and its readers; the
 * component that calls useForm re-renders only for what it reads from
 * `formState` and `watch`.
 */
export function useForm<
  T extends FieldValues = FieldValues,
  M = Record<string, unknown>,
  TContext = unknown,
>(props: UseFormProps<T, M, TContext> = {}): UseFormReturn<T, M> {
  const [control] = useState(() => createControl<T, M>(props));
  const { store } = control;

  // Inline resolvers and options are new objects on every render; read the latest at call time.
  useIsomorphicLayoutEffect(() => {
    control._internal.options = resolveOptions<T>(props);
  });

  const loadDefaults = typeof props.defaultValues === 'function' ? props.defaultValues : undefined;
  const [isLoading, setIsLoading] = useState(Boolean(loadDefaults));
  useEffect(() => {
    if (!loadDefaults) return;
    let cancelled = false;
    void Promise.resolve(loadDefaults()).then((values) => {
      if (cancelled) return;
      store.getState().reset(values);
      setIsLoading(false);
    });
    return () => {
      cancelled = true;
    };
    // The loader runs once per mount, as in react-hook-form.
  }, [store]);

  const { values, resetOptions } = props;
  useEffect(() => {
    if (values !== undefined) store.getState().reset(values, resetOptions);
    // Reload only when the values reference changes.
  }, [store, values]);

  const formState = useTrackedFormState<T>(store, { isLoading });
  const watch = useWatchTracker<T>(control.store);

  return { ...control.methods, control, formState, watch };
}

/**
 * `watch` re-renders the useForm host when a watched value changes. The
 * paths it was called with during render are recorded and read by the
 * subscription on the next store change, as react-hook-form does.
 */
function useWatchTracker<T>(store: FormStoreApi<T, any>): UseFormWatch<T> {
  const [tracker] = useState(() => ({ all: false, paths: new Set<string>() }));
  useStoreSelector(
    store,
    (s) => (tracker.all ? [s.values] : [...tracker.paths].map((p) => getAtPath(s.values, p))),
    shallowEqual,
  );

  return ((nameOrCallback?: unknown, defaultValue?: unknown) => {
    const values = store.getState().values;
    if (typeof nameOrCallback === 'function') {
      const callback = nameOrCallback as (
        values: T,
        info: { name?: string; type?: string },
      ) => void;
      // Fires on value changes only, as react-hook-form's watch callback; blur and errors do not count.
      const unsubscribe = store.subscribe((s, prev) => {
        if (s.values !== prev.values) callback(s.values, {});
      });
      return { unsubscribe };
    }
    if (nameOrCallback === undefined) {
      tracker.all = true;
      return values;
    }
    if (typeof nameOrCallback === 'string') {
      tracker.paths.add(nameOrCallback);
      const value = getAtPath(values, nameOrCallback);
      return value === undefined ? defaultValue : value;
    }
    const names = nameOrCallback as string[];
    for (const n of names) tracker.paths.add(n);
    return names.map((n) => getAtPath(values, n));
  }) as UseFormWatch<T>;
}
