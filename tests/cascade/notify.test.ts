import { cascade, createOrchestrator, createRule } from '../../src/cascade';

type Commission = { rate?: number; total?: number };
type S = { baseAmount: number; commissions: Commission[]; sumTotals?: number };

// Whole-array row-map rule (the canonical "Array row-map" recipe): derives each
// row's `total` from its rate and the shared baseAmount, writing back the array.
const commissionTotalsRule = createRule<S>({
  name: 'commission-totals',
  deps: ['commissions', 'baseAmount'],
  writes: ['commissions'],
  compute: (s) => ({
    commissions: s.commissions.map((c) => ({ ...c, total: (c.rate ?? 0) * (s.baseAmount ?? 0) })),
  }),
});

// Aggregate rule that writes OUTSIDE the array.
const sumTotalsRule = createRule<S>({
  name: 'sum-totals',
  deps: ['commissions'],
  writes: ['sumTotals'],
  compute: (s) => ({ sumTotals: s.commissions.reduce((acc, c) => acc + (c.total ?? 0), 0) }),
});

const initialState: S = { baseAmount: 10, commissions: [] };

describe('NOTIFY event', () => {
  it('fires array-derivation rules on the notified path WITHOUT protecting its descendants', () => {
    const orch = createOrchestrator<S>({ rules: [commissionTotalsRule], initialState });
    const state: S = { baseAmount: 10, commissions: [{ rate: 2, total: 0 }] };

    const { state: next } = orch.dispatch({ kind: 'NOTIFY', paths: ['commissions'] }, state);

    expect(next.commissions[0].total).toBe(20);
  });

  it('USER_EDIT on the same array root DOES block the descendant write (contrast)', () => {
    const orch = createOrchestrator<S>({ rules: [commissionTotalsRule], initialState });
    const state: S = { baseAmount: 10, commissions: [{ rate: 2, total: 0 }] };

    // Editing the array root claims ownership, so the row-map rule is suppressed.
    const { state: next } = orch.dispatchEdit('commissions', state.commissions, state);

    expect(next.commissions[0].total).toBe(0);
  });

  it('runs a row-map rule that reads its own output exactly once', () => {
    let runs = 0;
    const counting = createRule<S>({
      name: 'counting',
      deps: ['commissions'],
      writes: ['commissions'],
      compute: (s) => {
        runs++;
        return { commissions: s.commissions.map((c) => ({ ...c, total: (c.rate ?? 0) * 10 })) };
      },
    });
    const orch = createOrchestrator<S>({ rules: [counting], initialState });
    const state: S = { baseAmount: 10, commissions: [{ rate: 2, total: 0 }] };

    const { state: next } = orch.dispatch({ kind: 'NOTIFY', paths: ['commissions'] }, state);
    expect(next.commissions[0].total).toBe(20);
    expect(runs).toBe(1);
  });

  it('cascades transitively to aggregate rules that read the recomputed rows', () => {
    const orch = createOrchestrator<S>({
      rules: [commissionTotalsRule, sumTotalsRule],
      initialState,
    });
    const state: S = { baseAmount: 10, commissions: [{ rate: 2 }, { rate: 3 }] };

    const { state: next } = orch.dispatch({ kind: 'NOTIFY', paths: ['commissions'] }, state);

    expect(next.commissions.map((c) => c.total)).toEqual([20, 30]);
    expect(next.sumTotals).toBe(50);
  });

  it('the form deriver returns the derived writes of a notify', () => {
    const deriver = cascade<S>([commissionTotalsRule]);
    const state: S = { baseAmount: 10, commissions: [{ rate: 4, total: 0 }] };

    expect(deriver.onNotify(['commissions'], state)).toEqual([
      { path: 'commissions', value: [{ rate: 4, total: 40 }] },
    ]);
  });

  it('the form deriver returns no writes for an empty path list', () => {
    const deriver = cascade<S>([commissionTotalsRule]);
    expect(deriver.onNotify([], initialState)).toEqual([]);
  });
});
