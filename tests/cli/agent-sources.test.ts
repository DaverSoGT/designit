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
          "detect",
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

describe("probe libraries are installed in a temporary directory", () => {
  for (const name of [
    "design-implementer",
    "design-implementer-fallback",
    "design-verifier",
  ])
    it(`${name} installs @playwright/test and @axe-core/playwright outside the project and removes them`, () => {
      const text = read("agents", `${name}.md`);
      expect(text).toContain("@playwright/test");
      expect(text).toContain("@axe-core/playwright");
      expect(text).toMatch(/npm install --prefix/);
      expect(text).toMatch(/temporary directory|temp(orary)? dir/i);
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
        expect(text).toMatch(/exploratory[^.]*(may change|another) [^.]*surface/);
        expect(text).toMatch(/landing[^.]*(none|one) view[^.]*optional `components` view/);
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
      it(`${name} follows the caps and views of each proposal's declared surface`, () => {
        const text = agent(name);
        expect(text).toMatch(/follow[^.]*declared surface/);
        expect(text).toMatch(/landing[^.]*one view[^.]*optional `components` view/);
        expect(text).toMatch(/at least two views/);
        expect(text).toMatch(/exploratory[^.]*another surface[^.]*that surface's rules/);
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
        expect(text).toMatch(/share of 4 MiB/);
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

    it("says the automated checks measure only the initial view and asks for a per-view pass by hand", () => {
      expect(text()).toMatch(/measure only the initial view/);
      expect(text()).toMatch(/per-view legibility pass[^.]*by hand/);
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
