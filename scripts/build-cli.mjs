// Bundles the `designit` command (src/cli/bin.ts) into dist-cli/designit.js:
// one ESM file for node with a shebang. The repository's own code and zod are
// inlined; playwright-core stays external because it is a run-time dependency
// (the checks launch Chromium through it, and `install-browser` runs its CLI).
// The accessibility check embeds axe-core (axe.min.js, MPL-2.0) the same way:
// the engine is part of designit.js, not a dependency (THIRD_PARTY_NOTICES.md).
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

/**
 * `import text from "./file.md?raw"`: the file's text as the default export.
 * A package path (`axe-core/axe.min.js?raw`) is resolved like any import, so
 * the engine is embedded from node_modules and needs no run-time dependency.
 */
const raw = {
  name: "raw",
  setup(b) {
    b.onResolve({ filter: /\?raw$/ }, async (args) => {
      const file = args.path.slice(0, -"?raw".length);
      if (/^\.{0,2}\//.test(file))
        return { path: resolve(args.resolveDir, file), namespace: "raw" };
      const found = await b.resolve(file, {
        resolveDir: args.resolveDir,
        kind: args.kind,
      });
      return found.errors.length
        ? { errors: found.errors }
        : { path: found.path, namespace: "raw" };
    });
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
  // Marks the bundle: a script module that also runs when executed directly (check-a11y.ts) must not start inside it, whatever the output file is named.
  define: { __DESIGNIT_BUNDLED__: "true" },
  plugins: [raw],
  banner: { js: "#!/usr/bin/env node" },
  legalComments: "none",
  logLevel: "warning",
});
// npm marks the bin executable on install; this is for running it in the repo.
await chmod(outfile, 0o755);
console.log(
  `Built ${outfile.startsWith(root) ? outfile.slice(root.length) : outfile}`,
);
