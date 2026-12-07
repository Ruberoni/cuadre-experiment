# AGENTS.md — Cuadre

Cuadre is an ERP for a small Venezuelan distribution business (single company). This repo is built in **4 vertical macro-milestones** (one branch and one PR per milestone) from the specification in `docs/`.

## Read before working

1. `docs/PLAN.md` — MVP scope, domain rules, roles, technical baseline, UI screens.
2. `docs/GLOSSARY.md` — domain vocabulary. Use these exact English code names and Spanish UI terms; never invent synonyms.
3. `docs/adr/README.md` and `docs/adr/*.md` — accepted architecture decisions. Do not contradict an ADR.
4. `docs/design/README.md` and `docs/design/shadcn.md` — UI ground rules, tokens, and shadcn conventions.

## Architecture & non-negotiable rules

- **Monorepo:** pnpm + Turborepo: `apps/api` (Hono + `@hono/zod-openapi`), `apps/web` (React + Vite + TanStack Router/Query/Table + shadcn/ui + Tailwind + React Hook Form + Zod), `packages/contracts` (shared Zod schemas), `packages/shared-kernel` (pure `Money`, `Rate`, `Result`; zero external imports; relative `.ts` imports + `erasableSyntaxOnly`).
- **Modular monolith (ADR-001/004):** `apps/api/src/modules/<module>/{domain,application,infrastructure,http,index.ts}`. Import another module **only** through its `index.ts`. Never query another module's Drizzle tables. Enforce with `dependency-cruiser`.
- **Domain purity:** `domain/` never imports from `infrastructure/`, `http/`, Drizzle, Hono, or any I/O.
- **Money & rates (ADR-005):** never use JS `number` floats for money. Integer minor units + currency (`Money`), exact 8-decimal `Rate`, rounding half away from zero.
- **Documents & taxes (ADR-005/006/013):** `Draft` → `Issued` (immutable, freezes exchange rate). IVA (16%/8%/exempt) computed on taxable base per rate, not per line. IGTF 3% applies **only to receipts in foreign currency**, never invoices, and never reduces outstanding balance.
- **Inventory (ADR-007):** weighted average cost in USD excluding IVA; no negative stock (`INSUFFICIENT_STOCK`); movement that empties stock takes remaining value.
- **Errors & transactions (ADR-008/009):** domain and use cases return `Result` discriminated unions; cross-module writes run synchronously in one DB transaction.
- **Language (ADR-010):** code, commits, PRs, and docs in English; UI copy strictly in Spanish from `docs/GLOSSARY.md`.
- **UI & Design System (ADR-012/015):**
  - `apps/web/src/styles/tokens.css` is the single source of truth for semantic tokens (light theme only; no color literals or Tailwind default palette — enforce with a unit test).
  - Desktop only (≥ 1280 px), compact density (~32 px table rows), WCAG 2.2 AA basics (24×24 px pointer targets, contrast, visible focus, keyboard navigation).
  - All `es-VE` formatting (`1.234,56`, `Bs.`, `$`, `dd/mm/aaaa`) lives in `apps/web/src/lib/format`; all UI error messages live in `apps/web/src/messages.ts`.

## Required quality gates (from Milestone 1)

Every milestone PR must pass **all** of these locally and in GitHub Actions CI:
- TypeScript strict (`noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`)
- Biome lint & format
- `dependency-cruiser` (module boundaries, `domain/` purity, `apps/web` primitive boundaries)
- Vitest unit tests + `fast-check` property tests for ADR-named invariants (pure domain)
- Vitest integration tests against real PostgreSQL
- Playwright E2E tests (`retries: 0`, no sleeps, no skipped tests)
- `pnpm verify` (fresh `cuadre_e2e` DB → migrate → seed → boot api + web → smoke E2E)

Do not weaken gates, skip tests, or add arbitrary sleeps to go green.

## Milestone workflow

1. Work on a dedicated branch per milestone: `feat/m1-foundation-catalog`, `feat/m2-rates-partners-purchasing`, `feat/m3-sales-billing`, `feat/m4-seed-e2e-polish`.
2. Run all checks + `pnpm verify` + live visual inspection of every screen built/touched at ≥ 1280 px.
3. Open a PR with a **Verification** section and `Verified-by:` trailer listing what actually ran.
4. Spawn an independent `pr-reviewer` subagent (read-only; role in `docs/PR-REVIEWER.md`) to review the PR diff against `docs/PLAN.md`, `docs/GLOSSARY.md`, `docs/adr/*`, and `AGENTS.md`.
5. Fix all blocking findings automatically and re-run `pr-reviewer` (max 3 rounds).
6. Stop and report to the maintainer once `pr-reviewer` approves and all local + CI checks are green. Do **not** merge the PR yourself.
