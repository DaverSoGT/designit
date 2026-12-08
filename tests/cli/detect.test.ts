import { describe, expect, it } from "vitest";
import {
  COMPONENT_KINDS,
  ProjectProfileSchema,
} from "../../src/core/project-profile";
import { detect, pkg, project, useScratch } from "./detect/helpers";

/**
 * The whole pipeline together (src/cli/detect.ts composing scan, manifest,
 * routes, surface, tokens and components). Each concern has its own tests in
 * tests/cli/detect/.
 */
useScratch();

describe("designit detect: a whole project", () => {
  it("reports surface, framework, screens, tokens and components from one project", async () => {
    const profile = await detect(
      await project({
        "package.json": pkg({
          react: "^19",
          "react-router-dom": "^7",
          "@mui/material": "^7",
        }),
        "src/App.tsx": `import { Routes, Route } from "react-router-dom";
<Routes><Route path="/" element={<Home />} /><Route path="/about" element={<About />} /></Routes>`,
        "src/pages/Home.tsx": "export default () => null;",
        "src/pages/About.tsx": "export default () => null;",
        "src/components/Navbar.tsx": "export const Navbar = () => null;",
        "src/components/Button.tsx": "export const Button = () => null;",
        "src/styles.css": ":root { --color-brand: #3366ff; }",
        "src/design-tokens.json": JSON.stringify({
          color: { ink: { $type: "color", $value: "#101010" } },
        }),
        "src/pages/Chip.tsx": `import { Chip } from "@mui/material";`,
      }),
    );
    expect(ProjectProfileSchema.parse(profile)).toEqual(profile);
    expect(profile.surface.kind).toBe("spa");
    expect(profile.framework.name).toBe("react");
    expect(profile.screens.map((screen) => screen.route)).toEqual(
      expect.arrayContaining(["/", "/about"]),
    );
    expect(profile.tokens.colors.map((token) => token.name)).toEqual(
      expect.arrayContaining(["--color-brand", "color.ink"]),
    );
    const kinds = profile.components.map((item) => item.kind);
    expect(kinds).toEqual(
      expect.arrayContaining(["button", "navigation", "badge-tag"]),
    );
    for (const kind of kinds) expect(COMPONENT_KINDS).toContain(kind);
    expect(profile.limits.truncated).toBe(false);
  });
});
