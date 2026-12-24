'use strict';
(() => {
  const W = 320; // screen (view) size
  const H = 180;
  const WORLD_W = 640; // arena size; the camera scrolls over it
  const WORLD_H = 360;
  const WALL = 8; // thickness of the wall drawn around the arena edge

  // The page's canvas belongs to the GPU stage (gfx.js), which also sizes it. The game
  // draws on its layers: ctx is the one in use, switched as the frame is drawn.
  const canvas = GFX.init(document.getElementById('game'));
  let ctx = GFX.scene;

  // ------------------------------------------------------------- tuning
  const PLAYER_SPEED = 75;
  // Bugs get 3% faster per level (wave plus the stage's diff), up to this much, so
  // most stay slower than the hero even on the late stages.
  const SPEED_SCALE_MAX = 0.25;
  const PLAYER_RADIUS = 4;
  const MAX_ENEMIES = 50;
  const PICKUP_LIFE = 10; // seconds an orb stays on the floor
  const PICKUP_RADIUS = 5;
  const BUFF_TIME = 8; // seconds a power-up lasts; collecting again adds more
  const RAPID_FACTOR = 0.5; // fire cooldown multiplier
  const SPREAD_ANGLE = 0.18; // radians between triple-shot bullets
  const SPEED_FACTOR = 1.4;
  const COIN_LIFE = 12; // seconds a coin stays on the floor
  const COIN_MAGNET = 28; // coins closer than this fly to the player
  const COIN_PULL = 260; // pull acceleration, pixels per second squared
  const GEM_LIFE = 20; // gems are rare, so they wait longer than coins
  // Experience: each wave survived is worth XP_WAVE + XP_WAVE_STEP * level(),
  // and clearing a stage adds XP_CLEAR times the stage number.
  const XP_WAVE = 5;
  const XP_WAVE_STEP = 2;
  const XP_CLEAR = 100;
  const XP_LEVEL_BASE = 100; // XP from level 1 to 2; each level after needs XP_LEVEL_STEP more
  const XP_LEVEL_STEP = 50;
  const LEVEL_CAP = 10; // XP stops counting here, until the hero is promoted
  // Each promotion costs gold and raises the level cap to its cap, in order.
  const PROMOTIONS = [
    { cap: 15, cost: 500 },
    { cap: 20, cost: 1200 },
  ];

  // Hero stats. Each level after the first gives a point to spend on one of these.
  // The hero starts weak (rank 0) and each rank improves the stat, up to STAT_MAX.
  const STAT_MAX = 5;
  const STATS = [
    { key: 'hp', name: 'HEARTS', color: PAL.r },
    { key: 'rate', name: 'FIRE RATE', color: PAL.y },
    { key: 'cd', name: 'COOLDOWNS', color: PAL.v },
    { key: 'dmg', name: 'DAMAGE', color: PAL.o },
  ];
  const HERO_HP_BASE = 2; // hearts at rank 0; +1 per rank
  const RATE_BASE = 1.2; // attack cooldown multiplier at rank 0; -RATE_STEP per rank
  const RATE_STEP = 0.08;
  const CD_BASE = 1.3; // dash cooldown and lock-on charge multiplier at rank 0; -CD_STEP per rank
  const CD_STEP = 0.1;
  const DMG_STEP = 0.1; // damage multiplier is 1 + DMG_STEP per rank

  // Each stage is WAVES_PER_STAGE waves; the last one is the stage's boss alone.
  const WAVES_PER_STAGE = 10;
  const SHOT_SPEED = 70; // her acid projectiles
  const SHOT_LIFE = 5;

  // Barrels are where power-ups and heals come from. They appear at random spots
  // on a timer, take a few hits from any weapon, and break into loot or nothing.
  const BARREL_HP = 3;
  const BARREL_R = 5; // collision radius
  const BARREL_MAX = 4; // most on the map at once
  const BARREL_GAP = [5, 9]; // seconds between spawns, picked at random in this range
  const BARREL_LOOT = { heal: 0.25, buff: 0.4 }; // chances; the rest of the time it's empty
  const DASH_SPEED = 230;

  // gold: [chance, min coins, max coins] dropped on death. gem: the same for gems,
  // which are far rarer; bosses always drop a few.
  // mass: weight when bugs push apart (default 1). kb: knockback taken (default 1).
  const TYPES = {
    grunt: { spr: SPR.grunt, hp: 2, speed: 32, r: 5, score: 10, color: PAL.r, fps: 6, gold: [0.3, 1, 1], gem: [0.006, 1, 1] },
    runner: { spr: SPR.runner, hp: 1, speed: 54, r: 4, score: 15, color: PAL.o, fps: 12, gold: [0.4, 1, 1], gem: [0.008, 1, 1] },
    brute: { spr: SPR.brute, hp: 6, speed: 20, r: 8, score: 40, color: PAL.b, fps: 4, gold: [1, 3, 5], gem: [0.04, 1, 1] },
    // ranged: keeps its distance and spits aimed acid (updateSpitter) instead of charging in.
    spitter: { spr: SPR.spitter, hp: 3, speed: 30, r: 5, score: 25, color: PAL.g, fps: 5, gold: [0.5, 1, 2], gem: [0.025, 1, 1], ranged: true },
    // hopper: sits, blinks, then leaps at where the player was (updateHopper).
    hopper: { spr: SPR.hopper, hp: 3, speed: 22, r: 5, score: 30, color: PAL.B, fps: 3, gold: [0.5, 1, 2], gem: [0.02, 1, 1], hopper: true },
    // burst: leaves a short-lived toxic pool where it dies.
    bloater: { spr: SPR.bloater, hp: 5, speed: 16, r: 7, score: 35, color: PAL.g, fps: 2, gold: [0.7, 1, 3], gem: [0.03, 1, 1], burst: true, mass: 2 },
    // Deep Forest bugs. ai picks the update function (see updateEnemies).
    // pack: spawns this many at once, side by side.
    spiderling: { spr: SPR.spiderling, hp: 1, speed: 82, r: 4, score: 10, color: PAL.l, fps: 14, gold: [0.25, 1, 1], gem: [0.005, 1, 1], ai: 'skitter', pack: 3 },
    // Charges in a line; a charge that ends against a block or wall stuns it, and a stunned beetle takes double damage.
    beetle: { spr: SPR.beetle, hp: 8, speed: 18, r: 7, score: 45, color: PAL.v, fps: 4, gold: [0.8, 2, 4], gem: [0.035, 1, 1], ai: 'charge', mass: 2.5, kb: 0.5 },
    // flying: ignores blocks, and is drawn with its shadow on the ground below it.
    moth: { spr: SPR.moth, hp: 2, speed: 42, r: 5, score: 25, color: PAL.y, fps: 10, gold: [0.5, 1, 2], gem: [0.02, 1, 1], ai: 'swoop', flying: true },
    // Nearly invisible until it is close, then strikes with a short lunge.
    mantis: { spr: SPR.mantis, hp: 4, speed: 34, r: 5, score: 35, color: PAL.g, fps: 5, gold: [0.6, 1, 2], gem: [0.025, 1, 1], ai: 'mantis' },
    // Coral Beach bugs. Fire ants are plain chasers that come four at a time.
    ant: { spr: SPR.ant, hp: 2, speed: 54, r: 3, score: 8, color: PAL.r, fps: 14, gold: [0.2, 1, 1], gem: [0.004, 1, 1], pack: 4 },
    // Sidles in zigzags, then snaps its claws at close range.
    crab: { spr: SPR.crab, hp: 6, speed: 40, r: 6, score: 30, color: PAL.o, fps: 8, gold: [0.6, 1, 3], gem: [0.025, 1, 1], ai: 'crab', mass: 1.5, kb: 0.6 },
    // Tunnels under the sand (out of reach), then bursts up beneath the hero.
    worm: { spr: SPR.worm, hp: 5, speed: 50, r: 5, score: 35, color: PAL.y, fps: 4, gold: [0.6, 1, 2], gem: [0.03, 1, 1], ai: 'burrow' },
    // Floats over blocks and waves in slow pulses, and lets go rings of stingers.
    jelly: { spr: SPR.jelly, hp: 3, speed: 26, r: 5, score: 30, color: PAL.v, fps: 3, gold: [0.5, 1, 2], gem: [0.025, 1, 1], ai: 'drift', flying: true },
    // Tavern bugs. Cockroaches are plain chasers that scuttle in three at a time.
    roach: { spr: SPR.roach, hp: 2, speed: 48, r: 4, score: 10, color: PAL.n, fps: 14, gold: [0.25, 1, 1], gem: [0.005, 1, 1], pack: 3 },
    // Flies in drunken loops toward the hero, over the furniture.
    barfly: { spr: SPR.barfly, hp: 2, speed: 40, r: 5, score: 20, color: PAL.l, fps: 12, gold: [0.4, 1, 2], gem: [0.02, 1, 1], ai: 'weave', flying: true },
    // Slow and tough, and leaves a trail of beer that makes the hero drunk.
    slug: { spr: SPR.slug, hp: 9, speed: 17, r: 6, score: 35, color: PAL.y, fps: 3, gold: [0.7, 1, 3], gem: [0.03, 1, 1], ai: 'slug', mass: 2, kb: 0.5 },
    // Keeps its distance and throws mugs that land where the hero stood.
    weevil: { spr: SPR.weevil, hp: 4, speed: 26, r: 5, score: 35, color: PAL.r, fps: 6, gold: [0.6, 1, 2], gem: [0.03, 1, 1], ai: 'toss' },
    // A boss's hp comes from its stage (bossHp), not from here.
    queen: {
      spr: SPR.queen, rage: SPR.queenRage, hp: 150, speed: 18, r: 12, score: 500, color: PAL.p, fps: 4,
      gold: [1, 20, 25], gem: [1, 2, 3], boss: true, name: 'HIVE QUEEN', mass: 20, kb: 0.08, ai: 'queen',
    },
    spore: {
      spr: SPR.spore, rage: SPR.sporeRage, hp: 230, speed: 16, r: 12, score: 800, color: PAL.r, fps: 4,
      gold: [1, 30, 35], gem: [1, 3, 4], boss: true, name: 'SPORE KING', mass: 20, kb: 0.08, ai: 'spore',
    },
    matriarch: {
      spr: SPR.matriarch, rage: SPR.matriarchRage, hp: 320, speed: 22, r: 12, score: 1200, color: PAL.p, fps: 6,
      gold: [1, 40, 48], gem: [1, 4, 5], boss: true, name: 'SPIDER MATRIARCH', mass: 20, kb: 0.08, ai: 'matriarch',
    },
    kingcrab: {
      spr: SPR.kingCrab, rage: SPR.kingCrabRage, hp: 420, speed: 20, r: 13, score: 1600, color: PAL.o, fps: 5,
      gold: [1, 50, 60], gem: [1, 5, 6], boss: true, name: 'KING CRAB', mass: 20, kb: 0.08, ai: 'kingcrab',
    },
    brewer: {
      spr: SPR.brewer, rage: SPR.brewerRage, hp: 520, speed: 19, r: 13, score: 2000, color: PAL.p, fps: 5,
      gold: [1, 60, 70], gem: [1, 6, 7], boss: true, name: 'BREWMASTER', mass: 20, kb: 0.08, ai: 'brewer',
    },
  };

  // Weapons. kind: 'bullet' (projectiles), 'rail' (an instant beam that pierces
  // every bug on its line) or 'rocket' (a projectile that explodes, hurting
  // everything within `blast`). cd: seconds between shots. pellets and cone: how
  // many projectiles one shot fires and the angle they fan over. life: seconds a
  // projectile lasts, which sets its range. kb: knockback per hit (for bullets,
  // a share of the bullet's speed). muzzle: barrel length in pixels, where shots
  // start. price: gold cost in the shop. stats: damage, fire rate, range and
  // crowd control, 1 to 5, for the shop's bars. desc: two lines for the shop.
  const WEAPONS = {
    blaster: {
      name: 'BLASTER', spr: SPR.gun, kind: 'bullet', cd: 0.15, dmg: 1, speed: 280, pellets: 1, cone: 0,
      jitter: 0.06, life: 2, kb: 0.25, muzzle: 9, shake: 1, sfx: 'shoot', price: 0,
      stats: [1, 4, 5, 1], desc: ['YOUR TRUSTY STARTER GUN.', 'FAST AND ACCURATE AT ANY RANGE.'],
    },
    // Many weak, loose shots: a little more damage per second than the blaster,
    // but sprayed and shorter-ranged.
    smg: {
      name: 'SMG', spr: SPR.smg, kind: 'bullet', cd: 0.07, dmg: 0.5, speed: 300, pellets: 1, cone: 0,
      jitter: 0.16, life: 0.9, kb: 0.12, muzzle: 11, shake: 1, sfx: 'smg', price: 100,
      stats: [1, 5, 3, 2], desc: ['A HAIL OF LIGHT ROUNDS.', 'WEAK HITS - BUT SO MANY OF THEM.'],
    },
    shotgun: {
      name: 'SHOTGUN', spr: SPR.shotgun, kind: 'bullet', cd: 0.6, dmg: 1, speed: 260, pellets: 6, cone: 0.5,
      jitter: 0.08, life: 0.3, kb: 0.2, muzzle: 12, shake: 3, sfx: 'shotgun', price: 120,
      stats: [5, 2, 1, 3], desc: ['FANS 6 PELLETS IN A WIDE CONE.', 'SHORT RANGE - BRUTAL UP CLOSE.'],
    },
    // melee: hits every bug within `reach` across an `arc` (radians) in front,
    // and cuts enemy shots out of the air.
    sword: {
      name: 'SWORD', spr: SPR.sword, kind: 'melee', cd: 0.32, dmg: 2, reach: 26, arc: 2.2, pellets: 1, cone: 0,
      jitter: 0, kb: 220, muzzle: 12, shake: 2, sfx: 'swing', price: 150,
      stats: [3, 4, 1, 4], desc: ['SWING TO HIT EVERY BUG IN FRONT.', 'SLICES ENEMY SHOTS OUT OF THE AIR.'],
    },
    launcher: {
      name: 'ROCKETS', spr: SPR.launcher, kind: 'rocket', cd: 0.85, dmg: 4, speed: 170, pellets: 1, cone: 0,
      jitter: 0.02, life: 2, kb: 200, blast: 26, muzzle: 13, shake: 2, sfx: 'rocket', price: 250,
      stats: [4, 2, 4, 5], desc: ['EXPLODES ON IMPACT AND THROWS', 'BACK EVERYTHING NEARBY.'],
    },
    railgun: {
      name: 'RAILGUN', spr: SPR.railgun, kind: 'rail', cd: 0.7, dmg: 4, range: 320, pellets: 1, cone: 0,
      jitter: 0, kb: 90, muzzle: 13, shake: 3, sfx: 'rail', price: 300,
      stats: [4, 2, 5, 3], desc: ['AN INSTANT BEAM THAT PIERCES', 'EVERY BUG IN A LINE.'],
    },
    // flame: puffs of fire (see sprayFlame) that pass through bugs and set them
    // alight: burn seconds, losing burnDmg every BURN_TICK. cone: random spread.
    flamer: {
      name: 'FLAMER', spr: SPR.flamer, kind: 'flame', cd: 0.05, dmg: 0.25, speed: 150, life: 0.4, pellets: 1, cone: 0.35,
      jitter: 0, kb: 0.04, burn: 2.5, burnDmg: 0.5, muzzle: 14, shake: 0, sfx: 'flame', price: 350,
      stats: [3, 5, 1, 5], desc: ['A ROARING CONE OF FIRE.', 'SETS EVERY BUG IT TOUCHES ALIGHT.'],
    },
    // Heavy rounds that pass through `pierce` bugs. spin: seconds of held fire to
    // reach full rate; the cooldown eases from cdSlow down to cd as it spins up.
    hmg: {
      name: 'HEAVY MG', spr: SPR.hmg, kind: 'bullet', cd: 0.13, cdSlow: 0.35, spin: 1, dmg: 1.2, speed: 300, pellets: 1, cone: 0,
      jitter: 0.07, life: 1.2, kb: 0.55, pierce: 1, heavy: true, muzzle: 15, shake: 2, sfx: 'hmg', price: 400,
      stats: [3, 4, 4, 3], desc: ['HEAVY ROUNDS PUNCH THROUGH BUGS.', 'SPINS UP AS YOU HOLD THE TRIGGER.'],
    },
  };
  // Pets are bought with gems in the shop. One can be equipped; it follows the hero
  // and gives its effect: dmg multiplies damage, execute kills a bug whose hp drops
  // to that share of its max (not bosses), ult multiplies the ultimate's charge
  // from each kill, and heal restores that many hearts each time a wave is cleared.
  const PETS = {
    firefly: {
      name: 'FIREFLY', spr: SPR.firefly, gems: 5, color: PAL.y, dmg: 1.25,
      desc: ['A GLOWING LITTLE BUDDY', 'THAT FIRES YOU UP'], effect: 'DAMAGE +25%', note: 'STACKS WITH YOUR DAMAGE STAT',
    },
    wasp: {
      name: 'SPARK WASP', spr: SPR.wasp, gems: 10, color: PAL.v, ult: 1.5,
      desc: ['IT HUMS WITH EVERY KILL', 'AND PASSES THE SPARK ON'], effect: 'ULT CHARGE +50%', note: 'YOUR ULTIMATE IS READY SOONER',
    },
    reaper: {
      name: 'REAPER MOTH', spr: SPR.reaper, gems: 15, color: PAL.r, execute: 0.1,
      desc: ['IT SMELLS WEAKNESS', 'AND FINISHES THE JOB'], effect: 'EXECUTE < 10% HP', note: 'BOSSES ARE TOO BIG FOR IT',
    },
    ladybug: {
      name: 'MEDIC LADYBUG', spr: SPR.ladybug, gems: 20, color: PAL.g, heal: 1,
      desc: ['A TINY FIELD MEDIC', 'THAT PATCHES YOU UP'], effect: '+1 HEART A WAVE', note: 'EACH TIME YOU CLEAR A WAVE',
    },
  };
  const PET_ORDER = ['firefly', 'wasp', 'reaper', 'ladybug'];

  const WEAPON_ORDER = Object.keys(WEAPONS);
  // Every weapon starts weaker than its table numbers and is upgraded with gold in
  // the shop. Upgrade n (1 to UPGRADE_COSTS.length) costs UPGRADE_COSTS[n - 1].
  // In whole percent, so the sums stay exact.
  const WEAPON_DMG_BASE = 80; // damage % at +0; +WEAPON_DMG_STEP per upgrade
  const WEAPON_DMG_STEP = 6;
  const WEAPON_CD_BASE = 120; // cooldown % at +0; -WEAPON_CD_STEP per upgrade
  const WEAPON_CD_STEP = 5;
  const UPGRADE_COSTS = [50, 80, 120, 180, 250];
  const UPGRADE_MAX = UPGRADE_COSTS.length;
  const BEAM_TIME = 0.15; // seconds a railgun beam stays visible
  const BOOM_TIME = 0.25; // seconds a rocket blast stays visible
  const SWING_TIME = 0.14; // seconds a sword swing takes to draw

  // The hero's abilities. The minor one (dash) is on a cooldown.
  const HERO_DASH_SPEED = 330; // pixels per second while dashing
  const HERO_DASH_TIME = 0.16; // seconds a dash lasts; the hero can't be hurt during it
  const HERO_DASH_COOLDOWN = 2.2;
  // The ultimate (lock-on) charges with the score of each bug killed, then lasts
  // ULT_TIME: the hero aims at the nearest bug on screen, fires on its own, and
  // fires ULT_FIRE times as often (stacks with rapid fire).
  const ULT_CHARGE = 300;
  const ULT_TIME = 6;
  const ULT_FIRE = 0.5; // cooldown multiplier
  // The Grenadier's abilities. The grenade is lobbed at the cursor (up to
  // GRENADE_RANGE) and bursts on landing. The big rocket is the ultimate: one shot
  // that blasts BIG_ROCKET_R round the first thing it hits or the end of its flight.
  // Both deal damage times the hero's DAMAGE stat (and a damage pet), not the weapon's.
  const GRENADE_COOLDOWN = 3;
  const GRENADE_RANGE = 120;
  const GRENADE_TIME = 0.5; // seconds in the air
  const GRENADE_DMG = 3;
  const GRENADE_R = 22;
  const BIG_ROCKET_DMG = 14;
  const BIG_ROCKET_R = 56;
  const BIG_ROCKET_SPEED = 190;
  const BIG_ROCKET_LIFE = 1.2; // seconds before it bursts on its own
  // The Swordsman's abilities. The sword wave flies along the aim at
  // SLASH_WAVE_SPEED for SLASH_WAVE_LIFE, passing through bugs and hitting each one
  // it touches (within SLASH_WAVE_R) once for SLASH_WAVE_DMG; it cuts enemy shots
  // and stops at blocks and walls; its damage is times the hero's DAMAGE stat (and a
  // damage pet), like the Grenadier's. Shadow Storm is the ultimate: the world
  // freezes and the hero can't move while he vanishes and cuts every bug within
  // SHADOW_R in turn, starting SHADOW_CUT_START in and spread over at most
  // SHADOW_CUT_SPAN (SHADOW_CUT_GAP apart). SHADOW_KILL after the last cut they all
  // die at once (a boss loses SHADOW_BOSS of its max health instead), and
  // SHADOW_END after that the world moves again.
  const SLASH_WAVE_COOLDOWN = 2.4;
  const SLASH_WAVE_SPEED = 230;
  const SLASH_WAVE_LIFE = 0.5;
  const SLASH_WAVE_R = 9;
  const SLASH_WAVE_DMG = 5;
  const SHADOW_R = 110;
  const SHADOW_CUT_START = 0.35;
  const SHADOW_CUT_SPAN = 0.8;
  const SHADOW_CUT_GAP = 0.09;
  const SHADOW_KILL = 0.3;
  const SHADOW_END = 0.4;
  const SHADOW_BOSS = 0.25;
  const SHADOW_COLOR = '#c46ae0'; // a bright violet that shows on every floor
  // Heroes. Level, stats, weapons and the pet are shared; each hero has a body,
  // a minor skill (the SKILL keys, cooldown cd) and an ultimate (the ULTIMATE keys).
  // A hero with a price is bought with gold or gems, once promo has reached unlock.
  const HEROES = {
    ranger: {
      name: 'RANGER', body: SPR.heroes.ranger.body[0], minor: 'dash', ult: 'lock', cd: HERO_DASH_COOLDOWN,
      skill: 'DASH', ultName: 'LOCK-ON', iconSkill: SPR.iconDash, iconUlt: SPR.iconUlt,
    },
    grenadier: {
      name: 'GRENADIER', body: SPR.heroes.grenadier.body[0], minor: 'grenade', ult: 'rocket', cd: GRENADE_COOLDOWN,
      skill: 'GRENADE', ultName: 'BIG ROCKET', iconSkill: SPR.iconGrenade, iconUlt: SPR.iconRocket,
      unlock: 1, gold: 2000, gems: 30,
    },
    swordsman: {
      name: 'SWORDSMAN', body: SPR.heroes.swordsman.body[0], minor: 'wave', ult: 'shadow', cd: SLASH_WAVE_COOLDOWN,
      skill: 'SWORD WAVE', ultName: 'SHADOW STORM', iconSkill: SPR.iconSlash, iconUlt: SPR.iconShadow,
      unlock: 2, gold: 3500, gems: 50,
    },
  };
  const HERO_ORDER = ['ranger', 'grenadier', 'swordsman'];

  // The stages, in order. theme colours the floor; diff is added to the wave
  // number for spawn count, pacing, speed and enemy mix (see level()).
  // roster (optional) lists the stage's own bugs: every spawn is drawn from it by
  // weight w, each type once its wave `from` is reached, so no bug from another
  // stage turns up. A stage without one uses the Hive's grunt/runner/brute mix.
  const STAGES = [
    {
      name: 'THE HIVE', boss: 'queen', bossHp: 225, diff: 0, ambient: 'hive',
      // The bugs chasing the hero in the lobby while this stage is picked: [type, x, lift].
      cast: [['brute', 88, 0], ['grunt', 128, 0], ['runner', 160, 0]],
      theme: { tiles: ['#262b44', '#242840', '#282d48', '#262b44'], line: '#1e2238', speck: '#333c57', wall: '#14162a', edge: '#566c86',
        ground: 'comb', amber: '#a8701e',
        rock: { comb: true, top: '#5a4a6e', side: '#3d3150', hi: '#7f6c98', dark: '#2a2238', speck: '#ffcd75' } },
      // Obstacles as [x, y, w, h] in 16px tiles. The arena is 40 x 22 tiles; the
      // centre, where the hero starts, stays clear.
      obstacles: [
        [6, 4, 2, 2], [32, 4, 2, 2], [6, 16, 2, 2], [32, 16, 2, 2],
        [13, 8, 1, 3], [26, 11, 1, 3], [18, 3, 4, 1], [18, 18, 4, 1],
        [2, 10, 1, 2], [37, 10, 1, 2],
      ],
      // Sticky honey pools slow the hero; egg sacs hatch runners during a wave.
      hazards: {
        goo: { rim: '#4a2a10', base: '#b8741e', light: '#e0a040', speck: PAL.y, bubble: PAL.w },
        sludge: [[200, 262, 24], [440, 92, 24], [560, 212, 20], [86, 140, 20]],
        vents: [],
        eggs: [[160, 202], [470, 300], [300, 108], [562, 122]],
      },
    },
    {
      name: 'TOXIC MIRE', boss: 'spore', bossHp: 345, diff: 6, ambient: 'mire',
      cast: [['bloater', 86, 0], ['hopper', 126, 0], ['spitter', 160, 0]],
      roster: [
        { type: 'spitter', from: 1, w: 1 },
        { type: 'hopper', from: 1, w: 1.2 },
        { type: 'bloater', from: 3, w: 0.9 },
      ],
      theme: { tiles: ['#1d3532', '#1b312e', '#203a36', '#1d3532'], line: '#152724', speck: '#2c5249', wall: '#0e1a18', edge: '#38b764',
        ground: 'cobble', plants: { n: 80, h: 5, colors: ['#2f6a4a', '#3d8455', '#275a44'], tip: '#8ad07a' },
        rock: { moss: true, top: '#46684f', side: '#2d4a37', hi: '#6a9a6e', dark: '#1b2e22', speck: '#38b764' } },
      // The mire is more cluttered than the hive.
      obstacles: [
        [5, 3, 3, 2], [32, 3, 3, 2], [5, 17, 3, 2], [32, 17, 3, 2],
        [12, 6, 2, 1], [26, 6, 2, 1], [12, 15, 2, 1], [26, 15, 2, 1],
        [9, 10, 2, 2], [29, 10, 2, 2], [19, 2, 2, 2], [19, 18, 2, 2],
        [16, 10, 1, 1], [23, 11, 1, 1],
      ],
      // Toxic hazards in world pixels: sludge pits [x, y, r] slow the hero; gas
      // vents [x, y] erupt now and then and hurt everything in the cloud.
      hazards: {
        goo: { rim: '#0f241a', base: '#2b5a2e', light: '#3d7a3a', speck: PAL.g, bubble: PAL.v },
        sludge: [[150, 120, 26], [490, 250, 24], [400, 302, 26], [250, 58, 22]],
        vents: [[240, 214], [420, 136], [160, 300], [576, 124]],
      },
    },
    {
      // The Spider Matriarch rules the forest.
      name: 'DEEP FOREST', boss: 'matriarch', bossHp: 480, diff: 12, ambient: 'forest',
      cast: [['beetle', 86, 0], ['mantis', 126, 0], ['spiderling', 162, 0], ['moth', 112, 26]],
      roster: [
        { type: 'spiderling', from: 1, w: 0.5 },
        { type: 'moth', from: 1, w: 1 },
        { type: 'beetle', from: 3, w: 0.7 },
        { type: 'mantis', from: 4, w: 0.9 },
      ],
      theme: { tiles: ['#2b3320', '#29311e', '#2e3722', '#2c301f'], line: '#262d1c', speck: '#4a5a2c', wall: '#121a0c', edge: '#6a8a3a',
        ground: 'earth', plants: { n: 170, h: 6, colors: ['#4a6e2c', '#5d8434', '#3e5c28'], tip: '#a8c850' },
        // Grass, flowers and fallen leaves scattered over the floor (buildFloor).
        tufts: { grass: ['#3e5a26', '#4f6e2c', '#38502a'], flower: ['#f4f4f4', '#ffcd75', '#ef7d57'], leaf: ['#7a4a24', '#a0622c', '#5d4020'] },
        // wood: obstacles are tree stumps and fallen logs instead of stone blocks.
        rock: { wood: true, top: '#a07a4a', side: '#3e2a1e', hi: '#c49a62', dark: '#5c4030', speck: '#5a8a3a', bark: '#5a3e2c', barkHi: '#74523a' } },
      // Stumps and fallen logs, scattered like a woodland; the centre stays clear.
      obstacles: [
        [4, 3, 2, 2], [11, 2, 1, 1], [16, 4, 1, 1], [24, 3, 1, 1], [30, 2, 2, 2], [35, 6, 1, 1],
        [3, 9, 1, 1], [8, 7, 1, 3], [13, 10, 1, 1], [27, 8, 4, 1], [33, 11, 2, 2], [26, 13, 1, 1],
        [5, 15, 2, 2], [10, 14, 1, 1], [12, 18, 4, 1], [20, 17, 1, 1], [25, 16, 1, 1], [29, 18, 2, 2],
        [2, 19, 1, 1], [36, 17, 1, 1],
      ],
      // Spider webs [x, y, r] in world pixels slow the hero; branches fall from the canopy.
      hazards: {
        webs: [[250, 110, 22], [470, 200, 22], [150, 195, 20], [380, 300, 22], [60, 110, 18], [560, 322, 18]],
        branches: true,
      },
    },
    {
      // The King Crab rules the beach, and can call the sea up after you.
      name: 'CORAL BEACH', boss: 'kingcrab', bossHp: 630, diff: 18, ambient: 'beach',
      cast: [['crab', 84, 0], ['worm', 122, 0], ['ant', 154, 0], ['ant', 170, 0], ['jelly', 108, 30]],
      roster: [
        { type: 'crab', from: 1, w: 1 },
        { type: 'ant', from: 1, w: 0.5 },
        { type: 'jelly', from: 2, w: 0.7 },
        { type: 'worm', from: 3, w: 0.7 },
      ],
      theme: { tiles: ['#e3c387', '#e1c184', '#e5c68a', '#e2c286'], line: '#d6b475', seamless: true, speck: '#c49e62', wall: '#6b4a2c', edge: '#f4e4b0',
        ground: 'sand', plants: { n: 36, h: 7, colors: ['#8a9a4a', '#a0ac58', '#76883e'], tip: '#e0d890' },
        // Shells, pebbles, starfish and washed-up seaweed scattered over the sand (buildFloor).
        shore: { shell: ['#f4f4f4', '#f2c6c2', '#ffe2b0'], pebble: ['#a08a6a', '#8a7a64', '#b8a080'], star: ['#ef7d57', '#e05a6a'], weed: ['#4a6a2e', '#3a5a2a'] },
        // sand: long blocks are sand walls; the rest are rocks in the stone colours.
        rock: { sand: true, top: '#d8b070', side: '#b08850', hi: '#f0d090', dark: '#8a6838', speck: '#c49a5a',
          stone: { top: '#5a6670', side: '#3a444e', hi: '#7a8a94', dark: '#262e36', speck: '#f4f4f4' } } },
      // Sand walls and rocks; the sea covers the top of the arena and the centre stays clear.
      obstacles: [
        [4, 6, 4, 1], [31, 6, 4, 1], [9, 10, 1, 3], [30, 10, 1, 3], [5, 16, 2, 2], [33, 16, 2, 2],
        [14, 6, 1, 1], [25, 6, 1, 1], [12, 18, 4, 1], [24, 18, 4, 1], [18, 15, 1, 1], [2, 11, 1, 1], [37, 11, 1, 1],
      ],
      // The sea along the top (shallow surf slows the hero down to its shore line,
      // sea.y in world pixels) sends a rogue wave up the beach now and then; tide
      // pools (sludge in sea colours) slow the hero too.
      hazards: {
        goo: { rim: '#a08050', base: '#2f8ab8', light: '#5cc4e4', speck: PAL.w, bubble: PAL.w },
        sludge: [[190, 232, 20], [450, 124, 20], [330, 300, 18], [60, 322, 16], [590, 236, 18]],
        sea: { y: 54 },
      },
    },
    {
      name: 'THE TAVERN', boss: 'brewer', bossHp: 780, diff: 24, ambient: 'tavern',
      cast: [['slug', 84, 0], ['roach', 122, 0], ['weevil', 158, 0], ['barfly', 106, 28]],
      roster: [
        { type: 'roach', from: 1, w: 0.9 },
        { type: 'barfly', from: 1, w: 0.7 },
        { type: 'slug', from: 2, w: 0.6 },
        { type: 'weevil', from: 3, w: 0.6 },
      ],
      // planks: a wooden floor of boards (buildFloor) in the tiles' colours, with a rug in the middle.
      theme: { planks: true, tiles: ['#6b4428', '#704a2c', '#674026', '#73492b'], line: '#4a2d18', speck: '#a8a0a0', wall: '#24150b', edge: '#b07a42',
        rug: { x: 232, y: 128, w: 176, h: 104, base: '#7a2230', border: '#c89a3a', pattern: '#4a1420' },
        // tavern: blocks are kegs, tables, benches and the bar counter (drawTavern).
        rock: { tavern: true, top: '#9a6a3c', side: '#5a3820', hi: '#c08a52', dark: '#3a2414', speck: '#d8c070', hoop: '#7a7a84' } },
      // Two bar counters along the back, tables with benches, and kegs; the rug in the middle stays clear.
      obstacles: [
        [4, 2, 10, 1], [26, 2, 10, 1],
        [7, 7, 2, 2], [31, 7, 2, 2], [7, 14, 2, 2], [31, 14, 2, 2], [14, 17, 2, 2], [24, 17, 2, 2],
        [6, 10, 4, 1], [30, 10, 4, 1],
        [2, 5, 1, 1], [37, 5, 1, 1], [2, 16, 1, 1], [37, 16, 1, 1], [19, 2, 1, 1], [20, 2, 1, 1],
      ],
      // Where the lanterns hang (world pixels): the tavern ambience lights the floor under them.
      lights: [[128, 128], [512, 128], [128, 240], [512, 240], [240, 290], [400, 290], [144, 52], [496, 52], [320, 180]],
      // Beer mugs fall and shatter (leaving glass), and drops of strong drink fall
      // that leave the hero drunk, with the controls turned round, for a moment.
      hazards: { falls: 'glass', drips: true },
    },
  ];

  // heal restores a heart; the others are timed power-ups kept in player.buffs.
  const PICKUPS = {
    heal: { spr: SPR.orbHeal, color: PAL.g },
    rapid: { spr: SPR.orbRapid, color: PAL.y },
    spread: { spr: SPR.orbSpread, color: PAL.p },
    speed: { spr: SPR.orbSpeed, color: PAL.B },
  };
  const BUFFS = ['rapid', 'spread', 'speed'];

  // -------------------------------------------------------------- input
  const keys = new Set();
  const mouse = { x: W / 2, y: H / 2, down: false, clicked: false };
  let dashQueued = false; // a dash key was pressed since the last update
  let ultQueued = false; // the same for the ultimate

  // Rebindable keys. Each action has two slots, each a KeyboardEvent.code or null.
  // Escape (back, pause, cancel) and the mouse buttons are fixed.
  const ACTIONS = [
    { key: 'up', name: 'MOVE UP', def: ['KeyW', 'ArrowUp'] },
    { key: 'down', name: 'MOVE DOWN', def: ['KeyS', 'ArrowDown'] },
    { key: 'left', name: 'MOVE LEFT', def: ['KeyA', 'ArrowLeft'] },
    { key: 'right', name: 'MOVE RIGHT', def: ['KeyD', 'ArrowRight'] },
    { key: 'dash', name: 'SKILL', def: ['Space', 'ShiftLeft'] },
    { key: 'ult', name: 'ULTIMATE', def: ['KeyQ', 'KeyE'] },
    { key: 'interact', name: 'INTERACT', def: ['KeyF', 'Enter'] },
    { key: 'pause', name: 'PAUSE', def: ['KeyP', null] },
    { key: 'mute', name: 'MUTE', def: ['KeyM', null] },
  ];
  const binds = {};
  function defaultBinds() {
    for (const a of ACTIONS) binds[a.key] = a.def.slice();
  }
  defaultBinds();
  try {
    const saved = JSON.parse(localStorage.getItem('bugstorm.keys') || '{}');
    for (const a of ACTIONS) {
      const s = saved[a.key];
      if (Array.isArray(s) && s.length === 2 && s.every((k) => k === null || typeof k === 'string')) binds[a.key] = s.slice();
    }
  } catch (err) { /* storage unavailable or bad JSON: defaults */ }

  function saveBinds() {
    try {
      localStorage.setItem('bugstorm.keys', JSON.stringify(binds));
    } catch (err) { /* storage unavailable */ }
  }

  function bound(action, code) {
    return binds[action].includes(code);
  }
  function held(action) {
    return binds[action].some((k) => k && keys.has(k));
  }

  // A key's label in the 3x5 font, short enough for a settings slot.
  const KEY_NAMES = {
    Space: 'SPACE', ArrowUp: 'UP', ArrowDown: 'DOWN', ArrowLeft: 'LEFT', ArrowRight: 'RIGHT',
    ShiftLeft: 'L-SHIFT', ShiftRight: 'R-SHIFT', ControlLeft: 'L-CTRL', ControlRight: 'R-CTRL',
    AltLeft: 'L-ALT', AltRight: 'R-ALT', Enter: 'ENTER', Tab: 'TAB', CapsLock: 'CAPS',
    Comma: 'COMMA', Period: '.', Slash: '/', Minus: '-', Equal: 'EQUAL', Semicolon: 'SEMI', Quote: 'QUOTE',
    BracketLeft: 'L-BRKT', BracketRight: 'R-BRKT', Backquote: 'TILDE', Backslash: 'BSLASH',
  };
  function keyName(code) {
    if (!code) return '-';
    if (KEY_NAMES[code]) return KEY_NAMES[code];
    const s = code.replace(/^Key|^Digit/, '').replace(/^Numpad/, 'NUM').toUpperCase();
    return [...s].filter((ch) => FONT[ch]).join('').slice(0, 8) || '?';
  }
  // The first key bound to an action, for HUD hints.
  function actionKey(action) {
    return keyName(binds[action][0] || binds[action][1]);
  }

  // Settings screen: the slot waiting for a key, as { action, slot }, or null.
  let rebind = null;
  function setBind(code) {
    const { action, slot } = rebind;
    rebind = null;
    if (code === 'Escape') return; // cancel
    if (code === 'Backspace' || code === 'Delete') {
      binds[action][slot] = null;
    } else {
      // A key does one thing: take it off any other slot first.
      for (const a of ACTIONS) binds[a.key] = binds[a.key].map((k) => (k === code ? null : k));
      binds[action][slot] = code;
    }
    saveBinds();
    sfx.power();
  }

  window.addEventListener('keydown', (e) => {
    if (e.code.startsWith('Arrow') || e.code === 'Space' || e.code === 'Tab') e.preventDefault();
    if (rebind) {
      e.preventDefault();
      if (!e.repeat) setBind(e.code);
      return;
    }
    if (e.repeat) return;
    keys.add(e.code);
    if (bound('dash', e.code)) dashQueued = true;
    if (bound('ult', e.code)) ultQueued = true;
    if (fade && fade.out) return; // going through a door
    if (ROOMS[state] && roomPanel && ROOMS[state].panel.key) ROOMS[state].panel.key(e.code);
    else if (ROOMS[state] && bound('interact', e.code)) roomInteract();
    if (state === 'title' && (e.code === 'Enter' || e.code === 'NumpadEnter')) enterFromTitle();
    if (e.code === 'Escape' && ROOMS[state]) roomEscape();
    else if (e.code === 'Escape' && state === 'settings') state = 'title';
    else if (bound('pause', e.code) || e.code === 'Escape') togglePause();
    if (bound('mute', e.code)) setMuted(!muted);
  });
  window.addEventListener('keyup', (e) => keys.delete(e.code));
  window.addEventListener('blur', () => {
    rebind = null;
    keys.clear();
    dashQueued = false;
    ultQueued = false;
    mouse.down = false;
    if (state === 'play') state = 'pause';
  });

  window.addEventListener('mousemove', (e) => {
    const r = canvas.getBoundingClientRect();
    mouse.x = ((e.clientX - r.left) * W) / r.width;
    mouse.y = ((e.clientY - r.top) * H) / r.height;
  });
  window.addEventListener('mousedown', (e) => {
    if (e.button === 2) dashQueued = true;
    if (e.button !== 0) return;
    initAudio();
    mouse.down = true;
    mouse.clicked = true;
  });
  window.addEventListener('mouseup', (e) => {
    if (e.button === 0) mouse.down = false;
  });
  window.addEventListener('contextmenu', (e) => e.preventDefault());

  // -------------------------------------------------------------- audio
  let actx = null;
  let master = null; // gain node every sound goes through, set by the volume
  let muted = false;
  let volume = 10; // 0 to 10
  try {
    muted = localStorage.getItem('bugstorm.muted') === '1';
    const v = localStorage.getItem('bugstorm.volume');
    if (v !== null) volume = Math.max(0, Math.min(10, Math.round(Number(v)) || 0));
  } catch (err) { /* storage unavailable */ }

  function saveAudio() {
    try {
      localStorage.setItem('bugstorm.muted', muted ? '1' : '0');
      localStorage.setItem('bugstorm.volume', String(volume));
    } catch (err) { /* storage unavailable */ }
  }
  function setMuted(m) {
    muted = m;
    saveAudio();
  }
  function setVolume(v) {
    volume = Math.max(0, Math.min(10, v));
    if (master) master.gain.value = volume / 10;
    saveAudio();
  }

  function initAudio() {
    if (actx) {
      if (actx.state === 'suspended') actx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      actx = new AC();
      master = actx.createGain();
      master.gain.value = volume / 10;
      master.connect(actx.destination);
    } catch (err) {
      actx = null;
    }
  }

  function tone(type, f0, f1, dur, vol, delay = 0) {
    if (!actx || !master || muted || volume === 0) return;
    const t = actx.currentTime + delay;
    const osc = actx.createOscillator();
    const gain = actx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(f0, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(gain);
    gain.connect(master);
    osc.start(t);
    osc.stop(t + dur);
  }

  const sfx = {
    fire: () => {
      tone('sawtooth', 140 + Math.random() * 40, 60, 0.14, 0.035);
      tone('square', 90, 50, 0.1, 0.02);
    },
    shoot: () => tone('square', 880, 220, 0.08, 0.04),
    // Short and soft, since the SMG fires about 14 times a second.
    smg: () => tone('square', 1100, 400, 0.04, 0.025),
    // A low roar; fire() plays it on every third puff, so it runs on without stacking up.
    flame: () => {
      tone('sawtooth', 70 + Math.random() * 50, 40, 0.16, 0.03);
      tone('triangle', 300 + Math.random() * 200, 120, 0.1, 0.015);
    },
    hmg: () => {
      tone('sawtooth', 180, 60, 0.09, 0.05);
      tone('square', 500, 150, 0.04, 0.025);
    },
    hit: () => tone('square', 300, 120, 0.06, 0.05),
    kill: () => tone('sawtooth', 400, 50, 0.2, 0.07),
    hurt: () => tone('sawtooth', 220, 40, 0.35, 0.1),
    wave: () => {
      tone('square', 440, 440, 0.1, 0.05);
      tone('square', 660, 660, 0.15, 0.05, 0.11);
    },
    heal: () => {
      tone('triangle', 523, 523, 0.1, 0.08);
      tone('triangle', 784, 784, 0.18, 0.08, 0.09);
    },
    power: () => tone('square', 330, 990, 0.18, 0.05),
    coin: () => tone('square', 1320, 1760, 0.06, 0.03),
    barrelHit: () => tone('square', 180, 120, 0.05, 0.05),
    barrelBreak: () => {
      tone('sawtooth', 300, 60, 0.18, 0.08);
      tone('square', 140, 70, 0.12, 0.05, 0.03);
    },
    barrelLand: () => tone('sine', 140, 60, 0.1, 0.06),
    gemDrop: () => {
      tone('triangle', 1568, 1568, 0.08, 0.05);
      tone('triangle', 2637, 2637, 0.2, 0.04, 0.08);
    },
    gem: () => {
      [1319, 1760, 2217, 2637].forEach((f, i) => tone('triangle', f, f, i === 3 ? 0.25 : 0.06, 0.05, i * 0.05));
    },
    shotgun: () => {
      tone('sawtooth', 260, 50, 0.18, 0.08);
      tone('square', 900, 200, 0.06, 0.04);
    },
    rocket: () => tone('square', 140, 420, 0.22, 0.05),
    throwGrenade: () => tone('triangle', 300, 700, 0.12, 0.04),
    bigRocket: () => {
      tone('sawtooth', 90, 400, 0.35, 0.07);
      tone('square', 160, 60, 0.3, 0.05, 0.05);
    },
    boom: () => {
      tone('sawtooth', 140, 30, 0.45, 0.12);
      tone('square', 90, 40, 0.3, 0.06, 0.03);
    },
    swing: () => tone('triangle', 420, 1100, 0.09, 0.06),
    execute: () => {
      tone('sawtooth', 900, 80, 0.22, 0.07);
      tone('square', 1400, 300, 0.1, 0.04, 0.02);
    },
    hop: () => tone('square', 220, 520, 0.09, 0.04),
    beetleWind: () => {
      for (let i = 0; i < 3; i++) tone('sawtooth', 120, 80, 0.08, 0.04, i * 0.2);
    },
    thud: () => {
      tone('sine', 120, 40, 0.25, 0.1);
      tone('square', 200, 60, 0.1, 0.04);
    },
    mothDive: () => tone('triangle', 1200, 500, 0.2, 0.03),
    webSplat: () => tone('triangle', 500, 150, 0.15, 0.04),
    creak: () => {
      tone('sawtooth', 90, 130, 0.25, 0.03);
      tone('sawtooth', 130, 70, 0.3, 0.03, 0.28);
    },
    mugFall: () => tone('triangle', 1600, 700, 0.3, 0.03),
    shatter: () => {
      tone('square', 2400, 1800, 0.05, 0.04);
      tone('square', 3100, 2000, 0.06, 0.03, 0.04);
      tone('square', 2700, 1500, 0.08, 0.03, 0.09);
      tone('sawtooth', 300, 80, 0.15, 0.05);
    },
    drip: () => tone('triangle', 900, 300, 0.08, 0.03),
    drunk: () => {
      tone('triangle', 400, 250, 0.25, 0.05);
      tone('triangle', 250, 420, 0.3, 0.05, 0.22);
      tone('triangle', 420, 200, 0.35, 0.05, 0.5);
    },
    crash: () => {
      tone('sawtooth', 200, 40, 0.35, 0.09);
      tone('square', 900, 200, 0.12, 0.04, 0.02);
    },
    mantisWind: () => tone('square', 1800, 2400, 0.08, 0.025),
    snip: () => {
      tone('square', 1500, 1100, 0.04, 0.03);
      tone('square', 1500, 1100, 0.04, 0.03, 0.06);
    },
    // A rogue wave: a long swelling rumble, then the crash of the water.
    surgeWarn: () => {
      tone('triangle', 60, 110, 1.2, 0.07);
      tone('sine', 220, 320, 1.1, 0.02, 0.3);
    },
    surge: () => {
      tone('sawtooth', 240, 40, 0.7, 0.07);
      tone('square', 1200, 300, 0.25, 0.025);
      tone('triangle', 500, 120, 0.9, 0.04, 0.1);
    },
    buy: () => {
      [988, 1319, 1568, 2093].forEach((f, i) => tone('square', f, f, i === 3 ? 0.25 : 0.07, 0.04, i * 0.07));
    },
    deny: () => {
      tone('square', 220, 150, 0.12, 0.06);
      tone('square', 160, 110, 0.16, 0.06, 0.13);
    },
    slice: () => tone('square', 1500, 700, 0.05, 0.03),
    rail: () => {
      tone('sawtooth', 1800, 180, 0.28, 0.06);
      tone('sine', 400, 1600, 0.12, 0.04);
    },
    xpTick: () => tone('square', 990, 1320, 0.04, 0.02),
    levelUp: () => {
      [392, 523, 659, 784].forEach((f, i) => tone('triangle', f, f, i === 3 ? 0.35 : 0.1, 0.08, i * 0.08));
    },
    roar: () => {
      tone('sawtooth', 120, 40, 0.7, 0.12);
      tone('square', 90, 30, 0.7, 0.05, 0.05);
    },
    spit: () => tone('triangle', 620, 180, 0.18, 0.06),
    spitSmall: () => tone('triangle', 900, 300, 0.1, 0.035),
    eggWarn: () => {
      for (let i = 0; i < 3; i++) tone('triangle', 500 + i * 120, 700 + i * 120, 0.06, 0.025, i * 0.3);
    },
    hatch: () => {
      tone('square', 700, 1400, 0.08, 0.04);
      tone('sawtooth', 300, 90, 0.2, 0.05, 0.03);
    },
    ventWarn: () => {
      for (let i = 0; i < 4; i++) tone('sine', 300 + i * 60, 200 + i * 40, 0.08, 0.025, i * 0.25);
    },
    ventErupt: () => {
      tone('sawtooth', 160, 40, 0.5, 0.07);
      tone('square', 90, 50, 0.4, 0.04, 0.05);
    },
    lob: () => tone('sine', 260, 640, 0.3, 0.07),
    splash: () => tone('sawtooth', 180, 60, 0.25, 0.05),
    burrow: () => tone('sawtooth', 220, 40, 0.5, 0.08),
    dash: () => tone('sawtooth', 180, 620, 0.25, 0.06),
    slashWave: () => {
      tone('sawtooth', 1400, 300, 0.16, 0.05);
      tone('triangle', 700, 1400, 0.1, 0.03);
    },
    shadow: () => {
      tone('sawtooth', 110, 40, 0.6, 0.08);
      tone('triangle', 900, 200, 0.4, 0.04, 0.05);
    },
    shadowTick: () => tone('square', 1700 + Math.random() * 500, 600, 0.05, 0.02),
    shadowEnd: () => {
      tone('sawtooth', 300, 40, 0.45, 0.09);
      tone('square', 1500, 300, 0.2, 0.04);
    },
    heroDash: () => {
      tone('triangle', 260, 900, 0.12, 0.06);
      tone('square', 1200, 400, 0.08, 0.02);
    },
    dashReady: () => tone('triangle', 1320, 1320, 0.05, 0.03),
    ultReady: () => {
      tone('triangle', 660, 660, 0.08, 0.05);
      tone('triangle', 990, 990, 0.12, 0.05, 0.09);
    },
    ult: () => {
      tone('sawtooth', 200, 1200, 0.35, 0.07);
      tone('square', 1600, 1600, 0.06, 0.03, 0.3);
      tone('square', 2000, 2000, 0.1, 0.03, 0.38);
    },
    summon: () => {
      tone('square', 260, 520, 0.15, 0.05);
      tone('square', 390, 780, 0.15, 0.05, 0.12);
    },
    clear: () => {
      [523, 659, 784, 1047].forEach((f, i) => tone('square', f, f, i === 3 ? 0.4 : 0.12, 0.06, i * 0.12));
    },
    bossDie: () => {
      tone('sawtooth', 300, 30, 1.2, 0.12);
      tone('square', 520, 520, 0.12, 0.06, 0.3);
      tone('square', 660, 660, 0.12, 0.06, 0.45);
      tone('square', 880, 880, 0.3, 0.06, 0.6);
    },
    over: () => {
      tone('square', 330, 330, 0.18, 0.07);
      tone('square', 247, 247, 0.18, 0.07, 0.2);
      tone('square', 165, 80, 0.5, 0.07, 0.4);
    },
  };

  // --------------------------------------------------------- background
  function offscreen() {
    const c = document.createElement('canvas');
    c.width = WORLD_W;
    c.height = WORLD_H;
    return c;
  }

  // Random tiles in the stage's colours, rebuilt whenever the stage changes.
  const floor = offscreen();
  let lobbyStrip = null; // the lobby's floor strip, when it differs from the floor's (a rug)
  // Smooth random values over the arena, from 0 to 1, on a lattice `cell` pixels
  // wide. It repeats every W pixels across, so drawChase's strip wraps (cell must
  // divide W).
  function noiseMap(cell) {
    const cols = W / cell;
    const v = Array.from({ length: cols * (Math.ceil(WORLD_H / cell) + 2) }, () => Math.random());
    return (x, y) => {
      const gx = Math.floor(x / cell);
      const gy = Math.floor(y / cell);
      let fx = x / cell - gx;
      let fy = y / cell - gy;
      fx *= fx * (3 - 2 * fx);
      fy *= fy * (3 - 2 * fy);
      const a = gy * cols;
      const c0 = gx % cols;
      const c1 = (gx + 1) % cols;
      const top = v[a + c0] + (v[a + c1] - v[a + c0]) * fx;
      const low = v[a + cols + c0] + (v[a + cols + c1] - v[a + cols + c0]) * fx;
      return top + (low - top) * fy;
    };
  }

  const rgbOf = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));

  // The floor of a theme with `ground`, pixel by pixel: 'comb' (wax cells, a few
  // full of honey), 'cobble' (worn stones with moss between), 'earth' (soil under
  // patches of grass) or 'sand' (dunes with wind ripples). The shades move in steps
  // to stay pixel art, and stay close together so the bugs stand out.
  function paintGround(g, theme) {
    const img = g.createImageData(WORLD_W, WORLD_H);
    const base = rgbOf(theme.tiles[0]);
    const alt = rgbOf(theme.ground === 'comb' ? theme.amber : theme.speck);
    const big = noiseMap(64);
    const mid = noiseMap(16);
    const fine = noiseMap(4);
    const cells = theme.ground === 'comb' || theme.ground === 'cobble';
    const comb = theme.ground === 'comb';
    const cw = comb ? 20 : 16; // cell size: the comb's rows are offset by half
    const ch = comb ? 17 : 14;
    const cols = W / cw;
    const pts = {};
    const cellAt = (c, r) => {
      const m = ((c % cols) + cols) % cols;
      const p = (pts[m + ',' + r] = pts[m + ',' + r] || {
        dx: comb ? 0 : (Math.random() - 0.5) * 8, dy: comb ? 0 : (Math.random() - 0.5) * 7,
        tone: Math.random(), full: comb && Math.random() < 0.035,
      });
      return p;
    };
    for (let y = 0, i = 0; y < WORLD_H; y++) {
      for (let x = 0; x < WORLD_W; x++, i += 4) {
        const n = big(x, y) * 0.55 + mid(x, y) * 0.45;
        let v = 0.9 + n * 0.2;
        let k = 0; // how much of the second colour
        if (cells) {
          let d1 = 1e9;
          let d2 = 1e9;
          let hit = null;
          let oy = 0;
          const r0 = Math.floor(y / ch);
          const c0 = Math.floor(x / cw);
          for (let r = r0 - 1; r <= r0 + 2; r++) {
            for (let c = c0 - 1; c <= c0 + 2; c++) {
              const p = cellAt(c, r);
              const px = c * cw + (r & 1 ? cw / 2 : 0) + p.dx - x;
              const py = r * ch + p.dy - y;
              const d = Math.sqrt(px * px + py * py);
              if (d < d1) {
                d2 = d1;
                d1 = d;
                hit = p;
                oy = py;
              } else if (d < d2) d2 = d;
            }
          }
          const rim = d2 - d1;
          v += (hit.tone - 0.5) * 0.16;
          if (rim < (comb ? 1.8 : 2.4)) {
            v = comb ? 0.74 : 0.72; // the groove
            if (!comb && n > 0.52) {
              k = 0.75; // moss in it
              v = 0.95;
            }
          } else if (rim < (comb ? 4 : 5)) v += oy > 0 ? 0.13 : -0.07; // lit above, shaded below
          if (hit.full && rim >= 1.8) {
            k = 0.5;
            v += oy > 3 && rim > 4 && rim < 7 ? 0.35 : 0; // a gloss on the honey
          } else if (!comb && n > 0.62 && fine(x, y) > 0.55) k = 0.5;
          v += (fine(x, y) - 0.5) * 0.06;
        } else if (theme.ground === 'earth') {
          const f = fine(x, y);
          k = n > 0.5 ? Math.min(0.5, (n - 0.5) * 4) * (f > 0.35 ? 1 : 0.5) : 0;
          v += (f - 0.5) * 0.22 - (n < 0.36 ? 0.1 : 0);
        } else {
          // Ripples run across the wind and fade in and out with the dunes.
          const w = Math.sin(y * 0.9 + mid(x, y) * 7 + big(x, y) * 9);
          v = 0.95 + n * 0.09 + (w > 0.55 ? 0.03 : w < -0.7 ? -0.045 : 0) * (n > 0.4 ? 1 : 0.3) + (fine(x, y) - 0.5) * 0.03;
        }
        const step = theme.ground === 'sand' ? 0.02 : 0.05;
        v = Math.round(v / step) * step;
        for (let q = 0; q < 3; q++) img.data[i + q] = (base[q] + (alt[q] - base[q]) * k) * v;
        img.data[i + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
  }

  // Tufts that stand on the floor of a theme with `plants`, sway in the wind and
  // bend away from whoever walks through (bend). Drawn in the depth sort.
  let plants = [];
  function buildPlants(stage) {
    plants = [];
    const t = stage.theme.plants;
    if (!t) return;
    for (let i = 0; i < t.n; i++) {
      const x = WALL + 6 + Math.random() * (WORLD_W - WALL * 2 - 12);
      const y = WALL + 10 + Math.random() * (WORLD_H - WALL * 2 - 14);
      if (solidAt(x, y, 4) || solidAt(x, y - 6) || inSludge(x, y) || inSea(x, y - 14) || Math.hypot(x - WORLD_W / 2, y - WORLD_H / 2) < 24) continue;
      const blades = [];
      for (let b = 0; b < 5; b++) blades.push({ x: b - 2, h: Math.max(2, Math.round(t.h * (1 - Math.abs(b - 2) * 0.22) * (0.7 + Math.random() * 0.5))), c: t.colors[Math.floor(Math.random() * t.colors.length)] });
      plants.push({ x: Math.round(x), y: Math.round(y), blades, tip: Math.random() < 0.3 ? t.tip : null, bend: 0 });
    }
  }

  function updatePlants(dt) {
    for (const p of plants) {
      let push = 0;
      const feel = (x, y, r) => {
        if (Math.abs(y - p.y) < r && Math.abs(x - p.x) < r) push += x > p.x ? -1 : 1;
      };
      feel(player.x, player.y + 4, 9);
      for (const e of enemies) if (!e.hidden && !e.type.flying) feel(e.x, e.y + e.type.r, e.type.r + 3);
      p.bend += (Math.max(-1, Math.min(1, push)) * 3 - p.bend) * Math.min(1, dt * 9);
    }
  }

  function drawPlant(p) {
    const lean = p.bend + Math.sin(clock * 1.7 + p.x * 0.05 + p.y * 0.03) * 0.9;
    for (const b of p.blades) {
      const low = Math.ceil(b.h / 2);
      ctx.fillStyle = b.c;
      ctx.fillRect(p.x + b.x, p.y - low, 1, low);
      const x = p.x + b.x + Math.round(lean * 0.6 + b.x * 0.3);
      ctx.fillRect(x, p.y - b.h, 1, b.h - low);
      if (p.tip && b.x % 2 === 0) {
        ctx.fillStyle = p.tip;
        ctx.fillRect(x, p.y - b.h, 1, 1);
      }
    }
  }

  function buildFloor(theme) {
    const g = floor.getContext('2d');
    const tiles = theme.tiles;
    if (theme.planks) buildPlanks(g, theme);
    if (theme.ground) paintGround(g, theme);
    for (let ty = 0; ty < WORLD_H && !theme.planks && !theme.ground; ty += 16) {
      for (let tx = 0; tx < WORLD_W; tx += 16) {
        g.fillStyle = tiles[Math.floor(Math.random() * tiles.length)];
        g.fillRect(tx, ty, 16, 16);
        if (!theme.seamless) {
          g.fillStyle = theme.line; // tile seams
          g.fillRect(tx, ty, 16, 1);
          g.fillRect(tx, ty, 1, 16);
        }
        if (Math.random() < 0.3) {
          g.fillStyle = theme.speck;
          g.fillRect(tx + 2 + Math.floor(Math.random() * 12), ty + 2 + Math.floor(Math.random() * 12), 1, 1);
        }
        if (Math.random() < 0.08) {
          g.fillStyle = theme.line;
          const cx = tx + 3 + Math.floor(Math.random() * 8);
          const cy = ty + 3 + Math.floor(Math.random() * 8);
          g.fillRect(cx, cy, 3, 1);
          g.fillRect(cx + 2, cy + 1, 2, 1);
        }
      }
    }
    if (theme.tufts) scatterTufts(g, theme.tufts);
    if (theme.shore) scatterShore(g, theme.shore);
    // The lobby scrolls a strip of the floor that wraps round, which would cut the
    // rug in two, so it keeps a copy taken before the rug is laid.
    lobbyStrip = null;
    if (theme.rug) {
      lobbyStrip = document.createElement('canvas');
      lobbyStrip.width = W;
      lobbyStrip.height = H;
      lobbyStrip.getContext('2d').drawImage(floor, 16, 96, W, H, 0, 0, W, H);
      drawRug(g, theme.rug);
    }
    // Wall around the arena, with a lit inner edge so the border reads clearly.
    g.fillStyle = theme.wall;
    g.fillRect(0, 0, WORLD_W, WALL);
    g.fillRect(0, WORLD_H - WALL, WORLD_W, WALL);
    g.fillRect(0, 0, WALL, WORLD_H);
    g.fillRect(WORLD_W - WALL, 0, WALL, WORLD_H);
    // Its blocks, and the shadow it leaves on the floor.
    const lit = mixHex(theme.wall, theme.edge, 0.22);
    const dark = mixHex(theme.wall, '#000000', 0.4);
    const course = (x, y, w, h) => {
      g.fillStyle = mixHex(theme.wall, lit, Math.random() * 0.6);
      g.fillRect(x, y, w, h);
      g.fillStyle = lit;
      g.fillRect(x, y, w, 1);
      g.fillStyle = dark;
      g.fillRect(x + w - 1, y, 1, h);
      g.fillRect(x, y + h - 1, w, 1);
    };
    for (const y of [0, WORLD_H - WALL]) for (let x = 0; x < WORLD_W; ) {
      const w = Math.min(WORLD_W - x, 9 + Math.floor(Math.random() * 12));
      course(x, y, w, WALL);
      x += w;
    }
    for (const x of [0, WORLD_W - WALL]) for (let y = WALL; y < WORLD_H - WALL; ) {
      const h = Math.min(WORLD_H - WALL - y, 9 + Math.floor(Math.random() * 12));
      course(x, y, WALL, h);
      y += h;
    }
    g.fillStyle = 'rgba(0,0,0,0.13)';
    for (let i = 1; i <= 3; i++) {
      g.fillRect(WALL, WALL, WORLD_W - WALL * 2, i * 2);
      g.fillRect(WALL, WALL, i, WORLD_H - WALL * 2);
      g.fillRect(WORLD_W - WALL - i, WALL, i, WORLD_H - WALL * 2);
    }
    g.fillStyle = theme.edge;
    g.fillRect(WALL, WALL - 1, WORLD_W - WALL * 2, 1);
    g.fillRect(WALL, WORLD_H - WALL, WORLD_W - WALL * 2, 1);
    g.fillRect(WALL - 1, WALL - 1, 1, WORLD_H - WALL * 2 + 2);
    g.fillRect(WORLD_W - WALL, WALL - 1, 1, WORLD_H - WALL * 2 + 2);
  }

  // Forest floor dressing: grass tufts, little flowers and fallen leaves, all
  // painted into the floor canvas so they cost nothing to draw.
  function scatterTufts(g, t) {
    const pick = (a) => a[Math.floor(Math.random() * a.length)];
    const rx = () => WALL + 2 + Math.floor(Math.random() * (WORLD_W - WALL * 2 - 6));
    const ry = () => WALL + 4 + Math.floor(Math.random() * (WORLD_H - WALL * 2 - 8));
    for (let i = 0; i < 260; i++) {
      const x = rx();
      const y = ry();
      g.fillStyle = pick(t.grass);
      g.fillRect(x, y - 1, 1, 2); // three blades, the middle one tallest
      g.fillRect(x + 1, y - 2, 1, 3);
      g.fillRect(x + 2, y - 1, 1, 2);
    }
    for (let i = 0; i < 90; i++) {
      g.fillStyle = pick(t.leaf);
      g.fillRect(rx(), ry(), Math.random() < 0.5 ? 2 : 1, Math.random() < 0.5 ? 1 : 2);
    }
    for (let i = 0; i < 30; i++) {
      const x = rx();
      const y = ry();
      g.fillStyle = pick(t.flower); // four petals round a yellow centre
      g.fillRect(x - 1, y, 1, 1);
      g.fillRect(x + 1, y, 1, 1);
      g.fillRect(x, y - 1, 1, 1);
      g.fillRect(x, y + 1, 1, 1);
      g.fillStyle = PAL.y;
      g.fillRect(x, y, 1, 1);
    }
  }

  // A wooden floor: rows of boards 8 pixels wide, each row cut into boards of
  // random length, with grain, a nail at each end and now and then a knot.
  function buildPlanks(g, theme) {
    const pick = (a) => a[Math.floor(Math.random() * a.length)];
    for (let y = 0; y < WORLD_H; y += 8) {
      let x = -Math.floor(Math.random() * 40);
      while (x < WORLD_W) {
        const len = 32 + Math.floor(Math.random() * 56);
        g.fillStyle = pick(theme.tiles);
        g.fillRect(x, y, len, 8);
        g.fillStyle = theme.line; // the gaps between boards
        g.fillRect(x, y, len, 1);
        g.fillRect(x, y, 1, 8);
        for (let i = 0; i < len / 10; i++) {
          g.fillRect(x + 2 + Math.floor(Math.random() * (len - 6)), y + 2 + Math.floor(Math.random() * 5), 2 + Math.floor(Math.random() * 5), 1);
        }
        g.fillStyle = theme.speck; // nails
        g.fillRect(x + 2, y + 3, 1, 1);
        g.fillRect(x + len - 3, y + 3, 1, 1);
        if (Math.random() < 0.15) {
          g.fillStyle = theme.line; // a knot
          const kx = x + 6 + Math.floor(Math.random() * (len - 12));
          g.fillRect(kx, y + 3, 3, 2);
          g.fillRect(kx + 1, y + 2, 1, 4);
        }
        x += len;
      }
    }
  }

  // A woven rug: a border band in gold, the field in red, and a row of diamonds.
  function drawRug(g, r) {
    g.fillStyle = 'rgba(0,0,0,0.3)';
    g.fillRect(r.x + 2, r.y + 2, r.w, r.h);
    g.fillStyle = r.border;
    g.fillRect(r.x, r.y, r.w, r.h);
    g.fillStyle = r.base;
    g.fillRect(r.x + 4, r.y + 4, r.w - 8, r.h - 8);
    g.fillStyle = r.pattern;
    g.fillRect(r.x + 7, r.y + 7, r.w - 14, 1);
    g.fillRect(r.x + 7, r.y + r.h - 8, r.w - 14, 1);
    g.fillRect(r.x + 7, r.y + 7, 1, r.h - 14);
    g.fillRect(r.x + r.w - 8, r.y + 7, 1, r.h - 14);
    // A row of diamonds down the middle, gold round a red heart.
    const cy = r.y + Math.floor(r.h / 2);
    for (let x = r.x + 20; x <= r.x + r.w - 20; x += 17) {
      for (let k = -5; k <= 5; k++) {
        const half = 5 - Math.abs(k);
        g.fillStyle = r.border;
        g.fillRect(x - half, cy + k, half * 2 + 1, 1);
        if (half > 2) {
          g.fillStyle = r.pattern;
          g.fillRect(x - half + 2, cy + k, half * 2 - 3, 1);
        }
      }
    }
    // Fringe on the short ends.
    g.fillStyle = r.border;
    for (let y = r.y + 2; y < r.y + r.h - 2; y += 3) {
      g.fillRect(r.x - 3, y, 3, 1);
      g.fillRect(r.x + r.w, y, 3, 1);
    }
  }

  // Beach dressing: wind ripples in the sand, pebbles, shells, starfish and
  // strands of washed-up seaweed, painted into the floor canvas.
  function scatterShore(g, s) {
    const pick = (a) => a[Math.floor(Math.random() * a.length)];
    const rx = () => WALL + 3 + Math.floor(Math.random() * (WORLD_W - WALL * 2 - 8));
    const ry = () => WALL + 4 + Math.floor(Math.random() * (WORLD_H - WALL * 2 - 8));
    // Ripples: short wavy dashes, all running the same way, as the wind leaves them.
    g.fillStyle = '#cfa96c';
    for (let i = 0; i < 170; i++) {
      const x = rx();
      const y = ry();
      const n = 4 + Math.floor(Math.random() * 5);
      for (let k = 0; k < n; k++) g.fillRect(x + k, y + (k % 4 === 1 ? 1 : 0), 1, 1);
    }
    g.fillStyle = '#f0d8a2'; // the lit side of a few ripples
    for (let i = 0; i < 60; i++) g.fillRect(rx(), ry(), 2 + Math.floor(Math.random() * 3), 1);
    for (let i = 0; i < 70; i++) {
      g.fillStyle = pick(s.pebble);
      g.fillRect(rx(), ry(), Math.random() < 0.4 ? 2 : 1, 1);
    }
    for (let i = 0; i < 40; i++) {
      // A shell: a little fan with a dark hinge.
      const x = rx();
      const y = ry();
      g.fillStyle = pick(s.shell);
      g.fillRect(x, y, 3, 1);
      g.fillRect(x - 1, y + 1, 5, 1);
      g.fillStyle = '#b08a6a';
      g.fillRect(x + 1, y + 2, 1, 1);
    }
    for (let i = 0; i < 10; i++) {
      // A starfish: five short arms round a lighter middle.
      const x = rx();
      const y = ry();
      g.fillStyle = pick(s.star);
      g.fillRect(x - 1, y, 3, 1);
      g.fillRect(x, y - 2, 1, 2);
      g.fillRect(x - 2, y + 1, 1, 1);
      g.fillRect(x + 2, y + 1, 1, 1);
      g.fillRect(x - 3, y - 1, 1, 1);
      g.fillRect(x + 3, y - 1, 1, 1);
      g.fillStyle = PAL.y;
      g.fillRect(x, y, 1, 1);
    }
    for (let i = 0; i < 26; i++) {
      // Seaweed: a dark strand curling along the sand.
      let x = rx();
      let y = ry();
      g.fillStyle = pick(s.weed);
      for (let k = 0; k < 6 + Math.floor(Math.random() * 6); k++) {
        g.fillRect(x, y, 1, 1);
        x += 1;
        y += Math.random() < 0.5 ? 0 : Math.random() < 0.5 ? 1 : -1;
      }
    }
  }

  // ---------------------------------------------------------- obstacles
  // Solid blocks from the stage's layout. Each is a footprint rectangle in world
  // pixels that bugs, the hero, coins, bullets and enemy shots can't pass, drawn
  // as a raised block (top face OBSTACLE_RISE pixels above its front face).
  const OBSTACLE_RISE = 8;
  let obstacles = [];

  // A cut end of wood inside (x0, y0)-(x1, y1), inclusive: bark rim, heartwood,
  // growth rings with their corners left off so they read as round, and the pith.
  function woodEnd(g, x0, y0, x1, y1, rock) {
    g.fillStyle = rock.bark;
    g.fillRect(x0, y0, x1 - x0 + 1, y1 - y0 + 1);
    g.fillStyle = rock.top;
    g.fillRect(x0 + 1, y0 + 1, x1 - x0 - 1, y1 - y0 - 1);
    g.fillStyle = rock.hi;
    g.fillRect(x0 + 1, y0 + 1, x1 - x0 - 1, 1);
    g.fillStyle = rock.dark;
    for (let i = 3; x1 - x0 - 2 * i >= 3 && y1 - y0 - 2 * i >= 3; i += 3) {
      const a = x0 + i, b = y0 + i, c = x1 - i, d = y1 - i;
      g.fillRect(a + 1, b, c - a - 1, 1);
      g.fillRect(a + 1, d, c - a - 1, 1);
      g.fillRect(a, b + 1, 1, d - b - 1);
      g.fillRect(c, b + 1, 1, d - b - 1);
    }
    g.fillRect(Math.floor((x0 + x1) / 2), Math.floor((y0 + y1) / 2), 1, 1);
  }

  // Forest obstacles. A squarish footprint is a tree stump seen from above (rings
  // on top, bark in front); a long one is a fallen log with bark on top and its
  // cut end showing. Moss grows in patches on both.
  function drawWood(g, w, top, rock) {
    const across = w >= top * 3; // a log lying left to right
    const down = top >= w * 3; // a log lying top to bottom
    if (across) {
      g.fillStyle = rock.bark;
      g.fillRect(1, 1, w - 2, top - 1);
      g.fillStyle = rock.barkHi; // grain along the log
      for (let y = 3; y < top - 1; y += 3) {
        for (let x = 2; x < w - 10; x += 3 + Math.floor(Math.random() * 6)) g.fillRect(x, y, 2 + Math.floor(Math.random() * 4), 1);
      }
      woodEnd(g, w - 9, 1, w - 2, top - 1, rock);
    } else if (down) {
      g.fillStyle = rock.bark;
      g.fillRect(1, 1, w - 2, top - 1);
      g.fillStyle = rock.barkHi;
      for (let x = 3; x < w - 1; x += 3) {
        for (let y = 2; y < top - 10; y += 3 + Math.floor(Math.random() * 6)) g.fillRect(x, y, 1, 2 + Math.floor(Math.random() * 4));
      }
      woodEnd(g, 1, top - 9, w - 2, top - 1, rock);
    } else {
      woodEnd(g, 1, 1, w - 2, top - 1, rock);
    }
    // Front face: bark with vertical grooves, darker in the crease under the top.
    g.fillStyle = rock.side;
    g.fillRect(1, top, w - 2, OBSTACLE_RISE - 1);
    g.fillStyle = rock.bark;
    for (let x = 2 + Math.floor(Math.random() * 3); x < w - 2; x += 3 + Math.floor(Math.random() * 3)) {
      g.fillRect(x, top + 1, 1, OBSTACLE_RISE - 3 + Math.floor(Math.random() * 2));
    }
    g.fillStyle = PAL.k;
    g.fillRect(1, top, w - 2, 1);
    // Moss: a few clumps on the rim and down the front.
    g.fillStyle = rock.speck;
    for (let i = 0; i < Math.max(2, w / 6); i++) {
      const x = 1 + Math.floor(Math.random() * (w - 4));
      g.fillRect(x, 1, 2 + Math.floor(Math.random() * 3), 1);
      if (Math.random() < 0.5) g.fillRect(x + 1, top + 1, 1, 1 + Math.floor(Math.random() * 3));
    }
  }

  // A beach's sand wall, built like a sandcastle's: a rim of merlons with gaps
  // between them round a lower walkway on top, and packed layers down the front.
  function drawSandWall(g, w, top, rock) {
    g.fillStyle = rock.dark; // the walkway, lower than the rim
    g.fillRect(1, 1, w - 2, top - 1);
    g.fillStyle = rock.side;
    g.fillRect(4, 4, w - 8, top - 7);
    // Merlons round the rim: 3px blocks, lit on top, with 2px gaps between.
    for (let x = 1; x < w - 1; x += 5) {
      const mw = Math.min(3, w - 1 - x);
      g.fillStyle = rock.top;
      g.fillRect(x, 1, mw, 3);
      g.fillRect(x, top - 3, mw, 3);
      g.fillStyle = rock.hi;
      g.fillRect(x, 1, mw, 1);
      g.fillRect(x, top - 3, mw, 1);
    }
    for (let y = 1; y < top - 1; y += 5) {
      const mh = Math.min(3, top - 1 - y);
      g.fillStyle = rock.top;
      g.fillRect(1, y, 3, mh);
      g.fillRect(w - 4, y, 3, mh);
      g.fillStyle = rock.hi;
      g.fillRect(1, y, 3, 1);
      g.fillRect(w - 4, y, 3, 1);
    }
    // Front face: packed sand in layers, a little wetter (darker) toward the bottom.
    g.fillStyle = rock.top;
    g.fillRect(1, top, w - 2, OBSTACLE_RISE - 1);
    g.fillStyle = rock.side;
    g.fillRect(1, top + 4, w - 2, OBSTACLE_RISE - 5);
    g.fillStyle = rock.dark;
    g.fillRect(1, top, w - 2, 1);
    g.fillRect(1, top + 3, w - 2, 1);
    // Pressed-in shells and grains.
    for (let i = 0; i < w / 8; i++) {
      g.fillStyle = Math.random() < 0.5 ? PAL.w : rock.speck;
      g.fillRect(2 + Math.floor(Math.random() * (w - 4)), top + 1 + Math.floor(Math.random() * (OBSTACLE_RISE - 3)), 1, 1);
    }
  }

  // Tavern furniture. A single tile is a keg standing on end (its lid, hoops round
  // its staves); a long block is a bench, or the bar counter with bottles on it
  // when it is very long; anything else is a table with a mug and a candle on it.
  function drawTavern(g, w, top, rock) {
    const R = OBSTACLE_RISE;
    if (w === 16 && top === 16) {
      g.clearRect(0, 0, w, top + R);
      g.fillStyle = PAL.k; // outline: the lid's rim and the body under it
      discOn(g, 7.5, 8, 8);
      g.fillRect(0, 8, w, top + R - 9);
      g.fillRect(1, top + R - 1, w - 2, 1);
      g.fillStyle = rock.side;
      g.fillRect(1, 8, w - 2, top + R - 9);
      discOn(g, 7.5, 8, 7);
      g.fillStyle = rock.top;
      discOn(g, 7.5, 8, 6);
      g.fillStyle = rock.hoop; // the hoop round the lid
      for (let a = 0; a < 6.28; a += 0.2) g.fillRect(Math.round(7.5 + Math.cos(a) * 6.5), Math.round(8 + Math.sin(a) * 6.5), 1, 1);
      g.fillStyle = rock.dark; // lid boards and the bung
      g.fillRect(3, 6, 10, 1);
      g.fillRect(3, 10, 10, 1);
      g.fillRect(7, 7, 2, 2);
      g.fillStyle = rock.dark; // staves down the front, with two hoops
      for (let x = 3; x < w - 2; x += 3) g.fillRect(x, top + 1, 1, R - 2);
      g.fillStyle = rock.hoop;
      g.fillRect(1, top + 1, w - 2, 1);
      g.fillRect(1, top + R - 3, w - 2, 1);
      return;
    }
    const long = w >= top * 3 || top >= w * 3;
    const across = w >= top;
    // The top: boards running the long way, lit on the back and left edges.
    g.fillStyle = rock.top;
    g.fillRect(1, 1, w - 2, top - 1);
    g.fillStyle = rock.dark;
    if (across) for (let y = 6; y < top - 1; y += 5) g.fillRect(1, y, w - 2, 1);
    else for (let x = 6; x < w - 1; x += 5) g.fillRect(x, 1, 1, top - 1);
    g.fillStyle = rock.side; // grain
    for (let i = 0; i < (w * top) / 40; i++) {
      const x = 2 + Math.floor(Math.random() * (w - 6));
      const y = 2 + Math.floor(Math.random() * (top - 4));
      if (across) g.fillRect(x, y, 2 + Math.floor(Math.random() * 3), 1);
      else g.fillRect(x, y, 1, 2 + Math.floor(Math.random() * 3));
    }
    g.fillStyle = rock.hi;
    g.fillRect(1, 1, w - 2, 1);
    g.fillRect(1, 1, 1, top - 1);
    // The front: an apron under the edge of the top; a table's legs stand below it.
    g.fillStyle = rock.side;
    g.fillRect(1, top, w - 2, long ? R - 1 : 3);
    g.fillStyle = PAL.k;
    g.fillRect(1, top, w - 2, 1);
    if (!long) {
      g.fillStyle = 'rgba(0,0,0,0.55)'; // the dark under the table, between its legs
      g.fillRect(1, top + 3, w - 2, R - 4);
      g.fillStyle = rock.side;
      g.fillRect(2, top + 3, 2, R - 4);
      g.fillRect(w - 4, top + 3, 2, R - 4);
    } else {
      g.fillStyle = rock.dark; // panels down the counter or bench
      for (let x = 8; x < w - 4; x += 16) g.fillRect(x, top + 2, 1, R - 3);
    }
    if (long && w >= 128) {
      // The bar counter: a row of bottles and the odd mug along it.
      const bottles = ['#2f7a3a', '#9a5a1e', '#7a1e2e', '#2a4a8a'];
      for (let x = 5; x < w - 6; x += 7 + Math.floor(Math.random() * 6)) {
        if (Math.random() < 0.25) {
          g.fillStyle = PAL.w; // a mug of beer
          g.fillRect(x, 4, 4, 1);
          g.fillStyle = PAL.y;
          g.fillRect(x, 5, 4, 4);
          g.fillStyle = PAL.k;
          g.fillRect(x + 4, 6, 1, 2);
          continue;
        }
        g.fillStyle = PAL.k;
        g.fillRect(x, 3, 3, 8);
        g.fillStyle = bottles[Math.floor(Math.random() * bottles.length)];
        g.fillRect(x, 6, 3, 5);
        g.fillRect(x + 1, 3, 1, 3);
        g.fillStyle = PAL.w; // a glint
        g.fillRect(x, 7, 1, 2);
      }
    } else if (!long) {
      // A table: a mug of beer and a candle.
      const mx = 4 + Math.floor(Math.random() * (w - 14));
      g.fillStyle = PAL.w;
      g.fillRect(mx, 5, 4, 1);
      g.fillStyle = PAL.y;
      g.fillRect(mx, 6, 4, 4);
      g.fillStyle = PAL.k;
      g.fillRect(mx + 4, 7, 1, 2);
      const cx = w - 7 - Math.floor(Math.random() * 6);
      g.fillStyle = PAL.w;
      g.fillRect(cx, top - 9, 2, 4);
      g.fillStyle = PAL.y;
      g.fillRect(cx, top - 11, 2, 2);
      g.fillStyle = PAL.o;
      g.fillRect(cx, top - 10, 1, 1);
    }
  }

  // Barnacles and a fringe of seaweed on a beach rock.
  function barnacles(g, w, top, pal) {
    for (let i = 0; i < Math.max(3, (w * top) / 60); i++) {
      const x = 2 + Math.floor(Math.random() * (w - 5));
      const y = 2 + Math.floor(Math.random() * (top + OBSTACLE_RISE - 6));
      g.fillStyle = pal.speck;
      g.fillRect(x, y, 2, 2);
      g.fillStyle = pal.dark;
      g.fillRect(x + 1, y + 1, 1, 1);
    }
    g.fillStyle = '#3e6a32';
    for (let x = 2; x < w - 2; x += 2 + Math.floor(Math.random() * 3)) {
      g.fillRect(x, top + OBSTACLE_RISE - 2 - Math.floor(Math.random() * 3), 1, 3);
    }
  }

  // Weathers a finished block: uneven colour, a rim lit from the top left, and a
  // front face that darkens toward the floor. The outline stays as it is.
  function ageBlock(g, w, top) {
    const h = top + OBSTACLE_RISE;
    const img = g.getImageData(0, 0, w, h);
    const n = noiseMap(5);
    const ox = Math.floor(Math.random() * 200);
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const i = (y * w + x) * 4;
        let v = 0.9 + n(x + ox, y) * 0.2 + (Math.random() - 0.5) * 0.05;
        if (y > top) v *= 1.02 - ((y - top) / OBSTACLE_RISE) * 0.42;
        else if (y < 3 || x < 3) v += 0.1;
        else if (x > w - 4 || y > top - 3) v -= 0.13;
        for (let q = 0; q < 3; q++) img.data[i + q] *= v;
      }
    }
    g.putImageData(img, 0, 0);
  }

  // Wax cells on a hive block, some still holding honey.
  function combBlock(g, w, top, pal) {
    for (let r = 0, y = 4; y < top - 5; y += 5, r++) {
      for (let x = r % 2 ? 7 : 4; x < w - 6; x += 6) {
        const honey = Math.random() < 0.22;
        g.fillStyle = honey ? '#c8842a' : pal.dark;
        g.fillRect(x, y, 4, 3);
        g.fillRect(x + 1, y - 1, 2, 5);
        g.fillStyle = honey ? '#ffd27a' : pal.hi;
        g.fillRect(x + 1, y + (honey ? 0 : 4), honey ? 1 : 2, 1);
      }
    }
    // Honey run over the edge.
    for (let x = 4 + Math.floor(Math.random() * 8); x < w - 4; x += 9 + Math.floor(Math.random() * 14)) {
      const n = 2 + Math.floor(Math.random() * 4);
      g.fillStyle = '#c8842a';
      g.fillRect(x, top - 1, 2, n + 1);
      g.fillStyle = '#ffd27a';
      g.fillRect(x, top + n - 1, 1, 1);
    }
  }

  // Moss that creeps over a mire block and hangs down its front, with toadstools.
  function mossBlock(g, w, top, pal) {
    const moss = ['#34623a', '#28503a', '#4c7a40']; // duller than the bugs
    const n = noiseMap(8);
    const ox = Math.floor(Math.random() * 200);
    for (let y = 1; y < top; y++) {
      for (let x = 1; x < w - 1; x++) {
        const v = n(x + ox, y);
        if (v < 0.6) continue;
        g.fillStyle = moss[v > 0.78 ? 2 : v < 0.66 ? 1 : 0];
        g.fillRect(x, y, 1, 1);
      }
    }
    for (let x = 1; x < w - 1; x++) {
      const v = n(x + ox, top);
      if (v < 0.45) continue;
      g.fillStyle = moss[x % 3 === 0 ? 1 : 0];
      g.fillRect(x, top, 1, 1 + Math.floor(v * 5 * Math.random()));
    }
    for (let i = 0; i < w / 18; i++) {
      const x = 3 + Math.floor(Math.random() * (w - 8));
      const y = 4 + Math.floor(Math.random() * Math.max(1, top - 9));
      g.fillStyle = '#e8d8b8';
      g.fillRect(x + 1, y + 2, 1, 2);
      g.fillStyle = '#d8586a';
      g.fillRect(x, y, 3, 2);
      g.fillStyle = '#ffd8d0';
      g.fillRect(x, y, 1, 1);
    }
  }

  function buildObstacles(stage) {
    const rock = stage.theme.rock;
    obstacles = stage.obstacles.map(([tx, ty, tw, th]) => {
      const o = { x: tx * 16, y: ty * 16, w: tw * 16, h: th * 16 };
      const c = document.createElement('canvas');
      c.width = o.w;
      c.height = o.h + OBSTACLE_RISE; // drawn RISE pixels up, so its bottom meets the footprint's
      const g = c.getContext('2d');
      const top = o.h; // the top face is the footprint raised; the front face is below it
      g.fillStyle = PAL.k;
      g.fillRect(0, 0, o.w, c.height);
      if (rock.wood) {
        drawWood(g, o.w, top, rock);
        ageBlock(g, o.w, top);
        o.img = c;
        return o;
      }
      if (rock.tavern) {
        drawTavern(g, o.w, top, rock);
        ageBlock(g, o.w, top);
        o.img = c;
        return o;
      }
      if (rock.sand && (o.w >= o.h * 2 || o.h >= o.w * 2)) {
        drawSandWall(g, o.w, top, rock);
        ageBlock(g, o.w, top);
        o.img = c;
        return o;
      }
      const pal = rock.sand ? rock.stone : rock; // a beach's rocks use its stone colours
      g.fillStyle = pal.top;
      g.fillRect(1, 1, o.w - 2, top - 1);
      g.fillStyle = pal.hi; // lit back and left edges
      g.fillRect(1, 1, o.w - 2, 1);
      g.fillRect(1, 1, 1, top - 1);
      g.fillStyle = pal.side;
      g.fillRect(1, top, o.w - 2, OBSTACLE_RISE - 1);
      g.fillStyle = pal.dark; // the crease where top meets front
      g.fillRect(1, top, o.w - 2, 1);
      // Cracks down the front and chips on top.
      for (let x = 3 + Math.floor(Math.random() * 4); x < o.w - 2; x += 4 + Math.floor(Math.random() * 6)) {
        g.fillRect(x, top + 2, 1, 2 + Math.floor(Math.random() * 3));
      }
      for (let i = 0; i < (o.w * top) / 40; i++) {
        g.fillStyle = Math.random() < 0.2 ? pal.speck : Math.random() < 0.5 ? pal.dark : pal.hi;
        g.fillRect(3 + Math.floor(Math.random() * (o.w - 6)), 3 + Math.floor(Math.random() * (top - 5)), Math.random() < 0.5 ? 2 : 1, 1);
      }
      if (rock.sand) barnacles(g, o.w, top, pal);
      if (rock.comb) combBlock(g, o.w, top, pal);
      ageBlock(g, o.w, top);
      if (rock.moss) mossBlock(g, o.w, top, pal);
      o.img = c;
      return o;
    });
  }

  // Pushes a circle at (x, y) with radius r out of one obstacle. Returns the new
  // centre, or null if they don't touch.
  function pushOut(o, x, y, r) {
    const cx = Math.max(o.x, Math.min(o.x + o.w, x));
    const cy = Math.max(o.y, Math.min(o.y + o.h, y));
    const dx = x - cx;
    const dy = y - cy;
    const d2 = dx * dx + dy * dy;
    if (d2 >= r * r) return null;
    if (d2 > 0) {
      const d = Math.sqrt(d2);
      return { x: cx + (dx / d) * r, y: cy + (dy / d) * r };
    }
    // The centre is inside: leave by the nearest side.
    const sides = [[x - o.x, o.x - r, y], [o.x + o.w - x, o.x + o.w + r, y], [y - o.y, x, o.y - r], [o.y + o.h - y, x, o.y + o.h + r]];
    sides.sort((a, b) => a[0] - b[0]);
    return { x: sides[0][1], y: sides[0][2] };
  }

  // Moves a thing (anything with x and y) out of every obstacle; oy shifts the
  // circle down to its feet. Returns the last obstacle it touched, or null.
  function collide(t, r, oy = 0) {
    let hit = null;
    for (const o of obstacles) {
      const p = pushOut(o, t.x, t.y + oy, r);
      if (!p) continue;
      t.x = p.x;
      t.y = p.y - oy;
      hit = o;
    }
    return hit;
  }

  // Is a point inside an obstacle? lift grows each block upward, so shots that
  // visually hit its top face are stopped too.
  function solidAt(x, y, lift = 0) {
    return obstacles.some((o) => x >= o.x && x < o.x + o.w && y >= o.y - lift && y < o.y + o.h);
  }

  // ------------------------------------------------------- stage hazards
  // Sludge slows the hero (SLUDGE_SLOW) while their feet are in it. A vent idles
  // for VENT_IDLE seconds, warns for VENT_WARN (bubbles and a blinking ring), then
  // erupts for VENT_ERUPT: the gas cloud hurts the hero, and deals VENT_DMG once to
  // every bug inside it.
  const SLUDGE_SLOW = 0.55;
  const VENT_IDLE = [5, 9];
  const VENT_WARN = 1.3;
  const VENT_ERUPT = 0.9;
  const VENT_R = 24;
  const VENT_DMG = 2;
  let sludge = [];
  let vents = [];
  let goo = null; // the sludge colours of this stage
  // Egg sacs (the Hive): idle for EGG_IDLE seconds of active spawning, wobble for
  // EGG_WARN, then hatch EGG_BROOD runners and leave a husk that regrows over
  // EGG_REGROW. Shooting one (EGG_HP) before it hatches destroys it the same way.
  const EGG_IDLE = [9, 15];
  const EGG_WARN = 1.6;
  const EGG_REGROW = 14;
  const EGG_HP = 4;
  const EGG_BROOD = 2;
  const EGG_R = 7;
  let eggs = [];
  // Spider webs (the Forest) slow the hero to WEB_SLOW while their feet are in one.
  // Branches fall from the canopy every BRANCH_GAP seconds while a wave is on: a
  // shadow grows near the hero for BRANCH_WARN (the branch is seen dropping for the
  // last BRANCH_FALL), then it crashes down, hurting the hero and dealing BRANCH_DMG
  // to every bug within BRANCH_R.
  const WEB_SLOW = 0.45;
  const BRANCH_GAP = [3, 6];
  const BRANCH_WARN = 1.4;
  const BRANCH_FALL = 0.3;
  const BRANCH_R = 16;
  const BRANCH_DMG = 4;
  const BRANCH_SPREAD = 50; // how far from the hero a branch can be aimed
  let webs = [];
  // In the Tavern beer mugs fall instead (falls: 'glass'), on the same timing but
  // every MUG_GAP, and each leaves a patch of broken glass that hurts the hero who
  // steps in it for GLASS_LIFE. Drops of strong drink fall near the hero every
  // DRIP_GAP: after DRIP_WARN, one that lands within DRIP_R of the hero's feet
  // leaves him drunk for DRUNK_TIME, with his movement turned round, and splashes
  // the screen with drink that runs down and fades over SPLASH_TIME. Every drop
  // leaves a puddle of PUDDLE_R for PUDDLE_LIFE that does the same to a hero who
  // steps in it.
  const MUG_GAP = [2.2, 4.2];
  const GLASS_LIFE = 9;
  const GLASS_R = 11;
  const DRIP_GAP = [2.5, 4.5];
  const DRIP_WARN = 1.1;
  const DRIP_R = 18;
  const DRIP_SPREAD = 44;
  const DRUNK_TIME = 3.5;
  const SPLASH_TIME = 2.4;
  const PUDDLE_R = 14;
  const PUDDLE_LIFE = 5;
  const SPILL = '#d89a2a'; // beer and spirits spilt on the boards

  let fallKind = null; // what falls on this stage: 'branch', 'glass' or null
  let glass = []; // broken glass on the floor: { x, y, t, shards: [[dx, dy, len, dir]] }
  let drips = []; // drops falling: { x, y, t }
  let puddles = []; // drink left by the drops: { x, y, t, blobs: [[dx, dy, r]] }
  let splash = null; // drink on the screen: { t, blobs: [{ x, y, r, runs: [[dx, len, w]] }] }
  let aleTrail = []; // an ale slug's trail of beer: { x, y, t } (updateSlug)
  let dripT = Infinity; // seconds to the next drop, or Infinity on a stage without them
  let branches = []; // falling: { x, y, t }
  let branchT = 0; // seconds to the next branch, or Infinity on a stage without them
  // The sea (the Beach) covers the top of the arena down to a wavy shore line near
  // sea.y, and the hero wades through it at WATER_SLOW. While a wave is on, a rogue
  // wave builds every SURGE_GAP seconds: the swell rises and the line it will reach
  // blinks for SURGE_WARN, then the water rushes up the beach for SURGE_RUSH and
  // drains back over SURGE_BACK. The rush hurts the hero and deals SURGE_DMG to
  // every bug on the ground it washes over, shoving them down the beach.
  const WATER_SLOW = 0.7;
  const SURGE_GAP = [9, 14];
  const SURGE_WARN = 1.8;
  const SURGE_RUSH = 0.55;
  const SURGE_BACK = 1.1;
  const SURGE_REACH = [120, 185]; // world y the water reaches, picked at random
  const SURGE_DMG = 3;
  let sea = null; // { y, shore: the shore line's y for each world x }
  let surge = null; // the rogue wave under way: { mode, t, reach, hitHero, hit }
  let surgeT = Infinity; // seconds to the next one, or Infinity without a sea
  const hazardLayer = offscreen(); // sludge and webs, baked once per run

  function discOn(c, x, y, rad) {
    for (let dy = -rad; dy <= rad; dy++) {
      const w = Math.round(Math.sqrt(rad * rad - dy * dy));
      c.fillRect(Math.round(x) - w, Math.round(y) + dy, w * 2 + 1, 1);
    }
  }

  // A 1px line of pixels, so it stays crisp.
  function lineOn(c, x0, y0, x1, y1) {
    const n = Math.max(1, Math.round(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))));
    for (let i = 0; i <= n; i++) c.fillRect(Math.round(x0 + ((x1 - x0) * i) / n), Math.round(y0 + ((y1 - y0) * i) / n), 1, 1);
  }

  // A web's spoke angles, a little uneven. Kept on the web so a temporary one,
  // redrawn every frame, doesn't flicker.
  function webSpokes() {
    const spokes = [];
    for (let i = 0; i < 9; i++) spokes.push((i / 9) * Math.PI * 2 + (Math.random() - 0.5) * 0.35);
    return spokes;
  }

  // A spider web: uneven spokes and rings of thread that sag a little between them.
  function webOn(c, x, y, r, spokes) {
    const n = spokes.length;
    c.fillStyle = 'rgba(244,244,244,0.45)';
    for (const a of spokes) lineOn(c, x, y, x + Math.cos(a) * r, y + Math.sin(a) * r);
    for (let k = 1; k <= 4; k++) {
      const rr = (r * k) / 4.3;
      for (let i = 0; i < n; i++) {
        const a = spokes[i];
        const b = spokes[(i + 1) % n];
        const mid = (a + (i + 1 === n ? b + Math.PI * 2 : b)) / 2;
        const sag = rr * 0.86;
        lineOn(c, x + Math.cos(a) * rr, y + Math.sin(a) * rr, x + Math.cos(mid) * sag, y + Math.sin(mid) * sag);
        lineOn(c, x + Math.cos(mid) * sag, y + Math.sin(mid) * sag, x + Math.cos(b) * rr, y + Math.sin(b) * rr);
      }
    }
    // Brighter knots where the threads cross, and a dense hub.
    c.fillStyle = 'rgba(244,244,244,0.7)';
    for (const a of spokes) {
      for (let k = 1; k <= 4; k++) c.fillRect(Math.round(x + (Math.cos(a) * r * k) / 4.3), Math.round(y + (Math.sin(a) * r * k) / 4.3), 1, 1);
    }
    c.fillRect(Math.round(x) - 1, Math.round(y) - 1, 3, 3);
  }

  // The discs a pool is made of: [dx, dy, r].
  function sludgeLumps(s) {
    return [[0, 0, s.r], [s.r * 0.5, s.r * 0.25, s.r * 0.6], [-s.r * 0.5, -s.r * 0.2, s.r * 0.55], [s.r * 0.1, -s.r * 0.45, s.r * 0.5]];
  }

  function buildHazards(stage) {
    const hz = stage.hazards || {};
    goo = hz.goo;
    sludge = (hz.sludge || []).map(([x, y, rad]) => ({ x, y, r: rad }));
    vents = (hz.vents || []).map(([x, y]) => ({ x, y, mode: 'idle', t: 2 + Math.random() * 6, hit: false }));
    webs = (hz.webs || []).map(([x, y, rad]) => ({ x, y, r: rad, spokes: webSpokes() }));
    branches = [];
    fallKind = hz.falls || (hz.branches ? 'branch' : null);
    branchT = fallKind ? 3 + Math.random() * 2 : Infinity;
    glass = [];
    drips = [];
    puddles = [];
    splash = null;
    aleTrail = [];
    dripT = hz.drips ? 2 + Math.random() * 2 : Infinity;
    eggs = (hz.eggs || []).map(([x, y]) => ({
      x, y, egg: true, hp: EGG_HP, mode: 'idle', t: EGG_IDLE[0] + Math.random() * (EGG_IDLE[1] - EGG_IDLE[0]), flash: 0, shake: 0,
    }));
    const c = hazardLayer.getContext('2d');
    c.clearRect(0, 0, WORLD_W, WORLD_H);
    for (const s of sludge) {
      // A lumpy blob: a dark rim, the muck, and a few lighter swirls.
      const lumps = sludgeLumps(s);
      c.fillStyle = goo.rim;
      for (const [dx, dy, lr] of lumps) discOn(c, s.x + dx, s.y + dy, Math.round(lr) + 2);
      c.fillStyle = goo.base;
      for (const [dx, dy, lr] of lumps) discOn(c, s.x + dx, s.y + dy, Math.round(lr));
      c.fillStyle = goo.light;
      for (const [dx, dy, lr] of lumps) discOn(c, s.x + dx - 2, s.y + dy - 2, Math.round(lr * 0.55));
      c.fillStyle = goo.speck;
      for (let i = 0; i < s.r / 2; i++) {
        const a = Math.random() * Math.PI * 2;
        const d = Math.random() * s.r * 0.8;
        c.fillRect(Math.round(s.x + Math.cos(a) * d), Math.round(s.y + Math.sin(a) * d), 2, 1);
      }
    }
    for (const w of webs) webOn(c, w.x, w.y, w.r, w.spokes);
    buildSea(hz.sea, c);
  }

  // The sea's water, deeper and bluer toward the horizon, with a band of wet sand
  // below the shore line. The moving foam and the rogue wave are drawn live.
  function buildSea(def, c) {
    surge = null;
    sea = null;
    surgeT = Infinity;
    if (!def) return;
    const shore = [];
    const ph = Math.random() * 6;
    for (let x = 0; x < WORLD_W; x++) shore.push(Math.round(def.y + Math.sin(x * 0.045 + ph) * 3 + Math.sin(x * 0.13 + ph * 2) * 1.5));
    sea = { y: def.y, shore };
    surgeT = 6 + Math.random() * 3;
    for (let x = WALL; x < WORLD_W - WALL; x++) {
      const s = shore[x];
      c.fillStyle = '#1d5a86';
      c.fillRect(x, WALL, 1, s - WALL);
      c.fillStyle = '#26709e';
      c.fillRect(x, WALL + 12, 1, s - WALL - 12);
      c.fillStyle = '#3089b8';
      c.fillRect(x, WALL + 26, 1, s - WALL - 26);
      c.fillStyle = '#4aa8d0'; // the shallows, where the sand shows through
      c.fillRect(x, s - 6, 1, 6);
      c.fillStyle = 'rgba(120,80,30,0.22)'; // wet sand
      c.fillRect(x, s, 1, 7 + ((x * 7) % 3));
    }
  }

  // The shore line's y at world x.
  function shoreAt(x) {
    return sea.shore[Math.max(0, Math.min(WORLD_W - 1, Math.round(x)))];
  }

  function inSea(x, y) {
    return !!sea && y < shoreAt(x);
  }

  // How far down the beach the rogue wave's water reaches now (world y), or null.
  function surgeFront() {
    if (!surge || surge.mode === 'warn') return null;
    if (surge.mode === 'rush') {
      const k = 1 - surge.t / SURGE_RUSH;
      return sea.y + (surge.reach - sea.y) * (1 - (1 - k) * (1 - k)); // fast, then easing
    }
    return sea.y + (surge.reach - sea.y) * (surge.t / SURGE_BACK);
  }

  function inSludge(x, y) {
    // The drawn blob is lumpy; r is close to its average reach.
    return sludge.some((s) => Math.hypot(x - s.x, y - s.y) < s.r);
  }

  function inWeb(x, y) {
    return webs.some((w) => Math.hypot(x - w.x, y - w.y) < w.r - 2);
  }

  // Aims a branch near the hero, on open ground and apart from the others falling.
  function dropBranch() {
    const p = player;
    for (let tries = 0; tries < 12; tries++) {
      // Now and then it comes straight down on the hero.
      const spread = Math.random() < 0.3 ? 8 : BRANCH_SPREAD;
      const x = Math.min(WORLD_W - WALL - 12, Math.max(WALL + 12, p.x + (Math.random() - 0.5) * 2 * spread));
      const y = Math.min(WORLD_H - WALL - 10, Math.max(WALL + 14, p.y + 4 + (Math.random() - 0.5) * 2 * spread));
      if (obstacles.some((o) => pushOut(o, x, y, 8))) continue;
      if (branches.some((b) => Math.hypot(b.x - x, b.y - y) < BRANCH_R * 2)) continue;
      branches.push({ x, y, t: 0 });
      if (fallKind === 'glass') sfx.mugFall();
      else sfx.creak();
      return;
    }
  }

  // A splash of drink soaks into the boards, a ragged blot on the decals.
  function spill(x, y, r) {
    decalCtx.fillStyle = SPILL;
    decalCtx.globalAlpha = 0.45;
    discOn(decalCtx, x, y, Math.round(r * 0.6));
    for (let i = 0; i < 6; i++) {
      const a = Math.random() * Math.PI * 2;
      discOn(decalCtx, x + Math.cos(a) * r * 0.6, y + Math.sin(a) * r * 0.45, 1 + Math.floor(Math.random() * 3));
    }
    decalCtx.globalAlpha = 1;
  }

  // Aims a drop of drink near the hero, now and then right at him.
  function dropDrip() {
    const p = player;
    for (let tries = 0; tries < 12; tries++) {
      const spread = Math.random() < 0.4 ? 6 : DRIP_SPREAD;
      const x = Math.min(WORLD_W - WALL - 8, Math.max(WALL + 8, p.x + (Math.random() - 0.5) * 2 * spread));
      const y = Math.min(WORLD_H - WALL - 8, Math.max(WALL + 12, p.y + 4 + (Math.random() - 0.5) * 2 * spread));
      if (obstacles.some((o) => pushOut(o, x, y, 4))) continue;
      drips.push({ x, y, t: 0 });
      return;
    }
  }

  // The drop lands: a splash, and a hero standing under it is left drunk.
  function dripLand(d) {
    burst(d.x, d.y, SPILL, 8, 60);
    burst(d.x, d.y, PAL.y, 4, 40);
    spill(d.x, d.y, 5);
    // A puddle of drink, a main pool with a few splashes round its edge.
    const blobs = [[0, 0, PUDDLE_R - 3]];
    for (let i = 0; i < 5; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = PUDDLE_R - 6 + Math.random() * 4;
      blobs.push([Math.cos(a) * r, Math.sin(a) * r * 0.7, 2 + Math.floor(Math.random() * 3)]);
    }
    puddles.push({ x: d.x, y: d.y, t: 0, blobs });
    const p = player;
    if (canHurt() && Math.hypot(p.x - d.x, p.y + 4 - d.y) < DRIP_R) {
      if (!(p.drunk > 0)) sfx.drunk();
      p.drunk = DRUNK_TIME;
      burst(p.x, p.y - 8, PAL.y, 10, 50);
      splashScreen();
    } else if (Math.hypot(p.x - d.x, p.y - d.y) < 160) {
      sfx.drip();
    }
  }

  // Splashes the screen with blobs of drink, each with a few runs dripping down.
  function splashScreen() {
    const blobs = [];
    const n = 7 + Math.floor(Math.random() * 4);
    for (let i = 0; i < n; i++) {
      // Spread across the screen in columns, so they don't pile up in one place.
      const x = ((i + 0.2 + Math.random() * 0.6) / n) * W;
      const y = 8 + Math.random() * (H - 50);
      const r = 5 + Math.floor(Math.random() * 10);
      const runs = [];
      const m = Math.floor(Math.random() * 3);
      for (let k = 0; k < m; k++) {
        runs.push([Math.round((Math.random() - 0.5) * r * 1.2), 10 + Math.random() * 30, 1 + Math.floor(Math.random() * 2)]);
      }
      blobs.push({ x, y, r, runs, dots: [0, 1, 2].map(() => [(Math.random() - 0.5) * r * 4, (Math.random() - 0.5) * r * 3, 1 + Math.floor(Math.random() * 2)]) });
    }
    splash = { t: 0, blobs };
  }

  // A puddle's size, from 1 down to 0 over its last second.
  function puddleSize(u) {
    return Math.min(1, PUDDLE_LIFE - u.t);
  }

  function inGlass(x, y) {
    return glass.some((g) => Math.hypot(x - g.x, (y - g.y) * 1.3) < GLASS_R);
  }

  // The branch lands: bugs, barrels and egg sacs under it are hit, then the hero.
  function branchCrash(b) {
    for (const e of enemies.slice()) {
      if (e.hidden || !enemies.includes(e)) continue;
      const d = Math.hypot(e.x - b.x, e.y - b.y);
      if (d < BRANCH_R + e.type.r) hitEnemy(e, BRANCH_DMG, ((e.x - b.x) / (d || 1)) * 110, ((e.y - b.y) / (d || 1)) * 110);
    }
    for (const bar of barrelsNear(b.x, b.y, BRANCH_R)) hitBarrel(bar, BRANCH_DMG);
    const p = player;
    if (fallKind === 'glass') {
      // The mug shatters: foam and beer splash out, and glass is left on the floor.
      burst(b.x, b.y, PAL.y, 10, 90);
      burst(b.x, b.y, PAL.w, 8, 80);
      burst(b.x, b.y, '#a8d8e8', 10, 110);
      spill(b.x, b.y, 9);
      const shards = [];
      for (let i = 0; i < 12; i++) {
        const a = Math.random() * Math.PI * 2;
        const r = Math.sqrt(Math.random()) * (GLASS_R - 2);
        shards.push([Math.round(Math.cos(a) * r), Math.round(Math.sin(a) * r * 0.7), 1 + Math.floor(Math.random() * 3), Math.floor(Math.random() * 3)]);
      }
      glass.push({ x: b.x, y: b.y, t: 0, shards });
      if (Math.hypot(p.x - b.x, p.y - b.y) < 200) {
        shake = Math.max(shake, 4);
        sfx.shatter();
      }
    } else {
      const leaf = STAGES[stageIdx].theme.tufts ? STAGES[stageIdx].theme.tufts.leaf : [PAL.o];
      burst(b.x, b.y, leaf[0], 10, 90);
      burst(b.x, b.y, leaf[1] || PAL.o, 8, 70);
      burst(b.x, b.y, PAL.g, 8, 80);
      // The broken branch stays on the floor and fades with the other decals.
      const img = SPR.branch;
      decalCtx.globalAlpha = 0.75;
      decalCtx.drawImage(img, Math.round(b.x - img.width / 2), Math.round(b.y - img.height / 2));
      decalCtx.globalAlpha = 1;
      if (Math.hypot(p.x - b.x, p.y - b.y) < 200) {
        shake = Math.max(shake, 5);
        sfx.crash();
      }
    }
    if (canHurt() && Math.hypot(p.x - b.x, p.y + 4 - b.y) < BRANCH_R) hurtPlayer();
  }

  function updateStageHazards(dt) {
    const p = player;
    for (const v of vents) {
      v.t -= dt;
      if (v.mode === 'idle' && v.t <= 0) {
        v.mode = 'warn';
        v.t = VENT_WARN;
        if (Math.hypot(v.x - p.x, v.y - p.y) < 200) sfx.ventWarn();
      } else if (v.mode === 'warn') {
        if (Math.random() < dt * 20) particles.push({ x: v.x + (Math.random() - 0.5) * 8, y: v.y, vx: (Math.random() - 0.5) * 10, vy: -20 - Math.random() * 20, life: 0.4, max: 0.4, color: PAL.g, size: 1 });
        if (v.t <= 0) {
          v.mode = 'erupt';
          v.t = VENT_ERUPT;
          v.hit = false;
          burst(v.x, v.y, PAL.g, 18, 90);
          if (Math.hypot(v.x - p.x, v.y - p.y) < 220) {
            sfx.ventErupt();
            shake = Math.max(shake, 3);
          }
        }
      } else if (v.mode === 'erupt') {
        if (!v.hit) {
          // The burst hits every bug in the cloud once.
          v.hit = true;
          for (const e of enemies.slice()) {
            if (e.hidden || !enemies.includes(e)) continue;
            const d = Math.hypot(e.x - v.x, e.y - v.y);
            if (d < VENT_R + e.type.r) hitEnemy(e, VENT_DMG, ((e.x - v.x) / (d || 1)) * 120, ((e.y - v.y) / (d || 1)) * 120);
          }
        }
        if (canHurt() && Math.hypot(p.x - v.x, p.y + 3 - v.y) < VENT_R) {
          hurtPlayer();
          if (state !== 'play') return;
        }
        if (v.t <= 0) {
          v.mode = 'idle';
          v.t = VENT_IDLE[0] + Math.random() * (VENT_IDLE[1] - VENT_IDLE[0]);
        }
      }
    }
    // Egg sacs only count down while the wave is still spawning (never on the boss wave).
    const brooding = toSpawn > 0 && wave < WAVES_PER_STAGE;
    for (const g of eggs) {
      g.flash -= dt;
      g.shake = Math.max(0, g.shake - dt * 8);
      if (g.mode === 'husk') {
        if ((g.t -= dt) <= 0) {
          g.mode = 'idle';
          g.hp = EGG_HP;
          g.t = EGG_IDLE[0] + Math.random() * (EGG_IDLE[1] - EGG_IDLE[0]);
        }
        continue;
      }
      // The hero can't walk through a sac.
      const dx = p.x - g.x;
      const dy = p.y + 3 - g.y;
      const d = Math.hypot(dx, dy) || 1;
      if (d < EGG_R + PLAYER_RADIUS) {
        p.x += (dx / d) * (EGG_R + PLAYER_RADIUS - d);
        p.y += (dy / d) * (EGG_R + PLAYER_RADIUS - d);
      }
      if (g.mode === 'idle') {
        if (brooding && (g.t -= dt) <= 0) {
          g.mode = 'warn';
          g.t = EGG_WARN;
          if (Math.hypot(g.x - p.x, g.y - p.y) < 220) sfx.eggWarn();
        }
      } else if ((g.t -= dt) <= 0) {
        // Hatch: a few runners burst out.
        g.mode = 'husk';
        g.t = EGG_REGROW;
        burst(g.x, g.y, PAL.l, 12, 80);
        burst(g.x, g.y, PAL.w, 5, 50);
        sfx.hatch();
        for (let i = 0; i < EGG_BROOD && enemies.length < MAX_ENEMIES; i++) {
          spawnEnemyAt('runner', g.x + (i - (EGG_BROOD - 1) / 2) * 10, g.y + 4);
        }
      }
    }

    // Muck splashes up round the hero's feet while wading.
    if (p.moving && !p.dash && inSludge(p.x, p.y + 4) && Math.random() < dt * 14) {
      particles.push({ x: p.x + (Math.random() - 0.5) * 6, y: p.y + 5, vx: (Math.random() - 0.5) * 20, vy: -15 - Math.random() * 15, life: 0.3, max: 0.3, color: goo.speck, size: 1 });
    }
    // Torn threads cling to the hero's legs in a web.
    if (p.moving && !p.dash && inWeb(p.x, p.y + 4) && Math.random() < dt * 10) {
      particles.push({ x: p.x + (Math.random() - 0.5) * 8, y: p.y + 3, vx: (Math.random() - 0.5) * 12, vy: -6, life: 0.4, max: 0.4, color: PAL.w, size: 1 });
    }

    // Water splashes round the hero's feet while wading in the sea.
    if (p.moving && !p.dash && inSea(p.x, p.y + 4) && Math.random() < dt * 16) {
      particles.push({ x: p.x + (Math.random() - 0.5) * 8, y: p.y + 5, vx: (Math.random() - 0.5) * 24, vy: -18 - Math.random() * 14, life: 0.3, max: 0.3, color: Math.random() < 0.5 ? PAL.w : PAL.v, size: 1 });
    }
    if (sea) {
      updateSurge(dt);
      if (state !== 'play') return;
    }

    // Broken glass cuts the hero's feet; it is swept away after GLASS_LIFE.
    for (let i = glass.length - 1; i >= 0; i--) {
      if ((glass[i].t += dt) > GLASS_LIFE) glass.splice(i, 1);
    }
    if (canHurt() && inGlass(p.x, p.y + 4)) {
      hurtPlayer();
      if (state !== 'play') return;
    }
    // An ale slug's trail dries up after ALE_LIFE; a hero who steps in it gets drunk.
    for (let i = aleTrail.length - 1; i >= 0; i--) {
      if ((aleTrail[i].t += dt) > ALE_LIFE) aleTrail.splice(i, 1);
    }
    if (canHurt() && aleTrail.some((a) => Math.hypot(a.x - p.x, a.y - p.y - 4) < ALE_R + 2)) {
      if (!(p.drunk > 0)) sfx.drunk();
      p.drunk = Math.max(p.drunk, ALE_DRUNK);
    }
    // Drops of drink fall only while a wave is on, like branches and mugs.
    if ((toSpawn > 0 || enemies.length > 0) && (dripT -= dt) <= 0) {
      dripT = between(DRIP_GAP);
      dropDrip();
    }
    if (splash && (splash.t += dt) >= SPLASH_TIME) splash = null;
    // A drop's puddle dries up after PUDDLE_LIFE, shrinking for its last second.
    // A hero who steps in it is drunk and splashed again, once the last splash is gone.
    for (let i = puddles.length - 1; i >= 0; i--) {
      if ((puddles[i].t += dt) > PUDDLE_LIFE) puddles.splice(i, 1);
    }
    if (canHurt() && puddles.some((u) => Math.hypot(u.x - p.x, u.y - p.y - 4) < PUDDLE_R * puddleSize(u))) {
      if (!(p.drunk > 0)) sfx.drunk();
      p.drunk = Math.max(p.drunk, DRUNK_TIME);
      if (!splash) splashScreen();
    }
    for (let i = drips.length - 1; i >= 0; i--) {
      if ((drips[i].t += dt) < DRIP_WARN) continue;
      dripLand(drips[i]);
      drips.splice(i, 1);
    }

    // Branches only fall while a wave is on, so the rest between waves is safe.
    if ((toSpawn > 0 || enemies.length > 0) && (branchT -= dt) <= 0) {
      branchT = between(fallKind === 'glass' ? MUG_GAP : BRANCH_GAP);
      dropBranch();
    }
    for (let i = branches.length - 1; i >= 0; i--) {
      const b = branches[i];
      if ((b.t += dt) < BRANCH_WARN) continue;
      branches.splice(i, 1);
      branchCrash(b);
      if (state !== 'play') return;
    }
  }

  // Starts a rogue wave that will reach world y `reach`; the King Crab calls one too.
  function startSurge(reach) {
    surgeT = between(SURGE_GAP);
    surge = { mode: 'warn', t: SURGE_WARN, reach, hitHero: false, hit: new Set() };
    if (cam.y < surge.reach) sfx.surgeWarn();
  }

  // A rogue wave: only while a wave is on, so the rest between waves is safe.
  function updateSurge(dt) {
    const p = player;
    if (!surge) {
      if ((toSpawn > 0 || enemies.length > 0) && (surgeT -= dt) <= 0) startSurge(Math.round(between(SURGE_REACH)));
      return;
    }
    surge.t -= dt;
    if (surge.mode === 'warn') {
      if (surge.t <= 0) {
        surge.mode = 'rush';
        surge.t = SURGE_RUSH;
        if (cam.y < surge.reach + 40) {
          sfx.surge();
          shake = Math.max(shake, 4);
        }
      }
      return;
    }
    const front = surgeFront();
    if (surge.mode === 'rush') {
      // Everything on the ground between the sea and the front is washed over once.
      for (const e of enemies.slice()) {
        // The King Crab is at home in the water.
        if (e.hidden || e.type.flying || e.type.boss || surge.hit.has(e) || !enemies.includes(e)) continue;
        if (e.y + e.type.r < front) {
          surge.hit.add(e);
          burst(e.x, e.y, PAL.w, 5, 60);
          hitEnemy(e, SURGE_DMG, (Math.random() - 0.5) * 60, 200);
        }
      }
      // Foam sprays off the front as it climbs the beach.
      for (let i = 0; i < 3; i++) {
        const x = cam.x + Math.random() * W;
        particles.push({ x, y: front, vx: (Math.random() - 0.5) * 30, vy: -20 - Math.random() * 30, life: 0.35, max: 0.35, color: Math.random() < 0.6 ? PAL.w : PAL.v, size: Math.random() < 0.3 ? 2 : 1 });
      }
      if (p.y + 4 < front) {
        p.y += 70 * dt; // the water shoves the hero up the beach
        if (!surge.hitHero && canHurt()) {
          surge.hitHero = true;
          hurtPlayer();
          if (state !== 'play') return;
        }
      }
      if (surge.t <= 0) {
        surge.mode = 'back';
        surge.t = SURGE_BACK;
      }
    } else if (surge.t <= 0) {
      surge = null;
    }
  }

  // On the floor: the sludge layer with popping bubbles, then each vent's crack,
  // glowing brighter and ringed by the danger zone while it warns.
  function drawFloorHazards() {
    if (!sludge.length && !vents.length && !webs.length && !sea) return;
    ctx.drawImage(hazardLayer, 0, 0);
    // The Matriarch's webs (with a life) are drawn live, fading in and out.
    for (const w of webs) {
      if (!w.life) continue;
      ctx.globalAlpha = Math.max(0, Math.min(1, w.t / 0.15, (w.life - w.t) / 0.8));
      webOn(ctx, w.x, w.y, w.r, w.spokes);
    }
    ctx.globalAlpha = 1;
    if (goo) ctx.fillStyle = goo.bubble;
    for (const s of sludge) {
      for (let i = 0; i < 3; i++) {
        const ph = (clock * 0.8 + i * 0.37 + s.x * 0.01) % 1;
        if (ph > 0.5) continue;
        const a = i * 2.1 + s.y;
        const d = s.r * 0.25 * (i + 1) * 0.8;
        const bx = Math.round(s.x + Math.cos(a) * d);
        const by = Math.round(s.y + Math.sin(a) * d);
        if (ph < 0.4) ctx.fillRect(bx, by, 1, 1);
        else {
          ctx.fillRect(bx - 1, by, 1, 1); // pop
          ctx.fillRect(bx + 1, by, 1, 1);
          ctx.fillRect(bx, by - 1, 1, 1);
        }
      }
    }
    for (const v of vents) {
      const warn = v.mode === 'warn';
      const lit = warn ? (Math.floor(v.t * 10) % 2 ? PAL.g : PAL.v) : v.mode === 'erupt' ? PAL.v : PAL.G;
      ctx.fillStyle = PAL.k;
      ctx.fillRect(v.x - 6, v.y - 2, 13, 5);
      ctx.fillRect(v.x - 4, v.y - 3, 9, 7);
      ctx.fillStyle = '#0f241a';
      ctx.fillRect(v.x - 5, v.y - 1, 11, 3);
      ctx.fillStyle = lit; // the glowing crack
      ctx.fillRect(v.x - 3, v.y, 7, 1);
      ctx.fillRect(v.x - 1, v.y - 1, 2, 3);
      if (warn && Math.floor(v.t * 8) % 2 === 0) {
        ctx.fillStyle = PAL.g;
        dotRing(v.x, v.y, VENT_R, 20);
      }
    }
    drawSea();
  }

  // The live part of the sea, over its baked water: swells rolling in, glints of
  // sun, the foam lapping up and down the sand, and the rogue wave.
  function drawSea() {
    if (!sea) return;
    const x0 = Math.max(WALL, Math.floor(cam.x) - 2);
    const x1 = Math.min(WORLD_W - WALL, Math.ceil(cam.x) + W + 2);
    const depth = sea.y - WALL;
    if (cam.y < sea.y + 10) {
      ctx.fillStyle = '#7fd0ee';
      ctx.globalAlpha = 0.55;
      for (let k = 0; k < 3; k++) {
        const y = Math.round(WALL + 3 + ((clock * 6 + k * (depth / 3)) % (depth - 12)));
        for (let x = x0 - (x0 % 14) + (k * 5) % 14; x < x1; x += 14) ctx.fillRect(x + Math.round(Math.sin(x * 0.7 + k) * 2), y, 5 + (x % 3), 1);
      }
      ctx.globalAlpha = 1;
      ctx.fillStyle = PAL.w;
      for (let i = 0; i < 70; i++) {
        const gx = WALL + ((i * 97) % (WORLD_W - 2 * WALL));
        if (gx < x0 || gx > x1) continue;
        const gy = WALL + 2 + ((i * 53) % (depth - 10));
        const s = Math.sin(clock * 2.6 + i * 1.7);
        if (s < 0.82) continue;
        ctx.fillRect(gx, gy, 1, 1);
        if (s > 0.96) ctx.fillRect(gx - 1, gy, 3, 1); // a brighter glint
      }
      // The swash: water laps a few pixels up the sand and back, edged with foam.
      for (let x = x0; x < x1; x++) {
        const s = sea.shore[x];
        const e = s + Math.round(1 + 3 * Math.sin(clock * 1.3 + x * 0.012));
        if (e > s) {
          ctx.fillStyle = '#4aa8d0';
          ctx.fillRect(x, s, 1, e - s);
        }
        if ((x + Math.floor(clock * 5)) % 6 !== 0) {
          ctx.fillStyle = PAL.w;
          ctx.fillRect(x, e, 1, 1);
        }
      }
    }
    if (!surge) return;
    if (surge.mode === 'warn') {
      // The swell rises out at sea, and the line the water will reach blinks.
      const k = 1 - surge.t / SURGE_WARN;
      ctx.fillStyle = '#164a70';
      ctx.fillRect(x0, WALL, x1 - x0, Math.round(2 + k * 8));
      ctx.fillStyle = PAL.w;
      for (let x = x0; x < x1; x++) {
        if ((x + Math.floor(clock * 12)) % 4) ctx.fillRect(x, WALL + Math.round(2 + k * 8 + Math.sin(x * 0.3) * 1.5), 1, 1);
      }
      const late = surge.t < SURGE_WARN * 0.4;
      if (Math.floor(clock * (late ? 14 : 7)) % 2 === 0) {
        ctx.fillStyle = late ? PAL.r : PAL.B;
        for (let x = x0 - (x0 % 6); x < x1; x += 6) ctx.fillRect(x, surge.reach, 3, 1);
        // Little arrows down from the sea show the way it will come.
        for (let x = x0 - (x0 % 48) + 24; x < x1; x += 48) {
          ctx.fillRect(x - 2, surge.reach - 5, 5, 1);
          ctx.fillRect(x - 1, surge.reach - 4, 3, 1);
          ctx.fillRect(x, surge.reach - 3, 1, 1);
        }
      }
      return;
    }
    // The water climbing the beach (rush) or draining back (back), foam at its front.
    const front = surgeFront();
    const fade = surge.mode === 'back' ? surge.t / SURGE_BACK : 1;
    for (let x = x0; x < x1; x++) {
      const s = sea.shore[x];
      const f = Math.round(front + Math.sin(x * 0.21 + clock * 7) * 2 + Math.sin(x * 0.05) * 3);
      if (f <= s) continue;
      ctx.globalAlpha = 0.6 * fade + 0.15;
      ctx.fillStyle = '#3592c4';
      ctx.fillRect(x, s, 1, f - s);
      ctx.globalAlpha = 0.5 * fade;
      ctx.fillStyle = '#7fd0ee';
      ctx.fillRect(x, f - 6, 1, 3);
      ctx.globalAlpha = 0.9 * fade + 0.1;
      ctx.fillStyle = PAL.w;
      ctx.fillRect(x, f - 2, 1, (x * 13) % 5 ? 2 : 3);
    }
    ctx.globalAlpha = 1;
  }

  // Over everything: the gas cloud of an erupting vent, swelling then thinning.
  function drawGas() {
    for (const v of vents) {
      if (v.mode !== 'erupt') continue;
      const k = 1 - v.t / VENT_ERUPT; // 0 to 1 over the eruption
      const rad = Math.round(VENT_R * Math.min(1, 0.5 + k * 1.5));
      ctx.globalAlpha = 0.45 * (1 - k * 0.7);
      ctx.fillStyle = PAL.g;
      fillDisc(v.x, v.y - 2, rad);
      ctx.globalAlpha = 0.5 * (1 - k * 0.7);
      ctx.fillStyle = PAL.G;
      for (let i = 0; i < 5; i++) {
        const a = i * 1.3 + clock * 1.5;
        fillDisc(v.x + Math.cos(a) * rad * 0.5, v.y - 2 + Math.sin(a) * rad * 0.4 - k * 6, Math.round(rad * 0.4));
      }
      ctx.globalAlpha = 1;
    }
  }

  // On the floor: a falling branch's shadow, growing and darkening as it nears,
  // ringed by a blinking warning once the branch is close.
  function drawBranchShadows() {
    for (const b of branches) {
      const k = Math.min(1, b.t / BRANCH_WARN);
      const rx = Math.round(BRANCH_R * (0.35 + 0.65 * k));
      const ry = Math.max(1, Math.round(rx * 0.55));
      ctx.fillStyle = `rgba(0,0,0,${0.15 + 0.25 * k})`;
      for (let dy = -ry; dy <= ry; dy++) {
        const w = Math.round(rx * Math.sqrt(1 - (dy / ry) ** 2));
        ctx.fillRect(Math.round(b.x) - w, Math.round(b.y) + dy, w * 2 + 1, 1);
      }
      if (k > 0.35 && Math.floor(b.t * (k > 0.75 ? 14 : 8)) % 2 === 0) {
        ctx.fillStyle = PAL.o;
        dotRing(b.x, b.y, BRANCH_R, 16);
      }
    }
  }

  // On the floor: glinting shards of broken glass, fading before they go, and the
  // blinking ring where a drop of drink is about to land.
  function drawGlassAndDrips() {
    // The drops' puddles: amber pools with a glint, shrinking as they dry.
    for (const u of puddles) {
      const k = puddleSize(u);
      ctx.globalAlpha = 0.55;
      ctx.fillStyle = SPILL;
      for (const [dx, dy, r] of u.blobs) fillDisc(u.x + dx * k, u.y + dy * k, Math.max(1, Math.round(r * k)));
      ctx.globalAlpha = 0.35;
      ctx.fillStyle = PAL.y;
      fillDisc(u.x - 3 * k, u.y - 2 * k, Math.max(1, Math.round((PUDDLE_R - 8) * k)));
      ctx.globalAlpha = 1;
      if (Math.floor(clock * 3 + u.x) % 5 === 0) {
        ctx.fillStyle = PAL.w;
        ctx.fillRect(Math.round(u.x - 5 * k), Math.round(u.y - 3 * k), 1, 1);
      }
    }
    // An ale slug's trail: amber blobs that shrink as they dry.
    for (const a of aleTrail) {
      const k = 1 - a.t / ALE_LIFE;
      ctx.fillStyle = SPILL;
      ctx.globalAlpha = 0.35 + 0.45 * k;
      fillDisc(a.x, a.y, Math.max(1, Math.round(ALE_R * Math.min(1, k * 2))));
      if (Math.floor(clock * 2 + a.x) % 7 === 0) {
        ctx.fillStyle = PAL.y;
        ctx.fillRect(Math.round(a.x) - 1, Math.round(a.y) - 1, 1, 1);
      }
    }
    ctx.globalAlpha = 1;
    for (const g of glass) {
      const left = GLASS_LIFE - g.t;
      if (left < 1.5 && Math.floor(left * 10) % 2 === 0) continue; // blinks out
      g.shards.forEach(([dx, dy, len, dir], i) => {
        ctx.fillStyle = Math.floor(clock * 3 + i * 0.7) % 6 === 0 ? PAL.w : i % 3 ? '#a8d8e8' : '#5a8aa0';
        const x = Math.round(g.x + dx);
        const y = Math.round(g.y + dy);
        if (dir === 0) ctx.fillRect(x, y, len, 1);
        else if (dir === 1) ctx.fillRect(x, y, 1, len);
        else for (let k = 0; k < len; k++) ctx.fillRect(x + k, y + k, 1, 1);
      });
    }
    for (const d of drips) {
      const k = d.t / DRIP_WARN;
      ctx.fillStyle = 'rgba(0,0,0,0.3)';
      ctx.fillRect(Math.round(d.x) - 1, Math.round(d.y), 3, 1);
      if (Math.floor(d.t * (k > 0.6 ? 14 : 7)) % 2 === 0) {
        ctx.fillStyle = SPILL;
        dotRing(d.x, d.y, DRIP_R, 20);
      }
    }
  }

  // Over everything: the branch dropping out of the canopy onto its shadow (a mug
  // in the Tavern), and the drops of drink falling on theirs.
  function drawFallingBranches() {
    for (const d of drips) {
      const f = (d.t - (DRIP_WARN - 0.25)) / 0.25;
      if (f < 0) continue;
      const y = Math.round(d.y - (1 - f * f) * 110);
      ctx.fillStyle = SPILL;
      ctx.fillRect(Math.round(d.x), y - 3, 1, 2);
      ctx.fillRect(Math.round(d.x) - 1, y - 1, 3, 2);
      ctx.fillStyle = PAL.y;
      ctx.fillRect(Math.round(d.x), y - 1, 1, 1);
    }
    const img = fallKind === 'glass' ? SPR.mug : SPR.branch;
    for (const b of branches) {
      if (b.from) {
        // A thrown mug: an arc from the weevil to its target, tumbling.
        const f = (b.t - b.t0) / (BRANCH_WARN - b.t0);
        const x = b.from.x + (b.x - b.from.x) * f;
        const y = b.from.y + (b.y - b.from.y) * f - Math.sin(Math.PI * f) * 46;
        drawSprite(SPR.mug, x - 5, y - 9, Math.floor(f * 6) % 2 === 1);
        continue;
      }
      const f = (b.t - (BRANCH_WARN - BRANCH_FALL)) / BRANCH_FALL;
      if (f < 0) continue;
      const drop = Math.round((1 - f * f) * 120);
      drawSprite(img, b.x - img.width / 2, b.y - img.height / 2 - 4 - drop, false);
    }
  }

  // An egg sac: wobbling and pulsing while it is about to hatch, a husk afterwards
  // that fades back in as it regrows.
  function drawEgg(g) {
    if (g.mode === 'husk') {
      drawSprite(SPR.husk, g.x - 8, g.y - 8, false);
      const k = 1 - g.t / EGG_REGROW; // regrowing: a faint new sac
      if (k > 0.5) {
        ctx.globalAlpha = (k - 0.5) * 0.8;
        drawSprite(SPR.eggs, g.x - 8, g.y - 8, false);
        ctx.globalAlpha = 1;
      }
      return;
    }
    const warn = g.mode === 'warn';
    const wob = warn ? Math.round(Math.sin(clock * 40) * (1 + (1 - g.t / EGG_WARN))) : Math.round(g.shake * Math.sin(clock * 70));
    drawShadow(g.x, g.y + 3, 14);
    const lit = g.flash > 0 || (warn && Math.floor(g.t * 10) % 2 === 0);
    drawSprite(lit ? SPR.eggsHit : SPR.eggs, g.x - 8 + wob, g.y - 8, false);
  }

// Stage ambience: screen-space effects drawn over the world and under the HUD.
  // The Hive: falling pollen, slow light shafts and a warm amber vignette. The
  // Mire: drifting toxic fog, rising spores, a sickly green pulse and a green
  // vignette. The Forest: swaying canopy shade, sunbeams, falling leaves and
  // fireflies. Motes and fog sit in a parallax layer (AMB_PAR of the camera's
  // movement) that wraps round the screen. The vignette is dithered pixel by pixel
  // (ambVignette), so it stays crisp.
  const AMB_PAR = 0.6;
  const AMB = {
    hive: { motes: 34, vignette: [58, 32, 8], fog: 0 },
    mire: { motes: 46, vignette: [8, 40, 18], fog: 6 },
    // Motes are falling leaves (the big ones are fireflies); fog is canopy shade.
    forest: { motes: 30, vignette: [6, 20, 4], fog: 8 },
    // Motes are blowing sand and sea spray; fog is the shadows of passing gulls.
    beach: { motes: 44, vignette: [168, 120, 60], fog: 3 },
    // Motes are dust in the lamplight; the lanterns are the stage's `lights`.
    tavern: { motes: 30, vignette: [30, 12, 2], fog: 0 },
  };
  let ambLights = []; // the Tavern's lanterns, in world pixels
  // A gull's shadow, wings up and wings level, drawn at 2x.
  const GULL = [
    ['x.........x', '.x.......x.', '..xx...xx..', '....x.x....', '.....x.....'],
    ['...........', 'xx.......xx', '..xxx.xxx..', '....xxx....', '.....x.....'],
  ];
  let ambKind = null;
  let ambT = 0;
  let motes = [];
  let fogs = [];
  const ambVignette = document.createElement('canvas');
  ambVignette.width = W;
  ambVignette.height = H;
  let ambVignetteKind = null; // the stage the vignette was last built for
  const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

  function buildAmbient(stage) {
    ambKind = stage.ambient || null;
    ambLights = stage.lights || [];
    ambT = 0;
    motes = [];
    fogs = [];
    if (!ambKind) return;
    const a = AMB[ambKind];
    for (let i = 0; i < a.motes; i++) {
      motes.push({
        x: Math.random() * (W + 40), y: Math.random() * (H + 40),
        v: 4 + Math.random() * 8, ph: Math.random() * 6.3, tw: 1 + Math.random() * 3,
        big: Math.random() < 0.2,
      });
    }
    for (let i = 0; i < a.fog; i++) {
      fogs.push({ x: Math.random() * (W + 160), y: Math.random() * (H + 80), r: 26 + Math.random() * 30, v: 3 + Math.random() * 4 });
    }
    // Dithered vignette: the further from the centre, the more pixels are filled.
    if (ambVignetteKind === ambKind) return;
    ambVignetteKind = ambKind;
    const c = ambVignette.getContext('2d');
    c.clearRect(0, 0, W, H);
    const [vr, vg, vb] = a.vignette;
    c.fillStyle = 'rgba(' + vr + ',' + vg + ',' + vb + ',0.5)';
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const dx = (x - W / 2) / (W / 2);
        const dy = (y - H / 2) / (H / 2);
        const k = (Math.hypot(dx, dy * 0.9) - 0.72) / 0.55;
        if (k > (BAYER[(y % 4) * 4 + (x % 4)] + 0.5) / 16) c.fillRect(x, y, 1, 1);
      }
    }
  }

  function updateAmbient(dt) {
    if (!ambKind) return;
    ambT += dt;
    for (const m of motes) {
      if (ambKind === 'hive') {
        m.y += m.v * dt; // pollen drifts down and sideways
        m.x += Math.sin(ambT * 0.8 + m.ph) * 6 * dt + 3 * dt;
      } else if (ambKind === 'tavern') {
        m.y += (m.v * 0.25 - 1) * dt; // dust hangs in the air, drifting slowly
        m.x += Math.sin(ambT * 0.5 + m.ph) * 4 * dt;
      } else if (ambKind === 'beach') {
        // Sand and spray blow along the beach on the sea breeze.
        m.x += (36 + m.v * 4) * dt;
        m.y += Math.sin(ambT * 2 + m.ph) * 5 * dt + 2 * dt;
      } else if (ambKind === 'forest') {
        if (m.big) {
          // Fireflies wander in slow loops.
          m.x += Math.cos(ambT * 0.7 + m.ph) * 9 * dt;
          m.y += Math.sin(ambT * 0.9 + m.ph * 2) * 6 * dt;
        } else {
          m.y += (m.v * 0.8 + 4) * dt; // leaves fall, swinging side to side
          m.x += Math.sin(ambT * 1.6 + m.ph) * 12 * dt;
        }
      } else {
        m.y -= m.v * dt; // spores rise
        m.x += Math.sin(ambT * 1.3 + m.ph) * 8 * dt;
      }
    }
    // Mire fog drifts across; forest shade only sways a little (drawAmbient).
    if (ambKind === 'mire') for (const f of fogs) f.x += f.v * dt;
    if (ambKind === 'beach') for (const f of fogs) f.x += f.v * 7 * dt; // gulls glide by
  }

  // Wraps a parallax-layer position into the screen, with a margin.
  function ambWrap(v, cam0, size, margin) {
    const span = size + margin * 2;
    return ((((v - cam0 * AMB_PAR) % span) + span) % span) - margin;
  }

  function drawAmbient() {
    if (!ambKind) return;
    if (ambKind === 'beach') drawGulls();
    if (!GFX.on) drawAmbientLight();
    toFx();
    drawMotes();
    toScene();
    if (!GFX.on) ctx.drawImage(ambVignette, 0, 0);
  }

  // Gull shadows sweep over the sand, wings beating now and then.
  function drawGulls() {
    ctx.fillStyle = '#000';
    ctx.globalAlpha = 0.14;
    for (const f of fogs) {
      const x = Math.round(ambWrap(f.x, cam.x / AMB_PAR, W, 60));
      const y = Math.round(ambWrap(f.y, cam.y / AMB_PAR, H, 40));
      const rows = GULL[Math.sin(ambT * 5 + f.r) > 0.3 ? 0 : 1];
      rows.forEach((row, ry) => {
        for (let rx = 0; rx < row.length; rx++) if (row[rx] === 'x') ctx.fillRect(x + rx * 2, y + ry * 2, 2, 2);
      });
    }
    ctx.globalAlpha = 1;
  }

  // The 2D version of the stage's light and fog, for when the GPU stage is off.
  function drawAmbientLight() {
    if (ambKind === 'hive') {
      // Light shafts from the top left, stepped one pixel row at a time.
      ctx.fillStyle = PAL.y;
      for (let i = 0; i < 3; i++) {
        ctx.globalAlpha = 0.035 + 0.02 * Math.sin(ambT * 0.6 + i * 2);
        const x0 = ambWrap(40 + i * 130, cam.x * 0.4, W + 120, 60);
        const w = 14 + i * 6;
        for (let y = 0; y < H; y++) ctx.fillRect(Math.round(x0 + y * 0.45), y, w, 1);
      }
    } else if (ambKind === 'tavern') {
      // A dim room, lit in warm pools under the lanterns, which flicker.
      ctx.globalAlpha = 0.16;
      ctx.fillStyle = '#140802';
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = '#ffb040';
      ambLights.forEach(([lx, ly], i) => {
        const x = lx - cam.x;
        const y = ly - cam.y;
        if (x < -60 || x > W + 60 || y < -60 || y > H + 60) return;
        const fl = 1 + 0.12 * Math.sin(ambT * 7 + i * 2.3) + 0.06 * Math.sin(ambT * 13 + i);
        ctx.globalAlpha = 0.05 * fl;
        fillDisc(x, y, 50);
        ctx.globalAlpha = 0.06 * fl;
        fillDisc(x, y, 32);
        ctx.globalAlpha = 0.07 * fl;
        fillDisc(x, y, 16);
      });
    } else if (ambKind === 'beach') {
      // Hot sun: a warm wash that breathes, slanted rays and a glare in the corner.
      ctx.globalAlpha = 0.045 + 0.015 * Math.sin(ambT * 0.7);
      ctx.fillStyle = '#ffe8a0';
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = '#fff6d0';
      for (let i = 0; i < 3; i++) {
        ctx.globalAlpha = 0.03 + 0.02 * Math.sin(ambT * 0.5 + i * 2.1);
        const x0 = ambWrap(60 + i * 120, cam.x * 0.4, W + 120, 60);
        const w = 10 + i * 6;
        for (let y = 0; y < H; y++) ctx.fillRect(Math.round(x0 - y * 0.55), y, w, 1);
      }
      ctx.globalAlpha = 0.07;
      fillDisc(W - 18, 8, 34);
      ctx.globalAlpha = 0.1;
      fillDisc(W - 18, 8, 18);
    } else if (ambKind === 'forest') {
      // Canopy shade: dark blotches that sway, as if leaves overhead move in the wind.
      ctx.fillStyle = '#050c02';
      for (const f of fogs) {
        const sway = Math.sin(ambT * 0.5 + f.v) * 3;
        const x = ambWrap(f.x + sway, cam.x, W, 80);
        const y = ambWrap(f.y, cam.y, H, 60);
        ctx.globalAlpha = 0.13;
        fillDisc(x, y, Math.round(f.r * 0.8));
        ctx.globalAlpha = 0.1;
        fillDisc(x + 10, y + 6, Math.round(f.r * 0.5));
      }
      // Sunbeams through the gaps, pale green-gold.
      ctx.fillStyle = '#e8f0a0';
      for (let i = 0; i < 4; i++) {
        ctx.globalAlpha = 0.03 + 0.02 * Math.sin(ambT * 0.5 + i * 1.7);
        const x0 = ambWrap(20 + i * 100, cam.x * 0.4, W + 120, 60);
        const w = 8 + (i % 2) * 8;
        for (let y = 0; y < H; y++) ctx.fillRect(Math.round(x0 - y * 0.3), y, w, 1);
      }
    } else {
      // Toxic fog banks: stacked discs, darker round the edge.
      for (const f of fogs) {
        const x = ambWrap(f.x, cam.x, W, 80);
        const y = ambWrap(f.y, cam.y, H, 60);
        ctx.fillStyle = '#5a9a3a';
        ctx.globalAlpha = 0.05;
        fillDisc(x, y, Math.round(f.r));
        ctx.globalAlpha = 0.05;
        fillDisc(x + 4, y - 2, Math.round(f.r * 0.65));
      }
      // A slow sickly pulse over everything.
      ctx.globalAlpha = 0.03 + 0.025 * Math.sin(ambT * 1.1);
      ctx.fillStyle = PAL.g;
      ctx.fillRect(0, 0, W, H);
    }
    ctx.globalAlpha = 1;
  }

  // Motes: pollen twinkles yellow and white; spores glow green with a faint halo.
  function drawMotes() {
    for (const m of motes) {
      const x = Math.round(ambWrap(m.x, cam.x, W, 20));
      const y = Math.round(ambWrap(m.y, cam.y, H, 20));
      const lit = Math.sin(ambT * m.tw + m.ph) > 0.6;
      if (ambKind === 'hive') {
        ctx.globalAlpha = 0.7;
        ctx.fillStyle = lit ? PAL.w : PAL.y;
        ctx.fillRect(x, y, 1, 1);
        if (m.big) ctx.fillRect(x + 1, y, 1, 1);
      } else if (ambKind === 'tavern') {
        // Dust: faint, and twinkling when it drifts through the lamplight.
        const lamp = ambLights.some(([lx, ly]) => Math.hypot(lx - cam.x - x, ly - cam.y - y) < 34);
        ctx.globalAlpha = lamp ? (lit ? 0.95 : 0.6) : 0.25;
        ctx.fillStyle = lamp ? '#ffe0a0' : '#c8a878';
        ctx.fillRect(x, y, 1, 1);
      } else if (ambKind === 'beach') {
        // Grains of sand, and here and there a fleck of white spray.
        ctx.globalAlpha = m.big ? 0.8 : 0.6;
        ctx.fillStyle = m.big ? PAL.w : lit ? '#fff0c0' : '#f0d8a0';
        ctx.fillRect(x, y, m.big ? 1 : 2, 1);
      } else if (ambKind === 'forest') {
        if (m.big) {
          // Firefly: a soft halo when it lights up.
          const glow = Math.sin(ambT * m.tw * 0.8 + m.ph);
          if (glow > 0.2) {
            ctx.globalAlpha = 0.25 * glow;
            ctx.fillStyle = '#d8f060';
            ctx.fillRect(x - 1, y - 1, 3, 3);
          }
          ctx.globalAlpha = glow > 0.2 ? 1 : 0.35;
          ctx.fillStyle = '#f0ff90';
          ctx.fillRect(x, y, 1, 1);
        } else {
          // Leaf: autumn colours, flipping between flat and edge-on as it swings.
          ctx.globalAlpha = 0.85;
          ctx.fillStyle = ['#ef7d57', '#a0622c', '#7aa03a', '#ffcd75'][Math.floor(m.ph * 10) % 4];
          if (Math.sin(ambT * 3 + m.ph) > 0) ctx.fillRect(x, y, 2, 1);
          else ctx.fillRect(x, y, 1, 2);
        }
      } else {
        if (m.big) {
          ctx.globalAlpha = 0.2;
          ctx.fillStyle = PAL.g;
          ctx.fillRect(x - 1, y - 1, 3, 3);
        }
        ctx.globalAlpha = lit ? 0.9 : 0.6;
        ctx.fillStyle = lit ? '#b6f070' : PAL.g;
        ctx.fillRect(x, y, 1, 1);
      }
    }
    ctx.globalAlpha = 1;
  }

  function drawObstacleShadows() {
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    for (const o of obstacles) ctx.fillRect(o.x + 2, o.y + o.h, o.w, 3);
  }

  // Top-left corner of the view, in world coordinates.
  const cam = { x: 0, y: 0 };
  const CAMERA_FOLLOW = 10; // higher sticks tighter to the player

  function cameraTarget() {
    return {
      x: Math.min(WORLD_W - W, Math.max(0, player.x - W / 2)),
      y: Math.min(WORLD_H - H, Math.max(0, player.y - H / 2)),
    };
  }

  function updateCamera(dt) {
    const t = cameraTarget();
    const k = 1 - Math.exp(-CAMERA_FOLLOW * dt);
    cam.x += (t.x - cam.x) * k;
    cam.y += (t.y - cam.y) * k;
  }

  // Splatter left by dead enemies; slowly erased over time.
  const decals = offscreen();
  const decalCtx = decals.getContext('2d');
  let decalFadeT = 0;


  // ------------------------------------------------------------- lighting
  // How each place looks through the GPU stage (gfx.js). amb: the light everywhere;
  // sun and sunDir: a directional light and where its shadows fall; relief: how much
  // the art's own shading catches the light; gloss: the floor's sheen; fog: drift x
  // and y, scale and softness, with fogCol's a its strength; beam: light shafts'
  // slant, width, speed and strength; gobo: the size and depth of the dapple over it
  // all; water: what pools and the sea glint; glow: how far bright art lights itself;
  // cut and bloom: what blooms and how much; tint: the edges of the screen; lift,
  // gain, grade (saturation, contrast) and exposure: the colour grade. hero: his
  // lantern [reach, strength, colour]; lamp: how strong a run's lights are (weak in the
  // sun); mask: where its water is (buildWetMask).
  const WARM = [1, 0.66, 0.34];
  const LOOK = {
    amb: [0.5, 0.5, 0.6], sun: [0, 0, 0], sunDir: [10, 14], relief: 2.2, gloss: 0.25,
    fog: [3, 1.5, 0.012, 0.22], fogCol: [0.2, 0.22, 0.35, 0.1], beam: [0.45, 0.02, 0.06, 0], beamCol: [1, 0.8, 0.5],
    gobo: [0.02, 0], water: [0.4, 0.8, 1], glow: 0.8, cut: 0.75, bloom: 0.5,
    tint: [0.02, 0.02, 0.06, 0.75], lift: [0, 0, 0], gain: [1, 1, 1], grade: [1.1, 0.25], exposure: 1.15,
    hero: [104, 0.75, [1, 0.86, 0.66]], lamp: 1, mask: null,
  };
  const LOOKS = {
    hive: {
      amb: [0.5, 0.48, 0.8], gloss: 0.5, fogCol: [0.36, 0.2, 0.42, 0.1], beam: [0.45, 0.016, 0.05, 0.5], beamCol: [1, 0.68, 0.3],
      water: [1, 0.62, 0.2], tint: [0.05, 0.02, 0.09, 0.8], lift: [0.012, 0.004, 0.03], gain: [1.04, 1, 1],
    },
    mire: {
      amb: [0.4, 0.62, 0.52], gloss: 0.55, fog: [5, 1, 0.011, 0.2], fogCol: [0.2, 0.44, 0.2, 0.2], beam: [-0.3, 0.014, 0.04, 0.14], beamCol: [0.5, 1, 0.5],
      water: [0.4, 1, 0.35], tint: [0.01, 0.07, 0.05, 0.85], lift: [0, 0.016, 0.012], gain: [0.98, 1.03, 0.97],
    },
    forest: {
      amb: [0.34, 0.46, 0.48], sun: [0.7, 0.64, 0.4], sunDir: [13, 15], gloss: 0.12, fog: [2, 0.6, 0.01, 0.24], fogCol: [0.24, 0.36, 0.3, 0.12],
      beam: [-0.36, 0.018, 0.05, 0.15], beamCol: [0.95, 0.95, 0.5], gobo: [0.022, 0.62], tint: [0.01, 0.05, 0.05, 0.85], lift: [0, 0.01, 0.016], gain: [1.04, 1.02, 0.96],
      hero: [96, 0.45, [1, 0.86, 0.66]], exposure: 1.3,
    },
    beach: {
      amb: [0.42, 0.5, 0.68], sun: [0.66, 0.56, 0.4], sunDir: [15, 12], relief: 2.6, gloss: 0.06, fog: [9, 2, 0.007, 0.25], fogCol: [1, 0.86, 0.66, 0.07],
      beam: [-0.55, 0.013, 0.05, 0.16], beamCol: [1, 0.86, 0.6], gobo: [0.008, 0.3], water: [0.75, 1, 1], glow: 0.5, cut: 1.05, bloom: 0.35,
      tint: [0.3, 0.12, 0.12, 0.5], lift: [0.012, 0, 0.02], gain: [1.02, 1, 0.98], grade: [1.18, 0.3], exposure: 1, hero: [80, 0.2, [1, 0.9, 0.7]], lamp: 0.45,
    },
    tavern: {
      amb: [0.3, 0.25, 0.32], gloss: 0.45, fog: [2, -1, 0.011, 0.26], fogCol: [0.42, 0.28, 0.18, 0.18], beamCol: [1, 0.7, 0.4],
      tint: [0.05, 0.015, 0.03, 0.85], lift: [0.012, 0, 0.012], gain: [1.04, 1, 0.96], hero: [92, 0.4, [1, 0.8, 0.55]], exposure: 1.1, grade: [0.98, 0.28],
    },
    title: {
      amb: [0.2, 0.2, 0.42], gloss: 0.4, fog: [26, 0, 0.012, 0.25], fogCol: [0.26, 0.22, 0.56, 0.3], beam: [0.4, 0.013, 0.07, 0.4], beamCol: [0.5, 0.55, 1],
      tint: [0.02, 0.01, 0.06, 0.95], lift: [0.01, 0, 0.03],
    },
    hall: { // the tavern between runs
      amb: [0.17, 0.14, 0.24], relief: 2, gloss: 0.35,
      fog: [10, -4, 0.012, 0.42], fogCol: [0.42, 0.26, 0.16, 0.13], // smoke: it has to drift, or its gaps look like stains on the floor
      tint: [0.03, 0.01, 0.04, 0.8], lift: [0.012, 0, 0.018], gain: [1.05, 1, 0.94], exposure: 1.35, hero: [64, 0.32, [1, 0.8, 0.55]],
    },
    armory: {
      amb: [0.2, 0.22, 0.34], relief: 2.4, gloss: 0.55, fog: [10, -4, 0.012, 0.42], fogCol: [0.3, 0.26, 0.3, 0.12],
      tint: [0.02, 0.02, 0.06, 0.8], lift: [0.006, 0.004, 0.02], gain: [1.04, 1, 0.98], exposure: 1.3, hero: [64, 0.32, [1, 0.8, 0.55]],
    },
    hideout: {
      amb: [0.17, 0.14, 0.22], gloss: 0.3, fog: [10, -4, 0.012, 0.42], fogCol: [0.36, 0.24, 0.18, 0.12], water: [0.35, 1, 0.9],
      tint: [0.03, 0.01, 0.04, 0.8], lift: [0.01, 0, 0.018], gain: [1.05, 1, 0.94], exposure: 1.35, hero: [64, 0.32, [1, 0.8, 0.55]],
    },
  };
  for (const k in LOOKS) LOOKS[k] = { ...LOOK, ...LOOKS[k] };
  const ROOM_LOOKS = { tavern: 'hall', armory: 'armory', hideout: 'hideout' };

  // A colour from the palette or a #rrggbb, as light: [r, g, b], brightest channel 1.
  const lightColors = {};
  function glowOf(hex) {
    if (lightColors[hex]) return lightColors[hex];
    const n = parseInt(hex.slice(1, 7), 16);
    const c = [n >> 16, (n >> 8) & 255, n & 255].map((v) => (v / 255) ** 1.6);
    const m = Math.max(...c, 0.01);
    return (lightColors[hex] = c.map((v) => v / m));
  }

  // Draw what makes light, or what light falls on, from here on: both keep the
  // current camera. The two are the same layer when GFX is off.
  function toFx() {
    if (!GFX.on || ctx !== GFX.scene) return;
    const m = ctx.getTransform();
    ctx = GFX.fx;
    ctx.setTransform(m);
    ctx.globalAlpha = 1;
  }
  function toScene() {
    if (ctx === GFX.fx) ctx = GFX.scene;
  }

  // Where water, honey and muck lie in a stage: red in a world-sized mask, which the
  // renderer ripples and glints.
  let wetMask = null;
  function buildWetMask() {
    wetMask = null;
    if (!GFX.capable || (!sludge.length && !sea)) return;
    wetMask = offscreen();
    const c = wetMask.getContext('2d');
    c.fillStyle = '#f00';
    for (const s of sludge) for (const [dx, dy, r] of sludgeLumps(s)) discOn(c, s.x + dx, s.y + dy, Math.round(r));
    if (sea) for (let x = WALL; x < WORLD_W - WALL; x++) c.fillRect(x, WALL, 1, sea.shore[x] - WALL);
    LOOKS[ambKind].mask = wetMask;
  }

  const flick = (i) => 1 + 0.07 * Math.sin(clock * 11 + i * 2.1) + 0.05 * Math.sin(clock * 17.3 + i * 5);

  // Every light and shadow of a run this frame.
  function lightRun(look) {
    if (!GFX.on) return;
    const cx = Math.round(cam.x);
    const cy = Math.round(cam.y);
    const lit = (x, y, r, color, k, opt) => GFX.light(x - cx, y - cy, r, typeof color === 'string' ? glowOf(color) : color, k * look.lamp, opt);
    const cast = { cast: true };
    const p = player;
    for (const o of obstacles) GFX.box(o.x - cx, o.y - cy, o.w, o.h, o.y - OBSTACLE_RISE - cy, OBSTACLE_RISE);
    if (state !== 'over') GFX.body(p.x - cx, p.y + 3 - cy, 5);
    for (const e of enemies) {
      if (!e.hidden && !e.type.flying) GFX.body(e.x - cx, e.y + e.type.r * 0.6 - cy, e.type.r);
      if (e.burn > 0) lit(e.x, e.y, 34, WARM, 0.8 * flick(e.x));
      if (e.type.boss && !e.hidden) lit(e.x, e.y, 86, e.enraged ? PAL.r : e.type.color, (e.enraged ? 0.9 : 0.45) + (e.ai && e.ai.mode === 'windup' ? 0.5 * (Math.floor(clock * 10) % 2) : 0));
    }
    for (const b of barrels) GFX.body(b.x - cx, b.y + 2 - cy, 5);
    for (const g of eggs) {
      GFX.body(g.x - cx, g.y + 1 - cy, 6);
      if (g.mode !== 'husk') lit(g.x, g.y, 34, PAL.y, g.mode === 'warn' ? 0.9 : 0.35);
    }

    const [hr, hk, hc] = look.hero;
    if (state !== 'over') lit(p.x, p.y - 3, hr, hc, hk, { cast: true, z: 20 });
    if (p.ult > 0) lit(p.x, p.y, 90, PAL.y, 0.7 + 0.2 * Math.sin(clock * 12));
    if (p.flash > 0) lit(p.x + Math.cos(p.aim) * 14, p.y - 1 + Math.sin(p.aim) * 14, 96, WEAPONS[p.weapon].kind === 'rail' ? PAL.B : '#ffc070', ambKind === 'beach' ? 0.7 : 1.1, cast);
    if (p.swing > 0) lit(p.x + Math.cos(p.aim) * 14, p.y + Math.sin(p.aim) * 14, 60, PAL.l, 0.9);
    for (const [i, b] of bullets.entries()) {
      if (b.pellet && i % 3) continue; // a few light the whole blast
      if (b.big) lit(b.x, b.y, 110, WARM, 1.6, cast);
      else if (b.rocket) lit(b.x, b.y, 58, WARM, 1.2);
      else lit(b.x, b.y, b.pellet ? 16 : 26, '#ffc070', b.pellet ? 0.2 : 0.4);
    }
    if (flames.length) {
      flames.forEach((f, i) => { if (i % 4 === 0) lit(f.x, f.y, 30, WARM, 0.8 * (1 - f.t / f.life)); });
      const f = flames[flames.length >> 1];
      lit(f.x, f.y, 100, WARM, 1.1 * flick(1), cast);
    }
    for (const b of booms) {
      const k = b.t / BOOM_TIME;
      lit(b.x, b.y, b.r * 4.2, WARM, 1.7 * (1 - k), { cast: true, z: 26 });
      GFX.wave(b.x - cx, b.y - cy, b.r * (0.5 + 2.2 * k), Math.min(9, b.r * 0.2) * (1 - k));
    }
    for (const b of beams) {
      const k = 1 - b.t / BEAM_TIME;
      const len = Math.hypot(b.x2 - b.x, b.y2 - b.y);
      const n = Math.min(7, Math.ceil(len / 34));
      for (let i = 0; i <= n; i++) lit(b.x + ((b.x2 - b.x) * i) / n, b.y + ((b.y2 - b.y) * i) / n, 56, PAL.B, 1.1 * k);
    }
    for (const g of grenades) lit(g.x0 + ((g.x1 - g.x0) * g.t) / GRENADE_TIME, g.y0 + ((g.y1 - g.y0) * g.t) / GRENADE_TIME, 26, PAL.o, 0.6);
    for (const s of slashWaves) lit(s.x, s.y, 60, PAL.v, 1.2 * (1 - s.t / SLASH_WAVE_LIFE));
    if (shadowRun) lit(p.x, p.y, SHADOW_R * 1.3, SHADOW_COLOR, 0.8);
    for (const s of shots) {
      if (s.fire) lit(s.x, s.y, 34, WARM, 0.9 * (1 - s.t / s.life));
      else if (!s.keg && !s.silk) lit(s.x, s.y, 20, s.bubble ? PAL.B : s.sting ? PAL.y : PAL.v, 0.5);
    }
    for (const q of pools) lit(q.x, q.y, q.r * 2.4, PAL.g, 0.8 * Math.min(1, (q.life || POOL_LIFE) - q.t));
    for (const g of lobs) if (g.t >= 0 && !g.web) lit(g.tx, g.ty, 30, PAL.g, 0.5);
    if (goo) for (const s of sludge) lit(s.x, s.y, s.r * 2.1, goo.light, 0.5 + 0.06 * Math.sin(clock * 1.3 + s.x));
    for (const v of vents) {
      if (v.mode === 'erupt') lit(v.x, v.y, 96, PAL.g, 1.6, cast);
      else lit(v.x, v.y, 34, PAL.g, v.mode === 'warn' ? 0.7 + 0.3 * Math.sin(v.t * 40) : 0.4);
    }
    for (const d of drips) if (d.t >= 0) lit(d.x, d.y, 34, PAL.y, 0.5);
    for (const k of pickups) lit(k.x, k.y, 34, PICKUPS[k.kind].color, 0.65 + 0.1 * Math.sin(k.t * 5));
    for (const c of coins) if (c.gem) lit(c.x, c.y, 24, PAL.v, 0.6);
    if (pet && state !== 'over') lit(pet.x, pet.y, 40, PETS[pet.key].color, 0.5 + 0.08 * Math.sin(clock * 6));
    ambLights.forEach(([x, y], i) => lit(x, y, 128, WARM, 1.15 * flick(i), { cast: true, z: 34 }));
    // Fireflies carry their own light through the forest.
    if (ambKind === 'forest') {
      for (const m of motes) {
        const g = m.big ? Math.sin(ambT * m.tw * 0.8 + m.ph) : 0;
        if (g > 0.1) GFX.light(ambWrap(m.x, cam.x, W, 20), ambWrap(m.y, cam.y, H, 20), 26, [0.8, 1, 0.3], 0.6 * g);
      }
    }
  }

  // The same for a room: its own list of lights, its furniture and the people in it.
  // A room's entry in ROOM_LIGHTS returns { x, y, r, c, k, cast }.
  const ROOM_LIGHTS = {
    tavern: () => [
      ...tavLights().map((l, i) => ({ ...l, r: l.r * 1.25, k: i === 0 ? 1.5 : 1, cast: i === 0 || i === 7, z: i === 0 ? 26 : 18 })),
      ...(tavGo ? [{ x: TAV_STAGE_DOOR.x + 20, y: TAV_WALL + 8, r: 130, c: [0.6, 0.85, 1], k: 1.6, cast: true }] : []),
      { x: 256, y: 106, r: 34, c: glowOf(PAL.B), k: 0.7 }, // the device's screen
    ],
    armory: () => armLights().map((l) => ({ ...l, r: l.r * 1.25, k: 1.15, cast: l.r > 100 })),
    hideout: () => [
      ...hideLights().map((l, i) => {
        const n = HIDE_LANTERNS.length;
        const q = { ...l, r: l.r * 1.25, k: 1 };
        if (i === n) return { ...q, k: 1.5, cast: true, z: 24 };
        if (i === n + 1) return { ...q, c: [0.6, 0.8, 1], k: 1.1, still: true };
        if (i === n + 2) return { ...q, c: [1, 0.78, 0.3], k: 1.1, still: true };
        if (i === n + 4) return { ...q, c: [0.25, 1, 0.8], k: 1, still: true };
        return q;
      }),
      ...HIDE_SHROOMS.map(([x, y], i) => ({ x, y, r: 26, c: [0.25, 1, 0.8], k: 0.6 + 0.25 * Math.sin(roomClock * 1.4 + i), still: true, z: 8 })),
      ...HIDE_BULBS.map((b, i) => ({ x: b.x, y: b.y + 2, r: 20, c: glowOf(b.color), k: Math.sin(roomClock * 1.7 + i * 1.3) > -0.5 ? 0.6 : 0.15, still: true, z: 6 })),
    ],
  };
  const FLAT_PROPS = new Set(['dog', 'pool', 'stage', 'ring', 'range', 'regular', 'thrower', 'trainer', 'gold']);
  function lightRoom(look) {
    if (!GFX.on) return;
    const cx = Math.round(roomCam.x);
    const cy = Math.round(roomCam.y);
    const r = ROOMS[state];
    for (const p of r.props) if (!FLAT_PROPS.has(p.kind)) GFX.box(p.x - cx, p.y - cy, p.w, p.h, (p.img ? propTop(p).y : p.y - 16) - cy);
    GFX.body(walker.x - cx, walker.y - 2 - cy, 5);
    if (state === 'tavern' && tavServer) GFX.body(tavServer.x - cx, tavServer.y - 2 - cy, 5);
    ROOM_LIGHTS[state]().forEach((l, i) => GFX.light(l.x - cx, l.y - cy, l.r, l.c || WARM, l.k * (l.still ? 1 : flick(i)), l));
    const [hr, hk, hc] = look.hero;
    GFX.light(walker.x - cx, walker.y - 10 - cy, hr, hc, hk);
    if (roomPet.key) GFX.light(roomPet.x - cx, roomPet.y - cy, 40, glowOf(PETS[roomPet.key].color), 0.5);
  }

  // What the moment does to the picture: hits, death, drink and shaking.
  function runEffects(v) {
    const p = player;
    const hit = Math.max(0, (p.inv - 0.8) / 0.4);
    const low = p.hp === 1 && state === 'play' ? 0.3 + 0.12 * Math.sin(clock * 5) : 0;
    v.hurt = Math.min(1, Math.max(hit, low));
    v.split = Math.min(0.8, hit * 0.7 + (shake > 4 ? shake * 0.05 : 0));
    v.drunk = Math.max(0, Math.min(1, p.drunk / 0.6));
    if (state === 'over') v.grey = Math.min(0.85, overT);
    if (state !== 'play') v.blur = Math.min(state === 'pause' ? 0.75 : 0.6, state === 'pause' ? 1 : overT * 0.8);
    if (shadowRun) v.amb = [0.16, 0.1, 0.26];
    if (shake > 0 && state !== 'pause') {
      v.shift[0] += Math.sin(clock * 91) * shake * 0.7;
      v.shift[1] += Math.sin(clock * 77 + 2) * shake * 0.7;
    }
  }

  // -------------------------------------------------------------- state
  let state = 'title'; // title | tavern | hideout | armory | settings | play | pause | over | clear
  let player, bullets, flames, enemies, particles, pickups, coins;
  let shots; // enemy projectiles (boss and spitter acid)
  let lobs; // Spore King globs in flight: { sx, sy, tx, ty, t, dur }
  let fissures; // Spore King mushroom eruptions along a line: { x, y, t, hit }
  let pools; // toxic puddles where lobs landed: { x, y, r, t }
  let beams; // railgun beams fading out: { x, y, x2, y2, t }
  let booms; // rocket blasts fading out: { x, y, r, t }
  let grenades; // grenades in the air: { x0, y0, x1, y1, t }
  let slashWaves; // sword waves in flight: { x, y, vx, vy, a, t, hit }
  let cuts; // Shadow Storm's blade strokes, drawn briefly: { x, y, a, t, len }
  let shadowRun = null; // a Shadow Storm under way, with the world frozen (startShadow)
  let ghosts; // dash afterimages: { x, y, legs, flip, t }
  let pet; // the equipped pet in this run, or null
  let barrels; // { x, y, hp, t, flash, shake }
  let barrelT = 0; // seconds to the next barrel
  let runGold = 0; // coins collected this run
  let runGems = 0; // gems collected this run
  let score, wave, toSpawn, spawnT, spawnGap, restT, bannerT;
  let waveHealed = false; // the medic ladybug has healed for this wave
  let shake = 0;
  let clock = 0; // free-running, drives UI blinking
  let overT = 0;
  let newBest = false;
  let best = 0;
  try {
    best = Number(localStorage.getItem('bugstorm.best')) || 0;
  } catch (err) {
    best = 0;
  }
  // Stage progress: unlocked is how many stages can be picked in the lobby (saved).
  let stageIdx = 0; // stage being played (0-based)
  let selected = 0; // stage picked in the lobby
  let newUnlock = false; // this clear unlocked the next stage
  let unlocked = 1;
  try {
    unlocked = Math.min(STAGES.length, Math.max(1, Number(localStorage.getItem('bugstorm.stage')) || 1));
  } catch (err) {
    unlocked = 1;
  }
  selected = unlocked - 1;
  buildFloor(STAGES[selected].theme);
  // Bosses beaten, by stage index (the hideout's trophy case). A save from before this
  // was kept counts every stage before the furthest one unlocked.
  const beaten = new Set();
  try {
    const b = localStorage.getItem('bugstorm.beaten');
    if (b === null) for (let i = 0; i < unlocked - 1; i++) beaten.add(i);
    else for (const i of JSON.parse(b)) if (Number.isInteger(i) && i >= 0 && i < STAGES.length) beaten.add(i);
  } catch (err) { /* storage unavailable or bad JSON */ }
  function saveBeaten() {
    try {
      localStorage.setItem('bugstorm.beaten', JSON.stringify([...beaten]));
    } catch (err) { /* storage unavailable */ }
  }

  // The wallet persists across runs (for spending later); saved on every pickup.
  let wallet = 0;
  try {
    wallet = Number(localStorage.getItem('bugstorm.gold')) || 0;
  } catch (err) {
    wallet = 0;
  }
  // Gems: the rare currency, kept like the wallet and saved on every pickup.
  let gems = 0;
  try {
    gems = Number(localStorage.getItem('bugstorm.gems')) || 0;
  } catch (err) {
    gems = 0;
  }

  function saveGems() {
    try {
      localStorage.setItem('bugstorm.gems', String(gems));
    } catch (err) { /* storage unavailable */ }
  }

  // Weapons bought in the shop (saved; the blaster is always owned) and the
  // equipped one (saved), which must be owned.
  const owned = new Set(['blaster']);
  try {
    const list = JSON.parse(localStorage.getItem('bugstorm.owned') || '[]');
    if (Array.isArray(list)) for (const k of list) if (WEAPONS[k]) owned.add(k);
  } catch (err) { /* storage unavailable or corrupt */ }
  let weaponKey = 'blaster';
  try {
    const k = localStorage.getItem('bugstorm.weapon');
    if (k && owned.has(k)) weaponKey = k;
  } catch (err) { /* storage unavailable */ }

  function equip(k) {
    weaponKey = k;
    try {
      localStorage.setItem('bugstorm.weapon', weaponKey);
    } catch (err) { /* storage unavailable */ }
  }

  // Pets bought and the one equipped (or null), saved like the weapons.
  const petsOwned = new Set();
  let petKey = null;
  try {
    for (const k of JSON.parse(localStorage.getItem('bugstorm.pets') || '[]')) if (PETS[k]) petsOwned.add(k);
    const k = localStorage.getItem('bugstorm.pet');
    if (petsOwned.has(k)) petKey = k;
  } catch (err) { /* storage unavailable or bad JSON */ }

  function equipPet(k) {
    petKey = k;
    try {
      localStorage.setItem('bugstorm.pet', k || '');
    } catch (err) { /* storage unavailable */ }
  }

  // Spends gems on a pet and equips it. Returns false if short.
  function buyPet(k) {
    const p = PETS[k];
    if (petsOwned.has(k) || gems < p.gems) return false;
    gems -= p.gems;
    saveGems();
    petsOwned.add(k);
    try {
      localStorage.setItem('bugstorm.pets', JSON.stringify([...petsOwned]));
    } catch (err) { /* storage unavailable */ }
    equipPet(k);
    return true;
  }

  // Upgrade level of each weapon, saved.
  const upgrades = {};
  try {
    const saved = JSON.parse(localStorage.getItem('bugstorm.upgrades') || '{}');
    for (const k of WEAPON_ORDER) upgrades[k] = Math.max(0, Math.min(UPGRADE_MAX, Math.floor(Number(saved[k]) || 0)));
  } catch (err) {
    for (const k of WEAPON_ORDER) upgrades[k] = 0;
  }

  function weaponDmg(k, lv = upgrades[k]) {
    return (WEAPON_DMG_BASE + WEAPON_DMG_STEP * lv) / 100;
  }
  function weaponCd(k, lv = upgrades[k]) {
    return (WEAPON_CD_BASE - WEAPON_CD_STEP * lv) / 100;
  }
  // A weapon's name with its upgrade, like SHOTGUN +2.
  function weaponLabel(k) {
    return WEAPONS[k].name + (upgrades[k] > 0 ? ' +' + upgrades[k] : '');
  }

  // Spends gold on the next upgrade of an owned weapon. False if maxed or short.
  function upgradeWeapon(k) {
    const lv = upgrades[k];
    if (!owned.has(k) || lv >= UPGRADE_MAX || wallet < UPGRADE_COSTS[lv]) return false;
    wallet -= UPGRADE_COSTS[lv];
    upgrades[k] = lv + 1;
    try {
      localStorage.setItem('bugstorm.gold', String(wallet));
      localStorage.setItem('bugstorm.upgrades', JSON.stringify(upgrades));
    } catch (err) { /* storage unavailable */ }
    return true;
  }

  // Spends gold on a weapon and equips it. Returns false if the wallet is short.
  function buy(k) {
    const w = WEAPONS[k];
    if (owned.has(k) || wallet < w.price) return false;
    wallet -= w.price;
    owned.add(k);
    try {
      localStorage.setItem('bugstorm.gold', String(wallet));
      localStorage.setItem('bugstorm.owned', JSON.stringify([...owned]));
    } catch (err) { /* storage unavailable */ }
    equip(k);
    return true;
  }

  // Promotions bought, saved. Each raises the level cap.
  let promo = 0;
  try {
    promo = Math.max(0, Math.min(PROMOTIONS.length, Math.floor(Number(localStorage.getItem('bugstorm.promo')) || 0)));
  } catch (err) { /* storage unavailable */ }

  // Heroes bought (saved; the ranger is always owned) and the one picked (saved).
  const heroesOwned = new Set(['ranger']);
  let heroKey = 'ranger';
  try {
    for (const k of JSON.parse(localStorage.getItem('bugstorm.heroes') || '[]')) if (HEROES[k]) heroesOwned.add(k);
    const k = localStorage.getItem('bugstorm.hero');
    if (heroesOwned.has(k)) heroKey = k;
  } catch (err) { /* storage unavailable or bad JSON */ }

  function hero() {
    return HEROES[heroKey];
  }

  function pickHero(k) {
    heroKey = k;
    try {
      localStorage.setItem('bugstorm.hero', k);
    } catch (err) { /* storage unavailable */ }
  }

  // Spends gold or gems ('gold' or 'gems') on a hero and picks it. False if not
  // unlocked yet or short.
  function buyHero(k, cur) {
    const h = HEROES[k];
    if (heroesOwned.has(k) || promo < h.unlock) return false;
    if (cur === 'gold' ? wallet < h.gold : gems < h.gems) return false;
    if (cur === 'gold') wallet -= h.gold;
    else gems -= h.gems;
    heroesOwned.add(k);
    try {
      localStorage.setItem('bugstorm.gold', String(wallet));
      localStorage.setItem('bugstorm.heroes', JSON.stringify([...heroesOwned]));
    } catch (err) { /* storage unavailable */ }
    saveGems();
    pickHero(k);
    return true;
  }

  // Experience persists like the wallet. A run's XP (runXp) is banked once, when
  // the run ends; the lobby bar (xpShown) then fills up to the banked total.
  let xp = 0;
  try {
    xp = Math.min(xpCapTotal(), Number(localStorage.getItem('bugstorm.xp')) || 0);
  } catch (err) {
    xp = 0;
  }
  let xpShown = xp; // what the lobby bar shows; animates toward xp
  let runXp = 0; // XP earned this run, including clearXp
  let clearXp = 0; // the stage-clear bonus part of runXp
  let xpBanked = false; // this run's XP has been added to xp
  let xpGain = 0; // size of the gain the lobby is animating, for the +N label
  let xpRate = 0; // fill speed, XP per second
  let xpDelay = 0; // pause before the bar starts filling
  let xpGainT = 0; // how long the +N label stays after the bar is full
  let xpTickT = 0;
  let lvFlash = 0; // seconds left on the LEVEL UP! flash

  // Level, XP into that level and XP the level needs, for a total.
  function xpLevel(total) {
    let lv = 1;
    let need = XP_LEVEL_BASE;
    const cap = levelCap();
    while (lv < cap && total >= need) {
      total -= need;
      lv++;
      need = XP_LEVEL_BASE + XP_LEVEL_STEP * (lv - 1);
    }
    return { lv, into: Math.min(total, need), need, max: lv >= cap };
  }

  function levelCap() {
    return promo > 0 ? PROMOTIONS[promo - 1].cap : LEVEL_CAP;
  }

  // The next promotion, or null once all are bought.
  function nextPromo() {
    return PROMOTIONS[promo] || null;
  }

  // Spends gold on the next promotion. Only at the level cap; false if not allowed or short.
  function promote() {
    const p = nextPromo();
    if (!p || !xpLevel(xp).max || wallet < p.cost) return false;
    wallet -= p.cost;
    promo++;
    try {
      localStorage.setItem('bugstorm.gold', String(wallet));
      localStorage.setItem('bugstorm.promo', String(promo));
      // XP is clamped to the old cap in memory; save that, so XP stored past the cap
      // (from before the cap existed) doesn't all come back with the new one.
      localStorage.setItem('bugstorm.xp', String(xp));
    } catch (err) { /* storage unavailable */ }
    return true;
  }

  // Total XP that reaches the level cap; banked XP stops there.
  function xpCapTotal() {
    let t = 0;
    for (let lv = 1; lv < levelCap(); lv++) t += XP_LEVEL_BASE + XP_LEVEL_STEP * (lv - 1);
    return t;
  }

  // Stat ranks, saved. Points come from the level the character screen has shown.
  const stats = { hp: 0, rate: 0, cd: 0, dmg: 0 };
  try {
    const saved = JSON.parse(localStorage.getItem('bugstorm.stats') || '{}');
    for (const st of STATS) stats[st.key] = Math.max(0, Math.min(STAT_MAX, Math.floor(Number(saved[st.key]) || 0)));
  } catch (err) { /* storage unavailable or bad JSON: start from rank 0 */ }

  function saveStats() {
    try {
      localStorage.setItem('bugstorm.stats', JSON.stringify(stats));
    } catch (err) { /* storage unavailable */ }
  }

  // Unspent points, for an XP total (by default the one the bar has shown).
  function pointsFree(total = Math.floor(xpShown)) {
    const spent = STATS.reduce((n, st) => n + stats[st.key], 0);
    return Math.max(0, xpLevel(total).lv - 1 - spent);
  }

  function maxHp() {
    return HERO_HP_BASE + stats.hp;
  }
  function fireMul() {
    return RATE_BASE - RATE_STEP * stats.rate;
  }
  function cdMul() {
    return CD_BASE - CD_STEP * stats.cd;
  }
  function dmgMul() {
    return Math.round((1 + DMG_STEP * stats.dmg) * 100) / 100;
  }

  function bankXp() {
    if (xpBanked) return;
    xpBanked = true;
    xp = Math.min(xpCapTotal(), xp + runXp);
    try {
      localStorage.setItem('bugstorm.xp', String(xp));
    } catch (err) { /* storage unavailable */ }
  }

  function reset() {
    buildObstacles(STAGES[stageIdx]);
    buildHazards(STAGES[stageIdx]);
    buildAmbient(STAGES[stageIdx]);
    buildWetMask();
    buildPlants(STAGES[stageIdx]);
    player = {
      x: WORLD_W / 2, y: WORLD_H / 2, hp: maxHp(), maxHp: maxHp(),
      t: 0, moving: false, aim: 0,
      cd: 0, inv: 0, recoil: 0, flash: 0,
      spin: 0, // how far a spin-up weapon (the heavy MG) has spun up, 0 to 1
      buffs: { rapid: 0, spread: 0, speed: 0 }, // seconds left on each
      weapon: weaponKey,
      dash: 0, dashCd: 0, dashX: 0, dashY: 0, ghostT: 0, // dash: time left, cooldown, direction
      drunk: 0, // seconds left with the controls turned round (the Tavern's drops of drink)
      reel: 0, // seconds left caught on the Spider Matriarch's silk (reelBy: her)
      reelBy: null,
      hero: heroKey,
      dashMax: hero().cd * cdMul(), // minor skill cooldown after the COOLDOWNS stat
      charge: 0, ult: 0, lock: null, // ultimate: charge (0..ultNeed), time left, locked target
      ultNeed: Math.round(ULT_CHARGE * cdMul()), // charge the ultimate needs
      // Attack cooldown and damage multipliers: hero stats, the weapon's upgrade level, and a damage pet.
      fireMul: fireMul() * weaponCd(weaponKey),
      dmg: Math.round(dmgMul() * weaponDmg(weaponKey) * ((petKey && PETS[petKey].dmg) || 1) * 1000) / 1000,
      swing: 0, swingDir: 1, slash: null, // sword: time left on the swing, its side, and the arc it covers
      // The Grenadier's skills: the DAMAGE stat and a damage pet, not the weapon.
      shadow: 0, shadowMax: 1, // the Swordsman's Shadow Storm: time left and its full length, for the HUD
      skillDmg: Math.round(dmgMul() * ((petKey && PETS[petKey].dmg) || 1) * 1000) / 1000,
    };
    grenades = [];
    slashWaves = [];
    cuts = [];
    shadowRun = null;
    beams = [];
    barrels = [];
    barrelT = 2;
    ghosts = [];
    // The equipped pet flies just behind the hero. strike: the line drawn to an executed bug.
    pet = petKey ? { key: petKey, x: player.x - 12, y: player.y - 14, face: 1, t: 0, strike: null } : null;
    dashQueued = false;
    ultQueued = false;
    booms = [];
    bullets = [];
    flames = [];
    enemies = [];
    particles = [];
    debris = [];
    pops = [];
    pickups = [];
    coins = [];
    shots = [];
    lobs = [];
    fissures = [];
    pools = [];
    runGold = 0;
    runGems = 0;
    runXp = 0;
    clearXp = 0;
    xpBanked = false;
    score = 0;
    shake = 0;
    newBest = false;
    decalCtx.clearRect(0, 0, WORLD_W, WORLD_H);
    Object.assign(cam, cameraTarget()); // snap, don't pan from the last run
    startWave(1);
  }

  // Difficulty level: the wave number plus the stage's head start.
  function level() {
    return wave + STAGES[stageIdx].diff;
  }

  function startWave(n) {
    wave = n;
    waveHealed = false;
    const d = level();
    toSpawn = 4 + d * 3;
    spawnGap = Math.max(0.28, 1.05 - d * 0.07);
    spawnT = 0.8;
    restT = 2;
    bannerT = 2;
    sfx.wave();
    if (n === WAVES_PER_STAGE) {
      toSpawn = 0; // the boss comes alone
      bannerT = 3;
      spawnBoss(STAGES[stageIdx]);
    }
  }

  function startRun(i) {
    stageIdx = selected = i;
    buildFloor(STAGES[i].theme);
    reset();
    state = 'play';
  }

  // Back to the tavern, in front of the stage door. Leaving mid-run still counts
  // the score toward the best, and banks the XP earned so far. The XP bar lives on
  // the character screen, which fills it in.
  function toTavern() {
    recordBest();
    bankXp();
    selected = stageIdx;
    enterTavern('stage');
  }

  // XP banked but not yet shown, which the character screen will fill in.
  function xpPending() {
    return Math.floor(xpShown) < xp;
  }

  // The character screen's XP bar fills toward the banked total, ticking, and flashes on level up.
  function updateXpBar(dt) {
    lvFlash = Math.max(0, lvFlash - dt);
    if (xpShown >= xp) {
      xpGainT = Math.max(0, xpGainT - dt);
      return;
    }
    if (xpDelay > 0) {
      xpDelay -= dt;
      return;
    }
    const before = xpLevel(Math.floor(xpShown)).lv;
    xpShown = Math.min(xp, xpShown + xpRate * dt);
    if (xpLevel(Math.floor(xpShown)).lv > before) {
      lvFlash = 2;
      sfx.levelUp();
    }
    xpTickT -= dt;
    if (xpTickT <= 0) {
      xpTickT = 0.07;
      sfx.xpTick();
    }
  }

  function isLastStage() {
    return stageIdx === STAGES.length - 1;
  }

  // The boss wave is over: bank leftover coins, unlock the next stage, show the clear screen.
  function stageClear() {
    state = 'clear';
    overT = 0;
    newUnlock = false;
    for (const c of coins) {
      if (c.gem) {
        runGems++;
        gems++;
      } else {
        runGold++;
        wallet++;
      }
    }
    coins.length = 0;
    try {
      localStorage.setItem('bugstorm.gold', String(wallet));
    } catch (err) { /* storage unavailable */ }
    saveGems();
    beaten.add(stageIdx);
    saveBeaten();
    clearXp = XP_CLEAR * (stageIdx + 1);
    runXp += clearXp;
    bankXp();
    if (!isLastStage() && unlocked < stageIdx + 2) {
      unlocked = stageIdx + 2;
      newUnlock = true;
      try {
        localStorage.setItem('bugstorm.stage', String(unlocked));
      } catch (err) { /* storage unavailable */ }
    }
    recordBest();
    sfx.clear();
  }

  // ------------------------------------------------------------ buttons
  // Rectangles in screen pixels; drawn by drawButton, clicked via pressed().
  const BTN = {
    enter: { main: true, label: 'ENTER', x: W / 2 - 42, y: 114, w: 84, h: 22, scale: 2 },
    stagePrev: { label: '<', x: 40, y: 106, w: 14, h: 13, scale: 1 },
    stageNext: { label: '>', x: W - 54, y: 106, w: 14, h: 13, scale: 1 },
    stageGo: { main: true, label: 'GO', x: W / 2 - 42, y: 140, w: 84, h: 22, scale: 2 },
    settings: { label: 'SETTINGS', x: W / 2 - 36, y: 150, w: 72, h: 15, scale: 1 },
    volDown: { label: '-', x: 14, y: 54, w: 13, h: 13, scale: 1 },
    volUp: { label: '+', x: 107, y: 54, w: 13, h: 13, scale: 1 },
    mute: { label: '', x: 14, y: 73, w: 106, h: 13, scale: 1 },
    gfx: { label: '', x: 14, y: 153, w: 106, h: 13, scale: 1 },
    resetKeys: { label: 'RESET KEYS', x: 222, y: 157, w: 84, h: 13, scale: 1 },
    menuBack: { label: '< BACK', x: 6, y: 5, w: 40, h: 13, scale: 1 },
    shopAction: { main: true, label: '', x: 172, y: 151, w: 100, h: 17, scale: 1 },
    next: { main: true, label: 'NEXT STAGE', x: W / 2 - 80, y: 136, w: 72, h: 15, scale: 1 },
    clearLobby: { label: 'TAVERN', x: W / 2 + 8, y: 136, w: 72, h: 15, scale: 1 },
    finalLobby: { main: true, label: 'TAVERN', x: W / 2 - 36, y: 136, w: 72, h: 15, scale: 1 },
    resume: { main: true, label: 'RESUME', x: W / 2 - 36, y: 82, w: 72, h: 15, scale: 1 },
    pauseLobby: { label: 'TAVERN', x: W / 2 - 36, y: 102, w: 72, h: 15, scale: 1 },
    again: { main: true, label: 'PLAY AGAIN', x: W / 2 - 80, y: 136, w: 72, h: 15, scale: 1 },
    overLobby: { label: 'TAVERN', x: W / 2 + 8, y: 136, w: 72, h: 15, scale: 1 },
  };

  function hover(b) {
    return mouse.x >= b.x && mouse.x < b.x + b.w && mouse.y >= b.y && mouse.y < b.y + b.h;
  }

  function pressed(b) {
    return mouse.clicked && hover(b);
  }

  function togglePause() {
    if (state === 'play') state = 'pause';
    else if (state === 'pause') state = 'play';
  }

  // ----------------------------------------------------------- spawning
  function pickType() {
    // A stage with a roster spawns only its own bugs.
    const ro = STAGES[stageIdx].roster;
    if (ro) {
      const open = ro.filter((f) => wave >= f.from);
      let roll = Math.random() * open.reduce((n, f) => n + f.w, 0);
      for (const f of open) {
        if ((roll -= f.w) < 0) return f.type;
      }
      return open[open.length - 1].type;
    }
    const d = level();
    const brute = d >= 4 ? Math.min(0.25, 0.05 * (d - 2)) : 0;
    const runner = d >= 2 ? Math.min(0.4, 0.12 * d) : 0;
    const r = Math.random();
    if (r < brute) return 'brute';
    if (r < brute + runner) return 'runner';
    return 'grunt';
  }

  function spawnEnemyAt(name, x, y) {
    const type = TYPES[name];
    const e = {
      type, x, y,
      hp: type.hp, maxHp: type.hp,
      speed: type.speed * (1 + Math.min(SPEED_SCALE_MAX, level() * 0.03)),
      t: Math.random() * 10,
      flash: 0, kx: 0, ky: 0,
    };
    enemies.push(e);
    return e;
  }

  function spawnBoss(stage) {
    // Enter from above the view, roughly where the player is looking.
    const e = spawnEnemyAt(stage.boss, cam.x + W / 2, cam.y - 20);
    e.hp = e.maxHp = stage.bossHp;
    e.shownHp = e.hp; // trails behind hp on the health bar
    e.speed = e.type.speed;
    e.enraged = false;
    e.inside = false; // clamped to the arena only once she has walked in
    e.ai = { mode: 'walk', t: 2.5, act: null, last: null };
    sfx.roar();
    shake = 8;
  }

  // Returns how many bugs it spawned: a pack type (spiderlings) brings up to
  // `pack` at once, never more than the wave still has to spawn.
  function spawnEnemy() {
    // Spawn just outside the view, so bugs still pour in from the screen edges.
    const m = 12;
    let x, y;
    switch (Math.floor(Math.random() * 4)) {
      case 0: x = Math.random() * W; y = -m; break;
      case 1: x = Math.random() * W; y = H + m; break;
      case 2: x = -m; y = Math.random() * H; break;
      default: x = W + m; y = Math.random() * H;
    }
    const name = pickType();
    const n = Math.max(1, Math.min(TYPES[name].pack || 1, toSpawn));
    for (let i = 0; i < n; i++) {
      // A pack spreads along the screen edge it comes in from.
      const s = (i - (n - 1) / 2) * 9;
      const horiz = y === -m || y === H + m;
      spawnEnemyAt(name, x + cam.x + (horiz ? s : 0), y + cam.y + (horiz ? 0 : s));
    }
    return n;
  }

  function burst(x, y, color, n, speed) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = speed * (0.3 + Math.random() * 0.7);
      const life = 0.25 + Math.random() * 0.35;
      particles.push({
        x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s,
        life, max: life, color, size: Math.random() < 0.4 ? 2 : 1,
      });
    }
    if (particles.length > 400) particles.splice(0, particles.length - 400);
  }

  // Things thrown about that light falls on, for looks only. A `bit` (a casing, a
  // chip, a piece of bug) flies in an arc at height z, bounces and lies there; a
  // puff (r set: smoke, dust) grows and thins out.
  let debris = [];
  let pops = []; // bugs in the moment they burst: a white, flattening copy of the sprite
  const POP_TIME = 0.13;
  const DEBRIS_MAX = 220;

  function throwBits(x, y, colors, n, speed) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = speed * (0.3 + Math.random() * 0.7);
      const life = 0.8 + Math.random() * 0.9;
      debris.push({ x, y, z: 3, vx: Math.cos(a) * s, vy: Math.sin(a) * s * 0.7, vz: 50 + Math.random() * 70, life, max: life, w: Math.random() < 0.4 ? 2 : 1, h: 1, color: colors[i % colors.length] });
    }
  }

  function puff(x, y, color, n, r, speed, alpha = 0.35) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = speed * Math.random();
      const life = 0.35 + Math.random() * 0.5;
      debris.push({ x: x + Math.cos(a) * r * 0.5, y: y + Math.sin(a) * r * 0.4, z: 0, vx: Math.cos(a) * s, vy: Math.sin(a) * s * 0.7 - 5, r: r * (0.5 + Math.random() * 0.5), life, max: life, alpha, color });
    }
  }

  // The colour of the dust a stage's floor gives off.
  const dustColor = () => mixHex(STAGES[stageIdx].theme.speck, '#d8d0c8', 0.25);

  function updateDebris(dt) {
    if (debris.length > DEBRIS_MAX) debris.splice(0, debris.length - DEBRIS_MAX);
    for (let i = debris.length - 1; i >= 0; i--) {
      const d = debris[i];
      if ((d.life -= dt) <= 0) {
        debris.splice(i, 1);
        continue;
      }
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      if (d.r) {
        d.r += dt * 5;
        d.vx *= Math.exp(-3 * dt);
        d.vy *= Math.exp(-3 * dt);
        continue;
      }
      d.vz -= 320 * dt;
      d.z += d.vz * dt;
      if (d.z < 0) {
        d.z = 0;
        d.vz = d.vz < -30 ? d.vz * -0.4 : 0;
        d.vx *= 0.5;
        d.vy *= 0.5;
      }
    }
    for (let i = pops.length - 1; i >= 0; i--) if ((pops[i].t += dt) > POP_TIME) pops.splice(i, 1);
  }

  function drawDebris() {
    for (const q of pops) {
      const k = q.t / POP_TIME;
      const w = Math.round(q.img.width * (1 + 0.5 * k));
      const h = Math.max(1, Math.round(q.img.height * (1 - 0.75 * k)));
      ctx.drawImage(q.img, Math.round(q.x - w / 2), Math.round(q.y + q.img.height / 2 - h), w, h);
    }
    for (const d of debris) {
      ctx.fillStyle = d.color;
      if (d.r) {
        ctx.globalAlpha = d.alpha * (d.life / d.max);
        fillDisc(d.x, d.y, Math.round(d.r));
      } else {
        ctx.globalAlpha = Math.min(1, d.life * 4);
        ctx.fillRect(Math.round(d.x), Math.round(d.y - d.z), d.w, d.h);
      }
    }
    ctx.globalAlpha = 1;
  }

  function splat(x, y, color, r) {
    decalCtx.globalAlpha = 0.45;
    decalCtx.fillStyle = color;
    for (let i = 0; i < 6 + r; i++) {
      const a = Math.random() * Math.PI * 2;
      const d = Math.random() * (r + 3);
      const s = 1 + Math.floor(Math.random() * 3);
      decalCtx.fillRect(Math.round(x + Math.cos(a) * d), Math.round(y + Math.sin(a) * d), s, s);
    }
    decalCtx.globalAlpha = 1;
  }

  // ------------------------------------------------------------- update
  // Where the hero holds his weapon: mid-torso (the hero sprites are 16 tall).
  function gunPivot() {
    return { x: player.x, y: player.y - 1 };
  }

  // Fires the player's weapon. Triple shot fires three of a single-shot weapon,
  // or three more pellets over a wider cone for one that already fires several.
  // Seconds until the next shot. A spin-up weapon eases from cdSlow to cd.
  function fireCd(w) {
    const p = player;
    const base = w.spin ? w.cdSlow + (w.cd - w.cdSlow) * p.spin : w.cd;
    return base * p.fireMul * (p.buffs.rapid > 0 ? RAPID_FACTOR : 1) * (p.ult > 0 ? ULT_FIRE : 1);
  }

  function fire() {
    const p = player;
    const w = WEAPONS[p.weapon];
    const piv = gunPivot();
    const mx = piv.x + Math.cos(p.aim) * w.muzzle;
    const my = piv.y + Math.sin(p.aim) * w.muzzle;
    const spread = p.buffs.spread > 0;
    if (w.kind === 'melee') {
      swingSword(w, spread);
      p.cd = fireCd(w);
      shake = Math.max(shake, w.shake);
      sfx[w.sfx]();
      return;
    }
    if (w.kind === 'flame') {
      sprayFlame(w, mx, my, spread);
      p.cd = fireCd(w);
      p.flameN = (p.flameN || 0) + 1;
      if (p.flameN % 3 === 1) sfx[w.sfx]();
      return;
    }
    let offsets = spread ? [-SPREAD_ANGLE, 0, SPREAD_ANGLE] : [0];
    if (w.pellets > 1) {
      const n = w.pellets + (spread ? 3 : 0);
      const cone = w.cone * (spread ? 1.5 : 1);
      offsets = [];
      for (let i = 0; i < n; i++) offsets.push(-cone / 2 + (cone * i) / (n - 1));
    }
    for (const off of offsets) {
      const a = p.aim + off + (Math.random() - 0.5) * w.jitter;
      if (w.kind === 'rail') {
        fireRail(mx, my, a, w);
        continue;
      }
      bullets.push({
        x: mx, y: my,
        vx: Math.cos(a) * w.speed, vy: Math.sin(a) * w.speed, speed: w.speed,
        dmg: w.dmg * player.dmg, kb: w.kb,
        // Pellets get slightly different ranges so a blast doesn't end in a neat arc.
        life: w.life * (w.pellets > 1 ? 0.8 + Math.random() * 0.4 : 1),
        pellet: w.pellets > 1,
        rocket: w.kind === 'rocket', blast: w.blast,
        pierce: w.pierce || 0, heavy: !!w.heavy, hit: w.pierce ? new Set() : null, // hit: bugs it already went through
      });
    }
    if (w.kind === 'bullet') {
      // The spent casing hops out over the shoulder.
      const a = p.aim - (Math.cos(p.aim) < 0 ? -1 : 1) * (1.9 + Math.random() * 0.5);
      debris.push({ x: piv.x, y: piv.y + 5, z: 5, vx: Math.cos(a) * 34, vy: Math.sin(a) * 16, vz: 60 + Math.random() * 30, life: 1.4, max: 1.4, w: 2, h: 1, color: w.pellets > 1 ? PAL.r : '#e0b050' });
    } else puff(mx, my, '#8a8896', 3, 3, 22);
    p.cd = fireCd(w);
    p.recoil = 1;
    p.flash = 0.05;
    shake = Math.max(shake, w.shake);
    sfx[w.sfx]();
  }

  // Sword: one swing hits every bug whose circle reaches into the arc in front
  // of the player, and destroys enemy shots inside it. Triple shot makes the
  // arc wider and longer. Swings alternate sides.
  function swingSword(w, spread) {
    const p = player;
    const piv = gunPivot();
    const arc = w.arc * (spread ? 1.5 : 1);
    const reach = w.reach + (spread ? 8 : 0);
    // Is (x, y), with radius r, inside the arc?
    const inArc = (x, y, r) => {
      const dx = x - piv.x;
      const dy = y - piv.y;
      const d = Math.hypot(dx, dy);
      if (d > reach + r) return false;
      if (d < r + 4) return true; // overlapping the player: always hit
      let da = Math.atan2(dy, dx) - p.aim;
      da = Math.atan2(Math.sin(da), Math.cos(da)); // wrap to -PI..PI
      return Math.abs(da) <= arc / 2 + Math.asin(Math.min(1, r / d));
    };
    for (let j = enemies.length - 1; j >= 0; j--) {
      const e = enemies[j];
      if (e.hidden || !inArc(e.x, e.y, e.type.r)) continue;
      const a = Math.atan2(e.y - piv.y, e.x - piv.x);
      burst(e.x, e.y, PAL.w, 4, 70);
      hitEnemy(e, w.dmg * player.dmg, Math.cos(a) * w.kb, Math.sin(a) * w.kb);
    }
    for (const b of breakables().slice().reverse()) if (inArc(b.x, b.y, BARREL_R)) hitBarrel(b, w.dmg * player.dmg);
    let cut = 0;
    for (let i = shots.length - 1; i >= 0; i--) {
      const s = shots[i];
      if (!inArc(s.x, s.y, 2)) continue;
      burst(s.x, s.y, PAL.g, 4, 50);
      shots.splice(i, 1);
      cut++;
    }
    if (cut) sfx.slice();
    p.swingDir = -p.swingDir;
    p.swing = SWING_TIME;
    p.slash = { a: p.aim, arc, reach };
  }

  // Damages a bug and pushes it by (kx, ky), scaled by its kb. Kills it at 0 hp.
  // soft: a small, rapid hit (flames and burning) that skips the hit sound and
  // flashes only briefly, so a bug in the stream doesn't stay white or buzz.
  function hitEnemy(e, dmg, kx, ky, soft = false) {
    if (e.mode === 'stun') dmg *= BEETLE_STUN_DMG; // a dazed beetle's shell is open
    if (e.ai && e.ai.mode === 'spin') dmg *= SPIN_ARMOR; // a spinning King Crab is all shell
    e.hp -= dmg;
    const ex = pet && PETS[pet.key].execute;
    if (ex && !e.type.boss && e.hp > 0 && e.hp <= e.maxHp * ex) {
      // The reaper finishes off a weak bug. Bosses are too big for it.
      e.hp = 0;
      pet.strike = { x: e.x, y: e.y, t: 0.3 };
      burst(e.x, e.y, PAL.r, 14, 110);
      burst(e.x, e.y, PAL.w, 6, 70);
      shake = Math.max(shake, 3);
      sfx.execute();
    }
    // The boss takes a constant stream of hits; a short flash keeps her
    // sprite visible and leaves the long ability-warning blink readable.
    e.flash = soft || e.type.boss ? 0.025 : 0.08;
    const kb = e.type.kb ?? 1;
    e.kx += kx * kb;
    e.ky += ky * kb;
    if (e.hp <= 1e-6) {
      enemies.splice(enemies.indexOf(e), 1);
      killEnemy(e);
    } else if (!soft) {
      sfx.hit();
    }
  }

  // Flamethrower: puffs of fire that slow, swell and burn out. A puff passes
  // through bugs, hitting each once and setting it alight, and stops at blocks
  // and walls. Triple shot sprays two puffs over a wider cone.
  const BURN_TICK = 0.5; // seconds between a burning bug's damage ticks
  const FLAME_DRAG = 3; // how fast a puff slows down

  function sprayFlame(w, x, y, spread) {
    const n = spread ? 2 : 1;
    const cone = w.cone * (spread ? 1.6 : 1);
    for (let i = 0; i < n; i++) {
      const a = player.aim + (Math.random() - 0.5) * cone;
      const s = w.speed * (0.85 + Math.random() * 0.3);
      flames.push({
        x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, t: 0, life: w.life * (0.85 + Math.random() * 0.3),
        dmg: w.dmg * player.dmg, burn: w.burn, burnDmg: w.burnDmg * player.dmg, kb: w.kb,
        hit: new Set(), // bugs and barrels this puff has already burnt
      });
    }
  }

  function flameR(f) {
    return 2 + Math.round((4 * f.t) / f.life);
  }

  function updateFlames(dt) {
    const drag = Math.exp(-FLAME_DRAG * dt);
    for (let i = flames.length - 1; i >= 0; i--) {
      const f = flames[i];
      f.t += dt;
      f.vx *= drag;
      f.vy *= drag;
      f.x += f.vx * dt;
      f.y += f.vy * dt;
      const inWall = f.x < WALL || f.x > WORLD_W - WALL || f.y < WALL || f.y > WORLD_H - WALL;
      if (f.t >= f.life || inWall || solidAt(f.x, f.y, 4)) {
        flames.splice(i, 1);
        continue;
      }
      const r = flameR(f);
      for (let j = enemies.length - 1; j >= 0; j--) {
        const e = enemies[j];
        if (e.hidden || f.hit.has(e)) continue;
        const rr = e.type.r + r;
        if ((e.x - f.x) ** 2 + (e.y - f.y) ** 2 > rr * rr) continue;
        f.hit.add(e);
        // Catching fire again restarts the burn; it doesn't stack.
        e.burn = f.burn;
        e.burnDmg = f.burnDmg;
        if (!(e.burnT > 0)) e.burnT = BURN_TICK;
        hitEnemy(e, f.dmg, f.vx * f.kb, f.vy * f.kb, true);
      }
      for (const b of barrelsNear(f.x, f.y, r)) {
        if (f.hit.has(b)) continue;
        f.hit.add(b);
        hitBarrel(b, f.dmg);
      }
    }
    // Burning bugs give off embers and lose burnDmg every BURN_TICK until the fire goes out.
    for (let j = enemies.length - 1; j >= 0; j--) {
      const e = enemies[j];
      if (!(e.burn > 0)) continue;
      if (e.hidden) {
        e.burn = 0; // burrowing or leaping out of reach puts the fire out
        continue;
      }
      e.burn -= dt;
      if (Math.random() < dt * 14) {
        particles.push({
          x: e.x + (Math.random() - 0.5) * e.type.r * 1.6, y: e.y - Math.random() * e.type.r,
          vx: (Math.random() - 0.5) * 10, vy: -18 - Math.random() * 16,
          life: 0.35, max: 0.35, color: Math.random() < 0.5 ? PAL.o : PAL.y, size: 1,
        });
      }
      e.burnT -= dt;
      if (e.burnT <= 0) {
        e.burnT += BURN_TICK;
        hitEnemy(e, e.burnDmg, 0, 0, true);
      }
    }
  }

  // Railgun: an instant beam from (x, y) that hits every bug along it, up to
  // the weapon's range or the arena wall, whichever is nearer.
  function fireRail(x, y, a, w) {
    const dx = Math.cos(a);
    const dy = Math.sin(a);
    let len = w.range;
    if (dx > 0) len = Math.min(len, (WORLD_W - WALL - x) / dx);
    if (dx < 0) len = Math.min(len, (WALL - x) / dx);
    if (dy > 0) len = Math.min(len, (WORLD_H - WALL - y) / dy);
    if (dy < 0) len = Math.min(len, (WALL - y) / dy);
    len = Math.max(0, len);
    for (let t = 2; t < len; t += 2) {
      if (solidAt(x + dx * t, y + dy * t, 4)) {
        len = t; // the beam stops at the first block
        break;
      }
    }
    for (let j = enemies.length - 1; j >= 0; j--) {
      const e = enemies[j];
      if (e.hidden) continue;
      const ex = e.x - x;
      const ey = e.y - y;
      // Nearest point of the beam to the bug, so a bug overlapping the muzzle still counts.
      const t = Math.max(0, Math.min(len, ex * dx + ey * dy));
      const r = e.type.r + 2;
      if ((ex - dx * t) ** 2 + (ey - dy * t) ** 2 > r * r) continue;
      burst(x + dx * t, y + dy * t, PAL.v, 4, 60);
      hitEnemy(e, w.dmg * player.dmg, dx * w.kb, dy * w.kb);
    }
    for (const b of breakables().slice().reverse()) {
      const t = Math.max(0, Math.min(len, (b.x - x) * dx + (b.y - y) * dy));
      if (Math.hypot(b.x - x - dx * t, b.y - y - dy * t) < BARREL_R + 2) hitBarrel(b, w.dmg * player.dmg);
    }
    beams.push({ x, y, x2: x + dx * len, y2: y + dy * len, t: 0 });
    burst(x + dx * len, y + dy * len, PAL.B, 4, 50);
  }

  // Rocket blast: damages every bug within r and throws it outward.
  function explode(x, y, dmg, r, kb) {
    for (let j = enemies.length - 1; j >= 0; j--) {
      const e = enemies[j];
      if (e.hidden) continue;
      const dx = e.x - x;
      const dy = e.y - y;
      const d = Math.hypot(dx, dy) || 1;
      if (d > r + e.type.r) continue;
      hitEnemy(e, dmg, (dx / d) * kb, (dy / d) * kb);
    }
    for (const b of barrelsNear(x, y, r)) hitBarrel(b, dmg);
    booms.push({ x, y, r, t: 0 });
    burst(x, y, PAL.o, 16, 140);
    burst(x, y, PAL.y, 10, 100);
    burst(x, y, PAL.w, 6, 60);
    puff(x, y, '#4a4652', r > 40 ? 16 : 9, r * 0.3, 40, 0.4);
    throwBits(x, y, [STAGES[stageIdx].theme.speck, STAGES[stageIdx].theme.line], r > 40 ? 18 : 10, 110);
    splat(x, y, PAL.k, r > 40 ? 16 : 8);
    if (r > 40) {
      burst(x, y, PAL.o, 24, 220);
      burst(x, y, PAL.y, 14, 160);
    }
    shake = Math.max(shake, r > 40 ? 10 : 5);
    sfx.boom();
  }

  function killEnemy(e) {
    score += e.type.score;
    chargeUlt(e.type.score);
    burst(e.x, e.y, e.type.color, 8 + e.type.r, 90);
    burst(e.x, e.y, PAL.w, 3, 60);
    pops.push({ img: e.type.spr.flash[0], x: e.x, y: e.y, t: 0 });
    throwBits(e.x, e.y, [e.type.color, mixHex(e.type.color, '#1a1c2c', 0.45)], e.type.boss ? 40 : 4 + Math.round(e.type.r / 2), e.type.boss ? 120 : 60);
    splat(e.x, e.y, e.type.color, e.type.r);
    shake = Math.max(shake, e.type.r > 6 ? 4 : 2);
    sfx.kill();
    if (e.type.burst) {
      // The bloater pops into a small toxic puddle.
      pools.push({ x: e.x, y: e.y + 2, r: BLOAT_POOL_R, t: 0, life: BLOAT_POOL_LIFE });
      burst(e.x, e.y, PAL.g, 14, 100);
      sfx.splash();
    }
    if (e.type.boss) {
      for (let i = 0; i < 3; i++) burst(e.x, e.y, [PAL.p, PAL.r, PAL.y][i], 24, 160);
      // A boss's acid, globs and pools dissolve with it.
      shots.length = 0;
      lobs.length = 0;
      fissures.length = 0;
      player.reel = 0;
      pools.length = 0;
      webs = webs.filter((w) => !w.life);
      shake = 12;
      sfx.bossDie();
    }
    const [chance, min, max] = e.type.gold;
    if (Math.random() < chance) {
      const n = min + Math.floor(Math.random() * (max - min + 1));
      for (let i = 0; i < n; i++) dropCoin(e.x, e.y);
    }
    const [gc, gmin, gmax] = e.type.gem;
    if (Math.random() < gc) {
      const n = gmin + Math.floor(Math.random() * (gmax - gmin + 1));
      for (let i = 0; i < n; i++) dropCoin(e.x, e.y, true);
      burst(e.x, e.y, PAL.v, 12, 70); // a rare drop deserves a flash
      sfx.gemDrop();
    }
  }

  // Coins and gems share one list and the same physics; gem marks a gem.
  function dropCoin(x, y, gem = false) {
    // Pop out in a random direction, then slide to a stop.
    const a = Math.random() * Math.PI * 2;
    const s = 30 + Math.random() * 50;
    coins.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, t: Math.random() * 0.3, pull: 0, gem });
  }

  function updateCoins(dt) {
    const p = player;
    for (let i = coins.length - 1; i >= 0; i--) {
      const c = coins[i];
      c.t += dt;
      const dx = p.x - c.x;
      const dy = p.y - c.y;
      const d = Math.hypot(dx, dy) || 1;
      if (d < PLAYER_RADIUS + 4) {
        coins.splice(i, 1);
        if (c.gem) {
          runGems++;
          gems++;
          saveGems();
          burst(c.x, c.y, PAL.v, 10, 60);
          burst(c.x, c.y, PAL.w, 4, 40);
          sfx.gem();
          continue;
        }
        runGold++;
        wallet++;
        try {
          localStorage.setItem('bugstorm.gold', String(wallet));
        } catch (err) { /* storage unavailable */ }
        burst(c.x, c.y, PAL.y, 4, 40);
        sfx.coin();
        continue;
      }
      if (c.t >= (c.gem ? GEM_LIFE : COIN_LIFE)) {
        coins.splice(i, 1);
        continue;
      }
      if (d < COIN_MAGNET || c.pull > 0) {
        // Once caught, home straight in, ever faster, so coins never orbit the player.
        c.pull = (c.pull || 40) + COIN_PULL * dt;
        c.vx = (dx / d) * c.pull;
        c.vy = (dy / d) * c.pull;
      } else {
        const damp = Math.exp(-5 * dt);
        c.vx *= damp;
        c.vy *= damp;
      }
      c.x = Math.min(WORLD_W - WALL - 4, Math.max(WALL + 4, c.x + c.vx * dt));
      c.y = Math.min(WORLD_H - WALL - 4, Math.max(WALL + 4, c.y + c.vy * dt));
      collide(c, 3);
    }
  }

  function randomBuff() {
    return BUFFS[Math.floor(Math.random() * BUFFS.length)];
  }

  function dropPickup(x, y, kind) {
    pickups.push({
      kind,
      // Keep orbs inside the walls so they can always be reached.
      x: Math.min(WORLD_W - WALL - 8, Math.max(WALL + 8, x)),
      y: Math.min(WORLD_H - WALL - 8, Math.max(WALL + 8, y)),
      t: 0,
    });
  }

  // A barrel at a random free spot: inside the walls, away from the hero and other barrels.
  function spawnBarrel() {
    for (let tries = 0; tries < 20; tries++) {
      const x = WALL + 16 + Math.random() * (WORLD_W - 2 * WALL - 32);
      const y = WALL + 20 + Math.random() * (WORLD_H - 2 * WALL - 36);
      if (Math.hypot(x - player.x, y - player.y) < 50) continue;
      if (barrels.some((b) => Math.hypot(b.x - x, b.y - y) < 24)) continue;
      if (obstacles.some((o) => pushOut(o, x, y, 16))) continue;
      if (sludge.some((s) => Math.hypot(s.x - x, s.y - y) < s.r * 1.2 + 10) || vents.some((v) => Math.hypot(v.x - x, v.y - y) < VENT_R + 8) || eggs.some((e) => Math.hypot(e.x - x, e.y - y) < 20) || webs.some((w) => Math.hypot(w.x - x, w.y - y) < w.r + 8)) continue;
      if (sea && y < shoreAt(x) + 24) continue; // not in the sea or on its edge
      barrels.push({ x, y, hp: BARREL_HP, t: 0, flash: 0, shake: 0 });
      return;
    }
  }

  function updateBarrels(dt) {
    barrelT -= dt;
    if (barrelT <= 0) {
      barrelT = BARREL_GAP[0] + Math.random() * (BARREL_GAP[1] - BARREL_GAP[0]);
      if (barrels.length < BARREL_MAX) spawnBarrel();
    }
    const p = player;
    for (const b of barrels) {
      const landed = b.t >= 0.3;
      b.t += dt;
      if (!landed && b.t >= 0.3) {
        burst(b.x, b.y + 5, PAL.l, 6, 40); // thump of landing
        sfx.barrelLand();
      }
      b.flash -= dt;
      b.shake = Math.max(0, b.shake - dt * 8);
      // The hero can't walk through a barrel.
      const dx = p.x - b.x;
      const dy = p.y + 3 - b.y;
      const d = Math.hypot(dx, dy) || 1;
      const min = BARREL_R + PLAYER_RADIUS;
      if (d < min) {
        p.x += (dx / d) * (min - d);
        p.y += (dy / d) * (min - d);
      }
    }
  }

  // The pet eases toward a spot just behind the hero's shoulder.
  function updatePet(dt) {
    if (!pet) return;
    pet.t += dt;
    const side = Math.cos(player.aim) >= 0 ? -1 : 1; // opposite the aim
    const tx = player.x + side * 12;
    const ty = player.y - 14 + Math.sin(pet.t * 3) * 2;
    const k = 1 - Math.exp(-6 * dt);
    if (Math.abs(tx - pet.x) > 0.5) pet.face = tx > pet.x ? 1 : -1;
    pet.x += (tx - pet.x) * k;
    pet.y += (ty - pet.y) * k;
    if (pet.strike && (pet.strike.t -= dt) <= 0) pet.strike = null;
  }

  // Any weapon damages barrels the same way it damages bugs.
  function hitBarrel(b, dmg) {
    if (b.egg) return hitEgg(b, dmg);
    b.hp -= dmg;
    b.flash = 0.08;
    b.shake = 1;
    if (b.hp > 0) {
      sfx.barrelHit();
      return;
    }
    barrels.splice(barrels.indexOf(b), 1);
    burst(b.x, b.y, PAL.o, 14, 90);
    burst(b.x, b.y, PAL.d, 6, 70);
    throwBits(b.x, b.y, [PAL.n, PAL.N, PAL.d], 12, 80);
    puff(b.x, b.y + 2, dustColor(), 4, 4, 20);
    burst(b.x, b.y, PAL.y, 4, 50);
    splat(b.x, b.y + 3, PAL.o, 4);
    shake = Math.max(shake, 2);
    sfx.barrelBreak();
    const roll = Math.random();
    if (roll < BARREL_LOOT.heal) {
      // A heal only while hurt; at full health it becomes a power-up.
      dropPickup(b.x, b.y, player.hp < player.maxHp ? 'heal' : randomBuff());
    } else if (roll < BARREL_LOOT.heal + BARREL_LOOT.buff) {
      dropPickup(b.x, b.y, randomBuff());
    } else {
      burst(b.x, b.y - 4, PAL.D, 5, 20); // empty: just a puff of dust
    }
  }

  // Barrels touching a circle at (x, y) with radius r, newest first (safe to hit while iterating).
  function barrelsNear(x, y, r) {
    return breakables().filter((b) => Math.hypot(b.x - x, b.y - y) < r + BARREL_R).reverse();
  }

  // Everything weapons can break: barrels, and egg sacs that aren't husks.
  function breakables() {
    return eggs.length ? barrels.concat(eggs.filter((g) => g.mode !== 'husk')) : barrels;
  }

  function hitEgg(g, dmg) {
    g.hp -= dmg;
    g.flash = 0.08;
    g.shake = 1;
    if (g.hp > 0) {
      sfx.barrelHit();
      return;
    }
    g.mode = 'husk';
    g.t = EGG_REGROW;
    score += 5;
    burst(g.x, g.y, PAL.y, 12, 80);
    burst(g.x, g.y, PAL.l, 6, 60);
    splat(g.x, g.y + 3, PAL.y, 4);
    sfx.splash();
  }

  function collectPickup(k) {
    const p = player;
    const def = PICKUPS[k.kind];
    if (k.kind === 'heal') {
      p.hp = Math.min(player.maxHp, p.hp + 1);
      sfx.heal();
    } else {
      p.buffs[k.kind] += BUFF_TIME;
      sfx.power();
    }
    burst(k.x, k.y, def.color, 12, 70);
    burst(k.x, k.y, PAL.w, 4, 40);
  }

  function updatePickups(dt) {
    const p = player;
    const r = PICKUP_RADIUS + PLAYER_RADIUS;
    for (let i = pickups.length - 1; i >= 0; i--) {
      const k = pickups[i];
      k.t += dt;
      const dx = k.x - p.x;
      const dy = k.y - p.y;
      if (dx * dx + dy * dy < r * r) {
        pickups.splice(i, 1);
        collectPickup(k);
      } else if (k.t >= PICKUP_LIFE) {
        pickups.splice(i, 1);
      }
    }
  }

  function hurtPlayer() {
    const p = player;
    p.hp--;
    p.inv = 1.2;
    shake = 6;
    burst(p.x, p.y, PAL.g, 10, 80);
    sfx.hurt();
    // Shove nearby enemies back so the player gets room to escape.
    for (const e of enemies) {
      const dx = e.x - p.x;
      const dy = e.y - p.y;
      const d = Math.hypot(dx, dy) || 1;
      if (d < 40) {
        const kb = e.type.kb ?? 1;
        e.kx += (dx / d) * 160 * kb;
        e.ky += (dy / d) * 160 * kb;
      }
    }
    if (p.hp <= 0) {
      state = 'over';
      overT = 0;
      burst(p.x, p.y, PAL.v, 20, 120);
      sfx.over();
      recordBest();
      bankXp();
    }
  }

  function recordBest() {
    if (score <= best) return;
    best = score;
    newBest = true;
    try {
      localStorage.setItem('bugstorm.best', String(best));
    } catch (err) { /* storage unavailable */ }
  }

  // The hero can be hurt unless just hit (inv) or mid-dash.
  function canHurt() {
    return player.inv <= 0 && player.dash <= 0 && !(player.shadow > 0);
  }

  // Dash: toward the movement keys, or the aim when standing still. Leaves a
  // trail of afterimages and can't be hurt while it lasts.
  function updateDash(p, dx, dy, dt) {
    const was = p.dashCd;
    p.dashCd = Math.max(0, p.dashCd - dt);
    if (was > 0 && p.dashCd === 0) sfx.dashReady();
    p.dash = Math.max(0, p.dash - dt);
    if (dashQueued && p.dashCd === 0 && p.reel > 0) {
      // Any skill snaps the Matriarch's silk.
      p.reel = 0;
      burst(p.x, p.y, PAL.w, 10, 70);
      sfx.webSplat();
    }
    if (dashQueued && p.dashCd === 0 && HEROES[p.hero].minor === 'grenade') {
      throwGrenade(p);
    } else if (dashQueued && p.dashCd === 0 && HEROES[p.hero].minor === 'wave') {
      fireSlashWave(p);
    } else if (dashQueued && p.dashCd === 0) {
      const l = Math.hypot(dx, dy);
      p.dashX = l ? dx / l : Math.cos(p.aim);
      p.dashY = l ? dy / l : Math.sin(p.aim);
      p.dash = HERO_DASH_TIME;
      p.dashCd = p.dashMax;
      p.ghostT = 0;
      burst(p.x, p.y + 5, PAL.l, 6, 40);
      puff(p.x, p.y + 5, dustColor(), 5, 4, 26);
      sfx.heroDash();
    }
    dashQueued = false;
    if (p.dash > 0 && (p.ghostT -= dt) <= 0) {
      p.ghostT = 0.025;
      ghosts.push({ x: p.x, y: p.y, legs: Math.floor(p.t * 10) % 3, flip: p.dashX < 0, t: 0 });
    }
    for (let i = ghosts.length - 1; i >= 0; i--) {
      if ((ghosts[i].t += dt) > 0.25) ghosts.splice(i, 1);
    }
  }

  // Lobs a grenade at the cursor, at most GRENADE_RANGE away, inside the walls.
  function throwGrenade(p) {
    let tx = mouse.x + cam.x;
    let ty = mouse.y + cam.y;
    const d = Math.hypot(tx - p.x, ty - p.y);
    if (d > GRENADE_RANGE) {
      tx = p.x + ((tx - p.x) / d) * GRENADE_RANGE;
      ty = p.y + ((ty - p.y) / d) * GRENADE_RANGE;
    }
    tx = Math.min(WORLD_W - WALL - 4, Math.max(WALL + 4, tx));
    ty = Math.min(WORLD_H - WALL - 4, Math.max(WALL + 4, ty));
    grenades.push({ x0: p.x, y0: p.y - 4, x1: tx, y1: ty, t: 0 });
    p.dashCd = p.dashMax;
    sfx.throwGrenade();
  }

  function updateGrenades(dt) {
    for (let i = grenades.length - 1; i >= 0; i--) {
      const gr = grenades[i];
      if ((gr.t += dt) < GRENADE_TIME) continue;
      grenades.splice(i, 1);
      explode(gr.x1, gr.y1, GRENADE_DMG * player.skillDmg, GRENADE_R, 160);
    }
  }

  // The Grenadier's ultimate: one big rocket along the aim.
  function fireBigRocket(p) {
    const piv = gunPivot();
    const a = p.aim;
    bullets.push({
      x: piv.x + Math.cos(a) * 10, y: piv.y + Math.sin(a) * 10,
      vx: Math.cos(a) * BIG_ROCKET_SPEED, vy: Math.sin(a) * BIG_ROCKET_SPEED, speed: BIG_ROCKET_SPEED,
      dmg: BIG_ROCKET_DMG * p.skillDmg, kb: 420, life: BIG_ROCKET_LIFE,
      rocket: true, blast: BIG_ROCKET_R, big: true,
    });
    p.charge = 0;
    p.recoil = 1;
    shake = Math.max(shake, 6);
    burst(piv.x, piv.y, PAL.o, 14, 100);
    burst(piv.x, piv.y, PAL.w, 6, 70);
    sfx.bigRocket();
  }

  // The Swordsman's skill: a crescent of energy flies along the aim.
  function fireSlashWave(p) {
    const piv = gunPivot();
    const a = p.aim;
    slashWaves.push({
      x: piv.x + Math.cos(a) * 8, y: piv.y + Math.sin(a) * 8,
      vx: Math.cos(a) * SLASH_WAVE_SPEED, vy: Math.sin(a) * SLASH_WAVE_SPEED, a, t: 0, hit: new Set(),
    });
    p.dashCd = p.dashMax;
    p.recoil = 1;
    burst(piv.x + Math.cos(a) * 8, piv.y + Math.sin(a) * 8, PAL.v, 8, 70);
    sfx.slashWave();
  }

  // Sword waves pass through bugs, hitting each once; they cut enemy shots out of
  // the air and break barrels and egg sacs, and stop at blocks and walls.
  function updateSlashWaves(dt) {
    for (let i = slashWaves.length - 1; i >= 0; i--) {
      const sw = slashWaves[i];
      sw.t += dt;
      const steps = Math.max(1, Math.ceil((SLASH_WAVE_SPEED * dt) / 4));
      let dead = sw.t >= SLASH_WAVE_LIFE;
      for (let s = 0; s < steps && !dead; s++) {
        sw.x += (sw.vx * dt) / steps;
        sw.y += (sw.vy * dt) / steps;
        if (sw.x < WALL || sw.x > WORLD_W - WALL || sw.y < WALL || sw.y > WORLD_H - WALL || solidAt(sw.x, sw.y, 4)) {
          burst(sw.x, sw.y, PAL.v, 8, 60);
          dead = true;
          break;
        }
        for (const e of enemies.slice()) {
          if (e.hidden || sw.hit.has(e) || !enemies.includes(e)) continue;
          if (Math.hypot(e.x - sw.x, e.y - sw.y) > SLASH_WAVE_R + e.type.r) continue;
          sw.hit.add(e);
          burst(e.x, e.y, PAL.w, 6, 70);
          hitEnemy(e, SLASH_WAVE_DMG * player.skillDmg, Math.cos(sw.a) * 180, Math.sin(sw.a) * 180);
        }
        for (const b of barrelsNear(sw.x, sw.y, SLASH_WAVE_R)) {
          if (sw.hit.has(b)) continue;
          sw.hit.add(b);
          hitBarrel(b, SLASH_WAVE_DMG * player.skillDmg);
        }
        for (let j = shots.length - 1; j >= 0; j--) {
          if (Math.hypot(shots[j].x - sw.x, shots[j].y - sw.y) < SLASH_WAVE_R + 2) {
            burst(shots[j].x, shots[j].y, PAL.w, 3, 40);
            shots.splice(j, 1);
          }
        }
      }
      if (dead) slashWaves.splice(i, 1);
    }
    ageCuts(dt);
  }

  // Shadow Storm's strokes flash and fade, during the freeze and after it.
  function ageCuts(dt) {
    for (let i = cuts.length - 1; i >= 0; i--) {
      if ((cuts[i].t += dt) > 0.22) cuts.splice(i, 1);
    }
  }

  // Shadow Storm: starts on the ULTIMATE keys when charged.
  function updateShadow(p) {
    if (ultQueued && p.charge >= p.ultNeed && !shadowRun) startShadow(p);
    ultQueued = false;
  }

  // Freezes the world and picks the bugs to cut: every one in range, in order round
  // the circle, so the hero seems to sweep round them.
  function startShadow(p) {
    const ang = (e) => Math.atan2(e.y - p.y, e.x - p.x);
    const targets = enemies
      .filter((e) => !e.hidden && Math.hypot(e.x - p.x, e.y - p.y) < SHADOW_R + e.type.r)
      .sort((a, b) => ang(a) - ang(b));
    const n = targets.length;
    const step = n > 1 ? Math.min(SHADOW_CUT_GAP, SHADOW_CUT_SPAN / (n - 1)) : 0;
    const kill = SHADOW_CUT_START + Math.max(0, n - 1) * step + SHADOW_KILL;
    shadowRun = {
      t: 0, kill, end: kill + SHADOW_END, killed: false, ghost: null,
      targets: targets.map((e, i) => ({ e, at: SHADOW_CUT_START + i * step, cut: false })),
    };
    p.shadow = p.shadowMax = shadowRun.end;
    p.charge = 0;
    p.moving = false;
    shake = Math.max(shake, 4);
    burst(p.x, p.y, SHADOW_COLOR, 30, 130);
    burst(p.x, p.y, PAL.w, 10, 90);
    sfx.shadow();
  }

  // The frozen world: nothing moves but the hero's blades. Each bug is cut in turn
  // (an X of strokes, with the hero's afterimage beside it), then they all fall.
  function updateShadowRun(dt) {
    const p = player;
    const run = shadowRun;
    run.t += dt;
    p.shadow = Math.max(0, run.end - run.t);
    for (const tg of run.targets) {
      const e = tg.e;
      e.flash -= dt; // bugs are frozen, so their flash fades here
      if (tg.cut || run.t < tg.at) continue;
      tg.cut = true;
      const a = Math.random() * Math.PI;
      tg.a = a; // its slash mark stays until it falls (drawCuts)
      const len = 6 + e.type.r;
      cuts.push({ x: e.x, y: e.y, a, t: 0, len }, { x: e.x, y: e.y, a: a + Math.PI / 2, t: -0.04, len });
      e.flash = 0.1;
      burst(e.x, e.y, PAL.w, 5, 60);
      // The afterimage appears on the near side of the bug, facing it.
      const side = e.x < p.x ? 1 : -1;
      run.ghost = { x: e.x + side * (e.type.r + 6), y: e.y, flip: side > 0, t: 0 };
      sfx.shadowTick();
    }
    if (run.ghost) run.ghost.t += dt;
    ageCuts(dt);
    if (!run.killed && run.t >= run.kill) {
      run.killed = true;
      run.ghost = null;
      for (const { e } of run.targets) {
        if (!enemies.includes(e)) continue;
        const d = Math.hypot(e.x - p.x, e.y - p.y) || 1;
        burst(e.x, e.y, SHADOW_COLOR, 6, 80);
        // Everything in range dies; a boss only loses a share of its health.
        hitEnemy(e, e.type.boss ? e.maxHp * SHADOW_BOSS : e.hp + 1, ((e.x - p.x) / d) * 200, ((e.y - p.y) / d) * 200);
      }
      for (const b of barrelsNear(p.x, p.y, SHADOW_R)) hitBarrel(b, 99);
      burst(p.x, p.y, SHADOW_COLOR, 34, 170);
      burst(p.x, p.y, PAL.w, 14, 120);
      shake = Math.max(shake, 10);
      sfx.shadowEnd();
    }
    if (run.t >= run.end) {
      shadowRun = null;
      p.shadow = 0;
      p.inv = Math.max(p.inv, 0.5); // a moment to get clear as the world moves again
    }
  }

  // Kills fill the ultimate's meter, except while it is running.
  function chargeUlt(n) {
    const p = player;
    if (p.ult > 0 || p.shadow > 0 || p.charge >= p.ultNeed) return;
    const boost = (pet && PETS[pet.key].ult) || 1; // the spark wasp
    p.charge = Math.min(p.ultNeed, p.charge + n * boost);
    if (p.charge >= p.ultNeed) sfx.ultReady();
  }

  // The nearest visible bug on screen, or null.
  function nearestTarget() {
    const p = player;
    let best = null;
    let bd = Infinity;
    for (const e of enemies) {
      if (e.hidden || e.x < cam.x || e.x > cam.x + W || e.y < cam.y || e.y > cam.y + H) continue;
      const d = Math.hypot(e.x - p.x, e.y - p.y);
      if (d < bd) {
        bd = d;
        best = e;
      }
    }
    return best;
  }

  // Lock-on: starts on Q/E when charged; while it runs, the hero aims at the
  // nearest bug and fires by itself. Returns true when it is firing for the player.
  function updateUlt(p, dt) {
    if (HEROES[p.hero].ult === 'shadow') {
      updateShadow(p);
      return false;
    }
    if (HEROES[p.hero].ult === 'rocket') {
      if (ultQueued && p.charge >= p.ultNeed) fireBigRocket(p);
      ultQueued = false;
      return false;
    }
    if (ultQueued && p.charge >= p.ultNeed && p.ult <= 0) {
      p.ult = ULT_TIME;
      p.charge = 0;
      shake = Math.max(shake, 4);
      burst(p.x, p.y, PAL.y, 24, 120);
      burst(p.x, p.y, PAL.w, 10, 80);
      sfx.ult();
    }
    ultQueued = false;
    p.lock = null;
    if (p.ult <= 0) return false;
    p.ult = Math.max(0, p.ult - dt);
    const e = nearestTarget();
    if (!e) return false;
    p.lock = e;
    const piv = gunPivot();
    p.aim = Math.atan2(e.y - piv.y, e.x - piv.x);
    // The sword only swings once the target is within reach.
    const w = WEAPONS[p.weapon];
    return w.kind !== 'melee' || Math.hypot(e.x - piv.x, e.y - piv.y) < w.reach + e.type.r + 6;
  }

  function updatePlayer(dt) {
    const p = player;
    // Drunk, the hero goes the opposite way to the keys (dashes too).
    const turn = p.drunk > 0 ? -1 : 1;
    p.drunk = Math.max(0, p.drunk - dt);
    p.reel = Math.max(0, p.reel - dt);
    const dx = turn * ((held('right') ? 1 : 0) - (held('left') ? 1 : 0));
    const dy = turn * ((held('down') ? 1 : 0) - (held('up') ? 1 : 0));
    p.moving = dx !== 0 || dy !== 0;
    // The mouse is in screen pixels; aim at the world point under it. Aim first,
    // so a dash from standing still goes where the mouse is now.
    const piv = gunPivot();
    p.aim = Math.atan2(mouse.y + cam.y - piv.y, mouse.x + cam.x - piv.x);
    updateDash(p, dx, dy, dt);
    const autoFire = updateUlt(p, dt);
    if (p.dash > 0) {
      p.x += p.dashX * HERO_DASH_SPEED * dt;
      p.y += p.dashY * HERO_DASH_SPEED * dt;
    } else if (p.moving) {
      const l = Math.hypot(dx, dy);
      const speed = PLAYER_SPEED * (p.buffs.speed > 0 ? SPEED_FACTOR : 1) * (inSludge(p.x, p.y + 4) ? SLUDGE_SLOW : 1) * (inWeb(p.x, p.y + 4) ? WEB_SLOW : 1) * (inSea(p.x, p.y + 4) ? WATER_SLOW : 1);
      p.x += (dx / l) * speed * dt;
      p.y += (dy / l) * speed * dt;
      if ((p.stepT = (p.stepT || 0) - dt) <= 0) {
        p.stepT = 0.2; // dust at every step
        puff(p.x - dx * 2, p.y + 6, dustColor(), 1, 2, 6, 0.3);
      }
    }
    for (const b of BUFFS) p.buffs[b] = Math.max(0, p.buffs[b] - dt);
    collide(p, PLAYER_RADIUS, 3); // the hero's feet can't enter a block
    p.x = Math.min(WORLD_W - WALL - 6, Math.max(WALL + 6, p.x));
    p.y = Math.min(WORLD_H - WALL - 7, Math.max(WALL + 9, p.y));
    p.t += dt;

    p.cd -= dt;
    p.inv -= dt;
    p.flash -= dt;
    p.swing = Math.max(0, p.swing - dt);
    p.recoil = Math.max(0, p.recoil - dt * 12);
    const sw = WEAPONS[p.weapon];
    if (sw.spin) {
      // Holding fire spins the barrel up; letting go winds it down twice as fast.
      p.spin = mouse.down || autoFire ? Math.min(1, p.spin + dt / sw.spin) : Math.max(0, p.spin - (dt * 2) / sw.spin);
    }
    if ((mouse.down || autoFire) && p.cd <= 0) fire();
  }

  function updateBullets(dt) {
    for (let i = bullets.length - 1; i >= 0; i--) {
      const b = bullets[i];
      b.life -= dt;
      // Sub-step so fast bullets cannot skip over small enemies.
      const steps = Math.max(1, Math.ceil((b.speed * dt) / 4));
      let dead = false;
      for (let s = 0; s < steps && !dead; s++) {
        b.x += (b.vx * dt) / steps;
        b.y += (b.vy * dt) / steps;
        for (let j = enemies.length - 1; j >= 0; j--) {
          const e = enemies[j];
          if (e.hidden) continue; // burrowed: bullets pass over
          if (b.hit && b.hit.has(e)) continue; // a piercing round already went through it
          const r = e.type.r + 1.5;
          const ex = e.x - b.x;
          const ey = e.y - b.y;
          if (ex * ex + ey * ey > r * r) continue;
          if (b.rocket) {
            explode(b.x, b.y, b.dmg, b.blast, b.kb);
          } else {
            burst(b.x, b.y, PAL.y, b.heavy ? 5 : 3, 50);
            hitEnemy(e, b.dmg, b.vx * b.kb, b.vy * b.kb);
            if (b.pierce > 0) {
              // Punch through and fly on to the next bug.
              b.pierce--;
              b.hit.add(e);
              continue;
            }
          }
          dead = true;
          break;
        }
        if (dead) break;
        if (solidAt(b.x, b.y, 4)) {
          if (b.rocket) explode(b.x, b.y, b.dmg, b.blast, b.kb);
          else burst(b.x, b.y, PAL.l, 3, 40);
          dead = true;
          break;
        }
        const bar = barrelsNear(b.x, b.y, 1.5)[0];
        if (bar) {
          if (b.rocket) explode(b.x, b.y, b.dmg, b.blast, b.kb);
          else {
            burst(b.x, b.y, PAL.o, 3, 50);
            hitBarrel(bar, b.dmg);
          }
          dead = true;
        }
      }
      if (!dead && b.rocket) {
        // Rockets leave a smoke trail and burst on the wall or at the end of their flight.
        if (Math.random() < 0.6) {
          particles.push({ x: b.x, y: b.y, vx: (Math.random() - 0.5) * 20, vy: (Math.random() - 0.5) * 20, life: 0.3, max: 0.3, color: PAL.d, size: 1 });
        }
        const inWall = b.x < WALL || b.x > WORLD_W - WALL || b.y < WALL || b.y > WORLD_H - WALL;
        if (inWall || b.life <= 0) {
          explode(b.x, b.y, b.dmg, b.blast, b.kb);
          dead = true;
        }
      }
      if (b.life <= 0) dead = true;
      // Cull once well off screen; the margin still lets bullets hit bugs just outside the view.
      const m = 40;
      if (dead || b.x < cam.x - m || b.x > cam.x + W + m || b.y < cam.y - m || b.y > cam.y + H + m) bullets.splice(i, 1);
    }
    for (let i = beams.length - 1; i >= 0; i--) {
      beams[i].t += dt;
      if (beams[i].t > BEAM_TIME) beams.splice(i, 1);
    }
    for (let i = booms.length - 1; i >= 0; i--) {
      booms[i].t += dt;
      if (booms[i].t > BOOM_TIME) booms.splice(i, 1);
    }
  }

  function updateEnemies(dt) {
    const p = player;
    for (const e of enemies) {
      e.t += dt;
      e.flash -= dt;
      if (e.type.boss) {
        updateBoss(e, dt);
        continue;
      }
      if (e.type.ranged) {
        updateSpitter(e, dt);
        continue;
      }
      if (e.type.hopper) {
        updateHopper(e, dt);
        continue;
      }
      if (e.type.ai) {
        FOREST_AI[e.type.ai](e, dt);
        continue;
      }
      // Head for the player with a slight weave so they feel alive.
      // While detouring round a block, they veer off to one side for a moment.
      let a = Math.atan2(p.y - e.y, p.x - e.x) + Math.sin(e.t * 3) * 0.35;
      if (e.detour > 0) {
        e.detour -= dt;
        a += e.dside * 1.3;
      }
      e.x += (Math.cos(a) * e.speed + e.kx) * dt;
      e.y += (Math.sin(a) * e.speed + e.ky) * dt;
      const damp = Math.exp(-10 * dt);
      e.kx *= damp;
      e.ky *= damp;
    }

    // Keep enemies from stacking on top of each other.
    for (let i = 0; i < enemies.length; i++) {
      for (let j = i + 1; j < enemies.length; j++) {
        const a = enemies[i];
        const b = enemies[j];
        if (a.hidden || b.hidden) continue;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const min = a.type.r + b.type.r;
        const d2 = dx * dx + dy * dy;
        if (d2 >= min * min || d2 === 0) continue;
        // Split the overlap by mass, so the heavy queen shoulders small bugs aside.
        const d = Math.sqrt(d2);
        const ma = a.type.mass ?? 1;
        const mb = b.type.mass ?? 1;
        const pa = ((min - d) * mb) / (ma + mb);
        const pb = ((min - d) * ma) / (ma + mb);
        a.x -= (dx / d) * pa;
        a.y -= (dy / d) * pa;
        b.x += (dx / d) * pb;
        b.y += (dy / d) * pb;
      }
    }

    // Blocks are solid for every bug on the ground.
    for (const e of enemies) {
      if (e.hidden || e.type.flying) continue; // moths flutter over the logs
      const o = collide(e, e.type.r * 0.8);
      if (!o) continue;
      if (e.mode === 'charge') {
        beetleStun(e); // a beetle rams the block and is dazed
      } else if (e.type.boss) {
        if (e.ai.mode === 'spin') {
          // Beside the block it hit it side-on (its right side if it is left of the block).
          const side = e.x <= o.x || e.x >= o.x + o.w;
          crabBounce(e, side ? (e.x <= o.x ? 1 : -1) : 0, side ? 0 : (e.y <= o.y ? 1 : -1));
        } else if (e.ai.mode === 'dash') {
          // The queen slams into a block like into a wall.
          e.ai.mode = 'recover';
          e.ai.t = 0.8;
          shake = Math.max(shake, 6);
          burst(e.x, e.y, PAL.l, 12, 90);
        }
      } else if (!(e.detour > 0)) {
        // Steer round the side of the block that is nearer the hero's direction.
        const hx = p.x - e.x;
        const hy = p.y - e.y;
        const ox = o.x + o.w / 2 - e.x;
        const oy = o.y + o.h / 2 - e.y;
        e.dside = hx * oy - hy * ox > 0 ? -1 : 1;
        e.detour = 0.45;
      }
    }

    if (canHurt()) {
      for (const e of enemies) {
        if (e.hidden) continue;
        const r = e.type.r + PLAYER_RADIUS - 1;
        const dx = e.x - p.x;
        const dy = e.y - p.y;
        if (dx * dx + dy * dy < r * r) {
          hurtPlayer();
          break;
        }
      }
    }
  }

  // ------------------------------------------------------------ bosses
  // updateBoss does what every boss shares: enraging below half health, the
  // health-bar trail, movement, knockback and staying inside the walls. The
  // boss type's `ai` picks its step function, which runs its ability state
  // machine in e.ai and returns the velocity it wants this frame.
  // Abilities never repeat twice in a row and only start when the boss is
  // clearly on screen (below the HUD), so they can be seen and dodged.
  function updateBoss(e, dt) {
    const ai = e.ai;
    if (!e.enraged && e.hp <= e.maxHp / 2) {
      e.enraged = true;
      burst(e.x, e.y, PAL.r, 30, 140);
      shake = 8;
      sfx.roar();
    }
    e.shownHp = Math.max(e.hp, e.shownHp - e.maxHp * 0.4 * dt);
    ai.t -= dt;

    const v = BOSS_AI[e.type.ai](e, dt);

    e.x += (v.x + e.kx) * dt;
    e.y += (v.y + e.ky) * dt;
    const damp = Math.exp(-10 * dt);
    e.kx *= damp;
    e.ky *= damp;

    const r = e.type.r;
    const lo = { x: WALL + r, y: WALL + r };
    const hi = { x: WORLD_W - WALL - r, y: WORLD_H - WALL - r };
    if (!e.inside) {
      e.inside = e.x >= lo.x && e.x <= hi.x && e.y >= lo.y && e.y <= hi.y;
    } else {
      const cx = Math.min(hi.x, Math.max(lo.x, e.x));
      const cy = Math.min(hi.y, Math.max(lo.y, e.y));
      if (ai.mode === 'dash' && (cx !== e.x || cy !== e.y)) {
        // Slammed into a wall: stop the charge with a thud.
        ai.mode = 'recover';
        ai.t = 0.8;
        shake = Math.max(shake, 6);
        burst(cx, cy, PAL.l, 12, 90);
      }
      e.x = cx;
      e.y = cy;
    }
  }

  function bossOnScreen(e) {
    return e.x > cam.x + 20 && e.x < cam.x + W - 20 && e.y > cam.y + 36 && e.y < cam.y + H - 16;
  }

  // Shared walk phase: head for the player, then wind up a random new ability.
  function bossWalk(e, abilities, windups, rage) {
    const ai = e.ai;
    const dx = player.x - e.x;
    const dy = player.y - e.y;
    const d = Math.hypot(dx, dy) || 1;
    if (ai.t <= 0 && e.inside && bossOnScreen(e)) {
      const options = abilities.filter((a) => a !== ai.last);
      ai.act = ai.last = options[Math.floor(Math.random() * options.length)];
      ai.mode = 'windup';
      ai.t = windups[ai.act] / rage;
    }
    return { x: (dx / d) * e.speed * rage, y: (dy / d) * e.speed * rage };
  }

  function bossRecover(e, rage) {
    if (e.ai.t > 0) return;
    e.ai.mode = 'walk';
    e.ai.t = (1.8 + Math.random() * 1.2) / rage;
  }

  // The Hive Queen: an acid ring, a charge along a red warning line, a brood call,
  // or her own stinger halo: HALO_N stingers (shots with `orbit`) circle her at
  // HALO_R for HALO_HOLD, hurting on contact, then fly off one by one every
  // HALO_GAP, each aimed at the hero where he is at that moment.
  // Enraged: faster, double rings, bigger broods, more and quicker stingers.
  const QUEEN_WINDUP = { volley: 0.6, charge: 0.8, summon: 0.7, halo: 0.7 };
  const HALO_N = 8;
  const HALO_R = 24;
  const HALO_SPIN = 3.2; // radians a second
  const HALO_HOLD = 1.3;
  const HALO_GAP = 0.16;
  const HALO_SPEED = SHOT_SPEED * 2.3;

  function stepQueen(e) {
    const ai = e.ai;
    const rage = e.enraged ? 1.4 : 1;
    const dx = player.x - e.x;
    const dy = player.y - e.y;
    const d = Math.hypot(dx, dy) || 1;
    const still = { x: 0, y: 0 };

    if (ai.mode === 'walk') return bossWalk(e, ['volley', 'charge', 'summon', 'halo'], QUEEN_WINDUP, rage);
    if (ai.mode === 'windup') {
      e.flash = Math.floor(ai.t * 12) % 2 ? 0.05 : 0; // blink as a warning
      if (ai.t <= 0) {
        if (ai.act === 'volley') {
          fireRing(e, e.enraged ? 16 : 12, Math.random());
          ai.mode = e.enraged ? 'volley2' : 'recover';
          ai.t = e.enraged ? 0.35 : 0.6;
        } else if (ai.act === 'charge') {
          // Lock on to where the player is now; the telegraph line showed it.
          ai.vx = (dx / d) * DASH_SPEED * (e.enraged ? 1.15 : 1);
          ai.vy = (dy / d) * DASH_SPEED * (e.enraged ? 1.15 : 1);
          ai.mode = 'dash';
          ai.t = 0.9;
          sfx.dash();
        } else if (ai.act === 'halo') {
          const n = HALO_N + (e.enraged ? 4 : 0);
          for (let i = 0; i < n; i++) {
            const a = (i / n) * Math.PI * 2;
            shots.push({ x: e.x + Math.cos(a) * HALO_R, y: e.y + Math.sin(a) * HALO_R, vx: 0, vy: 0, t: 0, sting: true, orbit: e, oa: a });
          }
          burst(e.x, e.y, PAL.y, 14, 70);
          sfx.summon();
          ai.mode = 'halo';
          ai.t = HALO_HOLD / rage;
        } else {
          summonBrood(e, e.enraged ? 6 : 4);
          ai.mode = 'recover';
          ai.t = 0.6;
        }
      }
      return still;
    }
    if (ai.mode === 'halo') {
      if (ai.t <= 0) {
        // Fling the stinger nearest the hero's side, aimed at him now.
        let best = null;
        let bd = Infinity;
        for (const s of shots) {
          if (s.orbit !== e) continue;
          const d = Math.hypot(player.x - s.x, player.y - s.y);
          if (d < bd) {
            bd = d;
            best = s;
          }
        }
        if (!best) {
          ai.mode = 'recover';
          ai.t = 0.7;
          return still;
        }
        const a = Math.atan2(player.y - best.y, player.x - best.x);
        best.orbit = null;
        best.vx = Math.cos(a) * HALO_SPEED;
        best.vy = Math.sin(a) * HALO_SPEED;
        sfx.spitSmall();
        ai.t = HALO_GAP / rage;
      }
      return still;
    }
    if (ai.mode === 'volley2') {
      if (ai.t <= 0) {
        fireRing(e, 16, Math.random());
        ai.mode = 'recover';
        ai.t = 0.6;
      }
      return still;
    }
    if (ai.mode === 'dash') {
      if (Math.random() < 0.5) burst(e.x, e.y + 8, PAL.d, 1, 30);
      if (ai.t <= 0) {
        ai.mode = 'recover';
        ai.t = 0.6;
      }
      return { x: ai.vx, y: ai.vy };
    }
    bossRecover(e, rage);
    return still;
  }

  // The Spore King: a spinning spore spiral, toxic globs lobbed at the player
  // (each leaves a pool), or a burrow that erupts under the player with a shockwave.
  // Its own attack is the fissure: FISSURE_LINES lines fanned at the player over
  // FISSURE_CONE, along which mushrooms burst from the ground one after another,
  // FISSURE_STEP apart and FISSURE_DELAY later each. Each spot cracks for
  // FISSURE_WARN, then erupts for FISSURE_UP, hurting the hero within FISSURE_HIT.
  // A line stops at a wall or a block.
  // Enraged: faster, a two-armed spiral, more globs, more fissure lines.
  const SPORE_WINDUP = { spiral: 0.6, lob: 0.6, burrow: 0.5, fissure: 0.7 };
  const FISSURE_LINES = 3;
  const FISSURE_CONE = 0.8;
  const FISSURE_STEP = 14;
  const FISSURE_LEN = 16; // spots per line
  const FISSURE_DELAY = 0.075;
  const FISSURE_WARN = 0.45;
  const FISSURE_UP = 0.4;
  const FISSURE_HIT = 9;
  const POOL_R = 14; // toxic pool radius
  const POOL_LIFE = 6;
  const BLOAT_POOL_R = 11; // a bloater's death puddle: smaller and shorter-lived than the boss's
  const BLOAT_POOL_LIFE = 3.5;
  const LOB_TIME = 0.9; // seconds a glob is in the air
  const SPIRAL_GAP = 0.1; // seconds between spiral spores
  const SPIRAL_TURN = 0.45; // radians the spiral turns per spore
  const BURROW_CHASE = 60; // marker speed while underground (player runs at 75)
  const BURROW_LOCK = 0.55; // marker stops this long before the eruption

  function stepSporeKing(e, dt) {
    const ai = e.ai;
    const p = player;
    const rage = e.enraged ? 1.3 : 1;
    const still = { x: 0, y: 0 };

    if (ai.mode === 'walk') return bossWalk(e, ['spiral', 'lob', 'burrow', 'fissure'], SPORE_WINDUP, rage);
    if (ai.mode === 'windup') {
      e.flash = Math.floor(ai.t * 12) % 2 ? 0.05 : 0;
      if (ai.t <= 0) {
        if (ai.act === 'spiral') {
          ai.mode = 'spiral';
          ai.t = 1.8;
          ai.ang = Math.random() * Math.PI * 2;
          ai.fireT = 0;
        } else if (ai.act === 'lob') {
          const n = e.enraged ? 5 : 3;
          for (let i = 0; i < n; i++) {
            // The first glob goes straight at the player; the rest scatter around them.
            const a = Math.random() * Math.PI * 2;
            const off = i === 0 ? 0 : 14 + Math.random() * 22;
            lobs.push({
              sx: e.x, sy: e.y - 8,
              tx: Math.min(WORLD_W - WALL - 4, Math.max(WALL + 4, p.x + Math.cos(a) * off)),
              ty: Math.min(WORLD_H - WALL - 4, Math.max(WALL + 4, p.y + Math.sin(a) * off)),
              t: -i * 0.12, dur: LOB_TIME,
            });
          }
          sfx.lob();
          ai.mode = 'recover';
          ai.t = 0.9;
        } else if (ai.act === 'fissure') {
          sporeFissure(e);
          ai.mode = 'recover';
          ai.t = 1.2;
        } else {
          // Burrow: sink out of reach, then hunt the player from underground.
          ai.mode = 'sink';
          ai.t = 0.5;
          e.hidden = true;
          sfx.burrow();
        }
      }
      return still;
    }
    if (ai.mode === 'spiral') {
      ai.fireT -= dt;
      while (ai.fireT <= 0) {
        ai.fireT += SPIRAL_GAP;
        ai.ang += SPIRAL_TURN;
        const arms = e.enraged ? 2 : 1;
        for (let k = 0; k < arms; k++) {
          const a = ai.ang + k * Math.PI;
          shots.push({
            x: e.x + Math.cos(a) * 10, y: e.y + Math.sin(a) * 10,
            vx: Math.cos(a) * SHOT_SPEED, vy: Math.sin(a) * SHOT_SPEED, t: 0,
          });
        }
        if (Math.floor(ai.ang / SPIRAL_TURN) % 3 === 0) sfx.spitSmall();
      }
      if (ai.t <= 0) {
        ai.mode = 'recover';
        ai.t = 0.6;
      }
      return still;
    }
    if (ai.mode === 'sink') {
      if (Math.random() < 0.6) burst(e.x, e.y + 8, PAL.d, 1, 40);
      if (ai.t <= 0) {
        ai.mode = 'under';
        ai.t = 1.4 / rage;
        ai.mx = p.x;
        ai.my = p.y;
      }
      return still;
    }
    if (ai.mode === 'under') {
      // The marker chases the player (a bit slower than they run), then locks
      // in place for the last BURROW_LOCK seconds so it can be escaped.
      if (ai.t > BURROW_LOCK) {
        const dx = p.x - ai.mx;
        const dy = p.y - ai.my;
        const d = Math.hypot(dx, dy);
        const step = Math.min(d, BURROW_CHASE * rage * dt);
        if (d > 0) {
          ai.mx += (dx / d) * step;
          ai.my += (dy / d) * step;
        }
      }
      if (Math.random() < 0.5) burst(ai.mx, ai.my + 4, PAL.d, 1, 30);
      if (ai.t <= 0) {
        const r = e.type.r;
        e.x = Math.min(WORLD_W - WALL - r, Math.max(WALL + r, ai.mx));
        e.y = Math.min(WORLD_H - WALL - r, Math.max(WALL + r, ai.my));
        e.hidden = false;
        fireRing(e, e.enraged ? 12 : 8, Math.random());
        burst(e.x, e.y, PAL.d, 20, 120);
        shake = Math.max(shake, 8);
        sfx.roar();
        const dx = p.x - e.x;
        const dy = p.y - e.y;
        const hit = r + PLAYER_RADIUS + 2;
        if (canHurt() && dx * dx + dy * dy < hit * hit) hurtPlayer();
        ai.mode = 'recover';
        ai.t = 0.9;
      }
      return still;
    }
    bossRecover(e, rage);
    return still;
  }

  // Lines of mushrooms race out from the King toward the player.
  function sporeFissure(e) {
    const n = FISSURE_LINES + (e.enraged ? 2 : 0);
    const aim = Math.atan2(player.y + 4 - e.y, player.x - e.x);
    for (let i = 0; i < n; i++) {
      const a = aim - FISSURE_CONE / 2 + (FISSURE_CONE * i) / (n - 1);
      for (let k = 0; k < FISSURE_LEN; k++) {
        const d = 16 + k * FISSURE_STEP;
        const x = e.x + Math.cos(a) * d;
        const y = e.y + 6 + Math.sin(a) * d;
        if (x < WALL + 4 || x > WORLD_W - WALL - 4 || y < WALL + 4 || y > WORLD_H - WALL - 4 || solidAt(x, y, 0)) break;
        fissures.push({ x, y, t: -k * FISSURE_DELAY / (e.enraged ? 1.2 : 1), hit: false });
      }
    }
    burst(e.x, e.y + 8, PAL.d, 18, 90);
    shake = Math.max(shake, 5);
    sfx.burrow();
  }

  // The Spider Matriarch: web balls lobbed round the player that spread into
  // slowing webs, volleys of venom fanned at the player, a brood of spiderlings,
  // or a leap that lands on where the player stood with a ring of venom.
  // Her own attack is the reel: a strand of silk (a shot with `silk`) spat at the
  // player at SILK_SPEED; if it catches him, she reels him in at SILK_PULL for
  // SILK_TIME and bites (a heart) once he is within SILK_BITE. Any skill snaps it.
  // Enraged: faster, more web balls, wider volleys, bigger broods and rings, and a
  // fan of venom after a bite.
  const MATRIARCH_WINDUP = { web: 0.6, fangs: 0.55, brood: 0.7, leap: 0.6, reel: 0.65 };
  const SILK_SPEED = 210;
  const SILK_LIFE = 1.0; // seconds the strand flies before it falls slack
  const SILK_PULL = 150; // the hero walks at 75, so he is dragged in at about half that
  const SILK_TIME = 1.6;
  const SILK_BITE = 22;
  const WEB_BALL_R = 18; // web ball's web radius
  const WEB_BALL_LIFE = 7; // seconds it lasts
  const FANG_VOLLEYS = 3;
  const FANG_GAP = 0.3; // seconds between volleys
  const FANG_CONE = 0.8; // radians the volley fans over
  const LEAP_TIME = 0.85; // seconds in the air
  const LEAP_HEIGHT = 60;

  function stepMatriarch(e, dt) {
    const ai = e.ai;
    const p = player;
    const rage = e.enraged ? 1.3 : 1;
    const still = { x: 0, y: 0 };

    if (ai.mode === 'walk') return bossWalk(e, ['web', 'fangs', 'brood', 'leap', 'reel'], MATRIARCH_WINDUP, rage);
    if (ai.mode === 'windup') {
      e.flash = Math.floor(ai.t * 12) % 2 ? 0.05 : 0;
      if (ai.t > 0) return still;
      if (ai.act === 'web') {
        // The first ball lands on the player; the rest ring round them to cut off escape.
        const n = e.enraged ? 5 : 3;
        const a0 = Math.random() * Math.PI * 2;
        for (let i = 0; i < n; i++) {
          const a = a0 + (i / (n - 1 || 1)) * Math.PI * 2;
          const off = i === 0 ? 0 : 30 + Math.random() * 12;
          lobs.push({
            sx: e.x, sy: e.y - 6, web: true,
            tx: Math.min(WORLD_W - WALL - 4, Math.max(WALL + 4, p.x + Math.cos(a) * off)),
            ty: Math.min(WORLD_H - WALL - 4, Math.max(WALL + 4, p.y + 4 + Math.sin(a) * off)),
            t: -i * 0.1, dur: LOB_TIME,
          });
        }
        sfx.lob();
        ai.mode = 'recover';
        ai.t = 0.8;
      } else if (ai.act === 'fangs') {
        ai.mode = 'fangs';
        ai.n = FANG_VOLLEYS;
        ai.t = 0;
      } else if (ai.act === 'reel') {
        const a = Math.atan2(p.y - e.y, p.x - e.x);
        shots.push({ x: e.x + Math.cos(a) * 10, y: e.y + 2 + Math.sin(a) * 10, vx: Math.cos(a) * SILK_SPEED, vy: Math.sin(a) * SILK_SPEED, t: 0, silk: e });
        sfx.spit();
        ai.mode = 'reel';
        ai.t = 0;
      } else if (ai.act === 'brood') {
        summonBrood(e, e.enraged ? 6 : 4, ['spiderling']);
        ai.mode = 'recover';
        ai.t = 0.7;
      } else {
        // Leap: up into the canopy and down on where the player stands now.
        const r = e.type.r;
        ai.mode = 'air';
        ai.t = LEAP_TIME;
        ai.sx = e.x;
        ai.sy = e.y;
        ai.tx = Math.min(WORLD_W - WALL - r, Math.max(WALL + r, p.x));
        ai.ty = Math.min(WORLD_H - WALL - r, Math.max(WALL + r, p.y));
        e.hidden = true; // out of reach while airborne
        burst(e.x, e.y + 8, PAL.d, 10, 60);
        sfx.dash();
      }
      return still;
    }
    if (ai.mode === 'reel') {
      if (p.reel > 0 && p.reelBy === e) {
        // Caught: drag the hero in, round the blocks, and bite once he is close.
        const dx = e.x - p.x;
        const dy = e.y - p.y;
        const d = Math.hypot(dx, dy) || 1;
        if (d < SILK_BITE + e.type.r) {
          p.reel = 0;
          if (canHurt()) hurtPlayer();
          if (state !== 'play') return still;
          burst(p.x, p.y, PAL.r, 10, 80);
          sfx.thud();
          if (e.enraged) {
            ai.mode = 'fangs';
            ai.n = 1;
            ai.t = 0.25;
          } else {
            ai.mode = 'recover';
            ai.t = 0.8;
          }
          return still;
        }
        const step = Math.min(d, SILK_PULL * dt);
        p.x += (dx / d) * step;
        p.y += (dy / d) * step;
        collide(p, PLAYER_RADIUS, 3);
        return still;
      }
      // Still flying: wait. Missed, cut or snapped: done.
      if (!shots.some((s) => s.silk === e)) {
        p.reelBy = p.reel > 0 ? p.reelBy : null;
        ai.mode = 'recover';
        ai.t = 0.6;
      }
      return still;
    }
    if (ai.mode === 'fangs') {
      if (ai.t <= 0) {
        const n = e.enraged ? 7 : 5;
        const aim = Math.atan2(p.y - e.y, p.x - e.x);
        const speed = SHOT_SPEED * 1.3;
        for (let i = 0; i < n; i++) {
          const a = aim - FANG_CONE / 2 + (FANG_CONE * i) / (n - 1);
          shots.push({ x: e.x + Math.cos(a) * 10, y: e.y + 4 + Math.sin(a) * 10, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed, t: 0 });
        }
        burst(e.x, e.y + 6, PAL.g, 6, 50);
        sfx.spit();
        ai.t = FANG_GAP / rage;
        if (--ai.n <= 0) {
          ai.mode = 'recover';
          ai.t = 0.7;
        }
      }
      return still;
    }
    if (ai.mode === 'air') {
      // Glide along the arc's ground line; drawEnemy lifts her by the arc.
      const k = 1 - Math.max(0, ai.t) / LEAP_TIME;
      e.x = ai.sx + (ai.tx - ai.sx) * k;
      e.y = ai.sy + (ai.ty - ai.sy) * k;
      if (ai.t <= 0) {
        e.hidden = false;
        fireRing(e, e.enraged ? 14 : 10, Math.random());
        burst(e.x, e.y + 6, PAL.d, 20, 120);
        shake = Math.max(shake, 9);
        sfx.thud();
        sfx.roar();
        const hit = e.type.r + PLAYER_RADIUS + 4;
        if (canHurt() && Math.hypot(p.x - e.x, p.y - e.y) < hit) hurtPlayer();
        ai.mode = 'recover';
        ai.t = 0.9;
      }
      return still;
    }
    bossRecover(e, rage);
    return still;
  }

  // The King Crab: volleys of bubbles fanned at the player, a sideways scuttle
  // along a red warning line, a claw slam that sends out a shockwave, or a call to
  // the sea that brings a huge rogue wave up the beach. Its own attack is the
  // shell spin: it tucks into its shell and ricochets round the arena at
  // SPIN_SPEED for SPIN_TIME, bouncing off walls and blocks (crabBounce) and
  // turning up to SPIN_HOME toward the player at each bounce, taking only
  // SPIN_ARMOR of the damage. Enraged: faster, wider volleys, a double slam, bubbles
  // at every bounce, and it also calls crabs to its side.
  const KING_WINDUP = { bubbles: 0.6, scuttle: 0.8, slam: 0.75, tide: 0.7, brood: 0.7, spin: 0.75 };
  const SPIN_SPEED = 165;
  const SPIN_TIME = 3;
  const SPIN_HOME = 0.6; // radians
  const SPIN_ARMOR = 0.35;
  const BUBBLE_VOLLEYS = 3;
  const BUBBLE_GAP = 0.35; // seconds between volleys
  const BUBBLE_CONE = 1.1; // radians a volley fans over
  const SCUTTLE_SPEED = 210;
  const SCUTTLE_TIME = 1.3;
  const SCUTTLE_TILT = 0.4; // the scuttle aims at the player, but at most this far off sideways
  const SLAM_R = 38; // the slam hurts the hero inside this
  const TIDE_REACH = 245; // world y its rogue wave reaches

  // The way a scuttle goes: toward the player, but always mostly sideways.
  function scuttleAngle(e) {
    const dx = player.x - e.x;
    const dy = player.y - e.y;
    const side = dx < 0 ? Math.PI : 0;
    const off = Math.atan2(dy, Math.abs(dx) || 1);
    const tilt = Math.max(-SCUTTLE_TILT, Math.min(SCUTTLE_TILT, off));
    return side ? Math.PI - tilt : tilt;
  }

  function stepKingCrab(e, dt) {
    const ai = e.ai;
    const p = player;
    const rage = e.enraged ? 1.3 : 1;
    const still = { x: 0, y: 0 };

    if (ai.mode === 'walk') {
      const acts = ['bubbles', 'scuttle', 'slam', 'spin'];
      if (sea && !surge) acts.push('tide'); // only one wave at a time
      if (e.enraged) acts.push('brood');
      return bossWalk(e, acts, KING_WINDUP, rage);
    }
    if (ai.mode === 'windup') {
      e.flash = Math.floor(ai.t * 12) % 2 ? 0.05 : 0;
      if (ai.t > 0) return still;
      if (ai.act === 'bubbles') {
        ai.mode = 'bubbles';
        ai.n = BUBBLE_VOLLEYS;
        ai.t = 0;
      } else if (ai.act === 'scuttle') {
        const a = scuttleAngle(e);
        ai.vx = Math.cos(a) * SCUTTLE_SPEED * (e.enraged ? 1.15 : 1);
        ai.vy = Math.sin(a) * SCUTTLE_SPEED * (e.enraged ? 1.15 : 1);
        ai.mode = 'dash'; // updateBoss and the block check stop a 'dash' at a wall or block
        ai.t = SCUTTLE_TIME;
        sfx.dash();
      } else if (ai.act === 'spin') {
        const a = Math.atan2(p.y - e.y, p.x - e.x);
        const sp = SPIN_SPEED * (e.enraged ? 1.15 : 1);
        ai.vx = Math.cos(a) * sp;
        ai.vy = Math.sin(a) * sp;
        ai.mode = 'spin';
        ai.t = SPIN_TIME;
        burst(e.x, e.y + 8, '#c9a468', 14, 90);
        sfx.dash();
      } else if (ai.act === 'slam') {
        kingSlam(e);
        ai.mode = e.enraged ? 'slam2' : 'recover';
        ai.t = e.enraged ? 0.5 : 0.8;
      } else if (ai.act === 'tide') {
        if (sea && !surge) startSurge(TIDE_REACH);
        burst(e.x, e.y, PAL.v, 16, 80);
        sfx.roar();
        ai.mode = 'recover';
        ai.t = 0.6;
      } else {
        summonBrood(e, 3, ['crab']);
        ai.mode = 'recover';
        ai.t = 0.7;
      }
      return still;
    }
    if (ai.mode === 'bubbles') {
      if (ai.t <= 0) {
        const n = e.enraged ? 9 : 7;
        const aim = Math.atan2(p.y - e.y, p.x - e.x);
        const speed = SHOT_SPEED * 0.8;
        for (let i = 0; i < n; i++) {
          // Every other volley is offset half a gap, so the fans don't line up.
          const a = aim - BUBBLE_CONE / 2 + (BUBBLE_CONE * (i + (ai.n % 2) * 0.5)) / (n - 1);
          shots.push({ x: e.x + Math.cos(a) * 12, y: e.y + 2 + Math.sin(a) * 12, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed, t: 0, bubble: true });
        }
        burst(e.x, e.y + 6, PAL.w, 6, 50);
        sfx.spitSmall();
        ai.t = BUBBLE_GAP / rage;
        if (--ai.n <= 0) {
          ai.mode = 'recover';
          ai.t = 0.7;
        }
      }
      return still;
    }
    if (ai.mode === 'spin') {
      // Bounce off the walls before updateBoss clamps it to them.
      const r = e.type.r;
      const nx = e.x + ai.vx * dt;
      const ny = e.y + ai.vy * dt;
      if (e.inside) {
        if (nx < WALL + r) crabBounce(e, -1, 0);
        else if (nx > WORLD_W - WALL - r) crabBounce(e, 1, 0);
        if (ny < WALL + r) crabBounce(e, 0, -1);
        else if (ny > WORLD_H - WALL - r) crabBounce(e, 0, 1);
      }
      if (Math.random() < 0.8) burst(e.x, e.y + 10, '#c9a468', 1, 40);
      if (ai.t <= 0) {
        // Dizzy for a moment after it unrolls: the time to hit it hard.
        burst(e.x, e.y, PAL.y, 10, 60);
        ai.mode = 'recover';
        ai.t = 1.1;
      }
      return { x: ai.vx, y: ai.vy };
    }
    if (ai.mode === 'slam2') {
      if (ai.t <= 0) {
        kingSlam(e);
        ai.mode = 'recover';
        ai.t = 0.8;
      }
      return still;
    }
    if (ai.mode === 'dash') {
      if (Math.random() < 0.7) burst(e.x, e.y + 10, '#c9a468', 1, 40); // sand kicked up
      if (ai.t <= 0) {
        ai.mode = 'recover';
        ai.t = 0.6;
      }
      return { x: ai.vx, y: ai.vy };
    }
    bossRecover(e, rage);
    return still;
  }

  // A spinning King Crab hits a wall or block on side (sx, sy): -1 is its left or
  // top, 1 its right or bottom. It bounces back, swerving toward the player.
  function crabBounce(e, sx, sy) {
    const ai = e.ai;
    if (sx) ai.vx = -sx * Math.abs(ai.vx);
    if (sy) ai.vy = -sy * Math.abs(ai.vy);
    const sp = Math.hypot(ai.vx, ai.vy);
    const a = Math.atan2(ai.vy, ai.vx);
    const want = Math.atan2(player.y - e.y, player.x - e.x);
    let turn = want - a;
    while (turn > Math.PI) turn -= Math.PI * 2;
    while (turn < -Math.PI) turn += Math.PI * 2;
    // Never turn back into the surface it just hit.
    const b = a + Math.max(-SPIN_HOME, Math.min(SPIN_HOME, turn));
    if ((sx && Math.sign(Math.cos(b)) === sx) || (sy && Math.sign(Math.sin(b)) === sy)) {
      ai.vx = Math.cos(a) * sp;
      ai.vy = Math.sin(a) * sp;
    } else {
      ai.vx = Math.cos(b) * sp;
      ai.vy = Math.sin(b) * sp;
    }
    burst(e.x - sx * e.type.r, e.y - sy * e.type.r, '#c9a468', 8, 80);
    shake = Math.max(shake, 4);
    sfx.thud();
    if (e.enraged) {
      const away = Math.atan2(ai.vy, ai.vx);
      for (let i = -1; i <= 1; i++) {
        const q = away + i * 0.5;
        shots.push({ x: e.x, y: e.y, vx: Math.cos(q) * SHOT_SPEED * 0.8, vy: Math.sin(q) * SHOT_SPEED * 0.8, t: 0, bubble: true });
      }
    }
  }

  // Both claws hammer the sand: a shockwave ring, and the hero is hurt up close.
  function kingSlam(e) {
    fireRing(e, e.enraged ? 16 : 12, Math.random());
    booms.push({ x: e.x, y: e.y + 6, r: SLAM_R, t: 0 });
    burst(e.x, e.y + 8, '#c9a468', 22, 130);
    shake = Math.max(shake, 8);
    sfx.thud();
    sfx.crash();
    if (canHurt() && Math.hypot(player.x - e.x, player.y - e.y) < SLAM_R) hurtPlayer();
  }

  // The Brewmaster (the Tavern). toss: a volley of BREW_TOSSES mugs (more enraged)
  // thrown at and around the hero, landing after BREW_TOSS_FLIGHT like the stage's
  // falling mugs. kegs: a fan of rolling kegs (shots with `keg`, a wider hit).
  // round: a stomp that rains drops of drink round the hero (drips, so they can
  // leave him drunk). charge: a slide at the hero that spills a beer trail
  // (aleTrail) behind it. breath, its own: it takes a swig of spirits (an orange
  // cone shows where) and breathes fire, sweeping BREATH_ARC round the hero's
  // direction over BREATH_TIME, a shot with `fire` every BREATH_GAP that burns out
  // after BREATH_LIFE. Enraged it sweeps back again, and calls in cockroaches.
  const BREW_WINDUP = { toss: 0.6, kegs: 0.7, round: 0.8, charge: 0.8, brood: 0.7, breath: 0.9 };
  const BREATH_ARC = 1.6; // radians
  const BREATH_TIME = 1.4; // seconds per sweep
  const BREATH_GAP = 0.03;
  const BREATH_SPEED = 165;
  const BREATH_LIFE = 0.6; // so the flames reach about 100 pixels
  const BREW_TOSSES = 3;
  const BREW_TOSS_GAP = 0.3;
  const BREW_TOSS_FLIGHT = 1.0;
  const BREW_TOSS_SPREAD = 42; // how far from the hero the later mugs of a volley land
  const BREW_KEGS = 3;
  const BREW_KEG_CONE = 0.8;
  const BREW_KEG_SPEED = SHOT_SPEED * 1.25;
  const BREW_DROPS = 7;
  const BREW_CHARGE_SPEED = 190;
  const BREW_CHARGE_TIME = 1.1;
  const KEG_HIT = 4; // a keg's hit circle is this much wider than a shot's

  function stepBrewer(e, dt) {
    const ai = e.ai;
    const p = player;
    const rage = e.enraged ? 1.3 : 1;
    const still = { x: 0, y: 0 };

    if (ai.mode === 'walk') {
      const acts = ['toss', 'kegs', 'round', 'charge', 'breath'];
      if (e.enraged) acts.push('brood');
      return bossWalk(e, acts, BREW_WINDUP, rage);
    }
    if (ai.mode === 'windup') {
      e.flash = Math.floor(ai.t * 12) % 2 ? 0.05 : 0;
      if (ai.t > 0) return still;
      if (ai.act === 'toss') {
        ai.mode = 'toss';
        ai.n = BREW_TOSSES + (e.enraged ? 2 : 0);
        ai.first = true;
        ai.t = 0;
      } else if (ai.act === 'kegs') {
        const n = BREW_KEGS + (e.enraged ? 2 : 0);
        const aim = Math.atan2(p.y - e.y, p.x - e.x);
        for (let i = 0; i < n; i++) {
          const a = aim - BREW_KEG_CONE / 2 + (BREW_KEG_CONE * i) / (n - 1);
          shots.push({ x: e.x + Math.cos(a) * 14, y: e.y + 4 + Math.sin(a) * 14, vx: Math.cos(a) * BREW_KEG_SPEED, vy: Math.sin(a) * BREW_KEG_SPEED, t: 0, keg: true });
        }
        burst(e.x, e.y + 8, PAL.n, 10, 70);
        sfx.thud();
        ai.mode = 'recover';
        ai.t = 0.8;
      } else if (ai.act === 'breath') {
        ai.mode = 'breath';
        ai.aim = Math.atan2(p.y - e.y, p.x - e.x);
        ai.dir = Math.random() < 0.5 ? -1 : 1;
        ai.passes = e.enraged ? 2 : 1;
        ai.t = BREATH_TIME;
        ai.fireT = 0;
        ai.roar = 0;
      } else if (ai.act === 'round') {
        brewRound(e);
        ai.mode = 'recover';
        ai.t = 0.9;
      } else if (ai.act === 'charge') {
        const a = Math.atan2(p.y - e.y, p.x - e.x);
        ai.vx = Math.cos(a) * BREW_CHARGE_SPEED * (e.enraged ? 1.15 : 1);
        ai.vy = Math.sin(a) * BREW_CHARGE_SPEED * (e.enraged ? 1.15 : 1);
        ai.mode = 'dash'; // updateBoss and the block check stop a 'dash' at a wall or block
        ai.t = BREW_CHARGE_TIME;
        ai.trail = 0;
        sfx.dash();
      } else {
        summonBrood(e, 4, ['roach']);
        ai.mode = 'recover';
        ai.t = 0.7;
      }
      return still;
    }
    if (ai.mode === 'breath') {
      // Sweep from one edge of the cone to the other, then back if enraged.
      const k = 1 - Math.max(0, ai.t) / BREATH_TIME;
      const a = ai.aim + ai.dir * BREATH_ARC * (k - 0.5);
      ai.fireT -= dt;
      while (ai.fireT <= 0) {
        ai.fireT += BREATH_GAP;
        const q = a + (Math.random() - 0.5) * 0.16;
        const sp = BREATH_SPEED * (0.85 + Math.random() * 0.3);
        shots.push({ x: e.x + Math.cos(q) * 14, y: e.y + 2 + Math.sin(q) * 14, vx: Math.cos(q) * sp, vy: Math.sin(q) * sp, t: 0, fire: true, life: BREATH_LIFE });
      }
      if ((ai.roar -= dt) <= 0) {
        ai.roar = 0.12;
        sfx.fire();
      }
      if (ai.t <= 0) {
        if (--ai.passes > 0) {
          ai.dir = -ai.dir;
          ai.t = BREATH_TIME;
        } else {
          ai.mode = 'recover';
          ai.t = 0.8;
        }
      }
      return still;
    }
    if (ai.mode === 'toss') {
      if (ai.t <= 0) {
        // The first mug of a volley lands right on the hero, the rest around him.
        const off = ai.first ? 0 : BREW_TOSS_SPREAD;
        const a = Math.random() * Math.PI * 2;
        const r = off * (0.5 + Math.random() * 0.5);
        const x = Math.min(WORLD_W - WALL - 8, Math.max(WALL + 8, p.x + Math.cos(a) * r));
        const y = Math.min(WORLD_H - WALL - 8, Math.max(WALL + 12, p.y + 4 + Math.sin(a) * r));
        const t0 = BRANCH_WARN - BREW_TOSS_FLIGHT;
        branches.push({ x, y, t: t0, t0, from: { x: e.x, y: e.y - 10 } });
        sfx.mugFall();
        ai.first = false;
        ai.t = BREW_TOSS_GAP / rage;
        if (--ai.n <= 0) {
          ai.mode = 'recover';
          ai.t = 0.6;
        }
      }
      return still;
    }
    if (ai.mode === 'dash') {
      // It slides on a wave of spilt beer, leaving a trail that makes the hero drunk.
      if ((ai.trail -= dt) <= 0) {
        ai.trail = 0.045;
        aleTrail.push({ x: e.x + (Math.random() - 0.5) * 10, y: e.y + 8, t: 0 });
      }
      if (Math.random() < 0.6) burst(e.x, e.y + 10, SPILL, 1, 40);
      if (ai.t <= 0) {
        ai.mode = 'recover';
        ai.t = 0.6;
      }
      return { x: ai.vx, y: ai.vy };
    }
    bossRecover(e, rage);
    return still;
  }

  // "A round on the house": the Brewmaster stomps and drops of drink rain down round
  // the hero, one right on him. Enraged, the stomp also sends out a ring of shots.
  function brewRound(e) {
    const p = player;
    const n = BREW_DROPS + (e.enraged ? 3 : 0);
    drips.push({ x: p.x, y: p.y + 4, t: 0 });
    for (let i = 1; i < n; i++) {
      const a = (i / (n - 1)) * Math.PI * 2 + Math.random() * 0.4;
      const r = 22 + Math.random() * 34;
      const x = Math.min(WORLD_W - WALL - 8, Math.max(WALL + 8, p.x + Math.cos(a) * r));
      const y = Math.min(WORLD_H - WALL - 8, Math.max(WALL + 12, p.y + 4 + Math.sin(a) * r));
      drips.push({ x, y, t: -Math.random() * 0.4 }); // a little staggered
    }
    if (e.enraged) fireRing(e, 10, Math.random());
    booms.push({ x: e.x, y: e.y + 6, r: 24, t: 0 });
    burst(e.x, e.y + 8, SPILL, 18, 110);
    shake = Math.max(shake, 7);
    sfx.thud();
    sfx.drunk();
  }

  const BOSS_AI = { queen: stepQueen, spore: stepSporeKing, matriarch: stepMatriarch, kingcrab: stepKingCrab, brewer: stepBrewer };

  // Globs land and become pools; standing in a pool hurts.
  function updateHazards(dt) {
    // The Spore King's fissures: each spot cracks, then a mushroom bursts up.
    for (let i = fissures.length - 1; i >= 0; i--) {
      const q = fissures[i];
      const was = q.t;
      q.t += dt;
      if (was < FISSURE_WARN && q.t >= FISSURE_WARN) {
        burst(q.x, q.y - 2, PAL.d, 5, 60);
        burst(q.x, q.y - 4, PAL.g, 3, 40);
        if (Math.random() < 0.3) sfx.thud();
      }
      if (q.t >= FISSURE_WARN && !q.hit && canHurt() && Math.hypot(player.x - q.x, player.y + 4 - q.y) < FISSURE_HIT) {
        q.hit = true;
        hurtPlayer();
        if (state !== 'play') return;
      }
      if (q.t >= FISSURE_WARN + FISSURE_UP) fissures.splice(i, 1);
    }
    for (let i = lobs.length - 1; i >= 0; i--) {
      const g = lobs[i];
      g.t += dt;
      if (g.t >= g.dur) {
        lobs.splice(i, 1);
        if (g.web) {
          // A Matriarch's web ball spreads into a web that fades after WEB_BALL_LIFE.
          webs.push({ x: g.tx, y: g.ty, r: WEB_BALL_R, spokes: webSpokes(), t: 0, life: WEB_BALL_LIFE });
          burst(g.tx, g.ty, PAL.w, 10, 60);
          sfx.webSplat();
          continue;
        }
        pools.push({ x: g.tx, y: g.ty, r: POOL_R, t: 0 });
        burst(g.tx, g.ty, PAL.g, 10, 70);
        sfx.splash();
      }
    }
    for (let i = webs.length - 1; i >= 0; i--) {
      const w = webs[i];
      if (w.life && (w.t += dt) >= w.life) webs.splice(i, 1);
    }
    const p = player;
    for (let i = pools.length - 1; i >= 0; i--) {
      const q = pools[i];
      q.t += dt;
      if (q.t >= (q.life || POOL_LIFE)) {
        pools.splice(i, 1);
        continue;
      }
      const dx = p.x - q.x;
      const dy = p.y + 4 - q.y; // test at the feet
      const r = q.r - 2;
      if (canHurt() && dx * dx + dy * dy < r * r) {
        hurtPlayer();
        if (state !== 'play') return;
      }
    }
  }

  // ------------------------------------------------------------ spitter
  // Holds a ring around the player at SPIT_NEAR..SPIT_FAR, circling at that range,
  // and every few seconds (while on screen) blinks, then spits one aimed shot.
  const SPIT_NEAR = 55;
  const SPIT_FAR = 80;
  const SPIT_SPEED = 90;
  const SPIT_WINDUP = 0.45;

  function updateSpitter(e, dt) {
    const p = player;
    const dx = p.x - e.x;
    const dy = p.y - e.y;
    const d = Math.hypot(dx, dy) || 1;
    if (e.cd === undefined) {
      e.cd = 1.5 + Math.random() * 1.5;
      e.wind = 0;
      e.side = Math.random() < 0.5 ? -1 : 1; // which way it circles
    }
    // Approach, back off, or circle, depending on range. Stands still while winding up.
    let mx = 0;
    let my = 0;
    if (e.wind <= 0) {
      const a = chaseAngle(e, dt); // bends round a block it has bumped
      const bumped = e.detour > 0;
      if (d > SPIT_FAR) {
        mx = Math.cos(a);
        my = Math.sin(a);
      } else if (d < SPIT_NEAR) {
        mx = -dx / d;
        my = -dy / d;
      } else {
        if (bumped && !e.bumped) e.side = -e.side; // a block in the way: circle back
        mx = (-dy / d) * e.side * 0.7;
        my = (dx / d) * e.side * 0.7;
      }
      e.bumped = bumped;
    }
    e.x += (mx * e.speed + e.kx) * dt;
    e.y += (my * e.speed + e.ky) * dt;
    const damp = Math.exp(-10 * dt);
    e.kx *= damp;
    e.ky *= damp;

    // Once inside, stay inside the walls, so it can't hide off the arena while backing off.
    const r = e.type.r;
    const inside = e.x >= WALL + r && e.x <= WORLD_W - WALL - r && e.y >= WALL + r && e.y <= WORLD_H - WALL - r;
    if (e.inside) {
      e.x = Math.min(WORLD_W - WALL - r, Math.max(WALL + r, e.x));
      e.y = Math.min(WORLD_H - WALL - r, Math.max(WALL + r, e.y));
    } else if (inside) {
      e.inside = true;
    }

    const onScreen = e.x > cam.x && e.x < cam.x + W && e.y > cam.y && e.y < cam.y + H;
    if (e.wind > 0) {
      e.wind -= dt;
      e.flash = Math.floor(e.wind * 14) % 2 ? 0.05 : 0;
      if (e.wind <= 0) {
        shots.push({ x: e.x + (dx / d) * 6, y: e.y + (dy / d) * 6, vx: (dx / d) * SPIT_SPEED, vy: (dy / d) * SPIT_SPEED, t: 0 });
        burst(e.x + (dx / d) * 6, e.y + (dy / d) * 6, PAL.g, 4, 40);
        sfx.spitSmall();
        e.cd = 2.6 + Math.random() * 0.8;
      }
    } else {
      e.cd -= dt;
      if (e.cd <= 0 && onScreen) e.wind = SPIT_WINDUP;
    }
  }

  // ------------------------------------------------------------- hopper
  // Walks in until near, then sits (HOP_SIT), blinks (HOP_WIND) and leaps
  // (HOP_LEAP at HOP_SPEED) toward where the player was when it took off.
  const HOP_RANGE = 150; // starts hopping inside this distance
  const HOP_SIT = [0.7, 1.3];
  const HOP_WIND = 0.35;
  const HOP_LEAP = 0.4;
  const HOP_SPEED = 175;

  function updateHopper(e, dt) {
    const p = player;
    const dx = p.x - e.x;
    const dy = p.y - e.y;
    const d = Math.hypot(dx, dy) || 1;
    if (!e.hop) {
      e.hop = 'walk';
      e.ht = 0;
    }
    let vx = 0;
    let vy = 0;
    e.ht -= dt;
    if (e.hop === 'walk') {
      // Walk in, steering round a block it has bumped (see the detour in updateEnemies).
      let a = Math.atan2(dy, dx);
      if (e.detour > 0) {
        e.detour -= dt;
        a += e.dside * 1.3;
      }
      vx = Math.cos(a) * e.speed;
      vy = Math.sin(a) * e.speed;
      if (d < HOP_RANGE && !(e.detour > 0)) {
        e.hop = 'sit';
        e.ht = HOP_SIT[0] + Math.random() * (HOP_SIT[1] - HOP_SIT[0]);
      }
    } else if (e.hop === 'sit') {
      if (e.ht <= 0) {
        e.hop = 'wind';
        e.ht = HOP_WIND;
      }
    } else if (e.hop === 'wind') {
      e.flash = Math.floor(e.ht * 16) % 2 ? 0.05 : 0; // blink before the leap
      if (e.ht <= 0) {
        e.hop = 'leap';
        e.ht = HOP_LEAP;
        e.lx = dx / d;
        e.ly = dy / d;
        burst(e.x, e.y + 4, PAL.l, 5, 50);
        sfx.hop();
      }
    } else if (e.hop === 'leap') {
      vx = e.lx * HOP_SPEED;
      vy = e.ly * HOP_SPEED;
      if (e.ht <= 0) {
        burst(e.x, e.y + 4, PAL.l, 4, 40);
        // Landed against a block: walk round it before leaping again.
        e.hop = d < HOP_RANGE * 1.3 && !(e.detour > 0) ? 'sit' : 'walk';
        e.ht = HOP_SIT[0] + Math.random() * (HOP_SIT[1] - HOP_SIT[0]);
      }
    }
    e.x += (vx + e.kx) * dt;
    e.y += (vy + e.ky) * dt;
    const damp = Math.exp(-10 * dt);
    e.kx *= damp;
    e.ky *= damp;
  }

  // --------------------------------------------------------- forest bugs
  // Each forest bug runs a small state machine in e.mode, timed by e.mt.
  // Spiderling (skitter): darts in short bursts toward the player, a little off
  // line each time, with a pause between them. Comes in packs (type.pack).
  const SKITTER_DART = 0.3;
  const SKITTER_PAUSE = [0.2, 0.45];
  // Beetle (charge): plods in, then paws the ground (BEETLE_WIND, a dotted line
  // shows the way it faces) and charges at BEETLE_SPEED for BEETLE_CHARGE. A charge
  // that ends against a block or the wall stuns it for BEETLE_STUN, and a stunned
  // beetle takes BEETLE_STUN_DMG times the damage.
  const BEETLE_RANGE = 110;
  const BEETLE_WIND = 0.75;
  const BEETLE_SPEED = 165;
  const BEETLE_CHARGE = 0.8;
  const BEETLE_STUN = 1.6;
  const BEETLE_STUN_DMG = 2;
  const BEETLE_REST = [1.2, 2.2];
  // Moth (swoop): flutters in, circles the player at MOTH_ORBIT, then blinks and
  // dives through where the player is at MOTH_DIVE.
  const MOTH_ORBIT = 62;
  const MOTH_CIRCLE = [1.2, 2.4];
  const MOTH_WIND = 0.35;
  const MOTH_DIVE = 150;
  const MOTH_DIVE_TIME = 0.6;
  // Mantis: fades almost out of sight (MANTIS_HIDDEN alpha) until it is within
  // MANTIS_REVEAL, then raises its scythes inside MANTIS_STRIKE and lunges.
  const MANTIS_REVEAL = 64;
  const MANTIS_HIDDEN = 0.14;
  const MANTIS_STRIKE = 38;
  const MANTIS_WIND = 0.4;
  const MANTIS_LUNGE = 210;
  const MANTIS_LUNGE_TIME = 0.18;
  const MANTIS_REST = 0.8;

  const between = ([a, b]) => a + Math.random() * (b - a);

  // Moves a bug by its velocity plus its knockback, which decays.
  function moveBug(e, vx, vy, dt) {
    e.x += (vx + e.kx) * dt;
    e.y += (vy + e.ky) * dt;
    const damp = Math.exp(-10 * dt);
    e.kx *= damp;
    e.ky *= damp;
  }

  // Once a bug has walked into the arena, it stays inside the walls. Returns true
  // when the wall stopped it this frame.
  function keepInside(e) {
    const r = e.type.r;
    const cx = Math.min(WORLD_W - WALL - r, Math.max(WALL + r, e.x));
    const cy = Math.min(WORLD_H - WALL - r, Math.max(WALL + r, e.y));
    if (!e.inside) {
      e.inside = cx === e.x && cy === e.y;
      return false;
    }
    const hit = cx !== e.x || cy !== e.y;
    e.x = cx;
    e.y = cy;
    return hit;
  }

  function onScreen(e) {
    return e.x > cam.x && e.x < cam.x + W && e.y > cam.y && e.y < cam.y + H;
  }

  // The heading toward the player, bent to one side while detouring round a block.
  function chaseAngle(e, dt, weave = 0) {
    let a = Math.atan2(player.y - e.y, player.x - e.x) + weave;
    if (e.detour > 0) {
      e.detour -= dt;
      a += e.dside * 1.3;
    }
    return a;
  }

  function updateSkitter(e, dt) {
    if (!e.mode) {
      e.mode = 'pause';
      e.mt = Math.random() * 0.3;
    }
    e.mt -= dt;
    let vx = 0;
    let vy = 0;
    if (e.mode === 'dart') {
      if (e.detour > 0) e.dir = chaseAngle(e, dt);
      vx = Math.cos(e.dir) * e.speed;
      vy = Math.sin(e.dir) * e.speed;
      if (e.mt <= 0) {
        e.mode = 'pause';
        e.mt = between(SKITTER_PAUSE);
      }
    } else if (e.mt <= 0) {
      e.mode = 'dart';
      e.mt = SKITTER_DART;
      e.dir = chaseAngle(e, dt, (Math.random() - 0.5) * 1.4);
    }
    moveBug(e, vx, vy, dt);
  }

  function beetleStun(e) {
    e.mode = 'stun';
    e.mt = BEETLE_STUN;
    e.kx = -Math.cos(e.dir) * 70; // bounce off
    e.ky = -Math.sin(e.dir) * 70;
    burst(e.x + Math.cos(e.dir) * 6, e.y + Math.sin(e.dir) * 6, PAL.l, 10, 80);
    if (onScreen(e)) {
      shake = Math.max(shake, 4);
      sfx.thud();
    }
  }

  function updateBeetle(e, dt) {
    const p = player;
    const d = Math.hypot(p.x - e.x, p.y - e.y);
    if (!e.mode) {
      e.mode = 'walk';
      e.mt = between(BEETLE_REST);
    }
    e.mt -= dt;
    let vx = 0;
    let vy = 0;
    if (e.mode === 'walk') {
      const a = chaseAngle(e, dt, Math.sin(e.t * 2) * 0.2);
      vx = Math.cos(a) * e.speed;
      vy = Math.sin(a) * e.speed;
      if (e.mt <= 0 && d < BEETLE_RANGE && e.inside && onScreen(e) && !(e.detour > 0)) {
        e.mode = 'wind';
        e.mt = BEETLE_WIND;
        sfx.beetleWind();
      }
    } else if (e.mode === 'wind') {
      // It turns to follow the player while pawing, and locks on when it goes.
      e.dir = Math.atan2(p.y - e.y, p.x - e.x);
      e.flash = Math.floor(e.mt * 12) % 2 ? 0.05 : 0;
      if (Math.random() < dt * 18) burst(e.x - Math.cos(e.dir) * 6, e.y + 6, PAL.d, 1, 30);
      if (e.mt <= 0) {
        e.mode = 'charge';
        e.mt = BEETLE_CHARGE;
        sfx.dash();
      }
    } else if (e.mode === 'charge') {
      vx = Math.cos(e.dir) * BEETLE_SPEED;
      vy = Math.sin(e.dir) * BEETLE_SPEED;
      if (Math.random() < 0.5) burst(e.x, e.y + 6, PAL.d, 1, 30);
      if (e.mt <= 0) {
        e.mode = 'walk';
        e.mt = between(BEETLE_REST);
      }
    } else if (e.mode === 'stun') {
      // Dazed: little stars circle its head.
      if (Math.random() < dt * 8) {
        const a = e.t * 6;
        particles.push({ x: e.x + Math.cos(a) * 6, y: e.y - 8, vx: 0, vy: -8, life: 0.3, max: 0.3, color: PAL.y, size: 1 });
      }
      if (e.mt <= 0) {
        e.mode = 'walk';
        e.mt = between(BEETLE_REST);
      }
    }
    moveBug(e, vx, vy, dt);
    if (keepInside(e) && e.mode === 'charge') beetleStun(e);
  }

  function updateMoth(e, dt) {
    const p = player;
    const dx = p.x - e.x;
    const dy = p.y - e.y;
    const d = Math.hypot(dx, dy) || 1;
    if (!e.mode) {
      e.mode = 'fly';
      e.side = Math.random() < 0.5 ? -1 : 1;
    }
    e.mt -= dt;
    let vx = 0;
    let vy = 0;
    const flutter = Math.sin(e.t * 7) * 0.5;
    if (e.mode === 'fly') {
      const a = Math.atan2(dy, dx) + flutter;
      vx = Math.cos(a) * e.speed;
      vy = Math.sin(a) * e.speed;
      if (d < MOTH_ORBIT + 10) {
        e.mode = 'circle';
        e.mt = between(MOTH_CIRCLE);
      }
    } else if (e.mode === 'circle') {
      // Round the player, drifting in or out toward MOTH_ORBIT.
      const pull = Math.max(-1, Math.min(1, (d - MOTH_ORBIT) / 25));
      const tx = (-dy / d) * e.side + (dx / d) * pull;
      const ty = (dx / d) * e.side + (dy / d) * pull;
      const l = Math.hypot(tx, ty) || 1;
      vx = (tx / l) * e.speed + Math.cos(e.t * 9) * 12;
      vy = (ty / l) * e.speed + Math.sin(e.t * 11) * 12;
      if (e.mt <= 0 && e.inside && onScreen(e)) {
        e.mode = 'wind';
        e.mt = MOTH_WIND;
      }
    } else if (e.mode === 'wind') {
      e.flash = Math.floor(e.mt * 16) % 2 ? 0.05 : 0;
      if (e.mt <= 0) {
        e.mode = 'dive';
        e.mt = MOTH_DIVE_TIME;
        e.dir = Math.atan2(dy, dx);
        sfx.mothDive();
      }
    } else if (e.mode === 'dive') {
      vx = Math.cos(e.dir) * MOTH_DIVE;
      vy = Math.sin(e.dir) * MOTH_DIVE;
      if (Math.random() < 0.6) particles.push({ x: e.x, y: e.y, vx: 0, vy: 6, life: 0.35, max: 0.35, color: PAL.l, size: 1 });
      if (e.mt <= 0) {
        e.mode = 'circle';
        e.mt = between(MOTH_CIRCLE);
        e.side = -e.side;
      }
    }
    moveBug(e, vx, vy, dt);
    keepInside(e);
  }

  function updateMantis(e, dt) {
    const p = player;
    const d = Math.hypot(p.x - e.x, p.y - e.y);
    if (!e.mode) {
      e.mode = 'stalk';
      e.seen = MANTIS_HIDDEN;
    }
    e.mt -= dt;
    let vx = 0;
    let vy = 0;
    // Its camouflage fades in and out smoothly; it is fully visible while striking.
    const want = e.mode !== 'stalk' || d < MANTIS_REVEAL ? 1 : MANTIS_HIDDEN;
    e.seen += (want - e.seen) * Math.min(1, dt * 5);
    if (e.mode === 'stalk') {
      const a = chaseAngle(e, dt, Math.sin(e.t * 2.5) * 0.25);
      vx = Math.cos(a) * e.speed;
      vy = Math.sin(a) * e.speed;
      if (d < MANTIS_STRIKE) {
        e.mode = 'wind';
        e.mt = MANTIS_WIND;
        sfx.mantisWind();
      }
    } else if (e.mode === 'wind') {
      e.flash = Math.floor(e.mt * 16) % 2 ? 0.05 : 0;
      if (e.mt <= 0) {
        e.mode = 'lunge';
        e.mt = MANTIS_LUNGE_TIME;
        e.dir = Math.atan2(p.y - e.y, p.x - e.x);
        sfx.slice();
      }
    } else if (e.mode === 'lunge') {
      vx = Math.cos(e.dir) * MANTIS_LUNGE;
      vy = Math.sin(e.dir) * MANTIS_LUNGE;
      if (e.mt <= 0) {
        e.mode = 'rest';
        e.mt = MANTIS_REST;
      }
    } else if (e.mt <= 0) {
      e.mode = 'stalk';
    }
    moveBug(e, vx, vy, dt);
  }

  // ---------------------------------------------------------- beach bugs
  // Crab (crab): sidles toward the player at an angle, swapping sides every
  // CRAB_SIDLE seconds, so it comes in zigzags. Inside CRAB_RANGE it raises its
  // claws (CRAB_WIND) and snaps forward a short way.
  const CRAB_SIDLE = [0.45, 0.85];
  const CRAB_RANGE = 30;
  const CRAB_WIND = 0.35;
  const CRAB_SNAP = 190;
  const CRAB_SNAP_TIME = 0.16;
  const CRAB_REST = 0.6;
  // Sandworm (burrow): tunnels under the sand (hidden) toward the player. Inside
  // WORM_RANGE, or once it has dug for WORM_DIG seconds, it stops, the sand
  // quivers for WORM_WARN under a ring, and it bursts up, hurting the hero within
  // WORM_HIT. It stays up for WORM_UP, open to fire, then sinks back over
  // WORM_SINK. WORM_RISE is how long it takes to come up.
  const WORM_RANGE = 24;
  const WORM_DIG = 3.5;
  const WORM_WARN = 0.7;
  const WORM_HIT = 14;
  const WORM_UP = 2.2;
  const WORM_RISE = 0.15;
  const WORM_SINK = 0.4;
  // Jellyfish (drift): swims at the player in pulses, keeping JELLY_KEEP away, and
  // every JELLY_GAP seconds on screen glows (JELLY_WIND) and lets go a ring of
  // JELLY_STINGS stingers.
  const JELLY_GAP = [3, 4.5];
  const JELLY_WIND = 0.6;
  const JELLY_STINGS = 6;
  const JELLY_KEEP = 40;

  function updateCrab(e, dt) {
    const p = player;
    const d = Math.hypot(p.x - e.x, p.y - e.y);
    if (!e.mode) {
      e.mode = 'sidle';
      e.mt = between(CRAB_SIDLE);
      e.side = Math.random() < 0.5 ? -1 : 1;
    }
    e.mt -= dt;
    let vx = 0;
    let vy = 0;
    if (e.mode === 'sidle') {
      const a = chaseAngle(e, dt) + e.side * 0.9; // crabs walk sideways
      vx = Math.cos(a) * e.speed;
      vy = Math.sin(a) * e.speed;
      if (e.mt <= 0) {
        e.side = -e.side;
        e.mt = between(CRAB_SIDLE);
      }
      if (d < CRAB_RANGE) {
        e.mode = 'wind';
        e.mt = CRAB_WIND;
        sfx.snip();
      }
    } else if (e.mode === 'wind') {
      e.flash = Math.floor(e.mt * 16) % 2 ? 0.05 : 0;
      if (e.mt <= 0) {
        e.mode = 'snap';
        e.mt = CRAB_SNAP_TIME;
        e.dir = Math.atan2(p.y - e.y, p.x - e.x);
        sfx.snip();
      }
    } else if (e.mode === 'snap') {
      vx = Math.cos(e.dir) * CRAB_SNAP;
      vy = Math.sin(e.dir) * CRAB_SNAP;
      if (e.mt <= 0) {
        e.mode = 'rest';
        e.mt = CRAB_REST;
      }
    } else if (e.mt <= 0) {
      e.mode = 'sidle';
      e.mt = between(CRAB_SIDLE);
    }
    moveBug(e, vx, vy, dt);
  }

  function updateWorm(e, dt) {
    const p = player;
    const dx = p.x - e.x;
    const dy = p.y + 4 - e.y; // aims for the hero's feet
    const d = Math.hypot(dx, dy) || 1;
    if (!e.mode) {
      e.mode = 'dig';
      e.mt = WORM_DIG;
      e.hidden = true;
    }
    e.mt -= dt;
    let vx = 0;
    let vy = 0;
    if (e.mode === 'dig') {
      const a = Math.atan2(dy, dx) + Math.sin(e.t * 2) * 0.3;
      vx = Math.cos(a) * e.speed;
      vy = Math.sin(a) * e.speed;
      if (Math.random() < dt * 12) particles.push({ x: e.x + (Math.random() - 0.5) * 6, y: e.y + 3, vx: (Math.random() - 0.5) * 20, vy: -10 - Math.random() * 10, life: 0.3, max: 0.3, color: '#c9a468', size: 1 });
      // It comes up under the hero, or wherever it is once it has dug for WORM_DIG.
      if (e.inside && (d < WORM_RANGE || (e.mt <= 0 && onScreen(e)) || e.mt <= -3)) {
        e.mode = 'warn';
        e.mt = WORM_WARN;
        if (onScreen(e)) sfx.burrow();
      }
    } else if (e.mode === 'warn') {
      if (e.mt <= 0) {
        e.mode = 'up';
        e.mt = WORM_UP;
        e.hidden = false;
        burst(e.x, e.y + 4, '#c9a468', 14, 90);
        burst(e.x, e.y + 4, PAL.y, 6, 60);
        if (onScreen(e)) {
          shake = Math.max(shake, 3);
          sfx.thud();
        }
        if (canHurt() && Math.hypot(p.x - e.x, p.y + 4 - e.y) < WORM_HIT) hurtPlayer();
      }
    } else if (e.mode === 'up') {
      if (e.mt <= 0) {
        e.mode = 'sink';
        e.mt = WORM_SINK;
      }
    } else if (e.mode === 'sink' && e.mt <= 0) {
      e.mode = 'dig';
      e.mt = WORM_DIG;
      e.hidden = true;
      burst(e.x, e.y + 4, '#c9a468', 6, 40);
    }
    moveBug(e, vx, vy, dt);
    keepInside(e);
  }

  function updateJelly(e, dt) {
    const p = player;
    const dx = p.x - e.x;
    const dy = p.y - e.y;
    const d = Math.hypot(dx, dy) || 1;
    if (!e.mode) {
      e.mode = 'drift';
      e.mt = between(JELLY_GAP);
      e.seen = 0.85; // a little see-through (drawEnemy)
    }
    e.mt -= dt;
    let vx = 0;
    let vy = 0;
    if (e.mode === 'drift') {
      // Each pulse of the bell pushes it on, then it coasts; too close, it backs off.
      const s = e.speed * (0.25 + Math.max(0, Math.sin(e.t * 3)) * 1.5) * (d > JELLY_KEEP ? 1 : -0.4);
      vx = (dx / d) * s;
      vy = (dy / d) * s;
      if (e.mt <= 0 && e.inside && onScreen(e)) {
        e.mode = 'wind';
        e.mt = JELLY_WIND;
      }
    } else if (e.mode === 'wind') {
      e.flash = Math.floor(e.mt * 14) % 2 ? 0.05 : 0;
      if (e.mt <= 0) {
        const a0 = Math.random() * Math.PI * 2;
        for (let i = 0; i < JELLY_STINGS; i++) {
          const a = a0 + (i / JELLY_STINGS) * Math.PI * 2;
          const speed = SHOT_SPEED * 0.85;
          shots.push({ x: e.x + Math.cos(a) * 6, y: e.y + Math.sin(a) * 6, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed, t: 0 });
        }
        burst(e.x, e.y, PAL.v, 8, 50);
        sfx.spitSmall();
        e.mode = 'drift';
        e.mt = between(JELLY_GAP);
      }
    }
    moveBug(e, vx, vy, dt);
    keepInside(e);
  }

  // Barfly: flies at the hero in drunken loops, the heading swinging by BARFLY_WEAVE.
  const BARFLY_WEAVE = 1.2;
  function updateBarfly(e, dt) {
    if (e.ph === undefined) e.ph = Math.random() * 6.3;
    const a = chaseAngle(e, dt, Math.sin(e.t * 3.2 + e.ph) * BARFLY_WEAVE + Math.sin(e.t * 7.1) * 0.3);
    const s = e.speed * (0.7 + 0.4 * Math.sin(e.t * 2.3 + e.ph));
    moveBug(e, Math.cos(a) * s, Math.sin(a) * s, dt);
    keepInside(e);
  }

  // Ale slug: crawls at the hero, dropping a blob of beer every ALE_GAP. The trail
  // lasts ALE_LIFE, and a hero who steps in it is drunk for at least ALE_DRUNK.
  const ALE_GAP = 0.22;
  const ALE_LIFE = 4;
  const ALE_R = 4;
  const ALE_DRUNK = 1.6;
  function updateSlug(e, dt) {
    const a = chaseAngle(e, dt, Math.sin(e.t * 1.5) * 0.25);
    const s = e.speed * (0.6 + 0.6 * Math.max(0, Math.sin(e.t * 4))); // it crawls in heaves
    moveBug(e, Math.cos(a) * s, Math.sin(a) * s, dt);
    keepInside(e);
    if (e.inside && (e.trailT = (e.trailT || 0) - dt) <= 0) {
      e.trailT = ALE_GAP;
      aleTrail.push({ x: e.x, y: e.y + 3, t: 0 });
    }
  }

  // Tapster weevil: keeps between TOSS_NEAR and TOSS_FAR, circling, and every
  // TOSS_GAP winds up and throws a mug that lands where the hero stands after
  // TOSS_FLIGHT. The mug is a falling mug like the stage's (branches, with `from`),
  // so it shatters into glass and hits bugs too.
  const TOSS_NEAR = 60;
  const TOSS_FAR = 115;
  const TOSS_GAP = [2.4, 3.8];
  const TOSS_WIND = 0.5;
  const TOSS_FLIGHT = 0.9;
  function updateWeevil(e, dt) {
    const p = player;
    const dx = p.x - e.x;
    const dy = p.y - e.y;
    const d = Math.hypot(dx, dy) || 1;
    if (!e.mode) {
      e.mode = 'walk';
      e.mt = between(TOSS_GAP);
      e.side = Math.random() < 0.5 ? -1 : 1;
    }
    e.mt -= dt;
    let vx = 0;
    let vy = 0;
    if (e.mode === 'walk') {
      const a = chaseAngle(e, dt);
      const k = d > TOSS_FAR ? 1 : d < TOSS_NEAR ? -1 : 0;
      vx = Math.cos(a) * e.speed * k + (-dy / d) * e.side * e.speed * 0.6;
      vy = Math.sin(a) * e.speed * k + (dx / d) * e.side * e.speed * 0.6;
      if (e.mt <= 0 && e.inside && onScreen(e) && d < TOSS_FAR + 40) {
        e.mode = 'wind';
        e.mt = TOSS_WIND;
      }
    } else if (e.mode === 'wind') {
      e.flash = Math.floor(e.mt * 16) % 2 ? 0.05 : 0;
      if (e.mt <= 0) {
        const t0 = BRANCH_WARN - TOSS_FLIGHT;
        const x = Math.min(WORLD_W - WALL - 8, Math.max(WALL + 8, p.x));
        const y = Math.min(WORLD_H - WALL - 8, Math.max(WALL + 12, p.y + 4));
        branches.push({ x, y, t: t0, t0, from: { x: e.x, y: e.y - 6 } });
        sfx.mugFall();
        e.mode = 'walk';
        e.mt = between(TOSS_GAP);
        e.side = -e.side;
      }
    }
    moveBug(e, vx, vy, dt);
    keepInside(e);
  }

  const FOREST_AI = {
    skitter: updateSkitter, charge: updateBeetle, swoop: updateMoth, mantis: updateMantis,
    crab: updateCrab, burrow: updateWorm, drift: updateJelly,
    weave: updateBarfly, slug: updateSlug, toss: updateWeevil,
  };

  function fireRing(e, n, offset) {
    const speed = SHOT_SPEED * (e.enraged ? 1.2 : 1);
    for (let i = 0; i < n; i++) {
      const a = offset + (i / n) * Math.PI * 2;
      shots.push({
        x: e.x + Math.cos(a) * 10, y: e.y + Math.sin(a) * 10,
        vx: Math.cos(a) * speed, vy: Math.sin(a) * speed, t: 0,
      });
    }
    burst(e.x, e.y, PAL.g, 10, 60);
    sfx.spit();
  }

  function summonBrood(e, n, kinds = ['grunt', 'runner']) {
    for (let i = 0; i < n && enemies.length < MAX_ENEMIES; i++) {
      const a = (i / n) * Math.PI * 2 + Math.random() * 0.5;
      const m = spawnEnemyAt(kinds[Math.floor(Math.random() * kinds.length)], e.x + Math.cos(a) * 20, e.y + Math.sin(a) * 20);
      m.kx = Math.cos(a) * 140; // fling them outward
      m.ky = Math.sin(a) * 140;
      burst(m.x, m.y, PAL.p, 6, 50);
    }
    sfx.summon();
  }

  function updateShots(dt) {
    const p = player;
    const r = PLAYER_RADIUS + 2;
    for (let i = shots.length - 1; i >= 0; i--) {
      const s = shots[i];
      let inWall = false;
      if (s.orbit) {
        // A stinger of the queen's halo circles her until she flings it.
        s.oa += HALO_SPIN * dt;
        s.x = s.orbit.x + Math.cos(s.oa) * HALO_R;
        s.y = s.orbit.y + Math.sin(s.oa) * HALO_R;
      } else {
        s.t += dt;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        inWall = s.x < WALL || s.x > WORLD_W - WALL || s.y < WALL || s.y > WORLD_H - WALL || solidAt(s.x, s.y, 4);
      }
      if (inWall || s.t > (s.silk ? SILK_LIFE : s.life || SHOT_LIFE)) {
        if (inWall && s.keg) {
          // A keg bursts against the wall or a table: splinters and a splash of beer.
          burst(s.x, s.y, PAL.n, 8, 70);
          burst(s.x, s.y, SPILL, 8, 60);
          spill(s.x, s.y, 7);
        } else if (inWall) burst(s.x, s.y, s.fire ? PAL.o : PAL.g, 2, 30);
        shots.splice(i, 1);
        continue;
      }
      const dx = s.x - p.x;
      const dy = s.y - p.y;
      const hr = s.keg ? r + KEG_HIT : r;
      if (canHurt() && dx * dx + dy * dy < hr * hr) {
        shots.splice(i, 1);
        if (s.silk) {
          // The Matriarch's silk catches the hero instead of hurting him.
          p.reel = SILK_TIME;
          p.reelBy = s.silk;
          burst(p.x, p.y, PAL.w, 8, 50);
          sfx.webSplat();
          continue;
        }
        hurtPlayer();
        if (state !== 'play') return;
      }
    }
  }

  function updateParticles(dt) {
    updateDebris(dt);
    updatePlants(dt);
    for (let i = particles.length - 1; i >= 0; i--) {
      const q = particles[i];
      q.life -= dt;
      if (q.life <= 0) {
        particles.splice(i, 1);
        continue;
      }
      q.x += q.vx * dt;
      q.y += q.vy * dt;
      const damp = Math.exp(-4 * dt);
      q.vx *= damp;
      q.vy *= damp;
    }
  }

  function updateWave(dt) {
    bannerT -= dt;
    if (toSpawn > 0) {
      spawnT -= dt;
      if (spawnT <= 0 && enemies.length < MAX_ENEMIES) {
        toSpawn -= spawnEnemy();
        spawnT = spawnGap * (0.6 + Math.random() * 0.8);
      }
    } else if (enemies.length === 0) {
      if (!waveHealed) petHeal();
      restT -= dt;
      if (restT <= 0) {
        runXp += XP_WAVE + XP_WAVE_STEP * level(); // wave survived
        if (wave === WAVES_PER_STAGE) stageClear();
        else startWave(wave + 1);
      }
    }
  }

  // The medic ladybug patches the hero up once per cleared wave, if they are hurt.
  function petHeal() {
    waveHealed = true;
    const n = pet && PETS[pet.key].heal;
    const p = player;
    if (!n || p.hp >= p.maxHp) return;
    p.hp = Math.min(p.maxHp, p.hp + n);
    burst(p.x, p.y, PAL.g, 12, 70);
    burst(pet.x, pet.y, PAL.w, 6, 50);
    sfx.heal();
  }

  function updateDecals(dt) {
    decalFadeT += dt;
    if (decalFadeT < 1) return;
    decalFadeT = 0;
    decalCtx.globalCompositeOperation = 'destination-out';
    decalCtx.fillStyle = 'rgba(0,0,0,0.1)';
    decalCtx.fillRect(0, 0, WORLD_W, WORLD_H);
    decalCtx.globalCompositeOperation = 'source-over';
  }

  function update(dt) {
    clock += dt;
    updateCrowd(dt);
    shake = Math.max(0, shake - dt * 20);

    if (updateFade(dt)) {
      mouse.clicked = false;
      return;
    }
    if (state === 'title') {
      if (pressed(BTN.enter)) enterFromTitle();
      else if (pressed(BTN.settings)) state = 'settings';
    } else if (ROOMS[state]) {
      updateRoom(dt);
    } else if (state === 'settings') {
      updateSettings();
    } else if (state === 'pause') {
      if (pressed(BTN.resume)) state = 'play';
      else if (pressed(BTN.pauseLobby)) toTavern();
    } else if (state === 'play' && shadowRun) {
      // Shadow Storm has frozen the world: only its blades and their sparks move.
      updateShadowRun(dt);
      updateParticles(dt);
      dashQueued = ultQueued = false;
    } else if (state === 'play') {
      updatePlayer(dt);
      updateCamera(dt);
      updateBullets(dt);
      updateFlames(dt);
      updateGrenades(dt);
      updateSlashWaves(dt);
      updatePickups(dt);
      updateCoins(dt);
      updateBarrels(dt);
      updatePet(dt);
      updateStageHazards(dt);
      updateAmbient(dt);
      updateEnemies(dt);
      if (state === 'play') updateShots(dt);
      if (state === 'play') updateHazards(dt);
      updateParticles(dt);
      if (state === 'play') updateWave(dt);
      updateDecals(dt);
    } else if (state === 'over') {
      overT += dt;
      updateParticles(dt);
      if (overT > 0.7) {
        if (pressed(BTN.again)) startRun(stageIdx);
        else if (pressed(BTN.overLobby)) toTavern();
      }
    } else if (state === 'clear') {
      overT += dt;
      updateParticles(dt);
      if (overT > 0.7) {
        if (isLastStage()) {
          if (pressed(BTN.finalLobby)) toTavern();
        } else if (pressed(BTN.next)) {
          startRun(stageIdx + 1);
        } else if (pressed(BTN.clearLobby)) {
          toTavern();
        }
      }
    }
    mouse.clicked = false;
    if (state !== 'play') dashQueued = ultQueued = false; // a press in a menu or the pause screen doesn't carry over
  }

  // Lobby stage picker: the floor behind the menu shows the picked stage's theme.
  function pickStage(i) {
    selected = i;
    buildFloor(STAGES[i].theme);
  }

  // --------------------------------------------------------------- rooms
  // The places the hero walks round between runs. Each is an entry in ROOMS, keyed
  // by its state; the shared code below walks the hero, runs his talks with NPCs, opens
  // their panels, takes him through doors and draws it all. A room supplies:
  //   bounds {left, right, top, bottom} for the hero's feet; props (solid footprints);
  //   npcs [{ key, x, color, ... }], nearOf() the one the hero stands at, npcBox(n)
  //   for clicks; lines {npcKey: [...]} for the dialogue box, bubbleY (the dots');
  //   hasPanel(n), true if INTERACT leads to a panel; doors [{ box, go }];
  //   hooks: greeting(n) (a line that has to be said now), story(n) (pages for a
  //   later talk), onPage(talk), onTalkEnd(talk), enter(), tick(dt) (always), life(dt) (while walking), petFrom(key),
  //   draw() (the room and its depth-sorted props and hero), drawLabels(),
  //   drawHud(), and panel { open(key, sel), update(), draw() }.
  const ROOM_SPEED = 70; // walking speed, pixels per second
  const ROOM_PET_SPEED = 5; // how quickly the pet catches up with the hero (an easing rate)
  const TALK_BOX = { x: 28, y: 130, w: 264, h: 46 };
  const TALK_SPEED = 26; // letters per second as a line types out
  const TALK_PAUSE = 0.24; // seconds a voice rests on a full stop
  const TALK_VOL = 0.06;
  const TALK_LEASH = 12; // pixels the hero can stray before the talk ends
  const TALK_SCALE = 1.25;
  const TALK_COLS = 39; // letters to a line
  // Each voice's pitch in Hz.
  const VOICES = {
    storyteller: 125, banker: 200, cook: 180, bard: 290, darts: 225, cards: 245, arm: 105, server: 350,
    trainer: 115, captain: 160, range: 215, ring: 255, gunsmith: 135, tinkerer: 265, keeper: 320,
  };
  // The regulars at the tavern's tables and bar: name, colour and pitch.
  const PATRON_FACES = {
    green: ['HUNTER', PAL.g, 215], orange: ['HUNTER', PAL.o, 250], farmer: ['FARMER', PAL.y, 175], sailor: ['OLD SAILOR', PAL.B, 130],
    blue: ['HUNTER', PAL.B, 235], red: ['HUNTER', '#e8607a', 285], stranger: ['STRANGER', '#c46ae0', 90], yellow: ['VETERAN', PAL.y, 155],
    grey: ['VETERAN', PAL.l, 140], brown: ['TRAPPER', '#c89060', 195], teal: ['TRAPPER', PAL.v, 300], purple: ['REGULAR', '#c46ae0', 170],
  };
  // NPCs whose art has another name in SPR.folk.
  const FOLK_FACES = { cards: SPR.folk.cards1, arm: SPR.folk.arm1, range: SPR.folk.shooter, ring: SPR.folk.spar1 };
  const ROOMS = {};
  // The hero in a room. y is the feet line, like player.y + 3 in a run.
  const walker = { x: 0, y: 0, face: 1, t: 0, moving: false, near: null };
  let roomPanel = null; // the open panel's key, or null while walking
  // The room's own clock: it only runs while the hero walks, so everything freezes under a panel.
  let roomClock = 0;
  let talk = null; // the open dialogue: { s, pages, i, n (letters shown), hold, age, then, x, y }
  const talkMet = new Set(); // who the hero has talked to since coming in
  const lastLine = {}; // each NPC's last line, so it isn't said twice running
  let nearT = 0; // seconds the hero has stood at walker.near
  // The equipped pet flying round the room. key: the pet it is (a change sends the
  // new one out from the room's petFrom spot).
  const roomPet = { key: null, x: 0, y: 0, t: 0, face: 1 };
  // The view's top-left corner in a room bigger than the screen (a room's size,
  // W x H when it has none). It eases after the hero and stops at the room's edges.
  const roomCam = { x: 0, y: 0 };
  const ROOM_CAM_EASE = 8;
  // How far below the view's top the hero's feet sit: low on the screen, so near a
  // back wall its top shows.
  const ROOM_CAM_BELOW = 124;

  function roomSize() {
    return ROOMS[state].size || { w: W, h: H };
  }

  // Where the view wants to be: on the hero, clamped to the room.
  function roomCamAim() {
    const z = roomSize();
    return {
      x: Math.max(0, Math.min(z.w - W, walker.x - W / 2)),
      // A talk may take the view past the bottom wall, to keep the hero above the box.
      y: Math.max(0, Math.min(z.h - H + (talk ? 50 : 0), walker.y - ROOM_CAM_BELOW)),
    };
  }

  // Eases the view toward the hero (or jumps there, snap).
  function updateRoomCam(dt, snap) {
    const a = roomCamAim();
    const k = snap ? 1 : 1 - Math.exp(-ROOM_CAM_EASE * dt);
    roomCam.x += (a.x - roomCam.x) * k;
    roomCam.y += (a.y - roomCam.y) * k;
  }

  // The stepped shadow round the screen's edges, over a room (in room coordinates,
  // so at the view).
  function drawViewShade() {
    if (GFX.on) return;
    ctx.drawImage(hideShade, Math.round(roomCam.x), Math.round(roomCam.y));
  }

  // A box in room coordinates, as the screen sees it (for clicks).
  function roomToScreen(b) {
    return { x: b.x - Math.round(roomCam.x), y: b.y - Math.round(roomCam.y), w: b.w, h: b.h };
  }

  // Puts the hero in room key at (x, y), facing right. near: an NPC to stand at
  // (opened straight onto their panel).
  function enterRoom(key, x, y, near = null) {
    const r = ROOMS[key];
    state = key;
    roomPanel = null;
    walker.x = x;
    walker.y = y;
    walker.face = 1;
    walker.t = 0;
    walker.moving = false;
    walker.near = near;
    talk = null;
    talkMet.clear();
    nearT = 0;
    roomPet.key = petKey; // the pet comes in with the hero
    roomPet.x = x - 11;
    roomPet.y = y - 17;
    roomPet.face = 1;
    updateRoomCam(0, true);
    if (r.enter) r.enter();
  }

  function inBox(o, b) {
    return o.x >= b.x && o.x < b.x + b.w && o.y >= b.y && o.y < b.y + b.h;
  }

  function updateRoom(dt) {
    const r = ROOMS[state];
    if (r.tick) r.tick(dt);
    if (roomPanel) {
      r.panel.update(dt);
      return;
    }
    if (r.busy && r.busy(dt)) return; // the room is moving the hero itself
    let mx = 0;
    let my = 0;
    if (held('left')) mx -= 1;
    if (held('right')) mx += 1;
    if (held('up')) my -= 1;
    if (held('down')) my += 1;
    const len = Math.hypot(mx, my);
    walker.moving = len > 0;
    walker.t += dt;
    if (len) {
      walker.x += (mx / len) * ROOM_SPEED * dt;
      walker.y += (my / len) * ROOM_SPEED * dt;
      if (mx) walker.face = Math.sign(mx);
    }
    for (const p of r.props) pushOutRect(walker, p, PLAYER_RADIUS);
    const b = r.bounds;
    walker.x = Math.max(b.left, Math.min(b.right, walker.x));
    walker.y = Math.max(b.top, Math.min(b.bottom, walker.y));
    for (const d of r.doors) {
      if (inBox(walker, d.box)) {
        d.go();
        return;
      }
    }
    const was = walker.near;
    walker.near = talk ? talk.s : r.nearOf();
    nearT = walker.near === was ? nearT + dt : 0;
    updateRoomCam(dt);
    roomClock += dt;
    updateRoomPet(dt);
    if (talk) updateTalk(dt);
    if (r.life) r.life(dt);
    if (talk) {
      if (mouse.clicked) advanceTalk();
    } else if (walker.near && pressed(roomToScreen(r.npcBox(walker.near)))) useNpc(walker.near);
  }

  // An NPC says one of their lines (never the same twice running).
  // ---- talking to people
  // Close to someone with something to say (`lines`), a small bubble of dots hangs
  // over them. INTERACT opens the dialogue box: their portrait, their name and
  // their words, typed out to a babble in their own voice. INTERACT or a click
  // finishes a line, then turns the page; Esc or walking off ends it.
  // A page is { text, face, name, color, voice, who }. A shopkeeper (hasPanel)
  // says a line the first time in a visit, and his panel opens after it.
  function linePage(s) {
    const r = ROOMS[state];
    const said = r.greeting && r.greeting(s);
    const lines = r.lines[s.key].filter((l) => l !== lastLine[s.key]);
    const text = said || lines[Math.floor(Math.random() * lines.length)];
    lastLine[s.key] = text;
    return { text, ...faceOf(s) };
  }

  // Who shows in the box for an NPC. A table's speaker is one of its regulars.
  function faceOf(s) {
    const t = TAV_TABLES[TAV_TABLE_NPCS.indexOf(s)];
    if (t) return patronFace(t.seats[0] || t.seats[1]);
    const face = s.spr || { server: SPR.server, ...FOLK_FACES }[s.key] || SPR.folk[s.key];
    return { face, name: s.name, color: s.color, voice: VOICES[s.key] };
  }

  function patronFace(k) {
    const [name, color, voice] = PATRON_FACES[k];
    return { face: SPR.patrons[k], name, color, voice };
  }

  function startTalk(s, then = null) {
    const r = ROOMS[state];
    const pages = (talkMet.has(s.key) && r.story && r.story(s)) || [linePage(s)];
    talkMet.add(s.key);
    talk = { s, pages, i: 0, n: 0, hold: 0.15, age: 0, then, x: walker.x, y: walker.y };
    walker.near = s;
    tone('triangle', 420, 640, 0.07, 0.03);
    if (r.onPage) r.onPage(talk);
  }

  const talkTyping = () => talk.n < talk.pages[talk.i].text.length;

  function updateTalk(dt) {
    talk.age += dt;
    if (Math.hypot(walker.x - talk.x, walker.y - talk.y) > TALK_LEASH) {
      endTalk();
      return;
    }
    const p = talk.pages[talk.i];
    talk.hold -= dt;
    while (talk.hold <= 0 && talkTyping()) {
      const ch = p.text[talk.n++];
      talk.hold += '.!'.includes(ch) ? TALK_PAUSE : 1 / TALK_SPEED;
      if (/[A-Z0-9]/.test(ch) && talk.n % 2) babble(p.voice, ch);
    }
  }

  // The next page, or the end; a line still typing is finished first.
  function advanceTalk() {
    if (talkTyping()) {
      talk.n = talk.pages[talk.i].text.length;
      return;
    }
    if (talk.i + 1 >= talk.pages.length) {
      const then = talk.then;
      endTalk();
      if (then) then();
      return;
    }
    talk.i++;
    talk.n = 0;
    talk.hold = 0.12;
    tone('triangle', 520, 600, 0.04, 0.02);
    if (ROOMS[state].onPage) ROOMS[state].onPage(talk);
  }

  function endTalk() {
    const t = talk;
    talk = null;
    if (t && ROOMS[state].onTalkEnd) ROOMS[state].onTalkEnd(t);
  }

  // One syllable of a voice: a buzz through two filters set to a vowel's formants.
  // The vowel and a small change of pitch come from the letter, so a line always
  // sounds the same.
  function babble(pitch, ch) {
    if (!actx || !master || muted || volume === 0) return;
    const c = ch.charCodeAt(0);
    const [f1, f2] = [[750, 1250], [500, 1900], [320, 2200], [480, 900], [340, 800]][c % 5];
    const t = actx.currentTime;
    const osc = actx.createOscillator();
    const amp = actx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(pitch * (1 + ((c * 7) % 11 - 5) * 0.025), t);
    osc.frequency.linearRampToValueAtTime(pitch * 0.94, t + 0.08);
    for (const f of [f1, f2]) {
      const b = actx.createBiquadFilter();
      b.type = 'bandpass';
      b.frequency.value = f;
      b.Q.value = 5;
      osc.connect(b);
      b.connect(amp);
    }
    amp.gain.setValueAtTime(0.0001, t);
    amp.gain.linearRampToValueAtTime(TALK_VOL, t + 0.012);
    amp.gain.exponentialRampToValueAtTime(0.0005, t + 0.085);
    amp.connect(master);
    osc.start(t);
    osc.stop(t + 0.09);
  }

  // INTERACT or a click at an NPC: the room's use() if it has one, else their panel.
  function useNpc(n) {
    const r = ROOMS[state];
    const panel = r.hasPanel(n) ? () => openRoomPanel(n.key) : null;
    if (r.lines[n.key] && !(panel && talkMet.has(n.key))) startTalk(n, panel);
    else if (panel) panel();
  }

  // A fade to black and back, for going through a door: then() runs at the darkest
  // point. Nothing updates while it darkens, so a door can't be taken twice.
  const FADE_TIME = 0.25;
  let fade = null; // { t, out, then }
  function fadeTo(then) {
    if (fade) return;
    fade = { t: 0, out: true, then };
  }
  // Advances the fade; true while the screen is darkening (the frame is skipped).
  function updateFade(dt) {
    if (!fade) return false;
    fade.t += dt;
    if (fade.out && fade.t >= FADE_TIME) {
      const then = fade.then;
      fade = { t: 0, out: false };
      then();
    } else if (!fade.out && fade.t >= FADE_TIME) {
      fade = null;
    }
    return !!(fade && fade.out);
  }
  function drawFade() {
    if (!fade) return;
    // An iris that closes on the middle of the screen and opens again.
    const a = Math.max(0, Math.min(1, fade.out ? fade.t / FADE_TIME : 1 - fade.t / FADE_TIME));
    const r = (1 - easeOut(a)) * 200;
    const g = ctx.createRadialGradient(W / 2, H / 2, r, W / 2, H / 2, r + 34);
    g.addColorStop(0, 'rgba(8,6,16,' + Math.max(0, a * 1.4 - 0.4).toFixed(3) + ')');
    g.addColorStop(1, 'rgba(8,6,16,1)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }

  function openRoomPanel(key, sel) {
    roomPanel = key;
    ROOMS[state].panel.open(key, sel);
  }

  // The room and what hangs in it (labels, the dots, the prompt) are drawn in
  // room coordinates, moved by the view; the panel and the HUD are on the screen.
  function drawRoom() {
    const r = ROOMS[state];
    ctx.save();
    ctx.translate(-Math.round(roomCam.x), -Math.round(roomCam.y));
    r.draw();
    ctx.restore();
    ctx = GFX.ui; // the rest is over the light, and finer
    ctx.save();
    ctx.translate(-roomCam.x, -roomCam.y);
    if (!roomPanel) {
      if (r.drawLabels) r.drawLabels();
      if (walker.near && !talk) {
        if (r.lines[walker.near.key]) drawDots(walker.near);
        drawRoomPrompt();
      }
    }
    ctx.restore();
    if (roomPanel) {
      dim(0.6);
      r.panel.draw();
      return;
    }
    if (r.drawHud) r.drawHud();
    if (talk) drawTalk();
  }

  // INTERACT: talk to the NPC the hero is standing at.
  function roomInteract() {
    if (roomPanel) return;
    if (talk) advanceTalk();
    else if (walker.near) useNpc(walker.near);
  }

  // Esc: close the open panel, or leave the room.
  function roomEscape() {
    const r = ROOMS[state];
    if (roomPanel) r.panel.close();
    else if (talk) endTalk();
    else r.leave();
  }

  function updateRoomPet(dt) {
    if (roomPet.key !== petKey) {
      roomPet.key = petKey;
      const from = petKey && ROOMS[state].petFrom ? ROOMS[state].petFrom(petKey) : null;
      if (from) {
        roomPet.x = from.x; // newly equipped: it flies out from the room's spot for it
        roomPet.y = from.y;
      }
    }
    if (!petKey) return;
    roomPet.t += dt;
    const tx = walker.x - walker.face * 11;
    const ty = walker.y - 17 + Math.sin(roomPet.t * 3) * 2;
    const k = 1 - Math.exp(-ROOM_PET_SPEED * dt);
    if (Math.abs(tx - roomPet.x) > 0.5) roomPet.face = tx > roomPet.x ? 1 : -1;
    roomPet.x += (tx - roomPet.x) * k;
    roomPet.y += (ty - roomPet.y) * k;
  }

  function drawRoomPet() {
    if (!petKey || roomPet.key !== petKey) return;
    const spr = PETS[petKey].spr[Math.floor(roomPet.t * 8) % 2];
    drawShadow(roomPet.x, walker.y + 3, 3);
    drawSprite(spr, Math.round(roomPet.x - spr.width / 2), Math.round(roomPet.y - spr.height / 2), roomPet.face < 0);
  }

  // The hero walks with the equipped weapon held low, pointing the way he faces.
  function drawWalker() {
    const x = walker.x;
    const py = walker.y - 3; // as player.y
    const flip = walker.face < 0;
    let legs = 0;
    let bob;
    if (walker.moving) {
      const f = Math.floor(walker.t * 10) % 4;
      legs = [1, 0, 2, 0][f];
      bob = f % 2;
    } else {
      bob = Math.floor(walker.t * 2) % 2;
    }
    drawShadow(x, py + 5, 9);
    drawHero(heroKey, x, py, legs, bob, flip);
    const gun = WEAPONS[weaponKey].spr;
    drawSprite(gun, flip ? x + 2 - gun.width : x - 2, py - 2 + bob, flip);
  }

  function drawRoomPrompt() {
    const key = actionKey('interact');
    const verb = walker.near.verb || 'TALK';
    const kw = textWidth(key) + 6;
    const tw = kw + 5 + textWidth(verb);
    const vx = roomCam.x;
    const x = Math.max(vx + 6, Math.min(vx + W - 6 - tw, walker.x - tw / 2));
    const y = walker.y + 9 + Math.sin(clock * 4) * 0.7;
    drawPlate(x - 4, y - 4, tw + 9, 14);
    drawKeyCap(x, y - 1.5, kw, key);
    drawTextShadow(ctx, verb, x + kw + 5, y + 0.5, walker.near.color);
  }

  // The bubble over someone with something to say: three dots, bobbing in turn.
  function drawDots(s) {
    const pop = easeOut(Math.min(1, nearT / 0.18));
    const w = 19 * pop;
    const h = 10 * pop;
    const x = Math.max(roomCam.x + 12, Math.min(roomCam.x + W - 12, s.x));
    const y = Math.max(roomCam.y + 8, (s.bubbleY !== undefined ? s.bubbleY : ROOMS[state].bubbleY) + 5);
    const shape = (o) => {
      rounded(x - w / 2 - o, y - h / 2 - o, w + o * 2, h + o * 2, 4 + o);
      ctx.moveTo(x - 2.5 - o, y + h / 2 - 0.4);
      ctx.lineTo(x, y + h / 2 + 3 + o * 1.4);
      ctx.lineTo(x + 2.5 + o, y + h / 2 - 0.4);
    };
    ctx.globalAlpha = pop;
    shape(0.8);
    ctx.fillStyle = 'rgba(16,14,32,0.75)';
    ctx.fill();
    shape(0);
    ctx.fillStyle = '#fbf6ea';
    ctx.fill();
    ctx.fillStyle = '#3a3358';
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.arc(x + (i - 1) * 4.6 * pop, y - Math.max(0, Math.sin(clock * 5 - i * 0.9)) * 1.6, 1.25, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  // The dialogue box, along the bottom of the screen.
  function drawTalk() {
    const p = talk.pages[talk.i];
    const k = easeOut(Math.min(1, talk.age / 0.22));
    const { x, w, h } = TALK_BOX;
    const y = TALK_BOX.y + (1 - k) * 24;
    const typing = talkTyping();
    ctx.globalAlpha = k;
    drawPanel(x, y, w, h, '#1a1c38', p.color);
    // The portrait: head and shoulders at 3x, the mouth moving while they speak.
    drawPanel(x + 4, y + 4, 46, 38, '#121429', '#3c4270');
    const g = ctx.createRadialGradient(x + 27, y + 24, 2, x + 27, y + 24, 26);
    g.addColorStop(0, p.color + '50');
    g.addColorStop(1, p.color + '00');
    ctx.fillStyle = g;
    ctx.fillRect(x + 5, y + 5, 44, 36);
    const speak = typing && talk.hold < 0.1 && Math.floor(talk.age * 9) % 2;
    const img = Array.isArray(p.face) ? p.face[speak ? 1 : 0] : p.face;
    const nod = speak ? 0.6 : 0;
    ctx.save();
    ctx.beginPath();
    ctx.rect(x + 5, y + 5, 44, 36);
    ctx.clip();
    ctx.drawImage(img, 0, 0, 14, 12, x + 6, y + 6 - nod, 42, 36);
    ctx.restore();
    drawTextShadow(ctx, p.name, x + 57, y + 6, mixHex(p.color, '#ffffff', 0.2));
    // The whole line is laid out first, then uncovered letter by letter.
    let left = talk.n;
    wrapText(p.text, TALK_COLS).forEach((line, i) => {
      const n = Math.min(left, line.length);
      left -= line.length + 1; // the space the line broke at
      if (n <= 0) return;
      ctx.save();
      ctx.beginPath();
      ctx.rect(x + 54, y + 13, 3 + n * 4 * TALK_SCALE, 30);
      ctx.clip();
      drawTextShadow(ctx, line, x + 57, y + 16 + i * 9, '#f4f0ff', TALK_SCALE);
      ctx.restore();
    });
    if (!typing) {
      // What INTERACT does now.
      const last = talk.i + 1 >= talk.pages.length;
      const verb = !last ? 'NEXT' : talk.then ? talk.s.verb || 'SHOP' : 'CLOSE';
      const key = actionKey('interact');
      const kw = textWidth(key) + 5;
      const vx = x + w - 7 - textWidth(verb);
      const by = y + h - 10 + Math.sin(clock * 5) * 0.5;
      drawKeyCap(vx - 4 - kw, by - 2, kw, key);
      drawTextShadow(ctx, verb, vx, by, DIM);
    }
    ctx.globalAlpha = 1;
  }

  function wrapText(text, cols) {
    const out = [''];
    for (const word of text.split(' ')) {
      const i = out.length - 1;
      if (out[i] && out[i].length + 1 + word.length > cols) out.push(word);
      else out[i] += (out[i] ? ' ' : '') + word;
    }
    return out;
  }

  // -------------------------------------------------------------- hideout
  // The shop is a room: an underground bunker the hero walks around in, with
  // three sellers along the back wall. Walking into a seller's zone and pressing
  // INTERACT (or clicking the seller) opens their panel over the room.
  const HIDE_WALL = 60; // y where the back wall meets the floor
  const HIDE_COUNTER_Y = 74; // top of every counter; its front ends 18px lower
  const HIDE_SELLER_Y = 78; // sellers' feet, hidden behind their counters
  const HIDE_FLOOR = 98; // the highest the hero's feet go: just in front of the counters
  const HIDE_BOTTOM = 262; // the lowest
  const HIDE_SIZE = { w: 480, h: 270 }; // bigger than the screen: the view follows the hero
  const HIDE_EXIT = { x: 10, y: 92, w: 26, h: 14 }; // the foot of the ladder: stepping on it leaves
  const HIDE_START = { x: 23, y: 124 }; // where the hero stands after climbing down
  const SELLERS = [
    { key: 'gunsmith', name: 'GUNSMITH', job: 'WEAPONS FOR GOLD', sign: 'GUNS', x: 84, spr: SPR.gunsmith, color: PAL.o },
    { key: 'tinkerer', name: 'TINKERER', job: 'UPGRADES FOR GOLD', sign: 'UPGRADES', x: 172, spr: SPR.tinkerer, color: PAL.y },
    { key: 'keeper', name: 'PET KEEPER', job: 'PETS FOR GEMS', sign: 'PETS', x: 260, spr: SPR.keeper, color: PAL.v },
  ];
  // Cages on the keeper's shelf, one per pet in PET_ORDER (drawCages).
  const HIDE_CAGES = [228, 245, 262, 279].map((x) => ({ x, y: 34 }));
  // Things on the floor the hero walks round: a footprint the hero can't enter,
  // and art (built below) drawn with its bottom on the footprint's bottom.
  const HIDE_PROPS = [
    { kind: 'armchair', x: 92, y: 138, w: 22, h: 10 },
    { kind: 'table', x: 118, y: 148, w: 14, h: 6 },
    { kind: 'firepit', x: 169, y: 140, w: 30, h: 10 },
    { kind: 'firewood', x: 212, y: 152, w: 20, h: 8 },
    { kind: 'trophies', x: 250, y: 138, w: 60, h: 8 },
    { kind: 'crates', x: 14, y: 158, w: 30, h: 12 },
    { kind: 'barrel', x: 48, y: 164, w: 14, h: 6 },
    { kind: 'gold', x: 328, y: 96, w: 44, h: 10 },
    { kind: 'bunk', x: 402, y: 94, w: 72, h: 16 },
    { kind: 'pool', x: 30, y: 200, w: 84, h: 40 },
    { kind: 'workbench', x: 220, y: 222, w: 60, h: 8 },
    { kind: 'sacks', x: 392, y: 240, w: 24, h: 8 },
    { kind: 'crates', x: 420, y: 232, w: 30, h: 12 },
    { kind: 'barrel', x: 454, y: 240, w: 14, h: 6 },
    { kind: 'lamp', x: 466, y: 220, w: 8, h: 4 },
  ];
  const HIDE_RUG = { x: 76, y: 122, w: 80, h: 44 }; // painted on the floor; walkable
  const HIDE_FIRE = { x: 184, y: 142 }; // the fire's heart, for its light
  // Where the top-left of a prop's art lands: its bottom on the footprint's, centred on it.
  function propTop(p) {
    return { x: Math.round(p.x + (p.w - p.img.width) / 2), y: p.y + p.h - p.img.height };
  }
  let hideFrom = 'tavern'; // the screen leaving returns to
  let hideShortcut = false; // opened on a panel from the character screen: closing it goes back there

  // What each seller says when the hero walks up to them (one line at random, never
  // the same twice running). Only characters the 3x5 font has: no commas or question marks.
  const SELLER_LINES = {
    gunsmith: ['NEED FIREPOWER', 'LOCKED AND LOADED.', 'BUGS HATE THIS ONE.', 'NO REFUNDS. EVER.'],
    tinkerer: ['BRING IT HERE!', 'I CAN MAKE IT BETTER.', 'MIND THE SPARKS!', 'ONE MORE BOLT...'],
    keeper: ['ADOPT A BUDDY!', 'THEY DONT BITE. MOSTLY.', 'SHH. THEY ARE NAPPING.', 'FRESH FROM THE SWAMP.'],
  };
  const HAMMER_GAP = 0.9; // the tinkerer strikes the anvil this often
  const FEED_GAP = 4.5; // the keeper tosses a seed into a cage this often
  const SEED_TIME = 0.6; // a seed's flight
  const POLISH_GAP = 6; // the gunsmith polishes, then holds the gun up for its last 1.2 s
  const hideFx = { sparks: [], seeds: [], embers: [], puffs: [], shake: HIDE_CAGES.map(() => 0), strike: 0, feed: 0, drips: [], snore: 0 };

  // The room, built once: the back layer (wall, floor, beams and what hangs on the
  // stalls' walls) goes under the sellers, the front layer (the counters and what
  // stands on them) over them. Props get their own images for the depth sort.
  const hideBack = document.createElement('canvas');
  const hideFront = document.createElement('canvas');
  // The string lights: a wire sagging 2px between the posts, a bulb every 7px.
  const HIDE_BULB_WIRE = [];
  const HIDE_BULBS = [];
  {
    const anchors = [0, 43, 131, 219, 307, 395, HIDE_SIZE.w];
    for (let j = 0; j + 1 < anchors.length; j++) {
      const a = anchors[j];
      const b = anchors[j + 1];
      for (let x = a; x < b; x++) HIDE_BULB_WIRE.push([x, 12 + Math.round(Math.sin((Math.PI * (x - a)) / (b - a)) * 2)]);
    }
    const colors = [PAL.y, PAL.o, PAL.r, PAL.v, PAL.g];
    for (let x = 4; x < HIDE_SIZE.w; x += 7) {
      const w = HIDE_BULB_WIRE[x];
      HIDE_BULBS.push({ x, y: w[1] + 1, color: colors[HIDE_BULBS.length % colors.length] });
    }
  }
  // The stalls' emblems on their counter banners (7x5): crossed guns, a gear, a paw.
  const HIDE_EMBLEMS = [
    ['y.....y', '.y...y.', '..y.y..', '.y.y.y.', 'y.....y'],
    ['..y.y..', '.yyyyy.', 'yyy.yyy', '.yyyyy.', '..y.y..'],
    ['.y.y.y.', '.......', '..yyy..', '.yyyyy.', '.yyyyy.'],
  ];
  // Shadow round the room's edges, in four soft steps (lighter at the top, where the wall is).
  const hideShade = (() => {
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    const g = c.getContext('2d');
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const d = Math.min(x, W - 1 - x, H - 1 - y, y + 20);
        const k = Math.max(0, 1 - d / 52);
        const level = Math.floor(k * k * 4) / 4;
        if (!level) continue;
        g.fillStyle = 'rgba(8,6,14,' + (level * 0.5).toFixed(3) + ')';
        g.fillRect(x, y, 1, 1);
      }
    }
    return c;
  })();
  // The fire's light: a dithered amber pool in three rings, brightest at the middle.
  const FIRE_LIGHT_R = 62;
  const fireLight = (() => {
    const c = document.createElement('canvas');
    c.width = c.height = FIRE_LIGHT_R * 2 + 1;
    const g = c.getContext('2d');
    for (let dy = -FIRE_LIGHT_R; dy <= FIRE_LIGHT_R; dy++) {
      for (let dx = -FIRE_LIGHT_R; dx <= FIRE_LIGHT_R; dx++) {
        const d = Math.hypot(dx, dy * 1.3);
        if (d >= FIRE_LIGHT_R) continue;
        const a = d < 22 ? 0.16 : d < 42 ? 0.1 : 0.05;
        if (d >= 22 && (dx + dy) % 2 !== 0) continue;
        g.fillStyle = 'rgba(255,160,80,' + a + ')';
        g.fillRect(dx + FIRE_LIGHT_R, dy + FIRE_LIGHT_R, 1, 1);
      }
    }
    return c;
  })();
  // A lantern's pool of light: a dithered disc, brighter in the middle.
  const HIDE_GLOW_R = 26;
  const hideGlow = (() => {
    const c = document.createElement('canvas');
    c.width = c.height = HIDE_GLOW_R * 2 + 1;
    const g = c.getContext('2d');
    for (let dy = -HIDE_GLOW_R; dy <= HIDE_GLOW_R; dy++) {
      for (let dx = -HIDE_GLOW_R; dx <= HIDE_GLOW_R; dx++) {
        const d = Math.hypot(dx, dy);
        if (d >= HIDE_GLOW_R || (dx + dy) % 2 !== 0) continue;
        g.fillStyle = d < 14 ? 'rgba(255,205,117,0.12)' : 'rgba(255,205,117,0.06)';
        g.fillRect(dx + HIDE_GLOW_R, dy + HIDE_GLOW_R, 1, 1);
      }
    }
    return c;
  })();
  const HIDE_LANTERNS = [43, 131, 219, 307, 395]; // x of each lantern (a post's x + 3); the flame is at y 19-24
  // A cage, 13x16, in layers so a pet can sit inside: the back (the ring on top, the
  // frame and the dark inside), then the bars over it, closed or with the door open.
  const cageImg = (bars) => {
    const c = document.createElement('canvas');
    c.width = 13;
    c.height = 16;
    const g = c.getContext('2d');
    const box = (x, y, w, h, col) => {
      g.fillStyle = col;
      g.fillRect(x, y, w, h);
    };
    if (bars === 'back') {
      box(5, 0, 3, 2, PAL.d);
      box(0, 2, 13, 14, PAL.k);
      box(1, 3, 11, 12, '#241a14');
      box(1, 3, 11, 2, PAL.d);
    } else {
      // Closed: four bars. Open: the door's two middle bars swung away, a gap left.
      for (let x = 2; x < 12; x += 3) if (bars === 'closed' || x === 2 || x === 11) box(x, 5, 1, 10, PAL.l);
      if (bars === 'open') box(4, 14, 6, 1, PAL.d); // the door, dropped open at the bottom
    }
    return c;
  };
  const CAGE = { back: cageImg('back'), closed: cageImg('closed'), open: cageImg('open') };
  // The hideout's nooks past the stalls: the banker's vault in the back wall (its
  // door ajar on piles of gold, more gold on the floor the fuller the wallet), a
  // bunk where a hunter sleeps, an underground spring lit by glowing mushrooms that
  // drips now and then, a workbench under a lamp, and a storage corner.
  const HIDE_VAULT = { x: 350, y: 35, r: 17 };
  const HIDE_POOL = { x: 30, y: 200, w: 84, h: 40 };
  const HIDE_SHROOMS = [[24, 198], [27, 201], [120, 208], [117, 211], [36, 246], [40, 248], [104, 246], [126, 238], [12, 228], [150, 252], [468, 196], [472, 200], [300, 196]];
  const DRIP_EVERY = 1.6; // a drop falls into the spring about this often
  const SNORE_GAP = 3.2; // the sleeper snores this often
  const shroomGlow = (() => {
    const c = document.createElement('canvas');
    c.width = c.height = 21;
    const g = c.getContext('2d');
    for (let dy = -10; dy <= 10; dy++) {
      for (let dx = -10; dx <= 10; dx++) {
        const d = Math.hypot(dx, dy);
        if (d >= 10 || (dx + dy) % 2 !== 0) continue;
        g.fillStyle = d < 5 ? 'rgba(94,224,208,0.22)' : 'rgba(94,224,208,0.1)';
        g.fillRect(dx + 10, dy + 10, 1, 1);
      }
    }
    return c;
  })();

  // The back layer's part of the nooks: the vault door, the spring and the mushrooms.
  function buildHideNooks(g) {
    const box = (x, y, w, h, c) => {
      g.fillStyle = c;
      g.fillRect(x, y, w, h);
    };
    const v = HIDE_VAULT;
    // A steel frame with rivets, the round dark doorway, gold heaped inside it.
    box(v.x - 24, 13, 48, 46, PAL.k);
    box(v.x - 23, 14, 46, 44, '#4a4a5a');
    box(v.x - 23, 14, 46, 1, '#6a6a7a');
    for (const [rx, ry] of [[-20, 17], [18, 17], [-20, 53], [18, 53]]) box(v.x + rx, ry, 2, 2, '#8a8a9a');
    for (let dy = -v.r - 1; dy <= v.r + 1; dy++) {
      const hw = Math.floor(Math.sqrt((v.r + 1) * (v.r + 1) - dy * dy));
      box(v.x - hw, v.y + dy, hw * 2 + 1, 1, PAL.k);
    }
    for (let dy = -v.r; dy <= v.r; dy++) {
      const hw = Math.floor(Math.sqrt(v.r * v.r - dy * dy));
      box(v.x - hw, v.y + dy, hw * 2 + 1, 1, dy < -8 ? '#2a2630' : '#1e1a22');
      // The gold: one heap, highest in the middle, with coins glinting in it.
      for (let x = v.x - hw; x <= v.x + hw; x++) {
        const top = 1 + Math.abs(x - v.x) * 0.55 + (x % 3 === 0 ? 1 : 0);
        if (dy >= top) box(x, v.y + dy, 1, 1, dy - top < 1 ? PAL.w : (x * 3 + dy * 5) % 7 < 2 ? PAL.o : PAL.y);
      }
    }
    for (let x = v.x - 12; x <= v.x + 12; x += 4) box(x, v.y - v.r + 3, 1, 10, '#4a4a5a'); // racks at the back
    box(v.x - 13, v.y - v.r + 13, 27, 1, '#4a4a5a');
    // The door, swung open to the right: a thick slab with its wheel.
    box(v.x + 22, 14, 10, 44, PAL.k);
    box(v.x + 23, 15, 8, 42, '#6a6a7a');
    box(v.x + 23, 15, 1, 42, '#8a8a9a');
    box(v.x + 25, 31, 5, 7, PAL.k);
    box(v.x + 26, 32, 3, 5, PAL.y);
    // The spring: a ring of stones round dark water.
    const p = HIDE_POOL;
    const cx = p.x + p.w / 2;
    const cy = p.y + p.h / 2;
    for (let y = p.y - 3; y < p.y + p.h + 3; y++) {
      for (let x = p.x - 3; x < p.x + p.w + 3; x++) {
        const d = Math.hypot((x - cx) / (p.w / 2), (y - cy) / (p.h / 2));
        if (d < 0.86) box(x, y, 1, 1, d < 0.5 ? '#1e3a4a' : d < 0.72 ? '#1a3240' : '#152a36');
        else if (d < 1.06) box(x, y, 1, 1, ((x >> 2) + (y >> 1)) % 3 ? '#5a5a66' : '#6e6e7a');
        else if (d < 1.12) box(x, y, 1, 1, '#3a2a20');
      }
    }
    // Glowing mushrooms: a pale stalk and a teal cap (their glow pulses: drawShrooms).
    for (const [x, y] of HIDE_SHROOMS) {
      box(x, y - 2, 1, 3, '#d8d0c0');
      box(x - 1, y - 4, 3, 2, '#2a9a8a');
      box(x - 1, y - 4, 3, 1, '#5ee0d0');
    }
  }

  // The spring's live part, on the floor: falling drops and their rings.
  function drawSpring() {
    for (const d of hideFx.drips) {
      if (d.t < 0) {
        ctx.fillStyle = '#8ad0e0';
        ctx.fillRect(d.x, Math.round(d.y + d.t * 60), 1, 2);
      } else {
        const r = 1 + d.t * 10;
        ctx.globalAlpha = Math.max(0, 1 - d.t / 0.8);
        ctx.fillStyle = '#6ab0c8';
        for (let a = 0; a < 12; a++) ctx.fillRect(Math.round(d.x + Math.cos((a / 12) * Math.PI * 2) * r * 1.6), Math.round(d.y + Math.sin((a / 12) * Math.PI * 2) * r * 0.7), 1, 1);
        ctx.globalAlpha = 1;
      }
    }
    // A glint drifting on the water.
    const p = HIDE_POOL;
    const gx = p.x + p.w / 2 + Math.round(Math.sin(roomClock * 0.7) * 14);
    ctx.fillStyle = 'rgba(160,220,240,0.5)';
    ctx.fillRect(gx, p.y + p.h / 2 - 3, 5, 1);
    ctx.fillRect(gx + 7, p.y + p.h / 2 + 4, 3, 1);
  }

  // The mushrooms' glow, pulsing each on its own, over the shade.
  function drawShrooms() {
    HIDE_SHROOMS.forEach(([x, y], i) => {
      ctx.globalAlpha = 0.6 + 0.4 * Math.sin(roomClock * 1.3 + i * 1.7);
      if (!GFX.on) ctx.drawImage(shroomGlow, x - 10, y - 13);
      ctx.fillStyle = '#5ee0d0';
      ctx.fillRect(x - 1, y - 4, 3, 1);
    });
    ctx.globalAlpha = 1;
  }

  // The gold in front of the vault: a pile for every digit of the wallet, up to six.
  function drawGoldPiles(p) {
    const n = Math.max(1, Math.min(6, String(Math.floor(wallet)).length));
    for (let i = 0; i < n; i++) {
      const x = p.x + 4 + ((i * 7) % (p.w - 8));
      const base = p.y + p.h - 1 - (i % 2) * 3;
      const h = 3 + ((i * 5) % 4);
      for (let r = 0; r < h; r++) {
        const hw = h - r;
        ctx.fillStyle = PAL.k;
        ctx.fillRect(x - hw - 1, base - r, hw * 2 + 3, 1);
        ctx.fillStyle = r % 2 ? PAL.o : PAL.y;
        ctx.fillRect(x - hw, base - r, hw * 2 + 1, 1);
      }
      ctx.fillStyle = PAL.k;
      ctx.fillRect(x - 1, base - h - 1, 3, 1);
    }
    // A coin stack and a glint.
    ctx.fillStyle = PAL.k;
    ctx.fillRect(p.x + p.w - 8, p.y + p.h - 8, 7, 8);
    for (let y = 0; y < 3; y++) {
      ctx.fillStyle = y % 2 ? PAL.o : PAL.y;
      ctx.fillRect(p.x + p.w - 7, p.y + p.h - 7 + y * 2, 5, 2);
    }
  }

  // Glints in the vault's gold and on the floor piles, now and then.
  function drawVaultGlints() {
    const v = HIDE_VAULT;
    for (let i = 0; i < 3; i++) {
      const ph = (roomClock * 0.5 + i * 0.41) % 1;
      if (ph > 0.15) continue;
      const x = v.x - 10 + ((i * 9 + Math.floor(roomClock * 0.5 + i * 0.41) * 7) % 20);
      const y = v.y + 8 + (i % 2) * 4;
      ctx.fillStyle = PAL.w;
      ctx.fillRect(x, y, 1, 1);
      if (ph < 0.08) {
        ctx.fillRect(x - 1, y, 3, 1);
        ctx.fillRect(x, y - 1, 1, 3);
      }
    }
  }

  // The sleeper in the lower bunk: his head on the pillow, the blanket rising and
  // falling, and Zs floating up.
  function drawSleeper(t) {
    const breathe = Math.floor(roomClock * 0.8) % 2;
    ctx.fillStyle = PAL.k;
    ctx.fillRect(t.x + 6, t.y + 22, 9, 8);
    ctx.fillStyle = PAL.G;
    ctx.fillRect(t.x + 7, t.y + 23, 7, 3);
    ctx.fillStyle = PAL.s;
    ctx.fillRect(t.x + 7, t.y + 26, 7, 3);
    ctx.fillStyle = PAL.k;
    ctx.fillRect(t.x + 9, t.y + 27, 2, 1); // a shut eye
    ctx.fillStyle = PAL.k;
    ctx.fillRect(t.x + 15, t.y + 25 - breathe, 50, 6 + breathe);
    ctx.fillStyle = PAL.r;
    ctx.fillRect(t.x + 16, t.y + 26 - breathe, 48, 4 + breathe);
    ctx.fillStyle = PAL.p;
    for (let x = t.x + 20; x < t.x + 64; x += 8) ctx.fillRect(x, t.y + 26 - breathe, 1, 4 + breathe);
    for (let i = 0; i < 3; i++) {
      const ph = (roomClock * 0.6 + i / 3) % 1;
      ctx.globalAlpha = 1 - ph;
      drawText(ctx, 'Z', t.x + 14 + Math.round(ph * 8 + i * 2), t.y + 18 - Math.round(ph * 16), PAL.l);
    }
    ctx.globalAlpha = 1;
  }

  // The nooks' life: drops into the spring (a plink near it) and the snores.
  function nookLife(dt) {
    if (Math.random() < dt / DRIP_EVERY) {
      const p = HIDE_POOL;
      hideFx.drips.push({ x: Math.round(p.x + p.w * (0.3 + Math.random() * 0.4)), y: Math.round(p.y + p.h * (0.35 + Math.random() * 0.3)), t: -0.5 });
    }
    for (let i = hideFx.drips.length - 1; i >= 0; i--) {
      const d = hideFx.drips[i];
      const was = d.t;
      d.t += dt;
      if (was < 0 && d.t >= 0) {
        const near = tavNear(d.x, d.y, 160);
        if (near > 0) tone('sine', 1500, 800, 0.09, 0.03 * near);
      }
      if (d.t > 0.8) hideFx.drips.splice(i, 1);
    }
    const snore = Math.floor(roomClock / SNORE_GAP);
    if (snore !== hideFx.snore) {
      hideFx.snore = snore;
      const near = tavNear(440, 110, 150);
      if (near > 0) tone('sawtooth', 95, 70, 0.5, 0.012 * near);
    }
  }

  // The hideout's lights, for its shade.
  function hideLights() {
    return [
      ...HIDE_LANTERNS.map((x) => ({ x, y: 30, r: 80 })),
      { x: HIDE_FIRE.x, y: HIDE_FIRE.y, r: 120 },
      { x: 24, y: 50, r: 80 }, // daylight down the hatch
      { x: HIDE_VAULT.x, y: 64, r: 60 },
      { x: 250, y: 214, r: 80 }, // the workbench lamp
      { x: HIDE_POOL.x + HIDE_POOL.w / 2, y: HIDE_POOL.y + HIDE_POOL.h / 2, r: 92 },
      { x: 470, y: 214, r: 70 }, // the lantern by the stores
      { x: 160, y: 128, r: 80 }, // the stalls' counters
      { x: 260, y: 128, r: 80 },
    ];
  }
  let hideShadeRoom = null;

  (function buildHideout() {
    const W = HIDE_SIZE.w; // the room's size, not the screen's, in here
    const H = HIDE_SIZE.h;
    hideBack.width = hideFront.width = W;
    hideBack.height = hideFront.height = H;
    let g = hideBack.getContext('2d');
    const box = (x, y, w, h, c) => {
      g.fillStyle = c;
      g.fillRect(x, y, w, h);
    };
    // Packed earth, speckled.
    box(0, 0, W, HIDE_WALL, '#3a2a22');
    for (let i = 0; i < 260; i++) {
      box(Math.floor(Math.random() * W), Math.floor(Math.random() * HIDE_WALL), i % 7 ? 1 : 2, 1, i % 3 ? '#4a3428' : '#2c1f19');
    }
    // Planks along the lower wall.
    box(0, 43, W, 1, '#5e4232');
    for (let y = 44, row = 0; y < HIDE_WALL; y += 4, row++) {
      box(0, y, W, 4, row % 2 ? '#45301f' : '#4a3326');
      box(0, y + 3, W, 1, '#33241a');
      for (let x = (row % 2) * 12; x < W; x += 24) box(x, y, 1, 3, '#33241a');
    }
    // Roots dangling from the earth ceiling between the posts, and a tangle along the beam.
    for (const x0 of [34, 37, 52, 55, 113, 118, 124, 139, 143, 201, 207, 212, 297, 300, 315, 384, 388, 403, 420, 446, 461]) {
      let x = x0;
      const len = 6 + Math.floor(Math.random() * 11);
      for (let i = 0; i < len; i++) {
        if (Math.random() < 0.3) x += Math.random() < 0.5 ? -1 : 1;
        box(x, 12 + i, 1, 1, i === len - 1 ? '#7a5a40' : i % 3 ? '#5b4030' : '#4a3326');
      }
    }
    for (let x = 0; x < W; x += 2) if (Math.random() < 0.5) box(x, 12, 1, 1 + Math.floor(Math.random() * 3), '#5b4030');
    // Floorboards in 8px rows, with staggered seams and nails.
    for (let y = HIDE_WALL, row = 0; y < H; y += 8, row++) {
      box(0, y, W, 8, row % 2 ? '#5a4030' : '#553c2d');
      box(0, y + 7, W, 1, '#3a281d');
      for (let x = (row % 3) * 22 - 30; x < W; x += 66) {
        box(x, y, 1, 7, '#3a281d');
        box(x + 3, y + 3, 1, 1, '#8a6a50');
      }
    }
    box(0, HIDE_WALL, W, 2, 'rgba(0,0,0,0.35)');
    box(0, HIDE_WALL + 2, W, 2, 'rgba(0,0,0,0.18)');
    // The rug: a dark border, a lighter field with a diamond lattice, tassels at the ends.
    {
      const r = HIDE_RUG;
      box(r.x, r.y, r.w, r.h, '#4a161e');
      box(r.x + 2, r.y + 2, r.w - 4, r.h - 4, '#6e2630');
      box(r.x + 4, r.y + 4, r.w - 8, r.h - 8, '#8a3038');
      box(r.x + 5, r.y + 5, r.w - 10, 1, PAL.o);
      box(r.x + 5, r.y + r.h - 6, r.w - 10, 1, PAL.o);
      box(r.x + 5, r.y + 5, 1, r.h - 10, PAL.o);
      box(r.x + r.w - 6, r.y + 5, 1, r.h - 10, PAL.o);
      for (let y = r.y + 9; y < r.y + r.h - 8; y += 6) {
        for (let x = r.x + 9 + (((y - r.y) / 6) % 2) * 4; x < r.x + r.w - 8; x += 8) {
          box(x, y, 1, 1, PAL.y);
          box(x - 1, y + 1, 3, 1, '#a8484e');
          box(x, y + 2, 1, 1, PAL.y);
        }
      }
      for (let i = 0; i < 40; i++) box(r.x + 6 + Math.floor(Math.random() * (r.w - 12)), r.y + 6 + Math.floor(Math.random() * (r.h - 12)), 1, 1, '#9a4048');
      for (let y = r.y + 1; y < r.y + r.h - 1; y += 2) {
        box(r.x - 2, y, 2, 1, '#c8a06a');
        box(r.x + r.w, y, 2, 1, '#c8a06a');
      }
    }
    // Daylight falling through the hatch at the top of the ladder.
    for (let y = 0; y < 104; y++) {
      const s = Math.floor(y / 8);
      box(14 - s, y, 20 + s * 2, 1, 'rgba(255,240,200,0.07)');
    }
    // Posts and the crossbeam.
    const POSTS = [40, 128, 216, 304, 392];
    for (const x of POSTS) {
      box(x - 1, 0, 9, HIDE_WALL, PAL.k);
      box(x, 0, 7, HIDE_WALL, PAL.N);
      box(x + 1, 0, 2, HIDE_WALL, PAL.n);
    }
    box(0, 3, W, 9, PAL.k);
    box(0, 4, W, 7, PAL.N);
    box(0, 4, W, 2, PAL.n);
    // The string lights' wire, sagging between the posts (the bulbs twinkle: drawHideLights).
    for (const [x, y] of HIDE_BULB_WIRE) box(x, y, 1, 1, PAL.k);
    // A lantern on each post (its light and flame flicker: drawHideLanterns).
    for (const x of POSTS) {
      const lx = x + 3;
      box(lx, 11, 1, 7, PAL.D);
      box(lx - 2, 18, 5, 8, PAL.k);
      box(lx - 1, 19, 3, 6, PAL.y);
      box(lx - 1, 19, 3, 1, PAL.w);
    }
    // The ladder up the left wall.
    box(14, 0, 3, 100, PAL.k);
    box(29, 0, 3, 100, PAL.k);
    box(15, 0, 1, 100, PAL.n);
    box(30, 0, 1, 100, PAL.n);
    for (let y = 5; y < 98; y += 7) {
      box(17, y, 12, 2, PAL.n);
      box(17, y + 2, 12, 1, PAL.N);
    }
    // A sign over each stall.
    for (const s of SELLERS) {
      const tw = textWidth(s.sign) + 8;
      const sx = Math.round(s.x - tw / 2);
      box(sx, 15, tw, 10, PAL.k);
      box(sx + 1, 16, tw - 2, 8, '#9a7350');
      drawText(g, s.sign, s.x, 18, PAL.N, 1, 'center');
    }
    const [gs, ts, ks] = SELLERS.map((s) => s.x);
    // Gunsmith: an empty gun rack (a later branch hangs the weapons you own on it).
    box(gs - 26, 26, 52, 26, PAL.k);
    box(gs - 25, 27, 50, 24, PAL.N);
    for (let y = 33; y < 51; y += 6) box(gs - 25, y, 50, 1, '#3a281d');
    // (The pegs and the weapons on them are drawn every frame: drawRack.)
    // Tinkerer: a pegboard with a hammer, a wrench and a saw.
    box(ts - 26, 26, 52, 26, PAL.k);
    box(ts - 25, 27, 50, 24, PAL.D);
    for (let y = 29; y < 51; y += 4) for (let x = ts - 23; x < ts + 25; x += 4) box(x, y, 1, 1, PAL.k);
    box(ts - 18, 31, 2, 16, PAL.n);
    box(ts - 21, 30, 8, 4, PAL.d);
    box(ts - 21, 30, 8, 1, PAL.l);
    box(ts - 4, 31, 2, 16, PAL.l);
    box(ts - 6, 29, 6, 3, PAL.l);
    box(ts - 4, 29, 2, 2, PAL.D);
    box(ts + 6, 33, 13, 5, PAL.l);
    for (let x = ts + 6; x < ts + 19; x += 2) box(x, 38, 1, 1, PAL.l);
    box(ts + 18, 32, 5, 8, PAL.n);
    // A shelf of jars between the gunsmith and the tinkerer.
    box(111, 40, 15, 3, PAL.k);
    box(112, 40, 13, 1, PAL.n);
    [['#5fa36a', 112], [PAL.o, 116], [PAL.v, 120]].forEach(([c, x], i) => {
      const h = 5 + (i % 2);
      box(x, 40 - h, 5, h, PAL.k);
      box(x + 1, 41 - h, 3, h - 2, c);
      box(x + 1, 41 - h, 1, h - 2, 'rgba(255,255,255,0.35)');
      box(x, 39 - h, 5, 1, PAL.n);
    });
    // A shelf of books between the tinkerer and the keeper, one leaning.
    box(199, 42, 15, 3, PAL.k);
    box(200, 42, 13, 1, PAL.n);
    [PAL.r, PAL.b, PAL.g, PAL.y].forEach((c, i) => {
      const h = 6 + ((i * 2) % 3);
      box(200 + i * 3, 42 - h, 3, h, PAL.k);
      box(201 + i * 3, 43 - h, 1, h - 2, c);
    });
    for (let i = 0; i < 5; i++) box(213 - i, 36 + i, 1, 1, PAL.p);
    box(212, 41, 2, 1, PAL.k);
    // Dried herbs hanging from two posts: green sage and violet lavender.
    for (const [hx, a, b] of [[43, PAL.g, PAL.G], [307, PAL.v, PAL.p]]) {
      box(hx, 27, 1, 4, PAL.D);
      box(hx - 2, 31, 5, 2, PAL.y);
      for (let i = 0; i < 5; i++) box(hx - 2 + i, 33, 1, 4 + (i % 2) * 2, i % 2 ? a : b);
    }
    buildHideNooks(g);
    // Keeper: a shelf of cages.
    box(ks - 34, 48, 68, 4, PAL.k);
    box(ks - 33, 48, 66, 2, PAL.n);
    // (The cages themselves are drawn every frame, so they can rattle.)

    // Front layer: the counters, then what stands on them.
    g = hideFront.getContext('2d');
    for (const s of SELLERS) {
      const x0 = s.x - 35;
      box(x0, HIDE_COUNTER_Y, 70, 18, PAL.k);
      box(x0 + 1, HIDE_COUNTER_Y + 1, 68, 4, '#9a7350');
      box(x0 + 1, HIDE_COUNTER_Y + 1, 68, 1, '#b48a63');
      box(x0 + 1, HIDE_COUNTER_Y + 5, 68, 12, PAL.n);
      box(x0 + 1, HIDE_COUNTER_Y + 5, 68, 1, PAL.N);
      for (let x = x0 + 14; x < x0 + 68; x += 14) box(x, HIDE_COUNTER_Y + 6, 1, 11, PAL.N);
    }
    // A cloth banner with the stall's emblem on each counter.
    SELLERS.forEach((s, i) => {
      const bx = s.x - 8;
      const by = HIDE_COUNTER_Y + 5;
      box(bx, by, 16, 11, PAL.k);
      box(bx + 1, by, 14, 10, [PAL.r, PAL.b, PAL.G][i]);
      box(bx + 1, by, 14, 1, 'rgba(0,0,0,0.3)');
      box(bx + 7, by + 9, 2, 2, PAL.n); // a notch cut in the hem
      box(bx + 6, by + 10, 1, 1, PAL.k);
      box(bx + 9, by + 10, 1, 1, PAL.k);
      HIDE_EMBLEMS[i].forEach((row, y) => {
        for (let x = 0; x < row.length; x++) if (row[x] === 'y') box(bx + 4 + x, by + 2 + y, 1, 1, PAL.y);
      });
    });
    const [gx, tx, kx] = SELLERS.map((s) => s.x - 35);
    // Gunsmith: a box of ammo and a pistol.
    box(gx + 5, 69, 12, 6, PAL.k);
    box(gx + 6, 70, 10, 4, PAL.G);
    for (let x = gx + 7; x < gx + 16; x += 2) box(x, 68, 1, 2, PAL.y);
    g.drawImage(SPR.gun, gx + 48, 70);
    // Tinkerer: a vice and an anvil.
    box(tx + 6, 68, 8, 7, PAL.k);
    box(tx + 7, 69, 6, 5, PAL.b);
    box(tx + 5, 70, 10, 1, PAL.l);
    box(tx + 46, 67, 18, 4, PAL.k);
    box(tx + 47, 68, 16, 2, PAL.d);
    box(tx + 51, 71, 9, 4, PAL.k);
    box(tx + 52, 71, 7, 3, PAL.D);
    // Keeper: a sack of seed and a water bowl.
    box(kx + 6, 67, 10, 8, PAL.k);
    box(kx + 7, 68, 8, 6, '#c8a06a');
    box(kx + 9, 66, 4, 2, PAL.k);
    box(kx + 50, 71, 12, 4, PAL.k);
    box(kx + 51, 71, 10, 2, PAL.B);

    // Props.
    for (const p of HIDE_PROPS) buildHideProp(p);
  })();

  // Each prop's art, built once into p.img: its bottom row stands on the footprint's bottom.
  function buildHideProp(p) {
    if (p.kind === 'barrel') {
      p.img = SPR.barrel;
      return;
    }
    if (p.kind === 'gold' || p.kind === 'pool') return; // drawn live / on the floor
    const size = { armchair: [22, 26], table: [14, 24], firepit: [30, 34], firewood: [20, 14], crates: [30, 26], trophies: [60, 30], bunk: [72, 46], workbench: [60, 26], sacks: [24, 16], lamp: [8, 12] }[p.kind];
    p.img = document.createElement('canvas');
    p.img.width = size[0];
    p.img.height = size[1];
    const g = p.img.getContext('2d');
    const box = (x, y, w, h, c) => {
      g.fillStyle = c;
      g.fillRect(x, y, w, h);
    };
    if (p.kind === 'bunk') {
      // Two bunks on posts: the top one made up, the lower one slept in (drawSleeper).
      box(0, 0, 4, 46, PAL.k);
      box(68, 0, 4, 46, PAL.k);
      box(1, 0, 2, 46, PAL.n);
      box(69, 0, 2, 46, PAL.n);
      box(4, 8, 64, 6, PAL.k);
      box(4, 9, 64, 4, PAL.b);
      box(4, 9, 64, 1, PAL.B);
      box(5, 7, 12, 4, PAL.k);
      box(6, 7, 10, 3, PAL.w);
      box(0, 14, 72, 4, PAL.k);
      box(1, 15, 70, 2, '#9a7350');
      box(4, 30, 64, 6, PAL.k);
      box(4, 31, 64, 4, '#c8b89a');
      box(5, 29, 12, 4, PAL.k);
      box(6, 29, 10, 3, PAL.w);
      box(0, 36, 72, 4, PAL.k);
      box(1, 37, 70, 2, '#9a7350');
      box(10, 40, 8, 6, PAL.k); // boots by the bunk
      box(11, 41, 3, 4, PAL.N);
      box(15, 41, 2, 4, PAL.N);
      return;
    }
    if (p.kind === 'workbench') {
      // A workbench with a half-built gadget, screws, a saw, and a lamp on a bent arm.
      box(0, 10, 60, 7, PAL.k);
      box(1, 11, 58, 5, '#9a7350');
      box(1, 11, 58, 1, '#b48a63');
      box(1, 16, 58, 4, PAL.k);
      box(2, 16, 56, 3, PAL.N);
      box(2, 20, 4, 6, PAL.k);
      box(54, 20, 4, 6, PAL.k);
      box(8, 5, 12, 6, PAL.k); // the gadget: a box with a gear and a dial
      box(9, 6, 10, 4, PAL.d);
      box(11, 7, 3, 2, PAL.y);
      box(16, 7, 2, 2, PAL.r);
      box(24, 9, 1, 2, PAL.l);
      box(27, 9, 1, 2, PAL.l);
      box(30, 8, 10, 3, PAL.k); // a saw
      box(31, 9, 8, 1, PAL.l);
      box(39, 8, 3, 3, PAL.n);
      box(48, 2, 2, 9, PAL.k); // the lamp's arm and head
      box(49, 1, 6, 1, PAL.k);
      box(53, 1, 5, 4, PAL.k);
      box(54, 3, 3, 1, PAL.y);
      return;
    }
    if (p.kind === 'sacks') {
      for (const [x, c] of [[0, '#c8a06a'], [11, '#b8905a']]) {
        box(x, 3, 13, 13, PAL.k);
        box(x + 1, 4, 11, 11, c);
        box(x + 1, 4, 11, 1, '#e0c08a');
        box(x + 4, 1, 5, 3, PAL.k);
        box(x + 5, 2, 3, 1, c);
        box(x + 3, 9, 7, 1, PAL.n);
      }
      return;
    }
    if (p.kind === 'lamp') {
      box(1, 2, 6, 10, PAL.k);
      box(2, 4, 4, 6, PAL.y);
      box(3, 0, 2, 2, PAL.k);
      box(0, 11, 8, 1, PAL.k);
      return;
    }
    // Parts with a 1px outline: every outline first, then every fill, so they join cleanly.
    const parts = (list) => {
      for (const [x, y, w, h] of list) box(x - 1, y - 1, w + 2, h + 2, PAL.k);
      for (const [x, y, w, h, c, hi] of list) {
        box(x, y, w, h, c);
        if (hi) box(x, y, w, 1, hi);
      }
    };
    if (p.kind === 'armchair') {
      // Side on, facing right toward the fire: a tall back, a cushion, an arm roll, legs.
      parts([
        [2, 1, 5, 21, '#7a4a32', '#9a6244'],
        [6, 12, 15, 6, '#8a5438', '#a8704e'],
        [6, 18, 15, 3, '#5e3524'],
        [5, 9, 14, 3, '#6a3e2a', '#8a5438'],
        [17, 9, 3, 12, '#6a3e2a'],
        [3, 22, 2, 3, PAL.N],
        [18, 22, 2, 3, PAL.N],
      ]);
      // A knitted blanket thrown over the seat, hanging down the front, with a fringe.
      box(8, 10, 9, 13, PAL.k);
      for (let y = 11; y < 22; y++) box(9, y, 7, 1, y % 3 ? PAL.g : PAL.G);
      for (let x = 9; x < 16; x += 2) box(x, 22, 1, 2, PAL.y);
    } else if (p.kind === 'table') {
      // A round tabletop on one leg; two mugs and a candle on top.
      const top = [[3, 8], [1, 12], [0, 14], [1, 12], [3, 8]];
      top.forEach(([x, w], i) => box(x, 6 + i, w, 1, PAL.k));
      top.forEach(([x, w], i) => box(x + 1, 6 + i, w - 2, 1, i < 3 ? '#9a7350' : '#7a5a3e'));
      parts([[6, 11, 2, 10, PAL.N], [4, 21, 6, 2, PAL.N]]);
      for (const mx of [2, 6]) {
        box(mx, 3, 4, 5, PAL.k);
        box(mx + 1, 4, 2, 3, mx === 2 ? PAL.w : PAL.l);
        box(mx + 4, 4, 1, 2, PAL.k);
      }
      box(10, 2, 3, 6, PAL.k);
      box(11, 3, 1, 4, PAL.w);
      box(9, 7, 5, 1, PAL.d);
    } else if (p.kind === 'firepit') {
      // A tripod with a kettle over a ring of stones round crossed logs.
      const line = (x0, y0, x1, y1, c) => {
        const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
        for (let i = 0; i <= n; i++) box(Math.round(x0 + ((x1 - x0) * i) / n), Math.round(y0 + ((y1 - y0) * i) / n), 1, 1, c);
      };
      line(15, 1, 15, 22, PAL.D); // the back leg
      line(15, 3, 15, 9, PAL.d); // the chain
      parts([[10, 10, 11, 7, PAL.D, PAL.d], [13, 8, 5, 2, PAL.D], [21, 11, 3, 2, PAL.D]]);
      box(15, 7, 1, 1, PAL.l);
      box(12, 12, 1, 3, 'rgba(255,255,255,0.25)');
      // The pit: dark ash, two crossed logs, glowing coals.
      box(4, 23, 22, 9, '#2a1e1a');
      line(6, 29, 22, 25, PAL.n);
      line(7, 30, 23, 26, PAL.N);
      line(7, 25, 23, 29, PAL.n);
      line(8, 26, 24, 30, PAL.N);
      for (let i = 0; i < 10; i++) box(7 + Math.floor(Math.random() * 16), 25 + Math.floor(Math.random() * 6), 1, 1, i % 2 ? PAL.o : PAL.r);
      // Stones round it: an oval of lumps, lit on top.
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * Math.PI * 2;
        const sx = Math.round(15 + Math.cos(a) * 12) - 2;
        const sy = Math.round(28 + Math.sin(a) * 4) - 2;
        box(sx - 1, sy - 1, 6, 5, PAL.k);
        box(sx, sy, 4, 3, i % 3 ? PAL.d : '#6a7a90');
        box(sx, sy, 4, 1, PAL.l);
      }
      line(3, 33, 14, 3, PAL.D); // the front legs, over the stones
      line(27, 33, 16, 3, PAL.D);
    } else if (p.kind === 'trophies') {
      // A glass-fronted cabinet: a cornice, a row of five slots (the trophies and
      // their plaques are drawn live: drawTrophies), and two doors below.
      box(0, 0, 60, 30, PAL.k);
      box(1, 1, 58, 2, '#9a7350');
      box(1, 1, 58, 1, '#b48a63');
      box(1, 3, 58, 26, PAL.n);
      for (let i = 0; i < 5; i++) box(2 + i * 11, 4, 12, 11, PAL.k); // neighbours share a side
      for (let i = 0; i < 5; i++) box(3 + i * 11, 5, 10, 9, '#241a14');
      box(1, 16, 58, 1, PAL.N);
      box(1, 20, 58, 1, PAL.N);
      for (const dx of [2, 31]) {
        box(dx, 21, 27, 7, PAL.N);
        box(dx + 1, 22, 25, 5, PAL.n);
        box(dx + (dx === 2 ? 24 : 1), 24, 1, 1, PAL.y);
      }
    } else if (p.kind === 'firewood') {
      // Split logs stacked end-on: three, two, one.
      const end = (x, y) => {
        box(x, y + 1, 5, 3, PAL.k);
        box(x + 1, y, 3, 5, PAL.k);
        box(x + 1, y + 1, 3, 3, '#c8a06a');
        box(x + 2, y + 2, 1, 1, '#9a7350');
        box(x + 1, y + 4, 3, 1, PAL.n);
      };
      [[1, 9], [7, 9], [13, 9], [4, 5], [10, 5], [7, 1]].forEach(([x, y]) => end(x, y));
    } else {
      // Two crates side by side: a planked lid, a front with an X brace.
      const rise = 14;
      for (const cx of [0, 15]) {
        box(cx, 0, 15, p.img.height, PAL.k);
        box(cx + 1, 1, 13, p.h - 1, '#9a7350');
        for (let y = 4; y < p.h; y += 4) box(cx + 1, y, 13, 1, '#7a5a3e');
        box(cx + 1, p.h, 13, rise - 1, PAL.n);
        for (let i = 0; i < rise - 1; i++) {
          const d = Math.floor((i * 12) / (rise - 2));
          box(cx + 1 + d, p.h + i, 1, 1, PAL.N);
          box(cx + 13 - d, p.h + i, 1, 1, PAL.N);
        }
      }
    }
  }

  // Pushes a circle (o.x, o.y, radius r) out of a rectangle.
  function pushOutRect(o, b, r) {
    const nx = Math.max(b.x, Math.min(o.x, b.x + b.w));
    const ny = Math.max(b.y, Math.min(o.y, b.y + b.h));
    const dx = o.x - nx;
    const dy = o.y - ny;
    const d = Math.hypot(dx, dy);
    if (d >= r) return;
    if (d > 0) {
      o.x = nx + (dx / d) * r;
      o.y = ny + (dy / d) * r;
      return;
    }
    // The centre is inside: out through the nearest side.
    const l = o.x - b.x;
    const rt = b.x + b.w - o.x;
    const t = o.y - b.y;
    const bt = b.y + b.h - o.y;
    const m = Math.min(l, rt, t, bt);
    if (m === l) o.x = b.x - r;
    else if (m === rt) o.x = b.x + b.w + r;
    else if (m === t) o.y = b.y - r;
    else o.y = b.y + b.h + r;
  }




  // A seller's stall, for clicks.
  function sellerBox(s) {
    return { x: s.x - 35, y: 56, w: 70, h: 36 };
  }

  // The feedback message, the panel shake and the purchase sparkles.
  function shopTick(dt) {
    if (shopMsg && (shopMsg.t -= dt) <= 0) shopMsg = null;
    shopShake = Math.max(0, shopShake - dt);
    for (let i = shopSparks.length - 1; i >= 0; i--) {
      const s = shopSparks[i];
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.vy += 60 * dt;
      if ((s.life -= dt) <= 0) shopSparks.splice(i, 1);
    }
  }



  function drawHideoutRoom() {
    ctx.drawImage(hideBack, 0, 0);
    drawSpring();
    drawHideLanterns();
    drawRack();
    drawCages();
    GFX.snapGround();
    // The sellers behind their counters, breathing out of step.
    SELLERS.forEach((s, i) => {
      const bob = Math.floor(roomClock * 1.5 + i * 0.6) % 2;
      drawSprite(s.spr, s.x - 7, HIDE_SELLER_Y - s.spr.height + bob, false);
    });
    ctx.drawImage(hideFront, 0, 0);
    drawSellersAtWork();
    // Props and the hero, the lower ones in front.
    const items = HIDE_PROPS.map((p) => ({
      y: p.y + p.h,
      draw: () => {
        if (p.kind === 'pool') return;
        if (p.kind === 'gold') {
          drawGoldPiles(p);
          return;
        }
        const t = propTop(p);
        ctx.drawImage(p.img, t.x, t.y);
        if (p.kind === 'bunk') drawSleeper(t);
        if (p.kind === 'lamp') drawCandleFlame(t.x + 4, t.y + 6);
        if (p.kind === 'firepit') drawHideFire(t.x + 15, t.y + 27);
        if (p.kind === 'table') drawCandleFlame(t.x + 11, t.y + 1);
        if (p.kind === 'trophies') drawTrophies(t.x, t.y);
      },
    }));
    items.push({ y: walker.y, draw: drawWalker });
    items.sort((a, b) => a.y - b.y);
    for (const it of items) it.draw();
    drawRoomPet();
    if (GFX.on) {
      // The GPU stage lights the room (lightRoom); only what glows is left to draw.
      toFx();
      drawHideAir();
      drawVaultGlints();
      drawHideLights();
      toScene();
      drawShrooms();
      return;
    }
    drawHideAir();
    // The shade: dim between the lights, with the mushrooms' glow and the gold's glints over it.
    if (!hideShadeRoom) hideShadeRoom = buildRoomShade(HIDE_SIZE, hideLights());
    ctx.drawImage(hideShadeRoom, 0, 0);
    drawShrooms();
    drawVaultGlints();
    // The workbench lamp's and the stores lantern's pools of light.
    for (const [kind, dx, dy] of [['workbench', 55, 4], ['lamp', 4, 6]]) {
      const t = propTop(HIDE_PROPS.find((p) => p.kind === kind));
      ctx.globalAlpha = 0.85 + 0.15 * tavFlicker(dx);
      ctx.drawImage(hideGlow, t.x + dx - HIDE_GLOW_R, t.y + dy - HIDE_GLOW_R);
    }
    ctx.globalAlpha = 1;
    drawHideLights();
    // Firelight, flickering, over everything near the fire; then shadow round the edges.
    const n = (Math.sin(roomClock * 11) + Math.sin(roomClock * 17.3) * 0.6) / 1.6;
    ctx.globalAlpha = 0.85 + 0.15 * n;
    ctx.drawImage(fireLight, HIDE_FIRE.x - FIRE_LIGHT_R + Math.round(n), HIDE_FIRE.y - FIRE_LIGHT_R);
    ctx.globalAlpha = 1;
    drawViewShade();
  }

  // Tongues of fire over the logs: (x, y) is the middle of the fire's base.
  function drawHideFire(x, y) {
    for (let j = -3; j <= 3; j++) {
      const h = Math.max(3, Math.round(12 - Math.abs(j) * 2.2 + Math.sin(roomClock * 13 + j * 1.9) * 2.5));
      const fx = x - 1 + j * 2;
      ctx.fillStyle = PAL.r;
      ctx.fillRect(fx, y - h, 2, h);
      ctx.fillStyle = PAL.o;
      ctx.fillRect(fx, y - h + 1, 2, Math.max(1, h - 2));
      ctx.fillStyle = PAL.y;
      ctx.fillRect(fx + (j > 0 ? 0 : 1), y - h + 2, 1, Math.max(1, h - 3));
    }
    ctx.fillStyle = PAL.w;
    ctx.fillRect(x - 1, y - 4, 2, 3);
  }

  // The trophy case's slots, one per stage: the boss's trophy behind the glass once it
  // is beaten (with a glint now and then), else an empty slot with a dim question
  // mark. A plaque under each slot: brass when won.
  const QMARK = ['yy.', '..y', '.y.', '...', '.y.'];
  function drawTrophies(x, y) {
    STAGES.forEach((st, i) => {
      if (i >= 5) return; // the case has five slots
      const sx = x + 3 + i * 11;
      const won = beaten.has(i);
      if (won) {
        const img = SPR.trophies[st.boss];
        ctx.drawImage(img, sx, y + 14 - img.height);
        const ph = (roomClock * 0.4 + i * 0.37) % 1; // a glint sweeps across now and then
        if (ph < 0.12) {
          ctx.fillStyle = 'rgba(255,255,255,0.6)';
          ctx.fillRect(sx + Math.floor((ph / 0.12) * 10), y + 5, 1, 9);
        }
      } else {
        ctx.fillStyle = PAL.D;
        QMARK.forEach((row, ry) => {
          for (let rx = 0; rx < 3; rx++) if (row[rx] === 'y') ctx.fillRect(sx + 4 + rx, y + 7 + ry, 1, 1);
        });
      }
      ctx.fillStyle = 'rgba(180,220,255,0.12)'; // the glass
      ctx.fillRect(sx, y + 5, 10, 9);
      ctx.fillStyle = 'rgba(255,255,255,0.3)';
      ctx.fillRect(sx + 8, y + 6, 1, 3);
      ctx.fillStyle = won ? PAL.y : PAL.D;
      ctx.fillRect(sx + 2, y + 17, 6, 2);
    });
  }

  function drawCandleFlame(x, y) {
    ctx.fillStyle = Math.sin(roomClock * 19) > 0.3 ? PAL.w : PAL.y;
    ctx.fillRect(x, y - 1, 1, 2);
    ctx.fillStyle = PAL.o;
    ctx.fillRect(x, y + 1, 1, 1);
  }

  // The string lights: each bulb glows and dims on its own.
  function drawHideLights() {
    HIDE_BULBS.forEach((b, i) => {
      const on = Math.sin(roomClock * 1.7 + i * 1.3) > -0.5;
      ctx.globalAlpha = on ? 1 : 0.35;
      ctx.fillStyle = b.color;
      ctx.fillRect(b.x, b.y, 1, 2);
      if (on) {
        ctx.globalAlpha = 0.25;
        ctx.fillRect(b.x - 1, b.y, 3, 2);
      }
    });
    ctx.globalAlpha = 1;
  }

  // Embers and steam (hideFx.embers, hideFx.puffs), and dust in the hatch's daylight.
  function drawHideAir() {
    for (const e of hideFx.embers) {
      ctx.globalAlpha = Math.min(1, e.life / e.max * 1.5);
      ctx.fillStyle = e.life / e.max > 0.5 ? PAL.y : e.life / e.max > 0.25 ? PAL.o : PAL.r;
      ctx.fillRect(Math.round(e.x), Math.round(e.y), 1, 1);
    }
    for (const p of hideFx.puffs) {
      const k = p.life / p.max;
      ctx.globalAlpha = k * 0.45;
      ctx.fillStyle = PAL.l;
      const sz = k > 0.6 ? 1 : 2;
      ctx.fillRect(Math.round(p.x), Math.round(p.y), sz, sz);
    }
    for (let i = 0; i < 12; i++) {
      const x = 8 + ((i * 37 + roomClock * (2 + (i % 3))) % 30);
      const y = (i * 23 + roomClock * (3 + (i % 4))) % 100;
      ctx.globalAlpha = 0.25 + 0.25 * Math.sin(roomClock * 2 + i);
      ctx.fillStyle = PAL.w;
      ctx.fillRect(Math.round(x), Math.round(y), 1, 1);
    }
    ctx.globalAlpha = 1;
  }

  // The gunsmith's rack: a slot of two pegs per weapon, two to a row, in shop order.
  // A weapon you own hangs on its pegs, except the one in the hero's hands. (Eight
  // slots fill the rack: a ninth weapon needs a wider rack.)
  function drawRack() {
    const gs = SELLERS[0].x;
    WEAPON_ORDER.forEach((k, i) => {
      const x = gs - 24 + (i % 2) * 25;
      const y = 28 + Math.floor(i / 2) * 6;
      ctx.fillStyle = PAL.l;
      ctx.fillRect(x + 4, y + 4, 1, 1);
      ctx.fillRect(x + 18, y + 4, 1, 1);
      if (!owned.has(k) || k === weaponKey) return;
      const spr = WEAPONS[k].spr;
      ctx.drawImage(spr, x + Math.floor((23 - spr.width) / 2), y);
    });
  }

  // The keeper's cages, a cage per pet in shop order: a pet not yet adopted flutters
  // inside a locked cage, one you own but aren't using dozes in an open one, and the
  // equipped pet's cage stands open and empty. A cage rattles when seed lands in it.
  function drawCages() {
    HIDE_CAGES.forEach((c, i) => {
      const x = c.x + (hideFx.shake[i] > 0 ? Math.round(Math.sin(hideFx.shake[i] * 60)) : 0);
      const y = c.y - 2;
      const k = PET_ORDER[i];
      ctx.drawImage(CAGE.back, x, y);
      if (k && k !== petKey) {
        const p = PETS[k];
        const caged = !petsOwned.has(k);
        const f = p.spr[caged ? Math.floor(roomClock * 8 + i) % 2 : 0];
        const bob = caged ? Math.round(Math.sin(roomClock * 4 + i * 1.7)) : 1;
        drawSprite(f, x + 7 - Math.ceil(f.width / 2), y + 6 + bob, false);
      }
      ctx.drawImage(k && !petsOwned.has(k) ? CAGE.closed : CAGE.open, x, y);
    });
  }





  // Lantern light, flickering: each lantern's pool of light and flame wavers on its own.
  function drawHideLanterns() {
    HIDE_LANTERNS.forEach((lx, i) => {
      const n = (Math.sin(roomClock * 13 + i * 2.1) + Math.sin(roomClock * 7.3 + i * 5)) / 2; // -1..1
      if (!GFX.on) {
        ctx.globalAlpha = 0.8 + 0.2 * n;
        ctx.drawImage(hideGlow, lx - HIDE_GLOW_R, 22 - HIDE_GLOW_R);
        ctx.globalAlpha = 1;
      }
      ctx.fillStyle = n < -0.4 ? PAL.o : PAL.y;
      ctx.fillRect(lx - 1, 19, 3, 6);
      ctx.fillStyle = n > 0 ? PAL.w : PAL.y;
      ctx.fillRect(lx, n > 0.5 ? 19 : 20, 1, 2);
    });
  }

  // A 1px line of pixels from (x0, y0) to (x1, y1).
  function pixelLine(x0, y0, x1, y1, color) {
    ctx.fillStyle = color;
    const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
    for (let i = 0; i <= n; i++) ctx.fillRect(Math.round(x0 + ((x1 - x0) * i) / n), Math.round(y0 + ((y1 - y0) * i) / n), 1, 1);
  }

  // Idle life on the counters: the gunsmith polishes a shotgun and holds it up to
  // the light, the tinkerer hammers at the anvil, the keeper tosses seed into the cages.
  function drawSellersAtWork() {
    const [gs, ts, ks] = SELLERS.map((s) => s.x);
    // Gunsmith.
    const gun = SPR.shotgun;
    const pc = roomClock % POLISH_GAP;
    if (pc < POLISH_GAP - 1.2) {
      ctx.drawImage(gun, gs - 9, 70);
      const rx = gs - 5 + Math.round(Math.sin(roomClock * 9) * 4);
      ctx.fillStyle = PAL.k;
      ctx.fillRect(rx - 1, 68, 5, 4);
      ctx.fillStyle = PAL.l;
      ctx.fillRect(rx, 69, 3, 2);
      ctx.fillStyle = PAL.w;
      ctx.fillRect(rx, 69, 3, 1);
    } else {
      ctx.drawImage(gun, gs - 9, 67);
      ctx.fillStyle = PAL.s; // his hands on it
      ctx.fillRect(gs - 6, 70, 2, 2);
      ctx.fillRect(gs + 2, 70, 2, 2);
      if (Math.floor(roomClock * 6) % 2) {
        ctx.fillStyle = PAL.w; // a glint along the barrel
        ctx.fillRect(gs + 4, 66, 1, 3);
        ctx.fillRect(gs + 3, 67, 3, 1);
      }
    }
    // Tinkerer: the hammer rises slowly and comes down fast.
    const hp = (roomClock % HAMMER_GAP) / HAMMER_GAP;
    const lift = hp < 0.75 ? Math.round((hp / 0.75) * 7) : Math.round(((1 - hp) / 0.25) * 7);
    const hx = ts + 13; // over the near end of the anvil
    const hy = 63 - lift; // the head's top: 63 when down on the anvil, 56 at the top
    pixelLine(ts + 6, 67, hx - 1, hy + 3, PAL.s); // his arm
    pixelLine(hx - 1, hy + 3, hx + 1, hy + 1, PAL.n); // the handle
    ctx.fillStyle = PAL.k;
    ctx.fillRect(hx - 1, hy - 1, 7, 5);
    ctx.fillStyle = PAL.d;
    ctx.fillRect(hx, hy, 5, 3);
    ctx.fillStyle = PAL.l;
    ctx.fillRect(hx, hy, 5, 1);
    // Keeper: a hand up while a seed is in the air.
    if (hideFx.seeds.length) {
      ctx.fillStyle = PAL.S;
      ctx.fillRect(ks + 6, 63, 2, 2);
    }
    for (const sd of hideFx.seeds) {
      const k = Math.min(1, sd.t / SEED_TIME);
      const x = sd.x0 + (sd.x1 - sd.x0) * k;
      const y = sd.y0 + (sd.y1 - sd.y0) * k - Math.sin(k * Math.PI) * 14;
      ctx.fillStyle = PAL.y;
      ctx.fillRect(Math.round(x), Math.round(y), 2, 1);
    }
    for (const p of hideFx.sparks) {
      ctx.fillStyle = p.color;
      ctx.fillRect(Math.round(p.x), Math.round(p.y), 1, 1);
    }
  }

  // Runs the room's life while the hero walks: the clock, the sparks
  // from the anvil (with a quiet clink when the hero is close) and the seeds.
  // The hideout's life while the hero walks: the anvil, the seeds, the fire and the steam.
  function hideLife(dt) {
    // The anvil: sparks on every strike.
    const strike = Math.floor((roomClock + HAMMER_GAP * 0.25) / HAMMER_GAP);
    if (strike !== hideFx.strike) {
      hideFx.strike = strike;
      const ax = SELLERS[1].x + 15;
      for (let i = 0; i < 8; i++) {
        hideFx.sparks.push({ x: ax, y: 65, vx: (Math.random() * 2 - 1) * 45, vy: -30 - Math.random() * 45, life: 0.25 + Math.random() * 0.25, color: [PAL.y, PAL.o, PAL.w][i % 3] });
      }
      if (Math.abs(walker.x - SELLERS[1].x) < 90) {
        tone('square', 1900, 1300, 0.05, 0.012);
        tone('triangle', 950, 700, 0.09, 0.012);
      }
    }
    for (let i = hideFx.sparks.length - 1; i >= 0; i--) {
      const p = hideFx.sparks[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 180 * dt;
      if ((p.life -= dt) <= 0) hideFx.sparks.splice(i, 1);
    }
    // The cages: a seed to a random cage now and then, which rattles when it lands.
    const feed = Math.floor(roomClock / FEED_GAP);
    if (feed !== hideFx.feed) {
      hideFx.feed = feed;
      const c = Math.floor(Math.random() * HIDE_CAGES.length);
      const cg = HIDE_CAGES[c];
      hideFx.seeds.push({ c, t: 0, x0: SELLERS[2].x + 6, y0: 62, x1: cg.x + 6, y1: cg.y + 8 });
    }
    for (let i = hideFx.seeds.length - 1; i >= 0; i--) {
      const sd = hideFx.seeds[i];
      if ((sd.t += dt) >= SEED_TIME) {
        hideFx.shake[sd.c] = 0.3;
        hideFx.seeds.splice(i, 1);
      }
    }
    hideFx.shake = hideFx.shake.map((v) => Math.max(0, v - dt));
    nookLife(dt);
    // Embers up from the fire; steam from the kettle's spout and the two mugs.
    if (Math.random() < dt * 9) {
      const life = 0.8 + Math.random() * 0.7;
      hideFx.embers.push({ x: HIDE_FIRE.x - 4 + Math.random() * 8, y: HIDE_FIRE.y - 14, vx: (Math.random() * 2 - 1) * 6, vy: -18 - Math.random() * 14, life, max: life });
    }
    const pit = propTop(HIDE_PROPS.find((p) => p.kind === 'firepit'));
    const tab = propTop(HIDE_PROPS.find((p) => p.kind === 'table'));
    for (const [sx, sy, rate] of [[pit.x + 24, pit.y + 10, 3], [tab.x + 3, tab.y + 2, 1.2], [tab.x + 7, tab.y + 2, 1.2]]) {
      if (Math.random() < dt * rate) {
        const life = 1.2 + Math.random() * 0.8;
        hideFx.puffs.push({ x: sx, y: sy, vx: 2 + Math.random() * 3, vy: -7 - Math.random() * 4, life, max: life });
      }
    }
    for (const list of [hideFx.embers, hideFx.puffs]) {
      for (let i = list.length - 1; i >= 0; i--) {
        const p = list[i];
        p.x += (p.vx + Math.sin(roomClock * 3 + i) * 3) * dt;
        p.y += p.vy * dt;
        if ((p.life -= dt) <= 0) list.splice(i, 1);
      }
    }
  }



  // from: the state leaving returns to. seller: null to climb down the ladder,
  // or a seller's key to stand at their stall with their panel open on row sel.
  function openHideout(from, seller = null, sel) {
    hideFrom = from;
    hideShortcut = !!seller;
    const s = SELLERS.find((x) => x.key === seller) || null;
    enterRoom('hideout', s ? s.x : HIDE_START.x, s ? HIDE_FLOOR + 4 : HIDE_START.y, s);
    if (s) openRoomPanel(seller, sel);
  }

  function leaveHideout() {
    roomPanel = null;
    if (hideFrom === 'tavern') {
      fadeTo(() => enterTavern('bank')); // up the ladder to the banker
    } else if (hideFrom === 'armory') {
      enterArmory('rack'); // back to the rack, its panel open on what was bought
      openRoomPanel('rack');
    } else {
      state = hideFrom;
    }
  }

  // sel: the row to show first; by default the equipped weapon (the keeper keeps his last row).
  function openPanel(key, sel) {
    shopMsg = null;
    shopSparks = [];
    shopShake = 0;
    if (key === 'keeper') {
      if (sel !== undefined) petSel = sel;
    } else {
      shopSel = sel !== undefined ? sel : WEAPON_ORDER.indexOf(weaponKey);
    }
    sfx.xpTick();
  }

  function closePanel() {
    if (hideShortcut) {
      leaveHideout();
      return;
    }
    roomPanel = null;
    shopMsg = null;
  }

  ROOMS.hideout = {
    size: HIDE_SIZE,
    bounds: { left: 12, right: HIDE_SIZE.w - 12, top: HIDE_FLOOR, bottom: HIDE_BOTTOM },
    props: HIDE_PROPS,
    npcs: SELLERS,
    lines: SELLER_LINES,
    bubbleY: 43,
    doors: [{ box: HIDE_EXIT, go: leaveHideout }],
    nearOf: () => SELLERS.find((s) => Math.abs(walker.x - s.x) < 36 && walker.y < HIDE_FLOOR + 18) || null,
    npcBox: sellerBox,
    hasPanel: () => true,
    enter() {
      hideFx.sparks = [];
      hideFx.seeds = [];
      hideFx.drips = [];
      hideFx.snore = Math.floor(roomClock / SNORE_GAP);
      hideFx.strike = Math.floor((roomClock + HAMMER_GAP * 0.25) / HAMMER_GAP);
      hideFx.feed = Math.floor(roomClock / FEED_GAP);
      shopMsg = null;
      shopSparks = [];
      shopShake = 0;
    },
    tick: shopTick,
    life: hideLife,
    petFrom(key) {
      const c = HIDE_CAGES[PET_ORDER.indexOf(key)];
      return c ? { x: c.x + 6, y: c.y + 6 } : null;
    },
    draw: drawHideoutRoom,
    drawLabels: () => drawTextShadow(ctx, 'EXIT', 23, 108, PAL.g, 1, 'center'),
    drawHud() {
      drawPurse();
    },
    leave: leaveHideout,
    panel: { open: openPanel, update: updatePanel, draw: drawSellerPanel, close: closePanel },
  };

  // -------------------------------------------------------------- tavern
  // The hub between runs, a room like the hideout: the storyteller tends the bar on
  // the left, the banker keeps the door down to the hideout in the bottom right, the
  // armory door is top right, and the stage door is top centre, opened with the
  // device beside it (its panel picks the stage; GO opens the door and the hero
  // walks through into the run).
  const TAV_SIZE = { w: 640, h: 360 }; // the room; the view follows the hero round it
  const TAV_WALL = 112; // y where the back wall meets the floor
  const TAV_TOP = 120; // the highest the hero's feet go
  const TAV_BOTTOM = 352; // the lowest
  const TAV_COUNTER_Y = 126; // top of the bar; its front ends 20px lower
  const TAV_BAR_W = 150; // the bar runs from the left wall to here
  const TAV_HATCH = { x: 158, w: 46, top: 64, sill: 100 }; // the kitchen hatch, in the back wall
  const TAV_STAGE_DOOR = { x: 284, w: 40, top: 52 }; // the doorway, down to the wall's foot
  const TAV_ARMORY_DOOR = { x: 560, w: 28, top: 78 };
  const TAV_LOFT = { x: 396, w: 240, floor: 58, rail: 50 }; // the balcony along the back wall
  const TAV_BANK_DOOR = { y: 212, h: 52 }; // in the right wall
  const TAV_DOOR_TIME = 0.6; // the stage door swinging open
  const TAV_STARTS = {
    front: { x: 320, y: 342, face: 1 }, // in from the street (the title screen)
    stage: { x: 304, y: 128, face: 1 }, // back from a run
    armory: { x: 574, y: 126, face: -1 },
    bank: { x: 612, y: 254, face: -1 }, // up from the hideout
  };
  const TAV_NPCS = [
    { key: 'storyteller', name: 'STORYTELLER', x: 60, spr: SPR.storyteller, color: PAL.y },
    { key: 'banker', name: 'BANKER', x: 568, spr: SPR.banker, color: PAL.g, bubbleY: 198 },
    { key: 'device', name: 'STAGE SELECT', x: 256, color: PAL.B, verb: 'USE' },
    { key: 'cook', name: 'COOK', x: 181, color: PAL.w, bubbleY: 66 },
    { key: 'bard', name: 'BARD', x: 60, color: PAL.g, bubbleY: 282 },
    { key: 'darts', name: 'DARTS PLAYER', x: 562, color: PAL.o, bubbleY: 274 },
    { key: 'cards', name: 'CARD PLAYER', x: 492, color: PAL.l, bubbleY: 276 },
    { key: 'arm', name: 'ARM WRESTLER', x: 538, color: PAL.r, bubbleY: 312 },
    // The tables (TAV_TABLES) and the server, added below with the crowd.
  ];
  // Only characters the 3x5 font has: no commas, apostrophes or question marks.
  const TAV_LINES = {
    storyteller: ['SIT. THE NIGHT IS LONG.', 'I HAVE TALES. ANOTHER NIGHT.', 'THE HIVE WAS NOT ALWAYS EMPTY...', 'COME BACK WHEN THE FIRE IS LOW.', 'EVERY BUG HAS A STORY.'],
    banker: ['YOUR GOLD IS SAFE DOWN THERE.', 'THE SHOPS ARE BELOW.', 'MIND THE LADDER.', 'SPEND IT WISELY.', 'NO LOANS. NO EXCEPTIONS.'],
    cook: ['STEW TONIGHT. STEW EVERY NIGHT.', 'NO BUGS IN THE STEW. PROMISE.', 'MIND THE HOT PLATES.', 'THE PIE IS FOR THE BARD.', 'OUT OF MY KITCHEN!'],
    bard: ['A SONG FOR THE BRAVE!', 'COIN IN THE HAT KEEPS ME IN TUNE.', 'REQUESTS COST EXTRA.', 'THIS ONE IS ABOUT YOU.', 'I KNOW ALL FIVE VERSES.'],
    darts: ['STAND BACK. I THROW WILD.', 'BULLSEYE. ALMOST.', 'BEAT MY SCORE. YOU CANNOT.'],
    cards: ['NO PEEKING.', 'DEAL YOU IN NEXT ROUND.', 'HE CHEATS. I CHEAT BETTER.'],
    arm: ['GRRR...', 'NOT NOW. WINNING.', 'YOU ARE NEXT. LOSER PAYS.'],
  };
  // Solid footprints. The bar is drawn in the layers, the regular and the darts
  // player live; the rest have art (buildTavProp).
  const TAV_PROPS = [
    { kind: 'bar', x: 2, y: TAV_WALL, w: TAV_BAR_W, h: 36 },
    { kind: 'device', x: 248, y: 114, w: 16, h: 8 },
    { kind: 'hearth', x: 2, y: 196, w: 36, h: 12 },
    { kind: 'dog', x: 66, y: 246, w: 14, h: 5 },
    { kind: 'kegs', x: 4, y: 262, w: 40, h: 14 },
    { kind: 'booth', x: 540, y: 222, w: 56, h: 28 },
    { kind: 'regular', x: 124, y: 148, w: 12, h: 5 }, // the hunter at the bar (drawn live)
    { kind: 'stage', x: 8, y: 300, w: 104, h: 40 }, // the bard's (he is drawn live on it)
    { kind: 'cards', x: 470, y: 304, w: 44, h: 8 },
    { kind: 'darts', x: 612, y: 300, w: 12, h: 6 },
    { kind: 'thrower', x: 557, y: 306, w: 10, h: 4 }, // the darts player (drawn live)
    { kind: 'wrestle', x: 520, y: 338, w: 36, h: 8 },
    // Clutter, with the hideout's art: firewood by the hearth, crates and barrels.
    { kind: 'firewood', x: 8, y: 226, w: 20, h: 8 },
    { kind: 'crates', x: 398, y: 124, w: 30, h: 12 },
    { kind: 'barrel', x: 606, y: 138, w: 14, h: 6 },
    { kind: 'barrel', x: 516, y: 246, w: 14, h: 6 },
    // The pub tables (TAV_TABLES), each with its stools: x, y and their index.
    ...[[150, 184], [150, 282], [370, 184], [370, 282], [226, 232], [440, 232]].map(([x, y], table) => ({ kind: 'pub', x, y, w: 44, h: 8, table })),
  ];
  const TAV_RUG = { x: 44, y: 198, w: 76, h: 42 };
  // Wall lamps: the flame's spot.
  const TAV_SCONCES = [{ x: 262, y: 60 }, { x: 366, y: 40 }, { x: 512, y: 86 }, { x: 606, y: 86 }];
  const TAV_BAR_LAMP = { x: 139, y: TAV_COUNTER_Y - 4 };
  const TAV_LOFT_LAMP = { x: 560, y: 30 };
  let tavGo = null; // the door sequence: { phase: 'open' | 'walk' | 'gone', t }
  const tavFx = { embers: [], steam: [], notes: [], plates: 2, plateT: 0 };

  const tavBack = document.createElement('canvas');
  const tavFront = document.createElement('canvas');
  const tavLoft = document.createElement('canvas'); // the balcony's rail and beam, over its folk
  (function buildTavern() {
    const RW = TAV_SIZE.w;
    const RH = TAV_SIZE.h;
    tavBack.width = tavFront.width = tavLoft.width = RW;
    tavBack.height = tavFront.height = RH;
    tavLoft.height = TAV_LOFT.floor + 8;
    let g = tavBack.getContext('2d');
    const box = (x, y, w, h, c) => {
      g.fillStyle = c;
      g.fillRect(x, y, w, h);
    };
    // Floorboards in 8px rows, with staggered seams, nails and knots.
    box(0, TAV_WALL, RW, RH - TAV_WALL, '#4f3728');
    for (let y = TAV_WALL, row = 0; y < RH; y += 8, row++) {
      box(0, y, RW, 8, row % 2 ? '#553b2b' : '#5b4030');
      box(0, y + 7, RW, 1, '#33241a');
      for (let x = (row % 3) * 22; x < RW; x += 66) {
        box(x, y, 1, 7, '#33241a');
        box(x + 3, y + 3, 1, 1, '#2a1d15');
      }
      for (let i = 0; i < 36; i++) box(Math.floor(Math.random() * RW), y + 1 + Math.floor(Math.random() * 6), 2 + Math.floor(Math.random() * 4), 1, row % 2 ? '#4c3426' : '#634636');
      if (Math.random() < 0.7) box(Math.floor(Math.random() * RW), y + 3, 2, 2, '#3e2a1f');
    }
    // The back wall: dark planks, a beam on top, a wainscot with a rail, posts.
    box(0, 0, RW, TAV_WALL, '#3d2b20');
    for (let x = 0; x < RW; x += 10) {
      box(x, 0, 1, TAV_WALL, '#2a1d15');
      box(x + 1, 0, 1, TAV_WALL, '#46322a');
      for (let i = 0; i < 6; i++) box(x + 2 + Math.floor(Math.random() * 7), 6 + Math.floor(Math.random() * 84), 1, 2 + Math.floor(Math.random() * 4), '#35251b');
    }
    // The balcony's back wall is in shadow, under the roof.
    box(TAV_LOFT.x, 5, TAV_LOFT.w, TAV_LOFT.floor - 5, 'rgba(10,6,12,0.35)');
    box(0, 0, RW, 5, PAL.k);
    box(0, 0, RW, 4, PAL.N);
    box(0, 0, RW, 1, PAL.n);
    const ws = TAV_WALL - 16; // the wainscot's top
    box(0, ws, RW, 16, '#33241a');
    for (let x = 4; x < RW; x += 16) box(x, ws + 3, 12, 10, '#2c1f17');
    box(0, ws - 1, RW, 2, '#5e4232');
    box(0, ws - 1, RW, 1, '#74523a');
    // Posts in front of the wall, holding up the roof beam.
    for (const px of [208, 632]) {
      box(px - 1, 4, 8, TAV_WALL - 4, PAL.k);
      box(px, 4, 6, TAV_WALL - 4, PAL.N);
      box(px, 4, 2, TAV_WALL - 4, PAL.n);
    }
    box(0, TAV_WALL, RW, 2, 'rgba(0,0,0,0.35)');
    box(0, TAV_WALL + 2, RW, 2, 'rgba(0,0,0,0.18)');

    // Behind the bar: three shelves of bottles and the TALES sign.
    for (const sy of [52, 72, 92]) {
      box(6, sy, 116, 3, PAL.k);
      box(7, sy, 114, 2, PAL.n);
      box(7, sy, 114, 1, '#9a7350');
      for (let x = 9; x < 118; x += 4 + Math.floor(Math.random() * 2)) {
        if (Math.random() < 0.15) continue;
        const c = [PAL.g, PAL.G, PAL.r, PAL.y, PAL.B, PAL.o][Math.floor(Math.random() * 6)];
        const h = 6 + Math.floor(Math.random() * 3);
        box(x, sy - h, 3, h, PAL.k);
        box(x + 1, sy - h - 2, 1, 3, PAL.k);
        box(x + 1, sy - h + 1, 1, h - 2, c);
        box(x + 1, sy - h - 1, 1, 1, PAL.l);
      }
    }
    box(43, 18, 42, 11, PAL.k);
    box(44, 19, 40, 9, PAL.N);
    box(44, 19, 40, 1, PAL.n);
    drawText(g, 'TALES', 64, 21, PAL.y, 1, 'center');
    box(56, 8, 1, 10, PAL.D); // its chains
    box(72, 8, 1, 10, PAL.D);

    // The kitchen hatch: a dark window onto the kitchen (the cook and the sill are
    // drawn live), with pans on hooks, a shelf of pots and the stove's glow.
    {
      const k = TAV_HATCH;
      box(k.x - 3, k.top - 3, k.w + 6, k.sill - k.top + 3, PAL.k);
      box(k.x - 2, k.top - 2, k.w + 4, k.sill - k.top + 2, PAL.N);
      box(k.x, k.top, k.w, k.sill - k.top, '#1a100c');
      box(k.x, k.top + 18, k.w, 2, '#2a1a12'); // the shelf
      for (const [px, c] of [[k.x + 4, PAL.d], [k.x + 12, PAL.n], [k.x + 31, PAL.d], [k.x + 39, PAL.r]]) {
        box(px, k.top + 12, 5, 6, PAL.k);
        box(px + 1, k.top + 13, 3, 4, c);
      }
      for (const px of [k.x + 8, k.x + 22, k.x + 36]) {
        box(px, k.top, 1, 4, PAL.D); // the pans on their hooks
        box(px - 3, k.top + 4, 7, 4, PAL.k);
        box(px - 2, k.top + 5, 5, 2, PAL.D);
      }
      for (let y = k.sill - 14; y < k.sill; y++) box(k.x, y, k.w, 1, 'rgba(239,125,87,' + ((y - k.sill + 14) * 0.016).toFixed(3) + ')');
      box(k.x + 2, k.sill - 9, 12, 9, PAL.k); // the stew pot on the stove
      box(k.x + 3, k.sill - 8, 10, 7, PAL.D);
      box(k.x + 3, k.sill - 8, 10, 1, PAL.d);
      box(k.x + k.w / 2 - 21, k.top - 15, 42, 10, PAL.k);
      box(k.x + k.w / 2 - 20, k.top - 14, 40, 8, PAL.N);
      drawText(g, 'KITCHEN', k.x + k.w / 2, k.top - 13, PAL.w, 1, 'center');
    }

    // A mounted beetle head on a shield, by the stage door.
    {
      const bx = 216;
      const by = 34;
      box(bx, by, 26, 22, PAL.k);
      box(bx + 1, by + 1, 24, 20, PAL.n);
      box(bx + 1, by + 1, 24, 1, '#9a7350');
      box(bx + 5, by + 3, 16, 12, PAL.k);
      box(bx + 6, by + 4, 14, 10, PAL.p);
      box(bx + 7, by + 4, 12, 3, '#7a3a7a');
      box(bx + 8, by + 8, 2, 2, PAL.r);
      box(bx + 16, by + 8, 2, 2, PAL.r);
      box(bx + 4, by - 1, 2, 6, PAL.k); // horns
      box(bx + 20, by - 1, 2, 6, PAL.k);
      box(bx + 3, by - 2, 2, 2, PAL.l);
      box(bx + 21, by - 2, 2, 2, PAL.l);
      box(bx + 9, by + 15, 2, 4, PAL.k); // mandibles
      box(bx + 15, by + 15, 2, 4, PAL.k);
    }

    // The stage door: a stone arch, a dark doorway (the leaves are drawn live), a sign.
    const d = TAV_STAGE_DOOR;
    const cx = d.x + d.w / 2;
    for (let y = d.top - 6; y < TAV_WALL; y++) {
      const hw = archHalf(y, d.top - 6, d.w / 2 + 6);
      if (hw > 0) box(cx - hw, y, hw * 2, 1, PAL.k);
    }
    for (let y = d.top - 5; y < TAV_WALL; y++) {
      const hw = archHalf(y, d.top - 5, d.w / 2 + 5);
      if (hw <= 0) continue;
      for (let x = cx - hw; x < cx + hw; x++) {
        const stone = ((Math.floor((x - cx + 40) / 5) + Math.floor(y / 4)) % 2) === 0;
        box(x, y, 1, 1, stone ? '#6a7a90' : PAL.d);
        if (y % 4 === 0 || (x - cx + 40) % 5 === 0) box(x, y, 1, 1, PAL.D);
      }
    }
    for (let y = d.top; y < TAV_WALL; y++) {
      const hw = archHalf(y, d.top, d.w / 2);
      if (hw > 0) box(cx - hw, y, hw * 2, 1, '#120c10');
    }
    box(d.x - 4, TAV_WALL - 2, d.w + 8, 2, PAL.D); // the step
    box(cx - 20, 26, 40, 11, PAL.k);
    box(cx - 19, 27, 38, 9, PAL.N);
    box(cx - 19, 27, 38, 1, PAL.n);
    drawText(g, 'STAGES', cx, 29, PAL.y, 1, 'center');

    // The stairs up to the balcony, against the wall, with a handrail.
    for (let i = 0; i < 13; i++) {
      const x = 340 + i * 4;
      const y = TAV_WALL - 4 - i * 4;
      box(x, y + 4, 8, TAV_WALL - y - 4, '#2e2018'); // the stair's side
      box(x, y, 8, 4, PAL.k);
      box(x + 1, y, 7, 1, '#9a7350');
      box(x + 1, y + 1, 7, 2, '#6a4a30');
    }
    for (let i = 0; i <= 54; i++) box(341 + i, TAV_WALL - 18 - i, 2, 1, i % 2 ? PAL.n : PAL.N);
    for (let i = 0; i <= 48; i += 12) box(342 + i, TAV_WALL - 17 - i, 1, 14, PAL.N);

    // Under the balcony: its shadow, the wanted board (its posters are drawn live),
    // and the armory door.
    box(TAV_LOFT.x, TAV_LOFT.floor + 6, TAV_LOFT.w, 6, 'rgba(0,0,0,0.3)');
    box(TAV_LOFT.x, TAV_LOFT.floor + 12, TAV_LOFT.w, 4, 'rgba(0,0,0,0.15)');
    box(417, 71, 70, 36, PAL.k);
    box(418, 72, 68, 34, '#9a7350');
    for (let i = 0; i < 40; i++) box(419 + Math.floor(Math.random() * 66), 73 + Math.floor(Math.random() * 32), 1, 1, '#7a5a3e');
    box(418, 72, 68, 1, '#b48a63');
    box(439, 66, 26, 8, PAL.k);
    box(440, 67, 24, 6, PAL.r);
    drawText(g, 'WANTED', 452, 68, PAL.w, 1, 'center');
    const a = TAV_ARMORY_DOOR;
    const ax = a.x + a.w / 2;
    box(a.x - 3, a.top - 3, a.w + 6, TAV_WALL - a.top + 3, PAL.k);
    box(a.x - 2, a.top - 2, a.w + 4, TAV_WALL - a.top + 2, PAL.N);
    box(a.x, a.top, a.w, TAV_WALL - a.top, '#6a4a30');
    for (let x = a.x + 4; x < a.x + a.w; x += 5) box(x, a.top, 1, TAV_WALL - a.top, '#563a26');
    for (const by of [a.top + 5, TAV_WALL - 9]) {
      box(a.x, by, a.w, 2, PAL.D);
      for (let x = a.x + 2; x < a.x + a.w; x += 5) box(x, by, 1, 1, PAL.l);
    }
    box(a.x + a.w - 6, a.top + 16, 2, 3, PAL.y); // the handle
    box(a.x - 4, TAV_WALL - 2, a.w + 8, 2, PAL.D);
    box(ax - 16, a.top - 13, 32, 9, PAL.k);
    box(ax - 15, a.top - 12, 30, 7, PAL.N);
    drawText(g, 'ARMORY', ax, a.top - 11, PAL.y, 1, 'center');
    for (const sx of [ax - 22, ax + 19]) {
      box(sx, a.top - 14, 1, 11, PAL.l); // a sword each side of the sign
      box(sx - 1, a.top - 6, 3, 1, PAL.y);
    }

    // The balcony itself: a curtained doorway and a bench on its back wall.
    box(470, 22, 26, TAV_LOFT.floor - 22, PAL.k);
    box(471, 23, 24, TAV_LOFT.floor - 23, '#7a2a34');
    for (let x = 473; x < 495; x += 4) box(x, 23, 1, TAV_LOFT.floor - 23, PAL.r);
    box(470, 22, 26, 3, PAL.y);
    box(580, 40, 40, 4, PAL.N);
    box(580, 40, 40, 1, PAL.n);

    // The bank door, in the right wall: the frame, the door seen edge-on, a hanging sign.
    {
      const y = TAV_BANK_DOOR.y;
      const h = TAV_BANK_DOOR.h;
      box(626, y - 4, 14, h + 4, PAL.k);
      box(627, y - 3, 13, h + 3, PAL.N);
      box(629, y, 11, h, '#120c10');
      box(629, y, 5, h, '#6a4a30');
      box(629, y, 1, h, '#8a6444');
      box(632, y + 24, 1, 2, PAL.y);
      box(614, y - 22, 1, 6, PAL.D);
      box(634, y - 22, 1, 6, PAL.D);
      box(610, y - 17, 28, 10, PAL.k);
      box(611, y - 16, 26, 8, PAL.N);
      drawText(g, 'BANK', 624, y - 14, PAL.y, 1, 'center');
      box(612, y + 22, 12, 22, '#5a2a24'); // a mat by the door
      for (let my = y + 24; my < y + 42; my += 3) box(613, my, 10, 1, '#7a3a30');
    }

    // The rug by the hearth, and the way out at the bottom: a mat over a lit gap.
    {
      const r = TAV_RUG;
      box(r.x, r.y, r.w, r.h, '#26354a');
      box(r.x + 2, r.y + 2, r.w - 4, r.h - 4, '#3b5dc9');
      box(r.x + 4, r.y + 4, r.w - 8, r.h - 8, '#2c4aa0');
      for (let y = r.y + 7; y < r.y + r.h - 6; y += 5) {
        for (let x = r.x + 7 + (((y - r.y) / 5) % 2) * 3; x < r.x + r.w - 6; x += 6) box(x, y, 2, 1, PAL.y);
      }
      for (let y = r.y + 1; y < r.y + r.h - 1; y += 2) {
        box(r.x - 2, y, 2, 1, '#c8a06a');
        box(r.x + r.w, y, 2, 1, '#c8a06a');
      }
    }
    box(304, RH - 5, 32, 5, '#2a1d15');
    box(306, RH - 4, 28, 4, 'rgba(255,220,150,0.35)');
    box(306, RH - 15, 28, 10, '#5a2a24');
    for (let x = 308; x < 334; x += 3) box(x, RH - 14, 1, 8, '#7a3a30');

    // The front layer: the bar counter, with its taps, a lamp and mugs.
    g = tavFront.getContext('2d');
    const cy = TAV_COUNTER_Y;
    const bw = TAV_BAR_W;
    box(2, cy, bw, 20, PAL.k);
    box(3, cy + 1, bw - 2, 5, '#9a7350');
    box(3, cy + 1, bw - 2, 1, '#b48a63');
    box(3, cy + 6, bw - 2, 13, '#6a4a30');
    for (let x = 10; x < bw - 2; x += 12) {
      box(x, cy + 8, 9, 9, '#5e4028');
      box(x, cy + 8, 9, 1, '#7a5a3e');
    }
    box(3, cy + 18, bw - 2, 1, PAL.N);
    for (const tx of [18, 26, 34, 42]) {
      box(tx, cy - 6, 3, 7, PAL.k);
      box(tx + 1, cy - 5, 1, 5, PAL.y);
      box(tx - 1, cy - 7, 5, 2, PAL.k);
      box(tx, cy - 7, 3, 1, tx === 26 ? PAL.r : PAL.l);
    }
    for (const [mx, c] of [[84, PAL.y], [96, PAL.w], [108, PAL.y]]) {
      box(mx, cy - 4, 5, 6, PAL.k);
      box(mx + 1, cy - 3, 3, 4, c);
      box(mx + 5, cy - 2, 1, 2, PAL.k);
    }
    const lx = TAV_BAR_LAMP.x;
    box(lx - 3, cy - 8, 7, 9, PAL.k); // the lamp on the bar (its flame is live)
    box(lx - 2, cy - 7, 5, 7, PAL.D);
    box(lx - 1, cy - 6, 3, 5, '#2a1d15');

    // The balcony's front: its floor beam and the rail, drawn over its folk.
    g = tavLoft.getContext('2d');
    const L = TAV_LOFT;
    box(L.x, L.floor, L.w, 6, PAL.k);
    box(L.x, L.floor + 1, L.w, 4, PAL.N);
    box(L.x, L.floor + 1, L.w, 1, PAL.n);
    for (let x = L.x + 3; x < L.x + L.w; x += 6) {
      box(x, L.rail + 2, 2, L.floor - L.rail - 2, PAL.k);
      box(x, L.rail + 2, 1, L.floor - L.rail - 2, PAL.n);
    }
    box(L.x, L.rail, L.w, 3, PAL.k);
    box(L.x, L.rail, L.w, 2, '#8a6444');
    box(L.x, L.rail, L.w, 1, '#b48a63');
    for (const px of [L.x, L.x + 118, L.x + L.w - 6]) {
      box(px, L.rail - 3, 6, L.floor - L.rail + 9, PAL.k);
      box(px + 1, L.rail - 2, 4, L.floor - L.rail + 7, PAL.n);
    }
  })();

  // Half-width of an arched doorway's row y: round on top (from y top), straight below.
  function archHalf(y, top, hw) {
    if (y < top) return 0;
    const dy = top + hw - y;
    return dy <= 0 ? hw : Math.floor(Math.sqrt(Math.max(0, hw * hw - dy * dy)));
  }

  function buildTavProp(p) {
    if (p.kind === 'bar' || p.kind === 'regular' || p.kind === 'thrower') return;
    if (p.kind === 'firewood' || p.kind === 'crates' || p.kind === 'barrel') {
      buildHideProp(p);
      return;
    }
    if (p.kind === 'dog') {
      p.img = SPR.dog[0];
      return;
    }
    const size = { device: [18, 30], hearth: [36, 56], pub: [44, 22], cards: [44, 22], kegs: [40, 30], booth: [56, 24], stage: [104, 44], darts: [16, 40], wrestle: [36, 16] }[p.kind];
    p.img = document.createElement('canvas');
    p.img.width = size[0];
    p.img.height = size[1];
    const g = p.img.getContext('2d');
    const box = (x, y, w, h, c) => {
      g.fillStyle = c;
      g.fillRect(x, y, w, h);
    };
    const stool = (sx, sy) => {
      box(sx, sy, 6, 3, PAL.k);
      box(sx + 1, sy, 4, 2, '#9a7350');
      box(sx + 2, sy + 3, 2, 5, PAL.k);
    };
    if (p.kind === 'device') {
      // A brass console on a post: a screen (lit live), dials and a lever.
      box(7, 14, 4, 14, PAL.k);
      box(8, 14, 2, 14, PAL.D);
      box(3, 26, 12, 4, PAL.k);
      box(4, 27, 10, 2, PAL.D);
      box(1, 1, 16, 15, PAL.k);
      box(2, 2, 14, 13, '#c8a06a');
      box(2, 2, 14, 1, PAL.y);
      box(2, 14, 14, 1, '#9a7350');
      box(4, 4, 10, 7, PAL.k);
      box(5, 5, 8, 5, '#10202c');
      box(4, 12, 2, 2, PAL.r);
      box(8, 12, 2, 2, PAL.g);
      box(12, 12, 2, 2, PAL.B);
      box(16, 4, 1, 7, PAL.k); // the lever
      box(17, 3, 1, 3, PAL.k);
    } else if (p.kind === 'hearth') {
      // A stone hearth against the left wall: a chimney breast, a mantel, the firebox.
      for (let y = 0; y < 56; y++) {
        for (let x = 0; x < 36; x++) {
          const stone = ((Math.floor(x / 5 + (Math.floor(y / 4) % 2) * 0.5)) + Math.floor(y / 4)) % 3;
          box(x, y, 1, 1, ['#6a7a90', PAL.d, '#5a687c'][stone]);
          if (y % 4 === 0) box(x, y, 1, 1, PAL.D);
        }
      }
      box(0, 0, 36, 1, PAL.k);
      box(0, 0, 1, 56, PAL.k);
      box(35, 0, 1, 56, PAL.k);
      box(0, 22, 36, 5, PAL.k);
      box(1, 23, 34, 3, PAL.n);
      box(1, 23, 34, 1, '#9a7350');
      box(5, 17, 3, 6, PAL.k); // a candle, a mug and a skull on the mantel
      box(6, 18, 1, 5, PAL.w);
      box(26, 18, 5, 5, PAL.k);
      box(27, 19, 3, 3, PAL.y);
      box(15, 17, 6, 6, PAL.k);
      box(16, 18, 4, 3, PAL.l);
      box(16, 19, 1, 1, PAL.k);
      box(19, 19, 1, 1, PAL.k);
      box(17, 21, 2, 1, PAL.l);
      box(6, 30, 24, 23, PAL.k); // the firebox
      box(7, 31, 22, 22, '#1a0e0a');
      box(7, 52, 22, 1, '#3a1a10');
      box(9, 49, 18, 3, PAL.N); // the logs
      box(9, 49, 18, 1, PAL.n);
      box(2, 53, 32, 3, '#5a687c');
      box(2, 53, 32, 1, PAL.l);
    } else if (p.kind === 'pub' || p.kind === 'cards') {
      // A round table with a stool at each end and a candle stub; the patrons sit
      // on the stools, drawn live (drawPubTable), with their mugs.
      stool(1, 14);
      stool(37, 14);
      const top = [[14, 16], [12, 20], [11, 22], [12, 20], [14, 16]];
      top.forEach(([x, w], i) => box(x, 6 + i, w, 1, PAL.k));
      top.forEach(([x, w], i) => box(x + 1, 6 + i, w - 2, 1, i < 3 ? (p.kind === 'cards' ? '#3a7a4a' : '#9a7350') : '#7a5a3e'));
      box(21, 11, 3, 9, PAL.k);
      box(22, 11, 1, 9, PAL.N);
      box(18, 20, 9, 2, PAL.k);
      if (p.kind === 'pub') {
        box(21, 2, 3, 6, PAL.k);
        box(22, 3, 1, 4, PAL.w);
      }
    } else if (p.kind === 'kegs') {
      // Five kegs end-on, three below and two on top, with hoops and a tap.
      const keg = (x, y) => {
        box(x + 2, y, 9, 13, PAL.k);
        box(x, y + 2, 13, 9, PAL.k);
        box(x + 1, y + 1, 11, 11, PAL.k);
        box(x + 2, y + 1, 9, 11, '#8a6444');
        box(x + 1, y + 2, 11, 9, '#8a6444');
        box(x + 3, y + 3, 7, 7, '#9a7350');
        box(x + 5, y + 5, 3, 3, '#6a4a30');
        box(x + 1, y + 2, 11, 1, PAL.D);
        box(x + 1, y + 10, 11, 1, PAL.D);
      };
      keg(0, 17);
      keg(13, 17);
      keg(26, 17);
      keg(6, 5);
      keg(19, 5);
      box(17, 26, 4, 2, PAL.l);
    } else if (p.kind === 'booth') {
      // The banker's booth: a counter (he stands behind it, drawn live) with a ledger and coins.
      box(0, 0, 56, 24, PAL.k);
      box(1, 1, 54, 5, '#9a7350');
      box(1, 1, 54, 1, '#b48a63');
      box(1, 6, 54, 17, '#6a4a30');
      for (let x = 5; x < 52; x += 12) {
        box(x, 8, 9, 12, '#5e4028');
        box(x, 8, 9, 1, '#7a5a3e');
      }
      box(1, 22, 54, 1, PAL.N);
      box(6, 1, 12, 4, PAL.k); // the ledger
      box(7, 1, 5, 3, PAL.w);
      box(12, 1, 5, 3, PAL.l);
      for (const [cx2, cy2] of [[40, 3], [43, 3], [42, 1], [47, 3]]) {
        box(cx2, cy2, 3, 2, PAL.k);
        box(cx2, cy2, 2, 1, PAL.y);
      }
    } else if (p.kind === 'stage') {
      // The bard's stage: a plank platform with a lit front edge, candles along it
      // (lit live), a stool and his hat for coins.
      box(0, 0, 104, 34, PAL.k);
      for (let y = 1; y < 34; y += 5) {
        box(1, y, 102, 5, (y / 5) % 2 < 1 ? '#7a5a3e' : '#6e5038');
        box(1, y + 4, 102, 1, '#4a3222');
        for (let x = 6 + ((y * 7) % 23); x < 102; x += 31) box(x, y, 1, 4, '#4a3222');
      }
      box(0, 34, 104, 10, PAL.k);
      box(1, 34, 102, 2, '#b48a63');
      box(1, 36, 102, 7, '#5e4028');
      for (let x = 4; x < 100; x += 12) box(x, 37, 8, 5, '#4a3222');
      for (const x of [10, 36, 62, 88]) {
        box(x, 29, 3, 5, PAL.k); // the candle stubs along the front
        box(x + 1, 30, 1, 4, PAL.w);
      }
      box(82, 10, 8, 3, PAL.k); // the stool
      box(83, 10, 6, 2, '#9a7350');
      box(84, 13, 1, 6, PAL.k);
      box(88, 13, 1, 6, PAL.k);
      box(18, 20, 11, 4, PAL.k); // the hat, with coins in it
      box(19, 21, 9, 2, PAL.r);
      box(20, 20, 2, 1, PAL.y);
      box(24, 20, 2, 1, PAL.y);
    } else if (p.kind === 'darts') {
      // The dartboard on a post: rings round a bullseye.
      box(7, 14, 3, 26, PAL.k);
      box(8, 14, 1, 26, PAL.n);
      box(4, 37, 9, 3, PAL.k);
      for (let y = 0; y < 15; y++) {
        for (let x = 0; x < 16; x++) {
          const r = Math.hypot(x - 7.5, y - 7);
          if (r > 7.6) continue;
          box(x, y, 1, 1, r > 6.6 ? PAL.k : r > 5.2 ? PAL.N : r > 3.8 ? (Math.floor(Math.atan2(y - 7, x - 7.5) * 3) % 2 ? PAL.r : PAL.w) : r > 2.2 ? PAL.g : r > 1 ? PAL.k : PAL.r);
        }
      }
    } else {
      // The arm-wrestling table: a small square top on a post, a stool each side.
      stool(0, 8);
      stool(30, 8);
      box(9, 2, 18, 6, PAL.k);
      box(10, 3, 16, 3, '#9a7350');
      box(10, 3, 16, 1, '#b48a63');
      box(10, 6, 16, 1, '#6a4a30');
      box(16, 8, 4, 6, PAL.k);
      box(13, 14, 10, 2, PAL.k);
    }
  }
  for (const p of TAV_PROPS) buildTavProp(p);

  function enterTavern(spot) {
    const p = TAV_STARTS[spot];
    tavGo = null;
    tavFx.embers = [];
    tavFx.steam = [];
    tavFx.notes = [];
    tavernCrowd();
    enterRoom('tavern', p.x, p.y);
    walker.face = p.face;
  }

  // GO: shut the panel and start the door sequence (a locked stage won't open).
  function tavernGo() {
    if (selected >= unlocked) {
      sfx.deny();
      return;
    }
    roomPanel = null;
    talk = null;
    walker.near = null;
    tavGo = { phase: 'open', t: 0 };
    tone('sawtooth', 90, 60, 0.5, 0.025); // the door groans open
    tone('triangle', 300, 520, 0.4, 0.02);
  }

  // The door sequence: the door swings open, the hero walks to it and through it,
  // then the screen fades into the run. Keys are ignored meanwhile.
  function tavernBusy(dt) {
    if (!tavGo) return false;
    tavGo.t += dt;
    roomClock += dt;
    updateRoomPet(dt);
    walker.t += dt;
    if (tavGo.phase === 'open') {
      walker.moving = false;
      if (tavGo.t >= TAV_DOOR_TIME) tavGo.phase = 'walk';
      return true;
    }
    if (tavGo.phase === 'walk') {
      const cx = TAV_STAGE_DOOR.x + TAV_STAGE_DOOR.w / 2;
      // Line up with the door first, then go in.
      const tx = cx;
      const ty = Math.abs(walker.x - cx) > 0.5 ? Math.max(walker.y, TAV_TOP + 4) : TAV_WALL - 8;
      const dx = tx - walker.x;
      const dy = ty - walker.y;
      const d = Math.hypot(dx, dy);
      const step = ROOM_SPEED * 0.9 * dt;
      walker.moving = true;
      if (dx) walker.face = Math.sign(dx);
      if (d <= step) {
        walker.x = tx;
        walker.y = ty;
        if (ty === TAV_WALL - 8) {
          tavGo.phase = 'gone';
          fadeTo(() => {
            tavGo = null;
            startRun(selected);
          });
        }
      } else {
        walker.x += (dx / d) * step;
        walker.y += (dy / d) * step;
      }
    }
    return true;
  }

  // ------------------------------------------------------- tavern life
  // The regulars. Four tables, two each side of the aisle, with a patron on each
  // stool, and a hunter leaning on the bar who chats with the storyteller. Each
  // group runs short, unheard conversations (TAV_CHAT; the hero hears one by talking to them), sips, laughs and toasts;
  // the server carries a tray from the bar round the tables and refills their mugs.
  // A table is an NPC too: walk up to it and they turn and talk to the hero. All of
  // it runs on roomClock and tavernLife, so it freezes under a panel.
  const TAV_TABLES = [
    { x: 150, y: 184, seats: ['green', 'orange'], name: 'HUNTERS', row: 'top' },
    { x: 150, y: 282, seats: ['farmer', 'sailor'], name: 'LOCALS', row: 'bottom' },
    { x: 370, y: 184, seats: ['blue', 'red'], name: 'HUNTERS', row: 'top' },
    { x: 370, y: 282, seats: [null, 'stranger'], name: 'STRANGER', row: 'bottom' },
    { x: 226, y: 232, seats: ['yellow', 'grey'], name: 'VETERANS', row: 'mid' },
    { x: 440, y: 232, seats: ['brown', 'teal'], name: 'TRAPPERS', row: 'mid' },
  ];
  const TAV_REGULAR = { x: 130, y: 152 }; // the hunter at the bar: feet
  const PUB_W = 44; // a table with its two stools
  // Conversations, one list per group (tables, then the bar). A line is [who, text]:
  // who is the seat (0 or 1; at the bar 0 is the storyteller), or 'laugh' or
  // 'toast' for both. { need: i } only after stage i's boss is beaten, { before: i }
  // only until then. Only characters the 3x5 font has.
  const TAV_CHAT = [
    [
      [[0, 'THE QUEEN NEARLY HAD ME.'], [1, 'SHOOT THE EGGS FIRST.'], [0, 'NOW YOU TELL ME.']],
      [[1, 'MY DASH SAVED ME TWICE.'], [0, 'MY LEGS SAVED ME ONCE.'], ['laugh', 'HA HA HA!']],
      [[0, 'TO THE HIVE!'], ['toast', 'CHEERS!']],
      [[1, 'BARRELS HIDE THE GOOD STUFF.'], [0, 'AND THE BAD STUFF.']],
      { before: 0, lines: [[0, 'NOBODY BEATS THE QUEEN.'], [1, 'NOT YET.']] },
      { need: 0, lines: [[1, 'HEARD THE QUEEN FELL.'], [0, 'ABOUT TIME.'], ['toast', 'TO THE NEW ONE!']] },
    ],
    [
      [[0, 'THE BUGS ATE MY CABBAGES.'], [1, 'THE CRABS ATE MY BOAT.'], [0, 'YOU WIN.']],
      [[1, 'STAY OUT OF THE SURF.'], [0, 'I CANNOT SWIM ANYWAY.']],
      [[0, 'ONE MORE ROUND.'], [1, 'YOU SAID THAT THREE ROUNDS AGO.'], ['laugh', 'HAR HAR!']],
      [[1, 'THE SEA WAS CALM ONCE.'], [0, 'SO WAS MY FARM.'], ['toast', 'TO CALMER DAYS.']],
      { before: 3, lines: [[1, 'THE KING CRAB SPINS. DUCK.'], [0, 'I ALWAYS DUCK.']] },
      { need: 3, lines: [[1, 'THE KING CRAB IS DOWN!'], [0, 'CRAB SUPPER THEN.'], ['laugh', 'HAR HAR!']] },
    ],
    [
      [[0, 'WEBS EVERYWHERE IN THE FOREST.'], [1, 'DASH THROUGH THEM.']],
      [[1, 'THE MANTIS HIDES. LOOK CLOSE.'], [0, 'I LOOKED. IT LOOKED BACK.']],
      [[0, 'TO OUR LOST HELMETS.'], ['toast', 'CHEERS!']],
      [[1, 'THE SLUGS MAKE YOU DIZZY.'], [0, 'THAT IS JUST THE ALE.'], ['laugh', 'HA HA!']],
      { before: 1, lines: [[0, 'THE SPORE KING BURROWS.'], [1, 'WATCH THE GROUND MOVE.']] },
      { need: 1, lines: [[0, 'SOMEONE BEAT THE SPORE KING.'], [1, 'SOMEONE BRAVE.']] },
    ],
    [
      [[1, '...']],
      [[1, 'THE OLD MAN KNOWS.']],
      [[1, 'NOT EVERY BUG IS AN ENEMY.']],
      { need: 4, lines: [[1, 'SO. THE BREWMASTER FELL.'], [1, 'IT BEGINS.']] },
    ],
    [
      [[0, 'I REMEMBER THE FIRST SWARM.'], [1, 'YOU REMEMBER EVERYTHING.'], [0, 'AND I TELL IT TOO.']],
      [[1, 'MY KNEES PREDICT RAIN.'], [0, 'MINE PREDICT BUGS.'], ['laugh', 'HAR HAR!']],
      [[0, 'TO OLD WOUNDS.'], ['toast', 'AND NEW ONES!']],
      [[1, 'THE SPITTERS AIM HIGH.'], [0, 'SO DUCK LOW.']],
      { before: 4, lines: [[0, 'SOMETHING BREWS IN THE CELLAR.'], [1, 'THE ALE MOVES ON ITS OWN.']] },
      { need: 4, lines: [[1, 'NO MORE ROACHES IN THE CELLAR.'], [0, 'THE ALE TASTES BETTER TOO.'], ['toast', 'CHEERS!']] },
    ],
    [
      [[0, 'I SET A TRAP FOR A MOTH.'], [1, 'AND THEN.'], [0, 'I CAUGHT MY OWN BOOT.'], ['laugh', 'HA HA HA!']],
      [[1, 'BEETLES CHARGE STRAIGHT.'], [0, 'SO STEP ASIDE.'], [1, 'EASY TO SAY.']],
      [[0, 'FIREFLIES MAKE GOOD PETS.'], [1, 'WASPS MAKE BETTER ONES.']],
      [[1, 'TO A FULL NET.'], ['toast', 'CHEERS!']],
      { before: 2, lines: [[0, 'THE FOREST HAS A MOTHER.'], [1, 'A SPIDER MOTHER. A BIG ONE.']] },
      { need: 2, lines: [[0, 'THE MATRIARCH IS GONE.'], [1, 'GOOD. I HATE WEBS.']] },
    ],
    [
      [[1, 'ANOTHER ONE.'], [0, 'YOU HAVE HAD SIX.'], [1, 'SO MAKE IT SEVEN.']],
      [[1, 'TELL ME A STORY.'], [0, 'NOT TONIGHT.']],
      [[0, 'YOUR TAB IS LONG.'], [1, 'SO ARE MY STORIES.'], ['laugh', 'HA!']],
    ],
  ];
  const CHAT_LINE = 2.4; // seconds a line lasts
  const CHAT_TYPE = 30; // letters per second, for how long a mouth moves
  const CHAT_GAP = [3, 8]; // seconds between a group's conversations
  const CHAT_MAX = 3; // groups talking at once (one per row)
  const SIP_GAP = [4, 9];
  const SIP_TIME = 0.9;
  const SERVER_SPEED = 30;
  const SERVER_PATH = [
    { x: 181, y: 124, stop: 'bar' }, // the kitchen hatch, for the plates
    { x: 206, y: 160 },
    { x: 200, y: 190, stop: 0 },
    { x: 220, y: 238, stop: 4 },
    { x: 200, y: 288, stop: 1 },
    { x: 320, y: 316 },
    { x: 364, y: 288, stop: 3 },
    { x: 364, y: 262 },
    { x: 434, y: 238, stop: 5 },
    { x: 420, y: 212 },
    { x: 364, y: 190, stop: 2 },
    { x: 320, y: 150 },
    { x: 220, y: 136 },
  ];
  const TAV_SERVER = { key: 'server', name: 'SERVER', x: 181, y: 124, color: PAL.o, bubbleY: 94 };
  const TAV_SERVER_LINES = ['WHAT CAN I GET YOU.', 'COMING THROUGH!', 'MIND THE DOG.', 'THE STEW IS... WARM.', 'NO FIGHTING INSIDE.'];
  // Each group's talk and each seat's sip: reset by tavernCrowd() on entering.
  let tavChat = [];
  let tavServer = null;
  const tavSound = { crackle: 0 };
  const TAV_TABLE_NPCS = TAV_TABLES.map((t, i) => ({ key: 't' + i, name: t.name, x: t.x + PUB_W / 2, color: PAL.y, bubbleY: t.y - 25 }));
  TAV_NPCS.push(...TAV_TABLE_NPCS, TAV_SERVER);

  // Where a group's talkers are, by seat: x, and y just over their heads.
  function chatSpots(i) {
    if (i === TAV_TABLES.length) {
      return [{ x: TAV_NPCS[0].x, y: ROOMS.tavern.bubbleY }, { x: TAV_REGULAR.x, y: TAV_REGULAR.y - 30 }];
    }
    const t = TAV_TABLES[i];
    return t.seats.map((k, s) => ({ x: t.x + (s ? PUB_W - 5 : 5), y: t.y - 25 }));
  }

  function tavRand(a, b) {
    return a + Math.random() * (b - a);
  }

  function tavernCrowd() {
    tavChat = TAV_CHAT.map(() => ({ convo: null, line: 0, t: 0, wait: tavRand(0.5, 5), last: -1, sip: [tavRand(1, 6), tavRand(1, 6)], laugh: 0, toast: 0, refill: 0 }));
    tavServer = { at: 0, x: SERVER_PATH[0].x, y: SERVER_PATH[0].y, wait: 1.5, tray: 0, face: 1, t: 0, moving: false };
    TAV_SERVER.x = tavServer.x;
    // What the tables say to the hero depends on how far he has got.
    const last = Math.max(-1, ...beaten);
    const cheer = last >= 0 ? ['THAT IS THE ONE WHO BEAT THE ' + TYPES[STAGES[last].boss].name + '!'] : ['FRESH MEAT. WELCOME.'];
    TAV_LINES.t0 = ['PULL UP A STOOL.', 'WATCH THE SPITTERS.', ...cheer];
    TAV_LINES.t1 = ['THE BUGS ATE MY CABBAGES.', 'YOU LOOK HUNGRY. EAT.', 'I SAILED ALL FIVE SEAS. TWO WERE PUDDLES.'];
    TAV_LINES.t2 = ['WE ARE OFF DUTY.', 'BUY US A ROUND. THEN WE TALK.', ...cheer];
    TAV_LINES.t3 = ['...', 'NOT YET.', 'ASK THE STORYTELLER ABOUT THE HIVE.'];
    TAV_LINES.t4 = ['BACK IN MY DAY THE BUGS WERE BIGGER.', 'SIT. HEAR A WAR STORY.', ...cheer];
    TAV_LINES.t5 = ['WANT A NET. CHEAP.', 'WE CATCH WHAT YOU MISS.', 'THE FOREST IS QUIET TONIGHT.'];
    tavGamesReset();
    TAV_LINES.server = TAV_SERVER_LINES;
  }

  // The conversations a group can have now.
  function chatsFor(i) {
    return TAV_CHAT[i]
      .map((c, k) => ({ c, k }))
      .filter(({ c }) => Array.isArray(c) || (c.need !== undefined ? beaten.has(c.need) : !beaten.has(c.before)))
      .map(({ c, k }) => ({ lines: Array.isArray(c) ? c : c.lines, k }));
  }

  // A group drops its own chatter while the hero talks to it.
  function chatHushed(i) {
    return !!talk && chatOf(talk.s) === i;
  }

  // The group an NPC belongs to: a table, or the bar for the storyteller; else -1.
  function chatOf(s) {
    return s === TAV_NPCS[0] ? TAV_TABLES.length : TAV_TABLE_NPCS.indexOf(s);
  }

  // Talked to again, a group tells the hero one of its conversations, page by page.
  function tavernStory(s) {
    const i = chatOf(s);
    if (i < 0 || (i === TAV_TABLES.length && Math.random() < 0.5)) return null;
    const c = tavChat[i];
    const opts = chatsFor(i).filter((o) => o.k !== c.last);
    const pick = opts[Math.floor(Math.random() * opts.length)];
    c.last = pick.k;
    const seats = i === TAV_TABLES.length ? [null, 'purple'] : TAV_TABLES[i].seats;
    let who = 0;
    return pick.lines.map(([w, text]) => {
      who = typeof w === 'number' ? w : 1 - who; // a laugh or a toast is led by the other one
      return { text, line: [w, text], ...(seats[who] ? patronFace(seats[who]) : faceOf(s)) };
    });
  }

  // Each page of a story plays at the table too: mouths, laughs and toasts.
  function tavernPage(t) {
    const i = chatOf(t.s);
    if (i < 0) return;
    const c = tavChat[i];
    const line = t.pages[t.i].line;
    c.convo = line ? [line] : null;
    c.line = 0;
    c.t = 0;
    if (line) chatLineStart(i, c);
  }

  function tavernTalkEnd(t) {
    const i = chatOf(t.s);
    if (i < 0) return;
    tavChat[i].convo = null;
    tavChat[i].wait = tavRand(...CHAT_GAP);
  }

  function chatRow(i) {
    return i === TAV_TABLES.length ? 'bar' : TAV_TABLES[i].row;
  }

  function updateChat(dt) {
    const talking = tavChat.filter((c) => c.convo);
    tavChat.forEach((c, i) => {
      c.laugh = Math.max(0, c.laugh - dt);
      c.toast = Math.max(0, c.toast - dt);
      c.refill = Math.max(0, c.refill - dt);
      for (let s = 0; s < 2; s++) {
        if ((c.sip[s] -= dt) < -SIP_TIME) c.sip[s] = tavRand(...SIP_GAP);
      }
      if (chatHushed(i)) return;
      if (!c.convo) {
        if ((c.wait -= dt) > 0) return;
        if (talking.length >= CHAT_MAX || talking.some((o) => chatRow(tavChat.indexOf(o)) === chatRow(i))) {
          c.wait = tavRand(0.5, 1.5);
          return;
        }
        const opts = chatsFor(i).filter((o) => o.k !== c.last);
        const pick = opts[Math.floor(Math.random() * opts.length)];
        c.convo = pick.lines;
        c.last = pick.k;
        c.line = 0;
        c.t = 0;
        talking.push(c);
        chatLineStart(i, c);
        return;
      }
      c.t += dt;
      if (c.t >= CHAT_LINE) {
        c.line++;
        c.t = 0;
        if (c.line >= c.convo.length) {
          c.convo = null;
          c.wait = tavRand(...CHAT_GAP);
        } else {
          chatLineStart(i, c);
        }
      }
    });
  }

  // A laugh shakes both talkers; a toast lifts both mugs and clinks them.
  function chatLineStart(i, c) {
    const who = c.convo[c.line][0];
    if (who === 'laugh') {
      c.laugh = 1.2;
      const sp = chatSpots(i)[1];
      crowdLaugh(Math.max(0, 1 - Math.hypot(walker.x - sp.x, walker.y - (sp.y + 30)) / 150));
    } else if (who === 'toast') {
      c.toast = 1.2;
      tone('sine', 1900, 1800, 0.12, 0.02, 0.35);
      tone('sine', 2500, 2400, 0.1, 0.014, 0.38);
    }
  }

  // The server: a loop from the bar round the tables, stopping at each. She waits
  // while the hero stands in her way, and is not solid, so she never blocks him.
  function updateServer(dt) {
    const sv = tavServer;
    sv.t += dt;
    sv.moving = false;
    if (talk && talk.s === TAV_SERVER) {
      // She stops to talk.
    } else if (sv.wait > 0) {
      sv.wait -= dt;
    } else {
      const to = SERVER_PATH[(sv.at + 1) % SERVER_PATH.length];
      const dx = to.x - sv.x;
      const dy = to.y - sv.y;
      const d = Math.hypot(dx, dy);
      const step = SERVER_SPEED * dt;
      const nx = sv.x + (dx / (d || 1)) * Math.min(step, d);
      const ny = sv.y + (dy / (d || 1)) * Math.min(step, d);
      if (Math.hypot(walker.x - nx, walker.y - ny) < 10 && Math.hypot(walker.x - nx, walker.y - ny) < Math.hypot(walker.x - sv.x, walker.y - sv.y)) {
        // The hero is in the way: wait for him.
      } else if (d <= step) {
        sv.x = to.x;
        sv.y = to.y;
        sv.at = (sv.at + 1) % SERVER_PATH.length;
        if (to.stop === 'bar') {
          sv.wait = 2;
          sv.tray = 4;
          tavFx.plates = 0; // she takes the plates off the hatch
          tavFx.plateT = tavRand(2, 4);
        } else if (to.stop !== undefined) {
          sv.wait = 1.4;
          sv.tray = Math.max(0, sv.tray - 1);
          tavChat[to.stop].refill = 1;
          tone('triangle', 900, 700, 0.06, 0.006);
        }
      } else {
        sv.x = nx;
        sv.y = ny;
        sv.moving = true;
        if (Math.abs(dx) > 0.5) sv.face = Math.sign(dx);
      }
    }
    TAV_SERVER.x = Math.round(sv.x);
    TAV_SERVER.bubbleY = Math.round(sv.y) - 30;
  }

  // Crowd noise: a room full of people talking, synthesized like everything else.
  // CROWD_VOICES voices, each a buzzing sawtooth through two formant filters whose
  // vowel, pitch and loudness change every syllable (with pauses between phrases),
  // over a low rumble of noise, all muffled by a lowpass as if from across the room.
  // updateCrowd runs every frame: the crowd swells in as the hero enters the
  // tavern, is a little louder near the tables, ducks under a panel, and fades out
  // anywhere else, or when muted.
  const CROWD_VOICES = 7;
  const CROWD_VOL = 0.065;
  let crowd = null; // the audio graph, built the first time it's needed
  let crowdLevel = 0; // the gain it's heading for

  function buildCrowd() {
    const out = actx.createGain();
    out.gain.value = 0;
    out.connect(master);
    const room = actx.createBiquadFilter();
    room.type = 'lowpass';
    room.frequency.value = 1700;
    room.Q.value = 0.5;
    room.connect(out);
    // The rumble: brown noise, looped, low and soft.
    const len = actx.sampleRate * 2;
    const buf = actx.createBuffer(1, len, actx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0, last = 0; i < len; i++) {
      last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02;
      d[i] = last * 3.5;
    }
    const bed = actx.createBufferSource();
    bed.buffer = buf;
    bed.loop = true;
    const bedLp = actx.createBiquadFilter();
    bedLp.type = 'lowpass';
    bedLp.frequency.value = 450;
    const bedGain = actx.createGain();
    bedGain.gain.value = 0.5;
    bed.connect(bedLp);
    bedLp.connect(bedGain);
    bedGain.connect(room);
    bed.start();
    const voices = [];
    for (let i = 0; i < CROWD_VOICES; i++) {
      const osc = actx.createOscillator();
      osc.type = 'sawtooth';
      const pitch = tavRand(95, 230);
      osc.frequency.value = pitch;
      const amp = actx.createGain();
      amp.gain.value = 0;
      const f1 = actx.createBiquadFilter();
      f1.type = 'bandpass';
      f1.Q.value = 6;
      f1.frequency.value = 600;
      const f2 = actx.createBiquadFilter();
      f2.type = 'bandpass';
      f2.Q.value = 9;
      f2.frequency.value = 1500;
      osc.connect(f1);
      osc.connect(f2);
      f1.connect(amp);
      f2.connect(amp);
      amp.connect(room);
      osc.start();
      voices.push({ osc, f1, f2, amp, pitch, next: tavRand(0, 1) });
    }
    return { out, room, voices };
  }

  function updateCrowd(dt) {
    let target = 0;
    if (state === 'tavern' && !muted && volume > 0) {
      // A little louder up close to the tables.
      let near = Infinity;
      for (const t of TAV_TABLES) near = Math.min(near, Math.hypot(walker.x - (t.x + PUB_W / 2), walker.y - t.y));
      target = CROWD_VOL * (roomPanel ? 0.35 : talk ? 0.5 : 0.75 + 0.25 * Math.max(0, 1 - near / 120));
    }
    crowdLevel = target;
    if (!actx || !master) return;
    if (!crowd) {
      if (!target) return;
      crowd = buildCrowd();
    }
    const now = actx.currentTime;
    crowd.out.gain.setTargetAtTime(target, now, 0.4);
    if (!target && crowd.out.gain.value < 0.0005) return; // silent: no syllables needed
    for (const v of crowd.voices) {
      if ((v.next -= dt) > 0) continue;
      if (Math.random() < 0.18) {
        // A breath between phrases, and a new speaker's pitch after it.
        v.amp.gain.setTargetAtTime(0, now, 0.05);
        v.next = tavRand(0.3, 1.4);
        v.pitch = tavRand(95, 230);
        continue;
      }
      const syl = tavRand(0.11, 0.28);
      const a = tavRand(0.35, 1);
      v.next = syl;
      v.f1.frequency.setTargetAtTime(tavRand(300, 850), now, 0.03);
      v.f2.frequency.setTargetAtTime(tavRand(900, 2300), now, 0.03);
      v.osc.frequency.setTargetAtTime(v.pitch * tavRand(0.88, 1.18), now, 0.05);
      v.amp.gain.setTargetAtTime(a, now, 0.02);
      v.amp.gain.setTargetAtTime(a * 0.25, now + syl * 0.6, 0.04);
    }
  }

  // A laugh from a table: a few voices going "ha ha ha", falling in pitch,
  // through the crowd's muffled room, louder the closer the hero is (k 0 to 1).
  function crowdLaugh(k) {
    if (!crowd || !crowdLevel) return;
    const now = actx.currentTime;
    for (let n = 0; n < 2; n++) {
      const osc = actx.createOscillator();
      osc.type = 'sawtooth';
      const f1 = actx.createBiquadFilter();
      f1.type = 'bandpass';
      f1.Q.value = 5;
      f1.frequency.value = 750;
      const f2 = actx.createBiquadFilter();
      f2.type = 'bandpass';
      f2.Q.value = 7;
      f2.frequency.value = 1250;
      const amp = actx.createGain();
      amp.gain.value = 0;
      osc.connect(f1);
      osc.connect(f2);
      f1.connect(amp);
      f2.connect(amp);
      amp.connect(crowd.room);
      const p = tavRand(170, 290);
      const start = now + n * 0.07;
      const hits = 4 + Math.floor(Math.random() * 3);
      const gap = tavRand(0.11, 0.15);
      const loud = (0.5 + 1.5 * k) / (crowdLevel / CROWD_VOL || 1);
      for (let h = 0; h < hits; h++) {
        const t = start + h * gap;
        osc.frequency.setValueAtTime(p * (1 - h * 0.04), t);
        amp.gain.setTargetAtTime(loud * (1 - h * 0.12), t, 0.01);
        amp.gain.setTargetAtTime(0, t + gap * 0.5, 0.025);
      }
      osc.start(now);
      osc.stop(start + hits * gap + 0.3);
    }
  }

  // The hearth crackling when the hero is near it (the crowd is updateCrowd).
  function updateTavernSound(dt) {
    const h = TAV_PROPS[2];
    const d = Math.hypot(walker.x - (h.x + 18), walker.y - (h.y + h.h));
    if (d < 100 && (tavSound.crackle -= dt) <= 0) {
      tavSound.crackle = tavRand(0.08, 0.5);
      tone('square', tavRand(80, 160), 40, 0.03, 0.003 + 0.006 * (1 - d / 100));
    }
  }

  // A seated patron: body over bent legs on a stool, facing fx (1 right, -1 left),
  // with a mug in hand while sipping or toasting.
  // A seated patron (14x12 on folk legs, x and y the body's corner): their mouth
  // moves while their line types out or they laugh (or, toHero, while the table's
  // line to the hero does).
  function drawPatron(k, x, y, fx, c, s, mugX, mugY, toHero) {
    const flip = fx < 0;
    const sipping = c.sip[s] < 0;
    const shake = c.laugh > 0 ? Math.round(Math.sin(c.laugh * 40 + s)) : 0;
    const lean = c.refill > 0 ? fx : 0;
    const tilt = sipping ? -fx : 0;
    const talking = toHero || c.laugh > 0 || (c.convo && talkerIs(c, s) && c.t * CHAT_TYPE < c.convo[c.line][1].length);
    drawSprite(SPR.folkSeated, x, y + 12, flip);
    drawSprite(SPR.patrons[k][talking && !sipping ? Math.floor(roomClock * 8) % 2 : 0], x + tilt + lean, y + shake, flip);
    // The mug: on the table, at the lips, or raised to the middle for a toast.
    let mx = mugX;
    let my = mugY;
    if (c.toast > 0) {
      mx = x + (fx > 0 ? 12 : -2);
      my = y + 2 - (c.toast < 0.9 && c.toast > 0.6 ? 1 : 0);
    } else if (sipping) {
      mx = x + (fx > 0 ? 10 : 0);
      my = y + 4;
    }
    drawMug(mx, my, c.refill > 0);
  }

  function talkerIs(c, s) {
    const who = c.convo[c.line][0];
    return who === s || who === 'laugh';
  }

  function drawMug(x, y, foam) {
    ctx.fillStyle = PAL.k;
    ctx.fillRect(x, y, 4, 5);
    ctx.fillStyle = PAL.y;
    ctx.fillRect(x + 1, y + 1, 2, 3);
    ctx.fillStyle = PAL.w;
    ctx.fillRect(x + 1, y + 1, 2, 1);
    if (foam) ctx.fillRect(x + 1, y - 1, 2, 2);
  }

  // A table with its patrons, drawn in the depth sort: stools and table from the
  // art, the patrons live, then the candle.
  function drawPubTable(p) {
    const i = p.table;
    const t = TAV_TABLES[i];
    const c = tavChat[i];
    const top = propTop(p);
    const near = walker.near && walker.near.key === 't' + i;
    ctx.drawImage(p.img, top.x, top.y);
    const py = top.y + 2;
    const speaker = t.seats[0] ? 0 : 1; // who answers the hero
    t.seats.forEach((k, s) => {
      if (!k) {
        drawMug(top.x + 13, top.y + 5, false); // a mug left for no one
        return;
      }
      let fx = s ? -1 : 1;
      if (near) fx = walker.x < top.x + (s ? PUB_W - 5 : 5) ? -1 : 1;
      const x = s ? top.x + PUB_W - 11 : top.x - 3;
      drawPatron(k, x, py, fx, c, s, top.x + (s ? 27 : 13), top.y + 5, s === speaker && tavTalking('t' + i));
    });
    drawCandleFlame(top.x + 22, top.y + 1);
    if (c.toast > 0 && c.toast < 0.9 && c.toast > 0.6) {
      // The clink: a spark between the mugs.
      ctx.fillStyle = PAL.w;
      const cx = top.x + 22;
      ctx.fillRect(cx, py - 3, 1, 3);
      ctx.fillRect(cx - 1, py - 2, 3, 1);
    }
  }

  // The hunter at the bar, leaning on it with his mug, turned to the storyteller.
  function drawRegular() {
    const c = tavChat[TAV_TABLES.length];
    const x = TAV_REGULAR.x - 7;
    const y = TAV_REGULAR.y - 16;
    const shake = c.laugh > 0 ? Math.round(Math.sin(c.laugh * 40)) : 0;
    const sipping = c.sip[1] < 0 || c.toast > 0;
    const talking = c.laugh > 0 || (c.convo && talkerIs(c, 1) && c.t * CHAT_TYPE < c.convo[c.line][1].length);
    drawShadow(TAV_REGULAR.x, TAV_REGULAR.y - 1, 9);
    drawSprite(SPR.folkLegs[0], x, y + 12, true);
    drawSprite(SPR.patrons.purple[talking && !sipping ? Math.floor(roomClock * 8) % 2 : 0], x, y + shake, true);
    drawMug(sipping ? x - 1 : x - 5, sipping ? y + 4 : TAV_COUNTER_Y - 1, c.refill > 0);
  }

  // The server with her tray, on the hero's legs.
  function drawServer() {
    const sv = tavServer;
    const x = sv.x - 7;
    const y = sv.y - 16;
    let legs = 0;
    if (sv.moving) legs = [1, 0, 2, 0][Math.floor(sv.t * 8) % 4];
    drawShadow(sv.x, sv.y - 1, 9);
    drawSprite(SPR.folkSkirt[legs], x, y + 12, sv.face < 0);
    drawSprite(SPR.server[tavTalking('server') ? Math.floor(roomClock * 8) % 2 : 0], x, y + (sv.moving ? Math.floor(sv.t * 8) % 2 : 0), sv.face < 0);
    // The tray, held up at one side, with what is left on it.
    const tx = sv.face > 0 ? x + 11 : x - 7;
    ctx.fillStyle = PAL.k;
    ctx.fillRect(tx, y + 5, 10, 2);
    ctx.fillStyle = PAL.l;
    ctx.fillRect(tx + 1, y + 5, 8, 1);
    for (let m = 0; m < Math.min(sv.tray, 2); m++) drawMug(tx + 1 + m * 4, y, false);
  }

  // ------------------------------------------------------- tavern corners
  // The kitchen hatch (the cook stirring, steam, plates for the server), the bard
  // on his stage (a plucked tune, louder near him), the games corner (darts, cards,
  // arm wrestling) and the balcony's crowd. It all runs in tavernLife, on
  // roomClock, so it freezes under a panel too.
  const TAV_BARD = { x: 60, y: 318 }; // his feet, on the stage
  const TAV_THROWER = { x: 562, y: 310 }; // the darts player's feet
  const TAV_BOARD = { x: 617, y: 273 }; // the dartboard's bullseye
  const DART_FLIGHT = 0.3;
  const TAV_LOFT_FOLK = [
    { k: 'loft1', x: 436, face: 1 },
    { k: 'loft2', x: 524, face: -1 },
    { k: 'loft3', x: 606, face: -1 },
  ];
  // The bard's tune: [step of the scale, beats], null a rest. BARD_NOTES is an A
  // minor pentatonic scale from the G below.
  const BARD_TUNE = [[1, 1], [3, 1], [5, 1], [3, 1], [6, 2], [5, 1], [3, 1], [1, 2], [0, 1], [1, 1], [3, 2], [5, 1], [6, 1], [8, 2], [6, 1], [5, 3], [null, 2],
    [5, 1], [6, 1], [5, 1], [3, 1], [2, 2], [3, 1], [1, 1], [0, 2], [1, 1], [3, 1], [2, 2], [1, 4], [null, 2]];
  const BARD_NOTES = [196, 220, 261.6, 293.7, 329.6, 392, 440, 523.3, 587.3];
  const BARD_BEAT = 0.24;
  const BARD_HEAR = 260; // how far away the tune can be heard
  let tavGames = null; // reset by tavernCrowd()

  function tavGamesReset() {
    tavGames = {
      bard: { next: 0.6, i: 0, strum: 0 },
      dart: null,
      dartT: tavRand(1, 2.5),
      stuck: [],
      wind: 0,
      armT: 0,
      armLen: tavRand(5, 9),
      armWin: 0,
      armSide: 0,
      cardT: tavRand(1, 3),
      card: 0,
      cardSide: 0,
      pile: 1,
    };
    tavFx.plates = 2;
    tavFx.plateT = 0;
  }

  // True while key is speaking a line in the dialogue box (their mouth moves).
  function tavTalking(key) {
    return !!talk && talk.s.key === key && talkTyping();
  }

  function tavNear(x, y, r) {
    return Math.max(0, 1 - Math.hypot(walker.x - x, walker.y - y) / r);
  }

  function updateCorners(dt) {
    const gm = tavGames;
    // The kitchen: a plate ready every few seconds, and steam off the pot.
    if (tavFx.plates < 2 && (tavFx.plateT -= dt) <= 0) {
      tavFx.plates++;
      tavFx.plateT = tavRand(3, 6);
    }
    if (Math.random() < dt * 3) tavFx.steam.push({ x: TAV_HATCH.x + 6 + Math.random() * 6, y: TAV_HATCH.sill - 10, t: 0, max: tavRand(1.6, 2.4), s: Math.random() * 6 });
    for (let i = tavFx.steam.length - 1; i >= 0; i--) {
      const p = tavFx.steam[i];
      p.t += dt;
      p.y -= 14 * dt;
      p.x += Math.sin(p.t * 2 + p.s) * 4 * dt;
      if (p.t >= p.max) tavFx.steam.splice(i, 1);
    }
    // The bard: the next note of his tune.
    const b = gm.bard;
    b.strum = Math.max(0, b.strum - dt);
    if ((b.next -= dt) <= 0) {
      const [n, len] = BARD_TUNE[b.i];
      b.i = (b.i + 1) % BARD_TUNE.length;
      b.next += len * BARD_BEAT;
      if (n !== null) {
        b.strum = 0.12;
        const k = tavNear(TAV_BARD.x, TAV_BARD.y, BARD_HEAR);
        if (k > 0) {
          const f = BARD_NOTES[n];
          tone('triangle', f, f * 0.996, len * BARD_BEAT * 1.3, 0.003 + 0.02 * k);
          tone('sine', f / 2, f / 2, len * BARD_BEAT, 0.008 * k);
        }
        if (Math.random() < 0.4) tavFx.notes.push({ x: TAV_BARD.x + 6, y: TAV_BARD.y - 18, t: 0, s: Math.random() * 6 });
      }
    }
    for (let i = tavFx.notes.length - 1; i >= 0; i--) {
      const p = tavFx.notes[i];
      p.t += dt;
      p.y -= 10 * dt;
      p.x += (6 + Math.sin(p.t * 4 + p.s) * 8) * dt;
      if (p.t >= 1.8) tavFx.notes.splice(i, 1);
    }
    // Darts: one every few seconds, after a wind-up; with three in the board he
    // pulls them out.
    if (gm.dart) {
      if ((gm.dart.t += dt) >= DART_FLIGHT) {
        gm.stuck.push({ x: gm.dart.tx, y: gm.dart.ty });
        gm.dart = null;
        const k = tavNear(TAV_BOARD.x, TAV_THROWER.y, 160);
        if (k > 0) tone('square', 220, 120, 0.03, 0.006 * k);
      }
    } else if (gm.wind > 0) {
      if ((gm.wind -= dt) <= 0) {
        gm.wind = 0;
        gm.dart = { t: 0, tx: TAV_BOARD.x + Math.round(tavRand(-4, 4)), ty: TAV_BOARD.y + Math.round(tavRand(-4, 4)) };
        gm.dartT = tavRand(1.6, 3);
      }
    } else if ((gm.dartT -= dt) <= 0) {
      if (gm.stuck.length >= 3) {
        gm.stuck = [];
        gm.dartT = 1.4;
      } else {
        gm.wind = 0.35;
      }
    }
    // Arm wrestling: the locked hands sway; now and then one side slams down.
    gm.armT += dt;
    if (gm.armWin > 0) {
      if ((gm.armWin -= dt) <= 0) {
        gm.armWin = 0;
        gm.armSide = 0;
        gm.armT = 0;
        gm.armLen = tavRand(5, 9);
      }
    } else if (gm.armT > gm.armLen) {
      gm.armSide = Math.random() < 0.5 ? -1 : 1;
      gm.armWin = 1.6;
      const k = tavNear(538, 342, 180);
      if (k > 0) tone('square', 90, 50, 0.08, 0.02 * k);
    }
    // Cards: now and then one of them slaps a card down on the pile.
    gm.card = Math.max(0, gm.card - dt);
    if ((gm.cardT -= dt) <= 0) {
      gm.card = 0.3;
      gm.cardSide = Math.random() < 0.5 ? 0 : 1;
      gm.cardT = tavRand(1.5, 4);
      gm.pile = Math.min(5, gm.pile + 1);
      if (Math.random() < 0.25) gm.pile = 1; // a new hand
      const k = tavNear(492, 312, 140);
      if (k > 0) tone('triangle', 1400, 900, 0.02, 0.006 * k);
    }
  }

  // The cook behind the hatch (clipped to it), the plates on its sill and the steam.
  function drawKitchen() {
    const k = TAV_HATCH;
    const move = Math.cos(roomClock * 0.5);
    const cx = k.x + 25 + Math.round(Math.sin(roomClock * 0.5) * 10);
    ctx.save();
    ctx.beginPath();
    ctx.rect(k.x, k.top, k.w, k.sill - k.top);
    ctx.clip();
    const frame = tavTalking('cook') ? Math.floor(roomClock * 8) % 2 : 0;
    drawSprite(SPR.folk.cook[frame], cx - 7, k.sill - 14 + (Math.floor(roomClock * 3) % 2), move < 0);
    ctx.restore();
    ctx.fillStyle = PAL.k;
    ctx.fillRect(k.x - 4, k.sill, k.w + 8, 6);
    ctx.fillStyle = '#9a7350';
    ctx.fillRect(k.x - 3, k.sill + 1, k.w + 6, 3);
    ctx.fillStyle = '#b48a63';
    ctx.fillRect(k.x - 3, k.sill + 1, k.w + 6, 1);
    for (let i = 0; i < tavFx.plates; i++) {
      const px = k.x + 22 + i * 11;
      ctx.fillStyle = PAL.k;
      ctx.fillRect(px - 1, k.sill - 2, 9, 3);
      ctx.fillStyle = PAL.w;
      ctx.fillRect(px, k.sill - 1, 7, 1);
      ctx.fillStyle = PAL.n;
      ctx.fillRect(px + 2, k.sill - 3, 3, 2);
    }
    for (const p of tavFx.steam) {
      ctx.globalAlpha = 0.35 * Math.min(1, p.t * 3) * (1 - p.t / p.max);
      ctx.fillStyle = PAL.w;
      const r = 1 + Math.floor(p.t * 1.5);
      ctx.fillRect(Math.round(p.x) - r, Math.round(p.y) - r, r * 2, r * 2);
    }
    ctx.globalAlpha = 1;
  }

  // The folk on the balcony, leaning on its rail, then the rail over them.
  function drawLoft() {
    TAV_LOFT_FOLK.forEach((f, i) => {
      const x = f.x - 7;
      const bob = Math.floor(roomClock * 1.2 + i * 0.7) % 2;
      const talk = Math.sin(roomClock * 1.1 + i * 2.3) > 0.5 ? Math.floor(roomClock * 6) % 2 : 0;
      drawSprite(SPR.folkLegs[0], x, TAV_LOFT.floor - 4, f.face < 0);
      drawSprite(SPR.folk[f.k][talk], x, TAV_LOFT.floor - 16 + bob, f.face < 0);
    });
    ctx.drawImage(tavLoft, 0, 0);
    drawMug(TAV_LOFT_FOLK[0].x + 8, TAV_LOFT.rail - 5, false); // a mug on the rail
  }

  // A wall lamp's bracket and flame (n: its flicker, -1 to 1).
  function drawTavLamp(x, y, n, bracket) {
    ctx.fillStyle = PAL.k;
    if (bracket === 'wall') {
      ctx.fillRect(x - 3, y + 3, 7, 3);
      ctx.fillRect(x - 2, y - 4, 5, 8);
      ctx.fillStyle = PAL.D;
      ctx.fillRect(x - 2, y + 4, 5, 1);
    } else if (bracket === 'hang') {
      ctx.fillRect(x, 5, 1, y - 9);
      ctx.fillRect(x - 3, y - 5, 7, 10);
      ctx.fillStyle = PAL.D;
      ctx.fillRect(x - 2, y - 4, 5, 1);
      ctx.fillRect(x - 2, y + 3, 5, 1);
    }
    ctx.fillStyle = n < -0.4 ? PAL.o : PAL.y;
    ctx.fillRect(x - 1, y - 3, 3, 5);
    ctx.fillStyle = n > 0 ? PAL.w : PAL.y;
    ctx.fillRect(x, y - (n > 0.5 ? 3 : 2), 1, 2);
  }

  function tavFlicker(i) {
    return (Math.sin(roomClock * 13 + i * 2.1) + Math.sin(roomClock * 7.3 + i * 5)) / 2;
  }

  // The tavern's lamps: the wall sconces, the bar's lamp and the balcony's lantern.
  function tavLamps() {
    return [...TAV_SCONCES.map((s) => ({ x: s.x, y: s.y, kind: 'wall' })), { x: TAV_BAR_LAMP.x, y: TAV_BAR_LAMP.y, kind: 'bar' }, { x: TAV_LOFT_LAMP.x, y: TAV_LOFT_LAMP.y, kind: 'hang' }];
  }

  // The bard on his stage, tapping along, strumming his lute.
  function drawBard() {
    const { x, y } = TAV_BARD;
    const b = tavGames.bard;
    const bob = Math.floor(roomClock * 4) % 2;
    drawShadow(x, y - 1, 9);
    drawSprite(SPR.folkLegs[0], x - 7, y - 4, false);
    drawSprite(SPR.folk.bard[tavTalking('bard') ? Math.floor(roomClock * 8) % 2 : 0], x - 7, y - 16 + bob, false);
    const ly = y - 8 + bob; // the lute: its body at his belly, the neck up to the right
    ctx.fillStyle = PAL.k;
    ctx.fillRect(x - 3, ly - 1, 8, 7);
    ctx.fillRect(x + 4, ly - 4, 7, 3);
    ctx.fillStyle = '#c8a06a';
    ctx.fillRect(x - 2, ly, 6, 5);
    ctx.fillStyle = PAL.n;
    ctx.fillRect(x + 5, ly - 3, 5, 1);
    ctx.fillStyle = PAL.k;
    ctx.fillRect(x, ly + 2, 2, 1);
    ctx.fillStyle = PAL.s; // the strumming hand
    ctx.fillRect(x - 1, ly + (b.strum > 0 ? 3 : 1), 2, 2);
  }

  // A tiny note, floating up from the bard.
  function drawNote(x, y, a) {
    ctx.globalAlpha = a;
    ctx.fillStyle = PAL.y;
    ctx.fillRect(x + 2, y, 1, 4);
    ctx.fillRect(x + 3, y, 1, 1);
    ctx.fillRect(x, y + 3, 2, 2);
    ctx.globalAlpha = 1;
  }

  // The darts player, his arm drawn back as he winds up.
  function drawThrower() {
    const { x, y } = TAV_THROWER;
    const gm = tavGames;
    drawShadow(x, y - 1, 9);
    drawSprite(SPR.folkLegs[0], x - 7, y - 4, false);
    drawSprite(SPR.folk.darts[tavTalking('darts') ? Math.floor(roomClock * 8) % 2 : 0], x - 7, y - 16, false);
    const back = gm.wind > 0;
    const hx = back ? x + 2 : gm.dart && gm.dart.t < 0.12 ? x + 9 : x + 7;
    const hy = back ? y - 15 : y - 11;
    pixelLine(x + 4, y - 8, hx, hy, PAL.o);
    ctx.fillStyle = PAL.s;
    ctx.fillRect(hx, hy, 2, 2);
    if (!gm.dart && gm.stuck.length < 3) {
      ctx.fillStyle = PAL.l; // the next dart, in hand
      ctx.fillRect(hx + 1, hy - 2, 1, 3);
    }
  }

  function drawDarts() {
    const gm = tavGames;
    for (const s of gm.stuck) {
      ctx.fillStyle = PAL.l;
      ctx.fillRect(s.x - 2, s.y, 3, 1);
      ctx.fillStyle = PAL.r;
      ctx.fillRect(s.x - 3, s.y - 1, 1, 3);
    }
    if (gm.dart) {
      const k = gm.dart.t / DART_FLIGHT;
      const sx = TAV_THROWER.x + 9;
      const sy = TAV_THROWER.y - 13;
      const px = Math.round(sx + (gm.dart.tx - sx) * k);
      const py = Math.round(sy + (gm.dart.ty - sy) * k - Math.sin(Math.PI * k) * 6);
      ctx.fillStyle = PAL.l;
      ctx.fillRect(px - 2, py, 3, 1);
      ctx.fillStyle = PAL.r;
      ctx.fillRect(px - 3, py - 1, 1, 3);
    }
  }

  // Two card players at the green table, holding their hands; one slaps a card
  // down now and then.
  function drawCardTable(p) {
    const gm = tavGames;
    const top = propTop(p);
    ctx.drawImage(p.img, top.x, top.y);
    const py = top.y + 2;
    [['cards1', top.x - 3, 1], ['cards2', top.x + PUB_W - 11, -1]].forEach(([k, x, fx], s) => {
      const talk = tavTalking('cards') && s === 0 ? Math.floor(roomClock * 8) % 2 : 0;
      const lean = gm.card > 0 && gm.cardSide === s ? fx : 0;
      drawSprite(SPR.folkSeated, x, py + 12, fx < 0);
      drawSprite(SPR.folk[k][talk], x + lean, py, fx < 0);
      ctx.fillStyle = PAL.k; // the hand of cards
      const hx = fx > 0 ? x + 12 : x - 1;
      ctx.fillRect(hx, py + 6, 4, 4);
      ctx.fillStyle = PAL.w;
      ctx.fillRect(hx + 1, py + 7, 2, 2);
    });
    for (let i = 0; i < gm.pile; i++) {
      ctx.fillStyle = PAL.k;
      ctx.fillRect(top.x + 18 + (i % 3) * 2, top.y + 6 + (i % 2), 4, 3);
      ctx.fillStyle = PAL.w;
      ctx.fillRect(top.x + 19 + (i % 3) * 2, top.y + 7 + (i % 2), 2, 1);
    }
    if (gm.card > 0) {
      // The card in flight to the pile.
      const k = 1 - gm.card / 0.3;
      const from = gm.cardSide ? top.x + 32 : top.x + 10;
      const cx2 = Math.round(from + (top.x + 20 - from) * k);
      ctx.fillStyle = PAL.k;
      ctx.fillRect(cx2, top.y + 4, 4, 3);
      ctx.fillStyle = PAL.w;
      ctx.fillRect(cx2 + 1, top.y + 5, 2, 1);
    }
    drawCandleFlame(top.x + 22, top.y + 1);
  }

  // The arm wrestlers: their locked hands sway over the table until one slams down.
  function drawWrestlers(p) {
    const gm = tavGames;
    const top = propTop(p);
    ctx.drawImage(p.img, top.x, top.y);
    let sway = Math.round(Math.sin(gm.armT * 3) * 2);
    if (gm.armWin > 0) sway = gm.armSide * Math.min(7, Math.round((1.6 - gm.armWin) * 40));
    const lx = top.x + 18 + sway;
    const ly = top.y - (gm.armWin > 0 ? Math.max(0, 6 - Math.round((1.6 - gm.armWin) * 30)) : 6) + 2;
    const py = top.y - 6;
    [['arm1', top.x - 4, 1], ['arm2', top.x + 26, -1]].forEach(([k, x, fx], s) => {
      const won = gm.armWin > 0 && gm.armSide === (s ? -1 : 1);
      const strain = gm.armWin > 0 ? 0 : Math.round(Math.sin(gm.armT * 9 + s * 2));
      const talk = tavTalking('arm') && s === 0 ? Math.floor(roomClock * 8) % 2 : 0;
      drawSprite(SPR.folkSeated, x, py + 12, fx < 0);
      drawSprite(SPR.folk[k][won ? Math.floor(roomClock * 8) % 2 : talk], x + (strain > 0 ? fx : 0), py - (won ? Math.floor(roomClock * 8) % 2 : 0), fx < 0);
      const sx = fx > 0 ? x + 10 : x + 3;
      pixelLine(sx, py + 8, lx, ly, k === 'arm1' ? PAL.r : PAL.B);
      pixelLine(sx, py + 9, lx, ly + 1, k === 'arm1' ? PAL.r : PAL.B);
    });
    ctx.fillStyle = PAL.k;
    ctx.fillRect(lx - 2, ly - 2, 5, 4);
    ctx.fillStyle = PAL.s;
    ctx.fillRect(lx - 1, ly - 1, 3, 2);
  }

  // The light: the room is dim, with warm pools round its lamps, candles and the
  // hearth. A room-sized shade, dithered with BAYER in three steps so it stays crisp,
  // built once (the flicker is the glows drawn over it).
  const TAV_DARK = 56; // alpha of each step of shade (two steps at the darkest)
  let tavShade = null;

  function tavLights() {
    return [
      { x: 20, y: 200, r: 130 }, // the hearth
      { x: TAV_BAR_LAMP.x, y: TAV_BAR_LAMP.y, r: 84 },
      ...TAV_SCONCES.map((s) => ({ x: s.x, y: s.y + 14, r: 76 })),
      { x: TAV_LOFT_LAMP.x, y: TAV_LOFT_LAMP.y + 10, r: 70 },
      { x: TAV_HATCH.x + TAV_HATCH.w / 2, y: TAV_HATCH.sill, r: 64 },
      { x: TAV_BARD.x, y: TAV_BARD.y - 10, r: 96 },
      ...TAV_TABLES.map((t) => ({ x: t.x + PUB_W / 2, y: t.y - 6, r: 60 })),
      { x: 492, y: 298, r: 64 }, // the card table's candle
      { x: 591, y: 222, r: 60 }, // the banker's candle
      { x: 320, y: 362, r: 56 }, // the street, through the front door
      { x: TAV_STAGE_DOOR.x + TAV_STAGE_DOOR.w / 2, y: TAV_WALL, r: 50 },
    ];
  }

  // A room-sized shade (size { w, h }) lit by lights ({ x, y, r }), shared by the
  // tavern and the armory.
  function buildRoomShade(size, lights) {
    const c = document.createElement('canvas');
    c.width = size.w;
    c.height = size.h;
    const g = c.getContext('2d');
    const img = g.createImageData(c.width, c.height);
    for (let y = 0; y < c.height; y++) {
      for (let x = 0; x < c.width; x++) {
        let b = 0;
        for (const l of lights) {
          const d = Math.hypot(x - l.x, (y - l.y) * 1.3) / l.r;
          if (d < 1) b = Math.max(b, 1 - d);
        }
        const level = 2 * (1 - Math.min(1, b * 1.7));
        const base = Math.floor(level);
        const n = base + (level - base > (BAYER[(x & 3) + ((y & 3) << 2)] + 0.5) / 16 ? 1 : 0);
        const i = (y * c.width + x) * 4;
        img.data[i] = 10;
        img.data[i + 1] = 6;
        img.data[i + 2] = 18;
        img.data[i + 3] = n * TAV_DARK;
      }
    }
    g.putImageData(img, 0, 0);
    return c;
  }

  function tavernLife(dt) {
    updateChat(dt);
    updateServer(dt);
    updateTavernSound(dt);
    updateCorners(dt);
    // Sparks up the hearth's chimney.
    const h = TAV_PROPS[2];
    if (Math.random() < dt * 4) {
      const life = 0.6 + Math.random() * 0.5;
      tavFx.embers.push({ x: h.x + 12 + Math.random() * 12, y: h.y + h.h - 24, vx: (Math.random() * 2 - 1) * 5, vy: -14 - Math.random() * 10, life, max: life });
    }
    for (let i = tavFx.embers.length - 1; i >= 0; i--) {
      const p = tavFx.embers[i];
      p.x += (p.vx + Math.sin(roomClock * 3 + i) * 3) * dt;
      p.y += p.vy * dt;
      if ((p.life -= dt) <= 0) tavFx.embers.splice(i, 1);
    }
  }

  function tavernNear() {
    const [st, bk, dev, cook, bard, darts, cards, arm] = TAV_NPCS;
    const x = walker.x;
    const y = walker.y;
    if (y < 160 && x < TAV_BAR_W + 4) return st;
    if (Math.abs(x - dev.x) < 16 && y < 140) return dev;
    if (x > TAV_HATCH.x - 2 && x < TAV_HATCH.x + TAV_HATCH.w + 2 && y < 140) return cook;
    if (Math.abs(x - bk.x) < 32 && y > 250 && y < 274) return bk;
    if (x < 130 && y > 286) return bard;
    if (x > 546 && x < 580 && y > 298 && y < 326) return darts;
    if (x > 462 && x < 522 && y > 294 && y < 324) return cards;
    if (x > 510 && x < 566 && y > 326) return arm;
    if (tavServer && Math.hypot(x - tavServer.x, y - tavServer.y) < 12) return TAV_SERVER;
    for (let i = 0; i < TAV_TABLES.length; i++) {
      const t = TAV_TABLES[i];
      if (x > t.x - 8 && x < t.x + PUB_W + 8 && y > t.y - 8 && y < t.y + 18) return TAV_TABLE_NPCS[i];
    }
    return null;
  }

  function tavernBox(n) {
    const boxes = {
      storyteller: { x: 6, y: 96, w: TAV_BAR_W - 8, h: 52 },
      device: { x: 244, y: 90, w: 24, h: 34 },
      cook: { x: TAV_HATCH.x, y: TAV_HATCH.top, w: TAV_HATCH.w, h: TAV_HATCH.sill - TAV_HATCH.top + 6 },
      banker: { x: 540, y: 206, w: 56, h: 44 },
      bard: { x: TAV_BARD.x - 12, y: TAV_BARD.y - 20, w: 26, h: 22 },
      darts: { x: TAV_THROWER.x - 9, y: TAV_THROWER.y - 18, w: 18, h: 20 },
      cards: { x: 466, y: 284, w: 52, h: 28 },
      arm: { x: 514, y: 322, w: 48, h: 26 },
    };
    if (boxes[n.key]) return boxes[n.key];
    if (n.key === 'server') return { x: tavServer.x - 8, y: tavServer.y - 18, w: 16, h: 20 };
    const t = TAV_TABLES[+n.key[1]];
    return { x: t.x - 2, y: t.y - 22, w: PUB_W + 4, h: 32 };
  }

  // The stage door's leaves, swinging open (o from 0 to 1) onto bright light that
  // spills down across the floor.
  function drawStageDoor() {
    const d = TAV_STAGE_DOOR;
    const cx = d.x + d.w / 2;
    const o = tavGo ? Math.min(1, tavGo.t / TAV_DOOR_TIME) : 0;
    const e = 1 - (1 - o) * (1 - o); // ease out
    for (let y = d.top; y < TAV_WALL; y++) {
      const hw = archHalf(y, d.top, d.w / 2);
      if (hw <= 0) continue;
      const gap = Math.round(hw * e); // the light between the leaves
      if (gap > 0) {
        ctx.fillStyle = '#fff3c0';
        ctx.fillRect(cx - gap, y, gap * 2, 1);
        ctx.fillStyle = PAL.w;
        ctx.fillRect(cx - Math.max(0, gap - 3), y, Math.max(0, gap - 3) * 2, 1);
      }
      // Each leaf narrows as it swings in, and darkens.
      const leaf = hw - gap;
      if (leaf <= 0) continue;
      for (const side of [-1, 1]) {
        const x0 = side < 0 ? cx - hw : cx + gap;
        ctx.fillStyle = e > 0.5 ? '#4a3222' : '#6a4a30';
        ctx.fillRect(x0, y, leaf, 1);
        ctx.fillStyle = '#563a26';
        for (let x = x0 + 4; x < x0 + leaf; x += 5) ctx.fillRect(x, y, 1, 1);
        if (y === d.top + 12 || y === d.top + 13 || y === TAV_WALL - 9 || y === TAV_WALL - 8) {
          ctx.fillStyle = PAL.D;
          ctx.fillRect(x0, y, leaf, 1);
        }
        ctx.fillStyle = PAL.k;
        ctx.fillRect(side < 0 ? x0 + leaf - 1 : x0, y, 1, 1);
      }
    }
    if (o === 0) {
      ctx.fillStyle = PAL.y; // the ring handles
      ctx.fillRect(cx - 4, d.top + 22, 2, 3);
      ctx.fillRect(cx + 2, d.top + 22, 2, 3);
    }
    if (e > 0) {
      // The light on the floor, widening as it goes, dithered at the edge.
      for (let y = TAV_WALL; y < TAV_WALL + 48; y++) {
        const k = (y - TAV_WALL) / 48;
        const hw = Math.round((d.w / 2) * e + k * 18 * e);
        ctx.fillStyle = 'rgba(255,240,190,' + (0.3 * e * (1 - k)).toFixed(3) + ')';
        ctx.fillRect(cx - hw, y, hw * 2, 1);
      }
    }
  }

  // The wanted posters, one per boss: its trophy under a red WANTED band, with a red
  // stamp across it once it's beaten.
  function drawWantedPosters() {
    STAGES.forEach((st, i) => {
      if (i >= 6) return;
      const x = 422 + i * 11;
      const y = 78 + (i % 2) * 2;
      ctx.fillStyle = PAL.k;
      ctx.fillRect(x - 1, y - 1, 11, 18);
      ctx.fillStyle = '#e8d8b0';
      ctx.fillRect(x, y, 9, 16);
      ctx.fillStyle = PAL.r;
      ctx.fillRect(x + 1, y + 1, 7, 1);
      ctx.drawImage(SPR.trophies[st.boss], x, y + 3);
      ctx.fillStyle = '#9a8a70';
      ctx.fillRect(x + 1, y + 13, 7, 1);
      ctx.fillStyle = PAL.r;
      ctx.fillRect(x + 4, y - 1, 1, 1); // the pin
      if (beaten.has(i)) {
        pixelLine(x, y + 13, x + 8, y + 2, 'rgba(177,62,83,0.9)');
        pixelLine(x + 1, y + 13, x + 9, y + 2, 'rgba(177,62,83,0.9)');
      }
    });
  }

  function drawTavernRoom() {
    ctx.drawImage(tavBack, 0, 0);
    drawKitchen();
    drawLoft();
    const lamps = tavLamps();
    lamps.forEach((l, i) => drawTavLamp(l.x, l.y, tavFlicker(i), l.kind));
    drawWantedPosters();
    drawStageDoor();
    GFX.snapGround();
    // The storyteller behind the bar, wiping a mug.
    const st = TAV_NPCS[0];
    const bob = Math.floor(roomClock * 1.5) % 2;
    const stf = st.spr[tavTalking('storyteller') ? Math.floor(roomClock * 8) % 2 : 0];
    drawSprite(stf, st.x - 7, TAV_COUNTER_Y + 4 - stf.height + bob, false);
    ctx.drawImage(tavFront, 0, 0);
    const wipe = Math.round(Math.sin(roomClock * 6) * 2);
    ctx.fillStyle = PAL.k;
    ctx.fillRect(st.x + 4, TAV_COUNTER_Y - 6, 5, 6);
    ctx.fillStyle = PAL.w;
    ctx.fillRect(st.x + 5, TAV_COUNTER_Y - 5, 3, 4);
    ctx.fillStyle = PAL.l;
    ctx.fillRect(st.x + 4 + wipe, TAV_COUNTER_Y - 4, 4, 2);
    // Props and people, the lower ones in front.
    const items = TAV_PROPS.filter((p) => p.img).map((p) => ({
      y: p.y + p.h,
      draw: () => {
        if (p.kind === 'pub') {
          drawPubTable(p);
          return;
        }
        if (p.kind === 'cards') {
          drawCardTable(p);
          return;
        }
        if (p.kind === 'wrestle') {
          drawWrestlers(p);
          return;
        }
        const t = propTop(p);
        if (p.kind === 'dog') {
          const thump = roomClock % 4 < 0.8 ? Math.floor(roomClock * 8) % 2 : 0;
          ctx.drawImage(SPR.dog[thump], t.x, t.y);
          const zt = roomClock % 3; // a Z drifting up now and then
          if (zt < 1.5) drawText(ctx, 'Z', t.x + 2 - Math.round(zt * 2), t.y - 3 - Math.round(zt * 6), PAL.l);
          return;
        }
        if (p.kind === 'booth') {
          const bk = TAV_NPCS[1];
          const bb = Math.floor(roomClock * 1.5 + 0.6) % 2;
          drawSprite(bk.spr[tavTalking('banker') ? Math.floor(roomClock * 8) % 2 : 0], bk.x - 7, t.y - 10 + bb, false);
        }
        ctx.drawImage(p.img, t.x, t.y);
        if (p.kind === 'booth') {
          ctx.fillStyle = PAL.k; // the banker's candle
          ctx.fillRect(t.x + 50, t.y - 3, 3, 4);
          ctx.fillStyle = PAL.w;
          ctx.fillRect(t.x + 51, t.y - 2, 1, 3);
          drawCandleFlame(t.x + 51, t.y - 5);
        }
        if (p.kind === 'hearth') drawHideFire(t.x + 18, t.y + 51);
        if (p.kind === 'stage') {
          for (const x of [10, 36, 62, 88]) drawCandleFlame(t.x + x + 1, t.y + 27);
          drawBard();
        }
        if (p.kind === 'darts') drawDarts();
        if (p.kind === 'device') {
          // The screen shows the picked stage, pulsing.
          ctx.fillStyle = blink() ? '#1e4a6a' : '#173a54';
          ctx.fillRect(t.x + 5, t.y + 5, 8, 5);
          drawText(ctx, String(selected + 1), t.x + 7, t.y + 5, selected < unlocked ? PAL.B : PAL.r);
          ctx.fillStyle = PAL.r;
          ctx.fillRect(t.x + 17, t.y + (tavGo ? 9 : 2), 1, 2); // the lever's knob, pulled on GO
        }
      },
    }));
    items.push({ y: walker.y, draw: drawWalker });
    items.push({ y: TAV_REGULAR.y, draw: drawRegular });
    items.push({ y: tavServer.y, draw: drawServer });
    items.push({ y: TAV_THROWER.y, draw: drawThrower });
    items.sort((a, b) => a.y - b.y);
    for (const it of items) it.draw();
    drawRoomPet();
    // The shade over it all, then what glows through it: the lamps, the hearth's
    // light and its sparks, and the bard's notes.
    if (!GFX.on) {
      if (!tavShade) tavShade = buildRoomShade(TAV_SIZE, tavLights());
      ctx.drawImage(tavShade, 0, 0);
      lamps.forEach((l, i) => {
        ctx.globalAlpha = 0.8 + 0.2 * tavFlicker(i);
        ctx.drawImage(hideGlow, l.x - HIDE_GLOW_R, l.y - HIDE_GLOW_R);
      });
      const n = (Math.sin(roomClock * 11) + Math.sin(roomClock * 17.3) * 0.6) / 1.6;
      ctx.globalAlpha = 0.8 + 0.2 * n;
      ctx.drawImage(fireLight, 20 - FIRE_LIGHT_R + Math.round(n), 200 - FIRE_LIGHT_R);
      ctx.globalAlpha = 1;
    }
    toFx();
    for (const e of tavFx.embers) {
      ctx.globalAlpha = Math.min(1, (e.life / e.max) * 1.5);
      ctx.fillStyle = e.life / e.max > 0.5 ? PAL.y : PAL.o;
      ctx.fillRect(Math.round(e.x), Math.round(e.y), 1, 1);
    }
    ctx.globalAlpha = 1;
    for (const p of tavFx.notes) drawNote(Math.round(p.x), Math.round(p.y), Math.min(1, p.t * 4) * (1 - p.t / 1.8));
    toScene();
    drawViewShade();
  }

  // Over the armory door, a blinking ! while there's XP to show or points to spend.
  function drawTavernLabels() {
    if (!xpPending() && pointsFree(xp) <= 0) return;
    const x = TAV_ARMORY_DOOR.x + TAV_ARMORY_DOOR.w + 6;
    const y = TAV_ARMORY_DOOR.top;
    ctx.fillStyle = PAL.k;
    ctx.fillRect(x - 1, y - 1, 8, 9);
    ctx.fillStyle = blink() ? PAL.y : PAL.o;
    ctx.fillRect(x, y, 6, 7);
    drawText(ctx, '!', x + 2, y + 1, PAL.k);
  }

  // ------------------------------------------------------- stage panel
  // The device's panel: the old lobby's stage picker, with the stage's bugs chasing
  // the hero in a window, its boss, and GO.
  const STAGE_VIEW = { x: 8, y: 28, w: W - 16, h: 72 };

  function stagePick(i) {
    if (i < 0 || i >= STAGES.length || i === selected) return;
    pickStage(i);
    sfx.xpTick();
  }

  function updateStagePanel() {
    if (pressed(BTN.menuBack)) roomPanel = null;
    else if (pressed(BTN.stagePrev)) stagePick(selected - 1);
    else if (pressed(BTN.stageNext)) stagePick(selected + 1);
    else if (pressed(BTN.stageGo)) tavernGo();
  }

  // Keys while the panel is open: left and right browse, INTERACT (or Enter) is GO.
  function stagePanelKey(code) {
    if (bound('left', code)) stagePick(selected - 1);
    else if (bound('right', code)) stagePick(selected + 1);
    else if (bound('interact', code)) tavernGo();
  }

  function drawStagePanel() {
    drawHeader(PAL.B);
    drawButton(BTN.menuBack);
    drawTextShadow(ctx, 'STAGE SELECT', W / 2, 9, PAL.B, 1, 'center');
    const v = STAGE_VIEW;
    drawPanel(v.x - 2, v.y - 2, v.w + 4, v.h + 4, PAL.k, '#4a5284');
    ctx.save();
    ctx.beginPath();
    ctx.rect(v.x, v.y, v.w, v.h);
    ctx.clip();
    drawChase(v.y + v.h - 8 - LOBBY_GROUND, 0.3);
    ctx.restore();
    const open = selected < unlocked;
    const st = STAGES[selected];
    drawPanel(32, 104, W - 64, 73, '#1c1f3c', '#4a5284');
    drawButton(BTN.stagePrev, selected > 0);
    drawButton(BTN.stageNext, selected < STAGES.length - 1);
    drawTextShadow(ctx, 'STAGE ' + (selected + 1) + ' - ' + st.name, W / 2, 109, open ? PAL.w : PAL.d, 1, 'center');
    const bossLine = 'BOSS: ' + TYPES[st.boss].name;
    const won = beaten.has(selected);
    const bw = textWidth(bossLine) + (won ? 13 : 0);
    drawTextShadow(ctx, bossLine, W / 2 - bw / 2, 124, open ? PAL.o : PAL.d);
    if (won) ctx.drawImage(SPR.trophies[st.boss], W / 2 + bw / 2 - 9, 121);
    drawButton(BTN.stageGo, open, open ? 'GO' : 'LOCKED');
    if (!open) drawTextShadow(ctx, 'CLEAR STAGE ' + selected + ' TO UNLOCK', W / 2, 167, PAL.o, 1, 'center');
  }

  ROOMS.tavern = {
    size: TAV_SIZE,
    bounds: { left: 8, right: TAV_SIZE.w - 8, top: TAV_TOP, bottom: TAV_BOTTOM },
    props: TAV_PROPS,
    npcs: TAV_NPCS,
    lines: TAV_LINES,
    bubbleY: 92,
    doors: [
      { box: { x: TAV_ARMORY_DOOR.x + 2, y: 0, w: TAV_ARMORY_DOOR.w - 4, h: TAV_TOP + 2 }, go: () => fadeTo(() => enterArmory('door')) },
      { box: { x: 622, y: TAV_BANK_DOOR.y, w: 20, h: TAV_BANK_DOOR.h }, go: () => fadeTo(() => openHideout('tavern')) },
      { box: { x: 308, y: TAV_BOTTOM - 2, w: 24, h: 10 }, go: () => fadeTo(() => { state = 'title'; }) },
    ],
    nearOf: tavernNear,
    npcBox: tavernBox,
    hasPanel: (n) => n.key === 'device',
    story: tavernStory,
    onPage: tavernPage,
    onTalkEnd: tavernTalkEnd,
    busy: tavernBusy,
    life: tavernLife,
    draw: drawTavernRoom,
    drawLabels: drawTavernLabels,
    leave() {
      if (!tavGo) fadeTo(() => { state = 'title'; });
    },
    panel: {
      open: () => sfx.xpTick(),
      update: updateStagePanel,
      draw: drawStagePanel,
      close() {
        roomPanel = null;
      },
      key: stagePanelKey,
    },
  };

  // -------------------------------------------------------------- armory
  // Behind the tavern's armory door: a torch-lit stone hall, bigger than the screen,
  // where the hero walks up to a station to change his loadout. The weapon rack equips
  // weapons, the mirror picks the hero, the perches hold the pets, and the trainer (by
  // his straw dummy) spends stat points, fills in new XP and promotes. Each opens the
  // loadout panel on its own view (charTab). Round them: a shooting range with a
  // hunter firing at targets, a roped ring where two hunters spar, and the captain at
  // his war table, who talk but open nothing. The door at the bottom leads back.
  const ARM_SIZE = { w: 480, h: 270 };
  const ARM_WALL = 84;
  const ARM_TOP = 92;
  const ARM_BOTTOM = 262;
  const ARM_STARTS = {
    door: { x: 240, y: 250, face: 1 },
    rack: { x: 62, y: 112, face: -1 }, // back from the gunsmith
  };
  const ARM_STATIONS = [
    { key: 'rack', name: 'WEAPON RACK', job: 'EQUIP A WEAPON', x: 62, color: PAL.o, verb: 'WEAPONS', tab: 'weapons' },
    { key: 'mirror', name: 'MIRROR', job: 'PICK YOUR HERO', x: 146, color: PAL.v, verb: 'HEROES', tab: 'heroes' },
    { key: 'perches', name: 'PET PERCHES', job: 'TAKE A PET ALONG', x: 228, color: PAL.y, verb: 'PETS', tab: 'pets' },
    { key: 'trainer', name: 'TRAINER', job: 'STATS AND PROMOTION', x: 300, spr: SPR.trainer, color: PAL.r, verb: 'TRAIN', tab: 'stats', bubbleY: 74 },
  ];
  // The people who only talk: the captain, the hunter on the range and the sparrers.
  const ARM_FOLK = [
    { key: 'captain', name: 'CAPTAIN', x: 228, color: PAL.r, bubbleY: 126 },
    { key: 'range', name: 'MARKSMAN', x: 390, color: PAL.o, bubbleY: 88 },
    { key: 'ring', name: 'SPARRER', x: 70, color: PAL.b, bubbleY: 178 },
  ];
  const ARM_LINES = {
    trainer: ['DROP AND GIVE ME TWENTY.', 'AGAIN. FASTER.', 'PAIN IS A GOOD TEACHER.', 'THE DUMMY NEVER COMPLAINS.', 'STAND UP STRAIGHT.'],
    captain: ['THE HIVE LIES NORTH.', 'MIND THE TIDES ON THE BEACH.', 'EVERY BUG HAS A WEAK SPOT.', 'PLAN FIRST. SHOOT SECOND.', 'THIS MAP IS OLDER THAN ME.'],
    range: ['BREATHE. SQUEEZE. BANG.', 'DEAD CENTRE. AGAIN.', 'TARGETS NEVER BITE BACK.', 'EYES ON THE LANE.'],
    ring: ['GUARD UP!', 'TOO SLOW!', 'HA! MISSED ME.', 'BEST OF THREE.', 'WATCH YOUR FEET!'],
  };
  const ARM_RACK = { x: 22, y: 24, cols: 4 }; // weapon slots: 20 wide, 16 high
  const ARM_PERCHES = [204, 220, 236, 252]; // x of each perch bar, at y 56
  const ARM_MIRROR = { x: 146, glass: { x: 136, y: 29, w: 20, h: 51 } };
  const ARM_TARGET = { x: 338, y: 46 }; // the target on the wall by the dummy
  const ARM_PROPS = [
    { kind: 'trainer', x: 293, y: 102, w: 14, h: 6 },
    { kind: 'dummy', x: 322, y: 101, w: 12, h: 6 },
    { kind: 'range', x: 368, y: 88, w: 112, h: 40 },
    { kind: 'ring', x: 18, y: 166, w: 104, h: 66 },
    { kind: 'war', x: 196, y: 158, w: 64, h: 14 },
    { kind: 'bench', x: 330, y: 146, w: 44, h: 6 },
    { kind: 'brazier', x: 146, y: 190, w: 10, h: 5 },
    { kind: 'brazier', x: 378, y: 206, w: 10, h: 5 },
    { kind: 'armor', x: 204, y: 246, w: 16, h: 6 },
    { kind: 'armor', x: 260, y: 246, w: 16, h: 6 },
    { kind: 'barrel', x: 150, y: 238, w: 16, h: 8 },
    { kind: 'shields', x: 420, y: 240, w: 34, h: 8 },
    { kind: 'wheel', x: 404, y: 172, w: 22, h: 6 },
    { kind: 'crates', x: 442, y: 198, w: 30, h: 12 },
  ];
  const ARM_TORCHES = [116, 274, 360]; // x of each wall torch; its holder's top at y 40
  const ARM_RANGE = { shooter: { x: 390, y: 114 }, targets: [{ x: 446, y: 106 }, { x: 466, y: 118 }], lamp: { x: 424, y: 64 } };
  const RANGE_GAP = 1.7; // a shot this often
  const RANGE_FLIGHT = 0.1;
  const ARM_RING = { y: 204, a: 56, b: 84, lamp: { x: 21, y: 152 } }; // the fighters' feet and their x apart
  const RING_GAP = 1.4; // a clash this often
  let armFx = { shot: -1, clash: -1, sparks: [], embers: [] };
  let armShade = null;
  const armBack = document.createElement('canvas');
  (function buildArmory() {
    armBack.width = ARM_SIZE.w;
    armBack.height = ARM_SIZE.h;
    const g = armBack.getContext('2d');
    const RW = ARM_SIZE.w;
    const RH = ARM_SIZE.h;
    const box = (x, y, w, h, c) => {
      g.fillStyle = c;
      g.fillRect(x, y, w, h);
    };
    // Flagstones, staggered, with cracks.
    box(0, ARM_WALL, RW, RH - ARM_WALL, '#2e3242');
    for (let y = ARM_WALL, row = 0; y < RH; y += 12, row++) {
      for (let x = -((row % 2) * 9); x < RW; x += 18) {
        const c = ['#3a3f52', '#363b4d', '#40465a'][Math.floor(Math.random() * 3)];
        box(x + 1, y + 1, 17, 11, c);
        box(x + 1, y + 1, 17, 1, '#4a5066');
        if (Math.random() < 0.2) for (let i = 0, cx = x + 4 + Math.floor(Math.random() * 10), cy = y + 3; i < 5; i++) box(cx + (i % 2), cy + i, 1, 1, '#2a2e3e');
        if (Math.random() < 0.06) box(x + 3 + Math.floor(Math.random() * 12), y + 9, 3, 1, '#4a5a32'); // moss in a seam
      }
    }
    // The wall: stone blocks, a beam along the top, a skirting of darker stone.
    box(0, 0, RW, ARM_WALL, '#2e3242');
    for (let y = 4, row = 0; y < ARM_WALL; y += 8, row++) {
      for (let x = -((row % 2) * 10); x < RW; x += 20) {
        box(x + 1, y + 1, 19, 7, ['#4a5066', '#454b60', '#50566c'][Math.floor(Math.random() * 3)]);
        box(x + 1, y + 1, 19, 1, '#5a6078');
        if (Math.random() < 0.08) box(x + 4 + Math.floor(Math.random() * 12), y + 4, 2, 2, '#3a3f52');
      }
    }
    box(0, 0, RW, 5, PAL.k);
    box(0, 0, RW, 4, PAL.N);
    box(0, 0, RW, 1, PAL.n);
    for (let x = 60; x < RW; x += 96) box(x, 0, 6, ARM_WALL - 6, '#262a38'); // pillars
    for (let x = 60; x < RW; x += 96) box(x + 1, 0, 1, ARM_WALL - 6, '#3a3f52');
    box(0, ARM_WALL - 6, RW, 6, '#262a38');
    box(0, ARM_WALL - 6, RW, 1, '#3a3f52');
    box(0, ARM_WALL, RW, 2, 'rgba(0,0,0,0.4)');
    box(0, ARM_WALL + 2, RW, 2, 'rgba(0,0,0,0.2)');
    box(0, ARM_WALL, 4, RH - ARM_WALL, 'rgba(0,0,0,0.3)'); // the side walls' shadow
    box(RW - 4, ARM_WALL, 4, RH - ARM_WALL, 'rgba(0,0,0,0.3)');
    // The weapon rack: a frame of boards with two pegs per slot (the weapons are live).
    const r = ARM_RACK;
    box(r.x - 2, r.y - 2, r.cols * 20 + 4, 40, PAL.k);
    box(r.x - 1, r.y - 1, r.cols * 20 + 2, 38, PAL.N);
    for (let row = 0; row < 2; row++) {
      box(r.x, r.y + 2 + row * 18, r.cols * 20, 14, '#5e4028');
      box(r.x, r.y + 2 + row * 18, r.cols * 20, 1, '#7a5a3e');
      for (let c = 0; c < r.cols; c++) {
        box(r.x + c * 20 + 4, r.y + 7 + row * 18, 2, 2, PAL.l);
        box(r.x + c * 20 + 14, r.y + 7 + row * 18, 2, 2, PAL.l);
      }
    }
    box(r.x + 22, r.y - 12, 40, 9, PAL.k); // its sign
    box(r.x + 23, r.y - 11, 38, 7, PAL.N);
    drawText(g, 'ARMS', r.x + 42, r.y - 10, PAL.o, 1, 'center');
    // The mirror: a tall glass in a gold frame, on feet.
    const m = ARM_MIRROR.glass;
    box(m.x - 4, m.y - 4, m.w + 8, m.h + 8, PAL.k);
    box(m.x - 3, m.y - 3, m.w + 6, m.h + 6, PAL.o);
    box(m.x - 2, m.y - 2, m.w + 4, m.h + 4, PAL.y);
    box(m.x - 1, m.y - 1, m.w + 2, m.h + 2, PAL.k);
    box(m.x, m.y, m.w, m.h, '#2a3a55');
    box(m.x + 1, m.y + 1, 1, 10, '#4a6a8a');
    box(m.x + 3, m.y + 1, 1, 5, '#4a6a8a');
    box(m.x - 6, m.y + m.h + 2, 6, 3, PAL.k);
    box(m.x + m.w, m.y + m.h + 2, 6, 3, PAL.k);
    box(ARM_MIRROR.x - 4, m.y - 8, 8, 5, PAL.k); // a little crest on top
    box(ARM_MIRROR.x - 3, m.y - 7, 6, 3, PAL.y);
    // The banner: a long red cloth with a gold chevron.
    box(168, 18, 18, 44, PAL.k);
    box(169, 19, 16, 41, PAL.r);
    box(169, 19, 16, 2, PAL.p);
    for (let i = 0; i < 10; i++) {
      box(171 + i, 30 + i, 1, 1, PAL.y);
      box(182 - i, 30 + i, 1, 1, PAL.y);
    }
    box(169, 60, 4, 4, PAL.r);
    box(176, 60, 3, 5, PAL.r);
    box(181, 60, 4, 4, PAL.r);
    box(166, 17, 22, 2, PAL.n); // its pole
    // The perches: a branch along the wall with a bar hanging for each pet.
    box(194, 38, 68, 4, PAL.k);
    box(195, 39, 66, 2, PAL.n);
    box(195, 39, 66, 1, '#9a7350');
    box(200, 36, 3, 2, PAL.G); // a few leaves on it
    box(244, 36, 3, 2, PAL.g);
    for (const px of ARM_PERCHES) {
      box(px - 4, 41, 1, 15, PAL.D);
      box(px + 4, 41, 1, 15, PAL.D);
      box(px - 5, 56, 11, 2, PAL.k);
      box(px - 4, 56, 9, 1, PAL.n);
      box(px - 3, 64, 7, 2, '#c8a06a'); // a seed tray below
      box(px - 3, 63, 7, 1, PAL.k);
    }
    // A target on the wall by the trainer, with two arrows in it.
    const tg = ARM_TARGET;
    for (let ring = 0; ring < 4; ring++) {
      const rr = 13 - ring * 3;
      for (let dy = -rr; dy <= rr; dy++) {
        const hw = Math.floor(Math.sqrt(rr * rr - dy * dy));
        box(tg.x - hw, tg.y + dy, hw * 2 + 1, 1, ring === 0 ? PAL.k : ring % 2 ? PAL.w : PAL.r);
      }
    }
    for (const [ax, ay] of [[tg.x - 2, tg.y - 2], [tg.x + 4, tg.y + 3]]) {
      for (let i = 0; i < 7; i++) box(ax - i, ay - Math.floor(i / 2), 1, 1, PAL.n);
      box(ax - 8, ay - 5, 2, 2, PAL.w);
    }
    // The training mat, worn, under the trainer and his dummy.
    box(282, 90, 72, 32, '#3b4a2a');
    box(283, 91, 70, 30, '#4a5a32');
    for (let x = 286; x < 352; x += 8) box(x, 91, 1, 30, '#3b4a2a');
    // The range: a plank backstop on the wall, a sandy lane, hay bales at the far end.
    box(368, 14, RW - 368, ARM_WALL - 14, PAL.k);
    for (let x = 369; x < RW; x += 9) {
      box(x, 15, 8, ARM_WALL - 15, ['#5e4028', '#694a30', '#563a24'][Math.floor(Math.random() * 3)]);
      box(x, 15, 1, ARM_WALL - 15, '#7a5a3e');
      box(x + 3, 30 + Math.floor(Math.random() * 30), 1, 1, PAL.k); // bullet holes
      box(x + 5, 20 + Math.floor(Math.random() * 40), 1, 1, PAL.k);
    }
    box(368, 14, RW - 368, 2, PAL.N);
    box(404, 3, 44, 10, PAL.k);
    box(405, 4, 42, 8, PAL.N);
    drawText(g, 'RANGE', 426, 6, PAL.o, 1, 'center');
    box(368, ARM_WALL, RW - 368, 40, '#6a5638');
    for (let i = 0; i < 160; i++) box(370 + Math.floor(Math.random() * (RW - 372)), ARM_WALL + Math.floor(Math.random() * 40), 1, 1, Math.random() < 0.5 ? '#7e6844' : '#5a4830');
    for (const [x, y] of [[452, 70], [466, 70], [459, 60]]) {
      box(x, y, 14, 12, PAL.k);
      box(x + 1, y + 1, 12, 10, '#d8b878');
      box(x + 1, y + 1, 12, 1, '#e8d8a0');
      box(x + 1, y + 4, 12, 1, '#b8985a');
      box(x + 1, y + 8, 12, 1, '#b8985a');
    }
    // The sparring ring's mat.
    box(20, 168, 100, 62, '#2a3450');
    box(22, 170, 96, 58, '#3a4a6a');
    box(22, 170, 96, 1, '#4a5a7a');
    for (let x = 30; x < 118; x += 12) box(x, 171, 1, 56, '#34436a');
    box(56, 186, 28, 26, '#34436a'); // the circle in the middle
    box(58, 188, 24, 22, '#3a4a6a');
    // A runner from the door, and the way back to the tavern: a lit gap and a mat.
    box(230, 176, 20, 78, '#4a1e1c');
    box(231, 176, 18, 78, '#6a2a24');
    for (let y = 180; y < 252; y += 6) box(233, y, 14, 1, '#7a3a30');
    box(231, 176, 1, 78, PAL.y);
    box(248, 176, 1, 78, PAL.y);
    box(226, RH - 5, 28, 5, '#1a1c2c');
    box(228, RH - 4, 24, 4, 'rgba(255,220,150,0.35)');
    box(228, RH - 16, 24, 10, '#5a2a24');
    for (let x = 230; x < 252; x += 3) box(x, RH - 15, 1, 8, '#7a3a30');
  })();

  function buildArmProp(p) {
    if (p.kind === 'trainer' || p.kind === 'range' || p.kind === 'ring') return; // drawn live
    if (p.kind === 'crates') {
      buildHideProp(p);
      return;
    }
    const size = { dummy: [16, 28], armor: [16, 30], barrel: [16, 22], bench: [44, 10], shields: [34, 18], wheel: [22, 22], war: [64, 26], brazier: [12, 16] }[p.kind];
    p.img = document.createElement('canvas');
    p.img.width = size[0];
    p.img.height = size[1];
    const g = p.img.getContext('2d');
    const box = (x, y, w, h, c) => {
      g.fillStyle = c;
      g.fillRect(x, y, w, h);
    };
    if (p.kind === 'dummy') {
      // A straw dummy on a post: a sack head, a stuffed body with a rope belt.
      box(7, 14, 3, 14, PAL.k);
      box(8, 14, 1, 14, PAL.n);
      box(3, 25, 11, 3, PAL.k);
      box(4, 26, 9, 1, PAL.N);
      box(4, 0, 9, 8, PAL.k);
      box(5, 1, 7, 6, '#c8a06a');
      box(6, 3, 1, 1, PAL.k);
      box(10, 3, 1, 1, PAL.k);
      box(7, 5, 3, 1, PAL.n);
      box(1, 8, 15, 10, PAL.k);
      box(2, 9, 13, 8, '#d8b878');
      box(2, 9, 13, 1, '#e8d8a0');
      for (let i = 0; i < 6; i++) box(3 + i * 2, 11 + (i % 3), 1, 2, '#b8985a');
      box(2, 14, 13, 1, PAL.n);
      box(0, 9, 2, 3, '#d8b878'); // straw sticking out of the arms
      box(15, 10, 1, 3, '#d8b878');
    } else if (p.kind === 'armor') {
      // A suit of armour on a stand.
      box(7, 26, 2, 4, PAL.k);
      box(3, 28, 10, 2, PAL.k);
      box(4, 0, 8, 9, PAL.k);
      box(5, 1, 6, 7, PAL.l);
      box(5, 4, 6, 1, PAL.k); // the visor slit
      box(7, 0, 2, 1, PAL.r);
      box(1, 9, 14, 11, PAL.k);
      box(2, 10, 12, 9, PAL.l);
      box(2, 10, 12, 1, PAL.w);
      box(7, 11, 2, 7, PAL.d);
      box(0, 10, 2, 8, PAL.d);
      box(14, 10, 2, 8, PAL.d);
      box(3, 20, 4, 7, PAL.k);
      box(9, 20, 4, 7, PAL.k);
      box(4, 20, 2, 6, PAL.d);
      box(10, 20, 2, 6, PAL.d);
    } else if (p.kind === 'barrel') {
      // A barrel of spears and swords.
      box(1, 10, 14, 12, PAL.k);
      box(2, 11, 12, 10, '#8a6444');
      box(2, 13, 12, 1, PAL.D);
      box(2, 18, 12, 1, PAL.D);
      for (const [x, top, c] of [[4, 0, PAL.l], [7, 2, PAL.n], [10, 1, PAL.l], [12, 4, PAL.n]]) {
        box(x, top, 1, 11 - top, c);
        box(x - 1, top, 3, 2, c === PAL.l ? PAL.w : PAL.d);
      }
      box(2, 10, 12, 1, '#2a1d15');
    } else if (p.kind === 'wheel') {
      // A grindstone in a wooden frame (the stone turns live) with a bucket.
      box(2, 8, 3, 14, PAL.k);
      box(17, 8, 3, 14, PAL.k);
      box(3, 8, 1, 13, PAL.n);
      box(18, 8, 1, 13, PAL.n);
      box(0, 18, 22, 4, PAL.k);
      box(1, 19, 20, 2, '#9a7350');
      box(15, 3, 6, 6, PAL.k); // the bucket
      box(16, 4, 4, 4, PAL.d);
      box(16, 4, 4, 1, PAL.B);
    } else if (p.kind === 'bench') {
      box(0, 0, 44, 5, PAL.k);
      box(1, 1, 42, 3, '#9a7350');
      box(1, 1, 42, 1, '#b48a63');
      box(3, 5, 3, 5, PAL.k);
      box(38, 5, 3, 5, PAL.k);
      box(4, 5, 1, 4, PAL.N);
      box(39, 5, 1, 4, PAL.N);
      box(32, 0, 7, 3, PAL.k); // a towel and a water flask on it
      box(33, 1, 5, 1, PAL.w);
      box(26, 0, 3, 3, PAL.k);
    } else if (p.kind === 'war') {
      // The war table: a map of the stages on parchment, pins and a dagger in it.
      box(0, 0, 64, 16, PAL.k);
      box(1, 1, 62, 14, '#7a5a3e');
      box(1, 1, 62, 1, '#9a7350');
      box(4, 3, 56, 10, '#c8a874');
      box(4, 3, 56, 1, '#e8d8a0');
      box(7, 5, 14, 5, '#9aa864'); // the forest
      box(9, 4, 8, 2, '#9aa864');
      box(24, 7, 10, 4, '#8a9a5a'); // the mire
      box(38, 4, 18, 3, '#7aa4c8'); // the sea, and the beach along it
      box(38, 7, 18, 1, '#e8d8a0');
      for (let x = 6; x < 58; x += 3) box(x, 11, 1, 1, '#8a6444'); // the road
      for (const [x, y, c] of [[12, 6, PAL.r], [28, 8, PAL.r], [46, 5, PAL.b], [52, 9, PAL.y]]) {
        box(x, y - 2, 1, 3, PAL.k);
        box(x, y - 3, 2, 2, c);
      }
      box(30, 2, 1, 5, PAL.l); // the dagger
      box(29, 2, 3, 1, PAL.n);
      box(0, 16, 64, 6, PAL.k);
      box(1, 16, 62, 5, '#5e4028');
      box(1, 16, 62, 1, '#7a5a3e');
      box(2, 21, 4, 5, PAL.k);
      box(58, 21, 4, 5, PAL.k);
      box(3, 21, 2, 4, PAL.N);
      box(59, 21, 2, 4, PAL.N);
      box(56, 0, 5, 4, PAL.k); // a candle stub
      box(57, 0, 3, 3, PAL.w);
    } else if (p.kind === 'brazier') {
      // An iron brazier on three legs, full of coals (the fire is live).
      box(0, 4, 12, 5, PAL.k);
      box(1, 5, 10, 3, '#4a4a5a');
      box(1, 5, 10, 1, '#6a6a7a');
      box(1, 3, 10, 2, PAL.r);
      box(3, 3, 2, 1, PAL.o);
      box(7, 3, 2, 1, PAL.y);
      box(2, 9, 1, 7, PAL.k);
      box(9, 9, 1, 7, PAL.k);
      box(5, 9, 2, 6, PAL.k);
    } else {
      // Three round shields stood on the floor.
      [[0, PAL.b], [11, PAL.r], [22, PAL.g]].forEach(([x, c]) => {
        box(x + 2, 2, 8, 14, PAL.k);
        box(x, 4, 12, 10, PAL.k);
        box(x + 1, 3, 10, 12, PAL.k);
        box(x + 2, 4, 8, 10, c);
        box(x + 1, 5, 10, 8, c);
        box(x + 5, 8, 2, 2, PAL.y);
        box(x + 2, 4, 8, 1, 'rgba(255,255,255,0.3)');
      });
    }
  }
  for (const p of ARM_PROPS) buildArmProp(p);

  // In from the tavern (door), or back from the gunsmith with the rack open (rack).
  function enterArmory(spot) {
    const p = ARM_STARTS[spot];
    armFx = { shot: Math.floor(roomClock / RANGE_GAP), clash: Math.floor(roomClock / RING_GAP), sparks: [], embers: [] };
    enterRoom('armory', p.x, p.y);
    walker.face = p.face;
  }

  function armoryNear() {
    const { x, y } = walker;
    const st = ARM_STATIONS;
    if (y < 124 && x < 114) return st[0];
    if (y < 120 && Math.abs(x - ARM_MIRROR.x) < 18) return st[1];
    if (y < 120 && Math.abs(x - 228) < 36) return st[2];
    if (y < 140 && Math.abs(x - 312) < 36) return st[3];
    if (x > 360 && y >= 128 && y < 162) return ARM_FOLK[1];
    if (Math.abs(x - 228) < 46 && y >= 136 && y < 194) return ARM_FOLK[0];
    if (x < 140 && y >= 150 && y < 250) return ARM_FOLK[2];
    return null;
  }

  function armoryBox(n) {
    return {
      rack: { x: 18, y: 20, w: 92, h: 46 },
      mirror: { x: 130, y: 18, w: 32, h: 68 },
      perches: { x: 192, y: 34, w: 72, h: 34 },
      trainer: { x: 292, y: 86, w: 18, h: 24 },
      captain: { x: 220, y: 132, w: 16, h: 20 },
      range: { x: 382, y: 94, w: 16, h: 22 },
      ring: { x: 40, y: 184, w: 60, h: 24 },
    }[n.key];
  }

  // A station's panel opens on its view; the trainer's also fills in new XP.
  function openStation(key) {
    const s = ARM_STATIONS.find((x) => x.key === key);
    charTab = s.tab;
    charMsg = null;
    charFlash = 0;
    sfx.xpTick();
    if (key !== 'trainer') return;
    xpGain = xp - Math.floor(xpShown);
    if (xpGain > 0) {
      xpDelay = 0.5;
      xpRate = Math.max(40, xpGain / 1.6);
      xpGainT = 2;
    }
  }

  // The armory's life while the hero walks: the shots on the range, the clashes in
  // the ring (each with a sound, quieter further off), sparks and the braziers' embers.
  function armoryLife(dt) {
    const shot = Math.floor(roomClock / RANGE_GAP);
    if (shot !== armFx.shot) {
      armFx.shot = shot;
      const near = tavNear(ARM_RANGE.shooter.x, ARM_RANGE.shooter.y, 240);
      if (near > 0) {
        tone('square', 700, 140, 0.06, 0.03 * near);
        tone('triangle', 260, 120, 0.08, 0.02 * near, RANGE_FLIGHT);
      }
    }
    const clash = Math.floor((roomClock + RING_GAP / 2) / RING_GAP);
    if (clash !== armFx.clash) {
      armFx.clash = clash;
      const near = tavNear(70, ARM_RING.y, 220);
      if (near > 0) tone('square', 1500, 900, 0.03, 0.025 * near);
      for (let i = 0; i < 5; i++) armFx.sparks.push({ x: 70, y: ARM_RING.y - 12, vx: (Math.random() * 2 - 1) * 30, vy: -20 - Math.random() * 30, life: 0.2 + Math.random() * 0.2, color: i % 2 ? PAL.y : PAL.w });
    }
    for (const p of ARM_PROPS) {
      if (p.kind === 'brazier' && Math.random() < dt * 3) {
        const life = 0.5 + Math.random() * 0.4;
        armFx.embers.push({ x: p.x + 2 + Math.random() * 6, y: p.y + p.h - 18, vx: (Math.random() * 2 - 1) * 4, vy: -14 - Math.random() * 8, life, max: life, color: PAL.o });
      }
    }
    for (const list of [armFx.sparks, armFx.embers]) {
      for (let i = list.length - 1; i >= 0; i--) {
        const p = list[i];
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        if (list === armFx.sparks) p.vy += 120 * dt;
        if ((p.life -= dt) <= 0) list.splice(i, 1);
      }
    }
  }

  // The torches' and braziers' flames (n: the flicker, -1 to 1).
  function drawArmTorch(lx, n) {
    ctx.fillStyle = PAL.k;
    ctx.fillRect(lx - 2, 40, 5, 8);
    ctx.fillStyle = PAL.n;
    ctx.fillRect(lx - 1, 40, 3, 7);
    ctx.fillStyle = n < -0.3 ? PAL.r : PAL.o;
    ctx.fillRect(lx - 2, 34 - Math.round(n), 5, 6);
    ctx.fillStyle = PAL.y;
    ctx.fillRect(lx - 1, 35 - Math.round(n), 3, 4);
    ctx.fillStyle = PAL.w;
    ctx.fillRect(lx, 37, 1, 2);
  }

  function drawArmFlame(x, y, n) {
    ctx.fillStyle = n < -0.3 ? PAL.r : PAL.o;
    ctx.fillRect(x - 3, y - 5 - Math.round(n), 7, 6);
    ctx.fillRect(x - 1, y - 8 - Math.round(n * 2), 3, 3);
    ctx.fillStyle = PAL.y;
    ctx.fillRect(x - 2, y - 4 - Math.round(n), 5, 4);
    ctx.fillStyle = PAL.w;
    ctx.fillRect(x, y - 2, 1, 2);
  }

  // A standing folk body on its legs (feet at y, centred on x).
  function drawArmFolk(k, x, y, flip, talk, legs) {
    drawShadow(x, y - 1, 9);
    drawSprite(SPR.folkLegs[legs || 0], x - 7, y - 4, flip);
    drawSprite(SPR.folk[k][talk ? Math.floor(roomClock * 8) % 2 : 0], x - 7, y - 16, flip);
  }

  // The range: the marksman at the near end fires at the two targets in turn; a
  // tracer flies, the target shakes. The rail in front keeps the hero out.
  function drawRange(p) {
    const s = ARM_RANGE.shooter;
    const ph = roomClock % RANGE_GAP;
    const aim = ARM_RANGE.targets[Math.floor(roomClock / RANGE_GAP) % 2];
    const items = ARM_RANGE.targets.map((t, i) => ({
      y: t.y,
      draw: () => {
        const hit = t === aim && ph > RANGE_FLIGHT && ph < RANGE_FLIGHT + 0.5;
        const wob = hit ? Math.round(Math.sin((ph - RANGE_FLIGHT) * 40) * 2 * (1 - (ph - RANGE_FLIGHT) / 0.5)) : 0;
        ctx.fillStyle = PAL.k;
        ctx.fillRect(t.x - 1, t.y - 8, 3, 8);
        ctx.fillRect(t.x - 4, t.y - 1, 9, 2);
        ctx.fillStyle = PAL.n;
        ctx.fillRect(t.x, t.y - 8, 1, 7);
        const cy = t.y - 13;
        ctx.fillStyle = PAL.k;
        fillDisc(t.x + wob, cy, 6);
        ctx.fillStyle = hit && ph < RANGE_FLIGHT + 0.06 ? PAL.w : '#d8b878';
        fillDisc(t.x + wob, cy, 5);
        ctx.fillStyle = PAL.r;
        fillDisc(t.x + wob, cy, 3);
        ctx.fillStyle = PAL.w;
        fillDisc(t.x + wob, cy, 1);
        ctx.fillStyle = i ? PAL.k : PAL.r;
        ctx.fillRect(t.x + wob, cy, 1, 1);
      },
    }));
    items.push({
      y: s.y,
      draw: () => {
        const kick = ph < 0.08 ? 1 : 0;
        drawArmFolk('shooter', s.x - kick, s.y, false, tavTalking('range'), 0);
        const gun = WEAPONS.railgun;
        const hx = s.x + 3 - kick;
        const hy = s.y - 8;
        ctx.drawImage(gun.spr, hx - 2, hy - 2);
        const mx = hx + (gun.muzzle || 10);
        const ty = aim.y - 13;
        if (ph < 0.05) {
          ctx.fillStyle = PAL.y;
          ctx.fillRect(mx, hy - 1, 3, 3);
          ctx.fillStyle = PAL.w;
          ctx.fillRect(mx + 1, hy, 1, 1);
        }
        if (ph < RANGE_FLIGHT) {
          const f = ph / RANGE_FLIGHT;
          const f0 = Math.max(0, f - 0.35);
          pixelLine(Math.round(mx + (aim.x - mx) * f0), Math.round(hy + (ty - hy) * f0), Math.round(mx + (aim.x - mx) * f), Math.round(hy + (ty - hy) * f), PAL.y);
        }
      },
    });
    items.sort((a, b) => a.y - b.y);
    for (const it of items) it.draw();
    // The rail: a low fence along the lane's front and its left end.
    const top = p.y + p.h - 8;
    ctx.fillStyle = PAL.k;
    ctx.fillRect(p.x, p.y - 2, 5, p.h + 2);
    ctx.fillRect(p.x, top, p.w, 4);
    for (let x = p.x; x < p.x + p.w; x += 18) ctx.fillRect(x, top, 3, 8);
    ctx.fillStyle = '#9a7350';
    ctx.fillRect(p.x + 1, p.y - 1, 3, p.h);
    ctx.fillRect(p.x + 1, top + 1, p.w - 1, 2);
    ctx.fillStyle = '#b48a63';
    ctx.fillRect(p.x + 1, top + 1, p.w - 1, 1);
    // The lamp over the lane, hanging from the backstop.
    drawTavLamp(ARM_RANGE.lamp.x, ARM_RANGE.lamp.y, tavFlicker(7), 'hang');
  }

  // The ring: two hunters with wooden swords step in, clash and step back, between
  // the ropes (the back ones behind them, the front ones over them).
  function drawRing(p) {
    const x0 = p.x + 2;
    const x1 = p.x + p.w - 4;
    const yb = p.y + 2; // the back posts' feet
    const yf = p.y + p.h - 4; // the front posts'
    const post = (x, y) => {
      ctx.fillStyle = PAL.k;
      ctx.fillRect(x - 1, y - 14, 4, 15);
      ctx.fillStyle = '#9a7350';
      ctx.fillRect(x, y - 13, 2, 13);
      ctx.fillStyle = PAL.r;
      ctx.fillRect(x - 1, y - 14, 4, 2);
    };
    const ropes = (ax, ay, bx, by) => {
      pixelLine(ax, ay - 11, bx, by - 11, PAL.w);
      pixelLine(ax, ay - 6, bx, by - 6, PAL.r);
    };
    post(x0, yb);
    post(x1, yb);
    ropes(x0 + 1, yb, x1 + 1, yb);
    ropes(x0 + 1, yb, x0 + 1, yf);
    ropes(x1 + 1, yb, x1 + 1, yf);
    // The lamp on the back corner post.
    drawArmFlame(ARM_RING.lamp.x + 1, ARM_RING.lamp.y, tavFlicker(9));
    const ph = (roomClock % RING_GAP) / RING_GAP;
    const off = ph < 0.5 ? Math.round((ph / 0.5) * 4) : Math.round((1 - (ph - 0.5) / 0.5) * 4);
    const hit = ph > 0.45 && ph < 0.6;
    const y = ARM_RING.y;
    const legs = ph < 0.5 ? [1, 0, 2, 0][Math.floor(ph * 16) % 4] : 0;
    const talk = tavTalking('ring');
    const a = ARM_RING.a + off;
    const b = ARM_RING.b - off;
    drawArmFolk('spar1', a, y, false, talk && Math.floor(roomClock * 2) % 2 === 0, legs);
    drawArmFolk('spar2', b, y, true, talk && Math.floor(roomClock * 2) % 2 === 1, legs);
    pixelLine(a + 5, y - 8, hit ? a + 12 : a + 9, hit ? y - 12 : y - 16, '#c8a06a');
    pixelLine(b - 5, y - 8, hit ? b - 12 : b - 9, hit ? y - 12 : y - 16, '#c8a06a');
    for (const s of armFx.sparks) {
      ctx.fillStyle = s.color;
      ctx.fillRect(Math.round(s.x), Math.round(s.y), 1, 1);
    }
    post(x0, yf);
    post(x1, yf);
    ropes(x0 + 1, yf, x1 + 1, yf);
  }

  function drawArmoryRoom() {
    ctx.drawImage(armBack, 0, 0);
    // Torches, flickering.
    ARM_TORCHES.forEach((lx, i) => drawArmTorch(lx, tavFlicker(i)));
    // The rack: every owned weapon but the one in hand, two to a slot's pegs.
    WEAPON_ORDER.forEach((k, i) => {
      if (!owned.has(k) || k === weaponKey || i >= ARM_RACK.cols * 2) return;
      const spr = WEAPONS[k].spr;
      const sx = ARM_RACK.x + (i % ARM_RACK.cols) * 20 + 10 - Math.floor(spr.width / 2);
      const sy = ARM_RACK.y + 7 + Math.floor(i / ARM_RACK.cols) * 18;
      ctx.drawImage(spr, sx, sy);
    });
    // The mirror shows the hero while he's near it.
    const off = walker.x - ARM_MIRROR.x;
    if (Math.abs(off) < 60 && walker.y < 160) {
      const m = ARM_MIRROR.glass;
      ctx.save();
      ctx.beginPath();
      ctx.rect(m.x, m.y, m.w, m.h);
      ctx.clip();
      ctx.globalAlpha = 0.55 * (1 - Math.abs(off) / 60);
      drawHero(heroKey, ARM_MIRROR.x + off * 0.25, m.y + 38, 0, 0, walker.face > 0);
      ctx.globalAlpha = 1;
      ctx.restore();
    }
    // The perches: a pet you own but haven't taken along dozes on its bar.
    PET_ORDER.forEach((k, i) => {
      const px = ARM_PERCHES[i];
      if (px === undefined || !petsOwned.has(k) || k === petKey) return;
      const spr = PETS[k].spr[0];
      const breathe = Math.floor(roomClock * 1.2 + i) % 2;
      drawSprite(spr, px - Math.floor(spr.width / 2), 56 - spr.height + breathe, false);
      if ((roomClock + i * 0.7) % 3 < 1) drawText(ctx, 'Z', px + 3, 44 - Math.round(((roomClock + i * 0.7) % 3) * 4), PAL.l);
    });
    GFX.snapGround();
    // Props, the people and the hero, the lower ones in front.
    const punch = roomClock % 2.4; // the trainer jabs the dummy now and then
    const items = ARM_PROPS.map((p) => ({
      y: p.y + p.h,
      draw: () => {
        if (p.kind === 'trainer') {
          const s = ARM_STATIONS[3];
          const lunge = punch < 0.25 ? 2 : 0;
          drawShadow(s.x, p.y + p.h - 2, 10);
          drawSprite(s.spr, s.x - 7 + lunge, p.y + p.h - s.spr.height, false);
          return;
        }
        if (p.kind === 'range') {
          drawRange(p);
          return;
        }
        if (p.kind === 'ring') {
          drawRing(p);
          return;
        }
        const t = propTop(p);
        if (p.kind === 'war') {
          // The captain stands behind his table, leaning over the map.
          drawSprite(SPR.folk.captain[tavTalking('captain') ? Math.floor(roomClock * 8) % 2 : 0], ARM_FOLK[0].x - 7, t.y - 12 + (Math.floor(roomClock * 0.8) % 2), false);
          ctx.drawImage(p.img, t.x, t.y);
          drawCandleFlame(t.x + 58, t.y - 1);
          return;
        }
        if (p.kind === 'bench') {
          // A hunter resting on the bench.
          ctx.drawImage(p.img, t.x, t.y);
          drawSprite(SPR.folkSeated, t.x + 4, t.y, false);
          drawSprite(SPR.patrons.teal[0], t.x + 4, t.y - 12 + (Math.floor(roomClock * 0.7) % 2), false);
          return;
        }
        if (p.kind === 'brazier') {
          ctx.drawImage(p.img, t.x, t.y);
          drawArmFlame(t.x + 6, t.y + 3, tavFlicker(p.x));
          return;
        }
        if (p.kind === 'wheel') {
          ctx.drawImage(p.img, t.x, t.y);
          // The stone, turning: a disc with two spokes that go round.
          ctx.fillStyle = PAL.k;
          fillDisc(t.x + 11, t.y + 11, 7);
          ctx.fillStyle = '#6a7a90';
          fillDisc(t.x + 11, t.y + 11, 6);
          const a = roomClock * 4;
          for (const o of [0, Math.PI / 2]) {
            pixelLine(Math.round(t.x + 11 - Math.cos(a + o) * 5), Math.round(t.y + 11 - Math.sin(a + o) * 5), Math.round(t.x + 11 + Math.cos(a + o) * 5), Math.round(t.y + 11 + Math.sin(a + o) * 5), PAL.d);
          }
          ctx.fillStyle = PAL.k;
          ctx.fillRect(t.x + 10, t.y + 10, 3, 3);
          return;
        }
        const wob = p.kind === 'dummy' && punch > 0.2 && punch < 0.8 ? Math.round(Math.sin((punch - 0.2) * 30) * 2 * (1 - (punch - 0.2) / 0.6)) : 0;
        ctx.drawImage(p.img, t.x + wob, t.y);
      },
    }));
    items.push({ y: walker.y, draw: drawWalker });
    items.sort((a, b) => a.y - b.y);
    for (const it of items) it.draw();
    drawRoomPet();
    // The light: the hall is dim round its torches, braziers and lamps.
    if (!GFX.on) {
      if (!armShade) armShade = buildRoomShade(ARM_SIZE, armLights());
      ctx.drawImage(armShade, 0, 0);
      armLights().forEach((l, i) => {
        if (!l.glow) return;
        ctx.globalAlpha = 0.85 + 0.15 * tavFlicker(i);
        ctx.drawImage(hideGlow, l.x - HIDE_GLOW_R, l.glow - HIDE_GLOW_R);
      });
      ctx.globalAlpha = 1;
    }
    toFx();
    for (const e of armFx.embers) {
      ctx.globalAlpha = e.life / e.max;
      ctx.fillStyle = e.color;
      ctx.fillRect(Math.round(e.x), Math.round(e.y), 1, 1);
    }
    ctx.globalAlpha = 1;
    toScene();
    drawViewShade();
  }

  // The armory's lights (glow: the y of a flame's flickering pool, if it has one).
  function armLights() {
    return [
      ...ARM_TORCHES.map((x) => ({ x, y: 52, r: 86, glow: 36 })),
      ...ARM_PROPS.filter((p) => p.kind === 'brazier').map((p) => ({ x: p.x + 5, y: p.y - 6, r: 104, glow: p.y - 10 })),
      { x: ARM_RING.lamp.x, y: ARM_RING.lamp.y + 8, r: 86, glow: ARM_RING.lamp.y - 3 },
      { x: ARM_RANGE.lamp.x, y: ARM_RANGE.lamp.y + 10, r: 84, glow: ARM_RANGE.lamp.y },
      { x: 254, y: 150, r: 56 }, // the war table's candle
      { x: 240, y: 272, r: 52 }, // the tavern, through the door
      { x: ARM_MIRROR.x, y: 56, r: 44 }, // the mirror catches the torches
    ];
  }

  // A blinking ! over the trainer while there's XP to show or points to spend.
  function drawArmoryLabels() {
    if (!xpPending() && pointsFree(xp) <= 0) return;
    const x = ARM_STATIONS[3].x + 9;
    const y = 78;
    ctx.fillStyle = PAL.k;
    ctx.fillRect(x - 1, y - 1, 8, 9);
    ctx.fillStyle = blink() ? PAL.y : PAL.o;
    ctx.fillRect(x, y, 6, 7);
    drawText(ctx, '!', x + 2, y + 1, PAL.k);
  }

  ROOMS.armory = {
    size: ARM_SIZE,
    bounds: { left: 8, right: ARM_SIZE.w - 8, top: ARM_TOP, bottom: ARM_BOTTOM },
    props: ARM_PROPS,
    npcs: [...ARM_STATIONS, ...ARM_FOLK],
    lines: ARM_LINES,
    bubbleY: 80,
    doors: [{ box: { x: 228, y: ARM_BOTTOM - 2, w: 24, h: 10 }, go: () => fadeTo(() => enterTavern('armory')) }],
    nearOf: armoryNear,
    npcBox: armoryBox,
    hasPanel: (n) => !!n.tab,
    // With new XP or points to spend, the trainer has one thing to say.
    greeting: (n) => (n.key === 'trainer' && (xpPending() || pointsFree(xp) > 0) ? 'SHOW ME WHAT YOU LEARNED.' : null),
    petFrom(key) {
      const i = PET_ORDER.indexOf(key);
      return ARM_PERCHES[i] !== undefined ? { x: ARM_PERCHES[i], y: 52 } : null;
    },
    life: armoryLife,
    draw: drawArmoryRoom,
    drawLabels: drawArmoryLabels,
    drawHud() {
      drawPurse();
    },
    leave: () => fadeTo(() => enterTavern('armory')),
    panel: {
      open: openStation,
      update: updateLoadout,
      draw: drawLoadout,
      close() {
        roomPanel = null;
      },
    },
  };

  // --------------------------------------------------------------- shop
  // The seller panels: a list on the left, the picked item's details and a button
  // on the right, over the dimmed hideout.
  const SHOP_LIST = { x: 8, y: 29, w: 118, h: 15, gap: 2 };
  let shopSel = 0; // picked row on the gunsmith's and tinkerer's panels, an index into WEAPON_ORDER
  let petSel = 0; // picked row on the keeper's panel, an index into PET_ORDER
  let shopMsg = null; // { text, color, t }: feedback after a click on the button
  let shopSparks = []; // screen-space sparkles from a purchase
  let shopShake = 0; // the panel shakes when the wallet is short

  function shopRow(i) {
    return { x: SHOP_LIST.x, y: SHOP_LIST.y + i * (SHOP_LIST.h + SHOP_LIST.gap), w: SHOP_LIST.w, h: SHOP_LIST.h };
  }

  // A click on one of the first n rows picks it.
  function pickRow(n, cur) {
    for (let i = 0; i < n; i++) {
      if (pressed(shopRow(i)) && cur !== i) {
        shopMsg = null;
        sfx.xpTick();
        return i;
      }
    }
    return cur;
  }

  function shopDeny(text) {
    sfx.deny();
    shopShake = 0.25;
    shopMsg = { text, color: PAL.r, t: 1.5 };
  }

  function updatePanel() {
    if (pressed(BTN.menuBack)) {
      closePanel();
      return;
    }
    if (roomPanel === 'gunsmith') updateGunsmith();
    else if (roomPanel === 'tinkerer') updateTinkerer();
    else updateKeeper();
  }

  // The gunsmith: buys a weapon, or equips one you own.
  function updateGunsmith() {
    shopSel = pickRow(WEAPON_ORDER.length, shopSel);
    if (!pressed(BTN.shopAction)) return;
    const k = WEAPON_ORDER[shopSel];
    const name = WEAPONS[k].name;
    if (owned.has(k)) {
      if (weaponKey === k) return;
      equip(k);
      sfx.power();
      shopMsg = { text: name + ' EQUIPPED', color: PAL.v, t: 1.5 };
    } else if (buy(k)) {
      sfx.buy();
      shopMsg = { text: name + ' BOUGHT!', color: PAL.g, t: 2 };
      shopBurst([PAL.y, PAL.w, PAL.o]);
    } else {
      shopDeny('NOT ENOUGH GOLD');
    }
  }

  // The tinkerer: upgrades a weapon you own.
  function updateTinkerer() {
    shopSel = pickRow(WEAPON_ORDER.length, shopSel);
    if (!pressed(BTN.shopAction)) return;
    const k = WEAPON_ORDER[shopSel];
    if (!owned.has(k) || upgrades[k] >= UPGRADE_MAX) return;
    if (upgradeWeapon(k)) {
      sfx.buy();
      sfx.levelUp();
      shopMsg = { text: WEAPONS[k].name + ' UPGRADED TO +' + upgrades[k] + '!', color: PAL.g, t: 2 };
      shopBurst([PAL.g, PAL.w, PAL.y]);
    } else {
      shopDeny('NOT ENOUGH GOLD');
    }
  }

  // The pet keeper: adopts a pet for gems, or equips or unequips one you have.
  function updateKeeper() {
    petSel = pickRow(PET_ORDER.length, petSel);
    if (!pressed(BTN.shopAction)) return;
    const k = PET_ORDER[petSel];
    const name = PETS[k].name;
    if (petsOwned.has(k)) {
      equipPet(petKey === k ? null : k);
      sfx.power();
      shopMsg = petKey ? { text: name + ' EQUIPPED', color: PAL.v, t: 1.5 } : { text: name + ' UNEQUIPPED', color: PAL.l, t: 1.5 };
    } else if (buyPet(k)) {
      sfx.buy();
      sfx.gem();
      shopMsg = { text: name + ' ADOPTED!', color: PAL.g, t: 2 };
      shopBurst([PAL.v, PAL.w, PAL.B]);
    } else {
      shopDeny('NOT ENOUGH GEMS');
    }
  }

  function shopBurst(colors) {
    for (let i = 0; i < 40; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = 30 + Math.random() * 70;
      const life = 0.5 + Math.random() * 0.6;
      shopSparks.push({ x: 222, y: 52, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 30, life, max: life, color: colors[i % colors.length] });
    }
  }

  // ---------------------------------------------------------- character
  // The loadout panels of the armory's stations (charTab picks the view): the
  // weapon grid, where a click equips an owned weapon and opens the gunsmith on a
  // locked one; the heroes; the pets; and the stats, with promotion.
  const CHAR_GRID = { x: 138, y: 44, w: 82, h: 18, gap: 4, cols: 2 };
  let charMsg = null; // { text, color, t }: feedback after equipping or spending a point
  let charTab = 'weapons'; // right panel: 'weapons', 'stats', 'heroes' or 'pets'
  const PROMO_BTN = { label: '', x: 214, y: 157, w: 92, h: 13, scale: 1 };
  // One card per hero on the HEROES tab, with gold and gem buttons on a locked one.
  function heroCard(i) {
    return { x: 138, y: 44 + i * 43, w: 168, h: 41 };
  }
  // A locked card's buy buttons sit on its right, one above the other.
  function heroBuy(i, cur) {
    const c = heroCard(i);
    return { label: '', x: c.x + c.w - 60, y: c.y + 12 + (cur === 'gems' ? 14 : 0), w: 56, h: 12, scale: 1 };
  }
  // One row per stat on the STATS tab, each with a + button on the right.
  function statRow(i) {
    return { x: 138, y: 45 + i * 28, w: 168, h: 26 };
  }
  function statPlus(i) {
    const r = statRow(i);
    return { label: '+', x: r.x + r.w - 19, y: r.y + 6, w: 14, h: 14, scale: 1 };
  }
  // A stat's value at a rank, as the STATS tab shows it.
  function statText(key, rank) {
    if (key === 'hp') return HERO_HP_BASE + rank + ' HEARTS';
    if (key === 'rate') return Math.round(100 / (RATE_BASE - RATE_STEP * rank)) + '%';
    if (key === 'cd') return (hero().cd * (CD_BASE - CD_STEP * rank)).toFixed(1) + 'S ' + hero().skill;
    return Math.round(100 * (1 + DMG_STEP * rank)) + '%';
  }
  let charFlash = 0; // seconds left on the ring that pops round the hero on equip

  // One row per pet on the pets view.
  function petRow(i) {
    return { x: 138, y: 45 + i * 28, w: 168, h: 26 };
  }

  function charSlot(i) {
    const c = i % CHAR_GRID.cols;
    const r = Math.floor(i / CHAR_GRID.cols);
    return { x: CHAR_GRID.x + c * (CHAR_GRID.w + CHAR_GRID.gap), y: CHAR_GRID.y + r * (CHAR_GRID.h + CHAR_GRID.gap), w: CHAR_GRID.w, h: CHAR_GRID.h };
  }


  function updateLoadout(dt) {
    updateXpBar(dt); // a gain still filling in keeps going here
    if (charMsg && (charMsg.t -= dt) <= 0) charMsg = null;
    charFlash = Math.max(0, charFlash - dt);
    if (pressed(BTN.menuBack)) {
      roomPanel = null;
      return;
    }
    if (charTab === 'pets') {
      PET_ORDER.forEach((k, i) => {
        if (!petsOwned.has(k) || !pressed(petRow(i))) return;
        const p = PETS[k];
        if (k === petKey) {
          equipPet(null);
          sfx.xpTick();
          charMsg = { text: p.name + ' STAYS HOME', color: PAL.l, t: 1.5 };
        } else {
          equipPet(k);
          sfx.power();
          charFlash = 0.3;
          charMsg = { text: p.name + ' COMES ALONG', color: p.color, t: 1.5 };
        }
      });
      return;
    }
    if (charTab === 'heroes') {
      HERO_ORDER.forEach((k, i) => {
        const h = HEROES[k];
        if (heroesOwned.has(k)) {
          if (pressed(heroCard(i)) && k !== heroKey) {
            pickHero(k);
            sfx.power();
            charFlash = 0.3;
            charMsg = { text: h.name + ' READY', color: PAL.v, t: 1.5 };
          }
          return;
        }
        if (promo < h.unlock) return;
        for (const cur of ['gold', 'gems']) {
          if (!pressed(heroBuy(i, cur))) continue;
          if (buyHero(k, cur)) {
            sfx.levelUp();
            charFlash = 0.3;
            charMsg = { text: h.name + ' JOINS!', color: PAL.y, t: 2 };
          } else {
            sfx.deny();
            const have = cur === 'gold' ? wallet : gems;
            charMsg = { text: 'NEED ' + h[cur] + ' ' + cur.toUpperCase() + ', HAVE ' + have, color: PAL.o, t: 1.5 };
          }
        }
      });
      return;
    }
    if (charTab === 'stats') {
      const p = nextPromo();
      if (p && xpLevel(Math.floor(xpShown)).max && pressed(PROMO_BTN)) {
        if (promote()) {
          sfx.levelUp();
          lvFlash = 2;
          charFlash = 0.3;
          charMsg = { text: 'PROMOTED! LEVEL CAP ' + p.cap, color: PAL.y, t: 2 };
        } else {
          sfx.deny();
          charMsg = { text: 'NEED ' + p.cost + ' GOLD, HAVE ' + wallet, color: PAL.o, t: 1.5 };
        }
      }
      STATS.forEach((st, i) => {
        if (!pressed(statPlus(i)) || pointsFree() <= 0 || stats[st.key] >= STAT_MAX) return;
        stats[st.key]++;
        saveStats();
        sfx.power();
        charFlash = 0.3;
        charMsg = { text: st.name + ' UP', color: st.color, t: 1.5 };
      });
      return;
    }
    WEAPON_ORDER.forEach((k, i) => {
      if (!pressed(charSlot(i))) return;
      if (!owned.has(k)) {
        openHideout('armory', 'gunsmith', i);
      } else if (k !== weaponKey) {
        equip(k);
        sfx.power();
        charFlash = 0.3;
        charMsg = { text: WEAPONS[k].name + ' EQUIPPED', color: PAL.v, t: 1.5 };
      }
    });
  }

  // ------------------------------------------------------------- render
  function drawSprite(img, x, y, flip) {
    x = Math.round(x);
    y = Math.round(y);
    if (!flip) {
      ctx.drawImage(img, x, y);
      return;
    }
    ctx.save();
    ctx.translate(x + img.width, y);
    ctx.scale(-1, 1);
    ctx.drawImage(img, 0, 0);
    ctx.restore();
  }

  // A hero (SPR.heroes[key]): 14x16, centred on x, his boots on the row y + 5 like
  // the player's (whose y is 3 above his feet). legs: 0 standing, 1 and 2 the
  // strides; bob lifts the body. The body's second frame (scarf, cape or glint)
  // goes with the first stride, and sways slowly while standing. solid: 'ghost'
  // (the dash's cyan) or 'shadow' (Shadow Storm's violet).
  function heroCloth(legs) {
    return legs === 1 ? 1 : legs === 2 ? 0 : Math.floor(clock * 2) % 2;
  }

  function drawHero(key, x, y, legs, bob, flip, solid) {
    const h = solid ? SPR.heroes[key][solid] : SPR.heroes[key];
    drawSprite(h.legs[legs], x - 7, y + 2, flip);
    drawSprite(h.body[heroCloth(legs)], x - 7, y - 10 + bob, flip);
  }

  // The same at a whole-number scale s, centred on cx with the boots on ground
  // (bob in screen pixels).
  function drawHeroScaled(key, cx, ground, s, legs, bob) {
    const h = SPR.heroes[key];
    drawScaled(h.legs[legs], cx, ground, s);
    drawScaled(h.body[heroCloth(legs)], cx, ground - 4 * s + bob, s);
  }

  function drawShadow(x, y, w) {
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.fillRect(Math.round(x - w / 2), Math.round(y), w, 2);
    ctx.fillRect(Math.round(x - w / 2) + 1, Math.round(y) + 2, w - 2, 1);
  }

  function drawEnemy(e) {
    const set = e.enraged && e.type.rage ? e.type.rage : e.type.spr;
    const frame = Math.floor(e.t * e.type.fps) % 2;
    const img = (e.flash > 0 ? set.flash : set.frames)[frame];
    if (e.type.ai === 'burrow') {
      drawWorm(e, img);
      return;
    }
    if (e.hidden && e.ai.mode === 'air') {
      // Leaping: her shadow slides along the ground, shrinking as she rises.
      const k = 1 - Math.max(0, e.ai.t) / LEAP_TIME;
      const h = Math.round(Math.sin(k * Math.PI) * LEAP_HEIGHT);
      drawShadow(e.x, e.y + img.height / 2 - 2, Math.round((img.width - 2) * (1 - (0.5 * h) / LEAP_HEIGHT)));
      drawSprite(img, e.x - img.width / 2, e.y - img.height / 2 - h, false);
      return;
    }
    if (e.hidden) {
      // Burrowing: fade out while sinking, then nothing until it erupts.
      if (e.ai.mode !== 'sink') return;
      ctx.globalAlpha = Math.max(0, Math.min(1, e.ai.t / 0.5));
      drawSprite(img, e.x - img.width / 2, e.y - img.height / 2 + Math.round((1 - e.ai.t / 0.5) * 6), false);
      ctx.globalAlpha = 1;
      return;
    }
    if (e.ai && e.ai.mode === 'spin' && e.type.ai === 'kingcrab') {
      // Spinning in its shell: the sprite whirls (flips fast) inside a ring of sand.
      drawShadow(e.x, e.y + img.height / 2 - 2, img.width - 2);
      drawSprite(img, e.x - img.width / 2, e.y - img.height / 2 + 2, Math.floor(clock * 20) % 2 === 0);
      ctx.fillStyle = '#efd49c';
      const n = 10;
      for (let i = 0; i < n; i++) {
        const a = clock * 14 + (i / n) * Math.PI * 2;
        ctx.fillRect(Math.round(e.x + Math.cos(a) * (e.type.r + 4)), Math.round(e.y + 2 + Math.sin(a) * (e.type.r + 2) * 0.6), 1, 1);
      }
      return;
    }
    // A mantis fades out of sight while it stalks (e.seen); a flash still shows it.
    if (e.seen !== undefined && !(e.flash > 0)) ctx.globalAlpha = e.seen;
    // Flyers bob in the air, with their shadow on the ground further down.
    const fly = e.type.flying ? 6 : 0;
    const bob = e.type.flying ? Math.round(Math.sin(e.t * 5) * 1.5) : 0;
    drawShadow(e.x, e.y + img.height / 2 - 2 + fly, img.width - 2 - fly);
    if (e.flash > 0 && !e.type.boss) {
      // A hit squashes it for a moment.
      ctx.drawImage(img, Math.round(e.x - img.width / 2) - 1, Math.round(e.y - img.height / 2 + bob) + 2, img.width + 2, img.height - 2);
    } else drawSprite(img, e.x - img.width / 2, e.y - img.height / 2 + bob, false);
    ctx.globalAlpha = 1;
  }

  // A sandworm: under the sand, a mound of churned sand that moves (and quivers
  // before it bursts up); above it, the worm, rising out of the mound or sinking back.
  function drawWorm(e, img) {
    const gx = Math.round(e.x);
    const gy = Math.round(e.y + 4); // ground level at its base
    if (e.hidden) {
      const q = e.mode === 'warn' ? Math.round(Math.sin(clock * 60)) : 0;
      ctx.fillStyle = '#a8844e';
      ctx.fillRect(gx - 5 + q, gy - 1, 11, 2);
      ctx.fillRect(gx - 3 + q, gy - 2, 7, 1);
      ctx.fillStyle = '#efd49c';
      ctx.fillRect(gx - 3 + q, gy - 2, 3, 1);
      ctx.fillRect(gx - 4 + q, gy - 1, 2, 1);
      ctx.fillStyle = '#7a5a30';
      ctx.fillRect(gx - 4 + q, gy + 1, 9, 1);
      return;
    }
    // Rising or sinking: only the top part shows, its bottom kept at the ground.
    let k = 1;
    if (e.mode === 'up') k = Math.min(1, (WORM_UP - e.mt) / WORM_RISE);
    else if (e.mode === 'sink') k = Math.max(0, e.mt / WORM_SINK);
    const h = Math.max(1, Math.round(img.height * k));
    drawShadow(e.x, gy - 1, img.width - 2);
    ctx.drawImage(img, 0, 0, img.width, h, gx - Math.floor(img.width / 2), gy + 2 - h, img.width, h);
  }

  // A beetle pawing the ground: a short dotted line shows the way it will charge.
  // A leaping Matriarch: a red ring, blinking faster as she comes down, where she lands.
  function drawBugWarnings() {
    for (const e of enemies) {
      if (!e.ai || e.ai.mode !== 'air') continue;
      const late = e.ai.t < LEAP_TIME * 0.4;
      ctx.fillStyle = PAL.r;
      ctx.globalAlpha = Math.floor(clock * (late ? 16 : 8)) % 2 ? 1 : 0.45;
      dotRing(e.ai.tx, e.ai.ty, e.type.r + PLAYER_RADIUS + 4, 18);
      ctx.fillRect(Math.round(e.ai.tx) - 3, Math.round(e.ai.ty), 7, 1);
      ctx.fillRect(Math.round(e.ai.tx), Math.round(e.ai.ty) - 3, 1, 7);
    }
    // A sandworm about to burst up: an orange ring where it will come out.
    ctx.fillStyle = PAL.o;
    for (const e of enemies) {
      if (e.type.ai !== 'burrow' || e.mode !== 'warn') continue;
      ctx.globalAlpha = Math.floor(clock * 14) % 2 ? 1 : 0.4;
      dotRing(e.x, e.y + 4, WORM_HIT, 14);
    }
    ctx.globalAlpha = 1;
    ctx.fillStyle = PAL.o;
    for (const e of enemies) {
      if (e.mode !== 'wind' || e.type.ai !== 'charge') continue;
      ctx.globalAlpha = Math.floor(clock * 10) % 2 ? 0.9 : 0.5;
      const c = Math.cos(e.dir);
      const s = Math.sin(e.dir);
      for (let k = 12; k < 60; k += 6) ctx.fillRect(Math.round(e.x + c * k) - 1, Math.round(e.y + s * k) - 1, 2, 2);
    }
    ctx.globalAlpha = 1;
  }

  function drawCoins() {
    for (const c of coins) {
      const left = (c.gem ? GEM_LIFE : COIN_LIFE) - c.t;
      if (left < 2 && Math.floor(c.t * (left < 1 ? 16 : 8)) % 2 === 0) continue;
      if (c.gem) {
        const bob = Math.round(Math.sin(c.t * 4)); // gems hover a little
        const img = SPR.gem[Math.floor(c.t * 6) % SPR.gem.length];
        drawShadow(c.x, c.y + 4, 4);
        drawSprite(img, c.x - 3, c.y - 4 + bob, false);
        // A white twinkle that pops on now and then.
        const tw = (c.t * 1.3) % 1;
        if (tw < 0.18) {
          const k = tw < 0.09 ? 1 : 2;
          ctx.fillStyle = PAL.w;
          ctx.fillRect(Math.round(c.x) + 2, Math.round(c.y) - 6 + bob - k, 1, 2 * k + 1);
          ctx.fillRect(Math.round(c.x) + 2 - k, Math.round(c.y) - 6 + bob, 2 * k + 1, 1);
        }
        continue;
      }
      const img = SPR.coin[Math.floor(c.t * 8) % SPR.coin.length];
      drawShadow(c.x, c.y + 3, 4);
      drawSprite(img, c.x - img.width / 2, c.y - 3, false);
    }
  }

  // Gem icon and gem total, right-aligned to x.
  function drawGems(x, y) {
    const text = String(gems);
    drawTextShadow(ctx, text, x, y, PAL.v, 1, 'right');
    ctx.drawImage(SPR.gem[0], x - textWidth(text) - 9, y - 1);
  }

  // The purse in a corner of a room or a panel's header: gold over gems.
  function drawPurse() {
    const w = Math.max(textWidth(String(wallet)), textWidth(String(gems))) + 19;
    drawPlate(W - 3 - w, 2, w, 19);
    drawWallet(W - 7, 5);
    drawGems(W - 7, 13);
  }

  // Coin icon and wallet total, right-aligned to x.
  function drawWallet(x, y) {
    const text = String(wallet);
    drawTextShadow(ctx, text, x, y, PAL.y, 1, 'right');
    ctx.drawImage(SPR.coin[0], x - textWidth(text) - 7, y);
  }

  function drawPet() {
    if (!pet || state === 'over') return;
    const spr = PETS[pet.key].spr[Math.floor(pet.t * 8) % 2];
    drawShadow(pet.x, player.y + 6, 3);
    if (pet.strike) {
      // A dotted red line from the pet to the bug it executed.
      const s = pet.strike;
      ctx.globalAlpha = s.t / 0.3;
      ctx.fillStyle = PAL.r;
      const n = Math.ceil(Math.hypot(s.x - pet.x, s.y - pet.y) / 3);
      for (let i = 0; i <= n; i++) {
        ctx.fillRect(Math.round(pet.x + ((s.x - pet.x) * i) / n), Math.round(pet.y + ((s.y - pet.y) * i) / n), 1, 1);
      }
      ctx.globalAlpha = 1;
    }
    drawSprite(spr, Math.round(pet.x - spr.width / 2), Math.round(pet.y - spr.height / 2), pet.face < 0);
  }

  // A barrel drops in from above when it appears, wobbles when hit and flashes white.
  function drawBarrel(b) {
    const k = Math.min(1, b.t / 0.3);
    const lift = Math.round((1 - k * k) * 40);
    drawShadow(b.x, b.y + 5, Math.round(6 * (0.4 + 0.6 * k)));
    const wob = Math.round(Math.sin(clock * 70) * b.shake);
    drawSprite(b.flash > 0 ? SPR.barrelHit : SPR.barrel, b.x - 5 + wob, b.y - 6 - lift, false);
  }

  function drawPickups() {
    for (const k of pickups) {
      const left = PICKUP_LIFE - k.t;
      // Blink faster and faster in the last two seconds.
      if (left < 2 && Math.floor(k.t * (left < 1 ? 16 : 8)) % 2 === 0) continue;
      const img = PICKUPS[k.kind].spr;
      const bob = Math.round(Math.sin(k.t * 5) * 1.5);
      drawShadow(k.x, k.y + 5, 7);
      drawSprite(img, k.x - img.width / 2, k.y - img.height / 2 - 2 + bob, false);
    }
  }

  // How far through the current sword swing, 0 to 1, eased out. 1 when not swinging.
  function swingProgress(p) {
    const k = 1 - p.swing / SWING_TIME;
    return 1 - (1 - k) * (1 - k);
  }

  // The white crescent a sword swing leaves, drawn up to where the blade has reached.
  function drawSlash() {
    const p = player;
    if (!p.slash || p.swing <= 0 || state === 'over') return;
    const piv = gunPivot();
    const { a, arc, reach } = p.slash;
    const e = swingProgress(p);
    const from = a - (p.swingDir * arc) / 2;
    const steps = Math.ceil(arc * reach * e); // about one step per pixel of the outer edge
    ctx.globalAlpha = 0.5 + 0.5 * (p.swing / SWING_TIME);
    for (let i = 0; i <= steps; i++) {
      const ang = from + (p.swingDir * arc * e * i) / Math.max(1, steps);
      const c = Math.cos(ang);
      const s = Math.sin(ang);
      ctx.fillStyle = PAL.l;
      ctx.fillRect(Math.round(piv.x + c * (reach - 3)), Math.round(piv.y + s * (reach - 3)), 1, 1);
      ctx.fillStyle = PAL.w;
      ctx.fillRect(Math.round(piv.x + c * (reach - 2)), Math.round(piv.y + s * (reach - 2)), 1, 1);
      ctx.fillRect(Math.round(piv.x + c * (reach - 1)), Math.round(piv.y + s * (reach - 1)), 1, 1);
    }
    ctx.globalAlpha = 1;
  }

  function drawGun(p) {
    const piv = gunPivot();
    const left = Math.cos(p.aim) < 0;
    ctx.save();
    ctx.translate(Math.round(piv.x), Math.round(piv.y));
    const w = WEAPONS[p.weapon];
    // A sword sweeps across the aim during a swing, then rests where it stopped.
    const sweep = w.kind === 'melee' ? p.swingDir * (2 * swingProgress(p) - 1) * 1.1 : 0;
    ctx.rotate(p.aim + sweep);
    if (left) ctx.scale(1, -1); // keep the grip pointing down
    ctx.drawImage(w.spr, -2 - Math.round(p.recoil * 2), -2);
    if (p.flash > 0) {
      ctx.fillStyle = w.kind === 'rail' ? PAL.v : PAL.y;
      ctx.fillRect(w.muzzle - 1, -3, 4, 5);
      ctx.fillStyle = PAL.w;
      ctx.fillRect(w.muzzle - 1, -2, 5, 3);
    }
    ctx.restore();
  }

  function drawPlayer(p) {
    // Blink while invulnerable.
    if (p.inv > 0 && Math.floor(p.inv * 14) % 2 === 0) return;

    const flip = Math.cos(p.aim) < 0;
    let legs = 0;
    let bob = 0;
    if (p.moving) {
      const f = Math.floor(p.t * 10) % 4;
      legs = [1, 0, 2, 0][f];
      bob = f % 2;
    } else {
      bob = Math.floor(p.t * 2) % 2;
    }

    if (p.ult > 0) {
      // Lock-on aura: a pulsing dotted ring.
      ctx.fillStyle = Math.floor(clock * 10) % 2 ? PAL.y : PAL.o;
      dotRing(p.x, p.y + 1, 11 + Math.round(Math.sin(clock * 12)), 14);
    }
    for (const gh of ghosts) {
      ctx.globalAlpha = 0.5 * (1 - gh.t / 0.25);
      drawHero(p.hero, gh.x, gh.y, gh.legs, 0, gh.flip, 'ghost');
    }
    ctx.globalAlpha = 1;
    // Shadow Storm: the hero fades out as the world freezes, is gone while he cuts,
    // and fades back in as the bugs fall. His afterimage shows beside each one.
    const run = shadowRun;
    if (run) {
      if (run.ghost && run.ghost.t < 0.14) {
        ctx.globalAlpha = 0.85 * (1 - run.ghost.t / 0.14);
        drawHero(p.hero, run.ghost.x, run.ghost.y, 1, 0, run.ghost.flip, 'shadow');
      }
      const k = run.killed ? (run.t - run.kill) / 0.15 : 1 - run.t / 0.2;
      ctx.globalAlpha = Math.max(0, Math.min(1, k));
      if (ctx.globalAlpha === 0) {
        ctx.globalAlpha = 1;
        return;
      }
    }
    drawShadow(p.x, p.y + 5, 9);
    const aimingUp = Math.sin(p.aim) < -0.3;
    if (aimingUp) drawGun(p); // gun goes behind the body when aiming away
    drawHero(p.hero, p.x, p.y, legs, bob, flip);
    if (!aimingUp) drawGun(p);
    ctx.globalAlpha = 1;
    if (p.drunk > 0) {
      // Drunk: little stars and bubbles spin round the hero's head.
      for (let i = 0; i < 3; i++) {
        const a = clock * 5 + (i * Math.PI * 2) / 3;
        const x = Math.round(p.x + Math.cos(a) * 7);
        const y = Math.round(p.y - 12 + Math.sin(a) * 2);
        ctx.fillStyle = i === 1 ? PAL.w : PAL.y;
        ctx.fillRect(x, y - 1, 1, 3);
        ctx.fillRect(x - 1, y, 3, 1);
      }
    }
  }

  function drawBullets() {
    // Under the GPU's light white glares, so a round's tip is a soft gold there,
    // or a deep orange over the beach's pale sand.
    const sand = ambKind === 'beach';
    const head = !GFX.on ? PAL.w : sand ? '#d8481c' : '#e0bc7c';
    const mid = !GFX.on ? PAL.y : sand ? '#a83418' : '#c89450';
    for (const b of bullets) {
      const nx = b.vx / b.speed;
      const ny = b.vy / b.speed;
      if (b.big) {
        // The big rocket: a long flame, a fat grey tube and a red warhead.
        ctx.fillStyle = Math.floor(clock * 20) % 2 ? PAL.y : PAL.o;
        ctx.fillRect(Math.round(b.x - nx * 10) - 2, Math.round(b.y - ny * 10) - 2, 4, 4);
        ctx.fillStyle = PAL.o;
        ctx.fillRect(Math.round(b.x - nx * 13) - 1, Math.round(b.y - ny * 13) - 1, 2, 2);
        ctx.fillStyle = PAL.k;
        ctx.fillRect(Math.round(b.x - nx * 5) - 3, Math.round(b.y - ny * 5) - 3, 6, 6);
        ctx.fillStyle = PAL.l;
        ctx.fillRect(Math.round(b.x - nx * 5) - 2, Math.round(b.y - ny * 5) - 2, 4, 4);
        ctx.fillStyle = PAL.r;
        ctx.fillRect(Math.round(b.x) - 2, Math.round(b.y) - 2, 4, 4);
        ctx.fillStyle = PAL.w;
        ctx.fillRect(Math.round(b.x) - 1, Math.round(b.y) - 2, 1, 1);
        continue;
      }
      if (b.rocket) {
        // Flickering flame, grey tube, red warhead.
        ctx.fillStyle = Math.floor(clock * 20) % 2 ? PAL.y : PAL.o;
        ctx.fillRect(Math.round(b.x - nx * 5) - 1, Math.round(b.y - ny * 5) - 1, 2, 2);
        ctx.fillStyle = PAL.l;
        ctx.fillRect(Math.round(b.x - nx * 2) - 1, Math.round(b.y - ny * 2) - 1, 3, 3);
        ctx.fillStyle = PAL.r;
        ctx.fillRect(Math.round(b.x) - 1, Math.round(b.y) - 1, 2, 2);
        continue;
      }
      if (b.heavy) {
        // A long, thick tracer.
        ctx.fillStyle = PAL.o;
        ctx.fillRect(Math.round(b.x - nx * 9) - 1, Math.round(b.y - ny * 9) - 1, 2, 2);
        ctx.fillStyle = PAL.o;
        ctx.fillRect(Math.round(b.x - nx * 6) - 1, Math.round(b.y - ny * 6) - 1, 3, 3);
        ctx.fillStyle = mid;
        ctx.fillRect(Math.round(b.x - nx * 3) - 1, Math.round(b.y - ny * 3) - 1, 3, 3);
        ctx.fillStyle = head;
        ctx.fillRect(Math.round(b.x) - 1, Math.round(b.y) - 1, 3, 3);
        continue;
      }
      if (b.pellet) {
        ctx.fillStyle = mid;
        ctx.fillRect(Math.round(b.x - nx * 2), Math.round(b.y - ny * 2), 1, 1);
        ctx.fillStyle = head;
        ctx.fillRect(Math.round(b.x), Math.round(b.y), 1, 1);
        continue;
      }
      ctx.fillStyle = PAL.o;
      ctx.fillRect(Math.round(b.x - nx * 6) - 1, Math.round(b.y - ny * 6) - 1, 2, 2);
      ctx.fillStyle = mid;
      ctx.fillRect(Math.round(b.x - nx * 3) - 1, Math.round(b.y - ny * 3) - 1, 2, 2);
      ctx.fillStyle = head;
      ctx.fillRect(Math.round(b.x) - 1, Math.round(b.y) - 1, 2, 2);
    }
  }

  // Flame puffs: a white-hot core that yellows and reddens as the puff swells,
  // then thins to smoke.
  function drawFlames() {
    for (const f of flames) {
      const k = f.t / f.life;
      const r = flameR(f);
      ctx.fillStyle = k < 0.55 ? PAL.o : k < 0.8 ? PAL.r : 'rgba(86, 108, 134, 0.6)';
      fillDisc(f.x, f.y, r);
      if (k < 0.55) {
        ctx.fillStyle = k < 0.2 ? PAL.w : PAL.y;
        fillDisc(f.x, f.y, Math.max(1, r - 2));
      }
    }
  }

  // Grenades fly in an arc over a shadow; a blinking ring marks where they land.
  function drawGrenades() {
    for (const gr of grenades) {
      const k = gr.t / GRENADE_TIME;
      const x = gr.x0 + (gr.x1 - gr.x0) * k;
      const y = gr.y0 + (gr.y1 - gr.y0) * k;
      if (Math.floor(clock * 10) % 2) {
        ctx.fillStyle = PAL.o;
        dotRing(gr.x1, gr.y1, GRENADE_R, 16);
      }
      drawShadow(x, y + 2, 5);
      drawSprite(SPR.grenade, x - 2, y - 3 - Math.sin(Math.PI * k) * 22, false);
    }
  }

  // A sword wave: a pale crescent bowed forward, with a fading trail behind it.
  function drawSlashWaves() {
    for (const sw of slashWaves) {
      const fade = 1 - sw.t / SLASH_WAVE_LIFE;
      const c = Math.cos(sw.a);
      const s = Math.sin(sw.a);
      for (let k = 0; k < 3; k++) {
        // k = 0 is the crescent itself; 1 and 2 are its trail, further back and fainter.
        ctx.globalAlpha = (k === 0 ? 1 : 0.45 / k) * (0.4 + 0.6 * fade);
        ctx.fillStyle = k === 0 ? PAL.w : PAL.v;
        for (let j = -SLASH_WAVE_R; j <= SLASH_WAVE_R; j++) {
          const bow = (1 - (j / SLASH_WAVE_R) ** 2) * 4 - k * 4; // the middle leads
          const x = sw.x + c * bow - s * j;
          const y = sw.y + s * bow + c * j;
          ctx.fillRect(Math.round(x), Math.round(y), 1, 1);
          if (k === 0 && Math.abs(j) < SLASH_WAVE_R - 1) {
            ctx.fillRect(Math.round(x - c), Math.round(y - s), 1, 1); // two pixels thick
            ctx.fillStyle = PAL.v; // with a cyan edge on the inside
            ctx.fillRect(Math.round(x - c * 2), Math.round(y - s * 2), 1, 1);
            ctx.fillStyle = PAL.w;
          }
        }
      }
    }
    ctx.globalAlpha = 1;
  }

  // Shadow Storm's blade strokes: short white lines that turn purple as they fade.
  function drawCuts() {
    // Bugs already cut carry a glowing slash mark until they all fall.
    if (shadowRun && !shadowRun.killed) {
      ctx.fillStyle = Math.floor(clock * 16) % 2 ? SHADOW_COLOR : PAL.w;
      for (const tg of shadowRun.targets) {
        if (!tg.cut) continue;
        const len = 4 + tg.e.type.r;
        const c = Math.cos(tg.a);
        const sn = Math.sin(tg.a);
        for (let i = -len; i <= len; i++) ctx.fillRect(Math.round(tg.e.x + c * i), Math.round(tg.e.y + sn * i), 1, 1);
      }
    }
    for (const q of cuts) {
      const k = q.t / 0.18;
      ctx.globalAlpha = 1 - k;
      ctx.fillStyle = k < 0.4 ? PAL.w : SHADOW_COLOR;
      if (q.t < 0) continue; // the second stroke of an X comes a moment later
      const len = q.len || 7;
      const c = Math.cos(q.a);
      const s = Math.sin(q.a);
      for (let i = -len; i <= len; i++) ctx.fillRect(Math.round(q.x + c * i), Math.round(q.y + s * i), 1, 1);
    }
    ctx.globalAlpha = 1;
  }

  function drawParticles() {
    for (const q of particles) {
      ctx.globalAlpha = Math.min(1, (q.life / q.max) * 2);
      ctx.fillStyle = q.color;
      ctx.fillRect(Math.round(q.x), Math.round(q.y), q.size, q.size);
      if (q.vx * q.vx + q.vy * q.vy > 1600) {
        ctx.globalAlpha *= 0.45; // a fast one leaves a streak
        ctx.fillRect(Math.round(q.x - q.vx * 0.018), Math.round(q.y - q.vy * 0.018), q.size, q.size);
      }
    }
    ctx.globalAlpha = 1;
  }

  function drawCrosshair() {
    const x = mouse.x;
    const y = mouse.y;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (state !== 'play') {
      // A pointer, wherever there are buttons rather than bugs.
      ctx.beginPath();
      for (const [i, [px, py]] of [[0, 0], [0, 9.4], [2.4, 7.4], [4, 10.8], [5.9, 9.9], [4.4, 6.7], [7.4, 6.4]].entries()) ctx[i ? 'lineTo' : 'moveTo'](x + px, y + py);
      ctx.closePath();
      ctx.strokeStyle = 'rgba(16,14,32,0.9)';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = mouse.down ? PAL.y : '#fbf6ea';
      ctx.fill();
      return;
    }
    // The sight: a ring with four ticks that kicks open with every shot.
    const open = 3.4 + player.recoil * 1.8;
    for (const [w, c] of [[2, 'rgba(16,14,32,0.8)'], [0.85, '#fbf6ea']]) {
      ctx.strokeStyle = c;
      ctx.lineWidth = w;
      ctx.beginPath();
      ctx.arc(x, y, open, 0, Math.PI * 2);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        ctx.moveTo(x + dx * (open + 0.2), y + dy * (open + 0.2));
        ctx.lineTo(x + dx * (open + 2.4), y + dy * (open + 2.4));
      }
      ctx.stroke();
    }
    ctx.fillStyle = PAL.o;
    ctx.beginPath();
    ctx.arc(x, y, 0.8, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawWorld() {
    ctx.drawImage(floor, 0, 0);
    ctx.drawImage(decals, 0, 0);
    drawFloorHazards();
    drawCoins();
    drawPickups(); // on the floor, under everything that walks
    drawPools();
    toFx(); // warnings glow, whatever the light
    drawChargeWarning();
    drawBreathWarning();
    drawBugWarnings();
    toScene();
    drawSporeWarnings();
    drawBranchShadows();
    drawGlassAndDrips();
    drawObstacleShadows();
    drawShadowFreeze();
    GFX.snapGround();

    // Depth-sort so things lower on screen overlap things higher up.
    const things = enemies.map((e) => ({ y: e.y + e.type.r, e }));
    for (const b of barrels) things.push({ y: b.y + 5, b });
    for (const o of obstacles) things.push({ y: o.y + o.h, o });
    for (const g of eggs) things.push({ y: g.y + 4, g });
    for (const g of plants) if (g.x > cam.x - 8 && g.x < cam.x + W + 8 && g.y > cam.y - 4 && g.y < cam.y + H + 10) things.push({ y: g.y, plant: g });
    if (state !== 'over') things.push({ y: player.y + 5, p: player });
    things.sort((a, b) => a.y - b.y);
    for (const t of things) {
      if (t.plant) drawPlant(t.plant);
      else if (t.p) drawPlayer(t.p);
      else if (t.b) drawBarrel(t.b);
      else if (t.g) drawEgg(t.g);
      else if (t.o) ctx.drawImage(t.o.img, t.o.x, t.o.y - OBSTACLE_RISE);
      else drawEnemy(t.e);
    }
    drawPet(); // it flies, so it goes over everything on the ground
    drawGas();
    drawFallingBranches();
    drawDebris();

    toFx();
    drawBullets();
    drawFlames();
    drawGrenades();
    drawSlashWaves();
    drawCuts();
    drawBeams();
    drawSlash();
    drawBooms();
    drawShots();
    drawLobs();
    drawParticles();
    drawLock();
    toScene();
  }

  // While Shadow Storm has frozen the world: the floor darkens (so the frozen bugs
  // stand out) and a violet ring marks the reach of the blades.
  function drawShadowFreeze() {
    const run = shadowRun;
    if (!run) return;
    const k = Math.min(1, run.t / 0.2, (run.end - run.t) / 0.2);
    ctx.globalAlpha = 0.6 * k;
    ctx.fillStyle = '#0a0612';
    ctx.fillRect(Math.floor(cam.x) - 20, Math.floor(cam.y) - 20, W + 40, H + 40);
    ctx.globalAlpha = k;
    ctx.fillStyle = SHADOW_COLOR;
    dotRing(player.x, player.y + 1, SHADOW_R, 72);
    ctx.globalAlpha = 1;
  }

  // Lock-on brackets that close in and spin round the hero's target.
  function drawLock() {
    const e = player.lock;
    if (!e || player.ult <= 0) return;
    const r = e.type.r + 4 + Math.round(Math.sin(clock * 10) * 1.5);
    ctx.fillStyle = PAL.r;
    for (let i = 0; i < 4; i++) {
      const a = clock * 3 + (i * Math.PI) / 2;
      const x = Math.round(e.x + Math.cos(a) * r);
      const y = Math.round(e.y + Math.sin(a) * r);
      ctx.fillRect(x - 1, y - 1, 3, 3);
      ctx.fillStyle = PAL.y;
      ctx.fillRect(x, y, 1, 1);
      ctx.fillStyle = PAL.r;
    }
  }

  // Railgun beams: a light-blue glow with a white core, both fading out.
  function drawBeams() {
    for (const b of beams) {
      const k = 1 - b.t / BEAM_TIME;
      const len = Math.hypot(b.x2 - b.x, b.y2 - b.y);
      const dx = (b.x2 - b.x) / (len || 1);
      const dy = (b.y2 - b.y) / (len || 1);
      ctx.globalAlpha = 0.6 * k;
      ctx.fillStyle = PAL.B;
      for (let i = 0; i <= len; i++) ctx.fillRect(Math.round(b.x + dx * i) - 1, Math.round(b.y + dy * i) - 1, 3, 3);
      ctx.globalAlpha = k;
      ctx.fillStyle = PAL.w;
      for (let i = 0; i <= len; i++) ctx.fillRect(Math.round(b.x + dx * i), Math.round(b.y + dy * i), 1, 1);
    }
    ctx.globalAlpha = 1;
  }

  // Rocket blasts: a flash that grows to the blast radius and fades.
  function drawBooms() {
    for (const b of booms) {
      const k = b.t / BOOM_TIME;
      ctx.globalAlpha = 0.7 * (1 - k);
      ctx.fillStyle = PAL.o;
      fillDisc(b.x, b.y, Math.round(b.r * (0.5 + 0.5 * k)));
      ctx.fillStyle = k < 0.4 ? PAL.w : PAL.y;
      fillDisc(b.x, b.y, Math.round(b.r * 0.5 * (1 - k)));
    }
    ctx.globalAlpha = 1;
  }

  // A filled circle made of 1px rows, so it stays crisp like the rest of the art.
  function fillDisc(x, y, r) {
    x = Math.round(x);
    y = Math.round(y);
    for (let dy = -r; dy <= r; dy++) {
      const w = Math.round(Math.sqrt(r * r - dy * dy));
      ctx.fillRect(x - w, y + dy, w * 2 + 1, 1);
    }
  }

  // A dotted ring, for "something will land here" warnings.
  function dotRing(x, y, r, n) {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      ctx.fillRect(Math.round(x + Math.cos(a) * r) - 1, Math.round(y + Math.sin(a) * r) - 1, 2, 2);
    }
  }

  function drawPools() {
    for (const q of pools) {
      const fade = Math.min(1, (q.life || POOL_LIFE) - q.t, q.t / 0.2);
      ctx.globalAlpha = 0.45 * fade;
      ctx.fillStyle = PAL.g;
      fillDisc(q.x, q.y, q.r);
      ctx.globalAlpha = 0.6 * fade;
      ctx.fillStyle = PAL.G;
      fillDisc(q.x, q.y, q.r - 4);
      // Bubbles that pop in and out.
      ctx.globalAlpha = fade;
      ctx.fillStyle = PAL.v;
      for (let i = 0; i < 4; i++) {
        if (Math.floor(q.t * 3 + i * 1.7) % 3 === 0) continue;
        const a = i * 1.9 + q.x;
        const d = ((q.r - 5) * ((i * 37) % 10)) / 10;
        ctx.fillRect(Math.round(q.x + Math.cos(a) * d), Math.round(q.y + Math.sin(a) * d), 1, 1);
      }
      ctx.globalAlpha = 1;
    }
  }

  // Where the Spore King's globs will land, and where it will erupt from underground.
  function drawSporeWarnings() {
    const fast = Math.floor(clock * 12) % 2;
    // Fissures: a crack that widens while it warns, then a mushroom that shoots up
    // and sinks back.
    for (const q of fissures) {
      if (q.t < 0) continue;
      const x = Math.round(q.x);
      const y = Math.round(q.y);
      if (q.t < FISSURE_WARN) {
        const w = 1 + Math.round((q.t / FISSURE_WARN) * 3);
        ctx.fillStyle = PAL.k;
        ctx.fillRect(x - w, y, w * 2 + 1, 1);
        ctx.fillRect(x - Math.floor(w / 2), y - 1, w + 1, 1);
        ctx.fillStyle = fast ? PAL.o : PAL.d;
        ctx.fillRect(x, y, 1, 1);
        continue;
      }
      const k = (q.t - FISSURE_WARN) / FISSURE_UP;
      const h = Math.round(Math.sin(Math.min(1, k * 1.6) * Math.PI * 0.5) * 9 * (k > 0.7 ? (1 - k) / 0.3 : 1));
      ctx.fillStyle = 'rgba(0,0,0,0.3)';
      ctx.fillRect(x - 3, y, 7, 2);
      if (h <= 0) continue;
      ctx.fillStyle = PAL.k;
      ctx.fillRect(x - 2, y - h, 5, h + 1);
      ctx.fillStyle = PAL.w;
      ctx.fillRect(x - 1, y - h + 1, 3, h);
      ctx.fillStyle = PAL.k;
      fillDisc(x, y - h, 4);
      ctx.fillStyle = PAL.r;
      fillDisc(x, y - h, 3);
      ctx.fillStyle = PAL.w;
      ctx.fillRect(x - 2, y - h - 1, 1, 1);
      ctx.fillRect(x + 1, y - h - 2, 1, 1);
      ctx.fillRect(x + 2, y - h, 1, 1);
    }
    for (const g of lobs) {
      if (g.t < 0) continue;
      ctx.fillStyle = g.web ? PAL.w : PAL.g;
      ctx.globalAlpha = fast ? 0.9 : 0.5;
      dotRing(g.tx, g.ty, g.web ? WEB_BALL_R : POOL_R, 12);
      ctx.globalAlpha = 1;
    }
    for (const e of enemies) {
      if (!e.ai || e.ai.mode !== 'under') continue;
      const locked = e.ai.t <= BURROW_LOCK;
      ctx.fillStyle = locked ? PAL.r : PAL.o;
      ctx.globalAlpha = locked ? (fast ? 1 : 0.4) : 0.8;
      dotRing(e.ai.mx, e.ai.my, e.type.r + 6, 14);
      ctx.fillRect(Math.round(e.ai.mx) - 3, Math.round(e.ai.my), 7, 1);
      ctx.fillRect(Math.round(e.ai.mx), Math.round(e.ai.my) - 3, 1, 7);
      ctx.globalAlpha = 1;
    }
  }

  // Globs arc through the air while their shadow slides along the ground.
  function drawLobs() {
    for (const g of lobs) {
      if (g.t < 0) continue;
      const k = Math.min(1, g.t / g.dur);
      const x = g.sx + (g.tx - g.sx) * k;
      const y = g.sy + (g.ty - g.sy) * k;
      const h = Math.sin(k * Math.PI) * 34;
      ctx.fillStyle = 'rgba(0,0,0,0.3)';
      ctx.fillRect(Math.round(x) - 2, Math.round(y) + 1, 5, 2);
      ctx.fillStyle = PAL.k;
      fillDisc(x, y - h, 3);
      ctx.fillStyle = g.web ? PAL.l : PAL.g;
      fillDisc(x, y - h, 2);
      ctx.fillStyle = g.web ? PAL.w : PAL.v;
      ctx.fillRect(Math.round(x) - 1, Math.round(y - h) - 1, 1, 1);
    }
  }

  // While the queen winds up a charge, a dotted red line shows where she will go.
  function drawChargeWarning() {
    for (const e of enemies) {
      if (!e.ai || e.ai.mode !== 'windup' || e.ai.act !== 'charge') continue;
      const dx = player.x - e.x;
      const dy = player.y - e.y;
      const d = Math.hypot(dx, dy) || 1;
      ctx.fillStyle = PAL.r;
      ctx.globalAlpha = Math.floor(clock * 10) % 2 ? 0.9 : 0.5;
      for (let s = 14; s < d + 20; s += 6) {
        ctx.fillRect(Math.round(e.x + (dx / d) * s) - 1, Math.round(e.y + (dy / d) * s) - 1, 2, 2);
      }
      ctx.globalAlpha = 1;
    }
    // The King Crab: a red line along its scuttle, the full run it will make, and a
    // ring round it before a slam.
    for (const e of enemies) {
      if (!e.ai || e.ai.mode !== 'windup' || e.type.ai !== 'kingcrab') continue;
      ctx.fillStyle = PAL.r;
      ctx.globalAlpha = Math.floor(clock * (e.ai.t < 0.3 ? 16 : 10)) % 2 ? 0.9 : 0.5;
      if (e.ai.act === 'scuttle') {
        const a = scuttleAngle(e);
        const len = SCUTTLE_SPEED * SCUTTLE_TIME * (e.enraged ? 1.15 : 1);
        for (let s = 16; s < len; s += 6) {
          const x = e.x + Math.cos(a) * s;
          const y = e.y + Math.sin(a) * s;
          if (x < WALL || x > WORLD_W - WALL || y < WALL || y > WORLD_H - WALL) break;
          ctx.fillRect(Math.round(x) - 1, Math.round(y) - 1, 2, 2);
        }
      } else if (e.ai.act === 'slam') {
        dotRing(e.x, e.y, SLAM_R, 26);
      } else if (e.ai.act === 'spin') {
        const a = Math.atan2(player.y - e.y, player.x - e.x);
        for (let s = 16; s < 60; s += 6) ctx.fillRect(Math.round(e.x + Math.cos(a) * s) - 1, Math.round(e.y + Math.sin(a) * s) - 1, 2, 2);
        dotRing(e.x, e.y, e.type.r + 6, 16);
      }
      ctx.globalAlpha = 1;
    }
  }

  // The Brewmaster's swig before its fire breath: an orange cone where it will sweep.
  function drawBreathWarning() {
    for (const e of enemies) {
      if (!e.ai || e.ai.mode !== 'windup' || e.ai.act !== 'breath') continue;
      const aim = Math.atan2(player.y - e.y, player.x - e.x);
      const reach = BREATH_SPEED * BREATH_LIFE;
      ctx.fillStyle = PAL.o;
      ctx.globalAlpha = Math.floor(clock * (e.ai.t < 0.3 ? 16 : 10)) % 2 ? 0.9 : 0.5;
      for (const side of [-1, 1]) {
        const a = aim + (side * BREATH_ARC) / 2;
        for (let s = 16; s < reach; s += 6) ctx.fillRect(Math.round(e.x + Math.cos(a) * s) - 1, Math.round(e.y + 2 + Math.sin(a) * s) - 1, 2, 2);
      }
      for (let i = 0; i <= 16; i++) {
        const a = aim - BREATH_ARC / 2 + (BREATH_ARC * i) / 16;
        ctx.fillRect(Math.round(e.x + Math.cos(a) * reach) - 1, Math.round(e.y + 2 + Math.sin(a) * reach) - 1, 2, 2);
      }
      ctx.globalAlpha = 1;
    }
  }

  function drawShots() {
    // The Matriarch's silk: a thread from her to the strand in flight, or, once it
    // has caught the hero, a taut line from her to him.
    const p = player;
    ctx.fillStyle = PAL.w;
    if (p.reel > 0 && p.reelBy && enemies.includes(p.reelBy)) {
      const m = p.reelBy;
      lineOn(ctx, m.x, m.y + 2, p.x, p.y - 2);
      ctx.fillStyle = PAL.l;
      lineOn(ctx, m.x, m.y + 3, p.x, p.y - 1);
    }
    for (const s of shots) {
      if (!s.silk || !enemies.includes(s.silk)) continue;
      ctx.fillStyle = 'rgba(244,244,244,0.6)';
      lineOn(ctx, s.silk.x, s.silk.y + 2, s.x, s.y);
    }
    for (const s of shots) {
      if (s.fire) {
        // A tongue of flame: it swells and cools from yellow to red as it burns out.
        const k = s.t / s.life;
        const r = 1 + Math.round(k * 2.5);
        ctx.globalAlpha = k > 0.75 ? (1 - k) / 0.25 : 1;
        ctx.fillStyle = k < 0.3 ? PAL.y : k < 0.65 ? PAL.o : PAL.r;
        fillDisc(s.x, s.y, r);
        if (k < 0.5) {
          ctx.fillStyle = PAL.w;
          ctx.fillRect(Math.round(s.x), Math.round(s.y), 1, 1);
        }
        ctx.globalAlpha = 1;
        continue;
      }
      if (s.silk) {
        ctx.fillStyle = PAL.k;
        fillDisc(s.x, s.y, 3);
        ctx.fillStyle = PAL.w;
        fillDisc(s.x, s.y, 2);
        ctx.fillStyle = PAL.l;
        ctx.fillRect(Math.round(s.x), Math.round(s.y), 1, 1);
        continue;
      }
      const x = Math.round(s.x);
      const y = Math.round(s.y);
      if (s.sting) {
        // A queen's stinger: a dark-edged yellow dart with a white tip, pointing the
        // way it flies (round the halo while it circles her).
        const a = s.orbit ? s.oa + Math.PI / 2 : Math.atan2(s.vy, s.vx);
        const cx = Math.cos(a);
        const cy = Math.sin(a);
        ctx.fillStyle = PAL.k;
        for (let k = -3; k <= 3; k++) ctx.fillRect(Math.round(s.x + cx * k) - 1, Math.round(s.y + cy * k) - 1, 3, 3);
        for (let k = -3; k <= 3; k++) {
          ctx.fillStyle = k >= 2 ? PAL.w : k === -1 ? PAL.k : PAL.y;
          ctx.fillRect(Math.round(s.x + cx * k), Math.round(s.y + cy * k), 1, 1);
        }
        continue;
      }
      if (s.keg) {
        // A keg rolling on its side: staves that turn as it rolls, and two hoops.
        ctx.fillStyle = 'rgba(0,0,0,0.3)';
        ctx.fillRect(x - 5, y + 4, 11, 2);
        ctx.fillStyle = PAL.k;
        ctx.fillRect(x - 5, y - 4, 11, 9);
        const roll = Math.floor(s.t * 14) % 3;
        for (let i = 0; i < 7; i++) {
          ctx.fillStyle = (i + roll) % 3 === 0 ? PAL.N : PAL.n;
          ctx.fillRect(x - 4, y - 3 + i, 9, 1);
        }
        ctx.fillStyle = PAL.l;
        ctx.fillRect(x - 2, y - 3, 1, 7);
        ctx.fillRect(x + 2, y - 3, 1, 7);
        continue;
      }
      if (s.bubble) {
        // The King Crab's bubbles: a hollow ring with a glint, wobbling as it goes.
        const w = Math.round(Math.sin(s.t * 9 + s.vx) * 0.8);
        ctx.fillStyle = PAL.k;
        ctx.fillRect(x - 2 + w, y - 3, 5, 7);
        ctx.fillRect(x - 3 + w, y - 2, 7, 5);
        ctx.fillStyle = PAL.v;
        ctx.fillRect(x - 1 + w, y - 2, 3, 1);
        ctx.fillRect(x - 1 + w, y + 2, 3, 1);
        ctx.fillRect(x - 2 + w, y - 1, 1, 3);
        ctx.fillRect(x + 2 + w, y - 1, 1, 3);
        ctx.fillStyle = PAL.B;
        ctx.fillRect(x - 1 + w, y - 1, 3, 3);
        ctx.fillStyle = PAL.w;
        ctx.fillRect(x - 1 + w, y - 1, 1, 1);
        continue;
      }
      ctx.fillStyle = PAL.k;
      ctx.fillRect(x - 2, y - 1, 5, 3);
      ctx.fillRect(x - 1, y - 2, 3, 5);
      // Yellow/cyan flicker reads on both the blue and the green floors.
      ctx.fillStyle = Math.floor((clock + s.t) * 8) % 2 ? PAL.y : PAL.v;
      ctx.fillRect(x - 1, y - 1, 3, 3);
      ctx.fillStyle = PAL.w;
      ctx.fillRect(x - 1, y - 1, 1, 1);
    }
  }

  function drawBossBar() {
    const e = enemies.find((q) => q.type.boss);
    if (!e) return;
    const w = 168;
    const x = W / 2 - w / 2;
    const y = H - 11; // at the bottom: bosses mostly fight from above
    drawTextShadow(ctx, e.type.name, W / 2, y - 8, e.enraged ? PAL.o : PAL.w, 1, 'center');
    drawBar(x, y, w, 6, e.hp / e.maxHp, e.enraged ? PAL.o : '#d8405a', e.shownHp / e.maxHp);
    ctx.fillStyle = 'rgba(16,14,32,0.8)'; // tick at the enrage threshold
    ctx.fillRect(x + w / 2 - 0.4, y + 1, 0.8, 4);
    if (e.enraged) {
      ctx.globalAlpha = 0.35 + 0.25 * Math.sin(clock * 8);
      drawFrame(x - 1, y - 1, w + 2, 8, PAL.o);
      ctx.globalAlpha = 1;
    }
  }

  // An ability slot: icon in a box, darkened from the top while it recharges
  // (left: share still to go, 0 = ready), with its key underneath.
  // active: the ability is running; left is then the share already used, and the frame blinks.
  function drawAbility(x, y, icon, left, key, color, active = false) {
    const ready = left <= 0 && !active;
    const s = 20;
    const cx = x + s / 2;
    const cy = y + s / 2;
    if (ready || active) {
      // A soft glow behind it, breathing.
      ctx.globalAlpha = 0.22 + 0.1 * Math.sin(clock * 4);
      ctx.fillStyle = color;
      rounded(x - 2, y - 2, s + 4, s + 4, 6);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    drawPanel(x, y, s, s, ready || active ? '#343a66' : '#1c1f36', ready || active ? color : '#4a5478');
    if (!ready && !active) ctx.globalAlpha = 0.45;
    ctx.drawImage(icon, cx - icon.width / 2, cy - icon.height / 2);
    ctx.globalAlpha = 1;
    if (left > 0) {
      // What's left to wait, sweeping away clockwise, with the ring filling up round it.
      const a0 = -Math.PI / 2;
      ctx.save();
      rounded(x + 1, y + 1, s - 2, s - 2, 3);
      ctx.clip();
      ctx.fillStyle = 'rgba(10,9,22,0.55)';
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, s, a0 + (1 - left) * Math.PI * 2, a0 + Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.strokeStyle = color;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(cx, cy, s / 2 - 2, a0, a0 + (1 - left) * Math.PI * 2);
      ctx.stroke();
    }
    drawKeyCap(cx - (textWidth(key) + 5) / 2, y + s - 3, textWidth(key) + 5, key);
  }

  function drawHud() {
    const p = player;
    // Hearts, the last one beating.
    drawPlate(3, 3, p.maxHp * 9 + 5, 13);
    for (let i = 0; i < p.maxHp; i++) {
      const beat = p.hp === 1 && i === 0 ? Math.max(0, Math.sin(clock * 9)) * 1.2 : 0;
      const img = i < p.hp ? SPR.heart : SPR.heartEmpty;
      ctx.drawImage(img, 6 + i * 9 - beat / 2, 6 - beat / 2, img.width + beat, img.height + beat);
    }
    // Active power-ups under the hearts, each with a draining timer bar.
    let bx = 4;
    for (const b of BUFFS) {
      const t = p.buffs[b];
      if (t <= 0) continue;
      if (t < 2 && blink()) { bx += 29; continue; } // warn that it is running out
      ctx.drawImage(PICKUPS[b].spr, bx, 19);
      drawBar(bx + 11, 21.5, 15, 4, Math.min(1, t / BUFF_TIME), PICKUPS[b].color);
      bx += 29;
    }
    // The stage, and a pip for each of its waves: the boss's is a diamond.
    const title = 'STAGE ' + (stageIdx + 1);
    const tw = textWidth(title);
    const total = tw + 8 + WAVES_PER_STAGE * 6;
    const hx = W / 2 - total / 2;
    drawPlate(hx - 6, 3, total + 11, 13);
    drawTextShadow(ctx, title, hx, 7, PAL.l);
    for (let i = 1; i <= WAVES_PER_STAGE; i++) {
      const x = hx + tw + 5 + i * 6;
      const boss = i === WAVES_PER_STAGE;
      const now = i === wave;
      ctx.fillStyle = i < wave ? PAL.y : now ? '#fff3cf' : 'rgba(148,176,194,0.3)';
      if (boss && !now) ctx.fillStyle = 'rgba(224,72,96,0.75)';
      const r = (boss ? 2.6 : 1.5) + (now ? 0.5 + 0.3 * Math.sin(clock * 5) : 0);
      ctx.beginPath();
      if (boss) {
        ctx.moveTo(x, 9.5 - r);
        ctx.lineTo(x + r, 9.5);
        ctx.lineTo(x, 9.5 + r);
        ctx.lineTo(x - r, 9.5);
      } else {
        ctx.arc(x, 9.5, r, 0, Math.PI * 2);
      }
      ctx.fill();
    }
    // Score, gold and gems.
    const cw = Math.max(textWidth('000000'), textWidth(String(wallet)) + 8, gems > 0 ? textWidth(String(gems)) + 10 : 0) + 9;
    drawPlate(W - 3 - cw, 3, cw, gems > 0 ? 30 : 21);
    drawTextShadow(ctx, String(score).padStart(6, '0'), W - 7, 6.5, PAL.w, 1, 'right');
    drawWallet(W - 7, 15);
    if (gems > 0) drawGems(W - 7, 24);

    if (bannerT > 0 && state === 'play') drawBanner();
    drawBossBar();
    const h = HEROES[p.hero];
    const ay = H - 30;
    drawAbility(5, ay, h.iconSkill, p.dashCd / p.dashMax, actionKey('dash'), PAL.v);
    if (p.shadow > 0) {
      drawAbility(32, ay, h.iconUlt, 1 - p.shadow / p.shadowMax, actionKey('ult'), SHADOW_COLOR, true);
      drawEdgeGlow(SHADOW_COLOR);
    } else if (p.ult > 0) {
      drawAbility(32, ay, SPR.iconUlt, 1 - p.ult / ULT_TIME, actionKey('ult'), PAL.o, true);
      drawEdgeGlow(PAL.y); // a pulsing glow round the screen while lock-on runs
    } else {
      drawAbility(32, ay, h.iconUlt, 1 - p.charge / p.ultNeed, actionKey('ult'), PAL.y);
      if (p.charge >= p.ultNeed && blink()) drawTextShadow(ctx, 'READY', 57, ay + 8, PAL.y);
    }
    if (muted) drawTextShadow(ctx, 'MUTED', W - 6, H - 9, PAL.l, 1, 'right');
  }

  // The wave's name on a band of shadow that slides in, holds and thins away.
  function drawBanner() {
    const stage = STAGES[stageIdx];
    const boss = wave === WAVES_PER_STAGE;
    const life = boss ? 3 : 2;
    const k = easeOut(Math.min(1, (life - bannerT) / 0.35));
    const color = boss ? '#ff5a6a' : PAL.y;
    ctx.globalAlpha = Math.min(1, k, bannerT * 2.5);
    const g = ctx.createLinearGradient(40, 0, W - 40, 0);
    g.addColorStop(0, 'rgba(10,8,24,0)');
    g.addColorStop(0.5, 'rgba(10,8,24,0.72)');
    g.addColorStop(1, 'rgba(10,8,24,0)');
    ctx.fillStyle = g;
    ctx.fillRect(40, 41, W - 80, 36);
    const line = ctx.createLinearGradient(W / 2 - 90 * k, 0, W / 2 + 90 * k, 0);
    line.addColorStop(0, 'rgba(255,255,255,0)');
    line.addColorStop(0.5, color);
    line.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = line;
    ctx.fillRect(W / 2 - 90 * k, 41, 180 * k, 0.8);
    ctx.fillRect(W / 2 - 90 * k, 76.2, 180 * k, 0.8);
    drawTextShadow(ctx, boss ? 'BOSS WAVE' : 'WAVE ' + wave, W / 2 - (1 - k) * 30, 46, color, 3, 'center');
    const sub = boss ? 'THE ' + TYPES[stage.boss].name + ' AWAKENS' : wave === 1 ? 'STAGE ' + (stageIdx + 1) + ' - ' + stage.name : WAVES_PER_STAGE - wave + (wave === WAVES_PER_STAGE - 1 ? ' WAVE' : ' WAVES') + ' TO THE BOSS';
    drawTextShadow(ctx, sub, W / 2 + (1 - k) * 30, 67, PAL.w, 1, 'center');
    ctx.globalAlpha = 1;
  }

  // A pulsing glow of colour along the screen's edges.
  function drawEdgeGlow(color) {
    ctx.globalAlpha = 0.3 + 0.15 * Math.sin(clock * 8);
    for (const [x0, y0, x1, y1, x, y, w, h] of [[0, 0, 0, 14, 0, 0, W, 14], [0, H, 0, H - 14, 0, H - 14, W, 14], [0, 0, 14, 0, 0, 0, 14, H], [W, 0, W - 14, 0, W - 14, 0, 14, H]]) {
      const g = ctx.createLinearGradient(x0, y0, x1, y1);
      g.addColorStop(0, color);
      g.addColorStop(1, color + '00');
      ctx.fillStyle = g;
      ctx.fillRect(x, y, w, h);
    }
    ctx.globalAlpha = 1;
  }

  function dim(alpha) {
    ctx.fillStyle = 'rgba(11,10,26,' + alpha + ')';
    ctx.fillRect(0, 0, W, H);
  }

  const easeOut = (k) => 1 - (1 - k) ** 3;

  // A rounded rectangle as the current path.
  function rounded(x, y, w, h, r) {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, Math.max(0, Math.min(r, w / 2, h / 2)));
  }

  // Dark glass for things that sit straight over the game.
  function drawPlate(x, y, w, h) {
    rounded(x, y, w, h, 4);
    ctx.fillStyle = 'rgba(14,12,30,0.58)';
    ctx.fill();
    rounded(x + 0.25, y + 0.25, w - 0.5, h - 0.5, 3.8);
    ctx.strokeStyle = 'rgba(190,205,255,0.16)';
    ctx.lineWidth = 0.5;
    ctx.stroke();
  }

  function drawKeyCap(x, y, w, key) {
    rounded(x, y + 0.8, w, 9, 2);
    ctx.fillStyle = '#12101f';
    ctx.fill();
    rounded(x, y, w, 9, 2);
    ctx.fillStyle = '#e9e4f2';
    ctx.fill();
    rounded(x + 0.6, y + 0.5, w - 1.2, 7.2, 1.6);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    drawText(ctx, key, x + w / 2, y + 1.6, '#2a2546', 1, 'center');
  }

  // A bar filled to k; trail: a paler part behind it (health just lost).
  function drawBar(x, y, w, h, k, color, trail = 0) {
    rounded(x - 0.8, y - 0.8, w + 1.6, h + 1.6, (h + 1.6) / 2);
    ctx.fillStyle = 'rgba(12,10,26,0.85)';
    ctx.fill();
    ctx.save();
    rounded(x, y, w, h, h / 2);
    ctx.clip();
    ctx.fillStyle = 'rgba(148,176,194,0.18)';
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = '#fff3cf';
    ctx.fillRect(x, y, w * trail, h);
    const g = ctx.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, mixHex(color, '#ffffff', 0.45));
    g.addColorStop(0.45, color);
    g.addColorStop(1, mixHex(color, '#200a30', 0.4));
    ctx.fillStyle = g;
    ctx.fillRect(x, y, w * Math.max(0, Math.min(1, k)), h);
    ctx.restore();
  }

  // The strip along the top of a panel's screen, over a glowing line.
  function drawHeader(color) {
    const g = ctx.createLinearGradient(0, 0, 0, 23);
    g.addColorStop(0, 'rgba(20,17,42,0.95)');
    g.addColorStop(1, 'rgba(14,12,30,0.75)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, 23);
    const l = ctx.createLinearGradient(0, 0, W, 0);
    l.addColorStop(0, color + '30');
    l.addColorStop(0.35, color);
    l.addColorStop(1, color + '30');
    ctx.fillStyle = l;
    ctx.fillRect(0, 23, W, 0.8);
    const s = ctx.createLinearGradient(0, 23, 0, 31);
    s.addColorStop(0, color + '38');
    s.addColorStop(1, color + '00');
    ctx.fillStyle = s;
    ctx.fillRect(0, 23, W, 8);
  }

  function blink() {
    return Math.floor(clock * 2.5) % 2 === 0;
  }

  // A disabled button is drawn grey and ignores hover; main marks a screen's chief
  // button, in amber; label overrides b.label.
  function drawButton(b, enabled = true, label = b.label) {
    const on = enabled && hover(b);
    // Eases toward lit under the pointer, and sinks while pressed.
    b.lit = (b.lit || 0) + ((on ? 1 : 0) - (b.lit || 0)) * 0.22;
    const lit = b.lit < 0.01 ? 0 : b.lit;
    const main = enabled && b.main;
    const y = b.y - lit * 0.6 + (on && mouse.down ? 1 : 0);
    const r = Math.min(4, b.h / 3);
    if (lit > 0 || main) {
      ctx.globalAlpha = Math.max(lit * 0.4, main ? 0.16 + 0.07 * Math.sin(clock * 3) : 0);
      ctx.fillStyle = PAL.y;
      rounded(b.x - 2, y - 2, b.w + 4, b.h + 4, r + 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    rounded(b.x, b.y + 1.2, b.w, b.h, r);
    ctx.fillStyle = 'rgba(8,7,18,0.8)';
    ctx.fill();
    const base = main ? '#c8662e' : enabled ? '#39406c' : '#20223a';
    const face = lit ? mixHex(base, main ? '#ee9440' : '#5a66a4', lit) : base;
    const g = ctx.createLinearGradient(0, y, 0, y + b.h);
    g.addColorStop(0, mixHex(face, '#ffffff', enabled ? 0.2 : 0.05));
    g.addColorStop(0.5, face);
    g.addColorStop(1, mixHex(face, '#120a26', 0.35));
    rounded(b.x, y, b.w, b.h, r);
    ctx.fillStyle = g;
    ctx.fill();
    rounded(b.x + 0.4, y + 0.4, b.w - 0.8, b.h - 0.8, r - 0.4);
    ctx.strokeStyle = lit > 0.3 ? '#ffe2a0' : main ? '#ffb668' : enabled ? '#6d78ac' : '#33365a';
    ctx.lineWidth = 0.7;
    ctx.stroke();
    drawTextShadow(ctx, label, b.x + b.w / 2, y + (b.h - 5 * b.scale) / 2, on ? '#fff0c0' : enabled ? PAL.w : '#6a7090', b.scale, 'center');
  }

  // A sprite drawn at a whole-number scale with its bottom-centre at (x, y).
  function drawScaled(img, x, y, s) {
    ctx.drawImage(img, Math.round(x - (img.width * s) / 2), Math.round(y - img.height * s), img.width * s, img.height * s);
  }

  const LOBBY_RUN = 40; // floor scroll speed, pixels per second
  const LOBBY_GROUND = 90; // y of everyone's feet

  // The picked stage's floor scrolling past (so the cast looks like it's running in
  // place) under a dim of alpha, with its bugs chasing the hero, all moved down by dy.
  // The 320px strip starts on a tile edge inside the walls, so it wraps seamlessly.
  function drawChase(dy, alpha) {
    ctx.save();
    ctx.translate(0, dy);
    const off = Math.floor((clock * LOBBY_RUN) % W);
    const src = lobbyStrip || floor;
    const sx = lobbyStrip ? 0 : 16;
    const sy = lobbyStrip ? 0 : 96;
    ctx.drawImage(src, sx, sy, W, H, -off, 0, W, H);
    ctx.drawImage(src, sx, sy, W, H, W - off, 0, W, H);
    ctx.fillStyle = 'rgba(0,0,0,' + alpha + ')';
    ctx.fillRect(0, -dy, W, H);
    if (ctx === GFX.scene) GFX.snapGround();
    // The bugs give chase at 2x, each at its own pace. A flyer (lift) bobs above the
    // others, with a smaller shadow on the ground.
    for (const [name, x, lift] of STAGES[selected].cast) {
      const type = TYPES[name];
      const img = type.spr.frames[Math.floor(clock * Math.max(6, type.fps) + x) % 2];
      const y = LOBBY_GROUND - lift - (lift ? Math.round(Math.sin(clock * 5) * 2) : 0);
      const sw = lift ? img.width : img.width * 2 - 4;
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      ctx.fillRect(Math.round(x - sw / 2), LOBBY_GROUND - 2, sw, 3);
      drawScaled(img, x, y, 2);
    }
    // ...and the hero runs in place at 3x, holding the equipped weapon.
    const step = Math.floor(clock * 10) % 4;
    const px = 214;
    const bob = (step % 2) * 3;
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.fillRect(px - 14, LOBBY_GROUND - 2, 28, 3);
    drawHeroScaled(heroKey, px, LOBBY_GROUND, 3, [1, 0, 2, 0][step], bob);
    const gun = WEAPONS[weaponKey].spr;
    ctx.drawImage(gun, px - 6, LOBBY_GROUND - 27 + bob, gun.width * 3, gun.height * 3);
    ctx.restore();
  }

  // The title screen: the chase, the name, ENTER (into the tavern) and SETTINGS.
  function drawTitle() {
    drawChase(0, GFX.on ? 0 : 0.55);
    ctx = GFX.ui;
    // The name, letters bobbing in a slow wave.
    const g = ctx.createRadialGradient(W / 2, 24, 4, W / 2, 24, 130);
    g.addColorStop(0, 'rgba(255,140,60,0.3)');
    g.addColorStop(1, 'rgba(255,140,60,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, 160);
    const name = 'BUGSTORM';
    const x0 = W / 2 - textWidth(name, 6) / 2;
    for (let pass = 0; pass < 2; pass++) {
      [...name].forEach((ch, i) => {
        const y = 7 + Math.sin(clock * 1.8 + i * 0.5) * 0.9;
        if (pass) drawText(ctx, ch, x0 + i * 24, y, '#ffb84a', 6);
        else drawTextShadow(ctx, ch, x0 + i * 24, y + 1.8, '#8a2a3a', 6);
      });
    }
    if (DEV) drawTextShadow(ctx, 'TEST BUILD - ALL UNLOCKED', 4, H - 9, PAL.o);
    drawButton(BTN.enter);
    drawButton(BTN.settings);
  }

  function lightTitle() {
    GFX.light(214, 64, 120, [1, 0.8, 0.55], 0.85, { z: 26 }); // the hero's lantern
    GFX.light(118, 84, 100, glowOf(PAL.r), 0.9 + 0.15 * Math.sin(clock * 3)); // the swarm's own glow
    GFX.light(160, -10, 200, [0.5, 0.6, 1], 0.7);
  }

  function enterFromTitle() {
    fadeTo(() => enterTavern('front'));
  }

  // Level, XP bar and XP count, at the top of the character screen's left panel. While a run's XP is
  // filling in, +N shows beside the level; crossing a level flashes LEVEL UP!.
  function drawXpBar(x, y) {
    const s = xpLevel(Math.floor(xpShown));
    const flash = lvFlash > 0 && Math.floor(clock * 8) % 2 === 0;
    const label = 'LV ' + s.lv;
    drawTextShadow(ctx, label, x, y, flash ? PAL.w : PAL.v);
    if (xpGainT > 0) drawTextShadow(ctx, '+' + xpGain + ' XP', x + textWidth(label) + 6, y, PAL.g);
    drawBar(x + 1, y + 8, 104, 4, s.max ? 1 : s.into / s.need, flash ? PAL.w : PAL.B);
    drawTextShadow(ctx, s.max ? 'MAX LEVEL' : s.into + '/' + s.need + ' XP', x, y + 16, s.max ? PAL.y : PAL.l);
    // On the XP-count line, right-aligned to the panel edge, clear of the rows below.
    if (lvFlash > 0) drawTextShadow(ctx, 'LEVEL UP!', x + 106, y + 16, flash ? PAL.y : PAL.o, 1, 'right');
  }

  // A raised box: a soft drop shadow, a fill that darkens downward, and an edge.
  function drawPanel(x, y, w, h, fill, edge) {
    const r = Math.min(4, h / 4);
    rounded(x - 0.4, y + 0.8, w + 0.8, h + 0.8, r);
    ctx.fillStyle = 'rgba(6,5,16,0.45)';
    ctx.fill();
    const g = ctx.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, mixHex(fill, '#8a90d8', 0.14));
    g.addColorStop(1, mixHex(fill, '#0a0818', 0.22));
    rounded(x, y, w, h, r);
    ctx.fillStyle = g;
    ctx.fill();
    rounded(x + 0.35, y + 0.35, w - 0.7, h - 0.7, r - 0.3);
    ctx.strokeStyle = edge;
    ctx.lineWidth = 0.7;
    ctx.stroke();
  }

  // A glowing outline.
  function drawFrame(x, y, w, h, color) {
    const a = ctx.globalAlpha;
    ctx.strokeStyle = color;
    rounded(x + 0.4, y + 0.4, w - 0.8, h - 0.8, Math.min(4, h / 4));
    ctx.globalAlpha = a * 0.3;
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.globalAlpha = a;
    ctx.lineWidth = 0.9;
    ctx.stroke();
  }

  const DIM = '#8f9bc4'; // quiet text on a panel
  const FAINT = '#59628f'; // fainter still: what isn't there yet
  const STAT_NAMES = ['DAMAGE', 'FIRE RATE', 'RANGE', 'CROWD'];
  const STAT_COLORS = [PAL.r, PAL.y, PAL.B, PAL.g];

  // The dimmed backdrop and header strip of a full-screen menu (settings).
  function drawMenuBackdrop(title) {
    dim(0.5);
    drawHeader(PAL.o);
    drawTextShadow(ctx, title, W / 2, 6, PAL.y, 2, 'center');
    drawButton(BTN.menuBack);
  }

  // A weapon's four ratings as rows of five pips, labels at x and pips 64px right of it.
  function drawStats(w, x, y0) {
    for (let s = 0; s < 4; s++) {
      const y = y0 + s * 8;
      drawTextShadow(ctx, STAT_NAMES[s], x, y, PAL.l);
      for (let j = 0; j < 5; j++) {
        const bx = x + 64 + j * 19;
        const on = j < w.stats[s];
        rounded(bx, y + 0.7, 17, 3.6, 1.8);
        if (on) {
          const g = ctx.createLinearGradient(0, y, 0, y + 5);
          g.addColorStop(0, mixHex(STAT_COLORS[s], '#ffffff', 0.4));
          g.addColorStop(1, STAT_COLORS[s]);
          ctx.fillStyle = g;
        } else {
          ctx.fillStyle = 'rgba(148,160,220,0.13)';
        }
        ctx.fill();
      }
    }
  }

  // A list row's box: highlighted and pointing at the details when picked.
  function drawRowBox(r, sel) {
    const hov = !sel && hover(r);
    drawPanel(r.x, r.y, r.w, r.h, sel ? '#4a3468' : hov ? '#2f3560' : '#1e2140', sel ? PAL.y : hov ? '#6d78ac' : '#363b62');
    if (sel) {
      drawFrame(r.x, r.y, r.w, r.h, PAL.y);
      ctx.fillStyle = PAL.y; // points at the details
      ctx.beginPath();
      ctx.moveTo(r.x + r.w + 0.5, r.y + r.h / 2 - 3);
      ctx.lineTo(r.x + r.w + 4, r.y + r.h / 2);
      ctx.lineTo(r.x + r.w + 0.5, r.y + r.h / 2 + 3);
      ctx.fill();
    }
  }

  // Weapon rows for the gunsmith and the tinkerer. status(k) gives the second line
  // as [text, color], or null for the price; faded(k) greys out the weapon.
  function drawWeaponRows(status, faded) {
    WEAPON_ORDER.forEach((k, i) => {
      const w = WEAPONS[k];
      const r = shopRow(i);
      const sel = i === shopSel;
      drawRowBox(r, sel);
      if (faded(k)) ctx.globalAlpha = 0.4;
      ctx.drawImage(w.spr, r.x + 5, r.y + 3, w.spr.width * 2, w.spr.height * 2);
      ctx.globalAlpha = 1;
      drawTextShadow(ctx, weaponLabel(k), r.x + 41, r.y + 2, sel ? PAL.y : PAL.w);
      const st = status(k);
      if (st) {
        drawTextShadow(ctx, st[0], r.x + 41, r.y + 9, st[1]);
      } else {
        ctx.drawImage(SPR.coin[0], r.x + 41, r.y + 9);
        drawTextShadow(ctx, String(w.price), r.x + 48, r.y + 9, wallet >= w.price ? PAL.y : PAL.o);
      }
    });
  }

  // The details panel's frame and spotlit stand. Returns the panel's x and centre.
  function drawShowcasePanel() {
    const sx = shopShake > 0 ? Math.sin(shopShake * 80) * 2 : 0;
    const px = 132 + sx;
    const cx = px + 90;
    drawPanel(px, 28, 180, 144, '#1c1f3c', '#4a5284');
    drawPanel(px + 6, 33, 168, 40, '#121429', '#2c3158');
    // A spotlight on the stand.
    ctx.save();
    rounded(px + 6.5, 33.5, 167, 39, 3.5);
    ctx.clip();
    const g = ctx.createRadialGradient(cx, 56, 2, cx, 56, 54);
    g.addColorStop(0, 'rgba(255,196,110,0.42)');
    g.addColorStop(0.5, 'rgba(150,110,220,0.18)');
    g.addColorStop(1, 'rgba(80,70,180,0)');
    ctx.fillStyle = g;
    ctx.fillRect(px, 30, 180, 46);
    ctx.fillStyle = 'rgba(255,220,160,0.1)';
    ctx.beginPath();
    ctx.moveTo(cx - 9, 30);
    ctx.lineTo(cx + 9, 30);
    ctx.lineTo(cx + 40, 76);
    ctx.lineTo(cx - 40, 76);
    ctx.fill();
    ctx.restore();
    return { px, cx };
  }

  // A weapon on the stand at 4x, with its price tag (if priced and not owned) or
  // its upgrade pips, then its name, description and ratings.
  function drawWeaponShowcase(k, priced) {
    const w = WEAPONS[k];
    const { px, cx } = drawShowcasePanel();
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fillRect(cx - 22, 67, 44, 2);
    const bob = Math.round(Math.sin(clock * 2.2) * 1.5);
    ctx.drawImage(w.spr, cx - w.spr.width * 2, 43 + bob, w.spr.width * 4, w.spr.height * 4);
    if (!owned.has(k) && priced) {
      const tag = String(w.price);
      const tw = textWidth(tag) + 14; // padding, coin and text
      drawPanel(px + 170 - tw, 36, tw, 11, '#4a3468', PAL.p);
      ctx.drawImage(SPR.coin[0], px + 173 - tw, 39);
      drawTextShadow(ctx, tag, px + 180 - tw, 39, PAL.y);
    }
    if (owned.has(k)) {
      const lv = upgrades[k];
      drawPanel(px + 9, 36, 54, 11, '#4a3468', PAL.p);
      drawTextShadow(ctx, 'LV', px + 12, 39, PAL.g);
      for (let j = 0; j < UPGRADE_MAX; j++) {
        ctx.fillStyle = j < lv ? PAL.g : 'rgba(148,160,220,0.2)';
        rounded(px + 23 + j * 7, 39, 5, 5, 1.5);
        ctx.fill();
      }
    }
    drawTextShadow(ctx, weaponLabel(k), cx, 77, PAL.y, 2, 'center');
    drawTextShadow(ctx, w.desc[0], cx, 91, PAL.l, 1, 'center');
    drawTextShadow(ctx, w.desc[1], cx, 98, PAL.l, 1, 'center');
    drawStats(w, px + 10, 108);
    return cx;
  }

  // The line above the button: the feedback message while it lasts, else the given text.
  function drawShopLine(cx, text, color) {
    if (shopMsg) {
      ctx.globalAlpha = Math.min(1, shopMsg.t * 3);
      drawTextShadow(ctx, shopMsg.text, cx, 142, shopMsg.color, 1, 'center');
      ctx.globalAlpha = 1;
    } else if (text) {
      drawTextShadow(ctx, text, cx, 142, color, 1, 'center');
    }
  }

  // The tinkerer's line: damage and fire rate now, and after the next upgrade in green.
  function drawUpgradeLine(k, cx) {
    if (shopMsg) {
      drawShopLine(cx);
      return;
    }
    const lv = upgrades[k];
    if (lv >= UPGRADE_MAX) {
      const now = 'DMG ' + Math.round(weaponDmg(k) * 100) + '%  RATE ' + Math.round(100 / weaponCd(k)) + '%';
      drawTextShadow(ctx, now + '  MAXED', cx, 142, PAL.y, 1, 'center');
      return;
    }
    const parts = [
      ['DMG ' + Math.round(weaponDmg(k) * 100) + '%', PAL.l], [' > ' + Math.round(weaponDmg(k, lv + 1) * 100) + '%   ', PAL.g],
      ['RATE ' + Math.round(100 / weaponCd(k)) + '%', PAL.l], [' > ' + Math.round(100 / weaponCd(k, lv + 1)) + '%', PAL.g],
    ];
    let x0 = Math.round(cx - textWidth(parts.map((p) => p[0]).join('')) / 2);
    for (const [t, c] of parts) {
      drawTextShadow(ctx, t, x0, 142, c);
      x0 += textWidth(t) + 1;
    }
  }

  function drawGunsmithPanel() {
    drawWeaponRows((k) => (k === weaponKey ? ['EQUIPPED', PAL.v] : owned.has(k) ? ['OWNED', PAL.g] : null), () => false);
    const k = WEAPON_ORDER[shopSel];
    const w = WEAPONS[k];
    const has = owned.has(k);
    const cx = drawWeaponShowcase(k, true);
    if (!has && wallet < w.price) drawShopLine(cx, 'NEED ' + (w.price - wallet) + ' MORE GOLD', PAL.o);
    else if (has) drawShopLine(cx, 'SEE THE TINKERER TO UPGRADE', DIM);
    else drawShopLine(cx);
    if (has) drawButton(BTN.shopAction, k !== weaponKey, k === weaponKey ? 'EQUIPPED' : 'EQUIP');
    else drawButton(BTN.shopAction, true, 'BUY - ' + w.price + ' GOLD');
  }

  function drawTinkererPanel() {
    drawWeaponRows((k) => {
      if (!owned.has(k)) return ['NOT OWNED', FAINT];
      const lv = upgrades[k];
      if (lv >= UPGRADE_MAX) return ['MAXED', PAL.y];
      return ['NEXT ' + UPGRADE_COSTS[lv] + ' GOLD', wallet >= UPGRADE_COSTS[lv] ? PAL.y : PAL.o];
    }, (k) => !owned.has(k));
    const k = WEAPON_ORDER[shopSel];
    const has = owned.has(k);
    const lv = upgrades[k];
    const cx = drawWeaponShowcase(k, false);
    if (!has) drawShopLine(cx, 'BUY IT FROM THE GUNSMITH', PAL.o);
    else drawUpgradeLine(k, cx);
    if (!has) drawButton(BTN.shopAction, false, 'NOT OWNED');
    else if (lv >= UPGRADE_MAX) drawButton(BTN.shopAction, false, 'FULLY UPGRADED');
    else drawButton(BTN.shopAction, wallet >= UPGRADE_COSTS[lv], 'UPGRADE - ' + UPGRADE_COSTS[lv] + ' GOLD');
  }

  function drawKeeperPanel() {
    PET_ORDER.forEach((k, i) => {
      const p = PETS[k];
      const r = shopRow(i);
      const sel = i === petSel;
      drawRowBox(r, sel);
      const f = p.spr[Math.floor(clock * 6) % 2];
      ctx.drawImage(f, r.x + 20 - f.width, r.y + 8 - f.height, f.width * 2, f.height * 2);
      drawTextShadow(ctx, p.name, r.x + 41, r.y + 2, sel ? PAL.y : PAL.w);
      if (k === petKey) {
        drawTextShadow(ctx, 'EQUIPPED', r.x + 41, r.y + 9, PAL.v);
      } else if (petsOwned.has(k)) {
        drawTextShadow(ctx, 'OWNED', r.x + 41, r.y + 9, PAL.g);
      } else {
        ctx.drawImage(SPR.gem[0], r.x + 40, r.y + 8);
        drawTextShadow(ctx, String(p.gems), r.x + 49, r.y + 9, gems >= p.gems ? PAL.v : PAL.o);
      }
    });
    // Placeholder rows for pets to come.
    for (let i = PET_ORDER.length; i < WEAPON_ORDER.length; i++) {
      const r = shopRow(i);
      drawPanel(r.x, r.y, r.w, r.h, '#15172e', '#1c1f3c');
      drawTextShadow(ctx, 'MORE SOON', r.x + r.w / 2, r.y + 5, FAINT, 1, 'center');
    }

    const k = PET_ORDER[petSel];
    const p = PETS[k];
    const { px, cx } = drawShowcasePanel();
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fillRect(cx - 14, 69, 28, 2);
    const f = p.spr[Math.floor(clock * 8) % 2];
    const bob = Math.round(Math.sin(clock * 3) * 2);
    ctx.drawImage(f, cx - f.width * 2, 39 + bob, f.width * 4, f.height * 4);
    if (!petsOwned.has(k)) {
      const tag = String(p.gems);
      const tw = textWidth(tag) + 14;
      drawPanel(px + 170 - tw, 36, tw, 11, '#4a3468', PAL.p);
      ctx.drawImage(SPR.gem[0], px + 172 - tw, 38);
      drawTextShadow(ctx, tag, px + 181 - tw, 39, PAL.v);
    }
    drawTextShadow(ctx, p.name, cx, 77, PAL.y, 2, 'center');
    drawTextShadow(ctx, p.desc[0], cx, 91, PAL.l, 1, 'center');
    drawTextShadow(ctx, p.desc[1], cx, 98, PAL.l, 1, 'center');
    drawPanel(px + 10, 107, 160, 28, '#15172e', '#3c4270');
    drawTextShadow(ctx, p.effect, cx, 111, p.color, 2, 'center');
    drawTextShadow(ctx, p.note, cx, 125, DIM, 1, 'center');

    const short = p.gems - gems;
    if (!petsOwned.has(k) && short > 0) drawShopLine(cx, 'NEED ' + short + ' MORE ' + (short === 1 ? 'GEM' : 'GEMS'), PAL.o);
    else if (petsOwned.has(k)) drawShopLine(cx, 'ONE PET AT A TIME', DIM);
    else drawShopLine(cx);
    const b = BTN.shopAction;
    if (k === petKey) drawButton(b, true, 'UNEQUIP');
    else if (petsOwned.has(k)) drawButton(b, true, 'EQUIP');
    else drawButton(b, true, 'ADOPT - ' + p.gems + ' GEMS');
  }

  // A seller's panel over the dimmed room: a header with the back button, the
  // seller's face at 2x, their name and job and the wallet, then their goods.
  function drawSellerPanel() {
    const s = SELLERS.find((x) => x.key === roomPanel);
    drawHeader(s.color);
    drawButton(BTN.menuBack);
    drawPanel(52, 2, 30, 20, '#121429', s.color);
    ctx.drawImage(s.spr, 0, 0, 14, 9, 53, 3, 28, 18);
    drawTextShadow(ctx, s.name, 88, 3, s.color, 2);
    drawTextShadow(ctx, s.job, 88, 16, PAL.l);
    drawPurse();
    if (s.key === 'gunsmith') drawGunsmithPanel();
    else if (s.key === 'tinkerer') drawTinkererPanel();
    else drawKeeperPanel();
    drawShopSparks();
  }

  function drawShopSparks() {
    for (const s of shopSparks) {
      ctx.globalAlpha = Math.min(1, (s.life / s.max) * 2);
      ctx.fillStyle = s.color;
      ctx.fillRect(Math.round(s.x), Math.round(s.y), 1, 1);
    }
    ctx.globalAlpha = 1;
  }

  // The loadout panel over the dimmed armory: a header with the station, then the
  // hero on the left and the station's view on the right.
  function drawLoadout() {
    const st = ARM_STATIONS.find((x) => x.key === roomPanel);
    const w = WEAPONS[weaponKey];
    drawHeader(st.color);
    drawButton(BTN.menuBack);
    drawPanel(52, 2, 30, 20, '#121429', st.color);
    if (st.spr || st.key === 'mirror') {
      ctx.drawImage(st.spr || hero().body, 0, 0, 14, 9, 53, 3, 28, 18); // the head, at 2x
    } else {
      const icon = st.key === 'rack' ? w.spr : PETS[petKey || PET_ORDER[0]].spr[0];
      const k = icon.width <= 14 ? 2 : 1;
      ctx.drawImage(icon, 67 - Math.floor((icon.width * k) / 2), 12 - Math.floor((icon.height * k) / 2), icon.width * k, icon.height * k);
    }
    drawTextShadow(ctx, st.name, 88, 3, st.color, 2);
    drawTextShadow(ctx, st.job, 88, 16, PAL.l);
    drawPurse();

    // Left: level and XP, then the hero at 4x on a spotlit stand, holding the equipped weapon.
    drawPanel(8, 28, 118, 144, '#1c1f3c', '#3c4270');
    drawXpBar(14, 33);
    // Abilities, with their keys.
    ctx.drawImage(hero().iconSkill, 14, 60);
    drawTextShadow(ctx, hero().skill, 28, 62, PAL.v);
    drawTextShadow(ctx, actionKey('dash'), 120, 62, DIM, 1, 'right');
    ctx.drawImage(hero().iconUlt, 14, 70);
    drawTextShadow(ctx, hero().ultName, 28, 72, PAL.y);
    drawTextShadow(ctx, actionKey('ult'), 120, 72, DIM, 1, 'right');
    const cx = 67;
    const ground = 132;
    const spot = ctx.createRadialGradient(cx, 108, 3, cx, 108, 44);
    spot.addColorStop(0, 'rgba(255,196,110,0.34)');
    spot.addColorStop(0.55, 'rgba(150,110,220,0.16)');
    spot.addColorStop(1, 'rgba(80,70,180,0)');
    ctx.fillStyle = spot;
    ctx.fillRect(9, 80, 116, 60);
    for (const [rx, ry, y, c] of [[27, 5, ground + 2.5, '#0d0b1c'], [26, 4.4, ground + 1.2, '#4a5284'], [24, 3.6, ground + 0.7, '#2c3158']]) {
      ctx.fillStyle = c; // a round stand
      ctx.beginPath();
      ctx.ellipse(cx, y, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    const s = 3; // the hero is 16 tall: 48 here, as big as the old one at 4x
    const bob = (Math.floor(clock * 2) % 2) * s; // idle breathing, one art pixel
    drawHeroScaled(heroKey, cx, ground, s, 0, bob);
    ctx.drawImage(w.spr, cx - 2 * s, ground - 9 * s + bob, w.spr.width * s, w.spr.height * s);
    if (petKey) {
      // The equipped pet hovers at the hero's shoulder, at 2x.
      const f = PETS[petKey].spr[Math.floor(clock * 8) % 2];
      ctx.drawImage(f, cx - 34 - f.width, 80 + Math.round(Math.sin(clock * 3) * 2), f.width * 2, f.height * 2);
    }
    if (charFlash > 0) {
      ctx.fillStyle = PAL.y;
      dotRing(cx, 106, Math.round(18 + (0.3 - charFlash) * 90), 24);
    }
    drawTextShadow(ctx, 'EQUIPPED WEAPON', cx, 142, DIM, 1, 'center');
    drawTextShadow(ctx, weaponLabel(weaponKey), cx, 150, PAL.y, 2, 'center');
    if (charMsg) {
      ctx.globalAlpha = Math.min(1, charMsg.t * 3);
      drawTextShadow(ctx, charMsg.text, cx, 164, charMsg.color, 1, 'center');
      ctx.globalAlpha = 1;
    }

    // Right: the weapon slots, then the stats of the hovered (or equipped) weapon.
    drawPanel(132, 28, 180, 144, '#1c1f3c', '#3c4270');
    const free = pointsFree();
    drawTextShadow(ctx, { weapons: 'YOUR WEAPONS', heroes: 'YOUR HEROES', pets: 'YOUR PETS', stats: 'YOUR STATS' }[charTab], 138, 34, DIM);
    if (charTab === 'pets') {
      drawPetsTab();
      return;
    }
    if (charTab === 'stats') {
      drawStatsTab(free);
      return;
    }
    if (charTab === 'heroes') {
      drawHeroesTab();
      return;
    }
    let shown = w;
    WEAPON_ORDER.forEach((k, i) => {
      const r = charSlot(i);
      const wk = WEAPONS[k];
      const has = owned.has(k);
      const eq = k === weaponKey;
      const hov = hover(r);
      if (hov) shown = wk;
      drawPanel(r.x, r.y, r.w, r.h, eq ? '#4a3468' : hov ? '#2f3560' : has ? '#1c1f3c' : '#15172e', eq ? PAL.p : FAINT);
      if (eq) drawFrame(r.x, r.y, r.w, r.h, PAL.y);
      if (!has) ctx.globalAlpha = 0.3; // not owned yet: a faded silhouette
      ctx.drawImage(wk.spr, r.x + 4, r.y + 4, wk.spr.width * 2, wk.spr.height * 2);
      ctx.globalAlpha = 1;
      drawTextShadow(ctx, weaponLabel(k), r.x + 37, r.y + 3, eq ? PAL.y : has ? PAL.w : DIM);
      if (eq) {
        drawTextShadow(ctx, 'EQUIPPED', r.x + 37, r.y + 10, PAL.v);
      } else if (has) {
        drawTextShadow(ctx, hov ? 'EQUIP' : 'OWNED', r.x + 37, r.y + 10, PAL.g);
      } else {
        drawTextShadow(ctx, hov ? 'TO SHOP' : 'LOCKED', r.x + 37, r.y + 10, PAL.o);
      }
    });
    // The grid's spare cell is a placeholder for later weapons.
    const spare = charSlot(WEAPON_ORDER.length);
    if (WEAPON_ORDER.length % CHAR_GRID.cols) {
      drawPanel(spare.x, spare.y, spare.w, spare.h, '#15172e', '#1c1f3c');
      drawTextShadow(ctx, 'MORE SOON', spare.x + spare.w / 2, spare.y + 7, FAINT, 1, 'center');
    }
    drawTextShadow(ctx, shown.name + (shown === w ? ' - EQUIPPED' : ''), 138, 130, PAL.l);
    drawStats(shown, 138, 139);
  }

  // Settings: a key slot on the controls list (slot 0 or 1 of action i).
  function keySlot(i, slot) {
    return { x: 206 + slot * 52, y: 41 + i * 12, w: 48, h: 11 };
  }

  function updateSettings() {
    if (pressed(BTN.menuBack)) {
      rebind = null;
      state = 'title';
      return;
    }
    if (!mouse.clicked) return;
    rebind = null; // a click anywhere cancels a pending rebind...
    ACTIONS.forEach((a, i) => {
      for (const slot of [0, 1]) if (pressed(keySlot(i, slot))) rebind = { action: a.key, slot }; // ...or picks a new slot
    });
    if (rebind) {
      sfx.xpTick();
    } else if (pressed(BTN.volDown) || pressed(BTN.volUp)) {
      setVolume(volume + (pressed(BTN.volUp) ? 1 : -1));
      if (muted) setMuted(false);
      sfx.coin(); // a sample at the new volume
    } else if (pressed(BTN.mute)) {
      setMuted(!muted);
      sfx.coin();
    } else if (pressed(BTN.gfx) && GFX.capable) {
      GFX.setMode(GFX.MODES[(GFX.MODES.indexOf(GFX.mode) + 1) % GFX.MODES.length]);
      sfx.xpTick();
    } else if (pressed(BTN.resetKeys)) {
      defaultBinds();
      saveBinds();
      sfx.power();
    }
  }

  function drawSettings() {
    drawMenuBackdrop('SETTINGS');
    // Left: audio, then the fixed mouse and Esc controls.
    drawPanel(8, 28, 118, 144, '#1c1f3c', '#3c4270');
    drawTextShadow(ctx, 'AUDIO', 14, 34, PAL.y);
    drawTextShadow(ctx, 'VOLUME', 14, 45, PAL.l);
    drawTextShadow(ctx, muted ? 'MUTED' : volume * 10 + '%', 120, 45, muted ? PAL.o : PAL.w, 1, 'right');
    drawButton(BTN.volDown, volume > 0);
    drawButton(BTN.volUp, volume < 10);
    for (let k = 0; k < 10; k++) {
      const x = 31.5 + k * 7.4;
      const h = 4 + k * 0.75; // a rising row of bars
      ctx.fillStyle = k < volume ? (muted ? DIM : k < 7 ? PAL.g : k < 9 ? PAL.y : PAL.o) : 'rgba(148,160,220,0.18)';
      rounded(x, 66 - h, 5, h, 1.5);
      ctx.fill();
    }
    drawButton(BTN.mute, true, muted ? 'SOUND: OFF' : 'SOUND: ON');
    drawButton(BTN.gfx, GFX.capable, 'GRAPHICS: ' + GFX.mode);
    drawTextShadow(ctx, 'MOUSE', 14, 96, PAL.y);
    const fixed = [['AIM', 'MOVE MOUSE'], ['SHOOT', 'LEFT CLICK'], ['SKILL', 'RIGHT CLICK'], ['BACK/PAUSE', 'ESC']];
    fixed.forEach(([what, how], i) => {
      drawTextShadow(ctx, what, 14, 107 + i * 10, PAL.l);
      drawTextShadow(ctx, how, 120, 107 + i * 10, DIM, 1, 'right');
    });

    // Right: the rebindable keys, two slots per action.
    drawPanel(132, 28, 180, 144, '#1c1f3c', '#3c4270');
    drawTextShadow(ctx, 'CONTROLS', 138, 34, PAL.y);
    drawTextShadow(ctx, 'KEY 1', 230, 34, DIM, 1, 'center');
    drawTextShadow(ctx, 'KEY 2', 282, 34, DIM, 1, 'center');
    ACTIONS.forEach((a, i) => {
      const y = 41 + i * 12;
      drawTextShadow(ctx, a.name, 138, y + 3, PAL.l);
      for (const slot of [0, 1]) {
        const b = keySlot(i, slot);
        const wait = rebind && rebind.action === a.key && rebind.slot === slot;
        const code = binds[a.key][slot];
        drawPanel(b.x, b.y, b.w, b.h, wait ? '#4a3468' : hover(b) ? '#2f3560' : '#15172e', wait ? PAL.y : FAINT);
        if (wait) {
          if (blink()) drawTextShadow(ctx, 'PRESS', b.x + b.w / 2, b.y + 3, PAL.y, 1, 'center');
        } else {
          drawTextShadow(ctx, keyName(code), b.x + b.w / 2, b.y + 3, code ? PAL.w : FAINT, 1, 'center');
        }
      }
    });
    const hint = rebind ? 'PRESS A KEY - ESC CANCELS - DEL CLEARS' : 'CLICK A KEY TO CHANGE IT';
    drawTextShadow(ctx, hint, 222, 150, rebind ? PAL.y : DIM, 1, 'center');
    drawButton(BTN.resetKeys);
  }

  // The HEROES tab: a card per hero, with its skills and how to get or pick it.
  function drawHeroesTab() {
    HERO_ORDER.forEach((k, i) => {
      const h = HEROES[k];
      const c = heroCard(i);
      const has = heroesOwned.has(k);
      const on = k === heroKey;
      const hov = has && hover(c);
      drawPanel(c.x, c.y, c.w, c.h, on ? '#4a3468' : hov ? '#2f3560' : has ? '#1c1f3c' : '#15172e', on ? PAL.p : FAINT);
      if (on) drawFrame(c.x, c.y, c.w, c.h, PAL.y);
      if (!has) ctx.globalAlpha = 0.45;
      drawHeroScaled(k, c.x + 20, c.y + 37, 2, 0, on ? (Math.floor(clock * 2) % 2) * 2 : 0);
      ctx.globalAlpha = 1;
      drawTextShadow(ctx, h.name, c.x + 44, c.y + 4, on ? PAL.y : has ? PAL.w : DIM);
      ctx.drawImage(h.iconSkill, c.x + 43, c.y + 12);
      drawTextShadow(ctx, h.skill, c.x + 57, c.y + 14, PAL.v);
      ctx.drawImage(h.iconUlt, c.x + 43, c.y + 25);
      drawTextShadow(ctx, h.ultName, c.x + 57, c.y + 27, PAL.y);
      const right = c.x + c.w - 4;
      if (on) {
        drawTextShadow(ctx, 'SELECTED', right, c.y + 4, PAL.v, 1, 'right');
      } else if (has) {
        drawTextShadow(ctx, hov ? 'SELECT' : 'OWNED', right, c.y + 4, PAL.g, 1, 'right');
      } else if (promo < h.unlock) {
        // Locked until the hero has been promoted h.unlock times.
        drawTextShadow(ctx, 'NEEDS', right, c.y + 14, PAL.o, 1, 'right');
        drawTextShadow(ctx, 'PROMOTION ' + h.unlock, right, c.y + 22, PAL.o, 1, 'right');
      } else {
        drawButton(heroBuy(i, 'gold'), true, h.gold + ' GOLD');
        drawButton(heroBuy(i, 'gems'), true, h.gems + ' GEMS');
      }
    });
  }

  // The STATS tab: a row per stat with its value, rank pips and a + to spend a point.
  // The pets view: a row per pet, the equipped one framed; a click takes an owned
  // one along or leaves it on its perch.
  function drawPetsTab() {
    PET_ORDER.forEach((k, i) => {
      const r = petRow(i);
      const p = PETS[k];
      const has = petsOwned.has(k);
      const eq = k === petKey;
      const hov = has && hover(r);
      drawPanel(r.x, r.y, r.w, r.h, eq ? '#4a3468' : hov ? '#2f3560' : has ? '#1c1f3c' : '#15172e', eq ? PAL.p : FAINT);
      if (eq) drawFrame(r.x, r.y, r.w, r.h, PAL.y);
      if (!has) ctx.globalAlpha = 0.3;
      const f = p.spr[Math.floor(clock * 8) % 2];
      ctx.drawImage(f, r.x + 13 - f.width, r.y + 13 - f.height, f.width * 2, f.height * 2);
      ctx.globalAlpha = 1;
      drawTextShadow(ctx, p.name, r.x + 28, r.y + 5, eq ? PAL.y : has ? p.color : DIM);
      drawTextShadow(ctx, p.effect, r.x + 28, r.y + 15, has ? PAL.l : FAINT);
      const status = eq ? (hov ? 'LEAVE' : 'WITH YOU') : has ? (hov ? 'TAKE' : 'OWNED') : 'AT THE KEEPER';
      drawTextShadow(ctx, status, r.x + r.w - 5, r.y + 5, eq ? PAL.v : has ? PAL.g : PAL.o, 1, 'right');
    });
    drawTextShadow(ctx, 'ADOPT PETS FROM THE PET KEEPER', 222, 160, DIM, 1, 'center');
  }

  function drawStatsTab(free) {
    drawTextShadow(ctx, free + (free === 1 ? ' POINT' : ' POINTS'), 306, 34, free > 0 ? PAL.y : DIM, 1, 'right');
    STATS.forEach((st, i) => {
      const r = statRow(i);
      const rank = stats[st.key];
      const full = rank >= STAT_MAX;
      drawPanel(r.x, r.y, r.w, r.h, '#1c1f3c', '#3c4270');
      drawTextShadow(ctx, st.name, r.x + 5, r.y + 5, st.color);
      const now = statText(st.key, rank);
      drawTextShadow(ctx, now, r.x + 5, r.y + 15, PAL.l);
      if (!full) drawTextShadow(ctx, '> ' + statText(st.key, rank + 1), r.x + 9 + textWidth(now), r.y + 15, free > 0 ? PAL.g : DIM);
      for (let k = 0; k < STAT_MAX; k++) {
        const px = r.x + 96 + k * 9;
        rounded(px, r.y + 9.5, 7, 7, 2);
        ctx.fillStyle = k < rank ? st.color : 'rgba(148,160,220,0.16)';
        ctx.fill();
      }
      const b = statPlus(i);
      if (full) drawTextShadow(ctx, 'MAX', b.x + b.w / 2, b.y + 5, PAL.y, 1, 'center');
      else drawButton(b, free > 0);
    });
    const lv = xpLevel(Math.floor(xpShown));
    const p = nextPromo();
    if (lv.max && p) {
      // At the cap: promote for gold to keep leveling.
      drawTextShadow(ctx, 'LEVEL CAP ' + levelCap(), 140, 160, PAL.y);
      drawButton(PROMO_BTN, wallet >= p.cost, 'PROMOTE: ' + p.cost + ' GOLD');
      return;
    }
    const hint = free > 0 ? 'CLICK + TO SPEND A POINT' : lv.max ? 'MAX LEVEL REACHED' : 'LEVEL UP TO EARN POINTS';
    drawTextShadow(ctx, hint, 222, 160, free > 0 ? PAL.y : DIM, 1, 'center');
  }

  // The run's earnings on one centred line: gold, gems (only if any) and XP.
  function drawRewards(y) {
    const parts = [['+' + runGold + ' GOLD', PAL.y]];
    if (runGems > 0) parts.push(['+' + runGems + (runGems === 1 ? ' GEM' : ' GEMS'), PAL.v]);
    parts.push(['+' + runXp + ' XP', PAL.y]);
    const gap = 16;
    let x = Math.round(W / 2 - (parts.reduce((n, [t]) => n + textWidth(t), 0) + gap * (parts.length - 1)) / 2);
    for (const [t, c] of parts) {
      drawTextShadow(ctx, t, x, y, c);
      x += textWidth(t) + gap;
    }
  }

  function drawClear() {
    const k = easeOut(Math.min(1, overT / 0.6));
    dim(0.4 * k);
    drawEndCard(k);
    const last = isLastStage();
    const title = last ? 'VICTORY!' : 'STAGE ' + (stageIdx + 1) + ' CLEAR';
    drawTextShadow(ctx, title, W / 2, 36 - (1 - k) * 24, PAL.y, 3, 'center');
    drawTextShadow(ctx, 'SCORE ' + Math.round(score * easeOut(Math.min(1, overT))), W / 2, 62, PAL.w, 2, 'center');
    drawTextShadow(ctx, newBest ? 'NEW BEST!' : 'BEST ' + best, W / 2, 79, PAL.y, 1, 'center');
    drawRewards(93);
    drawTextShadow(ctx, 'INCLUDES +' + clearXp + ' XP CLEAR BONUS', W / 2, 105, PAL.g, 1, 'center');
    if (last) {
      drawTextShadow(ctx, 'ALL STAGES CLEARED - MORE COMING SOON', W / 2, 119, PAL.l, 1, 'center');
    } else if (newUnlock && blink()) {
      drawTextShadow(ctx, 'STAGE ' + (stageIdx + 2) + ' UNLOCKED!', W / 2, 119, PAL.g, 1, 'center');
    }
    if (overT > 0.7) {
      if (last) {
        drawButton(BTN.finalLobby);
      } else {
        drawButton(BTN.next);
        drawButton(BTN.clearLobby);
      }
    }
  }

  function drawPause() {
    dim(0.35);
    drawPanel(W / 2 - 62, 40, 124, 98, '#1c1f3c', '#5a64a0');
    drawTextShadow(ctx, 'PAUSED', W / 2, 52, PAL.y, 3, 'center');
    drawButton(BTN.resume);
    drawButton(BTN.pauseLobby);
    drawTextShadow(ctx, (binds.pause.some((k) => k) ? actionKey('pause') + ' / ' : '') + 'ESC TO RESUME', W / 2, 126, PAL.l, 1, 'center');
  }

  function drawOver() {
    const k = easeOut(Math.min(1, overT / 0.6));
    dim(0.45 * k);
    drawEndCard(k);
    drawTextShadow(ctx, 'GAME OVER', W / 2, 36 - (1 - k) * 24, '#ff5a6a', 4, 'center');
    drawTextShadow(ctx, 'SCORE ' + Math.round(score * easeOut(Math.min(1, overT))), W / 2, 74, PAL.w, 2, 'center');
    drawTextShadow(ctx, 'REACHED STAGE ' + (stageIdx + 1) + ' - WAVE ' + wave, W / 2, 91, PAL.l, 1, 'center');
    if (newBest) {
      if (blink()) drawTextShadow(ctx, 'NEW BEST!', W / 2, 103, PAL.y, 1, 'center');
    } else {
      drawTextShadow(ctx, 'BEST ' + best, W / 2, 103, PAL.y, 1, 'center');
    }
    drawRewards(116);
    if (overT > 0.7) {
      drawButton(BTN.again);
      drawButton(BTN.overLobby);
    }
  }

  // The glass card behind an end screen, rising into place.
  function drawEndCard(k) {
    ctx.globalAlpha = k * 0.9;
    drawPanel(W / 2 - 104, 26 + (1 - k) * 16, 208, 134, '#1a1c38', '#5a64a0');
    ctx.globalAlpha = 1;
  }

  // Drunk: the screen swims, a faint copy of it wobbling over the top, tinted amber.
  function drawDrunk() {
    const d = player && player.drunk;
    if (!(d > 0)) return;
    if (Math.floor(clock * 4) % 2 === 0) drawTextShadow(GFX.ui, 'DRUNK! CONTROLS FLIPPED', W / 2, 14, PAL.y, 1, 'center');
    if (GFX.on) return; // the GPU stage makes the picture swim
    const k = Math.min(1, d / 0.6);
    const ox = Math.round(Math.sin(clock * 2.6) * 5 * k);
    const oy = Math.round(Math.cos(clock * 1.9) * 3 * k);
    ctx.globalAlpha = 0.3 * k;
    ctx.drawImage(ctx.canvas, ox, oy);
    ctx.globalAlpha = 0.08 * k;
    ctx.fillStyle = SPILL;
    ctx.fillRect(0, 0, W, H);
    ctx.globalAlpha = 1;
  }

  // Drink splashed over the screen by a drop: a yellow flash, then blobs whose
  // runs trickle down while the whole lot fades.
  function drawSplash() {
    if (!splash || (state !== 'play' && state !== 'pause')) return;
    const t = splash.t;
    const fade = 1 - Math.pow(t / SPLASH_TIME, 2);
    if (t < 0.2) {
      ctx.globalAlpha = 0.4 * (1 - t / 0.2);
      ctx.fillStyle = PAL.y;
      ctx.fillRect(0, 0, W, H);
    }
    const grow = Math.min(1, t / 1.4);
    for (const b of splash.blobs) {
      ctx.globalAlpha = 0.6 * fade;
      ctx.fillStyle = SPILL;
      fillDisc(b.x, b.y, b.r);
      for (const [dx, dy, r] of b.dots) fillDisc(b.x + dx, b.y + dy, r);
      for (const [dx, len, w] of b.runs) {
        const l = Math.round(len * grow);
        ctx.fillRect(Math.round(b.x + dx - w / 2), Math.round(b.y), w, b.r + l);
        fillDisc(b.x + dx, b.y + b.r + l, w);
      }
      ctx.globalAlpha = 0.55 * fade;
      ctx.fillStyle = PAL.y;
      fillDisc(b.x - b.r * 0.3, b.y - b.r * 0.3, Math.max(1, Math.floor(b.r * 0.45)));
      ctx.fillStyle = PAL.w;
      ctx.fillRect(Math.round(b.x - b.r * 0.45), Math.round(b.y - b.r * 0.5), 1, 1);
    }
    ctx.globalAlpha = 1;
  }

  function render() {
    GFX.begin();
    ctx = GFX.scene;
    // How the GPU stage shows this frame. The scene is drawn with the camera on whole
    // pixels; shift is the rest of it.
    const v = { cam: [0, 0], shift: [0, 0], time: clock };
    const follow = (c) => {
      v.cam = [Math.round(c.x), Math.round(c.y)];
      if (GFX.on) v.shift = [c.x - v.cam[0], c.y - v.cam[1]];
    };
    let look = LOOKS.title;

    if (state === 'title') {
      drawTitle();
      lightTitle();
    } else if (ROOMS[state]) {
      look = LOOKS[ROOM_LOOKS[state]];
      follow(roomCam);
      lightRoom(look);
      if (roomPanel) v.blur = 1;
      drawRoom();
    } else if (state === 'settings') {
      drawChase(0, GFX.on ? 0 : 0.7);
      lightTitle();
      v.blur = 1;
      ctx = GFX.ui;
      drawSettings();
    } else {
      look = LOOKS[ambKind];
      follow(cam);
      v.walls = [WALL, WALL, WORLD_W - WALL, WORLD_H - WALL];
      lightRun(look);
      runEffects(v);
      ctx.save();
      // World coordinates from here on; round so the art stays on whole pixels.
      ctx.translate(-Math.round(cam.x), -Math.round(cam.y));
      if (shake > 0 && state !== 'pause' && !GFX.on) {
        ctx.translate(Math.round((Math.random() * 2 - 1) * shake), Math.round((Math.random() * 2 - 1) * shake));
      }
      drawWorld();
      ctx.restore();
      drawAmbient();
      drawDrunk();
      ctx = GFX.ui;
      drawSplash();
      drawHud();
      if (state === 'over') drawOver();
      if (state === 'clear') drawClear();
      if (state === 'pause') drawPause();
    }
    ctx = GFX.ui;
    drawFade();
    drawCrosshair();
    GFX.present(look, v);
  }

  // Test build. dev.html (kept out of git, so never published) sets
  // window.BUGSTORM_DEV before this script loads, and on every load this unlocks
  // everything there is, read from the tables, so content added later comes
  // unlocked too: every stage, weapon, pet and hero, every promotion and the XP
  // for the top level, and plenty of gold and gems for upgrades.
  const DEV = !!window.BUGSTORM_DEV;
  const DEV_GOLD = 99999;
  const DEV_GEMS = 9999;
  function devUnlockAll() {
    unlocked = STAGES.length;
    for (let i = 0; i < STAGES.length; i++) beaten.add(i);
    saveBeaten();
    for (const k of WEAPON_ORDER) owned.add(k);
    for (const k of PET_ORDER) petsOwned.add(k);
    for (const k of HERO_ORDER) heroesOwned.add(k);
    promo = PROMOTIONS.length;
    xp = xpShown = xpCapTotal();
    wallet = Math.max(wallet, DEV_GOLD);
    gems = Math.max(gems, DEV_GEMS);
  }

  // --------------------------------------------------------------- loop
  let last = performance.now();
  function frame(now) {
    const dt = Math.max(0, Math.min(0.05, (now - last) / 1000));
    last = now;
    update(dt);
    render();
    requestAnimationFrame(frame);
  }
  if (DEV) devUnlockAll();
  reset();
  state = 'title';
  requestAnimationFrame(frame);
})();
