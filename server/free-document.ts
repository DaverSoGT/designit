import { constants } from "node:fs";
import { lstat, open, realpath, stat } from "node:fs/promises";
import { join, relative, isAbsolute, sep } from "node:path";
import {
  adaptiveFreeAssetReferences,
  type AdaptiveFree,
} from "../src/core/adaptive";

/**
 * Composes the document of a free-mode proposal for the agent visual session:
 * asset bytes are read from a side directory outside anything the session serves,
 * verified against the manifest and inlined as data: URIs, and a strict CSP is
 * injected as the first element of <head>. The sandbox and this CSP, not the
 * validator, are the security boundary of a free document.
 */

/** Upper bound for the composed document (UTF-8 bytes), data URIs included. */
export const FREE_COMPOSED_MAX_BYTES = 16 * 1024 * 1024;

export const FREE_DOCUMENT_CSP =
  "default-src 'none'; img-src data:; font-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; media-src data:; connect-src 'none'; form-action 'none'; base-uri 'none'; frame-src 'none'; worker-src 'none'";
export const FREE_DOCUMENT_CSP_META = `<meta http-equiv="Content-Security-Policy" content="${FREE_DOCUMENT_CSP}">`;

/** An error about one proposal's document, safe to show to the browser holder. */
export class FreeDocumentError extends Error {
  constructor(
    message: string,
    readonly status = 422,
  ) {
    super(message);
    this.name = "FreeDocumentError";
  }
}

const slug = /^[a-z0-9][a-z0-9-]{0,63}$/;

// --- Magic bytes -----------------------------------------------------------

const startsWith = (bytes: Uint8Array, prefix: number[]) =>
  bytes.length >= prefix.length && prefix.every((byte, i) => bytes[i] === byte);
const ascii = (bytes: Uint8Array, from: number, text: string) =>
  bytes.length >= from + text.length &&
  [...text].every((char, i) => bytes[from + i] === char.charCodeAt(0));

