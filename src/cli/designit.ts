import { resolve } from "node:path";
import type { Browser } from "playwright-core";
import { readBounded } from "../../server/input";
import {
  parseArguments as parseSession,
  run as runSession,
  stopOnSignals,
  type RunningSession,
  type SessionIo,
} from "../../scripts/agent-visual-session";
import {
  parseArguments as parseDistinct,
  run as runDistinct,
} from "../../scripts/check-distinct";
import {
  parseArguments as parseLayout,
  run as runLayout,
} from "../../scripts/check-layout";
import {
  parseArguments as parseA11y,
  run as runA11y,
} from "../../scripts/check-a11y";
import axeSource from "./axe-source";
import { CheckUsageError } from "../core/check-views";
import {
  importAdaptiveBundle,
  MAX_BUNDLE_BYTES,
} from "../studio/adaptive-import";
import {
  ASSEMBLE_USAGE,
  AssembleError,
  AssembleUsageError,
  assemble,
  bundleSummary,
  parseAssembleArguments,
} from "./assemble";
import {
  parseToDesignArguments,
  ToDesignError,
  ToDesignUsageError,
  toDesign,
  TO_DESIGN_USAGE,
} from "./to-design";
import {
  DETECT_USAGE,
  DetectError,
  DetectUsageError,
  detectProject,
  parseDetectArguments,
} from "./detect";
import {
  COMPONENTS_USAGE,
  ComponentsError,
  ComponentsUsageError,
  parseComponentsArguments,
  registerComponents,
} from "./components-registry";
import {
  TIMINGS_ENV,
  TIMINGS_USAGE,
  TimingsError,
  TimingsUsageError,
  appendTiming,
  parseTimingsArguments,
  recordedCommand,
  renderTimings,
  summarizeTimings,
  timingRecord,
} from "./timings";
import {
  GUIDE_TOPICS,
  GUIDE_USAGE,
  renderGuide,
  renderGuideList,
} from "./guide";
import {
  AGENTS_INSTALL_USAGE,
  AGENTS_LIST_USAGE,
  runAgents,
  type AgentsOptions,
} from "./agents";
import {
  installChromium,
  launchChromium,
  type ChromiumLauncher,
} from "./chromium";
// Inlined by the bundler, so the installed command needs no file read for it.
import manifest from "../../package.json" with { type: "json" };

const { version } = manifest;

/** The command that installs the browser the checks need; named in the missing-browser error. */
export const INSTALL_COMMAND = "designit install-browser";

const COMMANDS = {
  request: "designit request",
  serve: "designit serve [--assets <dir>] [--out <dir>]",
  distinct:
    "designit check distinct [--assets <dir>] [--proposal <id>] [--timeout-ms <ms>] [--json]",
  layout:
    "designit check layout [--assets <dir>] [--proposal <id>] [--timeout-ms <ms>] [--json]",
  a11y: "designit check a11y [--assets <dir>] [--proposal <id>] [--timeout-ms <ms>] [--json]",
  assemble: ASSEMBLE_USAGE,
  toDesign: TO_DESIGN_USAGE,
  detect: DETECT_USAGE,
  components: COMPONENTS_USAGE,
  validate: "designit validate",
  guide: GUIDE_USAGE,
  timings: TIMINGS_USAGE,
  agentsInstall: AGENTS_INSTALL_USAGE,
  agentsList: AGENTS_LIST_USAGE,
  install: "designit install-browser",
};

const SHORT_USAGE = `Usage: ${Object.values(COMMANDS).join(" | ")} | --help | --version`;

