---
type: llm
focus: trace
weight: 1
---

The form store is created with `createFormStore` (once, not on every render) and shared with the form through `<FormProvider store={…}>` and with QuoteSummary through `bindFormHooks(store)` or the store itself.
