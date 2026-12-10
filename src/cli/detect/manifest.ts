import type { Evidence, ProjectProfile } from "../../core/project-profile";
import { HTML_EXTENSIONS, compare } from "./common";
import type { Project } from "./scan";

/**
 * Manifests, framework and libraries: what `package.json` and `pubspec.yaml`
 * (and `components.json` for shadcn/ui) say the project is built with.
 */

export type Role =
  "router" | "ui" | "charts" | "data-grid" | "admin" | "mobile" | "styling";

const LIBRARY_EXACT: Record<string, Role> = {
  "react-router": "router",
  "react-router-dom": "router",
  "@tanstack/react-router": "router",
  "vue-router": "router",
  "@angular/router": "router",
  wouter: "router",
  "expo-router": "router",
  "svelte-routing": "router",
  "@solidjs/router": "router",
  recharts: "charts",
  "chart.js": "charts",
  "react-chartjs-2": "charts",
  echarts: "charts",
  "echarts-for-react": "charts",
  "vue-echarts": "charts",
  victory: "charts",
  apexcharts: "charts",
  "react-apexcharts": "charts",
  highcharts: "charts",
  "@tremor/react": "charts",
  "@tanstack/react-table": "data-grid",
  "@tanstack/vue-table": "data-grid",
  "@mui/x-data-grid": "data-grid",
  "react-data-grid": "data-grid",
  handsontable: "data-grid",
  "react-admin": "admin",
  "@refinedev/core": "admin",
  "@mui/material": "ui",
  "@mui/joy": "ui",
  "@chakra-ui/react": "ui",
  antd: "ui",
  "ant-design-vue": "ui",
  "@headlessui/react": "ui",
  "@headlessui/vue": "ui",
  vuetify: "ui",
  "@mantine/core": "ui",
  "react-bootstrap": "ui",
  bootstrap: "ui",
  "@nextui-org/react": "ui",
  "@heroui/react": "ui",
  primereact: "ui",
  primevue: "ui",
  "element-plus": "ui",
  "@angular/material": "ui",
  quasar: "ui",
  daisyui: "ui",
  "react-native": "mobile",
  expo: "mobile",
  "@capacitor/core": "mobile",
  nativescript: "mobile",
  tailwindcss: "styling",
  "styled-components": "styling",
  "@emotion/react": "styling",
  sass: "styling",
};
const LIBRARY_PREFIX: [string, Role][] = [
  ["@radix-ui/", "ui"],
  ["@ionic/", "ui"],
  ["@react-navigation/", "router"],
  ["@nivo/", "charts"],
  ["@visx/", "charts"],
  ["ag-grid-", "data-grid"],
];
const libraryRole = (name: string): Role | undefined =>
  LIBRARY_EXACT[name] ??
  LIBRARY_PREFIX.find(([prefix]) => name.startsWith(prefix))?.[1];

export interface Manifest {
  /** Dependency name -> the manifest that declares it. */
  dependencies: Map<string, string>;
  libraries: ProjectProfile["framework"]["libraries"];
  /** The pubspec.yaml that depends on the Flutter SDK. */
  isFlutter: string | undefined;
  frameworkName: string;
  frameworkEvidence: Evidence[];
  isMobileFramework: boolean;
  has: (name: string) => boolean;
  hasPrefix: (prefix: string) => boolean;
}

