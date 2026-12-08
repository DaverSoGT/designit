import { describe, expect, it } from "vitest";
import {
  detect,
  landingFiles,
  paths,
  pkg,
  project,
  spaFiles,
  useScratch,
} from "./helpers";

useScratch();

describe("designit detect: surface kinds", () => {
  it("recognizes a landing page with its evidence", async () => {
    const profile = await detect(await project(landingFiles));
    expect(profile.schemaVersion).toBe("1.0");
    expect(profile.surface.kind).toBe("landing");
    expect(profile.surface.confidence).toBe("high");
    expect(paths(profile.surface.evidence)).toEqual(
      expect.arrayContaining(["src/components/Hero.tsx"]),
    );
    expect(profile.surface.alternatives).toEqual([]);
    expect(profile.framework.name).toBe("react");
    expect(profile.screens).toEqual([]);
  });

  it("recognizes a React SPA with react-router routes and a navbar", async () => {
    const profile = await detect(await project(spaFiles));
    expect(profile.surface.kind).toBe("spa");
    expect(profile.surface.evidence).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          path: "package.json",
          reason: expect.stringContaining("react-router-dom"),
        }),
      ]),
    );
    expect(profile.framework.name).toBe("react");
    expect(profile.framework.libraries).toContainEqual({
      name: "react-router-dom",
      role: "router",
      path: "package.json",
    });
    const routes = profile.screens.map((screen) => screen.route);
    expect(routes).toEqual(
      expect.arrayContaining(["/", "/about", "/settings"]),
    );
    const about = profile.screens.find((screen) => screen.route === "/about");
    expect(about).toEqual({
      name: "about",
      route: "/about",
      path: "src/pages/About.tsx",
    });
    expect(profile.screens.find((screen) => screen.route === "/")?.name).toBe(
      "home",
    );
  });

  it("recognizes a dashboard from chart and table libraries plus a sidebar", async () => {
    const profile = await detect(
      await project({
        "package.json": pkg({
          react: "^19",
          "react-router-dom": "^7",
          recharts: "^3",
          "@tanstack/react-table": "^8",
        }),
        "src/App.tsx": `import { Routes, Route } from "react-router-dom";
<Routes><Route path="/" element={<Overview />} /><Route path="/analytics" element={<Analytics />} /><Route path="/customers" element={<Customers />} /></Routes>`,
        "src/components/Sidebar.tsx": "export const Sidebar = () => <aside />;",
        "src/components/StatCard.tsx": "export const StatCard = () => <div />;",
        "src/components/DataTable.tsx":
          "export const DataTable = () => <table />;",
      }),
    );
    expect(profile.surface.kind).toBe("dashboard");
    expect(profile.surface.confidence).toBe("high");
    expect(profile.framework.libraries).toEqual(
      expect.arrayContaining([
        { name: "recharts", role: "charts", path: "package.json" },
        {
          name: "@tanstack/react-table",
          role: "data-grid",
          path: "package.json",
        },
      ]),
    );
    expect(paths(profile.surface.evidence)).toEqual(
      expect.arrayContaining(["package.json", "src/components/Sidebar.tsx"]),
    );
    expect(profile.surface.alternatives.map((item) => item.kind)).toContain(
      "app-navigation",
    );
  });

  it("recognizes an app with tab navigation", async () => {
    const profile = await detect(
      await project({
        "package.json": pkg({ react: "^19", "react-router-dom": "^7" }),
        "src/App.tsx": `import { Routes, Route } from "react-router-dom";
<Routes><Route path="/feed" element={<Feed />} /><Route path="/search" element={<Search />} /><Route path="/profile" element={<Profile />} /></Routes>`,
        "src/components/TabBar.tsx": "export const TabBar = () => <nav />;",
      }),
    );
    expect(profile.surface.kind).toBe("app-navigation");
    expect(paths(profile.surface.evidence)).toContain(
      "src/components/TabBar.tsx",
    );
    expect(profile.surface.alternatives.map((item) => item.kind)).toContain(
      "spa",
    );
    expect(profile.screens.map((screen) => screen.route)).toEqual(
      expect.arrayContaining(["/feed", "/search", "/profile"]),
    );
  });

  it("recognizes an Expo / React Native app as mobile and lists its screens", async () => {
    const profile = await detect(
      await project({
        "package.json": pkg({
          expo: "~54",
          "react-native": "0.82",
          "@react-navigation/native": "^7",
          "@react-navigation/bottom-tabs": "^7",
        }),
        "app.json": JSON.stringify({ expo: { name: "Fixture" } }),
        "App.tsx": `import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
const Tab = createBottomTabNavigator();
export default () => (<Tab.Navigator>
  <Tab.Screen name="Feed" component={Feed} />
  <Tab.Screen name="Settings" component={Settings} />
</Tab.Navigator>);`,
      }),
    );
    expect(profile.surface.kind).toBe("mobile");
    expect(profile.surface.confidence).toBe("high");
    expect(profile.framework.name).toBe("react-native");
    expect(profile.screens.map((screen) => screen.name)).toEqual(
      expect.arrayContaining(["Feed", "Settings"]),
    );
  });

  it("recognizes a Flutter project as mobile", async () => {
    const profile = await detect(
      await project({
        "pubspec.yaml":
          "name: demo\ndependencies:\n  flutter:\n    sdk: flutter\n  go_router: ^14.0.0\n",
        "lib/main.dart": "void main() {}",
        "lib/screens/home_screen.dart": "class HomeScreen {}",
      }),
    );
    expect(profile.surface.kind).toBe("mobile");
    expect(profile.framework.name).toBe("flutter");
    expect(profile.screens.map((screen) => screen.path)).toContain(
      "lib/screens/home_screen.dart",
    );
  });

  it("reports unknown with low confidence for an empty directory", async () => {
    const profile = await detect(await project());
    expect(profile.surface.kind).toBe("unknown");
    expect(profile.surface.confidence).toBe("low");
    expect(profile.surface.alternatives).toEqual([]);
    expect(profile.framework.name).toBe("unknown");
    expect(profile.screens).toEqual([]);
    expect(profile.components).toEqual([]);
    expect(profile.tokens).toEqual({ colors: [], fonts: [], spacing: [] });
    expect(profile.limits.filesRead).toBe(0);
    expect(profile.limits.truncated).toBe(false);
  });

  it("is not driven by generated output: a router app with landing HTML in design/ stays spa", async () => {
    const landing =
      '<section id="hero">h</section><section id="pricing">p</section><section class="cta">c</section>';
    const root = await project({
      ...spaFiles,
      "design/system.md": "# system",
      "design/taller/design.json": "{}",
      "design/taller/01-golpe.html": landing,
      "reports/index.html": landing,
      "playwright-report/index.html": landing,
      "test-results/page.html": landing,
      "storybook-static/index.html": landing,
    });
    const profile = await detect(root);
    expect(profile.surface.kind).toBe("spa");
    const cited = [
      ...profile.surface.evidence,
      ...profile.surface.alternatives.flatMap((item) => item.evidence),
    ];
    expect(
      cited.filter((item) =>
        /^(design|reports|playwright-report|test-results|storybook-static)\//.test(
          item.path,
        ),
      ),
    ).toEqual([]);
    expect(profile.surface.alternatives.map((item) => item.kind)).not.toContain(
      "landing",
    );
    expect(profile.limits.truncated).toBe(false);
  });

  it("does count a nested reports page and a design folder without the tool's markers", async () => {
    const profile = await detect(
      await project({
        ...spaFiles,
        "src/pages/reports/index.tsx": "export default () => null;",
        "design/notes.md": "x",
      }),
    );
    expect(profile.screens.map((screen) => screen.path)).toContain(
      "src/pages/reports/index.tsx",
    );
  });
  it("reads landing markup from real attributes, not from comments or strings", async () => {
    const real = await detect(
      await project({
        "package.json": pkg({ react: "^19" }),
        "src/App.tsx": `export default () => (<main>
  <section id="hero">h</section>
  <section className="pricing-table">p</section>
  <div className="cta">c</div>
</main>);`,
      }),
    );
    expect(real.surface.kind).toBe("landing");
    expect(paths(real.surface.evidence)).toContain("src/App.tsx");

    const quoted = await detect(
      await project({
        "package.json": pkg({ react: "^19" }),
        "src/App.tsx": `// <section id="hero"> <div className="pricing"> <div class="cta">
const markup = '<section id="hero"></section><div class="pricing"></div><div class="cta"></div>';
export default () => null;`,
      }),
    );
    expect(quoted.surface.kind).not.toBe("landing");
    expect(quoted.surface.alternatives.map((item) => item.kind)).not.toContain(
      "landing",
    );
  });
  it("is not driven by test fixtures: landing HTML under tests/fixtures leaves an app a spa", async () => {
    const landing =
      '<section id="hero">h</section><section id="pricing">p</section><section class="cta">c</section>';
    const profile = await detect(
      await project({
        ...spaFiles,
        "tests/fixtures/poster.html": landing,
        "tests/fixtures/Hero.tsx": "export const Hero = 1;",
        "e2e/__fixtures__/page.html": landing,
      }),
    );
    expect(profile.surface.kind).toBe("spa");
    expect(profile.surface.alternatives.map((item) => item.kind)).not.toContain(
      "landing",
    );
    expect(
      [
        ...profile.surface.evidence,
        ...profile.surface.alternatives.flatMap((item) => item.evidence),
      ].filter((item) => /^(tests|e2e)\//.test(item.path)),
    ).toEqual([]);
  });
});