export const HELP = `designit ${version}

Local design tool for a conversation agent: prepare a request, preview a
bundle of proposals, validate it and check its rendered quality.

Usage:
  ${COMMANDS.request}
      Project context (JSON) on stdin. Prints the questions to ask, or the
      request for the agent once the context is complete.
  ${COMMANDS.serve}
      Bundle on stdin. Serves the preview on loopback and prints
      {previewUrl, agentEndpoint, agentToken}. Keeps running until Ctrl-C
      or SIGTERM. Share only the preview link; never the token.
      --out <dir> saves the round there (created if missing, outside the
      studio install): bundle.json, history/ for each replacement and, per
      chosen proposal, chosen/<id>/ with proposal.json, tokens.json,
      tokens.css and document.html. No token of the session is ever
      written. Without --out nothing is written.
  ${COMMANDS.distinct}
      Bundle on stdin. Renders the free documents and checks that the
      proposals look different from each other. It compares the initial view
      of each document (the first declared view) and nothing else.
      --proposal <id> reports only that proposal against the initial views of
      the others (they must still be in the bundle); an other that times out
      only drops its pair.
  ${COMMANDS.layout}
      Bundle on stdin. Renders the free documents and checks text size,
      overlap and empty areas in every view a document declares (switched by
      the hash #/<route>) at both frame widths, and also in a 390 x 844 phone
      frame when free.surface is mobile; findings name the view and route,
      --json lists the views. A view that is still changing after the wait
      that follows a hash switch (the initial view is not waited for in that
      way) gets an unsettled warning. --proposal <id> measures only that
      proposal's document.
  ${COMMANDS.a11y}
      Bundle on stdin. Renders the free documents like check layout, in every
      declared view at the same frame widths, and runs axe-core on each (embedded
      in this command: nothing is installed or fetched) and a keyboard probe
      (Tab, then Shift+Tab, up to 100 presses each). Serious and critical axe
      violations and keyboard traps (focus stuck on one element, or cycling
      through a region while other elements stay out of reach) fail the
      check; moderate and minor violations, and focus held in a modal dialog
      (a modal-focus reminder to offer Escape or a close control), are
      warnings. Findings name the view, route, rule, impact, a short selector
      and the help URL; the report gives the tab stops of each view. The
      unsettled warning applies as in check layout. --proposal <id>
      checks only that proposal's document.
      The checks bound each document (--timeout-ms, 1000 to 300000; default
      60 s, plus 12 s per view after the first in layout and 25 s in a11y) and the
      whole run (the budgets plus 30 s, at most 30 minutes): a document that
      exceeds it is reported as a timeout finding (exit 1), never waited for,
      and the browser is always closed. --json also gives each document's
      elapsed ms. The report is written when the run ends and the command
      leaves after it is written: read stdout to the end, or close the pipe.
  ${COMMANDS.assemble}
      Builds the bundle of a round from its files and validates it. Reads
      <dir>/work/structured.json (the brief and the structured proposals, no
      free) and, for each proposal in its order, <dir>/proposals/<id>/free.json
      (concept, surface, views, assets) and <dir>/proposals/<id>/document.html
      (free.document). Writes the bundle indented with 2 spaces and a final
      newline, with nothing that varies (the same files give the same bytes),
      to --out (a file inside <dir>; default <dir>/work/bundle.json, never
      <dir>/bundle.json, which serve --out owns), checks the 4 MiB limit on
      the bytes written, validates it like designit validate and prints that
      one-line summary. Exit 1 names every missing or invalid
      file and writes nothing. A folder of proposals/ that structured.json
      does not list is ignored with one warning on stderr. Every path stays
      inside <dir>: a file that resolves outside it (a symlink) is refused.
      Reads nothing from stdin.
  ${COMMANDS.toDesign}
      Hands the proposal chosen in a round saved by serve --out to
      gentle-design. Writes <root>/design/<slug>/ (root defaults to the
      current directory) with 01-<id>.html (the chosen document), design.json
      (title and brief from the bundle, the proposal's title and tradeoff, one
      artboard that holds every view; --feature records the ODD feature
      document) and designit-tokens.json/.css (the proposal's tokens). The
      artboard size comes from the surface (the proposal's, else the brief's,
      else landing): 390 x 844 for mobile, 1440 x 900 otherwise; --height
      overrides the height. 01-<id>.html is identical to the chosen document
      except that its CSP's script-src also allows http://127.0.0.1:* and
      http://localhost:*, so the canvas can load its comment script; a document
      that does not start with designit's policy is copied unchanged and
      "comments" says so. Refuses a round without a choice, a slug that is not
      kebab-case and a slug that already exists. Prints one JSON line
      {slug, dir, artboard, designJson, tokens, comments?}. Reads nothing from
      stdin.
  ${COMMANDS.detect}
      Reads an existing project (root defaults to the current directory) and
      prints one JSON profile: the probable surface kind (landing, spa,
      dashboard, app-navigation, mobile or unknown) with its confidence,
      alternatives and evidence, the framework and libraries, the screens or
      routes, the design tokens (colors, fonts, spacing) and the component
      inventory (buttons, inputs, selects, toggles, dialogs, icons, scroll
      panels, navigation, tables and lists, cards, alerts and toasts, badges
      and tags), each with the file and reason behind it. Read-only: it never
      reads .env, key or credential files, skips node_modules, .git and build
      output, does not follow symlinks out of the root, and bounds what it
      reads (limits in the profile). Reads nothing from stdin.
  ${COMMANDS.components}
      Writes the component registry of a project (root defaults to the current
      directory) to <root>/design/components.json: every component detect
      finds (two files with the same kind and name are both listed) and the
      raw markup of those kinds written directly in Svelte, Vue, Astro, HTML
      and React files, grouped by tag and static classes with up to 10 places
      each and marked "component": false; plus the implemented
      artboard when exactly one is recorded in design/<slug>/handoffs.json.
      Same code, same bytes. It reads like detect (truncated and notes say when
      the registry is partial), replaces only a file it wrote itself, writes
      nothing else and never reads or edits design/system.md. Refuses a
      symlinked design/ or components.json. Prints one JSON line with the
      counts by kind and the file written. Reads nothing from stdin.
  ${COMMANDS.validate}
      Bundle on stdin. Validates it and prints a one-line summary.
  ${COMMANDS.guide}
      Prints the authoring guidance bundled in this package, as Markdown:
      without a topic, the topics (${GUIDE_TOPICS.map((topic) => topic.name).join(", ")}) with a line each;
      with one, its text. Needs no repository files, network or stdin.
  ${COMMANDS.timings}
      Summarizes a timings file (--file, default $${TIMINGS_ENV}): the runs, the
      total wall time and count by command, the five slowest runs and the
      failures, as plain text or --json. Lines that are not a record are
      skipped and counted. Reads nothing from stdin.
  ${COMMANDS.agentsInstall}
      Installs the five design agents and the designit skill that ship in
      this package, so Pi finds them in any project:
        --project <dir>  <dir>/.pi/agents/ and <dir>/.agents/skills/designit/
                         (the directory must exist)
        --global         ~/.pi/agent/agents/ and ~/.agents/skills/designit/
      With neither option on a terminal it asks which one; without a terminal
      one of them is required. It writes only those six files, creating their
      directories, and touches nothing else there. A file that already holds
      the package's bytes is left alone (unchanged); a file that differs makes
      the whole run stop before writing anything (exit 1, the files are
      listed) unless --force overwrites it. Prints one JSON line
      {scope, written, unchanged, overwritten} with absolute paths; reads
      nothing from stdin.
  ${COMMANDS.agentsList}
      Shows, for the global place and for the current directory as a project,
      each of the six files as installed (same as the package), modified
      (different or not a regular file) or missing: one JSON line per file
      {scope, file, path, status}. Writes nothing.
  ${COMMANDS.install}
      Downloads Chromium for the checks. It is the only command that uses
      the network for that, and nothing else installs it implicitly.

Options:
  -h, --help       Show this help.
  -v, --version    Show the version.

Environment:
  ${TIMINGS_ENV}=<file>  Every run of request, serve, validate, assemble, detect, components, check
      (distinct, layout, a11y), to-design and guide appends one JSON line to
      <file> (created with its folders): {at, command, args, ms, exit} and,
      when known, proposal (--proposal), documents and views (counted from the
      bundle on stdin). args keeps flag names (and the values of --proposal,
      --timeout-ms, --height and --slug), never paths or input. For serve, ms
      is the time until the session is up. Unset or empty: nothing is written
      and nothing changes. A file that cannot be written gives one warning on
      stderr ({"warning": "..."}) and never changes the exit code.
      Read it with designit timings.

Exit codes: 0 success; 1 the input or bundle is invalid (check: a finding, including a timeout; assemble: a missing or invalid file of the round; to-design: an unusable round or an existing slug;
components: a design/ or design/components.json that must not be written;
agents install: a missing project directory or package files, or files that differ without --force);
2 usage error or the command could not run (for example, Chromium is missing, a check's --proposal is unknown, or the root of detect or components is missing or unreadable).
Errors are printed to stderr as {"error": "..."}.
`;

