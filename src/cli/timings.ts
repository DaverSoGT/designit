import { appendFile, mkdir, open, readFile, stat } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { GUIDE_TOPICS } from "./guide";

/** The environment variable that turns recording on: the path of the JSONL file each command appends to. */
export const TIMINGS_ENV = "DESIGNIT_TIMINGS";

export const TIMINGS_USAGE = "designit timings [--file <path>] [--json]";

/** One recorded run: one JSON line of the timings file. */
export interface TimingRecord {
  /** ISO time the command started. */
  at: string;
  /** `request`, `check a11y`, ... */
  command: string;
  /** Flags and, for the non-sensitive ones, their values; never input or paths. */
  args: string[];
  /** Wall time in milliseconds. */
  ms: number;
  exit: number;
  proposal?: string;
  documents?: number;
  views?: number;
}

/** Commands a round uses and records. `agents`, `install-browser`, `timings`, help and version are not recorded. */
const RECORDED = new Set([
  "request",
  "serve",
  "validate",
  "assemble",
  "detect",
  "components",
  "check",
  "to-design",
  "guide",
]);
const CHECKS = new Set(["distinct", "layout", "a11y"]);

/** Flags whose value is an id or a number, safe to keep; every other flag is kept by name only (its value can be a path). */
const VALUE_FLAGS = new Set([
  "--proposal",
  "--timeout-ms",
  "--height",
  "--slug",
]);
const MAX_ARG_LENGTH = 80;
const MAX_ARGS = 24;

/** The recorded command name for an argument list, or undefined when the command is not recorded. */
export function recordedCommand(argv: string[]): string | undefined {
  const [command, which] = argv;
  if (command === undefined || !RECORDED.has(command)) return undefined;
  if (command !== "check") return command;
  return which !== undefined && CHECKS.has(which)
    ? `check ${which}`
    : undefined;
}

/** `--proposal`'s value, when the (recorded) arguments carry one. */
function proposalOf(args: string[]): string | undefined {
  const at = args.findIndex(
    (arg) => arg === "--proposal" || arg.startsWith("--proposal="),
  );
  if (at < 0) return undefined;
  const value = args[at]!.includes("=")
    ? args[at]!.slice("--proposal=".length)
    : args[at + 1];
  return value && !value.startsWith("--") ? value : undefined;
}

const clip = (text: string) =>
  text.length > MAX_ARG_LENGTH ? `${text.slice(0, MAX_ARG_LENGTH)}…` : text;

/** Flags that take a path or another free value: kept by name, and their value is skipped. */
const NAME_ONLY_FLAGS = new Set([
  "--assets",
  "--out",
  "--root",
  "--round",
  "--feature",
  "--from",
  "--project",
  "--file",
]);

/**
 * The non-sensitive part of a command line: flags (values only for ids and
 * numbers), and a `guide` topic. Never stdin, never a path.
 */
export function recordedArgs(argv: string[]): string[] {
  const [command, ...after] = argv;
  const rest = command === "check" ? after.slice(1) : after;
  const kept: string[] = [];
  for (let at = 0; at < rest.length && kept.length < MAX_ARGS; at += 1) {
    const arg = rest[at]!;
    if (!arg.startsWith("--")) {
      // Only a known topic; any other positional can be a path.
      if (command === "guide" && GUIDE_TOPICS.some((t) => t.name === arg))
        kept.push(arg);
      continue;
    }
    const [name, ...inline] = arg.split("=");
    kept.push(clip(name!));
    if (inline.length) {
      // `--flag=value`: the value stays only for the safe flags.
      if (VALUE_FLAGS.has(name!)) kept[kept.length - 1] = clip(arg);
    } else if (
      VALUE_FLAGS.has(name!) &&
      rest[at + 1]?.startsWith("--") === false
    ) {
      kept.push(clip(rest[at + 1]!));
      at += 1;
    } else if (NAME_ONLY_FLAGS.has(name!)) at += 1;
  }
  return kept;
}

