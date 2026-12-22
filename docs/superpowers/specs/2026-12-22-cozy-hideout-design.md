# Cozy hideout: décor, warm light and boss trophies

Date: 2026-12-22. Status: approved design. Builds on `2026-12-22-hideout-design.md`.

## Goal

Make the hideout feel detailed, lived-in and warm. It gets a hearth, a lounge corner,
richer walls and warm lighting, then a trophy case that fills up as you beat the bosses.

## Branches

1. `feat/hideout-cozy`: the hearth, the lounge, the walls and the lighting. Art and
   animation only, nothing saved.
2. `feat/hideout-trophies`: the trophy case and the `bugstorm.beaten` save it needs.

## 1. `feat/hideout-cozy`

### Floor layout (the walkable floor is y 98–174)

- **Left:** the ladder, the exit and `HIDE_START` don't change.
- **Rug:** a worn red rug with a patterned border and frayed ends, about x 76–156 and
  y 122–168. It's painted on the floor and you can walk on it.
- **Armchair:** a brown armchair with a knitted blanket over one arm, on the rug, facing
  right toward the fire. It is solid.
- **Side table:** a small round table beside the armchair, with two mugs and a candle.
  The mugs steam and the candle flickers. It is solid.
- **Fire pit:** a ring of stones round burning logs, centred near x 184, y 146, with a
  kettle on an iron tripod over it. The kettle steams. It is solid.
- **Firewood:** a stack of split logs to the right of the pit. It is solid.
- **Crates and barrel:** they move to the bottom-right corner. Branch 2 puts the trophy
  case on the right side of the floor, so leave room for it there.
- **Sandbags:** removed.
- Every solid piece is an entry in `HIDE_PROPS` with a pre-rendered image, depth-sorted
  with the hero and pushed out like the existing props. None of them may sit in a seller's
  zone (y < 116 in front of a stall), on the ladder exit, or on `HIDE_START`.

### Walls

- **Roots:** tangled roots dangle from the earth ceiling under the beam, between the posts
  and outside the stalls' boards.
- **Planking:** planks along the lower wall (about y 44–60) across the room. The stalls,
  sellers and counters cover them where they stand.
- **String lights:** a wire drooping in arcs between the posts just under the beam, with a
  bulb every few pixels in yellow, orange, red, cyan and green. Each bulb twinkles on its
  own (drawn every frame).
- **Wall gaps:** a shelf with jars in the gap between the gunsmith and the tinkerer, a shelf
  with books in the gap between the tinkerer and the keeper, and a bundle of dried herbs on
  a post.
- **Counter banners:** a cloth banner on the front of each counter with the stall's emblem:
  crossed guns for the gunsmith, a gear for the tinkerer, and a paw for the keeper.

### Light and life

- **Shadow:** a dithered shadow over the room's edges and corners, drawn over the room but
  under the prompt, the bubbles and the wallet. It makes the light pools stand out.
- **Firelight:** a large dithered amber pool round the fire pit that flickers in size and
  strength. It is drawn over the floor, props and hero, so the hero warms up as he walks
  close.
- **Embers** rise and fade above the fire. **Smoke and steam** puffs drift up from the
  kettle and mugs. **Dust motes** float in the hatch's daylight.
- Everything animated runs on `hideClock`, so it freezes under a panel like the rest of the
  room.

### Code

- Static décor is painted into `hideBack`/`hideFront` and the props' images, in
  `buildHideout`. Animated parts are drawn every frame by small functions called from
  `drawHideoutRoom`: lights, fire, steam, embers, dust and firelight. Their particles live in
  `hideFx`.
- No new state and nothing new saved.

## 2. `feat/hideout-trophies`

- **Trophy case:** a free-standing wooden cabinet on the right of the floor, below the
  keeper's zone. It is solid and depth-sorted, with five glass-fronted slots, one per stage
  in `STAGES` order.
- **Trophies:** 9x9 sprite grids in `sprites.js`, one per boss: the Hive Queen's crown, the
  Spore King's mushroom cap, the Matriarch's fang, the King Crab's claw and the Brewmaster's
  keg tap. A beaten boss's slot shows its trophy, which glints now and then. An unbeaten one
  shows an empty dark slot with a small "?" plaque.
- **Save:** `beaten` is a set of stage indices, saved as `bugstorm.beaten` (a JSON array).
  `stageClear` adds `stageIdx` and saves it. On load, if the key is missing, every stage
  below `unlocked - 1` counts as beaten. That migrates old saves, though it can't know
  whether the last stage was cleared. `devUnlockAll` adds every stage.
- **Docs:** CLAUDE.md lists the key in its persistence section, and README mentions the
  trophies.

## Testing (both branches)

- The headless bot runs the existing 23 hideout checks, plus walking into every new
  obstacle to check it is solid.
- Screenshots are checked for clutter and readability: the prompt, the bubbles and the
  seller zones must stay clear.
- For branch 2: clearing a stage adds its trophy, the save survives a reload, and old saves
  migrate.
- A run to wave 4, with no console errors.
