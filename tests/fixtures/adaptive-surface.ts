/** Fixtures for the multi-view contract: raw (unparsed) JSON the way an agent would write it. */
import { readFileSync } from "node:fs";

export type Surface =
  "landing" | "spa" | "dashboard" | "app-navigation" | "mobile";

export const view = (id: string, route = `/${id}`) => ({
  id,
  name: id[0]!.toUpperCase() + id.slice(1),
  route,
});

/** A complete document whose navigation links every view as `#/<route>`. */
export function viewsDocument(views: { id: string; route: string }[]) {
  const links = views.map((v) => `<a href="#${v.route}">${v.id}</a>`).join("");
  return (
    '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Views</title></head>' +
    `<body><nav>${links}</nav><main id="view"></main></body></html>`
  );
}

/** The document padded with ASCII filler inside `<body>` to exactly `bytes` UTF-8 bytes. */
export function padDocument(document: string, bytes: number, filler = "x") {
  const missing = bytes - new TextEncoder().encode(document).byteLength;
  if (missing < 0) throw new Error("The document is already larger");
  return document.replace("</body>", `${filler.repeat(missing)}</body>`);
}

/** A free object of `surface` with the given views and a document that links each one. */
export function surfaceFree(
  surface: Surface | undefined,
  views?: { id: string; name: string; route: string }[],
  bytes?: number,
  filler?: string,
) {
  const document = viewsDocument(views ?? []);
  return {
    ...(surface && { surface }),
    ...(views && { views }),
    document:
      bytes === undefined ? document : padDocument(document, bytes, filler),
    assets: [] as unknown[],
  };
}

export const multiViews = [
  view("home", "/"),
  view("reports"),
  view("settings"),
];

/** The shared-workshop example bundle as plain JSON with `free` documents on every proposal. */
export function surfaceBundle(
  options: {
    surface?: Surface;
    project?: unknown;
    free?: (index: number) => unknown;
  } = {},
) {
  const data = JSON.parse(
    readFileSync(
      new URL(
        "../../design/generated/shared-workshop/bundle.json",
        import.meta.url,
      ),
      "utf8",
    ),
  );
  if (options.surface) data.brief.context.surface = options.surface;
  if (options.project) data.brief.context.project = options.project;
  if (options.free)
    data.proposals.forEach((proposal: { free?: unknown }, index: number) => {
      const free = options.free!(index);
      if (free !== undefined) proposal.free = free;
    });
  return data;
}

export const projectOf = (
  kind: Surface,
  components: { kind: string; name: string }[] = [],
) => ({
  kind,
  confirmedByHuman: true,
  screens: [{ name: "Home", route: "/" }],
  tokens: { colors: [], fonts: [], spacing: [] },
  components,
});
