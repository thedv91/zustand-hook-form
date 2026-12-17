import {
  useFieldArrayIn,
  type ArrayFieldPath,
  type ArrayItem,
  type FieldArrayWithId,
} from '../react/useFieldArray';
import { useControl } from './context';
import type { Control, FieldValues } from './types';

export interface UseFieldArrayProps<T, P extends ArrayFieldPath<T>, TKeyName extends string, M> {
  name: P;
  control?: Control<T, M>;
  keyName?: TKeyName;
}

type FocusOptions = { shouldFocus?: boolean; focusIndex?: number; focusName?: string };

export interface UseFieldArrayReturn<TItem, TKeyName extends string = 'id'> {
  fields: FieldArrayWithId<TItem, TKeyName>[];
  append: (value: TItem | TItem[], options?: FocusOptions) => void;
  prepend: (value: TItem | TItem[], options?: FocusOptions) => void;
  insert: (index: number, value: TItem | TItem[], options?: FocusOptions) => void;
  remove: (index?: number | number[]) => void;
  swap: (indexA: number, indexB: number) => void;
  move: (from: number, to: number) => void;
  update: (index: number, value: TItem) => void;
  replace: (values: TItem[]) => void;
}

/** react-hook-form's useFieldArray. Rows keep stable ids; editing one row does not re-render the others. */
export function useFieldArray<
  T extends FieldValues,
  P extends ArrayFieldPath<T>,
  TKeyName extends string = 'id',
  M = Record<string, unknown>,
>(props: UseFieldArrayProps<T, P, TKeyName, M>): UseFieldArrayReturn<ArrayItem<T, P>, TKeyName> {
  const control = useControl(props.control, 'useFieldArray');
  const array = useFieldArrayIn<T, P, ArrayItem<T, P>, TKeyName>(control.store, props.name, {
    keyName: props.keyName,
  });
  const { name } = props;
  const { onFieldChange } = control._internal;

  // Revalidate the array after a structural change, under the same mode rules as a field edit.
  const after =
    <A extends unknown[]>(op: (...args: A) => void) =>
    (...args: A) => {
      op(...args);
      onFieldChange(name);
    };
  return {
    fields: array.fields,
    append: after((value: ArrayItem<T, P> | ArrayItem<T, P>[]) => array.append(value)),
    prepend: after((value: ArrayItem<T, P> | ArrayItem<T, P>[]) => array.prepend(value)),
    insert: after((index: number, value: ArrayItem<T, P> | ArrayItem<T, P>[]) =>
      array.insert(index, value)
    ),
    remove: after(array.remove),
    swap: after(array.swap),
    move: after(array.move),
    update: after(array.update),
    replace: after(array.replace),
  };
}
