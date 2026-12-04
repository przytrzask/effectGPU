import type { Schedule } from "@typegpu/kit/frames"
import type { HtmlSubscription } from "@effect/ui/html"

// Runs the kit's frame loop on Effect UI's AnimationFrames clock (design Q8).
// `animate` requests one frame at a time; each request listens once and stops.

export const scheduleFrom = (clock: HtmlSubscription.AnimationFrames): Schedule => {
  let next = 1
  const live = new Map<number, () => void>()
  return {
    request: (callback) => {
      const id = next++
      const stop = clock.listen((time) => {
        live.get(id)?.()
        live.delete(id)
        callback(time)
      })
      live.set(id, stop)
      return id
    },
    cancel: (id) => {
      live.get(id)?.()
      live.delete(id)
    }
  }
}
