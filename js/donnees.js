"use strict";

/* =========================================================================
   DATA: heroes, cards, equipment, consumables, arenas (loci), enemies, bosses
   Real-time top-down arena seen in perspective. Each arena has its own size (20 to 24 tiles of 80 units
   wide, 12 to 14 deep): larger than the screen, a camera follows the heroes (see camera.js).
   ========================================================================= */
const SAVE_KEY = "arx_citharoedi_save_v1";
const VIEW_W = 960, VIEW_H = 544, STEP = 1 / 60;
const TILE = 80;
// The size of the current arena, set by setWorld() when a battle (or the title scene) starts
let WORLD_W = 960, WORLD_H = 560, COLS = 12, ROWS = 7;
const MAX_LEVEL = 20;
const VIS_MAX = 10;
const HAND_ACTION = 4, HAND_STRATEGY = 5;
const RESOL_TIME = 9;          // seconds of assault per turn in strategy mode
let REACTORS = [{ c: 0, r: 1 }, { c: 0, r: 5 }];
let GATES = [];                // enemy doors: { side: "E" | "N" | "S", c, r, x, y, name, flash }

const STAT_KEYS = ["maxHp", "atk", "def", "tech", "spd", "syn", "crit"];
const STAT_LABEL = { maxHp: "Vitalitas (PV)", atk: "Vis Bellica (ATK)", def: "Lorica (DEF)", tech: "Ingenium (TECH)", spd: "Celeritas (CAD)", syn: "Harmonia (SYN)", crit: "Fortuna (CRIT)" };
const STAT_HELP = {
  maxHp: "Points de vie du héros.",
  atk: "Dégâts du tir et des cartes Heroica.",
  def: "Réduit chaque coup reçu.",
  tech: "Puissance et vie des tourelles posées (+5 % par point).",
  spd: "Cadence de tir et vitesse de course.",
  syn: "Jauge de Furor et portée des liens Corpus Organicum.",
  crit: "Chance de coup critique (x1,75) et de butin."
};

/* ---------------------------------------------------------------- heroes */
const HERO_IDS = ["guillaumus", "emilius", "luigus", "marius"];
const HEROES = {
  guillaumus: {
    id: "guillaumus", name: "Guillaumus", epithet: "Praefectus Ballistae", col: "#e2e8f0", acc: "#22d3ee", hair: "#5a3b22",
    passive: "La première carte Turris jouée toutes les 10 secondes coûte 1 Vis de moins.",
    base: { maxHp: 110, atk: 14, def: 10, tech: 16, spd: 11, syn: 12, crit: 10 }
  },
  emilius: {
    id: "emilius", name: "Emilius", epithet: "Explorator Ignis", col: "#f97316", acc: "#facc15", hair: "#2a2a30",
    passive: "+20 % de critique et Motus Jetpack gratuit une fois toutes les 10 secondes. Esquive plus fréquente.",
    base: { maxHp: 95, atk: 18, def: 7, tech: 11, spd: 16, syn: 11, crit: 28 }
  },
  luigus: {
    id: "luigus", name: "Luigus", epithet: "Architectus Chordae", col: "#10b981", acc: "#a7f3d0", hair: "#3a2a18",
    passive: "Les liens Corpus Organicum s'étendent aussi aux cases en diagonale.",
    base: { maxHp: 100, atk: 12, def: 9, tech: 14, spd: 12, syn: 18, crit: 12 }
  },
  marius: {
    id: "marius", name: "Super Marius", epithet: "Vindex Gravitatis", col: "#ef4444", acc: "#3b82f6", hair: "#3a2a18",
    passive: "+25 PV et ses tirs repoussent les ennemis. Encaisse mieux les projectiles.",
    base: { maxHp: 135, atk: 17, def: 14, tech: 10, spd: 10, syn: 10, crit: 12 }
  }
};