/** XML 1.0 `Char`: everything else (controls, FFFE/FFFF, lone surrogates) is a fatal error. */
const invalidXmlChar =
  /[^\u0009\u000A\u000D\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/u;
const validCodePoint = (code: number) =>
  code === 0x9 ||
  code === 0xa ||
  code === 0xd ||
  (code >= 0x20 && code <= 0xd7ff) ||
  (code >= 0xe000 && code <= 0xfffd) ||
  (code >= 0x10000 && code <= 0x10ffff);
/** True when `&` starts anything but a predefined entity or a character reference to an XML Char. */
const badReference = (text: string) => {
  for (const match of text.matchAll(/&([^&;<\t\n\r ]*;?)/g)) {
    const reference = match[1]!;
    if (/^(?:amp|lt|gt|quot|apos);$/.test(reference)) continue;
    const numeric = /^#(?:([0-9]+)|x([0-9a-fA-F]+));$/.exec(reference);
    if (!numeric) return true;
    // Leading zeros are valid XML; judge the value. Anything longer than 8
    // significant digits is beyond U+10FFFF whatever the base.
    const digits = (numeric[1] ?? numeric[2]!).replace(/^0+/, "");
    if (
      digits.length > 8 ||
      !validCodePoint(
        digits === "" ? 0 : parseInt(digits, numeric[1] ? 10 : 16),
      )
    )
      return true;
  }
  return false;
};
/** XML 1.0 (5th ed.) NameStartChar / NameChar as code point ranges (regexes using it need the `u` flag). */
const nameStart =
  ":A-Z_a-z\\u{C0}-\\u{D6}\\u{D8}-\\u{F6}\\u{F8}-\\u{2FF}\\u{370}-\\u{37D}\\u{37F}-\\u{1FFF}\\u{200C}-\\u{200D}\\u{2070}-\\u{218F}\\u{2C00}-\\u{2FEF}\\u{3001}-\\u{D7FF}\\u{F900}-\\u{FDCF}\\u{FDF0}-\\u{FFFD}\\u{10000}-\\u{EFFFF}";
const xmlName = `[${nameStart}][${nameStart}\\-.0-9\\u{B7}\\u{300}-\\u{36F}\\u{203F}-\\u{2040}]*`;
/** XML whitespace (TAB, LF, CR, SPACE), not JavaScript's `\s`: it separates names inside tags. */
const ws = "[\\t\\n\\r ]";
const startTag = new RegExp(
  `<(${xmlName})((?:${ws}+${xmlName}${ws}*=${ws}*(?:"[^"<]*"|'[^'<]*'))*)${ws}*(/?)>`,
  "yu",
);
const endTag = new RegExp(`</(${xmlName})${ws}*>`, "yu");
const attribute = new RegExp(
  `(${xmlName})${ws}*=${ws}*("[^"]*"|'[^']*')`,
  "gu",
);
/** Optional XML declaration; `version` must be its first pseudo-attribute (`1.` and digits). */
const xmlDeclaration = new RegExp(
  `<\\?xml${ws}+version${ws}*=${ws}*(?:"1\\.[0-9]+"|'1\\.[0-9]+')(?:${ws}[^?]*)?\\?>${ws}*`,
  "y",
);

/** Lightweight XML well-formedness check for an SVG root; no DTDs, no PIs, no entities beyond the five. */
function svgProblem(bytes: Uint8Array): string | null {
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return "SVG is not valid UTF-8 text";
  }
  const bad = (why: string) => `SVG is not well-formed (${why})`;
  if (invalidXmlChar.test(text)) return bad("invalid XML character");
  // XML whitespace is only TAB, LF, CR and SPACE (not JavaScript's `\s`).
  let pos = /^\uFEFF?[\t\n\r ]*/.exec(text)![0].length;
  xmlDeclaration.lastIndex = pos;
  if (xmlDeclaration.test(text)) pos = xmlDeclaration.lastIndex;
  if (!/^<svg(?=[\t\n\r >/])/.test(text.slice(pos, pos + 5)))
    return "SVG must start with an optional XML declaration and then <svg";
  const stack: string[] = [];
  let closedRoot = false;
  while (pos < text.length) {
    if (text.startsWith("<!--", pos)) {
      const end = text.indexOf("-->", pos + 4);
      if (end < 0) return bad("unterminated comment");
      const body = text.slice(pos + 4, end);
      if (body.includes("--") || body.endsWith("-"))
        return bad("invalid comment");
      pos = end + 3;
    } else if (text.startsWith("<![CDATA[", pos)) {
      const end = text.indexOf("]]>", pos);
      if (end < 0 || stack.length === 0) return bad("misplaced CDATA");
      pos = end + 3;
    } else if (text.startsWith("</", pos)) {
      endTag.lastIndex = pos;
      const match = endTag.exec(text);
      if (!match || stack.pop() !== match[1]) return bad("mismatched end tag");
      if (stack.length === 0) closedRoot = true;
      pos = endTag.lastIndex;
    } else if (text[pos] === "<") {
      startTag.lastIndex = pos;
      const match = startTag.exec(text);
      if (!match || closedRoot) return bad("unexpected markup");
      if (stack.length === 0 && match[1] !== "svg")
        return bad("root element must be svg");
      const names = new Set<string>();
      for (const attr of match[2]!.matchAll(attribute)) {
        if (names.has(attr[1]!) || badReference(attr[2]!))
          return bad("invalid attribute");
        names.add(attr[1]!);
      }
      if (match[3] === "/") {
        if (stack.length === 0) closedRoot = true;
      } else stack.push(match[1]!);
      pos = startTag.lastIndex;
    } else {
      const next = text.indexOf("<", pos);
      const chunk = text.slice(pos, next < 0 ? text.length : next);
      if (
        stack.length === 0
          ? /[^\t\n\r ]/.test(chunk)
          : badReference(chunk) || chunk.includes("]]>")
      )
        return bad("unexpected text");
      pos += chunk.length;
    }
  }
  return stack.length === 0 && closedRoot ? null : bad("unclosed element");
}

