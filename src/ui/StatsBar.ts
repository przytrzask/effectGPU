import { Button } from "@effect/ui-kit"
import type { Html } from "@effect/ui/html"
import { Option } from "effect"
import type { Stats } from "../gpu/GpuStage.ts"

// The stats footer: a 4 Hz summary from the stage, never per-frame data.

export interface StatsBarState {
  readonly status: string
  readonly stats: Option.Option<Stats>
  readonly paused: boolean
}

const BUTTON_CLASS =
  "rounded-md border border-border-strong bg-background px-3 py-1 font-sans text-[13px] font-medium text-foreground hover:border-foreground hover:bg-muted"

const readings = (stats: Stats): ReadonlyArray<string> => [
  `${Math.round(stats.fps)} fps`,
  `${stats.ms.toFixed(1)} ms`,
  `${stats.width}×${stats.height} @${Number(stats.pixelRatio.toFixed(2))}x`
]

export const StatsBar = <Msg>(h: Html.H<Msg>, state: StatsBarState, onPause: Msg) =>
  h.footer.class(
    "col-span-full flex items-center gap-4 border-t border-border px-4 py-2 font-mono text-xs text-muted-foreground"
  ).children(
    h.span.class(state.status === "running" ? "text-positive" : "").children(
      state.status === "running" ? "● WebGPU" : `● WebGPU ${state.status}`
    ),
    ...Option.match(state.stats, {
      onNone: () => [],
      onSome: (stats) => readings(stats).map((text) => h.span.children(text))
    }),
    h.span.class("flex-1"),
    Button(h, { onPress: onPause }).class(BUTTON_CLASS).children(state.paused ? "Resume" : "Pause")
  )
