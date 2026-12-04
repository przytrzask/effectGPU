// Deploys the built app to Cloudflare as Worker static assets: no server code, no storage.
// `pnpm run deploy` shows the plan and asks before applying; `pnpm run destroy` removes it.
// Auth: `pnpm exec alchemy profile edit --add Cloudflare` once (saved to ~/.alchemy).
// Alchemy is a dev dependency only: nothing here reaches the app bundle, and DevTools
// (DevToolsVite.plugin) only applies to `vite serve`, so it is not in the build either.
import * as Cloudflare from "@alchemy.run/cloudflare"
import * as Alchemy from "alchemy"
import * as Effect from "effect/Effect"

export default Alchemy.Stack(
  "EffectGPU",
  {
    providers: Cloudflare.providers(),
    // state lives in a small Worker on your Cloudflare account
    state: Cloudflare.state()
  },
  Effect.gen(function*() {
    // runs `vite build` with vite.config.ts and uploads dist/
    const site = yield* Cloudflare.Website.Vite("Website", {
      assets: { notFoundHandling: "single-page-application" }
    })
    return { url: site.url }
  })
)
