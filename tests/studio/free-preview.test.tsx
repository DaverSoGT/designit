import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { takeBrowserToken } from "../../src/studio/AgentVisualWorkspace";
import { importAdaptiveBundle } from "../../src/studio/adaptive-import";
import {
  createFreeDocumentLoader,
  FreeVersionNote,
  FreeView,
  freeErrorMessage,
  locationCarriesCapability,
} from "../../src/studio/FreePreview";

const bundle = importAdaptiveBundle(
  readFileSync("design/generated/shared-workshop/bundle.json", "utf8"),
);
const spec = bundle.proposals[0]!;
const render = (state: Parameters<typeof FreeView>[0]["state"]) =>
  renderToStaticMarkup(
    <FreeView brief={bundle.brief} spec={spec} state={state} />,
  );

describe("FreeView states", () => {
  it("loading shows a status and no frame, and no structured preview yet", () => {
    const html = render({ status: "loading" });
    expect(html).toContain('role="status"');
    expect(html).toContain("Loading the free version");
    expect(html).not.toContain("<iframe");
    expect(html).not.toContain("adaptive-preview");
  });

  it("ok renders only a script-only sandbox with the document as srcdoc", () => {
    const hostile =
      '<!doctype html><html><body><script>alert("x")</script><img src="x" onerror="alert(1)"></body></html>';
    const html = render({ status: "ok", document: hostile });
    expect(html.match(/<iframe/g)).toHaveLength(1);
    expect(html).toContain('sandbox="allow-scripts"');
    expect(html).toContain(`title="${spec.name} — vista libre"`);
    // The document is an escaped attribute value, never markup of the tool page.
    expect(html).not.toContain("<script>");
    expect(html).not.toContain("<img");
    expect(html).toContain("&lt;script&gt;alert(&quot;x&quot;)");
    for (const forbidden of [
      "allow-same-origin",
      "allow-top-navigation",
      "allow-popups",
      "allow-forms",
      "allow-modals",
    ])
      expect(html).not.toContain(forbidden);
    // No src attribute: nothing is loaded by URL.
    expect(html).not.toMatch(/<iframe(\s+[A-Za-z-]+="[^"]*")*?\s+src="/);
    expect(html).not.toContain("adaptive-preview");
  });

  it("error shows a plain message with the structured preview as fallback", () => {
    const html = render({ status: "error", message: freeErrorMessage(422) });
    expect(html).toContain('role="alert"');
    expect(html).toContain("one of its images or files has a problem");
    expect(html).toContain("Showing the structured version instead.");
    expect(html).toContain("adaptive-preview");
    expect(html).not.toContain("<iframe");
  });
});