/* ---------------------------------------------------------------- cards */
// cat: TURRIS (structures), MILES (allied soldier), STRATAGEMA (instant order), HEROICA (hero technique)
const CARD_IDS = ["ballista_gemina", "vallum_ferratum", "amplificator", "pyro_tormentum", "flammifera", "custos_legionis", "repulsio", "refectio", "surcharge", "motus_jetpack", "salve_laser"];
const CARDS = {
  ballista_gemina: { id: "ballista_gemina", name: "Ballista Gemina", cat: "TURRIS", tag: "ARTILLERY", cost: 2, dmg: 20, hp: 70, shots: 2, rate: 1.0, range: 400, price: 50,
    desc: "Tourelle à double canon. La poser sur une identique la fait monter de rang (I à III)." },
  vallum_ferratum: { id: "vallum_ferratum", name: "Vallum Ferratum", cat: "TURRIS", tag: "FRONT", cost: 1, dmg: 0, hp: 160, shots: 0, rate: 0, range: 0, price: 30,
    desc: "Rempart blindé : arrête les ennemis et forme le front d'un Organe Complet." },
  amplificator: { id: "amplificator", name: "Amplificator", cat: "TURRIS", tag: "SUPPORT", cost: 2, dmg: 9, hp: 70, shots: 1, rate: 1.4, range: 330, price: 45,
    desc: "Pylône harmonique : accélère les tourelles voisines de 25 % et nourrit le Furor." },
  pyro_tormentum: { id: "pyro_tormentum", name: "Pyro-Tormentum", cat: "TURRIS", tag: "ARTILLERY", cost: 3, dmg: 34, hp: 80, shots: 1, rate: 1.7, range: 430, splash: 76, price: 70,
    desc: "Canon à plasma lourd : dégâts de zone autour de la cible." },
  // Flamethrower: not a bullet but a cone of fire (dmg = damage per second to everything in the cone), plus a burn that keeps hurting. Unlocked by freeing an arena.
  flammifera: { id: "flammifera", name: "Flammifera Turris", cat: "TURRIS", tag: "ARTILLERY", cost: 3, dmg: 46, hp: 90, shots: 0, rate: 0, range: 190, flame: true, price: 80, unlock: "flammes",
    desc: "Tour lance-flammes : jet en cône à courte portée, brûle les ennemis (dégâts sur la durée). Entourée d'un rempart et d'un pylône, elle forme un Organe Complet. À débloquer en libérant une arène." },
  custos_legionis: { id: "custos_legionis", name: "Custos Legionis", cat: "MILES", tag: "FRONT", cost: 1, dmg: 17, hp: 60, shots: 0, rate: 0.75, range: 0, price: 35,
    desc: "Légionnaire mobile : charge l'ennemi le plus proche, frappe au corps à corps, ramasse le butin (25 s)." },
  repulsio: { id: "repulsio", name: "Repulsio Gravitatis", cat: "STRATAGEMA", cost: 1, dmg: 16, price: 40,
    desc: "Onde de choc devant le héros : projette les ennemis vers l'est. Dans la lave : 50 dégâts." },
  refectio: { id: "refectio", name: "Refectio et Lustratio", cat: "STRATAGEMA", cost: 1, dmg: 40, price: 40,
    desc: "Rend 40 de vie aux réacteurs et purifie toute Dissonantia." },
  surcharge: { id: "surcharge", name: "Surcharge Harmonique", cat: "STRATAGEMA", cost: 2, dmg: 20, price: 55,
    desc: "Toutes les tourelles tirent aussitôt une salve (double pour celles d'un Organe Complet)." },
  motus_jetpack: { id: "motus_jetpack", name: "Motus Jetpack", cat: "HEROICA", cost: 1, dmg: 26, price: 40,
    desc: "Le héros bondit sur la case visée, même par-dessus la lave, et frappe à l'arrivée." },
  salve_laser: { id: "salve_laser", name: "Fulmen Citharae", cat: "HEROICA", cost: 2, dmg: 46, price: 60,
    desc: "Rayon perforant sur toute la ligne de tir : brise l'armure des boss, +15 Furor." }
};
const CAT_COL = { TURRIS: "#38bdf8", MILES: "#34d399", STRATAGEMA: "#c084fc", HEROICA: "#fbbf24" };
const STARTER_DECK = ["ballista_gemina", "ballista_gemina", "vallum_ferratum", "vallum_ferratum", "amplificator", "pyro_tormentum", "custos_legionis", "repulsio", "refectio", "surcharge", "motus_jetpack", "salve_laser"];
const DECK_MAX = 20;
const FORGE_MAX = 3;

