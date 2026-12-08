import { mkdir, mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterAll, beforeAll, beforeEach, expect } from "vitest";
import { runCli } from "../../../src/cli/designit";
import {
  ProjectProfileSchema,
  type ProjectProfile,
} from "../../../src/core/project-profile";
import { opened } from "./fs-spy";

const state = { scratch: "" };
let counter = 0;

/** Call once at the top of a test file: a temp directory for its fixtures, removed afterwards. */
export function useScratch() {
  beforeAll(async () => {
    state.scratch = await realpath(
      await mkdtemp(join(tmpdir(), "designit-detect-")),
    );
  });
  afterAll(async () => {
    if (state.scratch)
      await rm(state.scratch, { recursive: true, force: true });
  });
  beforeEach(() => {
    opened.paths.length = 0;
  });
}

export const scratchDir = () => state.scratch;

/** A fresh sibling directory of the projects (for files outside a root). */
export async function outsideDir() {
  const dir = join(state.scratch, `outside-${counter++}`);
  await mkdir(dir, { recursive: true });
  return dir;
}

/** A project directory with the given files (path -> text). */
export async function project(files: Record<string, string> = {}) {
  const root = join(state.scratch, `project-${counter++}`);
  await mkdir(root, { recursive: true });
  for (const [name, text] of Object.entries(files)) {
    await mkdir(dirname(join(root, name)), { recursive: true });
    await writeFile(join(root, name), text);
  }
  return root;
}

export const pkg = (
  dependencies: Record<string, string> = {},
  extra: Record<string, unknown> = {},
) =>
  JSON.stringify({
    name: "fixture",
    dependencies,
    devDependencies: {},
    ...extra,
  });

export function io() {
  const out = { stdout: "", stderr: "" };
  return {
    out,
    io: {
      // detect reads nothing from stdin: touching it fails the test.
      stdin: (async function* () {
        throw new Error("detect must not read stdin");
      })(),
      stdout: { write: (text: string) => void (out.stdout += text) },
      stderr: { write: (text: string) => void (out.stderr += text) },
    },
  };
}

/** Runs `designit detect --root <root>`: exit 0, one JSON line valid against the schema. */
export async function detect(root: string): Promise<ProjectProfile> {
  const { io: streams, out } = io();
  const result = await runCli(["detect", "--root", root], streams);
  expect(out.stderr).toBe("");
  expect(result.code).toBe(0);
  expect(out.stdout.endsWith("\n")).toBe(true);
  expect(out.stdout.trim().split("\n")).toHaveLength(1);
  return ProjectProfileSchema.parse(JSON.parse(out.stdout));
}

export const paths = (list: { path: string }[]) =>
  list.map((item) => item.path);

export const landingFiles = {
  "package.json": pkg({ react: "^19", "react-dom": "^19" }),
  "index.html": '<html><body><div id="root"></div></body></html>',
  "src/main.tsx": "import App from './App'; render(<App />);",
  "src/App.tsx":
    "export default () => <main><Hero /><Features /><Pricing /><Cta /></main>;",
  "src/components/Hero.tsx":
    "export const Hero = () => <section>hero</section>;",
  "src/components/Features.tsx": "export const Features = () => <section />;",
  "src/components/Pricing.tsx": "export const Pricing = () => <section />;",
  "src/components/Cta.tsx": "export const Cta = () => <section />;",
};

export const spaFiles = {
  "package.json": pkg({
    react: "^19",
    "react-dom": "^19",
    "react-router-dom": "^7",
  }),
  "src/App.tsx": `import { Routes, Route } from "react-router-dom";
import Navbar from "./components/Navbar";
export default () => (<><Navbar /><Routes>
  <Route path="/" element={<Home />} />
  <Route path="/about" element={<About />} />
  <Route path="/settings" element={<Settings />} />
</Routes></>);`,
  "src/components/Navbar.tsx": "export default () => <nav />;",
  "src/pages/Home.tsx": "export default () => <h1>Home</h1>;",
  "src/pages/About.tsx": "export default () => <h1>About</h1>;",
  "src/pages/Settings.tsx": "export default () => <h1>Settings</h1>;",
};
