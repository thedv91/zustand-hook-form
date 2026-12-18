# Core API (`zustand-hook-form`)

## Contents

- Typed hooks
- FormProvider and stores
- Reading hooks
- Writing: the form API
- Submit
- Field arrays
- Meta: typed UI state next to the values
- A store outside the tree, middleware, slices

## Typed hooks

The context hooks are generic (`useFieldValue<T, P>(path)`), so call sites would repeat the form
type. Create typed hooks once per form type and import those instead:

```ts
import { createTypedFormHooks } from 'zustand-hook-form';

export const {
  useController: useOrderController,
  useFieldArray: useOrderFieldArray,
  useFieldValue: useOrderFieldValue,
  useFormApi: useOrderFormApi,
} = createTypedFormHooks<Order, OrderMeta>();
// useOrderFieldValue('lines.0.qty') is typed: a wrong path is a compile error.
```

Take the hooks out of the returned object and call them by name, never as
`orderForm.useFieldValue(…)`. ESLint's `react-hooks/rules-of-hooks` treats `x.useY()` as a hook
only when `x` starts with a capital letter, as in `React.useState`, so a call through a
lower-case object inside a condition or a loop goes unreported. Hooks used in one file can keep
their names; rename the ones you export per form (`useOrderFieldValue`), so an auto-import does
not pick the generic hook of the same name, which loses the form type and one file can read two forms.

The returned hooks read the store from the nearest `<FormProvider>`. `bindFormHooks(store)`
returns the same set bound to one store, with no provider needed. Call it once, where the store
is created, and export its hooks by name
(`export const { useFieldValue: useRouteFieldValue } = bindFormHooks(routeStore)`); called
inside a component it builds new hook functions on every render.

## FormProvider and stores

```tsx
<FormProvider<Order> defaultValues={emptyOrder} defaultMeta={{ mode: 'edit' }} deriver={orderCascade}>
  …
</FormProvider>
```

It creates the store once on mount. Later changes to `defaultValues`, `defaultMeta` or
`deriver` are ignored: load new data with `reset` or `replaceValues`. Pass `store={store}`
instead to publish a store created elsewhere.

## Reading hooks

Each re-renders only when what it selects changes.

| Hook | Returns |
| --- | --- |
| `useFieldValue(path)` | the value at `path` |
| `useFieldValues([a, b])` | a tuple of values, compared item by item |
| `useFieldState(path)` | `{ error, invalid, touched, dirty }`; `invalid` includes errors below `path` |
| `useController(path)` | `{ value, onChange(value), onBlur(), error, invalid, touched, dirty }` for a controlled input |
| `useFormMetadata(select, eq?)` | a selection of `{ errors, touched, dirty, isDirty, isSubmitting, isSubmitted, isSubmitSuccessful, submitCount }` |
| `useFormMeta(select, eq?)` | a selection of `meta` |
| `useFormSelector(select, eq?)` | any selection of the whole store state, like Zustand's `useStore` but compared field by field |

Select the narrowest thing: `useFormMetadata((m) => m.isSubmitting)` re-renders on submit
changes only, `useFormMetadata((m) => m)` on everything. The three selector hooks compare the
selection field by field by default (arrays and plain objects; a Date or Map is compared by
reference), so `(s) => ({ a: s.values.a, b: s.values.b })` is fine; a field
built on every call (`s.values.lines.map(...)`) never compares equal and throws "Maximum update
depth exceeded", so select it apart or pass an equality function as the second argument.

## Writing: the form API

`useFormApi()` returns the actions plus `store`, `getState`, `subscribe` and
`subscribeField(path, (value, prev) => …)`. Its identity is stable, and reading it does not
subscribe the component to anything, so handlers can use it freely.

| Action | Use it for |
| --- | --- |
| `setValue(path, value, { shouldTouch?, shouldDirty?, meta?, derive? })` | one field; `shouldDirty: false` matters only with `dirtyTracking: 'edits'` |
| `setValues({ 'a': 1, 'b.c': 2 }, { meta?, derive?, shouldDirty? })` | several paths in one commit |
| `updateValue(path, draft => { … }, opts)` | an Immer recipe on a sub-tree; untouched descendants keep their reference |
| `replaceValues(values, { meta?, derive? })` | load a server result; `defaultValues` stays the baseline; clears errors |
| `reset(nextDefaults?, { defaultMeta?, keepDefaultValues?, keepDirtyValues?, keepErrors?, keepTouched?, keepSubmitCount?, keepIsSubmitted? })` | new baseline (after save, another record); `keepDirtyValues` keeps the value of every dirty path, for a refetch that lands while the user edits; with `dirtyTracking: 'edits'` the edit rules re-run over the kept edits |
| `resetField(path, { defaultValue?, keepError?, keepTouched? })` | one field back to its default, or a new default |
| `setFieldDefault(path, value)` | fill a field that is still `undefined`, as if the defaults held it |
| `setError(path, error)`, `setErrors(map)`, `clearErrors(path \| paths?)` | errors are flat, keyed by path: `{ 'lines.0.qty': { type, message } }` |
| `setTouched(path, value?)`, `handleBlur(path)` | touched flags |
| `setMeta(meta => next)` | UI state, see Meta |
| `getValues()`, `getFieldValue(path)`, `getFieldState(path)`, `getMeta()` | reads inside handlers, no subscription |