export function analyzeManifest(project: Project): Manifest {
  const { files, readFiles, texts } = project;
  const dependencies = new Map<string, string>();
  const libraries: ProjectProfile["framework"]["libraries"] = [];
  const addLibrary = (name: string, role: Role, path: string) => {
    if (!libraries.some((item) => item.name === name))
      libraries.push({ name, role, path });
  };
  let isFlutter: string | undefined;
  for (const file of readFiles) {
    const text = texts.get(file.rel)!;
    if (file.name === "package.json") {
      try {
        const manifest = JSON.parse(text) as Record<string, unknown>;
        for (const field of [
          "dependencies",
          "devDependencies",
          "peerDependencies",
        ]) {
          const block = manifest[field];
          if (block && typeof block === "object")
            for (const name of Object.keys(block))
              if (!dependencies.has(name)) dependencies.set(name, file.rel);
        }
      } catch {
        /* a manifest that is not JSON is ignored */
      }
    } else if (file.name === "pubspec.yaml") {
      if (/^\s*flutter\s*:\s*$/m.test(text) && /sdk\s*:\s*flutter/.test(text))
        isFlutter = file.rel;
      const flutterLibraries: Record<string, Role> = {
        go_router: "router",
        auto_route: "router",
        fl_chart: "charts",
        syncfusion_flutter_datagrid: "data-grid",
      };
      for (const match of text.matchAll(/^ {2}([a-z_\d]+)\s*:/gm))
        if (flutterLibraries[match[1]!])
          addLibrary(match[1]!, flutterLibraries[match[1]!]!, file.rel);
    } else if (file.name === "components.json") {
      if (/ui\.shadcn\.com|"style"\s*:/.test(text))
        addLibrary("shadcn/ui", "ui", file.rel);
    }
  }
  for (const [name, path] of [...dependencies].sort((a, b) =>
    compare(a[0], b[0]),
  )) {
    const role = libraryRole(name);
    if (role) addLibrary(name, role, path);
  }
  const has = (name: string) => dependencies.has(name);
  const hasPrefix = (prefix: string) =>
    [...dependencies.keys()].some((name) => name.startsWith(prefix));
  const dependencyEvidence = (
    name: string,
    reason = `depends on ${name}`,
  ): Evidence => ({
    path: dependencies.get(name) ?? "package.json",
    reason,
  });

  let frameworkName = "unknown";
  const frameworkEvidence: Evidence[] = [];
  const frameworkFrom = (name: string, dependency: string) => {
    frameworkName = name;
    frameworkEvidence.push(dependencyEvidence(dependency));
  };
  const firstHtml = files.find((file) => HTML_EXTENSIONS.has(file.ext));
  if (isFlutter) {
    frameworkName = "flutter";
    frameworkEvidence.push({
      path: isFlutter,
      reason: "pubspec.yaml depends on the Flutter SDK",
    });
  } else if (has("expo")) frameworkFrom("react-native", "expo");
  else if (has("react-native")) frameworkFrom("react-native", "react-native");
  else if (hasPrefix("@ionic/"))
    frameworkFrom(
      "ionic",
      [...dependencies.keys()].find((name) => name.startsWith("@ionic/"))!,
    );
  else if (has("@capacitor/core"))
    frameworkFrom("capacitor", "@capacitor/core");
  else if (has("next")) frameworkFrom("next", "next");
  else if (has("nuxt") || has("nuxt3"))
    frameworkFrom("nuxt", has("nuxt") ? "nuxt" : "nuxt3");
  else if (has("@sveltejs/kit")) frameworkFrom("sveltekit", "@sveltejs/kit");
  else if (has("astro")) frameworkFrom("astro", "astro");
  else if (has("@angular/core")) frameworkFrom("angular", "@angular/core");
  else if (has("react")) frameworkFrom("react", "react");
  else if (has("vue")) frameworkFrom("vue", "vue");
  else if (has("svelte")) frameworkFrom("svelte", "svelte");
  else if (has("solid-js")) frameworkFrom("solid", "solid-js");
  else if (firstHtml && dependencies.size === 0) {
    frameworkName = "html";
    frameworkEvidence.push({
      path: firstHtml.rel,
      reason: "HTML pages without a package manifest",
    });
  }
  const isMobileFramework =
    frameworkName === "react-native" ||
    frameworkName === "flutter" ||
    frameworkName === "ionic" ||
    frameworkName === "capacitor";
  return {
    dependencies,
    libraries,
    isFlutter,
    frameworkName,
    frameworkEvidence,
    isMobileFramework,
    has,
    hasPrefix,
  };
}
