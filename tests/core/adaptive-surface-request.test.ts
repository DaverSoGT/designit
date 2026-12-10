import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  FREE_DOCUMENT_MAX_BYTES,
  FREE_MULTIVIEW_DOCUMENT_MAX_BYTES,
  freeDocumentMaxBytes,
} from "../../src/core/adaptive";
import { createConversationRequest } from "../../src/core/adaptive-workflow";
import { projectOf } from "../fixtures/adaptive-surface";

const sample = JSON.parse(
  readFileSync("design/generated/shared-workshop/bundle.json", "utf8"),
);
const context = sample.brief.context;

describe("the conversation request with a surface", () => {
  const golden = readFileSync(
    "tests/fixtures/adaptive-request-no-surface.json",
    "utf8",
  );
  const ask = (extra: Record<string, unknown>) =>
    createConversationRequest({ ...context, ...extra }).request!;
  const guide = (request: ReturnType<typeof ask>) =>
    (request.guidance as Record<string, unknown>).surface as
      | {
          applies: string;
          instructions: string[];
          shape: string;
          otherShapes: Record<string, string>;
        }
      | undefined;

  it("stays byte-identical to today without a surface or a project", () => {
    expect(`${JSON.stringify(createConversationRequest(context))}\n`).toBe(
      golden,
    );
    const request = ask({});
    expect(guide(request)).toBeUndefined();
    const schema = JSON.stringify(request.bundleSchema);
    expect(schema).not.toContain('"surface"');
    expect(schema).not.toContain("components");
    expect(JSON.stringify(request.guidance)).not.toMatch(/#\//);
  });

  it("describes the shape of each surface in a short sentence", () => {
    const shapes: Record<string, RegExp> = {
      landing: /single|one page|sections/i,
      spa: /navigation shell/i,
      "app-navigation": /navigation shell/i,
      dashboard: /sidebar or top bar/i,
      mobile: /bottom tab bar/i,
    };
    for (const [surface, pattern] of Object.entries(shapes)) {
      const request = ask({ surface });
      expect(request.brief.context).toMatchObject({ surface });
      const section = guide(request)!;
      expect(section.shape, surface).toMatch(pattern);
      expect(section.shape.length, surface).toBeLessThan(500);
      // The shapes of the others a proposal may declare travel apart.
      expect(Object.keys(section.otherShapes).sort(), surface).toEqual(
        Object.keys(shapes)
          .filter((other) => other !== surface)
          .sort(),
      );
    }
  });

  it("states the view contract and the per-surface cap", () => {
    const text = guide(ask({ surface: "spa" }))!.instructions.join("\n");
    expect(text).toMatch(/#\/<route>/);
    expect(text).toMatch(/first view is the initial/i);
    expect(text).toMatch(/reachable from the document's own navigation/i);
    expect(text).toMatch(/128 KiB/);
    expect(text).toMatch(/at least two views/i);
    const landing = guide(ask({ surface: "landing" }))!.instructions.join("\n");
    expect(landing).toMatch(/64 KiB/);
  });

  it("gives the rules of each declared surface, not only the brief's", () => {
    for (const surface of ["landing", "spa"]) {
      const request = ask({ surface });
      const text = guide(request)!.instructions.join("\n");
      expect(text).toMatch(/own declared free\.surface/);
      expect(text).toMatch(
        /landing: [^]*64 KiB[^]*spa: [^]*at least two views[^]*128 KiB[^]*mobile: /,
      );
      // The generic base line no longer sets one limit for every document.
      const base = (request.guidance as { instructions: string[] })
        .instructions;
      expect(base.join("\n"), surface).not.toMatch(/at most 64 KiB/);
      expect(base.join("\n"), surface).toMatch(/follows its declared surface/);
    }
    expect(guide(ask({ surface: "landing" }))!.otherShapes.spa).toMatch(
      /navigation shell/i,
    );
  });

  it("words the applicability for the surface it is given", () => {
    expect(guide(ask({ surface: "landing" }))!.applies).not.toMatch(
      /not for a landing/,
    );
    expect(guide(ask({ surface: "landing" }))!.applies).toMatch(/landing/);
    for (const surface of ["spa", "dashboard", "app-navigation", "mobile"])
      expect(guide(ask({ surface }))!.applies, surface).toMatch(
        /not for a landing page/,
      );
    // A project of kind landing is the landing surface too.
    expect(guide(ask({ project: projectOf("landing") }))!.applies).not.toMatch(
      /not for a landing/,
    );
  });

  it("builds every cap in the guidance from the constants", () => {
    const kib = (bytes: number) => `${bytes / 1024} KiB`;
    const request = ask({ surface: "spa" });
    const surfaces = guide(request)!.instructions.find((line) =>
      line.startsWith("By declared surface:"),
    )!;
    const entry = (name: string) =>
      surfaces.match(new RegExp(`${name}: (.*?)(?= [a-z-]+: |$)`))![1]!;
    for (const name of [
      "landing",
      "spa",
      "dashboard",
      "app-navigation",
      "mobile",
    ])
      expect(entry(name), name).toContain(
        `at most ${kib(freeDocumentMaxBytes(name as "spa"))} UTF-8`,
      );
    expect(kib(FREE_DOCUMENT_MAX_BYTES)).toBe("64 KiB");
    expect(kib(FREE_MULTIVIEW_DOCUMENT_MAX_BYTES)).toBe("128 KiB");
    // Every KiB figure in the surface guidance is one of the two constants.
    const text = JSON.stringify(request.guidance);
    const figures = new Set(text.match(/\d+ KiB/g));
    expect(figures).toEqual(
      new Set([
        kib(FREE_DOCUMENT_MAX_BYTES),
        kib(FREE_MULTIVIEW_DOCUMENT_MAX_BYTES),
      ]),
    );
  });

  it("puts surface and views in the bundle JSON Schema", () => {
    const schema = JSON.stringify(ask({ surface: "spa" }).bundleSchema);
    expect(schema).toContain('"surface"');
    expect(schema).toContain('"route"');
    expect(schema).not.toContain("confirmedByHuman");
  });

  it("takes the surface from the project, and says exploratory proposals may use another one", () => {
    const request = ask({ project: projectOf("dashboard") });
    const section = guide(request)!;
    expect(section.shape).toMatch(/sidebar or top bar/i);
    const text = section.instructions.join("\n");
    expect(text).toMatch(/focused/i);
    expect(text).toMatch(/project kind/i);
    expect(text).toMatch(/exploratory/i);
    expect(text).toMatch(/another surface/i);
    // The focused rule is the same without a project, but says nothing about project screens.
    const plain = guide(ask({ surface: "dashboard" }))!.instructions.join("\n");
    expect(plain).toMatch(/focused/i);
    expect(plain).toMatch(/another surface/i);
    expect(plain).not.toMatch(/project kind/i);
  });

  it("asks for the component sheet only when the project has components", () => {
    const withComponents = guide(
      ask({ project: projectOf("spa", [{ kind: "button", name: "Button" }]) }),
    )!;
    const text = withComponents.instructions.join("\n");
    expect(text).toMatch(/component sheet/i);
    expect(text).toMatch(/view with id `components`/);
    expect(text).toMatch(/states/i);
    expect(
      guide(ask({ project: projectOf("spa") }))!.instructions.join("\n"),
    ).not.toMatch(/component sheet/i);
    expect(guide(ask({ surface: "spa" }))!.instructions.join("\n")).not.toMatch(
      /component sheet/i,
    );
  });

  it("rejects a surface that is not the project's kind", () => {
    expect(() =>
      createConversationRequest({
        ...context,
        project: projectOf("spa"),
        surface: "landing",
      }),
    ).toThrow(/must equal the project kind/);
  });
});
