# Agent visual walkthrough

This local workflow lets a person describe a need in conversation and review proposals without handling JSON. The conversation agent uses the existing local tooling; no second model runs in the browser.

1. The agent gathers the project context from the conversation and pipes it to `./node_modules/.bin/tsx scripts/agent-visual-session.ts request`. Read `issues` and ask the person the missing questions; repeat until `request` is present. Use the returned request and schema to author a complete nine-proposal bundle.
2. Pipe the bundle to `./node_modules/.bin/tsx scripts/agent-visual-session.ts serve` and keep that process running. It validates the bundle and returns a preview link, agent endpoint and agent token. Share **only** the preview link with the person; keep the agent token private. See [the session protocol](agent-visual-session.md) for exact input and API details.
3. The person explores the visual previews in Use and Review views. Previewing is not choosing: they explicitly choose a proposal and see the current choice acknowledged. They can ask for a change in the conversation.
4. The agent reads `GET /status` with its bearer token to discover the selected id and version. Prepare a complete validated candidate bundle, then `POST /replace` with the selected id, current version and candidate. Only the selected proposal is replaced; the original brief and other proposals remain unchanged. On a conflict, read status again and deliberately reconsider the edit rather than blindly retrying.
5. The person returns to the same link and uses **Refresh proposals** (returning focus to the window also refreshes). The chosen proposal remains identified and its updated preview is available. If the session has expired, start a new session and share its new link. Stopping the process destroys the session.

The link fragment is a browser capability. Treat the link as private; do not place either token in logs, screenshots, or shared transcripts.
