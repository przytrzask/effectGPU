import { frames } from "@typegpu/kit"
import { offscreenSurface, recordingRoot } from "@typegpu/kit/testing"
import { describe, expect, it } from "vitest"
import { defaults } from "../settings.ts"
import { createRipple } from "./ripple.ts"

const setup = async () => {
  const recording = recordingRoot()
  const { root, log } = recording
  const surface = offscreenSurface(root, { width: 64, height: 36, format: "bgra8unorm" })
  const before = log.alive({ uniforms: false })
  const ripple = createRipple(root, surface, defaults)
  await ripple.initAsync()
  const loop = frames.create(root, ripple.frame)
  return { ...recording, surface, before, ripple, loop }
}

/** Events between the last two submits, i.e. one frame's passes. */
const lastFrame = (events: ReadonlyArray<string>) => {
  const end = events.lastIndexOf("submit")
  const start = events.lastIndexOf("submit", end - 1)
  return events.slice(start + 1, end + 1)
}

describe("createRipple", () => {
  it("records advance, rings, bloom and finish passes in one frame, with one submit", async () => {
    const { log, loop } = await setup()
    loop.run(0)
    loop.run(1 / 60)

    const frame = lastFrame(log.events)
    expect(frame.slice(0, 6)).toEqual([
      "begin-compute",
      "dispatch",
      "end-compute",
      "begin-render",
      "draw",
      "end-render"
    ])
    expect(frame.filter((event) => event === "submit")).toHaveLength(1)
    // bloom: several render passes; finish: one more.
    expect(frame.filter((event) => event === "begin-render").length).toBeGreaterThan(3)
    expect(log.submissions).toBe(2)
  })

  it("steady frames create no GPU objects", async () => {
    const { log, loop } = await setup()
    loop.run(0)
    loop.run(1 / 60)
    const before = log.counts()

    loop.run(2 / 60)
    loop.run(3 / 60)
    expect(log.counts()).toEqual(before)
  })

  it("apply({ glow: false }) skips the bloom passes and writes glowIntensity 0", async () => {
    const { log, loop, ripple, bytes } = await setup()
    loop.run(0)
    loop.run(1 / 60)
    const withGlow = lastFrame(log.events).filter((event) => event === "begin-render").length

    const writesBefore = log.writes.length
    ripple.apply({ ...defaults, glow: false, intensity: 0.5 })
    loop.run(2 / 60)
    const withoutGlow = lastFrame(log.events).filter((event) => event === "begin-render").length

    expect(withoutGlow).toBe(2) // rings + finish only
    expect(withGlow).toBeGreaterThan(withoutGlow)

    // finish.Settings is { exposure, vignette, dither, glowIntensity }, four f32s.
    const written = new Set(log.writes.slice(writesBefore).map((write) => write.buffer))
    const finishSettings = [...written].filter((buffer) => buffer.size === 16).map((buffer) =>
      Array.from(new Float32Array(bytes(buffer).slice().buffer))
    )
    expect(finishSettings).toContainEqual([1, expect.closeTo(0.35, 5), 1, 0])
  })

  it("apply only writes uniforms (no pipeline or GPU object created after init)", async () => {
    const { log, loop, ripple } = await setup()
    loop.run(0)
    loop.run(1 / 60)
    const before = log.counts()

    ripple.apply({ ...defaults, hue: 0.1, rings: 20, threshold: 0.5, glow: false })
    ripple.apply({ ...defaults, glow: true, exposure: 2 })
    loop.run(2 / 60)
    expect(log.counts()).toEqual(before)
    expect(log.blocking).toBe(0)
  })

  it("destroy() frees what it made", async () => {
    const { log, loop, ripple, before } = await setup()
    for (let i = 0; i < 4; i++) loop.run(i / 60)

    ripple.destroy()
    expect(log.alive({ uniforms: false })).toEqual(before)
  })
})
