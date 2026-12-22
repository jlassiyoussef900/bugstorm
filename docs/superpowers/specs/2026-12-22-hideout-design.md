# Hideout: a walkable shop with sellers

Date: 2026-12-22. Status: built (PRs #74, #75 and the collection branch). In branch 3, a pet you own but haven't equipped dozes in its open cage; only the equipped pet's cage is empty.

## Goal

The shop stops being a screen of buttons. It becomes the **hideout**, an underground bunker
the hero walks around in, with three sellers, each with a job:

- **Gunsmith**: sells weapons for gold, and equips the weapons you own.
- **Tinkerer**: upgrades the weapons you own for gold.
- **Pet keeper**: sells pets for gems, kept in cages, and equips or unequips them.

The hero walks up to a seller and presses INTERACT to open that seller's panel.

## Scope and branches

The work is split into three branches. Each one leaves the game playable.

1. `feat/hideout`: the room, walking, the three sellers and their panels. It replaces the
   old shop completely.
2. `feat/hideout-life`: greeting bubbles and idle animations.
3. `feat/hideout-collection`: live pets in the cages, the wall rack, and the equipped pet
   following the hero around the room.

## 1. The room and moving around

- **One screen, 320x180, no scrolling.** The back wall is earth with wooden beams.
  Lanterns hang from the beams, and there are crates and sandbags round the edges.
- **Stalls along the back wall, left to right:**
  - Gunsmith: a counter with a gun rack on the wall behind it.
  - Tinkerer: a workbench with an anvil and a vice.
  - Pet keeper: a row of cages stacked on crates.
- **Exit:** a ladder up the left wall, with daylight falling through the hatch at its top.
  Stepping onto the foot of the ladder leaves.
- **Entry:** the lobby's SHOP button is renamed HIDEOUT and opens the room. The hero appears
  at the ladder.
- **Movement:** the bound movement keys, read through `held()`, at about the hero's speed in
  a run. There is no cursor aim and no shooting. The hero faces the way he walks, holding
  the equipped weapon. He is drawn with the hero's body and legs sprites, and is depth-sorted
  by his bottom edge against the counters and props.
- **Collisions:** a list of rectangles (`HIDEOUT_SOLIDS`) for the walls, counters, cages and
  crates, with a small circle push-out of its own. It does not use the arena's `obstacles`.
- **Interacting:** each seller has a zone in front of their stall. While the hero stands in
  it, a prompt floats above the seller, such as `[F] GUNSMITH`, using `actionKey('interact')`.
  Pressing INTERACT, or clicking the seller, opens the panel.
- **Leaving:** walking onto the ladder or pressing Esc (with no panel open) returns to the
  screen the hideout was opened from (`hideFrom`).
- **Header:** gold and gems at the top right, as in the old shop.

## 2. The sellers' panels

- Opening a panel dims and freezes the room and draws a panel of about 304x150 over it.
- **Panel header:** the seller's face at 2x, their name and job (for example
  `GUNSMITH - WEAPONS FOR GOLD`), and gold and gems.
- **Body:** a list on the left and a detail view on the right, laid out like the old shop:
  the item at 4x, its two `desc` lines, the stat pips and an action button. The purchase
  sparkles, the shake when money is short and the feedback message (`shopMsg`) carry over.
- **Gunsmith:** every weapon. A locked one shows `BUY - N GOLD`. An owned one shows `EQUIP`,
  or `EQUIPPED` (disabled) if it is in hand, and the hint `SEE THE TINKERER TO UPGRADE`.
- **Tinkerer:** every weapon. An owned one shows its LV pips, the current and next damage and
  fire rate (`DMG 80% > 86%`, `RATE 83% > 87%`) and `UPGRADE - N GOLD`, or `MAXED` at
  `UPGRADE_MAX`. A weapon you don't own is greyed out, with the hint
  `BUY IT FROM THE GUNSMITH`.
- **Pet keeper:** the pets, with `MORE SOON` placeholder rows as now. The button reads
  `ADOPT - N GEMS`, `EQUIP` or `UNEQUIP`.
