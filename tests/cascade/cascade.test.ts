import { vi } from 'vitest';
import { createOrchestrator } from '../../src/cascade/orchestrator';
import { createRule } from '../../src/cascade/rule';

describe('cascade orchestrator', () => {
  describe('1. simple derivation', () => {
    type State = { quantity: number; unitPrice: number; lineTotal: number };

    const initial: State = { quantity: 0, unitPrice: 0, lineTotal: 0 };

    const lineTotal = createRule<State>({
      name: 'line-total',
      deps: ['quantity', 'unitPrice'],
      writes: ['lineTotal'],
      compute: (s) => ({ lineTotal: s.quantity * s.unitPrice }),
    });

    it('updates lineTotal when quantity changes', () => {
      const orch = createOrchestrator({ rules: [lineTotal], initialState: initial });
      const { state } = orch.dispatch(
        { kind: 'USER_EDIT', path: 'quantity', value: 100 },
        { ...initial, unitPrice: 5 },
      );
      expect(state.lineTotal).toBe(500);
    });

    it('exposes declared dependencies and writes', () => {
      const orch = createOrchestrator({ rules: [lineTotal], initialState: initial });
      expect(orch.getDeps(lineTotal).sort()).toEqual(['quantity', 'unitPrice']);
      expect(orch.getWrites(lineTotal)).toEqual(['lineTotal']);
    });

    it('does not fire when an unrelated field changes', () => {
      type ExtendedState = State & { comment: string };
      const extInitial: ExtendedState = { ...initial, comment: '' };

      const orch = createOrchestrator({ rules: [lineTotal], initialState: extInitial });
      const { state, writers } = orch.dispatch(
        { kind: 'USER_EDIT', path: 'comment', value: 'hi' },
        extInitial,
      );
      expect(state.lineTotal).toBe(0);
      expect(writers).toEqual({ comment: '__user__' });
    });
  });

  describe('2. idempotency gate', () => {
    type State = { a: number; b: number };

    it('drops writes equal to the current value', () => {
      const passthrough = createRule<State>({
        name: 'mirror',
        deps: ['a'],
        writes: ['b'],
        compute: (s) => ({ b: s.a }),
      });
      const orch = createOrchestrator({ rules: [passthrough], initialState: { a: 0, b: 0 } });
      const { state, writers } = orch.dispatch(
        { kind: 'USER_EDIT', path: 'a', value: 5 },
        { a: 0, b: 5 },
      );
      expect(state.b).toBe(5);
      expect(writers.b).toBeUndefined();
    });
  });

  describe('3. cascade chain A -> B -> C', () => {
    type State = { a: number; b: number; c: number };

    const aToB = createRule<State>({
      name: 'a-to-b',
      deps: ['a'],
      writes: ['b'],
      compute: (s) => ({ b: s.a * 2 }),
    });
    const bToC = createRule<State>({
      name: 'b-to-c',
      deps: ['b'],
      writes: ['c'],
      compute: (s) => ({ c: s.b + 10 }),
    });

    it('propagates transitively in one dispatch, whatever the registration order', () => {
      const orch = createOrchestrator({ rules: [bToC, aToB], initialState: { a: 0, b: 0, c: 0 } });
      const { state } = orch.dispatch(
        { kind: 'USER_EDIT', path: 'a', value: 3 },
        { a: 0, b: 0, c: 0 },
      );
      expect(state).toEqual({ a: 3, b: 6, c: 16 });
      expect(orch.getRules().map((r) => r.name)).toEqual(['a-to-b', 'b-to-c']);
    });
  });

  describe('4. one owner per path', () => {
    type State = { source: string; target: string };

    it('rejects two rules that write the same path when the orchestrator is created', () => {
      const first = createRule<State>({
        name: 'first',
        deps: ['source'],
        writes: ['target'],
        compute: (s) => ({ target: `FIRST:${s.source}` }),
      });
      const second = createRule<State>({
        name: 'second',
        deps: ['source'],
        writes: ['target'],
        compute: (s) => ({ target: `SECOND:${s.source}` }),
      });

      expect(() =>
        createOrchestrator({ rules: [first, second], initialState: { source: '', target: '' } }),
      ).toThrow(/"first" and "second" both write "target"/);
    });
  });

  describe('5. user edit wins inside its own dispatch', () => {
    type State = { quantity: number; unitPrice: number; lineTotal: number };

    it('protects user-edited path from derivation overwrite', () => {
      const totalFromQty = createRule<State>({
        name: 'total-from-qty',
        deps: ['quantity', 'lineTotal'],
        writes: ['lineTotal'],
        compute: (s) => ({ lineTotal: s.quantity * 10 }),
      });
      const orch = createOrchestrator({
        rules: [totalFromQty],
        initialState: { quantity: 0, unitPrice: 0, lineTotal: 0 },
      });

      const { state, writers } = orch.dispatch(
        { kind: 'USER_EDIT', path: 'lineTotal', value: 999 },
        { quantity: 5, unitPrice: 0, lineTotal: 0 },
      );
      expect(state.lineTotal).toBe(999);
      expect(writers.lineTotal).toBe('__user__');
    });
  });

  describe('6. LOAD event does NOT fire derivations', () => {
    type State = { a: number; b: number };

    it('skips derivation rules on LOAD', () => {
      const derive = createRule<State>({
        name: 'derive',
        deps: ['a'],
        writes: ['b'],
        compute: (s) => ({ b: s.a * 100 }),
      });
      const orch = createOrchestrator({ rules: [derive], initialState: { a: 0, b: 0 } });

      const { state } = orch.dispatch({ kind: 'LOAD', values: { a: 3, b: 42 } }, { a: 0, b: 0 });
      expect(state).toEqual({ a: 3, b: 42 });
    });

    it('runs rules flagged runOnLoad', () => {
      const derive = createRule<State>({
        name: 'derive',
        runOnLoad: true,
        deps: ['a'],
        writes: ['b'],
        compute: (s) => ({ b: s.a * 100 }),
      });
      const orch = createOrchestrator({ rules: [derive], initialState: { a: 0, b: 0 } });

      const { state } = orch.dispatch({ kind: 'LOAD', values: { a: 3, b: 42 } }, { a: 0, b: 0 });
      expect(state.b).toBe(300);
    });
  });

  describe('7. cycles are rejected when the orchestrator is created', () => {
    type State = { a: number; b: number; c: number };

    it('names the rules in the cycle', () => {
      const seed = createRule<State>({
        name: 'seed',
        deps: ['a'],
        writes: ['b'],
        compute: (s) => ({ b: s.a + 1 }),
      });
      const bToC = createRule<State>({
        name: 'b-to-c',
        deps: ['b'],
        writes: ['c'],
        compute: (s) => ({ c: s.b + 1 }),
      });
      const cToB = createRule<State>({
        name: 'c-to-b',
        deps: ['c'],
        writes: ['b'],
        compute: (s) => ({ b: s.c + 1 }),
      });

      expect(() =>
        createOrchestrator({ rules: [seed, bToC, cToB], initialState: { a: 0, b: 0, c: 0 } }),
      ).toThrow(/both write "b"/);

      expect(() =>
        createOrchestrator({ rules: [bToC, cToB], initialState: { a: 0, b: 0, c: 0 } }),
      ).toThrow(/cycle: "b-to-c", "c-to-b"/);
    });

    it('allows a rule to read its own output', () => {
      const rows = createRule<{ items: number[] }>({
        name: 'clamp',
        deps: ['items'],
        writes: ['items'],
        compute: (s) => ({ items: s.items.map((x) => Math.min(x, 10)) }),
      });
      const orch = createOrchestrator({ rules: [rows], initialState: { items: [] } });
      const { state } = orch.dispatch({ kind: 'NOTIFY', paths: ['items'] }, { items: [5, 50] });
      expect(state.items).toEqual([5, 10]);
    });
  });

  describe('8. nested path and array dependencies', () => {
    type Fee = { id: string; rate: number; total: number };
    type State = { baseAmount: number; fees: Fee[]; sumFees: number };

    it('recomputes when a row field changes', () => {
      const total = createRule<State>({
        name: 'sum-fees',
        deps: ['fees', 'baseAmount'],
        writes: ['sumFees'],
        compute: (s) => ({
          sumFees: s.fees.reduce((acc, c) => acc + c.rate * s.baseAmount, 0),
        }),
      });
      const initial: State = {
        baseAmount: 100,
        fees: [
          { id: 'a', rate: 0.1, total: 0 },
          { id: 'b', rate: 0.2, total: 0 },
        ],
        sumFees: 0,
      };
      const orch = createOrchestrator({ rules: [total], initialState: initial });

      const { state } = orch.dispatch(
        { kind: 'USER_EDIT', path: 'fees.0.rate', value: 0.5 },
        initial,
      );
      expect(state.sumFees).toBe(70);
    });
  });

  describe('9. conditional rule (early return)', () => {
    type State = { isDraft: boolean; portsCount: number; quantities: number[] };

    const regenerate = createRule<State>({
      name: 'regenerate-quantities',
      deps: ['portsCount', 'isDraft'],
      writes: ['quantities'],
      compute: (s) => {
        if (!s.isDraft) return;
        return { quantities: Array.from({ length: s.portsCount }, () => 0) };
      },
    });

    it('skips when rule returns undefined', () => {
      const initial: State = { isDraft: false, portsCount: 2, quantities: [1, 2] };
      const orch = createOrchestrator({ rules: [regenerate], initialState: initial });

      const { state } = orch.dispatch({ kind: 'USER_EDIT', path: 'portsCount', value: 5 }, initial);
      expect(state.quantities).toEqual([1, 2]);
    });

    it('fires when condition passes', () => {
      const initial: State = { isDraft: true, portsCount: 2, quantities: [1, 2] };
      const orch = createOrchestrator({ rules: [regenerate], initialState: initial });

      const { state } = orch.dispatch({ kind: 'USER_EDIT', path: 'portsCount', value: 4 }, initial);
      expect(state.quantities).toEqual([0, 0, 0, 0]);
    });
  });

  describe('10. prev state — user override survives customer change', () => {
    type Delivery = { id: string; type: string; recipientId: string | null };
    type State = { customerId: string; delivery: Delivery };

    const propagateCustomer = createRule<State>({
      name: 'propagate-customer',
      deps: ['customerId', 'delivery'],
      writes: ['delivery'],
      compute: (s, { prev }) => {
        const c = s.delivery;
        if (c.type !== 'HOME') return;
        if (c.recipientId && c.recipientId !== prev.customerId) return;
        return { delivery: { ...c, recipientId: s.customerId } };
      },
    });

    it('auto-updates delivery.recipientId when it still held the old customer', () => {
      const prev: State = {
        customerId: 'C1',
        delivery: { id: 'x', type: 'HOME', recipientId: 'C1' },
      };
      const orch = createOrchestrator({ rules: [propagateCustomer], initialState: prev });

      const { state } = orch.dispatch({ kind: 'USER_EDIT', path: 'customerId', value: 'C2' }, prev);
      expect(state.delivery.recipientId).toBe('C2');
    });

    it('preserves manual override (BP differs from prev customer)', () => {
      const prev: State = {
        customerId: 'C1',
        delivery: { id: 'x', type: 'HOME', recipientId: 'MANUAL_PICK' },
      };
      const orch = createOrchestrator({ rules: [propagateCustomer], initialState: prev });

      const { state } = orch.dispatch({ kind: 'USER_EDIT', path: 'customerId', value: 'C2' }, prev);
      expect(state.delivery.recipientId).toBe('MANUAL_PICK');
    });
  });
});
