import { createFormStore } from '../../src';
import { cascade, createRule } from '../../src/cascade';

type Row = { qty: number; price: number; total?: number };
type Order = {
  qty: number;
  rate: number;
  shipping: number;
  rows: Row[];
  rowsTotal: number;
  note: string;
};

const shippingRule = createRule<Order>({
  name: 'shipping',
  deps: ['qty', 'rate'],
  writes: ['shipping'],
  compute: (s) => ({ shipping: s.qty * s.rate }),
});

const rowTotalsRule = createRule<Order>({
  name: 'row-totals',
  deps: ['rows'],
  writes: ['rows'],
  compute: (s) => ({ rows: s.rows.map((r) => ({ ...r, total: r.qty * r.price })) }),
});

const rowsTotalRule = createRule<Order>({
  name: 'rows-total',
  deps: ['rows'],
  writes: ['rowsTotal'],
  compute: (s) => ({ rowsTotal: s.rows.reduce((sum, r) => sum + (r.total ?? 0), 0) }),
});

const defaults: Order = { qty: 2, rate: 10, shipping: 20, rows: [], rowsTotal: 0, note: '' };

const makeStore = () =>
  createFormStore<Order>({
    defaultValues: defaults,
    deriver: cascade([shippingRule, rowTotalsRule, rowsTotalRule]),
  });

describe('form store with a cascade deriver', () => {
  it('commits the edit and its derived fields in one notify', () => {
    const store = makeStore();
    const listener = vi.fn();
    store.subscribe(listener);

    store.getState().setValue('qty', 5);

    expect(store.getState().values.shipping).toBe(50);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('counts a derived field as dirty when it differs from its default', () => {
    const store = makeStore();
    store.getState().setValue('qty', 5);
    expect(store.getState().dirty).toEqual({ qty: true, shipping: true });

    store.getState().setValue('qty', 2);
    expect(store.getState().dirty).toEqual({});
  });

  it('a field-array append re-runs the rules that read the array, filling the new row', () => {
    const store = makeStore();
    store.getState().updateValue(
      'rows',
      (rows) => {
        rows.push({ qty: 3, price: 4 });
      },
      { derive: 'notify' },
    );
    expect(store.getState().values.rows).toEqual([{ qty: 3, price: 4, total: 12 }]);
    expect(store.getState().values.rowsTotal).toBe(12);
  });

  it('an edit to the whole array protects it from the row rule (edit mode)', () => {
    const store = makeStore();
    store.getState().setValue('rows', [{ qty: 3, price: 4 }]);
    expect(store.getState().values.rows).toEqual([{ qty: 3, price: 4 }]);
  });

  it('derive: none writes the value without running rules', () => {
    const store = makeStore();
    store.getState().setValue('qty', 5, { derive: 'none' });
    expect(store.getState().values.shipping).toBe(20);
  });

  it('does not run rules on load unless they opt in', () => {
    const store = createFormStore<Order>({
      defaultValues: { ...defaults, shipping: 999 },
      deriver: cascade([shippingRule]),
    });
    expect(store.getState().values.shipping).toBe(999);
  });

  it('a runOnLoad rule fills the loaded values and the form stays clean', () => {
    const loadRule = createRule<Order>({
      ...shippingRule,
      name: 'shipping-on-load',
      deps: ['qty', 'rate'],
      writes: ['shipping'],
      runOnLoad: true,
      compute: shippingRule.compute,
    });
    const store = createFormStore<Order>({
      defaultValues: { ...defaults, shipping: 0 },
      deriver: cascade([loadRule]),
    });
    expect(store.getState().values.shipping).toBe(20);
    expect(store.getState().dirty).toEqual({});
  });
});
