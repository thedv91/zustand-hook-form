import { createContext, useContext } from 'react';
import { FormStoreContext } from '../react/context';
import type { Control, FieldValues, UseFormReturn } from './types';

const FormMethodsContext = createContext<UseFormReturn<any, any> | null>(null);

export type FormProviderProps<
  T extends FieldValues = FieldValues,
  M = Record<string, unknown>,
> = UseFormReturn<T, M> & { children?: React.ReactNode };

/**
 * `<FormProvider {...methods}>` as in react-hook-form. It also publishes the
 * store to the core hooks (useFieldValue, useFormApi …), so a migrated form
 * can switch component by component.
 */
export function FormProvider<T extends FieldValues, M = Record<string, unknown>>({
  children,
  ...methods
}: FormProviderProps<T, M>) {
  return (
    <FormMethodsContext.Provider value={methods as UseFormReturn<any, any>}>
      <FormStoreContext.Provider value={methods.control.store}>
        {children}
      </FormStoreContext.Provider>
    </FormMethodsContext.Provider>
  );
}

/** The methods passed to the nearest <FormProvider>; `null` outside one, as in react-hook-form. */
export function useFormContext<
  T extends FieldValues = FieldValues,
  M = Record<string, unknown>,
>(): UseFormReturn<T, M> {
  return useContext(FormMethodsContext) as UseFormReturn<T, M>;
}

export function useControl<T, M>(
  control: Control<T, M> | undefined,
  hookName: string
): Control<T, M> {
  const methods = useContext(FormMethodsContext);
  const resolved = control ?? (methods?.control as Control<T, M> | undefined);
  if (!resolved) {
    throw new Error(
      `[zustand-hook-form] ${hookName} needs \`control\` or a <FormProvider {...methods}> above it.`
    );
  }
  return resolved;
}
