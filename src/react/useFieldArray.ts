import { useCallback, useMemo, useState } from 'react';
import { getAtPath, type ArrayFieldPath, type ArrayItem, type FieldPath } from '../core/paths';
import type { FormStoreApi } from '../core/store';
import { useFormStoreApi } from './context';
import { useFieldValueIn } from './hooks';

export type { ArrayFieldPath, ArrayItem };

export type FieldArrayWithId<TItem, TKeyName extends string = 'id'> = TItem & {
  [K in TKeyName]: string;
};

export interface UseFieldArrayOptions<TKeyName extends string = 'id'> {
  keyName?: TKeyName;
}

export interface UseFieldArrayReturn<TItem, TKeyName extends string = 'id'> {
  fields: FieldArrayWithId<TItem, TKeyName>[];
  append: (value: TItem | TItem[]) => void;
  prepend: (value: TItem | TItem[]) => void;
  insert: (index: number, value: TItem | TItem[]) => void;
  remove: (index?: number | number[]) => void;
  swap: (indexA: number, indexB: number) => void;
  move: (from: number, to: number) => void;
  update: (index: number, value: TItem) => void;
  replace: (values: TItem[]) => void;
}

// A new [] per render would change `fields` identity on every render.
const EMPTY: readonly never[] = Object.freeze([]);

function makeId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `fa-${Math.random().toString(36).slice(2, 10)}-${Date.now().toString(36)}`;
}

const toArray = <V>(value: V | V[]): V[] => (Array.isArray(value) ? value : [value]);

const sameKeys = (a: readonly string[], b: readonly string[]): boolean =>
  a.length === b.length && a.every((key, i) => key === b[i]);

/**
 * Keys for `items` after a change the hook did not make. A row object that survived keeps
 * its key wherever it moved; a new object takes the key of the row at its index when that
 * row is gone (an edited row), and a fresh key otherwise (an inserted row).
 */
function reconcileKeys(
  prevItems: readonly unknown[],
  prevKeys: readonly string[],
  items: readonly unknown[],
): string[] {
  const oldIndices = new Map<unknown, number[]>();
  prevItems.forEach((item, i) => {
    const list = oldIndices.get(item);
    if (list) list.push(i);
    else oldIndices.set(item, [i]);
  });
  const claimed = new Set<number>();
  const kept = items.map((item) => {
    const old = oldIndices.get(item)?.shift();
    if (old === undefined) return undefined;
    claimed.add(old);
    return prevKeys[old];
  });
  return kept.map((key, i) => {
    if (key !== undefined) return key;
    if (i < prevKeys.length && !claimed.has(i)) {
      claimed.add(i);
      return prevKeys[i]!;
    }
    return makeId();
  });
}

const inRange = (i: number, length: number): boolean => i >= 0 && i < length;

export function useFieldArrayIn<
  T,
  P extends ArrayFieldPath<T>,
  TItem = ArrayItem<T, P>,
  TKeyName extends string = 'id',
