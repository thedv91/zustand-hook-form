# Write a server recalculation over the form

A Calculate endpoint takes the whole draft and answers with the whole draft recomputed. The result should replace the form without losing the saved baseline, and a result that the user has overtaken by typing should be dropped.

## With react-hook-form

```tsx
const recalculate = async () => {
  const result = await calculate(getValues());
  reset(result, { keepDefaultValues: true }); // or setValue for each changed field
};
```

A plain `reset(result)` moves the dirty baseline, so the unsaved-changes guard goes quiet. `keepDefaultValues` keeps it, and `setValue` per field notifies each field's subscribers once per field. Neither tells you whether the user typed while the request ran; that takes a request counter or a field-by-field comparison.

## Recipe

```tsx
import { createTypedFormHooks } from 'zustand-hook-form';

type Estimate = { quantity: number; rate: number; days: number; total: number; remarks: string };
type EstimateMeta = { calculating: boolean };

const estimateForm = createTypedFormHooks<Estimate, EstimateMeta>();

export function useRecalculate(calculate: (input: Estimate) => Promise<Estimate>) {
  const api = estimateForm.useFormApi();
  return async () => {
    const sent = api.getValues();
    api.setMeta((m) => ({ ...m, calculating: true }));
    try {
      const result = await calculate(sent);
      // Values are immutable, so a new object means the user edited while the request ran.
      // Keep that edit: the request it triggers brings the next result.
      if (api.getValues() !== sent) return;
      api.replaceValues(result);
    } finally {
      api.setMeta((m) => ({ ...m, calculating: false }));
    }
  };
}
```

## What you get

- `replaceValues(result)` writes the whole result in one commit and keeps `defaultValues` as the
  baseline: a field is dirty while it differs from the saved value.
- Values are immutable, so `api.getValues() !== sent` tells in one comparison whether anything was
  written since the request left. A result the user has overtaken is dropped and their edit stays.

## Watch out

- `replaceValues` also clears the errors, runs the `runOnLoad` rules on the result, restores
  `defaultMeta`, and makes a submit in flight stale.
- Dropping a result is right only when the edit starts a request of its own. A field the
  calculation ignores (remarks, say) does not, so a result dropped for it never arrives. Compare
  only the fields the calculation reads, or keep the user's ignored fields when writing:
  `api.replaceValues({ ...result, remarks: api.getValues().remarks })`.
- `calculating` is one flag. When two calculations overlap, the first to finish clears it while the
  other still runs; count the requests in flight instead if Calculate can be pressed again.
- `replaceValues` restores `defaultMeta`. Pass the `meta` option for UI state that should survive
  the load; see [form-ui-state.md](form-ui-state.md).

The recipe runs in [`tests/recipes/server-recalculation.test.tsx`](https://github.com/thedv91/zustand-hook-form/blob/main/tests/recipes/server-recalculation.test.tsx), which checks each point under "What you get".