/** Counts what the input shows when it is a bundle: the free documents and their views (all, or the one `--proposal` names). */
export function countFromInput(
  input: string,
  proposal: string | undefined,
): { documents?: number; views?: number } {
  let data: unknown;
  try {
    data = JSON.parse(input);
  } catch {
    return {};
  }
  const proposals = (data as { proposals?: unknown } | null)?.proposals;
  if (!Array.isArray(proposals)) return {};
  let documents = 0;
  let views = 0;
  for (const item of proposals as unknown[]) {
    const spec = item as { id?: unknown; free?: unknown } | null;
    const free = spec?.free as { views?: unknown } | null | undefined;
    if (!free || typeof free !== "object") continue;
    if (proposal !== undefined && spec?.id !== proposal) continue;
    documents += 1;
    views += Array.isArray(free.views) ? Math.max(free.views.length, 1) : 1;
  }
  return { documents, views };
}

export interface TimedRun {
  argv: string[];
  startedAt: Date;
  ms: number;
  exit: number;
  /** The bytes the command read from stdin, when it read any. */
  input?: string;
}

export function timingRecord(run: TimedRun): TimingRecord | undefined {
  const command = recordedCommand(run.argv);
  if (command === undefined) return undefined;
  const args = recordedArgs(run.argv);
  const proposal = proposalOf(args);
  return {
    at: run.startedAt.toISOString(),
    command,
    args,
    ms: Math.round(run.ms * 1000) / 1000,
    exit: run.exit,
    ...(proposal !== undefined && { proposal }),
    ...(run.input !== undefined && countFromInput(run.input, proposal)),
  };
}

/** True when `file` is non-empty and its last byte is not a newline. */
async function unterminated(file: string): Promise<boolean> {
  let handle;
  try {
    handle = await open(file, "r");
  } catch {
    return false;
  }
  try {
    const { size } = await handle.stat();
    if (size === 0) return false;
    const last = Buffer.alloc(1);
    await handle.read(last, 0, 1, size - 1);
    return last[0] !== 0x0a;
  } finally {
    await handle.close();
  }
}

/**
 * Appends one line to `file` (created with its folders when missing). The line
 * is written with a single call to a file opened for append (O_APPEND), so
 * parallel processes never interleave inside a line. Resolves to a warning
 * text on failure and never throws: the timings file must not change a
 * command's result.
 */
export async function appendTiming(
  file: string,
  record: TimingRecord,
): Promise<string | undefined> {
  try {
    await mkdir(dirname(file), { recursive: true });
    const line = `${JSON.stringify(record)}\n`;
    await appendFile(file, (await unterminated(file)) ? `\n${line}` : line, {
      flag: "a",
    });
    return undefined;
  } catch (error) {
    const code = (error as NodeJS.ErrnoException)?.code ?? "error";
    return `Could not write timings to ${file} (${code}); the command's result is unchanged.`;
  }
}

/** Parsed `designit timings` command line. */
export interface TimingsArguments {
  file?: string;
  json: boolean;
}

export class TimingsUsageError extends Error {}

/** `[--file <path>] [--json]`, each at most once. */
export function parseTimingsArguments(args: string[]): TimingsArguments {
  let file: string | undefined;
  let json = false;
  for (let at = 0; at < args.length; at += 1) {
    const flag = args[at];
    if (flag === "--json" && !json) json = true;
    else if (flag === "--file" && file === undefined) {
      const value = args[at + 1];
      if (!value || value.startsWith("--")) throw new TimingsUsageError();
      file = value;
      at += 1;
    } else throw new TimingsUsageError();
  }
  return { file, json };
}

export class TimingsError extends Error {}

/** The most a summary reads: a round's file is a few KiB; a bigger one is not a timings file. */
export const MAX_TIMINGS_BYTES = 32 * 1024 * 1024;

export interface CommandSummary {
  command: string;
  count: number;
  totalMs: number;
  maxMs: number;
  failures: number;
}

export interface TimingsSummary {
  file: string;
  runs: number;
  /** Lines that are not a valid record. */
  skippedLines: number;
  /** Sum of every run's wall time; parallel runs overlap, so it can exceed `spanMs`. */
  totalMs: number;
  /** From the first start to the last end. */
  spanMs: number;
  /** By command, most total time first. */
  commands: CommandSummary[];
  /** The five longest runs, longest first. */
  slowest: TimingRecord[];
  /** Runs with a non-zero exit, in file order. */
  failures: TimingRecord[];
}

