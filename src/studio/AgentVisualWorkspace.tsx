import { useEffect, useRef, useState } from "react";
import type { AdaptiveBundle } from "../core/adaptive";
import { AdaptivePreview } from "./AdaptivePreview";
import { createFreeDocumentLoader, FreePreview } from "./FreePreview";
import { importAdaptiveBundle } from "./adaptive-import";
import type { FrameMode } from "./phone-frame";
import "./adaptive-workspace.css";
import "./agent-visual.css";

type Snapshot = {
  bundle: AdaptiveBundle;
  selectedId: string | null;
  version: number;
};

const TOKEN_KEY = "agentVisualToken";

interface TokenEnvironment {
  location: Pick<Location, "hash" | "pathname" | "search">;
  history: Pick<History, "state" | "replaceState">;
  sessionStorage: Pick<Storage, "getItem" | "setItem">;
}

/**
 * Takes the browser capability out of the page URL. A free document runs in an
 * `srcdoc` frame, and such a frame falls back to the embedder's URL as its base
 * URL (`document.baseURI`), so a fragment left in the address bar would be
 * readable by it. The token is read from the fragment once, kept in memory (the
 * return value) and in this tab's sessionStorage so a reload still works, and
 * the URL is rewritten without the fragment before anything is rendered. The
 * query string never carries it. A fresh fragment replaces a stored token.
 *
 * The same function runs again on every later fragment re-entry (reopening the
 * shared link in the mounted tab, history navigation, focus, bfcache restore),
 * with the token the workspace currently `held`. The fragment is always
 * scrubbed, whether or not a token is held. Decision when the re-entered token
 * differs from the held one: the newest link wins. It replaces the held token
 * and the stored one, because the person just opened it on purpose (the
 * session may have been restarted). The caller then refreshes; if the new
 * token is rejected the workspace reports the session as unavailable and keeps
 * the proposals already shown, and reopening a valid link recovers.
 */
export function takeBrowserToken(
  env: TokenEnvironment = window as unknown as TokenEnvironment,
  held = "",
): string {
  const fragment = env.location.hash.slice(1);
  if (fragment) {
    try {
      env.sessionStorage.setItem(TOKEN_KEY, fragment);
    } catch {
      // Storage may be blocked; the token then lives in memory only.
    }
    env.history.replaceState(
      env.history.state,
      "",
      env.location.pathname + env.location.search,
    );
    return fragment;
  }
  if (held) return held;
  try {
    return env.sessionStorage.getItem(TOKEN_KEY) ?? "";
  } catch {
    return "";
  }
}

