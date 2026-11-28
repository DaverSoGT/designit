import { describe, it, expect, afterAll } from "vitest";
import {
  mkdtemp,
  mkdir,
  writeFile,
  readFile,
  rm,
  realpath,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import {
  composeFreeDocument,
  FREE_DOCUMENT_CSP,
  FreeDocumentError,
  injectFreeCsp,
  resolveAssetsDir,
  verifyAssetBytes,
} from "../../server/free-document";
import {
  adaptiveFreeAssetReferences,
  type AdaptiveFree,
} from "../../src/core/adaptive";

const fixture = (name: string) =>
  readFile(resolve(process.cwd(), "tests/fixtures/free-assets", name));
const meta = `<meta http-equiv="Content-Security-Policy" content="${FREE_DOCUMENT_CSP}">`;

describe("verifyAssetBytes", () => {
  it("accepts real files of each allowlisted type", async () => {
    expect(
      verifyAssetBytes("image/png", await fixture("pixel.png")),
    ).toBeNull();
    expect(
      verifyAssetBytes("image/jpeg", await fixture("pixel.jpg")),
    ).toBeNull();
    expect(
      verifyAssetBytes("image/webp", await fixture("pixel.webp")),
    ).toBeNull();
    expect(
      verifyAssetBytes("font/woff2", await fixture("font-stub.woff2")),
    ).toBeNull();
    expect(
      verifyAssetBytes("image/svg+xml", await fixture("grain.svg")),
    ).toBeNull();
  });
  it("rejects every type given another type's bytes", async () => {
    const samples = {
      "image/png": await fixture("pixel.png"),
      "image/jpeg": await fixture("pixel.jpg"),
      "image/webp": await fixture("pixel.webp"),
      "font/woff2": await fixture("font-stub.woff2"),
      "image/svg+xml": await fixture("grain.svg"),
    };
    for (const [type] of Object.entries(samples))
      for (const [other, bytes] of Object.entries(samples))
        if (type !== other)
          expect(
            verifyAssetBytes(type, bytes),
            `${type} given ${other}`,
          ).toMatch(/./);
  });
  it("rejects truncated headers and inconsistent WebP sizes", async () => {
    expect(verifyAssetBytes("image/png", Buffer.from([0x89, 0x50]))).toMatch(
      /png/i,
    );
    expect(verifyAssetBytes("image/jpeg", Buffer.from([0xff, 0xd8]))).toMatch(
      /jpeg/i,
    );
    expect(verifyAssetBytes("font/woff2", Buffer.from("wOF"))).toMatch(
      /woff2/i,
    );
    const webp = await fixture("pixel.webp");
    expect(verifyAssetBytes("image/webp", webp.subarray(0, 20))).toMatch(
      /webp/i,
    );
    expect(
      verifyAssetBytes("image/webp", Buffer.from("RIFF\0\0\0\0WAVE")),
    ).toMatch(/webp/i);
  });
  it("accepts well-formed SVG with an XML declaration, whitespace, BOM or comments inside", () => {
    const ok = [
      "<svg/>",
      " \n<svg xmlns='http://www.w3.org/2000/svg'></svg>\n",
      '﻿<?xml version="1.0"?>\n<svg a="1>2"><!-- c > --><g><path d="M0"/></g><![CDATA[x < y]]></svg>',
      "<svg>&amp;&#38;&#x26;&lt;</svg>",
    ];
    for (const text of ok)
      expect(
        verifyAssetBytes("image/svg+xml", Buffer.from(text)),
        text,
      ).toBeNull();
  });
  it("rejects invalid XML characters and character references", () => {
    const bad = [
      "<svg>&#0;</svg>",
      "<svg>&#x0;</svg>",
      "<svg>&#xFFFE;</svg>",
      "<svg>&#xFFFF;</svg>",
      "<svg>&#xD800;</svg>",
      "<svg>&#x110000;</svg>",
      "<svg>&#8;</svg>",
      "<svg>&#xB;</svg>",
      "<svg>&#xC;</svg>",
      "<svg>&#1;</svg>",
      '<svg a="&#0;"/>',
      "<svg>\u0001</svg>",
      "<svg>\u000b</svg>",
      "<svg>\ufffe</svg>",
      "<svg>\uffff</svg>",
      '<svg a="\u0008"/>',
      "<svg><!-- \u0001 --></svg>",
      "<svg><![CDATA[\u0001]]></svg>",
      "<svg>&#;</svg>",
      "<svg>&#x;</svg>",
      "<svg>&#xZ;</svg>",
    ];
    for (const text of bad)
      expect(
        verifyAssetBytes("image/svg+xml", Buffer.from(text)),
        JSON.stringify(text),
      ).toMatch(/svg/i);
    for (const text of [
      "<svg>&#9;&#10;&#13;&#32;&#xA9;&#x10FFFF;&#xD7FF;&#xE000;&#xFFFD;</svg>",
      "<svg>\t\n\r \ud7ff\ue000\ufffd😀</svg>",
      '<svg a="&#x1F600;"/>',
      "<svg>&#xFDD0;</svg>",
    ])
      expect(
        verifyAssetBytes("image/svg+xml", Buffer.from(text)),
        JSON.stringify(text),
      ).toBeNull();
  });
  it("only accepts XML whitespace between names, attributes and tag ends", () => {
    for (const space of ["\u00a0", "\u2003", "\u000b", "\u000c", "\u3000"])
      for (const text of [
        `<svg${space}width="1"></svg>`,
        `<svg width="1"${space}height="2"/>`,
        `<svg width${space}="1"></svg>`,
        `<svg width=${space}"1"></svg>`,
        `<svg${space}></svg>`,
        `<svg></svg${space}>`,
        `<svg><g${space}/></svg>`,
        `<svg>${space}</svg><${space}`,
      ])
        expect(
          verifyAssetBytes("image/svg+xml", Buffer.from(text)),
          JSON.stringify(text),
        ).toMatch(/svg/i);
    expect(
      verifyAssetBytes(
        "image/svg+xml",
        Buffer.from("<svg\t\n\r width = \"1\"\n\theight='2' ></svg\n>"),
      ),
    ).toBeNull();
    // Whitespace characters are fine as character data, not as separators.
    expect(
      verifyAssetBytes("image/svg+xml", Buffer.from("<svg>\u00a0\u2003</svg>")),
    ).toBeNull();
  });
  it("forbids ]]> in character data but not inside CDATA, comments or attributes", () => {
    for (const text of [
      "<svg>]]></svg>",
      "<svg>a ]]> b</svg>",
      "<svg><g>x]]></g></svg>",
      "<svg>]]]></svg>",
    ])
      expect(
        verifyAssetBytes("image/svg+xml", Buffer.from(text)),
        JSON.stringify(text),
      ).toMatch(/svg/i);
    for (const text of [
      "<svg><![CDATA[a ]] b > c]]></svg>",
      "<svg>]]</svg>",
      "<svg>]></svg>",
      "<svg><!-- ]]> --></svg>",
      '<svg a="]]&gt;"/>',
    ])
      expect(
        verifyAssetBytes("image/svg+xml", Buffer.from(text)),
        JSON.stringify(text),
      ).toBeNull();
  });
  it("judges a character reference by its code point, not its digit count", () => {
    for (const text of [
      "<svg>&#0000000065;</svg>",
      "<svg>&#x0000041;</svg>",
      "<svg>&#x000000000000041;</svg>",
      "<svg>&#00000000000000000000065;</svg>",
      '<svg a="&#x00000010FFFF;"/>',
      "<svg>&#0001114111;</svg>",
    ])
      expect(
        verifyAssetBytes("image/svg+xml", Buffer.from(text)),
        JSON.stringify(text),
      ).toBeNull();
    for (const text of [
      "<svg>&#0000000000;</svg>",
      "<svg>&#x0000000;</svg>",
      "<svg>&#x0000110000;</svg>",
      "<svg>&#0001114112;</svg>",
      "<svg>&#x0000FFFE;</svg>",
      "<svg>&#x000D800;</svg>",
      "<svg>&#99999999999999999999;</svg>",
      "<svg>&#x" + "0".repeat(100) + ";</svg>",
      "<svg>&#x" + "F".repeat(100) + ";</svg>",
    ])
      expect(
        verifyAssetBytes("image/svg+xml", Buffer.from(text)),
        JSON.stringify(text.slice(0, 40)),
      ).toMatch(/svg/i);
  });
  it("accepts XML 1.0 (5th ed.) names outside ASCII and rejects code points outside the name ranges", () => {
    for (const text of [
      "<svg><日本語 数量='1'/></svg>",
      "<svg><é a·b='1'/><𐀀/><:a/></svg>",
      "<svg><g ñ:ü='1'/></svg>",
    ])
      expect(
        verifyAssetBytes("image/svg+xml", Buffer.from(text)),
        text,
      ).toBeNull();
    for (const text of [
      "<svg><×/></svg>",
      "<svg><a×b/></svg>",
      "<svg><g a\u2000b='1'/></svg>",
      "<svg><·/></svg>",
      "<svg><1a/></svg>",
      "<svg><g -a='1'/></svg>",
      "<svg><\u{F0000}/></svg>",
    ])
      expect(
        verifyAssetBytes("image/svg+xml", Buffer.from(text)),
        text,
      ).toMatch(/svg/i);
  });
  it('requires version="1.x" as the first pseudo-attribute of an XML declaration', () => {
    for (const decl of [
      '<?xml version="1.0"?>',
      "<?xml version='1.1' encoding=\"UTF-8\" standalone='yes'?>",
      '<?xml  version = "1.0" ?>',
    ])
      expect(
        verifyAssetBytes("image/svg+xml", Buffer.from(`${decl}<svg/>`)),
        decl,
      ).toBeNull();
    for (const decl of [
      "<?xml?>",
      "<?xml ?>",
      '<?xml encoding="UTF-8"?>',
      '<?xml standalone="yes" version="1.0"?>',
      '<?xml version="2.0"?>',
      '<?xml version="1."?>',
      "<?xml version=1.0?>",
      "<?xml version=\"1.0'?>",
      '<?xml version="1.0"encoding="UTF-8"?>',
    ])
      expect(
        verifyAssetBytes("image/svg+xml", Buffer.from(`${decl}<svg/>`)),
        decl,
      ).toMatch(/svg/i);
  });
  it("rejects malformed or non-SVG text", () => {
    const bad = [
      "",
      "hello",
      "<html><svg/></html>",
      "<!-- x --><svg/>",
      "<!DOCTYPE svg><svg/>",
      "<svg>",
      "<svg></g>",
      "<svg><g></svg></g>",
      "<svg/><svg/>",
      "<svg/>trailing",
      "<svg>&bogus;</svg>",
      "<svg a=1/>",
      "<svg a='1' a2></svg>",
      "<svg>\0</svg>",
      "<svg><!-- unterminated</svg>",
      "<svgx/>",
    ];
    for (const text of bad)
      expect(
        verifyAssetBytes("image/svg+xml", Buffer.from(text)),
        text,
      ).toMatch(/svg/i);
    expect(
      verifyAssetBytes("image/svg+xml", Buffer.from([0x3c, 0x73, 0xff, 0x3e])),
    ).toMatch(/utf-8/i);
  });
});

describe("injectFreeCsp", () => {
  it("inserts the meta as the first element of an existing head", () => {
    expect(
      injectFreeCsp(
        '<!doctype html><html lang="en"><head data-x=">"><title>t</title></head></html>',
      ),
    ).toBe(
      `<!doctype html><html lang="en"><head data-x=">">${meta}<title>t</title></head></html>`,
    );
    expect(
      injectFreeCsp("<!DOCTYPE HTML><HTML><HEAD><style></style></HEAD>"),
    ).toBe(`<!DOCTYPE HTML><HTML><HEAD>${meta}<style></style></HEAD>`);
  });
  it("creates a head when there is none", () => {
    expect(injectFreeCsp("<!doctype html><html><body>x</body></html>")).toBe(
      `<!doctype html><html><head>${meta}</head><body>x</body></html>`,
    );
    expect(injectFreeCsp("<!doctype html><body>x</body>")).toBe(
      `<!doctype html><head>${meta}</head><body>x</body>`,
    );
    expect(injectFreeCsp("<!doctype html>")).toBe(
      `<!doctype html><head>${meta}</head>`,
    );
    expect(injectFreeCsp("﻿ \n<!doctype html>\n<html>\n<body></body>")).toBe(
      `﻿ \n<!doctype html>\n<html>\n<head>${meta}</head><body></body>`,
    );
  });
  it("is not fooled by head-like text in comments, headers, scripts or attributes", () => {
    expect(
      injectFreeCsp("<!doctype html><!-- <head> --><html><body></body></html>"),
    ).toBe(
      `<!doctype html><!-- <head> --><html><head>${meta}</head><body></body></html>`,
    );
    expect(injectFreeCsp("<!doctype html><html><header></header></html>")).toBe(
      `<!doctype html><html><head>${meta}</head><header></header></html>`,
    );
    expect(
      injectFreeCsp(
        '<!doctype html><html><body><script>"<head>"</script></body></html>',
      ),
    ).toBe(
      `<!doctype html><html><head>${meta}</head><body><script>"<head>"</script></body></html>`,
    );
    expect(
      injectFreeCsp(
        '<!doctype html><html data-a="<head>"><body></body></html>',
      ),
    ).toBe(
      `<!doctype html><html data-a="<head>"><head>${meta}</head><body></body></html>`,
    );
    expect(
      injectFreeCsp(
        "<!doctype html><!--> <?php x ?><html><head></head></html>",
      ),
    ).toBe(`<!doctype html><!--> <?php x ?><html><head>${meta}</head></html>`);
  });
  it("accepts only preludes the HTML parser skips and refuses anything else", () => {
    // The parser skips one leading BOM (decoder) and then TAB, LF, FF, CR, SPACE.
    for (const prefix of ["", "\ufeff", " \t\n\f\r", "\ufeff \n"])
      expect(injectFreeCsp(`${prefix}<!doctype html><html></html>`)).toBe(
        `${prefix}<!doctype html><html><head>${meta}</head></html>`,
      );
    for (const prefix of [
      "\u00a0",
      "\u2028",
      "\v",
      "\u3000",
      " \ufeff",
      "\ufeff\ufeff",
      "\ufeff\u00a0",
      "\u200b",
    ])
      expect(
        () => injectFreeCsp(`${prefix}<!doctype html><html></html>`),
        JSON.stringify(prefix),
      ).toThrow(FreeDocumentError);
    // The composer reports it as a 422 problem with the document.
    expect(() => injectFreeCsp("\u00a0<!doctype html>")).toThrow(
      expect.objectContaining({ status: 422 }),
    );
  });
  it("refuses a document whose head position is ambiguous", () => {
    expect(() =>
      injectFreeCsp("<!doctype html><!-- never closed <head>"),
    ).toThrow(FreeDocumentError);
    // An unterminated quoted attribute value swallows the rest of the prelude.
    expect(() => injectFreeCsp('<!doctype html><html data-a="<head>')).toThrow(
      FreeDocumentError,
    );
    expect(() => injectFreeCsp("<!doctype html><html lang=en")).toThrow(
      FreeDocumentError,
    );
    expect(() => injectFreeCsp("<p>no doctype</p>")).toThrow(FreeDocumentError);
  });
  it("tokenizes `<html <head>` as one html tag with an odd attribute, as a browser does", () => {
    // `<head` here is an attribute name, so there is no head element yet and
    // the policy goes in a created head right after the complete html tag.
    expect(injectFreeCsp("<!doctype html><html <head><body></body>")).toBe(
      `<!doctype html><html <head><head>${meta}</head><body></body>`,
    );
  });
});

describe("composeFreeDocument", () => {
  const dirs: string[] = [];
  afterAll(async () => {
    await Promise.all(
      dirs.map((dir) => rm(dir, { recursive: true, force: true })),
    );
  });
  const root = async (
    files: Record<string, Buffer | string> = {},
    id = "p1",
  ) => {
    const dir = await realpath(await mkdtemp(join(tmpdir(), "free-doc-")));
    dirs.push(dir);
    await mkdir(join(dir, id), { recursive: true });
    for (const [name, bytes] of Object.entries(files))
      await writeFile(join(dir, id, name), bytes);
    return dir;
  };
  const free = (document: string, ids: string[] = []): AdaptiveFree => ({
    document,
    assets: ids.map((id) => ({
      id,
      mediaType: "image/svg+xml" as const,
      provenance: "generated-code" as const,
      decorative: true,
      bytes: 1000,
    })),
  });
  const svg = "<svg xmlns='http://www.w3.org/2000/svg'/>";
  const uri = `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;

  it("replaces references by the same lexical boundaries as adaptiveFreeAssetReferences", async () => {
    // Manifest ids are lowercase slugs, but the lexical token also allows `_`
    // and capitals; `asset:a_c` tokenizes as the id `a_c`, not as `a`.
    const document =
      '<!doctype html><html><body><img src="asset:a"><i style="background:url(asset:a)"></i>' +
      "asset:a.png asset:a-b (asset:a) 'asset:a' `asset:a`<script>x='asset:a'</script>asset:a</body></html>";
    const ids = adaptiveFreeAssetReferences(document);
    expect(ids).toEqual(["a", "a", "a", "a-b", "a", "a", "a", "a", "a"]);
    const dir = await root({ a: svg, "a-b": svg });
    const out = await composeFreeDocument({
      proposalId: "p1",
      free: free(document, ["a", "a-b"]),
      assetsRoot: dir,
    });
    expect(out).not.toContain("asset:");
    expect(out.split(uri).length - 1).toBe(ids.length);
    // The id ends at the first character outside [A-Za-z0-9_-]: the rest stays text.
    expect(out).toContain(`${uri}.png ${uri} (${uri}) '${uri}' \`${uri}\``);
    expect(out).toContain(`x='${uri}'</script>${uri}</body>`);
  });
  it("injects the CSP into the inlined document, whose tokenization a data URI can change", async () => {
    // 8 bytes encode to base64 ending in a single "=": in the attribute name
    // `asset:a` it starts an unquoted value, so the `>` in title="x>y" now
    // ends the head start tag, earlier than in the source.
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const dir = await root({ a: png });
    const out = await composeFreeDocument({
      proposalId: "p1",
      free: {
        document:
          '<!doctype html><html><head asset:a title="x>y"><title>t</title></head><body></body></html>',
        assets: [
          {
            id: "a",
            mediaType: "image/png",
            provenance: "provided",
            decorative: true,
            bytes: 8,
          },
        ],
      },
      assetsRoot: dir,
    });
    expect(out).toContain(`iVBORw0KGgo= title="x>${meta}y">`);
  });
  it("treats a longer lexical token as its own (undeclared) id, never as a prefix match", async () => {
    const dir = await root({ a: svg });
    for (const [text, id] of [
      ["asset:a_c", "a_c"],
      ["asset:aB", "aB"],
      ["asset:a-", "a-"],
    ] as const)
      await expect(
        composeFreeDocument({
          proposalId: "p1",
          free: free(`<!doctype html><p>${text}</p>`, ["a"]),
          assetsRoot: dir,
        }),
      ).rejects.toThrow(new RegExp(`undeclared asset "${id}"`));
  });
  it("refuses ids and proposal ids that could escape the directory", async () => {
    const dir = await root({ a: svg });
    const outside = await mkdtemp(join(tmpdir(), "free-doc-out-"));
    dirs.push(outside);
    await writeFile(join(outside, "a"), svg);
    for (const proposalId of [
      "../" + outside.split("/").pop()!,
      "..",
      ".",
      "a/b",
      "",
      "p1/..",
    ])
      await expect(
        composeFreeDocument({
          proposalId,
          free: free("<!doctype html><img src=asset:a>", ["a"]),
          assetsRoot: dir,
        }),
      ).rejects.toBeInstanceOf(FreeDocumentError);
    for (const id of ["../a", "..", "a/b", ".", "A", "a\0"])
      await expect(
        composeFreeDocument({
          proposalId: "p1",
          free: {
            document: "<!doctype html><p>x</p>",
            assets: [{ ...free("", ["x"]).assets[0]!, id }],
          },
          assetsRoot: dir,
        }),
      ).rejects.toBeInstanceOf(FreeDocumentError);
  });
  it("rejects a reference missing from the manifest and an unreferenced-by-manifest document", async () => {
    const dir = await root({ a: svg });
    await expect(
      composeFreeDocument({
        proposalId: "p1",
        free: free("<!doctype html><img src=asset:zzz>", ["a"]),
        assetsRoot: dir,
      }),
    ).rejects.toThrow(/zzz/);
  });
  it("resolves the assets directory, rejecting overlap with protected roots", async () => {
    const dir = await root();
    const other = await mkdtemp(join(tmpdir(), "free-doc-other-"));
    dirs.push(other);
    expect(await resolveAssetsDir(dir, [other])).toBe(dir);
    await expect(resolveAssetsDir(dir, [dir])).rejects.toThrow(/outside/i);
    await expect(resolveAssetsDir(join(dir, "p1"), [dir])).rejects.toThrow(
      /outside/i,
    );
    await expect(resolveAssetsDir(dir, [join(dir, "p1")])).rejects.toThrow(
      /outside/i,
    );
    // A child whose name merely starts with ".." is still inside, in both directions.
    await mkdir(join(dir, "..assets"));
    await expect(
      resolveAssetsDir(join(dir, "..assets"), [dir]),
    ).rejects.toThrow(/outside/i);
    await mkdir(join(other, "..proj"));
    await expect(
      resolveAssetsDir(other, [join(other, "..proj")]),
    ).rejects.toThrow(/outside/i);
    // A sibling with such a name is outside and allowed.
    const parent = await mkdtemp(join(tmpdir(), "free-doc-parent-"));
    dirs.push(parent);
    await mkdir(join(parent, "proj"));
    await mkdir(join(parent, "..assets"));
    expect(
      await resolveAssetsDir(join(parent, "..assets"), [join(parent, "proj")]),
    ).toBe(await realpath(join(parent, "..assets")));
    await expect(
      resolveAssetsDir(join(dir, "missing"), [other]),
    ).rejects.toThrow(/assets directory/i);
  });
});
