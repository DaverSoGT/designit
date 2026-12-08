import type {
  Evidence,
  ProjectProfile,
  SurfaceKind,
} from "../../core/project-profile";
import {
  CODE_EXTENSIONS,
  HTML_EXTENSIONS,
  compare,
  isSourceFile,
  stem,
  words,
  type FileEntry,
} from "./common";
import type { Manifest } from "./manifest";
import type { Routes } from "./routes";
import type { Project } from "./scan";
import { viewSource } from "./source";

/**
 * The surface kind: signals for each kind (dependencies, route and navigation
 * evidence, component and file names, landing sections), each with the file and
 * reason behind it, then the strongest kind with its confidence and the others
 * as alternatives. Ties go mobile, dashboard, app-navigation, spa, landing.
 */

const STRONG_NAV = new Set([
  "tabs",
  "tab",
  "tabbar",
  "bottomnav",
  "bottomtabs",
  "drawer",
  "sidebar",
  "sidenav",
  "sidemenu",
]);
const BAR_NAV = new Set([
  "nav",
  "navbar",
  "navigation",
  "header",
  "topbar",
  "appbar",
  "menu",
  "menubar",
]);
const SIDEBAR_NAMES = new Set(["sidebar", "sidenav", "sidemenu", "drawer"]);
const DASHBOARD_NAMES = new Set([
  "dashboard",
  "analytics",
  "admin",
  "kpi",
  "stats",
  "stat",
  "metrics",
]);
const LANDING_WORDS = new Set([
  "hero",
  "pricing",
  "cta",
  "testimonial",
  "testimonials",
  "features",
  "faq",
  "newsletter",
  "waitlist",
  "logos",
  "calltoaction",
  "howitworks",
]);
const LANDING_WORD_SOURCE =
  "hero|pricing|cta|testimonials?|features|faq|newsletter|waitlist";

interface Signal {
  score: number;
  evidence: Evidence[];
}

