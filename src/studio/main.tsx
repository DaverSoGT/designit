import { createRoot } from "react-dom/client";
import { App } from "./App";
import { AdaptiveWorkspace } from "./AdaptiveWorkspace";
import { AgentVisualWorkspace } from "./AgentVisualWorkspace";
import { StandalonePreview } from "./StandalonePreview";
import "./styles.css";
import "./preview.css";
import "./responsive.css";
import "./standalone.css";

const params = new URLSearchParams(window.location.search);
const standalone = params.has("design");
createRoot(document.getElementById("root")!).render(
  standalone ? (
    <StandalonePreview search={window.location.search} />
  ) : params.get("workspace") === "adaptive" ? (
    <AdaptiveWorkspace />
  ) : params.get("agentVisual") === "1" ? (
    <AgentVisualWorkspace />
  ) : (
    <App />
  ),
);
