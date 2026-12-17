---
tags: [zustand-hook-form]
max_turns: 40
timeout_seconds: 900
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

src/QuoteForm.tsx is a quote form built with the zustand-hook-form core hooks, rendered by src/QuotePage.tsx. Two changes: (1) add a QuoteSummary in the page header, outside the form, that shows the live grand total while the user edits; (2) add a "Recalculate" button inside the form that sends the current draft to recalcQuote() from src/api.ts and loads the server's answer into the form. After a recalculation the "Unsaved changes" badge must still compare against the quote as it was first loaded, not against the server's answer. Run the typecheck when you are done.

Input files: src/QuoteForm.tsx, src/QuotePage.tsx
