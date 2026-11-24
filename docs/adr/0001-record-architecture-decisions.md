# 0001 — Record architecture decisions

- **Status:** Accepted
- **Date:** 2026-11-23

## Context

The prototype accumulated many decisions (asset handling, persistence format, stack) spread across planning notes in two languages. Reviewers of a portfolio project, and future contributors, need to see *why* the system looks the way it does.

## Decision

Record every significant, hard-to-reverse decision as a numbered ADR in `docs/adr/`, in English, using the Context / Decision / Consequences format. Index them in `docs/adr/README.md`.

## Consequences

- Decisions become reviewable in pull requests.
- Changing a decision means writing a superseding ADR, which keeps history honest.
- Small, easily reversible choices stay out of ADRs (they belong in code review).
