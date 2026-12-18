import { useState } from 'react';
import { FormStoreContext } from './context';
import { createFormStore, type FormStoreApi } from '../core/store';
import type { FormStoreOptions } from '../core/types';

export type FormProviderProps<T, M = Record<string, unknown>> = (
  | (FormStoreOptions<T, M> & { store?: never })
  | {
      store: FormStoreApi<T, M>;
      defaultValues?: never;
      defaultMeta?: never;
      deriver?: never;
      dirtyTracking?: never;
    }
) & { children?: React.ReactNode };

/**
 * Publishes a form store to the hooks below it. Given `defaultValues`, it
 * creates the store once on mount; later changes to `defaultValues`,
 * `defaultMeta` or `deriver` are ignored (use `reset` or `replaceValues`).
 * Given `store`, it publishes that store, which may also be read outside
 * the tree.
 */
export function FormProvider<T, M = Record<string, unknown>>(props: FormProviderProps<T, M>) {
  const [ownStore] = useState(() =>
    props.store ? null : createFormStore<T, M>(props as FormStoreOptions<T, M>),
  );
  const store = props.store ?? ownStore!;
  return <FormStoreContext.Provider value={store}>{props.children}</FormStoreContext.Provider>;
}
