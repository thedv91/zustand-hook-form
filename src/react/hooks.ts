import { useCallback, useMemo } from 'react';
import { getAtPath, type FieldPath, type FieldValue } from '../core/paths';
import { isFormDirty, selectFieldState } from '../core/selectors';
import { subscribePath, type FormStoreApi } from '../core/store';
import type {
  FieldError,
  FieldErrors,
  FieldState,
  FormActions,
  FormStore,
  FormStoreState,
  PathSet,
} from '../core/types';
import { useFormStoreApi } from './context';
import { shallowEqual, useStoreSelector } from './useStoreSelector';

type Store<T, M = Record<string, unknown>> = FormStoreApi<T, M>;

export type ValuesFor<T, P extends readonly FieldPath<T>[]> = {
  readonly [K in keyof P]: P[K] extends FieldPath<T> ? FieldValue<T, P[K]> : never;
};

export interface ControllerBag<TValue> {
  value: TValue;
  onChange: (value: TValue) => void;
  onBlur: () => void;
  error: FieldError | undefined;
  invalid: boolean;
  touched: boolean;
  dirty: boolean;
}

export interface FormMetadata<T> {
  errors: FieldErrors<T>;
  touched: PathSet;
  dirty: PathSet;
  isDirty: boolean;
  isSubmitting: boolean;
  isSubmitted: boolean;
  isSubmitSuccessful: boolean;
  submitCount: number;
}

export interface FormApi<T, M = Record<string, unknown>> extends FormActions<T, M> {
  store: Store<T, M>;
  getState: () => FormStoreState<T, M>;
  subscribe: (listener: () => void) => () => void;
  /** Calls `listener` when the value at `path` changes, outside React's render cycle. */
  subscribeField: <P extends FieldPath<T>>(
    path: P,
    listener: (value: FieldValue<T, P>, prev: FieldValue<T, P>) => void,
  ) => () => void;
}

// --- Store-bound implementations: used by the context hooks, bindFormHooks and /compat.

export function useFieldValueIn<T, P extends FieldPath<T>>(
  store: Store<T, any>,
  path: P,
): FieldValue<T, P> {
  return useStoreSelector(store, (s) => getAtPath(s.values, path) as FieldValue<T, P>);
}

export function useFieldValuesIn<T, const P extends readonly FieldPath<T>[]>(
  store: Store<T, any>,
  paths: P,
): ValuesFor<T, P> {
  return useStoreSelector(
    store,
    (s) => paths.map((p) => getAtPath(s.values, p)) as unknown as ValuesFor<T, P>,
    shallowEqual,
  );
}

export function useFieldStateIn<T>(store: Store<T, any>, path: FieldPath<T>): FieldState {
  return useStoreSelector(store, (s) => selectFieldState(s, path), shallowEqual);
}

export function useControllerIn<T, P extends FieldPath<T>>(
  store: Store<T, any>,
  path: P,
): ControllerBag<FieldValue<T, P>> {
  const value = useFieldValueIn<T, P>(store, path);
  const state = useFieldStateIn<T>(store, path);
  const onChange = useCallback(
    (next: FieldValue<T, P>) => store.getState().setValue(path, next),
    [store, path],
  );
  const onBlur = useCallback(() => store.getState().handleBlur(path), [store, path]);
  return { value, onChange, onBlur, ...state };
}

export function useFormMetadataIn<T, U>(
  store: Store<T, any>,
  selector: (meta: FormMetadata<T>) => U,
  equalityFn: (a: U, b: U) => boolean = shallowEqual,
): U {
  return useStoreSelector(
    store,
    (s) =>
      selector({
        errors: s.errors,
        touched: s.touched,
        dirty: s.dirty,
        isDirty: isFormDirty(s),
        isSubmitting: s.isSubmitting,
        isSubmitted: s.isSubmitted,
        isSubmitSuccessful: s.isSubmitSuccessful,
        submitCount: s.submitCount,
      }),
    equalityFn,
  );
}

export function useFormMetaIn<M, U>(
  store: Store<any, M>,
  selector: (meta: M) => U,
  equalityFn: (a: U, b: U) => boolean = shallowEqual,
): U {
  return useStoreSelector(store, (s) => selector(s.meta), equalityFn);
}

export function useFormSelectorIn<T, M, U>(
  store: Store<T, M>,
  selector: (state: FormStore<T, M>) => U,
  equalityFn: (a: U, b: U) => boolean = shallowEqual,
): U {
  return useStoreSelector(store, selector, equalityFn);
}

