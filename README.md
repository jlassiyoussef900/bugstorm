# BUGSTORM

A top-down, wave-based arena shooter in pixel art. Bugs pour in from every edge of the screen, and you survive for as long as you can.

<p align="center">
  <a href="https://jlassiyoussef900.github.io/bugstorm/"><img src="media/hero-run.gif" width="75" height="75" alt="The BUGSTORM hero running"></a>
</p>
<h3 align="center"><a href="https://jlassiyoussef900.github.io/bugstorm/">▶ Play BUGSTORM in your browser</a></h3>
<p align="center">No download or install needed. It runs on any desktop browser with a mouse and keyboard.</p>

![BUGSTORM gameplay: the player fights off a swarm of bugs in the Deep Forest](media/gameplay.webp)

| The tavern | A stage 1 swarm |
|---|---|
| ![The tavern by lamplight: the Ranger at a table between two hunters, one of them talking in the dialogue box with a portrait beside the words](media/lobby.png) | ![The Hive: bugs closing in over a floor of wax cells, between glowing honey pools](media/gameplay.png) |
| **Stage 1 boss: the Hive Queen** | **Stage 2 boss: the Spore King** |
| ![The Hive Queen firing a ring of acid](media/hive-queen.png) | ![The Spore King scattering spores over the mossy stones of the Toxic Mire](media/spore-king.png) |
| **Stage 4: Coral Beach** | **Stage 4 boss: the King Crab** |
| ![Coral Beach: a rogue wave rushes up the sand past crabs, jellyfish, a sandworm and fire ants](media/coral-beach.png) | ![The King Crab firing fans of bubbles at the hero](media/king-crab.png) |

It is plain browser JavaScript with no dependencies and no build step: pixel art drawn on a 2D canvas, then lit on the GPU with WebGL2.

## Play

- **Online:** [jlassiyoussef900.github.io/bugstorm/](https://jlassiyoussef900.github.io/bugstorm/). It always runs the latest version on `main`.
- **Locally:** download or clone the repository and open `index.html` in a browser. It runs straight from the file system, so you don't need a server.

The game opens on the title screen: press **ENTER** to walk into the tavern, or **SETTINGS** to see the controls and change them and the volume.

The **tavern** is your base between runs: a big, dim, lamp-lit hall, bigger than the screen, so the view follows you as you walk around it with the movement keys. When you're close to someone with something to say, a small bubble of dots hangs over them. Press **F** (or Enter) to talk or use things. Talking opens a box at the bottom of the screen with their portrait, and their words appear letter by letter in their own babbling voice. Press **F** again (or click) to finish a line or go on, and Esc or walking away to stop:

- **The stage door**, at the top, opens with the brass **device** beside it. Use the device to pick a stage: a window shows the stage's floor with its bugs chasing your hero, along with its boss (and its trophy, once you've beaten it). Browse with the arrows or the left and right keys. Press **GO** and the door swings open, light pours out, and your hero walks through into the stage.
- **The storyteller** tends the long bar on the left. He has tales for another night.
- **The cook** works behind the **kitchen hatch** beside the bar, stirring the stew pot while steam rolls out. Plates wait on the hatch for the server.
- **The banker** keeps the **BANK** door in the right wall, which leads down to the hideout and its shops.
- **The ARMORY** door, under the balcony on the right, leads to the armory, where you change your loadout (see The armory). A blinking **!** beside the door means you have new XP or unspent points.
- The **WANTED** board has a poster for each boss, stamped once you've beaten it.
- **The balcony** runs along the back wall, up a flight of stairs, with a few drinkers leaning on its rail.
- **The bard** plays his lute on a little stage in the bottom-left corner. You hear his tune as you get close.
- **The games corner**, bottom right, has a darts player, two card players and a pair of arm wrestlers. Talk to any of them.
- **The regulars** fill six tables: fellow bug hunters, old veterans, trappers, a farmer, an old sailor and a hooded stranger who sits alone. Another hunter leans on the bar. They chat among themselves, sip, laugh and raise their mugs. Talk to a table and one of them greets you; talk again and they tell one of their war stories about the stages, taking turns. What they say changes as you beat bosses, and once you've beaten one, they know who you are.
- **The server** picks up plates at the kitchen hatch and carries her tray round the tables, refilling mugs. She waits if you're in her way, and you can talk to her too.

The room is full of the hum of a crowd talking, a little louder by the tables. Laughter breaks out at the tables, mugs clink at every toast, darts thunk into the board and the hearth crackles as you pass. The crowd quiets while a panel is open and fades out when you leave.

Walk out through the front door at the bottom (or press Esc) to go back to the title screen.

## Controls

These are the default keys. Every keyboard action has two key slots that you can change in **SETTINGS**: click a slot and press the new key (Esc cancels, Delete clears the slot). A key can only do one thing, so binding it moves it off its old action. **RESET KEYS** restores these defaults. The mouse buttons and Esc can't be changed.

