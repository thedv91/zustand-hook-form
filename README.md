# zustand-hook-form

React forms whose state lives in a Zustand store, with react-hook-form's API for migration.

## Why this exists

react-hook-form is the default choice for React forms, and for most forms it is the right one.
This library comes from a large business application whose forms outgrew it. One entered value
recalculated many others, the server recalculated the whole draft and sent it back, and side
panels and other screens read the same draft. Each of those had to be built around
react-hook-form instead of with it: `useEffect` + `setValue` chains for derived fields,
`watch()` re-rendering the whole form, `reset` losing the "unsaved changes" baseline on every
recalculation, and a second store kept in sync by hand for everything outside the form.

The app ended up with its own smaller form layer: react-hook-form's ideas on a Zustand store,
with derived fields declared as rules. This package is that layer, extracted and made
compatible, so a react-hook-form codebase can move to it one import at a time.

What changes compared with react-hook-form:

- **The form is a Zustand store.** Each component subscribes to the paths it shows, so a
  keystroke re-renders that field and its readers only, and code outside the form tree reads
  and writes the same store.
- **Derived fields are rules, not effects.** A cascade rule writes them in the same commit as the
  edit that caused them: one render, no intermediate values, no echo loops.
- **Migration is an import change.** `zustand-hook-form/compat` keeps react-hook-form's API;
  components then move to the core hooks where it pays off.

## Entry points

| Entry | What it gives you |
| --- | --- |
| `zustand-hook-form` | `createFormStore`, `<FormProvider>`, selector hooks (`useFieldValue`, `useController`, `useFormApi` …), `useFieldArray`, `createFormSlice` |
| `zustand-hook-form/compat` | `useForm`, `Controller`, `useController`, `useWatch`, `useFormState`, `useFieldArray`, `FormProvider`, `useFormContext` with react-hook-form's signatures |
| `zustand-hook-form/cascade` | `createRule` and `cascade(rules)`: derived fields committed with the edit that caused them |
| `zustand-hook-form/zod` | `zodResolver` for `/compat`, `useZodSubmit` and `useZodValidation` for the core hooks |

## Install

```bash
npm install zustand-hook-form zustand
# pnpm add zustand-hook-form zustand
```

Peer dependencies: `react` ≥ 18.2 and `zustand` ≥ 4.5. `zod` is optional and is not imported;
the `/zod` entry works with zod 3 and 4.

The hooks and providers are client code. In the Next.js App Router, render `<FormProvider>` and
call `useForm` from a file marked `'use client'`, as with react-hook-form. The `/cascade` entry
has no React imports and also runs on the server.

An [agent skill](skills/zustand-hook-form/SKILL.md) ships with the package for coding agents
that write or migrate forms with it. For Claude Code, copy it into the project:

```bash
mkdir -p .claude/skills && cp -R node_modules/zustand-hook-form/skills/zustand-hook-form .claude/skills/
```

## Where react-hook-form gets in the way

Each problem below, what it costs with react-hook-form, and what this library does instead:

