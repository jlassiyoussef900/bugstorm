# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

BUGSTORM is a top-down, wave-based arena shooter rendered as pixel art on a 2D canvas. It is plain browser JavaScript with no dependencies, no build step, no package manager, no linter and no tests.

## Running

Open `index.html` in a browser. It works directly from `file://` because the scripts are classic `<script>` tags, not ES modules. There is nothing to build or install; reload the page to see a change.

## Architecture

Three files, loaded in this order by `index.html`:

1. `sprites.js` defines globals: `PAL` (the colour palette), `SPR` (pre-rendered sprites), `FONT`, and the text helpers `drawText`, `drawTextShadow`, `textWidth`.
2. `game.js` is a single IIFE that consumes those globals. Nothing in it is exported.

Script order matters: `game.js` reads `SPR` and `PAL` at load time (for example in the `TYPES` table), so `sprites.js` must come first. Keep new shared assets as globals in `sprites.js` unless the project is converted to modules, which would also end `file://` loading.

### Rendering model

- The canvas has a fixed logical resolution of 320x180 (`W`, `H`). `resize()` scales it with CSS by whole-number factors only, so pixels stay square. The `mousemove` handler converts mouse coordinates back to logical screen pixels.
- The arena (`WORLD_W` x `WORLD_H`, 640x360) is larger than the screen. Entities use world coordinates, and the playable area stops `WALL` pixels inside the edge. `cam` is the world position of the view's top-left corner. `updateCamera` eases it toward the player and clamps it to the arena, so the view stops scrolling at the walls. To turn a screen point into a world point, add `cam`, as the aiming code does with the mouse. Enemies spawn just outside the current view, and bullets are culled a margin outside it.
- Draw positions are rounded to whole pixels (`drawSprite`, `drawText`, the bullet and particle code). Keep doing this in new draw code or the art will blur.
- Sprites are arrays of strings, one character per pixel: `.` is transparent and any other character is a key into `PAL`. An unknown character renders magenta (`#ff00ff`) as a visible error. `makeSprite` renders each grid once to an offscreen canvas at load.
- The bosses (`QUEEN`, `SPORE`) and the `SPITTER` in `sprites.js` are built with `mirror()` from left halves, so they stay symmetric. `QUEEN_RAGE` and `SPORE_RAGE` recolour them for the enraged phase.
- `makeEnemy` builds two sets of frames per enemy: the normal ones and an all-white copy used for the hit flash. Enemy animations are assumed to have exactly two frames (`drawEnemy` uses `% 2`).
- Text uses a custom 3x5 bitmap font. `drawText` uppercases its input and silently skips characters missing from `FONT`, so add a glyph there before using a new character.
- Two world-sized offscreen canvases sit under the entities: `floor` (random tiles and the wall in the current stage theme, rebuilt by `buildFloor` when a stage is picked or started) and `decals` (splatter from kills, faded once a second by `updateDecals` and cleared in `reset`).
- `drawWorld` sorts enemies and the player by their bottom edge so lower things overlap higher ones. `render` wraps `drawWorld` in a translate by the rounded `-cam` plus screen shake. The HUD and crosshair are drawn outside it, in screen coordinates.

### Game loop and state

