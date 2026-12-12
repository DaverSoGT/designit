/// <reference types="vite/client" />
// `?raw` gives the text of a file. vitest resolves it natively; the CLI build
// (scripts/build-cli.mjs) resolves it with a small plugin. Either way the text
// is embedded in the bundle, so the installed command reads no repository file.
import adaptiveEngine from "../../docs/adaptive-engine.md?raw";
import agentVisualSession from "../../docs/agent-visual-session.md?raw";
import agentVisualWalkthrough from "../../docs/agent-visual-walkthrough.md?raw";
import guidance from "../core/adaptive-guidance.json" with { type: "json" };

/**
 * `designit guide`: the authoring guidance, the bundle contract and the
 * guidance rules, printed from text embedded at build time. The documents and
 * the guidance JSON stay where they are and are the only source: a topic is a
 * selection of their sections (by heading), never a copy.
 */

export const GUIDE_USAGE = "designit guide [topic]";

export interface GuideTopic {
  name: string;
  /** One line, shown by the listing. */
  summary: string;
  /** The Markdown the topic prints. */
  render(): string;
}

// ---- Markdown sections ------------------------------------------------------

interface Heading {
  level: number;
  title: string;
  /** Index of the heading line. */
  line: number;
}

/** The ATX headings of a document, ignoring `#` lines inside fenced code. */
function headings(lines: string[]): Heading[] {
  const found: Heading[] = [];
  let fence: string | undefined;
  lines.forEach((text, line) => {
    const mark = /^\s*(```+|~~~+)/.exec(text)?.[1];
    if (mark) {
      if (!fence) fence = mark[0];
      else if (mark[0] === fence) fence = undefined;
      return;
    }
    const match = !fence && /^(#{1,6}) +(.+?) *#*$/.exec(text);
    if (match) found.push({ level: match[1]!.length, title: match[2]!, line });
  });
  return found;
}

/** Moves every heading of `lines` by `shift` levels. */
const shiftHeadings = (lines: string[], shift: number) => {
  const marks = new Set(headings(lines).map((heading) => heading.line));
  return lines.map((text, line) =>
    marks.has(line)
      ? text.replace(/^#+/, (hashes) => "#".repeat(hashes.length + shift))
      : text,
  );
};

/**
 * The section titled `title` (its heading and everything up to the next
 * heading of the same or a higher level), with its heading moved to level 2.
 * Throws when the document has no such heading, so a renamed heading breaks
 * the tests instead of silently emptying a topic.
 */
function section(document: string, title: string): string[] {
  const lines = document.split("\n");
  const all = headings(lines);
  const at = all.findIndex((heading) => heading.title === title);
  if (at < 0) throw new Error(`The guidance source has no section "${title}"`);
  const { level, line } = all[at]!;
  const next = all.slice(at + 1).find((heading) => heading.level <= level);
  return shiftHeadings(
    lines.slice(line, next?.line ?? lines.length),
    2 - level,
  );
}

/** What precedes the first `##` of a document, without its `#` title, under a heading of our own. */
function preamble(document: string, title: string): string[] {
  const lines = document.split("\n");
  const first = headings(lines).find((heading) => heading.level === 2);
  const body = lines
    .slice(0, first?.line ?? lines.length)
    .filter((text) => !/^# /.test(text));
  return [`## ${title}`, ...body];
}

// ---- Making the text portable -----------------------------------------------

/** Where each document's text lives in the guide. */
const DOCUMENT_TOPICS: Record<string, string> = {
  "adaptive-engine": "contract",
  "agent-visual-session": "session",
  "agent-visual-walkthrough": "authoring",
};
/** Sections of the session document that belong to another topic than the document's own. */
const ANCHOR_TOPICS: Record<string, string> = {
  "authoring-assets": "authoring",
  "checking-rendered-distinctiveness": "checks",
  "checking-layout-quality": "checks",
  "checking-accessibility": "checks",
};
const command = (topic: string) => `\`designit guide ${topic}\``;

/**
 * The documents point at each other and at repository files. An installed
 * command has neither, so links between documents become `designit guide
 * <topic>`, links to anything else keep only their label, and the bullets and
 * sentences that cite the repository's tests or local calibration runs are dropped.
 */
function portable(text: string): string {
  const kept: string[] = [];
  const lines = text.split("\n");
  for (let n = 0; n < lines.length; n++) {
    if (/^\s*[-*] \*\*(Evidence|Calibration)\b/.test(lines[n]!)) {
      // Drop the bullet and its indented continuation.
      const indented = (line = "") => /^\s+\S/.test(line);
      while (
        indented(lines[n + 1]) ||
        (lines[n + 1] === "" && indented(lines[n + 2]))
      )
        n++;
      continue;
    }
    kept.push(lines[n]!);
  }
  return (
    kept
      .join("\n")
      .replace(
        /\[([^\]]+)\]\(([^)\s]+)\)/g,
        (_link, label: string, target: string) => {
          const file = /([a-z-]+)\.md(?:#(.*))?$/.exec(target);
          const topic =
            file &&
            ((file[2] && ANCHOR_TOPICS[file[2]]) || DOCUMENT_TOPICS[file[1]!]);
          return topic ? `${label} (${command(topic)})` : label;
        },
      )
      .replace(/`?docs\/([a-z-]+)\.md`?/g, (whole, file: string) =>
        command(DOCUMENT_TOPICS[file] ?? "authoring"),
      )
      // Citations of the repository's own tests, in the few shapes the documents use.
      .replace(/ Evidence: .*$/gm, "")
      .replace(/; `tests\/[^`]+` asserts [^.]*\./g, ".")
      .replace(/(?:,| and) pinned by `tests\/[^`]+`/g, "")
      .replace(/ \(a test compares them\)/g, "")
      .replace(/\n{3,}/g, "\n\n")
  );
}

const compose = (title: string, ...parts: string[][]) =>
  portable(
    `# ${title}\n\n${parts.map((part) => part.join("\n").trim()).join("\n\n")}`,
  ).trimEnd() + "\n";

// ---- The rules --------------------------------------------------------------

/** The guidance JSON as Markdown: instructions, principles and primitives. */
function renderRules(): string {
  const list = (value: unknown) =>
    Array.isArray(value) ? value.join(", ") : String(value);
  const lines = [
    `# Guidance rules (${guidance.version})`,
    "",
    "The curated rules the conversation agent follows when it authors a bundle.",
    "",
    "## Instructions",
    "",
    ...guidance.instructions.map((text, n) => `${n + 1}. ${text}`),
    "",
    "## Principles",
    "",
    ...Object.entries(guidance.principles).map(
      ([name, text]) => `- **${name}**: ${text}`,
    ),
    "",
    "## Supported primitives",
    "",
    ...Object.entries(guidance.supportedPrimitives).map(
      ([name, value]) => `- **${name}**: ${list(value)}`,
    ),
    "",
    "## Existing projects",
    "",
    guidance.existingProject.applies,
    "",
    ...guidance.existingProject.instructions.map(
      (text, n) => `${n + 1}. ${text}`,
    ),
    "",
    "## Surfaces and views",
    "",
    guidance.surfaces.applies,
    "",
    ...guidance.surfaces.instructions.map((text, n) => `${n + 1}. ${text}`),
    "",
    ...Object.entries(guidance.surfaces.perSurface).map(
      ([name, entry]) => `- **${name}**: ${entry.shape} ${entry.views}`,
    ),
    "",
    guidance.surfaces.focusedRule,
    "",
    guidance.surfaces.existingProject,
    "",
    guidance.surfaces.componentSheet,
  ];
  return `${portable(lines.join("\n"))}\n`;
}

// ---- The topics -------------------------------------------------------------

export const GUIDE_TOPICS: readonly GuideTopic[] = [
  {
    name: "authoring",
    summary:
      "Free-mode authoring: the goal question, diverge-first concepts, image sources, writing and serving assets.",
    render: () =>
      compose(
        "Authoring free-mode proposals",
        section(agentVisualWalkthrough, "Authoring free-mode proposals"),
        section(agentVisualSession, "Authoring assets"),
        section(
          agentVisualSession,
          "Serving free documents (asset side channel)",
        ),
      ),
  },
  {
    name: "checks",
    summary:
      "Checks before showing a round: rendered distinctiveness, layout quality, accessibility (axe and keyboard) and the Use view frame.",
    render: () =>
      compose(
        "Rendered checks and the Use view",
        section(agentVisualSession, "Checking rendered distinctiveness"),
        section(agentVisualSession, "Checking layout quality"),
        section(agentVisualSession, "Checking accessibility"),
        section(agentVisualSession, "Browser rendering (Use view)"),
      ),
  },
  {
    name: "contract",
    summary:
      "The bundle, proposal and free artifact contract: free.concept, document, asset manifest, the optional project context, caps, rendering duties.",
    render: () =>
      compose(
        "Bundle and free-proposal contract",
        section(adaptiveEngine, "Item detail references"),
        section(adaptiveEngine, "Collection presentations"),
        section(adaptiveEngine, "Free-mode proposals (optional)"),
        section(
          adaptiveEngine,
          "Existing projects (optional `project` context)",
        ),
        section(adaptiveEngine, "Contract and rendering obligations"),
      ),
  },
  {
    name: "session",
    summary:
      "Running a session: serve, --out, the agent protocol, to-design, tokens and links.",
    render: () =>
      compose(
        "Session, saved rounds and hand-off",
        preamble(agentVisualWalkthrough, "The round, step by step"),
        preamble(agentVisualSession, "Commands"),
        section(agentVisualSession, "Saving the round (`--out <dir>`)"),
        section(
          agentVisualSession,
          "Handing the chosen proposal to gentle-design",
        ),
        section(agentVisualSession, "Agent protocol"),
      ),
  },
  {
    name: "rules",
    summary:
      "The adaptive guidance rules, principles, supported primitives and the existing-project (6/3) rules, rendered readably.",
    render: renderRules,
  },
];

/** The text of `designit guide` without a topic. */
export function renderGuideList(): string {
  const width = Math.max(...GUIDE_TOPICS.map((topic) => topic.name.length));
  return [
    "Guidance for authoring designit rounds. Print a topic with `designit guide <topic>`.",
    "",
    ...GUIDE_TOPICS.map(
      (topic) => `  ${topic.name.padEnd(width)}  ${topic.summary}`,
    ),
    "",
  ].join("\n");
}

/** The Markdown of a topic, or `undefined` when there is no such topic. */
export function renderGuide(name: string): string | undefined {
  return GUIDE_TOPICS.find((topic) => topic.name === name)?.render();
}