| Input | Action |
|---|---|
| Arrow keys / WASD | Move |
| Mouse | Aim |
| Left click (hold) | Shoot |
| Space / Shift / Right click | Skill (the Ranger's dash, the Grenadier's grenade, the Swordsman's sword wave) |
| Q / E | Ultimate (the Ranger's lock-on, the Grenadier's big rocket, the Swordsman's shadow storm) |
| F / Enter | Talk to someone or use something in the tavern and the hideout |
| P / Esc | Pause (resume or return to the tavern) |
| M | Mute |

**SETTINGS** also has a volume control in 10% steps, a sound on/off switch and a **GRAPHICS** button:

- **HIGH** has it all: every shot, blast and flame lights the arena and throws soft shadows, water ripples and glints, fog drifts, and explosions bend the air.
- **LOW** drops the shadows and lowers the light's detail, for slower computers.
- **CLASSIC** is the plain pixel art without the lighting. It's also what you get on a browser without WebGL2.

The game starts on HIGH and steps down by itself if it can't keep up, unless you've picked a setting. Your keys, audio and graphics settings are saved.

The game also pauses when the window loses focus.

## How it plays

- The top of the screen shows your hearts, the stage with a dot for each of its waves (the red diamond is the boss), and your score, gold and gems.
- The arena is bigger than the screen. The camera follows you and stops at the walls.
- You start with 2 hearts, and can earn more by leveling up. Touching a bug costs one, gives you a moment of invulnerability and knocks nearby bugs back.
- You play as the **Ranger** to begin with. Two more heroes, the **Grenadier** and the **Swordsman**, can be unlocked later (see Heroes). Each hero has a skill and an ultimate.
- **Dash** (Ranger's skill): a quick burst of speed (about 55 pixels) toward the way you're moving, or toward the mouse if you're standing still. Nothing can hurt you mid-dash, so you can dash through bugs, acid and spores. It recharges in 2.2 s. The slot in the bottom-left corner shows the cooldown and lights up when it's ready.
- **Lock-on** (Ranger's ultimate): every bug you kill charges the meter beside the dash slot by its point value, so 300 points' worth fills it. When it flashes **READY**, press Q. For 6 seconds your hero locks onto the nearest bug on screen, aims and fires by himself, twice as fast as normal (on top of rapid fire), while you focus on moving and dashing. Red brackets mark the target and a yellow ring pulses around you. Kills during lock-on don't charge the next one, and the charge resets each run.
- The game is played stage by stage. Each stage has 10 waves, and the 10th is the stage boss. Beat it to clear the stage and unlock the next one, then choose **NEXT STAGE** or go back to the tavern. At the tavern's stage device you can pick any unlocked stage. Each stage starts with full hearts.
- Each wave is bigger than the last, bugs spawn faster and move a little quicker, up to a quarter faster than their base speed, so you can still outrun most of them. A wave ends when every bug is dead. Later stages start harder.
- **Obstacles:** each arena has solid blocks in a fixed layout: stone, tree stumps and logs, sandcastle walls and rocks, or the Tavern's bar counters, tables, benches and kegs. Neither you nor the bugs can walk through them, so they break up your escape routes. They also block bullets, railgun beams and enemy acid, so you can take cover behind them, but so can the bugs. Bugs steer round a block when they bump into it, and a charging Hive Queen that slams into one is stunned as if she hit the wall. The Spore King's lobbed globs, the Spider Matriarch's web balls and her leap all go over them, and so do the flying bugs: Moths, Jellyfish and Barflies.
- **Hive hazards** (The Hive):
  - **Honey pools** are four sticky amber puddles that slow you to about half speed, like the Mire's sludge. A dash crosses at full speed.
  - **Egg sacs** are four clusters of pale eggs. While a wave is still pouring in, each sac now and then swells, wobbles and flashes white for about a second and a half, then hatches 2 runners. Shoot or slash a sac (4 health) to destroy it first, for 5 points. A hatched or destroyed sac leaves a broken husk that grows back after 14 s. Sacs never hatch between waves or during the boss fight, and you can't walk through them.
- **Toxic hazards** (Toxic Mire only):
  - **Sludge pits** are four pools of bubbling green muck. Wading through one slows you to about half speed, but a dash crosses at full speed.
  - **Gas vents** are four glowing cracks in the floor. Every 5 to 9 seconds a vent bubbles and flashes a dotted ring for about a second, then erupts in a toxic cloud. The cloud costs you a heart if you're inside it, and deals 2 damage to every bug caught in it, so luring a swarm over a vent pays off.
- **Forest hazards** (Deep Forest only):
  - **Spider webs** are six big webs strung across the forest floor. Walking through one slows you to under half speed, but a dash tears straight through.
  - **Falling branches** crash down from the canopy every 3 to 6 seconds while a wave is on, always somewhere near you. A shadow grows on the ground for about a second and a half, then an orange dotted ring blinks round it, and the branch drops. It costs you a heart if you're under it, and deals 4 damage to every bug it lands on, so lead a swarm under one.
- **Beach hazards** (Coral Beach only):
  - **The sea** washes along the top of the arena. Wading in its shallows slows you a little, but a dash crosses at full speed.
  - **Tide pools** are five clear blue pools in the sand that slow you to about half speed, like the Mire's sludge.
  - **Rogue waves** roll in every 9 to 14 seconds while a wave is on. A swell rises out at sea and a dotted line with arrows blinks across the beach for almost 2 seconds, turning red just before the wave breaks, to show how far up the water will come. Then the water rushes up the beach to that line. It costs you a heart and shoves you up the beach if it catches you above the line, and deals 3 damage to every bug on the ground it washes over, so let it clean up a swarm by the shore. Dash through it at the last moment and it can't hurt you.
- **Tavern hazards** (The Tavern only):
  - **Falling beer mugs** tumble off the shelves every 2 to 4 seconds while a wave is on, always somewhere near you. A shadow grows on the floor and an orange dotted ring blinks round it, then the mug drops. It costs you a heart if you're under it and deals 4 damage to every bug it lands on.
  - **Broken glass**: every mug shatters into a patch of glinting shards that costs you a heart if you step in it. The glass blinks and is swept away after 9 seconds. A dash crosses it safely.
  - **Drops of strong drink** fall near you every 2.5 to 4.5 seconds, each marked by a wide blinking amber ring for about a second. If you're inside the ring when it lands, it splashes yellow drink all over your screen, which trickles down and fades over a couple of seconds, and you're **drunk** for 3.5 seconds: your movement keys (and your dash) go the opposite way, the screen swims with double vision, and stars spin round your head. Aiming and shooting still work as normal. Step out of the ring or dash through the drop to stay sober. Every drop also leaves a **puddle** of drink that lasts 5 seconds, shrinking as it dries: step in one and you get the same splash and the same 3.5 seconds of flipped controls.
- **Barrels** drop into the arena at random spots during a run, one every 5 to 9 seconds, up to 4 at a time. You can't walk through them, but any weapon breaks them (3 hits with the blaster). A broken barrel drops a power-up orb (40%), a heal (25%, only while you're hurt; otherwise you get a power-up instead) or nothing (35%). Walk over an orb to collect it before it blinks out. Bugs don't drop orbs.
- Bugs drop gold coins: small bugs sometimes, tough ones more often and more of them (the bug table below lists each one's drop), and bosses a big pile. Get close and coins fly to you. Your gold is kept between runs. It's shown in the top-right corner during a run and in the hideout, where you spend it on weapons and upgrades, and the game-over screen shows what you earned that run.
- Every run earns experience (XP), and the further you get, the more you earn. Each wave you survive is worth more than the last, and later stages pay more per wave. Clearing a stage adds a bonus of 100 XP times the stage number, so clearing stage 2 is worth 200. You still keep the XP from a run you die in or leave from the pause menu.
- Your level and XP bar are with the **Trainer** in the armory. After a run, a blinking **!** beside the tavern's armory door (and over the Trainer) means you have new XP or unspent stat points. Talk to him and the XP you earned fills into the bar, and **LEVEL UP!** flashes when you reach a new level. Level 2 takes 100 XP, and each level after that needs 50 more than the one before. The level cap starts at 10: once you reach it, XP stops counting until you promote your hero (see Leveling up).
- Very rarely a bug drops a **gem** instead, with a chime and a cyan flash. Gems hover and twinkle on the floor and wait 20 s before vanishing. Grab them! They're a second, rare currency that buys **pets** from the pet keeper in the hideout. Each boss always drops a few. Your gems show under your gold during a run and in the hideout, and the end-of-run screens show how many you found.
- Your best score (shown when a run ends), gold, gems, XP, stat points, promotions, heroes, weapons and their upgrades, pets, keys and audio settings are saved in the browser.
- When you die, choose **PLAY AGAIN** or go back to the **TAVERN**.

| Orb | Effect |
|---|---|
| Green cross | Restores 1 heart. Barrels only drop it while you're hurt |
| Yellow bolt | Rapid fire: shoot twice as fast for 8 s |
| Purple fan | Triple shot: fires 3 at once for 8 s (3 extra pellets for the shotgun, a wider and longer swing for the sword) |
| Blue arrows | Speed: move 40% faster for 8 s |

Power-ups stack. Collecting one you already have adds 8 more seconds, and its timer bar is shown under your hearts.

### Leveling up

Your hero starts out weak. Every level after the first gives you a stat point. Spend points with the **Trainer** in the armory. Click **+** next to a stat to raise it by one rank. Each stat goes up to rank 5, and changes take effect from your next run.

| Stat | Rank 0 (start) | Each rank | Rank 5 |
|---|---|---|---|
| Hearts | 2 hearts | +1 heart | 7 hearts |
| Fire rate | 83% attack speed | a little faster | 125% |
| Cooldowns | 2.9 s dash, 390 charge for lock-on | -10% | 1.8 s dash, 240 charge |
| Damage | 100% | +10% | 150%, for every weapon |

### Heroes

The **mirror** in the armory lists the heroes. Each has his own look: the **Ranger** is a scout in a green hood with a goggle strip, a red scope lens and a long scarf that trails as he runs; the **Grenadier** is a wide demolitions man in orange plate with tinted goggles, a bandolier of grenades and an ammo pack; the **Swordsman** is a lean knight in blue steel with a red plume, a gold visor slit, a red sash and a cape that swings with his stride. Click a hero you own to play as them. Your level, stats, weapons and pet are shared by every hero, and your choice is saved.

| Hero | Skill (Space) | Ultimate (Q) | How to get |
|---|---|---|---|
| Ranger (green) | **Dash**: a burst of speed you can't be hurt during. 2.2 s cooldown. | **Lock-on**: 6 s of automatic, double-speed fire at the nearest bug. | Yours from the start |
| Grenadier (orange) | **Grenade**: lobbed at the cursor (up to about 120 pixels away), it bursts on landing for 3 damage to every bug within 22 pixels. A blinking ring shows where it will land. 3 s cooldown. | **Big rocket**: a huge rocket fired where you aim. It blows up on the first bug, block or barrel it hits, or after about 230 pixels, for 14 damage to everything within 56 pixels. | Unlocks after your first promotion; then **2000 gold** or **30 gems** |
| Swordsman (blue) | **Sword wave**: a crescent of energy flies where you aim, about 115 pixels. It passes through bugs, dealing 5 damage to every one it touches, slices enemy shots out of the air and breaks barrels and egg sacs. Blocks and walls stop it. 2.4 s cooldown. | **Shadow storm**: time stops. The screen darkens, a violet ring marks a wide circle (110 pixels) round you, and your hero vanishes to cut down every bug inside it one after another, leaving a glowing slash on each, until they all fall at once. A boss isn't killed outright, but loses a quarter of its health. Nothing moves while it plays, you included, and you can't be hurt. | Unlocks after your second promotion; then **3500 gold** or **50 gems** |

The Grenadier has no dash, so use the grenade to clear a path instead. Both of his abilities scale with your DAMAGE stat and a damage pet, but not with your weapon's upgrades. COOLDOWNS shortens the grenade's cooldown and lowers the charge his big rocket needs, the same way it does for the Ranger's abilities. The big rocket charges like lock-on, 300 points' worth of kills.

The Swordsman has no dash either: the sword wave is his answer to a crowd in front of him, and Shadow Storm wipes out a whole swarm around him, so save it until you're surrounded. The sword wave scales with DAMAGE and a damage pet, like the Grenadier's abilities, and COOLDOWNS shortens its cooldown and the storm's charge, which is 300 points' worth of kills like the others.

### Promotion

At the level cap, XP stops counting. To keep leveling, promote your hero with gold, using the **PROMOTE** button at the bottom of the Trainer's panel:

| Promotion | Cost | New level cap |
|---|---|---|
| First | 500 gold | 15 |
| Second | 1,200 gold | 20 |

Level 20 is the highest. It gives 19 points, one short of maxing all four stats, so you still have to choose.

### Weapons

You start with the Blaster. Spend your gold in the **HIDEOUT**, a cozy underground bunker down through the banker's door in the tavern: string lights along the beams, roots in the earth walls, and a crackling fire with a kettle on it beside a rug, an armchair and a table with steaming mugs. Past the stalls the bunker opens out: the banker's **vault** stands ajar in the back wall on a heap of gold (and the more gold you carry, the bigger the piles on the floor in front of it), a hunter snores in a bunk, an underground spring drips under glowing mushrooms, and there's a workbench under a lamp and a corner of stores. A glass trophy case by the fire keeps a trophy for every boss you've beaten: the Hive Queen's crown, a Spore King cap, a Matriarch fang, a King Crab claw and the Brewmaster's tankard. Bosses you haven't beaten yet show as empty slots with a question mark. Walk around it with the movement keys, step up to a seller's counter and press **F** (or Enter), or click the seller, to see what they have:

- The **Gunsmith** sells weapons for gold. Click a weapon to see its description and its damage, fire rate, range and crowd-control ratings, then press **BUY** (it's equipped straight away) or **EQUIP** for one you already own.
- The **Tinkerer** upgrades the weapons you own (see below).
- The **Pet keeper** sells pets for gems (see Pets).

The sellers keep busy while you shop: the Gunsmith polishes a shotgun and holds it up to the light, the Tinkerer hammers sparks off his anvil, and the Pet keeper tosses seed into the cages. Each one has a word for you before opening shop, the first time you talk to them on a visit. The weapons you own hang on the rack behind the Gunsmith (all but the one in your hands), the pets you haven't adopted yet flutter in locked cages behind the Pet keeper, and your own pet follows you around the room, flying out of its cage when you pick it. Press **BACK** or Esc to step away from a seller, and climb the ladder in the corner (or press Esc) to go back to the tavern.

Weapons start out weak, at 80% of the damage below and 83% of their fire rate. Each weapon you own can be **UPGRADED** 5 times by the Tinkerer, for 50, 80, 120, 180 and 250 gold. Each upgrade adds 6% damage and makes it fire a little faster. A fully upgraded weapon (shown as **+5**) does 110% damage at 105% fire rate. Your hero's stats and pet stack on top. The Tinkerer shows a weapon's current damage and fire rate next to what the next upgrade gives, and its upgrades are saved.

### The armory

Through the tavern's **ARMORY** door is a torch-lit stone hall, bigger than the screen, where you change your loadout. Walk up to a station along the back wall and press **F** (or click it):

- **The weapon rack** holds every weapon you own except the one in your hands. Its panel is a grid of every weapon: click one you own to equip it, or click a locked one to jump to it at the Gunsmith (closing the Gunsmith's panel brings you back to the rack). Hover over a weapon to compare its ratings.
- **The mirror** shows your reflection as you walk past. Use it to switch heroes or buy new ones (see Heroes).
- **The pet perches** are where the pets you own doze while you're out. Click a pet to take it along, or click the one with you to leave it home.
- **The Trainer** stands by his straw dummy, jabbing it now and then. Talk to him to watch new XP fill in, spend stat points and promote your hero (see Leveling up). A blinking **!** hangs by him when you have something to show him.

Every panel shows your hero with the equipped weapon and pet, your level and XP, and your abilities. Your choices are saved.

The rest of the hall is busy with other hunters: a marksman fires at targets down the **shooting range** behind its fence, two hunters spar with wooden swords in the **roped ring**, the **Captain** leans over a map of the stages on his war table, and a hunter rests on a bench. Talk to them with **F**. Braziers and torches light the room. Walk out through the door at the bottom (or press Esc) to go back to the tavern.

| The hideout | The armory |
|---|---|
| ![The hideout: string lights, the sellers behind their bannered counters, the banker's vault ajar on its gold, a crackling fire pit, a rug with an armchair, and the trophy case](media/shop.png) | ![The armory: the mirror and the pet perches along the torch-lit stone wall, the Trainer by his dummy, and the Captain at his war table](media/character.png) |

| Weapon | Price | Damage (at 100%) | Fire rate | How it works |
|---|---|---|---|---|
| Blaster | free | 1 per shot | very fast | The starting gun: a steady stream of bullets |
| SMG | 100 | 0.5 per shot | fastest | More than twice the blaster's fire rate at half the damage, with a looser spread and a shorter range. Melts swarms of small bugs |
| Shotgun | 120 | 1 per pellet, 6 pellets | slow | Fans 6 pellets that only reach a short way. Brutal up close |
| Sword | 150 | 2 per bug | fast | A melee swing that hits every bug in an arc in front of you and knocks them back hard. It also slices enemy acid and spores out of the air |
| Rockets | 250 | 4 in a blast | slow | Explodes on the first bug it hits, or at the wall, hurting and throwing back everything nearby |
| Railgun | 300 | 4 per bug | slow | An instant beam that pierces every bug in a line, up to the wall |
| Flamer | 350 | 0.25 per puff, then 0.5 every half second while burning | a constant stream | A short, roaring cone of fire that passes through every bug in front of you. Each bug it touches catches fire and keeps burning for 2.5 s after it leaves the flames. Catching fire again restarts the burn. Blocks and walls stop the flames, and a bug that burrows or leaps away puts its fire out |
| Heavy MG | 400 | 1.2 per shot | fast, once spun up | Big, hard-hitting rounds that punch through one bug into the one behind it and knock bugs back hard. It starts slow and spins up to full speed over a second of holding the trigger, then winds down when you let go |

| Bug | Health | Speed | Appears from | Points | Gold | Gem chance |
|---|---|---|---|---|---|---|
| Grunt | 2 | medium | stage 1, wave 1 | 10 | 30% chance of 1 | 0.6% |
| Runner | 1 | fast | stage 1, wave 2 | 15 | 40% chance of 1 | 0.8% |
| Brute | 6 | slow | stage 1, wave 4 | 40 | 3 to 5 | 4% |
| Spitter | 3 | medium | stage 2, wave 1 | 25 | 50% chance of 1 to 2 | 2.5% |
| Hopper | 3 | slow, then leaps | stage 2, wave 1 | 30 | 50% chance of 1 to 2 | 2% |
| Bloater | 5 | very slow | stage 2, wave 3 | 35 | 70% chance of 1 to 3 | 3% |
| Spiderling | 1 | very fast, in bursts | stage 3, wave 1 | 10 | 25% chance of 1 | 0.5% |
| Moth | 2 | medium, then dives | stage 3, wave 1 | 25 | 50% chance of 1 to 2 | 2% |
| Beetle | 8 | slow, then charges | stage 3, wave 3 | 45 | 80% chance of 2 to 4 | 3.5% |
| Mantis | 4 | medium, then lunges | stage 3, wave 4 | 35 | 60% chance of 1 to 2 | 2.5% |
| Fire Ant | 2 | fast, in packs | stage 4, wave 1 | 8 | 20% chance of 1 | 0.4% |
| Crab | 6 | medium, sideways, then snaps | stage 4, wave 1 | 30 | 60% chance of 1 to 3 | 2.5% |
| Jellyfish | 3 | slow, in pulses | stage 4, wave 2 | 30 | 50% chance of 1 to 2 | 2.5% |
| Sandworm | 5 | medium, underground | stage 4, wave 3 | 35 | 60% chance of 1 to 2 | 3% |
| Cockroach | 2 | fast, in packs | stage 5, wave 1 | 10 | 25% chance of 1 | 0.5% |
| Barfly | 2 | medium, in drunken loops | stage 5, wave 1 | 20 | 40% chance of 1 to 2 | 2% |
| Ale Slug | 9 | very slow | stage 5, wave 2 | 35 | 70% chance of 1 to 3 | 3% |
| Tapster Weevil | 4 | slow, keeps its distance | stage 5, wave 3 | 35 | 60% chance of 1 to 2 | 3% |

The **Spitter** keeps its distance, circling you, and spits an aimed glob of acid every few seconds. It blinks just before it fires, so watch for the flash and sidestep.

The **Hopper** walks in until it's close, then crouches, blinks and leaps at the spot where you were standing. Move as it takes off and it lands where you used to be.

The **Bloater** is a slow, tough toxic sac. When it dies it bursts into a small toxic puddle that hurts if you stand in it, for 3.5 s. Don't finish one off right next to you.

Every stage has only its own bugs: Grunts, Runners and Brutes live in the Hive and nowhere else. The Toxic Mire has Spitters, Hoppers and Bloaters.

The Deep Forest has four bugs of its own:

- **Spiderlings** come in packs of three. They skitter in short, fast bursts, each a little off line, with a pause between them, so they're hard to lead.
- The **Moth** flies, so it flutters straight over stumps and logs. It circles you for a moment, blinks, then dives through the spot where you're standing.
- The **Beetle** is armoured and slow until it gets close. Then it paws the ground, blinking, while an orange dotted line shows which way it faces, and charges. If the charge ends against a stump, a log or the wall, the beetle is stunned for a moment and takes **double damage**, so lure it into the woodwork.
- The **Mantis** is camouflaged: it's almost invisible until it's within about 60 pixels. Up close it raises its scythes, blinks and lunges a short way at you.

Coral Beach has four bugs of its own:

- **Fire Ants** march in packs of four. Each is weak, but a pack closes in fast.
- The **Crab** scuttles sideways, so it comes at you in zigzags that are hard to lead. Once it's close it raises its claws, blinks and snaps forward a short way. It's tough and hard to knock back.
- The **Jellyfish** floats, so it drifts over walls, rocks and rogue waves alike. It swims at you in slow pulses but keeps a little distance, and every few seconds it glows, blinking, and lets go a ring of six stingers.
- The **Sandworm** tunnels under the sand, where nothing can hit it. All you see is a moving mound of sand. When it reaches you, or after a few seconds of digging, it stops, an orange dotted ring blinks round the mound, and it bursts up, costing you a heart if you're inside the ring. Then it stays up for about 2 seconds, open to fire, before it dives again.

The Tavern has four bugs of its own:

- **Cockroaches** scuttle in packs of three, quick but a little slower than you, so you can outrun a pack.
- The **Barfly** flies, so it buzzes straight over tables and kegs. It lurches at you in wide, drunken loops that are hard to track.
- The **Ale Slug** is slow and very tough, and leaves a trail of spilt beer behind it that dries up after 4 seconds. Step in the trail and you're drunk for a moment, with your controls flipped. A dash crosses it safely.
- The **Tapster Weevil** keeps its distance and circles you. Every few seconds it blinks and throws a beer mug in a high arc at the spot where you're standing. The mug's shadow grows where it will land, and it shatters there like a falling mug: a heart if you're under it, damage to bugs, and broken glass left behind.

### Pets

Pets are bought with gems from the **Pet keeper** in the hideout. You can have one pet out at a time: it flies at your hero's shoulder during runs and in the tavern, hideout and armory. At the keeper, **EQUIP** swaps pets and **UNEQUIP** sends yours home; the armory's perches do the same. Pets and your choice are saved.

| Pet | Price | Effect |
|---|---|---|
| Firefly | 5 gems | +25% damage for every weapon, on top of your Damage stat |
| Spark Wasp | 10 gems | Your ultimate charges 50% faster: every kill fills its meter by one and a half times the bug's points |
| Reaper Moth | 15 gems | Executes any bug your hits leave at or below 10% of its health (but not bosses), with a red strike line from the moth |
| Medic Ladybug | 20 gems | Heals 1 heart each time you clear a wave, if you're hurt |

### Stages

Each stage has its own atmosphere. In the Hive, golden pollen drifts down through slow shafts of light, and the edges of the screen glow a warm amber. The Toxic Mire is wrapped in drifting banks of green fog, glowing spores rise from the swamp, the air pulses with a faint sickly green, and the edges of the screen fade to a toxic green. In the Deep Forest, sunbeams slant through the canopy, patches of leaf shade sway overhead, autumn leaves flutter down and fireflies blink in the gloom. On Coral Beach the sun beats down in a warm glare with slanted rays, the shadows of gulls glide over the sand, grains of sand and flecks of spray blow along the beach, and the sea glints and laps at the shore. The Tavern is dim and smoky, lit in flickering warm pools under its lanterns, with dust twinkling as it drifts through the lamplight.

| Stage | Arena | Boss |
|---|---|---|
| 1. The Hive | Dark blue tiles and 10 purple stone pillars and walls, with sticky honey pools and egg sacs that hatch runners | Hive Queen |
| 2. Toxic Mire | Swampy green tiles crowded with 14 mossy blocks, with slowing sludge pits and erupting gas vents. Spitters, Hoppers and Bloaters live here | Spore King |
| 3. Deep Forest | A grassy woodland floor with flowers and fallen leaves, scattered with 20 tree stumps and fallen logs, with slowing spider webs and branches that crash down from the canopy. Spiderlings, Moths, Beetles and Mantises live here. The hardest stage yet: its first waves are almost as tough as the Mire's last ones | Spider Matriarch |
| 4. Coral Beach | Warm sand strewn with shells, starfish and seaweed, with 13 sandcastle walls and barnacled rocks. The sea runs along the top, with slowing shallows and rogue waves that rush up the beach, and tide pools dot the sand. Fire Ants, Crabs, Jellyfish and Sandworms live here. It starts where the Forest leaves off | King Crab |
| 5. The Tavern | Worn wooden floorboards round a big red rug, with two long bar counters lined with bottles, tables with mugs and candles, benches and kegs. Beer mugs fall and shatter into broken glass, and drops of strong drink leave you drunk with your controls flipped. Cockroaches, Barflies, Ale Slugs and Tapster Weevils live here. The hardest stage: it starts where the Beach leaves off | Brewmaster |

### Stage 1 boss: the Hive Queen

Wave 10 of each stage brings its boss instead of a swarm, with a health bar at the top of the screen. The Hive Queen rules stage 1. She has 225 health and cycles between:

- **Acid ring:** a ring of projectiles fired in all directions.
- **Charge:** a red dotted line marks where she'll rush.
- **Brood call:** she summons grunts and runners around her.
- **Stinger halo:** a ring of yellow stingers appears round her and circles her, hurting you if you touch it. After a moment she flings them at you one after another, each aimed at where you are right then, so keep moving sideways. The sword can cut stingers out of the halo.

She blinks before each ability. Below half health she turns red, gets faster, fires double rings and grows a bigger halo that she empties faster. Beating her is worth 500 points, 20 to 25 gold and 2 to 3 gems, and clears the stage.

### Stage 2 boss: the Spore King

A giant toadstool beetle that rules the Toxic Mire. It has 345 health, much more than the Queen, and fights very differently:

- **Spore spiral:** a rotating stream of spores. Keep moving around it to slip between them.
- **Toxic lobs:** globs arc through the air toward you. Dotted green circles show where they'll land, and each leaves a **toxic pool** that hurts while you stand in it for a few seconds.
- **Burrow:** it sinks underground, where bullets can't reach it, and an orange marker hunts you. When the marker turns red it has locked, so get out before the King erupts with a ring of spores.
- **Fungal fissure:** it stamps and three lines of cracks race across the ground toward you in a fan, each crack bursting into a mushroom a moment after it opens. Step out of the lines' path, or between them, before the mushrooms reach you. A line stops at a wall or a block.

Below half health its cap turns orange and it gets faster, with a two-armed spiral, more globs and five fissure lines. Beating it is worth 800 points, 30 to 35 gold and 3 to 4 gems.

### Stage 3 boss: the Spider Matriarch

A huge spider with a red hourglass on her back rules the Deep Forest. She has 480 health and five attacks:

- **Web balls:** she lobs balls of silk at you. Dotted white circles show where they'll land: one right on you and the rest around you. Each spreads into a sticky web that slows you like the forest's own webs, for 7 seconds.
- **Venom volley:** three quick fans of venom aimed at you. Slip out sideways, or slash them with the sword.
- **Brood:** she calls a swarm of spiderlings around her.
- **Leap:** she springs into the canopy, out of reach of your shots, and comes down where you were standing. A red dotted ring marks the spot and blinks faster as she falls. The landing costs you a heart if you're still in the ring, and throws out a ring of venom.
- **Silk reel:** she spits a strand of silk at you, trailing a thread back to her. If it catches you, she reels you in, dragging you toward her even while you run, and bites for a heart when you get close. Sidestep the strand, slash it with the sword, or use your skill (dash, grenade or slash wave) to snap the silk and break free.

Below half health she turns blood red, her hourglass glows yellow, and she gets faster, with more web balls, wider volleys, bigger broods, a denser venom ring, and a fan of venom after every bite. Beating her is worth 1,200 points, 40 to 48 gold and 4 to 5 gems, and clears the forest. Her webs dissolve with her.

### Stage 4 boss: the King Crab

A giant crowned crab rules Coral Beach. It has 630 health and five attacks:

- **Bubbles:** three quick fans of big bubbles aimed at you, each fan offset from the last so the gaps move. Slip out sideways, or slash them with the sword.
- **Scuttle:** a red dotted line shows the full run it's about to make, always mostly sideways, like a crab. Then it scuttles along it at high speed. A wall or a block stops it short.
- **Claw slam:** a red dotted ring blinks round it, then it hammers the sand with both claws. The slam costs you a heart if you're inside the ring, and throws out a ring of shells.
- **Call the tide:** it roars and the sea answers with a huge rogue wave that reaches much further up the beach than usual, almost to the bottom. Watch for the blinking line and get below it, or dash through the water at the last moment. The crab is at home in the water, so its own waves don't hurt it, but they still hit its bugs.
- **Shell spin:** a short red line points at you, then it tucks into its shell and spins across the beach for 3 seconds, ricocheting off walls, rocks and sandcastles and curving toward you a little after every bounce. While it spins your hits do only a third of their damage, so focus on dodging. When it stops it's dizzy for a moment: hit it then.

Below half health its shell glows red and it gets faster, with wider bubble fans, a double slam, bubbles thrown out at every bounce of its spin, and a sixth attack: it calls crabs to its side. Beating it is worth 1,600 points, 50 to 60 gold and 5 to 6 gems, and clears the beach.

### Stage 5 boss: the Brewmaster

A great wine-red stag beetle with a keg strapped to its back runs the Tavern. It has 780 health and five attacks:

- **Last orders:** it hurls three beer mugs in high arcs, one at the spot where you're standing and the others around it. Each mug's shadow grows where it will land, and it shatters there like a falling mug: a heart if you're under it, and broken glass left behind. Keep moving.
- **Roll out the barrels:** it sends a fan of three kegs rolling at you. Kegs are bigger than shots, so they're harder to slip between, and they burst against tables, kegs and walls.
- **A round on the house:** it stomps and drops of strong drink rain down around you, one right on you, each with its blinking amber ring. Get out of the rings, or dash, or you'll be fighting it drunk with your controls flipped. Each drop leaves a puddle behind, so watch your step afterwards too.
- **Belly slide:** a red dotted line points at you, then it slides along it at high speed on a wave of spilt beer, leaving a trail that makes you drunk if you step in it. A table or the wall stops it short.
- **Fire breath:** it takes a swig of spirits while a blinking orange cone shows where it's aiming, then breathes a stream of fire that sweeps across the cone from one side to the other. The flames reach about a third of the screen: get behind it, or outside the cone, before it starts.

Below half health its shell glows red and it gets faster, with five mugs and five kegs at a time, more drops, a ring of shots with every stomp, a fire breath that sweeps back again, and a sixth attack: it calls in a pack of cockroaches. Beating it is worth 2,000 points, 60 to 70 gold and 6 to 7 gems, and clears the Tavern, the last stage.

## Project layout

| File | Contents |
|---|---|
| `index.html` | The page and canvas; loads the three scripts in order |
| `sprites.js` | Colour palette, pixel-art sprites and the bitmap font |
| `gfx.js` | The WebGL2 stage: lights, shadows, water, fog, bloom and colour |
| `game.js` | Everything else: input, audio, update loop and drawing |
| `media/` | Screenshots and animations used in this README |

Sprites are drawn as text grids in `sprites.js`, one character per pixel, and sound effects are generated with WebAudio, so the game itself uses no image or audio files (the images in `media/` are only for this README). [`CLAUDE.md`](CLAUDE.md) explains the architecture in more detail.

## Contributing

Suggestions and fixes are welcome through pull requests:

1. Fork the repository and create a branch named for the kind of change: `feat/…`, `fix/…`, `balance/…`, `refactor/…` or `docs/…`.
2. Keep the change focused on one thing.
3. Play through at least wave 3 with the browser console open and check that nothing errors.
4. If the change affects how the game plays, update this README in the same pull request.
5. Open a pull request against `main` describing what changed and why.

## License

[MIT](LICENSE)