export function createFormApi<T, M>(store: Store<T, M>): FormApi<T, M> {
  // Zustand keeps action identities for the store's lifetime, so copying them once is safe.
  const actions = Object.fromEntries(
    Object.entries(store.getState()).filter(([, value]) => typeof value === 'function'),
  ) as FormActions<T, M>;
  return {
    ...actions,
    store,
    getState: store.getState,
    subscribe: store.subscribe,
    subscribeField: (path, listener) =>
      subscribePath(store, path, (value, prev) => listener(value as never, prev as never)),
  };
}

export function useFormApiIn<T, M>(store: Store<T, M>): FormApi<T, M> {
  return useMemo(() => createFormApi(store), [store]);
}

/** The submit callback; pass it straight to `<form onSubmit>`, which stops the native submit. */
export type SubmitCallback = (event?: { preventDefault?: () => void }) => Promise<void>;

export interface SubmitResolution<T> {
  errors: FieldErrors<T>;
  values?: T;
}

export interface FormSubmitOptions<T> {
  /** `values` replaces the form's values for `onValid`, e.g. a schema's parsed output. */
  resolver?: (values: T) => Promise<SubmitResolution<T>> | SubmitResolution<T>;
  onValid?: (values: T) => void | Promise<void>;
  onInvalid?: (errors: FieldErrors<T>) => void;
}

/**
 * Race-safe submit: a newer submit, `reset` or `replaceValues` that starts
 * while the resolver runs makes this run stop without touching errors.
 */
export function useFormSubmitIn<T>(
  store: Store<T, any>,
  options: FormSubmitOptions<T>,
): SubmitCallback {
  const { resolver, onValid, onInvalid } = options;
  return useCallback(
    async (event?: { preventDefault?: () => void }) => {
      event?.preventDefault?.();
      const api = store.getState();
      const token = api.beginSubmit();
      let successful = false;
      try {
        const resolution = resolver ? await resolver(api.getValues()) : undefined;
        if (!api.isCurrentSubmitToken(token)) return;
        const errors = resolution?.errors ?? ({} as FieldErrors<T>);
        api.setErrors(errors);
        if (Object.keys(errors).length > 0) {
          onInvalid?.(errors);
          return;
        }
        await onValid?.(
          resolution && 'values' in resolution ? (resolution.values as T) : api.getValues(),
        );
        successful = true;
      } finally {
        api.endSubmit(token, { successful });
      }
    },
    [store, resolver, onValid, onInvalid],
  );
}

// --- Context hooks: read the store from <FormProvider>.

export function useFieldValue<T, P extends FieldPath<T>>(path: P): FieldValue<T, P> {
  return useFieldValueIn<T, P>(useFormStoreApi('useFieldValue'), path);
}

/** Values at several paths; re-renders when one of them changes. */
export function useFieldValues<T, const P extends readonly FieldPath<T>[]>(
  paths: P,
): ValuesFor<T, P> {
  return useFieldValuesIn<T, P>(useFormStoreApi('useFieldValues'), paths);
}

export function useFieldState<T>(path: FieldPath<T>): FieldState {
  return useFieldStateIn<T>(useFormStoreApi('useFieldState'), path);
}

export function useController<T, P extends FieldPath<T>>(path: P): ControllerBag<FieldValue<T, P>> {
  return useControllerIn<T, P>(useFormStoreApi('useController'), path);
}

export function useFormMetadata<T, U>(
  selector: (meta: FormMetadata<T>) => U,
  equalityFn?: (a: U, b: U) => boolean,
): U {
  return useFormMetadataIn<T, U>(useFormStoreApi('useFormMetadata'), selector, equalityFn);
}

export function useFormMeta<M, U>(
  selector: (meta: M) => U,
  equalityFn?: (a: U, b: U) => boolean,
): U {
  return useFormMetaIn<M, U>(useFormStoreApi('useFormMeta'), selector, equalityFn);
}

/**
 * Any selector over the whole store state, as with Zustand's `useStore`, except that an array or
 * plain object selection is compared field by field unless `equalityFn` is given.
 */
export function useFormSelector<T, U, M = Record<string, unknown>>(
  selector: (state: FormStore<T, M>) => U,
  equalityFn?: (a: U, b: U) => boolean,
): U {
  return useFormSelectorIn(useFormStoreApi('useFormSelector') as Store<T, M>, selector, equalityFn);
}

/** Imperative API. Stable for the store's lifetime and never subscribes. */
export function useFormApi<T, M = Record<string, unknown>>(): FormApi<T, M> {
  return useFormApiIn(useFormStoreApi('useFormApi') as Store<T, M>);
}

export function useFormSubmit<T>(options: FormSubmitOptions<T>): SubmitCallback {
  return useFormSubmitIn<T>(useFormStoreApi('useFormSubmit'), options);
}
