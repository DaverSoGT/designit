import { useState } from "react";
import { z } from "zod";
import {
  DesignSpecSchema,
  EvaluationReportSchema,
  ProjectBriefSchema,
  UXAnalysisSchema,
  employeeBrief,
  exportDesignArtifacts,
  generateDemo,
  validateBrief,
  type GenerationResult,
} from "../core";
import { DesignPreview } from "./DesignPreview";

const Comparison = z.object({
  leftId: z.string().max(64),
  rightId: z.string().max(64),
  similarity: z.number().min(0).max(1),
  explanation: z.string().max(2000),
});
const ResultSchema = z.object({
  brief: ProjectBriefSchema,
  analysis: UXAnalysisSchema,
  specs: z.array(DesignSpecSchema).length(6),
  diversity: z.object({
    ok: z.boolean(),
    accepted: z.array(DesignSpecSchema).max(6),
    rejected: z
      .array(
        z.object({ id: z.string().max(100), reason: z.string().max(1000) }),
      )
      .max(60),
    comparisons: z.array(Comparison).max(100),
    attempts: z.number().int().min(0).max(2),
    errors: z.array(z.string().max(1000)).max(30),
  }),
  evaluations: z.array(EvaluationReportSchema).max(6),
  stages: z
    .array(
      z.object({
        name: z.string().max(100),
        durationMs: z.number().nonnegative(),
      }),
    )
    .max(30),
});
type Viewport = "Desktop" | "Tablet" | "Mobile";
const widths: Record<Viewport, number> = {
  Desktop: 1440,
  Tablet: 768,
  Mobile: 390,
};

