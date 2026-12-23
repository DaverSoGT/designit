import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { GUIDE_TOPICS } from "../../src/cli/guide";

/**
 * The five agents and the designit skill ship in the npm package (`agents/`,
 * `skills/designit/`) and must not depend on this repository. This repository
 * uses the same text (`.pi/agents/`, `.agents/skills/designit/`) as exact
 * copies; this file is what stops the copies from drifting. To refresh them:
 *
 *   cp agents/*.md .pi/agents/ && cp skills/designit/SKILL.md .agents/skills/designit/
 */

const root = process.cwd();
const read = (...path: string[]) => readFileSync(join(root, ...path), "utf8");

const AGENTS = [
  "design-concepts",
  "design-concepts-fallback",
  "design-implementer",
  "design-implementer-fallback",
  "design-verifier",
];

const SKILL_DIR = join("skills", "designit");
const COPIES = [
  {
    from: "agents",
    to: join(".pi", "agents"),
    files: AGENTS.map((n) => `${n}.md`),
  },
  {
    from: SKILL_DIR,
    to: join(".agents", "skills", "designit"),
    files: ["SKILL.md"],
  },
];

/** Every file the package ships for the agents and the skill, with its path. */
const SOURCES = [
  ...AGENTS.map((name) => ({ name, path: join("agents", `${name}.md`) })),
  { name: "designit", path: join(SKILL_DIR, "SKILL.md") },
];

/** Splits a file into its frontmatter fields (in order) and its body. */
function parse(text: string) {
  const match = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(text);
  if (!match) throw new Error("no frontmatter");
  const fields = new Map<string, string>();
  for (const line of match[1]!.split("\n")) {
    const at = line.indexOf(":");
    fields.set(line.slice(0, at), line.slice(at + 1).trim());
  }
  return { fields, body: match[2]! };
}

const sourceText = (path: string) => read(path);

describe("package sources exist", () => {
  it("has the five agents and the skill", () => {
    for (const { path } of SOURCES)
      expect(existsSync(join(root, path)), path).toBe(true);
    expect(readdirSync(join(root, "agents")).sort()).toEqual(
      AGENTS.map((n) => `${n}.md`).sort(),
    );
    expect(readdirSync(join(root, SKILL_DIR))).toEqual(["SKILL.md"]);
  });

  it("ships them in the package", () => {
    const { files } = JSON.parse(read("package.json")) as { files: string[] };
    expect(files).toEqual(expect.arrayContaining(["agents/", "skills/"]));
  });
});

describe("this repository uses the package sources", () => {
  for (const { from, to, files } of COPIES)
    describe(`${to}`, () => {
      it("holds exactly the same files", () => {
        expect(readdirSync(join(root, to)).sort()).toEqual([...files].sort());
      });
      for (const file of files)
        it(`${file} is an exact copy of ${from}/${file}`, () => {
          expect(read(to, file), `run: cp ${from}/${file} ${to}/${file}`).toBe(
            read(from, file),
          );
        });
    });
});

describe("frontmatter", () => {
  const EXPECTED: Record<string, Record<string, string>> = {
    "design-concepts": {
      model: "claude-bridge/claude-fable-5-2",
      thinking: "high",
      tools: "read, grep, find, write",
    },
    "design-concepts-fallback": {
      model: "openai/gpt-6.2-astra",
      thinking: "high",
      tools: "read, grep, find, write",
    },
    "design-implementer": {
      model: "claude-bridge/claude-opus-5-5",
      thinking: "high",
      tools: "read, grep, find, edit, write, bash",
    },
    "design-implementer-fallback": {
      model: "claude-bridge/claude-sonnet-5-5",
      thinking: "high",
      tools: "read, grep, find, edit, write, bash",
    },
    "design-verifier": { thinking: "high", tools: "read, grep, find, bash" },
  };

  for (const [name, expected] of Object.entries(EXPECTED))
    it(`${name} keeps its name, model, thinking and tools`, () => {
      const { fields } = parse(sourceText(join("agents", `${name}.md`)));
      expect(fields.get("name")).toBe(name);
      expect(fields.get("description")).toBeTruthy();
      expect(fields.get("model")).toBe(expected.model);
      expect(fields.get("thinking")).toBe(expected.thinking);
      expect(fields.get("tools")).toBe(expected.tools);
    });

  it("the skill keeps its name and trigger description", () => {
    const { fields } = parse(sourceText(join(SKILL_DIR, "SKILL.md")));
    expect(fields.get("name")).toBe("designit");
    expect(fields.get("description")).toContain("Trigger:");
  });
});

describe("primary and fallback share one body", () => {
  for (const role of ["design-concepts", "design-implementer"])
    it(`${role} and ${role}-fallback have byte-identical bodies`, () => {
      const primary = parse(sourceText(join("agents", `${role}.md`)));
      const fallback = parse(sourceText(join("agents", `${role}-fallback.md`)));
      expect(Buffer.from(fallback.body).equals(Buffer.from(primary.body))).toBe(
        true,
      );
      expect(fallback.fields.get("model")).not.toBe(
        primary.fields.get("model"),
      );
    });
});