export function analyzeSurface(
  project: Project,
  manifest: Manifest,
  routes: Routes,
): ProjectProfile["surface"] {
  const { files, directories, readFiles, texts } = project;
  const {
    dependencies,
    libraries,
    isFlutter,
    frameworkName,
    frameworkEvidence,
    isMobileFramework,
    has,
  } = manifest;
  const {
    screens,
    claimed,
    fileRouted,
    navigationHints,
    routedScreens,
    screenCount,
  } = routes;
  const signals: Record<Exclude<SurfaceKind, "unknown">, Signal> = {
    landing: { score: 0, evidence: [] },
    spa: { score: 0, evidence: [] },
    dashboard: { score: 0, evidence: [] },
    "app-navigation": { score: 0, evidence: [] },
    mobile: { score: 0, evidence: [] },
  };
  const add = (
    kind: keyof typeof signals,
    weight: number,
    path: string,
    reason: string,
  ) => {
    const signal = signals[kind];
    signal.score += weight;
    if (
      !signal.evidence.some(
        (item) => item.path === path && item.reason === reason,
      )
    )
      signal.evidence.push({ path, reason });
  };

  // mobile
  for (const name of ["expo", "react-native", "nativescript"])
    if (has(name)) {
      add("mobile", 8, dependencies.get(name)!, `depends on ${name}`);
      break;
    }
  if (isFlutter) add("mobile", 8, isFlutter, "Flutter project (pubspec.yaml)");
  if (has("@capacitor/core"))
    add(
      "mobile",
      4,
      dependencies.get("@capacitor/core")!,
      "depends on @capacitor/core",
    );
  const ionic = [...dependencies.keys()].find((name) =>
    name.startsWith("@ionic/"),
  );
  if (ionic) add("mobile", 4, dependencies.get(ionic)!, `depends on ${ionic}`);
  if (directories.has("ios") && directories.has("android"))
    add("mobile", 2, "ios", "native ios/ and android/ projects");

  // names of components and files
  const nameHints = {
    strong: [] as FileEntry[],
    bar: [] as FileEntry[],
    sidebar: [] as FileEntry[],
    dashboard: [] as FileEntry[],
  };
  const landingWords = new Map<string, string>();
  for (const file of files) {
    if (!isSourceFile(file) && !HTML_EXTENSIONS.has(file.ext)) continue;
    const base = /^index$/i.test(stem(file.name))
      ? (file.segments[file.segments.length - 2] ?? "")
      : stem(file.name);
    const parts = words(base.replace(/\.(component|vue)$/i, ""));
    const joined = parts.join("");
    const candidates = [...parts, joined];
    if (candidates.some((word) => STRONG_NAV.has(word)))
      nameHints.strong.push(file);
    else if (candidates.some((word) => BAR_NAV.has(word)))
      nameHints.bar.push(file);
    if (candidates.some((word) => SIDEBAR_NAMES.has(word)))
      nameHints.sidebar.push(file);
    if (parts.some((word) => DASHBOARD_NAMES.has(word)))
      nameHints.dashboard.push(file);
    for (const word of candidates)
      if (LANDING_WORDS.has(word) && !landingWords.has(word.replace(/s$/, "")))
        landingWords.set(word.replace(/s$/, ""), file.rel);
  }
  const attribute = /(?:id|className|class)\s*=\s*["'{`]/g;
  const markup = new RegExp(
    `^(?:id|className|class)\\s*=\\s*["'{\`][^"'\`]*\\b(${LANDING_WORD_SOURCE})\\b`,
    "i",
  );
  let sections = 0;
  let sectionFile: string | undefined;
  for (const file of readFiles) {
    if (!HTML_EXTENSIONS.has(file.ext) && !CODE_EXTENSIONS.has(file.ext))
      continue;
    const text = texts.get(file.rel)!;
    // In HTML the attributes are the markup; in code only an attribute that is
    // itself code counts (not one inside a comment or a string).
    const starts = HTML_EXTENSIONS.has(file.ext)
      ? [...text.matchAll(attribute)].map((match) => match.index)
      : [...viewSource(text).code.matchAll(attribute)].map(
          (match) => match.index,
        );
    for (const start of starts) {
      const match = markup.exec(text.slice(start, start + 300));
      if (!match) continue;
      const word = match[1]!.toLowerCase().replace(/s$/, "");
      if (!landingWords.has(word)) landingWords.set(word, file.rel);
    }
    if (HTML_EXTENSIONS.has(file.ext)) {
      const count = (text.match(/<section\b/gi) ?? []).length;
      if (count > sections) {
        sections = count;
        sectionFile = file.rel;
      }
    }
  }

  // dashboard
  const chartLibraries = libraries.filter((item) => item.role === "charts");
  const gridLibraries = libraries.filter((item) => item.role === "data-grid");
  const adminLibraries = libraries.filter((item) => item.role === "admin");
  if (chartLibraries[0])
    add(
      "dashboard",
      4,
      chartLibraries[0].path,
      `depends on the charts library ${chartLibraries[0].name}`,
    );
  if (gridLibraries[0])
    add(
      "dashboard",
      3,
      gridLibraries[0].path,
      `depends on the data grid library ${gridLibraries[0].name}`,
    );
  if (adminLibraries[0])
    add(
      "dashboard",
      5,
      adminLibraries[0].path,
      `depends on the admin framework ${adminLibraries[0].name}`,
    );
  if (nameHints.sidebar[0])
    add("dashboard", 1, nameHints.sidebar[0].rel, "a sidebar component");
  if (nameHints.dashboard[0])
    add(
      "dashboard",
      2,
      nameHints.dashboard[0].rel,
      "a dashboard, analytics or stats component",
    );
  const dashboardRoute = screens.find((screen) =>
    /\/(dashboard|analytics|admin|reports|metrics)\b/.test(screen.route ?? ""),
  );
  if (dashboardRoute)
    add("dashboard", 2, dashboardRoute.path, `route ${dashboardRoute.route}`);

  // spa and app-navigation
  const routerLibrary = libraries.find((item) => item.role === "router");
  const hasRouting = Boolean(routerLibrary) || fileRouted;
  const multi = screenCount >= 2;
  if (hasRouting && routerLibrary)
    add(
      "spa",
      2,
      routerLibrary.path,
      `depends on the router ${routerLibrary.name}`,
    );
  if (fileRouted) {
    const first = screens.find(
      (screen) => screen.route !== undefined && claimed.has(screen.path),
    )!;
    add("spa", 2, first.path, `file-based routing (${frameworkName})`);
  }
  if (multi) {
    const evidence = routedScreens[0]!;
    add("spa", 2, evidence.path, `${screenCount} screens or routes`);
    if (screenCount >= 4) add("spa", 1, evidence.path, "four or more screens");
  }
  if (hasRouting && nameHints.bar[0])
    add("spa", 1, nameHints.bar[0].rel, "a navigation bar component");
  const strong = nameHints.strong[0];
  const tabsHint = navigationHints.find(
    (item) => item.kind === "tabs" || item.kind === "drawer",
  );
  if (strong && (hasRouting || multi)) {
    add(
      "app-navigation",
      3,
      strong.rel,
      "a tabs, sidebar or drawer navigation component",
    );
    if (hasRouting)
      add(
        "app-navigation",
        1,
        routerLibrary?.path ?? strong.rel,
        "a router with several screens",
      );
    if (screenCount >= 3)
      add("app-navigation", 1, routedScreens[0]!.path, "three or more screens");
  } else if (tabsHint) {
    add("app-navigation", 3, tabsHint.path, tabsHint.reason);
    if (screenCount >= 3)
      add("app-navigation", 1, routedScreens[0]!.path, "three or more screens");
  }
  if (
    !hasRouting &&
    !isMobileFramework &&
    frameworkName !== "unknown" &&
    frameworkName !== "html" &&
    frameworkName !== "astro"
  )
    add(
      "spa",
      1,
      frameworkEvidence[0]?.path ?? "package.json",
      `${frameworkName} UI without a router or landing sections`,
    );

  // landing
  const landingList = [...landingWords.entries()].sort((a, b) =>
    compare(a[0], b[0]),
  );
  for (const [word, path] of landingList.slice(0, 4))
    add("landing", 2, path, `a "${word}" section`);
  if (landingList.length && !multi && !hasRouting)
    add("landing", 2, landingList[0]![1], "one page with no router");
  else if (landingList.length && !multi)
    add("landing", 1, landingList[0]![1], "one screen with landing sections");
  if (sections >= 2 && sectionFile)
    add(
      "landing",
      landingList.length ? 1 : 3,
      sectionFile,
      `${sections} <section> blocks in one page`,
    );

  const order: (keyof typeof signals)[] = [
    "mobile",
    "dashboard",
    "app-navigation",
    "spa",
    "landing",
  ];
  const ranked = order
    .map((kind, index) => ({ kind, index, score: signals[kind].score }))
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score || a.index - b.index);
  const top = ranked[0];
  const surface: ProjectProfile["surface"] = top
    ? (() => {
        const second = ranked[1]?.score ?? 0;
        const confidence: "high" | "medium" | "low" =
          top.score >= 6 && top.score - second >= 3
            ? "high"
            : top.score >= 3
              ? "medium"
              : "low";
        const threshold = confidence === "low" ? 1 : 2;
        return {
          kind: top.kind,
          confidence,
          alternatives: ranked
            .slice(1)
            .filter((item) => item.score >= threshold)
            .slice(0, 4)
            .map((item) => ({
              kind: item.kind,
              evidence: signals[item.kind].evidence.slice(0, 6),
            })),
          evidence: signals[top.kind].evidence.slice(0, 12),
        };
      })()
    : {
        kind: "unknown",
        confidence: "low",
        alternatives: [],
        evidence: [
          {
            path: ".",
            reason: "no recognizable framework, screens or components found",
          },
        ],
      };
  return surface;
}
