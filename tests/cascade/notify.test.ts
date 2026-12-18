import { cascade, createOrchestrator, createRule } from '../../src/cascade';

type Fee = { rate?: number; total?: number };
type S = { baseAmount: number; fees: Fee[]; sumTotals?: number };

// Whole-array row-map rule (the canonical "Array row-map" recipe): derives each
// row's `total` from its rate and the shared baseAmount, writing back the array.
const feeTotalsRule = createRule<S>({
  name: 'fee-totals',
  deps: ['fees', 'baseAmount'],
  writes: ['fees'],
  compute: (s) => ({
    fees: s.fees.map((c) => ({ ...c, total: (c.rate ?? 0) * (s.baseAmount ?? 0) })),
  }),
});

// Aggregate rule that writes OUTSIDE the array.
const sumTotalsRule = createRule<S>({
  name: 'sum-totals',
  deps: ['fees'],
  writes: ['sumTotals'],
  compute: (s) => ({ sumTotals: s.fees.reduce((acc, c) => acc + (c.total ?? 0), 0) }),
});

const initialState: S = { baseAmount: 10, fees: [] };

describe('NOTIFY event', () => {
  it('fires array-derivation rules on the notified path WITHOUT protecting its descendants', () => {
    const orch = createOrchestrator<S>({ rules: [feeTotalsRule], initialState });
    const state: S = { baseAmount: 10, fees: [{ rate: 2, total: 0 }] };

    const { state: next } = orch.dispatch({ kind: 'NOTIFY', paths: ['fees'] }, state);

    expect(next.fees[0].total).toBe(20);
  });

  it('USER_EDIT on the same array root DOES block the descendant write (contrast)', () => {
    const orch = createOrchestrator<S>({ rules: [feeTotalsRule], initialState });
    const state: S = { baseAmount: 10, fees: [{ rate: 2, total: 0 }] };

    // Editing the array root claims ownership, so the row-map rule is suppressed.
    const { state: next } = orch.dispatchEdit('fees', state.fees, state);

    expect(next.fees[0].total).toBe(0);
  });

  it('runs a row-map rule that reads its own output exactly once', () => {
    let runs = 0;
    const counting = createRule<S>({
      name: 'counting',
      deps: ['fees'],
      writes: ['fees'],
      compute: (s) => {
        runs++;
        return { fees: s.fees.map((c) => ({ ...c, total: (c.rate ?? 0) * 10 })) };
      },
    });
    const orch = createOrchestrator<S>({ rules: [counting], initialState });
    const state: S = { baseAmount: 10, fees: [{ rate: 2, total: 0 }] };

    const { state: next } = orch.dispatch({ kind: 'NOTIFY', paths: ['fees'] }, state);
    expect(next.fees[0].total).toBe(20);
    expect(runs).toBe(1);
  });

  it('cascades transitively to aggregate rules that read the recomputed rows', () => {
    const orch = createOrchestrator<S>({
      rules: [feeTotalsRule, sumTotalsRule],
      initialState,
    });
    const state: S = { baseAmount: 10, fees: [{ rate: 2 }, { rate: 3 }] };

    const { state: next } = orch.dispatch({ kind: 'NOTIFY', paths: ['fees'] }, state);

    expect(next.fees.map((c) => c.total)).toEqual([20, 30]);
    expect(next.sumTotals).toBe(50);
  });

  it('the form deriver returns the derived writes of a notify', () => {
    const deriver = cascade<S>([feeTotalsRule]);
    const state: S = { baseAmount: 10, fees: [{ rate: 4, total: 0 }] };

    expect(deriver.onNotify(['fees'], state)).toEqual([
      { path: 'fees', value: [{ rate: 4, total: 40 }] },
    ]);
  });

  it('the form deriver returns no writes for an empty path list', () => {
    const deriver = cascade<S>([feeTotalsRule]);
    expect(deriver.onNotify([], initialState)).toEqual([]);
  });
});
