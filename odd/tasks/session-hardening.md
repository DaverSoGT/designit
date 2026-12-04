# Agent visual session hardening (group A)
Close the open security-related review follow-ups on the agent visual session, recorded in odd/tasks/free-mode-proposals.md.
Each finding is first confirmed against current main; confirmed ones get a test-first fix.

## Specs
S1. «Vamos A» — group A of the non-blocking follow-ups, as proposed: «A. Seguridad de la sesión (5)».
S2. L7 R1-001: «Vite serves project files without the token after the loopback check (relevant to T2 asset serving)».
S3. L17 R4-003: «304 revalidation carries no frame-src» (reviewer: a revalidated page gets no frame-src header; with a CSP-less cached copy of the same index.html, self-navigation would reach the network).
S4. L7 R3-005: «agentVisual routing matches loosely».
S5. L7 R1-002: «raw JSON parser errors echoed to stderr».
S6. L7 R1-003: «lossy UTF-8 decoding».

## Tasks
T1 [S2-S6] Confirm each finding against current main with path:line evidence; decide routing per finding. Route: explorer. Commit: none (L2).
T2 [S2] Session serves only what the agent visual app needs: Vite root and server.fs.allow pinned to the package, non-API paths outside an explicit allowlist refused, regardless of the launch directory. Risk: item 2. Route: bounded writer. Commit: the T2 commit that records this line (L4); native review pending.
T3 [S3] Embedder policy (frame-src) also on 304 revalidations of session HTML, or no conditional revalidation of session HTML. Risk: item 2. Route: same writer after T2. Commit: pending (own commit, native review).
T4 [S5,S6] CLI `request` reports «Input is not valid JSON.» without echoing input; session readers decode UTF-8 strictly and reject invalid bytes. Route: same writer after T3. Commit: pending.
S4: already fixed on main (src/studio/main.tsx:18 uses params.get("agentVisual") === "1"); no change.

## Log
L1. «Vamos A» — after the parent listed the 21 open follow-ups in five groups and recommended starting with «A. Seguridad de la sesión». Branch fix/session-hardening from origin/main (018562c).
L2. T1 explorer (mx8ofwfx-1-jkyv) against main 018562c (Vite 8.3.8). S2 still applies: only /__agent_visual/ checks the token (server/agent-visual-session.ts:190-207); every other path goes to Vite (:191), which runs with no root or server.fs settings (:360-376). With the defaults, any file under the workspace root of the launch directory (:155) that is not on Vite's small default deny list is readable by a loopback client without the token, including gitignored files; launching from the home directory would expose private files there. S3 still applies, low impact: the policy is added only for text/html (:29-33, :78-79) and Vite answers a matching If-None-Match with a bare 304. S4 fixed (src/studio/main.tsx:18). S5 partial: the CLI request path calls JSON.parse(input) unwrapped (scripts/agent-visual-session.ts:32) and prints error.message (:50-55); serve and API paths are already generic. S6 partial: readers join bytes then Buffer.toString("utf8") (server/agent-visual-session.ts:99, :115), replacing invalid bytes; readBounded is also used by scripts/check-distinct.ts. S2, S3 and S6 share the session server file and its test file, S5 the test file: one writer, sequential tasks. T2 writer mx8oiemq-2-7png started.
L3. Integration question (parallel to group A): parent recommended keeping ODD as orchestrator, adding a specialized design-author subagent separate from the verifier, and measuring first. Human chose «A/B de modelos primero (recomendado)»: same brief and flow, only the concept-phase model changes; decide the subagent and its model from the result. Scheduled after group A closes (separate feature).
L4. T2 (writer mx8oiemq-2-7png): Vite root pinned to the package (import.meta.url), server.fs strict with allow = src/, node_modules/ and the session optimizer cache; middleware isAppPath() allowlist (/, /index.html, /src/, /@vite/, /@react-refresh, /node_modules/ except dot entries, /@fs/ inside the allowed roots) before next(), everything else 403 {"error":"Forbidden."} with the embedder policy; traversal/encoding variants refused; resolveAssetsDir also protects the package directory and its workspace root. Behavior change: deep links (e.g. /deep/link) now 403 instead of the SPA fallback (the app has no router). RED 2 failed (/package.json 200; launch-dir notes.txt 200), GREEN 2 passed; typecheck clean; vitest 176/176; e2e session/free/isolation 17/17. Parent spot check: session server tests pass. Residual: /src and /node_modules readable without token (app source, not secret).
