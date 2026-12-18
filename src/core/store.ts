import { freeze, produce } from 'immer';
import { createStore, type StateCreator, type StoreApi } from 'zustand/vanilla';
import {
  clonePlain,
  deepEqual,
  getAtPath,
  isSelfOrDescendant,
  setAtPath,
  toPaths,
  type FieldPath,
  type FieldValue,
} from './paths';
import type {
  DeriveMode,
  FieldError,
  FieldErrors,
  FieldWrite,
  FormActions,
  FormStore,
  FormStoreOptions,
  FormStoreState,
  MetaUpdater,
  PathSet,
} from './types';
import { dirtyLeafPaths, errorsEqual, selectFieldState, withoutEntriesUnder } from './selectors';

export type FormStoreApi<T, M = Record<string, unknown>> = StoreApi<FormStore<T, M>>;

interface CommitOptions<T, M> {
  derive?: DeriveMode;
  shouldDirty?: boolean;
  touch?: ReadonlyArray<string>;
  meta?: MetaUpdater<M>;
  defaultValues?: T;
  extra?: (state: FormStoreState<T, M>) => Partial<FormStoreState<T, M>>;
}

function applyWrites<T>(base: T, writes: ReadonlyArray<FieldWrite>): T {
  if (writes.length === 0) return base;
  return produce(base, (draft) => {
    for (const write of writes) setAtPath(draft as object, write.path, write.value);
  });
}

function toFrozen<T>(value: T): T {
  return freeze(clonePlain(value), true);
}

/**
 * Brings the dirty set up to date for the written paths. A key is dropped when
 * a write replaced the sub-tree it sat in, and an ancestor key is re-checked,
 * so the set is empty exactly when the written values match the defaults.
 */
function refreshDirty(
  dirty: PathSet,
  written: ReadonlyArray<string>,
  values: unknown,
  defaults: unknown,
): PathSet {
  let next: PathSet | null = null;
  const mutable = (): PathSet => (next ??= { ...dirty });
  for (const path of written) {
    for (const key of Object.keys(next ?? dirty)) {
      if (key === path) continue;
      const isDescendant = isSelfOrDescendant(key, path);
      const isAncestor = !isDescendant && isSelfOrDescendant(path, key);
      if (
        isDescendant ||
        (isAncestor && deepEqual(getAtPath(values, key), getAtPath(defaults, key)))
      ) {
        delete mutable()[key];
      }
    }
    const differs = !deepEqual(getAtPath(values, path), getAtPath(defaults, path));
    const marked = (next ?? dirty)[path] === true;
    if (differs && !marked) mutable()[path] = true;
    if (!differs && marked) delete mutable()[path];
  }
  return next ?? dirty;
}

/**
 * The writes that carry each dirty path's value onto a new baseline. A row added or removed
 * shows up as an index path, so the array whose length changed is carried whole.
 */
function dirtyWrites(dirty: PathSet, values: unknown, defaults: unknown): FieldWrite[] {
  const paths = new Set(
    Object.keys(dirty).map((path) => resizedArrayAbove(path, values, defaults) ?? path),
  );
  return [...paths]
    .filter(
      (path) => ![...paths].some((other) => other !== path && isSelfOrDescendant(path, other)),
    )
    .map((path) => ({ path, value: getAtPath(values, path) }));
}

function resizedArrayAbove(path: string, values: unknown, defaults: unknown): string | undefined {
  const segments = path.split('.');
  for (let i = 1; i < segments.length; i++) {
    const prefix = segments.slice(0, i).join('.');
    const current = getAtPath(values, prefix);
    const baseline = getAtPath(defaults, prefix);
    if (
      Array.isArray(current) &&
      (!Array.isArray(baseline) || current.length !== baseline.length)
    ) {
      return prefix;
    }
  }
  return undefined;
}

/**
 * Drops the marks that the written paths brought back to their default, and adds none. A mark
 * on, above or below a written path is checked against the new values.
 */
function recheckDirty(
  dirty: PathSet,
  written: ReadonlyArray<string>,
  values: unknown,
  defaults: unknown,
): PathSet {
  let next: PathSet | null = null;
  for (const key of Object.keys(dirty)) {
    const overlaps = written.some(
      (path) => isSelfOrDescendant(key, path) || isSelfOrDescendant(path, key),
    );
    if (overlaps && deepEqual(getAtPath(values, key), getAtPath(defaults, key))) {
      delete (next ??= { ...dirty })[key];
    }
  }
  return next ?? dirty;
}

function dirtyFromDiff(values: unknown, defaults: unknown): PathSet {
  const out: PathSet = {};
  for (const path of dirtyLeafPaths(values, defaults)) out[path] = true;
  return out;
}

