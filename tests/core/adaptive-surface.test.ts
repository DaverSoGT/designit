import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  AdaptiveContextSchema,
  AdaptiveFreeSchema,
  FREE_DOCUMENT_MAX_BYTES,
  adaptiveSurface,
  freeDocumentMaxBytes,
  validateAdaptiveBundle,
} from "../../src/core/adaptive";
import {
  multiViews,
  padDocument,
  projectOf,
  surfaceBundle,
  surfaceFree,
  view,
  viewsDocument,
} from "../fixtures/adaptive-surface";

const sample = JSON.parse(
  readFileSync("design/generated/shared-workshop/bundle.json", "utf8"),
);
const context = sample.brief.context;
const KIB = 1024;
const bytesOf = (value: string) => new TextEncoder().encode(value).byteLength;

const contextIssues = (input: unknown) => {
  const result = AdaptiveContextSchema.safeParse(input);
  return result.success
    ? []
    : result.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`);
};
const freeIssues = (input: unknown) => {
  const result = AdaptiveFreeSchema.safeParse(input);
  return result.success
    ? []
    : result.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`);
};
const bundleIssues = (input: unknown) => {
  const result = validateAdaptiveBundle(input);
  return result.success
    ? []
    : result.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`);
};

describe("the surface of the context", () => {
  it("is optional and accepts the five surfaces of a new design", () => {
    expect(contextIssues(context)).toEqual([]);
    for (const surface of [
      "landing",
      "spa",
      "dashboard",
      "app-navigation",
      "mobile",
    ])
      expect(contextIssues({ ...context, surface }), surface).toEqual([]);
    expect("surface" in AdaptiveContextSchema.parse(context)).toBe(false);
  });

  it("rejects an unknown surface, including `unknown`", () => {
    for (const surface of ["unknown", "game", "", 3])
      expect(
        contextIssues({ ...context, surface }).join("\n"),
        String(surface),
      ).toMatch(/^surface/);
  });

  it("defaults to the project's kind and must equal it when given", () => {
    const project = projectOf("dashboard");
    const parsed = AdaptiveContextSchema.parse({ ...context, project });
    expect(adaptiveSurface(parsed)).toBe("dashboard");
    expect("surface" in parsed).toBe(false);
    expect(
      contextIssues({ ...context, project, surface: "dashboard" }),
    ).toEqual([]);
    expect(contextIssues({ ...context, project, surface: "landing" })).toEqual([
      'surface: The surface must equal the project kind ("dashboard") when a project is present',
    ]);
  });

  it("resolves no surface without a surface or a project", () => {
    expect(adaptiveSurface(AdaptiveContextSchema.parse(context))).toBe(
      undefined,
    );
    expect(
      adaptiveSurface(
        AdaptiveContextSchema.parse({ ...context, surface: "mobile" }),
      ),
    ).toBe("mobile");
  });
});

describe("the views of a free proposal", () => {
  it("accepts a multi-view document of every surface that needs views", () => {
    for (const surface of [
      "spa",
      "dashboard",
      "app-navigation",
      "mobile",
    ] as const)
      expect(freeIssues(surfaceFree(surface, multiViews)), surface).toEqual([]);
  });

  it("requires at least two views for spa, app-navigation, dashboard and mobile", () => {
    for (const surface of [
      "spa",
      "dashboard",
      "app-navigation",
      "mobile",
    ] as const) {
      expect(
        freeIssues(surfaceFree(surface, multiViews.slice(0, 1))),
        surface,
      ).toEqual([
        `views: ${surface === "app-navigation" ? "An" : "A"} ${surface} document needs at least two views`,
      ]);
      expect(freeIssues(surfaceFree(surface)), surface).toEqual([
        `views: ${surface === "app-navigation" ? "An" : "A"} ${surface} document needs at least two views`,
      ]);
    }
  });

  it("allows a landing with no views or a single view, not two", () => {
    expect(freeIssues(surfaceFree("landing"))).toEqual([]);
    expect(freeIssues(surfaceFree("landing", [view("home", "/")]))).toEqual([]);
    expect(freeIssues(surfaceFree("landing", multiViews.slice(0, 2)))).toEqual([
      "views: A landing document has at most one view besides the component sheet",
    ]);
  });

  it("does not require views when the free proposal declares no surface", () => {
    expect(freeIssues(surfaceFree(undefined))).toEqual([]);
    expect(freeIssues(surfaceFree(undefined, multiViews))).toEqual([]);
  });

  it("rejects a bad id, name or route", () => {
    const bad = (patch: Record<string, unknown>) =>
      freeIssues(
        surfaceFree("spa", [
          { ...view("home", "/"), ...patch },
          view("reports"),
        ]),
      ).join("\n");
    expect(bad({ id: "Home Page" })).toMatch(/^views\.0\.id/);
    expect(bad({ name: "" })).toMatch(/^views\.0\.name/);
    for (const route of ["home", "", "/a b", "/x/", "//", "/a?b", "/é"])
      expect(bad({ route }), route).toMatch(/^views\.0\.route/);
    expect(bad({ extra: 1 })).toMatch(/^views/);
  });

  it("never starts on the component sheet", () => {
    const sheet = view("components");
    expect(
      freeIssues(
        surfaceFree("spa", [sheet, view("home", "/"), view("reports")]),
      ),
    ).toEqual([
      'views.0.id: The first view is the initial one and cannot be the component sheet ("components")',
    ]);
    expect(
      freeIssues(
        surfaceFree("spa", [view("home", "/"), sheet, view("reports")]),
      ),
    ).toEqual([]);
    expect(freeIssues(surfaceFree("landing", [sheet]))).toEqual([
      'views.0.id: The first view is the initial one and cannot be the component sheet ("components")',
    ]);
  });

  it("rejects duplicate ids and duplicate routes", () => {
    const issues = freeIssues(
      surfaceFree("spa", [
        view("home", "/"),
        view("home", "/other"),
        view("reports", "/"),
      ]),
    );
    expect(issues).toContain("views.1.id: View ids must be unique");
    expect(issues).toContain("views.2.route: View routes must be unique");
  });

  it("links the root route only as the whole fragment #/, not as the start of another route", () => {
    const root = surfaceFree("spa", [view("home", "/"), view("reports")]);
    const only = root.document.replace('href="#/"', 'href="#/reports"');
    expect(freeIssues({ ...root, document: only })).toEqual([
      'views.0.route: The route "/" is not linked as #/ in the document',
    ]);
    for (const tail of ['"', "'", " ", ")", ">", ""])
      expect(
        freeIssues({ ...root, document: `${only}<a href=#/reports>#/${tail}` }),
        JSON.stringify(tail),
      ).toEqual([]);
  });

  it("does not search the routes of an oversized list or document", () => {
    const many = Array.from({ length: 5000 }, (_, n) => view(`view-${n}`));
    // The document links none of them: with the searches each view would add an issue.
    const document = viewsDocument(multiViews);
    const started = performance.now();
    const issues = freeIssues({
      surface: "spa",
      views: many,
      document,
      assets: [],
    });
    expect(performance.now() - started).toBeLessThan(1000);
    expect(issues.filter((line) => line.startsWith("views:"))).toHaveLength(1);
    expect(issues.some((line) => /is not linked/.test(line))).toBe(false);
    expect(issues.join("\n")).toMatch(/^views: /m);
    // A document over its cap skips them too, and still reports the cap.
    const big = freeIssues({
      surface: "spa",
      views: [view("home", "/"), view("lost")],
      document: padDocument(document, 128 * KIB + 1),
      assets: [],
    });
    expect(big).toEqual([
      "document: Document exceeds the 128 KiB UTF-8 limit for spa",
    ]);
    // Within both limits the check stays.
    expect(
      freeIssues(surfaceFree("spa", [...multiViews, view("lost", "/lost")]))
        .length,
    ).toBe(0);
    expect(
      freeIssues({
        surface: "spa",
        views: [view("home", "/"), view("lost")],
        document,
        assets: [],
      }),
    ).toEqual([
      'views.1.route: The route "/lost" is not linked as #/lost in the document',
    ]);
  });

  it("bounds the views at twelve", () => {
    const many = (count: number) =>
      Array.from({ length: count }, (_, n) => view(`view-${n}`));
    expect(freeIssues(surfaceFree("spa", many(12)))).toEqual([]);
    expect(freeIssues(surfaceFree("spa", many(13))).join("\n")).toMatch(
      /^views/,
    );
  });

  it("checks that every declared route is linked as #/<route> in the document", () => {
    const views = [
      view("home", "/"),
      view("reports"),
      view("settings", "/a/b"),
    ];
    expect(freeIssues({ ...surfaceFree("spa", views) })).toEqual([]);
    const free = surfaceFree("spa", views);
    expect(
      freeIssues({
        ...free,
        document: free.document.replace("#/reports", "#/reportsx"),
      }),
    ).toEqual([
      'views.1.route: The route "/reports" is not linked as #/reports in the document',
    ]);
    expect(
      freeIssues({
        ...free,
        document: free.document.replace("#/a/b", "#/a"),
      }),
    ).toEqual([
      'views.2.route: The route "/a/b" is not linked as #/a/b in the document',
    ]);
    // A route that is only a prefix of a longer one is not linked.
    expect(
      freeIssues({
        ...free,
        document: free.document.replace("#/reports", "#/reports/2"),
      }),
    ).toEqual([
      'views.1.route: The route "/reports" is not linked as #/reports in the document',
    ]);
  });
});

