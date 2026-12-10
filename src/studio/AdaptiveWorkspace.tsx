import { useEffect, useRef, useState } from "react";
import type { AdaptiveBundle } from "../core/adaptive";
import { createConversationRequest } from "../core/adaptive-workflow";
import { AdaptivePreview } from "./AdaptivePreview";
import { FreeVersionNote } from "./FreePreview";
import {
  generatedBundlePath,
  importAdaptiveBundle,
  MAX_BUNDLE_BYTES,
  MAX_BUNDLE_MIB,
} from "./adaptive-import";
import "./adaptive-workspace.css";

const emptyContext = {
  id: "project",
  projectName: "",
  description: "",
  clientRequests: [],
  projectNeeds: [],
  audience: [],
  tasks: [],
  entities: [],
  views: [],
  constraints: [],
  successGoals: [],
  providedContent: [],
};
const bytes = (value: string) => new TextEncoder().encode(value).byteLength;
function download(name: string, value: unknown) {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(value, null, 2)], { type: "application/json" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}
async function readResponse(response: Response) {
  if (!response.ok || !response.body) throw new Error("Could not load bundle.");
  const length = response.headers.get("content-length");
  if (length && Number(length) > MAX_BUNDLE_BYTES)
    throw new Error(`Bundle exceeds the ${MAX_BUNDLE_MIB} MiB size limit.`);
  const reader = response.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let total = 0;
  let text = "";
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_BUNDLE_BYTES) {
        await reader.cancel();
        throw new Error(`Bundle exceeds the ${MAX_BUNDLE_MIB} MiB size limit.`);
      }
      text += decoder.decode(value, { stream: true });
    }
    return text + decoder.decode();
  } finally {
    reader.releaseLock();
  }
}

