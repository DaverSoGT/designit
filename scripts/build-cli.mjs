// Bundles the `designit` command (src/cli/bin.ts) into dist-cli/designit.js:
// one ESM file for node with a shebang. The repository's own code and zod are
// inlined; playwright-core stays external because it is a run-time dependency
// (the checks launch Chromium through it, and `install-browser` runs its CLI).
// The studio (dist/) is built separately by `vite build`; the command finds it
// next to dist-cli/ in the installed package.
//
// `designit guide` prints text that stays in the repository (docs/*.md and
// src/core/adaptive-guidance.json). The sources import it as `<file>.md?raw`
// (what vite understands in the tests); the `raw` plugin below embeds that text
// in the bundle, so the installed command reads no repository file.
//
// Usage: node scripts/build-cli.mjs [outfile]   (default dist-cli/designit.js)
import { chmod, mkdir, readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const root = fileURLToPath(new URL("..", import.meta.url));
const outfile = process.argv[2]
  ? resolve(process.argv[2])
  : fileURLToPath(new URL("../dist-cli/designit.js", import.meta.url));

/** `import text from "./file.md?raw"`: the file's text as the default export. */
const raw = {
  name: "raw",
  setup(b) {
    b.onResolve({ filter: /\?raw$/ }, (args) => ({
      path: resolve(args.resolveDir, args.path.slice(0, -"?raw".length)),
      namespace: "raw",
    }));
    b.onLoad({ filter: /.*/, namespace: "raw" }, async (args) => ({
      contents: await readFile(args.path, "utf8"),
      loader: "text",
      // Rebuild (watch) when the source text changes.
      watchFiles: [args.path],
    }));
  },
};

await mkdir(dirname(outfile), { recursive: true });

await build({
  absWorkingDir: root,
  entryPoints: ["src/cli/bin.ts"],
  outfile,
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node24",
  external: ["playwright-core"],
  plugins: [raw],
  banner: { js: "#!/usr/bin/env node" },
  legalComments: "none",
  logLevel: "warning",
});
// npm marks the bin executable on install; this is for running it in the repo.
await chmod(outfile, 0o755);
console.log(`Built ${outfile.startsWith(root) ? outfile.slice(root.length) : outfile}`);