describe("the document cap per surface", () => {
  it("exports 64 KiB for landing and for no surface, 128 KiB for the others", () => {
    expect(FREE_DOCUMENT_MAX_BYTES).toBe(64 * KIB);
    expect(freeDocumentMaxBytes(undefined)).toBe(64 * KIB);
    expect(freeDocumentMaxBytes("landing")).toBe(64 * KIB);
    for (const surface of [
      "spa",
      "dashboard",
      "app-navigation",
      "mobile",
    ] as const)
      expect(freeDocumentMaxBytes(surface), surface).toBe(128 * KIB);
  });

  it("accepts a landing and a document without surface at exactly 64 KiB and names the limit above it", () => {
    for (const surface of [undefined, "landing"] as const) {
      const at = (bytes: number) => surfaceFree(surface, undefined, bytes);
      expect(freeIssues(at(64 * KIB))).toEqual([]);
      expect(freeIssues(at(64 * KIB + 1))).toEqual([
        surface
          ? "document: Document exceeds the 64 KiB UTF-8 limit for landing"
          : "document: Document exceeds the 64 KiB UTF-8 limit",
      ]);
    }
  });

  it("accepts the other surfaces at exactly 128 KiB and names the limit above it", () => {
    for (const surface of [
      "spa",
      "dashboard",
      "app-navigation",
      "mobile",
    ] as const) {
      const at = (bytes: number) => surfaceFree(surface, multiViews, bytes);
      expect(freeIssues(at(128 * KIB)), surface).toEqual([]);
      expect(freeIssues(at(64 * KIB + 1)), surface).toEqual([]);
      expect(freeIssues(at(128 * KIB + 1)), surface).toEqual([
        `document: Document exceeds the 128 KiB UTF-8 limit for ${surface}`,
      ]);
    }
  });

  it("counts UTF-8 bytes, not characters", () => {
    const free = surfaceFree("spa", multiViews);
    const document = free.document.replace(
      "</body>",
      `${"é".repeat(64 * KIB)}</body>`,
    );
    expect(bytesOf(document)).toBeGreaterThan(128 * KIB);
    expect(freeIssues({ ...free, document })).toEqual([
      "document: Document exceeds the 128 KiB UTF-8 limit for spa",
    ]);
    expect(
      freeIssues({
        ...free,
        document: padDocument(free.document, 128 * KIB),
      }),
    ).toEqual([]);
  });
});

