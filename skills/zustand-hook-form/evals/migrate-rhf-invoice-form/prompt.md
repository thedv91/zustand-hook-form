---
tags: [zustand-hook-form]
max_turns: 40
timeout_seconds: 900
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

Migrate src/InvoiceForm.tsx from react-hook-form to zustand-hook-form. react-hook-form and @hookform/resolvers will be uninstalled right after this, so nothing may import them. Keep the behaviour the same, and fix the re-render problems the old version had while you are in there. Run the typecheck when you are done.

Input files: src/InvoiceForm.tsx
