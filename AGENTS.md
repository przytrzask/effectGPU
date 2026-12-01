# Effect UI + TypeGPU Kit prototype

Read these before writing code:

- `node_modules/@effect/ui/AGENTS.md` (Effect UI, matching the installed snapshot `457b67e`)
- `node_modules/@typegpu/kit/skills/typegpu-kit/SKILL.md` (TypeGPU Kit)
- `node_modules/typegpu/skills/typegpu/SKILL.md` (TypeGPU)

Design and plan: `.agents/artifacts/effect-ui-typegpu/` (design discussion Q1–Q8, structure outline).

## Project rules

- **Write `std.add` / `std.sub` / `std.mul` / `std.div` in `'use gpu'` functions, not operators** (design Q4).
  The project uses plain TypeScript 7, not tsover, so `a * b` on vectors does not type-check.
  This overrides the kit skill file, which recommends operators.
- Per-frame data never enters a Model. UI → GPU goes through mount args; GPU → UI through throttled streams (2–10 Hz).
- `'use gpu'` code and the frame recorder stay plain and synchronous: no Effect calls per frame.
- Commands: `pnpm dev`, `pnpm build`, `pnpm typecheck`, `pnpm test --run`.