- `frame` runs on `requestAnimationFrame` with a variable timestep `dt` in seconds, clamped to 0.05. All speeds and timers are per second.
- `state` is one of `lobby`, `shop`, `play`, `pause`, `over`, `clear`. `update(dt)` and `render()` both branch on it. The page opens in `lobby`. `startRun(i)` sets `stageIdx`, builds that stage's floor and calls `reset()`, which rebuilds all per-run state and starts wave 1, then switches to `play`. `toLobby()` records the best score first, so a run abandoned from the pause menu still counts. `clear` is the stage-clear screen; on the last stage it shows VICTORY with only a LOBBY button.
- `mouse.clicked` is a one-frame edge flag, cleared at the end of `update`; `mouse.down` drives continuous fire. Menu buttons are screen-space rectangles in the `BTN` table. `drawButton` draws one with a hover highlight, and `pressed(b)` is true on the frame it is clicked. The game-over buttons only respond after 0.7 s, so a shooting click at the moment of death can't hit one by accident.
- The lobby stage picker (`BTN.stagePrev`/`stageNext`, `pickStage`) can browse locked stages but PLAY shows LOCKED for them. `drawButton(b, enabled, label)` draws disabled buttons flat and grey.
- The shop (`state === 'shop'`) is opened by `BTN.shop` in the lobby (`openShop`) and closed by `BTN.shopBack` or Esc. `updateShop` handles clicks on the weapon rows (`shopRow(i)`, laid out by `SHOP_LIST`) and on `BTN.shopAction`. That button runs `buy(k)`, which spends `wallet`, adds to `owned`, saves both and equips, or `equip(k)`. If the wallet is short, it sets `shopShake` and a `shopMsg` instead. `drawShop` draws everything in screen space: the prebuilt `shopBg` gradient, the scrolling `shopStripes`, twinkling `SHOP_STARS`, the rows, and the detail panel with the weapon at 4x, its `desc` and `stats` pips. It also draws `shopSparks`, the purchase sparkles. `drawPanel` and `drawFrame` are its box helpers. The lobby weapon arrows cycle `ownedList()` only.
- Experience: `updateWave` adds `XP_WAVE + XP_WAVE_STEP * level()` to `runXp` for each wave survived, and `stageClear` adds the bonus `clearXp` (`XP_CLEAR` times the stage number). `bankXp` adds `runXp` to the saved `xp` once per run (guarded by `xpBanked`). It is called on death, on stage clear and in `toLobby`, so a run abandoned from the pause menu still counts. `xpLevel(total)` turns a total into level, XP into that level and XP needed (`XP_LEVEL_BASE`, plus `XP_LEVEL_STEP` per level). The lobby's `drawXpBar` shows `xpShown`, which `toLobby` sets up to animate toward `xp` (`updateXpBar`: a short delay, a fill lasting about 1.6 s, a tick sound, and `lvFlash` with `sfx.levelUp` each time it crosses a level). PLAY AGAIN and NEXT STAGE skip the lobby, so their XP stays unshown and fills in on the next lobby visit.
- `drawLobby` runs the cast in place by scrolling a 320-pixel strip of the floor that starts on a tile edge, so it wraps without a seam. It draws sprites at 2x and 3x with `drawScaled`, which uses whole-number scales only.
- `hurtPlayer` can switch `state` to `over` in the middle of an `update` pass, which is why `update` rechecks `state === 'play'` before calling `updateWave`.
- Losing window focus pauses the game and clears held keys.

### Gameplay data

