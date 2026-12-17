import { act, renderHook } from '@testing-library/react';
import { FormProvider, createFormStore } from 'zustand-hook-form';

// recipe:start (docs/recipes/server-recalculation.md shows this block; tests/recipes/docs-match.test.ts keeps them equal)
import { createTypedFormHooks } from 'zustand-hook-form';

type Estimate = { quantity: number; rate: number; days: number; total: number; remarks: string };
type EstimateMeta = { calculating: boolean };

const estimateForm = createTypedFormHooks<Estimate, EstimateMeta>();

export function useRecalculate(calculate: (input: Estimate) => Promise<Estimate>) {
  const api = estimateForm.useFormApi();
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
  type Estimate = { quantity: number; rate: number; days: number; total: number; remarks: string };
  const saved: Estimate = { quantity: 10, rate: 5, days: 2, total: 50, remarks: '' };

  function setup() {
    const store = createFormStore<Estimate, { calculating: boolean }>({
      defaultValues: saved,
      defaultMeta: { calculating: false },
    });
    let answer!: (result: Estimate) => void;
    const calculate = vi.fn(() => new Promise<Estimate>((resolve) => (answer = resolve)));
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <FormProvider store={store}>{children}</FormProvider>
    );
    const { result } = renderHook(() => useRecalculate(calculate), { wrapper });
    return { store, calculate, recalculate: result.current, answer: (r: Estimate) => answer(r) };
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
      remarks: '',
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