/** Streams a command reads and writes; `process` supplies them for the real command, tests inject their own. */
export type CliIo = SessionIo;

export interface CliOptions {
  /** Replaces `process.env` when reading ${TIMINGS_ENV} (tests). */
  env?: NodeJS.ProcessEnv;
  /** Replaces Playwright's `chromium` for the checks. */
  launcher?: ChromiumLauncher;
  /** Replaces the Chromium download of `install-browser`. */
  install?: () => Promise<void>;
  /** Directory that a relative `to-design` --from and --root resolve against (default: the working directory). */
  cwd?: string;
  /** Replaces what `agents install` and `agents list` find on their own (the package directory, the home directory, the terminal and its prompt). */
  agents?: AgentsOptions;
  /** Called when `serve` is up, before its links are printed (the process entry arms its signal handlers here). */
  onServing?: (session: RunningSession) => void;
}

export interface CliResult {
  /** Exit code. For a successful `serve`, 0 once the session is up. */
  code: number;
  /** Present for a successful `serve`: still running; the process stays alive until it is closed. */
  session?: RunningSession;
  /** The check can leave a stuck page behind; the caller exits shortly after the result instead of waiting for the event loop. */
  forceExit?: boolean;
}

const fail = (io: CliIo, message: string, code: number): CliResult => {
  io.stderr.write(`${JSON.stringify({ error: message })}\n`);
  return { code };
};