describe("FreeView per surface", () => {
  const document = "<!doctype html><p>x</p>";
  const surfaced = (surface?: "landing" | "spa" | "dashboard" | "mobile") => ({
    ...spec,
    free: { surface, document, assets: [] },
  });
  const markup = (
    proposal: Parameters<typeof FreeView>[0]["spec"],
    frame?: "phone" | "full",
  ) =>
    renderToStaticMarkup(
      <FreeView
        brief={bundle.brief}
        spec={proposal}
        state={{ status: "ok", document }}
        frame={frame}
      />,
    );
  const iframes = (html: string) => html.match(/<iframe[^>]*>/g) ?? [];

  it("keeps today's markup for every surface that is not mobile, whatever the mode", () => {
    const today =
      '<div class="av-free"><p class="av-free-caption">Free version. It runs in an isolated frame and cannot reach this page.</p>' +
      `<iframe class="av-free-frame" sandbox="allow-scripts" srcDoc="&lt;!doctype html&gt;&lt;p&gt;x&lt;/p&gt;" title="${spec.name} — vista libre" referrerPolicy="no-referrer"></iframe></div>`;
    for (const surface of [undefined, "landing", "spa", "dashboard"] as const)
      for (const frame of [undefined, "phone", "full"] as const)
        expect(markup(surfaced(surface), frame)).toBe(today);
  });

  it("opens a mobile document in the phone frame by default", () => {
    const html = markup(surfaced("mobile"));
    expect(html).toBe(markup(surfaced("mobile"), "phone"));
    expect(html).toContain('class="av-phone"');
    expect(html).toContain("width:390px;height:844px");
    expect(html).toContain("Phone frame 390 × 844.");
    expect(html).not.toContain("shown at");
  });

  it("uses one identical sandboxed iframe in both modes", () => {
    const phone = markup(surfaced("mobile"), "phone");
    const full = markup(surfaced("mobile"), "full");
    expect(iframes(phone)).toHaveLength(1);
    expect(iframes(full)).toEqual(iframes(phone));
    expect(iframes(full)).toEqual(iframes(markup(surfaced(), "full")));
    expect(full).not.toContain('class="av-phone"');
    expect(full).not.toContain("width:390px");
    expect(full).not.toContain("Phone frame");
    // Same element tree in both modes, so React keeps the frame mounted.
    const tags = (html: string) => html.match(/<[a-z/]+/g);
    expect(tags(full)).toEqual(tags(phone));
  });

  it("holds the mobile frame back while the URL carries a fragment", () => {
    const html = renderToStaticMarkup(
      <FreeView
        brief={bundle.brief}
        spec={surfaced("mobile")}
        state={{ status: "ok", document }}
        location={{ hash: "#abc" }}
      />,
    );
    expect(html).not.toContain("<iframe");
  });
});

describe("freeErrorMessage", () => {
  it("is non-technical and distinct for asset, size, missing and generic failures", () => {
    const messages = [422, 413, 404, 500, 0].map(freeErrorMessage);
    expect(new Set(messages).size).toBe(4);
    for (const message of messages) expect(message).not.toMatch(/\d{3}|HTTP/);
  });
});

describe("createFreeDocumentLoader", () => {
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status });
  const signal = new AbortController().signal;

  it("sends the capability only as a header, with the id as the single query parameter", async () => {
    const fetcher = vi.fn(async () =>
      json({ id: "a b", version: 3, document: "<!doctype html>" }),
    );
    const load = createFreeDocumentLoader("secret-token", fetcher);
    expect(await load("a b", signal)).toEqual({
      ok: true,
      document: "<!doctype html>",
    });
    const [url, init] = fetcher.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(url).toBe("/__agent_visual/document?id=a%20b");
    expect(url).not.toContain("secret-token");
    expect(init.headers).toEqual({ Authorization: "Bearer secret-token" });
    expect(init).toMatchObject({ cache: "no-store", redirect: "error" });
    expect(init.signal).toBe(signal);
  });

  it("reports HTTP failures by status without exposing the body", async () => {
    for (const status of [404, 413, 422, 500]) {
      const load = createFreeDocumentLoader("t", async () =>
        json({ error: "detail" }, status),
      );
      expect(await load("x", signal)).toEqual({ ok: false, status });
    }
  });

  it("rejects a reply for another proposal or without a document, and a missing token", async () => {
    const fetcher = vi.fn(async () =>
      json({ id: "other", version: 0, document: "<!doctype html>" }),
    );
    expect(await createFreeDocumentLoader("t", fetcher)("x", signal)).toEqual({
      ok: false,
      status: 502,
    });
    expect(
      await createFreeDocumentLoader("t", async () =>
        json({ id: "x", version: 0 }),
      )("x", signal),
    ).toEqual({ ok: false, status: 502 });
    const none = vi.fn();
    expect(await createFreeDocumentLoader("", none)("x", signal)).toEqual({
      ok: false,
      status: 401,
    });
    expect(none).not.toHaveBeenCalled();
  });
});

describe("manual workspace note", () => {
  it("is one discreet sentence naming the agent session", () => {
    const html = renderToStaticMarkup(<FreeVersionNote />);
    expect(html).toContain("free version");
    expect(html).toContain("agent visual session");
    expect(html).not.toContain("<iframe");
    expect(html.match(/<p/g)).toHaveLength(1);
  });
});

