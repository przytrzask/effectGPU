import { HtmlLocator, HtmlScene } from "@effect/ui/html/testing"
import { Locator } from "@effect/ui/testing"
import { describe, it } from "@effect/vitest"
import { Cause, Effect } from "effect"
import { AsyncResult } from "effect/reactivity"
import { App } from "./App.ts"
import { GpuUnavailable } from "./gpu/Gpu.ts"
import { GpuStage, StageEvent } from "./gpu/GpuStage.ts"
import { defaults } from "./settings.ts"

const stats = { fps: 60, ms: 16.6, width: 1920, height: 1080, pixelRatio: 2 }

describe("App scene", () => {
  it.effect("renders the canvas with the GpuStage mount at the default settings", () =>
    Effect.gen(function*() {
      const scene = yield* HtmlScene.make(App, {})
      scene.expectMount(GpuStage({ settings: defaults, paused: false }))
        .expect(Locator.tag("canvas")).toExist()
        .expect(HtmlLocator.role("slider", { name: "threshold" })).toExist()
    }))

  it.effect("a Started result from the mount marks WebGPU running", () =>
    Effect.gen(function*() {
      const scene = yield* HtmlScene.make(App, {})
      scene.expectMount(GpuStage({ settings: defaults, paused: false }))
        .expect(Locator.text("● WebGPU starting")).toExist()
        .mounted(GpuStage, StageEvent.Started({ backend: "webgpu" }))
        .expect(Locator.text("● WebGPU")).toExist()
    }))

  it.effect("toggling the Glow switch passes glow: false to the stage", () =>
    Effect.gen(function*() {
      const scene = yield* HtmlScene.make(App, {})
      scene.expectMount(GpuStage({ settings: defaults, paused: false }))
        .click(HtmlLocator.role("switch", { name: "Glow" }))
        .expectMount(GpuStage({ settings: { ...defaults, glow: false }, paused: false }))
        .click(HtmlLocator.role("switch", { name: "Glow" }))
        .expectMount(GpuStage({ settings: defaults, paused: false }))
    }))

  it.effect("clicking Pause pauses the stage, and the button reads Resume", () =>
    Effect.gen(function*() {
      const scene = yield* HtmlScene.make(App, {})
      scene.expectMount(GpuStage({ settings: defaults, paused: false }))
        .click(HtmlLocator.role("button", { name: "Pause" }))
        .expectMount(GpuStage({ settings: defaults, paused: true }))
        .expect(HtmlLocator.role("button", { name: "Resume" })).toExist()
        .click(HtmlLocator.role("button", { name: "Resume" }))
        .expectMount(GpuStage({ settings: defaults, paused: false }))
    }))

  it.effect("Stats from the mount show in the footer", () =>
    Effect.gen(function*() {
      const scene = yield* HtmlScene.make(App, {})
      scene.expectMount(GpuStage({ settings: defaults, paused: false }))
        .mounted(GpuStage, StageEvent.Stats(stats))
        .expect(Locator.text("60 fps")).toExist()
        .expect(Locator.text("16.6 ms")).toExist()
        .expect(Locator.text("1920×1080 @2x")).toExist()
    }))

  it.effect("without WebGPU the fallback replaces the canvas and the panel still works", () =>
    Effect.gen(function*() {
      const scene = yield* HtmlScene.make(App, {})
      scene.expectMount(GpuStage({ settings: defaults, paused: false }))
        .layerFailed(AsyncResult.failure(Cause.fail(new GpuUnavailable({ reason: "no adapter" }))))
        .expect(Locator.text("WebGPU is not available in this browser.")).toExist()
        .expect(Locator.tag("canvas")).toBeAbsent()
        .expect(HtmlLocator.role("slider", { name: "threshold" })).toExist()
        .click(HtmlLocator.role("switch", { name: "Glow" }))
        .expect(HtmlLocator.role("switch", { name: "Glow" })).toHaveAttribute("aria-checked", "false")
    }))

  it.effect("a device loss remounts the stage on a fresh canvas; after 3, Retry brings it back", () =>
    Effect.gen(function*() {
      const lost = StageEvent.Lost({ message: "unknown: device lost", at: 0 })
      const args = GpuStage({ settings: defaults, paused: false })
      const scene = yield* HtmlScene.make(App, {})
      scene.expectMount(args)
        .mounted(GpuStage, lost).expectMount(args)
        .mounted(GpuStage, lost).expectMount(args)
        .mounted(GpuStage, lost).expectMount(args)
        .expect(Locator.text("● WebGPU recovering")).toExist()
        .mounted(GpuStage, lost)
        .expect(Locator.text("The GPU device was lost.")).toExist()
        .expect(Locator.tag("canvas")).toBeAbsent()
        .click(HtmlLocator.role("button", { name: "Retry" }))
        .expectMount(args)
        .expect(Locator.tag("canvas")).toExist()
    }))
})
