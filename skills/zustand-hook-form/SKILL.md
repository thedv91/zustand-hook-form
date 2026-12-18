---
name: zustand-hook-form
description: Write, review and migrate React forms built on zustand-hook-form, a form library whose state lives in a Zustand store (core selector hooks, a react-hook-form compatible `/compat` entry, declarative `/cascade` rules for derived fields, and a `/zod` adapter). Use this skill whenever code imports `zustand-hook-form` or any of its subpaths, when the user asks to build a form, add a field, compute one field from others, validate with zod, share a form draft with components outside the form, or load a server result into a form in a project that depends on zustand-hook-form, and whenever the user wants to migrate react-hook-form code (useForm, Controller, useWatch, useFieldArray, watch/setValue chains) to it, even if they only say "move this form off RHF" or "this form re-renders too much".
---

# zustand-hook-form

A form is a vanilla Zustand store holding `values`, `defaultValues`, `errors`, `touched`,
`dirty`, `meta` and submit flags. Components subscribe to the paths they read, so typing in one
field re-renders that field and its readers only. Every action is one commit: an edit, the fields
derived from it, dirty and meta reach subscribers together.

Check the installed version first (`node_modules/zustand-hook-form/package.json`). The type
declarations in `node_modules/zustand-hook-form/dist/*.d.ts` are the source of truth when this
skill and the code disagree, and the package ships its docs in `node_modules/zustand-hook-form/docs/`.

## Pick the entry point

| The job | Use |
| --- | --- |
| Migrating an existing react-hook-form form, or a team that knows react-hook-form | `zustand-hook-form/compat`: same names and signatures |
| A new large form, many fields read in many places, or a hot path found during migration | the core hooks from `zustand-hook-form` |
| A field computed from other fields | a rule from `zustand-hook-form/cascade`, passed as `deriver` |
| zod validation | `zodResolver` (compat) or `useZodSubmit` (core) from `zustand-hook-form/zod` |
| The draft read or written outside the form tree, or kept across routes | `createFormStore` + `<FormProvider store>` or `bindFormHooks(store)` |

Both layers share one store: `<FormProvider {...methods}>` from `/compat` also feeds the core
hooks, so a migrated form can move component by component.

Read the reference that matches the task before writing code:

- `references/core-api.md`: every core hook and store action with its signature, field arrays,
  meta, typed hooks, stores outside React, middleware and slices.
- `references/migrating-from-react-hook-form.md`: the migration procedure, the one-to-one
  mapping, and the behaviours that differ from react-hook-form.
- `references/cascade.md`: writing rules, ownership, field arrays, testing rules.
- `node_modules/zustand-hook-form/docs/recipes/`: tested solutions to common problems: derived
  fields, render isolation, a server recalculation, a draft shared outside the form, batch
  writes, a slow submit, UI state in `meta`, and a generated type that nests itself. Start from
  the matching recipe when the task is one of these.

## Rules that keep a form correct

These follow from how the store works. Breaking one compiles fine and fails at runtime, so check
each in code you write or review.

1. **Write only through the form's actions** (`setValue`, `setValues`, `updateValue`,
   `replaceValues`, `reset`, `resetField`, `setError`, `setMeta`, or the compat methods). A
   direct `store.setState` or an Immer recipe on `values` skips dirty tracking, the cascade and
   the submit token, so `isDirty`, derived fields and in-flight submits stop matching the values.
2. **Derive fields with a cascade rule, not an effect.** `useEffect(() => setValue('total', a * b),
   [a, b])` renders twice, shows the stale total for a frame and can loop. A rule commits the
   total with the edit that caused it. The same goes for `watch`/`subscribe` callbacks that end
   in `setValue`.
3. **Subscribe where the value is shown.** Read a value in the leaf component that renders it
   (`useFieldValue`, `useWatch`, `useController`), not in the form root: a read in the root
   re-renders the whole form on every change of that value. Avoid `watch()` in the `useForm`
   host for the same reason; use `getValues()` inside event handlers.
