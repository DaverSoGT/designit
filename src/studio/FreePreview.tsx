import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
  type RefObject,
} from "react";
import type { AdaptiveBrief, AdaptiveSpec } from "../core/adaptive";
import { AdaptivePreview } from "./AdaptivePreview";
import {
  PHONE_HEIGHT,
  PHONE_WIDTH,
  phoneScale,
  phoneScaleLabel,
  type FrameMode,
} from "./phone-frame";

/**
 * Free-mode proposals: a model-authored document rendered only inside an
 * opaque-origin sandbox (`allow-scripts`, never `allow-same-origin`). The frame
 * receives the composed document as `srcdoc`; no token or URL is passed in.
 * Network isolation also needs the embedding page's `frame-src about:` policy,
 * which the agent visual session sets on its HTML (docs/agent-visual-session.md).
 */
export type FreeDocumentResult =
  { ok: true; document: string } | { ok: false; status: number };

/** Loads one composed document; the caller owns the capability and sends it as a header. */
export type FreeDocumentLoader = (
  id: string,
  signal: AbortSignal,
) => Promise<FreeDocumentResult>;

/**
 * `token` may be a getter so the loader always uses the capability the
 * workspace currently holds (it can be replaced when a fresh link is opened).
 */
export function createFreeDocumentLoader(
  tokenSource: string | (() => string),
  fetcher: typeof fetch = fetch,
): FreeDocumentLoader {
  return async (id, signal) => {
    const token =
      typeof tokenSource === "function" ? tokenSource() : tokenSource;
    if (!token) return { ok: false, status: 401 };
    const response = await fetcher(
      `/__agent_visual/document?id=${encodeURIComponent(id)}`,
      {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
        redirect: "error",
        signal,
      },
    );
    if (!response.ok) return { ok: false, status: response.status };
    const data: unknown = await response.json();
    const raw = data && typeof data === "object" ? (data as object) : {};
    const { id: replied, document } = raw as Record<string, unknown>;
    if (replied !== id || typeof document !== "string")
      return { ok: false, status: 502 };
    return { ok: true, document };
  };
}

/** Plain-language reason shown to the person; never the server's own text. */
export function freeErrorMessage(status: number): string {
  if (status === 422)
    return "The free version could not be shown because one of its images or files has a problem. Ask your agent to fix it.";
  if (status === 413)
    return "The free version is too large to show here. Ask your agent for a lighter one.";
  if (status === 404)
    return "This proposal's free version is not available in the session.";
  return "The free version could not be loaded. Refresh the proposals to try again.";
}

/** The part of `Location` the capability guard looks at. */
export type LocationHash = Pick<Location, "hash">;

/**
 * Defensive guard: the capability only ever travels in the URL fragment, and a
 * `srcdoc` frame inherits the embedder's URL as its base URL. A frame is never
 * created while the page URL has any fragment (the tool's own URLs have none
 * once the workspace has taken the token out). Fails open only where there is
 * no `window` (server rendering has no frames to protect).
 */
export function locationCarriesCapability(
  location: LocationHash | undefined = typeof window === "undefined"
    ? undefined
    : window.location,
): boolean {
  return location !== undefined && location.hash !== "";
}

export type FreeState =
  | { status: "loading" }
  | { status: "ok"; document: string }
  | { status: "error"; message: string };

const FREE_CAPTION =
  "Free version. It runs in an isolated frame and cannot reach this page.";
/** Must match the `.av-phone` border in agent-visual.css. */
const PHONE_BORDER = 8;
/** Room kept below the phone when it is fitted to the window. */
const PHONE_MARGIN = 16;

/**
 * Frame of a mobile document. Both modes render the same element tree and only
 * change classes and sizes, so toggling never reloads the document.
 */
