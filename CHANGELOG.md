# Changelog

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
