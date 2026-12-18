# Re-render only what changes

An order with a customer and a list of lines. Typing the customer should not re-render the lines, and editing one quantity should not re-render the customer or the line count.

## With react-hook-form

```tsx
function OrderForm({ order }: { order: Order }) {
  const { control, register, watch } = useForm<Order>({ defaultValues: order });
  const lines = watch('lines');
  const { fields } = useFieldArray({ control, name: 'lines' });
  return (
    <>
      <input {...register('customer')} />
      <p>{lines.length} lines</p>
      {fields.map((field, i) => (
        <input key={field.id} {...register(`lines.${i}.qty`, { valueAsNumber: true })} />
      ))}
    </>
  );
}
```

`watch('lines')` in the root re-renders the root, and every child that is not memoized, on each edit inside `lines`, only to show a count. The React Compiler also skips a component that calls `watch()`.

## Recipe

```tsx
import { memo } from 'react';
import { FormProvider, createTypedFormHooks } from 'zustand-hook-form';

type Line = { product: string; qty: number };
type Order = { customer: string; lines: Line[] };

const { useController, useFieldArray, useFormSelector } = createTypedFormHooks<Order>();

export function CustomerInput() {
  const { value, onChange } = useController('customer');
  return <input aria-label="customer" value={value} onChange={(e) => onChange(e.target.value)} />;
}

// Selects one number: editing a quantity changes the lines, not their count, so this skips.
export function LineCount() {
  const count = useFormSelector((s) => s.values.lines.length);
  return <p>{count} lines</p>;
}

// Each row reads its own paths; memo keeps the other rows still while one is edited.
const LineRow = memo(function LineRow({ index }: { index: number }) {
  const { value, onChange } = useController(`lines.${index}.qty`);
  return (
    <input
      aria-label={`qty ${index}`}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
    />
  );
});

export function Lines() {
  const { fields } = useFieldArray('lines');
  return fields.map((field, index) => <LineRow key={field.id} index={index} />);
}

export function OrderForm({ order }: { order: Order }) {
  return (
    <FormProvider<Order> defaultValues={order}>
      <CustomerInput />
      <LineCount />
      <Lines />
    </FormProvider>
  );
}
```

## What you get

- Typing the customer commits the customer input and nothing else.
- Editing a quantity leaves the customer input and the line count alone. `LineCount` selects a
  number, and the number does not change.
- The other rows skip rendering: an unchanged row keeps its `field` object, and the `memo` row's
  only prop is its index.

## Watch out

- Keep a row's props to its index and stable callbacks. A new object or function in its props
  each render gives `memo` nothing to skip.
- A selector that returns a new object or array is compared field by field, so it skips while
  each field keeps its reference. A field built anew on every call, such as `lines.map(...)`,
  never compares equal and throws "Maximum update depth exceeded"; select a primitive, as
  `LineCount` does, or pass an equality function as the second argument.
- Use `field.id` as the row key, never the index, or rows swap their inputs after a remove or a
  move.
- Read a value in the component that shows it. A read in the form root re-renders the whole
  tree below it, as `watch` does.

The recipe runs in [`tests/recipes/re-render-only-what-changes.test.tsx`](https://github.com/thedv91/zustand-hook-form/blob/main/tests/recipes/re-render-only-what-changes.test.tsx), which checks each point under "What you get".
