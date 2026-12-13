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

const listIds = (ids: string[]) =>
  `${ids.slice(0, MAX_LISTED_IDS).join(", ")}${ids.length > MAX_LISTED_IDS ? ", ..." : ""}`;

/** Throws unless the bundle has a proposal with this id and that proposal has a free document; the message names the ids to choose from. */
export function requireFreeProposal(
  proposals: readonly { id: string; free?: unknown }[],
  id: string,
): void {
  const found = proposals.find((proposal) => proposal.id === id);
  if (!found)
    throw new ProposalSelectionError(
      `Unknown proposal "${id}". The bundle has: ${listIds(proposals.map((proposal) => proposal.id))}.`,
    );
  if (!found.free)
    throw new ProposalSelectionError(
      `Proposal "${id}" has no free document to check. Proposals with a free document: ${listIds(proposals.filter((proposal) => proposal.free).map((proposal) => proposal.id))}.`,
    );
}

// --- Arguments ---------------------------------------------------------------

/** Per-document budget (ms): the default for a document without views, and the range `--timeout-ms` may use (it replaces the default for every document). */
export const DOCUMENT_TIMEOUT_DEFAULT_MS = 60_000;
/** Added to the default budget for each view after the first: two settle waits at their 3 s cap and the scroll pass, with margin. */
export const PER_VIEW_ALLOWANCE_MS = 12_000;
/** Under `--proposal`, what a sibling (a document only compared with the selected one, by its initial view) may take at most. */
export const SIBLING_TIMEOUT_MS = 10_000;
export const DOCUMENT_TIMEOUT_MIN_MS = 1_000;
export const DOCUMENT_TIMEOUT_MAX_MS = 300_000;
/** Added to the sum of the budgets for the work around the documents (composition, browser launch, cleanup), so a document keeps its whole budget. */
export const RUN_SETUP_ALLOWANCE_MS = 30_000;
/** Global bound (ms): the whole run never takes longer, however many documents or views or whatever `--timeout-ms` says. */
export const RUN_TIMEOUT_MAX_MS = 1_800_000;

/**
 * `check a11y` does more per view than layout: besides the two settle waits (3 s cap each) and the scroll pass (3 s) it runs axe
 * (5 s allowed) and up to 100 Tab and 100 Shift+Tab presses (50 ms each with its read-back): 24 s in the worst case, 25 s with margin.
 * The probe never presses Escape, so there is no wait after it.
 */
export const A11Y_PER_VIEW_ALLOWANCE_MS = 25_000;

/** The default budget of a document that declares `views` views: the base plus an allowance (`perViewMs`) for each view after the first. */
export function documentBudgetMs(
  views: number,
  perViewMs = PER_VIEW_ALLOWANCE_MS,
): number {
  return DOCUMENT_TIMEOUT_DEFAULT_MS + perViewMs * Math.max(0, views - 1);
}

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

  /** The run bound for documents with these budgets: their sum plus RUN_SETUP_ALLOWANCE_MS, never above RUN_TIMEOUT_MAX_MS. */
  static runBound(budgets: number[]): number {
    return Math.min(
      RUN_TIMEOUT_MAX_MS,
      RUN_SETUP_ALLOWANCE_MS + budgets.reduce((a, b) => a + b, 0),
    );
  }

  get runBoundMs(): number {
    return this.runMs;
  }

  /** Milliseconds the next document may use (0 when the run bound is spent) and the bound that applies. */
  leftMs(): number {
    return Math.max(0, this.runMs - (this.now() - this.started));
  }

  /** `documentMs` is this document's own budget (default: the one the budget was made with). */
  next(documentMs = this.documentMs): { ms: number; limit: TimeoutLimit } {
    const left = this.leftMs();
    return left < documentMs
      ? { ms: left, limit: "run" }
      : { ms: documentMs, limit: "document" };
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

/**
 * Launches a browser, failing when it is not up within `ms` (the run bound that
 * is left); one that arrives later is closed. With no time left (`ms` of 0 or
 * less) it fails at once and the launch is never invoked.
 */
export async function launchWithin<T extends Closable>(
  ms: number,
  launch: () => Promise<T>,
): Promise<T> {
  if (ms <= 0)
    throw new Error(
      `The browser did not start within the run bound (${seconds(0)}): no run time was left`,
    );
  const pending = launch();
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => {
        void pending.then((item) => item.close()).catch(() => undefined);
        reject(
          new Error(
            `The browser did not start within the run bound (${seconds(ms)})`,
          ),
        );
      },
      Math.max(0, ms),
    );
  });
  try {
    return await Promise.race([pending, late]);
  } finally {
    clearTimeout(timer);
  }
}

