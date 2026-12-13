import { describe, expect, it } from "vitest";
import {
  CheckUsageError,
  DOCUMENT_TIMEOUT_DEFAULT_MS,
  DOCUMENT_TIMEOUT_MAX_MS,
  DOCUMENT_TIMEOUT_MIN_MS,
  PER_VIEW_ALLOWANCE_MS,
  RUN_SETUP_ALLOWANCE_MS,
  RUN_TIMEOUT_MAX_MS,
  SIBLING_TIMEOUT_MS,
  RunBudget,
  ProposalSelectionError,
  declaredViews,
  A11Y_PER_VIEW_ALLOWANCE_MS,
  documentBudgetMs,
  launchWithin,
  parseCheckArguments,
  requireFreeProposal,
  runBounded,
  timeoutMessage,
  viewHash,
} from "../../src/core/check-views";

const USAGE = "Usage: tsx scripts/x.ts [options] < bundle.json";

describe("declaredViews", () => {
  it("lists the views of a document in declaration order, with id and route only", () => {
    expect(
      declaredViews({
        views: [
          { id: "home", name: "Home", route: "/" },
          { id: "reports", name: "Reports", route: "/reports" },
        ],
      }),
    ).toEqual([
      { id: "home", route: "/" },
      { id: "reports", route: "/reports" },
    ]);
  });

  it("is empty for a document without views", () => {
    expect(declaredViews({})).toEqual([]);
    expect(declaredViews({ views: [] })).toEqual([]);
  });

  it("switches views by the route as a hash", () => {
    expect(viewHash("/")).toBe("#/");
    expect(viewHash("/reports/2024")).toBe("#/reports/2024");
  });
});

describe("requireFreeProposal", () => {
  const proposals = [
    { id: "a", free: { document: "x" } },
    { id: "b" },
    { id: "c", free: { document: "y" } },
  ];

  it("passes a proposal that has a free document and returns nothing else", () => {
    expect(() => requireFreeProposal(proposals, "a")).not.toThrow();
  });

  it("names an unknown id and lists the ids of the bundle", () => {
    expect(() => requireFreeProposal(proposals, "zzz")).toThrow(
      new ProposalSelectionError(
        'Unknown proposal "zzz". The bundle has: a, b, c.',
      ),
    );
  });

  it("rejects a proposal without a free document", () => {
    expect(() => requireFreeProposal(proposals, "b")).toThrow(
      'Proposal "b" has no free document to check. Proposals with a free document: a, c.',
    );
  });
});

describe("parseCheckArguments", () => {
  it("defaults to text output, every proposal and the default budget", () => {
    expect(parseCheckArguments([], USAGE)).toEqual({ json: false });
  });

  it("accepts --assets, --proposal, --timeout-ms and --json in any order", () => {
    expect(
      parseCheckArguments(
        ["--timeout-ms", "5000", "--json", "--proposal", "p1", "--assets", "d"],
        USAGE,
      ),
    ).toEqual({
      json: true,
      assetsDir: "d",
      proposalId: "p1",
      timeoutMs: 5000,
    });
  });

  it("accepts the bounds of --timeout-ms", () => {
    for (const ms of [DOCUMENT_TIMEOUT_MIN_MS, DOCUMENT_TIMEOUT_MAX_MS])
      expect(parseCheckArguments(["--timeout-ms", String(ms)], USAGE)).toEqual({
        json: false,
        timeoutMs: ms,
      });
  });

  it.each([
    [["--proposal"]],
    [["--proposal", "a", "--proposal", "b"]],
    [["--timeout-ms"]],
    [["--timeout-ms", ""]],
    [["--assets", ""]],
    [["--bogus"]],
    [["positional"]],
  ])("rejects %j with the usage text only", (args) => {
    expect(() => parseCheckArguments(args, USAGE)).toThrow(
      new CheckUsageError(USAGE),
    );
    try {
      parseCheckArguments(args, USAGE);
    } catch (error) {
      expect((error as CheckUsageError).message).toBe(USAGE);
      expect((error as CheckUsageError).reason).toBeUndefined();
    }
  });

  it.each(["abc", "1.5", "-1", "0", "999", "300001", "1e3"])(
    "rejects --timeout-ms %j with the allowed range",
    (value) => {
      expect(() => parseCheckArguments(["--timeout-ms", value], USAGE)).toThrow(
        `--timeout-ms must be a whole number of milliseconds from ${DOCUMENT_TIMEOUT_MIN_MS} to ${DOCUMENT_TIMEOUT_MAX_MS}. ${USAGE}`,
      );
    },
  );
});

