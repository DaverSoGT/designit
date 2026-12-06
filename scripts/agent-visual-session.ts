import { resolve } from "node:path";
import { createConversationRequest } from "../src/core/adaptive-workflow";
import { readBounded } from "../server/input";
import { startVisualSession } from "../server/agent-visual-session";
import { MAX_BUNDLE_BYTES } from "../src/studio/adaptive-import";

const usage =
  "Usage: tsx scripts/agent-visual-session.ts request|serve [--assets <dir>] < input.json";

function parseArguments(args: string[]) {
  const [command, ...rest] = args;
  if (!["request", "serve"].includes(command ?? "")) throw new Error(usage);
  if (rest.length === 0) return { command, assetsDir: undefined };
  // Only `serve` takes one optional `--assets <dir>`; the directory is
  // resolved against the working directory by the session.
  if (
    command !== "serve" ||
    rest.length !== 2 ||
    rest[0] !== "--assets" ||
    !rest[1]
  )
    throw new Error(usage);
  return { command, assetsDir: resolve(rest[1]) };
}

async function main() {
  const { command, assetsDir } = parseArguments(process.argv.slice(2));
  const input = await readBounded(process.stdin, MAX_BUNDLE_BYTES);
  if (command === "request") {
    // Parser and schema errors can quote the input (fragments, unknown keys),
    // so both report fixed messages.
    let context: unknown;
    try {
      context = JSON.parse(input);
    } catch {
      throw new Error("Input is not valid JSON.");
    }
    let result: ReturnType<typeof createConversationRequest>;
    try {
      result = createConversationRequest(context);
    } catch {
      throw new Error("Input is not a valid adaptive context.");
    }
    console.log(JSON.stringify(result));
  } else {
    const session = await startVisualSession(input, { assetsDir });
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