export function AdaptiveWorkspace() {
  const [draft, setDraft] = useState(JSON.stringify(emptyContext, null, 2));
  const [paste, setPaste] = useState("");
  const [bundle, setBundle] = useState<AdaptiveBundle | null>(null);
  const [selected, setSelected] = useState("");
  const [view, setView] = useState<"use" | "review">("use");
  const [message, setMessage] = useState("");
  const [questions, setQuestions] = useState<string[]>([]);
  const [request, setRequest] =
    useState<ReturnType<typeof createConversationRequest>["request"]>(null);
  const [loading, setLoading] = useState(false);
  const serial = useRef(0);
  function review() {
    try {
      const result = createConversationRequest(JSON.parse(draft));
      setQuestions(result.issues.map((issue) => issue.question));
      setRequest(result.request);
      setMessage(
        result.issues.length
          ? "Answer the missing questions before requesting directions."
          : "Context ready for a conversation agent.",
      );
    } catch {
      setRequest(null);
      setQuestions([]);
      setMessage(
        "Invalid context JSON or fields. Check the schema and try again.",
      );
    }
  }
  function accept(text: string, token: number) {
    const next = importAdaptiveBundle(text);
    if (serial.current !== token) return;
    setBundle(next);
    setSelected(next.proposals[0]!.id);
    setMessage(
      "Bundle accepted: six focused and three exploratory directions.",
    );
  }
  async function load(work: () => Promise<string>) {
    const token = ++serial.current;
    setLoading(true);
    setMessage("Loading bundle…");
    try {
      accept(await work(), token);
    } catch (error) {
      if (serial.current === token)
        setMessage(
          `Import failed: ${error instanceof Error ? error.message : "Unknown error"} Previous selection is unchanged.`,
        );
    } finally {
      if (serial.current === token) setLoading(false);
    }
  }
  useEffect(() => {
    const slug = new URLSearchParams(window.location.search).get("bundle");
    if (slug === null) return;
    const path = generatedBundlePath(slug);
    if (!path) {
      setMessage("Invalid example slug; no bundle was requested.");
      return;
    }
    void load(async () =>
      readResponse(await fetch(path, { redirect: "error" })),
    );
    return () => {
      serial.current++;
    };
  }, []);
  const proposal = bundle?.proposals.find((item) => item.id === selected);
  return (
    <div className="adaptive-workspace">
      <header>
        <a href="/">← Legacy six-direction Studio</a>
        <p>LOCAL / CONVERSATION WORKSPACE</p>
        <h1>Conversation workspace</h1>
        <p>
          Bring your project context to your conversation agent, then review its
          complete bundle here. This workspace cannot call the host conversation
          model and needs no API key.
        </p>
      </header>
      <main>
        <section>
          <h2>1. Draft project context</h2>
          <p>
            Edit the JSON using your client’s information. Arrays contain
            strings; providedContent records use text and provenance (provided
            or illustrative). No project facts are filled in for you.
          </p>
          <label htmlFor="adaptive-context">Context JSON</label>
          <textarea
            id="adaptive-context"
            rows={15}
            value={draft}
            onChange={(event) => {
              const value = event.target.value;
              if (bytes(value) > MAX_BUNDLE_BYTES) {
                setMessage(
                  `Context exceeds the ${MAX_BUNDLE_MIB} MiB size limit.`,
                );
                return;
              }
              setDraft(value);
              setRequest(null);
            }}
          />
          <div className="aw-actions">
            <button onClick={review}>Review context</button>
            <button
              disabled={!request}
              onClick={() => download("adaptive-request.json", request)}
            >
              Download request
            </button>
          </div>
          {questions.length > 0 && (
            <div>
              <h3>Questions to resolve</h3>
              <ul>
                {questions.map((question) => (
                  <li key={question}>{question}</li>
                ))}
              </ul>
            </div>
          )}
          <p>
            Give the request to your conversation agent. Ask it to read the
            manual, resolve missing facts and return a full nine-proposal JSON
            bundle. The request is input, not generated output.
          </p>
        </section>
        <section>
          <h2>2. Import agent-authored bundle</h2>
          <p>
            Paste or choose a JSON file, maximum {MAX_BUNDLE_MIB} MiB UTF-8. The
            full artifact is validated before the current preview changes.
          </p>
          <label htmlFor="adaptive-bundle">Bundle JSON</label>
          <textarea
            id="adaptive-bundle"
            rows={8}
            value={paste}
            onChange={(event) => {
              const value = event.target.value;
              if (bytes(value) > MAX_BUNDLE_BYTES) {
                setMessage(
                  `Bundle exceeds the ${MAX_BUNDLE_MIB} MiB size limit; previous input and selection are unchanged.`,
                );
                return;
              }
              setPaste(value);
            }}
          />
          <div className="aw-actions">
            <button onClick={() => void load(async () => paste)}>
              Import pasted bundle
            </button>
            <label className="aw-file">
              Choose bundle file{" "}
              <input
                type="file"
                accept="application/json,.json"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (!file) return;
                  void load(async () => {
                    if (file.size > MAX_BUNDLE_BYTES)
                      throw new Error(
                        `Bundle exceeds the ${MAX_BUNDLE_MIB} MiB size limit.`,
                      );
                    return file.text();
                  });
                  event.target.value = "";
                }}
              />
            </label>
          </div>
          <p>
            Examples:{" "}
            <a href="/?workspace=adaptive&amp;bundle=shared-workshop">
              Shared workshop
            </a>{" "}
            ·{" "}
            <a href="/?workspace=adaptive&amp;bundle=reading-archive">
              Reading archive
            </a>
          </p>
          <p role="status" aria-live="polite">
            {message}
            {loading ? " Please wait." : ""}
          </p>
        </section>
        {bundle && (
          <section>
            <h2>3. Review nine directions</h2>
            <p>
              Accepted preview uses the imported brief, not your current context
              draft. Inputs are local previews: nothing is sent or saved.
              Structural variety does not establish design quality.
            </p>
            <div className="aw-actions">
              <button onClick={() => download("adaptive-bundle.json", bundle)}>
                Export full bundle
              </button>
              <button
                disabled={!proposal}
                onClick={() =>
                  download("adaptive-selection.json", {
                    schemaVersion: "1.0",
                    kind: "adaptive-proposal-handoff",
                    brief: bundle.brief,
                    proposal,
                  })
                }
              >
                Export selected proposal and brief
              </button>
            </div>
            <div className="aw-cards">
              {bundle.proposals.map((item, index) => (
                <button
                  key={item.id}
                  aria-pressed={item.id === selected}
                  onClick={() => {
                    serial.current++;
                    setLoading(false);
                    setSelected(item.id);
                  }}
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
                <h3>Selected: {proposal.name}</h3>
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
                {proposal.free && <FreeVersionNote />}
                <AdaptivePreview
                  brief={bundle.brief}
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
