import { describe, expect, it } from "vitest";
import { groups, read, signatures } from "./read";

describe("designit components: a component named like a tag", () => {
  it("does not read <Nav> or its closing tag as <nav>", () => {
    const found = read({
      "src/pages/Home.tsx": `export default () => (
  <>
    <nav><Nav onClick={() => close()} /><Nav>x</Nav></nav>
    <Nav><ul className="inside">{a.map((x) => <li />)}</ul></Nav>
    <ul className="after">{b.map((x) => <li />)}</ul>
  </>
);
`,
    });
    expect(groups(found)).toEqual([
      "navigation nav src/pages/Home.tsx:3",
      "table-list ul.after src/pages/Home.tsx:5",
      "table-list ul.inside src/pages/Home.tsx:4",
    ]);
  });
});

describe("designit components: masking", () => {
  const trap = "<button><input><dialog></dialog><nav></nav>";

  it.each([
    [
      "Trap.svelte",
      `<!-- ${trap} -->
<script>const a = "${trap}";</script>
<style>/* ${trap} */</style>
<p title="${trap}" data-x='${trap}'>{"${trap}"}</p>
{#if a}<p>{@html \`${trap}\`}</p>{/if}
`,
    ],
    [
      "Trap.vue",
      `<template>
  <!-- ${trap} -->
  <p title="${trap}">{{ "${trap}" }}</p>
</template>
<script>export default { template: "${trap}" };</script>
`,
    ],
    [
      "Trap.tsx",
      `// ${trap}
/* ${trap} */
const a = "${trap}";
const b = \`${trap}\`;
export default () => <p title="${trap}">{/* ${trap} */}{"${trap}"}</p>;
`,
    ],
    [
      "Trap.astro",
      `---
const a = "${trap}";
// ${trap}
---
<!-- ${trap} -->
<p title="${trap}">{"${trap}"}</p>
<script>const b = "${trap}";</script>
`,
    ],
    [
      "Trap.html",
      `<!-- ${trap} -->
<script>document.write("${trap}")</script>
<p title="${trap}">hi</p>
`,
    ],
  ])("ignores tags that are not markup in %s", (name, text) => {
    expect(read({ [`src/pages/${name}`]: text }).patterns).toEqual([]);
  });
});

describe("designit components: parsing", () => {
  const sheet =
    '<Card role="button" /><svelte:element aria-modal="true" /><motion.div role="dialog" />';
  const late = `<p title="<!--"><button></button>${'<a x="'.repeat(40_000)}`;
  const script = '<p title="Use <script> to add analytics">x</p><button />';
  const svg = '<svg width="20"></SVG>\n<button>send</button>';

  it.each([
    ["component tags", "a.svelte", sheet, []],
    ["a script tag in a value", "a.html", script, ["button button"]],
    ["a large unclosed file", "a.html", late, ["button button"]],
    ["a tag closed in capitals", "a.html", svg, ["button button", "icon svg"]],
  ])("reads %s", (_, name, markup, expected) => {
    const found = read({ [`src/pages/${name}`]: markup });
    expect(signatures(found)).toEqual(expected);
  });
});

