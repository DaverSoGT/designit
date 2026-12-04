# Conversation-authored adaptive examples

These two fictional artifacts demonstrate review of actual nine-proposal bundles, not a live API benchmark or proof of usability. The workshop example concerns tool availability and preparation of a reservation request; the archive example concerns finding and understanding illustrative essays. Names, titles and availability are invented examples, not client evidence. The assistant authored the JSON in this session; model identity is not asserted. There is no generator code or external API call.

- [Shared workshop](../../?workspace=adaptive&bundle=shared-workshop)
- [Reading archive](../../?workspace=adaptive&bundle=reading-archive)

Open through the running Studio at `/?workspace=adaptive&bundle=<slug>`. All preview inputs are local only; no reservation, search or article service is connected. Each bundle contains six focused and three exploratory proposals, the same brief within a project, and inspectable rationale and manual decisions. Human review remains necessary.

## Local rounds are not tracked

Design rounds produced with the tool are local by default and ignored by git (see `.gitignore`); only the shipped examples used by the Studio and tests are tracked. To share a round on purpose, add it explicitly with `git add -f design/generated/<slug>` after agreeing to.
