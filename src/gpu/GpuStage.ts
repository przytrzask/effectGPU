import { Mount } from "@effect/ui"
import { HtmlSubscription } from "@effect/ui/html"
import { frames } from "@typegpu/kit"
import type { Surface } from "@typegpu/kit/targets"
import * as web from "@typegpu/kit/web"
import { Clock, Data, Effect, Queue, Schema, Stream } from "effect"
import { Settings } from "../settings.ts"
import { Gpu } from "./Gpu.ts"
import { createRipple } from "./ripple.ts"
import { scheduleFrom } from "./schedule.ts"

// The boundary between Effect UI and the kit (design Q1, Q2, Q6, Q8).
// Effect owns the lifetimes; the frame recorder stays plain and synchronous.

export interface Stats {
  readonly fps: number
  readonly ms: number
  readonly width: number
  readonly height: number
  readonly pixelRatio: number
}

export type StageEvent = Data.TaggedEnum<{
  Started: { readonly backend: string }
  Stats: Stats
  Lost: { readonly message: string; readonly at: number } // at: Clock time in ms
}>
export const StageEvent = Data.taggedEnum<StageEvent>()

export const StageArgs = Schema.Struct({ settings: Settings, paused: Schema.Boolean })
export type StageArgs = typeof StageArgs.Type

/** A surface the stage can pause: `web.surface` on the page, `offscreenSurface` in tests. */
export type StageSurface = Surface & { readonly paused: boolean; pause(): void; resume(): void }

/** A kit handle as a scoped resource: made now, destroyed when the Scope closes. */
const acquire = <A extends { destroy(): void }>(make: () => A) =>
  Effect.acquireRelease(Effect.sync(make), (made) => Effect.sync(() => made.destroy()))

/** How often the stage reports stats: a few times a second, never per frame. */
export const STATS_EVERY = "250 millis"

const messageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error))

/**
 * Runs the ripple on `surface` until the stream's Scope closes. Releases in reverse:
 * animate → frames → ripple. The surface and the root are borrowed.
 */
export const stageOn = (
  surface: StageSurface,
  initial: StageArgs,
  changes: Stream.Stream<StageArgs>
): Stream.Stream<StageEvent, never, Gpu> =>
  Stream.callback<StageEvent, never, Gpu>((queue) =>
    Effect.gen(function*() {
      const root = yield* Gpu
      const time = yield* Clock.Clock
      // Reports the first loss only: the App rebuilds the root on it (design Q3).
      let lost = false
      const reportLost = (message: string) => {
        if (lost) return
        lost = true
        Queue.offerUnsafe(queue, StageEvent.Lost({ message, at: time.currentTimeMillisUnsafe() }))
      }
      // Every reason counts, 'destroyed' included (unlike the kit's `watch`). When our own
      // Scope closes, this fiber is interrupted before the Layer destroys the root.
      yield* Effect.promise(() => root.device.lost).pipe(
        Effect.flatMap((info) => Effect.sync(() => reportLost(`${info.reason}: ${info.message}`))),
        Effect.forkScoped
      )
      const ripple = yield* acquire(() => createRipple(root, surface, initial.settings))
      yield* Effect.promise(() => ripple.initAsync())
      let drawn = 0 // frames recorded since the last Stats
      const loop = yield* acquire(() =>
        frames.create(root, (frame) => {
          drawn++
          ripple.frame(frame)
        })
      )
      const clock = yield* HtmlSubscription.AnimationFrames
      yield* acquire(() =>
        frames.animate(loop, {
          surface,
          schedule: scheduleFrom(clock),
          onError: (error) => reportLost(messageOf(error))
        })
      )
      yield* Stream.runForEach(changes, ({ settings, paused }) =>
        Effect.sync(() => {
          ripple.apply(settings)
          if (paused) surface.pause()
          else surface.resume()
        })).pipe(Effect.forkScoped)
      yield* Effect.gen(function*() {
        let since = yield* Clock.currentTimeMillis
        drawn = 0
        while (true) {
          yield* Effect.sleep(STATS_EVERY)
          const now = yield* Clock.currentTimeMillis
          const elapsed = now - since
          const count = drawn
          since = now
          drawn = 0
          if (surface.paused || elapsed <= 0) continue // the reading holds while paused
          Queue.offerUnsafe(
            queue,
            StageEvent.Stats({
              fps: (count * 1000) / elapsed,
              ms: count > 0 ? elapsed / count : 0,
              width: surface.width,
              height: surface.height,
              pixelRatio: surface.pixelRatio
            })
          )
        }
      }).pipe(Effect.forkScoped)
      Queue.offerUnsafe(queue, StageEvent.Started({ backend: "webgpu" }))
    })
  )

export const GpuStage = Mount.makeStream(
  "GpuStage",
  { args: { settings: Settings, paused: Schema.Boolean } },
  (canvas: HTMLCanvasElement, initial, changes) =>
    Stream.unwrap(Effect.gen(function*() {
      const root = yield* Gpu
      const surface = yield* acquire(() => web.surface(root, canvas))
      return stageOn(surface, initial, changes)
    }))
)
