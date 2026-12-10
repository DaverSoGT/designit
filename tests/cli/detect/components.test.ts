import { describe, expect, it } from "vitest";
import { COMPONENT_KINDS } from "../../../src/core/project-profile";
import { detect, pkg, project, useScratch } from "./helpers";

useScratch();

describe("designit detect: components", () => {
  const files: Record<string, string> = {
    "package.json": pkg({ react: "^19", "@mui/material": "^7" }),
    "src/components/Button.tsx": `const buttonVariants = cva("btn", { variants: { variant: { default: "", destructive: "", outline: "" }, size: { sm: "", lg: "" } } });
export const Button = () => null;`,
    "src/components/TextField.tsx": "export const TextField = () => null;",
    "src/components/Dropdown.tsx": "export const Dropdown = () => null;",
    "src/components/Switch.tsx": "export const Switch = () => null;",
    "src/components/Checkbox.tsx": "export const Checkbox = () => null;",
    "src/components/Modal.tsx": "export const Modal = () => null;",
    "src/components/Icon.tsx": "export const Icon = () => null;",
    "src/components/ScrollArea.tsx": "export const ScrollArea = () => null;",
    "src/components/Tabs.tsx": "export const Tabs = () => null;",
    "src/components/DataTable.tsx": "export const DataTable = () => null;",
    "src/components/Card.tsx": "export const Card = () => null;",
    "src/components/Toast.tsx": "export const Toast = () => null;",
    "src/components/Badge.tsx": `type Props = { tone: "info" | "danger" };
export const Badge = (_: Props) => null;`,
    "src/components/Playlist.tsx": "export const Playlist = () => null;",
    "src/components/Dialog/index.tsx": "export const Dialog = () => null;",
    "src/components/Button.test.tsx": "test('x', () => {});",
    "src/components/Button.stories.tsx": "export default {};",
    "src/pages/Home.tsx": `import { Chip, Snackbar } from "@mui/material";`,
  };

  it("inventories every component kind with its file and evidence", async () => {
    const profile = await detect(await project(files));
    const project_ = profile.components.filter(
      (item) => item.source === "project",
    );
    const byName = Object.fromEntries(
      project_.map((item) => [item.name, item]),
    );
    expect(byName["Button"]).toMatchObject({
      kind: "button",
      path: "src/components/Button.tsx",
    });
    expect(byName["Button"]?.evidence[0]?.path).toBe(
      "src/components/Button.tsx",
    );
    expect(byName["TextField"]?.kind).toBe("text-input");
    expect(byName["Dropdown"]?.kind).toBe("select");
    expect(byName["Switch"]?.kind).toBe("toggle");
    expect(byName["Checkbox"]?.kind).toBe("toggle");
    expect(byName["Modal"]?.kind).toBe("dialog");
    expect(byName["Dialog"]).toMatchObject({
      kind: "dialog",
      path: "src/components/Dialog/index.tsx",
    });
    expect(byName["Icon"]?.kind).toBe("icon");
    expect(byName["ScrollArea"]?.kind).toBe("scroll-panel");
    expect(byName["Tabs"]?.kind).toBe("navigation");
    expect(byName["DataTable"]?.kind).toBe("table-list");
    expect(byName["Card"]?.kind).toBe("card");
    expect(byName["Toast"]?.kind).toBe("alert-toast");
    expect(byName["Badge"]?.kind).toBe("badge-tag");
    // "Playlist" is not a list, and tests and stories are not components.
    expect(byName["Playlist"]).toBeUndefined();
    expect(project_.filter((item) => item.name === "Button")).toHaveLength(1);
    expect(new Set(project_.map((item) => item.kind))).toEqual(
      new Set(COMPONENT_KINDS),
    );
  });

  it("reads variants from cva and from prop unions", async () => {
    const profile = await detect(await project(files));
    const find = (name: string) =>
      profile.components.find((item) => item.name === name);
    expect(find("Button")?.variants).toEqual(
      expect.arrayContaining([
        "default",
        "destructive",
        "outline",
        "size:sm",
        "size:lg",
      ]),
    );
    expect(find("Badge")?.variants).toEqual(
      expect.arrayContaining(["tone:info", "tone:danger"]),
    );
    expect(find("Card")?.variants).toBeUndefined();
  });

  it("lists the components a UI library provides where they are imported", async () => {
    const profile = await detect(await project(files));
    expect(profile.framework.libraries).toContainEqual({
      name: "@mui/material",
      role: "ui",
      path: "package.json",
    });
    const chip = profile.components.find((item) => item.name === "Chip");
    expect(chip).toMatchObject({
      kind: "badge-tag",
      source: "library",
      library: "@mui/material",
      path: "src/pages/Home.tsx",
    });
    expect(chip?.evidence[0]?.reason).toContain("@mui/material");
    expect(
      profile.components.find((item) => item.name === "Snackbar")?.kind,
    ).toBe("alert-toast");
  });

  it("recognizes Vuetify and Ionic tags in templates", async () => {
    const profile = await detect(
      await project({
        "package.json": pkg({ vue: "^3", vuetify: "^3" }),
        "src/App.vue": `<template><v-btn>Go</v-btn><v-text-field /><v-dialog /></template>`,
      }),
    );
    const kinds = new Set(
      profile.components
        .filter((item) => item.library === "vuetify")
        .map((item) => item.kind),
    );
    expect(kinds).toEqual(new Set(["button", "text-input", "dialog"]));
  });
});

describe("designit detect: components and generated output", () => {
  it("ignores components that live in generated output", async () => {
    const profile = await detect(
      await project({
        "package.json": pkg({ react: "^19" }),
        "design/system.md": "# system",
        "design/taller/components/Hero.tsx": "export const Hero = 1;",
        "design/taller/components/Modal.tsx": "export const Modal = 1;",
        "src/design/components/Card.tsx": "export const Card = () => null;",
      }),
    );
    expect(profile.components.map((item) => item.name)).toEqual(["Card"]);
  });
});

describe("designit detect: library imports must be real imports", () => {
  it("ignores an import that appears in a comment or a string, and still reads a real one", async () => {
    const profile = await detect(
      await project({
        "package.json": pkg({ react: "^19", "@mui/material": "^7" }),
        "src/comment.tsx": `// import { Chip } from "@mui/material";
/* import { Snackbar } from "@mui/material"; */
export default () => null;`,
        "src/string.tsx": `const a = 'import { Chip } from "@mui/material"';
const b = \`
import { Snackbar } from "@mui/material";
import * as Dialog from "@radix-ui/react-dialog";
\`;
export default () => null;`,
        "src/real.tsx": `import { Tooltip, Badge as Pill } from "@mui/material";
export default () => null;`,
      }),
    );
    const library = profile.components.filter(
      (item) => item.source === "library",
    );
    expect(library.map((item) => item.name)).toEqual(["Badge"]);
    expect(library[0]).toMatchObject({
      kind: "badge-tag",
      library: "@mui/material",
      path: "src/real.tsx",
    });
  });

  it("still reads a real Radix import", async () => {
    const profile = await detect(
      await project({
        "package.json": pkg({ react: "^19" }),
        "src/x.tsx": `import * as Dialog from "@radix-ui/react-dialog";
// import * as Switch from "@radix-ui/react-switch";
export default () => null;`,
      }),
    );
    expect(
      profile.components.map((item) => [item.kind, item.name, item.path]),
    ).toEqual([["dialog", "Dialog", "src/x.tsx"]]);
  });
});
