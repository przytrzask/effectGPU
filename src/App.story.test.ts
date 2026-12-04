import { Story } from "@effect/ui/testing"
import { assert, describe, it } from "@effect/vitest"
import { Cause, Effect, Option } from "effect"
import { AsyncResult } from "effect/reactivity"
import { App, AppMessage } from "./App.ts"
import { GpuUnavailable } from "./gpu/Gpu.ts"
import { defaults } from "./settings.ts"

describe("App", () => {
  it.effect("starts with the default settings, waiting for the stage", () =>
    Effect.gen(function*() {
      const story = yield* Story.make(App, {})
      assert.deepStrictEqual(story.model.settings, defaults)
      assert.strictEqual(story.model.status, "starting")
      assert.isTrue(Option.isNone(story.model.backend))
    }))

  it.effect("StartedStage records the backend and marks the stage running", () =>
    Effect.gen(function*() {
      const story = yield* Story.make(App, {})
      story.send(AppMessage.StartedStage({ backend: "webgpu" }))
      assert.deepStrictEqual(story.model.backend, Option.some("webgpu"))
      assert.strictEqual(story.model.status, "running")
    }))

  it.effect("FailedGpu marks WebGPU unavailable", () =>
    Effect.gen(function*() {
      const story = yield* Story.make(App, {})
      story.send(AppMessage.FailedGpu({ reason: "no adapter" }))
      assert.strictEqual(story.model.status, "unavailable")
    }))
})

describe("App settings and stats", () => {
  it.effect("ChangedSetting writes one setting and keeps the rest", () =>
    Effect.gen(function*() {
      const story = yield* Story.make(App, {})
      story.send(AppMessage.ChangedSetting({ key: "threshold", value: 0.8 }))
      assert.deepStrictEqual(story.model.settings, { ...defaults, threshold: 0.8 })
    }))

  it.effect("ToggledGlow and ClickedPause flip their fields", () =>
    Effect.gen(function*() {
      const story = yield* Story.make(App, {})
      story.send(AppMessage.ToggledGlow({ on: false }))
      assert.isFalse(story.model.settings.glow)
      story.send(AppMessage.ClickedPause())
      assert.isTrue(story.model.paused)
      story.send(AppMessage.ClickedPause())
      assert.isFalse(story.model.paused)
    }))

  it.effect("ReportedStats replaces model.stats", () =>
    Effect.gen(function*() {
      const story = yield* Story.make(App, {})
      const first = { fps: 30, ms: 33.3, width: 640, height: 480, pixelRatio: 1 }
      const second = { fps: 60, ms: 16.6, width: 1920, height: 1080, pixelRatio: 2 }
      story.send(AppMessage.ReportedStats(first)).send(AppMessage.ReportedStats(second))
      assert.deepStrictEqual(story.model.stats, Option.some(second))
    }))
})

describe("App GPU recovery", () => {
  const lostAt = (at: number) => AppMessage.LostDevice({ message: "unknown: device lost", at })
  const lost = lostAt(0)

  it.effect("rebuilds on the first 3 losses, then shows lost", () =>
    Effect.gen(function*() {
      const story = yield* Story.make(App, {})
      story.send(lost).send(lost).send(lost)
      assert.strictEqual(story.model.gpuEpoch, 3)
      assert.strictEqual(story.model.status, "recovering")

      story.send(lost)
      assert.strictEqual(story.model.gpuEpoch, 3)
      assert.strictEqual(story.model.status, "lost")
    }))

  it.effect("ClickedRetry bumps the epoch; StartedStage marks it running and keeps the settings", () =>
    Effect.gen(function*() {
      const story = yield* Story.make(App, {})
      story.send(AppMessage.ChangedSetting({ key: "hue", value: 0.1 }))
        .send(lost).send(lost).send(lost).send(lost)
        .send(AppMessage.ClickedRetry())
      assert.strictEqual(story.model.gpuEpoch, 4)
      assert.strictEqual(story.model.status, "recovering")

      story.send(AppMessage.StartedStage({ backend: "webgpu" }))
      assert.strictEqual(story.model.status, "running")
      assert.deepStrictEqual(story.model.settings, { ...defaults, hue: 0.1 })
    }))

  it.effect("ClickedRetry resets the count: the next 3 losses rebuild automatically again", () =>
    Effect.gen(function*() {
      const story = yield* Story.make(App, {})
      story.send(lost).send(lost).send(lost).send(lost).send(AppMessage.ClickedRetry())
      assert.deepStrictEqual(story.model.recentLosses, [])

      story.send(lostAt(1_000)).send(lostAt(1_000)).send(lostAt(1_000))
      assert.strictEqual(story.model.status, "recovering")
      assert.strictEqual(story.model.gpuEpoch, 7)

      story.send(lostAt(1_000))
      assert.strictEqual(story.model.status, "lost")
    }))

  it.effect("losses older than a minute stop counting, so occasional losses always recover", () =>
    Effect.gen(function*() {
      const story = yield* Story.make(App, {})
      story.send(lostAt(0)).send(lostAt(15_000)).send(lostAt(20_000))
      // 70 s: the loss at 0 has expired, so this is the 3rd recent loss, not the 4th
      story.send(lostAt(70_000))
      assert.strictEqual(story.model.status, "recovering")
      assert.deepStrictEqual(story.model.recentLosses, [15_000, 20_000, 70_000])

      // a 4th loss inside the window still stops the loop
      story.send(lostAt(72_000))
      assert.strictEqual(story.model.status, "lost")
    }))

  it.effect("a failed Gpu Layer marks WebGPU unavailable, through onFailure", () =>
    Effect.gen(function*() {
      const story = yield* Story.make(App, {})
      story.layerFailed(AsyncResult.failure(Cause.fail(new GpuUnavailable({ reason: "no adapter" }))))
      assert.strictEqual(story.model.status, "unavailable")
    }))
})
