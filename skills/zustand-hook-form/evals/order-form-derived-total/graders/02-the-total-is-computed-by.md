---
type: llm
focus: trace
weight: 1
---

The total is computed by a rule from `zustand-hook-form/cascade` passed to the form as `deriver`, and no `useEffect` in src/OrderForm.tsx calls `setValue` or another write action.
