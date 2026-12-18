import { version as reactVersion } from 'react';
import { getAtPath, pathsIntersect, toPaths } from '../core/paths';
import { entriesUnder, hasAnyKey, hasErrorUnder, withoutEntriesUnder } from '../core/selectors';
import { createFormStore, subscribePath, type FormStoreApi } from '../core/store';
import type { FieldError, FieldErrors as FlatErrors } from '../core/types';
import { focusable, readElements, writeElements } from './dom';
import { flattenErrors, nestErrors, withFieldArrayRoots } from './errors';
import { buildFormState } from './formState';
import { validateRules } from './validation';
import type {
  Control,
  CriteriaMode,
  FieldErrors,
  FieldValues,
  Mode,
  ReValidateMode,
  RegisterOptions,
  Resolver,
  UseFormMethods,
  UseFormProps,
  UseFormRegisterReturn,
} from './types';

const SUPPORTS_REF_CLEANUP = Number(reactVersion.split('.')[0]) >= 19;

interface Registration {
  rules: RegisterOptions<any> | undefined;
  elements: Set<unknown>;
  focusTarget: { focus: () => void; select?: () => void } | null;
  unsubscribe: (() => void) | null;
  props: UseFormRegisterReturn | null;
  /** A register() ref was attached once; with no element left the input is unmounted. */
  attached: boolean;
  /** React 18 called the ref with null and the elements it removed are not detached yet. */
  nullRefPending: boolean;
}

export interface ControlOptions<T> {
  mode: Mode;
  reValidateMode: ReValidateMode;
  resolver: Resolver<T, any> | undefined;
  context: unknown;
  criteriaMode: CriteriaMode;
  shouldFocusError: boolean;
}

interface ValidationOutcome<T> {
  errors: Record<string, FieldError>;
  values: T;
}

export interface ControlInternals<T> {
  options: ControlOptions<T>;
  fields: Map<string, Registration>;
  setRules: (name: string, rules: RegisterOptions<any> | undefined) => void;
  removeRules: (name: string) => void;
  setFocusTarget: (name: string, el: unknown) => void;
  onFieldChange: (name: string) => void;
  onFieldBlur: (name: string) => void;
  validate: (names?: ReadonlyArray<string>) => Promise<ValidationOutcome<T>>;
  applyErrors: (
    names: ReadonlyArray<string> | undefined,
    errors: Record<string, FieldError>,
  ) => void;
}

export function resolveOptions<T>(props: UseFormProps<any, any, any>): ControlOptions<T> {
  return {
    mode: props.mode ?? 'onSubmit',
    reValidateMode: props.reValidateMode ?? 'onChange',
    resolver: props.resolver as Resolver<T, any> | undefined,
    context: props.context,
    criteriaMode: props.criteriaMode ?? 'firstError',
    shouldFocusError: props.shouldFocusError ?? true,
  };
}

// Duck-typed so an element from another realm (an iframe) is recognised too.
const isDisconnected = (el: unknown): boolean =>
  typeof el === 'object' && el !== null && (el as { isConnected?: unknown }).isConnected === false;

// Unmounted: every element left. React 18 says so through a null ref and names no element, so
// until its microtask detaches them, an element counts as gone once it leaves the document.
const isUnmounted = (reg: Registration): boolean =>
  reg.attached &&
  (reg.elements.size === 0 || (reg.nullRefPending && [...reg.elements].every(isDisconnected)));

const inScope = (path: string, names: ReadonlyArray<string> | undefined): boolean =>
  !names || names.some((n) => pathsIntersect(path, n));

/**
 * The object behind useForm: the store, the field registry (rules, DOM
 * elements, focus targets) and the validation policy. Created once per form.
 */