describe("the surface and views of a bundle", () => {
  const spaFree = () => surfaceFree("spa", multiViews);

  it("validates a multi-view bundle end to end, with a 100 KiB document", () => {
    const bundle = surfaceBundle({
      surface: "spa",
      free: () => surfaceFree("spa", multiViews, 100 * KIB),
    });
    expect(bundleIssues(bundle)).toEqual([]);
    const result = validateAdaptiveBundle(bundle);
    expect(result.success && result.data.proposals[0]!.free?.views).toEqual(
      multiViews,
    );
  });

  it("is unchanged without a surface or a project, free proposals need none", () => {
    expect(
      bundleIssues(surfaceBundle({ free: () => surfaceFree(undefined) })),
    ).toEqual([]);
    expect(bundleIssues(surfaceBundle())).toEqual([]);
    expect(bundleIssues(sample)).toEqual([]);
  });

  it("requires every free proposal to declare a surface once the brief has a surface or a project", () => {
    const withBriefSurface = surfaceBundle({
      surface: "spa",
      free: (n) => (n === 2 ? surfaceFree(undefined) : spaFree()),
    });
    expect(bundleIssues(withBriefSurface)).toEqual([
      "proposals.2.free.surface: Every free proposal must declare a surface when the brief has a surface or a project",
    ]);
    const withProject = surfaceBundle({
      project: projectOf("spa"),
      free: (n) => (n === 0 ? surfaceFree(undefined) : spaFree()),
    });
    expect(bundleIssues(withProject)).toEqual([
      "proposals.0.free.surface: Every free proposal must declare a surface when the brief has a surface or a project",
    ]);
    // Structured-only proposals have no free object and need nothing.
    expect(
      bundleIssues(
        surfaceBundle({
          surface: "spa",
          free: (n) => (n === 0 ? spaFree() : undefined),
        }),
      ),
    ).toEqual([]);
  });

  it("makes focused proposals of an existing project use its kind; exploratory ones may differ", () => {
    const free = (n: number) =>
      n < 6 ? spaFree() : surfaceFree("dashboard", multiViews);
    expect(
      bundleIssues(surfaceBundle({ project: projectOf("spa"), free })),
    ).toEqual([]);
    const wrong = surfaceBundle({
      project: projectOf("spa"),
      free: (n) => (n === 1 ? surfaceFree("dashboard", multiViews) : free(n)),
    });
    expect(bundleIssues(wrong)).toEqual([
      'proposals.1.free.surface: A focused proposal of an existing project must use the project kind ("spa"); only exploratory proposals may use another surface',
    ]);
  });

  it("makes focused proposals of a new design use its surface; exploratory ones may differ", () => {
    const free = (n: number) =>
      n < 6 ? spaFree() : surfaceFree("dashboard", multiViews);
    expect(bundleIssues(surfaceBundle({ surface: "spa", free }))).toEqual([]);
    const wrong = surfaceBundle({
      surface: "spa",
      free: (n) => (n === 1 ? surfaceFree("landing") : free(n)),
    });
    expect(bundleIssues(wrong)).toEqual([
      'proposals.1.free.surface: A focused proposal must use the brief surface ("spa"); only exploratory proposals may use another surface',
    ]);
    // Without a brief surface or a project, a free proposal's surface is its own choice.
    expect(
      bundleIssues(
        surfaceBundle({
          free: (n) => (n % 2 ? surfaceFree("landing") : spaFree()),
        }),
      ),
    ).toEqual([]);
  });

  it("requires a components view when the project carries components", () => {
    const project = projectOf("spa", [{ kind: "button", name: "Button" }]);
    const withSheet = [...multiViews, view("components")];
    expect(
      bundleIssues(
        surfaceBundle({ project, free: () => surfaceFree("spa", withSheet) }),
      ),
    ).toEqual([]);
    expect(
      bundleIssues(
        surfaceBundle({
          project,
          free: (n) => surfaceFree("spa", n === 4 ? multiViews : withSheet),
        }),
      ),
    ).toEqual([
      'proposals.4.free.views: Every free proposal needs a view with id "components" (the component sheet) because the project has components',
    ]);
    // No components in the project: the sheet is not required.
    expect(
      bundleIssues(surfaceBundle({ project: projectOf("spa"), free: spaFree })),
    ).toEqual([]);
  });

  it("lets a landing project with components hold its page and the component sheet", () => {
    const project = projectOf("landing", [{ kind: "card", name: "Card" }]);
    const landing = (views: ReturnType<typeof view>[]) =>
      surfaceFree("landing", views);
    expect(
      bundleIssues(
        surfaceBundle({
          project,
          free: () => landing([view("home", "/"), view("components")]),
        }),
      ),
    ).toEqual([]);
    expect(
      bundleIssues(
        surfaceBundle({ project, free: () => landing([view("home", "/")]) }),
      ).join("\n"),
    ).toMatch(/free\.views: .*"components"/);
    expect(
      bundleIssues(
        surfaceBundle({
          project,
          free: () =>
            landing([view("home", "/"), view("pricing"), view("components")]),
        }),
      ),
    ).toEqual(
      expect.arrayContaining([
        "proposals.0.free.views: A landing document has at most one view besides the component sheet",
      ]),
    );
  });

  it("keeps the document cap per surface inside a bundle", () => {
    const over = surfaceBundle({
      surface: "spa",
      free: (n) =>
        surfaceFree("spa", multiViews, n === 3 ? 128 * KIB + 1 : 64 * KIB + 1),
    });
    expect(bundleIssues(over)).toEqual([
      "proposals.3.free.document: Document exceeds the 128 KiB UTF-8 limit for spa",
    ]);
    const landing = surfaceBundle({
      surface: "landing",
      free: () => surfaceFree("landing", undefined, 64 * KIB + 1),
    });
    expect(bundleIssues(landing)[0]).toBe(
      "proposals.0.free.document: Document exceeds the 64 KiB UTF-8 limit for landing",
    );
  });
});

