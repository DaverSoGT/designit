// Release gates used by .github/workflows/release.yml:
//   node scripts/release-check.mjs tag <tag>          tag must be v + package.json version
//   node scripts/release-check.mjs tarball <file.tgz> tarball must hold the built CLI, studio (dist/index.html), agents and skill,
//                                                    all under the package/ root
// Exit 0 when the check passes, 1 when it fails, 2 on wrong usage.
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { checkTag, checkTarballEntries } from "./release-check-lib.mjs";

const USAGE =
  "usage: release-check.mjs tag <tag> | release-check.mjs tarball <file.tgz>";

function fail(message, code = 1) {
  process.stderr.write(`release-check: ${message}\n`);
  process.exit(code);
}

const [mode, arg, ...extra] = process.argv.slice(2);
if (!arg || extra.length > 0 || (mode !== "tag" && mode !== "tarball")) {
  fail(USAGE, 2);
}

if (mode === "tag") {
  const pkgUrl = new URL("../package.json", import.meta.url);
  const { version } = JSON.parse(readFileSync(fileURLToPath(pkgUrl), "utf8"));
  const result = checkTag(arg, version);
  if (!result.ok) fail(result.message);
  process.stdout.write(`Tag ${arg} matches package.json.\n`);
} else {
  const listed = spawnSync("tar", ["-tzf", arg], { encoding: "utf8" });
  if (listed.error || listed.status !== 0) {
    const reason = listed.error
      ? listed.error.message
      : (listed.stderr || `tar exited with ${listed.status}`).trim();
    fail(`Could not list the tarball ${arg}: ${reason}`);
  }
  const result = checkTarballEntries(listed.stdout);
  if (!result.ok) fail(result.message);
  process.stdout.write("Tarball contains every required entry.\n");
}
