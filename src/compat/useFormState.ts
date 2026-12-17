import type { FieldPath } from '../core/paths';
import { useControl } from './context';
import { useTrackedFormState } from './formState';
import type { Control, FieldValues, FormState } from './types';

export interface UseFormStateProps<T, M = Record<string, unknown>> {
  control?: Control<T, M>;
  /** Limit errors, dirty and touched to these fields and the paths below them. */
  name?: FieldPath<T> | readonly FieldPath<T>[];
  exact?: boolean;
  disabled?: boolean;
}

/** Form state for this component; each key subscribes only once it is read. */
export function useFormState<T extends FieldValues = FieldValues, M = Record<string, unknown>>(
  props: UseFormStateProps<T, M> = {}
): FormState<T> {
  const { store } = useControl(props.control, 'useFormState');
  const names =
    props.name === undefined
      ? undefined
      : typeof props.name === 'string'
        ? [props.name]
        : [...props.name];
  return useTrackedFormState<T>(store, { names });
}