>(
  store: FormStoreApi<T, any>,
  path: P,
  options?: UseFieldArrayOptions<TKeyName>,
): UseFieldArrayReturn<TItem, TKeyName> {
  const keyName = (options?.keyName ?? 'id') as TKeyName;
  // Every array path is a field path; for a generic T the compiler cannot prove it.
  const fieldPath = path as string as FieldPath<T>;
  const raw = useFieldValueIn<T, FieldPath<T>>(store, fieldPath) as unknown;
  const items = (Array.isArray(raw) ? raw : EMPTY) as readonly TItem[];

  // Keys belong to the array they were made for. The hook's own operations set both together;
  // any other change (a cell edit, reset, a rule, a sort) is reconciled here during render,
  // React's documented alternative to an effect.
  const [keyed, setKeyed] = useState(() => ({ items, keys: items.map(() => makeId()) }));
  let keys = keyed.keys;
  if (keyed.items !== items) {
    keys = reconcileKeys(keyed.items, keyed.keys, items);
    setKeyed({ items, keys });
  }

  // Each row object is spread once per key, so an unchanged row keeps its identity and a
  // memoized row component skips the render.
  const [rowCache] = useState(() => new WeakMap<object, FieldArrayWithId<TItem, TKeyName>>());
  const fields = useMemo(
    () =>
      items.map((item, i) => {
        const key = keys[i] ?? '';
        const cacheable = typeof item === 'object' && item !== null;
        const cached = cacheable ? rowCache.get(item) : undefined;
        if (cached && cached[keyName] === key) return cached;
        const field = { ...(item as object), [keyName]: key } as FieldArrayWithId<TItem, TKeyName>;
        if (cacheable) rowCache.set(item, field);
        return field;
      }),
    [items, keyName, keys, rowCache],
  );

  // `notify` re-runs the rules that read the array without treating the whole
  // array as the user's own edit, so a rule may still fill fields of a new row.
  const mutate = useCallback(
    (recipe: (draft: TItem[]) => void, rows?: ReadonlyArray<number | null>) =>
      store.getState().updateValue(
        fieldPath,
        ((draft: TItem[] | undefined) => {
          if (!draft) {
            const fresh: TItem[] = [];
            recipe(fresh);
            // Writing [] over a missing or null array would make an untouched form dirty.
            return fresh.length > 0 ? fresh : undefined;
          }
          recipe(draft);
        }) as never,
        { derive: 'notify', rows },
      ),
    [store, fieldPath],
  );

  // One operation runs on the rows and on their old indices, so the keys, errors and touched
  // flags follow the rows. `added` turns new rows into what the list holds.
  const apply = useCallback(
    (op: <V>(list: V[], added: (rows: TItem[]) => V[]) => void) => {
      const before = getAtPath(store.getState().values, path);
      const rows: Array<number | null> = Array.isArray(before) ? before.map((_, i) => i) : [];
      op(rows, (added) => added.map(() => null));
      mutate((draft) => op(draft, (added) => added), rows);
      const after = getAtPath(store.getState().values, path);
      setKeyed((prev) => {
        const beforeKeys =
          prev.items === before
            ? prev.keys
            : reconcileKeys(prev.items, prev.keys, (before ?? EMPTY) as readonly unknown[]);
        const next = rows.map((old) => (old === null ? makeId() : (beforeKeys[old] ?? makeId())));
        return prev.items === after && sameKeys(prev.keys, next)
          ? prev
          : { items: (Array.isArray(after) ? after : EMPTY) as readonly TItem[], keys: next };
      });
    },
    [mutate, store, path],
  );

  const append = useCallback(
    (value: TItem | TItem[]) => apply((list, added) => void list.push(...added(toArray(value)))),
    [apply],
  );

  const prepend = useCallback(
    (value: TItem | TItem[]) => apply((list, added) => void list.unshift(...added(toArray(value)))),
    [apply],
  );

  const insert = useCallback(
    (index: number, value: TItem | TItem[]) =>
      apply(
        (list, added) =>
          void list.splice(Math.max(0, Math.min(index, list.length)), 0, ...added(toArray(value))),
      ),
    [apply],
  );

  const remove = useCallback(
    (index?: number | number[]) =>
      apply((list) => {
        if (index === undefined) {
          list.splice(0, list.length);
          return;
        }
        const drop = [...new Set(toArray(index))].sort((a, b) => b - a);
        for (const i of drop) if (inRange(i, list.length)) list.splice(i, 1);
      }),
    [apply],
  );

  const swap = useCallback(
    (a: number, b: number) =>
      apply((list) => {
        if (a === b || !inRange(a, list.length) || !inRange(b, list.length)) return;
        [list[a], list[b]] = [list[b]!, list[a]!];
      }),
    [apply],
  );

  const move = useCallback(
    (from: number, to: number) =>
      apply((list) => {
        if (from === to || !inRange(from, list.length) || !inRange(to, list.length)) return;
        const [item] = list.splice(from, 1);
        list.splice(to, 0, item!);
      }),
    [apply],
  );

  // As in react-hook-form, `update` replaces the row; the row keeps its key.
  const update = useCallback(
    (index: number, value: TItem) =>
      mutate((draft) => {
        if (inRange(index, draft.length)) draft[index] = value;
      }),
    [mutate],
  );

  const replace = useCallback(
    (values: TItem[]) => apply((list, added) => void list.splice(0, list.length, ...added(values))),
    [apply],
  );

  return { fields, append, prepend, insert, remove, swap, move, update, replace };
}

/** Field-array helpers with react-hook-form's surface, over the store from <FormProvider>. */
export function useFieldArray<
  T,
  P extends ArrayFieldPath<T>,
  TItem = ArrayItem<T, P>,
  TKeyName extends string = 'id',
>(path: P, options?: UseFieldArrayOptions<TKeyName>): UseFieldArrayReturn<TItem, TKeyName> {
  return useFieldArrayIn<T, P, TItem, TKeyName>(useFormStoreApi('useFieldArray'), path, options);
}
