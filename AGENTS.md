# AGENTS.md

Guidance for agent sessions working in this repository.

## Commands

| Command | Purpose |
| --- | --- |
| `npm run dev` | Vite dev server on http://localhost:5173 |
| `npm run build` | `tsc --noEmit` + production build into `dist/` |
| `npm run typecheck` | strict TypeScript check only |
| `npm test` | vitest unit tests for the pure logic modules |
| `npm run smoke:quick` | short browser check for boot, weapon selection, combat, pause, resume and quit (build first) |
| `npm run smoke` | full end-to-end test in real Chrome (needs `npm run build` first) |
| `npm run smoke:ci` | reduced CI smoke profile (same browser, core flows only) |

The smoke suite drives a real Chrome instance, so give it a quiet machine: under load the
simulation advances slower than wall clock and the run stretches (there is an 8 minute watchdog
for the full profile and 7 minutes for `smoke:ci`; `SMOKE_BUDGET_MS` overrides it).

Always run `npm run typecheck && npm test`. Also run `npm run smoke` for anything touching
gameplay, rendering, input, balance or the HUD — it drives a real browser through boot, combat
pacing, pause, HiDPI, loot rules and boss phases, and fails on any console/page error. Screenshots
land in `screenshots/` (gitignored).

## Release and commit conventions

- **Never push before the user has verified the change.** Implement it, run the suite, report what
  to try, and stop there. A push needs either an explicit instruction from the user or their
  confirmation that they tested it; an unverified change stays local. This outranks every other
  rule in this file — when in doubt, do not push.
- **One commit per change, and it carries the version bump itself. Never add a separate
  `chore: release ...` commit.**
- Which bump a change gets:

  | Change | Bump | Subject shape |
  | --- | --- | --- |
  | New content the player can meet or pick: enemy, weapon, passive, scene, mechanic | minor | `feat: add <content> (vX.Y.0)` |
  | Defect fix in shipped behaviour | patch | `fix: <what was wrong> (vX.Y.Z)` |
  | Balance or numeric retuning of shipped values — anything that changes how the game plays | patch | `chore: retune <thing> (vX.Y.Z)` |
  | Docs, tooling, tests, cosmetics only, with no behaviour change | none | `chore: <what changed>` |

  A fix to something that was never released (a defect inside an unreleased feature committed in the
  same batch) is folded into that feature's commit and the message describes the feature, not the fix.
  When a batch mixes a feature with tuning, the feature decides the bump and the body mentions the
  tuning briefly. Docs-only commits keep the current version.
- Release flow:

  ```bash
  npm version minor --no-git-tag-version    # or patch for a fix-only commit
  npm run typecheck && npm test && npm run smoke
  git add -A && git commit -m "feat: <what> (vX.Y.0)"
  git tag -a vX.Y.0 -m "vX.Y.0"
  git push && git push origin vX.Y.0
  ```

- **Every versioned commit gets an annotated `vX.Y.Z` git tag**, pushed alongside the branch, so each
  release can be browsed, compared and rolled back to on GitHub. The tag name must match
  `package.json` exactly (the same string the page corner shows). Docs-only commits bump nothing and
  therefore carry no tag.
- **Never create or push a tag without asking the user first.** Tags trigger the desktop release
  pipeline, so they are a separate decision from pushing the branch: commit and push to `main` as
  instructed, then stop and ask whether a tag should follow.

- The version shown in the page corner is read from `package.json` via the `__APP_VERSION__` Vite
  define, so bumping the version is the only step needed for the label to follow.
- Conventional commit prefixes (`feat:`, `fix:`, `chore:`), imperative subject, and for fixes a body
  that explains the root cause.
- `node_modules/`, `dist/`, `screenshots/` and secret-ish files (`.env*`, `*.pem`, `*.key`, `*.log`,
  `.npmrc`) are gitignored — keep them out of commits.

## Architecture map

- `src/config.ts` — world size, palette, depth order and every gameplay/balance constant.
- `src/core/` — Phaser-free infrastructure: `rng`, `grid` (spatial hash), `pool` (sprite/text
  pools), `textures` (runtime glyph/grid generation), `audio` (WebAudio synth and music playback,
  with sound presets in `audio/sounds.ts`), `state` (shared HUD object + event bus), `records`
  (localStorage), `hidpi` (device pixel ratio helpers), `types`.
