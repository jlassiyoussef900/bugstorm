'use strict';
// Pixel art defined as character grids and pre-rendered to offscreen canvases.
// '.' is transparent; every other character is looked up in PAL.

const PAL = {
  k: '#1a1c2c', // outline
  w: '#f4f4f4', // white
  g: '#38b764', // armour green
  G: '#257179', // armour shade
  v: '#73eff7', // visor
  y: '#ffcd75', // yellow
  o: '#ef7d57', // orange
  r: '#b13e53', // red
  p: '#5d275d', // purple
  b: '#3b5dc9', // blue
  B: '#41a6f6', // light blue
  l: '#94b0c2', // light grey
  d: '#566c86', // grey
  D: '#333c57', // dark grey
  n: '#74523a', // bark
  N: '#4a3222', // bark shade
  s: '#e8a87c', // skin
  S: '#b0704e', // skin shade
};

// Light from above: the top row of a patch of colour is a little lighter and the
// bottom row darker. Only patches two or more pixels tall, so eyes and lines stay flat.
const shades = {};
function shadeOf(rows, x, y) {
  const ch = rows[y][x];
  if (!PAL[ch]) return '#ff00ff';
  if (ch === 'k') return PAL.k;
  const at = (yy) => (rows[yy] && rows[yy][x]) || '.';
  const edge = (c) => c === '.' || c === 'k';
  const up = at(y - 1);
  const down = at(y + 1);
  const k = edge(up) && down === ch ? 'hi' : edge(down) && up === ch ? 'lo' : '';
  if (!k) return PAL[ch];
  return (shades[ch + k] = shades[ch + k] || (k === 'hi' ? mixHex(PAL[ch], '#fff6dc', 0.26) : mixHex(PAL[ch], '#1c1236', 0.26)));
}

function makeSprite(rows, solid) {
  const w = Math.max(...rows.map((r) => r.length));
  const c = document.createElement('canvas');
  c.width = w;
  c.height = rows.length;
  const g = c.getContext('2d');
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const ch = row[x];
      if (ch === '.') continue;
      g.fillStyle = solid || shadeOf(rows, x, y);
      g.fillRect(x, y, 1, 1);
    }
  });
  return c;
}

// Animated enemy: normal frames plus all-white frames for the hit flash.
function makeEnemy(frames) {
  return {
    frames: frames.map((f) => makeSprite(f)),
    flash: frames.map((f) => makeSprite(f, PAL.w)),
  };
}

// The heroes, 14x16 each: a 12-row body (two frames: the second swings the scarf,
// cape or glint) over 4 rows of legs (standing, then two strides), facing right.
// The Ranger, a scout: a green hood, a goggle strip with a red scope lens, leather
// and a long scarf. The Grenadier: a wide round helmet with tinted goggles, orange
// plate, a bandolier of grenades and an ammo pack on his back, heavy boots. The
// Swordsman: a crested blue helm with a red plume and a gold visor slit, a red
// sash and a short red cape.
const HERO_LOOKS = {
  ranger: {
    body: [
      [
        '.....kkkkk....',
        '....kgggggk...',
        '...kgggggggk..',
        '..kgGgkkkkkkk.',
        '..kgGkvvvvrvk.',
        '..kgGksssssk..',
        '..kkgkkSSSkk..',
        '.kgGkGGGGGGk..',
        'kgGkknnnnnnk..',
        '.kk.knnynnNk..',
        '....kNnnnnNk..',
        '....kkkkkkkk..',
      ],
      [
        '.....kkkkk....',
        '....kgggggk...',
        '...kgggggggk..',
        '..kgGgkkkkkkk.',
        '..kgGkvvvvrvk.',
        '..kgGksssssk..',
        '..kkgkkSSSkk..',
        'kkgGkGGGGGGk..',
        '.kgkknnnnnnk..',
        '..k.knnynnNk..',
        '....kNnnnnNk..',
        '....kkkkkkkk..',
      ],
    ],
    legs: [
      ['.....kDkkDk...', '.....kDkkDk...', '.....knnkknnk.', '.....kkkkkkkk.'],
      ['....kDk..kDk..', '...kDk....kDk.', '...knnk...knnk', '...kkkk...kkkk'],
      ['.....kDkkDk...', '......kDDk....', '.....knnnnk...', '.....kkkkkk...'],
    ],
  },
  grenadier: {
    body: [
      [
        '....kkkkkk....',
        '...koooooook..',
        '..kooooooooook',
        '..korrrrrrrrrk',
        '..kokDDkkDDkk.',
        '..kokBDkkBDsk.',
        '..kkksssSSssk.',
        'kkkkkkkkkkkkk.',
        'kdlkoooooonok.',
        'kdlkooooongok.',
        'kddkoooongook.',
        '.kkkkkkkkkkkk.',
      ],
      [
        '....kkkkkk....',
        '...koooooook..',
        '..kooooooooook',
        '..korrrrrrrrrk',
        '..kokDDkkDDkk.',
        '..kokDBkkDBsk.',
        '..kkksssSSssk.',
        'kkkkkkkkkkkkk.',
        'kdlkoooooonok.',
        'kdlkooooongok.',
        'kddkoooongook.',
        '.kkkkkkkkkkkk.',
      ],
    ],
    legs: [
      ['....kDDkkDDk..', '....kDDkkDDk..', '...knnnkknnnk.', '...kkkkkkkkkk.'],
      ['...kDDk..kDDk.', '..kDDk....kDDk', '.knnnk...knnnk', '.kkkkk...kkkkk'],
      ['....kDDkkDDk..', '.....kDDDDk...', '....knnnnnnk..', '....kkkkkkkk..'],
    ],
  },
  swordsman: {
    body: [
      [
        '......krk.....',
        '.....krrrk....',
        '....kbbbbbk...',
        '...kbBbbbbbk..',
        '...kbbkkkkkkk.',
        '...kbkyyyyyyk.',
        '...kbbkkkkkkk.',
        '..kkkkbbbbbk..',
        '.krrkbrrbbDk..',
        'krrrkbbrrbDk..',
        'krrkbbbbrrDk..',
        '.kk.kkkkkkkk..',
      ],
      [
        '.....krk......',
        '.....krrrk....',
        '....kbbbbbk...',
        '...kbBbbbbbk..',
        '...kbbkkkkkkk.',
        '...kbkyyyyyyk.',
        '...kbbkkkkkkk.',
        '..kkkkbbbbbk..',
        'krrrkbrrbbDk..',
        '.krrkbbrrbDk..',
        '.krkbbbbrrDk..',
        '..k.kkkkkkkk..',
      ],
    ],
    legs: [
      ['.....kDkkDk...', '.....kbkkbk...', '.....kDDkkDDk.', '.....kkkkkkkk.'],
      ['....kDk..kDk..', '...kbk....kbk.', '...kDDk...kDDk', '...kkkk...kkkk'],
      ['.....kDkkDk...', '......kbbk....', '.....kDDDDk...', '.....kkkkkk...'],
    ],
  },
};

// A thrown grenade, 5x5.
const GRENADE = ['..kk.', '.kkdk', 'kgggk', 'kgGgk', '.kkk.'];

// Points right; pivot is at (2, 2).
const GUN = [
  '.kkkkkkkk.',
  'kdllllllyk',
  'kdDkkkkkk.',
  'kDk.......',
  '.k........',
];

// The other weapons share the gun's layout: barrel pointing right, pivot at (2, 2).
const SHOTGUN = [
  '.kkkkkkkkkkkk.',
  'koodlllllllllk',
  'kooDdddddddddk',
  'kokkkkkkkkkkk.',
  '.k............',
];

// Compact, with a magazine under the body.
const SMG = [
  '.kkkkkkkkk..',
  'kdBddddddlkk',
  'kdDkkDkkkkk.',
  'kDk.kDk.....',
  '.k..kk......',
];

