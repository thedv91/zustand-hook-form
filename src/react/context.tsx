import { createContext, useContext } from 'react';
import type { FormStoreApi } from '../core/store';

// Loosely typed on purpose: one context serves every form shape, so a shared
// <TextField name="…" /> works in any form. Per-form typing comes from
// createTypedFormHooks<T>() or bindFormHooks(store).
export type AnyFormStoreApi = FormStoreApi<any, any>;

export const FormStoreContext = createContext<AnyFormStoreApi | null>(null);

export function useFormStoreApi(hookName = 'useFormStoreApi'): AnyFormStoreApi {
  const store = useContext(FormStoreContext);
  if (!store) {
    throw new Error(
      `[zustand-hook-form] ${hookName} was called outside <FormProvider>. Wrap the tree in <FormProvider>, or use the hooks from bindFormHooks(store).`
    );
  }
  return store;
}
