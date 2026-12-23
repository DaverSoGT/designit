import { lstat, readFile, readdir, readlink } from "node:fs/promises";
import { join } from "node:path";
import { expect } from "vitest";
import { runCli } from "../../../src/cli/designit";
import { ComponentRegistrySchema } from "../../../src/core/component-registry";
import { io, pkg } from "../detect/helpers";

export async function run(args: string[], cwd?: string) {
  const { io: streams, out } = io();
  const result = await runCli(["components", ...args], streams, {
    env: {},
    cwd,
  });
  return { code: result.code, ...out };
}

export const target = (root: string) => join(root, "design", "components.json");

/** Runs the command (exit 0, one summary line) and returns the summary and the file. */
export async function register(root: string) {
  const result = await run(["--root", root]);
  expect(result.stderr).toBe("");
  expect(result.code).toBe(0);
  expect(result.stdout.trim().split("\n")).toHaveLength(1);
  const text = await readFile(target(root), "utf8");
  const registry = ComponentRegistrySchema.parse(JSON.parse(text));
  expect(text).toBe(`${JSON.stringify(JSON.parse(text), null, 2)}\n`);
  return { summary: JSON.parse(result.stdout), text, registry };
}

export /** Every entry under `dir` with its content and modification time. */
async function snapshot(dir: string, rel = ""): Promise<string[]> {
  const out: string[] = [];
  for (const entry of (await readdir(join(dir, rel))).sort()) {
    const path = rel ? `${rel}/${entry}` : entry;
    const info = await lstat(join(dir, path));
    if (info.isSymbolicLink())
      out.push(`${path} -> ${await readlink(join(dir, path))}`);
    else if (info.isDirectory())
      out.push(`${path}/`, ...(await snapshot(dir, path)));
    else
      out.push(
        `${path} ${info.mtimeMs} ${await readFile(join(dir, path), "base64")}`,
      );
  }
  return out;
}

export const svelteKit = {
  "package.json": pkg({ "@sveltejs/kit": "^2", svelte: "^5" }),
  "src/routes/+page.svelte": `<script lang="ts">
  let open = false;
  const html = "<button>not markup</button>";
</script>

<button class="btn primary" on:click={() => (open = true)}>New</button>
<button class="primary  btn">Save</button>
<input type="text" class="field" bind:value={name} />
<textarea></textarea>
{#if open}
  <dialog open>
    <p>Hi</p>
  </dialog>
{/if}
<style>
  button { color: red; }
</style>
`,
  "src/lib/components/WorkspaceTabs.svelte": `<nav class="tabs">
  <button role="tab">One</button>
</nav>
`,
};