const RAILGUN = [
  '.kkkkkkkkkkkkk.',
  'kdbvbvbvbllllwk',
  'kdDbbbbbbkkkkk.',
  'kDk............',
  '.k.............',
];

const LAUNCHER = [
  '..kkkkkkkkkkkk.',
  '.kGggggggggggrk',
  'kdGGGGGGGGGGGrk',
  'kDkkkDkkkkkkkk.',
  '.k...k.........',
];

// Heavy machine gun: a vented body, a thick barrel and an ammo box.
const HMG = [
  '.kkkkkkkkkkkkkk.',
  'kdlDlDlDddddddlk',
  'kdDDDDDDlllllllk',
  'kDknnnkkkkkkkkk.',
  '.k.kkk..........',
];

// Flamethrower: a red fuel tank, a pipe and a nozzle with its pilot light.
const FLAMER = [
  '.kkkkkkkkkkkkk.',
  'kdrrrrklllllldk',
  'kdroorkDDDDDDok',
  'kDkkkkkkkkkkkk.',
  '.k.............',
];

// Grip, cross-guard and blade, laid out like the guns.
const SWORD = [
  '...k...........',
  '.kkykkkkkkkkkk.',
  'kppylllllllllwk',
  '.kkykkkkkkkkkk.',
  '...k...........',
];

// --------------------------------------------------------------- enemies
const GRUNT_BODY = [
  '..kkkkkkkk..',
  '.krrrrrrrrk.',
  'krrwkrrwkrrk',
  'krrrrrrrrrrk',
  '.krkwkwkwrk.',
  '..kkkkkkkk..',
];
const GRUNT = [
  ['.k........k.', '..k......k..', ...GRUNT_BODY, '.kk.k..k.kk.', '.k..k..k..k.'],
  ['k..........k', '.k........k.', ...GRUNT_BODY, '..kk.kk.kk..', '..k..kk..k..'],
];

const RUNNER_BODY = [
  '..kkkkkk..',
  '.koooooyk.',
  'kowkoowkok',
  'kooooooook',
  '.kooooook.',
  '..kkkkkk..',
];
const RUNNER = [
  [...RUNNER_BODY, '.k.k..k.k.', 'k..k..k..k'],
  [...RUNNER_BODY, '..k.kk.k..', '..k.kk.k..'],
];

const BRUTE_BODY = [
  '....kkkkkkkk....',
  '..kkbbbbbbbbkk..',
  '.kbbBBbbbbBBbbk.',
  '.kbBBbbbbbbBBbk.',
  'kbbbbbbbbbbbbbbk',
  'kbbrrkbbbbkrrbbk',
  'kbbrrkbbbbkrrbbk',
  'kbbbbbbbbbbbbbbk',
  'kbbkwkwkwkwkwbbk',
  '.kbbkkkkkkkkbbk.',
  '.kbbbbbbbbbbbbk.',
  '..kkkkkkkkkkkk..',
];
const BRUTE = [
  [...BRUTE_BODY, '..kDDk....kDDk..', '..kkkk....kkkk..'],
  [...BRUTE_BODY, '.kDDk......kDDk.', '.kkkk......kkkk.'],
];

// Spitter (stage 2): a toxic bug with a glowing acid sac; mirrored like the queen.
const SPITTER_BODY = [
  '...kk',
  '..kgg',
  '.kgGg',
  'kgwkg',
  'kgggg',
  'kggok',
  'kgggo',
  '.kggg',
  '..kkk',
];

// Hopper: a frog-like bug that crouches, then springs at the player.
const HOPPER_BODY = [
  '...kk..kk...',
  '..kwkkkkwk..',
  '.kBkBBBBkBk.',
  'kBBBBBBBBBBk',
  'kBbBBBBBBbBk',
  '.kbbbbbbbbk.',
];
const HOPPER = [
  [...HOPPER_BODY, 'kbk.kkkk.kbk', 'kk........kk'],
  [...HOPPER_BODY, '.kbk.kk.kbk.', 'kk..k..k..kk'],
];

// Bloater: a slow toxic sac that bursts into a puddle when it dies. It pulses.
const BLOATER = [
  [
    '....kkkkkk....',
    '..kkggggggkk..',
    '.kggyggggyggk.',
    '.kgggggggggGk.',
    'kggwkggggwkgGk',
    'kggggggggggGGk',
    'kgggggkkgggGGk',
    'kgyggggggggGGk',
    '.kgggggggyGGk.',
    '.kGGGGGGGGGGk.',
    '..kkGGGGGGkk..',
    '....kkkkkk....',
  ],
  [
    '....kkkkkk....',
    '..kkggggggkk..',
    '.kggoggggoggk.',
    '.kgggggggggGk.',
    'kggwkggggwkgGk',
    'kggggggggggGGk',
    'kggggkkkkggGGk',
    'kgoggggggggGGk',
    '.kgggggggoGGk.',
    '.kGGGGGGGGGGk.',
    '..kkGGGGGGkk..',
    '....kkkkkk....',
  ],
];

// Deep Forest bugs.
// Spiderling: a small grey spider with red eyes that skitters in bursts, in packs.
const SPIDERLING = [
  ['k..kkkkk..k', '.kkdllldkk.', '..kdrdrdk..', 'kkkdddddkkk', '..kDdddDk..', '.k.kkkkk.k.', 'k.........k'],
  ['...kkkkk...', 'kkkdllldkkk', '..kdrdrdk..', '.kkdddddkk.', 'k.kDdddDk.k', '...kkkkk...', '.k.......k.'],
];

// Beetle: an armoured jewel beetle with a horn. It charges in a straight line.
const BEETLE_BODY = [
  '.......kk.......',
  '......klwk......',
  '......kllk......',
  '.....kkllkk.....',
  '...kkwGkkGwkk...',
  '..kGvvGGGGvvGk..',
  '.kGvGGGGGGGGvGk.',
  '.kGGGGGkkGGGGGk.',
  'kGGGGGGkkGGGGGGk',
  'kGvGGGGkkGGGGvGk',
  '.kGGGGGkkGGGGGk.',
  '..kkkkkkkkkkkk..',
];
const BEETLE = [
  [...BEETLE_BODY, '..kDk......kDk..', '..kk........kk..'],
  [...BEETLE_BODY, '.kDk........kDk.', '.kk..........kk.'],
];

// The moth and the mantis are mirrored, so they are built after mirror() below.
// Moth: pale wings with eyespots, flapping open and shut. It flies over logs and stumps.
const MOTH_HALF = [
  ['.....k.', 'kkk...k', 'kllkkkD', 'kloolkD', 'klwolkD', 'kloolkD', '.kllkkD', '..kk.kD', '.....kk'],
  ['.....k.', '......k', '..kkkkD', '.klllkD', '.klwlkD', '.kllokD', '..kllkD', '...kkkD', '.....kk'],
];
// Mantis: a green ambusher with raised scythes; hard to see until it is close.
const MANTIS_HALF = [
  '.k....', '..k.kk', '...kyg', '..kwgg', 'k..kgg', 'kl.kgg',
  '.lkGgg', '.klkgg', '..kGgg', '...kGg', '...kGg', '....kk',
];