/* ---------------------------------------------------------------- equipment */
const SLOTS = ["weapon", "armor", "core", "acc1", "acc2"];
const SLOT_LABEL = { weapon: "Arme (Telum)", armor: "Armure (Lorica)", core: "Module de tourelle", acc1: "Ornamentum 1", acc2: "Ornamentum 2" };
const EQUIPMENT = [
  { id: "arma_lucis", name: "Arma Lucis (pistolet laser)", slot: "weapon", price: 0, bonus: { atk: 4, spd: 3 }, perk: "STANDARD", wt: "pistol", desc: "Tir rapide et fiable." },
  { id: "arbaleta_plasma", name: "Arbalète à plasma légionnaire", slot: "weapon", price: 110, bonus: { atk: 9, crit: 8 }, perk: "PIERCE", wt: "bow", desc: "Tir lent qui perce les carapaces et traverse les ennemis." },
  { id: "luth_canon", name: "Luth-Canon harmonique", slot: "weapon", price: 130, bonus: { atk: 6, syn: 6 }, perk: "LIFESTEAL_CORE", wt: "lute", desc: "Rafale de trois notes ; 25 % des dégâts soignent les réacteurs." },
  { id: "tunique_atelier", name: "Tunique d'atelier", slot: "armor", price: 0, bonus: { def: 2 }, perk: "NONE", desc: "Toile épaisse, sans prétention." },
  { id: "cuirasse_ignifuge", name: "Cuirasse ignifugée d'ouvrier", slot: "armor", price: 90, bonus: { def: 8, maxHp: 20 }, perk: "LAVA_IMMUNE", desc: "Immunité à la lave et à l'acide." },
  { id: "exo_jetpack", name: "Exosquelette à jetpack", slot: "armor", price: 120, bonus: { spd: 5, def: 4, crit: 5 }, perk: "JET_STEP", desc: "L'esquive survole la lave ; en Furor, un tir de plus." },
  { id: "noyau_simple", name: "Noyau de bronze", slot: "core", price: 0, bonus: { tech: 2 }, perk: "NONE", desc: "Module de base." },
  { id: "condensateur_bleu", name: "Condensateur bleu et or", slot: "core", price: 90, bonus: { tech: 6, maxHp: 10 }, perk: "TURRET_SHIELD", desc: "Chaque tourelle posée reçoit un bouclier de 25 PV." },
  { id: "engrenage_cadence", name: "Engrenage de cadence", slot: "core", price: 100, bonus: { tech: 4, spd: 4 }, perk: "RANK2_MULTISHOT", desc: "Les tourelles de rang II et III tirent une fois de plus." },
  { id: "anneau_aristote", name: "Anneau d'Aristote", slot: "acc", price: 70, bonus: { tech: 3, syn: 4 }, perk: "ARISTOTLE_VIS", desc: "Chaque Organe Complet formé rend 1 Vis (toutes les 10 s)." },
  { id: "plectre_or", name: "Plectre d'or du Barde", slot: "acc", price: 85, bonus: { syn: 5, crit: 6 }, perk: "RAMPAGE_DISCOUNT", desc: "Le Furor se déclenche à 80 au lieu de 100." },
  { id: "bourse_denarii", name: "Bourse de denarii bénite", slot: "acc", price: 80, bonus: { crit: 5, maxHp: 10 }, perk: "GOLD_GREED", desc: "+25 % de denarii gagnés." },
  { id: "boussole_centurion", name: "Boussole du Centurion", slot: "acc", price: 95, bonus: { def: 2, spd: 2 }, perk: "COMPASS", desc: "Les zones d'impact des boss s'affichent plus tôt." }
];
const EQUIP_BY_ID = {};
EQUIPMENT.forEach((e) => { EQUIP_BY_ID[e.id] = e; });
const START_EQUIP = {
  guillaumus: { weapon: "arma_lucis", armor: "tunique_atelier", core: "noyau_simple", acc1: null, acc2: null },
  emilius: { weapon: "arma_lucis", armor: "tunique_atelier", core: "noyau_simple", acc1: null, acc2: null },
  luigus: { weapon: "arma_lucis", armor: "tunique_atelier", core: "noyau_simple", acc1: null, acc2: null },
  marius: { weapon: "arma_lucis", armor: "tunique_atelier", core: "noyau_simple", acc1: null, acc2: null }
};

