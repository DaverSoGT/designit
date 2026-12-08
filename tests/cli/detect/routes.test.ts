import { describe, expect, it } from "vitest";
import { detect, pkg, project, useScratch } from "./helpers";

useScratch();

describe("designit detect: routes", () => {
  it("does not take a `path:` that is not a URL for a route", async () => {
    const profile = await detect(
      await project({
        "package.json": pkg({ react: "^19", "react-router-dom": "^7" }),
        "src/loader.ts": `import { Route } from "react-router-dom";
const a = { path: "" }, b = { path: "." }, c = { path: "\${dir}/x" }, d = { path: "C:\\\\x" };`,
      }),
    );
    expect(profile.screens).toEqual([]);
  });

  describe("needs a real import of the matching library", () => {
    const mentions = {
      "src/comment.tsx": `// <Route path="/a" element={<A />} /> and createBottomTabNavigator, Tab.Navigator
/* <Tab.Screen name="Feed" component={Feed} /> createDrawerNavigator */
export default () => null;`,
      "src/string.tsx": `const note = 'Tab.Navigator <Route path="/b" /> createNativeStackNavigator';
const doc = \`
<Routes><Route path="/c" element={<C />} /><Route path="/d" element={<D />} /></Routes>
<Tab.Navigator><Tab.Screen name="Feed" component={Feed} /></Tab.Navigator>
const router = createBrowserRouter([{ path: "/e", element: <E /> }]);
\`;
export default () => null;`,
      "src/unimported.tsx": `export const App = () => (<Routes>
  <Route path="/x" element={<X />} />
  <Route path="/y" element={<Y />} />
</Routes>);
const Tab = createBottomTabNavigator();
const router = createBrowserRouter([{ path: "/z", element: <Z /> }]);
export const T = () => <Tab.Navigator><Tab.Screen name="Feed" component={Feed} /></Tab.Navigator>;`,
    };

    it("finds no screens, navigators or routes in comments, strings or files that import nothing", async () => {
      const profile = await detect(
        await project({
          "package.json": pkg({ react: "^19" }),
          ...mentions,
        }),
      );
      expect(profile.screens).toEqual([]);
      expect(["app-navigation", "mobile"]).not.toContain(profile.surface.kind);
      const cited = [
        ...profile.surface.evidence,
        ...profile.surface.alternatives.flatMap((item) => item.evidence),
      ].map((item) => item.path);
      for (const file of Object.keys(mentions))
        expect(cited).not.toContain(file);
      expect(
        [...profile.surface.alternatives].map((item) => item.kind),
      ).not.toContain("app-navigation");
    });

    it("does not count a navigator whose library the file does not import", async () => {
      const profile = await detect(
        await project({
          "package.json": pkg({ react: "^19", "react-router-dom": "^7" }),
          "src/mixed.tsx": `import { Routes, Route } from "react-router-dom";
const Tab = createBottomTabNavigator();
export const T = () => <Tab.Navigator><Tab.Screen name="Feed" component={Feed} /></Tab.Navigator>;
export const R = () => <Routes><Route path="/one" element={<One />} /><Route path="/two" element={<Two />} /></Routes>;`,
        }),
      );
      expect(
        profile.screens.map((screen) => screen.route ?? screen.name),
      ).toEqual(["/one", "/two"]);
      expect(profile.surface.kind).toBe("spa");
      expect(profile.surface.evidence.map((item) => item.reason)).not.toContain(
        "declares a tab navigator",
      );
    });

    it("still reads them when the same file imports the library (import, require and dynamic forms)", async () => {
      const profile = await detect(
        await project({
          "package.json": pkg({
            react: "^19",
            "react-native": "0.82",
            "@react-navigation/native": "^7",
          }),
          "src/a.tsx": `import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
const Tab = createBottomTabNavigator();
export default () => <Tab.Navigator><Tab.Screen name="Feed" component={Feed} /></Tab.Navigator>;`,
          "src/b.js": `const { createDrawerNavigator } = require('@react-navigation/drawer');
const D = createDrawerNavigator();
module.exports = () => <D.Navigator><D.Screen name="Inbox" component={Inbox} /></D.Navigator>;`,
          "src/c.tsx": `import { Tabs } from "expo-router";
export default () => <Tabs />;`,
          "src/d.ts": `export const load = () => import("vue-router").then(({ createRouter }) => createRouter({ routes: [{ path: "/lazy", component: Lazy }] }));`,
        }),
      );
      expect(profile.screens.map((screen) => screen.name).sort()).toEqual(
        ["Feed", "Inbox", "lazy"].sort(),
      );
    });
  });

  it("reads screens from Next.js app and pages directories", async () => {
    const profile = await detect(
      await project({
        "package.json": pkg({ next: "^16", react: "^19" }),
        "app/page.tsx": "export default () => null;",
        "app/(shop)/cart/page.tsx": "export default () => null;",
        "app/products/[id]/page.tsx": "export default () => null;",
        "app/layout.tsx": "export default () => null;",
        "pages/legacy.tsx": "export default () => null;",
        "pages/_app.tsx": "export default () => null;",
        "pages/api/hello.ts": "export default () => null;",
      }),
    );
    expect(profile.framework.name).toBe("next");
    const byRoute = Object.fromEntries(
      profile.screens.map((screen) => [screen.route, screen.path]),
    );
    expect(byRoute).toEqual({
      "/": "app/page.tsx",
      "/cart": "app/(shop)/cart/page.tsx",
      "/products/[id]": "app/products/[id]/page.tsx",
      "/legacy": "pages/legacy.tsx",
    });
  });

  it("composes a relative child route with its parent (React Router and Vue Router objects)", async () => {
    const profile = await detect(
      await project({
        "package.json": pkg({ "react-router-dom": "7", "vue-router": "4" }),
        "src/r.tsx": `import { createBrowserRouter } from "react-router-dom";
export const r = createBrowserRouter([{ path: "/", children: [{ path: "account", children: [{ path: "settings", element: <S /> }, { path: "/abs", element: <A /> }] }] }]);`,
        "src/v.ts": `import { createRouter } from "vue-router";
export const r = createRouter({ routes: [{ path: "/team", children: [{ path: "members", component: M }] }] });`,
      }),
    );
    const routes = profile.screens.map((screen) => screen.route);
    expect(routes).toEqual(
      expect.arrayContaining(["/account/settings", "/abs", "/team/members"]),
    );
    expect(routes).not.toContain("/settings");
  });
});
