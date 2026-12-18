# Keep UI state next to the values

The order form has an open section and a list of warnings from the server. Both belong to the form, but they are not values: they are never dirty and never submitted.

## With react-hook-form

```tsx
function OrderForm() {
  const form = useForm<Order>({ defaultValues });
  const [openSection, setOpenSection] = useState<'items' | 'payment'>('items');
  const [warnings, setWarnings] = useState<string[]>([]);
  // ...passed down as props or through a second context
}
```

`useState` in the form root re-renders the whole form when the section changes, and `formState` has no place for state of the form that is not a value.

## Recipe

```tsx
import { FormProvider, createTypedFormHooks } from 'zustand-hook-form';

type Order = { customer: string; notes: string };
type OrderMeta = { openSection: 'items' | 'payment'; warnings: string[] };

const { useFormApi, useFormMeta } = createTypedFormHooks<Order, OrderMeta>();

export function SectionTabs() {
  const open = useFormMeta((m) => m.openSection);
  const api = useFormApi();
  return (['items', 'payment'] as const).map((section) => (
    <button
      key={section}
      aria-pressed={open === section}
      onClick={() => api.setMeta((m) => ({ ...m, openSection: section }))}
    >
      {section}
    </button>
  ));
}

export function Warnings() {
  const warnings = useFormMeta((m) => m.warnings);
  return warnings.map((warning) => <p key={warning}>{warning}</p>);
}

// A load restores defaultMeta; carry over what should survive it, in the same commit.
export function useLoadOrder() {
  const api = useFormApi();
  return (order: Order, warnings: string[]) =>
    api.replaceValues(order, {
      meta: (defaults) => ({ ...defaults, openSection: api.getMeta().openSection, warnings }),
    });
}

export function OrderForm({ order, children }: { order: Order; children: React.ReactNode }) {
  return (
    <FormProvider<Order, OrderMeta>
      defaultValues={order}
      defaultMeta={{ openSection: 'items', warnings: [] }}
    >
      {children}
    </FormProvider>
  );
}
```

## What you get

- `setMeta` switches the section without marking the form dirty.
- Only components that select `openSection` re-render; `Warnings` does not.
- A server load can keep the open section and take the new warnings in the same commit as the
  values.

## Watch out

- `reset` and `replaceValues` restore `defaultMeta`. The `meta` updater receives `defaultMeta`,
  not the current meta, so read what should survive with `api.getMeta()`, as the recipe does.
- Keep in `meta` only what several components read. State one component owns stays in that
  component.

The recipe runs in [`tests/recipes/form-ui-state.test.tsx`](https://github.com/thedv91/zustand-hook-form/blob/main/tests/recipes/form-ui-state.test.tsx), which checks each point under "What you get".