const CONSUMABLES = [
  { id: "amphore_huile", name: "Amphore d'huile sainte", short: "Huile", price: 35, desc: "Rend 30 % de la vie des réacteurs." },
  { id: "cartouche_ether", name: "Cartouche d'éther vert", short: "Éther", price: 40, desc: "Donne 3 Vis Organica tout de suite." },
  { id: "fiole_furor", name: "Fiole de Furor concentré", short: "Furor", price: 45, desc: "Remplit 50 points de la jauge de Furor." },
  { id: "bombe_meduse", name: "Bombe pétrifiante", short: "Pierre", price: 55, desc: "Pétrifie les ennemis 4 s ; ralentit les boss de moitié." },
  { id: "plume_phoenix", name: "Plume de phénix", short: "Plume", price: 60, desc: "Relève aussitôt un héros tombé, à pleine vie." }
];
const CONS_MAX = 3;

/* ---------------------------------------------------------------- enemies */
const ENEMIES = {
  parasite: { name: "Parasite", hp: 14, spd: 86, dmg: 5, r: 12, xp: 4, col: "#e0455a", coin: 0.4 },
  molosse: { name: "Molosse cybernétique", hp: 34, spd: 128, dmg: 9, r: 15, xp: 8, col: "#b0182e", coin: 0.45, bypass: true },
  inquisitor: { name: "Inquisiteur", hp: 60, spd: 46, dmg: 12, r: 15, xp: 14, col: "#6b5ba8", coin: 0.6, ranged: true, range: 290, rate: 2.3 },
  brute: { name: "Colosse de bruit", hp: 180, spd: 38, dmg: 26, r: 22, xp: 26, col: "#8a3b22", coin: 0.9, armor: 0.3, smash: true }
};

// boss moves: rain = telegraphed fireballs, sweep = two-row crushing wave, ring = radial salvo, aimed = fireballs at heroes,
// summon = minions, scramble = card costs scrambled, rift = a column of dissonance, leap = jump onto a structure
const BOSSES = {
  leviathan: { name: "LEVIATHAN RUBER", r: 62, spd: 30, armor: 0.5, col: "#d6323a", eye: "#facc15", moves: ["rain", "summon", "sweep", "rain", "ring"], tele: 1.3, gap: 3.2 },
  kassandrum: { name: "KASSANDRUM CACOPHONIA", r: 50, spd: 42, armor: 0.4, col: "#9a6bd6", eye: "#f9a8d4", moves: ["scramble", "ring", "aimed", "summon", "rain"], tele: 1.1, gap: 2.8 },
  crux: { name: "CRUX JOACHIMUS", r: 40, spd: 52, armor: 0.3, col: "#5b6ea8", eye: "#fde68a", moves: ["aimed", "summon", "rain", "aimed"], tele: 1.0, gap: 2.6 },
  hillardum: { name: "HILLARDUM", r: 38, spd: 60, armor: 0.3, col: "#7a4a9a", eye: "#a7f3d0", moves: ["summon", "aimed", "ring", "rift"], tele: 1.0, gap: 2.6 },
  massa: { name: "MASSA INFORMIS", r: 80, spd: 28, armor: 0.5, col: "#c4202f", eye: "#fde047", moves: ["rain", "sweep", "ring", "summon", "aimed", "rift", "scramble", "sweep", "rain"], tele: 0.95, gap: 2.0 },
  imperator: { name: "ARCHI-MASSA IMPERATOR", r: 70, spd: 34, armor: 0.55, col: "#2a2f5a", eye: "#f87171", moves: ["rain", "sweep", "ring", "summon", "scramble", "aimed", "rift"], tele: 1.0, gap: 2.3 }
};