- The tuning constants and the `TYPES` table at the top of `game.js` hold the balance numbers: enemy hit points, speed, collision radius `r`, score, particle colour and animation rate.
- The game is split into `STAGES`. Each stage has `WAVES_PER_STAGE` (10) waves, and the last wave is its `boss` alone, with `bossHp` from the stage. Each stage also has a floor `theme` and a `diff` offset. `level()` returns the wave number plus `diff`, and that value drives spawn count, pacing, enemy speed and the `pickType` mix, so a later stage starts harder. After the boss wave, `updateWave` calls `stageClear()`. It banks leftover coins, raises `unlocked` (saved), records the best score and switches to `clear`. Adding a stage takes a `STAGES` entry, plus a boss type if it needs a new one.
- A stage can set `extra: { type, from, rate, max }` to mix a stage-only enemy into its waves. `pickType` rolls it first, at `rate` times (waves since `from` + 2), capped at `max`. Stage 2 uses this for the Spitter.
- `ranged` enemies (the Spitter) are handed to `updateSpitter` instead of charging. It keeps between `SPIT_NEAR` and `SPIT_FAR` from the player, circling at that range. While on screen it winds up (`e.wind`, blinking) and then fires one aimed shot into `shots`. Once inside the walls it stays clamped there, like the boss.
- Adding an enemy type takes three edits: a sprite grid and `SPR` entry in `sprites.js`, a `TYPES` entry, and a branch in `pickType`, which sets the spawn mix by `level()`.
- Wave size and pacing come from `startWave`. A wave ends when `toSpawn` reaches zero and no enemies remain, and the next one starts after `restT`. Enemy speed also scales with `level()` in `spawnEnemyAt`.
- Collisions are all circle against circle using `type.r` and `PLAYER_RADIUS`. Bullets move in sub-steps of at most 4 pixels so they cannot pass through small enemies.
- Weapons live in the `WEAPONS` table (order in `WEAPON_ORDER`), each with a `kind`: `bullet` (projectiles in `bullets`; `pellets`/`cone` fan several per shot and `life` sets their range), `rocket` (a bullet that calls `explode` on the first hit, on the wall or at the end of its `life`), `rail` (`fireRail`: instant, hits every bug whose circle touches the segment and leaves a fading entry in `beams`) or `melee` (`swingSword`: hits every bug inside `reach` and `arc` around the aim and deletes enemy `shots` there, but not lobs or pools). A swing alternates sides (`player.swingDir`). `player.swing` times it, `drawGun` sweeps the blade by `swingProgress`, and `drawSlash` draws the crescent from `player.slash`. `fire` reads `player.weapon` and applies the rapid and spread buffs to any weapon. All player damage goes through `hitEnemy(e, dmg, kx, ky)`, which flashes, knocks back, splices and kills, so it is safe to call while looping over `enemies` backwards. Rocket blasts are drawn from `booms`. Each weapon has a sprite in `sprites.js` laid out like `GUN` (barrel pointing right, pivot at (2, 2)) and a `muzzle` length where shots and the flash start. `price`, `stats` (four 1–5 ratings) and the two `desc` lines are shown in the shop. The lobby picker and the shop set `weaponKey` through `equip`, which `reset` copies into `player.weapon`. Adding a weapon takes a sprite and `SPR` entry, a `WEAPONS` entry, and a new `kind` branch in `fire` if none of the existing ones fits.
- Each `TYPES` entry has a `drop` chance. `killEnemy` rolls it and `dropPickup` places an orb, choosing a heal (only while the player is hurt, at `HEAL_CHANCE`) or one of the `BUFFS` at random. Orbs vanish after `PICKUP_LIFE`.
- The `PICKUPS` table maps each kind to its orb sprite and particle colour. Power-ups are timers in `player.buffs`, in seconds, that count down in `updatePlayer`. `fire` and the movement code read them, and collecting the same kind again adds `BUFF_TIME`. Adding a power-up takes an icon and `makeOrb` entry in `sprites.js`, a `PICKUPS` entry, its name in `BUFFS` and in `player.buffs` in `reset`, and the code that applies its effect.
- Each `TYPES` entry also has `gold: [chance, min, max]`. `killEnemy` rolls the chance and calls `dropCoin` that many times. Coins pop out and slide to a stop in `updateCoins`. Inside `COIN_MAGNET` a coin locks on and homes straight at the player with growing speed (`pull`), so it can't orbit. Coins vanish after `COIN_LIFE`.
- On the last wave of a stage, `startWave` spawns only the stage's boss through `spawnBoss(stage)`. Boss types carry `boss: true`, a display `name` and an `ai` key. Bosses are ordinary entries in `enemies`, but `updateEnemies` hands them to `updateBoss`. That function handles what every boss shares: enraging below half HP (switching to the `rage` sprite set), the health-bar trail, movement, knockback and wall clamping. It then calls the boss's step function, `stepQueen` or `stepSporeKing`, which runs an ability state machine in `e.ai` and returns the velocity the boss wants. `bossWalk` picks a new ability (never the same twice in a row, and only when `bossOnScreen`) and `bossRecover` returns to walking. Every ability starts with a blinking `windup`.
- Hive Queen: `volley`/`volley2` acid rings, a `dash` along the red line from `drawChargeWarning`, or a summon.
- Spore King: a rotating `spiral` of spores (`SPIRAL_GAP`, `SPIRAL_TURN`); globs lobbed into `lobs`, which land after `LOB_TIME` as `pools` that hurt for `POOL_LIFE` while the player's feet are inside (`updateHazards`); or a burrow (`sink` → `under` → eruption). While burrowed `e.hidden` is set: bullets, contact damage and push-apart skip the boss, and `drawEnemy` fades it out. Its marker chases the player at `BURROW_CHASE` (slower than the player) and locks for `BURROW_LOCK` before it erupts with a ring. `drawSporeWarnings` shows lob targets and the marker; `fillDisc` and `dotRing` draw crisp circles.
- Enemy projectiles live in `shots`, separate from the player's `bullets`. `updateShots` moves them and hurts the player, and they stop at the walls. A boss's death clears `shots`, `lobs` and `pools`. `drawBossBar` draws the boss's HP with a white trail (`e.shownHp`) and a tick at the enrage point.
- Optional `TYPES` fields: `mass` weights how bugs push apart in the overlap resolution, and `kb` scales the knockback a bug takes. Both default to 1. The queen has a large mass and a small kb, so small bugs can't shove her and bullets barely move her.
- Knockback is stored on each enemy as `kx`, `ky` and decays exponentially. Bullet hits add to it, and so does the shove in `hurtPlayer`.