- `src/data/` — pure data and curves for weapons, enemies and passives. No Phaser imports; unit
  tested.
- `src/systems/` — `progression` (xp curve, upgrade draw/apply — pure), `loot` (orb homing/damping,
  simulated in unit tests), `fx` (particles, floaters).
- `src/scenes/` — `BootScene` generates textures and `MenuScene` handles the menu. `CodexScene`
  lays out entries built from `data/` by `codex/entries.ts`, so `desc` fields must stay populated.
  `GameScene` owns the Phaser lifecycle and update order, and `game/` contains session state and
  gameplay modules. `UIScene` updates the HUD and coordinates the views in `ui/`.
- `scripts/smoke.mjs` — the end-to-end browser runner, with scenarios in `scripts/smoke/`.

## Invariants that are easy to regress

- **No external assets except fonts and the three music themes.** Every glyph, grid tile and glow is drawn
  on Canvas2D at boot, the tab icon is rendered to a data url the same way, and all combat sound is
  WebAudio oscillators. The only audio files are the three CC0 HydroGene themes under
  `src/assets/audio/` (menu, combat, boss); do not add music or samples without checking the
  licence and recording the credit in README. Typography is the other thing that cannot be
  generated: the game must not borrow the system font or it renders differently on every OS, so
  JetBrains Mono ships through `@fontsource/jetbrains-mono` and the CJK glyphs come from a subset
  of Noto Sans SC under `src/assets/`. `scripts/subset-cjk.mjs` regenerates that subset, and a unit
  test fails whenever new Chinese text is added without it, so run `npm run font:subset` after
  editing UI copy.
- **Fonts load before the game starts.** Glyph textures are drawn once at boot, so `main.ts` awaits
  `document.fonts` before constructing the game; without that gate the textures bake the fallback
  font and stay wrong for the whole session.
- **HiDPI.** Canvas backing store is `devicePixelRatio` × CSS size (capped at 2). Textures are
  generated at `DPR`, sprites must be drawn at `TEX_SCALE = 1/DPR`, cameras use `zoom = DPR`, and
  text objects need `setResolution(DPR)`. Keep WebGL MSAA off (`antialiasGL: false`): the 2×
  supersample is the anti-aliasing, and enabling MSAA dropped the target Intel iGPU from 60 to
  23 fps at 2880×1800.
- **Pooled sprites keep no state.** `ImagePool.acquire` resets alpha, scale, angle, tint and
  visibility, so anything that needs a colour must set one right after acquiring (an untinted
  sprite inherits nothing and renders white). Forgetting it used to leak the previous owner's
  tint into whatever grabbed the sprite next.
- **Glowing text needs padding.** Phaser sizes a `Text` canvas as the measured text plus its
  `padding`, and ignores `shadowBlur`, so any `setShadow(...)` glow is clipped unless the style sets
  padding at least as large as the blur (and the position is offset by that padding when the origin
  is not centred).
- **Keyboard input must use the event API** (`keyboard.on('keydown-P', ...)`), never
  `Phaser.Input.Keyboard.JustDown`: Phaser clears `_justDown` on keyup, so a fast tap is invisible to
  polling.
- **XP orbs stay where a bug dies.** Only orbs inside `pickupRadius` may move, and their homing
  speed must always beat the player's (`PLAYER.magnetCatchUp`) or a running player outruns loot that
  already entered the ring. Unpicked orbs expire (`ORB.lifetime` / `ORB.bigLifetime`) and blink for
  `ORB.blinkTime` beforehand, so the field cannot fill up permanently.
- **Ring weapons (paren shield, recursive clone)** take their angles from `ringSlotAngles(count,
  phase)` driven by one shared phase per weapon. Never seed an angle from the count at creation
  time — that desynchronises the ring whenever the count grows.
- **Terrain never blocks movement.** The map is generated by `generateTerrain(seed, world)` in
  `data/terrain.ts` (decor plus effect zones) and only ever modifies multipliers, since enemies have
  no pathfinding — anything solid would jam the swarm and let the player hide behind it. Zone maths
  live in `systems/terrain.ts` as pure functions. Hazards kill without dropping loot, for the same
  reason the boss EMP purge does.