/**
 * The whole command line: arguments (without node and the script), input on
 * `io.stdin`, output on `io.stdout`, errors as `{"error"}` JSON on `io.stderr`.
 * Exit codes follow the scripts: 0 ok; 1 invalid input or a failed serve/install
 * (checks: a finding); 2 usage or "could not run". Nothing is installed unless
 * the command is `install-browser`.
 */
export async function runCli(
  argv: string[],
  io: CliIo,
  options: CliOptions = {},
): Promise<CliResult> {
  const timingsFile = (options.env ?? process.env)[TIMINGS_ENV];
  if (!timingsFile || recordedCommand(argv) === undefined)
    return execute(argv, io, options);

  // Timed run: stdin is copied (up to the bundle limit) only to count documents and views; it is never written out.
  const startedAt = new Date();
  const clock = performance.now();
  const copied: Uint8Array[] = [];
  let copiedBytes = 0;
  let read = false;
  const timedIo: CliIo = {
    ...io,
    stdin: (async function* () {
      read = true;
      for await (const chunk of io.stdin) {
        if (copiedBytes <= MAX_BUNDLE_BYTES) {
          copied.push(chunk);
          copiedBytes += chunk.byteLength;
        }
        yield chunk;
      }
    })(),
  };
  let code = 1;
  try {
    const result = await execute(argv, timedIo, options);
    code = result.code;
    return result;
  } finally {
    const record = timingRecord({
      argv,
      startedAt,
      ms: performance.now() - clock,
      exit: code,
      input:
        read && copiedBytes <= MAX_BUNDLE_BYTES
          ? Buffer.concat(copied).toString("utf8")
          : undefined,
    });
    if (record) {
      const warning = await appendTiming(
        resolve(options.cwd ?? process.cwd(), timingsFile),
        record,
      );
      if (warning) io.stderr.write(`${JSON.stringify({ warning })}\n`);
    }
  }
}

