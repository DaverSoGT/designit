import { validateAdaptiveBundle } from "../../src/core/adaptive";

export function fixture(
  domain: "workshop" | "archive" = "workshop",
  variant = "grid",
) {
  const archive = domain === "archive";
  const context = {
    id: domain,
    projectName: archive ? "Reading archive" : "Shared workshop",
    description: archive
      ? "Explore an illustrative collection of writing."
      : "Explore illustrative shared tools.",
    clientRequests: ["Show the collection"],
    projectNeeds: ["Clear context"],
    audience: ["Visitors"],
    tasks: ["Explore"],
    entities: ["Item"],
    views: ["Index"],
    constraints: ["Keyboard access"],
    successGoals: ["Understand options"],
    providedContent: [{ text: "12", provenance: "illustrative" }],
  };
  const common = { span: 1, alignment: "start", emphasis: "secondary" };
  const spec = {
    schemaVersion: "2.0",
    id: "proposal-0",
    briefId: domain,
    track: "focused",
    name: "Index direction",
    rationale: "Make the collection legible.",
    sections: [
      {
        ...common,
        id: "intro",
        kind: "narrative",
        title: "About",
        body: "A local preview.",
        action: { label: "Go to inputs", target: "inputs" },
      },
      {
        ...common,
        id: "collection",
        kind: "collection",
        title: "Collection",
        items: [
          {
            title: archive ? "A short essay" : "Example lathe",
            summary: "Illustrative entry",
          },
        ],
      },
      {
        ...common,
        id: "detail",
        kind: "detail",
        title: "Details",
        fields: [{ label: "Scope", value: "Example" }],
      },
      {
        ...common,
        id: "inputs",
        kind: "form",
        title: "Preview inputs",
        fields: [
          { id: "query", label: "Your note", type: "text", required: true },
          {
            id: "quantity",
            label: "Quantity",
            type: "number",
            required: false,
          },
          {
            id: "details",
            label: "Details",
            type: "multiline",
            required: false,
          },
        ],
      },
      {
        ...common,
        id: "metrics",
        kind: "metrics",
        title: "At a glance",
        items: [{ label: "Example count", value: "12", contentIndex: 0 }],
      },
    ],
    order: ["intro", "collection", "detail", "inputs", "metrics"],
    primaryFocus: "collection",
    composition: {
      layout: "grid",
      columns: 3,
      ratio: "equal",
      strategy: "offset",
      density: "balanced",
      typography: archive ? "serif" : "system",
      tokens: { background: "#f4f0e6", text: "#172b27", accent: "#89340f" },
    },
    responsive: {
      breakpoint: 700,
      narrowOrder: ["inputs", "metrics", "detail", "collection", "intro"],
    },
    decisions: [
      {
        sectionId: "collection",
        ruleId: "hierarchy",
        rationale: "Lead with the collection.",
      },
    ],
  };
  const result = validateAdaptiveBundle({
    schemaVersion: "2.0",
    brief: { schemaVersion: "2.0", context },
    proposals: Array.from({ length: 9 }, (_, i) => ({
      ...spec,
      id: `proposal-${i}`,
      track: i < 6 ? "focused" : "exploratory",
      ...(i >= 6 ? { tradeoff: "More variation may slow scanning." } : {}),
    })),
  });
  if (!result.success) throw result.error;
  const bundle = result.data;
  for (const proposal of bundle.proposals) {
    const composition = proposal.composition;
    if (variant === "stack") {
      Object.assign(composition, {
        layout: "stack",
        columns: 1,
        ratio: "equal",
        strategy: "aligned",
        typography: "serif",
        density: "spacious",
      });
    } else if (
      variant === "split" ||
      variant === "trailing" ||
      variant === "split-equal"
    ) {
      Object.assign(composition, {
        layout: "split",
        columns: 2,
        ratio:
          variant === "split"
            ? "leading"
            : variant === "trailing"
              ? "trailing"
              : "equal",
        strategy: "aligned",
        typography: "mono",
        density: variant === "split-equal" ? "balanced" : "compact",
      });
    } else if (variant === "grid4") {
      Object.assign(composition, { columns: 4, strategy: "aligned" });
    } else if (variant === "grid2") {
      Object.assign(composition, { columns: 2, strategy: "aligned" });
    } else if (variant === "span") {
      proposal.sections[0]!.span = 2;
    } else if (variant === "unsafe") {
      composition.tokens.accent = "#ffffff";
    } else if (variant === "escape") {
      proposal.rationale = "<script>window.injected=true</script>";
    } else if (variant === "quiet") {
      proposal.sections[0]!.emphasis = "quiet";
      proposal.sections[0]!.alignment = "center";
    } else if (variant === "presentation") {
      composition.tokens = {
        background: "#ffffff",
        text: "#111111",
        accent: "#0000aa",
      };
      proposal.sections[0]!.alignment = "end";
      proposal.sections[0]!.emphasis = "primary";
      proposal.primaryFocus = "intro";
    }
  }
  if (
    variant === "reading-list" ||
    variant === "comparison" ||
    variant.startsWith("item-detail")
  ) {
    for (const proposal of bundle.proposals) {
      const collection = proposal.sections.find(
        (section) => section.kind === "collection",
      );
      if (!collection || collection.kind !== "collection")
        throw new Error("Missing collection");
      if (variant === "reading-list" || variant === "item-detail-reading-list")
        collection.presentation = { type: "reading-list" };
      if (variant === "comparison" || variant === "item-detail-comparison") {
        collection.items.push({
          title: "Synthetic second",
          summary: "Synthetic summary",
        });
        collection.presentation = {
          type: "comparison",
          columns: ["Synthetic material"],
          rows: [
            { title: collection.items[0]!.title, values: ["Wood"] },
            { title: "Synthetic second", values: ["Metal"] },
          ],
        };
      }
      if (variant.startsWith("item-detail")) {
        if (collection.items.length === 1)
          collection.items.push({
            title: "Synthetic second",
            summary: "Synthetic summary",
          });
        collection.items[0]!.detailTarget = "detail";
        collection.items[1]!.detailTarget = "detail-two";
        collection.items.push(
          { title: "Shared", summary: "Shared detail", detailTarget: "detail" },
          { title: "Ordinary", summary: "No detail" },
        );
        if (collection.presentation?.type === "comparison")
          collection.presentation.rows.push(
            { title: "Shared", values: ["Wood"] },
            { title: "Ordinary", values: ["Unknown"] },
          );
        proposal.sections.push({
          id: "detail-two",
          kind: "detail",
          title: "Second details",
          span: 1,
          alignment: "start",
          emphasis: "secondary",
          fields: [{ label: "Scope", value: "Second example" }],
        });
        proposal.order.push("detail-two");
        proposal.responsive.narrowOrder.push("detail-two");
      }
    }
  }
  const checked = validateAdaptiveBundle(bundle);
  if (!checked.success) throw checked.error;
  return { brief: checked.data.brief, spec: checked.data.proposals[0]! };
}

/** A valid free-mode artifact: one code-generated SVG and one illustrative model image. */
export function freeArtifact() {
  return {
    document:
      '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Free</title>' +
      "<style>body{background:url(asset:grain)}</style></head>" +
      '<body><img src="asset:hero-photo" alt="Hand-drawn lathe"></body></html>',
    assets: [
      {
        id: "grain",
        mediaType: "image/svg+xml",
        provenance: "generated-code",
        decorative: true,
        bytes: 1200,
      },
      {
        id: "hero-photo",
        mediaType: "image/png",
        provenance: "generated-model",
        illustrative: true,
        alt: "Hand-drawn lathe",
        bytes: 250000,
      },
    ],
  };
}
