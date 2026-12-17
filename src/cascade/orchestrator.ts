import { orderRules } from './graph';
import {
  deepEqual,
  getIn,
  hasIn,
  isSelfOrDescendant,
  pathsIntersect,
  setIn,
  toPathString,
} from './path';
import type {
  BatchEdit,
  CascadeEvent,
  DispatchSummary,
  Middleware,
  Patch,
  PathInput,
  PatchInfo,
  Rule,
  RuleContext,
  RuleErrorInfo,
  Subscriber,
  SubscriberInfo,
} from './types';

export const USER_WRITER = '__user__';

export type { RuleErrorInfo };

export type OrchestratorConfig<S extends object> = {
  rules: Rule<S>[];
  initialState: S;
  onRuleError?: (info: RuleErrorInfo) => void;
  middleware?: Middleware<S>[];
};

export type DispatchResult<S> = DispatchSummary<S>;

export type Orchestrator<S extends object> = {
  dispatch: (event: CascadeEvent<S>, state: S) => DispatchResult<S>;
  dispatchEdit: (path: PathInput, value: unknown, state: S) => DispatchResult<S>;
  dispatchBatch: (edits: ReadonlyArray<BatchEdit>, state: S) => DispatchResult<S>;
  getDeps: (rule: Rule<S>) => string[];
  getWrites: (rule: Rule<S>) => string[];
  /** Rules in the order they run: every rule after the rules whose output it reads. */
  getRules: () => Rule<S>[];
  addRule: (rule: Rule<S>) => void;
  removeRule: (rule: Rule<S>) => boolean;
  subscribe: (path: PathInput, cb: Subscriber) => () => void;
};

/**
 * Runs cascade rules over a state snapshot. Rules declare what they read
 * (`deps`) and what they write (`writes`), so the run order, the single owner
 * of every path and the absence of cycles are all settled here, when the
 * orchestrator is created, and a dispatch runs each affected rule once.
 */