// Coral Beach bugs, mirrored like the moth (built after mirror() below).
// Crab: an orange shore crab on eyestalks, its claws snapping open and shut.
const CRAB_HALF = [
  [
    '.kk.....', 'kook..k.', 'k..k.kw.', 'kook.kk.', '.kokkkkk',
    '..kooooo', '..koryoo', '.kkooooo', 'k.kkkkkk', '.k.k.k..',
  ],
  [
    '.kk.....', 'kook..k.', 'kook.kw.', '.kok.kk.', '..kkkkkk',
    '..kooooo', '..koryoo', 'k.kooooo', '.kkkkkkk', 'k.k.k...',
  ],
];
// Fire ant: head, thin waist and a big red abdomen; marches in packs.
const ANT_HALF = [
  ['k...', '.k..', '..kk', '.kwr', '..kk', 'k.kr', '.kkk', '.krr', 'kkrr', '.kry', '..kk'],
  ['.k..', '.k..', '..kk', '.kwr', '..kk', '.kkr', 'k.kk', 'kkrr', '.krr', '.kry', '..kk'],
];
// Sandworm, risen out of its mound: a ringed body and a mouth full of teeth.
const WORM_HALF = [
  ['..kkk', '.kyyy', 'kykww', 'kykrr', 'kyykw', '.kyyy', '.kooo', '.kyyy', '.kyyy', '.kooo', '.kyyy', 'knnnn', 'nNnNN'],
  ['..kkk', '.kyyy', 'kyyyy', 'kykkk', 'kyyyy', '.kyyy', '.kooo', '.kyyy', '.kyyy', '.kooo', '.kyyy', 'knnnn', 'nNnNN'],
];
// Jellyfish: a see-through bell trailing stinging tentacles; it pulses as it swims.
const JELLY_HALF = [
  ['...kkk', '..kvvv', '.kvwvv', 'kvwvvv', 'kvvvvv', 'kBvBvB', 'kkkkkk', '.v.v.v', '.v.B.v', 'B..v.B', '.B.B..'],
  ['......', '...kkk', '.kkvvv', 'kvwvvv', 'kvwvvv', 'kBvBvB', 'kkkkkk', 'v.v.v.', '.v.v.B', '.B..v.', 'B..B..'],
];

// Tavern bugs, mirrored like the beach bugs (built after mirror() below).
// Cockroach: a glossy red-brown shell and long feelers; it scuttles in on six legs.
const ROACH_HALF = [
  ['k....', '.k...', '..kkk', '.kNNN', '..kkk', 'kkrro', '.krro', 'kkrro', '.krrr', 'k.krr', '...kk'],
  ['.k...', '.k...', '..kkk', '.kNNN', '..kkk', '.krro', 'kkrro', '.krro', 'kkrrr', '..krr', '...kk'],
];
// Barfly: a bloated fly with red eyes and a grey body, wings beating.
const BARFLY_HALF = [
  ['l.....', 'll....', 'lll.kk', '.llkrr', '..kkrw', '...kDD', '..kDdD', '...kDd', '....kk'],
  ['......', '......', '....kk', '...krr', 'llkkrw', 'lllkDD', '.llDdD', '...kDd', '....kk'],
];
// Ale slug: a fat amber slug, full of spilt beer, with its eyes on stalks.
const SLUG_HALF = [
  ['.k...', '..k..', '..kkk', '.kyyy', '.kyky', 'kyyyy', 'kyoyy', 'kyyyy', 'kyoyy', '.kyyy', '.kyoy', '..kyy', '...kk'],
  ['k....', '.k...', '..kkk', '.kyyy', '.kyky', 'kyyyy', 'kyoyy', 'kyyyy', 'kyoyy', 'kyyyy', '.kyoy', '.kkyy', '...kk'],
];
// Tapster weevil: a long-snouted beetle in a wine-red shell, who throws mugs.
const WEEVIL_HALF = [
  ['...kk', '...kn', '..kkn', '.kppp', 'kpwkp', '.kppp', 'kkrrr', '.krpr', 'kkrrr', '.krpr', '..krr', '.k.kk'],
  ['...kk', '...kn', '..kkn', '.kppp', 'kpwkp', '.kppp', '.krrr', 'kkrpr', '.krrr', 'kkrpr', '..krr', '..kkk'],
];

// A beer mug that falls from the tavern's shelves and rafters, 10x10: a foam head,
// glass glints and a handle.
const MUG = [
  '.wwwwww...',
  'wwlwwwww..',
  'kwwwwwwkkk',
  'kywyyyyk.k',
  'kywyyoyk.k',
  'kyyyyyyk.k',
  'kywyyyykkk',
  'kyyyoyyk..',
  'kyyyyyyk..',
  '.kkkkkk...',
];

// A leafy branch that falls from the forest canopy, 20x11.
const BRANCH = [
  '.............kk.....',
  '..kk........kggk....',
  '.kggk..kk..kgGgk....',
  '.kgGkkknnkkkkgk.kkk.',
  '..kknnnnnnnnnkkkgggk',
  'kkknNNNnnnnnnnnnkGgk',
  'kNNkkkkNNNNNnnnnnkk.',
  '.kk....kkkkkNNNnnk..',
  '...........kgkkkk...',
  '..........kggk......',
  '...........kk.......',
];

// The Hive's egg sac, built after mirror() below: a cluster of pale eggs on a purple
// base, and the broken husk left after it hatches or is shot.
const EGGS_HALF = [
  '.....kkk', '....kwww', '....kwwl', '.kkkkwll', 'kwwlkwll', 'kwylkwll',
  'kwllkwyl', 'kwllkwll', 'kwllkwll', 'kpllpkll', '.kpppppp', '..kkkkkk',
];
const HUSK_HALF = [
  '........', '........', '........', '........', '........', '........',
  '....k...', '.k.kwk..', 'kwkkwlk.', 'kpllpkkk', '.kpppppp', '..kkkkkk',
];

// ------------------------------------------------------------------ boss
// The Hive Queen is symmetric: each row is a left half mirrored onto itself.
const mirror = (half) => half.map((h) => h + [...h].reverse().join(''));
const QUEEN_BODY = [
  '........y..y.',
  '........yyyyy',
  '.......kkkkkk',
  '.....kkpppppp',
  '....kpprrpppp',
  '...kpprrrpppp',
  '..kpppppppppp',
  '..kppkkkppppp',
  '.kpppkyykpppp',
  '.kpppkyrkpppp',
  '.kppppkkppppp',
  '.kppppppppppp',
  '.kpppkwkwkwkw',
  '..kppkkkkkkkk',
  '..kpppppppppp',
  '...kkpppppppp',
  '.....kkkkkkkk',
];
const QUEEN = [
  mirror([...QUEEN_BODY, '....kDk..kDk.', '...kDk..kDk..', '...kk...kk...']),
  mirror([...QUEEN_BODY, '...kDk..kDk..', '....kDk..kDk.', '....kk...kk..']),
];
// Spore King (stage 2 boss): a fungal beetle under a spotted toadstool cap.
const SPORE_BODY = [
  '.......kkkkkk',
  '.....kkrrrrrr',
  '....krrwwrrrr',
  '...krrrwwrrrw',
  '..krrrrrrrrww',
  '.krrwwrrrrrrr',
  '.krrwwrrrrrrr',
  'krrrrrrrrrrrr',
  'kkkkkkkkkkkkk',
  '....kllllllll',
  '....kllkvvkll',
  '....kllkkkkll',
  '....kllllllll',
  '....klkwkwkwk',
  '.....kkkkkkkk',
];
// The face and legs are narrower than the cap, for a toadstool silhouette.
const SPORE = [
  mirror([...SPORE_BODY, '.....kDk.kDk.', '....kDk.kDk..', '....kk...kk..']),
  mirror([...SPORE_BODY, '....kDk.kDk..', '.....kDk.kDk.', '.....kk...kk.']),
];
// Enraged: the cap burns orange and the eyes glow red.
const SPORE_RAGE = SPORE.map((f) => f.map((row) => row.replace(/r/g, 'o').replace(/v/g, 'r')));

