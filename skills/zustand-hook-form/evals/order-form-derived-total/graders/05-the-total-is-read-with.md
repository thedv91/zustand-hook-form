---
type: llm
focus: trace
weight: 1
---

The total is read with a path subscription (`useFieldValue`, `useWatch` or `useController`) in a small component, not with `watch()` or a whole-values read in the form root.