`derive` controls the cascade for a write: `'edit'` (default: the write is the user's own edit and
is protected from rules), `'notify'` (re-run dependent rules without protecting the written
path; field arrays use it), `'none'` (write without rules). `replaceValues` takes
`derive: false` to skip the load rules.

## Submit

```tsx
const api = useFormApi<Order>();
const submit = useFormSubmit<Order>({
  // optional; returning values hands onValid exactly what was validated
  resolver: async (values) => ({ values, errors: await validate(values) }),
  onValid: async (checked) => {
    const saved = await saveOrder(checked);
    if (api.getValues() !== checked) return; // edited or reloaded meanwhile: keep what is there
    api.reset(saved);
  },
  onInvalid: (errors) => focusFirst(errors),
});

return <form onSubmit={submit}>…</form>; // the callback calls preventDefault on the event
```

With zod, `useZodSubmit(schema, { onValid, onInvalid })` from `zustand-hook-form/zod` parses
once and hands `onValid` the parsed output (transforms applied). `useZodValidation(schema)`
returns a function that validates now, writes the errors and returns whether the form is valid.

A newer submit, `reset` or `replaceValues` makes a running submit stale: its errors are not
written and `onValid` does not run. An `onValid` that has started is not cancelled, so it
compares the values with what it sent before writing, as above (`docs/recipes/stale-submit.md`).
`useZodSubmit` hands `onValid` the parsed output, a new object, so there take
`const sent = api.getValues()` at the start of `onValid` and compare with that.
`reset` and `replaceValues` also clear `isSubmitting`; after a newer submit it stays true until
that one ends. Writing a custom submit? Follow the same shape:
`const token = beginSubmit()` → await → `if (!isCurrentSubmitToken(token)) return` → write →
`endSubmit(token, { successful })` in `finally`.

## Field arrays

```tsx
const { fields, append, remove, move } = useOrderFieldArray('lines');
return fields.map((field, i) => <LineRow key={field.id} index={i} onRemove={() => remove(i)} />);
```

Methods: `append`, `prepend`, `insert`, `remove`, `swap`, `move`, `update` (replaces a row,
keeps its id), `replace`. Use `field.id` as the React key, never the index. Each row component
reads its own paths (`lines.${i}.qty`), so editing one row does not re-render the others; an
unchanged row keeps its `field` object, so `memo` row components skip renders. Errors and touched
flags move with their rows. Rules that read the array re-run after each operation and may fill
fields of a new row.

## Meta: typed UI state next to the values

`meta` holds state that belongs to the form but is not a value: which section is open, a
recalculation in flight, server warnings. It is never dirty, never validated, and both `reset` and
`replaceValues` restore `defaultMeta`: to keep UI state across a server load, pass the `meta`
option, `replaceValues(next, { meta: (defaults) => ({ ...defaults, openSection: current.openSection }) })`;
the updater receives `defaultMeta`, not the current meta. Write it with `setMeta`, or in the same commit as a value with the
`meta` option of `setValue`/`setValues`/`replaceValues`. Prefer it over `useState` in the form
root when several components read it.

## A store outside the tree, middleware, slices

- `createFormStore<T, M>({ defaultValues, defaultMeta?, deriver?, dirtyTracking? })` returns a vanilla Zustand
  store. Use it when the draft outlives the form component or is read elsewhere (a map, a side
  panel, another route). Pass it to `<FormProvider store>`, `useForm({ store })` or
  `bindFormHooks(store)`; read it outside React with `store.getState()` and `store.subscribe`.
- `dirtyTracking: 'edits'` marks only the paths an action writes, never the ones the deriver
  writes, as react-hook-form's `dirtyFields` does. Use it when the deriver can rewrite loaded
  values (rounding, a fresher rate), so an edit typed back still leaves the form clean. A write
  the user did not make (a value fetched for their pick, a refresh) passes `shouldDirty: false`.
- Middleware: `createFormStore(options, (creator) => devtools(creator, { name: 'order' }))`.
  With `persist`, persist `values`, `defaultValues` and `dirty` together (`partialize`), or the
  restored form reports wrong dirty state. Rehydration and devtools time travel write through
  `setState` and bypass the form's actions; that is the only accepted exception to rule 1.
- A form inside an existing feature store: `createFormSlice<T, M, 'draft'>('draft', options)(set, get)`
  inside the store creator, then `formSliceApi(store, 'draft')` for the hooks. Other slices
  change the draft through `get().draft.setValue(…)` and friends, never with `set({ draft: … })`.
  Prefer a store of its own unless other slices must read the draft in the same update.
