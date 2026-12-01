import { d, std, tgpu } from "typegpu"

// Phase 1 toolchain probe: a 'use gpu' function that only resolves to WGSL
// when unplugin-typegpu has transformed it. No device is needed.

export const ringWave = tgpu.fn([d.vec2f, d.f32], d.f32)((uv, phase) => {
  "use gpu"
  const offset = std.sub(uv, d.vec2f(0.5))
  return std.sin(std.length(offset) * 40 - phase) * 0.5 + 0.5
})

export const probeWgsl = (): string => tgpu.resolve([ringWave])
