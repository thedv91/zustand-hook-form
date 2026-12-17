import type { FieldPath, FieldValue } from '../core/paths';
import type { FormStoreApi } from '../core/store';
import type { FieldState, FormStore } from '../core/types';
import { useFormStoreApi } from './context';
import {
  useControllerIn,
  useFieldStateIn,
  useFieldValueIn,
  useFieldValuesIn,
  useFormApiIn,
  useFormMetaIn,
  useFormMetadataIn,
  useFormSelectorIn,
  useFormSubmitIn,
  type ControllerBag,
  type FormApi,
  type FormMetadata,
  type FormSubmitOptions,
  type SubmitCallback,
  type ValuesFor,
} from './hooks';
import {
  useFieldArrayIn,
  type ArrayFieldPath,
  type ArrayItem,
  type UseFieldArrayOptions,
  type UseFieldArrayReturn,
} from './useFieldArray';

export interface TypedFormHooks<T, M = Record<string, unknown>> {
  useFieldValue: <P extends FieldPath<T>>(path: P) => FieldValue<T, P>;
  useFieldValues: <const P extends readonly FieldPath<T>[]>(paths: P) => ValuesFor<T, P>;
  useFieldState: (path: FieldPath<T>) => FieldState;
  useController: <P extends FieldPath<T>>(path: P) => ControllerBag<FieldValue<T, P>>;
  useFormMetadata: <U>(
    selector: (meta: FormMetadata<T>) => U,
    equalityFn?: (a: U, b: U) => boolean,
  ) => U;
  useFormMeta: <U>(selector: (meta: M) => U, equalityFn?: (a: U, b: U) => boolean) => U;
  useFormSelector: <U>(
    selector: (state: FormStore<T, M>) => U,
    equalityFn?: (a: U, b: U) => boolean,
  ) => U;
  useFormApi: () => FormApi<T, M>;
  useFormSubmit: (options: FormSubmitOptions<T>) => SubmitCallback;
  useFieldArray: <P extends ArrayFieldPath<T>, TKeyName extends string = 'id'>(
    path: P,
    options?: UseFieldArrayOptions<TKeyName>,
  ) => UseFieldArrayReturn<ArrayItem<T, P>, TKeyName>;
}

function hooksFor<T, M>(
  resolveStore: (hookName: string) => FormStoreApi<T, M>,
): TypedFormHooks<T, M> {
  return {
    useFieldValue: (path) => useFieldValueIn(resolveStore('useFieldValue'), path),
    useFieldValues: (paths) => useFieldValuesIn(resolveStore('useFieldValues'), paths),
    useFieldState: (path) => useFieldStateIn(resolveStore('useFieldState'), path),
    useController: (path) => useControllerIn(resolveStore('useController'), path),
    useFormMetadata: (selector, eq) =>
      useFormMetadataIn(resolveStore('useFormMetadata'), selector, eq),
    useFormMeta: (selector, eq) => useFormMetaIn(resolveStore('useFormMeta'), selector, eq),
    useFormSelector: (selector, eq) =>
      useFormSelectorIn(resolveStore('useFormSelector'), selector, eq),
    useFormApi: () => useFormApiIn(resolveStore('useFormApi')),
    useFormSubmit: (options) => useFormSubmitIn(resolveStore('useFormSubmit'), options),
    useFieldArray: (path, options) => useFieldArrayIn(resolveStore('useFieldArray'), path, options),
  };
}

/**
 * The context hooks retyped for one form shape. A runtime no-op: the hooks
 * still read the store from the nearest <FormProvider>.
 */
export function createTypedFormHooks<T, M = Record<string, unknown>>(): TypedFormHooks<T, M> {
  return hooksFor<T, M>((hookName) => useFormStoreApi(hookName) as FormStoreApi<T, M>);
}

/**
 * Hooks bound to one store, usable anywhere without <FormProvider>: a panel
 * outside the form, another route, a map layer reading the same draft.
 */
export function bindFormHooks<T, M = Record<string, unknown>>(
  store: FormStoreApi<T, M>,
): TypedFormHooks<T, M> {
  return hooksFor<T, M>(() => store);
}
