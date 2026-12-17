---
type: llm
focus: trace
weight: 1
---

The form root no longer calls `watch(...)` to read lines, taxRate or total during render; those values are read in the components that show them.
