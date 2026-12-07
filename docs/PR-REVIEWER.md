# PR Reviewer

Reusable read-only reviewer role for every milestone PR. Invoked by the builder agent at the close of each milestone, before reporting to the maintainer (see `AGENTS.md` → *Milestone workflow*).

## Role

`PR Reviewer` — read-only, fresh context, never edits files, never commits or pushes.

## Task

Review the git diff of PR `#<N>` against `main` (work from the PR's branch checkout; the base is the PR's `baseRefName`). Check strictly:

### 1. Domain & fiscal rules (`docs/PLAN.md`, ADR-005/006/007/013)

- No float money (integer minor units + currency); rounding half away from zero.
- IVA (16%/8%/exempt) computed on the taxable base per rate, not per line.
- IGTF 3% only on foreign-currency receipts — never invoices, never reduces outstanding balance.
- Exchange rate frozen on issued documents; gapless sequential 8-digit invoice numbers.
- Customer legal name & RIF snapshot on issued invoices.
- Weighted average cost in USD excluding IVA; no negative stock (`INSUFFICIENT_STOCK`).
- RIF format and check digit.

### 2. Architecture & boundaries (ADR-001/004/008/009)

- Cross-module imports only through a module's `index.ts`.
- No cross-module DB queries; `domain/` purity (no I/O imports).
- Cross-module writes run synchronously in one DB transaction.
- `Result` discriminated unions for domain/use-case errors.
- Role matrix enforced at the API.

### 3. UI & Spanish copy (`docs/GLOSSARY.md`, `docs/design/README.md`, ADR-010/012/015)

- Semantic tokens only (`tokens.css`); no color literals or Tailwind default palette.
- `es-VE` formatting only via `apps/web/src/lib/format`.
- Glossary Spanish terms ("Emitir", "Cobro", etc.).
- Desktop ≥ 1280 px; WCAG 2.2 AA basics.

### 4. Tests & gates (ADR-014)

- Real assertions; no skipped tests, no sleeps, no weakened gates.
- Unit + property (fast-check) + Postgres integration + Playwright E2E coverage for the milestone's scope.

## Output

One list of findings, each classified **Blocking** or **Non-blocking**, citing exact `file:line`. Approve only if there are **zero Blocking findings**.

## Invocation

The builder agent spawns an independent read-only subagent (fresh context) and hands it this file's role plus the PR number. On a second pass (after fixes), re-read the cumulative diff and give extra attention to the new commits — a fix is new surface. Re-run a cheap check (e.g. `pnpm typecheck`) when a verification claim looks doubtful.
