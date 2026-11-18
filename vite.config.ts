import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";

function adaptiveExampleAssets(): Plugin {
  let root = "";
  const paths = [
    "design/generated/shared-workshop/bundle.json",
    "design/generated/reading-archive/bundle.json",
  ];
  return {
    name: "adaptive-example-assets",
    apply: "build",
    configResolved(config) {
      root = config.root;
    },
    generateBundle() {
      for (const path of paths)
        this.emitFile({
          type: "asset",
          fileName: path,
          source: readFileSync(resolve(root, path)),
        });
    },
  };
}

export default defineConfig({
  plugins: [react(), adaptiveExampleAssets()],
  server: {
    host: "127.0.0.1",
    port: 5173,
    strictPort: true,
    proxy: { "/api": "http://127.0.0.1:4318" },
  },
});
