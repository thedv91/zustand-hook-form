import { act, renderHook } from '@testing-library/react';
import { FormProvider, createFormStore } from 'zustand-hook-form';

// recipe:start (docs/recipes/server-recalculation.md shows this block; tests/recipes/docs-match.test.ts keeps them equal)
import { createTypedFormHooks } from 'zustand-hook-form';

type Rental = { quantity: number; rate: number; days: number; total: number; notes: string };
type RentalMeta = { calculating: boolean };

const { useFormApi } = createTypedFormHooks<Rental, RentalMeta>();

export function useRecalculate(calculate: (input: Rental) => Promise<Rental>) {
  const api = useFormApi();
  return async () => {
    const sent = api.getValues();
    api.setMeta((m) => ({ ...m, calculating: true }));
    try {
      const result = await calculate(sent);
      // Values are immutable, so a new object means the user edited while the request ran.
      // Keep that edit: the request it triggers brings the next result.
      if (api.getValues() !== sent) return;
      api.replaceValues(result);
    } finally {
      api.setMeta((m) => ({ ...m, calculating: false }));
    }
  };
}
// recipe:end

describe('recipe: server recalculation', () => {
  type Rental = { quantity: number; rate: number; days: number; total: number; notes: string };
  const saved: Rental = { quantity: 10, rate: 5, days: 2, total: 50, notes: '' };

  function setup() {
    const store = createFormStore<Rental, { calculating: boolean }>({
      defaultValues: saved,
      defaultMeta: { calculating: false },
    });
    let answer!: (result: Rental) => void;
    const calculate = vi.fn(() => new Promise<Rental>((resolve) => (answer = resolve)));
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <FormProvider store={store}>{children}</FormProvider>
    );
    const { result } = renderHook(() => useRecalculate(calculate), { wrapper });
    return { store, calculate, recalculate: result.current, answer: (r: Rental) => answer(r) };
  }

  it('writes the result over the form and keeps the saved baseline', async () => {
    const { store, recalculate, answer } = setup();
    act(() => store.getState().setValue('quantity', 20));
    let running!: Promise<void>;
    act(() => void (running = recalculate()));
    expect(store.getState().meta.calculating).toBe(true);
    await act(async () => {
      answer({ ...store.getState().values, total: 100, days: 3 });
      await running;
    });
    expect(store.getState().values).toEqual({
      quantity: 20,
      rate: 5,
      days: 3,
      total: 100,
      notes: '',
    });
    expect(store.getState().defaultValues).toEqual(saved);
    expect(store.getState().dirty).toEqual({ quantity: true, days: true, total: true });
    expect(store.getState().meta.calculating).toBe(false);
  });

  it('drops a result when the user typed while the request ran', async () => {
    const { store, recalculate, answer } = setup();
    let running!: Promise<void>;
    act(() => void (running = recalculate()));
    act(() => store.getState().setValue('quantity', 30));
    await act(async () => {
      answer({ ...saved, total: 999 });
      await running;
    });
    expect(store.getState().values.total).toBe(50);
    expect(store.getState().values.quantity).toBe(30);
    expect(store.getState().meta.calculating).toBe(false);
  });
});