- **Boss entrances are cutscenes.** `spawnBoss` hands control to `entrance` (see `ENTRANCE` in
  config.ts) which freezes the whole simulation, pans the camera to the spawn point, materialises
  the boss and sweeps an EMP ring that purges every dropped orb and normal bug, then pans back and
  restores follow. Nothing may move the sim forward while `entrance` is set.
- **Boss fights are arena mode.** While `activeBoss` is set the spawner is skipped, so only the
  boss and its minions exist; minions are marked `summoned` and `killEnemy` must not drop loot for
  them. Loot therefore stays empty for the whole fight, and the smoke test asserts exactly that.
- **Weapons engage inside `SPAWN.engageRange`.** Sniping across the screen strands loot far from the
  player and starves progression.
- Balance knobs live in `xpForLevel` (`systems/progression.ts`, pacing) and `SPAWN.*` / `PLAYER.*`
  (`config.ts`, pressure). Change them based on measurements, not feel.

## Debug hooks

- `window.__hud` — live HUD state (`hp`, `level`, `xp`, `kills`, `orbs`, `boss`, `choices`, …); the
  smoke test asserts against it.
- `?skip=<seconds>` — starts a run already progressed, granting the build a real run would have and
  keeping the natural boss schedule. Used by the smoke test for late-game and boss scenarios.
- `?orbLife=<seconds>` — shortens the dropped-loot lifetime so expiry is testable in seconds.
- `?seed=<number>` — fixes the terrain seed so a map can be reproduced. Add `&gameSeed=<number>` for a fixed combat RNG in standard runs.
- `window.__smokeSteps` — smoke-only fixed steps per render frame (2–5). Unset by default. Use `SMOKE_REALTIME=1` to run without acceleration.
- `?evolve=<weapons>` — starts those weapons at their evolution level and queues the branch choice (`dart`, `orbit`, `bomb`, `clone`, comma-separated).
- `?eventNear=1` — immediately offers the compile objective.
- `?eventCharge=<seconds>` — overrides how long the compile node takes to finish.
- `?packetNear=1` — immediately offers the corrupted packet objective.
- `?commitNear=1` / `?commitDuration=<seconds>` / `?commitNeed=<kills>` — immediately offers the dangerous commit and tunes its challenge.
- `?bossHp=<fraction>` — scales boss health so the kill-reward path is testable quickly.
- `?passives=<modules>` — starts those passives at max level (`cache`, `parallel`, `gc`, `typesafe`, comma-separated; `cache:3` for a specific level).
- `?slots=<n>` — clamps the weapon slot cap for the four-slot challenge configuration (also used by custom challenges).
- `?challenge=<code>` — loads a daily/custom challenge config; the menu starts it with Enter. Daily
  challenges use a fixed date seed and weekday modifiers; challenge records are keyed by code.
- `?bossKills=<n>` — pre-seeds cleared bosses so the second boss and third-boss victory are reachable in fixtures.
- `window.__menu` — `{ marchers, particles, dailyCode, dailyDate, sharedCode }` for the menu's
  background swarm and challenge cards, so the smoke test can inspect the daily/shared challenge.
- `window.__scenes` — the keys of every active scene, so tests can catch a scene left running
  underneath another one (a stale scene keeps drawing above whatever starts next).
- `window.__codex` — the open codex page (`{ page, pageIndex, entries }`) or undefined when closed;
  set by `CodexScene` so the smoke test can assert the codex renders every entry.
- `window.__history` — the open run archive (`{ entries, selected, detail, scroll, maxScroll, first }`)
  or undefined when closed; set by `HistoryScene` so the smoke test can assert the log and recap viewer.
- `window.__recap` — the open recap viewer (`{ lines, step, scroll, maxScroll, viewHeight, text }`) or
  undefined when closed; set by `RecapView` so the smoke test can assert long recaps scroll and keep a
  structured JSON payload.
- `window.__runconfig` — the open custom challenge editor (`{ selected, slots, rerolls, enemyTier,
  bossTier, passives, seed, code }`) or undefined when closed; set by `RunConfigScene`.

## Style

- No comments in source files.
- Strict TypeScript with `noUnusedLocals` / `noUnusedParameters` enabled.
- Naming: `PascalCase.ts` for scenes and classes, lowercase single words for `core` / `data` /
  `systems` modules, `camelCase` for functions and variables.