4. **Load a server result with `replaceValues`, a new baseline with `reset`.** `replaceValues(next)`
   keeps `defaultValues`, so dirty still means "differs from what was loaded". `reset(next)`
   makes `next` the new baseline (after a save, or when another record opens).
5. **Batch related writes.** `setValues({ a, b, c })` is one commit and one render per reader;
   three `setValue` calls are three.
6. **Dirty means "differs from the default", compared deeply.** Typing a value back makes the
   field clean, and a field set by a rule or `setValue` is dirty when it differs. When the
   deriver can rewrite loaded values (a server that rounds, a fresher rate), create the store
   with `dirtyTracking: 'edits'`: only the paths actions write are marked, and a write the user
   did not make passes `shouldDirty: false`. Do not add other flags around dirty.
7. **Values are frozen.** Plain objects and arrays from `defaultValues` are copied and frozen;
   class instances (dayjs, File, Map) are kept by reference. Mutating a value read from the store
   throws in strict mode; write a new value through an action or use `updateValue` with a recipe.
8. **Hooks are client code.** In the Next.js App Router, the component that renders
   `<FormProvider>` or calls `useForm` lives in a `'use client'` file. `/cascade` rules have no
   React imports and can be shared with server code.

## Building a new form

1. Define the value type and `defaultValues` with every field present (`''`, `0`, `[]`, `null`),
   so dirty comparison and typed paths see the full shape.
2. Put derived fields in cascade rules and build the deriver once at module level:
   `export const orderCascade = cascade([totalRule])`. Building it validates ownership and cycles.
3. Choose the layer (table above). For core, create typed hooks once per form type, at module
   level: `const { useController, useFieldValue, useFormApi, useFormSubmit } = createTypedFormHooks<Order>()`.
   Call them by name, never through the returned object (`orderForm.useFieldValue`):
   rules-of-hooks skips a call through a lower-case object. Rename exported ones per form
   (`useOrderFieldValue`); see `references/core-api.md`, "Typed hooks".
   Call `bindFormHooks(store)` once too, next to `createFormStore`, and take its hooks out the same
   way (`export const { useFieldValue: useRouteFieldValue } = bindFormHooks(routeStore)`); never
   call it inside a component:
   a hook taken from a value built during render is a new function each render, which breaks
   the Rules of React and makes the React Compiler skip the component.
4. Render `<FormProvider<Order> defaultValues={…} deriver={orderCascade}>` (core) or
   `useForm<Order>({ defaultValues, resolver, deriver })` (compat).
5. Write one small component per field or group, each reading only its own paths.
6. Submit with `useFormSubmit` / `useZodSubmit` (core) or `handleSubmit` (compat). The core
   callback goes straight to `<form onSubmit={submit}>`: it calls `preventDefault` on the event.
   Both ignore a result that a newer submit, `reset` or `replaceValues` has made stale.
7. Add `data-testid` or labels the project's tests use, and test through the DOM.

## Migrating react-hook-form code

Follow `references/migrating-from-react-hook-form.md`. In short: switch the imports to
`/compat` and `/zod` first and get the tests green with no other change; then replace
`useEffect` + `setValue` derivations with cascade rules, move `watch()` reads to `useWatch` in
leaf components, and move hot paths to the core hooks. Check the "What differs" table for each
API the form uses before claiming the behaviour is unchanged.

## Before calling the work done

- Typecheck: paths are typed (`FieldPath<T>`), so a wrong field name is a type error. Do not
  silence one with `as never` or `as any`; fix the path or the value type.
- No `useEffect` ends in `setValue`, no `store.setState` in application code, no `watch()` in a
  form root.
- Run the tests that render the form. When a test asserts on a value that changes one tick
  later (async submit, validation), wait with `findBy…` / `waitFor` or `await act(async () => …)`.