/**
 * Moves the entries of a path-keyed map under `arrayPath` to the rows' new indices.
 * `rows[i]` is the old index of new row i; entries of rows not listed are dropped.
 */
function followRows<V>(
  map: Partial<Record<string, V>>,
  arrayPath: string,
  rows: ReadonlyArray<number | null>,
): Partial<Record<string, V>> {
  const prefix = arrayPath + '.';
  const newIndexOf = new Map<string, number>();
  rows.forEach((old, i) => {
    if (old !== null) newIndexOf.set(String(old), i);
  });
  let changed = false;
  const next: Partial<Record<string, V>> = {};
  for (const [key, value] of Object.entries(map)) {
    if (!key.startsWith(prefix)) {
      next[key] = value;
      continue;
    }
    const rest = key.slice(prefix.length);
    const dot = rest.indexOf('.');
    const index = dot === -1 ? rest : rest.slice(0, dot);
    const moved = newIndexOf.get(index);
    if (moved === undefined) {
      changed = true;
      continue;
    }
    const nextKey = prefix + moved + (dot === -1 ? '' : rest.slice(dot));
    if (nextKey !== key) changed = true;
    next[nextKey] = value;
  }
  return changed ? next : map;
}

type FormSetState<T, M> = (
  partial: Partial<FormStore<T, M>> | ((state: FormStore<T, M>) => Partial<FormStore<T, M>>),
) => void;

/** Builds the state and actions of one form over any `set`/`get` pair: a store of its own or a slice. */
export type FormStateCreator<T, M = Record<string, unknown>> = (
  set: FormSetState<T, M>,
  get: () => FormStore<T, M>,
) => FormStore<T, M>;

