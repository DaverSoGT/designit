import {
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
} from "react";
import type { AdaptiveBrief, AdaptiveSpec } from "../core/adaptive";
import { adaptiveAppearanceIssues } from "./adaptive-rendering";
import "./adaptive.css";

type Section = AdaptiveSpec["sections"][number];

function PreviewForm({
  section,
  prefix,
}: {
  section: Extract<Section, { kind: "form" }>;
  prefix: string;
}) {
  const [feedback, setFeedback] = useState(false);
  const helperId = `${prefix}-form-help-${section.id}`;
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFeedback(true);
  }
  return (
    <form onSubmit={submit} aria-describedby={helperId}>
      <p id={helperId}>Try editing these fields. Nothing is sent or saved.</p>
      {section.fields.map((field) => {
        const id = `${prefix}-field-${section.id.length}-${section.id}-${field.id}`;
        return (
          <div className="adaptive-field" key={field.id}>
            <label htmlFor={id}>
              {field.label}
              {field.required ? " (required)" : ""}
            </label>
            {field.type === "multiline" ? (
              <textarea id={id} required={field.required} />
            ) : (
              <input id={id} type={field.type} required={field.required} />
            )}
          </div>
        );
      })}
      <button type="submit">Preview inputs</button>
      <p role="status">{feedback ? "Nothing sent or saved." : ""}</p>
    </form>
  );
}