export function createControl<T extends FieldValues, M>(
  props: UseFormProps<T, M, any>,
): Control<T, M> {
  const store: FormStoreApi<T, M> =
    props.store ??
    createFormStore<T, M>({
      defaultValues: (typeof props.defaultValues === 'function'
        ? {}
        : (props.defaultValues ?? {})) as T,
      defaultMeta: props.defaultMeta,
      deriver: props.deriver,
    });

  const fields = new Map<string, Registration>();
  const registration = (name: string): Registration => {
    let reg = fields.get(name);
    if (!reg) {
      reg = {
        rules: undefined,
        elements: new Set(),
        focusTarget: null,
        unsubscribe: null,
        props: null,
        attached: false,
        nullRefPending: false,
      };
      fields.set(name, reg);
    }
    return reg;
  };

  const internals: ControlInternals<T> = {
    options: resolveOptions<T>(props),
    fields,
    setRules: (name, rules) => {
      registration(name).rules = rules;
    },
    removeRules: (name) => {
      const reg = fields.get(name);
      if (reg) reg.rules = undefined;
    },
    setFocusTarget: (name, el) => {
      registration(name).focusTarget = focusable(el);
    },

    async validate(names) {
      const values = store.getState().values;
      const { resolver, context, criteriaMode } = internals.options;
      if (resolver) {
        // As react-hook-form: the fields in scope, or every registered one on a full validation.
        const fieldNames = names ? [...names] : [...fields.keys()];
        const result = await resolver(values, context, {
          criteriaMode,
          names: fieldNames,
          fields: {},
          shouldUseNativeValidation: false,
        });
        const errors = withFieldArrayRoots(flattenErrors(result.errors), fieldNames);
        const ok = !hasAnyKey(errors);
        return { errors, values: (ok ? result.values : values) as T };
      }
      const errors: Record<string, FieldError> = {};
      for (const [name, reg] of fields) {
        if (!reg.rules || isUnmounted(reg) || !inScope(name, names)) continue;
        const error = await validateRules(getAtPath(values, name), reg.rules, values, criteriaMode);
        if (error) errors[name] = error;
      }
      return { errors, values };
    },

    applyErrors(names, errors) {
      const state = store.getState();
      if (!names) {
        state.setErrors(errors as FlatErrors<T>);
        return;
      }
      const kept = withoutEntriesUnder(state.errors, names);
      state.setErrors({ ...kept, ...entriesUnder(errors, names) } as FlatErrors<T>);
    },

    onFieldChange: (name) => {
      const { mode, reValidateMode } = internals.options;
      const s = store.getState();
      const validate = s.isSubmitted
        ? reValidateMode === 'onChange' || mode === 'all'
        : mode === 'onChange' ||
          mode === 'all' ||
          (mode === 'onTouched' && s.touched[name] === true);
      if (validate) void revalidate(name);
    },
    onFieldBlur: (name) => {
      const { mode, reValidateMode } = internals.options;
      const validate = store.getState().isSubmitted
        ? reValidateMode === 'onBlur' || mode === 'all'
        : mode === 'onBlur' || mode === 'onTouched' || mode === 'all';
      if (validate) void revalidate(name);
    },
  };

  // Per field: an async rule can settle after a newer run, and the older result must not win.
  const latestRevalidation = new Map<string, number>();

  async function revalidate(name: string): Promise<boolean> {
    const run = (latestRevalidation.get(name) ?? 0) + 1;
    latestRevalidation.set(name, run);
    const deps = fields.get(name)?.rules?.deps;
    const names = [name, ...(toPaths(deps) ?? [])];
    const { errors } = await internals.validate(names);
    if (latestRevalidation.get(name) === run) internals.applyErrors(names, errors);
    return !hasAnyKey(entriesUnder(errors, names));
  }

  function focusFirstError(): void {
    const { errors } = store.getState();
    for (const [name, reg] of fields) {
      if (reg.focusTarget && hasErrorUnder(errors, name)) {
        reg.focusTarget.focus();
        return;
      }
    }
  }

  function register(name: string, rules?: RegisterOptions<any>): UseFormRegisterReturn {
    const reg = registration(name);
    // Updated on every render, as react-hook-form does, so inline rules stay current.
    reg.rules = rules;
    if (reg.props) return reg.props;

    const syncFromStore = () =>
      subscribePath(store, name, (value) => writeElements(reg.elements, value, reg.rules));

    const detach = (el: unknown) => {
      reg.elements.delete(el);
      if (reg.focusTarget === el) reg.focusTarget = focusable([...reg.elements][0]);
      if (reg.elements.size === 0) {
        reg.unsubscribe?.();
        reg.unsubscribe = null;
      }
    };

    reg.props = {
      name,
      onChange: async (event) => {
        store
          .getState()
          .setValue(
            name as never,
            readElements(
              reg.elements.size ? reg.elements : new Set([event.target]),
              reg.rules,
            ) as never,
          );
        reg.rules?.onChange?.(event);
        internals.onFieldChange(name);
      },
      onBlur: async (event) => {
        store.getState().handleBlur(name as never);
        reg.rules?.onBlur?.(event);
        internals.onFieldBlur(name);
      },
      ref: (el: unknown) => {
        if (el == null) {
          // React 18 calls the ref with null and does not say which element left.
          reg.nullRefPending = true;
          queueMicrotask(() => {
            reg.nullRefPending = false;
            for (const known of [...reg.elements]) {
              if (isDisconnected(known)) detach(known);
            }
          });
          return;
        }
        reg.elements.add(el);
        reg.attached = true;
        reg.focusTarget ??= focusable(el);
        writeElements(reg.elements, getAtPath(store.getState().values, name), reg.rules);
        reg.unsubscribe ??= syncFromStore();
        // React 18 warns on a returned function and calls the ref with null instead.
        if (!SUPPORTS_REF_CLEANUP) return;
        return () => detach(el);
      },
    };
    return reg.props;
  }

  const methods: UseFormMethods<T, M> = {
    store,
    register: register as UseFormMethods<T, M>['register'],
    unregister: (name) => {
      const names = toPaths(name) ?? [...fields.keys()];
      for (const n of names) {
        fields.get(n)?.unsubscribe?.();
        fields.delete(n);
      }
      store.getState().clearErrors(names as never);
    },

    handleSubmit: (onValid, onInvalid) => async (event) => {
      event?.preventDefault?.();
      event?.persist?.();
      const api = store.getState();
      const token = api.beginSubmit();
      let successful = false;
      try {
        const { errors, values } = await internals.validate();
        if (!api.isCurrentSubmitToken(token)) return;
        internals.applyErrors(undefined, errors);
        if (hasAnyKey(errors)) {
          if (internals.options.shouldFocusError) focusFirstError();
          await onInvalid?.(nestErrors<FieldErrors<T>>(store.getState().errors), event);
          return;
        }
        await onValid(values, event);
        successful = true;
      } finally {
        api.endSubmit(token, { successful });
      }
    },

    getValues: ((name?: string | readonly string[]) => {
      const values = store.getState().values;
      if (name === undefined) return values;
      if (typeof name === 'string') return getAtPath(values, name);
      return name.map((n) => getAtPath(values, n));
    }) as UseFormMethods<T, M>['getValues'],

    setValue: (name, value, options) => {
      store.getState().setValue(name, value, {
        shouldTouch: options?.shouldTouch,
        shouldDirty: options?.shouldDirty,
      });
      if (options?.shouldValidate) void revalidate(name);
    },

    reset: (values, keep) => store.getState().reset(values, keep),
    resetField: (name, options) => store.getState().resetField(name, options),

    setError: (name, error, options) => {
      store.getState().setError(name as never, error);
      if (options?.shouldFocus) fields.get(name)?.focusTarget?.focus();
    },
    clearErrors: (name) => store.getState().clearErrors(name as never),

    trigger: async (name, options) => {
      const names = toPaths(name);
      const { errors } = await internals.validate(names);
      internals.applyErrors(names, errors);
      const valid = !hasAnyKey(names ? entriesUnder(errors, names) : errors);
      if (!valid && options?.shouldFocus) focusFirstError();
      return valid;
    },

    setFocus: (name, options) => {
      const target = fields.get(name)?.focusTarget;
      target?.focus();
      if (options?.shouldSelect) target?.select?.();
    },

    getFieldState: (name) => {
      const field = store.getState().getFieldState(name);
      return {
        invalid: field.invalid,
        isDirty: field.dirty,
        isTouched: field.touched,
        isValidating: false,
        error: field.error,
      };
    },

    subscribe: ({ name, callback }) => {
      const names = toPaths(name);
      return store.subscribe((state, prev) => {
        // A parent's reference changes with any write below it, so one check covers descendants.
        const changed = names
          ? names.some((n) => getAtPath(state.values, n) !== getAtPath(prev.values, n))
          : state !== prev;
        if (!changed) return;
        callback({ ...buildFormState<T>(state, false), values: state.values, name: names?.[0] });
      });
    },
  };

  return { store, methods, _internal: internals };
}
