# zustand-hook-form

React forms whose state lives in a Zustand store. Each field subscribes to its own path, so a
keystroke re-renders the field and the components that read it, and nothing else. On top of that
core sit a react-hook-form compatible API for migration and declarative cascade rules for fields
that follow other fields.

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

## When it helps

react-hook-form is fast for forms where each input owns its value. It gets harder when:

- one edit derives many other fields, and `useEffect` + `setValue` chains render several times
  and show half-updated values in between;
- a server calculation returns the whole draft, and every result goes through `reset` or a long
  run of `setValue` calls;
- panels, maps or other routes outside the form tree need the same draft;
- `watch()` in the form root re-renders the whole form on every keystroke.

Here the draft is a Zustand store: readable and writable from anywhere, written in one commit per
action, and subscribed to by path.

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