describe("timeouts", () => {
  it("pins the documented bounds", () => {
    expect({
      DOCUMENT_TIMEOUT_DEFAULT_MS,
      DOCUMENT_TIMEOUT_MIN_MS,
      DOCUMENT_TIMEOUT_MAX_MS,
      RUN_TIMEOUT_MAX_MS,
      PER_VIEW_ALLOWANCE_MS,
      SIBLING_TIMEOUT_MS,
      RUN_SETUP_ALLOWANCE_MS,
    }).toEqual({
      DOCUMENT_TIMEOUT_DEFAULT_MS: 60_000,
      DOCUMENT_TIMEOUT_MIN_MS: 1_000,
      DOCUMENT_TIMEOUT_MAX_MS: 300_000,
      RUN_TIMEOUT_MAX_MS: 1_800_000,
      PER_VIEW_ALLOWANCE_MS: 12_000,
      SIBLING_TIMEOUT_MS: 10_000,
      RUN_SETUP_ALLOWANCE_MS: 30_000,
    });
  });

  it("gives each document its budget until the run bound is nearly spent", () => {
    let now = 0;
    const budget = new RunBudget({
      documentMs: 60_000,
      runMs: 100_000,
      now: () => now,
    });
    expect(budget.next()).toEqual({ ms: 60_000, limit: "document" });
    now = 50_000;
    expect(budget.next()).toEqual({ ms: 50_000, limit: "run" });
    now = 100_000;
    expect(budget.next()).toEqual({ ms: 0, limit: "run" });
    now = 130_000;
    expect(budget.next()).toEqual({ ms: 0, limit: "run" });
  });

  it("counts from the start of the command, so composition and launch use the bound", () => {
    const budget = new RunBudget({
      documentMs: 60_000,
      runMs: 100_000,
      now: () => 70_000,
      startedAt: 20_000,
    });
    expect(budget.next()).toEqual({ ms: 50_000, limit: "run" });
  });

  it("bounds the run by the budgets plus the setup allowance, never above the run maximum", () => {
    expect(RunBudget.runBound(Array(9).fill(60_000))).toBe(570_000);
    expect(RunBudget.runBound(Array(9).fill(300_000))).toBe(RUN_TIMEOUT_MAX_MS);
    expect(RunBudget.runBound([2_000])).toBe(2_000 + RUN_SETUP_ALLOWANCE_MS);
    expect(RunBudget.runBound([60_000, 120_000, 10_000])).toBe(220_000);
  });

  it("grows the default budget of a document with the views it declares", () => {
    expect(documentBudgetMs(0)).toBe(DOCUMENT_TIMEOUT_DEFAULT_MS);
    expect(documentBudgetMs(1)).toBe(DOCUMENT_TIMEOUT_DEFAULT_MS);
    expect(documentBudgetMs(9)).toBe(
      DOCUMENT_TIMEOUT_DEFAULT_MS + 8 * PER_VIEW_ALLOWANCE_MS,
    );
    // Covers a view that never settles: two settle waits at the 3 s cap, with the scroll pass.
    expect(PER_VIEW_ALLOWANCE_MS).toBeGreaterThanOrEqual(2 * 3_000 + 3_000);
  });

  it("gives check a11y its own, larger allowance per view and keeps the layout default as it was", () => {
    expect(documentBudgetMs(9, A11Y_PER_VIEW_ALLOWANCE_MS)).toBe(
      DOCUMENT_TIMEOUT_DEFAULT_MS + 8 * A11Y_PER_VIEW_ALLOWANCE_MS,
    );
    expect(documentBudgetMs(9)).toBe(
      DOCUMENT_TIMEOUT_DEFAULT_MS + 8 * PER_VIEW_ALLOWANCE_MS,
    );
    // Worst case of one view: two settle waits at the 3 s cap, the scroll pass (3 s), the Tab and Shift+Tab presses
    // (100 each, 50 ms a press with its read-back) and 5 s for axe; there is no wait after Escape (the check never presses it).
    expect(A11Y_PER_VIEW_ALLOWANCE_MS).toBeGreaterThanOrEqual(
      2 * 3_000 + 3_000 + 2 * 100 * 50 + 5_000,
    );
    expect(A11Y_PER_VIEW_ALLOWANCE_MS).toBeGreaterThan(PER_VIEW_ALLOWANCE_MS);
  });

  it("explains which limit was hit", () => {
    expect(timeoutMessage("p1", "document", 60_000)).toBe(
      "p1 did not finish within 60 s (per-document budget; --timeout-ms changes it)",
    );
    expect(timeoutMessage("p1", "document", 1_500)).toMatch(
      /^p1 did not finish within 1\.5 s/,
    );
    expect(timeoutMessage("p1", "run", 540_000)).toBe(
      "p1 did not finish: the whole check is bounded to 540 s and that time ran out",
    );
  });
});

