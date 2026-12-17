import { fireEvent, render, screen } from '@testing-library/react';
import { createFormStore } from 'zustand-hook-form';

// recipe:start (docs/recipes/derived-fields.md shows this block; tests/recipes/docs-match.test.ts keeps them equal)
import { FormProvider, createTypedFormHooks } from 'zustand-hook-form';
import { cascade, createRule } from 'zustand-hook-form/cascade';

type Freight = { quantity: number; rate: number; total: number; commission: number };

const freightTotal = createRule<Freight>({
  name: 'freight-total',
  deps: ['quantity', 'rate'],
  writes: ['total'],
  compute: (s) => ({ total: s.quantity * s.rate }),
});

// The commission follows 5% of the total until the user types an amount of their own.
const commission = createRule<Freight>({
  name: 'commission',
  deps: ['total'],
  writes: ['commission'],
  compute: (s, { prev }) =>
    prev.commission === prev.total * 0.05 ? { commission: s.total * 0.05 } : undefined,
});

// Built once, at module level: rule order, one owner per path and cycles are checked here.
export const freightCascade = cascade([freightTotal, commission]);

const freightForm = createTypedFormHooks<Freight>();

function NumberField({ name }: { name: 'quantity' | 'rate' | 'commission' }) {
  const { value, onChange } = freightForm.useController(name);
  return (
    <input aria-label={name} value={value} onChange={(e) => onChange(Number(e.target.value))} />
  );
}

function Total() {
  return <output aria-label="total">{freightForm.useFieldValue('total')}</output>;
}

export function FreightForm() {
  return (
    <FormProvider<Freight>
      defaultValues={{ quantity: 0, rate: 12, total: 0, commission: 0 }}
      deriver={freightCascade}
    >
      <NumberField name="quantity" />
      <NumberField name="rate" />
      <NumberField name="commission" />
      <Total />
    </FormProvider>
  );
}
// recipe:end

describe('recipe: derived fields', () => {
  it('writes the total and the commission with the edit', () => {
    render(<FreightForm />);
    fireEvent.change(screen.getByLabelText('quantity'), { target: { value: '10' } });
    expect(screen.getByLabelText('total').textContent).toBe('120');
    expect((screen.getByLabelText('commission') as HTMLInputElement).value).toBe('6');
  });

  it('keeps a commission the user typed', () => {
    render(<FreightForm />);
    fireEvent.change(screen.getByLabelText('quantity'), { target: { value: '10' } });
    fireEvent.change(screen.getByLabelText('commission'), { target: { value: '50' } });
    fireEvent.change(screen.getByLabelText('quantity'), { target: { value: '20' } });
    expect(screen.getByLabelText('total').textContent).toBe('240');
    expect((screen.getByLabelText('commission') as HTMLInputElement).value).toBe('50');
  });

  it('commits the edit and both derived fields in one store update', () => {
    const store = createFormStore<{
      quantity: number;
      rate: number;
      total: number;
      commission: number;
    }>({
      defaultValues: { quantity: 0, rate: 12, total: 0, commission: 0 },
      deriver: freightCascade,
    });
    const listener = vi.fn();
    store.subscribe(listener);
    store.getState().setValue('quantity', 10);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(store.getState().values).toEqual({ quantity: 10, rate: 12, total: 120, commission: 6 });
  });
});
