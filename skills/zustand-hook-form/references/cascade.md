# Cascade rules (`zustand-hook-form/cascade`)

A rule declares the paths it reads (`deps`) and the paths it writes (`writes`). The deriver
runs the affected rules in dependency order inside the same commit as the edit.

```ts
import { cascade, createRule } from 'zustand-hook-form/cascade';

const lineTotals = createRule<Order>({
  name: 'line-totals',
  deps: ['lines'],
  writes: ['lines'],
  compute: (s) => ({ lines: s.lines.map((l) => ({ ...l, total: l.qty * l.price })) }),
});

const orderTotal = createRule<Order>({
  name: 'order-total',
  deps: ['lines', 'discount'],
  writes: ['total'],
  compute: (s) => ({
    total: s.lines.reduce((sum, l) => sum + (l.total ?? 0), 0) * (1 - s.discount / 100),
  }),
});

export const orderCascade = cascade([lineTotals, orderTotal]);
```

## How rules behave

- **One owner per path.** Two rules may not write the same path (or one inside the other).
  `cascade([...])` throws when it is built, and on a cycle. Build it once at module level so the
  check runs at import, not on every render.
- **Each affected rule runs once per edit**, after the rules it depends on.
- **The user's edit wins.** The value the user just typed is never overwritten by a rule in that
  edit. A rule may rewrite a container around it (a row map over the array whose cell was
  edited) as long as the typed value is still in place.
- **`compute` returns a patch** of top-level keys (`{ total: 5 }`, `{ lines: nextLines }`), or
  nothing to write nothing. To change one row, return the whole array with that row replaced:
  the type takes top-level keys only. Keys outside `writes` are dropped and
  reported to `onRuleError`.
- **`deps` cover descendants.** Declare an array at its parent (`'lines'`): any `lines.N.*` edit
  and every field-array operation triggers the rule.
- **Loads are trusted.** On `defaultValues`, `reset` and `replaceValues` only rules with
  `runOnLoad: true` run. Set it for values the server does not send; leave it off for values the
  server computed.
- `ctx.prev` is the state before the edit and `ctx.touched(path)` says whether a path changed in
  this dispatch: use them in a rule with several triggers to answer only the one that fired, or
  to overwrite a field only while it still holds the value the rule wrote last.

## Writing rules well

- Keep `compute` pure: no fetches, no store writes, no dates read from the clock. Async work (a
  server recalculation) belongs in a handler that ends in `replaceValues` or `setValues`.
- Compute from `s` only and list every path you read in `deps`. A missing dep means the rule
  does not run when that field changes.
- Keep a value that a user may also type (an editable total with a computed default) out of
  `writes` of an unconditional rule; use `ctx.prev` to fill it only while it still equals the
  previous computed value.

## Options

`cascade(rules, { middleware, onRuleError })`: `middleware` gets `onBeforeDispatch`, `onPatch`
(every write with its rule) and `onAfterDispatch`, for logging. `onRuleError` receives a rule that
threw (`phase: 'dispatch'`) or wrote outside `writes` (`phase: 'undeclared-write'`). Without
it, both are logged with `console.error` and the rule's output is skipped; the edit itself still
commits.

## Testing rules

Test a rule through a store, the way the form uses it:

```ts
const store = createFormStore<Order>({ defaultValues, deriver: orderCascade });
store.getState().setValue('lines.0.qty', 3);
expect(store.getState().values.total).toBe(30);
```

`collectUndeclaredReads(rule, state)` from `/cascade` lists the paths a rule reads that its
`deps` do not cover: a quick check that `deps` is complete.
