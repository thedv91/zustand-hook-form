import { FormProvider, createTypedFormHooks } from 'zustand-hook-form';
import { cascade, createRule } from 'zustand-hook-form/cascade';

export type QuoteItem = { name: string; qty: number; price: number };
export type Quote = { customer: string; items: QuoteItem[]; shipping: number; grandTotal: number };

const grandTotal = createRule<Quote>({
  name: 'grand-total',
  deps: ['items', 'shipping'],
  writes: ['grandTotal'],
  compute: (q) => ({
    grandTotal: q.items.reduce((sum, item) => sum + item.qty * item.price, 0) + q.shipping,
  }),
});

export const quoteCascade = cascade([grandTotal]);

const { useController, useFieldValue, useFormMetadata } = createTypedFormHooks<Quote>();

export function QuoteForm({ initial }: { initial: Quote }) {
  return (
    <FormProvider<Quote> defaultValues={initial} deriver={quoteCascade}>
      <CustomerField />
      <ShippingField />
      <GrandTotal />
      <DirtyBadge />
    </FormProvider>
  );
}

function CustomerField() {
  const { value, onChange, onBlur } = useController('customer');
  return <input value={value} onChange={(e) => onChange(e.target.value)} onBlur={onBlur} />;
}

function ShippingField() {
  const { value, onChange, onBlur } = useController('shipping');
  return (
    <input
      type="number"
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
      onBlur={onBlur}
    />
  );
}

function GrandTotal() {
  return <output>{useFieldValue('grandTotal')}</output>;
}

function DirtyBadge() {
  const isDirty = useFormMetadata((m) => m.isDirty);
  return isDirty ? <span>Unsaved changes</span> : null;
}
