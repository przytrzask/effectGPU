import { Component, Mount, UiSchema } from "@effect/ui"
import { Button } from "@effect/ui-kit"
import { Html } from "@effect/ui/html"
import { Cause, Option, Schema } from "effect"
import type { AsyncResult } from "effect/reactivity"
import { GpuLive, GpuUnavailable } from "./gpu/Gpu.ts"
import { GpuStage, StageEvent } from "./gpu/GpuStage.ts"
import { defaults, Settings } from "./settings.ts"
import { SettingKey, SettingsPanel } from "./ui/SettingsPanel.ts"
import { StatsBar } from "./ui/StatsBar.ts"

export const Status = Schema.Literals(["starting", "running", "recovering", "lost", "unavailable"])

/** Automatic rebuilds within LOSS_WINDOW_MS before the Retry button shows (design Q3). */
export const MAX_REBUILDS = 3
/** Only losses this recent count towards MAX_REBUILDS, so an occasional loss always recovers. */
export const LOSS_WINDOW_MS = 60_000

export const Stats = Schema.Struct({
  fps: Schema.Number,
  ms: Schema.Number,
  width: Schema.Number,
  height: Schema.Number,
  pixelRatio: Schema.Number
})

export const AppModel = Schema.Struct({
  settings: Settings,
  paused: Schema.Boolean,
  stats: Schema.Option(Stats),
  backend: Schema.Option(Schema.String),
  status: Status,
  gpuEpoch: Schema.Number, // the keyed provide builds a new Gpu Layer when this changes
  recentLosses: Schema.Array(Schema.Number) // loss times (ms) within LOSS_WINDOW_MS
})
export type AppModel = typeof AppModel.Type

export const AppMessage = UiSchema.TaggedEnum({
  StartedStage: { backend: Schema.String },
  ReportedStats: Stats.fields,
  LostDevice: { message: Schema.String, at: Schema.Number },
  FailedGpu: { reason: Schema.String },
  ChangedSetting: { key: SettingKey, value: Schema.Number },
  ToggledGlow: { on: Schema.Boolean },
  ClickedPause: {},
  ClickedRetry: {}
})
type AppMessage = typeof AppMessage.Type
type H = Html.H<AppMessage>

const toMessage = StageEvent.$match({
  Started: ({ backend }) => AppMessage.StartedStage({ backend }),
  Stats: ({ _tag, ...stats }) => AppMessage.ReportedStats(stats),
  Lost: ({ message, at }) => AppMessage.LostDevice({ message, at })
})

const reasonOf = (failure: AsyncResult.Failure<never, GpuUnavailable>): string =>
  Option.match(Cause.findErrorOption(failure.cause), {
    onNone: () => Cause.pretty(failure.cause),
    onSome: (error) => error.reason
  })

const NOTICE_CLASS =
  "absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center text-sm text-muted-foreground"
const BUTTON_CLASS =
  "rounded-md border border-border-strong bg-background px-3 py-1 text-[13px] font-medium text-foreground hover:border-foreground hover:bg-muted"

const canvasArea = (h: H, model: AppModel) => {
  switch (model.status) {
    case "unavailable":
      return h.div.class(NOTICE_CLASS).children(
        h.p.children("WebGPU is not available in this browser."),
        h.p.class("text-xs text-subtle-foreground").children("The settings still work; try Chrome or Edge.")
      )
    case "lost":
      return h.div.class(NOTICE_CLASS).children(
        h.p.children("The GPU device was lost."),
        Button(h, { onPress: AppMessage.ClickedRetry() }).class(BUTTON_CLASS).children("Retry")
      )
    default:
      // Keyed by epoch: each rebuilt root gets a fresh canvas and mount.
      return h.canvas.key(`gpu-${model.gpuEpoch}`).class("block h-full w-full").onMount(
        GpuStage({ settings: model.settings, paused: model.paused }).pipe(Mount.map(toMessage))
      )
  }
}

const stage = (h: H, model: AppModel) =>
  h.section.class("relative min-h-0 overflow-hidden bg-canvas").children(
    canvasArea(h, model),
    h.span.class(
      "absolute right-3 top-3 rounded-sm bg-background/70 px-1.5 py-0.5 font-mono text-xs text-muted-foreground"
    ).children("ripple · bloom · finish")
  )

// The component without its GPU Layer, for tests that provide their own (or none).
export const AppNoDeps = Html.component({
  name: "App",
  model: AppModel,
  message: AppMessage
}).make({
  init: () => ({
    settings: defaults,
    paused: false,
    stats: Option.none(),
    backend: Option.none(),
    status: "starting" as const,
    gpuEpoch: 0,
    recentLosses: []
  }),
  update: {
    StartedStage: ($, { backend }) => $.evolve({ backend: Option.some(backend), status: "running" }),
    ReportedStats: ($, { _tag, ...stats }) => $.evolve({ stats: Option.some(stats) }),
    LostDevice: ($, { at }) => {
      const recentLosses = [...$.model.recentLosses.filter((t) => at - t < LOSS_WINDOW_MS), at]
      return recentLosses.length <= MAX_REBUILDS
        ? $.evolve({ gpuEpoch: (epoch) => epoch + 1, status: "recovering", recentLosses })
        : $.evolve({ status: "lost", recentLosses })
    },
    // A manual Retry starts over: the next losses get their automatic rebuilds again.
    ClickedRetry: ($) => $.evolve({ gpuEpoch: (epoch) => epoch + 1, status: "recovering", recentLosses: [] }),
    FailedGpu: ($) => $.evolve({ status: "unavailable" }),
    ChangedSetting: ($, { key, value }) => $.evolve({ settings: (settings) => ({ ...settings, [key]: value }) }),
    ToggledGlow: ($, { on }) => $.evolve({ settings: (settings) => ({ ...settings, glow: on }) }),
    ClickedPause: ($) => $.evolve({ paused: (paused) => !paused })
  },
  view: (h, model) =>
    h.main.class(
      "grid min-h-screen grid-cols-1 grid-rows-[50vh_auto_auto] bg-background font-sans text-sm text-foreground min-[720px]:h-screen min-[720px]:grid-cols-[1fr_280px] min-[720px]:grid-rows-[1fr_auto]"
    ).children(
      stage(h, model),
      SettingsPanel(h, model.settings, {
        onChange: (key, value) => AppMessage.ChangedSetting({ key, value }),
        onToggleGlow: (on) => AppMessage.ToggledGlow({ on })
      }),
      StatsBar(h, { status: model.status, stats: model.stats, paused: model.paused }, AppMessage.ClickedPause())
    )
})

// A new epoch builds a new root; the old one is released once the new one is ready (design Q3).
export const App = Component.provide(
  AppNoDeps,
  { key: (_props, model) => model.gpuEpoch, layer: () => GpuLive },
  { onFailure: (failure) => AppMessage.FailedGpu({ reason: reasonOf(failure) }) }
)
