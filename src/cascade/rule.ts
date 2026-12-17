import type { Rule, RuleOptions } from './types';

export function createRule<S>(options: RuleOptions<S>): Rule<S> {
  return {
    name: options.name,
    runOnLoad: options.runOnLoad ?? false,
    compute: options.compute,
    deps: new Set(options.deps),
    writes: new Set(options.writes),
  };
}
