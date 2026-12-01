import { DevToolsVite } from "@effect/ui-devtools/node"
import tailwindcss from "@tailwindcss/vite"
import typegpu from "unplugin-typegpu/vite"
import { defineConfig } from "vite"

export default defineConfig({
  plugins: [
    typegpu(),
    tailwindcss(),
    // Dev only (`vite serve`). MCP at http://127.0.0.1:4774/mcp, with dispatch (design Q7).
    // Top left, over the canvas, so the button does not cover Pause in the footer.
    DevToolsVite.plugin({ dispatch: true, overlay: { position: "TopLeft" } })
  ],
  // Pre-bundle these up front so the first `vite dev` load doesn't reload mid-way.
  optimizeDeps: {
    include: ["@effect/ui-devtools", "typegpu", "@typegpu/kit", "@typegpu/kit/web"]
  }
})
