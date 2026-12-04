import { TestAnimationFrames } from "@effect/ui/html/testing"
import { describe, expect, it } from "vitest"
import { scheduleFrom } from "./schedule.ts"

describe("scheduleFrom", () => {
  it("fires a request once, on the next frame, with the frame's time", () => {
    const clock = TestAnimationFrames.make()
    const schedule = scheduleFrom(clock)
    const times: number[] = []

    schedule.request((time) => times.push(time))
    clock.fire(16)
    clock.fire(16)
    expect(times).toEqual([16])
  })

  it("a request cancelled before the frame never runs", () => {
    const clock = TestAnimationFrames.make()
    const schedule = scheduleFrom(clock)
    let calls = 0

    const id = schedule.request(() => calls++)
    schedule.cancel(id)
    clock.fire(16)
    expect(calls).toBe(0)
  })

  it("gives each request its own id", () => {
    const schedule = scheduleFrom(TestAnimationFrames.make())
    const ids = [schedule.request(() => {}), schedule.request(() => {}), schedule.request(() => {})]
    expect(new Set(ids).size).toBe(3)
  })

  it("a request made inside a frame waits for the next one, as requestAnimationFrame does", () => {
    const clock = TestAnimationFrames.make()
    const schedule = scheduleFrom(clock)
    const times: number[] = []
    const tick = (time: number) => {
      times.push(time)
      schedule.request(tick)
    }

    schedule.request(tick)
    clock.fire(16)
    clock.fire(16)
    expect(times).toEqual([16, 32])
  })
})