describe("designit components: text, code and tags are told apart", () => {
  const kinds = (name: string, markup: string) =>
    signatures(read({ [`src/pages/${name}`]: markup }));

  it.each<[string, string, string, string[]]>([
    [
      "Vue interpolations that compare and hold tags in strings",
      "a.vue",
      `<template><p>{{ count < 2 ? '<button>' : '<nav>' }}</p></template>`,
      [],
    ],
    [
      "an apostrophe in JSX text",
      "a.tsx",
      `export default () => <div>John's files <input aria-label="filter" /> <button>Search</button></div>;`,
      ["button button", "text-input input"],
    ],
    [
      "quotes, braces and // in JSX text around expressions",
      "a.jsx",
      `export default () => (
  <>
    <p>"Don't // stop /* here</p>
    {open ? <dialog open>it's {'<nav>'}</dialog> : null}
    <Select<string> label="x" /><button />
  </>
);`,
      ["button button", "dialog dialog"],
    ],
    [
      "a Svelte string that says <style>",
      "a.svelte",
      `<p>{show ? '<style>' : ''}</p>\n<button>go</button>`,
      ["button button"],
    ],
    [
      "a Svelte string that says {#each}",
      "a.svelte",
      `<ul><li>{"{#each rows as row}"}</li></ul>`,
      [],
    ],
    [
      "the text of textarea and title",
      "a.html",
      `<title><button>x</button></title>\n<TEXTAREA><button>x</button></TEXTAREA>`,
      ["text-input textarea"],
    ],
    [
      "a JSX drawing sized with numbers",
      "a.tsx",
      `export default () => <><svg width={256} height={256} /><svg className="i" width={16} /></>;`,
      ["icon svg.i"],
    ],
    [
      "uppercase HTML attributes and role values",
      "a.html",
      `<INPUT TYPE="CHECKBOX"><div ROLE="Button"></div><input Type="Submit">`,
      [
        "button div[role=button]",
        "button input[type=submit]",
        "toggle input[type=checkbox]",
      ],
    ],
    [
      "TypeScript generics",
      "a.tsx",
      `type F = <T>(x: T) => T;
const a: Array<button> = [];
const b = useState<dialog>(null);
const c = <T,>(x: T) => x;
const d = a.length<b ? 1 : 2;
export default () => <nav />;`,
      ["navigation nav"],
    ],
    [
      "Astro text, expressions and raw text",
      "a.astro",
      `<p>it's</p>
{items.map((i) => <button>{i}'s</button>)}
<textarea><nav></textarea>`,
      ["button button", "text-input textarea"],
    ],
    [
      "Svelte block closings on a line with other slashes",
      "a.svelte",
      `{#if a}<p>x</p>{/if}<button onclick={() => go()}>b</button></div>
{#each xs as x}<b>{x}</b>{/each}<input></p>
{#if a}<i></i>{/if}<select onchange={(e) => set(e)}></select></div>
{#key k}<i></i>{/key}<textarea></textarea></div>
{#if a}<i></i>{/if}<dialog onclose={() => go()}></dialog></div>`,
      [
        "button button",
        "dialog dialog",
        "select select",
        "text-input input",
        "text-input textarea",
      ],
    ],
    [
      "tags after a Svelte brace that never closes",
      "a.svelte",
      `<p>{oops</p>\n<button />`,
      ["button button"],
    ],
  ])("reads %s", (_, name, markup, expected) => {
    expect(kinds(name, markup)).toEqual(expected);
  });

  it.each([
    ["a.tsx", '<a x="'],
    ["a.tsx", "<a x={"],
    ["a.tsx", "<p>{`"],
    ["a.svelte", "<a x={"],
    ["a.svelte", "{<p>"],
    ["a.vue", "{{ <p x='"],
    ["a.astro", "{<ul>"],
    ["a.html", "<ul><nav>"],
    ["a.html", "<textarea><a {"],
  ])("stays linear on a large unclosed %s of %s", (name, piece) => {
    const markup = `<button></button>\n${piece.repeat(200_000 / piece.length)}`;
    expect(kinds(name, markup)).toContain("button button");
  });
});

describe("designit components: review regressions in the markup reader", () => {
  it.each<[string, string, string, string[]]>([
    [
      "R3-001 a script string that looks like its end tag",
      "a.html",
      `<script>const a = "</script.example><button>";</script\n>`,
      [],
    ],
    [
      "R3-002 a slash in an unquoted value",
      "a.html",
      `<textarea data-path=/><button>Save</button></textarea>`,
      ["text-input textarea"],
    ],
    [
      "self-closing after a quoted value, a name or a space",
      "a.html",
      `<textarea a="/"/><textarea b/><textarea c=d /><button />`,
      ["button button", "text-input textarea"],
    ],
    [
      "R3-003 v-pre inside a quoted value",
      "a.vue",
      `<p title="example v-pre text">{{ '<button>' }}</p>`,
      [],
    ],
    [
      "a real v-pre",
      "a.vue",
      `<p v-pre>{{ <button></button> }}</p>`,
      ["button button"],
    ],
    [
      "R4 an svg that never closes",
      "a.html",
      `<svg>\n<button></button>`,
      ["button button", "icon svg"],
    ],
  ])("reads %s", (_, name, markup, expected) => {
    const found = read({ [`src/pages/${name}`]: markup });
    expect(signatures(found)).toEqual(expected);
  });
});
