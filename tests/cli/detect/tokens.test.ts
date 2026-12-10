import { describe, expect, it } from "vitest";
import { detectProject } from "../../../src/cli/detect";
import { blocksNamed } from "../../../src/cli/detect/literal";
import { detect, pkg, project, useScratch } from "./helpers";

useScratch();

describe("designit detect: tokens", () => {
  it("extracts CSS custom properties, Tailwind v4 @theme and the Tailwind config", async () => {
    const profile = await detect(
      await project({
        "package.json": pkg({ react: "^19", tailwindcss: "^4" }),
        "src/styles.css": `:root {
  --color-brand: #3366ff;
  --background: 0 0% 100%;
  --font-sans: "Inter", system-ui, sans-serif;
  --space-4: 1rem;
  --radius: 8px;
}
@theme {
  --color-accent: oklch(0.7 0.2 40);
  --spacing: 0.25rem;
}
body { font-family: "Georgia", serif; }`,
        "tailwind.config.js": `module.exports = { theme: { extend: {
  colors: { ink: "#101010", brand: { 500: "#ff5500", 700: "#aa3300" } },
  fontFamily: { display: ["Poppins", "sans-serif"] },
  spacing: { gutter: "2.5rem" },
} } };`,
      }),
    );
    const colors = Object.fromEntries(
      profile.tokens.colors.map((token) => [token.name, token]),
    );
    expect(colors["--color-brand"]).toEqual({
      name: "--color-brand",
      value: "#3366ff",
      path: "src/styles.css",
    });
    expect(colors["--background"]?.value).toBe("0 0% 100%");
    expect(colors["--color-accent"]?.value).toBe("oklch(0.7 0.2 40)");
    expect(colors["ink"]).toEqual({
      name: "ink",
      value: "#101010",
      path: "tailwind.config.js",
    });
    expect(colors["brand-500"]?.value).toBe("#ff5500");
    expect(colors["brand-700"]?.value).toBe("#aa3300");
    expect(colors["--radius"]).toBeUndefined();

    const fonts = profile.tokens.fonts;
    expect(fonts).toContainEqual({
      name: "--font-sans",
      value: '"Inter", system-ui, sans-serif',
      path: "src/styles.css",
    });
    expect(fonts).toContainEqual({
      name: "display",
      value: "Poppins, sans-serif",
      path: "tailwind.config.js",
    });
    expect(fonts.map((font) => font.value)).toContain('"Georgia", serif');

    const spacing = Object.fromEntries(
      profile.tokens.spacing.map((token) => [token.name, token.value]),
    );
    expect(spacing).toMatchObject({
      "--space-4": "1rem",
      "--spacing": "0.25rem",
      gutter: "2.5rem",
    });
  });

  it("reads colors from a theme file", async () => {
    const profile = await detect(
      await project({
        "package.json": pkg({ react: "^19", "@mui/material": "^7" }),
        "src/theme.ts": `export const theme = { palette: { primary: { main: "#1976d2" }, surface: "rgb(10, 20, 30)" } };`,
      }),
    );
    expect(profile.tokens.colors).toEqual(
      expect.arrayContaining([
        { name: "main", value: "#1976d2", path: "src/theme.ts" },
        { name: "surface", value: "rgb(10, 20, 30)", path: "src/theme.ts" },
      ]),
    );
  });
});

describe("designit detect: design-token sources", () => {
  it("extracts the tokens of tokens.css, design-token files and token modules", async () => {
    const profile = await detect(
      await project({
        "package.json": pkg({ react: "^19" }),
        "src/tokens.css": ":root { --brand-token-a: #010203; }",
        "src/design-tokens.scss": "$token-b: #040506;",
        "design-tokens.json": JSON.stringify({
          color: { brand: { $type: "color", $value: "#070809" } },
          font: { body: { $type: "fontFamily", $value: "Inter, sans-serif" } },
          space: { md: { $type: "dimension", $value: "16px" } },
        }),
        "brand.tokens.json": JSON.stringify({
          color: { ink: { $type: "color", $value: "#0a0b0c" } },
        }),
        "styles/tokens.json": JSON.stringify({
          color: { sky: { $type: "color", $value: "#0d0e0f" } },
        }),
        "theme/tokens.ts": 'export const tokens = { accent: "#101112" };',
        "design-system/tokens.js": 'module.exports = { warm: "#131415" };',
      }),
    );
    const colors = Object.fromEntries(
      profile.tokens.colors.map((token) => [token.path, token.value]),
    );
    expect(colors).toMatchObject({
      "src/tokens.css": "#010203",
      "src/design-tokens.scss": "#040506",
      "design-tokens.json": "#070809",
      "brand.tokens.json": "#0a0b0c",
      "styles/tokens.json": "#0d0e0f",
      "theme/tokens.ts": "#101112",
      "design-system/tokens.js": "#131415",
    });
    expect(profile.tokens.colors).toContainEqual({
      name: "color.brand",
      value: "#070809",
      path: "design-tokens.json",
    });
    expect(profile.tokens.fonts).toContainEqual({
      name: "font.body",
      value: "Inter, sans-serif",
      path: "design-tokens.json",
    });
    expect(profile.tokens.spacing).toContainEqual({
      name: "space.md",
      value: "16px",
      path: "design-tokens.json",
    });
  });

  it("extracts nothing from token files that are blocked", async () => {
    const profile = await detect(
      await project({
        "package.json": pkg({ react: "^19" }),
        "tokens.json": '{"color":{"$type":"color","$value":"#aa2222"}}',
        "api-token.json": '{"color":{"$type":"color","$value":"#aa1111"}}',
        "src/lib/tokens.json": '{"color":{"$type":"color","$value":"#aa3333"}}',
      }),
    );
    expect(profile.tokens.colors).toEqual([]);
  });

  it("reads only the first maxFileBytes of a style file", async () => {
    const root = await project({
      "package.json": pkg({ react: "1" }),
      "src/big.css": `:root { --first: #111111; }\n${"/* pad */\n".repeat(5000)}:root { --last: #222222; }`,
    });
    const profile = await detectProject(root, { maxFileBytes: 2048 });
    const names = profile.tokens.colors.map((token) => token.name);
    expect(names).toContain("--first");
    expect(names).not.toContain("--last");
  });

  it.each([
    ["a numbered comment", "a: x /* 1) old */, b: '#111111'", true],
    ["a regex matching a brace", "...p(/}/), b: '#111111'", true],
    ["a stray closing delimiter", "a: ), b: '#111111'", false],
  ])("the config reader finishes on %s", (_name, body, hasB) => {
    const blocks = blocksNamed(`x = { colors: { ${body} } }`, "colors");
    expect(blocks).toHaveLength(1);
    if (hasB) expect(blocks[0]).toMatchObject({ b: "#111111" });
  });

  it("survives a Google Fonts family cut in the middle of a percent escape", async () => {
    const head =
      ":root { --c: #111 }\n@import url(//fonts.googleapis.com/css2?family=A%2Bb%2";
    const root = await project({
      "package.json": pkg({ react: "1" }),
      "src/a.css": `${head}${"/* pad */\n".repeat(50)}`,
    });
    const profile = await detectProject(root, { maxFileBytes: head.length });
    expect(profile.tokens.colors).toHaveLength(1);
    expect(profile.tokens.fonts).toHaveLength(1);
    expect(profile.limits.truncated).toBe(true);
  });
});