export function createFormState<T, M = Record<string, unknown>>(
  options: FormStoreOptions<T, M>,
): FormStateCreator<T, M> {
  const { deriver } = options;
  const tracksEdits = options.dirtyTracking === 'edits';

  // Tracking values, every write counts. Tracking edits, only an edit the caller did not mark
  // `shouldDirty: false` can add a mark; derived writes can only clear one.
  const nextDirty = (
    dirty: PathSet,
    editPaths: string[],
    derivedPaths: string[],
    values: unknown,
    defaults: unknown,
    shouldDirty: boolean | undefined,
  ): PathSet => {
    if (!tracksEdits) return refreshDirty(dirty, [...editPaths, ...derivedPaths], values, defaults);
    if (shouldDirty === false) {
      return recheckDirty(dirty, [...editPaths, ...derivedPaths], values, defaults);
    }
    const marked = refreshDirty(dirty, editPaths, values, defaults);
    return recheckDirty(marked, derivedPaths, values, defaults);
  };

  const load = (input: T): T => {
    const frozen = toFrozen(input);
    return deriver ? applyWrites(frozen, deriver.onLoad(frozen)) : frozen;
  };

  // values and defaultValues start as the same frozen tree. Immer then copies
  // only the written branches, so comparing values with defaults stops at every
  // sub-tree that still shares its reference.
  const initialDefaults = load(options.defaultValues);
  const initialMeta = toFrozen((options.defaultMeta ?? {}) as M);

  let submitToken = 0;

  return (set, get) => {
    const commit = (edits: ReadonlyArray<FieldWrite>, opts: CommitOptions<T, M> = {}): void => {
      const state = get();
      const mode: DeriveMode = deriver ? (opts.derive ?? 'edit') : 'none';
      const afterEdits = applyWrites(state.values, edits);
      const derived =
        mode === 'edit'
          ? deriver!.onEdit(edits, state.values)
          : mode === 'notify'
            ? deriver!.onNotify(
                edits.map((e) => e.path),
                afterEdits,
              )
            : [];
      const values = applyWrites(afterEdits, derived);
      const defaultValues = opts.defaultValues ?? state.defaultValues;

      const patch: Partial<FormStoreState<T, M>> = opts.extra?.(state) ?? {};
      if (defaultValues !== state.defaultValues) patch.defaultValues = defaultValues;
      if (values !== state.values || defaultValues !== state.defaultValues) {
        patch.values = values;
        const dirty = nextDirty(
          state.dirty,
          edits.map((w) => w.path),
          derived.map((w) => w.path),
          values,
          defaultValues,
          opts.shouldDirty,
        );
        if (dirty !== state.dirty) patch.dirty = dirty;
      }
      if (opts.touch?.some((p) => state.touched[p] !== true)) {
        const touched = { ...state.touched };
        for (const p of opts.touch) touched[p] = true;
        patch.touched = touched;
      }
      if (opts.meta) patch.meta = opts.meta(state.meta);
      if (Object.keys(patch).length > 0) set(patch);
    };

    const actions: FormActions<T, M> = {
      getValues: () => get().values,
      getFieldValue: <P extends FieldPath<T>>(path: P) =>
        getAtPath(get().values, path) as FieldValue<T, P>,
      getFieldState: (path) => selectFieldState(get(), path),
      getMeta: () => get().meta,

      setValue: (path, value, opts) =>
        commit([{ path, value }], {
          derive: opts?.derive,
          shouldDirty: opts?.shouldDirty,
          touch: opts?.shouldTouch ? [path] : undefined,
          meta: opts?.meta,
        }),

      setValues: (partial, opts) => {
        const edits = Object.entries(partial).map(([path, value]) => ({ path, value }));
        if (edits.length === 0 && !opts?.meta) return;
        commit(edits, { derive: opts?.derive, shouldDirty: opts?.shouldDirty, meta: opts?.meta });
      },

      updateValue: (path, recipe, opts) => {
        const prev = getAtPath(get().values, path);
        const next = produce(prev, recipe as (draft: unknown) => unknown);
        if (Object.is(prev, next)) {
          if (opts?.meta) commit([], { meta: opts.meta, derive: 'none' });
          return;
        }
        const rows = opts?.rows;
        commit([{ path, value: next }], {
          derive: opts?.derive,
          shouldDirty: opts?.shouldDirty,
          touch: opts?.shouldTouch ? [path] : undefined,
          meta: opts?.meta,
          extra: rows
            ? (s) => {
                const extra: Partial<FormStoreState<T, M>> = {};
                const errors = followRows(s.errors, path, rows) as FieldErrors<T>;
                if (errors !== s.errors) extra.errors = errors;
                const touched = followRows(s.touched, path, rows);
                if (touched !== s.touched) extra.touched = touched;
                return extra;
              }
            : undefined,
        });
      },

      replaceValues: (newValues, opts) => {
        submitToken++;
        const frozen = toFrozen(newValues);
        const values =
          deriver && opts?.derive !== false ? applyWrites(frozen, deriver.onLoad(frozen)) : frozen;
        const { defaultValues, defaultMeta, dirty } = get();
        set({
          values,
          // A server result is not an edit: it can only settle the marks the user's edits left.
          dirty: tracksEdits
            ? recheckDirty(dirty, Object.keys(dirty), values, defaultValues)
            : dirtyFromDiff(values, defaultValues),
          errors: {} as FieldErrors<T>,
          // The token bump cancels a submit in flight, so its endSubmit never runs.
          isSubmitting: false,
          meta: opts?.meta ? opts.meta(defaultMeta) : defaultMeta,
        } as Partial<FormStore<T, M>>);
      },

      reset: (nextDefaults, opts) => {
        submitToken++;
        const state = get();
        const loaded = nextDefaults !== undefined ? load(nextDefaults) : state.defaultValues;
        const defaultValues = opts?.keepDefaultValues ? state.defaultValues : loaded;
        const carried = opts?.keepDirtyValues
          ? dirtyWrites(state.dirty, state.values, state.defaultValues)
          : [];
        // Tracking edits, the fields the rules derived are not carried, so the rules run again
        // over the carried edits on top of the new baseline.
        const rederive = tracksEdits && deriver && carried.length > 0;
        const values = applyWrites(
          applyWrites(loaded, carried),
          rederive ? deriver.onEdit(carried, loaded) : [],
        );
        const dirty =
          defaultValues === values
            ? {}
            : tracksEdits && opts?.keepDirtyValues && !opts.keepDefaultValues
              ? refreshDirty(
                  {},
                  carried.map((w) => w.path),
                  values,
                  defaultValues,
                )
              : dirtyFromDiff(values, defaultValues);
        const defaultMeta =
          opts?.defaultMeta !== undefined ? toFrozen(opts.defaultMeta) : state.defaultMeta;
        set({
          values,
          defaultValues,
          dirty,
          meta: defaultMeta,
          defaultMeta,
          errors: opts?.keepErrors ? state.errors : ({} as FieldErrors<T>),
          touched: opts?.keepTouched ? state.touched : {},
          isSubmitting: false,
          submitCount: opts?.keepSubmitCount ? state.submitCount : 0,
          isSubmitted: opts?.keepIsSubmitted ? state.isSubmitted : false,
          isSubmitSuccessful: opts?.keepIsSubmitted ? state.isSubmitSuccessful : false,
        } as Partial<FormStore<T, M>>);
      },

      resetField: (path, opts) => {
        const state = get();
        const defaultValues =
          opts?.defaultValue !== undefined
            ? applyWrites(state.defaultValues, [{ path, value: toFrozen(opts.defaultValue) }])
            : state.defaultValues;
        commit([{ path, value: getAtPath(defaultValues, path) }], {
          defaultValues,
          extra: (s) => {
            const extra: Partial<FormStoreState<T, M>> = {};
            if (!opts?.keepError) {
              const errors = withoutEntriesUnder(s.errors, [path]) as FieldErrors<T>;
              if (errors !== s.errors) extra.errors = errors;
            }
            if (!opts?.keepTouched) {
              const touched = withoutEntriesUnder(s.touched, [path]);
              if (touched !== s.touched) extra.touched = touched;
            }
            return extra;
          },
        });
      },

      setFieldDefault: (path, value) => {
        const state = get();
        if (getAtPath(state.values, path) !== undefined) return;
        const write = [{ path, value: toFrozen(value) }];
        set({
          values: applyWrites(state.values, write),
          defaultValues: applyWrites(state.defaultValues, write),
        } as Partial<FormStore<T, M>>);
      },

      setError: (path, error) => {
        set({ errors: { ...get().errors, [path]: error } } as Partial<FormStore<T, M>>);
      },
      setErrors: (errors) => {
        // Validation re-sets the same errors on every keystroke; an equal map keeps its identity.
        if (!errorsEqual(errors, get().errors)) set({ errors } as Partial<FormStore<T, M>>);
      },
      clearErrors: (path) => {
        const { errors } = get();
        if (path === undefined) {
          if (Object.keys(errors).length > 0) set({ errors: {} } as Partial<FormStore<T, M>>);
          return;
        }
        const next = withoutEntriesUnder<FieldError>(errors, toPaths(path as string | string[])!);
        if (next !== errors) set({ errors: next } as Partial<FormStore<T, M>>);
      },

      setTouched: (path, value = true) => {
        const { touched } = get();
        if ((touched[path] === true) === value) return;
        const next = { ...touched };
        if (value) next[path] = true;
        else delete next[path];
        set({ touched: next });
      },
      handleBlur: (path) => get().setTouched(path, true),

      setMeta: (updater) => set({ meta: updater(get().meta) } as Partial<FormStore<T, M>>),

      beginSubmit: () => {
        const token = ++submitToken;
        set((s) => ({ isSubmitting: true, submitCount: s.submitCount + 1 }));
        return token;
      },
      endSubmit: (token, outcome) => {
        if (token !== submitToken) return;
        set({
          isSubmitting: false,
          isSubmitted: true,
          isSubmitSuccessful: outcome?.successful ?? false,
        });
      },
      isCurrentSubmitToken: (token) => token === submitToken,
    };

    const initialState: FormStoreState<T, M> = {
      values: initialDefaults,
      defaultValues: initialDefaults,
      errors: {} as FieldErrors<T>,
      touched: {},
      dirty: {},
      meta: initialMeta,
      defaultMeta: initialMeta,
      isSubmitting: false,
      isSubmitted: false,
      isSubmitSuccessful: false,
      submitCount: 0,
    };

    return { ...initialState, ...actions };
  };
}