/** Render only a brief and spec obtained from a successful full bundle validation. */
export function AdaptivePreview({
  brief,
  spec,
  view = "review",
}: {
  brief: AdaptiveBrief;
  spec: AdaptiveSpec;
  view?: "use" | "review";
}) {
  const prefix = `adaptive-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const [narrow, setNarrow] = useState(false);
  const [returnInfo, setReturnInfo] = useState<{
    spec: AdaptiveSpec;
    target: string;
    title: string;
    origin: HTMLButtonElement;
  } | null>(null);
  if (returnInfo && returnInfo.spec !== spec) setReturnInfo(null);
  const root = useRef<HTMLElement>(null);
  const pendingFocus = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    const element = pendingFocus.current;
    pendingFocus.current = null;
    if (
      element?.isConnected &&
      (document.activeElement === document.body ||
        document.activeElement === element)
    )
      element.focus({ preventScroll: true });
  }, [narrow]);
  const issues = adaptiveAppearanceIssues(spec.composition.tokens);
  const available = issues.length === 0;
  const narrowRef = useRef(narrow);
  useLayoutEffect(() => {
    const element = root.current;
    if (!element) return;
    const update = () => {
      const next =
        element.getBoundingClientRect().width <= spec.responsive.breakpoint;
      if (next === narrowRef.current) return;
      narrowRef.current = next;
      const active = document.activeElement;
      pendingFocus.current =
        active instanceof HTMLElement && element.contains(active)
          ? active
          : null;
      setNarrow(next);
    };
    const observer = new ResizeObserver(update);
    observer.observe(element, { box: "border-box" });
    update();
    return () => {
      observer.disconnect();
      pendingFocus.current = null;
    };
  }, [available, spec.responsive.breakpoint]);
  if (issues.length)
    return (
      <div role="alert">
        Preview unavailable: insufficient contrast for{" "}
        {issues.map((issue) => issue.pair).join(", ")}. Adjust the supplied
        tokens.
      </div>
    );
  const { composition } = spec;
  const ratio =
    composition.ratio === "leading"
      ? "minmax(0, 1.5fr) minmax(0, 1fr)"
      : composition.ratio === "trailing"
        ? "minmax(0, 1fr) minmax(0, 1.5fr)"
        : `repeat(${composition.columns}, minmax(0, 1fr))`;
  const style = {
    "--adaptive-bg": composition.tokens.background,
    "--adaptive-text": composition.tokens.text,
    "--adaptive-accent": composition.tokens.accent,
    "--adaptive-columns": narrow ? "minmax(0, 1fr)" : ratio,
  } as CSSProperties;
  const order = narrow ? spec.responsive.narrowOrder : spec.order;
  return (
    <article
      ref={root}
      className={`adaptive-preview adaptive-layout-${composition.layout} adaptive-${composition.density} adaptive-type-${composition.typography}`}
      style={style}
    >
      <header
        className={`adaptive-header ${view === "use" ? "adaptive-use-header" : ""}`}
      >
        {view === "use" ? (
          <div>
            <h1>{brief.context.projectName}</h1>
            <p>For: {brief.context.audience.join(", ")}</p>
          </div>
        ) : (
          <strong>{brief.context.projectName}</strong>
        )}
        <span>Preview · Not live</span>
      </header>
      {view === "review" && (
        <div className="adaptive-intro">
          <p>Design direction · {spec.track}</p>
          <h1>{spec.name}</h1>
          <p>{brief.context.description}</p>
          <p>{spec.rationale}</p>
          {spec.tradeoff && <p>Tradeoff: {spec.tradeoff}</p>}
        </div>
      )}
      <div
        className={`adaptive-grid ${!narrow && composition.strategy === "offset" ? "adaptive-offset" : ""}`}
      >
        {order.map((id) => {
          const section = spec.sections.find((item) => item.id === id)!;
          const targetId = `${prefix}-section-${id}`;
          const itemDetail = (item: {
            title: string;
            detailTarget?: string;
          }) =>
            item.detailTarget ? (
              <button
                type="button"
                onClick={(event) => {
                  setReturnInfo({
                    spec,
                    target: item.detailTarget!,
                    title: item.title,
                    origin: event.currentTarget,
                  });
                  document
                    .getElementById(`${prefix}-section-${item.detailTarget}`)
                    ?.focus();
                }}
              >
                View details for {item.title}
              </button>
            ) : null;
          return (
            <section
              id={targetId}
              tabIndex={-1}
              key={id}
              className={`adaptive-section adaptive-align-${section.alignment} adaptive-emphasis-${section.emphasis} ${id === spec.primaryFocus ? "adaptive-primary" : ""}`}
              style={{ gridColumn: `span ${narrow ? 1 : section.span}` }}
            >
              <h2>{section.title}</h2>
              {section.kind === "narrative" && <p>{section.body}</p>}
              {section.kind === "collection" &&
                (section.presentation?.type === "comparison" ? (
                  <div
                    className="adaptive-table-scroll"
                    tabIndex={0}
                    role="region"
                    aria-label={`${section.title} comparison`}
                  >
                    <table>
                      <thead>
                        <tr>
                          <th scope="col">Title and summary</th>
                          {section.presentation.columns.map((column) => (
                            <th scope="col" key={column}>
                              {column}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {section.items.map((item, index) => (
                          <tr key={index}>
                            <th scope="row">
                              {item.title}
                              <p>{item.summary}</p>
                              {itemDetail(item)}
                            </th>
                            {section.presentation?.type === "comparison" &&
                              section.presentation.rows[index]!.values.map(
                                (value, column) => (
                                  <td key={column}>{value}</td>
                                ),
                              )}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : section.presentation?.type === "reading-list" ? (
                  <ol className="adaptive-reading-list">
                    {section.items.map((item, index) => (
                      <li key={index}>
                        <article>
                          <h3>{item.title}</h3>
                          <p>{item.summary}</p>
                          {itemDetail(item)}
                        </article>
                      </li>
                    ))}
                  </ol>
                ) : (
                  <ul>
                    {section.items.map((item, index) => (
                      <li key={index}>
                        <strong>{item.title}</strong>
                        <p>{item.summary}</p>
                        {itemDetail(item)}
                      </li>
                    ))}
                  </ul>
                ))}
              {section.kind === "detail" && (
                <dl>
                  {section.fields.map((field, index) => (
                    <div key={index}>
                      <dt>{field.label}</dt>
                      <dd>{field.value}</dd>
                    </div>
                  ))}
                </dl>
              )}
              {section.kind === "detail" &&
                returnInfo?.spec === spec &&
                returnInfo.target === id && (
                  <button
                    type="button"
                    onClick={() => {
                      const origin = returnInfo.origin;
                      setReturnInfo(null);
                      if (origin.isConnected) origin.focus();
                    }}
                  >
                    Return to {returnInfo.title}
                  </button>
                )}
              {section.kind === "metrics" && (
                <dl>
                  {section.items.map((item, index) => (
                    <div key={index}>
                      <dt>{item.label}</dt>
                      <dd>
                        {item.value}{" "}
                        <small>
                          {brief.context.providedContent[item.contentIndex]!
                            .provenance === "illustrative"
                            ? "Illustrative"
                            : "Provided"}
                        </small>
                      </dd>
                    </div>
                  ))}
                </dl>
              )}
              {section.kind === "form" && (
                <PreviewForm section={section} prefix={prefix} />
              )}
              {section.action && (
                <button
                  type="button"
                  onClick={() =>
                    document
                      .getElementById(
                        `${prefix}-section-${section.action!.target}`,
                      )
                      ?.focus()
                  }
                >
                  {section.action.label}
                  {!/^go to\b/i.test(section.action.label) &&
                    ` — Go to ${spec.sections.find((target) => target.id === section.action!.target)!.title}`}
                </button>
              )}
              {view === "review" &&
                spec.decisions
                  .filter((decision) => decision.sectionId === id)
                  .map((decision, index) => (
                    <details key={index}>
                      <summary>Design rationale · {decision.ruleId}</summary>
                      <p>{decision.rationale}</p>
                    </details>
                  ))}
            </section>
          );
        })}
      </div>
    </article>
  );
}
