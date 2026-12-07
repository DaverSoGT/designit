// `prepare` for designit: runs when the package is installed from GitHub (npm
// builds a git dependency in a clone) and after `npm install` in a checkout.
//
// Why a script and not `npm run build && npm run build:cli`: on `npm i -g
// github:...` npm prepares the clone with npm_config_global=true inherited, so
// the nested install of devDependencies uses a global layout and tsc/vite/
// esbuild never land in node_modules. This script installs the build
// dependencies locally when they are missing (local mode forced), then builds
// the studio (vite) and the command (esbuild). Type checking is not part of it:
// `npm run build` and the tests keep running tsc.
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import {
  buildToolsPresent,
  localInstallEnv,
  npmInvocation,
  viteScript,
} from "./prepare-env.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const env = localInstallEnv(process.env);

function log(message) {
  process.stderr.write(`designit prepare: ${message}\n`);
}

function run(label, command, args, options = {}) {
  log(label);
  const result = spawnSync(command, args, {
    cwd: root,
    env,
    // Everything the steps print goes to stderr; prepare owns no stdout.
    stdio: ["ignore", process.stderr.fd, process.stderr.fd],
    ...options,
  });
  if (result.error || result.status !== 0) {
    const reason = result.error
      ? result.error.message
      : result.signal
        ? `killed by ${result.signal}`
        : `exit code ${result.status}`;
    log(`failed: ${label} (${reason})`);
    process.exit(result.status || 1);
  }
}

if (buildToolsPresent(root)) {
  log("build tools found in node_modules");
} else {
  const npm = npmInvocation(process.env, process.platform, process.execPath);
  run(
    "installing build dependencies locally (npm install --include=dev)",
    npm.command,
    [
      ...npm.prefixArgs,
      "install",
      "--include=dev",
      "--ignore-scripts",
      "--no-save",
      "--no-audit",
      "--no-fund",
    ],
    { shell: npm.shell },
  );
  if (!buildToolsPresent(root)) {
    log(
      "failed: build tools (vite, esbuild, @vitejs/plugin-react) are still missing from node_modules after the install",
    );
    process.exit(1);
  }
}

run("building the studio (vite build)", process.execPath, [
  viteScript(root),
  "build",
]);
run("building the command (scripts/build-cli.mjs)", process.execPath, [
  "scripts/build-cli.mjs",
]);
log("done");
