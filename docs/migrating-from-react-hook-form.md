# Migrating from react-hook-form

The `zustand-hook-form/compat` entry keeps react-hook-form's names and signatures. Migrate in two
steps: switch the imports, then move the hot paths to the core hooks where it pays off.

## Step 1: switch the imports

```diff
- import { useForm, Controller, useWatch, FormProvider, useFormContext } from 'react-hook-form';
- import { zodResolver } from '@hookform/resolvers/zod';
+ import { useForm, Controller, useWatch, FormProvider, useFormContext } from 'zustand-hook-form/compat';
+ import { zodResolver } from 'zustand-hook-form/zod';
```

Resolvers from `@hookform/resolvers` also work: their nested errors are read as they are. They
import `react-hook-form` themselves, so keep it installed until you switch to
`zustand-hook-form/zod`.

### What maps one to one

| react-hook-form | compat |
| --- | --- |
| `useForm({ defaultValues, values, resolver, mode, reValidateMode, criteriaMode, context, shouldFocusError })` | same |
| async `defaultValues: () => fetch…` | same; `formState.isLoading` is true until it resolves |
| `register(name, { required, min, max, minLength, maxLength, pattern, validate, valueAsNumber, valueAsDate, setValueAs, onChange, onBlur, deps })` | same; text, number, select, textarea, checkbox (single and group), radio and file inputs |
| `handleSubmit(onValid, onInvalid)` | same; focuses the first field with an error |
| `Controller`, `useController({ name, control, rules, defaultValue })` | same: `{ field, fieldState, formState }` |
| `useWatch({ name, control, defaultValue, compute })` | same |
| `useFormState({ control, name })` | same; each key subscribes only once read |
| `useFieldArray({ control, name, keyName })` | same methods: append, prepend, insert, remove, swap, move, update, replace |
| `setValue(name, value, { shouldValidate, shouldTouch })` | same |
| `getValues`, `reset`, `resetField`, `setError`, `clearErrors`, `trigger`, `setFocus`, `getFieldState`, `unregister`, `subscribe` | same |
| `formState.errors` (nested), `dirtyFields`, `touchedFields`, `isDirty`, `isSubmitting`, `isSubmitted`, `isSubmitSuccessful`, `submitCount` | same |
| `watch('a')`, `watch(['a', 'b'])`, `watch(callback)` | same: re-renders the `useForm` host only when a watched value changes |

### What differs

| Topic | react-hook-form | compat |
| --- | --- | --- |
| `shouldDirty` | marks the field dirty only when passed | ignored by default; with `dirtyTracking: 'edits'` only `false` is read, and a write without it counts as an edit |
| A field set by a rule or `setValue` | not dirty unless `shouldDirty` | dirty when it differs from its default; with `dirtyTracking: 'edits'`, a rule's write is never dirty |
| `dirtyFields` for a row or object the defaults lack | marks each leaf (`items: [{ n: true }]`) | marks the row (`items: [true]`) |
| `formState.isValid` | resolver runs eagerly to compute it | true while no error is recorded; validation runs on submit and per `mode` |
| `isValidating`, `validatingFields`, `disabled` | tracked | always `false` / `{}` |
| `reset(values, { keepValues, keepDirty, keepDirtyValues })` | supported | `keepDirtyValues` is supported, `keepValues` and `keepDirty` are not; `keepDefaultValues`, `keepErrors`, `keepTouched`, `keepSubmitCount`, `keepIsSubmitted` are too |
| `resetField(name, { keepDirty })` | supported | not supported |
| `unregister(name)` | removes the value | keeps the value; drops the rules, errors and DOM binding |
| `shouldUnregister`, `delayError`, `shouldUseNativeValidation`, `disabled` form option | supported | not supported |
| `exact` and `disabled` in `useWatch` / `useFormState` | narrow or pause the subscription | accepted and ignored: a name also matches the paths below it, and the hook always subscribes |
| `useFieldArray` ids after `reset` / `replaceValues` / `setValue` of the whole array | regenerated | a row object that survived keeps its id; a new object takes the id of the row at its index when that row is gone, so same-length new data keeps the ids by index |
| `deps` in `register` | re-validates on change | re-validates when the field itself validates |
| Field names inside a type that nests itself (`children: Node[]`) | stop where the type repeats: `children.0.children` is not a valid name | follow the nesting for up to seven segments, array indices included |
| Values held in the form | cloned | plain objects and arrays are copied and frozen; class instances (dayjs, File, Map) are kept by reference |

## Step 2: move hot paths to the core hooks

`<FormProvider {...methods}>` from `/compat` also publishes the store to the core hooks, so a
component can switch on its own:

| compat | core | Why switch |
| --- | --- | --- |
| `useWatch({ name: 'a' })` | `useFieldValue('a')` | no `control` plumbing |
| `useFormContext().setValue` ×N | `useFormApi().setValues({ a, b, c })` | one commit, one render per reader |
| `reset(serverResult)` after a recalculation | `useFormApi().replaceValues(serverResult)` | keeps `defaultValues` as the baseline, so dirty still means "differs from what was loaded" |
| `useEffect(() => setValue('total', a * b), [a, b])` | a cascade rule | no extra render, no echo loop |
| `formState` for a custom flag | `meta` + `useFormMeta` | typed, never dirty, never validated |
| a draft shared with panels outside the form | `createFormStore` + `<FormProvider store>` / `bindFormHooks` | readers need no form context |

## Tests

Form tests that render the component and drive it through the DOM keep working. Tests that mock
`react-hook-form` need the new module path. `formState` reads lazily: read the key you assert
on inside the component under test, as with react-hook-form's proxy.
