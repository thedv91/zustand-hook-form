import type { FieldWrite, FormDeriver } from '../core/types';
import { createOrchestrator, USER_WRITER } from './orchestrator';
import { getIn } from './path';
import type { DispatchSummary, Middleware, Rule, RuleErrorInfo } from './types';

export interface CascadeOptions<S> {
  middleware?: Middleware<S>[];
  /** Defaults to `console.error`: a broken rule must not break typing, but must not fail silently either. */
  onRuleError?: (info: RuleErrorInfo) => void;
}

const reportRuleError = (info: RuleErrorInfo): void => {
  if (info.phase === 'undeclared-write') {
    console.error(
      `[cascade] rule "${info.ruleName}" wrote "${info.path}", which is not in its \`writes\`; the write was dropped`
    );
    return;
  }
  console.error(`[cascade] rule "${info.ruleName}" threw; its output was skipped`, info.error);
};

function derivedWrites<S>({ state, writers }: DispatchSummary<S>): FieldWrite[] {
  const writes: FieldWrite[] = [];
  for (const [path, writer] of Object.entries(writers)) {
    if (writer !== USER_WRITER) writes.push({ path, value: getIn(state, path) });
  }
  return writes;
}

/**
 * A form deriver that runs cascade rules. Pass it to `createFormStore`,
 * `<FormProvider deriver>` or `useForm({ deriver })`; the store then commits
 * every edit together with the fields its rules derive. Build it once (module
 * scope or `useState`): the order, ownership and cycle checks run here.
 */
export function cascade<S extends object>(
  rules: Rule<S>[],
  options: CascadeOptions<S> = {}
): FormDeriver<S> {
  const orchestrator = createOrchestrator<S>({
    rules,
    initialState: {} as S,
    middleware: options.middleware,
    onRuleError: options.onRuleError ?? reportRuleError,
  });

  return {
    onEdit: (edits, current) =>
      edits.length === 0 ? [] : derivedWrites(orchestrator.dispatchBatch(edits, current)),
    onNotify: (paths, current) =>
      paths.length === 0
        ? []
        : derivedWrites(orchestrator.dispatch({ kind: 'NOTIFY', paths }, current)),
    onLoad: (values) => derivedWrites(orchestrator.dispatch({ kind: 'LOAD', values }, values)),
  };
}