export function AgentVisualWorkspace() {
  const token = useRef<string | null>(null);
  if (token.current === null) token.current = takeBrowserToken();
  const loadDocument = useRef<ReturnType<
    typeof createFreeDocumentLoader
  > | null>(null);
  if (loadDocument.current === null)
    loadDocument.current = createFreeDocumentLoader(() => token.current ?? "");
  const busy = useRef(false);
  const refreshPending = useRef(false);
  const mounted = useRef(false);
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [current, setCurrent] = useState(false);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [view, setView] = useState<"use" | "review">("use");
  const [frame, setFrame] = useState<FrameMode>("phone");
  const controls = useRef<HTMLDivElement>(null);
  const [loading, setLoading] = useState(false);
  const [accepted, setAccepted] = useState(0);
  const [message, setMessage] = useState("Loading proposals…");

  async function readSnapshot() {
    if (!token.current) throw new Error("missing");
    const response = await fetch("/__agent_visual/snapshot", {
      headers: { Authorization: `Bearer ${token.current}` },
      cache: "no-store",
      redirect: "error",
    });
    if (!response.ok) throw new Error("unavailable");
    const data: unknown = await response.json();
    if (!data || typeof data !== "object") throw new Error("invalid");
    const raw = data as Record<string, unknown>;
    const bundle = importAdaptiveBundle(JSON.stringify(raw.bundle));
    if (
      !Number.isSafeInteger(raw.version) ||
      (raw.version as number) < 0 ||
      !(
        raw.selectedId === null ||
        (typeof raw.selectedId === "string" &&
          bundle.proposals.some((p) => p.id === raw.selectedId))
      )
    )
      throw new Error("invalid");
    return {
      bundle,
      selectedId: raw.selectedId as string | null,
      version: raw.version as number,
    };
  }
  function accept(next: Snapshot) {
    setSnapshot(next);
    setAccepted((count) => count + 1);
    setCurrent(true);
    setPreviewId((current) =>
      current && next.bundle.proposals.some((p) => p.id === current)
        ? current
        : (next.selectedId ?? next.bundle.proposals[0]!.id),
    );
  }
  async function refresh(quiet = false) {
    if (busy.current) {
      refreshPending.current = true;
      return;
    }
    busy.current = true;
    setLoading(true);
    try {
      const next = await readSnapshot();
      if (mounted.current) {
        accept(next);
        if (!quiet) setMessage("Proposals refreshed.");
      }
    } catch {
      if (mounted.current) {
        setCurrent(false);
        setMessage(
          "Session unavailable or expired. Ask your agent for a new link, then try again.",
        );
      }
    } finally {
      busy.current = false;
      if (mounted.current) {
        setLoading(false);
        if (refreshPending.current) {
          refreshPending.current = false;
          void refresh(true);
        }
      }
    }
  }
  async function choose() {
    if (busy.current || !current || !snapshot || !previewId) return;
    busy.current = true;
    setLoading(true);
    setCurrent(false);
    try {
      const response = await fetch("/__agent_visual/choose", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token.current}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ id: previewId, version: snapshot.version }),
        cache: "no-store",
        redirect: "error",
      });
      if (!response.ok) throw new Error("choice failed");
      const next = await readSnapshot();
      if (mounted.current) {
        accept(next);
        setMessage(
          next.selectedId === previewId && next.version === snapshot.version + 1
            ? "Choice acknowledged. Tell your agent what you would like to change."
            : "Choice was recorded, but the session changed afterward. Review the current selection.",
        );
      }
    } catch {
      // A failed or uncertain write is never retried automatically. Reconcile with the server.
      try {
        const next = await readSnapshot();
        if (mounted.current) accept(next);
      } catch {
        // Retain previews only; selection remains unknown until a successful read.
      }
      if (mounted.current)
        setMessage(
          "Choice could not be confirmed. Refresh and review the selection before choosing again.",
        );
    } finally {
      busy.current = false;
      if (mounted.current) {
        setLoading(false);
        if (refreshPending.current) {
          refreshPending.current = false;
          void refresh(true);
        }
      }
    }
  }
  /** Scrubs any fragment now; returns whether the held token changed. */
  function scrubUrl(): boolean {
    const held = token.current ?? "";
    const next = takeBrowserToken(undefined, held);
    token.current = next;
    return next !== held;
  }
  useEffect(() => {
    mounted.current = true;
    void refresh();
    // The capability must never stay in the parent URL while mounted: every way
    // the fragment can come back (fragment-only navigation, history, focus,
    // tab becoming visible, bfcache restore) scrubs it before anything else.
    const reenter = () => {
      const changed = scrubUrl();
      if (changed) void refresh();
    };
    const onFocus = () => {
      const changed = scrubUrl();
      void refresh(!changed);
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") reenter();
    };
    window.addEventListener("focus", onFocus);
    window.addEventListener("hashchange", reenter);
    window.addEventListener("popstate", reenter);
    window.addEventListener("pageshow", reenter);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      mounted.current = false;
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("hashchange", reenter);
      window.removeEventListener("popstate", reenter);
      window.removeEventListener("pageshow", reenter);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);
  const proposal = snapshot?.bundle.proposals.find((p) => p.id === previewId);
  const selected = snapshot?.bundle.proposals.find(
    (p) => p.id === snapshot.selectedId,
  );
  const framed = view === "use" && proposal?.free?.surface === "mobile";
  return (
    <div className="adaptive-workspace agent-visual">
      <header>
        <p>LOCAL / AGENT VISUAL SESSION</p>
        <h1>Visual proposals</h1>
        <p>
          Explore the directions, then explicitly choose one. Ask your agent for
          changes and refresh to see the revision.
        </p>
      </header>
      <main>
        <div className="av-status">
          <p role="status" aria-live="polite">
            {message}
          </p>
          <button
            type="button"
            disabled={loading}
            onClick={() => void refresh()}
          >
            Refresh proposals
          </button>
        </div>
        {snapshot && (
          <section>
            <p className="av-selection">
              {!current
                ? "Selection unavailable. Refresh to check the current choice."
                : selected
                  ? `Currently chosen: ${selected.name}`
                  : "No proposal chosen yet."}
            </p>
            <p>Previewing does not change your choice.</p>
            <div className="aw-cards">
              {snapshot.bundle.proposals.map((item, index) => (
                <button
                  type="button"
                  key={item.id}
                  aria-pressed={item.id === previewId}
                  onClick={() => setPreviewId(item.id)}
                >
                  <span>
                    {item.track} / {index + 1}
                  </span>
                  <strong>{item.name}</strong>
                  <small>{item.rationale}</small>
                  {item.tradeoff && <small>Tradeoff: {item.tradeoff}</small>}
                </button>
              ))}
            </div>
            {proposal && (
              <>
                <div className="av-preview-heading">
                  <h2>Previewing: {proposal.name}</h2>
                  <button
                    type="button"
                    aria-disabled={loading || !current}
                    onClick={() => void choose()}
                  >
                    Choose this proposal
                  </button>
                </div>
                <div
                  ref={controls}
                  className={framed ? "aw-actions av-inline" : "aw-actions"}
                  role="group"
                  aria-label="Preview view"
                >
                  <button
                    type="button"
                    aria-pressed={view === "use"}
                    onClick={() => setView("use")}
                  >
                    Use view
                  </button>
                  <button
                    type="button"
                    aria-pressed={view === "review"}
                    onClick={() => setView("review")}
                  >
                    Review view
                  </button>
                </div>
                {framed && (
                  <div
                    className="aw-actions av-inline"
                    role="group"
                    aria-label="Frame size"
                  >
                    <button
                      type="button"
                      aria-pressed={frame === "phone"}
                      onClick={() => setFrame("phone")}
                    >
                      Phone frame
                    </button>
                    <button
                      type="button"
                      aria-pressed={frame === "full"}
                      onClick={() => setFrame("full")}
                    >
                      Full width
                    </button>
                  </div>
                )}
                {proposal.free && view === "use" ? (
                  <FreePreview
                    brief={snapshot.bundle.brief}
                    spec={proposal}
                    version={snapshot.version}
                    retry={accepted}
                    load={loadDocument.current!}
                    frame={frame}
                    controls={controls}
                    scrub={() => {
                      if (scrubUrl()) void refresh();
                    }}
                  />
                ) : (
                  <>
                    {proposal.free && (
                      <p className="av-free-note">
                        This is the structured version. The free version of this
                        proposal appears in the Use view.
                      </p>
                    )}
                    <AdaptivePreview
                      brief={snapshot.bundle.brief}
                      spec={proposal}
                      view={view}
                    />
                  </>
                )}
              </>
            )}
          </section>
        )}
      </main>
    </div>
  );
}
