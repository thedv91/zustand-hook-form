import { useCallback, useEffect } from 'react';
import { getAtPath, type FieldPath, type FieldValue } from '../core/paths';
import { hasErrorUnder, isFieldDirty } from '../core/selectors';
import { shallowEqual, useStoreSelector } from '../react/useStoreSelector';
import { useControl } from './context';
import { getEventValue } from './dom';
import { useTrackedFormState } from './formState';
import type { Control, FieldError, FieldValues, FormState, RegisterOptions } from './types';

export interface UseControllerProps<
  T extends FieldValues,
  P extends FieldPath<T>,
  M = Record<string, unknown>,
> {
  name: P;
  control?: Control<T, M>;
  rules?: Omit<
    RegisterOptions<T, FieldValue<T, P>>,
    'valueAsNumber' | 'valueAsDate' | 'setValueAs' | 'disabled'
  >;
  defaultValue?: FieldValue<T, P>;
  disabled?: boolean;
}

export interface ControllerRenderProps<TValue, P extends string = string> {
  name: P;
  value: TValue;
  onChange: (eventOrValue: unknown) => void;
  onBlur: () => void;
  ref: (instance: unknown) => void;
  disabled?: boolean;
}

export interface ControllerFieldState {
  invalid: boolean;
  isTouched: boolean;
  isDirty: boolean;
  isValidating: boolean;
  error?: FieldError;
}

export interface UseControllerReturn<T, P extends FieldPath<T>> {
  field: ControllerRenderProps<FieldValue<T, P>, P>;
  fieldState: ControllerFieldState;
  formState: FormState<T>;
}

export function useController<
  T extends FieldValues,
  P extends FieldPath<T>,
  M = Record<string, unknown>,
>(props: UseControllerProps<T, P, M>): UseControllerReturn<T, P> {
  const { name, rules, defaultValue, disabled } = props;
  const control = useControl(props.control, 'useController');
  const { store, _internal: internals } = control;

  const value = useStoreSelector(store, (s) => getAtPath(s.values, name)) as FieldValue<T, P>;
  const fieldState = useStoreSelector(
    store,
    (s): ControllerFieldState => ({
      invalid: hasErrorUnder(s.errors, name),
      isTouched: s.touched[name] === true,
      isDirty: isFieldDirty(s, name),
      isValidating: false,
      error: s.errors[name],
    }),
    shallowEqual
  );
  const formState = useTrackedFormState<T>(store);

  // No dependency list: inline rules are new on every render, and the cleanup
  // must not leave StrictMode's simulated unmount without rules.
  useEffect(() => {
    internals.setRules(name, rules as RegisterOptions<any> | undefined);
    return () => internals.removeRules(name);
  });

  useEffect(() => {
    if (defaultValue !== undefined) store.getState().setFieldDefault(name, defaultValue);
  }, [store, name, defaultValue]);

  const onChange = useCallback(
    (eventOrValue: unknown) => {
      store.getState().setValue(name, getEventValue(eventOrValue) as FieldValue<T, P>);
      internals.onFieldChange(name);
    },
    [store, internals, name]
  );
  const onBlur = useCallback(() => {
    store.getState().handleBlur(name);
    internals.onFieldBlur(name);
  }, [store, internals, name]);
  const ref = useCallback((el: unknown) => internals.setFocusTarget(name, el), [internals, name]);

  return {
    field: {
      name,
      value: (value === undefined ? defaultValue : value) as FieldValue<T, P>,
      onChange,
      onBlur,
      ref,
      ...(disabled !== undefined && { disabled }),
    },
    fieldState,
    formState,
  };
}

export type ControllerProps<
  T extends FieldValues,
  P extends FieldPath<T>,
  M = Record<string, unknown>,
> = UseControllerProps<T, P, M> & {
  render: (props: UseControllerReturn<T, P>) => React.ReactElement | null;
};

export function Controller<
  T extends FieldValues,
  P extends FieldPath<T>,
  M = Record<string, unknown>,
>(props: ControllerProps<T, P, M>) {
  return props.render(useController(props as UseControllerProps<T, P, M>));
}