async function execute(
  argv: string[],
  io: CliIo,
  options: CliOptions,
): Promise<CliResult> {
  const [command, ...rest] = argv;
  const usage = (text = SHORT_USAGE) => fail(io, text, 2);
  switch (command) {
    case "--help":
    case "-h":
      if (rest.length) return usage(`Usage: designit ${command}`);
      io.stdout.write(HELP);
      return { code: 0 };
    case "--version":
    case "-v":
      if (rest.length) return usage(`Usage: designit ${command}`);
      io.stdout.write(`${version}\n`);
      return { code: 0 };
    case "request":
    case "serve": {
      const text = `Usage: ${COMMANDS[command]} < input.json`;
      try {
        parseSession(argv, text);
      } catch {
        return usage(text);
      }
      return runSession(argv, io, {
        usage: text,
        onServing: options.onServing,
      });
    }
    case "check": {
      const [which, ...flags] = rest;
      if (which !== "distinct" && which !== "layout" && which !== "a11y")
        return usage(
          `Usage: ${COMMANDS.distinct} < bundle.json | ${COMMANDS.layout} < bundle.json | ${COMMANDS.a11y} < bundle.json`,
        );
      try {
        ({ distinct: parseDistinct, layout: parseLayout, a11y: parseA11y })[
          which
        ](flags);
      } catch (error) {
        // A bad --timeout-ms says why; everything else is the usage line.
        const reason =
          error instanceof CheckUsageError && error.reason
            ? `${error.reason}. `
            : "";
        return usage(`${reason}Usage: ${COMMANDS[which]} < bundle.json`);
      }
      // A missing browser is a prompt exit 2 that names INSTALL_COMMAND: nothing is ever downloaded inside a check, so no install can run under (or be cut by) a run's time bounds.
      const launch = (): Promise<Browser> =>
        launchChromium({
          launcher: options.launcher,
          installCommand: INSTALL_COMMAND,
        });
      const code = await (which === "a11y"
        ? runA11y(flags, io, { launch, axeSource })
        : (which === "distinct" ? runDistinct : runLayout)(flags, io, {
            launch,
          }));
      // Every check can leave a stuck page behind: leave once the result is out.
      return { code, forceExit: true };
    }
    case "to-design": {
      let parsed;
      try {
        parsed = parseToDesignArguments(rest);
      } catch (error) {
        if (error instanceof ToDesignUsageError)
          return usage(`Usage: ${TO_DESIGN_USAGE}`);
        throw error;
      }
      try {
        const created = await toDesign(parsed, options.cwd ?? process.cwd());
        io.stdout.write(`${JSON.stringify(created)}\n`);
        return { code: 0 };
      } catch (error) {
        if (error instanceof ToDesignError) return fail(io, error.message, 1);
        throw error;
      }
    }
    case "assemble": {
      let parsed;
      try {
        parsed = parseAssembleArguments(rest);
      } catch (error) {
        if (error instanceof AssembleUsageError)
          return usage(`Usage: ${ASSEMBLE_USAGE}`);
        throw error;
      }
      try {
        const result = await assemble(parsed, options.cwd ?? process.cwd());
        io.stdout.write(result.summary);
        for (const warning of result.warnings)
          io.stderr.write(`${JSON.stringify({ warning })}\n`);
        return { code: 0 };
      } catch (error) {
        if (error instanceof AssembleUsageError)
          return usage(`${error.reason} Usage: ${ASSEMBLE_USAGE}`);
        if (error instanceof AssembleError) return fail(io, error.message, 1);
        throw error;
      }
    }
    case "detect": {
      let parsed;
      try {
        parsed = parseDetectArguments(rest);
      } catch (error) {
        if (error instanceof DetectUsageError)
          return usage(`Usage: ${DETECT_USAGE}`);
        throw error;
      }
      try {
        const profile = await detectProject(
          resolve(options.cwd ?? process.cwd(), parsed.root ?? "."),
        );
        io.stdout.write(`${JSON.stringify(profile)}\n`);
        return { code: 0 };
      } catch (error) {
        if (error instanceof DetectError) return fail(io, error.message, 2);
        throw error;
      }
    }
    case "components": {
      let parsed;
      try {
        parsed = parseComponentsArguments(rest);
      } catch (error) {
        if (error instanceof ComponentsUsageError)
          return usage(`Usage: ${COMPONENTS_USAGE}`);
        throw error;
      }
      try {
        const summary = await registerComponents(
          resolve(options.cwd ?? process.cwd(), parsed.root ?? "."),
        );
        io.stdout.write(`${JSON.stringify(summary)}\n`);
        return { code: 0 };
      } catch (error) {
        if (error instanceof DetectError) return fail(io, error.message, 2);
        if (error instanceof ComponentsError) return fail(io, error.message, 1);
        throw error;
      }
    }
    case "validate": {
      if (rest.length)
        return usage(`Usage: ${COMMANDS.validate} < bundle.json`);
      try {
        const bundle = importAdaptiveBundle(
          await readBounded(io.stdin, MAX_BUNDLE_BYTES),
        );
        io.stdout.write(bundleSummary(bundle));
        return { code: 0 };
      } catch (error) {
        return fail(
          io,
          error instanceof Error ? error.message : "Unknown error",
          1,
        );
      }
    }
    case "guide": {
      if (rest.length > 1) return usage(`Usage: ${COMMANDS.guide}`);
      const [topic] = rest;
      const text = topic === undefined ? renderGuideList() : renderGuide(topic);
      if (text === undefined)
        return usage(
          `Usage: ${COMMANDS.guide}. Unknown topic "${topic}"; valid topics: ${GUIDE_TOPICS.map((known) => known.name).join(", ")}.`,
        );
      io.stdout.write(text);
      return { code: 0 };
    }
    case "timings": {
      let parsed;
      try {
        parsed = parseTimingsArguments(rest);
      } catch (error) {
        if (error instanceof TimingsUsageError)
          return usage(`Usage: ${TIMINGS_USAGE}`);
        throw error;
      }
      const file = parsed.file ?? (options.env ?? process.env)[TIMINGS_ENV];
      if (!file)
        return usage(
          `Usage: ${TIMINGS_USAGE}. Name the file or set ${TIMINGS_ENV}.`,
        );
      try {
        const summary = await summarizeTimings(
          file,
          options.cwd ?? process.cwd(),
        );
        io.stdout.write(
          parsed.json ? `${JSON.stringify(summary)}\n` : renderTimings(summary),
        );
        return { code: 0 };
      } catch (error) {
        if (error instanceof TimingsError) return fail(io, error.message, 2);
        throw error;
      }
    }
    case "agents":
      return {
        code: await runAgents(
          rest,
          io,
          options.cwd ?? process.cwd(),
          options.agents,
        ),
      };
    case "install-browser": {
      if (rest.length) return usage(`Usage: ${COMMANDS.install}`);
      try {
        await (options.install ?? installChromium)();
        io.stdout.write("Chromium is installed.\n");
        return { code: 0 };
      } catch (error) {
        return fail(
          io,
          error instanceof Error ? error.message : "Unknown error",
          1,
        );
      }
    }
    default:
      return usage();
  }
}

/** The process entry: runs the command with the real streams and settles the exit as the scripts do. */
export async function main(argv = process.argv.slice(2)): Promise<void> {
  // Like console, ignore write errors: a reader that closed the pipe early
  // (`designit validate | head -0`) must not change the command's own exit
  // code or print a stack trace.
  for (const stream of [process.stdout, process.stderr])
    stream.on("error", () => undefined);
  const { code, session, forceExit } = await runCli(argv, process, {
    onServing: stopOnSignals,
  });
  process.exitCode = code;
  // A hung page must not keep the process alive after the result is known, but
  // the output may be larger than the pipe and read slowly: leave only once
  // stderr and stdout are written (or failed), never on a timer that cuts them.
  if (forceExit && !session) {
    const leave = () => process.exit(code);
    process.stderr.write("", () => process.stdout.write("", leave));
  }
}