/* ---------------------------------------------------------------- loci (arenas) */
const LOCI = [
  {
    id: "vulcanus", name: "Forges de Vulcanus", sub: "Fosse de lave centrale, surchauffe", boss: ["leviathan"], bossHp: 3000, denarii: 80, xp: 130, scale: 1.0,
    mod: "Fosse de lave au nord : tout ennemi repoussé dedans subit 50 dégâts. Les tourelles tirent plus fort (+15 %) mais s'usent plus vite.",
    pal: { bg: "#10060c", fa: "#34303f", fb: "#2b2734", wall: "#5a4642", pad: "#dfe6f2", glow: "#ff6a1a", fog: "#3a0f10" },
    dispatch: "Les Forges de Vulcanus tonnent. Un colosse rouge, le Leviathan Ruber, saturé de bruit blanc, crache ses boules de feu sur nos deux Foci Harmonici. Tenez la grille, mes enfants.",
    waves: [{ n: 9, mix: { parasite: 1 }, span: 14 }, { n: 12, mix: { parasite: 0.7, molosse: 0.3 }, span: 18 }, { n: 14, mix: { parasite: 0.5, molosse: 0.3, inquisitor: 0.2 }, span: 20 }]
  },
  {
    id: "basilica", name: "Basilique de l'Écho", sub: "Piliers de marbre et dalles dorées", boss: ["kassandrum"], bossHp: 3800, denarii: 110, xp: 175, scale: 1.25,
    mod: "Une tourelle posée sur une dalle dorée tire une seconde fois à 60 % de puissance. Kassandrum brouille le coût des cartes.",
    pal: { bg: "#0b0d1c", fa: "#3b3a52", fb: "#32314a", wall: "#8b87a8", pad: "#e8ecf8", glow: "#f3c64a", fog: "#161a3a" },
    dispatch: "La nef antique résonne de cacophonie. Kassandrum, haute commissaire du bruit blanc, brouille nos comptes et nos cartes. Les dalles dorées vous aideront : posez-y vos tourelles.",
    waves: [{ n: 12, mix: { parasite: 0.6, molosse: 0.4 }, span: 16 }, { n: 14, mix: { parasite: 0.4, molosse: 0.3, inquisitor: 0.3 }, span: 20 }, { n: 15, mix: { molosse: 0.3, inquisitor: 0.4, brute: 0.3 }, span: 22 }]
  },
  {
    id: "cloaca", name: "Cloaque Technocratique", sub: "Canaux acides, nuées rapides", boss: ["crux", "hillardum"], bossHp: 4600, denarii: 150, xp: 230, scale: 1.55,
    mod: "Les canaux d'acide ralentissent et rongent qui s'y attarde. Ennemis rapides en surnombre, butin accru. Deux boss, un seul front.",
    pal: { bg: "#06120d", fa: "#2c3a33", fb: "#25322c", wall: "#3b4d44", pad: "#d3efe4", glow: "#5cf09a", fog: "#0b2a1c" },
    dispatch: "Le Cloaque suinte l'acide. Crux Joachimus et Hillardum, inquisiteurs de bureau, lâchent leurs molosses pour mordre nos réacteurs. Gardez les flancs.",
    waves: [{ n: 16, mix: { parasite: 0.5, molosse: 0.5 }, span: 16 }, { n: 16, mix: { molosse: 0.5, inquisitor: 0.3, parasite: 0.2 }, span: 18 }, { n: 16, mix: { molosse: 0.4, inquisitor: 0.3, brute: 0.3 }, span: 20 }]
  },
  {
    id: "arx_maxima", name: "Scène de l'Arx Maxima", sub: "Le sanctuaire du Citharoedus Magnus", boss: ["imperator"], bossHp: 6200, denarii: 230, xp: 340, scale: 1.9,
    mod: "Chaque RAMPAGE déclenche un riff céleste qui étourdit tous les sbires 3 secondes. L'Imperator reprend tous les gestes des autres boss.",
    pal: { bg: "#0b0720", fa: "#3a2f5e", fb: "#322856", wall: "#6a5a9c", pad: "#f4eefc", glow: "#ff5fa8", fog: "#1d0f40" },
    dispatch: "Voici la scène de l'Arx Maxima. Là-haut, la cage du Citharoedus Magnus. L'Archi-Massa Imperator ne chante pas, il couvre. Un dernier effort, et la musique vivante sera libre.",
    waves: [{ n: 16, mix: { parasite: 0.3, molosse: 0.4, inquisitor: 0.3 }, span: 16 }, { n: 18, mix: { molosse: 0.3, inquisitor: 0.3, brute: 0.4 }, span: 20 }, { n: 20, mix: { molosse: 0.3, inquisitor: 0.3, brute: 0.4 }, span: 22 }]
  },
  {
    id: "sanctum", name: "Sanctum de la Massa Informis", sub: "Le cœur du bruit blanc, dernier combat", boss: ["massa"], bossHp: 6500, denarii: 360, xp: 520, scale: 2.2,
    mod: "Le boss final : un agrégat gélatineux qui reprend tous les gestes des autres. Dalles dorées au centre, lave au nord.",
    pal: { bg: "#14050b", fa: "#3b2530", fb: "#33202a", wall: "#6e3b4a", pad: "#f7eaef", glow: "#ff3b5c", fog: "#40091a" },
    dispatch: "Le Sanctum. Au fond de la salle, la Massa Informis palpite, rouge et luisante, nourrie de tous les bruits blancs. Un seul accord du Citharoedus Magnus la défera : tenez ses vagues, puis frappez-la sans relâche.",
    waves: [{ n: 14, mix: { parasite: 0.3, molosse: 0.4, inquisitor: 0.3 }, span: 16 }, { n: 16, mix: { molosse: 0.3, inquisitor: 0.3, brute: 0.4 }, span: 20 }, { n: 17, mix: { molosse: 0.3, inquisitor: 0.3, brute: 0.4 }, span: 22 }]
  }
];