describe("a bundle never throws on its context", () => {
  const withContext = (patch: Record<string, unknown>) => {
    const bundle = surfaceBundle();
    bundle.brief.context = { ...bundle.brief.context, ...patch };
    return bundle;
  };

  it("reports a surface that is not the project kind as an issue", () => {
    const bundle = withContext({
      surface: "spa",
      project: projectOf("landing"),
    });
    expect(() => validateAdaptiveBundle(bundle)).not.toThrow();
    expect(validateAdaptiveBundle(bundle).success).toBe(false);
    expect(bundleIssues(bundle)).toContain(
      'brief.context.surface: The surface must equal the project kind ("landing") when a project is present',
    );
  });

  it("reports any other context error as an issue", () => {
    const cases: Record<string, unknown>[] = [
      { tasks: Array.from({ length: 200 }, (_, n) => `task ${n}`) },
      { projectName: "x".repeat(10_000) },
      { project: { ...projectOf("spa"), confirmedByHuman: false } },
      { surface: "unknown" },
      { project: projectOf("spa"), surface: "mobile", tasks: [] },
      { extra: 1 },
      { providedContent: [{ nope: true }] },
    ];
    for (const patch of cases) {
      const bundle = withContext(patch);
      expect(
        () => validateAdaptiveBundle(bundle),
        JSON.stringify(patch),
      ).not.toThrow();
      expect(validateAdaptiveBundle(bundle).success).toBe(false);
    }
  });
});

describe("the document contract text", () => {
  it("is in the docs, and still names the 64 KiB landing limit", () => {
    const doc = readFileSync("docs/adaptive-engine.md", "utf8");
    expect(doc).toMatch(/128 KiB/);
    expect(doc).toMatch(/#\/<route>/);
    expect(doc).toMatch(/`components`/);
    expect(doc).toContain("at most 64 KiB");
    // The 4 MiB cap is a margin for ordinary HTML, not a bound for every serialization.
    expect(doc).not.toMatch(/1 MiB bundle cap/);
    expect(doc).not.toMatch(/worst case/i);
    expect(doc).toMatch(/nine cap-sized documents of ordinary HTML/);
    expect(readFileSync("src/studio/adaptive-import.ts", "utf8")).not.toMatch(
      /worst case/i,
    );
    expect(viewsDocument(multiViews)).toContain("#/reports");
  });
});