export function createOrchestrator<S extends object>(
  config: OrchestratorConfig<S>
): Orchestrator<S> {
  const { onRuleError, middleware = [] } = config;

  const rules = new Set<Rule<S>>(config.rules);
  let ordered = orderRules(Array.from(rules));
  const subscribers = new Map<string, Set<Subscriber>>();

  function dispatch(event: CascadeEvent<S>, prev: S): DispatchResult<S> {
    for (const m of middleware) m.onBeforeDispatch?.(event, prev);

    const result =
      event.kind === 'LOAD'
        ? dispatchLoad(event.values, prev)
        : event.kind === 'NOTIFY'
          ? runRules(prev, prev, new Set(event.paths.map(toPathString)), new Set(), {})
          : dispatchEdits(event.kind === 'BATCH' ? event.edits : [event], prev);

    for (const m of middleware) m.onAfterDispatch?.(result, prev);
    notifySubscribers(prev, result.state, result.writers);
    return result;
  }

  function dispatchEdits(edits: ReadonlyArray<BatchEdit>, prev: S): DispatchResult<S> {
    let current = prev;
    const userEdited = new Set<string>();
    const writers: Record<string, string> = {};
    const changed = new Set<string>();

    for (const edit of edits) {
      const path = toPathString(edit.path);
      const prevVal = getIn(current, path);
      current = setIn(current, path, edit.value);
      userEdited.add(path);
      writers[path] = USER_WRITER;
      changed.add(path);
      emitPatch({ rule: USER_WRITER, path, prev: prevVal, next: edit.value });
    }

    return runRules(prev, current, changed, userEdited, writers);
  }

  // Loaded values are the source of truth, so only rules that opted in run,
  // and nothing is user-protected.
  function dispatchLoad(values: S, prev: S): DispatchResult<S> {
    let current = values;
    const writers: Record<string, string> = {};
    const ctx: RuleContext<S> = { prev, touched: () => true };
    for (const rule of ordered) {
      if (!rule.runOnLoad) continue;
      current = applyPatch(rule, runRule(rule, current, ctx), current, writers, null);
    }
    return { state: current, writers };
  }

  // One pass in dependency order: by the time a rule is reached, every rule
  // that feeds it has already run, so each affected rule runs exactly once.
  function runRules(
    prev: S,
    start: S,
    changed: Set<string>,
    userEdited: ReadonlySet<string>,
    writers: Record<string, string>
  ): DispatchResult<S> {
    let current = start;
    const ctx: RuleContext<S> = { prev, touched: (path) => intersectsAny(path, changed) };
    for (const rule of ordered) {
      if (!readsAnyOf(rule, changed)) continue;
      current = applyPatch(
        rule,
        runRule(rule, current, ctx),
        current,
        writers,
        userEdited,
        changed
      );
    }
    return { state: current, writers };
  }

  function applyPatch(
    rule: Rule<S>,
    patch: Patch,
    state: S,
    writers: Record<string, string>,
    userEdited: ReadonlySet<string> | null,
    changed?: Set<string>
  ): S {
    let current = state;
    for (const [path, value] of Object.entries(patch)) {
      if (!isDeclaredWrite(rule, path)) {
        onRuleError?.({ ruleName: rule.name, phase: 'undeclared-write', path });
        continue;
      }
      const prevVal = getIn(current, path);
      if (deepEqual(prevVal, value)) continue;
      if (userEdited && overwritesUserEdit(path, value, current, userEdited)) continue;

      current = setIn(current, path, value);
      writers[path] = rule.name;
      changed?.add(path);
      emitPatch({ rule: rule.name, path, prev: prevVal, next: value });
    }
    return current;
  }

  function runRule(rule: Rule<S>, state: S, ctx: RuleContext<S>): Patch {
    try {
      return (rule.compute(state, ctx) ?? {}) as Patch;
    } catch (error) {
      onRuleError?.({ ruleName: rule.name, phase: 'dispatch', error });
      return {};
    }
  }

  function emitPatch(info: PatchInfo): void {
    for (const m of middleware) m.onPatch?.(info);
  }

  function notifySubscribers(prev: S, next: S, writers: Record<string, string>): void {
    if (subscribers.size === 0) return;
    const changedPaths = Object.keys(writers);
    if (changedPaths.length === 0) return;

    for (const [subPath, subs] of subscribers) {
      const touched = changedPaths.some((c) => pathsIntersect(subPath, c));
      if (!touched) continue;
      const value = getIn(next, subPath);
      if (deepEqual(getIn(prev, subPath), value)) continue;
      const info: SubscriberInfo = { path: subPath, value };
      for (const cb of subs) cb(info);
    }
  }

  function reorder(): void {
    ordered = orderRules(Array.from(rules));
  }

  return {
    dispatch,
    dispatchEdit: (path, value, state) => dispatch({ kind: 'USER_EDIT', path, value }, state),
    dispatchBatch: (edits, state) => dispatch({ kind: 'BATCH', edits }, state),
    getDeps: (rule) => Array.from(rule.deps),
    getWrites: (rule) => Array.from(rule.writes),
    getRules: () => [...ordered],
    addRule: (rule) => {
      rules.add(rule);
      try {
        reorder();
      } catch (error) {
        rules.delete(rule);
        throw error;
      }
    },
    removeRule: (rule) => {
      if (!rules.delete(rule)) return false;
      reorder();
      return true;
    },
    subscribe: (path, cb) => {
      const key = toPathString(path);
      let set = subscribers.get(key);
      if (!set) {
        set = new Set();
        subscribers.set(key, set);
      }
      set.add(cb);
      return () => {
        const s = subscribers.get(key);
        if (!s) return;
        s.delete(cb);
        if (s.size === 0) subscribers.delete(key);
      };
    },
  };
}

function intersectsAny(path: string, paths: ReadonlySet<string>): boolean {
  for (const p of paths) if (pathsIntersect(path, p)) return true;
  return false;
}

function readsAnyOf<S>(rule: Rule<S>, changed: ReadonlySet<string>): boolean {
  for (const dep of rule.deps) if (intersectsAny(dep, changed)) return true;
  return false;
}

// A rule may write the paths it declared and anything below them.
function isDeclaredWrite<S>(rule: Rule<S>, path: string): boolean {
  for (const w of rule.writes) if (isSelfOrDescendant(path, w)) return true;
  return false;
}

/**
 * The value the user just typed is kept for the whole dispatch. A rule may not
 * write it or anything inside it. It may rewrite a container around it (a row
 * map over the array the user edited a cell of) as long as the user's value
 * is still in place in the new container.
 */
function overwritesUserEdit(
  path: string,
  value: unknown,
  current: unknown,
  userEdited: ReadonlySet<string>
): boolean {
  for (const edited of userEdited) {
    if (isSelfOrDescendant(path, edited)) return true;
    if (isSelfOrDescendant(edited, path)) {
      const inside = edited.slice(path.length + 1);
      // `hasIn` first: a container that dropped the user's row would otherwise pass
      // when the user had just cleared the cell (undefined equals undefined).
      if (!hasIn(value, inside) || !deepEqual(getIn(value, inside), getIn(current, edited))) {
        return true;
      }
    }
  }
  return false;
}
