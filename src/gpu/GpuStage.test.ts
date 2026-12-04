import { HtmlSubscription } from "@effect/ui/html"
import { TestAnimationFrames } from "@effect/ui/html/testing"
import { assert, describe, it } from "@effect/vitest"
import { offscreenSurface, recordingRoot } from "@typegpu/kit/testing"
import { Effect, Queue, Stream } from "effect"
import { TestClock } from "effect/testing"
import { vi } from "vitest"
import { defaults } from "../settings.ts"
import { Gpu } from "./Gpu.ts"
import { type StageArgs, type StageEvent, stageOn } from "./GpuStage.ts"

// Records the order in which the stage's resources are released.
const released: string[] = []

vi.mock("./ripple.ts", async (importOriginal) => {
  const original = await importOriginal<typeof import("./ripple.ts")>()
  return {
    ...original,
    createRipple: (...args: Parameters<typeof original.createRipple>) => {
      const ripple = original.createRipple(...args)
      return {
        ...ripple,
        destroy: () => {
          released.push("ripple")
          ripple.destroy()
        }
      }
    }
  }
})

const initial: StageArgs = { settings: defaults, paused: false }

/**
 * A recording root whose `device.lost` the test resolves. The recording device's own
 * `lost` never resolves, so `stageOn` reads this wrapper's instead.
 */
const losableRoot = () => {
  const recording = recordingRoot()
  let lose: (info: GPUDeviceLostInfo) => void = () => {}
  const lost = new Promise<GPUDeviceLostInfo>((resolve) => (lose = resolve))
  const device = new Proxy(recording.root.device, {
    get: (target, key) => (key === "lost" ? lost : Reflect.get(target, key))
  })
  const root = new Proxy(recording.root, {
    get: (target, key) => {
      if (key === "device") return device
      const value = Reflect.get(target, key)
      return typeof value === "function" ? value.bind(target) : value
    }
  })
  return { ...recording, root, lose }
}

/** Runs `stageOn` on a recording root and a fake clock, in the test's Scope. */
const stage = Effect.gen(function*() {
  const recording = losableRoot()
  const { root, log } = recording
  const surface = offscreenSurface(root, { width: 64, height: 36, format: "bgra8unorm" })
  const baseline = log.alive({ uniforms: false })
  const fake = TestAnimationFrames.make()
  // Logs when the loop stops listening to the clock outside a frame, i.e. animate.destroy().
  let firing = false
  const clock: HtmlSubscription.AnimationFrames = {
    now: fake.now,
    listen: (listener) => {
      const stop = fake.listen(listener)
      return () => {
        if (!firing) released.push("animate")
        stop()
      }
    }
  }
  const fire = (delta = 16) => {
    firing = true
    try {
      fake.fire(delta)
    } finally {
      firing = false
    }
  }

  const changes = yield* Queue.unbounded<StageArgs>()
  yield* Queue.offer(changes, initial) // `changes` starts with the current args
  const events = yield* Queue.unbounded<StageEvent>()

  yield* stageOn(surface, initial, Stream.fromQueue(changes)).pipe(
    Stream.runForEach((event) => Queue.offer(events, event)),
    Effect.provideService(Gpu, root),
    Effect.provideService(HtmlSubscription.AnimationFrames, clock),
    Effect.forkScoped
  )
  const first = yield* Queue.take(events)
  return { ...recording, surface, baseline, fire, changes, events, first }
})

/** Lets forked fibers (the `changes` reader) run. */
const settle = Effect.gen(function*() {
  for (let i = 0; i < 10; i++) yield* Effect.yieldNow
})

describe("stageOn", () => {
  it.effect("emits Started, and each frame records one submit", () =>
    Effect.gen(function*() {
      const { first, log, fire } = yield* stage
      assert.strictEqual(first._tag, "Started")
      assert.strictEqual(log.submissions, 0)

      fire()
      fire()
      fire()
      assert.strictEqual(log.submissions, 3)
    }).pipe(Effect.scoped))

  it.effect("a value on changes reaches ripple.apply (the bloom threshold uniform changes)", () =>
    Effect.gen(function*() {
      const { log, fire, changes, bytes } = yield* stage
      fire()
      yield* settle
      const writes = log.writes.length

      yield* Queue.offer(changes, { settings: { ...defaults, threshold: 0.25 }, paused: false })
      yield* settle

      // bloom.Settings is { threshold, knee, spread }: three f32s.
      const written = log.writes.slice(writes).map((write) =>
        Array.from(new Float32Array(bytes(write.buffer).slice().buffer)).slice(0, 3)
      )
      assert.deepInclude(written, [0.25, 0.5, 1])
    }).pipe(Effect.scoped))

  it.effect("paused: true stops submits until resumed", () =>
    Effect.gen(function*() {
      const { log, fire, changes } = yield* stage
      fire()
      assert.strictEqual(log.submissions, 1)

      yield* Queue.offer(changes, { settings: defaults, paused: true })
      yield* settle
      fire()
      fire()
      assert.strictEqual(log.submissions, 1)

      yield* Queue.offer(changes, { settings: defaults, paused: false })
      yield* settle
      fire()
      assert.strictEqual(log.submissions, 2)
    }).pipe(Effect.scoped))

  it.effect("emits Stats every 250 ms from the frames drawn, and holds them while paused", () =>
    Effect.gen(function*() {
      const { fire, events, changes } = yield* stage
      for (let i = 0; i < 15; i++) fire()
      yield* TestClock.adjust("250 millis")

      const stats = yield* Queue.take(events)
      assert.deepStrictEqual(stats, {
        _tag: "Stats",
        fps: 60,
        ms: 250 / 15,
        width: 64,
        height: 36,
        pixelRatio: 1
      })

      yield* Queue.offer(changes, { settings: defaults, paused: true })
      yield* settle
      yield* TestClock.adjust("1 second")
      assert.strictEqual(yield* Queue.size(events), 0)
    }).pipe(Effect.scoped))

  it.effect("resolving the device's lost promise emits Lost", () =>
    Effect.gen(function*() {
      const { lose, events } = yield* stage
      lose({ reason: "unknown", message: "GPU process crashed" } as GPUDeviceLostInfo)
      const event = yield* Queue.take(events)
      assert.deepStrictEqual(event, { _tag: "Lost", message: "unknown: GPU process crashed", at: 0 })
    }).pipe(Effect.scoped))

  it.effect("closing the Scope stops the loop, then destroys the ripple; nothing it made stays alive", () =>
    Effect.gen(function*() {
      const { log, fire, baseline } = yield* Effect.scoped(Effect.gen(function*() {
        const running = yield* stage
        running.fire()
        released.length = 0
        return running
      }))

      assert.deepStrictEqual(released, ["animate", "ripple"])
      assert.deepStrictEqual(log.alive({ uniforms: false }), baseline)
      const submissions = log.submissions
      fire()
      assert.strictEqual(log.submissions, submissions)
    }))
})
