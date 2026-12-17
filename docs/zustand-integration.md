# Zustand integration

## Middleware: `createFormStore(options, enhance)`

`enhance` wraps the form's state creator in Zustand middleware:

```ts
import { devtools, persist } from 'zustand/middleware';

const orderForm = createFormStore<Order>({ defaultValues }, (creator) =>
  devtools(creator, { name: 'order-form' })
);
```

The form's actions remain the only code that writes form state. Two middleware features write
around them, and need care:

- **`persist` rehydration** merges stored state straight into the store. Persist `values`,
  `defaultValues` and `dirty` together, or the dirty set stops matching the values:

  ```ts
  persist(creator, {
    name: 'order-draft',
    partialize: (s) => ({ values: s.values, defaultValues: s.defaultValues, dirty: s.dirty }),
  });
  ```

  Cascade rules do not run on rehydration; the stored values are taken as they are.
- **devtools time travel** (jump, import) replaces state the same way. Use it for inspection;
  the dirty set and errors restored with it are only as consistent as the snapshot.

Labels in devtools show as anonymous: the form calls `set` without an action name.

## A form inside a feature store: `createFormSlice`

Use it when a feature store already exists and the form draft must live inside it, next to other
slices that read it:

```ts
const useCheckoutStore = create<CheckoutState>()((set, get) => ({
  ...createCartSlice(set, get),
  ...createFormSlice<CheckoutDraft, Meta, 'draft'>('draft', { defaultValues, deriver })(set, get),
}));

const draftForm = formSliceApi<CheckoutDraft, Meta, 'draft'>(useCheckoutStore, 'draft');

<FormProvider store={draftForm}>…</FormProvider>   // or bindFormHooks(draftForm), useForm({ store: draftForm })
```

`formSliceApi` gives a form-store view of the slice: its listeners fire only when the slice
changes, so form readers ignore writes to the rest of the feature store.

**Write the slice only through its actions**: `get().draft.setValue(…)`, `setValues`,
`replaceValues`, `reset`. Never `set({ draft: { ...draft, values } })` and never an Immer
recipe on `draft.values`. A direct write skips the dirty set, the cascade deriver and the
submit token, so `isDirty`, derived fields and in-flight submits stop matching the values.
Other slices that need to change the draft call the same actions.

A form store of its own (`createFormStore`) is the default. Reach for a slice only when other
slices must read the draft inside the same store update.