/** Calls `listener` when the value at `path` changes reference; a write below `path` counts. */
export function subscribePath<T>(
  store: FormStoreApi<T, any>,
  path: string,
  listener: (value: unknown, prev: unknown) => void,
): () => void {
  return store.subscribe((state, prevState) => {
    const value = getAtPath(state.values, path);
    const prev = getAtPath(prevState.values, path);
    if (!Object.is(value, prev)) listener(value, prev);
  });
}

/**
 * Wraps the form's state creator in Zustand middleware, e.g.
 * `(creator) => devtools(creator, { name: 'order-form' })`.
 */
export type FormStoreEnhancer<T, M = Record<string, unknown>> = (
  creator: StateCreator<FormStore<T, M>, [], []>,
) => StateCreator<FormStore<T, M>, [], any>;

/**
 * Creates a form store: a plain Zustand vanilla store, so it can live outside
 * React, be shared by several components or routes, and be read with any
 * Zustand selector. `<FormProvider>` creates one per mount unless given one.
 * `enhance` adds Zustand middleware. Application code still writes only through the
 * form's actions; persist rehydration and devtools time travel call `setState`
 * directly, so they must restore `values`, `defaultValues` and `dirty` together.
 */
export function createFormStore<T, M = Record<string, unknown>>(
  options: FormStoreOptions<T, M>,
  enhance?: FormStoreEnhancer<T, M>,
): FormStoreApi<T, M> {
  const creator = createFormState<T, M>(options) as StateCreator<FormStore<T, M>, [], []>;
  return createStore<FormStore<T, M>>()(enhance ? enhance(creator) : creator) as FormStoreApi<T, M>;
}