export function App() {
  const [brief, setBrief] = useState("");
  const [seed, setSeed] = useState("demo");
  const [mode, setMode] = useState<"demo" | "real">("demo");
  const [provider, setProvider] = useState("");
  const [result, setResult] = useState<GenerationResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [viewport, setViewport] = useState<Viewport>("Desktop");
  const [expanded, setExpanded] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  async function selectMode(value: "demo" | "real") {
    setMode(value);
    setProvider("");
    if (value === "real") {
      setProvider("Checking provider status…");
      try {
        const response = await fetch("/api/status");
        if (!response.ok) throw new Error("Status unavailable");
        const status = z
          .object({
            configured: z.boolean(),
            provider: z.string().max(200),
            model: z.string().max(200).nullable(),
          })
          .parse(await response.json());
        setProvider(
          status.configured
            ? `${status.provider} · ${status.model ?? "model unspecified"}`
            : "No credentials configured. Demo works offline.",
        );
      } catch {
        setProvider(
          "Provider status unavailable. Start the local service or use demo.",
        );
      }
    }
  }
  async function generate() {
    setLoading(true);
    setError("");
    try {
      const parsed = validateBrief(JSON.parse(brief));
      let next: GenerationResult;
      if (mode === "demo") next = await generateDemo(parsed, seed);
      else {
        const response = await fetch("/api/generate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ brief: parsed, seed }),
        });
        const text = await response.text();
        if (text.length > 2_000_000)
          throw new Error("Provider response is too large.");
        const payload: unknown = JSON.parse(text);
        if (!response.ok) {
          const failure = z
            .object({ error: z.string().max(1000) })
            .safeParse(payload);
          throw new Error(
            failure.success ? failure.data.error : "Generation failed.",
          );
        }
        next = ResultSchema.parse(payload);
        if (
          next.brief.id !== parsed.id ||
          next.specs.some((spec) => spec.briefId !== parsed.id) ||
          new Set(next.specs.map((spec) => spec.id)).size !== 6
        )
          throw new Error("Provider returned inconsistent design references.");
      }
      if (!next.diversity.ok || next.specs.length !== 6)
        throw new Error(
          next.diversity.errors.join(" ") ||
            "Six valid diverse proposals were not returned.",
        );
      setResult(next);
      setSelected(null);
      setExpanded(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Generation failed.");
    } finally {
      setLoading(false);
    }
  }
  function download(content: string, filename: string, type: string) {
    const url = URL.createObjectURL(new Blob([content], { type }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = filename;
    anchor.click();
    URL.revokeObjectURL(url);
  }
  const chosen = result?.specs.find((spec) => spec.id === selected);
  const artifacts = chosen
    ? exportDesignArtifacts(chosen, {
        revision: 1,
        selectedAt: new Date().toISOString(),
      })
    : null;
  return (
    <div className="studio">
      <header className="studio-header">
        <div className="wordmark">
          <span className="mark">◈</span>
          <span>
            DESIGN ENGINE<small>LOCAL STUDIO / 01</small>
          </span>
        </div>
        <a className="studio-adaptive-link" href="/?workspace=adaptive">
          Conversation workspace (nine directions)
        </a>
        <div className="header-meta">
          <span className="status-dot" /> LOCAL WORKSPACE{" "}
          <span className="header-version">V0.1</span>
        </div>
      </header>
      <main className="studio-main">
        <div className="intro">
          <div>
            <div className="kicker">
              DIRECTION EXPLORER <span> / 001</span>
            </div>
            <h1>
              Make space for
              <br />
              <em>better ideas.</em>
            </h1>
            <p>
              Turn a project brief into six distinct, interactive design
              directions. Compare the thinking, not just the colors.
            </p>
          </div>
          <div className="intro-aside">
            <span>THE WORKFLOW</span>
            <strong>
              Brief <b>→</b> Explore <b>→</b> Select
            </strong>
            <small>Structured inputs. Intentional outputs.</small>
          </div>
        </div>
        <section className="brief-panel">
          <div className="panel-heading">
            <div>
              <div className="kicker">01 / INPUT</div>
              <h2>Project brief</h2>
              <p>
                Provide a structured JSON brief or start with our fictional
                employee example.
              </p>
            </div>
            <button
              className="button subtle"
              onClick={() => setBrief(JSON.stringify(employeeBrief, null, 2))}
            >
              Load example <span>↗</span>
            </button>
          </div>
          <label className="field-label" htmlFor="brief">
            BRIEF JSON <span>Required</span>
          </label>
          <textarea
            id="brief"
            spellCheck={false}
            value={brief}
            onChange={(event) => setBrief(event.target.value)}
            placeholder={'{\n  "schemaVersion": "1.0",\n  ...\n}'}
          />
          <div className="controls">
            <label>
              Seed
              <input
                value={seed}
                maxLength={128}
                onChange={(e) => setSeed(e.target.value)}
              />
            </label>
            <label>
              Generation mode
              <select
                value={mode}
                onChange={(e) =>
                  void selectMode(e.target.value as "demo" | "real")
                }
              >
                <option value="demo">Demo · offline</option>
                <option value="real">Real provider</option>
              </select>
            </label>
            <button
              className="button primary"
              disabled={loading}
              onClick={() => void generate()}
            >
              {loading ? "Generating…" : "Generate six proposals"}{" "}
              <span>↗</span>
            </button>
          </div>
          {provider && (
            <p className="feedback" role="status">
              {provider}
            </p>
          )}
          {error && (
            <div className="error" role="alert">
              <strong>Generation failed.</strong> {error} Your brief is
              preserved. <button onClick={() => void generate()}>Retry</button>
            </div>
          )}
        </section>
        <section className="results">
          <div className="results-heading">
            <div>
              <div className="kicker">02 / EXPLORE</div>
              <h2>
                Design directions{" "}
                <span>{result ? ` / 0${result.specs.length}` : "/ 00"}</span>
              </h2>
              <p>
                Same brief, different answers. Explore each working interface
                before choosing.
              </p>
            </div>
            <div className="viewport-controls" aria-label="Preview viewport">
              <span>VIEWPORT</span>
              {(Object.keys(widths) as Viewport[]).map((view) => (
                <button
                  key={view}
                  aria-pressed={viewport === view}
                  onClick={() => setViewport(view)}
                >
                  {view} <small>{widths[view]}</small>
                </button>
              ))}
            </div>
          </div>
          {loading && (
            <div className="empty" role="status">
              Generating and validating directions…
            </div>
          )}
          {!result && !loading && (
            <div className="empty">
              <span>◇</span>
              <strong>Your directions will appear here</strong>
              <p>Load the example brief and generate to begin exploring.</p>
            </div>
          )}
          {result && (
            <>
              <div className="comparison-note">
                <strong>
                  ◈ &nbsp; Diversity is a heuristic, not a creativity score.
                </strong>
                <span>
                  Structural fingerprints are compared with higher weights for
                  structure, navigation and hierarchy. Human review may find
                  false positives.
                </span>
                <details>
                  <summary>View pairwise comparisons</summary>
                  {result.diversity.comparisons.map((pair, i) => (
                    <p key={i}>
                      <b>
                        {pair.leftId} / {pair.rightId}
                      </b>{" "}
                      — {pair.explanation}
                    </p>
                  ))}
                </details>
              </div>
              <div className="proposal-grid">
                {result.specs.map((spec, index) => {
                  const evaluation = result.evaluations.find(
                    (item) => item.specId === spec.id,
                  );
                  return (
                    <article
                      className={`proposal ${expanded === spec.id ? "expanded" : ""}`}
                      key={spec.id}
                    >
                      <div className="proposal-top">
                        <div>
                          <div className="proposal-index">
                            DIRECTION / {String(index + 1).padStart(2, "0")}{" "}
                            <span>· {spec.layoutFingerprint.structure}</span>
                          </div>
                          <h3>{spec.direction.name}</h3>
                          <p>{spec.direction.rationale}</p>
                        </div>
                        <div className="proposal-actions">
                          <a
                            className="button subtle"
                            href={`?design=${encodeURIComponent(JSON.stringify(spec))}`}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            Open preview
                          </a>
                          <button
                            className="button subtle"
                            aria-expanded={expanded === spec.id}
                            onClick={() =>
                              setExpanded(expanded === spec.id ? null : spec.id)
                            }
                          >
                            {expanded === spec.id ? "Collapse" : "Expand"}
                          </button>
                          <button
                            className={
                              selected === spec.id
                                ? "button selected"
                                : "button subtle"
                            }
                            onClick={() => setSelected(spec.id)}
                          >
                            {selected === spec.id ? "Selected ✓" : "Select"}
                          </button>
                        </div>
                      </div>
                      <div className="tags">
                        {spec.direction.differentiators.map((item) => (
                          <span key={item}>{item}</span>
                        ))}
                      </div>
                      <div
                        className="preview-scroll"
                        aria-label={`${spec.direction.name} ${viewport} preview, horizontally scrollable`}
                        tabIndex={0}
                      >
                        <div
                          className="preview-width"
                          style={{ width: widths[viewport] }}
                        >
                          <DesignPreview spec={spec} />
                        </div>
                      </div>
                      <div className="proposal-footer">
                        <span>● SCHEMA VALIDATED</span>
                        <span>RENDER: NOT AUTOMATICALLY VERIFIED</span>
                        <details>
                          <summary>Evaluation & tokens</summary>
                          <p>{spec.direction.composition}</p>
                          {evaluation ? (
                            <>
                              <p>{evaluation.accessibility.join(" ")}</p>
                              {evaluation.scores.map((score) => (
                                <p key={score.name}>
                                  {score.name}: {score.value.toFixed(2)} —{" "}
                                  {score.explanation}
                                </p>
                              ))}
                              <p>{evaluation.observations.join(" ")}</p>
                            </>
                          ) : (
                            <p>Evaluation unavailable.</p>
                          )}
                          <div className="swatches">
                            {Object.entries(spec.tokens).map(
                              ([name, color]) => (
                                <span key={name}>
                                  <i style={{ background: color }} />
                                  {name}: {color}
                                </span>
                              ),
                            )}
                          </div>
                        </details>
                      </div>
                    </article>
                  );
                })}
              </div>
            </>
          )}
        </section>
        <section className="export-panel">
          <div>
            <div className="kicker">03 / HANDOFF</div>
            <h2>Take the direction forward.</h2>
            <p>
              {chosen
                ? `Selected: ${chosen.direction.name}. Download each artifact separately.`
                : "Select a proposal to unlock its portable design artifacts."}
            </p>
          </div>
          <div className="downloads">
            {artifacts && (
              <>
                <button
                  onClick={() =>
                    download(
                      artifacts.specJson,
                      "design-spec.json",
                      "application/json",
                    )
                  }
                >
                  DesignSpec JSON ↓
                </button>
                <button
                  onClick={() =>
                    download(
                      artifacts.tokensJson,
                      "tokens.json",
                      "application/json",
                    )
                  }
                >
                  Tokens JSON ↓
                </button>
                <button
                  onClick={() =>
                    download(artifacts.css, "tokens.css", "text/css")
                  }
                >
                  CSS variables ↓
                </button>
                <button
                  onClick={() =>
                    download(
                      artifacts.manifestJson,
                      "manifest.json",
                      "application/json",
                    )
                  }
                >
                  Manifest JSON ↓
                </button>
              </>
            )}
          </div>
        </section>
      </main>
      <footer className="studio-footer">
        <span>◈ &nbsp; DESIGN ENGINE</span>
        <span>LOCAL BY DESIGN &nbsp; / &nbsp; BUILT FOR EXPLORATION</span>
      </footer>
    </div>
  );
}