/** Returns a problem description, or null when the bytes match the media type. */
export function verifyAssetBytes(
  mediaType: string,
  bytes: Uint8Array,
): string | null {
  switch (mediaType) {
    case "image/png":
      return startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
        ? null
        : "bytes are not a PNG file";
    case "image/jpeg":
      return startsWith(bytes, [0xff, 0xd8, 0xff])
        ? null
        : "bytes are not a JPEG file";
    case "image/webp": {
      const riff =
        ascii(bytes, 0, "RIFF") &&
        ascii(bytes, 8, "WEBP") &&
        bytes.length >= 12;
      const size = riff
        ? new DataView(
            bytes.buffer,
            bytes.byteOffset,
            bytes.byteLength,
          ).getUint32(4, true)
        : 0;
      return riff && size + 8 <= bytes.length
        ? null
        : "bytes are not a WebP file";
    }
    case "font/woff2":
      return ascii(bytes, 0, "wOF2") ? null : "bytes are not a WOFF2 font";
    case "image/svg+xml":
      return svgProblem(bytes);
    default:
      return `unsupported media type ${mediaType}`;
  }
}

// --- CSP injection ---------------------------------------------------------

/** End index of the HTML start tag beginning at `pos`, following the tokenizer's attribute states. */
function endOfStartTag(text: string, pos: number, name: string): number {
  const ambiguous = () =>
    new FreeDocumentError(`Document has an unterminated <${name}> tag.`);
  let i = pos + 1 + name.length;
  const space = /[\t\n\f\r ]/;
  for (;;) {
    while (i < text.length && (space.test(text[i]!) || text[i] === "/")) i++;
    if (i >= text.length) throw ambiguous();
    if (text[i] === ">") return i + 1;
    // Attribute name (a leading "=" belongs to the name).
    i++;
    while (i < text.length && !/[\t\n\f\r />=]/.test(text[i]!)) i++;
    while (i < text.length && space.test(text[i]!)) i++;
    if (text[i] !== "=") continue;
    i++;
    while (i < text.length && space.test(text[i]!)) i++;
    const quote = text[i];
    if (quote === '"' || quote === "'") {
      const end = text.indexOf(quote, i + 1);
      if (end < 0) throw ambiguous();
      i = end + 1;
    } else
      while (i < text.length && !space.test(text[i]!) && text[i] !== ">") i++;
  }
}

/**
 * Where the content of <head> starts, or where a missing head belongs. Only the prelude (doctype, whitespace, comments, <html>, <head>) is
 * scanned, with the HTML tokenizer's rules, so head-like text in comments,
 * attributes or scripts cannot displace the policy. Ambiguous preludes are refused.
 */
function headContent(document: string): { pos: number; hasHead: boolean } {
  const doctype = /^\uFEFF?[\t\n\f\r ]*<!doctype html>/i.exec(document);
  if (!doctype)
    throw new FreeDocumentError("Document must start with <!doctype html>.");
  let pos = doctype[0].length;
  const skip = () => {
    for (;;) {
      const space = /^[\t\n\f\r ]+/.exec(document.slice(pos, pos + 256));
      if (space) {
        pos += space[0].length;
        continue;
      }
      if (document.startsWith("<!--", pos)) {
        const comment = /<!--(?:>|->|[\s\S]*?(?:-->|--!>))/y;
        comment.lastIndex = pos;
        if (!comment.test(document))
          throw new FreeDocumentError("Document has an unterminated comment.");
        pos = comment.lastIndex;
      } else if (/^<[!?]/.test(document.slice(pos, pos + 2))) {
        const end = document.indexOf(">", pos);
        if (end < 0)
          throw new FreeDocumentError("Document has an unterminated comment.");
        pos = end + 1;
      } else return;
    }
  };
  const tagAt = (name: string) =>
    new RegExp(`^<${name}(?=[\\t\\n\\f\\r />])`, "i").test(
      document.slice(pos, pos + name.length + 2),
    );
  skip();
  if (tagAt("html")) {
    pos = endOfStartTag(document, pos, "html");
    skip();
  }
  if (!tagAt("head")) return { pos, hasHead: false };
  return { pos: endOfStartTag(document, pos, "head"), hasHead: true };
}

