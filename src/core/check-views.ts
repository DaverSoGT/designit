/**
 * Shared plumbing of the two rendered checks (check layout, check distinct):
 * the declared views of a document, the `--proposal` filter, the argument
 * parser and the hard time bounds (pure, no browser).
 *
 * A free document may declare `views` ([{id, name, route}], the first is the
 * initial one) and switches between them by hash (`#/<route>`) inside the one
 * document. `check layout` measures every declared view; `check distinct`
 * compares initial views only. Both bound each document with a budget and the
 * whole run with a global bound, so one page that never settles is reported as
 * a `timeout` finding instead of hanging the check.
 */
/** A view of a document as the checks need it: its id and its route. */
export interface DeclaredView {
  id: string;
  route: string;
}

/** The views a free document declares, in order (the first is the initial one); empty when it declares none. */
export function declaredViews(free: {
  views?: readonly { id: string; route: string; name?: string }[];
}): DeclaredView[] {
  return (free.views ?? []).map(({ id, route }) => ({ id, route }));
}

/** The URL fragment that switches the document to the view with this route. */
export const viewHash = (route: string) => `#${route}`;

/** The most a `--proposal` or a bundle can name: used only to keep the message short. */
const MAX_LISTED_IDS = 20;

export class ProposalSelectionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ProposalSelectionError";
  }
}

/** Throws unless the bundle has a proposal with this id and that proposal has a free document. */
export function requireFreeProposal(
  proposals: readonly { id: string; free?: unknown }[],
  id: string,
): void {
  const found = proposals.find((proposal) => proposal.id === id);
  if (!found) {
    const ids = proposals.map((proposal) => proposal.id);
    throw new ProposalSelectionError(
      `Unknown proposal "${id}". The bundle has: ${ids.slice(0, MAX_LISTED_IDS).join(", ")}${ids.length > MAX_LISTED_IDS ? ", ..." : ""}.`,
    );
  }
  if (!found.free)
    throw new ProposalSelectionError(
      `Proposal "${id}" has no free document to check.`,
    );
}

// --- Arguments ---------------------------------------------------------------

/** Per-document budget (ms): default and the range `--timeout-ms` may use. */
export const DOCUMENT_TIMEOUT_DEFAULT_MS = 60_000;
export const DOCUMENT_TIMEOUT_MIN_MS = 1_000;
export const DOCUMENT_TIMEOUT_MAX_MS = 300_000;
/** Global bound (ms): the whole run never takes longer, however many documents or whatever `--timeout-ms` says. */
export const RUN_TIMEOUT_MAX_MS = 600_000;

/** Wrong arguments. `message` is the usage text, preceded by `reason` when there is one. */
export class CheckUsageError extends Error {
  readonly reason: string | undefined;
  constructor(usage: string, reason?: string) {
    super(reason ? `${reason}. ${usage}` : usage);
    this.name = "CheckUsageError";
    this.reason = reason;
  }
}

export interface CheckArguments {
  assetsDir?: string;
  json: boolean;
  proposalId?: string;
  timeoutMs?: number;
}

/** Parses the arguments after the check's name (`--assets` is returned as given); throws a `CheckUsageError` on anything else. */
export function parseCheckArguments(
  args: string[],
  usage: string,
): CheckArguments {
  const out: CheckArguments = { json: false };
  const value = (i: number) => {
    const next = args[i + 1];
    if (!next) throw new CheckUsageError(usage);
    return next;
  };
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === "--json") out.json = true;
    else if (arg === "--assets") out.assetsDir = value(i++);
    else if (arg === "--proposal" && out.proposalId === undefined)
      out.proposalId = value(i++);
    else if (arg === "--timeout-ms" && out.timeoutMs === undefined) {
      const text = value(i++);
      const ms = /^\d+$/.test(text) ? Number(text) : NaN;
      if (
        !Number.isSafeInteger(ms) ||
        ms < DOCUMENT_TIMEOUT_MIN_MS ||
        ms > DOCUMENT_TIMEOUT_MAX_MS
      )
        throw new CheckUsageError(
          usage,
          `--timeout-ms must be a whole number of milliseconds from ${DOCUMENT_TIMEOUT_MIN_MS} to ${DOCUMENT_TIMEOUT_MAX_MS}`,
        );
      out.timeoutMs = ms;
    } else throw new CheckUsageError(usage);
  }
  return out;
}

