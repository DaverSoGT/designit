import { createRoot } from "react-dom/client";
import { AdaptivePreview } from "../../src/studio/AdaptivePreview";
import { fixture } from "./adaptive-cases";

const root = document.getElementById("root");
if (!root) throw new Error("Missing fixture root");
const params = new URLSearchParams(location.search);
const variant = params.get("variant") ?? "grid";
const domain = params.get("domain") === "archive" ? "archive" : "workshop";
createRoot(root).render(
  <>
    <p>Test fixtures, not generated proposals.</p>
    <AdaptivePreview {...fixture(domain, variant)} />
    {params.get("single") !== "1" && (
      <AdaptivePreview {...fixture("archive", "stack")} />
    )}
  </>,
);
