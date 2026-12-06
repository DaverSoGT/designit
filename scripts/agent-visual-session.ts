import { realpathSync } from "node:fs";
import { basename, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createConversationRequest } from "../src/core/adaptive-workflow";
import { readBounded } from "../server/input";
import { startVisualSession } from "../server/agent-visual-session";
import { MAX_BUNDLE_BYTES } from "../src/studio/adaptive-import";

const usage =
  "Usage: tsx scripts/agent-visual-session.ts request|serve [--assets <dir>] [--out <dir>] < input.json";

/** Thrown for an unusable command line; callers map it to their own exit code. */
export class UsageError extends Error {
  constructor(text: string) {
    super(text);
    this.name = "UsageError";
  }
}

/**
 * Parses `request|serve [--assets <dir>] [--out <dir>]` (arguments without node
 * and the script; the two options in any order, each at most once, `serve`
 * only). Throws a `UsageError` carrying `usageText` on anything else. Directories
 * are resolved against the working directory.
 */
export function parseArguments(args: string[], usageText = usage) {
  const [command, ...rest] = args;
  if (command !== "request" && command !== "serve")
    throw new UsageError(usageText);
  let assetsDir: string | undefined;
  let outDir: string | undefined;
  if (rest.length > 0 && command !== "serve") throw new UsageError(usageText);
  for (let at = 0; at < rest.length; at += 2) {
    const flag = rest[at];
    const value = rest[at + 1];
    // A missing value, or the next option standing in for it, is a usage error.
    if (!value || value === "--assets" || value === "--out")
      throw new UsageError(usageText);
    if (flag === "--assets" && assetsDir === undefined)
      assetsDir = resolve(value);
    else if (flag === "--out" && outDir === undefined) outDir = resolve(value);
    else throw new UsageError(usageText);
  }
  return { command, assetsDir, outDir };
}

/** Streams a run reads and writes; `process` supplies them for the real command, tests and the bundled CLI inject their own. */
export interface SessionIo {
  stdin: AsyncIterable<Uint8Array>;
  stdout: { write(text: string): unknown };
  stderr: { write(text: string): unknown };
}

/** The part of a running session the command line needs. */
export interface RunningSession {
  close(): Promise<void>;
}

export interface SessionRun {
  /** 0 on success (for `serve`: the session is up and must be kept alive), 1 when the input or startup failed. */
  code: number;
  /** Present for a successful `serve`: still running; the process stays alive until it is closed. */
  session?: RunningSession;
}

/** Parser and schema errors can quote the input (fragments, unknown keys), so `request` reports fixed messages. */
function requestOutput(input: string): string {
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
  return JSON.stringify(result);
}

/**
 * The whole command: arguments (without node and the script), input on
 * `io.stdin`, result on `io.stdout` (one line), errors as `{"error"}` JSON on
 * `io.stderr`. `request` prints the conversation request (or the questions to
 * ask) and is done; `serve` starts the session, prints its links and returns
 * it still running. Failures (usage included) give code 1.
 */
export async function run(
  argv: string[],
  io: SessionIo,
  options: {
    usage?: string;
    studioDir?: string;
    /** Called once the session is up and before its links are printed, so a caller can arm its signal handlers before anyone can act on the link. */
    onServing?: (session: RunningSession) => void;
  } = {},
): Promise<SessionRun> {
  try {
    const { command, assetsDir, outDir } = parseArguments(argv, options.usage);
    const input = await readBounded(io.stdin, MAX_BUNDLE_BYTES);
    if (command === "request") {
      io.stdout.write(`${requestOutput(input)}\n`);
      return { code: 0 };
    }
    const session = await startVisualSession(input, {
      assetsDir,
      outDir,
      // A failed write to --out is a warning line on stderr; the session goes on.
      onOutputError: (line) => void io.stderr.write(line),
      studioDir: options.studioDir,
    });
    options.onServing?.(session);
    io.stdout.write(
      `${JSON.stringify({
        previewUrl: session.previewUrl,
        agentEndpoint: `${session.origin}/__agent_visual`,
        agentToken: session.agentToken,
      })}\n`,
    );
    return { code: 0, session };
  } catch (error: unknown) {
    io.stderr.write(
      `${JSON.stringify({
        error: error instanceof Error ? error.message : "Unknown error",
      })}\n`,
    );
    return { code: 1 };
  }
}

/**
 * Closes `session` and exits 0 on Ctrl-C (SIGINT), SIGTERM and, on Windows,
 * SIGBREAK (Ctrl-Break and closing the console window). A second signal while
 * closing takes the default action.
 */
export function stopOnSignals(
  session: RunningSession,
  host: Pick<NodeJS.Process, "once" | "exit" | "platform"> = process,
) {
  const stop = () => {
    void session
      .close()
      .catch(() => undefined)
      .then(() => host.exit(0));
  };
  const signals: NodeJS.Signals[] = ["SIGINT", "SIGTERM"];
  if (host.platform === "win32") signals.push("SIGBREAK");
  for (const signal of signals) host.once(signal, stop);
}

// Canonical paths on both sides: argv[1] keeps the symlinked spelling, the module URL does not.
function isEntry(): boolean {
  const entry = process.argv[1];
  if (!entry) return false;
  try {
    const real = realpathSync(entry);
    return (
      realpathSync(fileURLToPath(import.meta.url)) === real &&
      /^agent-visual-session\.[cm]?[jt]s$/.test(basename(real))
    );
  } catch {
    return false;
  }
}

// Only `tsx scripts/agent-visual-session.ts` runs this file directly. The file
// name is checked too: a bundle whose entry file is the executed one must not
// read stdin and start a session; it imports `run` instead.
if (isEntry()) {
  // Like console, ignore write errors (a reader that closed the pipe early
  // must not change the command's own exit code).
  for (const stream of [process.stdout, process.stderr])
    stream.on("error", () => undefined);
  void run(process.argv.slice(2), process, { onServing: stopOnSignals }).then(
    ({ code }) => {
      process.exitCode = code;
    },
  );
}