// --- Page-side scripts -------------------------------------------------------
// Plain strings, not functions: tsx's keepNames helpers do not exist in the page.

/** The host page of a check: one sandboxed iframe (allow-scripts, opaque origin) of this size that may only embed about:. */
export const hostPage = (width: number, height: number) =>
  `<!doctype html><meta http-equiv="Content-Security-Policy" content="frame-src about:"><style>html,body{margin:0;overflow:hidden}iframe{border:0;display:block;width:${width}px;height:${height}px}</style><iframe sandbox="allow-scripts"></iframe>`;
/** Records CSP violations of the document (reported as blocked requests). */
export const CSP_PROBE_SCRIPT = `document.addEventListener("securitypolicyviolation", (e) => { (window.__csp = window.__csp || []).push(e.blockedURI + " (" + e.violatedDirective + ")"); });`;
/** Finite animations jump to their end state. */
export const FREEZE_MOTION_SCRIPT = `(() => {
  const s = document.createElement("style");
  s.textContent = "*,*::before,*::after{animation-duration:0s!important;animation-delay:0s!important;transition:none!important;scroll-behavior:auto!important}";
  document.head.appendChild(s);
})()`;
/** What a settle wait returns: how long it waited and whether it gave up (the view was still changing). */
export interface SettleWait {
  capped: boolean;
  waited: number;
}
/** Defines `settle(quiet, max)`: resolves when nothing in the document changed for `quiet` ms (any DOM mutation or size change), or after `max` ms. */
export const SETTLE_SCRIPT = `const settle = (quiet, max) => new Promise((done) => {
  let last = Date.now();
  const start = last, touch = () => { last = Date.now(); };
  const mo = new MutationObserver(touch), ro = new ResizeObserver(touch);
  mo.observe(document, { subtree: true, childList: true, attributes: true, characterData: true }); ro.observe(document.documentElement);
  const tick = () => Date.now() - last < quiet && Date.now() - start < max ? setTimeout(tick, 50) : (mo.disconnect(), ro.disconnect(), done({ capped: Date.now() - last < quiet, waited: Date.now() - start }));
  tick();
});`;
/** Switches the document to the view with this route (hash `#/<route>`) and waits for it to settle; returns a `SettleWait`. */
export const switchViewScript = (
  route: string,
  quietMs: number,
  maxMs: number,
) => `(async () => {
  ${SETTLE_SCRIPT}
  scrollTo(0, 0);
  location.hash = ${JSON.stringify(viewHash(route))};
  return settle(${quietMs}, ${maxMs});
})()`;
/** One scroll pass over the page so reveal-on-scroll content appears, back to the top, then `tail` (script text that may use `settle`). */
export const revealScript = (tail: string, stepMs: number) => `(async () => {
  ${SETTLE_SCRIPT}
  const h = Math.max(document.documentElement.scrollHeight, document.body.scrollHeight);
  const step = Math.max(200, innerHeight * 0.8);
  for (let y = 0, n = 0; y < h && n < 80; y += step, n++) { scrollTo(0, y); await new Promise((r) => setTimeout(r, ${stepMs})); }
  scrollTo(0, 0);
  ${tail}
})()`;
