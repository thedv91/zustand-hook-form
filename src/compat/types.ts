import type { FieldPath, FieldValue } from '../core/paths';
import type { FormStoreApi } from '../core/store';
import type { FieldError, FormDeriver } from '../core/types';
import type { ValuesFor } from '../react/hooks';

export type { FieldError };

export type FieldValues = Record<string, any>;
export type { FieldPath };
export type Path<T> = FieldPath<T>;
export type FieldPathValue<T, P extends FieldPath<T>> = FieldValue<T, P>;
export type PathValue<T, P extends FieldPath<T>> = FieldValue<T, P>;

export type Mode = 'onSubmit' | 'onBlur' | 'onChange' | 'onTouched' | 'all';
export type ReValidateMode = 'onBlur' | 'onChange' | 'onSubmit';
export type CriteriaMode = 'firstError' | 'all';

type Primitive = string | number | boolean | bigint | symbol | null | undefined;
type LeafObject = Date | File | Blob | FileList;

type FieldErrorsImpl<T> = {
  [K in keyof T]?: T[K] extends Primitive | LeafObject
    ? FieldError
    : T[K] extends readonly (infer U)[]
      ? (U extends Primitive | LeafObject
          ? Array<FieldError | undefined>
          : Array<FieldErrorsImpl<U> | undefined>) &
          Partial<FieldError> & { root?: FieldError }
      : FieldErrorsImpl<T[K]> & Partial<FieldError>;
};

/** Nested like the values, as react-hook-form's `formState.errors`. */
export type FieldErrors<T = FieldValues> = FieldErrorsImpl<T> & {
  root?: Record<string, FieldError> & Partial<FieldError>;
};

type BoolTree<T> = {
  [K in keyof T]?: T[K] extends Primitive | LeafObject
    ? boolean
    : T[K] extends readonly (infer U)[]
      ? Array<U extends Primitive | LeafObject ? boolean : BoolTree<U>> | boolean
      : BoolTree<T[K]> | boolean;
};
export type FieldNamesMarkedBoolean<T> = BoolTree<T>;

export interface FormState<T> {
  isDirty: boolean;
  dirtyFields: FieldNamesMarkedBoolean<T>;
  touchedFields: FieldNamesMarkedBoolean<T>;
  errors: FieldErrors<T>;
  isSubmitting: boolean;
  isSubmitted: boolean;
  isSubmitSuccessful: boolean;
  submitCount: number;
  /** True while no error is recorded. Validation runs on submit and per `mode`, not eagerly. */
  isValid: boolean;
  isValidating: boolean;
  isLoading: boolean;
  isReady: boolean;
  disabled: boolean;
  defaultValues: Readonly<T>;
  validatingFields: Record<string, boolean>;
}

export type ValidationRule<V> = V | { value: V; message: string };
export type ValidateResult = string | string[] | boolean | undefined;
export type Validate<V, T> = (value: V, formValues: T) => ValidateResult | Promise<ValidateResult>;

export interface RegisterOptions<T = FieldValues, V = unknown> {
  required?: string | ValidationRule<boolean>;
  min?: ValidationRule<number | string>;
  max?: ValidationRule<number | string>;
  minLength?: ValidationRule<number>;
  maxLength?: ValidationRule<number>;
  pattern?: ValidationRule<RegExp>;
  validate?: Validate<V, T> | Record<string, Validate<V, T>>;
  valueAsNumber?: boolean;
  valueAsDate?: boolean;
  setValueAs?: (value: unknown) => unknown;
  onChange?: (event: { target: unknown; type?: unknown }) => void;
  onBlur?: (event: { target: unknown; type?: unknown }) => void;
  /** Fields to re-validate when this one validates. */
  deps?: FieldPath<T> | FieldPath<T>[];
  disabled?: boolean;
}

export interface ResolverOptions {
  criteriaMode?: CriteriaMode;
  names?: string[];
  shouldUseNativeValidation?: boolean;
  fields: Record<string, unknown>;
}

export interface ResolverResult<T> {
  values: T | Record<string, never>;
  /** Nested like react-hook-form's errors, or flat and keyed by dot path; both are read. */
  errors: Record<string, unknown>;
}

// Method syntax makes the parameters bivariant, so resolvers typed against
// react-hook-form's narrower ResolverOptions (@hookform/resolvers) are accepted.
export type Resolver<T = FieldValues, TContext = unknown> = {
  resolve(
    values: T,
    context: TContext | undefined,
    options: ResolverOptions
  ): Promise<ResolverResult<T>> | ResolverResult<T>;
}['resolve'];

export interface KeepStateOptions {
  keepDefaultValues?: boolean;
  keepDirtyValues?: boolean;
  keepErrors?: boolean;
  keepTouched?: boolean;
  keepSubmitCount?: boolean;
  keepIsSubmitted?: boolean;
}

export interface UseFormProps<
  T extends FieldValues = FieldValues,
  M = Record<string, unknown>,
  TContext = unknown,
