import typegpu from "unplugin-typegpu/vite"
import { defineConfig } from "vitest/config"

export default defineConfig({
  plugins: [typegpu()],
  test: {
    include: ["src/**/*.test.ts"],
    setupFiles: ["@typegpu/kit/testing/warnings"]
  }
})
