import type { FieldPath, FieldValue } from './paths';

export interface FieldError {
  type: string;
  message?: string;
  /** Every failed rule of the field, when the validator reports more than one. */
  types?: Record<string, string | boolean>;
}

// Keyed by dot path. The key is FieldPath<T> in spirit but typed as string: a
// mapped type over FieldPath<T> trips TS2589 on large forms. The conditional
// keeps T as a phantom parameter without leaking it into index access.
export type FieldErrors<T> = T extends unknown ? Record<string, FieldError | undefined> : never;

export type PathSet = Partial<Record<string, true>>;

export type MetaUpdater<M> = (current: M) => M;

export type SetValuesPartial<T> = {
  [P in FieldPath<T>]?: FieldValue<T, P>;
};

export interface FieldWrite {
  path: string;
  value: unknown;
}

/**
 * Computes the fields that follow other fields. The store asks it for derived
 * writes on every value write and commits them with the edit in one update.
 * `zustand-hook-form/cascade` builds one from declarative rules.
 */
export interface FormDeriver<T> {
  /** Derived writes for user edits. `current` holds the values before the edits. */
  onEdit(edits: ReadonlyArray<FieldWrite>, current: T): ReadonlyArray<FieldWrite>;
  /** Derived writes for paths that changed structurally (a field-array append) and are already applied. */
  onNotify(paths: ReadonlyArray<string>, current: T): ReadonlyArray<FieldWrite>;
  /** Derived writes for freshly loaded values (`defaultValues`, `reset`, `replaceValues`). */
  onLoad(values: T): ReadonlyArray<FieldWrite>;
}

/**
 * How a write reaches the deriver: `edit` protects the written paths from
 * derived overwrites, `notify` only re-runs what reads them, `none` skips it.
 */
export type DeriveMode = 'edit' | 'notify' | 'none';

export interface FormStoreState<T, M = Record<string, unknown>> {
  values: T;
  defaultValues: T;
  errors: FieldErrors<T>;
  touched: PathSet;
  /**
   * Written paths whose value differs from `defaultValues`; empty means the form is clean. With
   * `dirtyTracking: 'edits'`, only paths written as edits are marked.
   */
  dirty: PathSet;
  meta: M;
  defaultMeta: M;
  isSubmitting: boolean;
  isSubmitted: boolean;
  isSubmitSuccessful: boolean;
  submitCount: number;
}

export interface SetValueOptions<M = Record<string, unknown>> {
  shouldTouch?: boolean;
  /**
   * With `dirtyTracking: 'edits'`, `false` keeps the write out of the dirty set: a value fetched
   * for the user's pick, a refresh from the server. It can still clear a mark it writes back to
   * the default. Ignored when the store tracks values.
   */
  shouldDirty?: boolean;
  meta?: MetaUpdater<M>;
  derive?: DeriveMode;
}

export interface UpdateValueOptions<M = Record<string, unknown>> extends SetValueOptions<M> {
  /**
   * For a write that reorders an array: the old index of each new row, `null` for a new
   * row. Errors and touched flags under the array move with their rows; a dropped row's go.
   */
  rows?: ReadonlyArray<number | null>;
}

export interface SetValuesOptions<M = Record<string, unknown>> {
  meta?: MetaUpdater<M>;
  derive?: DeriveMode;
  /** See `SetValueOptions.shouldDirty`. */
  shouldDirty?: boolean;
}

export interface ReplaceValuesOptions<M = Record<string, unknown>> {
  meta?: MetaUpdater<M>;
  /** Run the deriver's load rules over the new values. Default true. */
  derive?: boolean;
}

