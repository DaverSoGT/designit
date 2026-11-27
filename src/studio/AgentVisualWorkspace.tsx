import { useEffect, useRef, useState } from "react";
import type { AdaptiveBundle } from "../core/adaptive";
import { AdaptivePreview } from "./AdaptivePreview";
import { importAdaptiveBundle } from "./adaptive-import";
import "./adaptive-workspace.css";
import "./agent-visual.css";

type Snapshot = {
  bundle: AdaptiveBundle;
  selectedId: string | null;
  version: number;
};

export function AgentVisualWorkspace() {
  const token = useRef(window.location.hash.slice(1));
  const busy = useRef(false);
  const refreshPending = useRef(false);
  const mounted = useRef(false);
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [current, setCurrent] = useState(false);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [view, setView] = useState<"use" | "review">("use");
  const [loading, setLoading] = useState(false);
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
  useEffect(() => {
    mounted.current = true;
    void refresh();
    const onFocus = () => {
      void refresh();
    };
    window.addEventListener("focus", onFocus);
    return () => {
      mounted.current = false;
      window.removeEventListener("focus", onFocus);
    };
  }, []);
  const proposal = snapshot?.bundle.proposals.find((p) => p.id === previewId);
  const selected = snapshot?.bundle.proposals.find(
    (p) => p.id === snapshot.selectedId,
  );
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
                  className="aw-actions"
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
                <AdaptivePreview
                  brief={snapshot.bundle.brief}
                  spec={proposal}
                  view={view}
                />
              </>
            )}
          </section>
        )}
      </main>
    </div>
  );
}
