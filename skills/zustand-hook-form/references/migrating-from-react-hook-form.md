# Migrating react-hook-form code

The authoritative list of differences ships with the package:
`node_modules/zustand-hook-form/docs/migrating-from-react-hook-form.md`. Read its "What differs"
table for every react-hook-form API the form uses.

## Procedure

Do the steps in order and run the form's tests after each one, so a failure points at one step.

1. **Switch imports, change nothing else.**

   ```diff
   - import { useForm, Controller, useWatch, useFieldArray, FormProvider, useFormContext } from 'react-hook-form';
   - import { zodResolver } from '@hookform/resolvers/zod';
   + import { useForm, Controller, useWatch, useFieldArray, FormProvider, useFormContext } from 'zustand-hook-form/compat';
   + import { zodResolver } from 'zustand-hook-form/zod';
   ```

   Types move too: `SubmitHandler`, `FieldErrors`, `Control`, `UseFormReturn`, `FieldPath`,
   `Path` and the others come from `zustand-hook-form/compat`. Resolvers from
   `@hookform/resolvers` work as they are, but they import `react-hook-form`, so keep it
   installed until every resolver uses `zustand-hook-form/zod`.

2. **Check the differences that apply.** The ones that change behaviour most often:
   - `shouldDirty` is ignored by default; dirty means "differs from the default". A field written
     by code is dirty when it differs. Code that relied on programmatic writes staying clean
     either writes the value into the defaults (`reset`, `resetField(path, { defaultValue })`)
     or creates the store with `dirtyTracking: 'edits'`, where a rule's write is never dirty and
     `setValue(path, value, { shouldDirty: false })` keeps a programmatic write clean. Compat
     `useForm` takes no such option; pass `store` built by `createFormStore`.
   - `formState.isValid` is true while no error is recorded. Validation runs on submit and, per
     `mode`, for the field that changed; nothing validates the whole form eagerly, so a required
     field nobody touched leaves `isValid` true. A submit button disabled on `!isValid` needs a
     whole-form `trigger()` (no argument) after the values load; otherwise keep it enabled and
     let submit show the errors.
   - `reset` does not support `keepValues` or `keepDirty`; `keepDirtyValues` works. To load a
     server result without moving the baseline, use `control.store.getState().replaceValues(next)`.
   - `unregister(name)` keeps the value; `shouldUnregister` is not supported.
   - Unmounted `register` and `Controller` fields are not validated, as in react-hook-form.

3. **Replace derivations with cascade rules.** Find every `useEffect` whose body calls
   `setValue`, every `watch(callback)` or `subscribe` that writes, and every `onChange` that
   computes another field. Turn each into a rule (see `cascade.md`) and pass the deriver:
   `useForm({ defaultValues, resolver, deriver: orderCascade })`. Delete the effect. If the
   effect guarded against loops or skipped the first render, the rule needs neither.

4. **Move reads out of the form root.** `watch('x')` in the component that calls `useForm`
   re-renders the whole form when `x` changes. Move each read into the component that shows it
   (`useWatch({ control, name: 'x' })`, or `useFieldValue` from the core). Reads inside handlers
   become `getValues('x')`. Read `formState` keys in the component that shows them, through
   `useFormState({ control, name })`.

5. **Move hot paths to the core hooks** where profiling or the field count says it pays.
   `<FormProvider {...methods}>` from `/compat` also feeds the core hooks, so one component
   can switch at a time:

   | compat | core |
   | --- | --- |
   | `useWatch({ name: 'a' })` | `useFieldValue('a')` |
   | several `setValue` calls | `useFormApi().setValues({ a, b, c })` |
   | `reset(serverResult)` after a recalculation | `useFormApi().replaceValues(serverResult)` |
   | `useState` in the form root for UI flags | `meta` with `useFormMeta` / `setMeta` |
   | a draft shared with panels outside the form | `createFormStore` + `useForm({ store })` + `bindFormHooks(store)` |

## Tests

Tests that render the form and drive it through the DOM keep working. Tests that mock
`react-hook-form` must mock the new module path. `formState` subscribes lazily as in
react-hook-form: read the key inside the component under test, not only in the assertion.
