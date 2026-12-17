import type { FieldError } from '../core/types';
import type { CriteriaMode, RegisterOptions, ValidateResult, ValidationRule } from './types';

function ruleOf<V>(rule: ValidationRule<V> | undefined): { value: V; message: string } | undefined {
  if (rule === undefined) return undefined;
  if (
    rule !== null &&
    typeof rule === 'object' &&
    'value' in (rule as object) &&
    !(rule instanceof RegExp)
  ) {
    return rule as { value: V; message: string };
  }
  return { value: rule as V, message: '' };
}

function isEmpty(value: unknown): boolean {
  return (
    value === undefined ||
    value === null ||
    value === '' ||
    value === false ||
    (Array.isArray(value) && value.length === 0) ||
    (typeof value === 'number' && Number.isNaN(value))
  );
}

function toComparable(value: unknown): number {
  if (value instanceof Date) return value.getTime();
  if (typeof value === 'string' && value !== '' && Number.isNaN(Number(value)))
    return new Date(value).getTime();
  return Number(value);
}

function resultMessage(result: ValidateResult): string | undefined {
  if (result === true || result === undefined) return undefined;
  if (result === false) return '';
  if (Array.isArray(result)) return result.join(', ');
  return result;
}

/**
 * react-hook-form's built-in rules for one value: required, min, max,
 * minLength, maxLength, pattern and validate, in that order.
 */
export async function validateRules<T>(
  value: unknown,
  rules: RegisterOptions<T>,
  formValues: T,
  criteriaMode: CriteriaMode = 'firstError',
): Promise<FieldError | undefined> {
  const failures: Array<{ type: string; message: string }> = [];
  const fail = (type: string, message: string): boolean => {
    failures.push({ type, message });
    return criteriaMode === 'firstError';
  };

  if (rules.required) {
    const required =
      typeof rules.required === 'string'
        ? { value: true, message: rules.required }
        : ruleOf(rules.required);
    if (required?.value && isEmpty(value) && fail('required', required.message))
      return toError(failures, criteriaMode);
  }

  if (!isEmpty(value)) {
    const min = ruleOf(rules.min);
    if (min && toComparable(value) < toComparable(min.value) && fail('min', min.message))
      return toError(failures, criteriaMode);
    const max = ruleOf(rules.max);
    if (max && toComparable(value) > toComparable(max.value) && fail('max', max.message))
      return toError(failures, criteriaMode);

    const length = typeof value === 'string' || Array.isArray(value) ? value.length : undefined;
    const minLength = ruleOf(rules.minLength);
    if (
      length !== undefined &&
      minLength &&
      length < minLength.value &&
      fail('minLength', minLength.message)
    ) {
      return toError(failures, criteriaMode);
    }
    const maxLength = ruleOf(rules.maxLength);
    if (
      length !== undefined &&
      maxLength &&
      length > maxLength.value &&
      fail('maxLength', maxLength.message)
    ) {
      return toError(failures, criteriaMode);
    }
    const pattern = ruleOf(rules.pattern);
    if (pattern && typeof value === 'string') {
      pattern.value.lastIndex = 0;
      if (!pattern.value.test(value) && fail('pattern', pattern.message))
        return toError(failures, criteriaMode);
    }
  }

  if (rules.validate) {
    const validators =
      typeof rules.validate === 'function' ? { validate: rules.validate } : rules.validate;
    for (const [type, validator] of Object.entries(validators)) {
      const message = resultMessage(await validator(value as never, formValues));
      if (message !== undefined && fail(type, message)) return toError(failures, criteriaMode);
    }
  }

  return toError(failures, criteriaMode);
}

function toError(
  failures: Array<{ type: string; message: string }>,
  criteriaMode: CriteriaMode,
): FieldError | undefined {
  const [first] = failures;
  if (!first) return undefined;
  return {
    type: first.type,
    message: first.message,
    ...(criteriaMode === 'all' && {
      types: Object.fromEntries(failures.map((f) => [f.type, f.message || true])),
    }),
  };
}
