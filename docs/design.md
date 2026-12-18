# Design

## One store per form, one commit per action

A form is a Zustand vanilla store holding `values`, `defaultValues`, `errors`, `touched`,
`dirty`, `meta` and submit flags. Every action ends in a single `set`, so subscribers see an
edit and everything it caused (dirty, derived fields, meta) in one notify.

## Values are frozen and share structure with the defaults

`defaultValues` is copied once (plain objects and arrays only), frozen, and used as the initial
`values`. Writes go through Immer, which copies only the written branch. Two consequences:

- A selector on an untouched path gets the same reference back and skips its render.
- Comparing `values` with `defaultValues` stops at every shared sub-tree.

Class instances (dayjs, File, Map) are kept by reference. `structuredClone` was rejected for the
copy: it strips prototypes, so a dayjs value would lose its methods.

## Dirty means "differs from the default"

On each write the store re-checks the written paths and any dirty ancestor against the defaults
(deep equality, `valueOf()` for Date-like values) and keeps the set of paths that differ. The
form is dirty when the set is non-empty. The rejected alternative, "dirty once written until
reset", is cheaper but reports unsaved changes after the user types a value back, and it differs
from react-hook-form.

`dirtyTracking: 'edits'` narrows the set to the paths an action writes. A derived write can only
clear a mark it brings back to the default, never add one, which is how react-hook-form's
`dirtyFields` treats writes without `shouldDirty`. It exists for derivers that rewrite loaded
values: a rule that recomputes a rounded server value or picks a fresher exchange rate would
otherwise leave the form dirty after the user types every edit back.

## Derivations run inside the write

`FormDeriver` is the seam: the store asks it for derived writes on every value write and commits
both together. `/cascade` implements it with declared `deps`/`writes` rules, so order,
ownership and cycles are checked once when the deriver is built. Field-array operations use
`notify` instead of `edit`, so rules may still fill fields inside the new row. Effect-driven
derivation (`useEffect` + `setValue`) was rejected: two renders, a visible intermediate state,
and echo loops.

## Submit is race-safe by token

`beginSubmit` returns a token; `reset`, `replaceValues` and a newer submit invalidate it, and
`reset` and `replaceValues` also clear `isSubmitting`, since the cancelled submit's `endSubmit`
no longer runs. A slow resolver result for an old token is dropped instead of overwriting newer
errors.

## The compat layer is a policy on top of the core

`/compat` adds what react-hook-form users expect and the core does not decide: the validation
mode, built-in rules, uncontrolled inputs bound through refs, nested errors, and a `formState`
whose keys subscribe when read. Its `watch` and `formState` record what was read during render,
as react-hook-form's proxy does; prefer `useWatch` and `useFormState` in the component that
shows the value.
