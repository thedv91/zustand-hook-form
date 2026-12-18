import { act, renderHook } from '@testing-library/react';
import { FormProvider, createFormStore } from 'zustand-hook-form';
import { cascade, createRule } from 'zustand-hook-form/cascade';

// recipe:start (docs/recipes/batch-writes.md shows this block; tests/recipes/docs-match.test.ts keeps them equal)
import { createTypedFormHooks } from 'zustand-hook-form';

type Customer = { id: string; name: string; street: string; city: string };
type Line = { position: number; product: string };
type Booking = {
  customerId: string;
  customerName: string;
  address: { street: string; city: string };
  lines: Line[];
};

const { useFormApi } = createTypedFormHooks<Booking>();

export function useBookingActions() {
  const api = useFormApi();
  return {
    // One commit: every subscriber hears once, and the rules run once over all four fields.
    pickCustomer: (customer: Customer) =>
      api.setValues({
        customerId: customer.id,
        customerName: customer.name,
        'address.street': customer.street,
        'address.city': customer.city,
      }),
    // An Immer recipe on one sub-tree: rows keep their objects, so memoized rows skip rendering.
    sortLines: () =>
      api.updateValue('lines', (lines) => {
        lines.sort((a, b) => a.position - b.position);
      }),
  };
}
// recipe:end

describe('recipe: several fields in one write', () => {
  type Booking = {
    customerId: string;
    customerName: string;
    address: { street: string; city: string };
    lines: { position: number; product: string }[];
  };
  const empty: Booking = {
    customerId: '',
    customerName: '',
    address: { street: '', city: '' },
    lines: [
      { position: 2, product: 'pipes' },
      { position: 1, product: 'steel' },
    ],
  };

  function setup() {
    const ruleRuns = vi.fn();
    const label = createRule<Booking>({
      name: 'label',
      deps: ['customerName', 'address'],
      writes: ['customerId'],
      compute: () => void ruleRuns(),
    });
    const store = createFormStore<Booking>({ defaultValues: empty, deriver: cascade([label]) });
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <FormProvider store={store}>{children}</FormProvider>
    );
    const { result } = renderHook(() => useBookingActions(), { wrapper });
    return { store, ruleRuns, actions: result.current };
  }

  it('picking a customer is one store update and one rule run', () => {
    const { store, ruleRuns, actions } = setup();
    const listener = vi.fn();
    store.subscribe(listener);
    act(() =>
      actions.pickCustomer({ id: 'p1', name: 'ACME', street: 'Main 1', city: 'Springfield' }),
    );
    expect(listener).toHaveBeenCalledTimes(1);
    expect(ruleRuns).toHaveBeenCalledTimes(1);
    expect(store.getState().values.address).toEqual({ street: 'Main 1', city: 'Springfield' });
  });

  it('sorting keeps every row object', () => {
    const { store, actions } = setup();
    const [pipes, steel] = store.getState().values.lines;
    act(() => actions.sortLines());
    const sorted = store.getState().values.lines;
    expect(sorted[0]).toBe(steel);
    expect(sorted[1]).toBe(pipes);
  });
});