- **Closing:** Esc or the panel's BACK button closes the panel, leaving the hero at the stall.
  While a panel is open the movement keys and INTERACT do nothing.
- **Character-screen shortcut:** clicking a locked weapon on the character screen calls
  `openHideout('character', 'gunsmith', i)`. The hero stands at the gunsmith with the panel
  open on that weapon, and closing the panel returns straight to the character screen.
- The buying logic is unchanged: `buy`, `equip`, `upgradeWeapon`, `buyPet` and `equipPet`.
  Nothing new is saved.

## 3. Code structure

### `sprites.js`

- Three sellers with two idle frames each: Gunsmith (a bearded survivor with a bandolier),
  Tinkerer (goggles and an apron), Pet keeper (a hood and a cloak). The panel header shows
  the top 9 rows of the seller's sprite (the head) at 2x. In this branch a seller "breathes"
  by bobbing 1px; branch 2 adds real idle animations.
- Props: a counter, a gun rack, a workbench with an anvil, a cage, a ladder hatch, a crate,
  sandbags and a lantern. Every colour used must be a `PAL` key.

### `game.js`

- The `shop` state becomes `hideout`. `openShop(from, sel)` becomes
  `openHideout(from, seller, sel)`, where `seller` is null (walk in from the ladder) or a
  seller key (start at that stall with its panel open).
- `BTN.shop` keeps its place in the lobby and reads `HIDEOUT`.
- `SELLERS`: one entry per seller with `key`, `name`, `job`, `spr`, `face`, its spot (`x`,
  `y`), its `zone` rectangle, and its panel's update and draw functions.
- `HIDEOUT_SOLIDS`: rectangles for walls, counters, cages and crates.
- State: `hide` (`x`, `y`, `face`, `walkT`), `hidePanel` (null or a seller key) and
  `hideFrom`.
- `buildHideout()` renders the static room once at load into an offscreen canvas.
  `updateHideout(dt)` handles walking, collisions, zones, INTERACT, Esc and the ladder, or
  hands over to the open panel. `drawHideout()` draws the room, then the sellers, props and
  hero depth-sorted, then the prompt, then the open panel.
- The old shop's code is split into shared helpers for the list rows, the detail view and the
  messages and sparkles. `updateShop`/`drawShop` turn into the gunsmith's and tinkerer's
  panels, and `updatePetShop`/`drawPetShop` into the keeper's.
- A new action in `ACTIONS`: `{ key: 'interact', name: 'INTERACT', def: ['KeyF', 'Enter'] }`.
  Saved bindings without it fall back to the default, as loading already does. The settings
  list must fit a ninth row.
- `devUnlockAll` needs no change: there is no new kind of unlock.

## Testing

A headless Chrome bot (CDP from Node, with a hooked copy of `game.js` in the scratchpad):

- Walk the hero to each seller with real key events, and open each panel with INTERACT.
- Buy a weapon, upgrade it, adopt a pet, and equip and unequip.
- Test Esc on a panel, Esc and the ladder from the room, and the character-screen shortcut
  both ways.
- Play stage 1 through wave 3.
- No console errors. Screenshots of the room and of each panel.

## Docs

- README: rewrite the shop section as the hideout, add INTERACT to the controls table, and
  recapture `media/shop.png` as the hideout at 640x360.
- CLAUDE.md: replace the shop description with the hideout, and add the interact action.
- Bump `?v=` on both script tags.

## Later branches

- **`feat/hideout-life`:** each seller says one of three or four lines in a speech bubble
  when the hero enters their zone. Idle animations: the gunsmith polishes a gun, the tinkerer
  hammers with sparks, the keeper feeds the cages. The lanterns flicker.
- **`feat/hideout-collection`:** the pets you haven't bought flutter in their cages, and a
  pet you've bought leaves its cage empty. The rack behind the gunsmith fills with the weapons
  you own. The equipped pet follows the hero round the room.
