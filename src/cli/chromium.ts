import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { chromium, type Browser } from "playwright-core";

/**
 * Chromium for the checks (check-distinct, check-layout). The browser is not
 * part of the package: it is downloaded separately by Playwright's own
 * installer. This module never downloads anything by itself: `launchChromium`
 * turns "browser not installed" into a clear error naming the command, and
 * `installChromium` is the explicit step a caller runs after asking the user.
 */

/** Command shown to the user when the caller does not name its own. */
export const DEFAULT_INSTALL_COMMAND = "npx playwright-core install chromium";

/** The slice of Playwright's `chromium` the checks use; injectable for tests. */
export interface ChromiumLauncher {
  launch(): Promise<Browser>;
}

/** Thrown by `launchChromium` when, and only when, the browser is not downloaded. */
export class ChromiumNotInstalledError extends Error {
  readonly installCommand: string;
  constructor(installCommand: string, cause: unknown) {
    const where = executablePath(cause);
    super(
      `Chromium is not installed${where ? ` (expected at ${where})` : ""}. Install it with: ${installCommand}`,
      { cause },
    );
    this.name = "ChromiumNotInstalledError";
    this.installCommand = installCommand;
  }
}

/** Playwright's message: `[browserType.launch: ]Executable doesn't exist at <path>` followed by an install box. */
const MISSING =
  /^(?:browserType\.launch: )?Executable doesn't exist at ([^\r\n]+)/;

function executablePath(error: unknown): string | undefined {
  return error instanceof Error
    ? MISSING.exec(error.message)?.[1]?.trim()
    : undefined;
}

/**
 * True only for Playwright's "executable doesn't exist" launch error. Timeouts,
 * missing system libraries, crashes and sandbox failures are different
 * problems that downloading the browser would not fix.
 */
export function isBrowserMissing(error: unknown): boolean {
  return executablePath(error) !== undefined;
}

/**
 * Launches headless Chromium. A missing browser becomes a
 * `ChromiumNotInstalledError`; every other error is rethrown unchanged.
 */
export async function launchChromium(
  options: { launcher?: ChromiumLauncher; installCommand?: string } = {},
): Promise<Browser> {
  const launcher = options.launcher ?? chromium;
  try {
    return await launcher.launch();
  } catch (error) {
    if (isBrowserMissing(error))
      throw new ChromiumNotInstalledError(
        options.installCommand ?? DEFAULT_INSTALL_COMMAND,
        error,
      );
    throw error;
  }
}

/** Path of the playwright-core CLI this package depends on (not exported by the package, so found through its package.json). */
export function playwrightCliPath(): string {
  const manifest = createRequire(import.meta.url).resolve(
    "playwright-core/package.json",
  );
  return join(dirname(manifest), "cli.js");
}

/** Runs a command and resolves with its exit code; installer output goes to stderr so stdout stays clean for `--json`. */
function runToStderr(command: string, args: string[]): Promise<number> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: ["ignore", 2, 2] });
    child.on("error", reject);
    child.on("close", (code) => resolve(code ?? 1));
  });
}

/**
 * Downloads Chromium with the bundled playwright-core CLI (`install chromium`),
 * so the browser revision matches the library that will launch it. Network and
 * disk use: call it only with the user's consent.
 */
export async function installChromium(
  options: {
    run?: (command: string, args: string[]) => Promise<number>;
  } = {},
): Promise<void> {
  const run = options.run ?? runToStderr;
  let code: number;
  try {
    code = await run(process.execPath, [
      playwrightCliPath(),
      "install",
      "chromium",
    ]);
  } catch (error) {
    throw new Error(
      `Could not install Chromium: ${error instanceof Error ? error.message : "installer did not start"}`,
      { cause: error },
    );
  }
  if (code !== 0)
    throw new Error(
      `Could not install Chromium: the installer failed with exit code ${code}. Try: ${DEFAULT_INSTALL_COMMAND}`,
    );
}
