import { vi } from 'vitest';
import { createOrchestrator } from '../../src/cascade/orchestrator';
import { createRule } from '../../src/cascade/rule';
import type { Middleware, PatchInfo, Rule } from '../../src/cascade/types';

describe('cascade orchestrator — library features', () => {
  describe('dispatchBatch', () => {
    type State = { a: number; b: number; sum: number };

    it('applies multiple user edits in one dispatch and cascades once', () => {
      const runs: number[] = [];
      const sumRule = createRule<State>({
        name: 'sum',
        deps: ['a', 'b'],
        writes: ['sum'],
        compute: (s) => {
          runs.push(s.a + s.b);
          return { sum: s.a + s.b };
        },
      });
      const orch = createOrchestrator({ rules: [sumRule], initialState: { a: 0, b: 0, sum: 0 } });

      const { state } = orch.dispatchBatch(
        [
          { path: 'a', value: 3 },
          { path: 'b', value: 4 },
        ],
        { a: 0, b: 0, sum: 0 }
      );

      expect(state).toEqual({ a: 3, b: 4, sum: 7 });
      expect(runs).toEqual([7]);
    });

    it('protects every batched user path from derivation overwrite', () => {
      const overwrite = createRule<State>({
        name: 'overwrite',
        deps: ['a', 'b'],
        writes: ['a', 'b'],
        compute: () => ({ a: 999, b: 999 }),
      });
      const orch = createOrchestrator({ rules: [overwrite], initialState: { a: 0, b: 0, sum: 0 } });

      const { state, writers } = orch.dispatchBatch(
        [
          { path: 'a', value: 1 },
          { path: 'b', value: 2 },
        ],
        { a: 0, b: 0, sum: 0 }
      );

      expect(state).toMatchObject({ a: 1, b: 2 });
      expect(writers).toEqual({ a: '__user__', b: '__user__' });
    });
  });

  describe('user-edit protection around the edited path', () => {
    type Item = { id: string; value: number; double: number };
    type State = { items: Item[] };
    const initial: State = { items: [{ id: 'a', value: 0, double: 0 }] };

    it('blocks a rule that would drop the value the user typed', () => {
      const reset = createRule<State>({
        name: 'reset',
        deps: ['items'],
        writes: ['items'],
        compute: () => ({ items: [] }),
      });
      const orch = createOrchestrator({ rules: [reset], initialState: initial });

      const { state } = orch.dispatchEdit('items.0.value', 42, initial);

      expect(state.items).toEqual([{ id: 'a', value: 42, double: 0 }]);
    });

    it('lets a row-map rule rewrite the array when the user value is kept', () => {
      const doubles = createRule<State>({
        name: 'doubles',
        deps: ['items'],
        writes: ['items'],
        compute: (s) => ({ items: s.items.map((i) => ({ ...i, double: i.value * 2 })) }),
      });
      const orch = createOrchestrator({ rules: [doubles], initialState: initial });

      const { state, writers } = orch.dispatchEdit('items.0.value', 21, initial);

      expect(state.items).toEqual([{ id: 'a', value: 21, double: 42 }]);
      expect(writers).toEqual({ 'items.0.value': '__user__', items: 'doubles' });
    });

    it('blocks a container write that drops the row the user just cleared', () => {
      type Row = { id: string; note?: string };
      type S = { rows: Row[] };
      const start: S = {
        rows: [
          { id: 'a', note: 'x' },
          { id: 'b', note: 'y' },
        ],
      };
      const dropEmpty = createRule<S>({
        name: 'drop-empty',
        deps: ['rows'],
        writes: ['rows'],
        compute: (s) => ({ rows: s.rows.filter((r) => r.note !== undefined) }),
      });
      const orch = createOrchestrator({ rules: [dropEmpty], initialState: start });

      const { state } = orch.dispatchEdit('rows.0.note', undefined, start);

      expect(state.rows).toHaveLength(2);
      expect(state.rows[0]).toEqual({ id: 'a', note: undefined });
    });

    it('blocks a rule that writes inside what the user wrote', () => {
      const clamp = createRule<State>({
        name: 'clamp',
        deps: ['items'],
        writes: ['items.0.value'],
        // Dotted patch keys reach the engine fine; only the return type is keyed by `S`.
        compute: () => ({ 'items.0.value': 1 }) as unknown as Partial<State>,
      });
      const orch = createOrchestrator({ rules: [clamp], initialState: initial });

      const { state } = orch.dispatchEdit('items', [{ id: 'a', value: 9, double: 0 }], initial);

      expect(state.items[0].value).toBe(9);
    });
  });

  describe('ctx.touched', () => {
    type State = { a: number; b: number; c: number; out: string[] };
    const initial: State = { a: 0, b: 0, c: 0, out: [] };

    const aToB = createRule<State>({
      name: 'a-to-b',
      deps: ['a'],
      writes: ['b'],
      compute: (s) => ({ b: s.a + 1 }),
    });
    const report = createRule<State>({
      name: 'report',
      deps: ['a', 'b', 'c'],
      writes: ['out'],
      compute: (_s, { touched }) => ({
        out: (['a', 'b', 'c'] as const).filter((p) => touched(p)),
      }),
    });

    it('is true for the edit and for paths rules wrote earlier in the pass', () => {
      const orch = createOrchestrator({ rules: [report, aToB], initialState: initial });
      expect(orch.dispatchEdit('a', 5, initial).state.out).toEqual(['a', 'b']);
      expect(orch.dispatchEdit('c', 5, initial).state.out).toEqual(['c']);
    });

    it('is true for every path on LOAD', () => {
      const onLoad: Rule<State> = { ...report, runOnLoad: true };
      const orch = createOrchestrator({ rules: [onLoad], initialState: initial });
      const { state } = orch.dispatch({ kind: 'LOAD', values: initial }, initial);
      expect(state.out).toEqual(['a', 'b', 'c']);
    });
  });

  describe('array path input', () => {
    type State = { items: { id: string; value: number }[] };

    it('accepts array of segments on dispatchEdit', () => {
      const orch = createOrchestrator<State>({
        rules: [],
        initialState: { items: [{ id: 'x', value: 0 }] },
      });

      const { state } = orch.dispatchEdit(['items', 0, 'value'], 99, {
        items: [{ id: 'x', value: 0 }],
      });

      expect(state.items[0].value).toBe(99);
    });
  });

  describe('addRule / removeRule', () => {
    type State = { a: number; b: number };
    const double = createRule<State>({
      name: 'double',
      deps: ['a'],
      writes: ['b'],
      compute: (s) => ({ b: s.a * 2 }),
    });

    it('registers a new rule at runtime and it fires on subsequent dispatch', () => {
      const orch = createOrchestrator<State>({ rules: [], initialState: { a: 0, b: 0 } });

      expect(orch.dispatchEdit('a', 5, { a: 0, b: 0 }).state.b).toBe(0);
      orch.addRule(double);
      expect(orch.dispatchEdit('a', 5, { a: 0, b: 0 }).state.b).toBe(10);
    });

    it('removes a rule and it stops firing', () => {
      const orch = createOrchestrator({ rules: [double], initialState: { a: 0, b: 0 } });

      expect(orch.removeRule(double)).toBe(true);
      expect(orch.removeRule(double)).toBe(false);
      expect(orch.dispatchEdit('a', 5, { a: 0, b: 0 }).state.b).toBe(0);
    });

    it('rejects a rule that would take a path another rule owns, and keeps the old set', () => {
      const orch = createOrchestrator({ rules: [double], initialState: { a: 0, b: 0 } });
      const rival = createRule<State>({
        name: 'rival',
        deps: ['a'],
        writes: ['b'],
        compute: (s) => ({ b: s.a * 3 }),
      });

      expect(() => orch.addRule(rival)).toThrow(/both write "b"/);
      expect(orch.getRules()).toEqual([double]);
    });

    it('treats two rules with identical names as distinct', () => {
      const calls: string[] = [];
      const a = createRule<State>({
        name: 'dup',
        deps: ['a'],
        writes: [],
        compute: () => {
          calls.push('a');
        },
      });
      const b = createRule<State>({
        name: 'dup',
        deps: ['a'],
        writes: [],
        compute: () => {
          calls.push('b');
        },
      });

      const orch = createOrchestrator({ rules: [a, b], initialState: { a: 0, b: 0 } });
      orch.dispatchEdit('a', 1, { a: 0, b: 0 });
      expect(calls.sort()).toEqual(['a', 'b']);
    });
  });

  describe('middleware', () => {
    type State = { a: number; b: number };
    const double = createRule<State>({
      name: 'double',
      deps: ['a'],
      writes: ['b'],
      compute: (s) => ({ b: s.a * 2 }),
    });

    it('calls onBeforeDispatch / onPatch / onAfterDispatch in order', () => {
      const calls: string[] = [];
      const patches: PatchInfo[] = [];
      const mw: Middleware<State> = {
        onBeforeDispatch: () => calls.push('before'),
        onPatch: (info) => {
          calls.push(`patch:${info.path}`);
          patches.push(info);
        },
        onAfterDispatch: () => calls.push('after'),
      };
      const orch = createOrchestrator({
        rules: [double],
        initialState: { a: 0, b: 0 },
        middleware: [mw],
      });

      orch.dispatchEdit('a', 5, { a: 0, b: 0 });

      expect(calls).toEqual(['before', 'patch:a', 'patch:b', 'after']);
      expect(patches[1]).toEqual({ rule: 'double', path: 'b', prev: 0, next: 10 });
    });

    it('runs multiple middleware in registration order', () => {
      const calls: string[] = [];
      const mw1: Middleware<State> = { onBeforeDispatch: () => calls.push('m1') };
      const mw2: Middleware<State> = { onBeforeDispatch: () => calls.push('m2') };
      const orch = createOrchestrator<State>({
        rules: [],
        initialState: { a: 0, b: 0 },
        middleware: [mw1, mw2],
      });

      orch.dispatchEdit('a', 1, { a: 0, b: 0 });
      expect(calls).toEqual(['m1', 'm2']);
    });
  });

  describe('subscribe', () => {
    type State = { a: number; b: number; nested: { x: number } };
    const initial: State = { a: 0, b: 0, nested: { x: 0 } };
    const double = createRule<State>({
      name: 'double',
      deps: ['a'],
      writes: ['b'],
      compute: (s) => ({ b: s.a * 2 }),
    });

    it('notifies when subscribed path changes', () => {
      const cb = vi.fn();
      const orch = createOrchestrator({ rules: [double], initialState: initial });

      orch.subscribe('b', cb);
      orch.dispatchEdit('a', 5, initial);
      expect(cb).toHaveBeenCalledWith({ path: 'b', value: 10 });
    });

    it('does not notify when value is unchanged', () => {
      const cb = vi.fn();
      const orch = createOrchestrator<State>({ rules: [], initialState: initial });

      orch.subscribe('b', cb);
      orch.dispatchEdit('a', 5, initial);
      expect(cb).not.toHaveBeenCalled();
    });

    it('unsubscribe stops further notifications', () => {
      const cb = vi.fn();
      const orch = createOrchestrator({ rules: [double], initialState: initial });

      const unsub = orch.subscribe('b', cb);
      orch.dispatchEdit('a', 5, initial);
      unsub();
      orch.dispatchEdit('a', 6, { ...initial, a: 5, b: 10 });
      expect(cb).toHaveBeenCalledTimes(1);
    });

    it('notifies subscriber on ancestor path when a descendant changes', () => {
      const cb = vi.fn();
      const orch = createOrchestrator<State>({ rules: [], initialState: initial });

      orch.subscribe('nested', cb);
      orch.dispatchEdit('nested.x', 42, initial);
      expect(cb).toHaveBeenCalledWith({ path: 'nested', value: { x: 42 } });
    });
  });

  describe('onRuleError', () => {
    type State = { a: number; b: number; c: number };

    it('reports a throwing rule and still runs the others', () => {
      const onRuleError = vi.fn();
      const boom = createRule<State>({
        name: 'boom',
        deps: ['a'],
        writes: ['b'],
        compute: () => {
          throw new Error('boom');
        },
      });
      const ok = createRule<State>({
        name: 'ok',
        deps: ['a'],
        writes: ['c'],
        compute: (s) => ({ c: s.a }),
      });
      const orch = createOrchestrator({
        rules: [boom, ok],
        initialState: { a: 0, b: 0, c: 0 },
        onRuleError,
      });

      const { state } = orch.dispatchEdit('a', 1, { a: 0, b: 0, c: 0 });

      expect(state).toEqual({ a: 1, b: 0, c: 1 });
      expect(onRuleError).toHaveBeenCalledWith(
        expect.objectContaining({ ruleName: 'boom', phase: 'dispatch' })
      );
    });

    it('reports and drops a write outside the declared paths', () => {
      const onRuleError = vi.fn();
      const stray = createRule<State>({
        name: 'stray',
        deps: ['a'],
        writes: ['b'],
        compute: (s) => ({ b: s.a, c: s.a }),
      });
      const orch = createOrchestrator({
        rules: [stray],
        initialState: { a: 0, b: 0, c: 0 },
        onRuleError,
      });

      const { state } = orch.dispatchEdit('a', 1, { a: 0, b: 0, c: 0 });

      expect(state).toEqual({ a: 1, b: 1, c: 0 });
      expect(onRuleError).toHaveBeenCalledWith({
        ruleName: 'stray',
        phase: 'undeclared-write',
        path: 'c',
      });
    });
  });
});
