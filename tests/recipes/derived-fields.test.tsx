import { fireEvent, render, screen } from '@testing-library/react';
import { createFormStore } from 'zustand-hook-form';

// recipe:start (docs/recipes/derived-fields.md shows this block; tests/recipes/docs-match.test.ts keeps them equal)
import { FormProvider, createTypedFormHooks } from 'zustand-hook-form';
import { cascade, createRule } from 'zustand-hook-form/cascade';

type LineItem = { quantity: number; rate: number; total: number; discount: number };

const lineTotal = createRule<LineItem>({
  name: 'line-total',
  deps: ['quantity', 'rate'],
  writes: ['total'],
  compute: (s) => ({ total: s.quantity * s.rate }),
});

// The discount follows 5% of the total until the user types an amount of their own.
const discount = createRule<LineItem>({
  name: 'discount',
  deps: ['total'],
  writes: ['discount'],
  compute: (s, { prev }) =>
    prev.discount === prev.total * 0.05 ? { discount: s.total * 0.05 } : undefined,
});

// Built once, at module level: rule order, one owner per path and cycles are checked here.
export const lineItemCascade = cascade([lineTotal, discount]);

const { useController, useFieldValue } = createTypedFormHooks<LineItem>();

function NumberField({ name }: { name: 'quantity' | 'rate' | 'discount' }) {
  const { value, onChange } = useController(name);
  return (
    <input aria-label={name} value={value} onChange={(e) => onChange(Number(e.target.value))} />
  );
}

function Total() {
  return <output aria-label="total">{useFieldValue('total')}</output>;
}

export function LineItemForm() {
  return (
    <FormProvider<LineItem>
      defaultValues={{ quantity: 0, rate: 12, total: 0, discount: 0 }}
      deriver={lineItemCascade}
    >
      <NumberField name="quantity" />
      <NumberField name="rate" />
      <NumberField name="discount" />
      <Total />
    </FormProvider>
  );
}
// recipe:end

describe('recipe: derived fields', () => {
  it('writes the total and the discount with the edit', () => {
    render(<LineItemForm />);
    fireEvent.change(screen.getByLabelText('quantity'), { target: { value: '10' } });
    expect(screen.getByLabelText('total').textContent).toBe('120');
    expect((screen.getByLabelText('discount') as HTMLInputElement).value).toBe('6');
  });

  it('keeps a discount the user typed', () => {
    render(<LineItemForm />);
    fireEvent.change(screen.getByLabelText('quantity'), { target: { value: '10' } });
    fireEvent.change(screen.getByLabelText('discount'), { target: { value: '50' } });
    fireEvent.change(screen.getByLabelText('quantity'), { target: { value: '20' } });
    expect(screen.getByLabelText('total').textContent).toBe('240');
    expect((screen.getByLabelText('discount') as HTMLInputElement).value).toBe('50');
  });

  it('commits the edit and both derived fields in one store update', () => {
    const store = createFormStore<{
      quantity: number;
      rate: number;
      total: number;
      discount: number;
    }>({
      defaultValues: { quantity: 0, rate: 12, total: 0, discount: 0 },
      deriver: lineItemCascade,
    });
    const listener = vi.fn();
    store.subscribe(listener);
    store.getState().setValue('quantity', 10);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(store.getState().values).toEqual({ quantity: 10, rate: 12, total: 120, discount: 6 });
  });
});