function MobileFrame({
  mode,
  controls,
  children,
}: {
  mode: FrameMode;
  /** Top of what must stay in the window together with the phone. */
  controls?: RefObject<HTMLElement | null>;
  children: ReactNode;
}) {
  const stage = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  useLayoutEffect(() => {
    const element = stage.current!;
    const measure = () => {
      // A distance between two elements, so scrolling does not change it. A
      // longer caption only ever shrinks the phone, so this cannot oscillate.
      const top = controls?.current ?? element.parentElement!;
      const above =
        element.getBoundingClientRect().top - top.getBoundingClientRect().top;
      setScale(
        phoneScale(
          element.clientWidth - 2 * PHONE_BORDER,
          window.innerHeight - above - 2 * PHONE_BORDER - PHONE_MARGIN,
        ),
      );
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    window.addEventListener("resize", measure);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [mode]);
  const phone = mode === "phone";
  return (
    <div className="av-free">
      <p className="av-free-caption">
        {phone ? `${FREE_CAPTION} ${phoneScaleLabel(scale)}` : FREE_CAPTION}
      </p>
      <div ref={stage}>
        <div
          className={phone ? "av-phone" : undefined}
          style={
            phone
              ? ({
                  width: PHONE_WIDTH * scale,
                  height: PHONE_HEIGHT * scale,
                  "--av-phone-scale": scale,
                } as CSSProperties)
              : undefined
          }
        >
          {children}
        </div>
      </div>
    </div>
  );
}

/** Presentational part: sandboxed frame, or a message with the structured preview as fallback. */
export function FreeView({
  brief,
  spec,
  state,
  location,
  frame = "phone",
  controls,
}: {
  brief: AdaptiveBrief;
  spec: AdaptiveSpec;
  state: FreeState;
  location?: LocationHash;
  /** How a mobile document is shown; other surfaces ignore it. */
  frame?: FrameMode;
  controls?: RefObject<HTMLElement | null>;
}) {
  // The single place a frame is created: refuse while the URL carries a fragment.
  if (state.status === "ok" && locationCarriesCapability(location))
    return (
      <div className="av-free">
        <p className="av-free-placeholder" role="status">
          Securing the session before showing the free version…
        </p>
      </div>
    );
  if (state.status === "ok") {
    const iframe = (
      <iframe
        className="av-free-frame"
        sandbox="allow-scripts"
        srcDoc={state.document}
        title={`${spec.name} — vista libre`}
        referrerPolicy="no-referrer"
      />
    );
    return spec.free?.surface === "mobile" ? (
      <MobileFrame mode={frame} controls={controls}>
        {iframe}
      </MobileFrame>
    ) : (
      <div className="av-free">
        <p className="av-free-caption">{FREE_CAPTION}</p>
        {iframe}
      </div>
    );
  }
  if (state.status === "loading")
    return (
      <div className="av-free">
        <p className="av-free-placeholder" role="status">
          Loading the free version…
        </p>
      </div>
    );
  return (
    <div className="av-free">
      <p className="av-free-error" role="alert">
        {state.message} Showing the structured version instead.
      </p>
      <AdaptivePreview brief={brief} spec={spec} view="use" />
    </div>
  );
}

/**
 * Use view of a proposal that has `free`. The document is refetched when the
 * previewed proposal or the session version changes; while the same proposal is
 * refetched the last result stays visible so the frame does not flash.
 */
export function FreePreview({
  brief,
  spec,
  version,
  retry = 0,
  load,
  scrub,
  location,
  frame,
  controls,
}: {
  brief: AdaptiveBrief;
  spec: AdaptiveSpec;
  version: number;
  /** Bumped by each workspace refresh; retries a failed load only. */
  retry?: number;
  load: FreeDocumentLoader;
  /** Takes the capability out of the URL; called when a frame was held back. */
  scrub?: () => void;
  location?: LocationHash;
  frame?: FrameMode;
  controls?: RefObject<HTMLElement | null>;
}) {
  const [, rerender] = useState(0);
  const [result, setResult] = useState<{ id: string; state: FreeState }>({
    id: spec.id,
    state: { status: "loading" },
  });
  const loader = useRef(load);
  loader.current = load;
  const latest = useRef(result);
  latest.current = result;
  const [reload, setReload] = useState(0);
  useEffect(() => {
    const { id, state } = latest.current;
    if (id === spec.id && state.status === "error") setReload((n) => n + 1);
  }, [retry]);
  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      let state: FreeState;
      try {
        const loaded = await loader.current(spec.id, controller.signal);
        state = loaded.ok
          ? { status: "ok", document: loaded.document }
          : { status: "error", message: freeErrorMessage(loaded.status) };
      } catch {
        if (controller.signal.aborted) return;
        state = { status: "error", message: freeErrorMessage(0) };
      }
      if (!controller.signal.aborted) setResult({ id: spec.id, state });
    })();
    return () => controller.abort();
  }, [spec.id, version, reload]);
  // A result for another proposal is never shown for this one.
  const state: FreeState =
    result.id === spec.id ? result.state : { status: "loading" };
  // While the URL carries the capability FreeView holds the frame back; clean
  // the URL and render again. Runs once per exposure (a scrub that fails does
  // not loop; the next fragment event renders again).
  const exposed = locationCarriesCapability(location);
  useEffect(() => {
    if (!exposed) return;
    scrub?.();
    rerender((count) => count + 1);
    const again = () => rerender((count) => count + 1);
    window.addEventListener("hashchange", again);
    return () => window.removeEventListener("hashchange", again);
  }, [exposed]);
  return (
    <FreeView
      brief={brief}
      spec={spec}
      state={state}
      location={location}
      frame={frame}
      controls={controls}
    />
  );
}

/** The manual workspace has no session server, so it only points at the free version. */
export function FreeVersionNote() {
  return (
    <p className="av-free-note">
      This proposal also has a free version, visible only in the agent visual
      session.
    </p>
  );
}
