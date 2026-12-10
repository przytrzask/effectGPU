# effectGPU

A [TypeGPU Kit](https://docs.swmansion.com/typegpu-kit/) scene running inside an [Effect UI](https://ui.effect.website/) app: a WebGPU ripple with bloom, plus a settings panel that changes it live.

**Live demo:** https://effectgpu-website-prod-zz3n7jvkl24lvrm7.przytrzask.workers.dev. It needs a browser with WebGPU, such as Chrome or Edge; other browsers show a fallback message.

![The ripple and bloom scene with its settings panel and stats bar](docs/screenshot.jpg)

It's an experiment in how the two libraries fit together. Per-frame GPU work stays plain, synchronous TypeGPU. Effect owns lifetimes, errors and the UI.

## How it fits together

```text
Effect UI (App)       Message → update → Model.settings → GpuStage mount args
  ↕
Boundary (Effect)     Gpu Layer: tgpu.init() ↔ root.destroy()
                      GpuStage mount on <canvas>: surface → ripple → frame loop
  ↕                   settings as uniform patches · stats at 4 Hz · device loss
Kit (plain TypeGPU)   'use gpu' rings + advance → targets → bloom → finish
```

| File | Role |
| --- | --- |
| `src/gpu/Gpu.ts` | The `Gpu` service: a Layer that creates and destroys the TypeGPU root |
| `src/gpu/GpuStage.ts` | The canvas mount. It owns the surface, scene, loop, stats and device-loss watch, freed in reverse when the canvas unmounts |
| `src/gpu/schedule.ts` | Runs the kit's frame loop on Effect UI's `AnimationFrames` clock |
| `src/gpu/ripple.ts` | The scene, a plain kit module with no Effect code |
| `src/App.ts`, `src/ui/` | The app: settings panel, stats bar, Pause, fallback without WebGPU, rebuild after device loss |

Two rules hold throughout:

- **Per-frame data never enters the Model.** Settings reach the GPU as mount arguments, and the GPU reports back a few times a second.
- **No Effect calls per frame.** The frame recorder and `'use gpu'` functions stay synchronous.

## Run it

Needs Node 22 and pnpm.

```sh
pnpm install
pnpm dev            # http://localhost:5173, with the Effect UI DevTools overlay
pnpm test --run     # Story, Scene and GPU tests, all in Node without a GPU
pnpm typecheck
pnpm build
```

GPU tests run on TypeGPU Kit's `recordingRoot`, a fake GPU device, so they need no graphics card.

## Notes

- **Effect UI isn't on npm yet.** The `@effect/ui` packages come from the pkg.pr.new snapshot `457b67e`, and the APIs may change.
- **TypeScript 7 needs `skipLibCheck`.** All the type errors without it are in dependency type files.
- **Write shader math with `std.*` functions** (`std.mul(a, b)`), not operators. Operators on vectors only type-check under tsover, which this project doesn't use.
- **DevTools MCP:** `pnpm dev` also starts an MCP server at `http://127.0.0.1:4774/mcp`, with `dispatch` on, so an agent can read the app's state and send it Messages.

## Deploy

The demo is static files on Cloudflare, deployed with [Alchemy](https://alchemy.run) (`alchemy.run.ts`):

```sh
pnpm run deploy --stage prod
pnpm run destroy --stage prod   # takes the site down
```