/** Inserts the CSP meta as the first element of <head>, creating the head when absent. */
export function injectFreeCsp(document: string): string {
  const { pos, hasHead } = headContent(document);
  const meta = hasHead
    ? FREE_DOCUMENT_CSP_META
    : `<head>${FREE_DOCUMENT_CSP_META}</head>`;
  return document.slice(0, pos) + meta + document.slice(pos);
}

/** Index of the policy meta where injectFreeCsp puts it, or -1 when the document does not have it there. */
export function freeCspMetaIndex(document: string): number {
  try {
    const { pos, hasHead } = headContent(document);
    return hasHead && document.startsWith(FREE_DOCUMENT_CSP_META, pos)
      ? pos
      : -1;
  } catch (error) {
    if (error instanceof FreeDocumentError) return -1;
    throw error;
  }
}

// --- Assets directory ------------------------------------------------------

/** True when `child` is `parent` itself or lies below it ("..foo" is a child name, not a parent step). */
const within = (parent: string, child: string) => {
  const rel = relative(parent, child);
  return (
    rel === "" ||
    (rel !== ".." && !rel.startsWith(`..${sep}`) && !isAbsolute(rel))
  );
};

/**
 * Resolves the assets directory (following a symlink given by the operator) and
 * refuses it when it overlaps a protected root (the studio build the session
 * serves, and the package that holds it): the directory may not lie inside one
 * nor contain one, as defense in depth for bytes served only through the
 * token-guarded document. The caller decides the roots; check scripts pass none.
 */
export async function resolveAssetsDir(
  dir: string,
  protectedRoots: string[],
): Promise<string> {
  let resolved: string;
  try {
    resolved = await realpath(dir);
    if (!(await stat(resolved)).isDirectory())
      throw new Error("not a directory");
  } catch {
    throw new Error("Assets directory does not exist or is not a directory.");
  }
  for (const root of protectedRoots) {
    const real = await realpath(root).catch(() => root);
    if (within(real, resolved) || within(resolved, real))
      throw new Error(
        "Assets directory must be outside the studio package and its build output.",
      );
  }
  return resolved;
}

// --- Composition -----------------------------------------------------------

type Asset = AdaptiveFree["assets"][number];

async function readAsset(
  root: string,
  proposalId: string,
  asset: Asset,
): Promise<Buffer> {
  const label = `Asset "${asset.id}" (${asset.mediaType})`;
  const fail = (why: string) => new FreeDocumentError(`${label}: ${why}.`);
  const proposalDir = join(root, proposalId);
  const dirStat = await lstat(proposalDir).catch(() => null);
  if (!dirStat) throw fail("file is missing");
  if (
    dirStat.isSymbolicLink() ||
    !dirStat.isDirectory() ||
    (await realpath(proposalDir)) !== proposalDir
  )
    throw fail(
      "the proposal assets directory is a symbolic link or not a directory",
    );
  const path = join(proposalDir, asset.id);
  if (!within(proposalDir, path))
    throw fail("path escapes the assets directory");
  const fileStat = await lstat(path).catch(() => null);
  if (!fileStat) throw fail("file is missing");
  if (fileStat.isSymbolicLink())
    throw fail("file is a symbolic link; symbolic links are not followed");
  if (!fileStat.isFile()) throw fail("file is not a regular file");
  let handle;
  try {
    handle = await open(
      path,
      constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
    );
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    throw fail(
      code === "ELOOP"
        ? "file is a symbolic link; symbolic links are not followed"
        : code === "ENOENT"
          ? "file is missing"
          : "file cannot be read",
    );
  }
  try {
    const info = await handle.stat();
    if (!info.isFile()) throw fail("file is not a regular file");
    if (info.size === 0) throw fail("file is empty");
    if (info.size > asset.bytes)
      throw fail(`file is larger than the declared ${asset.bytes} bytes`);
    const buffer = Buffer.alloc(info.size);
    let filled = 0;
    while (filled < buffer.length) {
      const { bytesRead } = await handle.read(
        buffer,
        filled,
        buffer.length - filled,
        filled,
      );
      if (bytesRead === 0) break;
      filled += bytesRead;
    }
    if (filled !== buffer.length) throw fail("file changed while being read");
    const problem = verifyAssetBytes(asset.mediaType, buffer);
    if (problem) throw fail(problem);
    return buffer;
  } finally {
    await handle.close();
  }
}

