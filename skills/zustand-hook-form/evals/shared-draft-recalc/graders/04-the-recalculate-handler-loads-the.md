---
type: llm
focus: trace
weight: 1
---

The Recalculate handler loads the server answer with `replaceValues`, not `reset`, so `defaultValues` stays the originally loaded quote.
