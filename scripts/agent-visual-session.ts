import { createConversationRequest } from "../src/core/adaptive-workflow";
import {
  readBounded,
  startVisualSession,
} from "../server/agent-visual-session";
import { MAX_BUNDLE_BYTES } from "../src/studio/adaptive-import";

async function main() {
  const command = process.argv[2];
  if (
    process.argv.length !== 3 ||
    !["request", "serve"].includes(command ?? "")
  )
    throw new Error(
      "Usage: tsx scripts/agent-visual-session.ts request|serve < input.json",
    );
  const input = await readBounded(process.stdin, MAX_BUNDLE_BYTES);
  if (command === "request") {
    const result = createConversationRequest(JSON.parse(input));
    console.log(JSON.stringify(result));
  } else {
    const session = await startVisualSession(input);
    console.log(
      JSON.stringify({
        previewUrl: session.previewUrl,
        agentEndpoint: `${session.origin}/__agent_visual`,
        agentToken: session.agentToken,
      }),
    );
    const stop = () => {
      void session.close().then(() => process.exit(0));
    };
    process.once("SIGINT", stop);
    process.once("SIGTERM", stop);
  }
}
void main().catch((error: unknown) => {
  console.error(
    JSON.stringify({
      error: error instanceof Error ? error.message : "Unknown error",
    }),
  );
  process.exitCode = 1;
});
