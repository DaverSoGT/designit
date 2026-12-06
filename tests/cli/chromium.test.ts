import { existsSync } from "node:fs";
import { basename } from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  ChromiumNotInstalledError,
  DEFAULT_INSTALL_COMMAND,
  installChromium,
  isBrowserMissing,
  launchChromium,
  playwrightCliPath,
} from "../../src/cli/chromium";

/** The message Playwright 1.65 throws from `chromium.launch()` when the browser is not downloaded. */
const MISSING = [
  "browserType.launch: Executable doesn't exist at /home/u/.cache/ms-playwright/chromium_headless_shell-1234/chrome-headless-shell-linux64/chrome-headless-shell",
  "╔═════════════════════════════════════════════════════════════════════════╗",
  "║ Looks like Playwright was just installed or updated.                    ║",
  "║ Please run the following command to download new browsers:              ║",
  "║                                                                         ║",
  "║     npx playwright install                                              ║",
  "╚═════════════════════════════════════════════════════════════════════════╝",
].join("\n");

describe("isBrowserMissing", () => {
  it("recognises Playwright's missing executable error", () => {
    expect(isBrowserMissing(new Error(MISSING))).toBe(true);
    expect(
      isBrowserMissing(new Error(MISSING.replace("browserType.launch: ", ""))),
    ).toBe(true);
  });

  it.each([
    ["a timeout", "browserType.launch: Timeout 30000ms exceeded."],
    [
      "missing system libraries",
      "browserType.launch: Host system is missing dependencies to run browsers.",
    ],
    [
      "a crash",
      "browserType.launch: Target page, context or browser has been closed",
    ],
    ["a sandbox failure", "Failed to launch: No usable sandbox! chromium"],
    [
      "the phrase quoted later in the text",
      "browserType.launch: failed. Log: Executable doesn't exist at /x",
    ],
    ["an unrelated error", "Executable file not found in $PATH"],
  ])("does not treat %s as a missing browser", (_name, message) => {
    expect(isBrowserMissing(new Error(message))).toBe(false);
  });

  it("ignores values that are not errors", () => {
    expect(isBrowserMissing(MISSING)).toBe(false);
    expect(isBrowserMissing(undefined)).toBe(false);
    expect(isBrowserMissing({ message: MISSING })).toBe(false);
  });
});

describe("launchChromium", () => {
  it("returns the browser the launcher produces", async () => {
    const browser = { close: vi.fn() };
    const launcher = { launch: vi.fn(async () => browser) };
    await expect(launchChromium({ launcher: launcher as never })).resolves.toBe(
      browser,
    );
    expect(launcher.launch).toHaveBeenCalledOnce();
  });

  it("explains a missing browser and names the install command", async () => {
    const original = new Error(MISSING);
    const launcher = {
      launch: async () => {
        throw original;
      },
    };
    const error = await launchChromium({ launcher: launcher as never }).catch(
      (e: unknown) => e,
    );
    expect(error).toBeInstanceOf(ChromiumNotInstalledError);
    const failure = error as ChromiumNotInstalledError;
    expect(failure.message).toMatch(/Chromium is not installed/);
    expect(failure.message).toContain(DEFAULT_INSTALL_COMMAND);
    expect(failure.message).toContain("chrome-headless-shell");
    expect(failure.installCommand).toBe(DEFAULT_INSTALL_COMMAND);
    expect(failure.cause).toBe(original);
    expect(DEFAULT_INSTALL_COMMAND).toBe(
      "npx playwright-core install chromium",
    );
  });

  it("names the command the caller supplies", async () => {
    const launcher = {
      launch: async () => {
        throw new Error(MISSING);
      },
    };
    await expect(
      launchChromium({
        launcher: launcher as never,
        installCommand: "designit install chromium",
      }),
    ).rejects.toThrow(/designit install chromium/);
  });

  it("passes every other launch error through untouched", async () => {
    const other = new Error("browserType.launch: Timeout 30000ms exceeded.");
    const launcher = {
      launch: async () => {
        throw other;
      },
    };
    const error = await launchChromium({ launcher: launcher as never }).catch(
      (e: unknown) => e,
    );
    expect(error).toBe(other);
    expect(error).not.toBeInstanceOf(ChromiumNotInstalledError);
  });
});

describe("installChromium", () => {
  it("runs the bundled playwright-core CLI with `install chromium`", async () => {
    const run = vi.fn(async () => 0);
    await installChromium({ run });
    expect(run).toHaveBeenCalledOnce();
    const [command, args] = run.mock.calls[0] as unknown as [string, string[]];
    expect(command).toBe(process.execPath);
    expect(args).toEqual([playwrightCliPath(), "install", "chromium"]);
  });

  it("locates the CLI inside the installed playwright-core", () => {
    expect(basename(playwrightCliPath())).toBe("cli.js");
    expect(existsSync(playwrightCliPath())).toBe(true);
  });

  it("fails with the exit code when the installer fails", async () => {
    await expect(installChromium({ run: async () => 3 })).rejects.toThrow(
      /exit code 3/,
    );
  });

  it("fails clearly when the installer cannot start", async () => {
    await expect(
      installChromium({
        run: async () => {
          throw new Error("spawn ENOENT");
        },
      }),
    ).rejects.toThrow(/Could not install Chromium.*spawn ENOENT/);
  });
});
