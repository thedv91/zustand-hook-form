# Changelog

## Unreleased

- With `dirtyTracking: 'edits'`, `reset(next, { keepDirtyValues: true })` runs the deriver's edit
  rules again over the edits it keeps, so a field derived from an edit keeps following it instead
  of taking the value in `next`. Only the kept edits are dirty afterwards. A value written with
  `shouldDirty: false` is not kept; it takes the value in `next`.

## 0.1.4

- `createFormStore({ dirtyTracking: 'edits' })` marks only the paths that actions write, as
  react-hook-form's `dirtyFields` does. A derived write never marks a path; it only clears a mark
  it brings back to the default. `setValue`, `setValues` and `updateValue` take
  `shouldDirty: false` for a write the user did not make, and compat `setValue` passes its
  `shouldDirty` through. The default, `dirtyTracking: 'values'`, is unchanged.
- `reset(next, { keepDirtyValues: true })` takes `next` as the new baseline and keeps the value
  of every dirty path, as react-hook-form's option does, so a refetch that lands while the user
  edits does not wipe the edits. An array the user added or removed rows in is kept whole. The
  compat `reset` accepts the same option.

## 0.1.3

- `useFormSelector` compares the selection field by field by default, as `useFormMeta` and
  `useFormMetadata` do. A selector returning a new object with unchanged fields no longer throws
  "Maximum update depth exceeded".
- The default equality of `useFormSelector`, `useFormMeta` and `useFormMetadata` compares arrays
  and plain objects field by field and anything else by reference. A selected Date, Map, Set,
  File or class instance re-renders when it is replaced; it used to compare equal to any other
  instance of its type and keep showing the old value.
- `docs/recipes` holds a recipe for each problem in the README table, with the react-hook-form
  version beside it. Each recipe's code runs in a test.

## 0.1.2

- `useFieldArray` accepts optional and nullable arrays (`rows?: Row[] | null`), as generated API
  types declare them, including arrays nested inside a type that nests itself.
- `ArrayFieldPath` walks the type for array paths directly. It used to filter every field path,
  which overflowed the TypeScript compiler (`RangeError: Map maximum size exceeded`) on large
  generated DTOs.
- `FieldValue` resolves through optional and nullable objects and arrays instead of giving
  `unknown`, so `setValue`, `useWatch` and `useFieldValue` check the value type on those paths.
  A wrong value passed through such a path compiled before and is now a type error. As in
  react-hook-form, the leaf type does not add `undefined` when a container on the way is missing.
- `ArrayItem` takes any string path and strips `null` and `undefined` from the array.
- `remove`, `swap`, `move`, `update` and `replace([])` leave a missing or `null` array as it is
  instead of writing `[]`, so they no longer make an untouched form dirty.

## 0.1.1

No library changes. Published from GitHub Actions through npm trusted publishing, so this
and later versions carry npm provenance linking each tarball to its source commit.

## 0.1.0

First release.

- Core: `createFormStore` (a vanilla Zustand store, with an optional middleware enhancer),
  `<FormProvider>`, path-subscribed hooks (`useFieldValue`, `useFieldValues`, `useFieldState`,
  `useController`, `useFormMetadata`, `useFormMeta`, `useFormSelector`, `useFormApi`,
  `useFormSubmit`), `useFieldArray`, `createTypedFormHooks`, `bindFormHooks`,
  `createFormSlice` and `formSliceApi`.
- `/compat`: react-hook-form's `useForm`, `register`, `Controller`, `useController`, `useWatch`,
  `useFormState`, `useFieldArray`, `FormProvider` and `useFormContext`, with resolvers from
  `@hookform/resolvers`. The differences are listed in docs/migrating-from-react-hook-form.md.
- `/cascade`: `createRule` and `cascade(rules)` for derived fields committed with the edit.
- `/zod`: `zodResolver`, `useZodSubmit`, `useZodValidation` for zod 3 and 4.
