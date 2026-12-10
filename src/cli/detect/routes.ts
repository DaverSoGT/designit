import {
  CODE_EXTENSIONS,
  HTML_EXTENSIONS,
  SCREEN_DIRECTORIES,
  isConfigFile,
  isSourceFile,
  stem,
} from "./common";
import type { Manifest } from "./manifest";
import { viewSource } from "./source";
import type { Project } from "./scan";

/**
 * Screens: file-based routes (Next, Nuxt, SvelteKit, Astro, Expo Router),
 * screen folders, and the routes declared in router configs (React Router,
 * Vue Router, Angular, React Navigation), merged into the screen files they
 * point to. Nested routes are not composed: a child `about` is `/about`.
 */

/** Libraries whose navigators and `.Screen` declarations count (imported by the same file). */
const NAVIGATION_LIBRARY =
  /^(@react-navigation\/|expo-router(\/|$)|react-native-navigation$|@ionic\/)/;
/** Libraries whose route declarations (`<Route>`, route objects) count (imported by the same file). */
const ROUTER_LIBRARY =
  /^(react-router(-dom)?(\/|$)|@tanstack\/(react-)?router|vue-router|@angular\/router|wouter(\/|$)|@solidjs\/router|svelte-routing|expo-router(\/|$)|@react-navigation\/|@ionic\/(react-router|vue-router))/;

export interface Screen {
  name: string;
  route?: string;
  path: string;
  key: string;
}

export interface NavigationHint {
  kind: "tabs" | "drawer" | "stack";
  path: string;
  reason: string;
}

export interface Routes {
  screens: Screen[];
  /** True when a framework's file layout defines routes. */
  fileRouted: boolean;
  /** Screen files whose route is known. */
  claimed: Set<string>;
  navigationHints: NavigationHint[];
  /** Screens with a route (or all of them when a navigator is declared). */
  routedScreens: Screen[];
  screenCount: number;
}

const normalizeScreen = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^a-z\d]+/g, "")
    .replace(/(component|screen|page|view)+$/, "");

/** Route -> readable name: `/products/[id]` -> `products-id`, `/` -> `home`. */
function routeName(route: string): string {
  const name = route
    .split("/")
    .map((part) => part.replace(/[:[\]{}.*()]/g, ""))
    .filter(Boolean)
    .join("-");
  return name || "home";
}

/** A string that can be a URL path: segments of word characters, params (`:id`, `[id]`) and wildcards. */
const ROUTE_SHAPE = /^\/?(?:[\w\-:@[\]()*]+(?:\/[\w\-:@[\]()*]+)*\/?)?$/;
const isRoute = (path: string) =>
  path !== "" && path !== "*" && !path.includes("**") && ROUTE_SHAPE.test(path);

const normalizeRoute = (path: string) => {
  const route = path.startsWith("/") ? path : `/${path}`;
  return route.length > 1 ? route.replace(/\/+$/, "") : route;
};