function validRecord(value: unknown): value is TimingRecord {
  const r = value as Partial<TimingRecord> | null;
  return (
    typeof r === "object" &&
    r !== null &&
    typeof r.at === "string" &&
    Number.isFinite(Date.parse(r.at)) &&
    typeof r.command === "string" &&
    Array.isArray(r.args) &&
    typeof r.ms === "number" &&
    Number.isFinite(r.ms) &&
    r.ms >= 0 &&
    Number.isInteger(r.exit)
  );
}

/** Reads and summarizes a timings file. Throws `TimingsError` when it cannot be read. */
export async function summarizeTimings(
  file: string,
  cwd: string,
): Promise<TimingsSummary> {
  const path = resolve(cwd, file);
  let text: string;
  try {
    if ((await stat(path)).size > MAX_TIMINGS_BYTES)
      throw new TimingsError(
        `${path} is larger than ${MAX_TIMINGS_BYTES / (1024 * 1024)} MiB; it is not a timings file.`,
      );
    text = await readFile(path, "utf8");
  } catch (error) {
    if (error instanceof TimingsError) throw error;
    throw new TimingsError(
      `Cannot read ${path} (${(error as NodeJS.ErrnoException).code ?? "error"}).`,
    );
  }
  const records: TimingRecord[] = [];
  let skippedLines = 0;
  for (const line of text.split("\n")) {
    if (!line.trim()) continue;
    try {
      const value: unknown = JSON.parse(line);
      if (validRecord(value)) records.push(value);
      else skippedLines += 1;
    } catch {
      skippedLines += 1;
    }
  }
  const byCommand = new Map<string, CommandSummary>();
  let totalMs = 0;
  let first = Infinity;
  let last = -Infinity;
  for (const record of records) {
    totalMs += record.ms;
    const start = Date.parse(record.at);
    first = Math.min(first, start);
    last = Math.max(last, start + record.ms);
    const entry = byCommand.get(record.command) ?? {
      command: record.command,
      count: 0,
      totalMs: 0,
      maxMs: 0,
      failures: 0,
    };
    entry.count += 1;
    entry.totalMs += record.ms;
    entry.maxMs = Math.max(entry.maxMs, record.ms);
    if (record.exit !== 0) entry.failures += 1;
    byCommand.set(record.command, entry);
  }
  return {
    file: path,
    runs: records.length,
    skippedLines,
    totalMs,
    spanMs: records.length ? Math.round(last - first) : 0,
    commands: [...byCommand.values()].sort(
      (a, b) => b.totalMs - a.totalMs || a.command.localeCompare(b.command),
    ),
    // Array.prototype.sort is stable: equal times keep the file order.
    slowest: [...records].sort((a, b) => b.ms - a.ms).slice(0, 5),
    failures: records.filter((record) => record.exit !== 0),
  };
}

const duration = (ms: number) =>
  ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(1)} s`;

const describeRun = (record: TimingRecord) =>
  [record.command, ...record.args].join(" ");

/** The summary as plain text. */
export function renderTimings(summary: TimingsSummary): string {
  const width = Math.max(0, ...summary.commands.map((c) => c.command.length));
  const out = [
    `Timings: ${summary.file}`,
    `${summary.runs} runs, ${duration(summary.totalMs)} in total, ${duration(summary.spanMs)} from the first start to the last end (parallel runs overlap, so the total can exceed it).`,
  ];
  if (summary.commands.length) {
    out.push("", "By command (most total time first):");
    for (const c of summary.commands)
      out.push(
        `  ${c.command.padEnd(width)}  ${`${c.count} runs`.padEnd(8)}  total ${duration(c.totalMs)}  longest ${duration(c.maxMs)}${c.failures ? `  ${c.failures} failed` : ""}`,
      );
  }
  if (summary.slowest.length) {
    out.push("", "Slowest runs:");
    summary.slowest.forEach((record, at) =>
      out.push(
        `  ${at + 1}. ${duration(record.ms).padEnd(8)} ${describeRun(record)}  (exit ${record.exit}, ${record.at})`,
      ),
    );
  }
  out.push("", "Failures:");
  if (summary.failures.length)
    for (const record of summary.failures)
      out.push(
        `  ${describeRun(record)}  exit ${record.exit}  ${duration(record.ms)}  ${record.at}`,
      );
  else out.push("  none");
  if (summary.skippedLines)
    out.push(
      "",
      `${summary.skippedLines} lines skipped (not a timing record).`,
    );
  return `${out.join("\n")}\n`;
}