export interface ResetOptions<M = Record<string, unknown>> {
  defaultMeta?: M;
  /** Load the values but keep the current baseline, so differences count as dirty. */
  keepDefaultValues?: boolean;
  /**
   * Take the new baseline but keep the value of every dirty path, so a refetch does not wipe
   * edits in progress. Paths are kept by name: an array the server reordered keeps an edit at
   * the same index, and an array the user added or removed rows in is kept whole. With
   * `dirtyTracking: 'edits'` the deriver's edit rules run again over the kept edits, so the
   * fields derived from them follow the edits, not the new baseline; a value written with
   * `shouldDirty: false` is not dirty, so it takes the value in the new baseline.
   */
  keepDirtyValues?: boolean;
  keepErrors?: boolean;
  keepTouched?: boolean;
  keepSubmitCount?: boolean;
  keepIsSubmitted?: boolean;
}

export interface ResetFieldOptions {
  /** Also becomes the field's new default. */
  defaultValue?: unknown;
  keepError?: boolean;
  keepTouched?: boolean;
}

export interface SubmitOutcome {
  successful: boolean;
}

export interface FieldState {
  error: FieldError | undefined;
  /** The field or any path below it has an error. */
  invalid: boolean;
  touched: boolean;
  dirty: boolean;
}

export interface FormActions<T, M = Record<string, unknown>> {
  getValues(): T;
  getFieldValue<P extends FieldPath<T>>(path: P): FieldValue<T, P>;
  getFieldState(path: FieldPath<T>): FieldState;
  getMeta(): M;

  setValue<P extends FieldPath<T>>(
    path: P,
    value: FieldValue<T, P>,
    options?: SetValueOptions<M>,
  ): void;
  /** Several writes in one commit: one notify, one render per subscriber. */
  setValues(partial: SetValuesPartial<T>, options?: SetValuesOptions<M>): void;
  /**
   * Mutates the value at `path` through an Immer recipe. Descendants the recipe
   * does not touch keep their reference, so their subscribers do not re-render.
   */
  updateValue<P extends FieldPath<T>>(
    path: P,
    recipe: (draft: FieldValue<T, P>) => void | FieldValue<T, P>,
    options?: UpdateValueOptions<M>,
  ): void;
  /** Swaps the values (a server round trip) and keeps `defaultValues` as the baseline. */
  replaceValues(newValues: T, options?: ReplaceValuesOptions<M>): void;
  /** Loads `nextDefaults` (or the current defaults) as both values and baseline. */
  reset(nextDefaults?: T, options?: ResetOptions<M>): void;
  resetField(path: FieldPath<T>, options?: ResetFieldOptions): void;
  /** Fills a field that is still `undefined` as if `defaultValues` had held it. */
  setFieldDefault(path: FieldPath<T>, value: unknown): void;

  setError(path: FieldPath<T>, error: FieldError): void;
  setErrors(errors: FieldErrors<T>): void;
  /** Clears the errors at and below each path, or every error. */
  clearErrors(path?: FieldPath<T> | ReadonlyArray<FieldPath<T>>): void;
  setTouched(path: FieldPath<T>, value?: boolean): void;
  handleBlur(path: FieldPath<T>): void;
  setMeta(updater: MetaUpdater<M>): void;

  // Submit lifecycle primitives. A newer submit, `reset` or `replaceValues`
  // makes older tokens stale, so a slow validation cannot land on new state.
  beginSubmit(): number;
  endSubmit(token: number, outcome?: SubmitOutcome): void;
  isCurrentSubmitToken(token: number): boolean;
}

export type FormStore<T, M = Record<string, unknown>> = FormStoreState<T, M> & FormActions<T, M>;

/**
 * What makes a path dirty. `values`: any write that leaves it different from `defaultValues`.
 * `edits`: only an edit that does, as react-hook-form's `dirtyFields` with `shouldDirty` edits;
 * a derived write never marks a path, so an edit typed back to its default leaves the form clean
 * even when the deriver rewrote other fields on the way.
 */
export type DirtyTracking = 'values' | 'edits';

export interface FormStoreOptions<T, M = Record<string, unknown>> {
  defaultValues: T;
  defaultMeta?: M;
  deriver?: FormDeriver<T>;
  /** Default `values`. */
  dirtyTracking?: DirtyTracking;
}