// --- Time bounds -------------------------------------------------------------

const seconds = (ms: number) => `${Math.round(ms / 100) / 10} s`;

/** Which bound stopped a document: its own budget or the whole run's. */
export type TimeoutLimit = "document" | "run";

/** What a `timeout` finding says. */
export function timeoutMessage(
  id: string,
  limit: TimeoutLimit,
  ms: number,
): string {
  return limit === "document"
    ? `${id} did not finish within ${seconds(ms)} (per-document budget; --timeout-ms changes it)`
    : `${id} did not finish: the whole check is bounded to ${seconds(ms)} and that time ran out`;
}

/** Hands each document the time it may use: its budget, or what is left of the run bound when that is less. */
export class RunBudget {
  private readonly started: number;
  private readonly documentMs: number;
  private readonly runMs: number;
  private readonly now: () => number;

  constructor(options: {
    documentMs: number;
    runMs: number;
    now?: () => number;
    startedAt?: number;
  }) {
    this.now = options.now ?? Date.now;
    this.started = options.startedAt ?? this.now();
    this.documentMs = options.documentMs;
    this.runMs = options.runMs;
  }

  /** The run bound for `documents` documents: documents x budget, never above RUN_TIMEOUT_MAX_MS. */
  static runBound(documents: number, documentMs: number): number {
    return Math.min(RUN_TIMEOUT_MAX_MS, documents * documentMs);
  }

  get runBoundMs(): number {
    return this.runMs;
  }

  /** Milliseconds the next document may use (0 when the run bound is spent) and the bound that applies. */
  leftMs(): number {
    return Math.max(0, this.runMs - (this.now() - this.started));
  }

  next(): { ms: number; limit: TimeoutLimit } {
    const left = this.leftMs();
    return left < this.documentMs
      ? { ms: left, limit: "run" }
      : { ms: this.documentMs, limit: "document" };
  }
}

/** Something that must be closed when the work ends, whether it finished or not (a browser context, a page). */
export interface Closable {
  close(): Promise<unknown>;
}

/** How long to wait for one close before giving up on it (a page stuck in a loop can block its own close). */
export const CLOSE_GRACE_MS = 5_000;

/**
 * Runs `work` for at most `ms`. The work registers what it opens with
 * `track`; all of it is closed afterwards (each close bounded by `graceMs`),
 * also when the time runs out, and anything tracked after that is closed on
 * the spot. Resolves `{ timedOut: true }` instead of waiting for work that
 * never finishes; an error of the work is rethrown.
 */
export async function runBounded<T>(
  ms: number,
  work: (track: <C extends Closable>(item: C) => C) => Promise<T>,
  graceMs = CLOSE_GRACE_MS,
): Promise<{ timedOut: false; value: T } | { timedOut: true }> {
  const tracked: Closable[] = [];
  let over = false;
  let expired = false;
  const track = <C extends Closable>(item: C): C => {
    if (over) void item.close().catch(() => undefined);
    else tracked.push(item);
    return item;
  };
  let timer: NodeJS.Timeout | undefined;
  const job = work(track);
  job.catch(() => undefined);
  const limit = new Promise<{ timedOut: true }>((done) => {
    timer = setTimeout(() => done({ timedOut: true }), Math.max(0, ms));
  });
  try {
    const result = await Promise.race([
      job.then((value) => ({ timedOut: false as const, value })),
      limit,
    ]);
    over = expired = result.timedOut;
    return result;
  } finally {
    clearTimeout(timer);
    over = true;
    await Promise.all(
      tracked.map(async (item) => {
        let grace: NodeJS.Timeout | undefined;
        await Promise.race([
          item.close().catch(() => undefined),
          new Promise(
            (done) => (grace = setTimeout(done, expired ? 0 : graceMs)),
          ),
        ]);
        clearTimeout(grace);
      }),
    );
  }
}

/** Closes `item`, waiting at most `ms` and never more than CLOSE_GRACE_MS (the close goes on after that). */
export const closeWithin = (item: Closable, ms: number) =>
  Promise.race([
    item.close().catch(() => undefined),
    new Promise((done) =>
      setTimeout(done, Math.max(0, Math.min(CLOSE_GRACE_MS, ms))).unref(),
    ),
  ]);