const SPITTER = [
  mirror([...SPITTER_BODY, '..kDk', '.k..k']),
  mirror([...SPITTER_BODY, '.kDk.', 'k...k']),
];
// Spider Matriarch (stage 3 boss): a huge purple spider with a red hourglass on
// her back, eight legs, a row of orange eyes and white fangs.
const MATRIARCH_HALF = [
  '..k......kkkk',
  '.kDk...kkpppp',
  'kD.kk.kpppppp',
  'k...kkpppprrr',
  '...kDkppppppr',
  '..kD.kpppprrr',
  '.kD..kppppppp',
  'kD...kkpppppp',
  'k..kkDkkppppp',
  '..kD..kkkkkkk',
  '.kD..kDDDDDDD',
  'kD..kDDoDoDDD',
  'k..kDkDDDDDDD',
  '..kD.kDDDDkwk',
  '.kD...kkkkkwk',
  '.k.........kk',
];
// The second frame shifts the legs (the outer five columns) down a row, so they scuttle.
const MATRIARCH = [
  mirror(MATRIARCH_HALF),
  mirror(MATRIARCH_HALF.map((row, i) => (i ? MATRIARCH_HALF[i - 1] : '.....').slice(0, 5) + row.slice(5))),
];
// Enraged: the hourglass glows yellow and her body turns blood red.
const MATRIARCH_RAGE = MATRIARCH.map((f) => f.map((row) => row.replace(/r/g, 'y').replace(/p/g, 'r')));

