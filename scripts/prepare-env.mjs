// Pure helpers for scripts/prepare.mjs (kept separate so they can be unit
// tested without running npm).
import { existsSync, realpathSync } from "node:fs";
import { createRequire } from "node:module";
import { join, sep } from "node:path";

/**
 * Environment for a nested `npm install` that must behave like a plain local
 * install. When npm prepares a git dependency during `npm i -g`, it passes
 * npm_config_global=true (and the global prefix) down; a nested install would
 * then use a global layout (bin/, lib/) and devDependencies would not land in
 * node_modules. Returns a copy: forces local mode and drops the prefix. An
 * inherited allow-scripts setting is dropped too: npm refuses it in a
 * project-scoped install (EALLOWSCRIPTS), and the nested install already runs
 * with --ignore-scripts.
 * Keys are matched case-insensitively (Windows environment variables are).
 * @param {Record<string, string | undefined>} env
 * @returns {Record<string, string | undefined>}
 */
export function localInstallEnv(env) {
  /** @type {Record<string, string | undefined>} */
  const out = {};
  for (const [key, value] of Object.entries(env)) {
    if (/^npm_config_(global|location|prefix|allow[_-]scripts)$/i.test(key))
      continue;
    out[key] = value;
  }
  out.npm_config_global = "false";
  out.npm_config_location = "project";
  return out;
}

/**
 * How to run the npm that is running us: its own CLI script with this node
 * when npm_execpath points to a JavaScript file, otherwise `npm` from PATH
 * (through a shell on Windows, where npm is a .cmd).
 * @param {Record<string, string | undefined>} env
 * @param {string} platform
 * @param {string} nodePath
 * @returns {{ command: string, prefixArgs: string[], shell: boolean }}
 */
export function npmInvocation(env, platform, nodePath) {
  const execpath = env.npm_execpath;
  if (execpath && /\.[cm]?js$/i.test(execpath)) {
    return { command: nodePath, prefixArgs: [execpath], shell: false };
  }
  return { command: "npm", prefixArgs: [], shell: platform === "win32" };
}

/** The vite CLI entry inside the package's own node_modules. */
/** @param {string} root */
export function viteScript(root) {
  return join(root, "node_modules", "vite", "bin", "vite.js");
}

/**
 * Whether the build tools can be resolved from the package's own
 * node_modules (not from a parent directory or a global install).
 *
 * That is the intent of the containment check: a vite found in a parent
 * directory's node_modules or in a global layout must not count, because the
 * build would then depend on something outside this package. Both sides are
 * compared by realpath, because node resolves symlinks (on macOS /var is a
 * symlink to /private/var; a checkout can sit under a symlinked folder, and
 * node_modules itself can be a symlink to a store). A tool is still refused
 * when its real path is outside the real path of this package's node_modules.
 * @param {string} root package directory
 * @param {{ exists?: (path: string) => boolean, resolve?: (id: string) => string, realpath?: (path: string) => string }} [io]
 */
export function buildToolsPresent(root, io = {}) {
  const exists = io.exists ?? existsSync;
  const resolve =
    io.resolve ?? createRequire(join(root, "package.json")).resolve;
  const realpath = io.realpath ?? realpathSync;
  /** A path that does not exist (or cannot be read) stays as written. */
  const real = (/** @type {string} */ path) => {
    try {
      return realpath(path);
    } catch {
      return path;
    }
  };
  const modules = real(join(root, "node_modules")) + sep;
  const shim = ["vite", "vite.cmd"].some((name) =>
    exists(join(root, "node_modules", ".bin", name)),
  );
  if (!shim || !exists(viteScript(root))) return false;
  for (const id of ["esbuild", "@vitejs/plugin-react"]) {
    try {
      if (!real(resolve(id)).startsWith(modules)) return false;
    } catch {
      return false;
    }
  }
  return true;
}
