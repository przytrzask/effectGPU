import { Context, Data, Effect, Layer } from "effect"
import { tgpu, type TgpuRoot } from "typegpu"

// The app owns the GPU root; the canvas mount borrows it (design Q1).

export class GpuUnavailable extends Data.TaggedError("GpuUnavailable")<{ readonly reason: string }> {}

export class Gpu extends Context.Service<Gpu, TgpuRoot>()("app/Gpu") {}

const reasonOf = (error: unknown): string => (error instanceof Error ? error.message : String(error))

export const GpuLive: Layer.Layer<Gpu, GpuUnavailable> = Layer.effect(
  Gpu,
  Effect.acquireRelease(
    Effect.tryPromise({
      try: () => tgpu.init(),
      catch: (error) => new GpuUnavailable({ reason: reasonOf(error) })
    }),
    (root) => Effect.sync(() => root.destroy())
  )
)