describe("runBounded", () => {
  it("returns the value and closes everything it was asked to track", async () => {
    const closed: string[] = [];
    const result = await runBounded(1_000, async (track) => {
      track({ close: async () => void closed.push("a") });
      track({ close: async () => void closed.push("b") });
      return 42;
    });
    expect(result).toEqual({ timedOut: false, value: 42 });
    expect(closed.sort()).toEqual(["a", "b"]);
  });

  it("gives up on work that never finishes, within the bound, and closes what it tracked", async () => {
    const closed: string[] = [];
    const started = Date.now();
    const result = await runBounded(
      50,
      async (track) => {
        track({ close: async () => void closed.push("page") });
        await new Promise(() => undefined);
      },
      50,
    );
    expect(result).toEqual({ timedOut: true });
    expect(Date.now() - started).toBeLessThan(1_000);
    expect(closed).toEqual(["page"]);
  });

  it("does not wait for a close that hangs", async () => {
    const started = Date.now();
    const result = await runBounded(
      30,
      async (track) => {
        track({ close: () => new Promise(() => undefined) });
        await new Promise(() => undefined);
      },
      60_000,
    );
    expect(result).toEqual({ timedOut: true });
    expect(Date.now() - started).toBeLessThan(1_000);
  });

  it("closes what a timed-out job tracks later", async () => {
    const closed: string[] = [];
    let track!: (c: { close(): Promise<void> }) => void;
    const result = await runBounded(30, async (t) => {
      track = t;
      await new Promise(() => undefined);
    });
    expect(result).toEqual({ timedOut: true });
    track({ close: async () => void closed.push("late") });
    await new Promise((r) => setTimeout(r, 20));
    expect(closed).toEqual(["late"]);
  });

  it("rethrows an error of the work (after closing)", async () => {
    const closed: string[] = [];
    await expect(
      runBounded(1_000, async (track) => {
        track({ close: async () => void closed.push("x") });
        throw new Error("boom");
      }),
    ).rejects.toThrow("boom");
    expect(closed).toEqual(["x"]);
  });
});

describe("launchWithin", () => {
  it("returns the browser when it starts in time", async () => {
    const browser = { close: async () => undefined };
    await expect(launchWithin(1_000, async () => browser)).resolves.toBe(
      browser,
    );
  });

  it("rejects an exhausted budget before invoking the launch at all", async () => {
    let launches = 0;
    const launch = async () => {
      launches++;
      return { close: async () => undefined };
    };
    for (const ms of [0, -250])
      await expect(launchWithin(ms, launch)).rejects.toThrow(
        "The browser did not start within the run bound (0 s): no run time was left",
      );
    expect(launches).toBe(0);
    await expect(launchWithin(1, launch)).resolves.toBeDefined();
    expect(launches).toBe(1);
  });

  it("fails within the bound when the launch never resolves, and closes one that arrives late", async () => {
    const closed: string[] = [];
    let arrive!: (b: { close(): Promise<void> }) => void;
    const started = Date.now();
    await expect(
      launchWithin(
        50,
        () =>
          new Promise<{ close(): Promise<void> }>(
            (resolve) => (arrive = resolve),
          ),
      ),
    ).rejects.toThrow("The browser did not start within the run bound (0.1 s)");
    expect(Date.now() - started).toBeLessThan(1_000);
    arrive({ close: async () => void closed.push("late") });
    await new Promise((r) => setTimeout(r, 20));
    expect(closed).toEqual(["late"]);
  });
});
