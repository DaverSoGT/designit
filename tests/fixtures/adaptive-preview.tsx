import { createRoot } from "react-dom/client";
import { useState } from "react";
import { AdaptivePreview } from "../../src/studio/AdaptivePreview";
import { fixture } from "./adaptive-cases";

const root = document.getElementById("root");
if (!root) throw new Error("Missing fixture root");
const params = new URLSearchParams(location.search);
const variant = params.get("variant") ?? "grid";
const domain = params.get("domain") === "archive" ? "archive" : "workshop";
function App() {
  const [unsafe, setUnsafe] = useState(false);
  const [breakpoint, setBreakpoint] = useState(700);
  const [selected, setSelected] = useState(false);
  const data = fixture(domain, selected ? "grid" : variant);
  data.spec.responsive.breakpoint = breakpoint;
  if (unsafe) data.spec.composition.tokens.accent = "#ffffff";
  return (
    <>
      <p>Test fixtures, not generated proposals.</p>
      {params.has("controls") && (
        <>
          <button onClick={() => setSelected(!selected)}>
            Switch selection
          </button>
          <button onClick={() => setUnsafe(!unsafe)}>Toggle contrast</button>
          <button onClick={() => setBreakpoint(breakpoint === 700 ? 900 : 700)}>
            Toggle breakpoint
          </button>
        </>
      )}
      <div data-testid="preview-panel">
        <AdaptivePreview {...data} />
      </div>
      {params.get("single") !== "1" && (
        <div data-testid="preview-panel">
          <AdaptivePreview
            {...fixture(
              "archive",
              variant.startsWith("item-detail") ? variant : "stack",
            )}
          />
        </div>
      )}
    </>
  );
}
createRoot(root).render(<App />);
