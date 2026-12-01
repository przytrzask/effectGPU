import { Schema } from "effect"

// The shared data shape: the Model holds it, the GPU module applies it (outline Phase 2).

export const Settings = Schema.Struct({
  hue: Schema.Number, // tint, 0..1
  speed: Schema.Number, // phase per second
  rings: Schema.Number, // ring frequency
  glow: Schema.Boolean,
  threshold: Schema.Number, // bloom.settings
  intensity: Schema.Number, // finish.settings.glowIntensity
  exposure: Schema.Number, // finish.settings
  vignette: Schema.Number // finish.settings
})
export type Settings = typeof Settings.Type

export const defaults: Settings = {
  hue: 0.62,
  speed: 3,
  rings: 40,
  glow: true,
  threshold: 1,
  intensity: 0.12,
  exposure: 1,
  vignette: 0.35
}
