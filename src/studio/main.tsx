import { createRoot } from "react-dom/client";
import { App } from "./App";
import { StandalonePreview } from "./StandalonePreview";
import "./styles.css";
import "./preview.css";
import "./responsive.css";
import "./standalone.css";

const standalone = new URLSearchParams(window.location.search).has("design");
createRoot(document.getElementById("root")!).render(
  standalone ? <StandalonePreview search={window.location.search} /> : <App />,
);