describe("takeBrowserToken", () => {
  function env(hash: string, stored?: string, storageFails = false) {
    const store = new Map<string, string>();
    if (stored !== undefined) store.set("agentVisualToken", stored);
    const calls: unknown[][] = [];
    return {
      store,
      calls,
      env: {
        location: { hash, pathname: "/", search: "?agentVisual=1" },
        history: {
          state: null,
          replaceState: (...args: unknown[]) => calls.push(args),
        },
        sessionStorage: {
          getItem: (key: string) => {
            if (storageFails) throw new Error("denied");
            return store.get(key) ?? null;
          },
          setItem: (key: string, value: string) => {
            if (storageFails) throw new Error("denied");
            store.set(key, value);
          },
        },
      },
    };
  }

  it("moves the fragment into the tab's storage and rewrites the URL without it", () => {
    const { env: fake, store, calls } = env("#abc_DEF-123");
    expect(takeBrowserToken(fake)).toBe("abc_DEF-123");
    expect(store.get("agentVisualToken")).toBe("abc_DEF-123");
    expect(calls).toEqual([[null, "", "/?agentVisual=1"]]);
    expect(String(calls[0]![2])).not.toContain("#");
  });

  it("restores the token after a reload, and a new fragment replaces the stored one", () => {
    const reload = env("", "stored-token");
    expect(takeBrowserToken(reload.env)).toBe("stored-token");
    expect(reload.calls).toEqual([]);
    const relink = env("#fresh", "stored-token");
    expect(takeBrowserToken(relink.env)).toBe("fresh");
    expect(relink.store.get("agentVisualToken")).toBe("fresh");
  });

  it("has no token when there is neither a fragment nor storage, and survives blocked storage", () => {
    expect(takeBrowserToken(env("").env)).toBe("");
    const blocked = env("#kept-in-memory", undefined, true);
    expect(takeBrowserToken(blocked.env)).toBe("kept-in-memory");
    // The fragment still leaves the URL when storage is unavailable.
    expect(blocked.calls).toEqual([[null, "", "/?agentVisual=1"]]);
    expect(takeBrowserToken(env("", undefined, true).env)).toBe("");
  });

  it("scrubs a re-entered fragment even when a token is already held", () => {
    const same = env("#held-token", "held-token");
    expect(takeBrowserToken(same.env, "held-token")).toBe("held-token");
    expect(same.calls).toEqual([[null, "", "/?agentVisual=1"]]);
    // Different token: the newest link wins, in memory and in storage.
    const other = env("#newer", "held-token");
    expect(takeBrowserToken(other.env, "held-token")).toBe("newer");
    expect(other.store.get("agentVisualToken")).toBe("newer");
    expect(other.calls).toEqual([[null, "", "/?agentVisual=1"]]);
    // Without a fragment nothing is rewritten and the held token is kept,
    // including when storage is blocked.
    const quiet = env("", "stored", true);
    expect(takeBrowserToken(quiet.env, "held-token")).toBe("held-token");
    expect(quiet.calls).toEqual([]);
  });
});

describe("capability guard", () => {
  const ok = { status: "ok", document: "<!doctype html><p>x</p>" } as const;
  it("detects any fragment and never creates a frame while one is present", () => {
    expect(locationCarriesCapability({ hash: "" })).toBe(false);
    expect(locationCarriesCapability({ hash: "#abc" })).toBe(true);
    const held = renderToStaticMarkup(
      <FreeView
        brief={bundle.brief}
        spec={spec}
        state={ok}
        location={{ hash: "#abc" }}
      />,
    );
    expect(held).not.toContain("<iframe");
    expect(held).not.toContain("srcDoc");
    expect(held).not.toContain("srcdoc");
    expect(held).toContain('role="status"');
    const clean = renderToStaticMarkup(
      <FreeView
        brief={bundle.brief}
        spec={spec}
        state={ok}
        location={{ hash: "" }}
      />,
    );
    expect(clean.match(/<iframe/g)).toHaveLength(1);
  });
});
