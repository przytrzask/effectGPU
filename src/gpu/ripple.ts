import { bloom, finish, targets, type Frame } from "@typegpu/kit"
import type { Surface } from "@typegpu/kit/targets"
import { common, d, std, tgpu, type TgpuRoot } from "typegpu"
import type { Settings } from "../settings.ts"

// The ripple + bloom scene from the kit's "How the kit works", as a plain kit module
// (kit/docs/concepts/modules.md). No Effect here: the frame recorder stays synchronous.

export interface Ripple {
  /** Records advance → rings → [bloom] → finish into the frame's encoder. */
  frame(frame: Frame): void
  /** Patches uniforms only; never rebuilds a pipeline. */
  apply(settings: Settings): void
  /** Compiles every pipeline ahead of the first frame. */
  initAsync(): Promise<void>
  /** Frees the HDR target, the bloom chain and the phase buffer. The root and surface are borrowed. */
  destroy(): void
}

const Params = d.struct({
  tint: d.vec4f,
  rings: d.f32,
  speed: d.f32
})

const TAU = Math.PI * 2
// Rings are drawn brighter than 1 so the bloom threshold (default 1) has something to catch.
const PEAK = 1.6

/** Tint for a hue in 0..1, at fixed saturation and value (HSV → RGB on the CPU). */
export const tintOf = (hue: number): d.v4f => {
  const s = 0.8
  const h = (((hue % 1) + 1) % 1) * 6
  const f = h - Math.floor(h)
  const p = 1 - s
  const q = 1 - s * f
  const t = 1 - s * (1 - f)
  const [r, g, b] = [
    [1, t, p],
    [q, 1, p],
    [p, 1, t],
    [p, q, 1],
    [t, p, 1],
    [1, p, q]
  ][Math.floor(h) % 6]!
  return d.vec4f(r!, g!, b!, 1)
}

const paramsOf = (settings: Settings) => ({
  tint: tintOf(settings.hue),
  rings: settings.rings,
  speed: settings.speed
})

export const createRipple = (root: TgpuRoot, surface: Surface, initial: Settings): Ripple => {
  const params = root.createUniform(Params, paramsOf(initial))
  const dt = root.createUniform(d.f32) // written once per frame
  const phaseBuffer = root.createBuffer(d.f32).$usage("storage") // written by the kernel
  const phase = phaseBuffer.as("mutable")
  const phaseNow = phaseBuffer.as("readonly") // the fragment stage only reads it

  const advance = tgpu.computeFn({ workgroupSize: [1] })(() => {
    "use gpu"
    phase.$ = (phase.$ + params.$.speed * dt.$) % TAU
  })

  const rings = tgpu.fragmentFn({ in: { uv: d.vec2f }, out: d.vec4f })(({ uv }) => {
    "use gpu"
    const distance = std.length(std.sub(uv, d.vec2f(0.5)))
    const wave = std.sin(distance * params.$.rings - phaseNow.$) * 0.5 + 0.5
    return std.mul(params.$.tint, wave * PEAK)
  })

  const advancing = root.createComputePipeline({ compute: advance })
  const drawing = root.createRenderPipeline({
    vertex: common.fullScreenTriangle,
    fragment: rings,
    targets: { format: "rgba16float" }
  })

  const screen = targets.create(root, surface, { hdr: { format: "rgba16float", sampled: true } })
  const hdr = () => screen.textures.hdr
  const glow = bloom.create(root, { source: hdr, settings: { threshold: initial.threshold } })
  const final = finish.create(root, {
    format: surface.format,
    source: hdr,
    glow,
    settings: {
      exposure: initial.exposure,
      vignette: initial.vignette,
      glowIntensity: initial.glow ? initial.intensity : 0
    }
  })

  let glowOn = initial.glow

  return {
    frame(frame) {
      dt.write(frame.dt)
      screen.fit()

      const compute = frame.encoder.beginComputePass()
      compute.setPipeline(advancing)
      compute.dispatchWorkgroups(1)
      compute.end()

      const pass = frame.encoder.beginRenderPass({ colorAttachments: { view: screen.views.hdr } })
      pass.setPipeline(drawing)
      pass.draw(3)
      pass.end()

      if (glowOn) glow.record(frame)
      final.record(frame, surface.view(frame))
    },

    apply(settings) {
      glowOn = settings.glow
      params.write(paramsOf(settings))
      glow.settings.patch({ threshold: settings.threshold })
      final.settings.patch({
        exposure: settings.exposure,
        vignette: settings.vignette,
        glowIntensity: settings.glow ? settings.intensity : 0
      })
    },

    initAsync: async () => {
      await Promise.all([advancing.initAsync(), drawing.initAsync(), glow.initAsync(), final.initAsync()])
    },

    destroy() {
      glow.destroy()
      screen.destroy()
      phaseBuffer.destroy()
    }
  }
}