> {
  defaultValues?: T | (() => Promise<T>);
  /** Reloads the form (`reset`) whenever this reference changes. */
  values?: T;
  resetOptions?: KeepStateOptions;
  mode?: Mode;
  reValidateMode?: ReValidateMode;
  resolver?: Resolver<T, TContext>;
  context?: TContext;
  criteriaMode?: CriteriaMode;
  shouldFocusError?: boolean;
  /** Not in react-hook-form: computes derived fields, e.g. `cascade(rules)` from zustand-hook-form/cascade. */
  deriver?: FormDeriver<T>;
  /** Not in react-hook-form: bind to an existing store (shared draft, form slice) instead of creating one. */
  store?: FormStoreApi<T, M>;
  defaultMeta?: M;
}

export interface SetValueConfig {
  shouldValidate?: boolean;
  shouldDirty?: boolean;
  shouldTouch?: boolean;
}

export type SubmitHandler<T> = (data: T, event?: unknown) => unknown | Promise<unknown>;
export type SubmitErrorHandler<T> = (
  errors: FieldErrors<T>,
  event?: unknown
) => unknown | Promise<unknown>;

export interface UseFormRegisterReturn<N extends string = string> {
  name: N;
  onChange: (event: { target: unknown; type?: unknown }) => Promise<void>;
  onBlur: (event: { target: unknown; type?: unknown }) => Promise<void>;
  ref: (instance: unknown) => void | (() => void);
  disabled?: boolean;
}

export interface UseFormGetValues<T> {
  (): T;
  <P extends FieldPath<T>>(name: P): FieldValue<T, P>;
  <const P extends readonly FieldPath<T>[]>(names: P): ValuesFor<T, P>;
}

export interface WatchSubscription {
  unsubscribe: () => void;
}

export interface UseFormWatch<T> {
  (): T;
  <P extends FieldPath<T>>(name: P, defaultValue?: FieldValue<T, P>): FieldValue<T, P>;
  <const P extends readonly FieldPath<T>[]>(names: P): ValuesFor<T, P>;
  (callback: (values: T, info: { name?: string; type?: string }) => void): WatchSubscription;
}

export interface FieldStateSnapshot {
  invalid: boolean;
  isDirty: boolean;
  isTouched: boolean;
  isValidating: boolean;
  error?: FieldError;
}

export interface SubscribeOptions<T> {
  name?: FieldPath<T> | readonly FieldPath<T>[];
  exact?: boolean;
  formState?: Partial<Record<keyof FormState<T>, boolean>>;
  callback: (data: Partial<FormState<T>> & { values: T; name?: string }) => void;
}

export interface UseFormMethods<T, M = Record<string, unknown>> {
  register: <P extends FieldPath<T>>(
    name: P,
    options?: RegisterOptions<T, FieldValue<T, P>>
  ) => UseFormRegisterReturn<P>;
  unregister: (name?: FieldPath<T> | readonly FieldPath<T>[]) => void;
  handleSubmit: (
    onValid: SubmitHandler<T>,
    onInvalid?: SubmitErrorHandler<T>
  ) => (event?: { preventDefault?: () => void; persist?: () => void }) => Promise<void>;
  getValues: UseFormGetValues<T>;
  setValue: <P extends FieldPath<T>>(
    name: P,
    value: FieldValue<T, P>,
    options?: SetValueConfig
  ) => void;
  reset: (values?: T, keepStateOptions?: KeepStateOptions) => void;
  resetField: (
    name: FieldPath<T>,
    options?: { defaultValue?: unknown; keepError?: boolean; keepTouched?: boolean }
  ) => void;
  setError: (
    name: FieldPath<T> | `root.${string}` | 'root',
    error: FieldError,
    options?: { shouldFocus?: boolean }
  ) => void;
  clearErrors: (name?: FieldPath<T> | `root.${string}` | 'root' | readonly string[]) => void;
  trigger: (
    name?: FieldPath<T> | readonly FieldPath<T>[],
    options?: { shouldFocus?: boolean }
  ) => Promise<boolean>;
  setFocus: (name: FieldPath<T>, options?: { shouldSelect?: boolean }) => void;
  getFieldState: (name: FieldPath<T>) => FieldStateSnapshot;
  subscribe: (options: SubscribeOptions<T>) => () => void;
  /** Not in react-hook-form: the Zustand store behind the form. */
  store: FormStoreApi<T, M>;
}

export interface Control<T = FieldValues, M = Record<string, unknown>> {
  store: FormStoreApi<T, M>;
  methods: UseFormMethods<T, M>;
  /** @internal */
  _internal: import('./control').ControlInternals<T>;
}

export interface UseFormReturn<T = FieldValues, M = Record<string, unknown>> extends UseFormMethods<
  T,
  M
> {
  control: Control<T, M>;
  formState: FormState<T>;
  /**
   * Re-renders the component that called useForm when a watched value changes.
   * Prefer useWatch in the component that shows the value.
   */
  watch: UseFormWatch<T>;
}
