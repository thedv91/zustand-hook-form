import { useState } from 'react';
import {
  dirtyLeafPaths,
  entriesUnder,
  hasAnyKey,
  isFieldDirty,
  isUnderAny,
} from '../core/selectors';
import type { FormStoreApi } from '../core/store';
import type { FormStoreState } from '../core/types';
import { useStoreSelector, shallowEqual } from '../react/useStoreSelector';
import { nestErrors, nestPathSet } from './errors';
import type { FormState } from './types';

type State = FormStoreState<any, any>;
type Key = keyof FormState<unknown>;

const FORM_STATE_KEYS: readonly Key[] = [
  'isDirty',
  'dirtyFields',
  'touchedFields',
  'errors',
  'isSubmitting',
  'isSubmitted',
  'isSubmitSuccessful',
  'submitCount',
  'isValid',
  'isValidating',
  'isLoading',
  'isReady',
  'disabled',
  'defaultValues',
  'validatingFields',
];

const NO_LEAVES: string[] = [];
const dirtyLeavesCache = new WeakMap<object, { defaults: unknown; leaves: string[] }>();

// The dirty set lists written paths, which can be containers, so the leaves come from a diff.
// Keyed by the values tree and checked against the defaults: either one changing can move a leaf.
function dirtyLeaves(state: State): string[] {
  if (!hasAnyKey(state.dirty)) return NO_LEAVES;
  const cached = dirtyLeavesCache.get(state.values);
  if (cached && cached.defaults === state.defaultValues) return cached.leaves;
  const leaves = dirtyLeafPaths(state.values, state.defaultValues);
  dirtyLeavesCache.set(state.values, { defaults: state.defaultValues, leaves });
  return leaves;
}

function dirtyLeavesUnder(state: State, names: ReadonlyArray<string> | undefined): string[] {
  const leaves = dirtyLeaves(state);
  return names ? leaves.filter((p) => isUnderAny(p, names)) : leaves;
}

/** What a key's subscriber re-renders on. */
function triggerOf(state: State, key: Key, names: ReadonlyArray<string> | undefined): unknown {
  switch (key) {
    case 'isDirty':
      return names ? names.some((n) => isFieldDirty(state, n)) : hasAnyKey(state.dirty);
    case 'dirtyFields':
      return dirtyLeavesUnder(state, names);
    case 'touchedFields':
      return names ? entriesUnder(state.touched, names) : state.touched;
    case 'errors':
      return names ? entriesUnder(state.errors, names) : state.errors;
    case 'isValid':
      return !hasAnyKey(names ? entriesUnder(state.errors, names) : state.errors);
    case 'isSubmitting':
    case 'isSubmitted':
    case 'isSubmitSuccessful':
    case 'submitCount':
    case 'defaultValues':
      return state[key];
    default:
      return undefined;
  }
}

function valueOf(
  state: State,
  key: Key,
  names: ReadonlyArray<string> | undefined,
  isLoading: boolean,
): unknown {
  switch (key) {
    case 'dirtyFields':
      return nestPathSet(dirtyLeavesUnder(state, names));
    case 'touchedFields':
      return nestPathSet(names ? entriesUnder(state.touched, names) : state.touched);
    case 'errors':
      return nestErrors(names ? entriesUnder(state.errors, names) : state.errors);
    case 'isLoading':
      return isLoading;
    case 'isReady':
      return !isLoading;
    case 'isValidating':
    case 'disabled':
      return false;
    case 'validatingFields':
      return {};
    default:
      return triggerOf(state, key, names);
  }
}

/** A plain snapshot of every key, for callbacks outside render. */
export function buildFormState<T>(state: State, isLoading: boolean): FormState<T> {
  const out = {} as Record<Key, unknown>;
  for (const key of FORM_STATE_KEYS) out[key] = valueOf(state, key, undefined, isLoading);
  return out as unknown as FormState<T>;
}

const NOTHING_TRACKED: unknown[] = [];

const tupleEqual = (a: unknown[], b: unknown[]): boolean =>
  a.length === b.length && a.every((x, i) => shallowEqual(x, b[i]));

/**
 * Form state whose keys subscribe on first read, as react-hook-form's proxy:
 * a component that reads only `isSubmitting` does not re-render on errors.
 */
export function useTrackedFormState<T>(
  store: FormStoreApi<any, any>,
  options: { names?: ReadonlyArray<string>; isLoading?: boolean } = {},
): FormState<T> {
  const { names, isLoading = false } = options;
  const [tracked] = useState(() => new Set<Key>());
  useStoreSelector(
    store,
    (s) =>
      tracked.size === 0 ? NOTHING_TRACKED : [...tracked].map((key) => triggerOf(s, key, names)),
    tupleEqual,
  );

  const formState = {} as FormState<T>;
  for (const key of FORM_STATE_KEYS) {
    Object.defineProperty(formState, key, {
      enumerable: true,
      get() {
        tracked.add(key);
        return valueOf(store.getState(), key, names, isLoading);
      },
    });
  }
  return formState;
}
