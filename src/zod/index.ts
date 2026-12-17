import { useCallback } from 'react';
import { useFormApi, useFormSubmit, type SubmitCallback } from '../react/hooks';
import type { FieldError, FieldErrors } from '../core/types';
import type { Resolver } from '../compat/types';

// Structural types: this entry works with zod 3 and zod 4 and does not import zod.
interface ZodIssueLike {
  path: ReadonlyArray<PropertyKey>;
  code: string;
  message: string;
}
type SafeParseResult<O> =
  { success: true; data: O } | { success: false; error: { issues: ZodIssueLike[] } };

export interface ZodSchemaLike<O = unknown> {
  safeParse(
    data: unknown,
  ): SafeParseResult<O> | { success: boolean; data?: unknown; error?: unknown };
  safeParseAsync(
    data: unknown,
  ): Promise<SafeParseResult<O> | { success: boolean; data?: unknown; error?: unknown }>;
}

/** The parsed output type of a schema, `z.infer<S>`. */
export type SchemaOutput<S> =
  Awaited<ReturnType<S extends ZodSchemaLike ? S['safeParseAsync'] : never>> extends infer R
    ? R extends { success: true; data: infer O }
      ? O
      : never
    : never;

/**
 * Zod issues as the store's path-keyed errors. With `criteriaMode: 'all'`,
 * every issue of a path is kept in `types`; otherwise the first one wins.
 */
export function zodErrorsToFieldErrors(
  issues: ReadonlyArray<ZodIssueLike>,
  criteriaMode: 'firstError' | 'all' = 'firstError',
): FieldErrors<unknown> {
  const out: Record<string, FieldError> = {};
  for (const issue of issues) {
    const key = issue.path.map(String).join('.') || 'root';
    const existing = out[key];
    if (!existing) {
      out[key] = { type: issue.code, message: issue.message };
    } else if (criteriaMode === 'all') {
      existing.types = {
        ...(existing.types ?? { [existing.type]: existing.message ?? true }),
        [issue.code]: issue.message,
      };
    }
  }
  return out;
}

function issuesOf(result: { error?: unknown }): ZodIssueLike[] {
  return ((result.error as { issues?: ZodIssueLike[] } | undefined)?.issues ??
    []) as ZodIssueLike[];
}

/**
 * A resolver for `useForm({ resolver })` from `zustand-hook-form/compat`.
 * Same call as `@hookform/resolvers/zod`: `zodResolver(schema)`.
 */
export function zodResolver<S extends ZodSchemaLike>(schema: S): Resolver<any> {
  return async (values, _context, options) => {
    const result = await schema.safeParseAsync(values);
    if (result.success) return { values: (result as { data: unknown }).data as never, errors: {} };
    return { values: {}, errors: zodErrorsToFieldErrors(issuesOf(result), options.criteriaMode) };
  };
}

interface ZodSubmitOptions<O> {
  onValid: (data: O) => void | Promise<void>;
  onInvalid?: (errors: FieldErrors<O>) => void;
}

/** Submit for the core hooks: validates with `schema` and hands `onValid` the parsed output. */
export function useZodSubmit<S extends ZodSchemaLike>(
  schema: S,
  options: ZodSubmitOptions<SchemaOutput<S>>,
): SubmitCallback {
  const { onValid, onInvalid } = options;
  return useFormSubmit<unknown>({
    resolver: async (values) => {
      const result = await schema.safeParseAsync(values);
      return result.success
        ? { errors: {}, values: (result as { data: unknown }).data }
        : { errors: zodErrorsToFieldErrors(issuesOf(result)) };
    },
    onValid: (data) => onValid(data as SchemaOutput<S>),
    onInvalid: onInvalid as ((errors: FieldErrors<unknown>) => void) | undefined,
  });
}

/** Validates the current values synchronously, writes the errors, and says whether the form is valid. */
export function useZodValidation<S extends ZodSchemaLike>(schema: S): () => boolean {
  const api = useFormApi<unknown>();
  return useCallback(() => {
    const result = schema.safeParse(api.getValues());
    api.setErrors(result.success ? {} : zodErrorsToFieldErrors(issuesOf(result)));
    return result.success;
  }, [api, schema]);
}