// Each arena fights five waves (the three written above, stretched) and a tougher boss
LOCI.forEach((l) => {
  const w = l.waves;
  const bump = (a, f, mix) => ({ n: Math.round(a.n * f), mix: mix || a.mix, span: Math.round(a.span * 1.05) });
  l.waves = [bump(w[0], 1.2), bump(w[1], 1.35), bump(w[1], 1.7, w[2].mix), bump(w[2], 1.6), bump(w[2], 2)];
  l.bossHp = Math.round(l.bossHp * 1.5);
});

/* ---------------------------------------------------------------- arena layouts (in tiles) */
// cols x rows: 20 x 12 to 24 x 14, between 1.7 and 2 times the old 12 x 7 arena in each direction.
// walls: [col, row, width, height] blocks; lava, acid: pits; gold: golden echo slabs; gates: enemy doors on the east (E), north (N) or south (S) edge,
// f = position along that edge from 0 to 1. The two reactors stand on the west edge (see setWorld).
const ARENA_LAYOUT = {
  vulcanus: {
    cols: 20, rows: 12, pressure: 1,
    walls: [[5, 5, 3, 2], [11, 3, 1, 2], [11, 8, 1, 2], [14, 5, 1, 2], [9, 9, 2, 1]],
    lava: [[7, 0, 4, 2], [12, 10, 3, 2]], acid: [], gold: [],
    gates: [{ side: "E", f: 0.22 }, { side: "E", f: 0.78 }, { side: "N", f: 0.8 }]
  },
  basilica: {
    cols: 22, rows: 12, pressure: 1,
    walls: [[6, 2, 1, 1], [6, 9, 1, 1], [10, 2, 1, 1], [10, 9, 1, 1], [14, 2, 1, 1], [14, 9, 1, 1], [18, 2, 1, 1], [18, 9, 1, 1], [9, 5, 1, 2], [13, 5, 1, 2]],
    lava: [], acid: [], gold: [[4, 4], [4, 7], [8, 3], [8, 8], [12, 5], [12, 6], [16, 3], [16, 8]],
    gates: [{ side: "E", f: 0.15 }, { side: "E", f: 0.5 }, { side: "E", f: 0.85 }]
  },
  cloaca: {
    cols: 22, rows: 13, pressure: 1,
    walls: [[4, 6, 2, 1], [11, 5, 1, 3], [15, 2, 2, 1], [15, 10, 2, 1], [18, 6, 1, 1]],
    lava: [], acid: [[8, 0, 6, 2], [8, 11, 6, 2]], gold: [],
    gates: [{ side: "E", f: 0.25 }, { side: "E", f: 0.75 }, { side: "N", f: 0.9 }, { side: "S", f: 0.9 }]
  },
  arx_maxima: {
    cols: 24, rows: 13, pressure: 1,
    walls: [[6, 5, 1, 3], [12, 3, 2, 1], [12, 9, 2, 1], [17, 6, 1, 1], [20, 3, 1, 1], [20, 9, 1, 1]],
    lava: [[9, 0, 6, 2]], acid: [], gold: [[8, 6], [11, 4], [11, 8], [15, 6], [18, 4], [18, 8]],
    gates: [{ side: "E", f: 0.15 }, { side: "E", f: 0.5 }, { side: "E", f: 0.85 }, { side: "N", f: 0.75 }, { side: "S", f: 0.75 }]
  },
  sanctum: {
    cols: 24, rows: 14, pressure: 1,
    walls: [[6, 6, 1, 2], [10, 3, 2, 1], [10, 10, 2, 1], [14, 6, 1, 2], [18, 6, 1, 2], [21, 3, 1, 1], [21, 10, 1, 1]],
    lava: [[9, 0, 6, 2]], acid: [], gold: [[8, 4], [8, 9], [11, 6], [12, 7], [15, 5], [15, 8], [18, 4], [18, 9]],
    gates: [{ side: "E", f: 0.15 }, { side: "E", f: 0.5 }, { side: "E", f: 0.85 }, { side: "N", f: 0.8 }, { side: "S", f: 0.8 }]
  }
};
LOCI.forEach((l) => Object.assign(l, ARENA_LAYOUT[l.id]));

