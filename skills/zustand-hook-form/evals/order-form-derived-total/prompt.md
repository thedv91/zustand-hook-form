---
tags: [zustand-hook-form]
max_turns: 40
timeout_seconds: 900
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

In src/OrderForm.tsx, build an order form with zustand-hook-form. Fields: customer name (required), a list of lines (product name, quantity, unit price) that the user can add and remove, a discount percentage, and a read-only total = sum(quantity × unit price) × (1 − discount / 100). Validate with zod: customer name required, quantity at least 1. On submit, call saveOrder from src/api.ts. The forms in this app get big, so typing in one line must not re-render the other lines. Run the typecheck when you are done.