| Problem in react-hook-form | What happens | Here |
| --- | --- | --- |
| A field derived from others needs `useEffect` + `setValue` | Each hop of the chain is another render, users see half-updated totals, and effects need guards against echo loops | A cascade rule writes the derived fields in the same commit as the edit: one render, order and cycles checked once when the rules are built, and the value the user just typed is never overwritten |
| `watch()` in the form root | The whole form re-renders whenever a watched value changes (every keystroke for `watch()` with no argument), and the React Compiler skips a component that calls `watch()` | Each component subscribes to the paths it shows (`useFieldValue('total')`), so a keystroke re-renders that field and its readers only |
| A server recalculation returns the whole draft | `reset(result)` moves the dirty baseline, so "unsaved changes" is lost; `setValue` per field notifies every subscriber once per field | `replaceValues(result)` writes everything in one commit and keeps `defaultValues` as the baseline |
| Panels, maps or other routes need the draft | Context everywhere, or a copy in another store kept in sync by hand | The form is a Zustand store: `createFormStore` outside React, `bindFormHooks(store)` without a provider, `store.getState()` and `store.subscribe` anywhere, devtools and persist middleware, or a slice of an existing store |
| Several fields change together | `setValue` ×N notifies N times | `setValues({ a, b, c })` and `updateValue` (an Immer recipe) commit once |
| A generated API type nests itself, such as a tree whose items hold `children` of their own type | Path types stop where the type repeats, so `items.0.children.0.name` is not a valid field name, and the form ends up holding a flattened copy that has to be mapped back onto the server object before saving | Paths follow the nesting for up to seven segments, array indices included (`children.0.children.0.children.0.label`), through optional and nullable arrays, so the form can hold the object the server sent, every field included, and `useFieldArray` works on the nested rows |
| A slow submit finishes after the form was reset or reloaded | Its errors and flags land on the new data | A newer submit, `reset` or `replaceValues` makes the running one stale: its errors are not written and `onValid` does not run |
| UI state that belongs to the form (an open section, a recalculation in flight, server warnings) | `useState` in the root re-renders the form, and `formState` has no place for it | Typed `meta` next to the values, never dirty and never validated, read with `useFormMeta` |

Each row has a worked recipe with the react-hook-form version next to it and a test behind it:
[docs/recipes](docs/recipes/README.md).

## Features

- **Path subscriptions.** `useFieldValue`, `useFieldValues`, `useFieldState`, `useController`
  and `useFormSelector` re-render only when what they read changes. Values are frozen and share
  every untouched sub-tree with the defaults, so unchanged paths keep their identity.
- **One commit per action.** Every write updates values, dirty state, derived fields and meta in a
  single store update.
- **Cascade rules** (`/cascade`). Declared `deps` and `writes`, one owning rule per path,
  dependency order, cycle detection, protection of the user's own edit, and `runOnLoad` for
  values the server does not send. The engine has no React imports and runs on the server too.
- **Dirty like react-hook-form.** A field is dirty while it differs from its default, compared
  deeply; typing the default back makes it clean.
- **Race-safe submit.** `useFormSubmit` and `useZodSubmit` return a handler for
  `<form onSubmit>`, and drop results that a newer submit, `reset` or `replaceValues` has made
  stale.
- **Field arrays** with stable row ids. A row that did not change keeps its `field` object, so
  memoized row components skip renders.
- **Typed paths.** `createTypedFormHooks<T>()` makes a wrong field name a compile error. Paths
  are typed up to seven segments deep, array indices included, follow a type that nests itself,
  and resolve through optional and nullable objects and arrays, the way generated API types
  declare them. As in react-hook-form, a value read through a container that may be missing is
  typed as the leaf type, without `undefined`.
- **Zustand integration.** `createFormStore` with a middleware enhancer, `bindFormHooks`, and
  `createFormSlice` for a form inside a feature store.
- **react-hook-form compatible API** (`/compat`): `useForm`, `register`, `Controller`,
  `useWatch`, `useFormState`, `useFieldArray`, `FormProvider`, `useFormContext`, and
  resolvers from `@hookform/resolvers`.
- **zod** (`/zod`): `zodResolver`, `useZodSubmit` and `useZodValidation`, for zod 3 and 4.
- **Agent skill.** A skill for coding agents ships in the package (see Install).
- React 18 and 19, zustand 4.5 and 5, ESM and CommonJS, TypeScript types for every entry.

## When to stay on react-hook-form

- The form is small and its fields do not depend on each other. Selector subscriptions and
  cascade rules buy little there.
