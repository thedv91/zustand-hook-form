# Derive fields from other fields

The line total follows the quantity and the rate. The discount follows 5% of the total, until the user types an amount of their own; after that it stays.

## With react-hook-form

```tsx
const [quantity, rate, total] = useWatch({ control, name: ['quantity', 'rate', 'total'] });
const discountTyped = useRef(false);

useEffect(() => setValue('total', quantity * rate), [quantity, rate]);
useEffect(() => {
  if (!discountTyped.current) setValue('discount', total * 0.05);
}, [total]);
```

Each effect runs after a render, so one keystroke renders the total a step late and the discount another step later. The "did the user type it" flag is state of its own, which every load and reset has to clear.

## Recipe

```tsx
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
```

## What you get

- The edit, the total and the discount land in one store update, so each reader renders once.
- A discount the user typed stays when the quantity changes later: the rule writes only while
  the discount still holds the value the rule wrote last (`prev`).
- Rules run in dependency order. `discount` reads `total`, which `line-total` writes, so it
  runs after it within the same update.

## Watch out

- List every path a rule reads in `deps`; a missing one means the rule does not run when that
  field changes. `collectUndeclaredReads(rule, state)` from `zustand-hook-form/cascade` finds
  them in a test.
- Loads (`defaultValues`, `reset`, `replaceValues`) run only rules marked `runOnLoad: true`. A
  total the server computed is trusted as loaded.
- The `prev` comparison works because the rule wrote exactly `total * 0.05`. For rounded money,
  compare with the same rounding function the rule writes with.
- A discount the user types that equals 5% of the current total looks like the rule's own value,
  so the next quantity change replaces it. Keep a touched flag in meta when that matters.

The recipe runs in [`tests/recipes/derived-fields.test.tsx`](https://github.com/thedv91/zustand-hook-form/blob/main/tests/recipes/derived-fields.test.tsx), which checks each point under "What you get".
