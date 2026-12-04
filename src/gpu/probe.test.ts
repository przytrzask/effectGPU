import { describe, expect, it } from "vitest"
import { probeWgsl } from "./probe.ts"

describe("probe", () => {
  it("resolves the 'use gpu' function to WGSL (unplugin-typegpu ran)", () => {
    const wgsl = probeWgsl()
    expect(wgsl).toContain("fn ringWave")
    expect(wgsl).toContain("length(")
    expect(wgsl).toContain("sin(")
  })
})
