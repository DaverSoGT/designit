import { describe, expect, it } from "vitest";
import { read, signatures } from "./read";

describe("designit components: what counts as a pattern", () => {
  const page = (markup: string) =>
    signatures(read({ "src/routes/+page.svelte": markup }));

  it("classifies inputs by type and elements by role", () => {
    expect(
      page(`<input type="hidden" />
<input type="submit" />
<input type="search" />
<input type={kind} />
<div role="button"></div>
<div role="dialog"></div>
<div role="tablist"></div>
<div role="combobox"></div>
<div role="alert"></div>
<div role="table"></div>
<table role="presentation"></table>
<a href="/" class="btn">link</a>
`),
    ).toEqual([
      "alert-toast div[role=alert]",
      "button div[role=button]",
      "button input[type=submit]",
      "dialog div[role=dialog]",
      "navigation div[role=tablist]",
      "select div[role=combobox]",
      "table-list div[role=table]",
      "text-input input",
      "text-input input[type=search]",
    ]);
  });

  it("uses class names only when they are unambiguous", () => {
    expect(
      page(`<div class="card"></div>
<article class="contact-card"></article>
<div class="card-title"></div>
<div class="cards"></div>
<div class="toast {tone}"></div>
<div class="hero banner"></div>
<span class="status-badge"></span>
<span class="chip"></span>
<div class="tag-list"></div>
<div class="scroll-area"></div>
<body class="no-scroll"></body>
<div class="overflow-y-auto smooth-scroll panel"></div>
<div class="modal"></div>
`),
    ).toEqual([
      "alert-toast div.toast",
      "badge-tag span.chip",
      "badge-tag span.status-badge",
      "card article.contact-card",
      "card div.card",
      "scroll-panel div.scroll-area",
    ]);
  });

  it("counts lists that render data, not prose lists or menus", () => {
    expect(
      page(`<ul class="prose"><li>one</li></ul>
<ul class="data">{#each rows as row}<li>{row}</li>{/each}</ul>
<nav><ul>{#each links as link}<li>{link}</li>{/each}</ul></nav>
`),
    ).toEqual(["navigation nav", "table-list ul.data"]);
  });

  it("counts inline svg icons, not large drawings", () => {
    expect(
      page(`<svg class="i" viewBox="0 0 256 256"><title>x</title></svg>
<svg width="16" height="16" class="i"></svg>
<svg width="640" height="320" class="chart"><svg></svg></svg>
`),
    ).toEqual(["icon svg.i"]);
  });

  it("counts every occurrence and lists the first ten", () => {
    const [group] = read({
      "src/routes/+page.svelte": "<button></button>\n".repeat(12),
    }).patterns;
    expect(group!.count).toBe(12);
    expect(group!.occurrences.map((at) => at.line)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9, 10,
    ]);
  });
});

describe("designit components: grouping", () => {
  it("keeps apart signatures that only differ past the displayed length", () => {
    const long = "c".repeat(400);
    const { patterns } = read({
      "src/pages/a.html": `<button class="${long}a"></button>\n<button class="${long}b"></button>`,
    });
    expect(patterns.map((group) => [group.count, group.occurrences])).toEqual([
      [1, [{ path: "src/pages/a.html", line: 1 }]],
      [1, [{ path: "src/pages/a.html", line: 2 }]],
    ]);
    expect(patterns[0]!.signature).toHaveLength(300);
  });
});

describe("designit components: review regressions in classification", () => {
  const kinds = (markup: string, name = "a.svelte") =>
    signatures(read({ [`src/pages/${name}`]: markup }));

  it("R3-004 takes no class name from inside a nested expression", () => {
    expect(
      kinds(`<div class="{format({ tone: accent }) /* card */}"></div>`),
    ).toEqual([]);
    expect(kinds(`<div class="\${a({ b })} card"></div>`)).toEqual([
      "card div.card",
    ]);
  });

  it.each(["a.svelte", "a.vue", "a.astro", "a.html", "a.tsx"])(
    "lets an explicit role win over the tag in %s",
    (name) => {
      const markup = `<><button role="switch" /><button role="button" /><button role="none" /></>`;
      expect(kinds(markup, name)).toEqual([
        "button button",
        "toggle button[role=switch]",
      ]);
    },
  );

  it("R3-005 ignores inherited properties in kind lookups", () => {
    expect(
      kinds(`<input type="constructor" />
<constructor></constructor>
<div role="toString"></div>`),
    ).toEqual(["text-input input[type=constructor]"]);
  });
});

describe("designit components: the group cap", () => {
  it("never drops a kind that has groups", () => {
    const buttons = Array.from({ length: 510 }, (_, at) =>
      `<button class="b${at + 100}"></button>`.repeat(2),
    ).join("\n");
    const { patterns, omitted } = read({
      "src/pages/a.html": `${buttons}\n<dialog></dialog>`,
    });
    expect(omitted).toBe(11);
    expect(patterns).toHaveLength(500);
    expect(patterns[499]!.signature).toBe("dialog");
    expect(patterns[498]!.signature).toBe("button.b598");
  });

  it("keeps groups by count, not by the position of their kind", () => {
    const buttons = Array.from(
      { length: 501 },
      (_, at) => `<button class="b${at + 100}"></button>`,
    ).join("\n");
    const { patterns, omitted } = read({
      "src/pages/a.html": `${buttons}
<div class="card"></div>
<span class="chip"></span><span class="chip"></span>`,
    });
    expect(omitted).toBe(3);
    expect(patterns).toHaveLength(500);
    expect([...new Set(patterns.map((group) => group.kind))]).toEqual([
      "button",
      "card",
      "badge-tag",
    ]);
    expect(patterns[0]!.signature).toBe("button.b100");
    expect(patterns[497]!.signature).toBe("button.b597");
  });
});