export function analyzeRoutes(project: Project, manifest: Manifest): Routes {
  const { files, readFiles, texts, byRel } = project;
  const { has } = manifest;
  const screens: Screen[] = [];
  const seenScreens = new Set<string>();
  const addScreen = (screen: Omit<Screen, "key">) => {
    const key = `${screen.route ?? ""}|${screen.path}|${screen.route ? "" : screen.name}`;
    if (seenScreens.has(key)) return undefined;
    seenScreens.add(key);
    const entry = { ...screen, key };
    screens.push(entry);
    return entry;
  };
  const fileRoute = (parts: string[]) => {
    const kept = parts.filter(
      (part) =>
        !/^\(.*\)$/.test(part) && !part.startsWith("@") && part !== "index",
    );
    return `/${kept.join("/")}`;
  };
  const nextLike = has("next");
  const nuxtLike = has("nuxt") || has("nuxt3");
  const svelteKit = has("@sveltejs/kit");
  const astroLike = has("astro");
  const expoRouter = has("expo-router");
  let fileRouted = false;
  const claimed = new Set<string>();
  for (const file of files) {
    if (
      !isSourceFile(file) &&
      !(
        file.ext === ".md" ||
        file.ext === ".mdx" ||
        HTML_EXTENSIONS.has(file.ext)
      )
    )
      continue;
    const rel = file.rel;
    let route: string | undefined;
    let match: RegExpExecArray | null;
    if (
      nextLike &&
      (match = /^(?:src\/)?app\/(?:(.*)\/)?page\.(?:tsx|jsx|js|ts)$/.exec(rel))
    )
      route = fileRoute((match[1] ?? "").split("/").filter(Boolean));
    else if (
      nextLike &&
      (match = /^(?:src\/)?pages\/(.+)\.(?:tsx|jsx|js|ts)$/.exec(rel)) &&
      !/^(api\/|_)/.test(match[1]!) &&
      !/^(404|500)$/.test(match[1]!)
    )
      route = fileRoute(match[1]!.split("/"));
    else if (nuxtLike && (match = /^(?:src\/)?pages\/(.+)\.vue$/.exec(rel)))
      route = fileRoute(match[1]!.split("/"));
    else if (
      svelteKit &&
      (match = /^src\/routes\/(?:(.*)\/)?\+page\.svelte$/.exec(rel))
    )
      route = fileRoute((match[1] ?? "").split("/").filter(Boolean));
    else if (
      astroLike &&
      (match = /^src\/pages\/(.+)\.(?:astro|md|mdx|html)$/.exec(rel)) &&
      !/(^|\/)_/.test(match[1]!)
    )
      route = fileRoute(match[1]!.split("/"));
    else if (
      expoRouter &&
      (match = /^(?:src\/)?app\/(.+)\.(?:tsx|jsx|js|ts)$/.exec(rel)) &&
      !/(^|\/)[_+]/.test(match[1]!.split("/").pop()!)
    )
      route = fileRoute(match[1]!.split("/"));
    if (route !== undefined) {
      fileRouted = true;
      claimed.add(rel);
      addScreen({ name: routeName(route), route, path: rel });
      continue;
    }
    if (
      isSourceFile(file) &&
      file.segments.slice(0, -1).some((part) => SCREEN_DIRECTORIES.has(part)) &&
      !(nextLike || nuxtLike || astroLike || expoRouter)
    ) {
      let base = stem(file.name).replace(/\.(component|vue)$/i, "");
      if (/^index$/i.test(base))
        base = file.segments[file.segments.length - 2]!;
      const name =
        base
          .replace(/([a-z\d])(Screen|Page|View)$/, "$1")
          .replace(/[-_.](screen|page|view)$/i, "") || base;
      addScreen({ name, path: rel });
    }
  }

  // Routes declared in router configs, merged into the screen files they point to.
  // A route or navigator counts only as code (not in a comment or a string) and
  // only in a file that imports the matching library.
  const OBJECT_ROUTER_WORDS =
    /createBrowserRouter|createHashRouter|createMemoryRouter|createRouter|RouteObject|RouteRecordRaw|\bRoutes\b|routes\s*[:=]|provideRouter|RouterModule|createWebHistory|createRoutesFromElements/;
  const componentRef = (chunk: string) =>
    /\b(?:element|Component|component)\s*[=:]\s*\{?\s*<?\s*([A-Z][\w.]*)/
      .exec(chunk)?.[1]
      ?.split(".")
      .pop() ??
    /import\(\s*["'`][^"'`]*?([\w-]+)(?:\.\w+)?["'`]\s*\)/.exec(chunk)?.[1];
  const declare = (
    route: string | undefined,
    name: string | undefined,
    ref: string | undefined,
    path: string,
  ) => {
    const target =
      ref !== undefined
        ? screens.find((screen) => {
            const file = byRel.get(screen.path);
            if (
              !file ||
              (screen.route !== undefined && claimed.has(screen.path))
            )
              return false;
            const base = /^index$/i.test(stem(file.name))
              ? (file.segments[file.segments.length - 2] ?? "")
              : stem(file.name);
            return (
              normalizeScreen(base) === normalizeScreen(ref) &&
              normalizeScreen(ref) !== ""
            );
          })
        : undefined;
    if (route !== undefined && screens.some((screen) => screen.route === route))
      return;
    if (target) {
      seenScreens.delete(target.key);
      target.route = route ?? target.route;
      target.name =
        name ?? (route !== undefined ? routeName(route) : target.name);
      target.key = `${target.route ?? ""}|${target.path}|`;
      seenScreens.add(target.key);
      claimed.add(target.path);
    } else if (route !== undefined)
      addScreen({ name: routeName(route), route, path });
    else if (name) addScreen({ name, path });
  };
  const navigationHints: NavigationHint[] = [];
  for (const file of readFiles) {
    if (!CODE_EXTENSIONS.has(file.ext) || isConfigFile(file)) continue;
    const text = texts.get(file.rel)!;
    const { code, imports } = viewSource(text);
    if (imports.some((name) => NAVIGATION_LIBRARY.test(name))) {
      const hint = (kind: NavigationHint["kind"], reason: string) =>
        navigationHints.push({ kind, path: file.rel, reason });
      if (
        /createBottomTabNavigator|createMaterialTopTabNavigator|Tab\.Navigator|<Tabs\b|createMaterialBottomTabNavigator/.test(
          code,
        )
      )
        hint("tabs", "declares a tab navigator");
      if (/createDrawerNavigator|Drawer\.Navigator/.test(code))
        hint("drawer", "declares a drawer navigator");
      if (/createNativeStackNavigator|createStackNavigator/.test(code))
        hint("stack", "declares a stack navigator");
      for (const match of code.matchAll(/\.Screen\b/g)) {
        const chunk = text.slice(
          match.index + match[0].length,
          match.index + match[0].length + 300,
        );
        const name = /\bname\s*=\s*\{?\s*["'`]([^"'`]+)["'`]/.exec(chunk)?.[1];
        if (name) declare(undefined, name, componentRef(chunk), file.rel);
      }
    }
    if (
      !imports.some((name) => ROUTER_LIBRARY.test(name)) ||
      (/\.(vue|svelte)$/.test(file.name) &&
        !imports.some((name) => /^vue-router/.test(name)))
    )
      continue;
    for (const match of code.matchAll(/<Route\b/g)) {
      const start = match.index + match[0].length;
      const body = text.slice(start, start + 400);
      const next = code.slice(start, start + 400).search(/<Route\b/);
      const part = next < 0 ? body : body.slice(0, next);
      const path = /\bpath\s*=\s*\{?\s*["'`]([^"'`]*)["'`]/.exec(part)?.[1];
      if (path === undefined || !isRoute(path)) continue;
      declare(normalizeRoute(path), undefined, componentRef(part), file.rel);
    }
    if (OBJECT_ROUTER_WORDS.test(code) && !/^(vite|webpack)/i.test(file.name)) {
      // each open object remembers its full route, so a relative child nests under its parent
      const stack: (string | undefined)[] = [];
      for (const match of code.matchAll(/[{}]|\bpath\s*:\s*(?=["'`])/g)) {
        if (match[0] === "{") stack.push(undefined);
        if (match[0] === "}") stack.pop();
        if (match[0].length === 1) continue;
        const chunk = text.slice(match.index + match[0].length);
        const path = /^["'`]([^"'`]*)["'`]/.exec(chunk)?.[1];
        if (path === undefined || !isRoute(path)) continue;
        const parent = stack.slice(0, -1).reverse().find(Boolean);
        const full =
          path.startsWith("/") || !parent
            ? path
            : `${parent.replace(/\/$/, "")}/${path}`;
        if (stack.length) stack[stack.length - 1] = normalizeRoute(full);
        declare(
          normalizeRoute(full),
          undefined,
          componentRef(chunk.slice(0, 250)),
          file.rel,
        );
      }
    }
  }
  const routedScreens = screens.filter(
    (screen) => screen.route !== undefined || navigationHints.length > 0,
  );
  const screenCount = routedScreens.length;
  return {
    screens,
    fileRouted,
    claimed,
    navigationHints,
    routedScreens,
    screenCount,
  };
}