export interface ComposeInput {
  proposalId: string;
  free: AdaptiveFree;
  /** Resolved assets directory (see resolveAssetsDir); asset files live at `<root>/<proposalId>/<assetId>`. */
  assetsRoot?: string | undefined;
}

/**
 * Returns the free document with every `asset:<id>` reference replaced by a
 * data: URI and the CSP meta injected. Throws FreeDocumentError for any
 * problem; a partial document is never returned.
 */
export async function composeFreeDocument(
  input: ComposeInput,
): Promise<string> {
  const { proposalId, free, assetsRoot } = input;
  if (!slug.test(proposalId))
    throw new FreeDocumentError("Invalid proposal id.", 400);
  for (const asset of free.assets)
    if (!slug.test(asset.id))
      throw new FreeDocumentError(
        `Invalid asset id "${asset.id.slice(0, 64)}".`,
      );
  const references = adaptiveFreeAssetReferences(free.document);
  const declared = new Set(free.assets.map((asset) => asset.id));
  for (const id of new Set(references))
    if (!declared.has(id))
      throw new FreeDocumentError(
        `Document references undeclared asset "${id}".`,
      );
  if (free.assets.length > 0 && !assetsRoot)
    throw new FreeDocumentError(
      "Assets directory is not configured; start the session with --assets <dir>.",
    );
  const uris = new Map<string, string>();
  for (const asset of free.assets) {
    const bytes = await readAsset(assetsRoot!, proposalId, asset);
    uris.set(
      asset.id,
      `data:${asset.mediaType};base64,${bytes.toString("base64")}`,
    );
  }
  // Repeated references expand the document: bound it before building it.
  const tooLarge = () =>
    new FreeDocumentError(
      `Composed document exceeds the ${FREE_COMPOSED_MAX_BYTES / (1024 * 1024)} MiB limit.`,
      413,
    );
  let estimate =
    Buffer.byteLength(free.document) + FREE_DOCUMENT_CSP_META.length + 13;
  for (const id of references)
    estimate += uris.get(id)!.length - ("asset:".length + id.length);
  if (estimate > FREE_COMPOSED_MAX_BYTES) throw tooLarge();
  const seen: string[] = [];
  const inlined = free.document.replace(
    /asset:([A-Za-z0-9][A-Za-z0-9_-]*)/g,
    (_token, id: string) => {
      seen.push(id);
      return uris.get(id)!;
    },
  );
  // The replacement must tokenize exactly like the contract helper.
  if (seen.join("\n") !== references.join("\n"))
    throw new Error("Asset reference tokenization diverged.");
  // A data URI can change how the browser tokenizes a start tag (e.g. a
  // reference in an attribute name ending in "="), so locate <head> only in the
  // final text, and bound the size again once the policy is in.
  const composed = injectFreeCsp(inlined);
  if (Buffer.byteLength(composed) > FREE_COMPOSED_MAX_BYTES) throw tooLarge();
  return composed;
}