### Audio and persistence

- Sound effects are synthesised with WebAudio oscillators in `tone()`; there are no audio files. The `AudioContext` is created on the first mouse press because browsers block audio before a user gesture.
- The best score is stored in `localStorage` under `bugstorm.best`, the gold `wallet` under `bugstorm.gold`, the number of unlocked stages under `bugstorm.stage`, the total experience under `bugstorm.xp`, the equipped weapon under `bugstorm.weapon` (ignored unless owned), and the bought weapons under `bugstorm.owned` as a JSON array (the blaster is always owned). The wallet persists across runs and is saved on every coin pickup; `runGold` counts only the current run. Reads and writes are wrapped in `try` so the game still runs when storage is unavailable.

## Workflow

- `main` always holds a playable build. Never commit to it directly; every change goes through a branch and a pull request.
- Branch from an up-to-date `main` and name branches by kind: `feat/<name>` (new feature or content), `fix/<name>` (bug), `balance/<name>` (tuning numbers only), `refactor/<name>` (no behaviour change), `docs/<name>`.
- Keep each branch to one feature or fix, small enough to play-test in a few minutes. Split big features into several branches that each leave the game playable.
- Before opening a PR, open `index.html` and play through at least wave 3, checking the browser console for errors. There are no automated tests, so this is the check.
- Commit messages: imperative summary line, e.g. `Add dasher enemy type`.
- Squash-merge PRs into `main` and keep the branch, so every change stays visible on GitHub. Automatic branch deletion is turned off in the repository settings, so don't pass `--delete-branch` to `gh pr merge`. Tag milestones `v0.x.0` on `main`.
- Claude handles merging. Once a branch is finished and has passed the play-test above, Claude pushes it, opens the PR and squash-merges it with `gh pr merge <n> --squash` without asking again. Docs-only branches need no play-test. Claude never deletes branches, locally or on GitHub.
- A branch built on another unmerged branch has to be rebased onto `main` after that one is squash-merged. Use `git rebase --onto main <old-base> <branch>` so the already-merged commits are dropped.
- Update this file in the same PR when a change alters the architecture described above.
- The game is published with GitHub Pages from the root of `main` at https://jlassiyoussef900.github.io/bugstorm/, so every merge to `main` deploys it. Keep `index.html` working from a static host: no build step, and relative paths only.
- The README's screenshots and GIF live in `media/`. When a change makes them noticeably out of date, recapture them from the real game at 640x360, the game's 2x scale, so the pixels stay crisp.
- Keep `README.md` current in the same PR as the change. Update it whenever a change affects what players see or do: new or changed features, enemies, bosses, pickups, controls, screens, or balance numbers that the README tables quote. The README is player-facing: describe how the game plays, not how the code works (that belongs here). Refactors and internal fixes don't need README changes.
