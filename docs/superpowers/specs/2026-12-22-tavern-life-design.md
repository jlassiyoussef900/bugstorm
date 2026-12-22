# Tavern life

Status: built 2026-12-22 on `feat/tavern-life`.

Give the tavern a vibe: regulars drinking and talking, more tables, ambient sound.

## Decisions

- **Patrons: fellow bug hunters.** Hunters in the hero's armour in other colours (green, orange, blue, red, purple) and three locals: a farmer in a straw hat, an old sailor, and a hooded stranger with glowing eyes who sits alone and says little (a hook for the storyteller's lore later).
- **Talk: bubbles plus a soft murmur.** No music.
- **The server stays.** A barmaid walks a loop with a tray.

## Layout

- Four tables with a stool at each end, two on each side of a clear centre aisle from the front door to the stage door. They replace the two old ones.
- Seating: hunters at two tables, the farmer and the sailor at one, and the stranger alone at the last.
- A purple hunter leans on the bar and chats with the storyteller.
- The banker, the bank door, the device, the armory door and the storyteller all stay reachable.

## Behaviour

- **Conversations.** Each table, and the bar, runs short back-and-forths in bubbles about the stages.
  - At most two groups talk at once, one per row, so bubbles don't overlap.
  - Some conversations play only before a stage's boss is beaten, others only after.
  - Lines can be a laugh (both shake) or a toast (both raise their mugs, a clink and a spark).
- **Patrons.** They sip now and then, and the speaker bobs while their line types out.
- **Tables as NPCs.** Walk up to a table and the patrons turn to the hero and greet him.
  - Newcomers are "FRESH MEAT".
  - Once a boss is beaten, the hunters name the latest one.
  - The table hushes its own talk meanwhile.
- **The server.** She loops bar → each table → bar.
  - She fills her tray at the bar and refills mugs at each table.
  - She waits while the hero is in her way and is never solid.
  - She can be talked to.
- **Sound.** All synthesized through `tone`, so it respects volume and mute:
  - a quiet murmur
  - talk blips in each talker's voice, louder up close
  - laugh blips
  - the toast clink
  - the hearth crackling near it
- **Freezing.** Everything runs in the room's `life` hook, so it freezes and goes silent under a panel and during the door walk.

## Testing

A new crowd suite in headless Chrome checks that:
- conversations run, never more than two at once and never two in the same row
- the murmur plays
- the server does her round, waits for the hero and is not solid
- the lines change with progress
- the tables greet the hero and F gets another line
- everything freezes and goes quiet under the device's panel
- the tables are solid
- every door, the banker, the storyteller and the aisle are reachable

The existing tavern, armory, hideout and life suites still pass.