// Sets the global size of the world, the reactors and the enemy doors for an arena
function setWorld(locus) {
  COLS = locus.cols; ROWS = locus.rows; WORLD_W = COLS * TILE; WORLD_H = ROWS * TILE;
  const rA = Math.round(ROWS * 0.27);
  REACTORS = [{ c: 0, r: rA }, { c: 0, r: ROWS - 1 - rA }];
  let nE = 0;
  GATES = locus.gates.map((g) => {
    let c, r, x, y, name;
    if (g.side === "E") { c = COLS - 1; r = Math.round(g.f * (ROWS - 1)); x = WORLD_W - TILE / 2; y = r * TILE + TILE / 2; name = "Porte est " + ++nE; }
    else if (g.side === "N") { c = Math.round(g.f * (COLS - 1)); r = 0; x = c * TILE + TILE / 2; y = TILE / 2; name = "Porte nord"; }
    else { c = Math.round(g.f * (COLS - 1)); r = ROWS - 1; x = c * TILE + TILE / 2; y = WORLD_H - TILE / 2; name = "Porte sud"; }
    return { side: g.side, c: c, r: r, x: x, y: y, name: name, flash: 0 };
  });
}
setWorld(LOCI[0]);

const STORY_INTRO ="Le Citharoedus Magnus, barde suprême du rock, dont les accords maintiennent l'harmonie du monde, a été capturé par la Massa Informis : un agrégat gélatineux rouge, né d'une directive technocratique qui voulait remplacer la musique vivante par un bruit blanc standardisé. Privé de son chef d'orchestre, le monde tremble au bord de la cacophonie. Votre escouade, la Legio Harmonica, doit reconquérir quatre sanctuaires acoustiques en protégeant les deux Foci Harmonici, puis affronter la Massa Informis elle-même dans son Sanctum, jusqu'à l'extraction du maître. Corpus Organicum : un corps vivant n'est pas une addition d'individus isolés, mais un tout où chaque organe tient sa place. Placez vos défenses en conséquence.";
const STORY_END = "La scène est libre. Le Citharoedus Magnus descend de sa cage, ajuste sa guitare et joue un seul accord, si pur que la Massa Informis se défait en poussière rouge. Le monde retrouve son harmonie, et chacun de vos organes, Fabri, Milites et Dux, sa juste place. Sub umbra alarum tuarum. Gloire à Dieu, et au bon accord.";
const MOTTO = "Sub umbra alarum tuarum";

/* ---------------------------------------------------------------- save */
function xpForNext(level) { return Math.round(100 * Math.pow(level, 1.5)); }

// Game settings: automatic aim, friendly fire, preparation time, how often the preparation comes back, opening screens
function defaultOpts() { return { autoAim: true, friendly: false, prep: 60, every: 2, intro: true, radar: true }; }

function defaultSave() {
  const heroes = {};
  HERO_IDS.forEach((id) => {
    heroes[id] = { level: 1, xp: 0, points: 2, add: { maxHp: 0, atk: 0, def: 0, tech: 0, spd: 0, syn: 0, crit: 0 }, equip: Object.assign({}, START_EQUIP[id]) };
  });
  const deck = STARTER_DECK.map((id, i) => ({ uid: "c" + i, id: id, forge: 1 }));
  const owned = {};
  EQUIPMENT.forEach((e) => { owned[e.id] = e.price === 0; });
  return {
    denarii: 140, p1: "guillaumus", p2: "emilius", locus: 0, unlocked: 1, completed: 0, heroes: heroes, deck: deck, owned: owned,
    cons: { amphore_huile: 1, cartouche_ether: 1, fiole_furor: 1 }, nextUid: 100, seenIntro: false, bestEndless: 0, mode: "action",
    opts: defaultOpts(), unlocks: {}
  };
}
