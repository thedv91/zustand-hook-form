# AGENTS.md

This file provides guidance to coding agents working with code in this repository.

## What this is

`zustand-hook-form`: a React form library whose state lives in a Zustand store. It is published to npm as one package with four entries: `.` (core), `./compat` (react-hook-form compatible API), `./cascade` (derived-field rules) and `./zod`. The README covers what each entry exports, and `docs/design.md` gives the reason behind each design choice. Read it before you change the store.

## Commands

```bash
pnpm typecheck                       # tsc on src, then on tests (tests/tsconfig.json relaxes noUncheckedIndexedAccess)
pnpm test                            # vitest run (jsdom, globals)
pnpm vitest run tests/core/store.test.ts   # one file
pnpm vitest run -t "replaceValues"   # tests whose name matches
pnpm build                           # tsup: ESM + CJS + .d.ts per entry into dist/
pnpm check                           # typecheck + test + build; prepublishOnly runs it
npx publint && npx @arethetypeswrong/cli --pack .   # package-shape checks before a release
```

Releases: bump `version` in `package.json`, add a `## <version>` section to `CHANGELOG.md`, push, then publish a GitHub release tagged `v<version>`. `.github/workflows/publish.yml` checks that the tag, `package.json` and the changelog agree, publishes to npm through trusted publishing (environment `npm`, no token), and fills empty release notes from the changelog section.

CI (`.github/workflows/ci.yml`) runs `pnpm check` four times. It runs once with the latest deps, then three more times after `pnpm add -D` of one of: React 18.2 (with its types), zustand 4.5.0, zod 4. To reproduce a row, run it in a copy of the repo so the lockfile here stays unchanged. Peers are `react >=18.2` and `zustand >=4.5`, so code must work on both React 18 and 19 and on zustand 4 and 5.

## Architecture

Layers, each depending only on the ones above it:

- `src/core`: the vanilla store (`createFormStore`), path helpers, selectors, and `createFormSlice` for embedding a form in an existing store. No React.
- `src/cascade`: rule engine (`createRule`, `cascade`) implementing the core's `FormDeriver` seam. It has no React imports and must keep none, because the README promises it runs on the server.
- `src/react`: provider, selector hooks (`useStoreSelector` over `useSyncExternalStore`), `createTypedFormHooks` / `bindFormHooks`, and the core `useFieldArray`.
- `src/compat`: react-hook-form's API built on the same store. `control.ts` (`createControl`) adds what the core leaves open: validation modes, built-in rules, ref-bound uncontrolled inputs, nested errors, and a `formState` whose keys subscribe when read.
- `src/zod`: `zodResolver` for compat, plus `useZodSubmit` / `useZodValidation` for core. It never imports `zod`, and it must work with zod 3 and 4.

Invariants the code relies on:

- **One `set` per action.** Every store action commits values, dirty, derived fields and meta in a single `set`, so subscribers see one notify per edit. Nothing writes with `store.setState` directly, including middleware and slices.
- **Frozen values that share structure with `defaultValues`.** Writes go through Immer. Untouched sub-trees keep their identity, which both selector bail-out and the deep dirty comparison depend on. Class instances (dayjs, File) are kept by reference, never cloned.
- **Dirty means "differs from the default"**, compared deeply. `Date`-like values are compared by `valueOf()`.
- **Derivations run inside the write.** The store asks the `FormDeriver` for derived writes on each value write. Derive modes are `'edit'` (the user's edit is protected), `'notify'` (field-array operations) and `'none'`. Loads (`defaultValues`, `reset`, `replaceValues`) run only rules marked `runOnLoad`.
- **Submit tokens.** `beginSubmit` returns a token. A newer submit, `reset` or `replaceValues` makes older tokens stale. `reset` and `replaceValues` also clear `isSubmitting`.
- **Compat parity is measured against real react-hook-form.** `react-hook-form` and `@hookform/resolvers` are dev dependencies, so parity claims can be tested against them (`tests/compat/hookform-resolvers.test.tsx`). Differences that are kept on purpose are listed in `docs/migrating-from-react-hook-form.md`.
- **React 18 and 19 refs** (`src/compat/control.ts`). React 18 warns when a ref callback returns a cleanup function, and it reports unmounts through a null ref one microtask late. Cleanup is therefore returned only on React 19, and validation uses `nullRefPending` to skip an element React 18 has just removed.

## Shipped docs and agent skill

`docs/` and `skills/zustand-hook-form/` (`SKILL.md` + `references/`) are published in the npm package; `skills/**/evals` is excluded via `files`. Both are written for users and coding agents of the library. A change to public behaviour or API must update the README, the matching `docs/*.md` and the skill's `references/*.md` in the same change, and claims in them must match `src/`. The eval cases in `skills/zustand-hook-form/evals/` follow the skill-creator layout (`prompt.md`, `case.yaml`, `graders/`).

Each recipe in `docs/recipes/<slug>.md` shows the code between `// recipe:start` and `// recipe:end` in `tests/recipes/<slug>.test.tsx`, and `tests/recipes/docs-match.test.ts` fails when the two differ, so change them together. Recipe code imports `zustand-hook-form` by name, as users do; `vitest.config.ts` and `tests/tsconfig.json` map the name to `src/`.

## Conventions

- Prettier: single quotes, semicolons, width 100, trailing commas.
- TypeScript is strict, with `noUncheckedIndexedAccess` and `verbatimModuleSyntax`, so type-only imports use `import type`.
- Tests live in `tests/<layer>/`, mirroring `src/`. Tests must not hard-code zod issue codes that differ between zod 3 and 4.