// King Crab (stage 4 boss): a huge crowned crab with its claws raised. The
// second frame closes the claws and steps the legs.
const KING_CRAB_HALF = [
  '.kkk.......ky',
  'koook....kkyy',
  'kokkok..kwkyy',
  'kok..ok.kkkkk',
  'kook.okkkoooo',
  '.koookkoooooo',
  '..kkkoooorooo',
  '....kooooooyo',
  '...koryoooooo',
  '..kkooooookkk',
  '.k.koooooooww',
  'k.k.kkkkkkkkk',
  '.k.k.k.k.....',
  'k.k.k.k......',
];
const KING_CRAB = [
  mirror(KING_CRAB_HALF),
  mirror(KING_CRAB_HALF.map((row, i) => (i === 3 ? 'kooook.kkkkkk' : i === 12 ? 'k.k.k.k......' : i === 13 ? '.k.k.k.k.....' : row))),
];
// Enraged: the shell glows red and its spots turn orange.
const KING_CRAB_RAGE = KING_CRAB.map((f) => f.map((row) => row.replace(/o/g, '#').replace(/r/g, 'o').replace(/#/g, 'r')));

// The Brewmaster (the Tavern's boss): a great wine-red stag beetle with a keg
// strapped to its back, hoops and staves showing. Its legs shuffle between frames.
const BREWER_HALF = [
  'kk...........',
  'kpk..........',
  '.kpk.....kkkk',
  '..kpk..kkpppp',
  '..kppkkpprppp',
  '...kkppwrpppp',
  '....kpppppppp',
  '...kkkkkkkkkk',
  'k.kpkllllllll',
  '.kkpknNnNnNnN',
  'k.kpknNnNnNnN',
  '.kkpkllllllll',
  'k.kpknNnNnNnN',
  '.kkpknNnNnNnN',
  'k.kpkllllllll',
  '..kppkkkkkkkk',
  '...kkpppppppp',
  '.....kkkkkkkk',
];
const BREWER = [
  mirror(BREWER_HALF),
  mirror(BREWER_HALF.map((row, i) => (i >= 8 && i <= 14 ? (row[0] === 'k' ? '.k' : 'k.') + row.slice(2) : row))),
];
// Enraged: the shell glows red and its eyes and markings turn orange.
const BREWER_RAGE = BREWER.map((f) => f.map((row) => row.replace(/r/g, 'o').replace(/p/g, 'r')));

const MOTH = MOTH_HALF.map(mirror);
const MANTIS = [
  mirror([...MANTIS_HALF, '..kD.k', '.kk..k']),
  mirror([...MANTIS_HALF, '.kD..k', '.k...k']),
];
// Enraged: purple shell turns red and the red markings turn orange.
const QUEEN_RAGE = QUEEN.map((f) => f.map((row) => row.replace(/r/g, 'o').replace(/p/g, 'r')));

// -------------------------------------------------------------------- ui
const HEART = [
  '.kk.kk.',
  'krrkrrk',
  'krrrrrk',
  '.krrrk.',
  '..krk..',
  '...k...',
];

// --------------------------------------------------------------- pickups
// A 9x9 round orb: '#' is filled from a 7x7 icon, whose '.' takes the base colour.
const ORB_MASK = [
  '..kkkkk..',
  '.k#####k.',
  'k#######k',
  'k#######k',
  'k#######k',
  'k#######k',
  'k#######k',
  '.k#####k.',
  '..kkkkk..',
];

function makeOrb(base, icon) {
  return makeSprite(ORB_MASK.map((row, y) =>
    row.replace(/#/g, (m, x) => {
      const ch = icon[y - 1][x - 1];
      return ch === '.' ? base : ch;
    })));
}

const ICON_HEAL = [
  '.......',
  '...w...',
  '...w...',
  '.wwwww.',
  '...w...',
  '...w...',
  '.......',
];
const ICON_RAPID = [
  '.......',
  '....rr.',
  '...rr..',
  '..rrrr.',
  '...rr..',
  '..rr...',
  '.......',
];
const ICON_SPREAD = [
  '.......',
  '....ww.',
  '..w....',
  '.w.www.',
  '..w....',
  '....ww.',
  '.......',
];
const ICON_SPEED = [
  '.......',
  '.......',
  '..w..w.',
  '...w..w',
  '..w..w.',
  '.......',
  '.......',
];

// Ability icons for the HUD, 11x9.
const ICON_DASH = [
  '...........',
  '.kk..kk....',
  '.kvk.kvk...',
  '..kvk.kvk..',
  '...kwk.kwk.',
  '..kvk.kvk..',
  '.kvk.kvk...',
  '.kk..kk....',
  '...........',
];

const ICON_ULT = [
  '.....k.....',
  '...kkykk...',
  '..k..y..k..',
  '.k...y...k.',
  'kyyyywyyyyk',
  '.k...y...k.',
  '..k..y..k..',
  '...kkykk...',
  '.....k.....',
];

const ICON_GRENADE = [
  '....kkk....',
  '...kdlk.k..',
  '..kkkkkkdk.',
  '.kgggggk...',
  'kgwgGgGgk..',
  'kggGgGggk..',
  'kgGgGgGgk..',
  '.kgggggk...',
  '..kkkkk....',
];

const ICON_ROCKET = [
  '...........',
  '..kk.......',
  '..kdkkkkkk.',
  'ky.klllllrk',
  'oyokllllrrk',
  'ky.klllllrk',
  '..kdkkkkkk.',
  '..kk.......',
  '...........',
];

// The Swordsman's skill and ultimate, 11x9: a flying crescent, and a storm of blades.
const ICON_SLASH = [
  '..kkk......',
  '...kvvk....',
  '.....kvk...',
  '......kwk..',
  '......kwk..',
  '......kwk..',
  '.....kvk...',
  '...kvvk....',
  '..kkk......',
];

const ICON_SHADOW = [
  '.k...k...k.',
  '..kp.p.pk..',
  '...kpwpk...',
  '.kppkkkppk.',
  'kpwpk.kpwpk',
  '.kppkkkppk.',
  '...kpwpk...',
  '..kp.p.pk..',
  '.k...k...k.',
];

// Gem: a cut cyan crystal whose glint slides down its face.
const GEM = [
  ['...k...', '..kwk..', '.kwvBk.', 'kvvvBBk', '.kvBBk.', '..kBk..', '...k...'],
  ['...k...', '..kvk..', '.kvwBk.', 'kvvvBBk', '.kvBBk.', '..kBk..', '...k...'],
  ['...k...', '..kvk..', '.kvvBk.', 'kvvwBBk', '.kvBBk.', '..kBk..', '...k...'],
  ['...k...', '..kvk..', '.kvvBk.', 'kvvvBBk', '.kvwBk.', '..kBk..', '...k...'],
];

// Pets, two wing-beat frames each, facing right.
// Firefly: a small bug with a glowing tail.
const FIREFLY = [
  ['l.....l', 'wl...lw', '.lkkkl.', '..kvk..', '..oyo..', '..yyy..', '...y...'],
  ['.......', '.......', 'llkkkll', 'wlkvklw', '..oyo..', '..yyy..', '...y...'],
];
// Reaper moth: dark wings with red eyespots round a skull face.
const REAPER = [
  ['kk.....kk', 'kpk...kpk', 'prpkwkprp', 'pppwkwppp', '.ppkwkpp.', '..kdddk..', '...kdk...'],
  ['.........', '.........', 'kkkkwkkkk', 'prpwkwprp', 'pppkwkppp', 'kp.ddd.pk', '...kdk...'],
];

// Spark wasp: a striped wasp with cyan wings and a crackling stinger.
const WASP = [
  ['v.....v', 'wv...vw', '.vkkkv.', '.kykyk.', '.kkykk.', '..yky..', '...w...'],
  ['.......', '.......', 'vvkkkvv', 'wvkykvw', '.kkykk.', '..yky..', '...v...'],
];
// Medic ladybug: a red shell with a white cross, its wings flicking out.
const LADYBUG = [
  ['..k.k..', '..kkk..', '.krwrk.', 'krwwwrk', 'krkwkrk', '.krrrk.', '..kkk..'],
  ['..k.k..', 'l.kkk.l', 'lkrwrkl', 'krwwwrk', 'krkwkrk', '.krrrk.', '..kkk..'],
];

// A wooden barrel with metal bands, 10x11.
const BARREL = [
  '..kkkkkk..',
  '.kdllllddk',
  'koyoooorrk',
  'kdldddddDk',
  'koyoooorrk',
  'koyoooorrk',
  'koyoooorrk',
  'kdldddddDk',
  'koyoooorrk',
  '.kdddddDk.',
  '..kkkkkk..',
];

// Spinning coin: face-on, turning, edge-on, turning back.
const COIN = [
  ['.kkk.', 'kywyk', 'kyyyk', 'kyyok', '.kkk.'],
  ['.kk.', 'kwyk', 'kyyk', 'kyok', '.kk.'],
  ['.k.', 'kyk', 'kyk', 'kok', '.k.'],
  ['.kk.', 'kwyk', 'kyyk', 'kyok', '.kk.'],
];

// ---------------------------------------------------------------- hideout sellers
// 14x18, drawn standing behind their counters, which hide the lower rows.
// The top 9 rows are each seller's face in their panel's header.
const GUNSMITH = [
  '....kkkkkk....',
  '...kDDDDDDk...',
  '..kDDDDDDDDk..',
  '.kkkkkkkkkkkk.',
  '..kssssssssk..',
  '..kskssssksk..',
  '..kssssssssk..',
  '..kNnnSSnnNk..',
  '..kNnnnnnnNk..',
  '...kNnnnnNk...',
  '.kkkkNNNNkkkk.',
  'kdddyddddddddk',
  'kddddydddddddk',
  'kdddddyddddddk',
  'kddddddydddddk',
  'kdddddddyddddk',
  'kDDDDDDDDyDDDk',
  'kkkkkkkkkkkkkk',
];
// The tavern's people, 14x18 like the sellers (cut off at the counter): the
// storyteller, an old bartender with a white beard and an apron, and the banker,
// with a green visor, spectacles, a purple waistcoat and a gold watch chain. TALK
// gives each a second frame with the mouth open.
const TALK = (rows, row, open) => [rows, rows.map((r, i) => (i === row ? open : r))];
const STORYTELLER = [
  '....kkkkkk....',
  '...kssssssk...',
  '..kssssssssk..',
  '.kwksssssskwk.',
  '.kwkskssksswk.',
  '.kwwssssssswk.',
  '..kwwwSSwwwk..', // the mouth (TALK opens it)
  '..kwwwwwwwwk..',
  '...kwwwwwwk...',
  '.kkkkwwwwkkkk.',
  'knnnkkwwkknnnk',
  'knnkllllllknnk',
  'knnkllllllknnk',
  'knnkllyylllknk',
  'kssklllllllkss',
  'kkkklllllllkkk',
  'kkkkllllllkkkk',
  'kkkkkkkkkkkkkk',
];
const BANKER = [
  '....kkkkkk....',
  '...kNNNNNNk...',
  '.kkggggggggkk.',
  'kGGGGGGGGGGGGk',
  '..kssssssssk..',
  '..kkkkskkkkk..',
  '..kwkssskwkk..',
  '..kkkssssskk..',
  '...kssSSssk...', // the mouth (TALK opens it)
  '....kkkkkk....',
  '.kkkkwwwwkkkk.',
  'kpppkwrrwkpppk',
  'kpppkwrrwkpppk',
  'kppppkwwkppppk',
  'kpyyyyppppyppk',
  'kpppppypppyppk',
  'kpppppyyyyyppk',
  'kkkkkkkkkkkkkk',
];
// The armory's trainer, a scarred drill sergeant, standing: 14x24.
const TRAINER = [
  '....kkkkkk....',
  '...kDDDDDDk...',
  '..kDssssssDk..',
  '..kskssssksk..',
  '..kssrsssssk..',
  '..kssSSSSssk..',
  '...kssssssk...',
  '..kkksssskkk..',
  '.kssGGGGGGssk.',
  'kssGggggggGssk',
  'kssGggggggGssk',
  'kssGggggggGssk',
  'kssGggggggGssk',
  '.kkGGGGGGGGkk.',
  '..kyyykyyyyk..',
  '..kDDDDDDDDk..',
  '..kDDDDDDDDk..',
  '..kDDDkkDDDk..',
  '..kDDDkkDDDk..',
  '..kDDDkkDDDk..',
  '..kDDDkkDDDk..',
  '..kNNNkkNNNk..',
  '.kNNNNkkNNNNk.',
  '.kkkkkkkkkkkk.',
];
// The tavern folk, 14x16 like the heroes and facing right: a 12-row body (two
// frames, the second with the mouth open) over legs, standing (FOLK_LEGS: still and
// two strides) or seated (FOLK_SEATED). Every body comes from one template: H is the
// hair, A the hat, C the clothes and c their shade; a look picks them, a hat shape,
// and a beard (in E, the hair's colour unless set), an apron, a feather, a stripe
// across the chest, a hunter's visor or a hood's shadow with glowing eyes.
const FOLK_HATS = {
  none: ['.....kkkkk....', '....kHHHHHk...', '...kHHHHHHHk..'],
  cap: ['.....kkkkk....', '....kAAAAAk...', '...kAAAAAAAkkk'],
  hood: ['....kkkkkk....', '...kAAAAAAk...', '..kAAAAAAAAk..'],
  wide: ['....kkkkkk....', '...kAAAAAAk...', '.kkAAAAAAAAkkk'],
  chef: ['...kkkkkkk....', '...kwwwwwwk...', '...kkkkkkkkk..'],
  bald: ['..............', '.....kkkkk....', '....kHHHHHk...'],
};
function folkBody(o) {
  const hat = FOLK_HATS[o.hat || 'none'].slice();
  if (o.feather) hat[0] = '.yy' + hat[0].slice(3);
  const frame = (talk) => {
    const rows = [
      ...hat,
      '...kHHssssssk.',
      '...kHsskssksk.',
      talk ? '...kHssssskSk.' : '...kHsssssSsk.',
      '....kksSSSkk..',
      '...kCCCCCCCk..',
      '..kCCCCCCCCck.',
      '..ksCCCCCCcsk.',
      '...kCCCCCCck..',
      '...kkkkkkkkk..',
    ];
    if (o.beard) {
      rows[5] = talk ? '...kHsssEkEEk.' : '...kHsssEEEEk.';
      rows[6] = '....kEEEEEEk..';
    }
    if (o.visor) {
      rows[3] = '...kAAkkkkkkk.';
      rows[4] = '...kAAkvvvwvk.';
      rows[5] = talk ? '...kAAksssksk.' : '...kAAksssssk.';
      rows[6] = '....kkkSSSkk..';
    }
    if (o.shadow) {
      rows[3] = '..kAAkkkkkkkk.';
      rows[4] = '..kAkkkykkykk.';
      rows[5] = '..kAAkkkkkkkk.';
      rows[6] = '...kAAkkkkkk..';
    }
    if (o.stripe) rows[9] = '..ks' + o.stripe.repeat(7) + 'sk.';
    if (o.apron) {
      rows[8] = '..kCCwwwwwwck.';
      rows[9] = '..kswwwwwwwsk.';
      rows[10] = '...kwwwwwwwk..';
    }
    const map = { H: o.H || 'N', A: o.A || o.H || 'N', C: o.C, c: o.c, E: o.E || o.H || 'N' };
    return rows.map((r) => r.replace(/[HACcE]/g, (ch) => map[ch]));
  };
  return [frame(false), frame(true)];
}
const FOLK = {
  bard: folkBody({ hat: 'wide', A: 'r', H: 'n', C: 'g', c: 'G', feather: true }),
  cook: folkBody({ hat: 'chef', H: 'N', C: 'w', c: 'l', beard: true }),
  darts: folkBody({ hat: 'cap', A: 'b', H: 'y', C: 'o', c: 'r' }),
  cards1: folkBody({ hat: 'bald', H: 's', C: 'p', c: 'D', beard: true }),
  cards2: folkBody({ hat: 'hood', A: 'd', C: 'd', c: 'D' }),
  arm1: folkBody({ H: 'o', C: 'r', c: 'p', beard: true }),
  arm2: folkBody({ H: 'D', C: 'B', c: 'b' }),
  loft1: folkBody({ H: 'y', C: 'b', c: 'D', apron: true }),
  loft2: folkBody({ hat: 'wide', A: 'N', H: 'l', C: 'n', c: 'N' }),
  loft3: folkBody({ H: 'r', C: 'y', c: 'n' }),
  // The armory: the captain at his war table, the marksman on the range and the two sparrers.
  captain: folkBody({ hat: 'cap', A: 'r', H: 'l', E: 'l', beard: true, C: 'r', c: 'p' }),
  shooter: folkBody({ hat: 'hood', A: 'n', C: 'n', c: 'N', visor: true }),
  spar1: folkBody({ H: 'N', C: 'w', c: 'l' }),
  spar2: folkBody({ hat: 'bald', H: 's', C: 'b', c: 'D' }),
};
// The regulars at the tables (and the hunter at the bar): bug hunters in helmets
// with visors, in their own armour colours, and the locals: a farmer in a straw hat,
// an old sailor and a hooded stranger with glowing eyes.
const HUNTER = (a, sh) => folkBody({ hat: 'hood', A: a, C: a, c: sh, visor: true });
const PATRONS = {
  green: HUNTER('g', 'G'),
  orange: HUNTER('o', 'r'),
  blue: HUNTER('B', 'b'),
  red: HUNTER('r', 'p'),
  purple: HUNTER('p', 'D'),
  yellow: HUNTER('y', 'n'),
  grey: HUNTER('l', 'd'),
  brown: HUNTER('n', 'N'),
  teal: HUNTER('v', 'G'),
  farmer: folkBody({ hat: 'wide', A: 'y', H: 'n', C: 'b', c: 'D' }),
  sailor: folkBody({ hat: 'cap', A: 'b', H: 'l', E: 'w', beard: true, C: 'w', c: 'l', stripe: 'b' }),
  stranger: folkBody({ hat: 'hood', A: 'p', C: 'p', c: 'D', shadow: true }),
};
// The server: red hair, an orange bodice under a white apron, and a red skirt
// over her own legs (FOLK_SKIRT: still and two strides).
const SERVER = folkBody({ H: 'r', C: 'o', c: 'r', apron: true });
const FOLK_SKIRT = [
  ['....krrrrrk...', '...krrrrrrrk..', '....kDk.kDk...', '....kkk.kkk...'],
  ['....krrrrrk...', '...krrrrrrrk..', '...kDk...kDk..', '...kkk...kkk..'],
  ['....krrrrrk...', '...krrrrrrrk..', '.....kDkDk....', '.....kkkkk....'],
];
const FOLK_LEGS = [
  ['.....kDkkDk...', '.....kDkkDk...', '.....knnkknnk.', '.....kkkkkkkk.'],
  ['....kDk..kDk..', '...kDk....kDk.', '...knnk...knnk', '...kkkk...kkkk'],
  ['.....kDkkDk...', '......kDDk....', '.....knnnnk...', '.....kkkkkk...'],
];
const FOLK_SEATED = ['....kDDDDDDk..', '....kkkkkkDk..', '.........kkk..'];

// A dog asleep on the tavern's rug, 15x7, two frames: its tail thumps.
const DOG = [
  [
    '...............',
    '....kkkkkk.kk..',
    '...knnnnnnkknk.',
    '.kknnnnnnnnnnnk',
    'knnnnnnnnnnnNNk',
    'kNnnnnnnnnnNNk.',
    '.kkkkkkkkkkkk..',
  ],
  [
    '...............',
    '....kkkkkk.kk..',
    '...knnnnnnkknk.',
    '..knnnnnnnnnnnk',
    '.knnnnnnnnnnNNk',
    'kNnnnnnnnnnNNk.',
    'k.kkkkkkkkkkk..',
  ],
];
const TINKERER = [
  '....kkkkkk....',
  '...koooooook..',
  '..kkkkkkkkkk..',
  '..kvwkookwvk..',
  '..kkkkkkkkkk..',
  '..kssssssssk..',
  '..kssssssssk..',
  '..ksssrrsssk..',
  '...kssssssk...',
  '....kkkkkk....',
  '.kkbbkkkkbbkk.',
  'kbbknnnnnnkbbk',
  'kbbknnnnnnkbbk',
  'kbbknnlnnnkbbk',
  'kbbknnlnnnkbbk',
  'kssknnnnnnkssk',
  'kkkknNNNNnkkkk',
  'kkkkkkkkkkkkkk',
];
const KEEPER = [
  '.....kkkk.....',
  '...kkppppkk...',
  '..kppppppppk..',
  '.kppkkkkkkppk.',
  '.kpkSSSSSSkpk.',
  '.kpkSySSySkpk.',
  '.kpkSSSSSSkpk.',
  '.kpkkSSSSkkpk.',
  '.kppkkkkkkppk.',
  'kppppppppppppk',
  'kpGGGGGGGGGGpk',
  'kpGgGGGGGGgGpk',
  'kpGgGGGGGGgGpk',
  'kpGGGGGGGGGGpk',
  'kSSGGGGGGGGSSk',
  'kpGGGGyGGGGGpk',
  'kpGGGGGGGGGGpk',
  'kkkkkkkkkkkkkk',
];

// ---------------------------------------------------------------- boss trophies
// 9x9, one per boss, standing on the bottom row of the hideout's trophy case.
const TROPHIES = {
  queen: ['.........', '.........', 'y...y...y', 'yy.yyy.yy', 'yyyyyyyyy', 'yryyvyyry', 'yyyyyyyyy', 'ooooooooo', '.........'],
  spore: ['..rrrrr..', '.rrwrrrr.', 'rrrrrwrrr', 'rwrrrrrwr', 'rrrrrrrrr', '.ppppppp.', '...lll...', '...lll...', '..lllll..'],
  matriarch: ['..wwwww..', '..wwwwl..', '...wwwl..', '...wwl...', '....wl...', '....wl...', '...wl....', '...r.....', '.........'],
  kingcrab: ['.o.....o.', 'oro...oro', 'orro.orro', '.orrorro.', '..orrro..', '...ooo...', '...rrr...', '..rrrrr..', '.........'],
  brewer: ['....n....', '....n....', '....n....', '..yyyyy..', 'yyyyyyyy.', 'yoyyyyyy.', '......yy.', '......yo.', '.........'],
};

const SPR = {
  coin: COIN.map((f) => makeSprite(f)),
  barrel: makeSprite(BARREL),
  branch: makeSprite(BRANCH),
  mug: makeSprite(MUG),
  eggs: makeSprite(mirror(EGGS_HALF)),
  eggsHit: makeSprite(mirror(EGGS_HALF), PAL.w),
  husk: makeSprite(mirror(HUSK_HALF)),
  firefly: FIREFLY.map((f) => makeSprite(f)),
  reaper: REAPER.map((f) => makeSprite(f)),
  wasp: WASP.map((f) => makeSprite(f)),
  ladybug: LADYBUG.map((f) => makeSprite(f)),
  gunsmith: makeSprite(GUNSMITH),
  tinkerer: makeSprite(TINKERER),
  keeper: makeSprite(KEEPER),
  storyteller: TALK(STORYTELLER, 6, '..kwwwkkwwwk..').map((f) => makeSprite(f)),
  banker: TALK(BANKER, 8, '...ksskkssk...').map((f) => makeSprite(f)),
  dog: DOG.map((f) => makeSprite(f)),
  trainer: makeSprite(TRAINER),
  patrons: Object.fromEntries(Object.entries(PATRONS).map(([k, f]) => [k, f.map((rows) => makeSprite(rows))])),
  server: SERVER.map((rows) => makeSprite(rows)),
  folkSkirt: FOLK_SKIRT.map((rows) => makeSprite(rows)),
  folk: Object.fromEntries(Object.entries(FOLK).map(([k, f]) => [k, f.map((rows) => makeSprite(rows))])),
  folkLegs: FOLK_LEGS.map((rows) => makeSprite(rows)),
  folkSeated: makeSprite(FOLK_SEATED),
  trophies: Object.fromEntries(Object.entries(TROPHIES).map(([k, rows]) => [k, makeSprite(rows)])),
  barrelHit: makeSprite(BARREL, PAL.w),
  gem: GEM.map((f) => makeSprite(f)),
  orbHeal: makeOrb('g', ICON_HEAL),
  orbRapid: makeOrb('y', ICON_RAPID),
  orbSpread: makeOrb('p', ICON_SPREAD),
  orbSpeed: makeOrb('B', ICON_SPEED),
  // Each hero's frames, plus solid copies: cyan for the dash's afterimages and
  // violet for the Swordsman's Shadow Storm.
  heroes: Object.fromEntries(Object.entries(HERO_LOOKS).map(([k, h]) => {
    const set = (solid) => ({ body: h.body.map((f) => makeSprite(f, solid)), legs: h.legs.map((f) => makeSprite(f, solid)) });
    return [k, { ...set(), ghost: set(PAL.v), shadow: set('#c46ae0') }];
  })),
  iconDash: makeSprite(ICON_DASH),
  iconUlt: makeSprite(ICON_ULT),
  iconGrenade: makeSprite(ICON_GRENADE),
  iconRocket: makeSprite(ICON_ROCKET),
  iconSlash: makeSprite(ICON_SLASH),
  iconShadow: makeSprite(ICON_SHADOW),
  grenade: makeSprite(GRENADE),
  gun: makeSprite(GUN),
  smg: makeSprite(SMG),
  shotgun: makeSprite(SHOTGUN),
  railgun: makeSprite(RAILGUN),
  launcher: makeSprite(LAUNCHER),
  sword: makeSprite(SWORD),
  hmg: makeSprite(HMG),
  flamer: makeSprite(FLAMER),
  grunt: makeEnemy(GRUNT),
  runner: makeEnemy(RUNNER),
  brute: makeEnemy(BRUTE),
  spitter: makeEnemy(SPITTER),
  hopper: makeEnemy(HOPPER),
  bloater: makeEnemy(BLOATER),
  spiderling: makeEnemy(SPIDERLING),
  beetle: makeEnemy(BEETLE),
  moth: makeEnemy(MOTH),
  mantis: makeEnemy(MANTIS),
  crab: makeEnemy(CRAB_HALF.map(mirror)),
  ant: makeEnemy(ANT_HALF.map(mirror)),
  worm: makeEnemy(WORM_HALF.map(mirror)),
  jelly: makeEnemy(JELLY_HALF.map(mirror)),
  roach: makeEnemy(ROACH_HALF.map(mirror)),
  barfly: makeEnemy(BARFLY_HALF.map(mirror)),
  slug: makeEnemy(SLUG_HALF.map(mirror)),
  weevil: makeEnemy(WEEVIL_HALF.map(mirror)),
  queen: makeEnemy(QUEEN),
  queenRage: makeEnemy(QUEEN_RAGE),
  spore: makeEnemy(SPORE),
  sporeRage: makeEnemy(SPORE_RAGE),
  matriarch: makeEnemy(MATRIARCH),
  matriarchRage: makeEnemy(MATRIARCH_RAGE),
  kingCrab: makeEnemy(KING_CRAB),
  kingCrabRage: makeEnemy(KING_CRAB_RAGE),
  brewer: makeEnemy(BREWER),
  brewerRage: makeEnemy(BREWER_RAGE),
  heart: makeSprite(HEART),
  heartEmpty: makeSprite(HEART.map((r) => r.replace(/r/g, 'D'))),
};

// ------------------------------------------------------------ 3x5 font
const FONT = {
  A: '010101111101101', B: '110101110101110', C: '011100100100011',
  D: '110101101101110', E: '111100110100111', F: '111100110100100',
  G: '011100101101011', H: '101101111101101', I: '111010010010111',
  J: '001001001101010', K: '101101110101101', L: '100100100100111',
  M: '101111111101101', N: '110101101101101', O: '010101101101010',
  P: '110101110100100', Q: '010101101110011', R: '110101110101101',
  S: '011100010001110', T: '111010010010010', U: '101101101101111',
  V: '101101101101010', W: '101101111111101', X: '101101010101101',
  Y: '101101010010010', Z: '111001010100111',
  0: '111101101101111', 1: '010110010010111', 2: '110001010100111',
  3: '110001010001110', 4: '101101111001001', 5: '111100110001110',
  6: '011100111101111', 7: '111001010010010', 8: '111101111101111',
  9: '111101111001110',
  ':': '000010000010000', '-': '000000111000000', '!': '010010010000010',
  '.': '000000000000010', '/': '001001010100100', '+': '000010111010000',
  '<': '001010100010001', '>': '100010001010100',
  '%': '101001010100101',
};

// The same characters as smooth strokes, for a context with `hd` set (the interface
// layer, gfx.js): lines through points on the 3x5 grid, 'z' closing one and '|'
// starting the next. They keep FONT's cells, so text measures the same either way.
const ROUND = '.6 0 1.4 0 2 .6 2 3.4 1.4 4 .6 4 0 3.4 0 .6 z';
const STROKES = {
  A: '0 4 0 .9 .8 0 1.2 0 2 .9 2 4|0 2.5 2 2.5', B: '1.4 1.9 0 1.9 0 0 1.3 0 1.9 .5 1.9 1.4 1.4 1.9 2 2.5 2 3.4 1.4 4 0 4 0 1.9',
  C: '2 .7 1.4 0 .6 0 0 .6 0 3.4 .6 4 1.4 4 2 3.3', D: '0 0 1.2 0 2 .8 2 3.2 1.2 4 0 4 z', E: '2 0 0 0 0 4 2 4|0 1.9 1.6 1.9',
  F: '2 0 0 0 0 4|0 1.9 1.6 1.9', G: '2 .7 1.4 0 .6 0 0 .6 0 3.4 .6 4 1.4 4 2 3.4 2 2.1 1.2 2.1', H: '0 0 0 4|2 0 2 4|0 2 2 2',
  I: '1 0 1 4|.3 0 1.7 0|.3 4 1.7 4', J: '2 0 2 3.4 1.4 4 .6 4 0 3.4', K: '0 0 0 4|2 0 0 2.3|.7 1.7 2 4', L: '0 0 0 4 2 4',
  M: '0 4 0 0 1 1.8 2 0 2 4', N: '0 4 0 0 2 4 2 0', O: ROUND, P: '0 4 0 0 1.4 0 2 .6 2 1.6 1.4 2.2 0 2.2', Q: ROUND + '|1.2 2.9 2.2 4.3',
  R: '0 4 0 0 1.4 0 2 .6 2 1.6 1.4 2.2 0 2.2|1 2.2 2 4', S: '2 .6 1.4 0 .6 0 0 .5 0 1.4 .5 1.9 1.5 2.1 2 2.6 2 3.5 1.4 4 .6 4 0 3.4',
  T: '0 0 2 0|1 0 1 4', U: '0 0 0 3.4 .6 4 1.4 4 2 3.4 2 0', V: '0 0 1 4 2 0', W: '0 0 .4 4 1 1.9 1.6 4 2 0', X: '0 0 2 4|2 0 0 4',
  Y: '0 0 1 2 2 0|1 2 1 4', Z: '0 0 2 0 0 4 2 4',
  0: ROUND + '|1 1.8 1 2.2', 1: '.3 .8 1 0 1 4|.3 4 1.7 4', 2: '0 .7 .6 0 1.4 0 2 .6 2 1.5 0 4 2 4',
  3: '0 .5 .6 0 1.4 0 2 .5 2 1.4 1.5 1.9 .8 1.9|1.5 1.9 2 2.5 2 3.4 1.4 4 .6 4 0 3.5', 4: '1.6 4 1.6 0 0 2.8 2.2 2.8',
  5: '1.9 0 .2 0 .1 1.7 1.3 1.6 2 2.2 2 3.3 1.3 4 .6 4 0 3.5', 6: '1.8 .3 1.3 0 .7 0 0 .8 0 3.4 .6 4 1.4 4 2 3.4 2 2.4 1.4 1.8 .6 1.8 0 2.4',
  7: '0 0 2 0 .8 4', 8: '.6 0 1.4 0 1.9 .5 1.9 1.4 1.4 1.9 .6 1.9 .1 1.4 .1 .5 z|.6 1.9 1.4 1.9 2 2.5 2 3.5 1.4 4 .6 4 0 3.5 0 2.5 z',
  9: '.2 3.7 .7 4 1.3 4 2 3.2 2 .6 1.4 0 .6 0 0 .6 0 1.6 .6 2.2 1.4 2.2 2 1.6',
  ':': '1 1.1 1 1.11|1 3 1 3.01', '-': '.4 2 1.6 2', '!': '1 0 1 2.5|1 3.9 1 3.91', '.': '1 3.9 1 3.91', '/': '1.8 0 .2 4', '+': '1 1 1 3|0 2 2 2',
  '<': '1.6 .6 .3 2 1.6 3.4', '>': '.4 .6 1.7 2 .4 3.4', '%': '1.9 .2 .1 3.8|.3 .5 .3 .51|1.7 3.5 1.7 3.51',
};
const strokePaths = {};
function strokeOf(ch) {
  if (strokePaths[ch]) return strokePaths[ch];
  const p = new Path2D();
  for (const line of STROKES[ch].split('|')) {
    const n = line.replace(' z', '').split(' ').map(Number);
    for (let i = 0; i < n.length; i += 2) p[i ? 'lineTo' : 'moveTo'](n[i] + 0.5, n[i + 1] + 0.5);
    if (line.endsWith('z')) p.closePath();
  }
  return (strokePaths[ch] = p);
}

// Mixes a #rrggbb toward another by k.
function mixHex(a, b, k) {
  const p = (h, i) => parseInt(h.slice(i, i + 2), 16);
  return '#' + [1, 3, 5].map((i) => Math.round(p(a, i) + (p(b, i) - p(a, i)) * k).toString(16).padStart(2, '0')).join('');
}

// A line of smooth text, drawn once and kept. shade: with a dark edge and a soft
// shadow, to read over anything. Big text shines from the top.
const TEXT_PAD = 2; // room round the text for its edge, in font cells
const textCache = new Map();
function hdText(str, color, scale, k, shade) {
  const key = str + '|' + color + '|' + scale + '|' + k + (shade ? '|s' : '');
  let c = textCache.get(key);
  if (c) return c;
  if (textCache.size > 700) for (const old of [...textCache.keys()].slice(0, 200)) textCache.delete(old);
  const s = scale * k;
  c = document.createElement('canvas');
  c.width = Math.ceil((str.length * 4 - 1 + TEXT_PAD * 2) * s);
  c.height = Math.ceil((5 + TEXT_PAD * 2) * s);
  const g = c.getContext('2d');
  g.lineCap = g.lineJoin = 'round';
  const pass = (dx, dy, width, style) => {
    g.strokeStyle = style;
    g.lineWidth = width;
    for (let i = 0; i < str.length; i++) {
      if (!STROKES[str[i]]) continue;
      g.setTransform(s, 0, 0, s, (TEXT_PAD + i * 4 + dx) * s, (TEXT_PAD + dy) * s);
      g.stroke(strokeOf(str[i]));
    }
  };
  if (shade) {
    pass(0.25, 0.6, 2, 'rgba(8,8,20,0.35)');
    pass(0, 0.2, 1.75, 'rgba(12,12,28,0.82)');
  }
  let fill = color;
  if (scale > 1 && color[0] === '#') {
    fill = g.createLinearGradient(0, 0, 0, 5);
    fill.addColorStop(0.1, mixHex(color, '#ffffff', 0.55));
    fill.addColorStop(0.5, color);
    fill.addColorStop(1, mixHex(color, '#4a1030', 0.28));
  }
  pass(0, 0, scale > 1 ? 0.95 : 0.82, fill);
  textCache.set(key, c);
  return c;
}

function textWidth(str, scale = 1) {
  return (str.length * 4 - 1) * scale;
}

// align: 'left' | 'center' | 'right' relative to x.
function drawText(ctx, str, x, y, color, scale = 1, align = 'left') {
  str = String(str).toUpperCase();
  const w = textWidth(str, scale);
  if (align === 'center') x -= w / 2;
  else if (align === 'right') x -= w;
  if (ctx.hd) {
    drawHdText(ctx, str, x, y, color, scale, false);
    return;
  }
  x = Math.round(x);
  y = Math.round(y);
  ctx.fillStyle = color;
  for (let i = 0; i < str.length; i++) {
    const glyph = FONT[str[i]];
    if (!glyph) continue;
    for (let p = 0; p < 15; p++) {
      if (glyph[p] === '1') {
        ctx.fillRect(x + (i * 4 + (p % 3)) * scale, y + Math.floor(p / 3) * scale, scale, scale);
      }
    }
  }
}

function drawHdText(ctx, str, x, y, color, scale, shade) {
  if (!str) return;
  const c = hdText(str, color, scale, ctx.hd, shade);
  const s = ctx.imageSmoothingEnabled;
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(c, x - TEXT_PAD * scale, y - TEXT_PAD * scale, c.width / ctx.hd, c.height / ctx.hd);
  ctx.imageSmoothingEnabled = s;
}

// Text with a drop shadow so it stays readable over the arena.
function drawTextShadow(ctx, str, x, y, color, scale = 1, align = 'left') {
  if (ctx.hd) {
    str = String(str).toUpperCase();
    const w = textWidth(str, scale);
    drawHdText(ctx, str, align === 'center' ? x - w / 2 : align === 'right' ? x - w : x, y, color, scale, true);
    return;
  }
  drawText(ctx, str, x + scale, y + scale, PAL.k, scale, align);
  drawText(ctx, str, x, y, color, scale, align);
}
