# The tavern hub: a lobby you walk around

Status: built 2026-12-22 (PRs #81, #82 and the armory PR).

## Goal

The lobby stops being a menu. After a title screen, the hero stands in a **tavern** and walks
to what they want:

- a **storyteller** behind the bar on the left, who will tell the game's lore later;
- a **banker** beside the door in the bottom right, which leads down to the hideout;
- a door to the **armory**, a room of its own where the hero swaps weapons, heroes and pets
  and levels up;
- the **stage door** at the top of the tavern: a device beside it picks the stage, then the
  door opens and the hero walks through into the level.

Choices made while brainstorming:

| Question | Choice |
|---|---|
| The armory | A walkable room with stations, not a screen |
| The banker | An NPC beside the bottom-right door, which leads to the hideout |
| The stage device | A panel like the sellers', with today's stage picker and its live chase preview |
| The title and settings | A title screen first: BUGSTORM, the chase scene, ENTER and SETTINGS |
| How to build it | A shared room engine pulled out of the hideout, in three branches |

## Branches

1. `refactor/rooms`: the shared room engine, with no visible change.
2. `feat/tavern`: the title screen and the tavern. The armory door opens today's character screen for now.
3. `feat/armory`: the walkable armory replaces the character screen.

Every branch leaves the game playable and is play-tested to wave 3 or more, as CLAUDE.md asks.

## 1. The room engine (`refactor/rooms`)

The hideout already has everything a room needs, but its names and constants are its own
(`hide`, `HIDE_*`, `SELLERS`, `hidePanel`). This branch moves the parts any room needs
behind a room description, so the tavern and the armory are mostly data and art.

A room is an entry in `ROOMS`, keyed by its `state`:

- `back`, `front`: the pre-rendered layers (built by the room's own builder, as `buildHideout` does now)
- `floor`: the walkable box (`top`, `bottom`, `left`, `right`), for the hero's feet
- `props`: solid footprints with art, depth-sorted with the hero (today's `HIDE_PROPS`)
- `npcs`: who stands where, with `key`, `name`, `job`, `x`, `y`, sprite, interaction zone,
  `lines` for greetings, and the panel it opens (or none)
- `doors`: exits, each a box on the floor and where it leads (`to`, and the spot to arrive at there)
- `starts`: named arrival spots (`ladder`, `bank`, `stage`, ...)
- hooks: `life(dt)` for its idle animation, `drawUnder()`/`drawOver()` for its live parts,
  `panels` for its panel update and draw functions

Shared code, renamed from the hideout's:

- `walker` (was `hide`): the hero's position, facing, step clock and `near`.
- `enterRoom(key, start)`: sets the state, places the hero and the pet, clears the bubble and
  greets no one on arrival.
- `updateRoom(dt)`: walking, the props push-out, the floor clamp, doors, `near`, greetings,
  clicks on NPCs, then the room's `life`.
- `drawRoom()`: back layer, NPCs (bobbing), front layer, depth-sorted props and hero, the pet,
  the room's `drawOver`, then the bubble and prompt.
- `roomInteract()` and `roomEscape()` (were `hideInteract`/`hideEscape`).
- The bubbles, the prompt, the pet that follows, `pushOutRect` and the panel frame
  (`drawSellerPanel`'s header with the face, name, job and wallet).
- `roomClock` (was `hideClock`) runs only while walking, so every room freezes under a panel.

The hideout becomes the first `ROOMS` entry and keeps every look and behaviour it has. Its
29-check regression suite must pass unchanged, apart from renamed globals in the test's
probes.

## 2. The title screen and the tavern (`feat/tavern`)

### The title screen (`state === 'title'`)

- Keeps today's lobby scene: the floor of the furthest unlocked stage scrolling past, its
  bugs chasing the hero, BUGSTORM at the top, and TEST BUILD in the dev build.
- Two buttons: **ENTER**, which walks into the tavern at its front door, and **SETTINGS**.
- SETTINGS and its back button return to the title.
- The page opens here.

### The tavern (`state === 'tavern'`)

A one-screen room, 320x180, in the hideout's style and the Tavern stage's look: dark wood,
warm lamplight, plank floor.

Layout:

- **Back wall (y 0 to about 60).**
  - **Centre: the stage door.** A heavy double door in a stone arch, with a lit sign
    reading STAGES above it.
  - **Beside the door, on the right: the device.** A brass console on a stand with a small
    glowing screen showing the picked stage's number, and a lever.
  - **Further right: the armory door,** under a sign of crossed swords.
  - **Left part:** shelves of bottles behind the bar, with a mounted beetle head.
  - **Centre-left:** a **wanted board** with a poster for each boss. A beaten boss's poster
    gets a red BEATEN stamp, from the same `beaten` set as the trophy case.
- **Left side: the bar.**
  - An L-shaped counter running down the left wall, with taps, mugs and a lantern.
  - The **storyteller** stands behind it: a new 14x18 NPC, an old bartender with a white
    beard and an apron.
- **Bottom right: the bank door,** a door in the right wall with a brass plate reading BANK.
  - The **banker** stands beside it: a new 14x18 NPC with a green visor, a waistcoat and a
    coin purse.
- **Floor.**
  - Round tables with stools, mugs and candles.
  - A keg stack, a hearth on the left wall below the bar's end, a rug in front of it, and a
    sleeping dog by the fire.
- **Front door (bottom edge, centre).** Where the hero comes in from the title screen.
  Walking out of it goes back to the title.
- **Live parts.**
  - The candles and the hearth flicker.
  - The device's screen glows and the lantern sways.
  - The dog's tail thumps now and then.
  - Dust floats in the lamplight, and the corners fall into shadow, as in the hideout.

The NPCs:

- **Storyteller.**
  - Greets the hero on arrival with lines that hint at stories to come ("SIT. THE NIGHT IS
    LONG.", "ASK ME AGAIN WHEN I'VE HAD A DRINK.").
  - INTERACT gets another line, chosen at random. He opens no panel yet; the lore will be a
    later feature.
- **Banker.**
  - Greets the hero with money lines ("YOUR GOLD IS SAFE DOWN THERE.", "MIND THE LADDER.").
  - INTERACT gets another line.
  - His door is the way down.

The doors:

- **Bank door.** Walking into it goes down to the hideout. The hideout's ladder comes back
  up through it, so the hero arrives beside the banker.
- **Armory door.**
  - In this branch it opens today's character screen, and closing that screen returns the
    hero to the tavern in front of the door.
  - A blinking ! hangs over the door while XP is still to show or points are unspent. It
    replaces the old lobby badge.
- **Stage door.**
  - Shut until a stage is picked. Walking into it just bumps.
- **Moving between rooms.** Going through any door fades out and back in, about 0.3 s, so
  the change between rooms reads as walking through.

The stage device:

- **Opening it.** INTERACT at the device (or a click on it) opens the **stage panel**, in the
  same frame as the sellers' panels, with the device as the face.
- **What the panel shows.**
  - A preview window: the stage's floor scrolling past with its bugs chasing the hero, as
    the old lobby showed.
  - The stage's number and name, the boss's name, and a small trophy if it's beaten.
  - Arrows to browse stages.
  - The best score.
- **Locked stages** show LOCKED and "CLEAR STAGE N TO UNLOCK".
- **GO** (or INTERACT, or Enter) closes the panel and starts the door sequence:
  1. The door swings open over about 0.6 s, and bright light spills across the floor.
  2. The hero walks on his own to the door and through it; the keys are ignored meanwhile.
  3. The screen fades, and `startRun` begins the stage.

Returning:

- **LOBBY buttons.** On the pause, game-over and clear screens they're renamed **TAVERN**,
  and they return the hero to the tavern standing just in front of the stage door, with the
  door shut.
- **PLAY AGAIN and NEXT STAGE** still skip the tavern.

Keys:

- INTERACT talks or uses, as in the hideout.
- Esc closes an open panel; otherwise it leaves through the front door to the title screen.
- No new actions are added.

Removed: the lobby buttons (`BTN.play`, `BTN.character`, `BTN.shop`, `BTN.stagePrev`,
`BTN.stageNext`) and `state === 'lobby'`. The chase drawing moves into a function that both
the title screen and the stage panel use.

The dev build marks the title screen TEST BUILD and still unlocks everything.

## 3. The armory (`feat/armory`)

A one-screen room behind the armory door, with stone walls, weapon racks and a training
floor. Four stations, each opening its own panel:

- **The weapon rack (left).**
  - Every owned weapon hangs here, and the equipped one is missing from its pegs.
  - Its panel is today's WEAPONS tab: the grid, the stats of the hovered weapon, equip on
    click.
  - A locked weapon still opens the hideout at the gunsmith on it. Closing that panel comes
    back to the armory.
- **The mirror (centre-left).**
  - A tall mirror that shows the hero's reflection.
  - Its panel is today's HEROES tab: pick, or buy with gold or gems once promoted.
- **The pet perches (centre-right).**
  - Perches with every owned pet dozing.
  - Its panel lists the pets you own, with EQUIP and UNEQUIP buttons. Buying pets stays at
    the Pet keeper.
- **The trainer (right).**
  - A new 14x18 NPC, a scarred drill sergeant, beside a straw training dummy.
  - Its panel is today's STATS tab: the level and XP bar (which fills in any XP still to
    show, as the character screen does now), the stat rows, and PROMOTE at the cap.
  - The ! that used to sit on the lobby button now hangs over the trainer.
  - Entering the armory with XP to show greets you from the trainer: "LET'S SEE WHAT YOU
    LEARNED."

The armory door at the bottom leads back to the tavern. The character screen
(`state === 'character'`) and its tabs go away; their drawing code moves into the station
panels.

## Docs and media

- README.md
  - Rewrite the lobby section as the tavern, and add the armory.
  - Recapture `media/lobby.png` as the tavern and `media/character.png` as the armory.
  - Add the title screen to the screenshots table if it fits.
- CLAUDE.md: describe the room engine, the title screen, the tavern, the stage device and
  door sequence, and the armory, in the same PRs that add them.
- `?v=` bumps in every PR that changes a script.

## Testing

Headless Chrome play-tests, extending the hideout suite (`hide.js`):

- **Room engine.**
  - All 29 hideout checks pass after the refactor.
- **Tavern.**
  - ENTER from the title puts the hero in the tavern.
  - The front door and Esc go back to the title.
  - Each NPC greets you once on arrival.
  - INTERACT at the storyteller and the banker gives a line.
  - The bank door leads to the hideout, and the ladder returns beside the banker.
  - The armory door opens the loadout.
  - The device opens the stage panel. A locked stage won't start. GO opens the door, walks
    the hero through and starts the picked stage.
  - The TAVERN buttons return to the tavern in front of the stage door.
  - Props and walls are solid.
  - A run reaches wave 4.
- **Armory.**
  - Each station opens its panel.
  - Equipping a weapon, a hero and a pet works and is saved.
  - Stat points and promotion work.
  - A locked weapon opens the gunsmith and comes back.
  - The XP fill plays at the trainer.
- **All.**
  - No console errors.
