# ADR 001: Single-package TypeScript core

**Status:** accepted for the initial milestone.

## Decision

Use one npm package on Node 24 LTS with strict TypeScript and Zod contracts. Keep the engine under `src/core`, independent of React; reserve React/Vite for Studio, tsx for the future local service, Vitest for unit tests and Playwright for browser verification. The package scripts and dependencies prepare these integrations but do not imply they are implemented. A workspace is unnecessary until independent package boundaries provide value.

## Why

A single package minimizes bootstrap complexity while preserving an explicit, framework-neutral data boundary. Curated demo specs support offline repeatability without presenting six palette swaps as different layouts. Weighted fingerprint checks are explainable and replaceable but cannot certify visual novelty. DTCG-style JSON and CSS variables enable future consumers without coupling to a framework.

## Consequences

The core does not verify rendered behavior or enforce provider network limits. Studio and service owners must implement those boundaries. Runtime schemas must evolve with a versioned migration strategy before changing persisted formats. Browser testing and end-to-end operation remain pending integration.
