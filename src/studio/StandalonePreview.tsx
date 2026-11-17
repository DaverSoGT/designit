import { DesignSpecSchema } from "../core";
import { DesignPreview } from "./DesignPreview";

/** The URL contains validated design data only, never employee records or code. */
export function StandalonePreview({ search }: { search: string }) {
  let input: unknown;
  try {
    if (search.length > 100_000) throw new Error("Oversized preview URL");
    const encoded = new URLSearchParams(search).get("design");
    if (!encoded || encoded.length > 32_000) throw new Error("Invalid preview");
    input = JSON.parse(encoded);
  } catch {
    return (
      <main className="standalone-error">
        <h1>Invalid preview</h1>
        <p>Return to Studio and open a validated direction.</p>
        <a href="/">Back to Studio</a>
      </main>
    );
  }
  const parsed = DesignSpecSchema.safeParse(input);
  if (!parsed.success) {
    return (
      <main className="standalone-error">
        <h1>Invalid preview</h1>
        <p>The specification does not match the supported schema.</p>
        <a href="/">Back to Studio</a>
      </main>
    );
  }
  return (
    <main
      className="standalone-preview"
      aria-label={`${parsed.data.direction.name} preview`}
    >
      <h1 className="standalone-title">{parsed.data.direction.name}</h1>
      <DesignPreview spec={parsed.data} />
    </main>
  );
}