describe("no dependency on this repository", () => {
  /** Markdown files that name a file of the human's own project or an output of an agent, not a file of this repository. */
  const ALLOWED_MD = [
    "SKILL.md",
    "concepts.md",
    "design/system.md",
    "odd/tasks/<feature>.md",
  ];
  const stripAllowed = (text: string) =>
    ALLOWED_MD.reduce((rest, name) => rest.split(name).join(""), text);

  for (const { path } of SOURCES) {
    const text = () => read(path);
    describe(path, () => {
      it("names no repository directory or file", () => {
        for (const pattern of [
          /\bdocs\//,
          /\bsrc\//,
          /\bscripts\//,
          /\btests\//,
          /adaptive-guidance/,
          /adaptive-import/,
          /importAdaptiveBundle/,
          /\bnpm run\b/,
          /\btsx\b/,
        ])
          expect(text(), String(pattern)).not.toMatch(pattern);
      });

      it("links to no Markdown file", () => {
        expect(text()).not.toMatch(/\]\([^)]*\.md[^)]*\)/);
        expect(stripAllowed(text())).not.toMatch(/\.md\b/);
      });

      it("uses a node_modules only inside the temporary probe directory", () => {
        for (const match of text().matchAll(/.{0,40}node_modules.{0,20}/g))
          expect(match[0], match[0]).toMatch(/<probe-dir>[^ ]*node_modules/);
      });

      it("mentions only existing designit guide topics and designit commands", () => {
        const topics = GUIDE_TOPICS.map((topic) => topic.name);
        for (const [, topic] of text().matchAll(/designit guide ([a-z-]+)/g))
          expect(topics, `designit guide ${topic}`).toContain(topic);
        const commands = [
          "request",
          "serve",
          "check",
          "to-design",
          "validate",
          "guide",
          "install-browser",
          "assemble",
          "detect",
          "components",
          "timings",
        ];
        for (const [, command] of text().matchAll(/`designit ([a-z][a-z-]*)/g))
          expect(commands, `designit ${command}`).toContain(command);
      });
    });
  }

  it("point every role that authors at the guide topics it needs", () => {
    const calls = (path: string) => [
      ...new Set(
        [...read(path).matchAll(/designit guide ([a-z-]+)/g)].map(
          (match) => match[1],
        ),
      ),
    ];
    const agent = (name: string) => join("agents", `${name}.md`);
    for (const name of ["design-concepts", "design-concepts-fallback"])
      expect(calls(agent(name))).toEqual(
        expect.arrayContaining(["authoring", "contract", "rules"]),
      );
    for (const name of ["design-implementer", "design-implementer-fallback"])
      expect(calls(agent(name))).toEqual(
        expect.arrayContaining(["authoring", "checks", "contract", "rules"]),
      );
    expect(calls(agent("design-verifier"))).toEqual(
      expect.arrayContaining(["checks", "contract"]),
    );
    expect(calls(join(SKILL_DIR, "SKILL.md"))).toContain("authoring");
  });

  it("tell the guide's own src/ and npm mentions are informational", () => {
    for (const { path } of SOURCES.filter(({ name }) => name !== "designit"))
      expect(read(path), path).toMatch(/informational/);
    expect(read(SKILL_DIR, "SKILL.md")).toMatch(/informational/);
  });
});

describe("no per-run installs of the probe libraries", () => {
  const IMPLEMENTERS = ["design-implementer", "design-implementer-fallback"];
  for (const name of [...IMPLEMENTERS, "design-verifier"])
    it(`${name} installs nothing and never names axe's Playwright package`, () => {
      const text = read("agents", `${name}.md`);
      expect(text).not.toMatch(/npm install/);
      expect(text).not.toContain("@axe-core");
    });

  for (const name of IMPLEMENTERS)
    it(`${name} does not install @playwright/test either: designit check a11y carries axe and the keyboard probe`, () => {
      const text = read("agents", `${name}.md`);
      expect(text).not.toContain("@playwright/test");
      expect(text).not.toMatch(/node_modules/);
      expect(text).toMatch(/Do not install anything/);
      expect(text).toMatch(/axe[^.]*keyboard probe[^.]*`designit check a11y`/);
    });

  it("the verifier probes only what the CLI cannot see, with @playwright/test the task provides in a <probe-dir>", () => {
    const text = read("agents", "design-verifier.md");
    expect(text).toContain("@playwright/test");
    expect(text).toMatch(/<probe-dir>[^ ]*node_modules/);
    expect(text).toMatch(/absolute path/);
    expect(text).toMatch(/you install nothing/i);
    expect(text).toMatch(/not run, never as a pass/);
  });

  it("the skill installs @playwright/test once per round in a temporary directory and removes it", () => {
    const text = read(SKILL_DIR, "SKILL.md");
    expect(text).toMatch(/npm install --prefix <probe-dir> @playwright\/test/);
    expect(text.match(/npm install/g)).toHaveLength(1);
    expect(text).not.toContain("@axe-core");
    expect(text).toMatch(/once per round/);
    expect(text).toMatch(/temporary directory/);
    expect(text).toMatch(/absolute path/);
    expect(text).toMatch(/designit install-browser/);
    expect(text).toMatch(/consent/);
    expect(text).toMatch(/remove/i);
  });
});

describe("existing projects (the 6/3 rule)", () => {
  const skill = () => read(SKILL_DIR, "SKILL.md");
  const CONCEPTS = ["design-concepts", "design-concepts-fallback"];
  const IMPLEMENTERS = ["design-implementer", "design-implementer-fallback"];

  describe("the skill", () => {
    it("runs designit detect before it asks the prototype goal", () => {
      const text = skill();
      expect(text).toMatch(/`designit detect`/);
      expect(text).toMatch(/package\.json/);
      expect(text).toMatch(/pubspec\.yaml/);
      expect(text.indexOf("`designit detect`")).toBeLessThan(
        text.indexOf("**Ask the prototype goal**"),
      );
    });

    it("shows the findings in plain words", () => {
      const text = skill();
      for (const part of [
        /plain words/,
        /evidence/,
        /alternatives/,
        /screens/,
        /tokens/,
        /components/,
      ])
        expect(text, String(part)).toMatch(part);
    });

    it("always asks to confirm the kind and to authorize the redesign", () => {
      const text = skill();
      expect(text).toMatch(/ALWAYS ask/);
      expect(text).toMatch(/confirm[^.]*kind/i);
      expect(text).toMatch(/authori[sz]e[^.]*base for a redesign/i);
      expect(text).toMatch(/explicit yes/);
    });

    it("without an explicit yes continues as a new design with no project", () => {
      expect(skill()).toMatch(
        /Without an explicit yes[^.]*new design[^.]*no `project`/,
      );
    });

    it("builds the project context field after a yes and passes it to designit request", () => {
      const text = skill();
      expect(text).toMatch(/`project`/);
      expect(text).toContain("confirmedByHuman: true");
      expect(text).toMatch(/designit request/);
      expect(text).toMatch(/`project\.json`/);
    });

    it("never writes inside the project's source and explains the 6/3 rule", () => {
      const text = skill();
      expect(text).toMatch(/[Nn]ever write[^.]*project's source/);
      expect(text).toMatch(/six[^.]*keep[^.]*screens and navigation/);
      expect(text).toMatch(/three[^.]*explor/);
    });
  });

  describe("the navigation of the project", () => {
    it("the skill shows the inferred navigation and records the confirmed one as Navigation: notes", () => {
      const text = skill();
      expect(text).toMatch(/navigation components and routes/);
      expect(text).toMatch(/confirm or describe how the main screens connect/);
      expect(text).toMatch(/`notes`[^.]*lines starting with "Navigation:"/);
    });

    for (const name of [...CONCEPTS, ...IMPLEMENTERS])
      it(`${name} uses the Navigation: notes as the way the screens connect`, () => {
        expect(read("agents", `${name}.md`)).toMatch(
          /`notes`[^.]*"Navigation:"[^.]*(screens connect|navigation)/,
        );
      });

    it("the verifier marks navigation preservation unverified without a Navigation: note", () => {
      expect(read("agents", "design-verifier.md")).toMatch(
        /no "Navigation:" note[^.]*"unverified"/,
      );
    });
  });

  describe("the Without project.json rule names its section", () => {
    for (const name of IMPLEMENTERS)
      it(`${name} points at the "Existing project" section, not at the next one`, () => {
        const text = read("agents", `${name}.md`);
        expect(text).toMatch(
          /Without `project\.json` the "Existing project" section[^.]*does not apply/,
        );
        expect(text).toContain("## Existing project");
      });

    it("no agent refers to the next section by position", () => {
      for (const name of AGENTS)
        expect(read("agents", `${name}.md`), name).not.toMatch(/next section/);
    });
  });

  describe("the concept agent", () => {
    for (const name of CONCEPTS)
      it(`${name} reads project.json and applies the 6/3 rule`, () => {
        const text = read("agents", `${name}.md`);
        expect(text).toContain("`project.json`");
        expect(text).toMatch(/six focused/i);
        expect(text).toMatch(/three exploratory/i);
        expect(text).toMatch(/keep the confirmed screens and navigation/);
        expect(text).toMatch(/respect or evolve/);
        expect(text).toMatch(/may restructure/);
        expect(text).toMatch(/`group`/);
        expect(text).toMatch(/Without `project\.json`/);
      });

    it("keeps reading only the input directory", () => {
      for (const name of CONCEPTS)
        expect(read("agents", `${name}.md`)).toContain(
          "Do not read anything outside the input directory.",
        );
    });
  });

  describe("the implementer and the verifier", () => {
    for (const name of IMPLEMENTERS)
      it(`${name} builds the confirmed screens and components of the profile`, () => {
        const text = read("agents", `${name}.md`);
        expect(text).toContain("`project.json`");
        expect(text).toMatch(/focused[^.]*confirmed screens and navigation/);
        expect(text).toMatch(/redesign[^.]*components listed/i);
      });

    it("the verifier checks that the focused proposals keep screens and navigation", () => {
      const text = read("agents", "design-verifier.md");
      expect(text).toContain("`project.json`");
      expect(text).toMatch(/6\/3 rule/);
      expect(text).toMatch(/focused[^.]*keep[^.]*screens and navigation/i);
    });
  });
});

describe("surfaces and views (new designs and existing projects)", () => {
  const skill = () => read(SKILL_DIR, "SKILL.md");
  const CONCEPTS = ["design-concepts", "design-concepts-fallback"];
  const IMPLEMENTERS = ["design-implementer", "design-implementer-fallback"];
  const agent = (name: string) => read("agents", `${name}.md`);

  describe("the skill", () => {
    it("asks the surface kind of a new design before the goal question", () => {
      const text = skill();
      expect(text).toMatch(/\*\*Ask the surface\*\*/);
      expect(text.indexOf("**Ask the surface**")).toBeGreaterThan(
        text.indexOf("`designit detect`"),
      );
      expect(text.indexOf("**Ask the surface**")).toBeLessThan(
        text.indexOf("**Ask the prototype goal**"),
      );
      expect(text).toMatch(/no confirmed project/i);
      expect(text).toMatch(/does not make[^.]*obvious/);
      for (const kind of [
        "landing",
        "spa",
        "dashboard",
        "app with navigation",
        "mobile",
      ])
        expect(text, kind).toContain(kind);
    });

    it("passes the answer as context.surface and uses the project kind with a confirmed project", () => {
      const text = skill();
      expect(text).toContain("`context.surface`");
      expect(text).toMatch(/app-navigation/);
      expect(text).toMatch(
        /confirmed project[^.]*surface is the project's (kind|`kind`)/,
      );
    });

    it("tells the human what they will see for that kind", () => {
      const text = skill();
      expect(text).toMatch(/what the human will see/i);
      expect(text).toContain(
        "nine proposals, each a navigable app with its own views",
      );
    });
  });

  describe("the concept agent", () => {
    for (const name of CONCEPTS)
      it(`${name} plans the surface, the views, the navigation shell and the component sheet`, () => {
        const text = agent(name);
        expect(text).toMatch(/`surface`/);
        expect(text).toMatch(/`views`/);
        expect(text).toMatch(/ids, names and routes/);
        expect(text).toMatch(/#\/<route>/);
        for (const shell of [
          "sidebar",
          "top bar",
          "tabs",
          "bottom tab bar",
          "stack",
        ])
          expect(text, shell).toContain(shell);
        expect(text).toMatch(/initial view/);
        expect(text).toMatch(/focused[^.]*(brief|project) surface/);
        expect(text).toMatch(
          /exploratory[^.]*(may change|another) [^.]*surface/,
        );
        expect(text).toMatch(
          /landing[^.]*(none|one) view[^.]*optional `components` view/,
        );
        expect(text).toMatch(/follows? the rules of that surface/);
        expect(text).toMatch(/component sheet/);
        expect(text).toContain("`components`");
      });

    for (const name of CONCEPTS)
      it(`${name} no longer assumes nine landings or one page`, () => {
        const text = agent(name);
        expect(text).not.toMatch(/inside the 64 KiB cap/);
        expect(text).not.toMatch(/Plan around the 64 KiB document cap/);
        expect(text).toMatch(/64 KiB[^.]*landing/);
        expect(text).toMatch(/128 KiB/);
        expect(text).not.toMatch(/nine landings?/i);
      });
  });

  describe("the implementer", () => {
    for (const name of IMPLEMENTERS)
      it(`${name} builds the views with hash navigation and the per-surface shape`, () => {
        const text = agent(name);
        expect(text).toMatch(/#\/<route>/);
        expect(text).toMatch(/`hashchange`/);
        expect(text).toMatch(/initial view/);
        expect(text).toMatch(/every view[^.]*reachable[^.]*own navigation/);
        expect(text).toMatch(/no network/i);
        expect(text).toMatch(/prefers-reduced-motion/);
        expect(text).toMatch(/spa/);
        expect(text).toMatch(/dashboard/);
        expect(text).toMatch(/390 px/);
        expect(text).toMatch(/bottom tab bar/);
        expect(text).toContain("`free.surface`");
        expect(text).toContain("`free.views`");
      });

    for (const name of IMPLEMENTERS)
      it(`${name} switches views in script so navigation works in the sandboxed srcdoc frame`, () => {
        const text = agent(name);
        expect(text).toMatch(/sandboxed[^.]*(srcdoc|frame)/);
        expect(text).toMatch(/embedding page/);
        expect(text).toMatch(/`preventDefault`/);
        expect(text).toMatch(/`location\.hash`[^.]*(when allowed|try)/);
        expect(text).toMatch(/`hashchange`/);
        expect(text).toMatch(/keep[^.]*`href="#\/<route>"`/);
        expect(text).toMatch(/root view[^.]*exactly `#\/`/);
      });

    for (const name of IMPLEMENTERS)
      it(`${name} says the checks also measure a mobile proposal at 390 x 844`, () => {
        const text = agent(name);
        expect(text).toMatch(/both frame widths[^.]*390 × 844[^.]*`mobile`/);
        expect(text).toMatch(
          /every view at both widths[^.]*390 × 844[^.]*`mobile`/,
        );
        expect(text).not.toMatch(/the checks at both widths are the proof/);
      });

    for (const name of IMPLEMENTERS)
      it(`${name} says a mobile proposal's spacing is judged at 390 x 844, where its Use view opens`, () => {
        expect(agent(name)).toMatch(
          /Use frame is about 322 px wide there[^.]*`mobile` proposal is also measured at 390 × 844[^.]*Use view opens in that phone frame/,
        );
      });

    it("the verifier says a mobile proposal is also measured at 390 x 844, where its Use view opens", () => {
      const text = agent("design-verifier");
      expect(text).toMatch(
        /a 322 px frame[^.]*`mobile` proposal is also measured at 390 × 844[^.]*Use view opens in that phone frame/,
      );
      expect(text).toMatch(
        /every view at both widths[^.]*390 × 844[^.]*`mobile`[^.]*`designit check a11y`/,
      );
    });

    it("the skill says the implementer's checks also measure a mobile proposal at 390 x 844", () => {
      expect(sourceText(join(SKILL_DIR, "SKILL.md"))).toMatch(
        /every view at both widths, plus 390 x 844 for a mobile proposal/,
      );
    });

    for (const name of IMPLEMENTERS)
      it(`${name} draws no device around a mobile document, which the Use view frames`, () => {
        const text = agent(name);
        expect(text).toMatch(/own column of about 390 px/);
        expect(text).toMatch(/no device bezel, notch or status bar/);
        expect(text).toMatch(/Use view already frames it/);
      });

    for (const name of IMPLEMENTERS)
      it(`${name} follows the caps and views of each proposal's declared surface`, () => {
        const text = agent(name);
        expect(text).toMatch(/follow[^.]*declared surface/);
        expect(text).toMatch(
          /landing[^.]*one view[^.]*optional `components` view/,
        );
        expect(text).toMatch(/at least two views/);
        expect(text).toMatch(
          /exploratory[^.]*another surface[^.]*that surface's rules/,
        );
      });

    for (const name of IMPLEMENTERS)
      it(`${name} builds the component sheet with states`, () => {
        const text = agent(name);
        expect(text).toContain("`components` view");
        expect(text).toMatch(/default, hover\/focus, disabled/);
        expect(text).toMatch(/error/);
      });

    for (const name of IMPLEMENTERS)
      it(`${name} states the per-surface and bundle caps`, () => {
        const text = agent(name);
        expect(text).toMatch(/64 KiB for a landing/);
        expect(text).toMatch(/128 KiB for the other surfaces/);
        expect(text).toMatch(/4 MiB/);
        expect(text).not.toMatch(/at most 64 KiB UTF-8, `lang`/);
        expect(text).not.toMatch(/share of 64 KiB/);
        expect(text).not.toMatch(/1 MiB/);
        expect(text).toMatch(/share of the per-surface cap/);
      });
  });

  describe("the verifier", () => {
    const text = () => agent("design-verifier");

    it("checks that every declared view is reachable and renders, by hash and by click", () => {
      expect(text()).toMatch(/every declared view/);
      expect(text()).toMatch(/hash/);
      expect(text()).toMatch(/clicking/);
      expect(text()).toMatch(/initial view/);
    });

    it("checks the per-surface shape, the component sheet and the surface rule", () => {
      expect(text()).toMatch(/per-surface shape/);
      expect(text()).toMatch(/component sheet/);
      expect(text()).toMatch(/focused[^.]*surface[^.]*exploratory/);
    });

    it("takes the per-view measures from the CLI checks and does not repeat them by hand", () => {
      expect(text()).not.toMatch(/measure only the initial view/);
      expect(text()).not.toMatch(/per-view legibility pass[^.]*by hand/);
      expect(text()).toMatch(/every declared view/);
      expect(text()).toMatch(/1280/);
      expect(text()).toMatch(/390/);
    });

    it("checks navigation inside the sandboxed frame and the rules of the declared surface", () => {
      expect(text()).toMatch(/sandboxed[^.]*(srcdoc|frame)/);
      expect(text()).toMatch(/`href="#\/<route>"`/);
      expect(text()).toMatch(/exactly `#\/`/);
      expect(text()).toMatch(/declared surface/);
      expect(text()).toMatch(/at least two views/);
      expect(text()).toMatch(/optional `components` view/);
    });

    it("applies the per-surface cap", () => {
      expect(text()).toMatch(/64 KiB for a landing/);
      expect(text()).toMatch(/128 KiB for the other surfaces/);
      expect(text()).not.toMatch(/each document is within 64 KiB\./);
    });
  });
});

describe("round speed: parallel implementers, bounded loops, incremental verification", () => {
  const skill = () => read(SKILL_DIR, "SKILL.md");
  const IMPLEMENTERS = ["design-implementer", "design-implementer-fallback"];
  const agent = (name: string) => read("agents", `${name}.md`);
  /** One step of the skill's numbered flow, from its bold title to the next step. */
  const step = (title: string) => {
    const text = skill();
    const from = text.indexOf(`**${title}**`);
    expect(from, title).toBeGreaterThan(-1);
    const next = text.slice(from + 1).search(/\n\d+\. \*\*/);
    return text.slice(from, next < 0 ? undefined : from + 1 + next);
  };

  describe("the skill launches one implementer per proposal and assembles the bundle", () => {
    it("launches one implementer per proposal in parallel, in batches when the host limits concurrency, and says so", () => {
      const text = step("Implementation");
      expect(text).toMatch(/one `design-implementer` per proposal/);
      expect(text).toMatch(/in parallel/);
      expect(text).toMatch(/nine at once/);
      expect(text).toMatch(/host limits[^.]*batches/);
      expect(text).toMatch(/tell the human/);
      expect(text).toMatch(/fallback[^.]*that proposal only/);
    });

    it("gives each implementer its own directory and assets directory and nothing else to write", () => {
      const text = step("Implementation");
      expect(text).toContain("<round dir>/proposals/<id>/");
      expect(text).toContain("<round dir>/assets/<id>/");
      expect(text).toMatch(/writes only there/);
      expect(text).toContain("`document.html`");
      expect(text).toContain("`free.json`");
    });

    it("assembles bundle.json once with designit assemble, not with a script it writes", () => {
      const text = step("Implementation");
      expect(text).toMatch(/assemble `bundle\.json` once/);
      expect(text).toContain("`designit assemble --round <round dir>`");
      expect(text).not.toContain("assemble.mjs");
      expect(text).not.toMatch(/small script/);
      expect(text).toMatch(/no script of your own/);
      expect(text).toContain("`<round dir>/work/structured.json`");
      expect(text).toMatch(/in the bundle's own order/);
      expect(text).toMatch(/same files give the same bytes/);
      expect(text).toContain("`<round dir>/work/bundle.json`");
      expect(text).toMatch(/never directly in `<round dir>`/);
      expect(text).toMatch(/names every missing or invalid file/);
      expect(text).toMatch(/implementers never write the bundle/);
      expect(text).toContain(
        "Valid bundle: 9 proposals, 9 free documents, 9 concepts.",
      );
    });

    it("lists assemble among the commands that read nothing from stdin", () => {
      expect(skill()).toMatch(
        /except `install-browser`, `guide`, `detect`, `components`, `timings`, `assemble` and `to-design` reads/,
      );
    });

    it("saves the structured bundle where designit assemble reads it, as the only copy", () => {
      const text = step("Concepts");
      expect(text).toContain("`<input dir>/structured.json`");
      expect(text).toMatch(
        /`<input dir>` the folder `<round dir>\/work`[^.]*the one `designit assemble` reads/,
      );
    });

    it("leaves check distinct to itself after the assembly, since it needs all nine documents", () => {
      const text = step("Implementation");
      expect(text).toMatch(/`designit check distinct`[^.]*needs all nine/);
      expect(step("Checks")).toContain("`designit check distinct");
    });

    it("tells every agent the timings file, to set it on its designit commands", () => {
      const text = step("Implementation");
      expect(text).toContain("DESIGNIT_TIMINGS=<round dir>/timings.jsonl");
    });
  });

  describe("the skill checks the assembled bundle and re-checks only what changed", () => {
    it("runs the three checks on the bundle under caffeinate -i on macOS when available", () => {
      const text = step("Checks");
      for (const check of ["distinct", "layout", "a11y"])
        expect(text, check).toContain(`designit check ${check}`);
      expect(text).toMatch(/macOS/);
      expect(text).toContain("caffeinate -i");
      // The round setup says how to detect it and why.
      expect(skill()).toContain("command -v caffeinate");
      expect(skill()).toContain("caffeinate -i designit check");
      expect(skill()).toMatch(/sleeps hangs/);
    });

    it("re-checks only the changed documents with --proposal after a fix", () => {
      const text = step("Checks");
      expect(text).toContain("--proposal <id>");
      expect(text).toMatch(/only[^.]*changed/);
    });

    it("keeps designit install-browser as the only download", () => {
      expect(step("Checks")).toMatch(/designit install-browser/);
    });
  });

  describe("the skill bounds the loops and routes blockers to the document's own implementer", () => {
    it("allows at most 2 fix rounds per document and turns what is left into advisories", () => {
      const text = skill();
      expect(text).toMatch(/at most 2 fix rounds per document/);
      expect(text).toMatch(/second[^.]*remaining[^.]*advisor/);
      expect(text).toMatch(/advisories[^.]*carried into the preview message/);
    });

    it("sends each document's blockers to that document's implementer, in parallel", () => {
      const text = step("Verification");
      expect(text).toMatch(
        /blockers? of a document[^.]*that document's (own )?implementer/,
      );
      expect(text).toMatch(/in parallel/);
    });

    it("separates blockers (only what is broken) from advisories", () => {
      const text = skill();
      expect(text).toMatch(/only what is broken/i);
      for (const part of [
        /contract that does not validate/,
        /CLI check that (exits|fails)/,
        /serious or critical/,
        /keyboard trap/,
        /(view|Save)[^.]*does not work/,
        /overlapping text/,
        /edge states/,
        /long unbroken words/,
        /nuances of the concept/,
      ])
        expect(text, String(part)).toMatch(part);
      expect(text).toMatch(/advisor(y|ies) (is|are) never sent back/);
    });

    it("makes a wrong per-surface shape a blocker and keeps missing brief content an advisory", () => {
      const text = skill();
      const blockers = text.slice(
        text.indexOf("A blocker is only what is broken"),
        text.indexOf("Everything else is an advisory"),
      );
      expect(blockers).toMatch(/shape is not the one of its declared surface/);
      expect(blockers).toMatch(/dashboard with no sidebar or top bar shell/);
      expect(blockers).toMatch(/mobile app with no bottom tab bar or stack/);
      expect(blockers).toMatch(/only stacked sections of one page/);
      const advisories = text.slice(
        text.indexOf("Everything else is an advisory"),
        text.indexOf("An advisory is never sent back"),
      );
      expect(advisories).toMatch(/brief content that is missing/);
      expect(advisories).not.toMatch(/shape/);
    });
  });

  describe("the skill verifies incrementally on the session model", () => {
    it("checks every document in the first pass and only the changed ones and the failed criteria later", () => {
      const text = step("Verification");
      expect(text).toMatch(/first pass[^.]*every document/);
      expect(text).toMatch(
        /later passes?[^.]*only the documents that changed[^.]*only the criteria that failed/i,
      );
    });

    it("never widens the verifier's scope between passes, and starts a fresh verifier each pass", () => {
      const text = step("Verification");
      expect(text).toMatch(/never widen/i);
      expect(text).toMatch(/deeper/);
      expect(text).toMatch(/adversarial/);
      expect(text).toMatch(/fresh/);
      expect(text).toMatch(/model of this session/);
    });

    it("gives the verifier the probe directory, the timings file and the pass", () => {
      const text = step("Verification");
      expect(text).toContain("<probe-dir>");
      expect(text).toContain("DESIGNIT_TIMINGS");
      expect(text).toMatch(/which pass/);
    });
  });

  describe("the skill records the round's timings and shows them", () => {
    it("sets DESIGNIT_TIMINGS to <round dir>/timings.jsonl before the first designit command of the round", () => {
      const text = skill();
      const set = text.indexOf("DESIGNIT_TIMINGS=<round dir>/timings.jsonl");
      expect(set).toBeGreaterThan(-1);
      expect(set).toBeLessThan(text.indexOf("`designit detect`"));
      expect(text).toMatch(/for the whole round/);
    });

    it("writes one line per phase in the shape of a timing record", () => {
      const text = skill();
      expect(text).toMatch(/phase/);
      expect(text).toContain('"command":"phase <name>"');
      expect(text).toContain('>> "$DESIGNIT_TIMINGS"');
      for (const field of ['"at"', '"args"', '"ms"', '"exit"'])
        expect(text, field).toContain(field);
    });

    it("shows designit timings --file <round dir>/timings.jsonl to the human after the preview", () => {
      const text = skill();
      const shown = text.indexOf(
        "designit timings --file <round dir>/timings.jsonl",
      );
      expect(shown).toBeGreaterThan(text.indexOf("**Serve**"));
      expect(step("Serve")).toMatch(/show[^.]*to the human/);
    });
  });

  describe("the preview carries the advisories", () => {
    it("shares the preview link with the advisory list next to it", () => {
      const text = step("Serve");
      expect(text).toMatch(/preview link/);
      expect(text).toMatch(/advisory list/);
      expect(text).toMatch(/per document/);
      expect(text).toMatch(/never hide/i);
    });
  });

  describe("the implementers", () => {
    for (const name of IMPLEMENTERS) {
      it(`${name} implements exactly one proposal and writes only its own directories`, () => {
        const text = agent(name);
        expect(text).toMatch(/exactly one proposal/);
        expect(text).toContain("<round dir>/proposals/<id>/");
        expect(text).toContain("<round dir>/assets/<id>/");
        expect(text).toMatch(/Write only inside your proposal directory/);
        expect(text).toMatch(/never write[^.]*`bundle\.json`/i);
        expect(text).toContain("`free.json`");
        expect(text).toContain("`document.html`");
      });

      it(`${name} checks its own document with --proposal and leaves distinct to the skill`, () => {
        const text = agent(name);
        expect(text).toContain("designit check layout");
        expect(text).toContain("designit check a11y");
        expect(text.match(/--proposal <id>/g)!.length).toBeGreaterThanOrEqual(
          2,
        );
        expect(text).toMatch(
          /`designit check distinct`[^.]*needs all nine[^.]*(skill|assembl)/,
        );
        expect(text).not.toMatch(/designit serve/);
      });

      it(`${name} fixes only blockers, reports advisories and stops after 2 fix rounds`, () => {
        const text = agent(name);
        expect(text).toMatch(/fix only blockers/i);
        expect(text).toMatch(/only what is broken/i);
        expect(text).toMatch(/serious or critical/);
        expect(text).toMatch(/keyboard trap/);
        expect(text).toMatch(/advisor/);
        expect(text).toMatch(/at most 2 fix rounds/);
        expect(text).toMatch(/second[^.]*advisories/);
        expect(text).toMatch(/fix rounds used/i);
      });

      it(`${name} respects the per-surface caps and the per-view rules`, () => {
        const text = agent(name);
        expect(text).toMatch(/64 KiB for a landing/);
        expect(text).toMatch(/128 KiB for the other surfaces/);
        expect(text).toMatch(/every view/);
        expect(text).toMatch(/`unsettled`/);
        expect(text).toMatch(/`modal-focus`/);
      });

      it(`${name} sets DESIGNIT_TIMINGS on its designit commands and uses caffeinate on macOS`, () => {
        const text = agent(name);
        expect(text).toContain("DESIGNIT_TIMINGS");
        expect(text).toContain("caffeinate -i designit check");
        expect(text).toContain("command -v caffeinate");
      });
    }
  });

  describe("the verifier", () => {
    const text = () => agent("design-verifier");

    it("has no model line, so it runs on the model of the session", () => {
      const { fields } = parse(
        sourceText(join("agents", "design-verifier.md")),
      );
      expect(fields.has("model")).toBe(false);
      expect(text()).not.toMatch(/^model:/m);
    });

    it("checks every document in the first pass and only the changed ones and the failed criteria later", () => {
      expect(text()).toMatch(/first pass[^.]*every document/);
      expect(text()).toMatch(
        /later passes?[^.]*only the documents[^.]*changed[^.]*only the criteria that failed/i,
      );
      expect(text()).toMatch(/never add a (document|criterion)/i);
    });

    it("takes text size, layout, axe and keyboard from the CLI output, not from hand probing", () => {
      const body = text();
      for (const check of ["distinct", "layout", "a11y"])
        expect(body, check).toContain(`designit check ${check}`);
      expect(body).toMatch(/--proposal <id>/);
      expect(body).toMatch(/from the CLI output/);
      expect(body).toMatch(/not (by )?hand probing/);
      expect(body).toMatch(/Save/);
      expect(body).toMatch(/concept promises/);
      expect(body).toContain("DESIGNIT_TIMINGS");
      expect(body).toContain("caffeinate -i designit check");
    });

    it("classifies each finding as a blocker or an advisory by the only-what-is-broken policy", () => {
      const body = text();
      expect(body).toMatch(/only what is broken/i);
      for (const part of [
        /contract that does not validate/,
        /CLI check that (exits|fails)/,
        /serious or critical/,
        /keyboard trap/,
        /(view|Save)[^.]*does not work/,
        /overlapping text/,
        /edge states/,
        /long unbroken words/,
        /nuances of the concept/,
      ])
        expect(body, String(part)).toMatch(part);
      expect(body).toMatch(/advisor(y|ies)/);
      expect(body).toMatch(/never promote an advisory/i);
    });

    it("makes a wrong per-surface shape a blocker and keeps missing brief content an advisory", () => {
      const body = text();
      const blockers = body.slice(
        body.indexOf("A **blocker** is only what is broken"),
        body.indexOf("Everything else is an **advisory**"),
      );
      expect(blockers).toMatch(/shape is not the one of its declared surface/);
      expect(blockers).toMatch(/dashboard with no sidebar or top bar shell/);
      const shape = body.slice(
        body.indexOf("The per-surface shape"),
        body.indexOf("With components in `project.json`"),
      );
      expect(shape).toMatch(
        /\(a blocker when it does not hold, per document\)/,
      );
      expect(shape).toMatch(/reported as a blocker/);
      expect(shape).not.toMatch(/advisory when it does not hold/);
      expect(shape).not.toMatch(/reported as an advisory/);
      expect(shape).toMatch(/missing or out of place[^.]*stays an advisory/);
      expect(body).toMatch(
        /long unbroken words, brief content that is missing or out of place/,
      );
    });

    it("reports blockers per document so the skill can route them to that document's implementer", () => {
      const body = text();
      expect(body).toMatch(/per document/);
      expect(body).toMatch(/that document's implementer/);
      expect(body).toMatch(/<id>: (PASS|FAIL)/);
    });
  });
});

describe("round blocker and recheck scope", () => {
  const section = (text: string, from: string, to: string) => {
    const start = text.indexOf(from);
    const end = text.indexOf(to, start);
    expect(start, from).toBeGreaterThanOrEqual(0);
    expect(end, to).toBeGreaterThan(start);
    return text.slice(start, end);
  };
  const verifier = () => sourceText(join("agents", "design-verifier.md"));
  const skill = () => sourceText(join(SKILL_DIR, "SKILL.md"));

  for (const name of ["design-implementer", "design-implementer-fallback"]) {
    it(`${name} treats wrong surface shape as a blocker and missing brief content as an advisory`, () => {
      const text = sourceText(join("agents", `${name}.md`));
      const blockers = section(
        text,
        "What blocks, only what is broken.",
        "Everything else is an advisory",
      );
      expect(blockers).toMatch(/shape is not the one of its declared surface/);
      expect(blockers).toMatch(/dashboard with no sidebar or top bar shell/);
      expect(blockers).toMatch(/mobile app with no bottom tab bar or stack/);
      expect(blockers).toMatch(/navigation shell/);
      expect(blockers).toMatch(/only stacked sections of one page/);
      const advisories = section(
        text,
        "Everything else is an advisory",
        "Do not spend fix rounds on advisories",
      );
      expect(advisories).toMatch(
        /brief content that is missing or out of place/,
      );
      expect(advisories).not.toMatch(/shape/);
    });
  }

  it("does not authorize the verifier to install its own tooling", () => {
    const text = verifier();
    expect(text).toMatch(/Do not install anything/);
    expect(text).not.toMatch(/the only install you may run/i);
    expect(text).not.toMatch(/only install[^.]*probe tooling/i);
    expect(text).not.toMatch(/may run is the probe/i);
    expect(text).not.toMatch(/npm install/);
  });

  it("re-runs a CLI check in a later pass only when its criterion failed", () => {
    const text = verifier();
    expect(text).toMatch(
      /in a later pass[^.]*only the (CLI )?checks? of the criteria that failed/i,
    );
    expect(text).toMatch(
      /layout[^.]*criteria 2 and 4|criteria 2 and 4[^.]*layout/,
    );
    expect(text).toMatch(/a11y[^.]*criteria 8 and 9|criteria 8 and 9[^.]*a11y/);
    expect(text).toMatch(/never (run )?a check whose criterion did not fail/i);
    expect(text).toMatch(/failed only[^.]*Save[^.]*no (CLI )?check/i);
    expect(text).not.toMatch(
      /in a later pass, with `--proposal <id>` for each changed document/,
    );
    expect(text).toMatch(/the skill (already )?(runs|re-checks)[^.]*changed/i);
  });

  it("names one input directory for concepts.json and project.json in the skill and the verifier", () => {
    const v = verifier();
    const s = skill();
    expect(v).toContain("`work/concepts.json`");
    expect(v).toContain("`work/project.json`");
    expect(v).not.toMatch(/round directory also holds `project\.json`/);
    expect(s).toContain("`<round dir>/work/concepts.json`");
    expect(s).toMatch(
      /output directory[^.]*(is )?the same (folder|directory)[^.]*`<round dir>\/work`|same `<round dir>\/work`[^.]*output/i,
    );
    expect(s).toContain("`<round dir>/work/project.json`");
    for (const name of ["design-concepts", "design-concepts-fallback"]) {
      const c = sourceText(join("agents", `${name}.md`));
      expect(c).toMatch(
        /The task names an input directory and an output directory/,
      );
      expect(c).toMatch(/Write two files in the output directory/);
    }
  });

  it("names the commands that record timings instead of every designit command", () => {
    const setup = section(
      skill(),
      "**Round setup, before the first command.**",
      "**Blockers and advisories",
    );
    expect(setup).not.toMatch(/each `designit` command appends/);
    for (const c of [
      "`request`",
      "`serve`",
      "`validate`",
      "`detect`",
      "`components`",
      "`check distinct`",
      "`check layout`",
      "`check a11y`",
      "`to-design`",
      "`guide`",
      "`assemble`",
    ])
      expect(setup, c).toContain(c);
    expect(setup).toMatch(/not (recorded|`timings`)[^.]*`install-browser`/);
  });

  it("keeps the browser coverage the CLI cannot give, and leaves axe and traps to designit check a11y", () => {
    const text = verifier();
    expect(text).toMatch(/visible focus indicator/i);
    expect(text).toMatch(/browser Back/);
    expect(text).toMatch(/noninitial/);
    expect(text).toMatch(/both widths/);
    expect(text).toMatch(
      /axe and keyboard traps[^.]*every view at both widths[^.]*`designit check a11y`/i,
    );
    expect(text).toMatch(/do not repeat (them|axe)/i);
  });
});

describe("readable round files: JSON is written indented and read whole", () => {
  const skill = () => sourceText(join(SKILL_DIR, "SKILL.md"));
  const step5 = () => {
    const text = skill();
    const start = text.indexOf("5. **Concepts**");
    const end = text.indexOf("6. **Implementation**", start);
    expect(start).toBeGreaterThanOrEqual(0);
    expect(end).toBeGreaterThan(start);
    return text.slice(start, end);
  };

  it("saves structured.json and project.json indented with 2 spaces, and says how", () => {
    const text = step5();
    expect(text).toMatch(
      /`<input dir>\/structured\.json`[^.]*indented with 2 spaces|indented with 2 spaces[^.]*`structured\.json`/,
    );
    expect(text).toMatch(
      /`<input dir>\/project\.json`[^.]*indented with 2 spaces|indented with 2 spaces[^.]*`project\.json`/,
    );
    expect(text).toContain("JSON.stringify(");
    expect(text).toMatch(/JSON\.stringify\(value, null, 2\)/);
    expect(text).toMatch(
      /process\.stdout\.write\(JSON\.stringify\(JSON\.parse\(/,
    );
  });

  it("states the general rule: every JSON file an agent reads is indented, and agents read their proposal's own files", () => {
    const text = step5();
    expect(text).toMatch(
      /every JSON file an agent of the round reads is written indented[^.]*never as one long line/i,
    );
    expect(text).toMatch(
      /agents? read(s)? (only )?(their|its) (own )?proposal's (own )?files[^.]*not the whole bundle/i,
    );
  });

  it("says assemble writes the bundle indented, not compact", () => {
    const text = skill();
    expect(text).not.toMatch(/writes the bundle compactly/);
    expect(text).toMatch(/writes the bundle indented with 2 spaces/);
  });

  for (const role of ["design-concepts", "design-implementer"])
    for (const name of [role, `${role}-fallback`])
      it(`${name} stops and names the file when it cannot read one whole`, () => {
        const text = sourceText(join("agents", `${name}.md`));
        expect(text).toMatch(
          /cannot (be )?read[^.]*whole[^.]*truncated or refused|truncated or refused read/i,
        );
        expect(text).toMatch(
          /stop[^.]*(report|say)[^.]*which file[^.]*instead of guessing/i,
        );
      });

  for (const name of ["design-implementer", "design-implementer-fallback"])
    it(`${name} writes free.json indented with 2 spaces`, () => {
      const text = sourceText(join("agents", `${name}.md`));
      expect(text).toMatch(/`free\.json`[^.]*indented with 2 spaces/);
    });

  it("design-verifier reads proposals' files or scripts over bundle.json, never the whole bundle with the read tool", () => {
    const text = sourceText(join("agents", "design-verifier.md"));
    expect(text).toMatch(/never read the whole bundle with the read tool/i);
    expect(text).toMatch(
      /`proposals\/<id>\/free\.json` and `proposals\/<id>\/document\.html`/,
    );
    expect(text).toMatch(/script over `work\/bundle\.json`/);
  });
});

describe("the component registry", () => {
  const skill = () => sourceText(join(SKILL_DIR, "SKILL.md"));
  const between = (from: string, to: string) => {
    const text = skill();
    const start = text.indexOf(from);
    const end = text.indexOf(to, start + from.length);
    expect(start, from).toBeGreaterThanOrEqual(0);
    expect(end, to).toBeGreaterThan(start);
    return text.slice(start, end);
  };
  const registry = () => between("## 5. Component registry", "## 6. Never");

  it("has its own section between the hand-off and Never, outside the numbered steps", () => {
    const text = skill();
    expect(text.indexOf("## 5. Component registry")).toBeGreaterThan(
      text.indexOf("## 4. Iteration and hand-off"),
    );
    expect(registry()).not.toMatch(/\n\d+\. \*\*/);
    expect(text).not.toContain("## 5. Never");
  });

  it("is pointed at by the Implement bullet", () => {
    expect(between("- **Implement**", "\n- **ODD link**")).toMatch(/§5/);
  });

  it("asks once after implementation, then syncs, registers, checks staleness and adds the pointer", () => {
    const text = registry();
    expect(text).toMatch(/hand-off status is `implemented`/);
    expect(text).toMatch(
      /ask the human ONCE for both the design system sync and the pointer/,
    );
    const order = [
      "gentle-design's design system sync",
      "`designit components` at the project root",
      "`gentle_design` tool (action `list`) that no source is stale",
      "add to `design/system.md`",
    ].map((part) => {
      expect(text, part).toContain(part);
      return text.indexOf(part);
    });
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });

  it("keeps the pointer a short prose section about reuse", () => {
    const text = registry();
    expect(text).toMatch(/next to the component rules/);
    expect(text).toMatch(/own `##` heading/);
    expect(text).toMatch(/no token table/);
    expect(text).toMatch(
      /read `design\/components\.json` before creating a component/,
    );
    expect(text).toMatch(/reuse its named components/);
    expect(text).toMatch(
      /extracting a repeated raw pattern over writing a new one/,
    );
  });

  it("never touches design/system.md for the registry after a refusal", () => {
    expect(registry()).toMatch(
      /decline[^\n]*still run `designit components`[^\n]*no rule here touches `design\/system\.md`, now or later[^\n]*list what the command could not read to the human/,
    );
  });

  it("restores the pointer and the hand-listed components only with the OK", () => {
    expect(registry()).toMatch(
      /With their OK, after every later sync[^\n]*listed by hand[^\n]*restore/,
    );
  });

  it("writes the pointer only after a successful command and a fresh last list", () => {
    const text = registry();
    expect(text).toMatch(/sync again and repeat `list`/);
    expect(text).toMatch(
      /Only when `designit components` exited 0 and the last `list` shows no stale source, add to `design\/system\.md`/,
    );
    expect(text).toMatch(/Otherwise relay why and do not write it/);
  });

  it("reads the registry before a new feature and reuses it", () => {
    const text = between("**New feature**", "**The file**");
    expect(text).toContain("`design/components.json`");
    expect(text).toMatch(/read it first/);
    expect(text).toMatch(
      /`components\[\]` \(`kind`, `name`, `path`, `variants`\)/,
    );
    expect(text).toMatch(/`patterns\[\]`/);
    expect(text).toMatch(/`component: false`, with `count` and `occurrences`/);
    expect(text).toMatch(
      /propose extracting it to the human before creating something new/,
    );
    expect(text).toMatch(
      /`truncated`, or a non-empty `notes`[^\n]*partial[^\n]*absence proves nothing[^\n]*search the code before creating/,
    );
    expect(text).toMatch(/run `designit components` again/);
    expect(text).toMatch(/pointer does not change/);
  });

  it("never edits the registry by hand, nor removes it when the command fails", () => {
    const text = registry();
    expect(text).toMatch(
      /[Nn]ever edit `design\/components\.json` by hand[^\n]*refuses a file whose content was edited; one that was only reformatted is regenerated/,
    );
    expect(text).toMatch(
      /could not read[^\n]*with their OK[^\n]*by hand in `design\/system\.md`[^\n]*without it, list them to the human/,
    );
    expect(text).toMatch(/exits 1, relay its message/);
    expect(text).toMatch(
      /never delete or move the file without the human's OK/,
    );
  });

  it("loads the skill to add a feature to a project with a registry", () => {
    const choice = between("## 1.", "## 2.");
    expect(choice).toMatch(
      /asks to add a feature[^\n]*`design\/components\.json`[^\n]*§5/,
    );
    const description = parse(skill()).fields.get("description")!;
    expect(description).toMatch(/^"Trigger: [^"]*"$/);
    expect(description).toMatch(/new feature[^"]*design\/components\.json/);
    const DESCRIPTION_LIMIT = 250;
    // The raw frontmatter value includes its two quotes, which do not count.
    const unquoted = description.slice(1, -1);
    expect(unquoted.length).toBeLessThanOrEqual(DESCRIPTION_LIMIT);
  });

  it("keeps exploring directions with designit, even with a registry", () => {
    expect(between("## 1.", "## 2.")).toMatch(
      /explore directions[^\n]*still \*\*designit\*\*[^\n]*`design\/components\.json`/,
    );
  });

  it("says the one artboard holds every view, where to comment and the phone size", () => {
    const text = between("**Hand off**", "**Open on the canvas**");
    expect(text).toMatch(/one artboard[^.]*holds every view/);
    expect(text).toMatch(/the human navigates inside it/);
    expect(text).toMatch(/go to (that|the) view first, then comment/);
    expect(text).toMatch(/mobile[^.]*pick the Phone size in focus mode/i);
    expect(text).toMatch(/`comments`[^.]*may not work/);
  });

  it("implements every view of the artboard", () => {
    expect(between("- **Implement**", "\n- **ODD link**")).toMatch(
      /[Ii]mplement every view of the artboard, not only the first one/,
    );
  });

  it("implements the artboard the human chose on the canvas", () => {
    const text = between("- **Implement**", "\n- **ODD link**");
    expect(text).toMatch(/artboard the human chose on the canvas/);
    expect(text).toMatch(/`gentle_design` `list` shows it/);
    expect(text).toMatch(
      /`<slug>\/01-<id>\.html` is the default when there was no iteration; otherwise the artboard the human chose on the canvas[^.]*which can also be the original 01/,
    );
  });
});

describe("phase timings of verification and fix rounds", () => {
  const skill = () => sourceText(join(SKILL_DIR, "SKILL.md"));
  const step = (title: string, next: string) => {
    const text = skill();
    const start = text.indexOf(`**${title}**`);
    const end = text.indexOf(`**${next}**`, start);
    expect(start, title).toBeGreaterThanOrEqual(0);
    expect(end, next).toBeGreaterThan(start);
    return text.slice(start, end);
  };

  it("has the skill write the verification line itself, before any blocker goes out", () => {
    const text = step("Verification", "Serve");
    expect(text).toMatch(/UTC start before delegating/);
    expect(text).toMatch(
      /verifier returns[^.]*before sending any blocker to an implementer[^.]*append[^.]*`phase verification`/,
    );
    expect(text).toMatch(/same name every pass, one line per pass/);
    expect(text).toMatch(/`exit` 1 when it reported blockers/);
    expect(text).toMatch(/verifier never writes it/);
  });

  it("states the fix-round rule once, in the round setup", () => {
    const setup = step(
      "Round setup, before the first command.",
      "Blockers and advisories (only what is broken).",
    );
    expect(setup).toMatch(
      /every fix round, from step 7 or 8[^.]*fix work itself[^.]*`phase fixes`[^.]*besides the recheck/,
    );
    expect(skill().match(/besides the recheck/g)).toHaveLength(1);
  });

  it("reminds of it at the two steps that start fix rounds", () => {
    for (const [title, next] of [
      ["Checks", "Verification"],
      ["Verification", "Serve"],
    ] as const)
      expect(step(title, next), title).toMatch(/`phase fixes` \(round setup\)/);
  });

  it("checks every phase line before the timing summary and never invents a duration", () => {
    const text = step("Serve", "Wait");
    expect(text).toMatch(/every phase of the round has its line/);
    expect(text).toMatch(/say which one is missing, never invent a duration/);
    expect(text.indexOf("every phase of the round")).toBeLessThan(
      text.indexOf("designit timings --file"),
    );
  });
});
