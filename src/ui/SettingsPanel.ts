import { Slider, Switch } from "@effect/ui-kit"
import type { View } from "@effect/ui"
import type { Html } from "@effect/ui/html"
import { Schema } from "effect"
import type { Settings } from "../settings.ts"

// The settings panel (design Q5 mockup): ui-kit Sliders and a Switch,
// styled through their CSS variables and data attributes in styles.css.

export const SettingKey = Schema.Literals(["hue", "speed", "rings", "threshold", "intensity", "exposure", "vignette"])
export type SettingKey = typeof SettingKey.Type

interface Row {
  readonly key: SettingKey
  readonly label: string
  readonly min: number
  readonly max: number
  readonly step: number
  readonly digits: number
}

const row = (key: SettingKey, label: string, min: number, max: number, step: number, digits = 2): Row => ({
  key,
  label,
  min,
  max,
  step,
  digits
})

const RIPPLE: ReadonlyArray<Row> = [
  row("hue", "tint hue", 0, 1, 0.01),
  row("speed", "speed", 0, 10, 0.1),
  row("rings", "rings", 5, 100, 1, 0)
]
const GLOW: ReadonlyArray<Row> = [
  row("threshold", "threshold", 0, 2, 0.01),
  row("intensity", "intensity", 0, 1, 0.01)
]
const FINISH: ReadonlyArray<Row> = [
  row("exposure", "exposure", 0, 3, 0.01),
  row("vignette", "vignette", 0, 1, 0.01)
]

export interface SettingsPanelOptions<Msg> {
  readonly onChange: (key: SettingKey, value: number) => Msg
  readonly onToggleGlow: (on: boolean) => Msg
}

const ROW_CLASS = "grid min-h-7 grid-cols-[80px_1fr_44px] items-center gap-2"
const HEADING_CLASS = "mb-2 text-xs font-medium uppercase tracking-[.06em] text-subtle-foreground"

const sliderRow = <Msg>(h: Html.H<Msg>, settings: Settings, item: Row, options: SettingsPanelOptions<Msg>) =>
  h.div.class(ROW_CLASS).children(
    h.span.class("text-muted-foreground").children(item.label),
    Slider(h, {
      key: item.key,
      props: { value: settings[item.key], min: item.min, max: item.max, step: item.step },
      onEmit: {
        Moved: ({ value }) => options.onChange(item.key, value as number),
        Committed: () => undefined
      },
      view: (slider) =>
        slider.root(h.div.class("kit-slider")).children(
          slider.control(h.div.class("kit-control")).children(
            slider.track(h.div.class("kit-track")).children(
              slider.indicator(h.div.class("kit-fill")),
              slider.thumb({
                element: h.div.class("kit-thumb"),
                input: h.input.attr("aria-label", item.label)
              })
            )
          )
        )
    }),
    h.output.class("text-right font-mono text-xs text-muted-foreground").children(
      settings[item.key].toFixed(item.digits)
    )
  )

const section = <Msg>(h: Html.H<Msg>, title: string, ...children: View.Children<Msg, never>) =>
  h.section.children(h.h2.class(HEADING_CLASS).children(title), ...children)

export const SettingsPanel = <Msg>(h: Html.H<Msg>, settings: Settings, options: SettingsPanelOptions<Msg>) =>
  h.aside.class(
    "flex flex-col gap-5 overflow-auto border-t border-border bg-card p-4 min-[720px]:border-t-0 min-[720px]:border-l"
  ).children(
    section(h, "Ripple", ...RIPPLE.map((item) => sliderRow(h, settings, item, options))),
    section(
      h,
      "Glow",
      h.div.class(ROW_CLASS).children(
        h.span.class("text-muted-foreground").children("enabled"),
        h.span,
        Switch(h, {
          props: { checked: settings.glow },
          onToggle: ({ checked }) => options.onToggleGlow(checked),
          view: (parts) =>
            parts.root(h.button.class("kit-switch").attr("aria-label", "Glow")).children(
              parts.thumb(h.span)
            )
        })
      ),
      h.div.class(settings.glow ? "" : "pointer-events-none opacity-45").children(
        ...GLOW.map((item) => sliderRow(h, settings, item, options))
      )
    ),
    section(h, "Finish", ...FINISH.map((item) => sliderRow(h, settings, item, options)))
  )
