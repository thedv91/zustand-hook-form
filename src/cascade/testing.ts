import { pathsIntersect } from './path';
import type { Rule } from './types';

/**
 * Runs `compute` against a recording proxy of `state` and returns the paths it
 * read that no entry in `deps` covers. Test-only: a rule that hands the whole
 * state to a helper reads everything, so this is a review aid, not a gate.
 */
export function collectUndeclaredReads<S extends object>(rule: Rule<S>, state: S): string[] {
  const reads = new Set<string>();

  const record = (value: unknown, path: string): unknown => {
    if (value === null || typeof value !== 'object') {
      reads.add(path);
      return value;
    }
    // Array elements reach callbacks (`map`, `reduce`) raw, so the array itself is the read.
    if (Array.isArray(value)) {
      reads.add(path);
      return value;
    }
    return new Proxy(value as Record<string, unknown>, {
      get(target, prop, receiver) {
        const raw = Reflect.get(target, prop, receiver);
        if (typeof prop === 'symbol' || typeof raw === 'function') return raw;
        return record(raw, path ? `${path}.${prop}` : prop);
      },
    });
  };

  rule.compute(record(state, '') as S, { prev: state, touched: () => true });

  const deps = Array.from(rule.deps);
  return Array.from(reads)
    .filter((read) => !deps.some((dep) => pathsIntersect(dep, read)))
    .sort();
}