- The form relies on behaviour `/compat` does not reproduce: `isValid` computed eagerly,
  `shouldUnregister`, `reset` with `keepValues` or `keepDirty`, `delayError`, native
  validation. The full list is in
  [docs/migrating-from-react-hook-form.md](docs/migrating-from-react-hook-form.md#what-differs).
- Bundle size matters more than the problems above: this library depends on `zustand` and
  `immer`.

## Quick start: react-hook-form API

```tsx
import { useForm, Controller } from 'zustand-hook-form/compat';
import { zodResolver } from 'zustand-hook-form/zod';

function ProfileForm() {
  const { register, control, handleSubmit, formState } = useForm<Profile>({
    defaultValues: { name: '', city: '' },
    resolver: zodResolver(profileSchema),
  });
  return (
    <form onSubmit={handleSubmit(save)}>
      <input {...register('name')} />
      <Controller control={control} name="city" render={({ field }) => <CitySelect {...field} />} />
      {formState.errors.name?.message}
    </form>
  );
}
```

Migration steps and the differences from react-hook-form: [docs/migrating-from-react-hook-form.md](docs/migrating-from-react-hook-form.md).

## Quick start: core hooks

```tsx
import { FormProvider, createTypedFormHooks } from 'zustand-hook-form';

const { useController, useFieldValue, useFormApi, useFormSubmit } = createTypedFormHooks<Order>();

function OrderForm() {
  return (
    <FormProvider<Order> defaultValues={emptyOrder} deriver={orderCascade}>
      <QuantityField />
      <FreightTotal />
      <SaveButton />
    </FormProvider>
  );
}

function QuantityField() {
  const { value, onChange, onBlur, error } = useController('quantity');
  return <input value={value} onChange={(e) => onChange(Number(e.target.value))} onBlur={onBlur} />;
}

function FreightTotal() {
  return <span>{useFieldValue('freightTotal')}</span>; // re-renders when freightTotal changes
}
```

Writes go through `useFormApi()`: `setValue`, `setValues` (several fields in one commit),
`updateValue` (an Immer recipe on a sub-tree), `replaceValues` (load a server result and keep the
baseline), `reset`, `resetField`, `setError`, `setMeta`.

## Cascade rules

```ts
import { cascade, createRule } from 'zustand-hook-form/cascade';

const freightTotal = createRule<Order>({
  name: 'freight-total',
  deps: ['quantity', 'freightRate'],
  writes: ['freightTotal'],
  compute: (s) => ({ freightTotal: s.quantity * s.freightRate }),
});

export const orderCascade = cascade([freightTotal]); // build once: order, ownership and cycles are checked here
```

Every path has one owning rule, rules run in dependency order, each affected rule runs once per
edit, and the value the user just typed is never overwritten. The store commits the edit and the
derived fields together: one notify, one render per subscriber. Rules marked `runOnLoad` also run
on `defaultValues`, `reset` and `replaceValues`.

## Using Zustand directly

- **A store outside React.** `createFormStore(options)` returns a vanilla Zustand store. Pass it to
  `<FormProvider store={store}>` or `useForm({ store })`, or call `bindFormHooks(store)` to get
  hooks that need no provider.
- **Middleware.** `createFormStore(options, (creator) => devtools(creator, { name: 'order' }))`.
- **A form inside a feature store.** `createFormSlice('draft', options)` and `formSliceApi(store, 'draft')`.

Rules and caveats for all three: [docs/zustand-integration.md](docs/zustand-integration.md).

## Dirty state

A field is dirty when its value differs from its default, compared deeply (`Date` and dayjs by
`valueOf()`). Typing a value back to the default makes it clean again. `values` and
`defaultValues` share every sub-tree that has not been written, so the comparison stops early.

## Development

```bash
pnpm typecheck   # src, then tests
pnpm test        # vitest
pnpm build       # tsup: ESM + CJS + .d.ts for every entry
```

CI runs the tests against React 18 and 19, zustand 4.5 and 5, and zod 3 and 4.
Design decisions and trade-offs: [docs/design.md](docs/design.md).

## License

MIT
