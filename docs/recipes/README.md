# Recipes

Each recipe takes one problem from the table in the [README](../../README.md#where-react-hook-form-gets-in-the-way): how it looks with react-hook-form, the code that solves it here, what that code guarantees, and what to watch out for. Every recipe's code runs in a test under [`tests/recipes/`](https://github.com/thedv91/zustand-hook-form/tree/main/tests/recipes), so what you copy is what was tested.

| Problem | Recipe |
| --- | --- |
| A field derived from others needs `useEffect` + `setValue` | [Derive fields from other fields](derived-fields.md) |
| `watch()` in the form root re-renders the whole form | [Re-render only what changes](re-render-only-what-changes.md) |
| A server recalculation returns the whole draft | [Write a server recalculation over the form](server-recalculation.md) |
| Panels, maps or other routes need the draft | [Share a draft with components outside the form](draft-outside-the-form.md) |
| Several fields change together | [Write several fields at once](batch-writes.md) |
| A slow submit finishes after the form was reset or reloaded | [Keep a slow submit from landing on newer data](stale-submit.md) |
| UI state that belongs to the form | [Keep UI state next to the values](form-ui-state.md) |
| A generated API type nests itself | [Edit a generated type that nests itself](self-nesting-dto.md) |

The recipes use the core hooks. Forms on the react-hook-form API (`zustand-hook-form/compat`) reach the same store: `<FormProvider {...methods}>` from `/compat` publishes it to the core hooks, so a component can switch one hook at a time ([migration guide](../migrating-from-react-hook-form.md)).
