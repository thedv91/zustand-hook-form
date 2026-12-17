import type { StoreApi } from 'zustand/vanilla';
import { createFormState, type FormStoreApi } from './store';
import type { FormStore, FormStoreOptions } from './types';

type SlicePartial<T, M> =
  Partial<FormStore<T, M>> | ((slice: FormStore<T, M>) => Partial<FormStore<T, M>>);

function mergeSlice<T, M, K extends string>(
  state: Record<K, FormStore<T, M>>,
  key: K,
  partial: SlicePartial<T, M>,
): Record<K, FormStore<T, M>> {
  const slice = state[key];
  return {
    [key]: { ...slice, ...(typeof partial === 'function' ? partial(slice) : partial) },
  } as Record<K, FormStore<T, M>>;
}

/**
 * A form as one slice of an existing feature store:
 *
 *   create<CheckoutState>()((set, get) => ({
 *     ...createCartSlice(set, get),
 *     ...createFormSlice<CheckoutDraft>('draft', { defaultValues })(set, get),
 *   }));
 *
 * Write the slice only through its own actions (`get().draft.setValue(…)`).
 * A direct `set({ draft: { …, values } })` skips dirty tracking, the deriver
 * and the submit token, and the form's flags stop matching its values.
 */
export function createFormSlice<T, M = Record<string, unknown>, K extends string = string>(
  key: K,
  options: FormStoreOptions<T, M>,
) {
  const creator = createFormState<T, M>(options);
  return <S extends Record<K, FormStore<T, M>>>(
    set: StoreApi<S>['setState'],
    get: StoreApi<S>['getState'],
  ): Record<K, FormStore<T, M>> =>
    ({
      [key]: creator(
        (partial) => set((state) => mergeSlice(state, key, partial) as unknown as Partial<S>),
        () => get()[key],
      ),
    }) as Record<K, FormStore<T, M>>;
}

/**
 * A form-store view of the slice at `key`, for `<FormProvider store>`,
 * `bindFormHooks` and `useForm({ store })`. Its listeners fire only when the
 * slice changes, not on writes to the rest of the feature store.
 */
export function formSliceApi<T, M = Record<string, unknown>, K extends string = string>(
  store: StoreApi<Record<K, FormStore<T, M>>>,
  key: K,
): FormStoreApi<T, M> {
  return {
    getState: () => store.getState()[key],
    getInitialState: () => store.getInitialState()[key],
    setState: (partial) => store.setState((state) => mergeSlice(state, key, partial)),
    subscribe: (listener) =>
      store.subscribe((state, prev) => {
        if (state[key] !== prev[key]) listener(state[key], prev[key]);
      }),
  } as FormStoreApi<T, M>;
}
