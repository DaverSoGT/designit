// Bundles the `designit` command (src/cli/bin.ts) into dist-cli/designit.js:
// one ESM file for node with a shebang. The repository's own code and zod are
// inlined; playwright-core stays external because it is a run-time dependency
// (the checks launch Chromium through it, and `install-browser` runs its CLI).
// The studio (dist/) is built separately by `vite build`; the command finds it
// next to dist-cli/ in the installed package.
import { chmod } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const root = fileURLToPath(new URL("..", import.meta.url));
const outfile = fileURLToPath(
  new URL("../dist-cli/designit.js", import.meta.url),
);

await build({
  absWorkingDir: root,
  entryPoints: ["src/cli/bin.ts"],
  outfile,
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node24",
  external: ["playwright-core"],
  banner: { js: "#!/usr/bin/env node" },
  legalComments: "none",
  logLevel: "warning",
});
// npm marks the bin executable on install; this is for running it in the repo.
await chmod(outfile, 0o755);
console.log("Built dist-cli/designit.js");
