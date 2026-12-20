/* Lanternfall — an original small action RPG for the PoE 2 Leveling Companion.
   Loaded only when the Game tab first opens. Its whole save lives under keys that start with "lanternfall_";
   it never reads, writes or clears anything the companion stores. Design notes: docs/GAME_DESIGN.md */
(function () {
'use strict';
if (window.Lanternfall && window.Lanternfall.mounted) return;

var VERSION = '3.8.0';
var KEY = 'lanternfall_save_v1';
var KEY_DAMAGED = 'lanternfall_save_v1_damaged';
var KEY_BACKUP = 'lanternfall_save_v1_before_load';   // kept when you load a save code, for Undo
var KEY_V1 = 'lanternfall_save_v1_before_2';          // a one-time copy of a 1.x save, in case of going back
var KEY_FEATS = 'lanternfall_feats_v1';                // a copy of which Feats are done, so going back a version and forward again never pays twice
var TAU = Math.PI * 2;

/* ---------- small helpers ---------- */
function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
function lerp(a, b, t) { return a + (b - a) * t; }
function dist2(ax, ay, bx, by) { var dx = ax - bx, dy = ay - by; return dx * dx + dy * dy; }
function len(x, y) { return Math.sqrt(x * x + y * y); }
function angDiff(a, b) { var d = (a - b) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; }
function isObj(o) { return o && typeof o === 'object' && !Array.isArray(o); }
function fmt(n) { return Math.round(n).toLocaleString('en-US'); }
// Seedable random numbers, so tests can replay the same run.
var seed = (Date.now() ^ 0x5f3759df) >>> 0;
function rnd() { seed = (seed + 0x6D2B79F5) >>> 0; var t = seed; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; }
function rr(a, b) { return a + rnd() * (b - a); }
function ri(a, b) { return Math.floor(rr(a, b + 1)); }
function pick(arr) { return arr[Math.floor(rnd() * arr.length)]; }
function wpick(table) { var t = 0, k; for (k in table) t += table[k]; var r = rnd() * t; for (k in table) { r -= table[k]; if (r <= 0) return k; } return k; }
function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
function h(tag, attrs, kids) {   // tiny element builder
  var e = document.createElement(tag), k;
  if (attrs) for (k in attrs) {
    var v = attrs[k]; if (v == null || v === false) continue;
    if (k === 'text') e.textContent = v; else if (k === 'html') e.innerHTML = v;
    else if (k.slice(0, 2) === 'on') e.addEventListener(k.slice(2), v);
    else if (k === 'class') e.className = v; else e.setAttribute(k, v === true ? '' : v);
  }
  (kids || []).forEach(function (c) { if (c == null || c === false) return; e.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
  return e;
}

/* ---------- game data (all invented for Lanternfall) ---------- */
// Item tiers. Each has a word, a pip count and a colour, so it never depends on colour alone.
var TIERS = [
  { id: 0, name: 'Dim', pips: '●', col: '#c9ccd3', mods: [0, 0] },
  { id: 1, name: 'Bright', pips: '●●', col: '#4fd1b5', mods: [1, 1] },
  { id: 2, name: 'Radiant', pips: '●●●', col: '#d79cf0', mods: [2, 3] },
  { id: 3, name: 'Fabled', pips: '★', col: '#ffe08a', mods: [0, 0] }
];
var WEAPONS = {
  blade: { name: 'Blade', min: 8, max: 12, rate: 1.7, kind: 'melee', range: 74, arc: 2.2, desc: 'Close swings that hit everything in front of you.' },
  sling: { name: 'Sling', min: 4, max: 7, rate: 2.6, kind: 'shot', speed: 560, desc: 'Fast stones from a distance.' },
  rod: { name: 'Rod', min: 7, max: 11, rate: 1.25, kind: 'bolt', speed: 430, pierce: 2, desc: 'Slower bolts that pass through two monsters.' }
};
// Bonuses that can roll on gear. v(ilvl) gives a range; per = shown as a percent.
var MODS = {
  life: { label: 'Life', fmt: '+{v} Life', r: function (l) { return [10 + l * 2, 18 + l * 3]; } },
  focus: { label: 'Focus', fmt: '+{v} Focus', r: function (l) { return [5 + l, 10 + l * 1.5]; } },
  power: { label: 'Power', fmt: '+{v}% damage', r: function () { return [6, 15]; } },
  haste: { label: 'Haste', fmt: '+{v}% attack speed', r: function () { return [5, 12]; } },
  crit: { label: 'Crit', fmt: '+{v}% critical chance', r: function () { return [3, 7]; } },
  guard: { label: 'Guard', fmt: '+{v}% less damage taken', r: function () { return [3, 7]; } },
  stride: { label: 'Stride', fmt: '+{v}% move speed', r: function () { return [4, 10]; } },
  mend: { label: 'Mend', fmt: '+{v} Life per second', r: function (l) { return [0.6 + l * 0.15, 1.4 + l * 0.25]; }, dec: 1 },
  area: { label: 'Reach', fmt: '+{v}% area size', r: function () { return [6, 15]; } },
  cdr: { label: 'Quickness', fmt: '{v}% faster cooldowns', r: function () { return [4, 10]; } },
  lok: { label: 'Gleaning', fmt: '+{v} Life per kill', r: function (l) { return [2 + l * 0.3, 5 + l * 0.6]; } },
  freg: { label: 'Kindling', fmt: '+{v}% Focus regain', r: function () { return [12, 30]; } }
};
var MOD_POOL = { weapon: ['power', 'haste', 'crit', 'lok', 'focus', 'area', 'cdr', 'freg'], coat: ['life', 'guard', 'mend', 'stride', 'focus', 'lok'], charm: ['life', 'focus', 'power', 'crit', 'cdr', 'stride', 'freg', 'area', 'mend'] };
var BASE_NAMES = { blade: ['Blade', 'Boathook', 'Hookblade'], sling: ['Sling', 'Shotcord', 'Pebble Sling'], rod: ['Rod', 'Wand', 'Lantern Rod'], coat: ['Coat', 'Oilcloak', 'Wader Vest'], charm: ['Trinket', 'Locket', 'Shell Token'] };
var WORDS_A = ['Gloam', 'Tallow', 'Brine', 'Wick', 'Lamp', 'Mire', 'Hollow', 'Ember', 'Silt', 'Lantern', 'Moth', 'Drift', 'Ash', 'Reed', 'Tide'];
var WORDS_B = { blade: ['Fang', 'Edge', 'Tooth', 'Sliver'], sling: ['Whip', 'Coil', 'Flick', 'Snap'], rod: ['Spire', 'Staff', 'Needle', 'Wand'], coat: ['Mantle', 'Wrap', 'Shroud', 'Hide'], charm: ['Token', 'Knot', 'Bead', 'Eye'] };
var ADJ = ['Keen', 'Sturdy', 'Warm', 'Quick', 'Steady', 'Bright-cut', 'Salted', 'Waxed', 'Polished', 'Tarred'];
// Fabled items: fixed names with one special effect each.
var FABLED = [
  { id: 'saltmarrow', slot: 'weapon', base: 'blade', name: 'Saltmarrow', mods: [['power', 20], ['life', 30]], fx: 'Your swings chill monsters, slowing them.' },
  { id: 'boatwright', slot: 'weapon', base: 'sling', name: 'Boatwright’s Pebble', mods: [['haste', 12], ['crit', 6]], fx: 'Stones bounce once to another monster.' },
  { id: 'lamplighter', slot: 'weapon', base: 'rod', name: 'Lamplighter’s Rod', mods: [['power', 15], ['focus', 20]], fx: 'Bolts leave a patch of burning oil where they stop.' },
  { id: 'lastwick', slot: 'coat', base: 'coat', name: 'The Last Wick', mods: [['life', 45], ['mend', 2]], fx: 'Below a third of your Life, you take 40% less damage.' },
  { id: 'mothsilk', slot: 'coat', base: 'coat', name: 'Moth-Silk Shawl', mods: [['stride', 12], ['guard', 5]], fx: 'Your dash recovers twice as fast.' },
  { id: 'thimble', slot: 'charm', base: 'charm', name: 'Grandmother’s Thimble', mods: [['life', 25], ['lok', 6]], fx: 'Tonics heal 50% more.' },
  { id: 'undertow', slot: 'weapon', base: 'sling', name: 'Undertow Hook', mods: [['power', 14], ['haste', 8]], fx: 'Stones pass through two more monsters.' },
  { id: 'gravewax', slot: 'coat', base: 'coat', name: 'Gravewax Wrap', mods: [['life', 40], ['guard', 4]], fx: 'Drinking a Tonic makes you untouchable for 1.5 seconds.' },
  { id: 'glowworm', slot: 'charm', base: 'charm', name: 'Glowworm Bead', mods: [['area', 15], ['focus', 25]], fx: 'Every monster you defeat gives 3 Focus.' },
  { id: 'chime', slot: 'charm', base: 'charm', name: 'Ferrous Chime', mods: [['power', 12], ['crit', 4]], fx: 'Every fifth attack also rings out around you, hitting nearby monsters for 60% damage.' }
];
// Arts: the two skills you carry in your lantern. Tags decide which Lenses work with them.
var ARTS = {
  orb: { name: 'Cinder Orb', tags: ['projectile', 'area', 'fire'], cost: 10, cd: 0.7, mult: 1.6, desc: 'A slow orb of fire that bursts on the first monster it touches.' },
  reel: { name: 'Spinning Reel', tags: ['melee', 'area'], cost: 14, cd: 2.4, mult: 0.5, desc: 'Spin with your weapon out, hitting everything around you for a moment.' },
  rime: { name: 'Rime Ring', tags: ['area', 'cold'], cost: 16, cd: 4, mult: 1.3, desc: 'A ring of frost rolls out from you and slows what it touches.' },
  lunge: { name: 'Lunge', tags: ['melee', 'movement'], cost: 8, cd: 1.8, mult: 1.9, desc: 'Leap forward, hurting every monster on the way. You can’t be hit mid-leap.' },
  wisps: { name: 'Wisp Pair', tags: ['summon'], cost: 24, cd: 9, mult: 0.45, desc: 'Two lantern wisps circle you for 12 seconds and zap nearby monsters.' },
  seed: { name: 'Thornseed', tags: ['trap', 'area'], cost: 12, cd: 1.4, mult: 2.3, desc: 'Plant a seed that bursts into thorns when a monster comes close.' }
};
// Lenses: slotted into an Art to change how it works.
var LENSES = {
  twin: { name: 'Twin Lens', tags: ['projectile', 'summon', 'trap'], desc: 'One more orb, wisp or seed.' },
  wide: { name: 'Wide Lens', tags: ['area'], desc: '40% bigger area.' },
  quick: { name: 'Quick Lens', tags: ['*'], desc: 'Cooldown 25% shorter.' },
  kindle: { name: 'Kindle Lens', tags: ['*'], desc: 'Hits set monsters burning.' },
  chill: { name: 'Chill Lens', tags: ['*'], desc: 'Hits slow monsters for 2 seconds.' },
  thirst: { name: 'Thirst Lens', tags: ['*'], desc: 'Heal 3% of the damage this Art deals.' },
  force: { name: 'Force Lens', tags: ['*'], desc: '35% more damage, but costs 20% more Focus.' },
  afterglow: { name: 'Afterglow Lens', tags: ['area', 'projectile'], desc: 'Leaves a burning patch where it lands.' }
};
function lensFits(lensId, artId) {
  var L = LENSES[lensId], A = ARTS[artId]; if (!L || !A) return false;
  return L.tags[0] === '*' || L.tags.some(function (t) { return A.tags.indexOf(t) >= 0; });
}
// Talents: a small tree. Each node needs a neighbour you already have.
var TALENTS = [
  { id: 'heart', name: 'Kindled Heart', x: 1, y: 0, links: [], fx: { life: 10 }, text: '+10 Life. Where every path starts.', free: true },
  { id: 'i1', name: 'Weathered', x: 0, y: 1, links: ['heart'], fx: { life: 20 }, text: '+20 Life' },
  { id: 'i2', name: 'Braced', x: 0, y: 2, links: ['i1'], fx: { guard: 6 }, text: '+6% less damage taken' },
  { id: 'i3', name: 'Catch Breath', x: 0, y: 3, links: ['i2'], fx: { mend: 1.5 }, text: '+1.5 Life per second' },
  { id: 'i4', name: 'Rootheart', x: 0, y: 4, links: ['i3'], fx: { life: 35, lok: 3 }, text: '+35 Life, +3 Life per kill' },
  { id: 'i5', name: 'Stonewall', x: 0, y: 5, links: ['i4'], fx: { guard: 15, stride: -8 }, text: 'Final talent: 15% less damage taken, but 8% slower', cap: true },
  { id: 'w1', name: 'Light Feet', x: 1, y: 1, links: ['heart'], fx: { stride: 8 }, text: '+8% move speed' },
  { id: 'w2', name: 'Quick Hands', x: 1, y: 2, links: ['w1'], fx: { haste: 10 }, text: '+10% attack speed' },
  { id: 'w3', name: 'Sharp Eye', x: 1, y: 3, links: ['w2'], fx: { crit: 6 }, text: '+6% critical chance' },
  { id: 'w4', name: 'Slip Away', x: 1, y: 4, links: ['w3'], fx: { dashcd: 25 }, text: 'Dash recovers 25% faster' },
  { id: 'w5', name: 'Gale Step', x: 1, y: 5, links: ['w4'], fx: { gale: 1 }, text: 'Final talent: after you dash, your next attack deals double damage', cap: true },
  { id: 'e1', name: 'Warm Glow', x: 2, y: 1, links: ['heart'], fx: { power: 10 }, text: '+10% damage' },
  { id: 'e2', name: 'Deep Oil', x: 2, y: 2, links: ['e1'], fx: { focus: 20, freg: 15 }, text: '+20 Focus, +15% Focus regain' },
  { id: 'e3', name: 'Wide Flame', x: 2, y: 3, links: ['e2'], fx: { area: 15 }, text: '+15% area size' },
  { id: 'e4', name: 'Short Wick', x: 2, y: 4, links: ['e3'], fx: { cdr: 12 }, text: 'Cooldowns 12% faster' },
  { id: 'e5', name: 'Roaring Flame', x: 2, y: 5, links: ['e4'], fx: { artpow: 30, artcost: 25 }, text: 'Final talent: Arts deal 30% more damage but cost 25% more Focus', cap: true }
];
// Lantern Blessings: small boons for this run only, picked after each cleared floor (at most 3 of each).
var BLESSINGS = [
  { id: 'coals', name: 'Hot Coals', text: '+15% damage', fx: { power: 15 } },
  { id: 'breath', name: 'Deep Breath', text: '+2 Tonics now', fx: {}, tonics: 2 },
  { id: 'wick', name: 'Swift Wick', text: 'Dash recovers 25% faster', fx: { dashcd: 25 } },
  { id: 'mend', name: 'Mending Light', text: '+1 Life per second', fx: { mend: 1 } },
  { id: 'glow', name: 'Wide Glow', text: '+15% area size', fx: { area: 15 } },
  { id: 'keen', name: 'Keen Edge', text: '+5% critical chance', fx: { crit: 5 } },
  { id: 'oil', name: 'Spare Oil', text: 'Arts cost 15% less Focus', fx: { artcost: -15 } },
  { id: 'wax', name: 'Thick Wax', text: '8% less damage taken', fx: { guard: 8 } },
  { id: 'tallow', name: 'Tallow Heart', text: '+25 Life', fx: { life: 25 } },
  { id: 'flick', name: 'Quick Flame', text: '+10% attack speed', fx: { haste: 10 } }
];
var BLESS_BY = {}; BLESSINGS.forEach(function (b) { BLESS_BY[b.id] = b; });
var TALENT_BY = {}; TALENTS.forEach(function (t) { TALENT_BY[t.id] = t; });
var MAX_LEVEL = 40;
function xpToNext(L) { return Math.round(24 + 14 * Math.pow(L, 1.65)); }
var BAG_MAX = 30;
var TIP_KEYS = ['move', 'warn', 'hurt', 'tonic', 'loot', 'clear', 'art', 'dig', 'twin', 'star', 'mirror', 'tide', 'ring'];
var ENEMY_KEYS = ['mud', 'moth', 'archer', 'puff', 'shell', 'chanter', 'tick', 'soot', 'dig', 'twin', 'mire', 'warden', 'bell', 'eel', 'snuffer', 'bellows', 'wright', 'astro', 'pilgrim', 'tide'];

/* ---------- save (only keys that start with "lanternfall_") ---------- */
var save = null, saveNote = '', saveTimer = 0, saveFailed = false;
function defaultSettings() { return { sound: true, music: true, shake: true, calm: false, hc: false, nums: true, auto: true, lefty: false, diff: 'normal', vol: 0.6, touch: 'auto', tips: true, bagSort: 'new' }; }
/* ---------- Feats: short goals that each pay Glints once ---------- */
var FEATS = [
  { id: 'lit1', name: 'First light', how: 'Clear a floor in a normal run.', g: 5 },
  { id: 'g_mire', name: 'Mud in the eye', how: 'Beat Mother Mire.', g: 10 },
  { id: 'g_warden', name: 'Wick trimmed', how: 'Beat the Wick Warden.', g: 15 },
  { id: 'g_bell', name: 'Quiet bell', how: 'Beat the Bellwright.', g: 15 },
  { id: 'g_eel', name: 'Drain cleared', how: 'Beat the Silt Eel.', g: 20 },
  { id: 'g_dim', name: 'Light kept', how: 'Beat the Dimkeeper.', g: 20 },
  { id: 'deep10', name: 'Ten down', how: 'Reach floor 10.', g: 10 },
  { id: 'deep25', name: 'Halfway dark', how: 'Reach floor 25.', g: 20 },
  { id: 'deep40', name: 'Deep lantern', how: 'Reach floor 40.', g: 30 },
  { id: 'lv10', name: 'Getting sturdy', how: 'Reach level 10.', g: 10 },
  { id: 'lv25', name: 'Seasoned', how: 'Reach level 25.', g: 20 },
  { id: 'radiant', name: 'Bright idea', how: 'Find or make a Radiant (or better) item.', g: 10 },
  { id: 'fabled', name: 'Storied', how: 'Find a Fabled item.', g: 25 },
  { id: 'daily3', name: 'Daily done', how: 'Light all three floors of a daily lantern.', g: 15 },
  { id: 'fourlit', name: 'Every corner', how: 'Light all four braziers in one fight with the Dimkeeper.', g: 15 },
  { id: 'clean', name: 'Untouched', how: 'Clear a whole floor (floor 3 or deeper) without being hit.', g: 25 }
];
var FEAT_BY = {}; FEATS.forEach(function (f) { FEAT_BY[f.id] = f; });
function featCount() { return FEATS.filter(function (f) { return save.feats[f.id]; }).length; }
function grantFeats(ids) {   // pays each new Feat once, saves at once, then tells you in one line
  var got = ids.filter(function (id, i) { return FEAT_BY[id] && !save.feats[id] && ids.indexOf(id) === i; });
  if (!got.length) return 0;
  var g = 0; got.forEach(function (id) { save.feats[id] = 1; g += FEAT_BY[id].g; });
  save.glints = Math.min(999999, save.glints + g); writeSave();
  var names = got.map(function (id) { return FEAT_BY[id].name; });
  var line = (got.length === 1 ? 'Feat done: ' + names[0] : got.length + ' Feats done: ' + names.join(', ')) + '. +' + g + ' Glints.';
  if (R && !R.over) { R.featsRun = (R.featsRun || []).concat(names); R.featG = (R.featG || 0) + g; R.featQ = R.featQ || [];   // shown and spoken one at a time, when no other banner is up
    if (got.length > 1) R.featQ.push({ a: got.length + ' Feats done', b: '+' + g + ' Glints', say: line }); else R.featQ.push({ a: 'Feat: ' + names[0], b: '+' + g + ' Glints', say: line }); }
  else ui.featNote = ui.featNote ? ui.featNote + ' ' + line : line;   // the camp note is read out as it appears
  sfx('level');
  return g;
}
function sweepFeats() {   // Feats that the save itself shows (so earlier progress counts too)
  if (!save || !save.hero) return 0;
  var J = save.journal, ids = [], gear = save.bag.concat([save.equip.weapon, save.equip.coat, save.equip.charm]);
  if (save.best >= 2) ids.push('lit1');
  [['mire', 'g_mire'], ['warden', 'g_warden'], ['bell', 'g_bell'], ['eel', 'g_eel'], ['snuffer', 'g_dim']].forEach(function (x) { if (J.beaten[x[0]] >= 1) ids.push(x[1]); });
  if (save.best >= 10) ids.push('deep10'); if (save.best >= 25) ids.push('deep25'); if (save.best >= 40) ids.push('deep40');
  if (save.level >= 10) ids.push('lv10'); if (save.level >= 25) ids.push('lv25');
  if (gear.some(function (it) { return it && it.tier >= 2 && it.kind !== 'art' && it.kind !== 'lens'; })) ids.push('radiant');
  if (Object.keys(J.fabled).length) ids.push('fabled');
  if (save.daily.best >= 3) ids.push('daily3');
  return grantFeats(ids);
}

function newSave() {
  return { v: 1, created: Date.now(), hero: null, level: 1, xp: 0, talents: { heart: 1 }, equip: { weapon: null, coat: null, charm: null },
    arts: [null, null], bag: [], checkpoints: [1], best: 0, stats: { runs: 0, kills: 0, bosses: 0, falls: 0, found: 0, time: 0 },
    settings: defaultSettings(), nextId: 1, glints: 0, artRanks: {}, journal: { seen: {}, beaten: {}, fabled: {}, deepest: {}, fast: {} }, tips: {}, daily: { day: '', paid: 0, bonus: 0, best: 0 }, weekly: { week: '', paid: 0, bonus: 0, start: 0 }, feats: {} };
}
function validItem(it) {   // anything the game can't draw or use is dropped, e.g. after going back to an older version
  if (!isObj(it) || !Number.isInteger(it.id) || it.id < 0 || typeof it.kind !== 'string') return false;
  if (it.rr != null && !(Number.isInteger(it.rr) && it.rr >= 0)) return false;
  if (it.rr > 99) it.rr = 99;
  if (it.nw != null) { if (it.nw) it.nw = 1; else delete it.nw; }
  if (it.kind === 'art') return !!ARTS[it.art];
  if (it.kind === 'lens') return !!LENSES[it.lens];
  if (['weapon', 'coat', 'charm'].indexOf(it.kind) < 0) return false;
  if (!Number.isInteger(it.tier) || it.tier < 0 || it.tier > 3 || !Number.isInteger(it.ilvl) || it.ilvl < 1 || it.ilvl > 99 || typeof it.name !== 'string' || it.name.length > 40) return false;
  if (it.kind === 'weapon' ? !WEAPONS[it.base] : it.base !== it.kind) return false;
  if (!Array.isArray(it.mods) || it.mods.length > 6 || !it.mods.every(function (m) { return Array.isArray(m) && MODS[m[0]] && typeof m[1] === 'number' && isFinite(m[1]) && Math.abs(m[1]) <= 1000; })) return false;
  if (it.fabled && !FABLED.some(function (f) { return f.id === it.fabled; })) return false;
  return true;
}
// Checks and repairs a loaded save. Anything that doesn't fit is dropped rather than crashing the game.
function cleanSave(s) {
  if (!isObj(s) || s.v !== 1) return null;
  var d = newSave(), out = d;
  out.created = Number(s.created) || Date.now();
  out.hero = isObj(s.hero) && typeof s.hero.name === 'string' ? { name: s.hero.name.slice(0, 20) } : null;
  out.level = clamp(Math.floor(Number(s.level)) || 1, 1, MAX_LEVEL);
  out.xp = Math.max(0, Number(s.xp) || 0);
  out.talents = { heart: 1 };
  if (isObj(s.talents)) for (var k in s.talents) if (TALENT_BY[k] && s.talents[k]) out.talents[k] = 1;
  ['weapon', 'coat', 'charm'].forEach(function (slot) { var it = s.equip && s.equip[slot]; out.equip[slot] = validItem(it) && it.kind === slot ? it : null; });
  out.arts = [0, 1].map(function (i) { var a = Array.isArray(s.arts) ? s.arts[i] : null; if (!validItem(a) || a.kind !== 'art' || !ARTS[a.art]) return null;
    a.lenses = [0, 1].map(function (j) { var L = Array.isArray(a.lenses) ? a.lenses[j] : null; return validItem(L) && L.kind === 'lens' && LENSES[L.lens] ? L : null; }); return a; });
  out.bag = Array.isArray(s.bag) ? s.bag.filter(validItem).slice(0, BAG_MAX) : [];
  out.bag.forEach(function (it) { if (it.kind === 'art') it.lenses = [0, 1].map(function (j) { var L = Array.isArray(it.lenses) ? it.lenses[j] : null; return validItem(L) && L.kind === 'lens' ? L : null; }); });
  out.checkpoints = Array.isArray(s.checkpoints) ? s.checkpoints.filter(function (c) { return c === 1 || (c > 1 && (c - 1) % 5 === 0); }).slice(0, 40) : [1];
  if (out.checkpoints.indexOf(1) < 0) out.checkpoints.unshift(1);
  out.best = Math.max(0, Math.floor(Number(s.best)) || 0);
  if (isObj(s.stats)) for (k in out.stats) out.stats[k] = Math.max(0, Number(s.stats[k]) || 0);
  if (isObj(s.settings)) for (k in out.settings) if (typeof s.settings[k] === typeof out.settings[k]) out.settings[k] = s.settings[k];
  if (['gentle', 'normal', 'hard'].indexOf(out.settings.diff) < 0) out.settings.diff = 'normal';
  if (['auto', 'on', 'off'].indexOf(out.settings.touch) < 0) out.settings.touch = 'auto';
  out.settings.vol = clamp(Number(out.settings.vol), 0, 1);
  var maxId = 0; function seen(it) { if (it && it.id > maxId) maxId = it.id; if (it && it.lenses) it.lenses.forEach(seen); }
  out.bag.forEach(seen); out.arts.forEach(seen); ['weapon', 'coat', 'charm'].forEach(function (sl) { seen(out.equip[sl]); });
  out.nextId = Math.max(Number(s.nextId) || 1, maxId + 1);
  out.glints = clamp(Math.floor(Number(s.glints)) || 0, 0, 999999);
  if (isObj(s.artRanks)) for (k in s.artRanks) if (ARTS[k]) { var rv = clamp(Math.floor(Number(s.artRanks[k])) || 0, 0, 5); if (rv) out.artRanks[k] = rv; }
  if (isObj(s.journal)) {
    var J = s.journal, oj = out.journal;
    ['seen', 'beaten'].forEach(function (part) { if (isObj(J[part])) for (var t in J[part]) if (ENEMY_KEYS.indexOf(t) >= 0) oj[part][t] = clamp(Math.floor(Number(J[part][t])) || 0, 0, 1e9); });
    if (isObj(J.fabled)) for (var f in J.fabled) if (FABLED.some(function (x) { return x.id === f; }) && J.fabled[f]) oj.fabled[f] = 1;
    if (isObj(J.deepest)) for (var w in J.deepest) if (WEAPONS[w]) oj.deepest[w] = clamp(Math.floor(Number(J.deepest[w])) || 0, 0, 9999);
    if (isObj(J.fast)) for (var fl in J.fast) { var fn = Number(fl); if (!(fn >= 5 && fn <= 500 && fn % 5 === 0) || !isObj(J.fast[fl])) continue;   // guardian records: bad values are dropped, never clamped
      for (var dk in DIFF) { var tv = J.fast[fl][dk]; if (typeof tv === 'number' && tv === Math.floor(tv) && tv >= 1 && tv <= 36000) { oj.fast[fn] = oj.fast[fn] || {}; oj.fast[fn][dk] = tv; } } }
  }
  if (isObj(s.daily) && typeof s.daily.day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s.daily.day)) {
    out.daily = { day: s.daily.day, paid: clamp(Math.floor(Number(s.daily.paid)) || 0, 0, 3), bonus: s.daily.bonus ? 1 : 0, best: clamp(Math.floor(Number(s.daily.best)) || 0, 0, 3) };
  }
  if (isObj(s.weekly) && typeof s.weekly.week === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s.weekly.week)) {
    out.weekly = { week: s.weekly.week, paid: clamp(Math.floor(Number(s.weekly.paid)) || 0, 0, 5), bonus: s.weekly.bonus ? 1 : 0, start: clamp(Math.floor(Number(s.weekly.start)) || 0, 0, 30) };
  }
  if (['new', 'best', 'kind'].indexOf(out.settings.bagSort) < 0) out.settings.bagSort = 'new';
  if (isObj(s.tips)) TIP_KEYS.forEach(function (t) { if (s.tips[t]) out.tips[t] = 1; });
  if (isObj(s.feats)) FEATS.forEach(function (f) { if (s.feats[f.id]) out.feats[f.id] = 1; });   // only known Feats; cleaning never pays
  function fab(it) { if (it && it.fabled) out.journal.fabled[it.fabled] = 1; }   // Fabled items you already own count as found
  out.bag.forEach(fab); ['weapon', 'coat', 'charm'].forEach(function (sl) { fab(out.equip[sl]); });
  return out;
}
function loadSave() {
  var raw = null;
  try { raw = localStorage.getItem(KEY); } catch (e) { saveNote = 'This browser won’t let the game save. Progress lasts until you close it.'; saveFailed = true; }
  if (!raw) { save = newSave(); return save; }
  var parsed = null; try { parsed = JSON.parse(raw); } catch (e) {}
  save = cleanSave(parsed);
  if (save) { try { var fk = JSON.parse(localStorage.getItem(KEY_FEATS) || 'null'); if (isObj(fk)) FEATS.forEach(function (f) { if (fk[f.id]) save.feats[f.id] = 1; }); } catch (e) {} }   // flags only, never Glints
  if (save && isObj(parsed) && !('glints' in parsed)) { try { if (!localStorage.getItem(KEY_V1)) localStorage.setItem(KEY_V1, raw); } catch (e) {} }   // a copy of the 1.x save, once
  if (!save) {   // keep the broken copy aside, never throw it away
    try { localStorage.setItem(KEY_DAMAGED, raw); } catch (e) {}
    save = newSave(); saveNote = 'Your game save couldn’t be read, so a fresh one was started. The old one was kept aside.';
  }
  return save;
}
function writeSave() {
  clearTimeout(saveTimer); saveTimer = 0;
  if (!save) return false;
  try { localStorage.setItem(KEY, JSON.stringify(save)); if (save.feats && Object.keys(save.feats).length) localStorage.setItem(KEY_FEATS, JSON.stringify(save.feats)); saveFailed = false; return true; }
  catch (e) { saveFailed = true; saveNote = 'The game couldn’t save (the browser’s storage may be full). Your leveling progress is not affected.'; if (ui.refresh) ui.refresh(); return false; }
}
function saveSoon() { if (!saveTimer) saveTimer = setTimeout(writeSave, 600); }
function deleteSave() { ui.eqNote = ''; try { localStorage.removeItem(KEY); localStorage.removeItem(KEY_DAMAGED); localStorage.removeItem(KEY_BACKUP); localStorage.removeItem(KEY_V1); localStorage.removeItem(KEY_FEATS); } catch (e) {} save = newSave(); saveNote = ''; ui.codeUndo = false; }

/* ---------- items ---------- */
function newId() { return save.nextId++; }
function rollMods(pool, n, ilvl) {
  var keys = pool.slice(), out = [];
  for (var i = 0; i < n && keys.length; i++) {
    var k = keys.splice(Math.floor(rnd() * keys.length), 1)[0], r = MODS[k].r(ilvl), v = rr(r[0], r[1]);
    out.push([k, MODS[k].dec ? Math.round(v * 10) / 10 : Math.round(v)]);
  }
  return out;
}
function makeGear(slot, tier, ilvl, base) {
  ilvl = clamp(ilvl | 0, 1, 99);
  if (tier === 3) {
    var cands = FABLED.filter(function (f) { return f.slot === slot; }); var f = pick(cands.length ? cands : FABLED);
    return { id: newId(), kind: f.slot, base: f.base, tier: 3, ilvl: ilvl, name: f.name, fabled: f.id, mods: f.mods.map(function (m) { return [m[0], m[0] === 'life' || m[0] === 'focus' ? Math.round(m[1] + ilvl * 2) : m[1]]; }) };
  }
  base = base || (slot === 'weapon' ? pick(['blade', 'sling', 'rod']) : slot);
  var T = TIERS[tier], n = ri(T.mods[0], T.mods[1]);
  var name = tier === 0 ? pick(BASE_NAMES[base]) : tier === 1 ? pick(ADJ) + ' ' + pick(BASE_NAMES[base]).toLowerCase() : pick(WORDS_A) + ' ' + pick(WORDS_B[base]);
  if (tier === 0) name = 'Plain ' + name.toLowerCase();
  return { id: newId(), kind: slot, base: base, tier: tier, ilvl: ilvl, name: name, mods: rollMods(MOD_POOL[slot], n, ilvl) };
}
function lensesFor(artId) { var no = Object.keys(LENSES).filter(function (l) { return !lensFits(l, artId); }).map(function (l) { return LENSES[l].name; }); return no.length ? 'Suits every Lens except ' + no.join(', ') + '.' : 'Suits every Lens.'; }
function makeArt(id) { return { id: newId(), kind: 'art', art: id || pick(Object.keys(ARTS)), name: '', lenses: [null, null] }; }
function makeLens(id) { return { id: newId(), kind: 'lens', lens: id || pick(Object.keys(LENSES)) }; }
function itemName(it) {
  if (!it) return '';
  if (it.kind === 'art') return ARTS[it.art].name;
  if (it.kind === 'lens') return LENSES[it.lens].name;
  return it.name;
}
function itemColor(it) { return it.kind === 'art' ? '#9fd8ff' : it.kind === 'lens' ? '#ffb4a8' : TIERS[it.tier].col; }
function itemTag(it) { return it.kind === 'art' ? 'Art' : it.kind === 'lens' ? 'Lens' : TIERS[it.tier].name; }
function weaponDmg(it) { var W = WEAPONS[it ? it.base : 'blade'], l = (it ? it.ilvl : 1) - 1, m = Math.pow(1.1, l) * (1 + 0.04 * l) * (it ? 1 + 0.06 * it.tier : 1); return [W.min * m, W.max * m]; }
function itemLines(it) {
  var out = [];
  if (it.kind === 'weapon') { var d = weaponDmg(it), W = WEAPONS[it.base]; out.push(W.name + ': ' + Math.round(d[0]) + '–' + Math.round(d[1]) + ' damage, ' + W.rate.toFixed(1) + ' hits a second'); }
  if (it.kind === 'coat') out.push('Base: +' + (10 + it.ilvl * 3) + ' Life, +' + Math.min(12, 2 + Math.floor(it.ilvl / 3)) + '% less damage taken');
  if (it.kind === 'charm') out.push('Base: +' + (6 + it.ilvl) + ' Focus');
  if (it.kind === 'art') { var A = ARTS[it.art], rk = save.artRanks[it.art] || 0; out.push(A.desc, 'Costs ' + A.cost + ' Focus, ' + A.cd + ' s cooldown. ' + lensesFor(it.art) + (rk ? ' Rank ' + rk + ' (all your ' + A.name + ' Arts).' : '')); }
  if (it.kind === 'lens') { var L = LENSES[it.lens]; out.push(L.desc, 'Suits: ' + (L.tags[0] === '*' ? 'every Art' : Object.keys(ARTS).filter(function (a) { return lensFits(it.lens, a); }).map(function (a) { return ARTS[a].name; }).join(', ')) + '.'); }
  (it.mods || []).forEach(function (m) { out.push(MODS[m[0]].fmt.replace('{v}', m[1])); });
  if (it.fabled) FABLED.forEach(function (f) { if (f.id === it.fabled) out.push(f.fx); });
  return out;
}
/* ----- Glints and the Kiln (crafting) ----- */
function glintValue(it) { return it.kind === 'art' ? 10 : it.kind === 'lens' ? 6 : [1, 3, 8, 20][it.tier] || 1; }
function brightenCost(it) { return it.tier === 0 ? 12 : it.tier === 1 ? 35 : 0; }
function rerollCost(it) { return 6 * (1 + Math.min(it.rr || 0, 99)); }
function stokeCost(it, to) { var c = 0; for (var l = it.ilvl + 1; l <= to; l++) c += 2 + Math.floor(l / 4); return c; }
var RANK_COST = [15, 30, 50, 80, 120];
function spend(n) { if (save.glints < n) return false; save.glints -= n; return true; }
function brightenOffer(it) {   // three bonuses to choose from, fixed for this item and tier so reopening doesn't change them
  var have = it.mods.map(function (m) { return m[0]; }), pool = MOD_POOL[it.kind].filter(function (k) { return have.indexOf(k) < 0; });
  var x = (it.id * 2654435761 + it.tier * 40503 + (it.rr || 0) * 97) >>> 0;
  for (var i = pool.length - 1; i > 0; i--) { x = (Math.imul(x ^ (x >>> 15), 2246822519) + 1013904223) >>> 0; var j = x % (i + 1), t = pool[i]; pool[i] = pool[j]; pool[j] = t; }
  return pool.slice(0, 3);
}
function brighten(it, key) {
  var c = brightenCost(it), offer = it.fabled ? [] : brightenOffer(it); if (key == null) key = offer[0];
  if (!c || it.fabled || offer.indexOf(key) < 0 || !spend(c)) return false;
  it.tier++; it.mods = it.mods.concat(rollMods([key], 1, it.ilvl));
  if (it.mods.length < TIERS[it.tier].mods[0]) { var have2 = it.mods.map(function (m) { return m[0]; }); it.mods = it.mods.concat(rollMods(MOD_POOL[it.kind].filter(function (k) { return have2.indexOf(k) < 0; }), TIERS[it.tier].mods[0] - it.mods.length, it.ilvl)); }
  if (it.tier === 1 && /^Plain /.test(it.name)) it.name = pick(ADJ) + ' ' + it.name.slice(6);
  else if (it.tier === 2) it.name = pick(WORDS_A) + ' ' + pick(WORDS_B[it.base]);
  writeSave(); sweepFeats(); return true;
}
function reroll(it, i) {
  if (it.fabled || !it.mods[i] || !spend(rerollCost(it))) return false;
  var have = it.mods.map(function (m) { return m[0]; }), pool = MOD_POOL[it.kind].filter(function (k) { return have.indexOf(k) < 0 || k === have[i]; });
  it.mods[i] = rollMods(pool, 1, it.ilvl)[0]; it.rr = Math.min(99, (it.rr || 0) + 1); writeSave(); return true;
}
function stoke(it) {
  var to = Math.min(99, save.best); if (to <= it.ilvl || !spend(stokeCost(it, to))) return false;
  var F = it.fabled ? FABLED.filter(function (x) { return x.id === it.fabled; })[0] : null;
  if (F) { it.mods = F.mods.map(function (m) { return [m[0], m[0] === 'life' || m[0] === 'focus' ? Math.round(m[1] + to * 2) : m[1]]; }); it.ilvl = to; writeSave(); return true; }
  var scale = function (k, v) { var r0 = MODS[k].r(it.ilvl), r1 = MODS[k].r(to); return r1[1] === r0[1] ? v : Math.round(v * (r1[1] / r0[1]) * 10) / 10; };
  it.mods = it.mods.map(function (m) { return [m[0], MODS[m[0]].dec ? scale(m[0], m[1]) : Math.round(scale(m[0], m[1]))]; });
  it.ilvl = to; writeSave(); return true;
}
function rankUp(artId) { var r = save.artRanks[artId] || 0; if (r >= 5 || !spend(RANK_COST[r])) return false; save.artRanks[artId] = r + 1; writeSave(); return true; }
function breakDown(it) { var i = save.bag.indexOf(it); if (i < 0) return 0; save.bag.splice(i, 1); var g = glintValue(it); save.glints += g; writeSave(); return g; }
// What an item adds to you, as plain numbers, so two items can be compared without touching what you wear.
function itemStats(it) {
  var o = {}; if (!it) return o;
  (it.mods || []).forEach(function (m) { o[m[0]] = (o[m[0]] || 0) + m[1]; });
  if (it.kind === 'coat') { o.life = (o.life || 0) + 10 + it.ilvl * 3; o.guard = (o.guard || 0) + Math.min(12, 2 + Math.floor(it.ilvl / 3)); }
  if (it.kind === 'charm') o.focus = (o.focus || 0) + 6 + it.ilvl;
  if (it.kind === 'weapon') { var d = weaponDmg(it); o.dmg = (d[0] + d[1]) / 2; o.rate = WEAPONS[it.base].rate; }
  return o;
}
var DIFF_LABEL = { life: ['', ' Life'], focus: ['', ' Focus'], power: ['', '% damage'], haste: ['', '% attack speed'], crit: ['', '% crit'], guard: ['', '% less damage taken'], stride: ['', '% move speed'],
  mend: ['', ' Life/s'], area: ['', '% area'], cdr: ['', '% faster cooldowns'], lok: ['', ' Life per kill'], freg: ['', '% Focus regain'], dmg: ['', ' weapon damage'], rate: ['', ' hits/s'] };
function itemDiff(it, worn) {   // e.g. ["+12 Life", "−3% attack speed"], biggest changes first
  var a = itemStats(it), b = itemStats(worn), keys = {}, out = [], k;
  for (k in a) keys[k] = 1; for (k in b) keys[k] = 1;
  for (k in keys) { var d = (a[k] || 0) - (b[k] || 0); if (Math.abs(d) < 0.05) continue; var v = k === 'rate' || k === 'mend' ? Math.round(d * 10) / 10 : Math.round(d); if (!v) continue;
    out.push({ w: Math.abs(d) * (k === 'life' || k === 'focus' ? 0.3 : 1), t: (v > 0 ? '+' : '−') + Math.abs(v) + DIFF_LABEL[k][1] }); }
  out.sort(function (x, y) { return y.w - x.w; });
  var lines = out.map(function (x) { return x.t; });
  if (it && worn && it.kind === 'weapon' && it.base !== worn.base) lines.unshift(WEAPONS[it.base].name + ' instead of ' + WEAPONS[worn.base].name);
  return lines;
}
function swapEquip(it) {   // wear an item from the bag; what you wore goes into the bag
  var slot = it.kind, old = save.equip[slot]; removeFromBag(it); delete it.nw; save.equip[slot] = it; if (old) save.bag.push(old);
}
function itemScore(it) {   // rough "is it better" number for the Equip hint
  if (!it || !it.mods) return 0;
  var s = it.ilvl * 3 + it.tier * 8; it.mods.forEach(function (m) { s += m[0] === 'life' ? m[1] / 3 : m[0] === 'focus' ? m[1] / 3 : m[0] === 'lok' || m[0] === 'mend' ? m[1] * 1.5 : m[1]; });
  if (it.fabled) s += 25; return s;
}

/* ---------- hero stats ---------- */
function talentPoints() { return save.level - 1; }
function talentsTaken() { var n = 0; for (var k in save.talents) if (!TALENT_BY[k].free) n++; return n; }
function canTake(id) {
  var t = TALENT_BY[id]; if (!t || save.talents[id]) return false;
  if (talentsTaken() >= talentPoints()) return false;
  return t.links.some(function (l) { return save.talents[l]; });
}
function canRefund(id) {   // only the end of a branch can be given back
  if (!save.talents[id] || TALENT_BY[id].free) return false;
  return !TALENTS.some(function (t) { return save.talents[t.id] && t.links.indexOf(id) >= 0; });
}
function computeStats() {
  var s = { life: 80 + (save.level - 1) * 9, focus: 50 + (save.level - 1) * 2, power: 0, haste: 0, crit: 5, guard: 0, stride: 0, mend: 0.8, area: 0, cdr: 0, lok: 0, freg: 0,
    dashcd: 0, gale: 0, artpow: 0, artcost: 0, fx: {} };
  function add(k, v) { if (k in s) s[k] += v; }
  for (var k in save.talents) { var t = TALENT_BY[k]; for (var f in t.fx) add(f, t.fx[f]); }
  var spare = Math.max(0, talentPoints() - (TALENTS.length - 1));   // points beyond the tree become Deep Embers
  if (spare > 0) { s.power += spare * 2; s.life += spare * 5; }
  s.spare = spare;
  ['weapon', 'coat', 'charm'].forEach(function (slot) {
    var it = save.equip[slot]; if (!it) return;
    (it.mods || []).forEach(function (m) { add(m[0], m[1]); });
    if (slot === 'coat') { s.life += 10 + it.ilvl * 3; s.guard += Math.min(12, 2 + Math.floor(it.ilvl / 3)); }
    if (slot === 'charm') s.focus += 6 + it.ilvl;
    if (it.fabled) s.fx[it.fabled] = 1;
  });
  s.guard = Math.min(s.guard, 70);
  s.cdr = Math.min(s.cdr, 50);
  s.wep = save.equip.weapon ? save.equip.weapon.base : 'blade';
  s.dmg = weaponDmg(save.equip.weapon);
  s.rate = WEAPONS[s.wep].rate * (1 + s.haste / 100);
  s.speed = 190 * (1 + s.stride / 100);
  s.life = Math.round(s.life); s.focus = Math.round(s.focus);
  return s;
}

/* ---------- the run (all game logic; no drawing here so tests can run it) ---------- */
function refreshStats() {   // camp stats plus this run's blessings, with caps so nothing breaks
  var s = computeStats();
  if (R) R.blessings.forEach(function (id) { var fx = BLESS_BY[id].fx; for (var k in fx) if (k in s) s[k] += fx[k]; });
  if (twist('glass')) { s.power += 50; s.life *= 0.7; }
  s.guard = Math.min(s.guard, 75); s.dashcd = Math.min(s.dashcd, 60); s.artcost = Math.max(s.artcost, -50); s.cdr = Math.min(s.cdr, 50);
  s.rate = WEAPONS[s.wep].rate * (1 + s.haste / 100); s.speed = 190 * (1 + s.stride / 100); s.life = Math.round(s.life);
  ST = s;
  if (R && R.p) { R.p.hp = Math.min(R.p.hp, ST.life); R.p.fo = Math.min(R.p.fo, ST.focus); }
  return s;
}
function blessCount(id) { return R.blessings.filter(function (b) { return b === id; }).length; }
function blessOffer() {   // three different blessings you can still take
  var pool = BLESSINGS.filter(function (b) { return blessCount(b.id) < 3 && !(b.id === 'breath' && R.p.tonics >= 4); }), out = [];
  while (out.length < 3 && pool.length) out.push(pool.splice(Math.floor(rnd() * pool.length), 1)[0].id);
  return out;
}
function takeBlessing(id) {
  var B = BLESS_BY[id]; if (!B || !R) return false;
  R.blessings.push(id);
  if (B.tonics) R.p.tonics = Math.min(5, R.p.tonics + B.tonics);
  var hadLife = ST.life; refreshStats(); if (ST.life > hadLife) R.p.hp += ST.life - hadLife;
  return true;
}
var R = null;          // the current run, or null in camp
var ST = null;         // hero stats for this run
var DIFF = { gentle: { hp: 0.8, dmg: 0.6, label: 'Gentle' }, normal: { hp: 1, dmg: 1, label: 'Normal' }, hard: { hp: 1.25, dmg: 1.35, label: 'Hard' } };
var ENEMY = {
  mud: { name: 'Mudling', r: 16, hp: 30, spd: 58, dmg: 8, xp: 5, col: '#7d8a4a' },
  moth: { name: 'Moth Flurry', r: 9, hp: 10, spd: 145, dmg: 4, xp: 2, col: '#d8c79a' },
  archer: { name: 'Reed Archer', r: 13, hp: 22, spd: 74, dmg: 7, xp: 6, col: '#6f9a8b' },
  puff: { name: 'Puffcap', r: 15, hp: 26, spd: 42, dmg: 6, xp: 5, col: '#b46a8f' },
  shell: { name: 'Shellback', r: 18, hp: 52, spd: 52, dmg: 14, xp: 9, col: '#5a6f9a' },
  chanter: { name: 'Mudling Chanter', r: 14, hp: 34, spd: 62, dmg: 6, xp: 10, col: '#a08f4c' },
  tick: { name: 'Fuse Tick', r: 10, hp: 14, spd: 125, dmg: 15, xp: 4, col: '#c46a3a' },
  soot: { name: 'Sootwing', r: 14, hp: 40, spd: 80, dmg: 16, xp: 9, col: '#7a6f86' },
  twin: { name: 'Twinwick', r: 11, hp: 26, spd: 60, dmg: 14, xp: 6, col: '#b9c8ff' },
  dig: { name: 'Ashdigger', r: 15, hp: 46, spd: 64, dmg: 16, xp: 10, col: '#9a6a3c' },
  eel: { name: 'The Silt Eel', r: 34, hp: 820, spd: 70, dmg: 19, xp: 260, col: '#3f6f7a', boss: true },
  bell: { name: 'The Bellwright', r: 40, hp: 900, spd: 48, dmg: 19, xp: 300, col: '#4f7a80', boss: true },
  mire: { name: 'Mother Mire', r: 50, hp: 760, spd: 34, dmg: 20, xp: 140, col: '#5f7a3a', boss: true },
  warden: { name: 'The Wick Warden', r: 36, hp: 860, spd: 60, dmg: 18, xp: 220, col: '#c9a25a', boss: true },
  snuffer: { name: 'The Dimkeeper', r: 38, hp: 880, spd: 50, dmg: 19, xp: 320, col: '#5a4e6a', boss: true },
  bellows: { name: 'The Great Bellows', r: 42, hp: 900, spd: 45, dmg: 19, xp: 340, col: '#8a5a3a', boss: true },
  astro: { name: 'The Pale Astronomer', r: 38, hp: 900, spd: 48, dmg: 19, xp: 380, col: '#9aa6c8', boss: true },
  tide: { name: 'The Gloam Tide', r: 40, hp: 900, spd: 46, dmg: 19, xp: 420, col: '#3e4f7a', boss: true },
  pilgrim: { name: 'The Glass Pilgrim', r: 36, hp: 900, spd: 52, dmg: 19, xp: 400, col: '#a9d3d8', boss: true },
  wright: { name: 'The Threadwright', r: 40, hp: 900, spd: 50, dmg: 19, xp: 360, col: '#8a7f9a', boss: true }
};
var ABOUT = { mud: 'Slow and sturdy. Walks straight at you.', moth: 'Comes in flurries of three. Weak, but quick.', archer: 'Keeps its distance and shoots darts. A line shows where it aims.',
  puff: 'Bursts into spores when it dies. Step out of the circle.', shell: 'Its front shell halves your damage. Hit it from the side, or after it charges into a wall.',
  chanter: 'Shields a nearby monster every few seconds. Your auto-aim goes for it first.', tick: 'Lights its fuse when it gets close, then bursts. Kill it or step away.',
  soot: 'Floor 42 and below. Circles at a distance, shows a straight line, then swoops along it. Step to the side, then hit it while it rests.',
  twin: 'Floor 61 and below. They come in pairs: two sparks that circle each other with a crackling line between them. Keep out of the line (a dash is safe). Beat either spark to break it.',
  dig: 'Floor 47 and below. Digs under the floor and bursts out where you stood: a dashed circle shows the spot. Step out of it, then hit it while it is dazed.',
  mire: 'Floor 5. Lobs mud and splits off mudlings as it weakens.', warden: 'Floor 10. Spinning fire spokes (the spot right next to it is safe), ember rings, moths and a charge.',
  bell: 'Floor 15. Rolling rings you can dash through (each toll hurts at most once), and a chain that pulls you in.', eel: 'Floor 20. Swims between the drain grates, and a rattling grate shows where it will burst out. Sprays brine and leaves slick silt that slows you.',
  bellows: 'Floor 45. Draws you in toward it (walk or dash out of the circle), blows a cone of embers where you stood, and drops falling cinders. Pillars don’t block the blast.',
  astro: 'Floor 60. Marks bright circles labelled SAFE, then starlight falls everywhere else: stand inside a bright circle before it lands. Also sends quick lines of falling stars at you, and calls Twinwicks as it weakens.',
  tide: 'Floor 75. Darkens one side of the hall and marks a line: cross the line into the light before the dark side is hit. Sends two rings of dark water, each with one gap: walk through each gap in turn, or dash through the ring. Right next to it is safe from the rings. Calls Sootwings as it weakens, and near the end the dark comes from two sides, one after the other.',
  pilgrim: 'Floor 65. Throws fans of glass shards, and sets a pane of glass under you that bursts into shards: step out, then keep between the shards. As it weakens it splits into look-alikes, and only the real one has a flame inside. Get closest to the real one so your attacks hit it, and the copies shatter.',
  wright: 'Floor 55. Lays a row of dashed threads across the hall that flare a moment later: stand in the gap in the row, or step out of it. Spins sticky webs that slow you, and calls Ashdiggers as it weakens. Near the end its rows cross both ways: stand where the two gaps cross.',
  snuffer: 'Floor 25. Shrinks your light for a few seconds (a ring around you shows how long), sends drifting smoke and flaring lines. Stand by a brazier to light it: with two lit, it takes much more damage.' };
var TWISTS = {
  swift: { name: 'Swift halls', text: 'Every monster moves faster.' },
  treasure: { name: 'Treasure', text: 'A chest opens on every floor that pays you Glints.' },
  glass: { name: 'Glass lantern', text: 'Your hits are half again as strong, but you have a third less Life.' },
  dim: { name: 'Dim halls', text: 'Your lantern light is a little smaller.' },
  crowded: { name: 'Crowded', text: 'More monsters in every wave.' }
};
function dayStr(d) { d = d || new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }   // the device's own date, not UTC
function hashNum(str) { var x = 2166136261; for (var i = 0; i < str.length; i++) { x ^= str.charCodeAt(i); x = Math.imul(x, 16777619) >>> 0; } return x >>> 0; }
function dayGap(a, b) { return Math.round((Date.parse(b + 'T12:00:00') - Date.parse(a + 'T12:00:00')) / 864e5) || 0; }   // days from a to b
function dailyTwist(day) { var k = Object.keys(TWISTS); return k[hashNum('twist' + day) % k.length]; }
function dailyFloors() { var f = clamp((save.best || 1) - 4, 1, 30), out = []; while (out.length < 3) { if (!isBossFloor(f)) out.push(f); f++; } return out; }
function weekStr(d) { d = d || new Date(); return dayStr(new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7))); }   // that week's Monday, the device's own date
function weeklyTwists(wk) { var k = Object.keys(TWISTS), a = hashNum('twistW' + wk) % k.length, b = (a + 1 + hashNum('twist2W' + wk) % (k.length - 1)) % k.length; return [k[a], k[b]]; }   // two different twists
function weeklyStart() { return (save.weekly.week === weekStr() && save.weekly.start) || clamp((save.best || 1) - 6, 1, 30); }   // a start saved for an earlier week doesn't count
function weeklyFloors(st) { var f = st || weeklyStart(), out = []; while (out.length < 5) { if (!isBossFloor(f)) out.push(f); f++; } return out; }
function twist(k) { return !!(R && R.daily && (R.daily.twist === k || R.daily.twist2 === k)); }
var TRAITS = { swift: 'Swift', burning: 'Burning', stout: 'Stout', splitting: 'Splitting' };
function floorPool(f) { var p = ['mud', 'moth']; if (f >= 2) p.push('archer'); if (f >= 3) p.push('puff'); if (f >= 4) p.push('shell'); if (f >= 7) p.push('chanter'); if (f >= 9) p.push('tick'); if (f >= 42) p.push('soot'); if (f >= 47) p.push('dig'); if (f >= 61) p.push('twin'); return p; }
function isBossFloor(f) { return f % 5 === 0; }
function litBraziers() { return R ? R.braziers.filter(function (b) { return b.lit; }).length : 0; }
function playerLight() { var lit = R.phase === 'clear', base = lit ? 400 : R.snuffT > 0 ? 200 : twist('dim') && !hc() ? 300 : 330; return boonOn('far') && R.snuffT <= 0 ? Math.max(420, base) : base; }
/* ---------- wayside lamps: walk onto one for a 20-second boon ---------- */
var BOONS = { quick: { name: 'Quickstep', text: 'you move 30% faster', col: '#8fd6ff' }, fury: { name: 'Fury', text: '40% more damage', col: '#ff9a7a' },
  far: { name: 'Far Sight', text: 'your light reaches further', col: '#ffe08a' }, wind: { name: 'Steady Breath', text: 'your Life comes back quickly', col: '#8ee59a' } };
var BOON_KEYS = ['quick', 'fury', 'far', 'wind'], BOON_TIME = 20;
function boonOn(k) { return !!(R && R.boon && R.boon.k === k && R.boon.t > 0); }
function compass(dx, dy) { var a = Math.atan2(dy, dx), i = Math.round(a / (Math.PI / 4)); return ['east', 'south-east', 'south', 'south-west', 'west', 'north-west', 'north', 'north-east', 'west'][(i + 8) % 8]; }
function placeLamp() {   // uses its own numbers from the floor's seed, so the game's dice (and dailies) are untouched
  var w = R.world, h = hashNum(w.seed + ':lamp'); R.lamp = null;
  if (isBossFloor(R.floor) || h % 3 !== 0) return;
  for (var t = 0; t < 30; t++) {
    var hx = hashNum(w.seed + ':lamp' + t), x = 140 + (hx % 1000) / 1000 * (w.w - 280), y = 140 + ((hx >>> 10) % 1000) / 1000 * (w.h - 280);
    if (dist2(x, y, w.w / 2, w.h / 2) < 260 * 260) continue;
    if (w.pillars.some(function (q) { return dist2(x, y, q.x, q.y) < Math.pow(q.r + 60, 2); })) continue;
    R.lamp = { x: x, y: y, boon: BOON_KEYS[(h >>> 4) % 4], used: false }; return;
  }
}
function lampSay() { return R.lamp ? ' A wayside lamp glows to the ' + compass(R.lamp.x - R.p.x, R.lamp.y - R.p.y) + '.' : ''; }
function takeLamp() {
  var L = R.lamp, B = BOONS[L.boon]; L.used = true; R.boon = { k: L.boon, t: BOON_TIME };
  floatText(L.x, L.y - 30, B.name + '!', B.col, true); sfx('pickart');   // no puff: it would use the game's dice
  say(B.name + ' for 20 seconds: ' + B.text + '.');
}
function bossFor(f) { var k = ['snuffer', 'mire', 'warden', 'bell', 'eel'][(f / 5) % 5]; return k === 'eel' && f >= 45 ? 'bellows' : k === 'mire' && f >= 55 ? 'wright' : k === 'warden' && f >= 60 ? 'astro' : k === 'bell' && f >= 65 ? 'pilgrim' : k === 'snuffer' && f >= 75 ? 'tide' : k; }   // floors 5, 10, 15, 20, 25 …; from floor 45 the Great Bellows takes the Silt Eel's place

function newRun(startFloor, daily, keepBless) {
  R = null; ST = computeStats();
  R = { blessings: [], blessT: 0, floor: startFloor || 1, wave: 0, waves: 0, t: 0, phase: 'fight', en: [], shots: [], zones: [], loot: [], fx: [], nums: [], wisps: [], seeds: [], swings: [], beams: [],
    stairs: null, braziers: [], corpses: [], tip: null, stop: 0, startFloor: startFloor || 1, kills: 0, found: [], xp0: totalXp(), lvl0: save.level, boss: null, banner: null, shake: 0, cam: { x: 0, y: 0 }, msgT: 0, endT: 0, over: null,
    p: { x: 0, y: 0, r: 14, hp: ST.life, fo: ST.focus, face: 0, atkT: 0, dashT: 0, dashing: 0, dvx: 0, dvy: 0, iT: 0, tonics: 3, artCd: [0, 0], gale: false, spinT: 0, spinTick: 0, spin: null, hurtT: 0, walk: 0, lunge: null }
  };
  if (daily === 'week') {   // the week is stamped when the run starts; a clock moved back never pays twice
    var wk = weekStr(), W0 = save.weekly;
    if (!W0.week || wk > W0.week || dayGap(wk, W0.week) > 7) save.weekly = W0 = { week: wk, paid: 0, bonus: 0, start: 0 };
    if (wk === W0.week && !W0.start) W0.start = weeklyStart();   // the week's floors stay put all week
    var tw2 = weeklyTwists(wk), wf = weeklyFloors(wk === W0.week ? W0.start : 0);
    R.daily = { kind: 'week', name: 'Weekly lantern', short: 'Weekly', n: 5, per: 15, bonusG: 25, store: 'weekly', key: wk, day: 'W' + wk, twist: tw2[0], twist2: tw2[1], floors: wf, idx: 0, pays: wk === W0.week && (W0.paid < 5 || !W0.bonus), glints: 0, cleared: 0 };
    startFloor = wf[0]; R.floor = wf[0]; R.startFloor = wf[0];
  } else if (daily) {   // the day is stamped when the run starts; a clock moved back never pays twice
    var today = dayStr();
    if (!save.daily.day || today > save.daily.day || dayGap(today, save.daily.day) > 2) save.daily = { day: today, paid: 0, bonus: 0, best: 0 };
    var fl = dailyFloors();
    R.daily = { kind: 'day', name: 'Daily lantern', short: 'Daily', n: 3, per: 10, bonusG: 15, store: 'daily', key: today, day: today, twist: dailyTwist(today), floors: fl, idx: 0, pays: today === save.daily.day && (save.daily.paid < 3 || !save.daily.bonus), glints: 0, cleared: 0 };
    startFloor = fl[0]; R.floor = fl[0]; R.startFloor = fl[0];
  }
  save.stats.runs++; saveSoon();
  // starting below floor 1 skips blessings, so you get two for every five floors skipped
  if (keepBless) { R.blessings = keepBless.filter(function (id) { return BLESS_BY[id]; }).slice(0, 30); R.p.tonics = Math.min(5, 3 + 2 * R.blessings.filter(function (id) { return id === 'breath'; }).length); }   // a guardian retry keeps the blessings (and Tonics) of the run that fell
  else for (var k = 0; k < (R.daily ? 0 : 2 * Math.floor(((startFloor || 1) - 1) / 5)); k++) { var o = blessOffer().filter(function (b) { return b !== 'breath'; }); if (o.length) R.blessings.push(o[0]); }
  refreshStats(); R.p.hp = ST.life; R.p.fo = ST.focus;
  enterFloor(R.floor);
  return R;
}
function totalXp() { var t = save.xp; for (var L = 1; L < save.level; L++) t += xpToNext(L); return t; }
function enterFloor(f) {
  R.floor = f; R.en = []; R.shots = []; R.zones = []; R.loot = []; R.wisps = []; R.seeds = []; R.beams = []; R.stairs = null; R.boss = null; R.wave = 0;
  var keep = null; if (R.daily) { keep = seed; seed = hashNum(R.daily.day + ':floor' + f); }   // the same halls for everyone on the same day
  var boss = isBossFloor(f), W = boss ? 1100 : 1300, H = boss ? 900 : 1000;
  R.world = { w: W, h: H, pillars: [], puddles: [], grates: [], seed: Math.floor(rnd() * 1e9) };
  var tries = 0;
  while (R.world.pillars.length < (boss ? 2 : ri(3, 6)) && tries++ < 200) {
    var pr = rr(24, 44), px = rr(140, W - 140), py = rr(140, H - 140);
    if (dist2(px, py, W / 2, H / 2) < 220 * 220) continue;
    if (R.world.pillars.some(function (q) { return dist2(px, py, q.x, q.y) < Math.pow(pr + q.r + 90, 2); })) continue;
    R.world.pillars.push({ x: px, y: py, r: pr });
  }
  for (var i = 0; i < 7; i++) R.world.puddles.push({ x: rr(80, W - 80), y: rr(80, H - 80), r: rr(30, 90) });
  R.braziers = [[70, 70], [W - 70, 70], [70, H - 70], [W - 70, H - 70]].map(function (c) { return { x: c[0], y: c[1], lit: false, t: 0, fill: 0 }; });
  if (keep != null) seed = keep;
  placeLamp();
  R.p.x = W / 2; R.p.y = H / 2; R.p.dashing = 0; R.p.spinT = 0; R.p.lunge = null; R.p.pull = null; R.blessT = 0;
  R.p.tonics = Math.max(R.p.tonics, 3);
  R.p.hp = Math.min(ST.life, R.p.hp + ST.life * 0.3); R.p.fo = ST.focus;
  R.cam.x = R.p.x; R.cam.y = R.p.y;
  if (!R.daily) {   // a daily run never moves your deepest floor
    if (f > save.best) save.best = f;
    if (f > (save.journal.deepest[ST.wep] || 0)) save.journal.deepest[ST.wep] = f;
  }
  sweepFeats();
  R.chest = null; R.fans = {}; R.p.mudT = 0; R.corpses = []; R.snuffT = 0; R.smokeT = 0; R.hitFloor = false; R.boon = null; R.lastSaid = false;
  if (boss) {
    R.waves = 1; R.wave = 1; R.phase = 'fight';
    ['bellows', 'wright', 'astro', 'pilgrim', 'tide'].forEach(function (nb) { if (bossFor(f) === nb && !save.journal.seen[nb]) Object.keys(save.journal.fast).forEach(function (fl) { if (bossFor(Number(fl)) === nb) delete save.journal.fast[fl]; }); });   // old Silt Eel and Mother Mire times on these floors don't count
    var b = spawnEnemy(bossFor(f), W / 2, 170, null); b.spawnT = 1.2; if (b.type === 'bellows' || b.type === 'wright' || b.type === 'astro' || b.type === 'pilgrim' || b.type === 'tide') b.cd = 1.6; b.t0 = R.t + 1.2; b.diff = save.settings.diff; R.boss = b;   // its record clock starts once it can be hit
    if (b.type === 'eel') { R.world.grates = [[0.2, 0.25], [0.8, 0.25], [0.2, 0.78], [0.8, 0.78]].map(function (c) { return { x: W * c[0], y: H * c[1] }; });
      R.world.pillars = R.world.pillars.filter(function (q) { return !R.world.grates.some(function (gr) { return dist2(q.x, q.y, gr.x, gr.y) < Math.pow(q.r + 120, 2); }); }); }
    if (b.type === 'snuffer') R.braziers = [[160, 160], [W - 160, 160], [160, H - 160], [W - 160, H - 160]].map(function (c) { return { x: c[0], y: c[1], lit: false, t: 0, fill: 0 }; });   // closer in, so lighting them pays off
    banner(ENEMY[b.type].name, b.type === 'snuffer' ? 'Light the corner braziers' : 'Floor ' + f); say('Floor ' + f + '. A guardian: ' + ENEMY[b.type].name + '.' + (b.type === 'snuffer' ? ' Stand by a brazier to light it. With two lit, it takes much more damage.' : '')); sfx('boss');
  } else {
    R.waves = f <= 2 ? 2 : 3; R.phase = 'fight'; nextWave();
    var region = regionName(f);
    if (R.daily) { var D0 = R.daily, twn = TWISTS[D0.twist].name + (D0.twist2 ? ' + ' + TWISTS[D0.twist2].name : ''); banner(D0.name + ' · ' + (D0.idx + 1) + ' of ' + D0.n, twn + ' · floor ' + f);
      say(D0.name + ', floor ' + (D0.idx + 1) + ' of ' + D0.n + '. ' + (D0.idx === 0 ? [D0.twist, D0.twist2].filter(Boolean).map(function (k) { return TWISTS[k].name + ': ' + TWISTS[k].text + (k === 'dim' && hc() ? ' No change while High contrast is on.' : ''); }).join(' ') : twn + '.') + lampSay()); }
    else { banner('Floor ' + f, region && (f === 21 || f === 41 || f === 61 || f === R.startFloor) ? region : f === 1 ? 'Relight the hall' : 'Clear ' + R.waves + ' waves'); say('Floor ' + f + '.' + (region && (f === 21 || f === 41 || f === 61 || f === R.startFloor) ? ' You are in ' + region + '.' : '') + lampSay()); }
  }
  saveSoon();
}
function nextWave() {
  R.wave++;
  var keepW = null; if (R.daily) { keepW = seed; seed = hashNum(R.daily.day + ':floor' + R.floor + ':wave' + R.wave); }
  var f = R.floor, pool = floorPool(f), n = Math.min(twist('crowded') ? 30 : 24, Math.round((5 + f * 1.1 + R.wave * 2) * (twist('crowded') ? 1.4 : 1)));
  var eliteChance = f >= 3 ? 0.07 + f * 0.004 : 0, forced = f >= 6, chanters = 0, ticks = 0, soots = 0, digs = 0, twins = 0;
  for (var i = 0; i < n; i++) {
    var type = pick(pool); if (type === 'moth' && rnd() < 0.5) type = pick(pool);
    if (type === 'chanter' && chanters++ >= 1) type = 'mud';   // one Chanter a wave
    if (type === 'tick' && ticks++ >= 3) type = 'moth';         // three Ticks a wave at most
    if (type === 'soot' && soots++ >= 2) type = 'mud';          // two Sootwings a wave at most
    if (type === 'dig' && digs++ >= 2) type = 'mud';            // two Ashdiggers a wave at most
    if (type === 'twin' && twins++ >= 2) type = 'mud';          // two Twinwick pairs a wave at most
    var pos = spawnPoint(), trait = null;
    if ((forced && i === 0) || rnd() < eliteChance) trait = pick(Object.keys(TRAITS));
    if (trait === 'splitting' && (type === 'chanter' || type === 'tick' || type === 'soot' || type === 'dig' || type === 'twin')) trait = 'stout';   // their limits would break if they split
    var cnt = type === 'moth' ? 3 : 1;
    if (type === 'twin') { spawnTwins(pos.x, pos.y, trait); continue; }
    for (var j = 0; j < cnt; j++) spawnEnemy(type, pos.x + rr(-30, 30), pos.y + rr(-30, 30), j === 0 ? trait : null);
  }
  if (keepW != null) seed = keepW;
  if (R.wave > 1) say('Wave ' + R.wave + ' of ' + R.waves + '.');
}
function spawnPoint() {
  var W = R.world.w, H = R.world.h;
  if (R.daily) {
    var dx = rr(60, W - 60), dy = rr(60, H - 60), bad = function (x, y) { return dist2(x, y, R.p.x, R.p.y) < 320 * 320 || R.world.pillars.some(function (q) { return dist2(x, y, q.x, q.y) < Math.pow(q.r + 30, 2); }); };
    if (bad(dx, dy)) { dx = W - dx; dy = H - dy; }
    if (bad(dx, dy)) { dx = R.p.x > W / 2 ? 80 : W - 80; dy = R.p.y > H / 2 ? 80 : H - 80; }
    return { x: dx, y: dy };
  }
  for (var k = 0; k < 40; k++) {
    var x = rr(60, W - 60), y = rr(60, H - 60);
    if (dist2(x, y, R.p.x, R.p.y) < 320 * 320) continue;
    if (R.world.pillars.some(function (q) { return dist2(x, y, q.x, q.y) < Math.pow(q.r + 30, 2); })) continue;
    return { x: x, y: y };
  }
  return { x: R.p.x > W / 2 ? 80 : W - 80, y: R.p.y > H / 2 ? 80 : H - 80 };
}
function spawnTwins(x, y, trait) {   // a pair: the leader moves both; the same trait on both
  x = clamp(x, 100, R.world.w - 100); var a = spawnEnemy('twin', x - 60, y, trait), b = spawnEnemy('twin', x + 60, y, trait);
  a.mate = b; b.mate = a; a.lead = true; a.spin = Math.PI; return a;
}
function spawnEnemy(type, x, y, trait) {
  var E = ENEMY[type], f = R.floor, d = DIFF[save.settings.diff];
  var deep = Math.max(0, f - 50), hpM = Math.pow(1.12, f - 1) * d.hp * (E.boss ? 1 + Math.min(10, Math.max(0, f - 10)) * 0.05 : 1), dmM = Math.pow(1.08, f - 1 - deep) * Math.pow(1.025, deep);   // past floor 50 monster damage grows more slowly, so one hit never takes a whole Life bar on the deepest floors
  var e = { type: type, x: x, y: y, r: E.r, hp: E.hp * hpM, maxHp: E.hp * hpM, spd: E.spd, dmg: E.dmg * dmM, xp: E.xp * (1 + 0.1 * (f - 1)), trait: trait, boss: !!E.boss,
    face: 0, hitT: 0, cd: rr(0.6, 1.8), aimT: 0, slowT: 0, burnT: 0, burnDps: 0, flash: 0, spawnT: 0.6, state: 'walk', st: 0, wob: rnd() * TAU, kx: 0, ky: 0, trailT: 0, phase: 0, split: 0 };
  if (trait) { e.hp *= 2; e.maxHp *= 2; e.dmg *= 1.25; e.xp *= 3; if (trait === 'swift') e.spd *= 1.5; if (trait === 'stout') { e.hp *= 1.4; e.maxHp *= 1.4; e.r *= 1.25; e.spd *= 0.85; } }
  if (twist('swift') && !E.boss) e.spd *= 1.4;   // speed only: no extra Life, XP or loot
  if (!save.journal.seen[type]) save.journal.seen[type] = 1;
  R.en.push(e); return e;
}

/* ----- the player's actions ----- */
function aimDir(inp) {
  var p = R.p;
  if (inp.ax || inp.ay) return Math.atan2(inp.ay, inp.ax);
  var best = null, bd = 460 * 460;
  R.en.forEach(function (e) { if (e.spawnT > 0 || e.dived) return; var d = dist2(p.x, p.y, e.x, e.y); if (d < bd) { bd = d; best = e; } });
  var ch = null, cd = 380 * 380;   // a Chanter in reach is the first target
  var Wk = WEAPONS[ST.wep]; if (Wk.kind === 'melee') cd = Math.pow(Wk.range + 20, 2);
  R.en.forEach(function (e) { if (e.type !== 'chanter' || e.spawnT > 0) return; var d = dist2(p.x, p.y, e.x, e.y); if (d < cd) { cd = d; ch = e; } });
  if (ch) best = ch;
  if (best) return Math.atan2(best.y - p.y, best.x - p.x);
  return p.face;
}
function nearestEnemyDist() { var p = R.p, bd = Infinity; R.en.forEach(function (e) { if (e.spawnT > 0 || e.dived) return; var d = Math.sqrt(dist2(p.x, p.y, e.x, e.y)) - e.r; if (d < bd) bd = d; }); return bd; }
function rollBase(mult) { var d = ST.dmg; return rr(d[0], d[1]) * (mult || 1) * (1 + ST.power / 100); }
function critOf(v) { var crit = rnd() * 100 < ST.crit; return { v: crit ? v * 1.75 : v, crit: crit }; }
function rollHit(mult) { return critOf(rollBase(mult)); }
function basicAttack(inp) {
  var p = R.p; if (p.atkT > 0 || p.dashing > 0 || p.lunge) return;
  p.atkT = 1 / ST.rate; var a = aimDir(inp); p.face = a; var W = WEAPONS[ST.wep];
  var hit = rollHit(1), gale = p.gale; if (gale) hit.v *= 2;   // Gale Step doubles the next attack that lands
  p.atkN = (p.atkN || 0) + 1;
  if (ST.fx.chime && p.atkN % 5 === 0) { R.zones.push({ own: 'p', kind: 'ring', x: p.x, y: p.y, r: 0, maxR: 130 * (1 + ST.area / 100), t: 0, dur: 0.3, hit: [], opts: {}, dmg: hit.v * 0.6, crit: hit.crit }); sfx('ring'); }
  if (W.kind === 'melee') {
    R.swings.push({ x: p.x, y: p.y, a: a, t: 0, max: 0.18, r: W.range });
    var any = false;
    R.en.forEach(function (e) {
      if (e.spawnT > 0 || e.dived) return;
      var d = Math.sqrt(dist2(p.x, p.y, e.x, e.y));
      if (d > W.range + e.r) return;
      if (Math.abs(angDiff(Math.atan2(e.y - p.y, e.x - p.x), a)) > W.arc / 2 && d > e.r + p.r + 4) return;
      hitEnemy(e, hit.v, { crit: hit.crit, chill: !!ST.fx.saltmarrow, fx: p.x, fy: p.y, basic: true, kb: 100 }); any = true;
    });
    if (any && gale) p.gale = false;
    sfx(any ? 'hit' : 'swing');
  } else {
    var sp = W.speed, r = W.kind === 'bolt' ? 8 : 6;
    R.shots.push({ own: 'p', kind: W.kind, x: p.x + Math.cos(a) * 16, y: p.y + Math.sin(a) * 16, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, r: r, dmg: hit.v, crit: hit.crit, life: 1.1,
      pierce: (W.pierce || 0) + (ST.fx.undertow ? 2 : 0), hits: [], bounce: ST.fx.boatwright ? 1 : 0, oil: ST.fx.lamplighter && W.kind === 'bolt', basic: true, kb: W.kind === 'bolt' ? 35 : 18 });
    p.gale = false;
    sfx('shot');
  }
}
function artInfo(slot) {
  var art = save.arts[slot]; if (!art) return null;
  var A = ARTS[art.art], has = {};
  (art.lenses || []).forEach(function (L) { if (L && lensFits(L.lens, art.art)) has[L.lens] = 1; });
  var rank = save.artRanks[art.art] || 0;
  var cost = A.cost * (1 + ST.artcost / 100) * (has.force ? 1.2 : 1) * (1 - 0.05 * rank);
  var cd = A.cd * (1 - ST.cdr / 100) * (has.quick ? 0.75 : 1);
  return { art: art, A: A, has: has, cost: Math.round(cost), cd: cd, mult: A.mult * (1 + ST.artpow / 100) * (has.force ? 1.35 : 1) * (1 + 0.12 * rank), rank: rank, area: (1 + ST.area / 100) * (has.wide ? 1.4 : 1) };
}
function artHitOpts(info, extra) { var o = { kindle: !!info.has.kindle, chill: !!info.has.chill, thirst: !!info.has.thirst }; for (var k in extra) o[k] = extra[k]; return o; }
function castArt(slot, inp) {
  var p = R.p, info = artInfo(slot);
  if (!info || p.artCd[slot] > 0 || p.dashing > 0 || p.lunge) return false;
  if (p.fo < info.cost) { if (R.msgT <= 0) { floatText(p.x, p.y - 26, 'Not enough Focus', '#9fd8ff'); R.msgT = 0.8; } sfx('deny'); return false; }
  p.fo -= info.cost; p.artCd[slot] = info.cd;
  var a = aimDir(inp); p.face = a; var hit = rollHit(info.mult), id = info.art.art;
  if (id === 'orb') {
    var n = info.has.twin ? 2 : 1;
    for (var i = 0; i < n; i++) { var aa = a + (n > 1 ? (i - 0.5) * 0.3 : 0);
      R.shots.push({ own: 'p', kind: 'orb', x: p.x + Math.cos(aa) * 18, y: p.y + Math.sin(aa) * 18, vx: Math.cos(aa) * 330, vy: Math.sin(aa) * 330, r: 11, dmg: hit.v, crit: hit.crit, life: 1.6, pierce: 0, hits: [],
        boom: 64 * info.area, after: !!info.has.afterglow, opts: artHitOpts(info, { burnAdd: true, kb: 80 }) }); }
    sfx('orb');
  } else if (id === 'reel') {
    p.spinT = 1.0; p.spinTick = 0; p.spin = { dmg: rollBase(info.mult), r: 80 * info.area, opts: artHitOpts(info, { kb: 10 }), after: !!info.has.afterglow }; sfx('spin');
  } else if (id === 'rime') {
    R.zones.push({ own: 'p', kind: 'ring', x: p.x, y: p.y, r: 0, maxR: 175 * info.area, t: 0, dur: 0.55, dmg: hit.v, crit: hit.crit, hit: [], opts: artHitOpts(info, { chill: true, frost: true, kb: 110 }), after: !!info.has.afterglow });
    sfx('rime');
  } else if (id === 'lunge') {
    p.lunge = { a: a, t: 0.24, dmg: hit.v, crit: hit.crit, hit: [], opts: artHitOpts(info, { kb: 90 }) }; p.iT = Math.max(p.iT, 0.3); sfx('dash');
  } else if (id === 'wisps') {
    var w = info.has.twin ? 3 : 2; R.wisps = [];
    var wb = rollBase(info.mult); for (var j = 0; j < w; j++) R.wisps.push({ a: j * TAU / w, life: 12, zapT: 0.4 + j * 0.2, dmg: wb, opts: artHitOpts(info, {}) });
    sfx('wisp');
  } else if (id === 'seed') {
    var s = info.has.twin ? 2 : 1;
    for (var k = 0; k < s; k++) { var sa = a + (s > 1 ? (k - 0.5) * 0.7 : 0), dd = 95;
      var sx = clamp(p.x + Math.cos(sa) * dd, 30, R.world.w - 30), sy = clamp(p.y + Math.sin(sa) * dd, 30, R.world.h - 30);
      R.seeds.push({ x: sx, y: sy, arm: 0.45, life: 9, r: 90 * info.area, dmg: hit.v, crit: hit.crit, opts: artHitOpts(info, { kb: 90 }), after: !!info.has.afterglow }); }
    if (R.seeds.length > 8) R.seeds.splice(0, R.seeds.length - 8);
    sfx('seed');
  }
  return true;
}
function dash(inp) {
  var p = R.p; if (p.dashT > 0 || p.dashing > 0 || p.lunge) return;
  var a = (inp.mx || inp.my) ? Math.atan2(inp.my, inp.mx) : p.face;
  p.dashing = 0.17; p.dvx = Math.cos(a) * 780; p.dvy = Math.sin(a) * 780; p.iT = Math.max(p.iT, 0.26);
  p.dashT = Math.max(0.45, 1.1 * (1 - ST.dashcd / 100) * (ST.fx.mothsilk ? 0.5 : 1));   // never shorter than the dash's own safe moment
  p.pull = null;   // a dash breaks the Bellwright's chain
  if (ST.gale) p.gale = true;
  sfx('dash'); puff(p.x, p.y, '#9fd8ff', 8);
}
function drinkTonic() {
  var p = R.p; if (p.tonics <= 0) { floatText(p.x, p.y - 26, 'No tonics left', '#ffb4a8'); sfx('deny'); return; }
  if (p.hp >= ST.life) { floatText(p.x, p.y - 26, 'Life is full', '#c9ccd3'); return; }
  p.tonics--; var heal = ST.life * 0.42 * (ST.fx.thimble ? 1.5 : 1); p.hp = Math.min(ST.life, p.hp + heal);
  if (ST.fx.gravewax) p.iT = Math.max(p.iT, 1.5);
  floatText(p.x, p.y - 26, '+' + Math.round(heal), '#7ee08a'); puff(p.x, p.y, '#7ee08a', 12); sfx('tonic');
}

/* ----- hits, kills and loot ----- */
function hitEnemy(e, dmg, o) {
  if (e.dead || e.spawnT > 0 || e.dived) return;
  o = o || {};
  if (e.copy) { if (!o.dot) hitCopy(e); return; }   // a glass copy takes no damage: it cracks, and three cracks break it
  if (!o.dot && boonOn('fury')) dmg *= 1.4;   // burns already carry the boosted hit, so they aren't boosted twice
  if (e.shield > 0) { var soak = Math.min(e.shield, dmg); e.shield -= soak; dmg -= soak; e.flash = 0.08; if (e.shield <= 0) { e.shield = 0; floatText(e.x, e.y - e.r - 10, 'Shield broken', '#bfe8ff'); } if (dmg <= 0) return; }
  if (e.type === 'shell' && o.fx != null && e.state !== 'stun') {   // a Shellback's front shell halves damage
    if (Math.abs(angDiff(Math.atan2(o.fy - e.y, o.fx - e.x), e.face)) < 0.95) { dmg *= 0.5; if (rnd() < 0.3) floatText(e.x, e.y - e.r - 8, 'Shell!', '#9fb4dd'); }
  }
  if (e.type === 'snuffer' && litBraziers() >= 2) dmg *= 1.4;   // two lit braziers: it takes much more damage
  e.hp -= dmg; e.flash = 0.12;
  if (o.basic) R.p.fo = Math.min(ST.focus, R.p.fo + 1.5);
  if (o.chill) e.slowT = Math.max(e.slowT, o.frost ? 2.5 : 2);
  if (o.kindle || o.burnAdd) { e.burnT = 3; e.burnDps = Math.max(e.burnDps, dmg * 0.4 / 3); }
  if (o.thirst) R.p.hp = Math.min(ST.life, R.p.hp + dmg * 0.03);
  if (!e.boss && !o.dot && o.kb) {   // each attack pushes by its own amount (spins and zaps barely push), capped so nothing flies away
    var ka = Math.atan2(e.y - R.p.y, e.x - R.p.x), kf = o.kb * (e.trait === 'stout' ? 0.4 : 1);
    e.kx += Math.cos(ka) * kf; e.ky += Math.sin(ka) * kf; var kl = len(e.kx, e.ky); if (kl > 140) { e.kx *= 140 / kl; e.ky *= 140 / kl; }
  }
  if (o.crit && !o.dot) hitStop(0.03);
  if (save.settings.nums && !o.dot) floatText(e.x + rr(-6, 6), e.y - e.r - 4, fmt(dmg) + (o.crit ? '!' : ''), o.crit ? '#ffe08a' : '#ffffff', o.crit);
  if (!o.dot) puff(e.x, e.y, o.crit ? '#ffe08a' : '#ffd9a8', o.crit ? 6 : 3);
  if (e.type === 'pilgrim' && !o.dot && e.state === 'mirror' && liveCopies().length) shatterCopies(e, true);   // a real hit on the real one breaks every copy
  if (e.boss) checkBossPhase(e);
  if (e.hp <= 0) killEnemy(e);
}
function addEclipse(axis, delay, dmg, next) {   // the line sits about 120 from you, toward the middle of the hall, so the light is always in reach
  var p = R.p, W = R.world.w, H = R.world.h, pc = axis === 'x' ? p.x : p.y, mid = axis === 'x' ? W / 2 : H / 2, sd = pc < mid ? 1 : -1;
  R.zones.push({ own: 'e', kind: 'eclipse', fan: (R.fanN = (R.fanN || 0) + 1), axis: axis, line: clamp(pc + sd * 120, 60, (axis === 'x' ? W : H) - 60), lit: sd, x: W / 2, y: H / 2, r: 0, t: 0, delay: delay, dmg: dmg, next: next });
}
function inDark(z, x, y, pad) { var c = z.axis === 'x' ? x : y; return (c - z.line) * z.lit < -(pad || 0); }   // on the dark side of the line
function liveCopies() { return R.en.filter(function (o) { return o.copy && !o.dead; }); }
function breakCopy(c) { if (c.dead) return; c.dead = true; puff(c.x, c.y, '#d8f4f8', calm() ? 6 : 14); }
function hitCopy(c) {
  c.glass--; c.flash = 0.1; floatText(c.x, c.y - c.r - 8, c.glass > 0 ? 'Copy!' : 'Copy broken', '#d8f4f8'); sfx('zap');
  if (R.t - (R.copySaid || -99) > 8) { R.copySaid = R.t; say('That one is a copy. Only the real one has a flame inside.'); }
  if (c.glass <= 0) breakCopy(c);
}
function shatterCopies(b, found) {
  liveCopies().forEach(breakCopy);
  if (found) { floatText(b.x, b.y - b.r - 12, 'Copies shatter!', '#d8f4f8'); say('You found the real one. The copies shatter.'); sfx('boom'); shake(4); }
  else if (b.state === 'mirror' && R.boss === b) say('The copies fade.');
  if (b.state === 'mirror') { b.state = 'walk'; b.cd = rr(0.8, 1.2); }
}
function shardFan(x, y, a, n, spread, spd, dmg, fan) {   // glass shards in a fan; one fan hurts at most once
  for (var k = 0; k < n; k++) { var sa = a + (k - (n - 1) / 2) * spread; R.shots.push({ own: 'e', kind: 'shard', fan: fan, x: x, y: y, vx: Math.cos(sa) * spd, vy: Math.sin(sa) * spd, r: 7, dmg: dmg, life: 3 }); }
}
function startMirror(e) {   // the Pilgrim and its copies stand around you; only the real one has a flame inside
  var p = R.p, W = R.world.w, H = R.world.h, n = (e.mirN = (e.mirN || 0) + 1) >= 3 ? 3 : 2, k = n + 1, base = Math.atan2(H / 2 - p.y, W / 2 - p.x), spots = [];
  var ry = view.h ? clamp(view.h / (view.z || 1) / 2 - 80, 150, 230) : 230, minD = ry * 0.8;   // a flatter ring on a sideways phone, so every figure stays on screen
  for (var i = 0; i < k; i++) { var sp = null, far = null;
    for (var tr = 0; tr < 20; tr++) { var a = base + i * TAU / k + (tr % 2 ? 1 : -1) * Math.ceil(tr / 2) * 0.3, sx = clamp(p.x + Math.cos(a) * 230, 70, W - 70), sy = clamp(p.y + Math.sin(a) * ry, 70, H - 70), cand = { x: sx, y: sy, d: dist2(sx, sy, p.x, p.y) };
      if (!far || cand.d > far.d) far = cand;   // near a wall, the try farthest from you is the fallback
      if (cand.d > minD * minD && !R.world.pillars.some(function (q) { return dist2(sx, sy, q.x, q.y) < Math.pow(q.r + e.r + 10, 2); }) && !spots.some(function (o) { return dist2(sx, sy, o.x, o.y) < 110 * 110; })) { sp = cand; break; } }
    spots.push(sp || far); }
  var real = Math.floor(rnd() * k);
  puff(e.x, e.y, '#d8f4f8', 16);
  spots.forEach(function (sp, i) {
    if (i === real) { e.x = sp.x; e.y = sp.y; e.spawnT = 0.5; return; }
    R.en.push({ type: 'pilgrim', copy: true, x: sp.x, y: sp.y, r: e.r, hp: 1, maxHp: 1, glass: 3, life: 12.5, spd: 0, dmg: e.dmg, xp: 0, trait: null, boss: false,
      face: 0, hitT: 0, cd: 0, aimT: 0, slowT: 0, burnT: 0, burnDps: 0, flash: 0, spawnT: 0.5, state: 'walk', st: 0, wob: e.wob + i, kx: 0, ky: 0, trailT: 0, phase: 0, split: 0, enraged: e.enraged });
  });
  var dx = e.x - p.x, dy = e.y - p.y, where = Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 'to your left' : 'to your right') : (dy < 0 ? 'above you' : 'below you');
  floatText(p.x, p.y - p.r - 30, 'Find the flame', '#ffd9a0'); sfx('ring');
  say('The Glass Pilgrim splits into ' + k + '. Only the real one has a flame inside: it is ' + where + '. Get closest to it so your attacks hit it, and the copies shatter.');
  e.volT = 1.4;
}
function copyStep(c, dt) {
  c.flash -= dt; c.face = Math.atan2(R.p.y - c.y, R.p.x - c.x); c.life -= dt;
  if (c.life <= 0 || !R.boss || R.boss.dead) breakCopy(c);
}
function killEnemy(e) {
  if (e.copy) { breakCopy(e); return; }
  if (e.dead) return; e.dead = true; R.kills++; save.stats.kills++;
  save.journal.beaten[e.type] = (save.journal.beaten[e.type] || 0) + 1; if (e.boss) sweepFeats();
  if (ST.fx.glowworm) R.p.fo = Math.min(ST.focus, R.p.fo + 3);
  var E = ENEMY[e.type];
  gainXp(e.xp);
  if (ST.lok) R.p.hp = Math.min(ST.life, R.p.hp + ST.lok);
  puff(e.x, e.y, E.col, e.boss ? 60 : 14); sfx(e.boss ? 'bossdie' : 'die');
  R.corpses.push({ e: { type: e.type, x: e.x, y: e.y, r: e.r, face: e.face, wob: e.wob, flash: 0, state: 'walk', st: 0, spawnT: 0, enraged: e.enraged }, t: 0 });
  if (e.boss || e.trait) hitStop(e.boss ? 0.12 : 0.06);
  for (var sk = 0; sk < (calm() ? 1 : e.boss ? 10 : 3) && R.fx.length < maxFx(); sk++) { var sa = rnd() * TAU; R.fx.push({ x: e.x, y: e.y, vx: Math.cos(sa) * 120, vy: Math.sin(sa) * 120, life: 1.2, max: 1.2, col: '#ffe08a', size: 3, home: true }); }
  if (e.type === 'puff') R.zones.push({ own: 'e', kind: 'spore', x: e.x, y: e.y, r: 72, t: 0, delay: 0.7, dmg: 10 * Math.pow(1.1, Math.min(R.floor, 51) - 1) * Math.pow(1.025, Math.max(0, R.floor - 51)) });
  if (e.trait === 'splitting') for (var i = 0; i < 2; i++) { var c = spawnEnemy(e.type, e.x + rr(-14, 14), e.y + rr(-14, 14), null); c.hp = c.maxHp = e.maxHp * 0.2; c.r *= 0.8; c.spawnT = 0.2; }
  dropLoot(e);
  if (e.boss) bossDown(e);
}
function dropLoot(e) {
  var chance = e.boss ? 1 : e.trait ? 0.65 : 0.1, f = R.floor, n = e.boss ? 3 : 1;
  for (var i = 0; i < n; i++) if (rnd() < chance) {
    var tw = e.boss ? { 1: 40, 2: 45, 3: 15 } : e.trait ? { 0: 30, 1: 45, 2: 22, 3: 3 } : { 0: 58, 1: 30, 2: 11, 3: 1 };
    var tier = Number(wpick(tw)), slot = wpick({ weapon: 40, coat: 30, charm: 30 });
    addLoot(e.x + rr(-24, 24), e.y + rr(-24, 24), makeGear(slot, tier, f + ri(0, 1)));
  }
  if (e.boss) { addLoot(e.x, e.y + 30, rnd() < 0.5 ? makeArt(unownedArt()) : makeLens()); addLoot(e.x + 30, e.y, makeLens()); }
  else {
    if (rnd() < (e.trait ? 0.12 : 0.025)) addLoot(e.x, e.y, makeLens());
    if (rnd() < (e.trait ? 0.06 : 0.012)) addLoot(e.x, e.y, makeArt(unownedArt()));
  }
  if (rnd() < (e.boss ? 1 : 0.05)) R.loot.push({ x: e.x + rr(-20, 20), y: e.y + rr(-20, 20), tonic: true, t: 0 });
}
function unownedArt() {   // favour Arts you don't own yet
  var have = {}; function mark(a) { if (a && a.kind === 'art') have[a.art] = 1; } save.arts.forEach(mark); save.bag.forEach(mark);
  var left = Object.keys(ARTS).filter(function (k) { return !have[k]; }); return left.length && rnd() < 0.75 ? pick(left) : pick(Object.keys(ARTS));
}
function collectAll() {   // the run is ending on its own: everything still on the floor goes into the bag (or becomes Glints)
  R.loot.forEach(function (L) {
    if (!L.item) return;
    if (save.bag.length < BAG_MAX) { L.item.nw = 1; if (L.item.fabled) save.journal.fabled[L.item.fabled] = 1; save.bag.push(L.item); save.stats.found++; R.found.push(L.item); }
    else save.glints += glintValue(L.item);
  });
  R.loot = []; writeSave(); sweepFeats();
}
function addLoot(x, y, item) { R.loot.push({ x: clamp(x, 20, R.world.w - 20), y: clamp(y, 20, R.world.h - 20), item: item, t: 0 }); }
function pickupLoot() {
  var p = R.p;
  for (var i = R.loot.length - 1; i >= 0; i--) {
    var L = R.loot[i]; if (L.t < 0.35) continue;
    if (dist2(p.x, p.y, L.x, L.y) > 44 * 44) continue;
    if (L.tonic) { if (p.tonics >= 5) continue; p.tonics++; R.loot.splice(i, 1); floatText(p.x, p.y - 26, '+1 Tonic', '#7ee08a'); sfx('pick'); continue; }
    var it = L.item, dimGear = it.tier === 0;
    if (dimGear && save.bag.length >= BAG_MAX - 6) { R.loot.splice(i, 1); save.glints += 1; floatText(L.x, L.y - 20, '+1 Glint (bag nearly full)', '#ffe08a'); saveSoon(); continue; }
    if (save.bag.length >= BAG_MAX) {
      var weak = -1; save.bag.forEach(function (b, k) { if (b.tier === 0 && (weak < 0 || itemScore(b) < itemScore(save.bag[weak]))) weak = k; });
      if (weak >= 0 && !dimGear) { save.bag.splice(weak, 1); floatText(p.x, p.y - 44, 'Dropped a Dim item to make room', '#c9ccd3'); }
      else { if (R.msgT <= 0) { floatText(p.x, p.y - 26, 'Bag is full', '#ffb4a8'); say('Your bag is full. Make room at camp.'); R.msgT = 4; } continue; }
    }
    if (L.item.fabled) save.journal.fabled[L.item.fabled] = 1;
    L.item.nw = 1;
    save.bag.push(L.item); save.stats.found++; R.found.push(L.item); R.loot.splice(i, 1);
    floatText(p.x, p.y - 30, itemName(L.item), itemColor(L.item)); sfx(L.item.kind === 'art' || L.item.kind === 'lens' ? 'pickart' : 'pick' + (L.item.tier || 0));
    if (L.item.tier >= 2 || L.item.kind === 'art') say('Found ' + itemTag(L.item) + ' ' + itemName(L.item) + '.');
    if (L.item.tier >= 2 && L.item.kind !== 'art' && L.item.kind !== 'lens') grantFeats(L.item.fabled ? ['radiant', 'fabled'] : ['radiant']);
    saveSoon();
  }
}
function gainXp(x) {
  if (save.level >= MAX_LEVEL) return;
  save.xp += x;
  while (save.level < MAX_LEVEL && save.xp >= xpToNext(save.level)) {
    save.xp -= xpToNext(save.level); save.level++;
    var oldLife = ST.life; refreshStats(); R.p.hp = ST.life; R.p.fo = ST.focus;
    banner('Level ' + save.level + '!', 'Talent point ready at camp', true); if (save.level === 10 || save.level === 25) sweepFeats(); say('Level ' + save.level + '. You have a talent point to spend at camp.'); sfx('level');
    for (var i = 0; i < 24; i++) puff(R.p.x, R.p.y, '#ffe08a', 1);
    if (ST.life < oldLife) R.p.hp = ST.life;
  }
  if (save.level >= MAX_LEVEL) save.xp = 0;
  saveSoon();
}
function hurtPlayer(dmg, srcX, srcY) {
  var p = R.p; if (p.iT > 0 || R.phase === 'dead' || R.phase === 'won' || R.finishT > 0) return;
  R.hitFloor = true;   // for the Untouched Feat; a dodged hit never gets here
  dmg *= DIFF[save.settings.diff].dmg * (1 - ST.guard / 100);
  if (ST.fx.lastwick && p.hp < ST.life / 3) dmg *= 0.6;
  p.hp -= dmg; p.iT = 0.4; p.hurtT = 0.25; if (dmg > ST.life * 0.12) hitStop(0.05);
  if (p.hp > 0 && !R.tip) tip('hurt', ctl('Tap Dash to dodge. You can’t be hit while dashing.', 'Press Shift to dash. You can’t be hit while dashing.', 'Press B to dash. You can’t be hit while dashing.'));
  floatText(p.x, p.y - 24, '-' + Math.round(dmg), '#ff8a7a');
  shake(dmg > ST.life * 0.12 ? 9 : 4); sfx('hurt');
  if (p.hp <= 0) { p.hp = 0; R.phase = 'dead'; R.endT = 1.4; save.stats.falls++; say('You fell on floor ' + R.floor + '. Everything you found is safe in your bag.'); sfx('fall'); writeSave(); }
}

/* ----- bosses ----- */
function checkBossPhase(e) {
  if (e.type === 'mire') {
    var frac = e.hp / e.maxHp;
    if (e.split < 1 && frac < 0.66 || e.split < 2 && frac < 0.33) { e.split++; for (var i = 0; i < 4; i++) { var m = spawnEnemy('mud', e.x + Math.cos(i * TAU / 4) * 70, e.y + Math.sin(i * TAU / 4) * 70, null); m.spawnT = 0.3; m.xp *= 0.5; } floatText(e.x, e.y - e.r - 10, 'Splits!', '#c7e08a'); say('Mother Mire splits off mudlings.'); }
  }
  if (e.type === 'bell' && !e.called && e.hp / e.maxHp < 0.5) {   // once: three archers join, inside your light
    e.called = true; for (var j = 0; j < 3; j++) { var a = j * TAU / 3 + rnd(), ar = spawnEnemy('archer', clamp(R.p.x + Math.cos(a) * 210, 40, R.world.w - 40), clamp(R.p.y + Math.sin(a) * 210, 40, R.world.h - 40), null); ar.xp *= 0.5; ar.spawnT = 0.8; }
    floatText(e.x, e.y - e.r - 10, 'Calls for help!', '#9fd8e0'); say('The Bellwright calls three Reed Archers.');
  }
  if (e.type === 'bellows' && !e.enraged && e.hp / e.maxHp < 0.4) { e.enraged = true; floatText(e.x, e.y - e.r - 10, 'Roars!', '#ffb547'); say('The Great Bellows roars. Its blast is wider.'); }
  if (e.type === 'astro') {
    if (!e.enraged && e.hp / e.maxHp < 0.35) { e.enraged = true; floatText(e.x, e.y - e.r - 10, 'Dims!', '#cfd8ff'); say('The Pale Astronomer dims. Its bright circles are fewer and smaller.'); }
    if (!e.called && e.hp / e.maxHp < 0.5) { e.called = true; var mid2 = Math.atan2(R.world.h / 2 - R.p.y, R.world.w / 2 - R.p.x); spawnTwins(clamp(R.p.x + Math.cos(mid2) * 280, 100, R.world.w - 100), clamp(R.p.y + Math.sin(mid2) * 280, 100, R.world.h - 100), null);
      R.en.forEach(function (o) { if (o.type === 'twin' && !o.dead) { o.spawnT = Math.max(o.spawnT, 1); o.xp *= 0.5; } }); floatText(e.x, e.y - e.r - 10, 'Calls sparks!', '#cfd8ff'); say('The Pale Astronomer calls a pair of Twinwicks.'); }
  }
  if (e.type === 'tide') {
    if (!e.enraged && e.hp / e.maxHp < 0.35) { e.enraged = true; floatText(e.x, e.y - e.r - 10, 'Rises!', '#b8c4ff'); say('The Gloam Tide rises. Now the dark comes from two sides, one after the other.'); }
    if (!e.called && e.hp / e.maxHp < 0.5) { e.called = true; var mid3 = Math.atan2(R.world.h / 2 - R.p.y, R.world.w / 2 - R.p.x);
      for (var sw4 = 0; sw4 < 2; sw4++) { var sa5 = mid3 + (sw4 ? 0.8 : -0.8), so = spawnEnemy('soot', clamp(R.p.x + Math.cos(sa5) * 280, 60, R.world.w - 60), clamp(R.p.y + Math.sin(sa5) * 280, 60, R.world.h - 60), null); so.spawnT = 0.8; so.xp *= 0.5; }
      floatText(e.x, e.y - e.r - 10, 'Calls wings!', '#b8c4ff'); say('The Gloam Tide calls two Sootwings.'); }
  }
  if (e.type === 'pilgrim') {
    if (!e.enraged && e.hp / e.maxHp < 0.35) { e.enraged = true; floatText(e.x, e.y - e.r - 10, 'Cracks!', '#d8f4f8'); say('The Glass Pilgrim cracks. Its shards come faster and wider.'); }
    var mc = e.hp / e.maxHp < 0.2 ? 3 : e.hp / e.maxHp < 0.45 ? 2 : e.hp / e.maxHp < 0.75 ? 1 : 0;
    if ((e.mirN || 0) + (e.mirrorDue ? 1 : 0) < mc) { e.mirrorDue = true; if (mc - (e.mirN || 0) > 1) e.mirN = mc - 1; }   // one big hit past two marks: only the deepest split happens
  }
  if (e.type === 'wright') {
    if (!e.enraged && e.hp / e.maxHp < 0.4) { e.enraged = true; floatText(e.x, e.y - e.r - 10, 'Unravels!', '#ffd9a0'); say('The Threadwright unravels. Its threads now cross both ways: stand where the two gaps cross.'); }
    var wc = e.hp / e.maxHp < 0.3 ? 2 : e.hp / e.maxHp < 0.6 ? 1 : 0;
    while ((e.calls || 0) < wc) { e.calls = (e.calls || 0) + 1; var mid = Math.atan2(R.world.h / 2 - R.p.y, R.world.w / 2 - R.p.x); for (var dg = 0; dg < 2; dg++) { var da = mid + (dg ? 0.7 : -0.7), dq = spawnEnemy('dig', clamp(R.p.x + Math.cos(da) * 260, 60, R.world.w - 60), clamp(R.p.y + Math.sin(da) * 260, 60, R.world.h - 60), null); dq.spawnT = 0.8; dq.xp *= 0.5; dq.cd = 1.5 + dg; }
      floatText(e.x, e.y - e.r - 10, 'Calls diggers!', '#d8b88a'); say('The Threadwright calls two Ashdiggers.'); }
  }
  if (e.type === 'eel' && !e.enraged && e.hp / e.maxHp < 0.5) { e.enraged = true; floatText(e.x, e.y - e.r - 10, 'Thrashes!', '#9fd8e0'); say('The Silt Eel thrashes and moves faster.'); }
  if (e.type === 'snuffer' && !e.low && e.hp / e.maxHp < 0.4) { e.low = true; floatText(e.x, e.y - e.r - 10, 'Reaches for the braziers!', '#d9c8f0'); say(litBraziers() ? 'The Dimkeeper starts putting out braziers. Light them again.' : 'The Dimkeeper starts putting out braziers. Light them to make it take more damage.'); }
  if (e.type === 'warden' && !e.enraged && e.hp / e.maxHp < 0.3) { e.enraged = true; floatText(e.x, e.y - e.r - 10, 'Blazes up!', '#ffb547'); say('The Wick Warden blazes up and speeds up.'); }
}
function addWeb(x, y) {   // a sticky web that slows like mud; at most four, the oldest goes first
  var ws = R.zones.filter(function (z) { return z.kind === 'web'; });
  if (ws.length >= 4) R.zones.splice(R.zones.indexOf(ws[0]), 1);
  R.zones.push({ own: 'e', kind: 'web', x: clamp(x, 40, R.world.w - 40), y: clamp(y, 40, R.world.h - 40), r: 60, t: 0, dur: 7 });
}
function addPool(x, y) {   // slowing mud; at most four, the oldest dries first
  var pools = R.zones.filter(function (z) { return z.kind === 'mudpool'; });
  if (pools.length >= 4) R.zones.splice(R.zones.indexOf(pools[0]), 1);
  R.zones.push({ own: 'e', kind: 'mudpool', x: clamp(x, 40, R.world.w - 40), y: clamp(y, 40, R.world.h - 40), r: 70, t: 0, dur: 9 });
}
function fmtT(tenths, words) { var s0 = tenths / 10, m = Math.floor(s0 / 60), r = s0 - m * 60, sec = (Math.round(r * 10) / 10).toFixed(1); return (m ? m + (words ? (m === 1 ? ' minute ' : ' minutes ') : ' min ') : '') + sec + (words ? ' seconds' : ' s'); }
function bossDown(e) {
  R.boss = null; save.stats.bosses++;
  var cp = R.floor + 1; if (save.checkpoints.indexOf(cp) < 0) { save.checkpoints.push(cp); save.checkpoints.sort(function (a, b) { return a - b; }); }
  R.en.forEach(function (o) { if (!o.dead && o !== e) { o.dead = true; puff(o.x, o.y, '#888', 6); } });
  e.dived = false; R.snuffT = 0; R.zones = R.zones.filter(function (z) { return z.own !== 'e'; }); R.beams = []; R.shots = R.shots.filter(function (sh) { return sh.own !== 'e'; }); R.p.pull = null;
  var rec = null;   // guardian records: per floor and difficulty, in tenths of a second
  if (!R.daily && e.t0 != null && R.phase !== 'dead' && DIFF[e.diff]) {
    var tt = Math.max(1, Math.round((R.t - e.t0) * 10)), F = save.journal.fast, old = F[R.floor] && F[R.floor][e.diff];
    if (tt <= 36000 && (!old || tt < old)) { F[R.floor] = F[R.floor] || {}; F[R.floor][e.diff] = tt; rec = { name: ENEMY[e.type].name, floor: R.floor, t: tt, old: old || 0, diff: e.diff }; (R.recs = R.recs || []).push(rec); }
    else if (old) rec = { t: tt, old: old, none: true };
  }
  var recB = rec ? fmtT(rec.t) + (rec.none ? ' (best ' + fmtT(rec.old) + ')' : rec.old ? ', new record' : ', first record') + ' · ' : '';
  var recS = rec ? ' in ' + fmtT(rec.t, true) + (rec.none ? ', your best is ' + fmtT(rec.old, true) : rec.old ? ', a new record, ' + fmtT(rec.old - rec.t, true) + ' faster' : ', your first record here') : '';
  banner(ENEMY[e.type].name + ' is gone', recB + 'runs can start on floor ' + cp); say(ENEMY[e.type].name + ' is defeated' + recS + '. You can now start runs on floor ' + cp + '.');
  writeSave();
}
function bossAI(e, dt) {
  var p = R.p, dx = p.x - e.x, dy = p.y - e.y, d = len(dx, dy) || 1, f = R.floor;
  e.cd -= dt * (e.enraged ? 1.5 : 1);
  if (e.state === 'walk') {
    var sp = e.spd * (e.slowT > 0 ? 0.6 : 1);
    if (d > e.r + 60) { e.x += dx / d * sp * dt; e.y += dy / d * sp * dt; }
    e.face = Math.atan2(dy, dx);
    if (e.type === 'pilgrim' && e.mirrorDue) { e.mirrorDue = false; e.state = 'mirror'; e.st = 0; e.lastMove = 'mirror'; return; }
    if (e.cd <= 0) {
      var pools = R.zones.filter(function (z) { return z.kind === 'mudpool'; }).length;
      if (e.type === 'eel') { e.state = e.lastMove === 'dive' ? pick(['spit', 'spit', pools < 4 ? 'pools' : 'spit']) : d < 170 ? pick(['dive', 'spit']) : pick(['spit', 'dive', 'pools']); if (e.state === 'pools' && pools >= 4) e.state = 'spit'; e.st = 0; e.lastMove = e.state; return; }
      if (e.type === 'bellows') {   // inhale only when you are close enough to matter
        var bm = (d < 260 ? ['inhale', 'exhale', 'cinders'] : ['exhale', 'cinders', 'exhale']).filter(function (m) { return m !== e.lastMove; });
        e.state = pick(bm.length ? bm : ['exhale']); e.st = 0; e.lastMove = e.state; return;
      }
      if (e.type === 'tide') {   // rings most of the time, the dark now and then, never two darks in a row
        var tm = ['eclipse', 'ripples', 'ripples'].filter(function (m) { return !(m === 'eclipse' && e.lastMove === 'eclipse'); });
        e.state = pick(tm); e.st = 0; e.lastMove = e.state; return;
      }
      if (e.type === 'pilgrim') {   // shards most of the time, a pane now and then, never two panes in a row
        var gm = ['shards', 'shards', 'pane'].filter(function (m) { return !(m === 'pane' && e.lastMove === 'pane'); });
        e.state = pick(gm); e.st = 0; e.lastMove = e.state; return;
      }
      if (e.type === 'astro') {   // starfall and falling-star lines, never two starfalls in a row
        var am = ['starfall', 'comets', 'comets'].filter(function (m) { return !(m === 'starfall' && e.lastMove === 'starfall'); });
        e.state = pick(am); e.st = 0; e.lastMove = e.state; return;
      }
      if (e.type === 'wright') {   // threads most of the time, webs now and then, never the same move twice in a row
        var webs = R.zones.filter(function (z) { return z.kind === 'web'; }).length, wm = ['weave', 'weave', 'snare'].filter(function (m) { return !(m === 'snare' && (e.lastMove === 'snare' || webs >= 4)); });
        e.state = wm.length ? pick(wm) : 'weave'; e.st = 0; e.lastMove = e.state; return;
      }
      if (e.type === 'snuffer') {
        var clouds = R.zones.filter(function (z) { return z.kind === 'smoke'; }).length, sm = d < 140 ? ['lines', 'snuff', 'smoke'] : ['smoke', 'lines', 'lines', 'snuff'];
        sm = sm.filter(function (m) { return !(m === 'snuff' && R.t < (e.snuffReady || 0)) && !(m === 'smoke' && clouds >= 3) && m !== e.lastMove; });
        e.state = sm.length ? pick(sm) : 'lines'; e.st = 0; e.lastMove = e.state; return;
      }
      var moves = e.type === 'mire' ? (d < 150 ? ['slam', 'glob'] : ['glob', 'glob', 'slam']) : e.type === 'bell' ? (e.lastMove === 'chain' ? ['toll'] : d > 140 && d < 360 ? ['chain', 'toll'] : ['toll', 'toll', 'chain']) : (d < 130 ? ['spokes', 'ring', 'charge'] : ['ring', 'spokes', 'moths', 'charge']);
      if (e.type === 'warden' && R.en.filter(function (o) { return o.type === 'moth' && !o.dead; }).length > 8) moves = moves.filter(function (m) { return m !== 'moths'; });
      e.state = pick(moves); e.st = 0; e.lastMove = e.state;
    }
    return;
  }
  e.st += dt;
  var dm = e.dmg;
  if (e.state === 'dive') {   // into the nearest drain, then out of another one; the grate it will burst from rattles first
    if (e.st < dt * 1.5) {
      e.dived = true; e.rising = false; e.burnT = 0; e.shield = 0;
      var gs = (R.world.grates || []).slice().sort(function (a, b) { return dist2(a.x, a.y, p.x, p.y) - dist2(b.x, b.y, p.x, p.y); });
      var from = gs.slice().sort(function (a, b) { return dist2(a.x, a.y, e.x, e.y) - dist2(b.x, b.y, e.x, e.y); })[0];
      var opts = gs.filter(function (gr) { return gr !== from; }).slice(0, 2); e.tg = opts.length ? pick(opts) : { x: p.x, y: p.y };
      if (R.t - (R.eelSaid || -99) > 10) { R.eelSaid = R.t; say('The Eel dives into a drain. Watch for the rattling grate.'); }
      floatText(e.x, e.y - e.r - 12, 'Dives!', '#9fd8e0'); sfx('splat');
    }
    if (!e.rising) {
      var tx = e.tg.x - e.x, ty = e.tg.y - e.y, td = len(tx, ty);
      if (td > 4) { var step2 = Math.min(td, 380 * dt); e.x += tx / td * step2; e.y += ty / td * step2; }
      if (td <= 4 || e.st > 1.5) { e.x = e.tg.x; e.y = e.tg.y; e.rising = true; e.riseT = e.st; e.tg.rattle = 0.9; R.zones.push({ own: 'e', kind: 'burst', x: e.x, y: e.y, r: 95, t: 0, delay: 0.9, dmg: dm * 1.2 }); }
    } else if (e.st > e.riseT + 0.9) { e.dived = false; e.rising = false; puff(e.x, e.y, '#8aa6a8', 24); shake(7); if (e.enraged) addPool(e.x, e.y); e.state = 'walk'; e.cd = rr(1, 1.6); }
    return;
  }
  if (e.state === 'spit') {
    if (e.st < dt * 1.5) { var fan = (R.fanN = (R.fanN || 0) + 1), nn = e.enraged ? 7 : 5, base2 = Math.atan2(dy, dx); for (var s2 = 0; s2 < nn; s2++) { var ang2 = base2 + (s2 - (nn - 1) / 2) * 0.2; R.shots.push({ own: 'e', kind: 'brine', fan: fan, x: e.x, y: e.y, vx: Math.cos(ang2) * 240, vy: Math.sin(ang2) * 240, r: 9, dmg: dm * 0.75, life: 2.6 }); } sfx('lob'); }
    if (e.st > 0.9) { e.state = 'walk'; e.cd = rr(1.1, 1.8); }
    return;
  }
  if (e.state === 'pools') {
    if (e.st < dt * 1.5) { for (var q2 = 0; q2 < 2; q2++) { var pa = rnd() * TAU, pr2 = rr(70, 150); addPool(p.x + Math.cos(pa) * pr2, p.y + Math.sin(pa) * pr2); } floatText(e.x, e.y - e.r - 12, 'Silt!', '#c7b98a'); sfx('splat'); }
    if (e.st > 0.8) { e.state = 'walk'; e.cd = rr(1, 1.6); }
    return;
  }
  if (e.state === 'snuff') {   // your lantern shrinks for 5 s; below 40% Life it also puts out a lit brazier
    if (e.st < dt * 1.5) {
      R.snuffT = 5; e.snuffReady = R.t + 9; floatText(e.x, e.y - e.r - 12, 'Snuff!', '#d9c8f0'); floatText(p.x, p.y - p.r - 26, 'Light shrinks', '#d9c8f0'); sfx('snuff');
      if (R.t - (R.snuffSaid || -99) > 8) { R.snuffSaid = R.t; say('Your light shrinks for a few seconds.'); }
      if (e.low) { var litB = R.braziers.filter(function (b) { return b.lit; }).sort(function (a, b) { return dist2(a.x, a.y, e.x, e.y) - dist2(b.x, b.y, e.x, e.y); })[0];
        if (litB) { var wasOn = litBraziers() >= 2; litB.lit = false; litB.t = 0; litB.fill = 0; puff(litB.x, litB.y, '#8a8090', 14); say('A brazier went out.' + (wasOn && litBraziers() < 2 ? ' Fewer than two lit: no extra damage.' : '')); } }
    }
    if (e.st > 0.8) { e.state = 'walk'; e.cd = rr(0.9, 1.5); }
    return;
  }
  if (e.state === 'smoke') {   // three slow clouds drift after you
    if (e.st < dt * 1.5) { for (var sc = 0; sc < 3; sc++) { var sa2 = Math.atan2(dy, dx) + (sc - 1) * 0.9; R.zones.push({ own: 'e', kind: 'smoke', x: e.x + Math.cos(sa2) * (e.r + 30), y: e.y + Math.sin(sa2) * (e.r + 30), r: 46, t: 0, dur: 6, spd: 55, arm: 0.6, dmg: dm * 0.25 }); } floatText(e.x, e.y - e.r - 12, 'Smoke!', '#c9c0d6'); sfx('lob'); }
    if (e.st > 0.8) { e.state = 'walk'; e.cd = rr(1, 1.6); }
    return;
  }
  if (e.state === 'lines') {   // three straight lines warn, then flare; one volley hurts at most once
    if (e.st < dt * 1.5) { var wf = (R.fanN = (R.fanN || 0) + 1), wa = Math.atan2(dy, dx); for (var wl = 0; wl < 3; wl++) R.beams.push({ wick: true, fan: wf, x0: e.x, y0: e.y, a: wa + (wl - 1) * 0.38, warn: 0.9, life: 0.35, len: 560, w: 14, dmg: dm * 0.6 }); sfx('beam'); }
    if (e.st > 1.4) { e.state = 'walk'; e.cd = rr(0.9, 1.5); }
    return;
  }
  if (e.state === 'starfall') {   // bright safe circles, then starlight everywhere else (one hit at most); the nearest circle is always in walking reach
    if (e.st < dt * 1.5) {
      var W3 = R.world.w, H3 = R.world.h, nC = e.enraged ? 2 : 3, cr = e.enraged ? 58 : 70, base3 = Math.atan2(H3 / 2 - p.y, W3 / 2 - p.x) + ((e.sfN = (e.sfN || 0) + 1) % 2 ? 0.5 : -0.5), circles = [];
      for (var ci = 0; ci < nC; ci++) { var ca3 = base3 + ci * TAU / nC, cd3 = ci ? 240 : 150, cc = null;
        for (var tr3 = 0; tr3 < 8; tr3++) { var ang3 = ca3 + (tr3 % 2 ? 1 : -1) * Math.ceil(tr3 / 2) * 0.35, cx3 = clamp(p.x + Math.cos(ang3) * cd3, cr + 20, W3 - cr - 20), cy3 = clamp(p.y + Math.sin(ang3) * cd3, cr + 20, H3 - cr - 20);   // keep clear of pillars and of the Astronomer itself
          cc = { x: cx3, y: cy3, r: cr }; if (!R.world.pillars.some(function (q) { return dist2(cx3, cy3, q.x, q.y) < Math.pow(q.r + cr * 0.6, 2); }) && dist2(cx3, cy3, e.x, e.y) > Math.pow(e.r + cr, 2)) break; }
        circles.push(cc); }
      R.zones.push({ own: 'e', kind: 'starfall', fan: (R.fanN = (R.fanN || 0) + 1), x: W3 / 2, y: H3 / 2, r: 0, circles: circles, t: 0, delay: e.sfN === 1 ? 1.9 : 1.55, dmg: dm * 0.8 });
      sfx('ring'); if (R.t - (R.starSaid || -99) > 10) { R.starSaid = R.t; say('Starlight is coming. Stand inside a bright circle marked SAFE.'); }
    }
    if (e.st > 2.2) { e.state = 'walk'; e.cd = rr(0.8, 1.3); }
    return;
  }
  if (e.state === 'eclipse') {   // one side of the hall goes dark, with a line; the dark side is hit once (near the end, a second side follows)
    if (e.st < dt * 1.5) { addEclipse((e.ecN = (e.ecN || 0) + 1) % 2 ? 'x' : 'y', e.ecN === 1 ? 1.8 : 1.5, dm * 0.85, e.enraged); sfx('snuff');
      if (R.t - (R.tideSaid || -99) > 10) { R.tideSaid = R.t; say('The dark is coming. Cross the line into the light.'); } }
    if (e.st > 1.9) { e.state = 'walk'; e.cd = rr(0.8, 1.3); }
    return;
  }
  if (e.state === 'ripples') {   // two rings of dark water roll out, each with one gap; one hit per pair at most, and a dash passes through
    if (e.st < dt * 1.5) { e.ripN = (R.fanN = (R.fanN || 0) + 1); e.ripG = Math.atan2(dy, dx) + ((e.rgN = (e.rgN || 0) + 1) % 2 ? 0.6 : -0.6); floatText(e.x, e.y - e.r - 12, 'Rings!', '#b8c4ff'); }
    for (var rk2 = 0; rk2 < 2; rk2++) { var rt2 = 0.7 + rk2 * 1.1; if (e.st >= rt2 && e.st - dt < rt2) { R.zones.push({ own: 'e', kind: 'ripple', toll: e.ripN, x: e.x, y: e.y, r: e.r, maxR: 760, speed: e.enraged ? 170 : 150, band: 16, ga: e.ripG + (rk2 ? (e.rgN % 2 ? -0.75 : 0.75) : 0), gh: 0.42, t: 0, dmg: dm * 0.45, hitP: false }); sfx('ring'); shake(2); } }
    if (e.st > 2.2) { e.state = 'walk'; e.cd = rr(0.9, 1.4); }
    return;
  }
  if (e.state === 'shards') {   // a short glint, then a fan of glass shards at you
    if (e.st >= 0.35 && e.st - dt < 0.35) { shardFan(e.x, e.y, Math.atan2(dy, dx), e.enraged ? 7 : 5, 0.17, e.enraged ? 235 : 210, dm * 0.5, (R.fanN = (R.fanN || 0) + 1)); sfx('dart'); }
    if (e.st > 0.9) { e.state = 'walk'; e.cd = rr(0.8, 1.3); }
    return;
  }
  if (e.state === 'pane') {   // a pane of glass lands where you stand, then bursts into shards that fly outward
    if (e.st < dt * 1.5) { R.zones.push({ own: 'e', kind: 'pane', x: clamp(p.x, 40, R.world.w - 40), y: clamp(p.y, 40, R.world.h - 40), r: 64, t: 0, delay: e.enraged ? 1.0 : 1.15, dmg: dm * 0.9, n: e.enraged ? 10 : 8, sd: dm * 0.4, sp: e.enraged ? 205 : 185, sa: (e.paneN = (e.paneN || 0) + 1) * 0.4 }); sfx('lob');
      if (R.t - (R.paneSaid || -99) > 10) { R.paneSaid = R.t; say('A pane of glass under you. Step out, then keep between the shards.'); } }
    if (e.st > 1.0) { e.state = 'walk'; e.cd = rr(0.8, 1.3); }
    return;
  }
  if (e.state === 'mirror') {   // it splits into look-alikes that throw shards together (one hit per volley at most)
    if (e.st < dt * 1.5) startMirror(e);
    var cps = liveCopies();
    if (cps.length && e.st >= e.volT) { e.volT += e.enraged ? 1.9 : 2.4; var vf = (R.fanN = (R.fanN || 0) + 1); [e].concat(cps).forEach(function (o) { if (o.spawnT <= 0) shardFan(o.x, o.y, Math.atan2(p.y - o.y, p.x - o.x), 3, 0.2, 200, dm * 0.4, vf); }); sfx('dart'); }
    e.face = Math.atan2(dy, dx);
    if (e.st > 0.6 && !cps.length || e.st > 12) shatterCopies(e, false);
    return;
  }
  if (e.state === 'comets') {   // three quick lines of falling stars aimed at you; one volley hurts at most once
    if (e.st < dt * 1.5) { var cf = (R.fanN = (R.fanN || 0) + 1), cA = Math.atan2(dy, dx); for (var cl = 0; cl < 3; cl++) R.beams.push({ wick: true, star: true, fan: cf, x0: e.x, y0: e.y, a: cA + (cl - 1) * 0.38, warn: 0.8, life: 0.3, len: 620, w: 13, dmg: dm * 0.6 }); sfx('beam'); }
    if (e.st > 1.3) { e.state = 'walk'; e.cd = rr(0.7, 1.2); }
    return;
  }
  if (e.state === 'weave') {   // a row of five threads across the hall with one gap; they warn, then flare once (one hit per weave)
    if (e.st < dt * 1.5) {
      var wfan = (R.fanN = (R.fanN || 0) + 1), W2 = R.world.w, H2 = R.world.h, gap = 1 + ((e.weaveN = (e.weaveN || 0) + 1) % 3), dirs = e.enraged ? [0, 1] : [(e.weaveN % 2)];
      dirs.forEach(function (dv) { var pc = dv ? p.x : p.y, c0 = dv ? clamp(p.x, 130, W2 - 130) : clamp(p.y, 130, H2 - 130), near = clamp(Math.round((pc - c0) / 44) + 2, 0, 4),   // the gap is always one row from yours, so it is in reach even by a wall
          side = (e.weaveN + dv) % 2 ? 1 : -1, g2 = near + side < 0 || near + side > 4 ? near - side : near + side;
        for (var wi = 0; wi < 5; wi++) { if (wi === g2) continue; var off2 = c0 + (wi - 2) * 44;
          R.beams.push(dv ? { wick: true, thread: true, fan: wfan, x0: off2, y0: -30, a: Math.PI / 2, warn: e.enraged ? 1.05 : 1.2, life: 0.35, len: H2 + 60, w: 14, dmg: dm * 0.8 }
                          : { wick: true, thread: true, fan: wfan, x0: -30, y0: off2, a: 0, warn: e.enraged ? 1.05 : 1.2, life: 0.35, len: W2 + 60, w: 14, dmg: dm * 0.8 }); } });
      sfx('beam'); if (R.t - (R.weaveSaid || -99) > 10) { R.weaveSaid = R.t; say('Threads across the hall. Stand in the gap or step out of the row.'); }
    }
    if (e.st > 1.7) { e.state = 'walk'; e.cd = rr(0.7, 1.2); }
    return;
  }
  if (e.state === 'snare') {   // sticky webs on and beside you that slow you while you stand in them
    if (e.st < dt * 1.5) { for (var sw2 = 0; sw2 < 3; sw2++) { var sa3 = e.face + sw2 * 2.1, sr3 = sw2 ? 120 : 0; addWeb(p.x + Math.cos(sa3) * sr3, p.y + Math.sin(sa3) * sr3); } floatText(e.x, e.y - e.r - 12, 'Webs!', '#e6dccb'); sfx('splat'); }
    if (e.st > 0.8) { e.state = 'walk'; e.cd = rr(0.8, 1.3); }
    return;
  }
  if (e.state === 'inhale') {   // a warning circle; it draws you in (see stepPlayer), then a gust hits inside the circle once
    if (e.st < dt * 1.5) { e.face = Math.atan2(dy, dx); R.zones.push({ own: 'e', kind: 'gust', x: e.x, y: e.y, r: 135, t: 0, delay: 1.6, dmg: dm * 1.1 }); sfx('spin');
      if (R.t - (R.bellowsSaid || -99) > 8) { R.bellowsSaid = R.t; say('The Bellows draws you in. Move away.'); } }
    if (e.st > 1.9) { e.state = 'walk'; e.cd = rr(0.8, 1.3); }
    return;
  }
  if (e.state === 'exhale') {   // locks onto where you stand, shows a cone, then one blast of embers and two small fires
    if (e.st < dt * 1.5) { var ca = Math.atan2(dy, dx); e.face = ca; R.zones.push({ own: 'e', kind: 'cone', x: e.x, y: e.y, a: ca, half: e.enraged ? 0.61 : 0.52, len: 380, r: 380, t: 0, delay: e.enraged ? 1.1 : 0.9, dmg: dm * 1.2 });
      if (R.t - (R.exhaleSaid || -99) > 8) { R.exhaleSaid = R.t; say('The Bellows aims a blast at you. Step aside.'); } }
    if (e.st > 1.4) { e.state = 'walk'; e.cd = rr(0.8, 1.3); }
    return;
  }
  if (e.state === 'cinders') {   // falling cinders on and around you, one after another; one cast hurts at most once
    if (e.st < dt * 1.5) { e.cinN = 0; e.cinFan = (R.fanN = (R.fanN || 0) + 1); }
    var cn = e.enraged ? 6 : 4;
    if (e.cinN < cn && e.st > e.cinN * 0.25) { var ox0 = e.cinN ? Math.cos(e.cinN * 2.4 + e.face) * 95 : 0, oy0 = e.cinN ? Math.sin(e.cinN * 2.4 + e.face) * 95 : 0;
      R.zones.push({ own: 'e', kind: 'cinder', fan: e.cinFan, x: clamp(p.x + ox0, 30, R.world.w - 30), y: clamp(p.y + oy0, 30, R.world.h - 30), r: 62, t: 0, delay: 1.0, dmg: dm * 0.9 }); e.cinN++; sfx('lob'); }
    if (e.st > 1.9) { e.state = 'walk'; e.cd = rr(0.9, 1.4); }
    return;
  }
  if (e.state === 'glob') {
    if (e.st < dt * 1.5) { var n = e.enraged ? 5 : 3 + (f > 5 ? 1 : 0); for (var i = 0; i < n; i++) { var gx = p.x + (i ? rr(-110, 110) : 0), gy = p.y + (i ? rr(-110, 110) : 0); R.zones.push({ own: 'e', kind: 'glob', x: clamp(gx, 30, R.world.w - 30), y: clamp(gy, 30, R.world.h - 30), r: 56, t: 0, delay: 1.15, dmg: dm * 0.9, fromX: e.x, fromY: e.y }); } sfx('lob'); }
    if (e.st > 0.9) { e.state = 'walk'; e.cd = rr(1.4, 2.2); }
  } else if (e.state === 'slam') {
    if (e.st < dt * 1.5) R.zones.push({ own: 'e', kind: 'slam', x: e.x, y: e.y, r: e.r + 90, t: 0, delay: 1.0, dmg: dm * 1.3 });
    if (e.st > 1.2) { e.state = 'walk'; e.cd = rr(1.2, 2); shake(10); }
  } else if (e.state === 'spokes') {
    if (e.st < dt * 1.5) { var k = e.enraged ? 6 : 4, base = rnd() * TAU; R.beams = []; for (var j = 0; j < k; j++) R.beams.push({ a: base + j * TAU / k, warn: 0.85, life: 3.2, len: 460, w: 15, tick: 0, dmg: dm * 0.55, spin: (rnd() < 0.5 ? -1 : 1) * (e.enraged ? 0.9 : 0.65) }); sfx('beam'); }
    if (e.st > 4.1) { e.state = 'walk'; e.cd = rr(0.8, 1.5); }
  } else if (e.state === 'ring') {
    if (e.st < dt * 1.5) e.ringN = 0;
    if (e.st > 0.5 + e.ringN * 0.55 && e.ringN < (e.enraged ? 3 : 2)) { var c = 14, off = e.ringN * 0.22; for (var q = 0; q < c; q++) { var ang = off + q * TAU / c; R.shots.push({ own: 'e', kind: 'ember', x: e.x, y: e.y, vx: Math.cos(ang) * 175, vy: Math.sin(ang) * 175, r: 8, dmg: dm * 0.6, life: 4 }); } e.ringN++; sfx('ring'); }
    if (e.st > 2.0) { e.state = 'walk'; e.cd = rr(1, 1.8); }
  } else if (e.state === 'moths') {
    if (e.st < dt * 1.5) { for (var m = 0; m < (e.enraged ? 6 : 4); m++) { var mo = spawnEnemy('moth', e.x + rr(-60, 60), e.y + rr(-60, 60), null); mo.xp = 0.5; } say('Moths gather around the Warden.'); }
    if (e.st > 0.8) { e.state = 'walk'; e.cd = rr(1.2, 2); }
  } else if (e.state === 'toll') {   // the bell swings, then rings roll out: dash through one or stand beyond it
    var n2 = f >= 30 ? 3 : 2;
    if (e.st < dt * 1.5) { e.ring = 0; e.tollN = (R.fanN = (R.fanN || 0) + 1); floatText(e.x, e.y - e.r - 12, 'Toll!', '#cfe9ee'); }
    if (e.st > 0.75 + e.ring * 1.5 && e.ring < n2) { R.zones.push({ own: 'e', kind: 'shock', toll: e.tollN, x: e.x, y: e.y, r: 10, maxR: 380, speed: 230, band: 18, t: 0, dmg: dm * 0.8, hitP: false }); e.ring++; sfx('ring'); shake(3); }
    if (e.st > 0.9 + n2 * 1.5) { e.state = 'walk'; e.cd = rr(1, 1.6); }
  } else if (e.state === 'chain') {   // a line shows where the chain will fly; if it catches you it pulls you in
    if (e.st < dt * 1.5) { e.chA = Math.atan2(dy, dx); R.beams.push({ chain: true, a: e.chA, warn: 0.8, life: 0.35, len: 360, w: 16, hitDone: false }); sfx('lob'); }
    if (e.st > 1.4) { e.state = 'walk'; e.cd = 0.8; }
  } else if (e.state === 'charge') {
    if (e.st < dt * 1.5) { e.chA = Math.atan2(dy, dx); e.chHit = false; }
    if (e.st < 0.75) { e.face = e.chA; }
    else if (e.st < 1.35) { var csp = e.enraged ? 560 : 460; e.x += Math.cos(e.chA) * csp * dt; e.y += Math.sin(e.chA) * csp * dt;
      if (!e.chHit && dist2(e.x, e.y, p.x, p.y) < Math.pow(e.r + p.r, 2)) { e.chHit = true; hurtPlayer(dm * 1.2, e.x, e.y); } }
    else { e.state = 'walk'; e.cd = rr(1, 1.6); }
  }
}

/* ----- one step of the world ----- */
var FIXED = 1 / 60;
function step(dt, inp) {
  if (!R) return;
  R.t += dt; save.stats.time += dt;
  var p = R.p, i, e;
  if (R.banner) { R.banner.t += dt; if (R.banner.t > 3) R.banner = null; }
  if (!R.banner && R.featQ && R.featQ.length) { var fq = R.featQ.shift(); R.banner = { a: fq.a, b: fq.b, t: 0, feat: true, keep: true, say: fq.say }; if (fq.say) say(fq.say); }
  if (R.tip && !R.banner) { R.tip.t += dt; if (R.tip.t > 7) R.tip = null; }   // a tip waits while a banner covers it
  for (var ci = R.corpses.length - 1; ci >= 0; ci--) { R.corpses[ci].t += dt; if (R.corpses[ci].t > 0.45) R.corpses.splice(ci, 1); }
  if (R.t > 1.5 && R.floor === R.startFloor && !R.tip) tip('move', ctl('Drag on the left side to move. You attack the nearest monster on your own.', 'Move with WASD or the arrow keys. You attack the nearest monster on your own.', 'Move with the left stick. You attack the nearest monster on your own.'));
  if (!R.tip && R.en.some(function (e) { return e.type === 'twin' && e.lead && e.spawnT <= 0 && e.mate && !e.mate.dead; })) tip('twin', 'Twinwicks: two sparks joined by a crackling line. Keep out of the line, even when it swings toward you (a dash is safe). Beat either spark to break it.');
  if (!R.tip && save.tips.warn && R.zones.some(function (z) { return z.kind === 'dig'; })) tip('dig', 'An Ashdigger went under the floor. It bursts out in the dashed circle: step out, then hit it while it is dazed.');
  if (!R.tip && R.en.some(function (e) { return e.copy && e.spawnT <= 0; })) tip('mirror', 'Look-alikes: only the real Glass Pilgrim has a flame inside. Get closest to it so your attacks hit it, and the copies shatter. Hits on a copy do no damage.');
  if (!R.tip && R.zones.some(function (z) { return z.kind === 'starfall'; })) tip('star', 'Starfall: stand INSIDE a bright circle marked SAFE. Everywhere else gets hit.');
  if (!R.tip && R.zones.some(function (z) { return z.kind === 'ripple'; })) tip('ring', 'Dark rings: walk through the gap between the bright ticks, or dash through.');
  if (!R.tip && R.zones.some(function (z) { return z.kind === 'eclipse'; })) tip('tide', 'Dark tide: cross the dashed line toward LIGHT before the dark side is hit.');
  if (!R.tip && R.zones.some(function (z) { return z.own === 'e' && z.delay != null && z.kind !== 'starfall' && z.kind !== 'eclipse'; })) tip('warn', 'Dashed shapes show where an attack will land. Step out before they fill.');
  if (!R.tip && R.p.hp < ST.life * 0.45 && R.p.tonics > 0) tip('tonic', ctl('Life is low: tap Tonic to drink one. Monsters sometimes drop more.', 'Life is low: press Q to drink a Tonic. Monsters sometimes drop more.', 'Life is low: press RB to drink a Tonic. Monsters sometimes drop more.'));
  if (!R.tip && R.loot.some(function (l) { return l.item; })) tip('loot', 'Walk near items to pick them up. Brighter colours are better finds.');
  if (!R.tip && R.p.fo >= ST.focus && save.arts.some(function (a) { return a; }) && R.t > 20) tip('art', ctl('Your Focus is full: tap Art 1 or Art 2 to use an Art.', 'Your Focus is full: press K or L to use an Art.', 'Your Focus is full: press X or Y to use an Art.'));
  R.msgT -= dt; R.shake = Math.max(0, R.shake - dt * 30);
  if (R.phase === 'dead') { R.endT -= dt; if (R.endT <= 0 && !R.over) endRun('fell'); stepFx(dt); return; }
  // timers
  p.atkT -= dt; p.dashT -= dt; p.iT -= dt; p.mudT -= dt; p.hurtT -= dt; p.artCd[0] -= dt; p.artCd[1] -= dt;
  p.fo = Math.min(ST.focus, p.fo + dt * 4.5 * (1 + ST.freg / 100));
  p.hp = Math.min(ST.life, p.hp + dt * ST.mend);
  // movement
  var mx = inp.mx || 0, my = inp.my || 0, ml = len(mx, my); if (ml > 1) { mx /= ml; my /= ml; ml = 1; }
  if (p.lunge) {
    var L = p.lunge; L.t -= dt; var lsp = 880;
    p.x += Math.cos(L.a) * lsp * dt; p.y += Math.sin(L.a) * lsp * dt; p.face = L.a;
    R.en.forEach(function (o) { if (L.hit.indexOf(o) < 0 && !o.dead && !o.dived && dist2(o.x, o.y, p.x, p.y) < Math.pow(o.r + 34, 2)) { L.hit.push(o); var oo = L.opts; oo.crit = L.crit; oo.fx = p.x; oo.fy = p.y; hitEnemy(o, L.dmg, oo); } });
    if (rnd() < 0.7) puff(p.x, p.y, '#9fd8ff', 1);
    if (L.t <= 0) p.lunge = null;
  } else if (p.pull) {
    var P = p.pull, pdx = P.x - p.x, pdy = P.y - p.y, pd = len(pdx, pdy) || 1; P.t -= dt;
    if (pd <= P.stop || P.t <= 0) p.pull = null; else { var ps = Math.min(720 * dt, pd - P.stop); p.x += pdx / pd * ps; p.y += pdy / pd * ps; }
  } else if (p.dashing > 0) { p.dashing -= dt; p.x += p.dvx * dt; p.y += p.dvy * dt; if (rnd() < 0.6) puff(p.x, p.y, '#9fd8ff', 1); }
  else {
    var sp = ST.speed * (p.spinT > 0 ? 0.7 : 1) * (p.mudT > 0 ? 0.6 : 1) * (boonOn('quick') ? 1.3 : 1);
    p.x += mx * sp * dt; p.y += my * sp * dt;
    var BB = R.boss; if (BB && BB.type === 'bellows' && BB.state === 'inhale' && BB.st < 1.6 && !BB.dead) {   // the Bellows draws you in at half your speed, never into its body
      var gdx = BB.x - p.x, gdy = BB.y - p.y, gd = len(gdx, gdy) || 1, gstop = BB.r + p.r + 10; if (gd > gstop) { var gs2 = Math.min(sp * 0.5 * dt, gd - gstop); p.x += gdx / gd * gs2; p.y += gdy / gd * gs2; } }
    if (ml > 0.15) { p.walk += dt * 10 * ml; if (!(inp.ax || inp.ay) && !(R.en.length && inp.attack)) p.face = Math.atan2(my, mx); }
  }
  collideWorld(p);
  // actions
  if (inp.dash) dash(inp);
  if (inp.tonic) drinkTonic();
  if (inp.art1) castArt(0, inp);
  if (inp.art2) castArt(1, inp);
  var wantAtk = inp.attack || (save.settings.auto && R.en.length && nearestEnemyDist() < (WEAPONS[ST.wep].kind === 'melee' ? WEAPONS[ST.wep].range + 6 : 380));
  if (wantAtk) basicAttack(inp);
  // spinning reel
  if (p.spinT > 0) { p.spinT -= dt; p.spinTick -= dt;
    if (p.spinTick <= 0) { p.spinTick = 0.2; var S = p.spin; R.en.forEach(function (o) { if (!o.dead && dist2(o.x, o.y, p.x, p.y) < Math.pow(S.r + o.r, 2)) { var oo = S.opts, ch = critOf(S.dmg); oo.crit = ch.crit; oo.fx = p.x; oo.fy = p.y; hitEnemy(o, ch.v, oo); } }); }
    if (p.spinT <= 0 && p.spin && p.spin.after) burnPatch(p.x, p.y, p.spin.r * 0.6, p.spin.dmg * 0.3);
  }
  // enemies
  for (i = 0; i < R.en.length; i++) { e = R.en[i]; if (!e.dead) enemyStep(e, dt); }
  separate(); for (i = 0; i < R.en.length; i++) if (!R.en[i].dead) collideWorld(R.en[i]);
  // shots, zones, wisps, seeds, beams
  stepShots(dt); stepZones(dt); stepWisps(dt); stepSeeds(dt); stepBeams(dt);
  R.en = R.en.filter(function (o) { return !o.dead; });
  // loot
  R.loot.forEach(function (Lt) { Lt.t += dt; if (Lt.t > 0.35 && dist2(Lt.x, Lt.y, p.x, p.y) < 140 * 140) { var a = Math.atan2(p.y - Lt.y, p.x - Lt.x); Lt.x += Math.cos(a) * 160 * dt; Lt.y += Math.sin(a) * 160 * dt; } });
  pickupLoot();
  // waves and floor clear
  if (R.phase === 'fight' && R.en.length === 0) {
    if (R.wave < R.waves && !isBossFloor(R.floor)) nextWave();
    else floorCleared();
  }
  if (R.blessT > 0) { R.blessT -= dt; if (R.blessT <= 0) { R.blessT = 0; var offer = blessOffer(); if (offer.length && ui.offerBlessing) ui.offerBlessing(offer); } }
  if (R.tipLater && R.blessT <= 0 && !ui.dlg) { R.tipLater = null; tip('clear', 'The stairs glow in the middle of the hall. Step on them to go deeper.'); }
  if (R.stairs) { R.stairs.t += dt; if (R.stairs.t > 0.8 && R.blessT <= 0 && !ui.dlg && dist2(p.x, p.y, R.stairs.x, R.stairs.y) < 38 * 38) { sfx('stairs'); if (R.daily) { if (R.daily.idx + 1 < R.daily.floors.length) { R.daily.idx++; enterFloor(R.daily.floors[R.daily.idx]); } } else enterFloor(R.floor + 1); } }
  if (R.finishT > 0) { R.finishT -= dt; if (R.finishT <= 0 && !R.over) { collectAll(); endRun('daily'); } }
  R.braziers.forEach(function (b) { if (b.lit) b.t += dt; });
  if (R.snuffT > 0) R.snuffT = Math.max(0, R.snuffT - dt);
  if (R.phase === 'fight' && !R.boss && !R.lastSaid && R.wave >= R.waves && R.en.length && R.en.length <= 3 && R.t > 1) {   // say where the last few are
    var ne = null, nd = 1e12; R.en.forEach(function (o) { var d0 = dist2(o.x, o.y, p.x, p.y); if (d0 < nd) { nd = d0; ne = o; } });
    if (ne && nd > 300 * 300) { R.lastSaid = true; say(R.en.length + (R.en.length > 1 ? ' monsters left. The nearest is to the ' : ' monster left, to the ') + compass(ne.x - p.x, ne.y - p.y) + '.'); } }
  if (R.lamp && !R.lamp.used && R.phase !== 'dead' && dist2(p.x, p.y, R.lamp.x, R.lamp.y) < 34 * 34) takeLamp();
  if (R.boon && R.phase !== 'dead') { if (R.boon.k === 'wind') p.hp = Math.min(ST.life, p.hp + ST.life * 0.03 * dt); R.boon.t -= dt;
    if (R.boon.t <= 0) { var ended = BOONS[R.boon.k].name; R.boon = null; if (!(ui.liveQ && ui.liveQ.length)) say(ended + ' has ended.'); } }
  if (R.boss && R.boss.type === 'snuffer' && R.phase === 'fight') R.braziers.forEach(function (b) {   // stand by a brazier for a second to light it
    if (b.lit) return;
    if (dist2(p.x, p.y, b.x, b.y) > 70 * 70) { b.fill = Math.max(0, b.fill - dt * 0.5); return; }
    b.fill = Math.min(1, b.fill + dt); if (b.fill >= 1) { b.lit = true; b.t = 0; puff(b.x, b.y, '#ffc46a', 16); sfx('pick'); var nl = litBraziers(); say('You lit a brazier. ' + nl + ' of 4 lit.' + (nl === 2 ? ' The Dimkeeper takes much more damage now.' : '')); if (nl === 4) grantFeats(['fourlit']); }
  });
  (R.world.grates || []).forEach(function (gr) { if (gr.rattle > 0) gr.rattle -= dt; });
  // camera follows
  R.cam.x = lerp(R.cam.x, p.x, Math.min(1, dt * 8)); R.cam.y = lerp(R.cam.y, p.y, Math.min(1, dt * 8));
  stepFx(dt);
}
function floorCleared() {
  var fe = []; if (!R.daily) fe.push('lit1'); if (!R.hitFloor && R.floor >= 3) fe.push('clean'); grantFeats(fe);
  R.phase = 'clear';
  R.braziers.forEach(function (b) { b.lit = true; b.t = 0; });
  R.stairs = { x: R.world.w / 2, y: R.world.h / 2 - (isBossFloor(R.floor) ? 0 : 0), t: 0 };
  if (dist2(R.stairs.x, R.stairs.y, R.p.x, R.p.y) < 80 * 80) R.stairs.y += 160;
  if (R.daily) {
    var D = R.daily, i = D.idx, S0 = save[D.store], sameK = (D.kind === 'week' ? S0.week : S0.day) === D.key; D.cleared = i + 1;
    var firstPay = D.pays && sameK && i + 1 > S0.paid;
    if (D.pays && sameK) {   // paid floor by floor, so a reload never loses or repeats it
      if (i + 1 > S0.paid) { S0.paid = i + 1; save.glints = Math.min(999999, save.glints + D.per); D.glints += D.per; floatText(R.p.x, R.p.y - 40, '+' + D.per + ' Glints', '#ffe08a'); say('+' + D.per + ' Glints.'); }
      if (S0.paid >= D.n && !S0.bonus) { S0.bonus = 1; save.glints = Math.min(999999, save.glints + D.bonusG); D.glints += D.bonusG; }
    }
    if (D.kind === 'day') save.daily.best = save.daily.day === D.day ? Math.max(save.daily.best, i + 1) : save.daily.best;
    if (twist('treasure') && firstPay) openChest(); else if (rnd() < 0.3) openChest();
    if (i >= D.n - 1) { if (D.kind === 'day') grantFeats(['daily3']); R.stairs = null; R.braziers.forEach(function (b) { b.lit = true; b.t = 0; }); banner(D.name + ' lit', D.glints ? '+' + D.glints + ' Glints' : D.kind === 'day' ? 'All three floors' : 'All five floors'); say(D.name + ' complete.' + (D.glints ? ' ' + D.glints + ' Glints earned.' : '')); sfx('clear'); R.finishT = Math.min(9, 2.2 + 3 * (R.featQ || []).filter(function (q) { return q.say; }).length); writeSave(); return; }
  } else if (isBossFloor(R.floor) || rnd() < 0.3) openChest();
  if (!isBossFloor(R.floor)) { banner('The hall is lit', 'A blessing, then the glowing stairs'); R.blessT = 1.3; R.tipLater = 'clear'; }
  else say('Floor ' + R.floor + ' is clear. The stairs down are glowing.');
  sfx('clear');
  writeSave();
}
function openChest() {   // appears when a floor is lit; holds Bright or better
  var x = clamp(R.p.x + (R.p.x < R.world.w / 2 ? 90 : -90), 60, R.world.w - 60), y = clamp(R.p.y, 60, R.world.h - 60), n = isBossFloor(R.floor) ? 2 : 1;
  R.chest = { x: x, y: y, t: 0 };
  var items = []; for (var i = 0; i < n; i++) items.push(makeGear(wpick({ weapon: 40, coat: 30, charm: 30 }), Number(wpick({ 1: 60, 2: 35, 3: 5 })), R.floor + 1));
  if (save.bag.length > BAG_MAX - 2 - n) { var g = 0; items.forEach(function (it) { g += glintValue(it); }); save.glints += g; floatText(x, y - 30, 'Chest: +' + g + ' Glints (bag full)', '#ffe08a'); say('A chest opened. Your bag is full, so it gave ' + g + ' Glints.'); }
  else { items.forEach(function (it, k) { addLoot(x + (k ? 26 : 0), y + 26, it); }); say('A chest opened beside you. Walk over its items to take them.'); }
  puff(x, y, '#ffe08a', 16); sfx('pick2');
}
function enemyStep(e, dt) {
  var p = R.p;
  if (e.spawnT > 0) { e.spawnT -= dt; return; }
  e.flash -= dt; e.hitT -= dt;
  if (e.slowT > 0) e.slowT -= dt;
  if (e.burnT > 0 && !e.dived) { e.burnT -= dt; e.burnAcc = (e.burnAcc || 0) + dt; if (e.burnAcc >= 0.5) { e.burnAcc = 0; hitEnemy(e, e.burnDps * 0.5, { dot: true }); if (rnd() < 0.5) puff(e.x, e.y - 6, '#ff9a3c', 1); if (e.dead) return; } }
  // knockback
  if (!e.dived) { e.x += e.kx * dt * 6; e.y += e.ky * dt * 6; } e.kx *= Math.pow(0.002, dt); e.ky *= Math.pow(0.002, dt);
  if (e.trait === 'burning' && !e.dived) { e.trailT -= dt; if (e.trailT <= 0) { e.trailT = 0.7; R.zones.push({ own: 'e', kind: 'fire', x: e.x, y: e.y, r: 26, t: 0, dur: 2.6, tick: 0, dmg: e.dmg * 0.25 }); } }
  if (e.copy) { copyStep(e, dt); return; }
  if (e.boss) { bossAI(e, dt); collideWorld(e); return; }
  var dx = p.x - e.x, dy = p.y - e.y, d = len(dx, dy) || 1, slow = e.slowT > 0 ? 0.55 : 1, sp = e.spd * slow;
  if (e.type === 'archer') {
    e.cd -= dt;
    if (e.aimT > 0) { e.aimT -= dt; e.face = Math.atan2(dy, dx); if (e.aimT <= 0) { var a = e.face; R.shots.push({ own: 'e', kind: 'dart', x: e.x, y: e.y, vx: Math.cos(a) * 310, vy: Math.sin(a) * 310, r: 5, dmg: e.dmg, life: 2.4 }); e.cd = rr(1.6, 2.4); sfx('dart'); } }
    else {
      var want = d < 210 ? -1 : d > 330 ? 1 : 0, side = Math.sin(R.t * 0.8 + e.wob);
      e.x += (dx / d * want + -dy / d * side * 0.6) * sp * dt; e.y += (dy / d * want + dx / d * side * 0.6) * sp * dt;
      e.face = Math.atan2(dy, dx);
      if (e.cd <= 0 && d < 520) e.aimT = 0.5;
    }
  } else if (e.type === 'chanter') {
    e.cd -= dt;
    var want3 = d < 220 ? -1 : d > 340 ? 1 : 0, side3 = Math.sin(R.t * 0.7 + e.wob);
    e.x += (dx / d * want3 + -dy / d * side3 * 0.5) * sp * dt; e.y += (dy / d * want3 + dx / d * side3 * 0.5) * sp * dt; e.face = Math.atan2(dy, dx);
    if (e.cd <= 0) {
      var ally = null, ad = 280 * 280;
      R.en.forEach(function (o) { if (o === e || o.dead || o.dived || o.boss || o.type === 'chanter' || o.spawnT > 0 || o.shield > 0) return; var dd = dist2(o.x, o.y, e.x, e.y); if (dd < ad) { ad = dd; ally = o; } });
      if (ally) { ally.shield = ally.maxHp * 0.5; R.beams.push({ zap: true, shieldZap: true, x1: e.x, y1: e.y, x2: ally.x, y2: ally.y, life: 0.3 }); floatText(ally.x, ally.y - ally.r - 10, 'Shielded', '#bfe8ff'); sfx('zap'); e.cd = rr(6, 8); }
      else e.cd = 1;
    }
  } else if (e.type === 'twin') {   // two sparks circle each other with a crackling line between them; beat either one to break it
    var mt = e.mate && !e.mate.dead ? e.mate : null;
    if (mt && e.lead) {
      e.zapT = (e.zapT || 0) - dt;   // the line hurts where it was drawn: the sparks' places after last frame's wall and crowd pushes
      if (e.spawnT <= 0 && mt.spawnT <= 0 && e.zapT <= 0 && p.iT <= 0 && segDist2(p.x, p.y, e.x, e.y, mt.x, mt.y) < Math.pow(6 + p.r, 2)) { e.zapT = 0.8; var keepZ = p.iT; hurtPlayer(e.dmg * 0.7, (e.x + mt.x) / 2, (e.y + mt.y) / 2); p.iT = Math.max(keepZ, 0.15); }
      var cxm = (e.x + mt.x) / 2, cym = (e.y + mt.y) / 2, tdx = p.x - cxm, tdy = p.y - cym, tdd = len(tdx, tdy) || 1, spT = e.spd * (e.slowT > 0 || mt.slowT > 0 ? 0.55 : 1);
      if (tdd > 40) { cxm += tdx / tdd * spT * dt; cym += tdy / tdd * spT * dt; }
      e.spin = (e.spin == null ? 0 : e.spin) + 1.1 * dt; e.x = cxm + Math.cos(e.spin) * 60; e.y = cym + Math.sin(e.spin) * 60; mt.x = cxm - Math.cos(e.spin) * 60; mt.y = cym - Math.sin(e.spin) * 60; e.face = mt.face = Math.atan2(tdy, tdx);
    } else if (!mt) { e.x += dx / d * sp * dt; e.y += dy / d * sp * dt; e.face = Math.atan2(dy, dx); }
  } else if (e.type === 'dig') {   // walks in, sinks, tunnels to where you stood (a warning circle shows it), bursts out, then sits dazed
    e.cd -= dt;
    if (e.state === 'sink') { e.kx = e.ky = 0; e.st -= dt; if (e.st <= 0) {
        var tx = clamp(e.goX, 40, R.world.w - 40), ty = clamp(e.goY, 40, R.world.h - 40); R.fanN = (R.fanN || 0) + 1;
        e.zn = { own: 'e', kind: 'dig', fan: 'dig' + R.fanN, x: tx, y: ty, r: 54, t: 0, delay: 1.1, dmg: e.dmg }; R.zones.push(e.zn);
        e.dived = true; e.shield = 0; e.burnT = 0; e.state = 'under'; e.fx0 = e.x; e.fy0 = e.y; sfx('splat'); } }
    else if (e.state === 'under') { var zk = clamp(e.zn.t / e.zn.delay, 0, 1); e.x = e.fx0 + (e.zn.x - e.fx0) * zk; e.y = e.fy0 + (e.zn.y - e.fy0) * zk; e.kx = e.ky = 0;   // follows the circle's own clock, so it lands with the hit
      if (e.zn.t >= e.zn.delay || R.zones.indexOf(e.zn) < 0) { e.x = e.zn.x; e.y = e.zn.y; e.dived = false; e.zn = null; e.state = 'dazed'; e.st = 1.0; puff(e.x, e.y, '#b08a5a', 14); } return; }
    else if (e.state === 'dazed') { e.kx = e.ky = 0; e.st -= dt; if (e.st <= 0) { e.state = 'walk'; e.cd = 3 + (e.wob % 1) * 1.2; } }
    else {
      e.x += dx / d * sp * dt; e.y += dy / d * sp * dt; e.face = Math.atan2(dy, dx);
      if (e.cd <= 0 && d > 140 && d < 440) { e.state = 'sink'; e.st = 0.4; e.goX = p.x; e.goY = p.y; }
    }
  } else if (e.type === 'soot') {   // circles, shows a straight line, swoops along it once, then rests
    e.cd -= dt;
    if (e.state === 'aim') { e.kx = e.ky = 0; e.st -= dt; if (e.st <= 0) { e.state = 'swoop'; e.st = e.reach / 520; e.struck = false; sfx('swing'); } }
    else if (e.state === 'swoop') { e.kx = e.ky = 0; e.st -= dt; e.x += Math.cos(e.face) * 520 * dt; e.y += Math.sin(e.face) * 520 * dt;
      if (!e.struck && dist2(p.x, p.y, e.x, e.y) < Math.pow(e.r + p.r + 2, 2)) { e.struck = true; hurtPlayer(e.dmg, e.x, e.y); }
      if (e.st <= 0 || e.bumped) { e.state = 'rest'; e.st = 0.8; e.bumped = false; } }
    else if (e.state === 'rest') { e.st -= dt; if (e.st <= 0) { e.state = 'walk'; e.cd = 2.6 + (e.wob % 1); } }
    else {
      var nearP = phoneLandscape(window.innerWidth || 0, window.innerHeight || 0), want4 = d < (nearP ? 200 : 240) ? -1 : d > (nearP ? 280 : 340) ? 1 : 0, side4 = Math.sin(R.t * 0.9 + e.wob);
      e.x += (dx / d * want4 + -dy / d * side4 * 0.7) * sp * dt; e.y += (dy / d * want4 + dx / d * side4 * 0.7) * sp * dt; e.face = Math.atan2(dy, dx);
      if (e.cd <= 0 && d < 360) { e.state = 'aim'; e.st = 0.85; e.face = Math.atan2(dy, dx); e.reach = Math.min(364, d + 60); sfx('shot'); }
    }
  } else if (e.type === 'tick') {
    if (e.state === 'fuse') {
      e.st -= dt;
      if (e.st <= 0) {
        e.dead = true; R.zones.push({ own: 'fx', kind: 'boom', x: e.x, y: e.y, r: 85, t: 0, dur: 0.3 }); puff(e.x, e.y, '#ff9a3c', 14); sfx('boom'); shake(4);
        if (dist2(p.x, p.y, e.x, e.y) < Math.pow(85 + p.r * 0.5, 2)) hurtPlayer(e.dmg, e.x, e.y);
        return;
      }
    } else {
      e.x += dx / d * sp * dt; e.y += dy / d * sp * dt; e.face = Math.atan2(dy, dx);
      if (d < 70 + e.r) { e.state = 'fuse'; e.st = 0.9; floatText(e.x, e.y - e.r - 8, 'Fuse!', '#ffb05a'); sfx('lob'); }
    }
  } else if (e.type === 'shell') {
    e.cd -= dt;
    if (e.state === 'wind') { e.st -= dt; if (e.st <= 0) { e.state = 'charge'; e.st = 0.8; } }
    else if (e.state === 'charge') { e.st -= dt; var cs = 400 * slow; e.x += Math.cos(e.face) * cs * dt; e.y += Math.sin(e.face) * cs * dt;
      if (d < e.r + p.r + 2 && e.hitT <= 0) { e.hitT = 0.8; hurtPlayer(e.dmg, e.x, e.y); }
      if (e.st <= 0 || e.bumped) { e.state = 'stun'; e.st = 0.7; e.bumped = false; } }
    else if (e.state === 'stun') { e.st -= dt; if (e.st <= 0) { e.state = 'walk'; e.cd = rr(1.8, 3); } }
    else {
      var want2 = Math.atan2(dy, dx); e.face += clamp(angDiff(want2, e.face), -2.2 * dt, 2.2 * dt);
      e.x += Math.cos(e.face) * sp * dt; e.y += Math.sin(e.face) * sp * dt;
      if (e.cd <= 0 && d < 380 && Math.abs(angDiff(want2, e.face)) < 0.25) { e.state = 'wind'; e.st = 0.7; }
    }
  } else {
    var wob = e.type === 'moth' ? Math.sin(R.t * 7 + e.wob) * 0.9 : 0;
    e.x += (dx / d + -dy / d * wob) * sp * dt; e.y += (dy / d + dx / d * wob) * sp * dt; e.face = Math.atan2(dy, dx);
  }
  if (e.state !== 'charge' && d < e.r + p.r + 2 && e.hitT <= 0 && e.type !== 'archer' && e.type !== 'tick' && e.type !== 'soot' && !(e.type === 'dig' && e.state !== 'walk')) { e.hitT = e.type === 'moth' ? 0.8 : 1.0; hurtPlayer(e.dmg, e.x, e.y); }
  collideWorld(e);
}
function collideWorld(o) {
  var W = R.world, bumped = false;
  if (o.x < o.r + 12) { o.x = o.r + 12; bumped = true; } if (o.x > W.w - o.r - 12) { o.x = W.w - o.r - 12; bumped = true; }
  if (o.y < o.r + 12) { o.y = o.r + 12; bumped = true; } if (o.y > W.h - o.r - 12) { o.y = W.h - o.r - 12; bumped = true; }
  W.pillars.forEach(function (q) { var dx = o.x - q.x, dy = o.y - q.y, d = len(dx, dy) || 1, m = q.r + o.r; if (d < m) { o.x = q.x + dx / d * m; o.y = q.y + dy / d * m; if (m - d > 0.5) bumped = true; } });
  if (bumped && (o.state === 'charge' || o.state === 'swoop')) o.bumped = true;
}
function separate() {
  var en = R.en;
  for (var i = 0; i < en.length; i++) for (var j = i + 1; j < en.length; j++) {
    var a = en[i], b = en[j]; if (a.dead || b.dead || a.dived || b.dived || a.state === 'swoop' || b.state === 'swoop' || a.state === 'aim' || b.state === 'aim') continue;
    var dx = b.x - a.x, dy = b.y - a.y, m = a.r + b.r; if (Math.abs(dx) > m || Math.abs(dy) > m) continue;
    var d = len(dx, dy) || 0.01; if (d >= m) continue;
    var push = (m - d) / 2, nx = dx / d, ny = dy / d, wa = a.boss ? 0 : b.boss ? 1 : 0.5;
    a.x -= nx * push * 2 * wa; a.y -= ny * push * 2 * wa; b.x += nx * push * 2 * (1 - wa); b.y += ny * push * 2 * (1 - wa);
  }
}
function stepShots(dt) {
  var p = R.p;
  for (var i = R.shots.length - 1; i >= 0; i--) {
    var s = R.shots[i]; if (!s) continue;   // a guardian falling can clear the list mid-loop
    s.life -= dt; s.x += s.vx * dt; s.y += s.vy * dt;
    var gone = s.life <= 0 || s.x < 0 || s.y < 0 || s.x > R.world.w || s.y > R.world.h || R.world.pillars.some(function (q) { return dist2(s.x, s.y, q.x, q.y) < q.r * q.r; });
    if (s.own === 'e') {
      if (!gone && dist2(s.x, s.y, p.x, p.y) < Math.pow(s.r + p.r, 2) && p.iT <= 0) { if (!s.fan || !R.fans[s.fan]) { hurtPlayer(s.dmg, s.x, s.y); if (s.fan) R.fans[s.fan] = 1; } gone = true; }
    } else if (!gone) {
      for (var j = 0; j < R.en.length; j++) {
        var e = R.en[j]; if (e.dead || e.spawnT > 0 || e.dived || s.hits.indexOf(e) >= 0) continue;
        if (dist2(s.x, s.y, e.x, e.y) > Math.pow(s.r + e.r, 2)) continue;
        s.hits.push(e);
        if (s.kind === 'orb') { explode(s); gone = true; break; }
        hitEnemy(e, s.dmg, { crit: s.crit, fx: s.x - s.vx * 0.05, fy: s.y - s.vy * 0.05, basic: s.basic, kb: s.kb });
        if (s.bounce > 0) { var nb = nearestOther(e, s.hits, 320); if (nb) { s.bounce--; var a = Math.atan2(nb.y - s.y, nb.x - s.x), spd = len(s.vx, s.vy); s.vx = Math.cos(a) * spd; s.vy = Math.sin(a) * spd; s.life = 0.9; continue; } }
        if (s.pierce > 0) { s.pierce--; continue; }
        gone = true; break;
      }
    }
    if (gone) { if (s.kind === 'orb' && s.life > -1 && !s.done) explode(s); if (s.oil && !s.done) { s.done = true; burnPatch(s.x, s.y, 40, s.dmg * 0.25); } var si = R.shots.indexOf(s); if (si >= 0) R.shots.splice(si, 1); }
  }
}
function nearestOther(from, skip, maxD) { var best = null, bd = maxD * maxD; R.en.forEach(function (e) { if (e.dead || e.dived || e === from || skip.indexOf(e) >= 0) return; var d = dist2(from.x, from.y, e.x, e.y); if (d < bd) { bd = d; best = e; } }); return best; }
function explode(s) {
  if (s.done) return; s.done = true;
  R.en.forEach(function (e) { if (!e.dead && dist2(e.x, e.y, s.x, s.y) < Math.pow(s.boom + e.r, 2)) { var o = s.opts; o.crit = s.crit; o.fx = s.x; o.fy = s.y; hitEnemy(e, s.dmg, o); } });
  R.zones.push({ own: 'fx', kind: 'boom', x: s.x, y: s.y, r: s.boom, t: 0, dur: 0.3 });
  if (s.after) burnPatch(s.x, s.y, s.boom * 0.7, s.dmg * 0.3);
  puff(s.x, s.y, '#ff9a3c', 10); sfx('boom'); shake(2);
}
function burnPatch(x, y, r, dmg) { R.zones.push({ own: 'p', kind: 'oil', x: x, y: y, r: r, t: 0, dur: 2.8, tick: 0, dmg: dmg }); }
function dropZone(z) { var zi = R.zones.indexOf(z); if (zi >= 0) R.zones.splice(zi, 1); }
function inCone(z, x, y, pad) {   // inside a cone's range and angle (with a little room for the body)
  var dx = x - z.x, dy = y - z.y, d = Math.sqrt(dx * dx + dy * dy); if (d > z.len + pad) return false; if (d < 1) return true;
  var da = Math.atan2(Math.sin(Math.atan2(dy, dx) - z.a), Math.cos(Math.atan2(dy, dx) - z.a)); return Math.abs(da) <= z.half + Math.asin(Math.min(1, pad / d));
}
function stepZones(dt) {
  var p = R.p;
  for (var i = R.zones.length - 1; i >= 0; i--) {
    var z = R.zones[i]; if (!z) continue; z.t += dt;
    if (z.kind === 'shock') {   // a rolling ring from the bell; it hits once, and a dash passes through it
      z.r += z.speed * dt;
      var dd = Math.sqrt(dist2(p.x, p.y, z.x, z.y));
      if (!z.hitP && Math.abs(dd - z.r) < z.band + p.r * 0.6 && p.iT <= 0) { z.hitP = true; if (!R.fans[z.toll]) { R.fans[z.toll] = 1; hurtPlayer(z.dmg, z.x, z.y); } }   // one hit per toll, however many rings
      if (z.r >= z.maxR) dropZone(z);
      continue;
    }
    if (z.kind === 'ring') {
      z.r = z.maxR * Math.min(1, z.t / z.dur);
      R.en.forEach(function (e) { if (!e.dead && !e.dived && z.hit.indexOf(e) < 0 && Math.abs(Math.sqrt(dist2(e.x, e.y, z.x, z.y)) - z.r) < e.r + 18) { z.hit.push(e); var o = z.opts; o.crit = z.crit; hitEnemy(e, z.dmg, o); } });
      if (z.t >= z.dur) { if (z.after) burnPatch(z.x, z.y, z.maxR * 0.45, z.dmg * 0.25); dropZone(z); }
      continue;
    }
    if (z.kind === 'eclipse') {   // the dark side is hit once; near the end a second side follows on the other axis
      if (z.t >= z.delay) { if (inDark(z, p.x, p.y, p.r * 0.5) && !R.fans[z.fan] && p.iT <= 0) { R.fans[z.fan] = 1; hurtPlayer(z.dmg, p.x, p.y - 40); }
        shake(5); sfx('boom'); dropZone(z); if (z.next && R.boss) addEclipse(z.axis === 'x' ? 'y' : 'x', 1.5, z.dmg, false); }
      continue;
    }
    if (z.kind === 'ripple') {   // a rolling ring with one gap; it hits once per pair, and a dash passes through it
      z.r += z.speed * dt;
      var rd = Math.sqrt(dist2(p.x, p.y, z.x, z.y));
      if (!z.hitP && z.t > 0.3 && Math.abs(rd - z.r) < z.band + p.r * 0.6 && p.iT <= 0 && Math.abs(angDiff(Math.atan2(p.y - z.y, p.x - z.x), z.ga)) > z.gh + Math.min(0.2, p.r * 0.6 / Math.max(rd, 1))) { z.hitP = true; if (!R.fans[z.toll]) { R.fans[z.toll] = 1; hurtPlayer(z.dmg, z.x, z.y); } }
      if (z.r >= z.maxR) dropZone(z);
      continue;
    }
    if (z.kind === 'starfall') {   // safe inside a bright circle; everywhere else is hit once
      if (z.t >= z.delay) { var safeIn = z.circles.some(function (c) { return dist2(p.x, p.y, c.x, c.y) < Math.pow(c.r + p.r * 0.5, 2); });
        if (!safeIn && !R.fans[z.fan] && p.iT <= 0) { R.fans[z.fan] = 1; hurtPlayer(z.dmg, p.x, p.y - 40); }
        z.circles.forEach(function (c) { puff(c.x, c.y, '#e8ecff', 6); }); shake(6); sfx('boom'); dropZone(z); }
      continue;
    }
    if (z.delay != null) {   // warning, then one hit
      if (z.t >= z.delay) {
        var inside = z.kind === 'cone' ? inCone(z, p.x, p.y, p.r * 0.5) : dist2(p.x, p.y, z.x, z.y) < Math.pow(z.r + p.r * 0.5, 2);
        if (z.own === 'e' && inside && !(z.fan && R.fans[z.fan])) { if (z.fan && p.iT <= 0) R.fans[z.fan] = 1; hurtPlayer(z.dmg, z.x, z.y); }
        if (z.kind === 'pane') { var pf = (R.fanN = (R.fanN || 0) + 1); for (var ps = 0; ps < z.n; ps++) { var pa2 = z.sa + ps * TAU / z.n; R.shots.push({ own: 'e', kind: 'shard', fan: pf, x: z.x, y: z.y, vx: Math.cos(pa2) * z.sp, vy: Math.sin(pa2) * z.sp, r: 7, dmg: z.sd, life: 3 }); } }
        if (z.kind === 'cone') { for (var fp = 0; fp < 2; fp++) { var fr = z.len * (fp ? 0.7 : 0.35); R.zones.push({ own: 'e', kind: 'fire', x: clamp(z.x + Math.cos(z.a) * fr, 30, R.world.w - 30), y: clamp(z.y + Math.sin(z.a) * fr, 30, R.world.h - 30), r: 34, t: 0, dur: 3, tick: 0.5, dmg: z.dmg / 1.2 * 0.25 }); } sfx('boom'); shake(5); }
        else { puff(z.x, z.y, z.kind === 'spore' ? '#d59ad0' : z.kind === 'cinder' || z.kind === 'gust' ? '#ff9a3c' : z.kind === 'dig' ? '#b08a5a' : '#a7b86a', 12); if (z.kind === 'slam' || z.kind === 'gust') shake(8); sfx(z.kind === 'cinder' ? 'boom' : 'splat'); }
        dropZone(z);
      }
      continue;
    }
    if (z.dur != null && z.t >= z.dur) { dropZone(z); continue; }
    if (z.kind === 'smoke') {   // drifts after you; all clouds together hurt at most once every half second
      var sdx = p.x - z.x, sdy = p.y - z.y, sdl = len(sdx, sdy) || 1; z.x += sdx / sdl * z.spd * dt; z.y += sdy / sdl * z.spd * dt;
      if (z.t >= (z.arm || 0) && sdl < z.r + p.r * 0.4 && p.iT <= 0 && (R.smokeT || 0) <= R.t) { R.smokeT = R.t + 0.5; var keepS = p.iT; hurtPlayer(z.dmg, z.x, z.y); p.iT = Math.max(keepS, 0.1); }
      continue;
    }
    if (z.kind === 'mudpool' || z.kind === 'web') { if (p.dashing <= 0 && dist2(p.x, p.y, z.x, z.y) < Math.pow(z.r, 2)) p.mudT = 0.15; continue; }
    if (z.kind === 'oil' || z.kind === 'fire') {
      z.tick -= dt; if (z.tick > 0) continue; z.tick = 0.3;
      if (z.own === 'p') R.en.forEach(function (e) { if (!e.dead && dist2(e.x, e.y, z.x, z.y) < Math.pow(z.r + e.r * 0.5, 2)) hitEnemy(e, z.dmg, { dot: true }); });
      else if (dist2(p.x, p.y, z.x, z.y) < Math.pow(z.r + p.r * 0.4, 2) && p.iT <= 0) { var keep = p.iT; hurtPlayer(z.dmg, z.x, z.y); p.iT = Math.max(keep, 0.1); }
    }
  }
}
function stepWisps(dt) {
  var p = R.p;
  for (var i = R.wisps.length - 1; i >= 0; i--) {
    var w = R.wisps[i]; w.life -= dt; w.a += dt * 2.4; w.zapT -= dt;
    w.x = p.x + Math.cos(w.a) * 46; w.y = p.y + Math.sin(w.a) * 46;
    if (w.zapT <= 0) { var t = null, bd = 240 * 240; R.en.forEach(function (e) { if (e.dead || e.spawnT > 0 || e.dived) return; var d = dist2(w.x, w.y, e.x, e.y); if (d < bd) { bd = d; t = e; } });
      if (t) { w.zapT = 0.7; R.beams.push({ zap: true, x1: w.x, y1: w.y, x2: t.x, y2: t.y, life: 0.12 }); var o = w.opts, ch = critOf(w.dmg); o.crit = ch.crit; o.fx = w.x; o.fy = w.y; hitEnemy(t, ch.v, o); sfx('zap'); } else w.zapT = 0.2; }
    if (w.life <= 0) R.wisps.splice(i, 1);
  }
}
function stepSeeds(dt) {
  for (var i = R.seeds.length - 1; i >= 0; i--) {
    var s = R.seeds[i]; s.arm -= dt; s.life -= dt; if (s.arm > 0) continue;
    var near = R.en.some(function (e) { return !e.dead && e.spawnT <= 0 && !e.dived && dist2(e.x, e.y, s.x, s.y) < Math.pow(60 + e.r, 2); });
    if (near || s.life <= 0) {
      R.en.forEach(function (e) { if (!e.dead && dist2(e.x, e.y, s.x, s.y) < Math.pow(s.r + e.r, 2)) { var o = s.opts; o.crit = s.crit; o.fx = s.x; o.fy = s.y; hitEnemy(e, s.dmg, o); } });
      R.zones.push({ own: 'fx', kind: 'thorns', x: s.x, y: s.y, r: s.r, t: 0, dur: 0.35 }); puff(s.x, s.y, '#9bd06a', 10); sfx('thorn');
      if (s.after) burnPatch(s.x, s.y, s.r * 0.6, s.dmg * 0.25);
      R.seeds.splice(i, 1);
    }
  }
}
function segDist2(px, py, x1, y1, x2, y2) { var vx = x2 - x1, vy = y2 - y1, t = clamp(((px - x1) * vx + (py - y1) * vy) / (vx * vx + vy * vy || 1), 0, 1); return dist2(px, py, x1 + vx * t, y1 + vy * t); }
function stepBeams(dt) {
  var p = R.p, b0 = R.boss;
  for (var i = R.beams.length - 1; i >= 0; i--) {
    var b = R.beams[i];
    if (b.zap) { b.life -= dt; if (b.life <= 0) R.beams.splice(i, 1); continue; }
    if (!b0) { R.beams.splice(i, 1); continue; }
    if (b.warn > 0) { b.warn -= dt; continue; }
    if (b.wick) {
      b.life -= dt; var wx1 = b.x0 + Math.cos(b.a) * 30, wy1 = b.y0 + Math.sin(b.a) * 30, wx2 = b.x0 + Math.cos(b.a) * b.len, wy2 = b.y0 + Math.sin(b.a) * b.len;
      if (!R.fans[b.fan] && p.iT <= 0 && segDist2(p.x, p.y, wx1, wy1, wx2, wy2) < Math.pow(b.w + p.r, 2)) { R.fans[b.fan] = 1; var keepW2 = p.iT; hurtPlayer(b.dmg, wx2, wy2); p.iT = Math.max(keepW2, 0.15); }
      if (b.life <= 0) R.beams.splice(i, 1);
      continue;
    }
    if (b.chain) {
      b.life -= dt;
      if (!b.hitDone) { b.hitDone = true; var cx2 = b0.x + Math.cos(b.a) * b.len, cy2 = b0.y + Math.sin(b.a) * b.len;
        if (segDist2(p.x, p.y, b0.x, b0.y, cx2, cy2) < Math.pow(b.w + p.r, 2) && p.iT <= 0 && !p.lunge && p.dashing <= 0) {
          var keep2 = p.iT; hurtPlayer(b0.dmg * 0.4, b0.x, b0.y); p.iT = Math.max(keep2, 0.2); p.spinT = 0;
          p.pull = { x: b0.x, y: b0.y, stop: b0.r + p.r + 76, t: 0.45 }; say('The chain pulls you in. Dash away!'); } }
      if (b.life <= 0) R.beams.splice(i, 1);
      continue;
    }
    b.life -= dt; b.a += b.spin * dt; b.tick -= dt;
    var x2 = b0.x + Math.cos(b.a) * b.len, y2 = b0.y + Math.sin(b.a) * b.len;
    var inner = b0.r + 34, x1 = b0.x + Math.cos(b.a) * inner, y1 = b0.y + Math.sin(b.a) * inner;   // the spokes start a step away from the Warden, so standing close is a safe spot
    if ((R.beamT || 0) <= R.t && segDist2(p.x, p.y, x1, y1, x2, y2) < Math.pow(b.w + p.r, 2) && p.iT <= 0) { R.beamT = R.t + 0.35; var keep = p.iT; hurtPlayer(b.dmg, x2, y2); p.iT = Math.max(keep, 0.15); }   // one hit at a time, even where spokes cross
    if (b.life <= 0) R.beams.splice(i, 1);
  }
}
function fillEmptySlots() {   // at the end of a run, wear something in any empty slot (never replaces what you wear)
  var out = [];
  [['coat', 'Coat'], ['charm', 'Trinket']].forEach(function (x) {
    if (save.equip[x[0]]) return;
    var best = null; save.bag.forEach(function (it) { if (it.kind === x[0] && (!best || itemScore(it) > itemScore(best))) best = it; });
    if (best) { swapEquip(best); out.push(itemName(best) + ' (' + x[1] + ')'); }
  });
  [0, 1].forEach(function (i) {
    if (save.arts[i]) return;
    var other = save.arts[1 - i], arts = save.bag.filter(function (it) { return it.kind === 'art'; }), pickA = arts.filter(function (a) { return !other || a.art !== other.art; })[0] || arts[0];
    if (!pickA) return; removeFromBag(pickA); delete pickA.nw; pickA.lenses = Array.isArray(pickA.lenses) ? pickA.lenses : [null, null]; save.arts[i] = pickA; out.push(ARTS[pickA.art].name + ' (Art ' + (i + 1) + ')');
  });
  return out;
}
function weakerGear() {   // bag gear that is no better than what you wear at anything (a weapon only against the same kind of weapon)
  return save.bag.filter(function (it) {
    var w = save.equip[it.kind]; if (!w || it.fabled || (it.nw && it.tier >= 2)) return false;
    if (it.kind === 'weapon' && it.base !== w.base) return false;
    if (!(it.kind === 'weapon' || it.kind === 'coat' || it.kind === 'charm')) return false;
    var a = itemStats(it), b = itemStats(w), k, worse = false;   // only when it is better at nothing and worse at something
    for (k in a) { if ((a[k] || 0) > (b[k] || 0) + 0.001) return false; if ((a[k] || 0) < (b[k] || 0) - 0.001) worse = true; }
    for (k in b) if (!(k in a) && b[k] > 0.001) worse = true;
    return worse;
  });
}
function endRun(why) {
  if (!R || R.over) return;
  R.boon = null;
  var filled = fillEmptySlots();
  R.over = { recs: (R.recs || []).slice(), daily: R.daily ? { cleared: R.daily.cleared, glints: R.daily.glints, twist: R.daily.twist, pays: R.daily.pays, kind: R.daily.kind, n: R.daily.n, per: R.daily.per, name: R.daily.name } : null, blessings: R.blessings.slice(), why: why, floor: R.floor, kills: R.kills, found: R.found.slice(), xp: Math.max(0, Math.round(totalXp() - R.xp0)), levels: save.level - R.lvl0, time: R.t, feats: (R.featsRun || []).slice(), featG: R.featG || 0, filled: filled };
  writeSave();
  if (ui.showSummary) ui.showSummary(R.over);
}

/* ----- effects that only show (kept small) ----- */
function maxFx() { return calm() ? 60 : 220; }
function puff(x, y, col, n) {
  n = calm() ? Math.ceil(n / 3) : n;
  for (var i = 0; i < n && R.fx.length < maxFx(); i++) { var a = rnd() * TAU, s = rr(30, 160); R.fx.push({ x: x, y: y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: rr(0.25, 0.6), max: 0.6, col: col, size: rr(1.5, 3.5) }); }
}
function floatText(x, y, text, col, big) { if (R.nums.length > 40) R.nums.shift(); R.nums.push({ x: x, y: y, text: text, col: col, t: 0, big: !!big }); }
function tip(k, text) {   // first-time hints, once each
  if (!R || !save.settings.tips || save.tips[k]) return;
  save.tips[k] = 1; saveSoon(); R.tip = { text: text, t: 0 }; say(text);
}
function ctl(touch, key, pad) { return input.kind === 'pad' ? pad : input.kind === 'key' ? key : touch; }
function hitStop(n) { if (calm() || R.t - (R.lastStop || -9) < 0.25) return; R.stop = Math.max(R.stop || 0, n); R.lastStop = R.t; }   // a tiny pause that makes big hits land
function banner(a, b, keep) { if (R.banner && R.banner.keep && R.banner.t < 2.4) { R.featQ = R.featQ || []; R.featQ.unshift({ a: R.banner.a, b: R.banner.b }); } R.banner = { a: a, b: b || '', t: 0, keep: !!keep }; }   // a Feat or level-up that gets pushed aside waits its turn
function shake(n) { if (save.settings.shake && !calm()) R.shake = Math.max(R.shake, n); }
function stepFx(dt) {
  for (var i = R.fx.length - 1; i >= 0; i--) { var f = R.fx[i]; f.life -= dt;
    if (f.home) { var hx = R.p.x - f.x, hy = R.p.y - f.y, hd = len(hx, hy) || 1, pull = Math.min(1, (1.2 - f.life) * 2); f.vx = f.vx * (1 - pull) + hx / hd * 420 * pull; f.vy = f.vy * (1 - pull) + hy / hd * 420 * pull; if (hd < 14) f.life = 0; }
    else { f.vx *= 0.92; f.vy *= 0.92; }
    f.x += f.vx * dt; f.y += f.vy * dt; if (f.life <= 0) R.fx.splice(i, 1); }
  for (i = R.nums.length - 1; i >= 0; i--) { var n = R.nums[i]; n.t += dt; n.y -= dt * 34; if (n.t > 0.9) R.nums.splice(i, 1); }
  for (i = R.swings.length - 1; i >= 0; i--) { R.swings[i].t += dt; if (R.swings[i].t > R.swings[i].max) R.swings.splice(i, 1); }
}

/* ---------- drawing (everything drawn in code) ---------- */
var cv = null, cx = null, view = { w: 0, h: 0, s: 1, z: 1 }, floorCv = null, floorFor = null, darkCv = null, holeCv = null, glowCache = {};
var reduceMotionMq = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
function zoomFor(w, hh) { return clamp(phoneLandscape(w, hh) ? hh / 440 : Math.min(w, hh) / 470, 0.6, 1.5); }   // a phone held sideways gets a closer view
function phoneLandscape(w, hh) { return w >= hh * 1.25 && hh <= 520; }   // the same test as the landscape CSS below
function touchShown() { var t = save.settings.touch; return t === 'on' || (t !== 'off' && input.kind === 'touch'); }
function btnRect(ox, oy, vw, vh) {   // the thumb-button block, in world units, or null
  if (!touchShown()) return null;
  var be = ui.run && ui.run.el && ui.run.el.querySelector('.lf-btns'), br = be && be.getBoundingClientRect(), cr = cv && cv.getBoundingClientRect();
  if (br && cr && br.width > 0 && br.height > 0) return { x0: (br.left - cr.left) / view.z - ox, x1: (br.right - cr.left) / view.z - ox, y0: (br.top - cr.top) / view.z - oy, y1: (br.bottom - cr.top) / view.z - oy };   // the real buttons, wherever they sit
  if (!phoneLandscape(window.innerWidth || 0, window.innerHeight || 0)) return null;
  var w = 290 / view.z, hh = Math.min(270 / view.z, vh - 34 - 34 - 40 / view.z), right = !save.settings.lefty;
  return { x0: right ? -ox + vw - w : -ox, x1: right ? -ox + vw : -ox + w, y0: -oy + vh - hh, y1: -oy + vh };
}
function inRect(B, x, y) { return !!B && x >= B.x0 && x <= B.x1 && y >= B.y0 && y <= B.y1; }
function dodgeBtns(B, x, y, topY) {   // move an edge arrow out from under the thumb buttons: up above them (when there is room), or to their inner side
  if (!inRect(B, x, y)) return [x, y, false];
  var up = B.y0 - 24 / view.z, side = B.x0 + B.x1 > 2 * x ? B.x1 + 12 / view.z : B.x0 - 12 / view.z, roomUp = up - topY > 60 / view.z;
  return roomUp && Math.abs(y - up) <= Math.abs(x - side) ? [x, up, true] : [side, y, false];
}
function edgeBottom() { return phoneLandscape(window.innerWidth || 0, window.innerHeight || 0) ? 90 / view.z : 34; }   // keep edge arrows clear of the thumb controls on a phone held sideways
function readSafe() {   // the notch and rounded corners, in CSS pixels (0 where the browser doesn't say)
  var host = ui.run && ui.run.el; if (!host || !window.getComputedStyle) return { t: 0, r: 0, b: 0, l: 0 };
  var pr = host.querySelector('.lf-safe'); if (!pr) { pr = document.createElement('div'); pr.className = 'lf-safe'; pr.setAttribute('aria-hidden', 'true'); host.appendChild(pr); }
  var cs = window.getComputedStyle(pr), n = function (k) { return Math.max(0, parseFloat(cs[k]) || 0); };
  return { t: n('paddingTop'), r: n('paddingRight'), b: n('paddingBottom'), l: n('paddingLeft') };
}
function edgeBox(ox, oy, vw, vh) {   // where edge pointers may sit: clear of the screen edge, the notch and the thumb controls
  var S = view.safe || { t: 0, r: 0, b: 0, l: 0 }, z = view.z || 1, y0 = -oy + 34 + S.t / z;
  var he = ui.run && ui.run.el && ui.run.el.querySelector('.lf-hud'), hr = he && he.getBoundingClientRect(), cr = cv && cv.getBoundingClientRect();
  if (hr && cr && hr.height > 0) y0 = Math.max(y0, (hr.bottom - cr.top) / z - oy + 22 / z);   // below the Life bars and the Pause button, with room for the arrow
  return { x0: -ox + 34 + S.l / z, y0: y0, x1: -ox + vw - 34 - S.r / z, y1: -oy + vh - Math.max(edgeBottom(), 34 + S.b / z) };
}
function calm() { return !!(save && save.settings.calm) || !!(reduceMotionMq && reduceMotionMq.matches); }
function hc() { return !!(save && save.settings.hc); }
function sizeCanvas() {
  if (!cv) return;
  var r = cv.getBoundingClientRect(), w = Math.max(200, r.width || window.innerWidth), hh = Math.max(200, r.height || window.innerHeight);
  var dpr = Math.min(window.devicePixelRatio || 1, 2), s = Math.min(dpr, 1400 / Math.max(w, hh));
  view.w = w; view.h = hh; view.s = s; view.z = zoomFor(w, hh); view.safe = readSafe();
  cv.width = Math.round(w * s); cv.height = Math.round(hh * s);
  darkCv = makeCanvas(cv.width, cv.height);
}
function makeCanvas(w, hh) { var c = document.createElement('canvas'); c.width = w; c.height = hh; return c; }
function glow(col, size) {   // cached soft light sprite
  var k = col + size; if (glowCache[k]) return glowCache[k];
  var c = makeCanvas(size, size), g = c.getContext('2d'), gr = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gr.addColorStop(0, col); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, size, size);
  return (glowCache[k] = c);
}
function buildHole() {   // a soft white disc used to cut light out of the dark layer
  holeCv = makeCanvas(256, 256); var g = holeCv.getContext('2d'), gr = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(0.5, 'rgba(0,0,0,0.92)'); gr.addColorStop(0.8, 'rgba(0,0,0,0.45)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
}
function regionName(f) { return f >= 61 ? 'The Starless Vaults' : f >= 41 ? 'The Ember Deeps' : f >= 21 ? 'The Sunken Halls' : ''; }
function buildFloor() {
  var W = R.world.w, H = R.world.h; floorCv = makeCanvas(W, H); floorFor = R.world; var g = floorCv.getContext('2d');
  var hue = R.floor >= 61 ? [250, 262, 240, 270][Math.floor((R.floor - 1) / 5) % 4] : R.floor >= 41 ? [28, 20, 34, 24][Math.floor((R.floor - 1) / 5) % 4] : R.floor >= 21 ? [178, 186, 170, 192][Math.floor((R.floor - 1) / 5) % 4] : [205, 190, 222, 170][Math.floor((R.floor - 1) / 5) % 4];
  var sunk = R.floor >= 21 && R.floor <= 40;
  g.fillStyle = 'hsl(' + hue + ',' + (sunk ? 10 : 18) + '%,16%)'; g.fillRect(0, 0, W, H);
  var saved = seed; seed = R.world.seed >>> 0;
  for (var y = 0; y < H; y += 46) for (var x = (y / 46 % 2) * 23 - 23; x < W; x += 46) {
    var l = 15 + rnd() * 7; g.fillStyle = 'hsl(' + hue + ',' + (sunk ? 6 + rnd() * 6 : 12 + rnd() * 10) + '%,' + l + '%)'; g.fillRect(x + 2, y + 2, 42, 42);
    if (rnd() < 0.12) { g.strokeStyle = 'rgba(0,0,0,.35)'; g.lineWidth = 1; g.beginPath(); g.moveTo(x + rnd() * 40, y + 4); g.lineTo(x + rnd() * 40, y + 40); g.stroke(); }
    if (rnd() < 0.08) { g.fillStyle = 'rgba(90,130,70,.25)'; g.beginPath(); g.arc(x + rnd() * 42, y + rnd() * 42, 4 + rnd() * 8, 0, TAU); g.fill(); }
  }
  R.world.puddles.forEach(function (p) { g.fillStyle = 'rgba(40,80,110,.28)'; g.beginPath(); g.ellipse(p.x, p.y, p.r, p.r * 0.6, 0.3, 0, TAU); g.fill(); g.strokeStyle = 'rgba(150,200,230,.12)'; g.lineWidth = 2; g.stroke(); });
  g.fillStyle = '#0a0d14'; g.fillRect(0, 0, W, 12); g.fillRect(0, H - 12, W, 12); g.fillRect(0, 0, 12, H); g.fillRect(W - 12, 0, 12, H);
  g.strokeStyle = 'hsl(' + hue + ',20%,24%)'; g.lineWidth = 3; g.strokeRect(12, 12, W - 24, H - 24);
  R.world.pillars.forEach(function (q) {
    g.fillStyle = 'rgba(0,0,0,.45)'; g.beginPath(); g.arc(q.x + 8, q.y + 10, q.r, 0, TAU); g.fill();
    var gr = g.createRadialGradient(q.x - q.r * 0.3, q.y - q.r * 0.3, 2, q.x, q.y, q.r); gr.addColorStop(0, 'hsl(' + hue + ',10%,38%)'); gr.addColorStop(1, 'hsl(' + hue + ',14%,24%)');
    g.fillStyle = gr; g.beginPath(); g.arc(q.x, q.y, q.r, 0, TAU); g.fill(); g.strokeStyle = 'rgba(255,255,255,.12)'; g.lineWidth = 2; g.stroke();
  });
  seed = saved;
}
function sparePtr(q, B, BR) {   // keep edge pointers of different kinds (braziers, the lamp, monsters) from landing on top of each other, and off the thumb buttons
  var gap = 44 / view.z, list = R.ptrs || (R.ptrs = []), x0 = q[0], y0 = q[1], side = Math.abs(x0 - B.x0) < 1 || Math.abs(x0 - B.x1) < 1;
  var busy = function (x, y) { return list.some(function (o) { return Math.abs(o[0] - x) < gap && Math.abs(o[1] - y) < gap; }); };
  if (busy(x0, y0)) for (var k = 1; k <= 6; k++) { var step = gap * Math.ceil(k / 2) * (k % 2 ? -1 : 1), nx = side ? x0 : clamp(x0 + step, B.x0, B.x1), ny = side ? clamp(y0 + step, B.y0, B.y1) : y0;   // each try measured from the start, first away from the buttons' usual side
    if (!busy(nx, ny) && !inRect(BR, nx, ny)) { q[0] = nx; q[1] = ny; break; } }
  list.push([q[0], q[1]]); return q;
}
function draw() {
  if (!cx || !R) return;
  var g = cx, z = view.z * view.s, p = R.p; R.ptrs = [];
  if (floorFor !== R.world) buildFloor();
  if (!holeCv) buildHole();
  if (!darkCv || darkCv.width !== cv.width || darkCv.height !== cv.height) darkCv = makeCanvas(cv.width, cv.height);
  g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
  g.fillStyle = '#04060b'; g.fillRect(0, 0, cv.width, cv.height);
  var vw = view.w / view.z, vh = view.h / view.z;
  var camX = clamp(R.cam.x, Math.min(vw / 2, R.world.w / 2), Math.max(R.world.w - vw / 2, R.world.w / 2)), camY = clamp(R.cam.y, Math.min(vh / 2, R.world.h / 2), Math.max(R.world.h - vh / 2, R.world.h / 2));
  var sx = R.shake ? rr(-R.shake, R.shake) : 0, sy = R.shake ? rr(-R.shake, R.shake) : 0;
  var ox = -camX + vw / 2 + sx, oy = -camY + vh / 2 + sy;
  function W() { g.setTransform(z, 0, 0, z, ox * z, oy * z); }
  W();
  g.drawImage(floorCv, 0, 0);
  // ground effects
  R.zones.forEach(function (zn) { if (zn.kind === 'oil' || zn.kind === 'fire') { g.globalAlpha = 0.55 * (1 - zn.t / zn.dur) + 0.2; g.fillStyle = zn.kind === 'oil' ? '#7a3a10' : '#a8321c'; g.beginPath(); g.arc(zn.x, zn.y, zn.r, 0, TAU); g.fill(); g.strokeStyle = hc() ? '#fff' : zn.kind === 'oil' ? '#ffb05a' : '#ff8a6a'; g.lineWidth = 2; g.setLineDash([6, 5]); g.stroke(); g.setLineDash([]); g.globalAlpha = 1; } });
  R.zones.forEach(function (zn) { if (zn.kind !== 'smoke') return; g.globalAlpha = 0.45 * Math.min(1, zn.t / 0.4, (zn.dur - zn.t) / 0.8); g.fillStyle = '#6a6278'; g.beginPath(); g.arc(zn.x, zn.y, zn.r, 0, TAU); g.fill(); g.globalAlpha = 1; });
  R.zones.forEach(function (zn) { if (zn.kind !== 'mudpool') return; var fade = Math.min(1, (zn.dur - zn.t) / 1.2, zn.t / 0.3); g.globalAlpha = 0.8 * fade; g.fillStyle = '#5a4c2a'; g.beginPath(); g.arc(zn.x, zn.y, zn.r, 0, TAU); g.fill();
    g.strokeStyle = hc() ? '#fff' : '#8a7a4a'; g.lineWidth = 2; g.setLineDash([4, 6]); g.stroke(); g.setLineDash([]); g.globalAlpha = 1; });
  R.zones.forEach(function (zn) { if (zn.kind !== 'web') return; var wf2 = Math.min(1, (zn.dur - zn.t) / 1.2, zn.t / 0.3); g.globalAlpha = 0.85 * wf2; g.strokeStyle = hc() ? '#fff' : 'rgba(235,225,205,.8)'; g.lineWidth = 1.5;   // spokes and rings, so it reads without colour
    for (var ws3 = 0; ws3 < 8; ws3++) { var wa3 = ws3 * TAU / 8; g.beginPath(); g.moveTo(zn.x, zn.y); g.lineTo(zn.x + Math.cos(wa3) * zn.r, zn.y + Math.sin(wa3) * zn.r); g.stroke(); }
    for (var wr3 = 1; wr3 <= 3; wr3++) { g.beginPath(); g.arc(zn.x, zn.y, zn.r * wr3 / 3, 0, TAU); g.stroke(); } g.globalAlpha = 1; });
  (R.world.grates || []).forEach(function (gr) { var rt = gr.rattle > 0 && !calm() ? rr(-2, 2) : 0; g.save(); g.translate(gr.x + rt, gr.y);
    g.fillStyle = '#10161c'; g.fillRect(-26, -20, 52, 40); g.strokeStyle = gr.rattle > 0 ? (hc() ? '#fff' : '#ffb05a') : '#4a5560'; g.lineWidth = gr.rattle > 0 ? 4 : 3; g.strokeRect(-26, -20, 52, 40);
    g.lineWidth = 3; for (var gb = -1; gb <= 1; gb++) { g.beginPath(); g.moveTo(gb * 13, -18); g.lineTo(gb * 13, 18); g.stroke(); } g.restore(); });
  if (R.chest) drawChest(g, R.chest);
  R.braziers.forEach(function (b) { g.fillStyle = '#2a2622'; g.beginPath(); g.arc(b.x, b.y, 18, 0, TAU); g.fill(); g.strokeStyle = '#5a4b3a'; g.lineWidth = 3; g.stroke(); });
  if (R.stairs) drawStairs(g, R.stairs);
  R.seeds.forEach(function (s) { var pulse = s.arm > 0 ? 0.5 : 1 + Math.sin(R.t * 8) * 0.12; g.fillStyle = s.arm > 0 ? '#4d6b37' : '#8fc95e'; g.beginPath(); g.arc(s.x, s.y, 8 * pulse, 0, TAU); g.fill(); g.strokeStyle = '#1d2a14'; g.lineWidth = 2; g.stroke(); });
  R.loot.forEach(function (L) { drawLoot(g, L); });
  R.corpses.forEach(function (c) { var k = c.t / 0.45; g.save(); g.globalAlpha = (1 - k) * 0.85; g.translate(c.e.x, c.e.y); if (!calm()) g.scale(1 + k * 0.35, 1 - k * 0.6); g.translate(-c.e.x, -c.e.y); drawEnemy(g, c.e); g.restore(); g.globalAlpha = 1; });
  // bodies, sorted so lower ones draw in front
  var bodies = R.en.slice(); bodies.push(p); bodies.sort(function (a, b) { return a.y - b.y; });
  bodies.forEach(function (o) { if (o === p) drawHero(g, p); else drawEnemy(g, o); });
  R.wisps.forEach(function (w) { g.fillStyle = '#d9f6ff'; g.beginPath(); g.arc(w.x, w.y, 5, 0, TAU); g.fill(); });
  R.swings.forEach(function (s) { var k = s.t / s.max; g.strokeStyle = 'rgba(255,240,210,' + (0.9 - k * 0.8) + ')'; g.lineWidth = 6 * (1 - k) + 2; g.beginPath(); g.arc(s.x, s.y, s.r * (0.7 + k * 0.3), s.a - 1.1 + k * 0.4, s.a + 1.1 + k * 0.4); g.stroke(); });
  R.shots.forEach(function (s) { drawShot(g, s); });
  R.fx.forEach(function (f) { g.globalAlpha = clamp(f.life / f.max, 0, 1); g.fillStyle = f.col; g.fillRect(f.x - f.size / 2, f.y - f.size / 2, f.size, f.size); }); g.globalAlpha = 1;
  // darkness: a dark layer with holes cut out by the lantern, lit braziers and the stairs
  var dg = darkCv.getContext('2d'), lit = R.phase === 'clear';
  dg.globalCompositeOperation = 'source-over'; dg.setTransform(1, 0, 0, 1, 0, 0); dg.clearRect(0, 0, darkCv.width, darkCv.height);
  dg.fillStyle = hc() ? 'rgba(3,5,10,0.62)' : lit ? 'rgba(3,5,10,0.72)' : 'rgba(3,5,10,0.86)'; dg.fillRect(0, 0, darkCv.width, darkCv.height);
  dg.globalCompositeOperation = 'destination-out'; dg.setTransform(z, 0, 0, z, ox * z, oy * z);
  function hole(x, y, r) { dg.drawImage(holeCv, x - r, y - r, r * 2, r * 2); }
  hole(p.x, p.y, playerLight() + (calm() ? 0 : Math.sin(R.t * 2.3) * 6));
  R.braziers.forEach(function (b) { if (b.lit) hole(b.x, b.y, Math.min(260, 60 + b.t * 220)); });
  if (R.stairs) hole(R.stairs.x, R.stairs.y, 150);
  if (R.lamp && !R.lamp.used) hole(R.lamp.x, R.lamp.y, 90);
  if (R.chest) hole(R.chest.x, R.chest.y, 110);
  (R.world.grates || []).forEach(function (gr) { hole(gr.x, gr.y, gr.rattle > 0 ? 150 : 90); });
  R.shots.forEach(function (s) { if (s.kind === 'orb' || s.kind === 'ember' || s.kind === 'bolt') hole(s.x, s.y, 70); });
  R.zones.forEach(function (zn) { if (zn.kind === 'oil' || zn.kind === 'fire' || zn.kind === 'boom') hole(zn.x, zn.y, zn.r * 1.8); });
  if (R.boss) hole(R.boss.x, R.boss.y, R.boss.type === 'warden' ? 200 : 150);
  R.zones.forEach(function (zn) { if (zn.kind === 'shock' || zn.kind === 'ripple') hole(zn.x, zn.y, zn.r + 30); });
  g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(darkCv, 0, 0);
  // warm tint where the lantern shines
  W(); g.globalCompositeOperation = 'lighter'; g.globalAlpha = 0.16; g.drawImage(glow('rgba(255,170,90,1)', 256), p.x - 260, p.y - 260, 520, 520); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
  // lights and warnings on top of the dark, so they are always visible
  g.globalCompositeOperation = 'lighter';
  var gl = glow('rgba(255,190,110,0.5)', 128); g.drawImage(gl, p.x - 40, p.y - 40, 80, 80);
  R.braziers.forEach(function (b) { if (b.lit) { var s = 170 + Math.sin(R.t * 6 + b.x) * (calm() ? 0 : 10); g.drawImage(glow('rgba(255,170,80,0.55)', 128), b.x - s, b.y - s, s * 2, s * 2); } });
  if (R.stairs) g.drawImage(glow('rgba(120,220,255,0.6)', 128), R.stairs.x - 110, R.stairs.y - 110, 220, 220);
  R.shots.forEach(function (s) { var c = s.own === 'e' ? (s.kind === 'shard' ? 'rgba(255,110,90,0.6)' : 'rgba(255,90,60,0.7)') : s.kind === 'orb' ? 'rgba(255,150,60,0.8)' : s.kind === 'bolt' ? 'rgba(120,230,255,0.7)' : null; if (c) g.drawImage(glow(c, 64), s.x - 22, s.y - 22, 44, 44); });
  R.zones.forEach(function (zn) { if (zn.kind === 'oil' || zn.kind === 'fire') g.drawImage(glow('rgba(255,120,40,0.35)', 64), zn.x - zn.r * 1.3, zn.y - zn.r * 1.3, zn.r * 2.6, zn.r * 2.6); });
  R.wisps.forEach(function (w) { g.drawImage(glow('rgba(170,230,255,0.8)', 64), w.x - 24, w.y - 24, 48, 48); });
  g.globalCompositeOperation = 'source-over';
  R.en.forEach(function (e) { drawCore(g, e); drawEyes(g, e); });
  R.zones.forEach(function (zn) { drawZone(g, zn); });
  R.beams.forEach(function (b) { drawBeam(g, b); });
  if (R.boss && R.boss.type === 'snuffer') R.braziers.forEach(function (b) {   // unlit braziers stay visible in the dark, with a ring that fills as you light them
    if (b.lit) return; g.strokeStyle = hc() ? '#fff' : 'rgba(255,200,130,.75)'; g.lineWidth = 2.5; g.setLineDash([5, 5]); g.beginPath(); g.arc(b.x, b.y, 24, 0, TAU); g.stroke(); g.setLineDash([]);
    if (b.fill > 0) { g.strokeStyle = hc() ? '#fff' : '#ffc46a'; g.lineWidth = 5; g.beginPath(); g.arc(b.x, b.y, 30, -Math.PI / 2, -Math.PI / 2 + TAU * b.fill); g.stroke(); }
    g.fillStyle = hc() ? '#fff' : 'rgba(255,220,170,.9)'; g.font = '600 12px system-ui,sans-serif'; g.textAlign = 'center'; g.fillText('brazier', b.x, b.y + 44);
    var EB = edgeBox(ox, oy, vw, vh), lx = EB.x0, ly = EB.y0, hx = EB.x1, hy = EB.y1;   // off screen: a pointer at the edge of the view
    if (b.x < lx || b.x > hx || b.y < ly || b.y > hy) { var BRb = btnRect(ox, oy, vw, vh), qd = sparePtr(dodgeBtns(BRb, clamp(b.x, lx, hx), clamp(b.y, ly, hy), ly), EB, BRb), qx = qd[0], qy = qd[1], qa = Math.atan2(b.y - qy, b.x - qx);
      g.save(); g.translate(qx, qy); g.rotate(qa); g.fillStyle = hc() ? '#fff' : '#ffc46a'; g.strokeStyle = 'rgba(0,0,0,.8)'; g.lineWidth = 2; g.beginPath(); g.moveTo(14, 0); g.lineTo(-8, -10); g.lineTo(-8, 10); g.closePath(); g.fill(); g.stroke(); g.restore();
      g.fillStyle = hc() ? '#fff' : 'rgba(255,220,170,.95)'; g.fillText('brazier', clamp(qx, lx - 6, hx + 6), qy + (qd[2] || qy > -oy + vh / 2 ? -18 : 26)); } });
  if (R.lamp) { var Lp = R.lamp, Bc = BOONS[Lp.boon].col, fl2 = calm() || Lp.used ? 1 : 1 + Math.sin(R.t * 9) * 0.12;   // a post with a flame and its boon written under it
    g.strokeStyle = hc() ? '#fff' : '#8a7a5a'; g.lineWidth = 4; g.beginPath(); g.moveTo(Lp.x, Lp.y + 14); g.lineTo(Lp.x, Lp.y - 10); g.stroke();
    g.fillStyle = '#2a2430'; g.strokeStyle = hc() ? '#fff' : 'rgba(0,0,0,.8)'; g.lineWidth = 2; g.beginPath(); g.arc(Lp.x, Lp.y - 16, 9, 0, TAU); g.fill(); g.stroke();
    if (!Lp.used) { g.fillStyle = Bc; g.beginPath(); g.ellipse(Lp.x, Lp.y - 17, 4.5 * fl2, 7 * fl2, 0, 0, TAU); g.fill(); }
    var lfs = Math.max(14, 14 / view.z); g.font = '600 ' + lfs.toFixed(1) + 'px system-ui,sans-serif'; g.textAlign = 'center'; g.lineWidth = 3; g.strokeStyle = 'rgba(0,0,0,.85)'; var lt = Lp.used ? 'lamp (used)' : BOONS[Lp.boon].name;
    g.strokeText(lt, Lp.x, Lp.y + 30); g.fillStyle = hc() ? '#fff' : Lp.used ? 'rgba(220,220,220,.7)' : Bc; g.fillText(lt, Lp.x, Lp.y + 30);
    var EB2 = edgeBox(ox, oy, vw, vh), lx2 = EB2.x0, ly2 = EB2.y0, hx2 = EB2.x1, hy2 = EB2.y1;   // off screen: a pointer at the edge, with the boon's name
    if (!Lp.used && (Lp.x < lx2 || Lp.x > hx2 || Lp.y < ly2 || Lp.y > hy2)) { var BRl = btnRect(ox, oy, vw, vh), qd2 = sparePtr(dodgeBtns(BRl, clamp(Lp.x, lx2, hx2), clamp(Lp.y, ly2, hy2), ly2), EB2, BRl), qx2 = qd2[0], qy2 = qd2[1];
      g.save(); g.translate(qx2, qy2); g.rotate(Math.atan2(Lp.y - qy2, Lp.x - qx2)); g.fillStyle = hc() ? '#fff' : Bc; g.strokeStyle = 'rgba(0,0,0,.8)'; g.lineWidth = 2; g.beginPath(); g.moveTo(14, 0); g.lineTo(-8, -10); g.lineTo(-8, 10); g.closePath(); g.fill(); g.stroke(); g.restore();
      var pl = 'lamp: ' + BOONS[Lp.boon].name, phw = g.measureText(pl).width / 2 + 4; qx2 = clamp(qx2, lx2 - 30 + phw, hx2 + 30 - phw); g.strokeText(pl, qx2, qy2 + (qd2[2] || qy2 > -oy + vh / 2 ? -18 : 26)); g.fillStyle = hc() ? '#fff' : Bc; g.fillText(pl, qx2, qy2 + (qd2[2] || qy2 > -oy + vh / 2 ? -18 : 26)); } }
  if (!R.boss && R.phase === 'fight' && R.wave >= R.waves && R.en.length && R.en.length <= 3) {   // the last few monsters get an arrow at the edge when they are off screen
    var EB3 = edgeBox(ox, oy, vw, vh), mx0 = EB3.x0, my0 = EB3.y0, mx1 = EB3.x1, my1 = EB3.y1, groups = [], near = 40 / view.z, BR = btnRect(ox, oy, vw, vh);
    g.font = '600 ' + Math.max(14, 14 / view.z).toFixed(1) + 'px system-ui,sans-serif'; g.textAlign = 'center'; g.lineWidth = 3;
    R.en.forEach(function (e2) { if (e2.dead || e2.spawnT > 0 || e2.dived || (e2.x >= mx0 && e2.x <= mx1 && e2.y >= my0 && e2.y <= my1 && !inRect(BR, e2.x, e2.y))) return;
      var ad = dodgeBtns(BR, clamp(e2.x, mx0, mx1), clamp(e2.y, my0, my1), my0), ax = ad[0], ay = ad[1], gp = null;   // arrows that would sit on top of each other become one
      groups.forEach(function (q) { if (Math.abs(q.ax - ax) < near && Math.abs(q.ay - ay) < near) gp = q; });
      if (gp) gp.n++; else groups.push({ ax: ax, ay: ay, ex: e2.x, ey: e2.y, n: 1, up: ad[2] }); });
    groups.forEach(function (q) { var sp4 = sparePtr([q.ax, q.ay], EB3, BR); q.ax = sp4[0]; q.ay = sp4[1]; var ax = q.ax, ay = q.ay, lab = q.n > 1 ? q.n + ' monsters' : 'monster';
      g.save(); g.translate(ax, ay); g.rotate(Math.atan2(q.ey - ay, q.ex - ax)); g.fillStyle = hc() ? '#fff' : '#ff5f57'; g.strokeStyle = 'rgba(0,0,0,.8)'; g.lineWidth = 2; g.beginPath(); g.moveTo(14, 0); g.lineTo(-8, -10); g.lineTo(-8, 10); g.closePath(); g.fill(); g.stroke(); g.restore();
      var zs = 1 / Math.min(1, view.z), ty = ay + (q.up || ay > -oy + vh / 2 ? -18 : 26) * zs, hw = g.measureText(lab).width / 2 + 4, lx0 = clamp(ax, mx0 - 30 + hw, mx1 + 30 - hw); g.lineWidth = 3; g.strokeStyle = 'rgba(0,0,0,.85)'; g.strokeText(lab, lx0, ty); g.fillStyle = hc() ? '#fff' : '#ffc2b0'; g.fillText(lab, lx0, ty); });
  }
  if (R.snuffT > 0) { g.strokeStyle = hc() ? '#fff' : 'rgba(215,200,245,.9)'; g.lineWidth = 3; g.beginPath(); g.arc(p.x, p.y, p.r + 16, -Math.PI / 2, -Math.PI / 2 + TAU * R.snuffT / 5); g.stroke(); }
  R.en.forEach(function (e) { if (e.state === 'wind' && e.type === 'shell') { g.strokeStyle = 'rgba(255,120,80,.85)'; g.setLineDash([10, 8]); g.lineWidth = 3; g.beginPath(); g.moveTo(e.x, e.y); g.lineTo(e.x + Math.cos(e.face) * 300, e.y + Math.sin(e.face) * 300); g.stroke(); g.setLineDash([]); }
    if (e.type === 'tick' && e.state === 'fuse') { g.strokeStyle = hc() ? '#fff' : 'rgba(255,170,90,.9)'; g.setLineDash([6, 6]); g.lineWidth = 2.5; g.beginPath(); g.arc(e.x, e.y, 85, 0, TAU); g.stroke(); g.setLineDash([]); g.fillStyle = 'rgba(255,110,60,0.18)'; g.beginPath(); g.arc(e.x, e.y, 85 * (1 - e.st / 0.9), 0, TAU); g.fill(); }
    if (e.type === 'soot' && e.state === 'aim') { var W0 = R.world, cs0 = Math.cos(e.face), sn0 = Math.sin(e.face), L0 = e.reach;   // stop the line where it meets a wall, keeping its direction
      if (cs0 > 0.001) L0 = Math.min(L0, (W0.w - 12 - e.x) / cs0); else if (cs0 < -0.001) L0 = Math.min(L0, (12 - e.x) / cs0); if (sn0 > 0.001) L0 = Math.min(L0, (W0.h - 12 - e.y) / sn0); else if (sn0 < -0.001) L0 = Math.min(L0, (12 - e.y) / sn0); L0 = Math.max(0, L0);
      var ex2 = e.x + cs0 * L0, ey2 = e.y + sn0 * L0;
      g.setLineDash([10, 7]); g.lineWidth = 6; g.strokeStyle = 'rgba(0,0,0,.6)'; g.beginPath(); g.moveTo(e.x, e.y); g.lineTo(ex2, ey2); g.stroke();
      g.strokeStyle = hc() ? '#fff' : 'rgba(255,200,120,.95)'; g.lineWidth = 3; g.beginPath(); g.moveTo(e.x, e.y); g.lineTo(ex2, ey2); g.stroke(); g.setLineDash([]);
      g.save(); g.translate(ex2, ey2); g.rotate(e.face); g.fillStyle = hc() ? '#fff' : 'rgba(255,200,120,.95)'; g.strokeStyle = 'rgba(0,0,0,.7)'; g.lineWidth = 2; g.beginPath(); g.moveTo(10, 0); g.lineTo(-6, -8); g.lineTo(-6, 8); g.closePath(); g.stroke(); g.fill(); g.restore(); }
    if (e.type === 'twin' && e.lead && e.mate && !e.mate.dead) { var m2 = e.mate, live = e.spawnT <= 0 && m2.spawnT <= 0;   // dashed while they arrive, then a bright crackling line
      g.lineCap = 'round'; if (!live) { g.strokeStyle = 'rgba(0,0,0,.6)'; g.lineWidth = 5; g.setLineDash([6, 6]); g.beginPath(); g.moveTo(e.x, e.y); g.lineTo(m2.x, m2.y); g.stroke(); g.setLineDash([]); }
      if (live) { g.strokeStyle = 'rgba(150,180,255,.35)'; g.lineWidth = 10; g.beginPath(); g.moveTo(e.x, e.y); g.lineTo(m2.x, m2.y); g.stroke(); }
      g.strokeStyle = hc() ? '#fff' : live ? '#e8f0ff' : 'rgba(200,215,255,.7)'; g.lineWidth = live ? 3 : 2; g.setLineDash(live ? [] : [6, 6]); g.beginPath(); g.moveTo(e.x, e.y);
      if (live && !calm()) { var segN = 6; for (var sq = 1; sq < segN; sq++) { var kq = sq / segN, jx = Math.sin(R.t * 40 + sq * 2.3) * 4; g.lineTo(e.x + (m2.x - e.x) * kq - (m2.y - e.y) / 120 * jx, e.y + (m2.y - e.y) * kq + (m2.x - e.x) / 120 * jx); } }
      g.lineTo(m2.x, m2.y); g.stroke(); g.setLineDash([]); g.lineCap = 'butt'; }
    if (e.type === 'dig' && e.state === 'dazed') { var df = Math.max(14, 14 / view.z); g.font = '700 ' + df.toFixed(1) + 'px system-ui,sans-serif'; g.textAlign = 'center'; g.lineWidth = 3; g.strokeStyle = 'rgba(0,0,0,.85)'; g.strokeText('dazed', e.x, e.y - e.r - (e.trait ? 34 : 18)); g.fillStyle = hc() ? '#fff' : '#ffe08a'; g.fillText('dazed', e.x, e.y - e.r - (e.trait ? 34 : 18)); }
    if (e.type === 'soot' && e.state === 'rest') { var rf = Math.max(14, 14 / view.z); g.font = '700 ' + rf.toFixed(1) + 'px system-ui,sans-serif'; g.textAlign = 'center'; g.lineWidth = 3; g.strokeStyle = 'rgba(0,0,0,.85)'; g.strokeText('resting', e.x, e.y - e.r - (e.trait ? 34 : 18)); g.fillStyle = hc() ? '#fff' : '#ffe08a'; g.fillText('resting', e.x, e.y - e.r - (e.trait ? 34 : 18)); }
    if (e.type === 'archer' && e.aimT > 0) { g.strokeStyle = 'rgba(255,140,90,.7)'; g.setLineDash([6, 6]); g.lineWidth = 2; g.beginPath(); g.moveTo(e.x, e.y); g.lineTo(p.x, p.y); g.stroke(); g.setLineDash([]); } });
  R.en.forEach(function (e) { drawEnemyBar(g, e); });
  R.loot.forEach(function (L) { drawLootLabel(g, L); });
  var low = p.hp < ST.life * 0.3 && R.phase !== 'dead', va = (calm() ? (p.hurtT > -0.15 ? 0.12 : 0) : Math.max(0, p.hurtT) / 0.25 * 0.3) + (low ? (calm() ? 0.14 : 0.1 + Math.sin(R.t * 4) * 0.05) : 0);
  if (va > 0.01) { g.setTransform(1, 0, 0, 1, 0, 0); var vw2 = cv.width, vh2 = cv.height, vg = g.createRadialGradient(vw2 / 2, vh2 / 2, Math.min(vw2, vh2) * 0.35, vw2 / 2, vh2 / 2, Math.max(vw2, vh2) * 0.75);
    vg.addColorStop(0, 'rgba(160,20,10,0)'); vg.addColorStop(1, 'rgba(160,20,10,' + Math.min(0.5, va) + ')'); g.fillStyle = vg; g.fillRect(0, 0, vw2, vh2); W(); }
  R.nums.forEach(function (n) { g.globalAlpha = clamp(1.2 - n.t * 1.3, 0, 1); g.font = (n.big ? '700 17px' : '600 13px') + ' system-ui,sans-serif'; g.textAlign = 'center'; g.lineWidth = 3; g.strokeStyle = 'rgba(0,0,0,.8)'; g.strokeText(n.text, n.x, n.y); g.fillStyle = n.col; g.fillText(n.text, n.x, n.y); }); g.globalAlpha = 1;
}
function drawChest(g, c) {
  g.save(); g.translate(c.x, c.y); g.fillStyle = 'rgba(0,0,0,.4)'; g.beginPath(); g.ellipse(2, 12, 22, 8, 0, 0, TAU); g.fill();
  g.fillStyle = '#6a4424'; g.strokeStyle = '#2a170a'; g.lineWidth = 2; g.fillRect(-18, -6, 36, 20); g.strokeRect(-18, -6, 36, 20);
  g.fillStyle = '#d9b15a'; g.fillRect(-3, -2, 6, 8);
  g.fillStyle = '#7a5230'; g.beginPath(); g.moveTo(-18, -6); g.lineTo(-14, -22); g.lineTo(18, -22); g.lineTo(18, -6); g.closePath(); g.fill(); g.stroke();
  g.restore();
}
function drawStairs(g, s) {
  var t = R.t; g.fillStyle = '#0b1a24'; g.beginPath(); g.arc(s.x, s.y, 34, 0, TAU); g.fill();
  g.strokeStyle = 'rgba(140,220,255,.85)'; g.lineWidth = 3; g.beginPath(); g.arc(s.x, s.y, 34, 0, TAU); g.stroke();
  for (var i = 0; i < 5; i++) { var a = i * TAU / 5 + (calm() ? 0 : t * 1.2); g.strokeStyle = 'rgba(140,220,255,' + (0.25 + i * 0.1) + ')'; g.lineWidth = 2; g.beginPath(); g.arc(s.x, s.y, 8 + i * 5, a, a + 2.2); g.stroke(); }
}
function lootShape(g, x, y, it, s) {
  g.fillStyle = itemColor(it); g.strokeStyle = '#000'; g.lineWidth = 2; g.beginPath();
  if (it.kind === 'art') { g.arc(x, y, s, 0, TAU); }
  else if (it.kind === 'lens') { g.ellipse(x, y, s * 1.1, s * 0.7, 0, 0, TAU); }
  else { g.moveTo(x, y - s); g.lineTo(x + s, y); g.lineTo(x, y + s); g.lineTo(x - s, y); g.closePath(); }
  g.fill(); g.stroke();
}
function drawLoot(g, L) {
  if (L.tonic) { g.fillStyle = '#5bc96a'; g.strokeStyle = '#0a2a10'; g.lineWidth = 2; g.beginPath(); g.arc(L.x, L.y, 7, 0, TAU); g.fill(); g.stroke(); g.fillStyle = '#3a2a1a'; g.fillRect(L.x - 2, L.y - 12, 4, 6); return; }
  var it = L.item, bob = calm() ? 0 : Math.sin(R.t * 3 + L.x) * 2;
  if (it.tier >= 2 || it.kind === 'art') { g.strokeStyle = itemColor(it); g.globalAlpha = 0.5; g.lineWidth = 2; g.beginPath(); g.arc(L.x, L.y, 14 + (calm() ? 0 : Math.sin(R.t * 4) * 3), 0, TAU); g.stroke(); g.globalAlpha = 1; }
  lootShape(g, L.x, L.y + bob, it, 8);
}
function drawLootLabel(g, L) {
  if (L.tonic || dist2(L.x, L.y, R.p.x, R.p.y) > 420 * 420) return;
  var it = L.item, txt = itemTag(it) + (it.tier != null ? ' ' + TIERS[it.tier].pips : '') + ' ' + itemName(it);
  g.font = '600 12px system-ui,sans-serif'; g.textAlign = 'center'; var w = g.measureText(txt).width + 10;
  g.fillStyle = 'rgba(0,0,0,.72)'; g.fillRect(L.x - w / 2, L.y - 31, w, 17); g.strokeStyle = itemColor(it); g.lineWidth = 1; g.strokeRect(L.x - w / 2, L.y - 31, w, 17);
  g.fillStyle = itemColor(it); g.fillText(txt, L.x, L.y - 18);
}
function drawHero(g, p) {
  var blink = p.iT > 0 && p.hurtT > -0.2 && !calm() && Math.floor(R.t * 6) % 2 === 0;
  g.save(); g.translate(p.x, p.y);
  g.fillStyle = 'rgba(0,0,0,.4)'; g.beginPath(); g.ellipse(2, 6, p.r, p.r * 0.6, 0, 0, TAU); g.fill();
  if (p.spinT > 0) { g.strokeStyle = 'rgba(255,240,210,.55)'; g.lineWidth = 4; g.beginPath(); g.arc(0, 0, p.spin.r, R.t * 20, R.t * 20 + 4); g.stroke(); }
  g.rotate(p.face);
  g.globalAlpha = p.dashing > 0 || p.lunge ? 0.6 : blink ? 0.4 : 1;
  // cloak and hood
  g.fillStyle = p.hurtT > 0 ? '#b5574b' : '#2e5560'; g.beginPath(); g.arc(0, 0, p.r, 0, TAU); g.fill();
  g.strokeStyle = hc() ? '#fff' : '#9fd8e0'; g.lineWidth = hc() ? 3 : 2; g.stroke();
  g.fillStyle = '#1b333a'; g.beginPath(); g.moveTo(p.r + 4, 0); g.lineTo(2, -9); g.lineTo(2, 9); g.closePath(); g.fill();
  // weapon
  g.strokeStyle = '#d8d2c4'; g.lineWidth = 3; g.beginPath();
  if (ST.wep === 'blade') { g.moveTo(6, 10); g.lineTo(22, 14); } else if (ST.wep === 'rod') { g.moveTo(0, 11); g.lineTo(24, 11); } else { g.moveTo(4, 10); g.quadraticCurveTo(14, 18, 20, 10); }
  g.stroke();
  // lantern
  g.fillStyle = '#ffcf6b'; g.beginPath(); g.arc(-4, -13, 4.5, 0, TAU); g.fill(); g.strokeStyle = '#5a3d10'; g.lineWidth = 1.5; g.stroke();
  g.restore(); g.globalAlpha = 1;
}
function traitCol(t) { return t === 'swift' ? '#9fd8ff' : t === 'burning' ? '#ff9a3c' : t === 'stout' ? '#c9ccd3' : '#d79cf0'; }
function drawEnemy(g, e) {
  var E = ENEMY[e.type], t = R.t, col = e.flash > 0 ? '#fff' : E.col;
  if (e.dived) {   // only ripples show where it is under the floor
    g.save(); g.translate(e.x, e.y); g.strokeStyle = hc() ? '#fff' : e.type === 'dig' ? 'rgba(210,170,120,.75)' : 'rgba(160,210,215,.7)'; g.lineWidth = 2;
    for (var rp = 0; rp < 3; rp++) { var rk = calm() ? rp / 3 : ((t * 1.6 + rp / 3) % 1); g.globalAlpha = 1 - rk; g.beginPath(); g.ellipse(0, 0, 14 + rk * 40, (14 + rk * 40) * 0.6, 0, 0, TAU); g.stroke(); }
    g.restore(); g.globalAlpha = 1; return;
  }
  g.save(); g.translate(e.x, e.y);
  if (e.spawnT > 0) { g.globalAlpha = 1 - e.spawnT / 0.6 * 0.8; g.strokeStyle = 'rgba(220,120,255,.6)'; g.setLineDash([5, 5]); g.lineWidth = 2; g.beginPath(); g.arc(0, 0, e.r + 8, 0, TAU); g.stroke(); g.setLineDash([]); }
  g.fillStyle = 'rgba(0,0,0,.4)'; g.beginPath(); g.ellipse(3, e.r * 0.45, e.r, e.r * 0.55, 0, 0, TAU); g.fill();
  if (e.trait) { g.strokeStyle = traitCol(e.trait); g.lineWidth = 3; g.globalAlpha *= 0.85; g.beginPath(); g.arc(0, 0, e.r + 5 + (calm() ? 0 : Math.sin(t * 6) * 1.5), 0, TAU); g.stroke(); g.globalAlpha = e.spawnT > 0 ? g.globalAlpha : 1; }
  var ow = hc() ? 3 : 2.5; g.lineWidth = ow; g.strokeStyle = hc() ? '#fff' : 'rgba(0,0,0,.85)';
  if (e.type === 'mud' || e.type === 'mire') {
    var wob = calm() ? 0 : Math.sin(t * 4 + e.wob) * 0.08;
    g.fillStyle = col; g.beginPath(); g.ellipse(0, 0, e.r * (1 + wob), e.r * (1 - wob), 0, 0, TAU); g.fill(); g.stroke();
    g.fillStyle = 'rgba(255,255,255,.12)'; g.beginPath(); g.ellipse(-e.r * 0.3, -e.r * 0.35, e.r * 0.35, e.r * 0.2, -0.4, 0, TAU); g.fill();
    if (e.type === 'mire') for (var b = 0; b < 5; b++) { g.fillStyle = 'rgba(30,45,20,.6)'; g.beginPath(); g.arc(Math.cos(b * 1.7 + t) * e.r * 0.6, Math.sin(b * 2.3 + t * 0.7) * e.r * 0.5, 4 + b, 0, TAU); g.fill(); }
  } else if (e.type === 'moth') {
    var flap = calm() ? 0.7 : 0.45 + Math.abs(Math.sin(t * 18 + e.wob)) * 0.6; g.rotate(e.face);
    g.fillStyle = col; g.beginPath(); g.ellipse(-2, -e.r * flap, e.r * 0.8, e.r * flap, 0.3, 0, TAU); g.ellipse(-2, e.r * flap, e.r * 0.8, e.r * flap, -0.3, 0, TAU); g.fill(); g.stroke();
    g.fillStyle = '#3a2e22'; g.beginPath(); g.ellipse(0, 0, e.r * 0.7, 3, 0, 0, TAU); g.fill();
  } else if (e.type === 'soot') {   // a dark bird shape with swept-back wings and a pale beak
    var sw = e.state === 'swoop' ? 0.35 : calm() ? 0.8 : 0.6 + Math.abs(Math.sin(t * 6 + e.wob)) * 0.4; g.rotate(e.face);
    g.fillStyle = col; g.beginPath(); g.moveTo(e.r * 0.9, 0); g.lineTo(-e.r * 0.8, -e.r * 1.5 * sw); g.lineTo(-e.r * 0.3, 0); g.lineTo(-e.r * 0.8, e.r * 1.5 * sw); g.closePath(); g.fill(); g.stroke();
    g.fillStyle = '#efe2b8'; g.beginPath(); g.moveTo(e.r * 1.35, 0); g.lineTo(e.r * 0.8, -3.5); g.lineTo(e.r * 0.8, 3.5); g.fill();
  } else if (e.type === 'twin') {   // a small bright spark with a pale core
    g.fillStyle = col; g.beginPath(); g.arc(0, 0, e.r, 0, TAU); g.fill(); g.stroke();
    g.fillStyle = '#ffffff'; g.beginPath(); g.arc(0, 0, e.r * 0.45 * (calm() ? 1 : 0.85 + Math.abs(Math.sin(t * 9 + e.wob)) * 0.3), 0, TAU); g.fill();
  } else if (e.type === 'dig') {   // a squat, hunched digger with pale front claws; it shrinks as it sinks
    var dk = e.state === 'sink' ? Math.max(0.35, e.st / 0.4) : 1; g.rotate(e.face); g.scale(dk, dk);
    g.fillStyle = col; g.beginPath(); g.ellipse(-2, 0, e.r * 1.1, e.r * 0.85, 0, 0, TAU); g.fill(); g.stroke();
    g.fillStyle = 'rgba(60,35,15,.5)'; for (var dr = -1; dr <= 1; dr++) { g.beginPath(); g.ellipse(-e.r * 0.45, dr * e.r * 0.35, e.r * 0.35, 2.2, 0, 0, TAU); g.fill(); }
    g.fillStyle = '#efe2c8'; g.strokeStyle = hc() ? '#fff' : 'rgba(0,0,0,.85)'; g.lineWidth = 1.5;
    for (var dc = -1; dc <= 1; dc += 2) { g.beginPath(); g.moveTo(e.r * 0.75, dc * e.r * 0.5); g.lineTo(e.r * 1.35, dc * e.r * 0.75); g.lineTo(e.r * 1.25, dc * e.r * 0.35); g.closePath(); g.fill(); g.stroke(); }
  } else if (e.type === 'astro') {   // a pale round body inside two slowly turning rings, with small stars on them
    var ra = calm() ? 0.6 : t * 0.7;
    g.fillStyle = col; g.beginPath(); g.arc(0, 0, e.r * 0.7, 0, TAU); g.fill(); g.stroke();
    g.strokeStyle = hc() ? '#fff' : 'rgba(225,232,255,.85)'; g.lineWidth = 3;
    for (var rg = 0; rg < 2; rg++) { g.save(); g.rotate(ra * (rg ? -1 : 1) + rg * 1.1); g.beginPath(); g.ellipse(0, 0, e.r * 1.15, e.r * 0.45, 0, 0, TAU); g.stroke();
      g.fillStyle = '#fff8dc'; for (var st4 = 0; st4 < 3; st4++) { var sa4 = st4 * TAU / 3 + ra * 2; g.beginPath(); g.arc(Math.cos(sa4) * e.r * 1.15, Math.sin(sa4) * e.r * 0.45, 3.2, 0, TAU); g.fill(); } g.restore(); }
    g.fillStyle = '#e8ecff'; g.beginPath(); g.arc(0, 0, e.r * 0.28, 0, TAU); g.fill();
  } else if (e.type === 'tide') {   // a dark round body with a pale crescent rim on the side that faces you, and slow motes around it
    if (e.state === 'ripples' && e.st < 0.7) { g.strokeStyle = hc() ? '#fff' : 'rgba(200,210,255,.9)'; g.lineWidth = 3; g.setLineDash([6, 6]); g.beginPath(); g.arc(0, 0, e.r + 8 + e.st * 30, 0, TAU); g.stroke(); g.setLineDash([]);
      if (e.ripG != null) { var wr = e.r + 8 + e.st * 30; g.strokeStyle = hc() ? '#fff' : '#fff6d8'; g.lineWidth = 4; g.beginPath(); [e.ripG - 0.42, e.ripG + 0.42].forEach(function (ga) { g.moveTo(Math.cos(ga) * (wr - 10), Math.sin(ga) * (wr - 10)); g.lineTo(Math.cos(ga) * (wr + 26), Math.sin(ga) * (wr + 26)); }); g.stroke(); }   // the first gap shows before the ring rolls out
      g.strokeStyle = hc() ? '#fff' : 'rgba(0,0,0,.85)'; g.lineWidth = 2.5; }   // it gathers the rings first
    g.fillStyle = col; g.beginPath(); g.arc(0, 0, e.r, 0, TAU); g.fill(); g.stroke();
    g.save(); g.rotate(e.face); g.fillStyle = hc() ? '#fff' : '#dfe4ff'; g.beginPath(); g.arc(0, 0, e.r * 0.92, -1.2, 1.2); g.arc(-e.r * 0.25, 0, e.r * 0.8, 1.1, -1.1, true); g.closePath(); g.fill(); g.restore();
    g.fillStyle = 'rgba(190,200,255,.8)'; for (var mo2 = 0; mo2 < 5; mo2++) { var ma2 = mo2 * TAU / 5 + (calm() ? 0 : t * 0.8); g.beginPath(); g.arc(Math.cos(ma2) * e.r * 1.3, Math.sin(ma2) * e.r * 1.3, 2.6, 0, TAU); g.fill(); }
  } else if (e.type === 'pilgrim') {   // a tall hooded figure of pale glass, with facet lines; its core is drawn over the dark (see drawCore)
    var bob = calm() ? 0 : Math.sin(t * 2 + e.wob) * 2;
    g.translate(0, bob); g.globalAlpha *= e.copy ? 0.9 : 0.92;
    g.fillStyle = col; g.beginPath(); g.moveTo(0, -e.r * 1.25); g.lineTo(e.r * 0.55, -e.r * 0.7); g.lineTo(e.r * 0.85, e.r * 0.85); g.lineTo(0, e.r * 1.05); g.lineTo(-e.r * 0.85, e.r * 0.85); g.lineTo(-e.r * 0.55, -e.r * 0.7); g.closePath(); g.fill(); g.stroke();
    g.strokeStyle = hc() ? '#fff' : 'rgba(255,255,255,.55)'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(0, -e.r * 1.25); g.lineTo(-e.r * 0.25, e.r * 1.0); g.moveTo(e.r * 0.55, -e.r * 0.7); g.lineTo(e.r * 0.2, e.r * 1.0); g.moveTo(-e.r * 0.55, -e.r * 0.7); g.lineTo(e.r * 0.55, -e.r * 0.7); g.stroke();
    g.fillStyle = 'rgba(255,255,255,.35)'; g.beginPath(); g.moveTo(-e.r * 0.15, -e.r * 1.05); g.lineTo(-e.r * 0.45, -e.r * 0.6); g.lineTo(-e.r * 0.3, -e.r * 0.6); g.closePath(); g.fill();
    if (e.state === 'shards' && e.st < 0.35 && !e.copy) { g.strokeStyle = '#ffffff'; g.lineWidth = 3; g.globalAlpha = 0.5 + e.st; g.beginPath(); g.arc(0, 0, e.r * 1.2, 0, TAU); g.stroke(); }
  } else if (e.type === 'wright') {   // a squat, many-legged spinner with a pale spool on its back
    g.rotate(e.face); g.strokeStyle = hc() ? '#fff' : 'rgba(30,25,35,.9)'; g.lineWidth = 3.5;
    for (var lg = 0; lg < 4; lg++) for (var ls = -1; ls <= 1; ls += 2) { var la = ls * (0.55 + lg * 0.5), wig = calm() ? 0 : Math.sin(t * 8 + lg + (ls > 0 ? 1.5 : 0)) * 0.12;
      g.beginPath(); g.moveTo(Math.cos(la) * e.r * 0.6, Math.sin(la) * e.r * 0.6); g.lineTo(Math.cos(la + wig) * e.r * 1.25, Math.sin(la + wig) * e.r * 1.25); g.lineTo(Math.cos(la + wig + ls * 0.25) * e.r * 1.55, Math.sin(la + wig + ls * 0.25) * e.r * 1.55); g.stroke(); }
    g.fillStyle = col; g.strokeStyle = hc() ? '#fff' : 'rgba(0,0,0,.85)'; g.lineWidth = 2.5; g.beginPath(); g.ellipse(0, 0, e.r, e.r * 0.82, 0, 0, TAU); g.fill(); g.stroke();
    g.fillStyle = '#e8dcc4'; g.beginPath(); g.ellipse(-e.r * 0.3, 0, e.r * 0.35, e.r * 0.28, 0, 0, TAU); g.fill(); g.stroke();
    g.strokeStyle = 'rgba(120,90,60,.7)'; g.lineWidth = 1.5; for (var sp3 = -2; sp3 <= 2; sp3++) { g.beginPath(); g.moveTo(-e.r * 0.3 + sp3 * 4, -e.r * 0.26); g.lineTo(-e.r * 0.3 + sp3 * 4, e.r * 0.26); g.stroke(); }
  } else if (e.type === 'bellows') {   // a round leather body with folds and a brass nozzle that points at you
    var br0 = e.r * (e.state === 'inhale' && !calm() ? 1 + Math.min(0.12, e.st * 0.08) : 1); g.rotate(e.face);
    g.fillStyle = col; g.beginPath(); g.ellipse(0, 0, br0, br0 * 0.85, 0, 0, TAU); g.fill(); g.stroke();
    g.strokeStyle = 'rgba(40,20,10,.55)'; g.lineWidth = 3; for (var fo2 = -2; fo2 <= 2; fo2++) { g.beginPath(); g.ellipse(-br0 * 0.15, 0, br0 * 0.75, br0 * (0.25 + Math.abs(fo2) * 0.14), 0, Math.PI * 0.5, Math.PI * 1.5); g.stroke(); }
    g.fillStyle = '#c9a25a'; g.strokeStyle = hc() ? '#fff' : 'rgba(0,0,0,.85)'; g.lineWidth = 2.5; g.beginPath(); g.moveTo(br0 * 0.8, -9); g.lineTo(br0 * 1.45, -5); g.lineTo(br0 * 1.45, 5); g.lineTo(br0 * 0.8, 9); g.closePath(); g.fill(); g.stroke();
  } else if (e.type === 'archer') {
    g.rotate(e.face); g.fillStyle = col; g.beginPath(); g.arc(0, 0, e.r, 0, TAU); g.fill(); g.stroke();
    g.strokeStyle = '#a6c78f'; g.lineWidth = 2; for (var k = -1; k <= 1; k++) { g.beginPath(); g.moveTo(-4, k * 5); g.lineTo(-e.r - 9, k * 8); g.stroke(); }
    g.strokeStyle = '#d6c08a'; g.lineWidth = 2.5; g.beginPath(); g.arc(4, 0, e.r + 3, -1, 1); g.stroke();
  } else if (e.type === 'puff') {
    var pu = calm() ? 1 : 1 + Math.sin(t * 3 + e.wob) * 0.06; g.fillStyle = col; g.beginPath(); g.arc(0, 0, e.r * pu, 0, TAU); g.fill(); g.stroke();
    g.fillStyle = '#f2d7e6'; [[-5, -4, 3], [4, -6, 2.5], [2, 5, 3.5], [-6, 5, 2]].forEach(function (d) { g.beginPath(); g.arc(d[0], d[1], d[2], 0, TAU); g.fill(); });
  } else if (e.type === 'shell') {
    if (e.state === 'wind' && !calm()) g.translate(rr(-1.5, 1.5), rr(-1.5, 1.5));
    g.rotate(e.face); g.fillStyle = col; g.beginPath(); g.ellipse(0, 0, e.r * 1.15, e.r * 0.85, 0, 0, TAU); g.fill(); g.stroke();
    g.strokeStyle = 'rgba(200,220,255,.35)'; g.lineWidth = 2; g.beginPath(); g.moveTo(-e.r, 0); g.lineTo(e.r * 0.6, 0); g.stroke();
    g.fillStyle = '#c9d4ee'; g.beginPath(); g.moveTo(e.r * 1.1, -5); g.lineTo(e.r * 1.55, 0); g.lineTo(e.r * 1.1, 5); g.fill();
    if (e.state === 'stun') { g.fillStyle = '#ffe08a'; g.font = '700 12px system-ui'; g.textAlign = 'center'; g.rotate(-e.face); g.fillText('dazed', 0, -e.r - 6); }
  } else if (e.type === 'chanter') {
    g.fillStyle = col; g.beginPath(); g.ellipse(0, 0, e.r, e.r * 1.1, 0, 0, TAU); g.fill(); g.stroke();
    g.strokeStyle = '#e9e0b0'; g.lineWidth = 2; var hum = calm() ? 0 : (t * 2 % 1);
    g.globalAlpha = 1 - hum; g.beginPath(); g.arc(0, -e.r - 4, 6 + hum * 8, Math.PI * 1.15, Math.PI * 1.85); g.stroke(); g.globalAlpha = 1;
    g.strokeStyle = '#6a5a30'; g.lineWidth = 3; g.beginPath(); g.moveTo(e.r * 0.8, e.r * 0.8); g.lineTo(e.r * 0.9, -e.r * 1.2); g.stroke();
    g.fillStyle = '#bfe8ff'; g.beginPath(); g.arc(e.r * 0.9, -e.r * 1.25, 3.5, 0, TAU); g.fill();
  } else if (e.type === 'tick') {
    var blink = e.state === 'fuse' && (calm() || Math.sin(t * 15) > 0);
    g.fillStyle = blink ? '#ffe0b0' : col; g.beginPath(); g.arc(0, 0, e.r, 0, TAU); g.fill(); g.stroke();
    g.strokeStyle = '#3a2a1a'; g.lineWidth = 2; for (var lg = -1; lg <= 1; lg += 2) for (var lk = 0; lk < 3; lk++) { var la = lk * 0.6 - 0.6; g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.cos(la) * (e.r + 5) * lg, Math.sin(la) * (e.r + 5)); g.stroke(); }
    g.strokeStyle = '#d9c07a'; g.beginPath(); g.moveTo(0, -e.r); g.quadraticCurveTo(5, -e.r - 6, 2, -e.r - 10); g.stroke();
    g.fillStyle = e.state === 'fuse' ? '#ffef9a' : '#ff9a3c'; g.beginPath(); g.arc(2, -e.r - 11, e.state === 'fuse' ? 4 : 2.5, 0, TAU); g.fill();
  } else if (e.type === 'eel') {
    g.rotate(e.face); var sl = calm() ? 0 : Math.sin(t * 5) * 0.25;
    for (var seg = 4; seg >= 1; seg--) { var sx2 = -seg * e.r * 0.62, sy2 = Math.sin(seg * 0.9 + t * 4) * e.r * sl; g.fillStyle = seg % 2 ? '#35606a' : '#2c525b'; g.beginPath(); g.arc(sx2, sy2, e.r * (1 - seg * 0.14), 0, TAU); g.fill(); g.stroke(); }
    g.fillStyle = e.flash > 0 ? '#fff' : e.enraged ? '#5f8f6a' : col; g.beginPath(); g.ellipse(0, 0, e.r * 1.1, e.r * 0.85, 0, 0, TAU); g.fill(); g.stroke();
    g.strokeStyle = 'rgba(210,235,230,.5)'; g.lineWidth = 2; for (var wk = -1; wk <= 1; wk += 2) { g.beginPath(); g.moveTo(e.r * 0.8, wk * 6); g.quadraticCurveTo(e.r * 1.4, wk * 18, e.r * 1.2, wk * 26); g.stroke(); }
  } else if (e.type === 'bell') {
    var sw = e.state === 'toll' && !calm() ? Math.sin(R.t * 12) * 0.35 : 0;
    g.fillStyle = e.flash > 0 ? '#fff' : '#2f4b50'; g.beginPath(); g.arc(0, 0, e.r, 0, TAU); g.fill(); g.stroke();
    g.strokeStyle = 'rgba(160,190,195,.6)'; g.lineWidth = 2; for (var c2 = 0; c2 < 5; c2++) { var ca = c2 * TAU / 5 + 0.3; g.beginPath(); g.moveTo(Math.cos(ca) * e.r * 0.5, Math.sin(ca) * e.r * 0.5); g.lineTo(Math.cos(ca) * (e.r + 10), Math.sin(ca) * (e.r + 10)); g.stroke(); }
    g.save(); g.rotate(sw); g.fillStyle = '#b08a4a'; g.strokeStyle = '#3a2a10'; g.lineWidth = 2; g.beginPath(); g.moveTo(-12, -8); g.lineTo(12, -8); g.lineTo(20, 16); g.lineTo(-20, 16); g.closePath(); g.fill(); g.stroke();
    g.fillStyle = '#e9d39a'; g.beginPath(); g.arc(0, 18, 4, 0, TAU); g.fill(); g.restore();
  } else if (e.type === 'warden') {
    g.fillStyle = 'rgba(0,0,0,.3)'; g.fillStyle = e.flash > 0 ? '#fff' : e.enraged ? '#e6b36a' : '#e9dcc0'; g.beginPath(); g.arc(0, 0, e.r, 0, TAU); g.fill(); g.stroke();
    g.fillStyle = 'rgba(160,120,60,.5)'; for (var d = 0; d < 6; d++) { g.beginPath(); g.ellipse(Math.cos(d) * e.r * 0.8, Math.sin(d) * e.r * 0.8, 4, 8, d, 0, TAU); g.fill(); }
    var fl = calm() ? 1 : 1 + Math.sin(t * 14) * 0.15; g.fillStyle = e.enraged ? '#ff6a2a' : '#ffb547'; g.beginPath(); g.ellipse(0, 0, 11 * fl, 16 * fl, 0, 0, TAU); g.fill();
    g.fillStyle = '#fff4c8'; g.beginPath(); g.ellipse(0, 2, 5, 8, 0, 0, TAU); g.fill();
  } else if (e.type === 'snuffer') {   // a tall hooded keeper; its head is a dark cone on a long pole
    g.rotate(e.face);
    g.fillStyle = e.flash > 0 ? '#fff' : col; g.beginPath(); g.ellipse(0, 0, e.r, e.r * 0.9, 0, 0, TAU); g.fill(); g.stroke();
    if (!hc()) { g.strokeStyle = 'rgba(200,185,230,.6)'; g.lineWidth = 1.5; g.beginPath(); g.ellipse(0, 0, e.r - 2, e.r * 0.9 - 2, 0, 0, TAU); g.stroke(); }
    g.strokeStyle = 'rgba(200,185,230,.35)'; g.lineWidth = 2; for (var fo = -1; fo <= 1; fo++) { g.beginPath(); g.moveTo(-e.r * 0.8, fo * e.r * 0.35); g.quadraticCurveTo(0, fo * e.r * 0.5, e.r * 0.5, fo * e.r * 0.2); g.stroke(); }
    g.strokeStyle = '#7a6a4a'; g.lineWidth = 4; g.beginPath(); g.moveTo(-e.r * 0.2, e.r * 0.55); g.lineTo(e.r + 22, e.r * 0.55); g.stroke();
    g.fillStyle = '#2a2430'; g.strokeStyle = hc() ? '#fff' : '#b9a6d6'; g.lineWidth = 2; g.beginPath(); g.moveTo(e.r + 10, e.r * 0.55); g.lineTo(e.r + 34, e.r * 0.55 - 12); g.lineTo(e.r + 34, e.r * 0.55 + 12); g.closePath(); g.fill(); g.stroke();
    g.fillStyle = e.low ? '#3a3046' : '#2c2636'; g.beginPath(); g.moveTo(e.r * 0.75, 0); g.lineTo(-e.r * 0.35, -e.r * 0.55); g.lineTo(-e.r * 0.35, e.r * 0.55); g.closePath(); g.fill(); g.stroke();
  }
  g.restore(); g.globalAlpha = 1;
  if (e.shield > 0) { g.strokeStyle = hc() ? '#fff' : 'rgba(190,232,255,.95)'; g.lineWidth = 3; g.setLineDash([3, 4]); g.beginPath(); g.arc(e.x, e.y, e.r + 9, 0, TAU); g.stroke(); g.setLineDash([]); }
}
function drawCore(g, e) {   // drawn over the dark: the real Glass Pilgrim has a flame inside, a copy is hollow
  if (e.type !== 'pilgrim' || e.spawnT > 0) return;
  var x = e.x, y = e.y + e.r * 0.15 + (calm() ? 0 : Math.sin(R.t * 2 + e.wob) * 2), k = calm() ? 1 : 0.9 + Math.abs(Math.sin(R.t * 7 + e.wob)) * 0.2;
  if (e.copy) { g.fillStyle = 'rgba(8,14,22,.85)'; g.beginPath(); g.ellipse(x, y, 9, 13, 0, 0, TAU); g.fill(); g.strokeStyle = hc() ? '#fff' : 'rgba(225,245,250,.9)'; g.lineWidth = 2.5; g.setLineDash([3, 3]); g.stroke(); g.setLineDash([]); return; }
  g.drawImage(glow('rgba(255,170,60,0.8)', 64), x - 26, y - 26, 52, 52);
  g.fillStyle = '#ffb547'; g.beginPath(); g.moveTo(x, y - 14 * k); g.quadraticCurveTo(x + 9, y + 2, x, y + 9); g.quadraticCurveTo(x - 9, y + 2, x, y - 14 * k); g.fill();
  g.fillStyle = '#fff3c4'; g.beginPath(); g.ellipse(x, y + 3, 3, 5, 0, 0, TAU); g.fill();
}
function drawEyes(g, e) {   // glints so monsters in the dark can still be seen
  if (e.spawnT > 0 || e.dived || e.type === 'warden' || e.type === 'pilgrim') return;   // the Pilgrim's core shows it in the dark, and eyes would give the real one away
  var a = e.face, ex = e.x + Math.cos(a) * e.r * 0.45, ey = e.y + Math.sin(a) * e.r * 0.45, px = -Math.sin(a) * e.r * 0.28, py = Math.cos(a) * e.r * 0.28;
  g.fillStyle = e.boss ? '#ffef9a' : '#ffdf6b'; var s = e.boss ? 4 : 2.2;
  g.beginPath(); g.arc(ex + px, ey + py, s, 0, TAU); g.arc(ex - px, ey - py, s, 0, TAU); g.fill();
}
function drawEnemyBar(g, e) {
  if (e.boss || e.spawnT > 0 || e.dived) return;
  if (e.shield > 0) { var sw2 = Math.max(24, e.r * 2); g.fillStyle = 'rgba(0,0,0,.75)'; g.fillRect(e.x - sw2 / 2 - 1, e.y - e.r - 15, sw2 + 2, 5); g.fillStyle = '#ffffff'; var sk2 = clamp(e.shield / (e.maxHp * 0.5), 0, 1), segw = (sw2 - 6) / 4; for (var sg = 0; sg < 4; sg++) { var fillw = clamp(sk2 * 4 - sg, 0, 1) * segw; if (fillw > 0) g.fillRect(e.x - sw2 / 2 + sg * (segw + 2), e.y - e.r - 14, fillw, 3); } }
  if (e.trait) { g.font = '700 11px system-ui,sans-serif'; g.textAlign = 'center'; var label = TRAITS[e.trait] + ' ' + ENEMY[e.type].name, w = g.measureText(label).width + 8;
    var ly = e.shield > 0 ? 4 : 0; g.fillStyle = 'rgba(0,0,0,.7)'; g.fillRect(e.x - w / 2, e.y - e.r - 28 - ly, w, 15); g.fillStyle = traitCol(e.trait); g.fillText(label, e.x, e.y - e.r - 17 - ly); }
  if (e.hp < e.maxHp) { var bw = Math.max(24, e.r * 2); g.fillStyle = 'rgba(0,0,0,.75)'; g.fillRect(e.x - bw / 2 - 1, e.y - e.r - 10, bw + 2, 6); g.fillStyle = e.burnT > 0 ? '#ff9a3c' : e.slowT > 0 ? '#9fd8ff' : '#e05a4a'; g.fillRect(e.x - bw / 2, e.y - e.r - 9, bw * clamp(e.hp / e.maxHp, 0, 1), 4); }
}
function drawShot(g, s) {
  g.save(); g.translate(s.x, s.y); g.rotate(Math.atan2(s.vy, s.vx));
  if (s.own === 'e' && s.kind === 'shard') { g.fillStyle = '#dff6fa'; g.strokeStyle = '#ff5a4a'; g.lineWidth = 2.5; g.beginPath(); g.moveTo(11, 0); g.lineTo(0, -4.5); g.lineTo(-9, 0); g.lineTo(0, 4.5); g.closePath(); g.fill(); g.stroke(); }
  else if (s.own === 'e' && s.kind === 'brine') { g.fillStyle = '#7fb3bd'; g.strokeStyle = '#0e2a30'; g.lineWidth = 2; g.beginPath(); g.arc(0, 0, s.r, 0, TAU); g.fill(); g.stroke(); }
  else if (s.own === 'e') { g.fillStyle = s.kind === 'ember' ? '#ffb05a' : '#ff7a6a'; g.strokeStyle = '#3a0a04'; g.lineWidth = 2; g.beginPath(); if (s.kind === 'dart') g.ellipse(0, 0, 9, 3, 0, 0, TAU); else g.arc(0, 0, s.r, 0, TAU); g.fill(); g.stroke(); }
  else if (s.kind === 'orb') { g.fillStyle = '#ff8a3a'; g.beginPath(); g.arc(0, 0, s.r, 0, TAU); g.fill(); g.fillStyle = '#ffe2a0'; g.beginPath(); g.arc(2, 0, s.r * 0.5, 0, TAU); g.fill(); }
  else if (s.kind === 'bolt') { g.fillStyle = '#8fe6ff'; g.beginPath(); g.ellipse(0, 0, 13, 4, 0, 0, TAU); g.fill(); }
  else { g.fillStyle = '#cfcac0'; g.beginPath(); g.arc(0, 0, s.r, 0, TAU); g.fill(); g.strokeStyle = '#333'; g.lineWidth = 1; g.stroke(); }
  g.restore();
}
function drawZone(g, z) {
  if (z.kind === 'eclipse') {   // the dark side deepens until it lands; a bright dashed line and a LIGHT label mark the way out
    var ke = clamp(z.t / z.delay, 0, 1), W5 = R.world.w, H5 = R.world.h, x0 = z.axis === 'x' ? (z.lit > 0 ? 0 : z.line) : 0, y0 = z.axis === 'y' ? (z.lit > 0 ? 0 : z.line) : 0;
    var x1 = z.axis === 'x' ? (z.lit > 0 ? z.line : W5) : W5, y1 = z.axis === 'y' ? (z.lit > 0 ? z.line : H5) : H5;
    g.fillStyle = 'rgba(40,30,90,' + (0.18 + ke * 0.37) + ')'; g.fillRect(x0, y0, x1 - x0, y1 - y0);
    g.beginPath(); if (z.axis === 'x') { g.moveTo(z.line, 0); g.lineTo(z.line, H5); } else { g.moveTo(0, z.line); g.lineTo(W5, z.line); }
    g.strokeStyle = 'rgba(0,0,0,.7)'; g.lineWidth = 7; g.stroke(); g.strokeStyle = hc() ? '#fff' : '#fff6d8'; g.lineWidth = 3; g.setLineDash([14, 8]); g.stroke(); g.setLineDash([]);
    var lp = R.p, lx = z.axis === 'x' ? z.line + z.lit * 44 : clamp(lp.x, 60, W5 - 60), ly = z.axis === 'y' ? z.line + z.lit * 44 : clamp(lp.y, 60, H5 - 60), sf5 = Math.max(14, 14 / view.z);
    g.font = '700 ' + sf5.toFixed(1) + 'px system-ui,sans-serif'; g.textAlign = 'center'; g.lineWidth = 3; g.strokeStyle = 'rgba(0,0,0,.85)'; g.strokeText('LIGHT', lx, ly + 5); g.fillStyle = hc() ? '#fff' : '#fff6d8'; g.fillText('LIGHT', lx, ly + 5);
    if (inDark(z, lp.x, lp.y, 0)) {   // while you stand in the dark, an arrow beside you points to the light, so it is on screen even when the line is under the HUD
      var ax = z.axis === 'x' ? z.lit : 0, ay = z.axis === 'y' ? z.lit : 0, cx5 = lp.x + ax * 55, cy5 = lp.y + ay * 55;
      g.beginPath(); g.moveTo(cx5 + ax * 12, cy5 + ay * 12); g.lineTo(cx5 - ax * 6 + ay * 10, cy5 - ay * 6 + ax * 10); g.lineTo(cx5 - ax * 6 - ay * 10, cy5 - ay * 6 - ax * 10); g.closePath();
      g.lineWidth = 4; g.strokeStyle = 'rgba(0,0,0,.85)'; g.stroke(); g.fillStyle = hc() ? '#fff' : '#fff6d8'; g.fill(); }
    return;
  }
  if (z.kind === 'ripple') {   // a dark ring with a pale edge and one gap, marked with two bright ticks
    var a0 = z.ga + z.gh, a1 = z.ga - z.gh + TAU; g.globalAlpha = z.t > 0.3 ? 1 : 0.45;   // a ring is harmless while it forms, so standing right next to the Tide is safe from it
    g.strokeStyle = 'rgba(70,60,140,.55)'; g.lineWidth = z.band * 2; g.beginPath(); g.arc(z.x, z.y, z.r, a0, a1); g.stroke();
    g.strokeStyle = hc() ? '#fff' : 'rgba(200,210,255,.95)'; g.lineWidth = 3; g.setLineDash([12, 8]); g.beginPath(); g.arc(z.x, z.y, z.r, a0, a1); g.stroke(); g.setLineDash([]);
    g.strokeStyle = hc() ? '#fff' : '#fff6d8'; g.lineWidth = 4; g.beginPath();
    [a0, a1].forEach(function (ga) { g.moveTo(z.x + Math.cos(ga) * (z.r - z.band - 6), z.y + Math.sin(ga) * (z.r - z.band - 6)); g.lineTo(z.x + Math.cos(ga) * (z.r + z.band + 6), z.y + Math.sin(ga) * (z.r + z.band + 6)); }); g.stroke(); g.globalAlpha = 1;
    return;
  }
  if (z.kind === 'starfall') {   // the whole hall dims and shimmers; the safe circles are bright, solid and labelled
    var ks = clamp(z.t / z.delay, 0, 1);
    g.fillStyle = 'rgba(255,90,50,' + (0.06 + ks * 0.2) + ')'; g.beginPath(); g.rect(0, 0, R.world.w, R.world.h); z.circles.forEach(function (c) { g.moveTo(c.x + c.r, c.y); g.arc(c.x, c.y, c.r, 0, TAU, true); }); g.fill('evenodd');   // danger everywhere but the circles, filling up until it lands
    z.circles.forEach(function (c) {
      g.fillStyle = 'rgba(255,250,225,' + (0.22 + ks * 0.1) + ')'; g.beginPath(); g.arc(c.x, c.y, c.r, 0, TAU); g.fill();
      g.strokeStyle = 'rgba(0,0,0,.7)'; g.lineWidth = 6; g.stroke(); g.strokeStyle = hc() ? '#fff' : '#fff6d8'; g.lineWidth = 3; g.stroke();
      var sf3 = Math.max(14, 14 / view.z); g.font = '700 ' + sf3.toFixed(1) + 'px system-ui,sans-serif'; g.textAlign = 'center'; g.lineWidth = 3; g.strokeStyle = 'rgba(0,0,0,.85)'; g.strokeText('SAFE', c.x, c.y + 5); g.fillStyle = hc() ? '#fff' : '#fff6d8'; g.fillText('SAFE', c.x, c.y + 5); });
    return;
  }
  if (z.kind === 'cone' && z.delay != null) {   // a warning cone: a dashed edge plus a fill that grows outward until it lands
    var kc = clamp(z.t / z.delay, 0, 1);
    g.fillStyle = 'rgba(255,80,40,0.16)'; g.beginPath(); g.moveTo(z.x, z.y); g.arc(z.x, z.y, z.len, z.a - z.half, z.a + z.half); g.closePath(); g.fill();
    g.fillStyle = 'rgba(255,110,60,0.35)'; g.beginPath(); g.moveTo(z.x, z.y); g.arc(z.x, z.y, z.len * kc, z.a - z.half, z.a + z.half); g.closePath(); g.fill();
    g.strokeStyle = hc() ? '#fff' : 'rgba(255,230,210,.9)'; g.setLineDash([8, 6]); g.lineWidth = 2.5; g.beginPath(); g.moveTo(z.x, z.y); g.arc(z.x, z.y, z.len, z.a - z.half, z.a + z.half); g.closePath(); g.stroke(); g.setLineDash([]);
    return;
  }
  if (z.own === 'e' && z.delay != null) {   // a warning circle: a dashed edge plus a fill that grows until it lands
    var k = clamp(z.t / z.delay, 0, 1);
    g.fillStyle = 'rgba(255,80,40,0.16)'; g.beginPath(); g.arc(z.x, z.y, z.r, 0, TAU); g.fill();
    g.fillStyle = 'rgba(255,110,60,0.35)'; g.beginPath(); g.arc(z.x, z.y, z.r * k, 0, TAU); g.fill();
    g.strokeStyle = hc() ? '#fff' : 'rgba(255,230,210,.9)'; g.setLineDash([8, 6]); g.lineWidth = 2.5; g.beginPath(); g.arc(z.x, z.y, z.r, 0, TAU); g.stroke(); g.setLineDash([]);
    if (z.kind === 'pane') {   // short pale lines show where its shards will fly
      g.globalAlpha = 0.6 + k * 0.4; g.beginPath();
      for (var pk = 0; pk < z.n; pk++) { var pa = z.sa + pk * TAU / z.n; g.moveTo(z.x + Math.cos(pa) * (z.r + 6), z.y + Math.sin(pa) * (z.r + 6)); g.lineTo(z.x + Math.cos(pa) * (z.r + 46), z.y + Math.sin(pa) * (z.r + 46)); }
      g.strokeStyle = 'rgba(0,0,0,.6)'; g.lineWidth = 5; g.stroke(); g.strokeStyle = hc() ? '#fff' : 'rgba(200,240,250,.95)'; g.lineWidth = 3; g.stroke(); g.globalAlpha = 1; }
  } else if (z.kind === 'shock') {
    g.strokeStyle = 'rgba(160,230,245,.35)'; g.lineWidth = z.band * 2; g.beginPath(); g.arc(z.x, z.y, z.r, 0, TAU); g.stroke();
    g.strokeStyle = hc() ? '#fff' : 'rgba(225,250,255,.95)'; g.lineWidth = 3; g.setLineDash([12, 8]); g.beginPath(); g.arc(z.x, z.y, z.r, 0, TAU); g.stroke(); g.setLineDash([]);
  } else if (z.kind === 'ring') { g.strokeStyle = 'rgba(190,235,255,.9)'; g.lineWidth = 10; g.globalAlpha = 1 - z.t / z.dur * 0.6; g.beginPath(); g.arc(z.x, z.y, z.r, 0, TAU); g.stroke(); g.globalAlpha = 1; }
  else if (z.kind === 'smoke') { var sf = Math.min(1, z.t / 0.4, (z.dur - z.t) / 0.8);   // its fill is drawn under the bodies; only the edge goes on top
    g.globalAlpha = sf; g.strokeStyle = hc() ? '#fff' : 'rgba(215,205,235,.85)'; g.setLineDash([7, 6]); g.lineWidth = 2.5; g.beginPath(); g.arc(z.x, z.y, z.r, 0, TAU); g.stroke(); g.setLineDash([]); g.globalAlpha = 1; }
  else if (z.kind === 'boom') { g.fillStyle = 'rgba(255,140,50,' + (0.5 * (1 - z.t / z.dur)) + ')'; g.beginPath(); g.arc(z.x, z.y, z.r, 0, TAU); g.fill(); }
  else if (z.kind === 'thorns') { g.strokeStyle = 'rgba(150,210,100,' + (1 - z.t / z.dur) + ')'; g.lineWidth = 3; for (var i = 0; i < 10; i++) { var a = i * TAU / 10; g.beginPath(); g.moveTo(z.x, z.y); g.lineTo(z.x + Math.cos(a) * z.r, z.y + Math.sin(a) * z.r); g.stroke(); } }
}
function drawBeam(g, b) {
  if (b.zap) { g.strokeStyle = b.shieldZap ? 'rgba(220,245,255,.95)' : 'rgba(200,240,255,.9)'; g.lineWidth = 2; g.beginPath(); g.moveTo(b.x1, b.y1); var mx = (b.x1 + b.x2) / 2 + rr(-8, 8), my = (b.y1 + b.y2) / 2 + rr(-8, 8); g.lineTo(mx, my); g.lineTo(b.x2, b.y2); g.stroke(); return; }
  if (b.wick) {
    var wx1 = b.x0 + Math.cos(b.a) * 30, wy1 = b.y0 + Math.sin(b.a) * 30, wx2 = b.x0 + Math.cos(b.a) * b.len, wy2 = b.y0 + Math.sin(b.a) * b.len;
    if (b.warn > 0) { g.strokeStyle = b.thread ? 'rgba(255,200,140,.14)' : b.star ? 'rgba(200,215,255,.16)' : 'rgba(200,170,255,.16)'; g.lineWidth = b.w * 2; g.beginPath(); g.moveTo(wx1, wy1); g.lineTo(wx2, wy2); g.stroke();
      g.strokeStyle = hc() ? '#fff' : b.thread ? 'rgba(255,225,185,.9)' : b.star ? 'rgba(225,235,255,.9)' : 'rgba(225,205,255,.9)'; g.setLineDash([10, 8]); g.lineWidth = b.thread ? 3.5 : 2.5; g.beginPath(); g.moveTo(wx1, wy1); g.lineTo(wx2, wy2); g.stroke(); g.setLineDash([]); return; }
    g.lineCap = 'round'; g.strokeStyle = b.thread ? 'rgba(255,150,80,.45)' : b.star ? 'rgba(150,180,255,.45)' : 'rgba(170,120,255,.45)'; g.lineWidth = b.w * 2.2; g.beginPath(); g.moveTo(wx1, wy1); g.lineTo(wx2, wy2); g.stroke();
    g.strokeStyle = hc() ? '#fff' : b.thread ? '#ffe6c8' : b.star ? '#eef3ff' : '#f0e2ff'; g.lineWidth = b.w * 0.7; g.beginPath(); g.moveTo(wx1, wy1); g.lineTo(wx2, wy2); g.stroke(); g.lineCap = 'butt'; return;
  }
  var o = R.boss; if (!o) return;
  var x2 = o.x + Math.cos(b.a) * b.len, y2 = o.y + Math.sin(b.a) * b.len;
  if (b.chain) {
    if (b.warn > 0) { g.strokeStyle = hc() ? '#fff' : 'rgba(200,235,240,.85)'; g.setLineDash([6, 6]); g.lineWidth = 2.5; g.beginPath(); g.moveTo(o.x, o.y); g.lineTo(x2, y2); g.stroke(); g.setLineDash([]);
      g.fillStyle = 'rgba(160,220,235,.14)'; g.beginPath(); g.moveTo(o.x + Math.cos(b.a + 1.57) * b.w, o.y + Math.sin(b.a + 1.57) * b.w); g.lineTo(x2 + Math.cos(b.a + 1.57) * b.w, y2 + Math.sin(b.a + 1.57) * b.w); g.lineTo(x2 - Math.cos(b.a + 1.57) * b.w, y2 - Math.sin(b.a + 1.57) * b.w); g.lineTo(o.x - Math.cos(b.a + 1.57) * b.w, o.y - Math.sin(b.a + 1.57) * b.w); g.fill(); return; }
    g.strokeStyle = '#8a9aa0'; g.lineWidth = 5; g.setLineDash([8, 4]); g.beginPath(); g.moveTo(o.x, o.y); g.lineTo(x2, y2); g.stroke(); g.setLineDash([]); return;
  }
  var ix = o.x + Math.cos(b.a) * (o.r + 34), iy = o.y + Math.sin(b.a) * (o.r + 34);
  if (b.warn > 0) { g.strokeStyle = hc() ? '#fff' : 'rgba(255,210,170,.85)'; g.setLineDash([10, 8]); g.lineWidth = 2.5; g.beginPath(); g.moveTo(ix, iy); g.lineTo(x2, y2); g.stroke(); g.setLineDash([]); return; }
  g.strokeStyle = 'rgba(255,120,40,.45)'; g.lineWidth = b.w * 2.2; g.lineCap = 'round'; g.beginPath(); g.moveTo(ix, iy); g.lineTo(x2, y2); g.stroke();
  g.strokeStyle = '#ffd27a'; g.lineWidth = b.w * 0.8; g.beginPath(); g.moveTo(ix, iy); g.lineTo(x2, y2); g.stroke(); g.lineCap = 'butt';
}

/* ---------- controls: keyboard, touch and game controller ---------- */
var input = { keys: {}, edge: {}, btn: {}, stick: null, mouse: null, padPrev: [], kind: 'touch', padIndex: -1 };
var KEYMAP = { KeyW: 'up', ArrowUp: 'up', KeyS: 'down', ArrowDown: 'down', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right',
  Space: 'attack', KeyJ: 'attack', KeyK: 'art1', KeyL: 'art2', ShiftLeft: 'dash', ShiftRight: 'dash', KeyQ: 'tonic', KeyE: 'tonic', Escape: 'pause', KeyP: 'pause' };
function clearInput() { input.keys = {}; input.edge = {}; input.btn = {}; input.stick = null; input.mouse = null; restKnob(); }
function restKnob() { var k = ui.run && ui.run.knob; if (!k) return; k.classList.add('lf-rest'); k.style.display = ''; k.style.left = ''; k.style.top = ''; k.firstChild.style.transform = ''; }   // the move stick goes back to its resting place
function onKey(e) {
  if (!runShown()) return;
  var act = KEYMAP[e.code] || (e.key === 'Escape' ? 'pause' : null);
  // While a run is on screen, the companion's own shortcuts must not fire (D would tick a step, S opens Scan, and so on).
  e.stopPropagation();
  if (ui.dialogOpen()) {   // keys held from the fight (Space, Enter) mustn't press a menu button when let go
    var D = ui.dlg, fresh = Date.now() - D.t < 400;
    if (e.type === 'keydown') { if (fresh || e.repeat) { if (e.code !== 'Tab') e.preventDefault(); return; } D.downs[e.code] = true; }
    else if (!D.downs[e.code]) { e.preventDefault(); return; }
    if (act === 'pause' && e.type === 'keydown') { e.preventDefault(); ui.closeDialog(); }
    return;
  }
  if (!act) return;
  e.preventDefault();
  if (e.type === 'keydown') { if (!e.repeat) input.edge[act] = true; input.keys[act] = true; input.kind = 'key'; if (act === 'pause' && !e.repeat) pauseRun('menu'); }
  else input.keys[act] = false;
}
function padState() {
  if (!navigator.getGamepads) return null;
  var pads; try { pads = navigator.getGamepads(); } catch (e) { return null; }
  for (var i = 0; pads && i < pads.length; i++) if (pads[i] && pads[i].connected !== false) return pads[i];
  return null;
}
function padButtons(gp) { return gp.buttons.map(function (b) { return typeof b === 'object' ? b.pressed || b.value > 0.5 : b > 0.5; }); }
function readPad() {   // returns move/aim/actions from the first controller, with "just pressed" edges
  var gp = padState(); if (!gp) { input.padPrev = []; return null; }
  var b = padButtons(gp), prev = input.padPrev, ed = function (i) { return b[i] && !prev[i]; };
  var ax = gp.axes[0] || 0, ay = gp.axes[1] || 0, rx = gp.axes[2] || 0, ry = gp.axes[3] || 0;
  if (len(ax, ay) < 0.22) { ax = 0; ay = 0; } if (len(rx, ry) < 0.35) { rx = 0; ry = 0; }
  if (b[12]) ay = -1; if (b[13]) ay = 1; if (b[14]) ax = -1; if (b[15]) ax = 1;
  if (ed(1) || ed(4)) input.edge.dash = true; if (ed(5)) input.edge.tonic = true;   // kept until a game step uses them
  var out = { mx: ax, my: ay, ax: rx, ay: ry, attack: b[0] || b[7], art1: b[2] || b[6], art2: b[3], pause: ed(9) || ed(8), any: b.some(Boolean) || !!(ax || ay || rx || ry) };
  input.padPrev = b;
  return out;
}
function gatherInput() {
  var k = input.keys, e = input.edge, b = input.btn, inp = { mx: 0, my: 0, ax: 0, ay: 0 };
  inp.mx = (k.right ? 1 : 0) - (k.left ? 1 : 0); inp.my = (k.down ? 1 : 0) - (k.up ? 1 : 0);
  if (input.stick && input.stick.on) { inp.mx = input.stick.dx; inp.my = input.stick.dy; }
  if (input.mouse && R) { inp.ax = input.mouse.x - (R.p.x); inp.ay = input.mouse.y - (R.p.y); }
  inp.attack = k.attack || b.attack || e.attack || (input.mouse && input.mouse.down);
  inp.art1 = k.art1 || e.art1 || b.art1; inp.art2 = k.art2 || e.art2 || b.art2;
  inp.dash = e.dash || b.dashEdge; inp.tonic = e.tonic || b.tonicEdge;
  var pad = readPad();
  if (pad) {
    if (pad.any) input.kind = 'pad';
    if (pad.mx || pad.my) { inp.mx = pad.mx; inp.my = pad.my; }
    if (pad.ax || pad.ay) { inp.ax = pad.ax; inp.ay = pad.ay; }
    inp.attack = inp.attack || pad.attack; inp.art1 = inp.art1 || pad.art1; inp.art2 = inp.art2 || pad.art2; inp.dash = inp.dash || input.edge.dash; inp.tonic = inp.tonic || input.edge.tonic;
    if (pad.pause) pauseRun('menu');
  }
  return inp;
}
function consumeEdges() { input.edge = {}; input.btn.dashEdge = false; input.btn.tonicEdge = false;
}
function screenToWorld(px, py) {
  var vw = view.w / view.z, vh = view.h / view.z;
  var camX = clamp(R.cam.x, Math.min(vw / 2, R.world.w / 2), Math.max(R.world.w - vw / 2, R.world.w / 2)), camY = clamp(R.cam.y, Math.min(vh / 2, R.world.h / 2), Math.max(R.world.h - vh / 2, R.world.h / 2));
  return { x: px / view.z + camX - vw / 2, y: py / view.z + camY - vh / 2 };
}

/* ---------- sound: tiny effects made on the fly ---------- */
var AC = null, master = null, music = null, lastSfx = {};
function audioUnlock() {   // must run inside a tap (iPhone rule)
  if (!save.settings.sound && !save.settings.music) return;
  try {
    if (!AC) { var C = window.AudioContext || window.webkitAudioContext; if (!C) return; AC = new C(); master = AC.createGain(); master.connect(AC.destination); }
    master.gain.value = 0.35 * save.settings.vol;
    if (AC.state !== 'running' && AC.resume) AC.resume().catch(function () {});
  } catch (e) { AC = null; }
}
function tone(f1, f2, dur, type, vol, delay) {
  var t = AC.currentTime + (delay || 0), o = AC.createOscillator(), g = AC.createGain();
  o.type = type || 'sine'; o.frequency.setValueAtTime(f1, t); if (f2 && f2 !== f1) o.frequency.exponentialRampToValueAtTime(Math.max(20, f2), t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol || 0.2, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.02);
}
var noiseBuf = null;
function noise(dur, freq, q, vol, type, delay) {
  if (!noiseBuf) { noiseBuf = AC.createBuffer(1, AC.sampleRate * 0.6, AC.sampleRate); var d = noiseBuf.getChannelData(0); for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
  var t = AC.currentTime + (delay || 0), s = AC.createBufferSource(), f = AC.createBiquadFilter(), g = AC.createGain();
  s.buffer = noiseBuf; f.type = type || 'bandpass'; f.frequency.value = freq; f.Q.value = q || 1;
  g.gain.setValueAtTime(vol || 0.2, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f); f.connect(g); g.connect(master); s.start(t); s.stop(t + dur + 0.02);
}
function arp(freqs, step, dur, type, vol) { freqs.forEach(function (f, i) { tone(f, f, dur, type, vol, i * step); }); }
function sfx(name) {
  if (!AC || !save.settings.sound || AC.state !== 'running') return;
  var now = AC.currentTime; if (lastSfx[name] && now - lastSfx[name] < 0.045) return; lastSfx[name] = now;
  try {
    switch (name) {
      case 'hit': noise(0.07, 1400, 1.2, 0.25); tone(190, 90, 0.08, 'square', 0.06); break;
      case 'swing': noise(0.08, 2600, 0.8, 0.08, 'highpass'); break;
      case 'shot': tone(620, 300, 0.07, 'triangle', 0.1); break;
      case 'orb': tone(200, 420, 0.18, 'sawtooth', 0.05); noise(0.15, 700, 1, 0.08); break;
      case 'boom': noise(0.28, 380, 0.7, 0.3, 'lowpass'); break;
      case 'spin': noise(0.5, 900, 2, 0.12); break;
      case 'rime': tone(1200, 600, 0.35, 'sine', 0.08); noise(0.3, 5000, 2, 0.06, 'highpass'); break;
      case 'dash': noise(0.14, 1800, 0.7, 0.12); break;
      case 'wisp': arp([880, 1320], 0.06, 0.2, 'sine', 0.07); break;
      case 'zap': tone(1600, 900, 0.05, 'square', 0.03); break;
      case 'seed': tone(300, 500, 0.08, 'triangle', 0.08); break;
      case 'thorn': noise(0.18, 1100, 3, 0.18); break;
      case 'die': tone(320, 60, 0.16, 'square', 0.05); noise(0.12, 600, 1, 0.1); break;
      case 'bossdie': noise(0.9, 200, 0.6, 0.35, 'lowpass'); tone(110, 40, 1.0, 'sawtooth', 0.12); break;
      case 'hurt': tone(210, 110, 0.14, 'square', 0.1); break;
      case 'fall': arp([392, 330, 262, 196], 0.18, 0.5, 'triangle', 0.12); break;
      case 'tonic': arp([520, 660, 780], 0.05, 0.12, 'sine', 0.1); break;
      case 'deny': tone(110, 100, 0.09, 'square', 0.05); break;
      case 'pick0': tone(660, 660, 0.1, 'sine', 0.08); break;
      case 'pick1': arp([660, 880], 0.06, 0.14, 'sine', 0.1); break;
      case 'pick2': arp([660, 880, 1100], 0.06, 0.18, 'sine', 0.11); break;
      case 'pick3': arp([660, 990, 1320, 1760], 0.08, 0.3, 'triangle', 0.12); break;
      case 'pickart': arp([523, 784, 1046], 0.07, 0.22, 'triangle', 0.11); break;
      case 'pick': tone(700, 900, 0.08, 'sine', 0.08); break;
      case 'level': arp([392, 523, 659, 784, 1046], 0.07, 0.3, 'triangle', 0.13); break;
      case 'boss': tone(55, 50, 1.4, 'sawtooth', 0.12); tone(82, 78, 1.4, 'sawtooth', 0.08); break;
      case 'clear': arp([392, 494, 587, 784], 0.1, 0.6, 'sine', 0.1); break;
      case 'stairs': arp([784, 587, 494, 392], 0.08, 0.25, 'sine', 0.09); break;
      case 'beam': tone(150, 300, 0.6, 'sawtooth', 0.06); break;
      case 'ring': tone(500, 250, 0.2, 'triangle', 0.07); break;
      case 'snuff': tone(320, 90, 0.5, 'sine', 0.08); break;
      case 'lob': tone(180, 360, 0.25, 'sine', 0.08); break;
      case 'splat': noise(0.16, 500, 1, 0.16, 'lowpass'); break;
      case 'dart': noise(0.05, 3000, 2, 0.06); break;
    }
  } catch (e) {}
}
function musicOn() {
  if (!AC || !save.settings.music || music) return;
  if (AC.state !== 'running') { if (AC.resume && !musicOn.waiting) { musicOn.waiting = true; AC.resume().then(function () { musicOn.waiting = false; if (loop.on && R && !R.over && !ui.dlg) musicOn(); }, function () { musicOn.waiting = false; }); } return; }
  try {
    var g = AC.createGain(), f = AC.createBiquadFilter(), l = AC.createOscillator(), lg = AC.createGain();
    g.gain.value = 0.05; f.type = 'lowpass'; f.frequency.value = 420; f.connect(g); g.connect(master);
    var oscs = [55, 82.4, 110.3, 164.8].map(function (fr, i) { var o = AC.createOscillator(); o.type = i % 2 ? 'triangle' : 'sine'; o.frequency.value = fr; o.detune.value = (i - 1.5) * 4; o.connect(f); o.start(); return o; });
    l.frequency.value = 0.08; lg.gain.value = 0.025; l.connect(lg); lg.connect(g.gain); l.start();
    music = { g: g, oscs: oscs.concat([l]), next: AC.currentTime + 0.8, n: 2 };
    var SC = [220, 261.63, 293.66, 329.63, 392, 440, 523.25];
    music.timer = setInterval(function () {
      if (!AC || !music || AC.state !== 'running') return;
      var boss = R && R.boss, beat = boss ? 0.42 : 0.62;
      while (music.next < AC.currentTime + 0.7) {   // Math.random keeps the game's own dice untouched
        if (Math.random() < (boss ? 0.7 : 0.5)) { music.n = clamp(music.n + Math.round((Math.random() - 0.5) * 3), 0, SC.length - 1); var fq = SC[music.n] * (boss ? 0.5 : 1);
          try { tone(fq, fq, boss ? 0.5 : 1.1, 'triangle', 0.03, Math.max(0, music.next - AC.currentTime)); if (Math.random() < 0.25) tone(fq * 1.5, fq * 1.5, 0.9, 'sine', 0.015, Math.max(0, music.next - AC.currentTime) + beat / 2); } catch (e) {} }
        music.next += beat;
      }
    }, 200);
  } catch (e) { music = null; }
}
function musicOff() { if (!music) return; clearInterval(music.timer); try { music.oscs.forEach(function (o) { o.stop(); }); music.g.disconnect(); } catch (e) {} music = null; }

/* ---------- screens: camp (inside the tab) and the run (full screen) ---------- */
var ui = { root: null, host: null, section: 'hero', run: null, dlg: null, live: null, liveLast: 0, refresh: null, showSummary: null, bagFilter: 'all', msg: '' };
var loop = { on: false, raf: 0, last: 0, acc: 0, hudT: 0 };
var wake = null;
function say(text) {   // polite updates for screen readers, never more than one every 1.5 s
  var el = ui.run ? ui.run.live : ui.live; if (!el) return;
  var now = Date.now(); ui.liveQ = ui.liveQ || [];
  if (now - ui.liveLast < 1500) { if (ui.liveQ.length < 5) ui.liveQ.push(text); }
  else { ui.liveLast = now; el.textContent = text; }
  clearTimeout(ui.liveT); ui.liveT = setTimeout(function () { if (ui.liveQ.length) { var q = ui.liveQ.shift(); ui.liveLast = 0; say(q); } }, 1600);
}
function runShown() { return !!(ui.run && ui.run.el.parentNode); }
ui.dialogOpen = function () { return !!ui.dlg; };

var CSS = [
'.lf{--lf-bg:#0e1622;--lf-panel:#152131;--lf-panel2:#1b2b40;--lf-line:#2b4560;--lf-text:#e6eef5;--lf-dim:#a9bccd;--lf-teal:#4fd1b5;--lf-lamp:#ffb547;--lf-red:#e0685a;color:var(--lf-text);font-size:1rem}',
'.lf *{box-sizing:border-box}',
'.lf-camp{background:linear-gradient(180deg,#101c2b,#0b121c);border:1px solid var(--lf-line);border-radius:16px;padding:14px;max-width:980px;margin:0 auto}',
'.lf h2{color:var(--lf-lamp);margin:0 0 4px;font-size:1.5rem;letter-spacing:.5px}',
'.lf h3{color:var(--lf-teal);margin:16px 0 8px;font-size:1.0625rem}',
'.lf p{margin:6px 0;line-height:1.45}',
'.lf .lf-dim{color:var(--lf-dim)}',
'.lf button,.lf-run button{font:inherit;color:var(--lf-text);background:var(--lf-panel2);border:1px solid var(--lf-line);border-radius:12px;min-height:48px;padding:10px 14px;cursor:pointer}',
'.lf button:hover{border-color:var(--lf-teal)}',
'.lf button:focus-visible,.lf-run button:focus-visible,.lf input:focus-visible,.lf select:focus-visible{outline:3px solid var(--lf-lamp);outline-offset:2px}',
'.lf button:disabled,.lf button[aria-disabled=true]{opacity:.55;cursor:not-allowed}',
'.lf .lf-go{background:linear-gradient(180deg,#ffbf5c,#d98a1f);color:#241300;border-color:#ffd58f;font-weight:800;font-size:1.125rem;min-height:56px;padding:12px 22px}',
'.lf .lf-sm{min-height:44px;padding:8px 12px;font-size:.9375rem}',
'.lf .lf-row{display:flex;gap:8px;flex-wrap:wrap;align-items:center}',
'.lf .lf-card{background:var(--lf-panel);border:1px solid var(--lf-line);border-radius:14px;padding:12px;margin:10px 0}',
'.lf .lf-hero{display:grid;grid-template-columns:1fr auto;gap:12px;align-items:center}',
'@media (max-width:560px){.lf .lf-hero{grid-template-columns:1fr}}',
'.lf .lf-bar{height:10px;background:#0a111b;border:1px solid var(--lf-line);border-radius:6px;overflow:hidden;margin:6px 0 2px}',
'.lf .lf-bar i{display:block;height:100%;background:linear-gradient(90deg,#d98a1f,#ffcf6b)}',
'.lf .lf-seg{display:flex;gap:6px;flex-wrap:wrap;margin:12px 0 4px}',
'.lf .lf-seg button[aria-pressed=true]{background:var(--lf-teal);color:#06201a;border-color:#9af0dc;font-weight:800}',
'.lf .lf-items{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:10px}',
'.lf .lf-item{background:var(--lf-panel2);border:2px solid var(--lf-line);border-radius:12px;padding:10px}',
'.lf .lf-item .lf-nm{font-weight:800}',
'.lf .lf-item ul{margin:6px 0;padding-left:18px;color:var(--lf-dim);font-size:.9375rem}',
'.lf .lf-tag{display:inline-block;font-size:.8125rem;font-weight:800;padding:1px 7px;border-radius:999px;border:1px solid currentColor;margin-right:6px}',
'.lf .lf-note{background:#2a1f0d;border:1px solid #7a5a1e;border-radius:10px;padding:10px;margin:8px 0}',
'.lf .lf-tal{display:grid;grid-template-columns:repeat(3,1fr);gap:10px}',
'.lf .lf-tal .lf-col{display:flex;flex-direction:column;gap:0}',
'.lf .lf-tal .lf-col h4{margin:0 0 6px;text-align:center;color:var(--lf-lamp)}',
'.lf .lf-tn{text-align:left;width:100%;font-size:.875rem;line-height:1.3;padding:8px}',
'.lf .lf-tn b{display:block;font-size:.9375rem}',
'.lf .lf-tn.on{background:#173d35;border-color:var(--lf-teal)}',
'.lf .lf-tn.can{border-color:var(--lf-lamp);border-style:dashed}',
'.lf .lf-tn.lf-cap b::before{content:"★ ";color:var(--lf-lamp)}',
'.lf .lf-link{width:4px;height:12px;margin:0 auto;background:var(--lf-line)}',
'.lf .lf-link.on{background:var(--lf-teal)}',
'@media (max-width:560px){.lf .lf-tal{grid-template-columns:1fr}.lf .lf-tal .lf-col{border-bottom:1px solid var(--lf-line);padding-bottom:10px}}',
'.lf label.lf-tg{display:flex;gap:10px;align-items:center;min-height:44px;cursor:pointer}',
'.lf input[type=checkbox],.lf input[type=radio]{width:22px;height:22px;accent-color:#4fd1b5}',
'.lf input[type=text],.lf select{background:#0a111b;color:var(--lf-text);border:1px solid var(--lf-line);border-radius:10px;padding:10px;min-height:46px;font:inherit}',
'.lf .lf-pick{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:10px}',
'.lf .lf-pick label{display:block;background:var(--lf-panel2);border:2px solid var(--lf-line);border-radius:12px;padding:12px;cursor:pointer}',
'.lf .lf-pick input:checked+span{color:var(--lf-lamp)}',
'.lf .lf-pick label:has(input:checked){border-color:var(--lf-lamp)}',
'.lf .lf-stats{display:grid;grid-template-columns:repeat(auto-fill,minmax(170px,1fr));gap:6px 14px;font-size:.9375rem}',
'.lf .lf-stats div{display:flex;justify-content:space-between;border-bottom:1px dotted var(--lf-line);padding:3px 0}',
'.lf .lf-art{display:grid;gap:8px}',
'.lf .lf-sock{display:flex;gap:8px;align-items:center;flex-wrap:wrap;background:#0f1a28;border:1px dashed var(--lf-line);border-radius:10px;padding:8px}',
'.lf .lf-warn{color:#ffb4a8}',
'.lf-run .lf-tip{position:absolute;left:50%;top:calc(env(safe-area-inset-top,0px) + 74px);transform:translateX(-50%);width:max-content;max-width:min(92vw,520px);background:rgba(8,14,22,.9);border:1px solid #3a5a7a;border-radius:12px;padding:9px 14px;font-size:1rem;line-height:1.35;color:#eef3f8;pointer-events:none;text-align:center;z-index:3}',
'.lf-run .lf-tip.lf-bossup{top:calc(env(safe-area-inset-top,0px) + 118px)}',
'.lf .lf-new{display:inline-block;color:#06201a;background:#4fd1b5;font-weight:800;font-size:.8125rem;border-radius:6px;padding:1px 7px;margin:2px 0}',
'.lf .lf-cmp{font-size:.875rem;color:#cfe3f2;margin-top:4px}',
'.lf textarea.lf-code{width:100%;background:#0a111b;color:var(--lf-text);border:1px solid var(--lf-line);border-radius:10px;padding:8px;font:16px ui-monospace,Menlo,monospace;margin:6px 0}',
'.lf .lf-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}',
'.lf .lf-placard{display:grid;place-items:center;text-align:center;padding:28px 12px;background:radial-gradient(circle at 50% 30%,rgba(255,181,71,.18),transparent 60%)}',
'.lf .lf-lamp{width:58px;height:58px;border-radius:50%;background:radial-gradient(circle,#ffe2a0,#ffb547 45%,rgba(255,181,71,0) 70%);margin:0 auto 6px}',
/* the run */
'.lf-run{position:fixed;inset:0;z-index:200;background:#04060b;touch-action:none;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none;overflow:hidden;color:#e6eef5;font:1rem/1.35 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}',
'.lf-run canvas{position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:none}',
'.lf-hud{position:absolute;top:calc(8px + env(safe-area-inset-top));left:calc(10px + env(safe-area-inset-left));right:calc(10px + env(safe-area-inset-right));display:flex;gap:10px;align-items:flex-start;pointer-events:none}',
'.lf-bars{flex:0 1 270px;min-width:150px}',
'.lf-b{position:relative;height:18px;background:rgba(0,0,0,.65);border:1px solid rgba(255,255,255,.35);border-radius:9px;overflow:hidden;margin-bottom:4px}',
'.lf-b i{position:absolute;left:0;top:0;bottom:0;background:#a8352e;transition:width .1s}',
'.lf-b.fo i{background:#2a64a0}.lf-b.xp{height:8px}.lf-b.xp i{background:#ffcf6b}',
'.lf-b span{position:relative;display:block;text-align:center;font-size:.75rem;font-weight:800;line-height:16px;text-shadow:0 1px 2px #000,0 0 3px #000}',
'.lf-mid{flex:1;text-align:center;font-weight:800;text-shadow:0 1px 3px #000;font-size:.9375rem}',
'.lf-mid small{display:block;font-weight:600;color:#c9d7e4;font-size:.8125rem}',
'.lf-pausebtn{pointer-events:auto;width:52px;height:52px;min-height:52px!important;padding:0!important;border-radius:14px!important;background:rgba(0,0,0,.6)!important;font-weight:900;font-size:1.1rem}',
'.lf-boss{position:absolute;left:50%;transform:translateX(-50%);top:calc(64px + env(safe-area-inset-top));width:min(80vw,520px);pointer-events:none;text-align:center;font-weight:800;text-shadow:0 1px 3px #000}',
'.lf-boss .lf-b{height:14px}.lf-boss .lf-b i{background:#b8452f}',
'.lf-banner{position:absolute;left:0;right:0;top:32%;text-align:center;pointer-events:none;text-shadow:0 2px 8px #000}',
'.lf-banner b{display:block;font-size:clamp(1.6rem,6vw,2.6rem);color:#ffcf6b;letter-spacing:1px}',
'.lf-banner span{font-size:1rem;color:#dfe9f2}',
'.lf-banner.lf-featban{top:22%}.lf-banner.lf-featban b{font-size:clamp(1.1rem,4vw,1.6rem);color:#9fe6d8}',
'.lf-ctl{position:absolute;inset:0;pointer-events:none}',
'.lf-stick{position:absolute;left:env(safe-area-inset-left);bottom:env(safe-area-inset-bottom);width:min(55%,calc(100% - 262px - env(safe-area-inset-right)));height:62%;pointer-events:auto}',
'.lf-knob{position:absolute;width:120px;height:120px;margin:-60px 0 0 -60px;border-radius:50%;border:2px solid rgba(255,255,255,.35);background:rgba(255,255,255,.06);display:none}',
'.lf-knob i{position:absolute;left:50%;top:50%;width:52px;height:52px;margin:-26px 0 0 -26px;border-radius:50%;background:rgba(255,207,107,.5);border:2px solid rgba(255,230,180,.8)}',
'@media (orientation:portrait) and (max-width:420px){.lf-knob.lf-rest{left:58px;transform:scale(.85)}.lf-run.lf-lefty .lf-knob.lf-rest{right:0}}',
'.lf-knob.lf-rest{display:block;opacity:.65;left:100px;top:auto;bottom:40px;margin:0 0 0 -60px}.lf-run.lf-lefty .lf-knob.lf-rest{left:auto;right:40px;margin:0}',
'.lf-hint{position:absolute;left:calc(28px + env(safe-area-inset-left));bottom:calc(170px + env(safe-area-inset-bottom));font-size:.8125rem;color:rgba(255,255,255,.65);pointer-events:none}',
'.lf-btns{position:absolute;right:calc(12px + env(safe-area-inset-right));bottom:calc(12px + env(safe-area-inset-bottom));width:236px;height:246px;pointer-events:none}',
'.lf-btns .lf-cb{position:absolute;pointer-events:auto}',
'.lf-btns .b-atk{right:0;bottom:0}.lf-btns .b-a1{right:100px;bottom:8px}.lf-btns .b-a2{right:8px;bottom:100px}.lf-btns .b-dash{right:92px;bottom:92px}.lf-btns .b-ton{right:14px;bottom:182px}',
'.lf-run.lf-lefty .lf-btns .b-atk{right:auto;left:0}.lf-run.lf-lefty .lf-btns .b-a1{right:auto;left:100px}.lf-run.lf-lefty .lf-btns .b-a2{right:auto;left:8px}.lf-run.lf-lefty .lf-btns .b-dash{right:auto;left:92px}.lf-run.lf-lefty .lf-btns .b-ton{right:auto;left:14px}',
'.lf-run.lf-lefty .lf-btns{right:auto;left:calc(14px + env(safe-area-inset-left))}.lf-run.lf-lefty .lf-stick{left:auto;right:env(safe-area-inset-right);width:min(55%,calc(100% - 262px - env(safe-area-inset-left)))}.lf-run.lf-lefty .lf-hint{left:auto;right:calc(28px + env(safe-area-inset-right))}',
'.lf-cb{position:relative;border-radius:50%!important;padding:0!important;display:grid;place-items:center;text-align:center;font-weight:800;font-size:12px;line-height:1.05;background:rgba(10,16,26,.72)!important;border:2px solid rgba(255,255,255,.4)!important;overflow:hidden;touch-action:none}',
'.lf-cb.lf-big{width:88px;height:88px;font-size:15px;border-color:#ffcf6b!important}',
'.lf-cb.lf-mid{width:68px;height:68px}',
'.lf-cb.lf-sm2{width:58px;height:58px}',
'.lf-cb .lf-cd{position:absolute;left:0;right:0;bottom:0;background:rgba(0,0,0,.6);pointer-events:none}',
'.lf-cb span{position:relative;padding:0 4px;text-shadow:0 1px 2px #000}',
'.lf-cb.lf-held{background:rgba(255,207,107,.35)!important}',
'.lf-run .lf-cb.lf-empty{opacity:.7;cursor:default;border-style:dashed!important}.lf-cb.lf-empty span{font-size:11px;font-weight:700}',
'@media (orientation:landscape) and (max-height:520px) and (min-aspect-ratio:5/4){.lf-run .lf-tip,.lf-run .lf-tip.lf-bossup{max-width:calc(100vw - 320px)}.lf-btns{width:252px;height:262px}.lf-btns .b-a1{right:108px}.lf-btns .b-a2{bottom:108px}.lf-btns .b-dash{right:100px;bottom:100px}.lf-btns .b-ton{bottom:194px}.lf-stick{width:min(55%,calc(100% - 278px - env(safe-area-inset-right)))}.lf-run.lf-lefty .lf-btns .b-a1{right:auto;left:108px}.lf-run.lf-lefty .lf-btns .b-a2{bottom:108px}.lf-run.lf-lefty .lf-btns .b-dash{right:auto;left:100px;bottom:100px}.lf-run.lf-lefty .lf-btns .b-ton{bottom:194px}.lf-run.lf-lefty .lf-stick{width:min(55%,calc(100% - 278px - env(safe-area-inset-left)))}}',
'.lf-run.lf-pad .lf-ctl,.lf-run.lf-key .lf-ctl{display:none}',
'.lf-safe{position:absolute;left:0;top:0;width:0;height:0;visibility:hidden;pointer-events:none;padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px)}',
'.lf-padhelp{position:absolute;bottom:calc(8px + env(safe-area-inset-bottom));left:0;right:0;text-align:center;font-size:.8125rem;color:rgba(255,255,255,.7);pointer-events:none;display:none}',
'.lf-run.lf-pad .lf-padhelp,.lf-run.lf-key .lf-padhelp{display:block}',
'.lf-dlg{position:absolute;inset:0;background:rgba(3,6,12,.82);display:grid;place-items:center;padding:max(16px,env(safe-area-inset-top)) max(16px,env(safe-area-inset-right)) max(16px,env(safe-area-inset-bottom)) max(16px,env(safe-area-inset-left));z-index:5;pointer-events:auto;overflow:auto}',
'.lf-dlg .lf-box{background:#132031;border:1px solid #2b4560;border-radius:18px;padding:18px;width:min(520px,100%);max-height:100%;overflow:auto}',
'.lf-dlg h2{margin:0 0 8px;color:#ffcf6b}',
'.lf-dlg .lf-col{display:grid;gap:10px;margin-top:12px}',
'.lf-dlg button{min-height:52px;font-weight:700}',
'.lf-dlg .lf-go{background:linear-gradient(180deg,#ffbf5c,#d98a1f);color:#241300;border-color:#ffd58f}',
'.lf-dlg ul{padding-left:18px;margin:6px 0}',
'@media (max-height:500px){.lf-dlg .lf-col{grid-template-columns:1fr 1fr}}',
'@media (max-width:480px){.lf-bars{flex-basis:46%}.lf-boss{top:calc(76px + env(safe-area-inset-top))}}',
'@media (max-width:420px){.lf-hint{display:none}}',
'.lf-run:focus{outline:none}',
'.lf-padnav .lf :focus,.lf-padnav .lf-run :focus{outline:3px solid #ffb547!important;outline-offset:2px}',
'.lf button.lf-armed{border-color:#e0685a;color:#ffd2cb}'
].join('\n');

function mount(el, host) {
  ui.host = host || {};
  if (!document.getElementById('lf-style')) { var st = document.createElement('style'); st.id = 'lf-style'; st.textContent = CSS; document.head.appendChild(st); }
  loadSave();
  ui.body = h('div'); ui.live = h('div', { class: 'lf-sr', role: 'status', 'aria-live': 'polite' });
  ui.root = h('div', { class: 'lf' }, [ui.body, ui.live]);
  el.innerHTML = ''; el.appendChild(ui.root);
  document.addEventListener('pointerdown', function () { document.documentElement.classList.remove('lf-padnav'); }, true);
  ui.refresh = renderCamp;
  try { renderCamp(); }
  catch (err) {   // last line of defence: never leave the tab blank; keep the old save aside and start fresh
    try { var raw = localStorage.getItem(KEY); if (raw) localStorage.setItem(KEY_DAMAGED, raw); } catch (e) {}
    save = newSave(); saveNote = 'Your game save couldn’t be opened, so a fresh one was started. The old one was kept aside.'; renderCamp();
  }
  window.addEventListener('keydown', onKey, true); window.addEventListener('keyup', onKey, true);
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'hidden') { pauseRun('hidden'); writeSave(); } });
  window.addEventListener('pagehide', function () { pauseRun('hidden'); writeSave(); });
  window.addEventListener('blur', function () { pauseRun('blur'); });
  window.addEventListener('storage', function (e) {   // another window changed the game save: reload it when we're in camp
    if (e.key !== KEY || R) return; loadSave(); renderCamp();
  });
  window.addEventListener('gamepadconnected', function () { menuPadStart(); if (!R) renderCamp(); });
  window.addEventListener('gamepaddisconnected', function () { pauseRun('pad'); });
  var lastLand = window.innerWidth > window.innerHeight;
  function reSize() { if (!runShown()) return; var land = window.innerWidth > window.innerHeight; if (land !== lastLand) { lastLand = land; input.stick = null; restKnob(); }   // only a real turn drops the stick, not Safari's toolbar moving
    sizeCanvas(); draw(); requestAnimationFrame(function () { if (runShown()) { sizeCanvas(); draw(); } }); }   // phones report the new size a frame late after turning
  window.addEventListener('resize', reSize); window.addEventListener('orientationchange', reSize); if (window.visualViewport) window.visualViewport.addEventListener('resize', reSize);
  menuPadStart();
}

/* ----- camp ----- */
function focusables(scope) { return Array.prototype.filter.call(scope.querySelectorAll('button:not([disabled]),input,select,textarea'), function (n) { return n.getClientRects().length || !n.closest('.hidden'); }); }
function renderCamp() {
  if (!ui.root) return;
  if (save && save.hero) sweepFeats();
  var had = document.activeElement && ui.body.contains(document.activeElement) ? document.activeElement : null;
  var keepFocus = had ? had.getAttribute('data-k') : null, keepIdx = had ? focusables(ui.body).indexOf(had) : -1;
  var c = h('div', { class: 'lf-camp' });
  c.appendChild(h('div', { class: 'lf-row', style: 'justify-content:space-between' }, [h('div', null, [h('h2', { text: 'Lanternfall' }), h('p', { class: 'lf-dim', text: 'A small action game of light, loot and lanterns. Its save is kept apart from your leveling progress.' })])]));
  if (ui.eqNote) c.appendChild(h('div', { class: 'lf-note' }, [ui.eqNote, ' ', h('button', { class: 'lf-sm', text: 'OK', 'aria-label': 'OK, hide this note', 'data-k': 'eqdone', onclick: function () { ui.eqNote = ''; renderCamp(); } })]));
  if (ui.featNote) c.appendChild(h('div', { class: 'lf-note', role: 'status' }, [ui.featNote, ' ', h('button', { class: 'lf-sm', text: 'OK', 'data-k': 'featdone', onclick: function () { ui.featNote = ''; renderCamp(); } })]));
  if (saveNote) c.appendChild(h('div', { class: 'lf-note', role: 'alert' }, [saveNote, ' ', h('button', { class: 'lf-sm', text: 'OK', 'data-k': 'notedone', onclick: function () { saveNote = ''; renderCamp(); } })]));
  if (!save.hero) c.appendChild(introCard()); else {
    c.appendChild(heroCard());
    var secs = [['hero', 'Hero'], ['bag', 'Bag (' + save.bag.length + '/' + BAG_MAX + ')'], ['arts', 'Arts'], ['kiln', 'Kiln'], ['journal', 'Journal'], ['talents', 'Talents' + (talentPoints() - talentsTaken() > 0 && talentsTaken() < TALENTS.length - 1 ? ' (' + Math.min(talentPoints() - talentsTaken(), TALENTS.length - 1 - talentsTaken()) + ')' : '')], ['settings', 'Settings'], ['help', 'How to play']];
    c.appendChild(h('div', { class: 'lf-seg', role: 'group', 'aria-label': 'Camp sections' }, secs.map(function (s) {
      return h('button', { class: 'lf-sm', 'aria-pressed': ui.section === s[0] ? 'true' : 'false', 'data-k': 'sec-' + s[0], text: s[1], onclick: function () { if (ui.section === 'bag' && s[0] !== 'bag') { save.bag.forEach(function (it) { delete it.nw; }); writeSave(); } ui.section = s[0]; renderCamp(); } });
    })));
    var body = { hero: heroSection, bag: bagSection, arts: artsSection, kiln: kilnSection, journal: journalSection, talents: talentSection, settings: settingsSection, help: helpSection }[ui.section] || heroSection;
    c.appendChild(body());
  }
  ui.body.innerHTML = ''; ui.body.appendChild(c);
  var forced = ui.focusK; ui.focusK = null;
  if (had) {   // put focus back on the same button, or the one now in its place, so a controller or keyboard doesn't jump to the top
    var f = forced ? ui.body.querySelector('[data-k="' + forced + '"]') : null;
    if (!f && keepFocus) f = ui.body.querySelector('[data-k="' + keepFocus + '"]');
    if (!f || f.disabled) { var list = focusables(ui.body); f = list[Math.min(Math.max(keepIdx, 0), list.length - 1)]; }
    if (f) f.focus();
  }
}
function introCard() {
  var name = h('input', { type: 'text', id: 'lfName', maxlength: '20', value: 'Wren', autocomplete: 'off' });
  var choice = 'blade';
  var opts = [['blade', 'Blade', 'Close swings. Starts with Spinning Reel.'], ['sling', 'Sling', 'Quick stones from range. Starts with Thornseed.'], ['rod', 'Rod', 'Piercing bolts. Starts with Cinder Orb.']];
  var pick = h('div', { class: 'lf-pick', role: 'radiogroup', 'aria-label': 'Starting weapon' }, opts.map(function (o, i) {
    var r = h('input', { type: 'radio', name: 'lfw', value: o[0], checked: i === 0 ? true : null, onchange: function () { choice = o[0]; } });
    return h('label', null, [r, ' ', h('span', null, [h('b', { text: o[1] })]), h('p', { class: 'lf-dim', text: o[2] })]);
  }));
  return h('div', { class: 'lf-card' }, [
    h('div', { class: 'lf-placard' }, [h('div', { class: 'lf-lamp', 'aria-hidden': 'true' }), h('p', { text: 'Under the drowned town of Lowmere, the halls went dark one by one. You carry the last lantern down, floor by floor, to light them again.' })]),
    h('h3', { text: 'Your Lanternbearer' }), h('label', { for: 'lfName', text: 'Name' }), h('div', null, [name]),
    h('h3', { text: 'Pick a weapon' }), pick,
    h('p', null, [h('button', { class: 'lf-go', 'data-k': 'begin', text: 'Light the lantern', onclick: function () { startHero((name.value || 'Wren').trim().slice(0, 20) || 'Wren', choice); } })])
  ]);
}
function startHero(name, wep) {
  save.hero = { name: name };
  save.equip.weapon = makeGear('weapon', 0, 1, wep); save.equip.weapon.name = 'Old ' + WEAPONS[wep].name.toLowerCase();
  save.arts[0] = makeArt(wep === 'blade' ? 'reel' : wep === 'sling' ? 'seed' : 'orb');
  if (lensFits('quick', save.arts[0].art)) save.arts[0].lenses = [makeLens('quick'), null]; else save.bag.push(makeLens('quick'));
  ui.eqNote = 'Welcome, ' + name + '. Your first Art already has a Quick Lens fitted (its cooldown is shorter). Press Descend to start your first run.';
  writeSave(); ui.section = 'hero'; renderCamp();
  var b = ui.root.querySelector('[data-k="descend"]'); if (b) b.focus();
  say('Welcome, ' + name + '. Your first Art already has a Quick Lens fitted. Press Descend to start your first run.');
}
function heroCard() {
  var need = xpToNext(save.level), sel = h('select', { id: 'lfStart', 'aria-label': 'Start on floor' }, save.checkpoints.map(function (f) { return h('option', { value: String(f), text: 'Floor ' + f }); }));
  sel.value = String(save.checkpoints[save.checkpoints.length - 1]);
  var pts = talentPoints() - talentsTaken(), left = TALENTS.length - 1 - talentsTaken();
  return h('div', { class: 'lf-card lf-hero' }, [
    h('div', null, [
      h('div', { style: 'font-size:1.25rem;font-weight:800', text: save.hero.name + ' · Level ' + save.level }),
      save.level < MAX_LEVEL ? h('div', { class: 'lf-bar', role: 'progressbar', 'aria-label': 'Experience', 'aria-valuemin': '0', 'aria-valuemax': String(need), 'aria-valuenow': String(Math.floor(save.xp)) }, [h('i', { style: 'width:' + clamp(save.xp / need * 100, 0, 100) + '%' })]) : null,
      h('div', { class: 'lf-dim', text: (save.level < MAX_LEVEL ? fmt(save.xp) + ' / ' + fmt(need) + ' XP · ' : 'Top level · ') + 'Deepest floor: ' + (save.best || '–') + ' · Bosses beaten: ' + save.stats.bosses + ' · Feats: ' + featCount() + ' of ' + FEATS.length }),
      pts > 0 && left > 0 ? h('p', { style: 'color:#ffcf6b;font-weight:700', text: 'You have ' + Math.min(pts, left) + ' talent point' + (Math.min(pts, left) > 1 ? 's' : '') + ' to spend.' }) : null
    ]),
    h('div', { class: 'lf-row', style: 'justify-content:flex-end' }, [
      save.checkpoints.length > 1 ? h('label', { class: 'lf-dim', for: 'lfStart', text: 'Start on' }) : null, save.checkpoints.length > 1 ? sel : null,
      h('button', { class: 'lf-go', 'data-k': 'descend', text: 'Descend', onclick: function () { startRun(Number(sel.value) || 1); } })
    ])
  ]);
}
function itemCard(it, actions, slotNote) {
  var col = itemColor(it), equipped = save.equip[it.kind];
  var cmp = it.mods && equipped !== it ? itemDiff(it, equipped).slice(0, 4) : [];
  return h('div', { class: 'lf-item', style: 'border-color:' + col }, [
    h('div', null, [h('span', { class: 'lf-tag', style: 'color:' + col }, [itemTag(it), it.tier != null ? h('span', { 'aria-hidden': 'true', text: ' ' + TIERS[it.tier].pips }) : null]), h('span', { class: 'lf-nm', style: 'color:' + col, text: itemName(it) })]),
    it.nw && save.bag.indexOf(it) >= 0 ? h('span', { class: 'lf-new', text: 'New' }) : null,
    h('div', { class: 'lf-dim', style: 'font-size:.875rem', text: (it.kind === 'weapon' ? 'Weapon' : it.kind === 'coat' ? 'Coat' : it.kind === 'charm' ? 'Trinket' : it.kind === 'art' ? 'Art' : 'Lens') + (it.ilvl ? ' · strength ' + it.ilvl : '') + (slotNote ? ' · ' + slotNote : '') }),
    cmp.length ? h('div', { class: 'lf-cmp', text: (equipped ? 'Against yours: ' : 'Against nothing worn: ') + cmp.join(' · ') }) : null,
    h('ul', null, itemLines(it).map(function (l) { return h('li', { text: l }); })),
    actions && actions.length ? h('div', { class: 'lf-row' }, actions) : null
  ]);
}
function dailyCard() {
  var today = dayStr(), tw = TWISTS[dailyTwist(today)], d = save.daily, same = d.day === today, earned = same ? d.paid * 10 + (d.bonus ? 15 : 0) : 0, fl = dailyFloors();
  var back = d.day && today < d.day && dayGap(today, d.day) <= 2;
  return h('div', { class: 'lf-card' }, [h('h3', { style: 'margin-top:0', text: 'Daily lantern' }),
    h('p', null, [h('b', { text: tw.name + ': ' }), tw.text + (dailyTwist(today) === 'dim' && hc() ? ' (No change while High contrast is on.)' : '')]),
    h('p', { class: 'lf-dim', text: 'Three floors (' + fl.join(', ') + '), near your deepest floor (never past floor 33), with the same halls for every hero at that depth today. Up to 45 Glints a day, paid floor by floor. It never changes your deepest floor or checkpoints.' }),
    h('p', { text: back ? 'Your device’s date looks earlier than your last daily, so this one gives no Glints.' : same && d.paid >= 3 && d.bonus ? 'Done for today: you earned all 45 Glints. You can still play it for fun.' : 'Earned today: ' + earned + ' of 45 Glints.' }),
    h('button', { class: 'lf-sm', 'data-k': 'daily', text: same && d.paid >= 3 ? 'Play today’s again' : 'Light today’s lantern', onclick: function () { startRun(null, true); } })]);
}
function weeklyCard() {
  if ((save.best || 0) < 7) return h('div', { class: 'lf-card' }, [h('h3', { style: 'margin-top:0', text: 'Weekly lantern' }), h('p', { class: 'lf-dim', text: 'Reach floor 7 to light the weekly lantern: five floors with two twists, up to 100 Glints a week.' })]);
  var wk = weekStr(), W = save.weekly, same = W.week === wk, tw = weeklyTwists(wk), earned = same ? W.paid * 15 + (W.bonus ? 25 : 0) : 0, fl = weeklyFloors(same && W.start ? W.start : 0);
  var back = W.week && wk < W.week && dayGap(wk, W.week) <= 7;
  function tl(k) { return h('p', null, [h('b', { text: TWISTS[k].name + ': ' }), TWISTS[k].text + (k === 'dim' && hc() ? ' (No change while High contrast is on.)' : '')]); }
  return h('div', { class: 'lf-card' }, [h('h3', { style: 'margin-top:0', text: 'Weekly lantern' }), tl(tw[0]), tl(tw[1]),
    h('p', { class: 'lf-dim', text: 'Five floors (' + fl.join(', ') + '), the same halls for every hero at that depth all week (Monday to Sunday). Up to 100 Glints a week: 15 a floor and 25 more for all five. It never changes your deepest floor or checkpoints.' }),
    h('p', { text: back ? 'Your device’s date looks earlier than your last weekly lantern, so this one gives no Glints.' : same && W.paid >= 5 && W.bonus ? 'Done for this week: you earned all 100 Glints. You can still play it for fun.' : 'Earned this week: ' + earned + ' of 100 Glints.' }),
    h('button', { class: 'lf-sm', 'data-k': 'weekly', text: same && W.paid >= 5 ? 'Play this week’s again' : 'Light this week’s lantern', onclick: function () { startRun(null, 'week'); } })]);
}
function heroSection() {
  var s = computeStats(), wrap = h('div');
  wrap.appendChild(dailyCard()); wrap.appendChild(weeklyCard());
  var rows = [['Life', s.life], ['Focus', s.focus], ['Damage', Math.round(s.dmg[0] * (1 + s.power / 100)) + '–' + Math.round(s.dmg[1] * (1 + s.power / 100))], ['Hits a second', s.rate.toFixed(2)], ['Critical chance', Math.round(s.crit) + '%'], ['Less damage taken', Math.round(s.guard) + '%'], ['Move speed', '+' + Math.round(s.stride) + '%'], ['Life per second', s.mend.toFixed(1)], ['Area size', '+' + Math.round(s.area) + '%'], ['Faster cooldowns', Math.round(s.cdr) + '%'], ['Life per kill', Math.round(s.lok)]];
  if (s.spare) rows.push(['Deep Embers', s.spare + ' (+' + s.spare * 2 + '% damage, +' + s.spare * 5 + ' Life)']);
  wrap.appendChild(h('h3', { text: 'Stats' }));
  wrap.appendChild(h('div', { class: 'lf-stats' }, rows.map(function (r) { return h('div', null, [h('span', { class: 'lf-dim', text: r[0] }), h('b', { text: String(r[1]) })]); })));
  wrap.appendChild(h('h3', { text: 'Equipped' }));
  wrap.appendChild(h('div', { class: 'lf-items' }, ['weapon', 'coat', 'charm'].map(function (slot) {
    var it = save.equip[slot];
    if (!it) return h('div', { class: 'lf-item' }, [h('b', { text: 'No ' + (slot === 'charm' ? 'trinket' : slot) }), h('p', { class: 'lf-dim', text: 'Find one in the halls, then equip it from your bag.' })]);
    return itemCard(it, [h('button', { class: 'lf-sm', 'data-k': 'chg-' + slot, text: 'Change', onclick: function () { ui.section = 'bag'; ui.bagFilter = slot; renderCamp(); } })], 'equipped');
  })));
  wrap.appendChild(h('p', { class: 'lf-dim', text: 'Runs: ' + save.stats.runs + ' · Monsters beaten: ' + fmt(save.stats.kills) + ' · Items found: ' + save.stats.found + ' · Time below: ' + Math.round(save.stats.time / 60) + ' min' }));
  return wrap;
}
function bagSection() {
  var wrap = h('div'), filters = [['all', 'Everything'], ['weapon', 'Weapons'], ['coat', 'Coats'], ['charm', 'Trinkets'], ['skill', 'Arts & Lenses']];
  wrap.appendChild(h('div', { class: 'lf-seg', role: 'group', 'aria-label': 'Show' }, filters.map(function (f) { return h('button', { class: 'lf-sm', 'aria-pressed': ui.bagFilter === f[0] ? 'true' : 'false', 'data-k': 'bf-' + f[0], text: f[1], onclick: function () { ui.bagFilter = f[0]; renderCamp(); } }); })));
  var sorts = [['new', 'Newest'], ['best', 'Best first'], ['kind', 'By kind']];
  wrap.appendChild(h('div', { class: 'lf-seg', role: 'group', 'aria-label': 'Sort' }, sorts.map(function (o) { return h('button', { class: 'lf-sm', 'aria-pressed': save.settings.bagSort === o[0] ? 'true' : 'false', 'data-k': 'bs-' + o[0], text: o[1], onclick: function () { save.settings.bagSort = o[0]; writeSave(); renderCamp(); } }); })));
  var KORD = { weapon: 0, coat: 1, charm: 2, art: 3, lens: 4 };
  var list = save.bag.slice().reverse().filter(function (it) { return ui.bagFilter === 'all' || (ui.bagFilter === 'skill' ? it.kind === 'art' || it.kind === 'lens' : it.kind === ui.bagFilter); });
  if (save.settings.bagSort === 'best') list.sort(function (a, b) { return (b.tier == null ? 1.5 : b.tier) - (a.tier == null ? 1.5 : a.tier) || itemScore(b) - itemScore(a); });   // sorts only what's shown, never the bag itself
  else if (save.settings.bagSort === 'kind') list.sort(function (a, b) { return KORD[a.kind] - KORD[b.kind] || (b.tier || 0) - (a.tier || 0); });
  var newN = save.bag.filter(function (it) { return it.nw; }).length;
  if (newN) wrap.appendChild(h('p', { class: 'lf-dim', text: newN + ' new since you last looked.' }));
  var dims = save.bag.filter(function (it) { return it.tier === 0; }).length, weak = weakerGear(), weakG = weak.reduce(function (t, it) { return t + glintValue(it); }, 0);
  if (weak.length) wrap.appendChild(h('div', { class: 'lf-row' }, [armBtn({ class: 'lf-sm', 'data-k': 'dropweak' }, 'Break down ' + weak.length + ' item' + (weak.length > 1 ? 's' : '') + ' weaker than what you wear (+' + weakG + ' Glints)', 'Press again to break down ' + weak.length + ' weaker item' + (weak.length > 1 ? 's' : ''), function () { var w2 = weakerGear(), g2 = 0; w2.forEach(function (it) { g2 += breakDown(it); }); ui.focusK = 'bf-' + ui.bagFilter; renderCamp(); say(w2.length + ' weaker item' + (w2.length > 1 ? 's' : '') + ' broken down: +' + g2 + ' Glints, ' + save.glints + ' in all.'); })]));
  wrap.appendChild(h('div', { class: 'lf-row' }, [h('p', { class: 'lf-dim', text: save.bag.length + ' of ' + BAG_MAX + ' spaces used.' }), dims ? armBtn({ class: 'lf-sm', 'data-k': 'dropdim' }, 'Break down all Dim items (+' + dims + ' Glints)', 'Press again to break down ' + dims + ' Dim items', function () { var g = 0; save.bag.slice().forEach(function (it) { if (it.tier === 0) g += breakDown(it); }); renderCamp(); say(g + ' Glints gained.'); }) : null]));
  if (!list.length) { wrap.appendChild(h('p', { class: 'lf-dim', text: save.bag.length ? 'Nothing of that kind in your bag.' : 'Your bag is empty. Walk over loot in the halls to pick it up.' })); return wrap; }
  wrap.appendChild(h('div', { class: 'lf-items' }, list.map(function (it) {
    var acts = [];
    if (it.kind === 'weapon' || it.kind === 'coat' || it.kind === 'charm') acts.push(h('button', { class: 'lf-sm', 'data-k': 'eq-' + it.id, text: 'Equip', onclick: function () { equipItem(it); } }));
    if (it.kind === 'art') [0, 1].forEach(function (i) { acts.push(h('button', { class: 'lf-sm', 'data-k': 'art' + i + '-' + it.id, text: 'Use as Art ' + (i + 1), onclick: function () { useArt(it, i); } })); });
    if (it.kind === 'lens') { acts.push(h('button', { class: 'lf-sm', 'data-k': 'lens-' + it.id, text: 'Fit to an Art', onclick: function () { ui.section = 'arts'; renderCamp(); } })); }
    var dropIt = function () { var g = breakDown(it); ui.focusK = 'bf-' + ui.bagFilter; renderCamp(); say(itemName(it) + ' broken down: +' + g + (g === 1 ? ' Glint, ' : ' Glints, ') + save.glints + ' in all.'); }, gl = '+' + glintValue(it) + (glintValue(it) === 1 ? ' Glint' : ' Glints');
    acts.push(it.tier >= 1 || it.kind === 'art' || it.kind === 'lens' ? armBtn({ class: 'lf-sm', 'data-k': 'drop-' + it.id, 'aria-label': 'Break down ' + itemName(it) + ' for ' + glintValue(it) + (glintValue(it) === 1 ? ' Glint' : ' Glints') }, 'Break down (' + gl + ')', 'Press again to break down ' + itemName(it), dropIt) : h('button', { class: 'lf-sm', 'data-k': 'drop-' + it.id, text: 'Break down (' + gl + ')', 'aria-label': 'Break down ' + itemName(it) + ' for ' + glintValue(it) + (glintValue(it) === 1 ? ' Glint' : ' Glints'), onclick: dropIt }));
    return itemCard(it, acts);
  })));
  return wrap;
}
function armBtn(attrs, label, armedLabel, fn) {   // first press asks, second press does it
  var armed = false, b = h('button', attrs);
  b.textContent = label;
  b.addEventListener('click', function () { if (!armed) { armed = true; b.textContent = armedLabel; if (b.getAttribute('aria-label')) b.setAttribute('aria-label', armedLabel); b.classList.add('lf-armed'); say(armedLabel); return; } fn(); });
  return b;
}
function removeFromBag(it) { var i = save.bag.indexOf(it); if (i >= 0) save.bag.splice(i, 1); }
function equipItem(it) {
  var a = computeStats(); swapEquip(it); var b = computeStats();
  function dmg(s) { return Math.round(s.dmg[0] * (1 + s.power / 100)) + '–' + Math.round(s.dmg[1] * (1 + s.power / 100)); }
  var ch = [];   // what changed, in words
  if (Math.round(a.life) !== Math.round(b.life)) ch.push('Life ' + Math.round(a.life) + ' → ' + Math.round(b.life));
  if (dmg(a) !== dmg(b)) ch.push('Damage ' + dmg(a) + ' → ' + dmg(b));
  if (Math.round(a.guard) !== Math.round(b.guard)) ch.push('Less damage taken ' + Math.round(a.guard) + '% → ' + Math.round(b.guard) + '%');
  if (Math.round(a.crit) !== Math.round(b.crit)) ch.push('Critical chance ' + Math.round(a.crit) + '% → ' + Math.round(b.crit) + '%');
  ui.eqNote = 'Equipped ' + itemName(it) + '.' + (ch.length ? ' ' + ch.slice(0, 3).join(' · ') + '.' : '');
  writeSave(); ui.focusK = 'eqdone'; renderCamp(); say(ui.eqNote.replace(/ → /g, ' to ').replace(/ · /g, '. ').replace(/(\d)–(\d)/g, '$1 to $2'));
}
function useArt(it, i) {
  var old = save.arts[i]; removeFromBag(it); delete it.nw;
  it.lenses = it.lenses || [null, null];
  if (old) { it.lenses = old.lenses || [null, null]; old.lenses = [null, null]; save.bag.push(old); }   // lenses stay in the slot
  save.arts[i] = it; writeSave(); say(ARTS[it.art].name + ' is now Art ' + (i + 1) + '.'); renderCamp();
}
function artsSection() {
  var wrap = h('div'), s = computeStats(), lensesInBag = save.bag.filter(function (it) { return it.kind === 'lens'; }), artsInBag = save.bag.filter(function (it) { return it.kind === 'art'; });
  if (!R) ST = s;   // during a run the run's own numbers stay
  wrap.appendChild(h('p', { class: 'lf-dim', text: 'You carry two Arts. Each has two slots for Lenses, which change how the Art works. Most Lenses suit every Art; a few only suit some.' }));
  [0, 1].forEach(function (i) {
    var a = save.arts[i], box = h('div', { class: 'lf-card lf-art' });
    box.appendChild(h('h3', { style: 'margin-top:0', text: 'Art ' + (i + 1) + (padState() ? (i ? ' (Y button)' : ' (X button)') : input.kind === 'key' ? (i ? ' (L key)' : ' (K key)') : '') }));
    if (!a) { box.appendChild(h('p', { class: 'lf-dim', text: artsInBag.length ? 'Empty. Pick an Art from your bag below.' : 'Empty. Arts drop from bosses and glowing monsters.' })); }
    else {
      var info = artInfo(i);
      box.appendChild(h('div', null, [h('span', { class: 'lf-tag', style: 'color:#9fd8ff', text: 'Art' }), h('b', { text: ARTS[a.art].name })]));
      box.appendChild(h('p', { class: 'lf-dim', text: ARTS[a.art].desc + ' Costs ' + info.cost + ' Focus. Cooldown ' + info.cd.toFixed(1) + ' s. ' + lensesFor(a.art) }));
      [0, 1].forEach(function (j) {
        var L = a.lenses[j], sock = h('div', { class: 'lf-sock' });
        if (L) {
          var fits = lensFits(L.lens, a.art);
          sock.appendChild(h('span', null, [h('b', { style: 'color:#ffb4a8', text: LENSES[L.lens].name }), ' – ' + LENSES[L.lens].desc + ' ', fits ? null : h('span', { class: 'lf-warn', text: '(doesn’t suit this Art)' })]));
          sock.appendChild(h('button', { class: 'lf-sm', 'data-k': 'unlens-' + i + j, text: 'Take out', 'aria-label': 'Take ' + LENSES[L.lens].name + ' out of slot ' + (j + 1), onclick: function () { if (save.bag.length >= BAG_MAX) { saveNote = 'Your bag is full. Discard something first.'; renderCamp(); return; } a.lenses[j] = null; save.bag.push(L); writeSave(); renderCamp(); } }));
        } else {
          sock.appendChild(h('span', { class: 'lf-dim', text: 'Lens slot ' + (j + 1) + ': empty.' }));
          lensesInBag.forEach(function (Lb) {
            var fits = lensFits(Lb.lens, a.art);
            sock.appendChild(h('button', { class: 'lf-sm', 'data-k': 'putlens-' + i + j + '-' + Lb.id, disabled: fits ? null : true, title: fits ? null : 'Doesn’t suit this Art', text: (fits ? 'Add ' : '') + LENSES[Lb.lens].name + (fits ? '' : ' (doesn’t suit it)'),
              onclick: function () { removeFromBag(Lb); a.lenses[j] = Lb; writeSave(); say(LENSES[Lb.lens].name + ' added to ' + ARTS[a.art].name + '.'); renderCamp(); } }));
          });
        }
        box.appendChild(sock);
      });
    }
    wrap.appendChild(box);
  });
  if (artsInBag.length) { wrap.appendChild(h('h3', { text: 'Arts in your bag' })); wrap.appendChild(h('div', { class: 'lf-items' }, artsInBag.map(function (it) { return itemCard(it, [0, 1].map(function (i) { return h('button', { class: 'lf-sm', 'data-k': 'art' + i + '-' + it.id, text: 'Use as Art ' + (i + 1), onclick: function () { useArt(it, i); } }); })); }))); }
  if (!lensesInBag.length) wrap.appendChild(h('p', { class: 'lf-dim', text: 'No spare Lenses. They drop from glowing monsters and bosses.' }));
  return wrap;
}
function talentSection() {
  var wrap = h('div'), pts = talentPoints() - talentsTaken(), left = TALENTS.length - 1 - talentsTaken();
  wrap.appendChild(h('p', { text: left <= 0 ? 'Every talent is taken. Each extra level now adds Deep Embers (+2% damage and +5 Life).' : pts > 0 ? 'Points to spend: ' + Math.min(pts, left) + '. Pick a talent next to one you have.' : 'You get a talent point each level.' }));
  var cols = [['Iron', 'i', 'Toughness'], ['Wind', 'w', 'Speed'], ['Ember', 'e', 'Damage and Arts']];
  var heart = TALENT_BY.heart;
  wrap.appendChild(h('div', { class: 'lf-card', style: 'text-align:center' }, [h('b', { text: '◆ ' + heart.name }), h('div', { class: 'lf-dim', text: heart.text })]));
  wrap.appendChild(h('div', { class: 'lf-tal' }, cols.map(function (c) {
    var col = h('div', { class: 'lf-col', role: 'group', 'aria-label': c[0] + ' path: ' + c[2] }, [h('h4', { text: c[0] + ' · ' + c[2] })]);
    TALENTS.filter(function (t) { return t.id[0] === c[1]; }).forEach(function (t, idx) {
      var on = !!save.talents[t.id], can = canTake(t.id), back = canRefund(t.id);
      if (idx) col.appendChild(h('div', { class: 'lf-link' + (on ? ' on' : ''), 'aria-hidden': 'true' }));
      col.appendChild(h('button', { class: 'lf-tn' + (on ? ' on' : '') + (can ? ' can' : '') + (t.cap ? ' cap' : ''), 'data-k': 'tal-' + t.id, 'aria-pressed': on ? 'true' : 'false',
        'aria-label': t.name + ': ' + t.text + '. ' + (on ? 'Taken' + (back ? ', press to give back' : '') : can ? 'Press to take' : 'Locked'), disabled: !on && !can ? true : null,
        onclick: function () { if (on) { if (back) { delete save.talents[t.id]; writeSave(); renderCamp(); } } else if (canTake(t.id)) { save.talents[t.id] = 1; writeSave(); say(t.name + ' taken.'); renderCamp(); } } },
        [h('b', { text: t.name }), t.text, on ? h('div', { class: 'lf-dim', text: back ? 'Taken · press to give back' : 'Taken' }) : null]));
    });
    return col;
  })));
  if (talentsTaken()) wrap.appendChild(h('p', null, [armBtn({ class: 'lf-sm', 'data-k': 'talreset' }, 'Give back all talents', 'Press again to give back every talent (free)', function () { save.talents = { heart: 1 }; writeSave(); renderCamp(); say('All talents given back.'); })]));
  return wrap;
}
function toggle(key, label, note) {
  var id = 'lfs-' + key;
  return h('label', { class: 'lf-tg', for: id }, [h('input', { type: 'checkbox', id: id, 'data-k': id, checked: save.settings[key] ? true : null, onchange: function (e) { save.settings[key] = e.target.checked; if (key === 'sound' || key === 'music') audioUnlock(); writeSave(); renderCamp(); } }), h('span', null, [label, note ? h('span', { class: 'lf-dim', text: ' – ' + note }) : null])]);
}
function journalSection() {
  var J = save.journal, wrap = h('div');
  wrap.appendChild(h('p', { class: 'lf-dim', text: 'What you’ve met and found so far.' }));
  wrap.appendChild(h('h3', { text: 'Feats (' + featCount() + ' of ' + FEATS.length + ')' }));
  FEATS.forEach(function (f) { var done = !!save.feats[f.id];
    wrap.appendChild(h('div', { class: 'lf-sock' }, [h('span', null, [h('b', { text: (done ? 'Done · ' : '') + f.name }), ' · ' + f.g + ' Glints', h('br'), h('span', { class: 'lf-dim', text: f.how })])])); });
  wrap.appendChild(h('h3', { text: 'Deepest floor' }));
  wrap.appendChild(h('p', { text: ['blade', 'sling', 'rod'].map(function (w) { return WEAPONS[w].name + ': ' + (J.deepest[w] || '–'); }).join(' · ') }));
  function recLine(k) {   // best times for this guardian on the current difficulty, deepest floors first
    var cur = save.settings.diff, ds = [cur].concat(Object.keys(DIFF).filter(function (d) { return d !== cur; })), parts = [];
    ds.forEach(function (dk) { var out = Object.keys(J.fast).map(Number).filter(function (fl) { return bossFor(fl) === k && J.fast[fl][dk]; }).sort(function (a, b) { return b - a; }).slice(0, 3);
      if (out.length) parts.push(DIFF[dk].label + ': ' + out.map(function (fl) { return 'floor ' + fl + ' in ' + fmtT(J.fast[fl][dk]); }).join(', ')); });
    return parts.length ? h('span', { text: ' · best times, ' + parts.join('; ') }) : null;
  }
  function list(title, keys) {
    wrap.appendChild(h('h3', { text: title }));
    keys.forEach(function (k) {
      var seen = J.seen[k], beat = J.beaten[k] || 0;
      wrap.appendChild(h('div', { class: 'lf-sock' }, [h('span', null, seen ? [h('b', { text: ENEMY[k].name }), ' · beaten ' + beat + (beat === 1 ? ' time' : ' times'), ENEMY[k].boss ? recLine(k) : null, h('br'), h('span', { class: 'lf-dim', text: ABOUT[k] })] : [h('b', { text: 'Not found yet' }), ENEMY[k].boss ? h('span', { class: 'lf-dim', text: ' · ' + ABOUT[k].split('.')[0] }) : null])]));
    });
  }
  list('Monsters', ENEMY_KEYS.filter(function (k) { return !ENEMY[k].boss; }));
  list('Guardians', ['mire', 'warden', 'bell', 'eel', 'snuffer', 'bellows', 'wright', 'astro', 'pilgrim', 'tide']);
  wrap.appendChild(h('h3', { text: 'Fabled items (' + Object.keys(J.fabled).length + ' of ' + FABLED.length + ')' }));
  FABLED.forEach(function (f) {
    wrap.appendChild(h('div', { class: 'lf-sock' }, [h('span', null, J.fabled[f.id] ? [h('b', { style: 'color:' + TIERS[3].col, text: f.name }), h('br'), h('span', { class: 'lf-dim', text: f.fx })] : [h('b', { text: 'Not found yet' }), h('span', { class: 'lf-dim', text: ' · a ' + (f.slot === 'weapon' ? WEAPONS[f.base].name.toLowerCase() : f.slot === 'charm' ? 'trinket' : f.slot) })])]));
  });
  return wrap;
}
function kilnSection() {
  var wrap = h('div');
  wrap.appendChild(h('div', { class: 'lf-card' }, [h('b', { text: 'Glints: ' + fmt(save.glints) }),
    h('p', { class: 'lf-dim', text: 'Break down items you don’t need (in the Bag) to get Glints, then spend them here to improve gear and rank up your Arts.' })]));
  var gear = ['weapon', 'coat', 'charm'].map(function (sl) { return save.equip[sl]; }).filter(Boolean).concat(save.bag.filter(function (it) { return it.mods; }));
  var sel = gear.filter(function (it) { return it.id === ui.kilnId; })[0];
  wrap.appendChild(h('h3', { text: 'Improve an item' }));
  if (!gear.length) wrap.appendChild(h('p', { class: 'lf-dim', text: 'You have no gear yet.' }));
  wrap.appendChild(h('div', { class: 'lf-seg', role: 'group', 'aria-label': 'Choose an item' }, gear.map(function (it) {
    var worn = save.equip[it.kind] === it;
    return h('button', { class: 'lf-sm', 'aria-pressed': it === sel ? 'true' : 'false', 'data-k': 'kpick-' + it.id, style: it === sel ? null : 'color:' + itemColor(it), text: TIERS[it.tier].pips + ' ' + itemName(it) + (worn ? ' (worn)' : ''), 'aria-label': itemTag(it) + ' ' + itemName(it) + (worn ? ', worn' : ''), onclick: function () { ui.kilnId = it.id; renderCamp(); } });
  })));
  if (sel) {
    var acts = [], c;
    function act(key, label, cost, fn, what) {
      var ok = save.glints >= cost;
      acts.push(h('button', { class: 'lf-sm', 'data-k': key, 'aria-disabled': ok ? null : 'true', text: label + ' (' + cost + ' Glints' + (ok ? '' : ', need ' + (cost - save.glints) + ' more') + ')', 'aria-label': label + ', costs ' + cost + ' Glints' + (ok ? '' : ', you need ' + (cost - save.glints) + ' more'),
        onclick: function () { if (save.glints < cost) { say('You need ' + (cost - save.glints) + ' more Glints.'); return; } if (fn()) { ui.focusK = 'kpick-' + sel.id; say((typeof what === 'function' ? what() : what) + ' ' + save.glints + ' Glints left.'); renderCamp(); } } }));
    }
    function modText(m) { return MODS[m[0]].fmt.replace('{v}', m[1]); }
    if (!sel.fabled && (c = brightenCost(sel))) brightenOffer(sel).forEach(function (k) { act('kb-' + sel.id + '-' + k, 'Brighten to ' + TIERS[sel.tier + 1].name + ', adding ' + MODS[k].label, c, function () { return brighten(sel, k); }, function () { return itemName(sel) + ' is now ' + TIERS[sel.tier].name + ' with ' + modText(sel.mods[sel.mods.length - 1]) + '.'; }); });
    if (!sel.fabled) sel.mods.forEach(function (m, i) { act('kr-' + sel.id + '-' + i, 'Re-roll “' + modText(m) + '”', rerollCost(sel), function () { return reroll(sel, i); }, function () { return 'New bonus: ' + modText(sel.mods[i]) + '.'; }); });
    var to = Math.min(99, save.best);
    if (to > sel.ilvl) act('ks-' + sel.id, 'Stoke to strength ' + to, stokeCost(sel, to), function () { return stoke(sel); }, itemName(sel) + ' is now strength ' + to + '.');
    wrap.appendChild(itemCard(sel, acts, save.equip[sel.kind] === sel ? 'worn' : null));
    if (!acts.length) wrap.appendChild(h('p', { class: 'lf-dim', text: 'Nothing more the Kiln can do for this item right now. Stoking needs a deeper floor than its strength.' }));
    if (sel.fabled) wrap.appendChild(h('p', { class: 'lf-dim', text: 'Fabled items can be stoked, but not brightened or re-rolled.' }));
  } else if (gear.length) wrap.appendChild(h('p', { class: 'lf-dim', text: 'Pick an item above.' }));
  wrap.appendChild(h('h3', { text: 'Rank up your Arts' }));
  var owned = {}; save.arts.concat(save.bag).forEach(function (a) { if (a && a.kind === 'art') owned[a.art] = 1; });
  var ids = Object.keys(owned);
  if (!ids.length) wrap.appendChild(h('p', { class: 'lf-dim', text: 'You have no Arts yet.' }));
  ids.forEach(function (id) {
    var r = save.artRanks[id] || 0, cost = RANK_COST[r];
    wrap.appendChild(h('div', { class: 'lf-sock' }, [h('span', null, [h('b', { text: ARTS[id].name }), ' · rank ' + r + ' of 5' + (r ? ' (+' + r * 12 + '% damage, −' + r * 5 + '% Focus)' : '')]),
      r < 5 ? h('button', { class: 'lf-sm', 'data-k': 'rank-' + id, 'aria-disabled': save.glints >= cost ? null : 'true', text: 'Rank up (' + cost + ' Glints' + (save.glints >= cost ? '' : ', need ' + (cost - save.glints) + ' more') + ')', 'aria-label': 'Rank up ' + ARTS[id].name + ' to rank ' + (r + 1) + ', costs ' + cost + ' Glints' + (save.glints >= cost ? '' : ', you need ' + (cost - save.glints) + ' more'),
        onclick: function () { if (save.glints < cost) { say('You need ' + (cost - save.glints) + ' more Glints.'); return; } if (rankUp(id)) { ui.focusK = r + 1 < 5 ? 'rank-' + id : 'sec-kiln'; say(ARTS[id].name + ' is now rank ' + (r + 1) + '. ' + save.glints + ' Glints left.'); renderCamp(); } } }) : h('span', { class: 'lf-dim', text: 'Top rank' })]));
  });
  return wrap;
}
/* ----- save codes: move the game between devices ----- */
function hashStr(t) { var x = 2166136261; for (var i = 0; i < t.length; i++) { x ^= t.charCodeAt(i); x = Math.imul(x, 16777619) >>> 0; } return x.toString(36); }
function makeCode() { var j = JSON.stringify(save), b = btoa(unescape(encodeURIComponent(j))); return 'LF1.' + b + '.' + hashStr(j); }
function readCode(text) {   // returns { save } or { error }
  text = String(text || '').replace(/\s+/g, '');
  if (!text) return { error: 'Paste a save code first.' };
  if (text.length > 300000) return { error: 'That code is too long to be a Lanternfall save.' };
  var parts = text.split('.'); if (parts.length !== 3 || parts[0] !== 'LF1') return { error: 'That isn’t a Lanternfall save code. It should start with LF1.' };
  var j; try { j = decodeURIComponent(escape(atob(parts[1]))); } catch (e) { return { error: 'The code looks cut short or changed. Copy it again in full.' }; }
  if (hashStr(j) !== parts[2]) return { error: 'The code doesn’t check out (part of it may be missing). Copy it again in full.' };
  var obj; try { obj = JSON.parse(j); } catch (e) { return { error: 'The code couldn’t be read.' }; }
  var c = cleanSave(obj); if (!c || !c.hero) return { error: 'The code doesn’t hold a hero.' };
  return { save: c };
}
function loadFromCode(c) {
  var raw; try { raw = localStorage.getItem(KEY); localStorage.setItem(KEY_BACKUP, raw || JSON.stringify(newSave())); } catch (e) { saveNote = 'Couldn’t keep a copy of your current game save, so nothing was changed.'; return false; }
  ui.eqNote = ''; save = c; save.nextId = Math.max(save.nextId, 1); if (!writeSave()) return false;
  saveNote = ''; ui.codeUndo = true; return true;
}
function undoLoad() {
  var raw; try { raw = localStorage.getItem(KEY_BACKUP); } catch (e) {} if (!raw) return false;
  var c = null; try { c = cleanSave(JSON.parse(raw)); } catch (e) {} if (!c) return false;
  save = c; writeSave(); try { localStorage.removeItem(KEY_BACKUP); } catch (e) {} ui.codeUndo = false; return true;
}
function codeCard() {
  var box = h('div', { class: 'lf-card' }, [h('h3', { style: 'margin-top:0', text: 'Move your game to another device' }),
    h('p', { class: 'lf-dim', text: 'A save code holds your hero, gear and talents as text. Copy it here, then load it on your other phone, iPad or computer.' })]);
  var out = h('textarea', { readonly: true, rows: '3', 'aria-label': 'Your save code', class: 'lf-code', hidden: true });
  var copyMsg = h('span', { class: 'lf-dim', role: 'status' });
  box.appendChild(h('div', { class: 'lf-row' }, [h('button', { class: 'lf-sm', 'data-k': 'showcode', text: 'Show my save code', onclick: function () { out.hidden = false; out.value = makeCode(); out.focus(); out.select(); } }),
    h('button', { class: 'lf-sm', 'data-k': 'copycode', text: 'Copy it', onclick: function () { out.hidden = false; out.value = makeCode(); try { navigator.clipboard.writeText(out.value).then(function () { copyMsg.textContent = 'Copied.'; }, function () { out.select(); copyMsg.textContent = 'Select the text and copy it.'; }); } catch (e) { out.select(); copyMsg.textContent = 'Select the text and copy it.'; } } }), copyMsg]));
  box.appendChild(out);
  var inp = h('textarea', { rows: '3', id: 'lfCodeIn', class: 'lf-code', 'aria-label': 'Paste a save code', placeholder: 'Paste a save code (starts with LF1.)' });
  var msg = h('p', { role: 'status', class: 'lf-dim' }), act = h('div', { class: 'lf-row' });
  box.appendChild(h('h3', { text: 'Load a save code' })); box.appendChild(inp);
  box.appendChild(h('div', { class: 'lf-row' }, [h('button', { class: 'lf-sm', 'data-k': 'checkcode', text: 'Check the code', onclick: function () {
    act.innerHTML = ''; var r = readCode(inp.value);
    if (r.error) { msg.textContent = r.error; return; }
    var c = r.save; msg.textContent = 'This code holds ' + c.hero.name + ', level ' + c.level + ', deepest floor ' + (c.best || 0) + ', ' + c.bag.length + ' items in the bag. Loading it replaces the game save on this device (your leveling progress isn’t touched).';
    act.appendChild(armBtn({ class: 'lf-sm', 'data-k': 'loadcode' }, 'Replace this device’s game save', 'Press again to replace it', function () { if (loadFromCode(c)) { ui.section = 'hero'; renderCamp(); say('Save code loaded. You can undo this in Settings.'); } else renderCamp(); }));
  } })]));
  box.appendChild(msg); box.appendChild(act);
  var hasCopy = false; try { hasCopy = !!localStorage.getItem(KEY_BACKUP); } catch (e) {}
  if (ui.codeUndo || hasCopy) box.appendChild(h('p', null, [h('button', { class: 'lf-sm', 'data-k': 'undocode', text: 'Undo the last loaded code', onclick: function () { if (undoLoad()) { renderCamp(); say('Your earlier game save is back.'); } } })]));
  return box;
}
function settingsSection() {
  var wrap = h('div', { class: 'lf-card' });
  wrap.appendChild(h('h3', { style: 'margin-top:0', text: 'Sound' }));
  wrap.appendChild(toggle('sound', 'Sound effects')); wrap.appendChild(toggle('music', 'Music', 'a soft tune and a low hum')); wrap.appendChild(toggle('tips', 'First-time tips', 'short hints the first time something happens'));
  wrap.appendChild(h('p', null, [h('button', { class: 'lf-sm', 'data-k': 'retips', text: 'Show the tips again', onclick: function () { save.tips = {}; save.settings.tips = true; writeSave(); renderCamp(); say('Tips will show again.'); } })]));
  wrap.appendChild(h('label', { class: 'lf-tg', for: 'lfVol' }, ['Volume ', h('input', { type: 'range', id: 'lfVol', min: '0', max: '1', step: '0.1', value: String(save.settings.vol), 'data-k': 'lfVol', onchange: function (e) { save.settings.vol = Number(e.target.value); if (master) master.gain.value = 0.35 * save.settings.vol; writeSave(); } })]));
  wrap.appendChild(h('h3', { text: 'Playing' }));
  wrap.appendChild(toggle('auto', 'Auto-attack', 'hit the nearest monster when it’s in reach'));
  wrap.appendChild(toggle('lefty', 'Left-handed touch controls', 'buttons on the left, stick on the right'));
  wrap.appendChild(toggle('nums', 'Damage numbers'));
  wrap.appendChild(h('div', null, [h('b', { text: 'On-screen buttons' }), h('div', { role: 'radiogroup', 'aria-label': 'On-screen buttons', 'aria-describedby': 'lfTouchNote', class: 'lf-row' }, [['auto', 'Automatic'], ['on', 'Always show'], ['off', 'Never show']].map(function (o) {
    return h('label', { class: 'lf-tg' }, [h('input', { type: 'radio', name: 'lftouch', value: o[0], 'data-k': 'touch-' + o[0], checked: save.settings.touch === o[0] ? true : null, onchange: function () { save.settings.touch = o[0]; writeSave(); } }), o[1]]);
  })), h('p', { class: 'lf-dim', id: 'lfTouchNote', text: 'Automatic shows the stick and buttons on a touch screen and hides them while you use a controller or keyboard; touching the screen brings them back. Choose Never show only if you play with a controller or keyboard.' })]));
  var diff = h('div', { role: 'radiogroup', 'aria-label': 'Difficulty', class: 'lf-row' }, ['gentle', 'normal', 'hard'].map(function (d) {
    return h('label', { class: 'lf-tg' }, [h('input', { type: 'radio', name: 'lfdiff', value: d, 'data-k': 'diff-' + d, checked: save.settings.diff === d ? true : null, onchange: function () { save.settings.diff = d; writeSave(); } }), DIFF[d].label]);
  }));
  wrap.appendChild(h('div', null, [h('b', { text: 'Difficulty' }), diff, h('p', { class: 'lf-dim', text: 'Gentle: monsters hit softer and have less Life. Hard: the other way round.' })]));
  wrap.appendChild(h('h3', { text: 'Seeing and comfort' }));
  wrap.appendChild(toggle('shake', 'Screen shake'));
  wrap.appendChild(toggle('calm', 'Calm effects', 'no shaking, blinking or bobbing, fewer sparks. Also on when your device asks for reduced motion.'));
  wrap.appendChild(toggle('hc', 'High contrast', 'lighter dark and white outlines'));
  var outer = h('div'); outer.appendChild(wrap); outer.appendChild(codeCard());
  wrap.appendChild(h('h3', { text: 'Game save' }));
  wrap.appendChild(h('p', { class: 'lf-dim', text: 'Lanternfall keeps its own save in this browser. It isn’t part of your leveling backups or sync codes, and deleting it never touches your leveling progress.' }));
  var del = armBtn({ class: 'lf-sm', 'data-k': 'delsave', style: 'border-color:#e0685a;color:#ffb4a8' }, 'Delete game save', 'Press again to delete your hero and items', function () { deleteSave(); ui.section = 'hero'; renderCamp(); say('Game save deleted.'); });
  wrap.appendChild(del);
  return outer;
}
function helpSection() {
  return h('div', { class: 'lf-card' }, [
    h('h3', { style: 'margin-top:0', text: 'The goal' }),
    h('p', { text: 'Go down floor by floor. Beat every wave to relight the hall, pick a blessing for the rest of the run, then step on the glowing stairs. A guardian waits every fifth floor; beat it and you can start later runs below it.' }),
    h('p', { text: 'When you fall, the run ends but you keep your levels and every item you picked up. Empty gear and Art slots are filled from your bag for you. If you fall at a guardian you’ve already reached, the summary lets you try it again, keeping your blessings.' }),
    h('h3', { text: 'Talents and Feats' }),
    h('p', { text: 'Each new level gives a talent point. Spend it in Talents on a talent next to one you have. Feats are 16 one-time goals, listed in the Journal, that each pay Glints when you first reach them.' }),
    h('h3', { text: 'Daily lantern' }),
    h('p', { text: 'Each day there is a daily lantern: three floors near your deepest floor (never past floor 33), with a twist that changes every day. The first time you light them each day they pay up to 45 Glints (10 a floor, plus 15 for all three). Daily runs never change your deepest floor.' }),
    h('h3', { text: 'Weekly lantern' }),
    h('p', { text: 'From floor 7, a weekly lantern gives five floors with two twists at once, the same all week (Monday to Sunday). The first time you light each floor that week it pays 15 Glints, plus 25 more for all five: up to 100 a week.' }),
    h('h3', { text: 'Touch' }),
    h('p', { text: 'Drag anywhere on the left side to move. The big button attacks (auto-attack can do this for you), the two round Art buttons use your Arts, Dash makes you briefly untouchable, and Tonic heals.' }),
    h('h3', { text: 'Xbox controller' }),
    h('p', { text: 'Left stick moves, right stick aims (or it aims for you). A attacks, X and Y use Arts, B dashes, RB drinks a Tonic, Menu pauses. In camp, the D-pad moves between buttons and A presses them.' }),
    h('h3', { text: 'Keyboard' }),
    h('p', { text: 'WASD or arrows move. Space or J attacks, K and L use Arts, Shift dashes, Q drinks a Tonic, Esc pauses. A mouse aims.' }),
    h('h3', { text: 'Loot' }),
    h('p', { text: 'Items come in four kinds of glow, shown by word and dots, not only colour: Dim ● (plain), Bright ●● (one bonus), Radiant ●●● (two or three bonuses) and Fabled ★ (a named item with a special effect). Arts are round, Lenses are oval.' }),
    h('h3', { text: 'Glints and the Kiln' }),
    h('p', { text: 'Break down items you don’t need (in the Bag) to get Glints. When you have some, a button in the Bag (“Break down … weaker than what you wear”) breaks down every piece of gear that is worse than what you wear and better at nothing. Fabled items are never included. At the Kiln you can spend them to brighten an item (adds a bonus), re-roll one bonus, stoke an item up to your deepest floor, or rank up an Art (stronger and cheaper). When your bag is nearly full, plain items you walk over turn into a Glint instead.' }),
    h('h3', { text: 'During a run' }),
    h('p', { text: 'Once a floor is lit, the pause menu lets you swap gear, with each choice compared to what you wear. Some lit floors open a chest, and every guardian floor does. Dashed shapes always show where an attack will land (deep down, an Ashdigger’s circle shows where it will burst out of the floor). Some floors have a wayside lamp: walk onto it for a 20-second boon, written under its flame. When only a few monsters are left, arrows at the screen edge point to them.' }),
    h('h3', { text: 'Journal and save codes' }),
    h('p', { text: 'The Journal keeps every monster, guardian and Fabled item you’ve met, and your best time against each guardian on each floor and difficulty. To move your game to another device, use “Move your game to another device” in Settings. It only moves the game, never your leveling progress.' }),
    h('h3', { text: 'Screen readers' }),
    h('p', { text: 'The menus work with a screen reader, and the game announces floors, level-ups and finds. The fighting itself needs to be seen.' })
  ]);
}

/* ----- the run screen ----- */
function buildRunScreen() {
  var el = h('div', { class: 'lf-run lf', role: 'application', 'aria-label': 'Lanternfall run. Escape pauses.', tabindex: '-1' });
  cv = h('canvas', { 'aria-hidden': 'true' }); el.appendChild(cv); cx = cv.getContext('2d');
  var life = h('div', { class: 'lf-b' }, [h('i'), h('span')]), fo = h('div', { class: 'lf-b fo' }, [h('i'), h('span')]), xp = h('div', { class: 'lf-b xp' }, [h('i')]);
  var mid = h('div', { class: 'lf-mid' }), pause = h('button', { class: 'lf-pausebtn', 'aria-label': 'Pause', text: 'II', onclick: function () { pauseRun('menu'); } });
  el.appendChild(h('div', { class: 'lf-hud' }, [h('div', { class: 'lf-bars' }, [life, fo, xp]), mid, pause]));
  var bossName = h('div'), bossBar = h('div', { class: 'lf-b' }, [h('i')]), boss = h('div', { class: 'lf-boss', hidden: true }, [bossName, bossBar]); el.appendChild(boss);
  var ban = h('div', { class: 'lf-banner', 'aria-hidden': 'true' }); el.appendChild(ban);
  // touch controls
  var knob = h('div', { class: 'lf-knob lf-rest' }, [h('i')]), stick = h('div', { class: 'lf-stick', 'aria-hidden': 'true' }, [knob]);
  function cb(cls, label, key, edge) {
    var b = h('button', { class: 'lf-cb lf-' + cls, 'aria-label': label }, [h('div', { class: 'lf-cd' }), h('span', { text: label })]);
    b.addEventListener('pointerdown', function (e) { e.preventDefault(); audioUnlock(); input.kind = 'touch'; try { b.setPointerCapture(e.pointerId); } catch (x) {} input.btn[key] = true; if (edge) input.btn[key + 'Edge'] = true; b.classList.add('lf-held'); setKind(); });
    var up = function () { input.btn[key] = false; b.classList.remove('lf-held'); };
    b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up); b.addEventListener('lostpointercapture', up);
    b.addEventListener('click', function (e) { if (e.detail === 0) { input.btn[key + 'Edge'] = edge; if (!edge) { input.edge[key] = true; } } });   // keyboard "click" on a focused button
    return b;
  }
  var bAtk = cb('big b-atk', 'Attack', 'attack'), bA1 = cb('mid b-a1', 'Art 1', 'art1'), bA2 = cb('mid b-a2', 'Art 2', 'art2'), bDash = cb('sm2 b-dash', 'Dash', 'dash', true), bTon = cb('sm2 b-ton', 'Tonic', 'tonic', true);
  var btns = h('div', { class: 'lf-btns' }, [bTon, bA2, bDash, bA1, bAtk]);
  var ctl = h('div', { class: 'lf-ctl' }, [stick, h('div', { class: 'lf-hint', text: 'Drag here to move' }), btns]);
  el.appendChild(ctl);
  el.appendChild(h('div', { class: 'lf-padhelp', text: 'A attack · X/Y Arts · B dash · RB tonic · Menu pause   |   Keys: WASD · Space · K/L · Shift · Q · Esc' }));
  var live = h('div', { class: 'lf-sr', role: 'status', 'aria-live': 'polite' }); el.appendChild(live);
  // stick handling
  stick.addEventListener('pointerdown', function (e) {
    if (input.stick && input.stick.on) return;   // a second finger can't steal the stick
    e.preventDefault(); audioUnlock(); input.kind = 'touch'; setKind();
    var r = stick.getBoundingClientRect(); try { stick.setPointerCapture(e.pointerId); } catch (x) {}
    input.stick = { id: e.pointerId, ox: e.clientX, oy: e.clientY, dx: 0, dy: 0, on: true };
    knob.classList.remove('lf-rest'); knob.style.display = 'block'; knob.style.left = (e.clientX - r.left) + 'px'; knob.style.top = (e.clientY - r.top) + 'px'; knob.firstChild.style.transform = '';
  });
  stick.addEventListener('pointermove', function (e) {
    var s = input.stick; if (!s || s.id !== e.pointerId) return;
    var dx = e.clientX - s.ox, dy = e.clientY - s.oy, d = len(dx, dy), m = 56;
    if (d > m) { dx = dx / d * m; dy = dy / d * m; }
    s.dx = dx / m; s.dy = dy / m; if (len(s.dx, s.dy) < 0.15) { s.dx = 0; s.dy = 0; }
    knob.firstChild.style.transform = 'translate(' + dx + 'px,' + dy + 'px)';
  });
  function stickEnd(e) { if (input.stick && input.stick.id === e.pointerId) { input.stick = null; restKnob(); } }
  stick.addEventListener('pointerup', stickEnd); stick.addEventListener('pointercancel', stickEnd); stick.addEventListener('lostpointercapture', stickEnd);
  // mouse aims on a computer
  cv.addEventListener('pointermove', function (e) { if (e.pointerType !== 'mouse' || !R) return; var r = cv.getBoundingClientRect(), w = screenToWorld(e.clientX - r.left, e.clientY - r.top); input.mouse = { x: w.x, y: w.y, down: input.mouse && input.mouse.down }; });
  cv.addEventListener('pointerdown', function (e) { if (e.pointerType !== 'mouse') return; audioUnlock(); input.kind = 'key'; setKind(); var r = cv.getBoundingClientRect(), w = screenToWorld(e.clientX - r.left, e.clientY - r.top); input.mouse = { x: w.x, y: w.y, down: e.button === 0 }; if (e.button === 2) input.edge.art1 = true; });
  cv.addEventListener('pointerup', function (e) { if (input.mouse) input.mouse.down = false; });
  cv.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  el.addEventListener('pointerdown', function (e) { if (e.pointerType === 'touch' && save.settings.touch !== 'off' && input.kind !== 'touch') { input.kind = 'touch'; setKind(); } }, true);
  var tipEl = h('div', { class: 'lf-tip', 'aria-hidden': 'true', hidden: true }); el.appendChild(tipEl);
  ui.run = { el: el, tipEl: tipEl, life: life, fo: fo, xp: xp, mid: mid, boss: boss, bossName: bossName, bossBar: bossBar, ban: ban, live: live, bAtk: bAtk, bA1: bA1, bA2: bA2, bDash: bDash, bTon: bTon, knob: knob, last: {} };
  return el;
}
var ART_SHORT = { orb: 'Orb', reel: 'Reel', rime: 'Ring', lunge: 'Lunge', wisps: 'Wisps', seed: 'Seed' };
function setKind() {
  if (!ui.run) return; var el = ui.run.el;
  var k = input.kind, t = save.settings.touch; if (t === 'on') k = 'touch'; else if (t === 'off' && k === 'touch') k = 'key';
  el.classList.toggle('lf-pad', k === 'pad'); el.classList.toggle('lf-key', k === 'key');
}
function setText(el, key, txt) { var L = ui.run.last; if (L[key] !== txt) { L[key] = txt; el.textContent = txt; } }
function setW(el, key, frac) { var L = ui.run.last, v = Math.round(clamp(frac, 0, 1) * 1000) / 10; if (L[key] !== v) { L[key] = v; el.style.width = v + '%'; } }
function updateHud() {
  if (!ui.run || !R) return; var U = ui.run, p = R.p;
  setW(U.life.firstChild, 'l', p.hp / ST.life); setText(U.life.lastChild, 'lt', 'Life ' + Math.ceil(p.hp) + ' / ' + ST.life);
  setW(U.fo.firstChild, 'f', p.fo / ST.focus); setText(U.fo.lastChild, 'ft', 'Focus ' + Math.floor(p.fo) + ' / ' + ST.focus);
  setW(U.xp.firstChild, 'x', save.level >= MAX_LEVEL ? 1 : save.xp / xpToNext(save.level));
  var dTag = R.daily ? R.daily.short + ' ' + (R.daily.idx + 1) + ' of ' + R.daily.n : '', waveTxt = R.daily && R.phase === 'dead' ? dTag : R.daily && R.phase !== 'fight' ? dTag + ' · ' + (R.finishT > 0 ? 'done' : 'find the stairs') : R.daily ? dTag + ' · wave ' + R.wave + ' of ' + R.waves + ' · ' + R.en.length + ' left' : isBossFloor(R.floor) ? 'Guardian' : R.phase === 'clear' ? 'Find the stairs' : 'Wave ' + R.wave + ' of ' + R.waves + ' · ' + R.en.length + ' left';
  if (R.boon && R.phase !== 'dead') waveTxt += ' · ' + BOONS[R.boon.k].name + ' ' + Math.ceil(R.boon.t) + 's';
  if (U.last.mid2 !== R.floor + waveTxt + save.level) { U.last.mid2 = R.floor + waveTxt + save.level; U.mid.innerHTML = 'Floor ' + R.floor + ' · Lv ' + save.level + '<small>' + esc(waveTxt) + '</small>'; }
  if (R.boss) { U.boss.hidden = false; setText(U.bossName, 'bn', ENEMY[R.boss.type].name + (R.boss.dived ? ' (under the floor)' : R.boss.enraged ? (R.boss.type === 'eel' ? ' (thrashing)' : R.boss.type === 'bellows' ? ' (roaring)' : R.boss.type === 'wright' ? ' (unravelling)' : R.boss.type === 'astro' ? ' (dimming)' : R.boss.type === 'pilgrim' ? ' (cracking)' : R.boss.type === 'tide' ? ' (rising)' : ' (blazing)') : '') + (R.boss.type === 'snuffer' ? (R.boss.low ? ' (putting out braziers)' : '') + ' · braziers ' + litBraziers() + ' of 4' + (litBraziers() >= 2 ? ', takes more damage' : '') : '')); setW(U.bossBar.firstChild, 'b', R.boss.hp / R.boss.maxHp); } else U.boss.hidden = true;
  if (R.banner) { var a = R.banner.t < 0.3 ? R.banner.t / 0.3 : R.banner.t > 2.4 ? (3 - R.banner.t) / 0.6 : 1; if (U.last.ban !== R.banner) { U.last.ban = R.banner; U.ban.classList.toggle('lf-featban', !!R.banner.feat); U.ban.innerHTML = '<b>' + esc(R.banner.a) + '</b><span>' + esc(R.banner.b) + '</span>'; } U.ban.style.opacity = String(clamp(a, 0, 1)); }
  else if (U.last.ban) { U.last.ban = null; U.ban.innerHTML = ''; }
  if (R.tip && !R.banner) { if (U.last.tip !== R.tip) { U.last.tip = R.tip; U.tipEl.textContent = R.tip.text; } U.tipEl.hidden = false; U.tipEl.classList.toggle('lf-bossup', !!R.boss); U.tipEl.style.opacity = R.tip.t > 6.3 ? String((7 - R.tip.t) / 0.7) : '1'; } else if (!U.tipEl.hidden) { U.tipEl.hidden = true; U.last.tip = null; }
  [[U.bA1, 0], [U.bA2, 1]].forEach(function (x) {
    var info = artInfo(x[1]), b = x[0], lbl = info ? ART_SHORT[info.art.art] + (p.fo < info.cost ? ' ·' : '') : 'Empty';
    setText(b.lastChild, 'a' + x[1], lbl); b.classList.toggle('lf-empty', !info);
    b.setAttribute('aria-label', info ? 'Art ' + (x[1] + 1) + ': ' + ARTS[info.art.art].name : 'Art ' + (x[1] + 1) + ': empty, equip one at camp'); if (info) b.removeAttribute('aria-disabled'); else b.setAttribute('aria-disabled', 'true');
    b.firstChild.style.height = (info ? clamp(p.artCd[x[1]] / info.cd, 0, 1) * 100 : 0) + '%';
  });
  U.bDash.firstChild.style.height = clamp(p.dashT / 1.1, 0, 1) * 100 + '%';
  setText(U.bTon.lastChild, 'tn', 'Tonic ' + p.tonics);
}

/* ----- run control ----- */
function startRun(floor, daily, keepBless) {
  if (!save.hero) return; ui.eqNote = '';
  if (!daily && floor && floor !== 1 && save.checkpoints.indexOf(floor) < 0 && !(isBossFloor(floor) && floor <= save.best)) floor = save.checkpoints[save.checkpoints.length - 1];   // only floors you have reached
  audioUnlock();
  if (ui.host.onRunStart) try { ui.host.onRunStart(); } catch (e) {}
  if (ui.section === 'bag') save.bag.forEach(function (it) { delete it.nw; });
  newRun(floor, daily, keepBless);
  var el = buildRunScreen(); document.body.appendChild(el);
  ui.inerted = Array.prototype.filter.call(document.body.children, function (n) { return n !== el && n.tagName !== 'SCRIPT' && !n.inert; });
  ui.inerted.forEach(function (n) { n.inert = true; n.setAttribute('aria-hidden', 'true'); });
  el.classList.toggle('lf-lefty', !!save.settings.lefty);
  if (!('ontouchstart' in window) && !(navigator.maxTouchPoints > 0)) input.kind = 'key'; else input.kind = 'touch';
  setKind();
  document.documentElement.style.overflow = 'hidden'; document.body.style.overflow = 'hidden';
  sizeCanvas(); clearInput(); el.focus();
  musicOn(); takeWake();
  resumeLoop();
}
function resumeLoop() { if (loop.on || !R || R.over) return; var gp = padState(); input.padPrev = gp ? padButtons(gp) : []; input.edge = {}; loop.on = true; loop.last = 0; loop.acc = 0; loop.raf = requestAnimationFrame(frame); }
function stopLoop() { loop.on = false; if (loop.raf) cancelAnimationFrame(loop.raf); loop.raf = 0; }
function frame(ts) {
  if (!loop.on) return;
  loop.raf = requestAnimationFrame(frame);
  if (!loop.last) loop.last = ts;
  var dt = Math.min(0.1, (ts - loop.last) / 1000); loop.last = ts;
  if (R && R.stop > 0) { R.stop -= dt; loop.acc = 0; draw(); return; }   // a short freeze on big hits; time doesn't build up behind it
  loop.acc += dt;
  var inp = gatherInput(), first = true;
  setKind();
  while (loop.acc >= FIXED) { step(FIXED, first ? inp : { mx: inp.mx, my: inp.my, ax: inp.ax, ay: inp.ay, attack: inp.attack, art1: inp.art1, art2: inp.art2 }); first = false; loop.acc -= FIXED; if (!R || R.over || !loop.on) break; }
  if (!first) consumeEdges();   // a fast screen can draw a frame with no game step; presses wait for the next step
  if (!R) return;
  draw(); loop.hudT -= dt; if (loop.hudT <= 0) { loop.hudT = 0.08; updateHud(); }
}
function pauseRun(why) {
  if (!R || R.over || !runShown()) return;
  if (ui.dlg) return;   // a menu is already open and the game is already stopped
  stopLoop(); clearInput(); musicOff(); dropWake(); writeSave();
  if (why === 'hidden' || why === 'blur' || why === 'tab' || why === 'pad' || why === 'menu' || why === 'host') showPause(why);
}
function showPause(why) {
  var note = why === 'pad' ? 'Your controller disconnected.' : why === 'hidden' || why === 'blur' || why === 'tab' || why === 'host' ? 'Paused while you were away.' : '';
  openDialog('pause', 'Paused', [
    note ? h('p', { class: 'lf-dim', text: note }) : null,
    h('p', { text: 'Floor ' + R.floor + ' · Level ' + save.level + ' · ' + R.kills + ' monsters · ' + R.found.length + ' items found' }),
    R.blessings.length ? h('p', { class: 'lf-dim', text: 'Blessings: ' + blessList(R.blessings) }) : null,
    h('div', { class: 'lf-col' }, [
      h('button', { class: 'lf-go', text: 'Keep going', onclick: function () { closeDialog(); } }),
      h('button', { text: save.settings.sound ? 'Sound: on' : 'Sound: off', onclick: function (e) { save.settings.sound = !save.settings.sound; e.target.textContent = save.settings.sound ? 'Sound: on' : 'Sound: off'; writeSave(); } }),
      h('button', { text: save.settings.auto ? 'Auto-attack: on' : 'Auto-attack: off', onclick: function (e) { save.settings.auto = !save.settings.auto; e.target.textContent = save.settings.auto ? 'Auto-attack: on' : 'Auto-attack: off'; writeSave(); } }),
      R.phase === 'clear' ? h('button', { text: 'Swap gear', 'data-k': 'swapgear', onclick: function () { showGear(); } }) : h('p', { class: 'lf-dim', text: 'You can swap gear here once the floor is clear.' }),
      h('button', { text: 'Leave the run (keep what you found)', onclick: function () { closeDialog(true); endRun(R.phase === 'dead' ? 'fell' : 'left'); } })
    ])
  ]);
}
function showGear(focusSlot) {
  var rows = [];
  ['weapon', 'coat', 'charm'].forEach(function (slot) {
    var worn = save.equip[slot], opts = save.bag.filter(function (it) { return it.kind === slot; }).sort(function (a, b) { return itemScore(b) - itemScore(a); }).slice(0, 4);
    rows.push(h('h3', { style: 'margin:12px 0 4px', text: (slot === 'weapon' ? 'Weapon' : slot === 'coat' ? 'Coat' : 'Trinket') + ': ' + (worn ? itemName(worn) : 'none') }));
    if (!opts.length) rows.push(h('p', { class: 'lf-dim', text: 'Nothing else in your bag.' }));
    opts.forEach(function (it) {
      var d = itemDiff(it, worn).slice(0, 3);
      rows.push(h('button', { style: 'text-align:left;width:100%;margin-bottom:6px', 'data-gs': slot, 'aria-label': 'Wear ' + itemTag(it) + ' ' + itemName(it) + (d.length ? ': ' + d.join(', ') : ''), onclick: function () {
        var frac = R.p.hp / ST.life; swapEquip(it); refreshStats(); R.p.hp = Math.max(1, Math.round(ST.life * frac)); R.p.fo = Math.min(R.p.fo, ST.focus); writeSave(); say('Now wearing ' + itemName(it) + '.'); showGear(slot); } },
        [h('b', { style: 'color:' + itemColor(it), text: 'Wear: ' + itemTag(it) + ' ' + itemName(it) }), h('br'), h('span', { class: 'lf-dim', text: d.length ? d.join(' · ') : 'About the same' })]));
    });
  });
  openDialog('gear', 'Swap gear', [h('p', { class: 'lf-dim lf-desc', text: 'Your best spare items for each slot, compared with what you wear.' })].concat(rows).concat([h('div', { class: 'lf-col' }, [h('button', { class: 'lf-go', text: 'Done', onclick: function () { backToPause(); } })])]));
  if (focusSlot && ui.dlg) { var fb = ui.dlg.el.querySelector('[data-gs="' + focusSlot + '"]') || ui.dlg.el.querySelector('.lf-go'); if (fb) fb.focus(); }
}
function backToPause() { closeDialog(true); showPause('menu'); var sb = ui.dlg && ui.dlg.el.querySelector('[data-k="swapgear"]'); if (sb) sb.focus(); }
function openDialog(kind, title, kids) {
  if (!ui.run) return;
  if (ui.dlg) ui.dlg.el.remove();
  var box = h('div', { class: 'lf-box' }, [h('h2', { id: 'lfDlgT', text: title })].concat(kids));
  var el = h('div', { class: 'lf-dlg', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'lfDlgT' }, [box]);
  el.addEventListener('keydown', function (e) { if (e.key !== 'Tab') return; var f = el.querySelectorAll('button'); if (!f.length) return; var a = f[0], z = f[f.length - 1]; if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); } else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); } });
  el.addEventListener('click', function (e) { if (ui.dlg && Date.now() - ui.dlg.t < 400) { e.stopPropagation(); e.preventDefault(); } }, true);
  ui.run.el.appendChild(el); ui.dlg = { el: el, kind: kind, t: Date.now(), downs: {} }; menuPad.rep = Date.now() + 500;
  var desc = el.querySelector('.lf-desc'); if (desc) { desc.id = 'lfDlgD'; el.setAttribute('aria-describedby', 'lfDlgD'); }
  var first = el.querySelector('button'); if (first) { try { first.focus({ preventScroll: true }); } catch (e) { first.focus(); } }
  var box0 = el.querySelector('.lf-box') || el; box0.scrollTop = 0;
}
function closeDialog(noResume) {
  if (!ui.dlg) return; var kind = ui.dlg.kind; ui.dlg.el.remove(); ui.dlg = null;
  if ((kind === 'pause' || kind === 'bless') && !noResume && R && !R.over) { audioUnlock(); ui.run.el.focus(); musicOn(); takeWake(); resumeLoop(); }
  if (kind === 'summary') leaveRunScreen();
}
ui.closeDialog = function () { if (ui.dlg && ui.dlg.kind === 'bless') { say('Blessing skipped.'); closeDialog(); } else if (ui.dlg && ui.dlg.kind === 'gear') backToPause(); else if (ui.dlg) closeDialog(); };
ui.offerBlessing = function (ids) {
  if (!runShown()) { takeBlessing(ids[0]); return; }   // no screen (tests): take the first
  stopLoop(); clearInput();
  var pick2 = function (id) { takeBlessing(id); say(BLESS_BY[id].name + ': ' + BLESS_BY[id].text + '. The stairs are glowing.'); closeDialog(); };
  openDialog('bless', 'Choose a blessing', [
    h('p', { class: 'lf-dim lf-desc', text: 'Floor ' + R.floor + ' is lit. Pick one blessing for the rest of this run, or skip it.' }),
    h('div', { class: 'lf-col' }, ids.map(function (id) { var B = BLESS_BY[id], n = blessCount(id);
      return h('button', { 'aria-label': B.name + ': ' + B.text + (n ? ', you have ' + n : ''), onclick: function () { pick2(id); } }, [h('b', { text: B.name }), ' · ' + B.text + (n ? ' (have ' + n + ')' : '')]); })
      .concat([h('button', { text: 'Skip', onclick: function () { ui.closeDialog(); } })]))
  ]);
  say('Floor ' + R.floor + ' is clear. Choose a blessing: ' + ids.map(function (id) { return BLESS_BY[id].name; }).join(', ') + ', or skip.');
};
function blessList(list) { var c = {}; list.forEach(function (id) { c[id] = (c[id] || 0) + 1; }); return Object.keys(c).map(function (id) { return BLESS_BY[id].name + (c[id] > 1 ? ' ×' + c[id] : ''); }).join(', '); }
ui.showSummary = function (o) {
  stopLoop(); musicOff(); dropWake();
  var title = o.daily ? (o.why === 'fell' ? 'The light dims on ' + o.daily.name.toLowerCase().replace(' lantern', '') + ' floor ' + (o.daily.cleared + 1) + ' of ' + o.daily.n : o.daily.name + ': ' + o.daily.cleared + ' of ' + o.daily.n + ' floors lit') : o.why === 'fell' ? 'The light dims on floor ' + o.floor : 'You climbed out from floor ' + o.floor;
  var best = o.found.slice().sort(function (a, b) { return (b.tier || 0) - (a.tier || 0); }).slice(0, 6);
  var cp = save.checkpoints[save.checkpoints.length - 1];
  var tp = TALENTS.some(function (t) { return canTake(t.id); }) ? Math.max(0, Math.min(talentPoints() - talentsTaken(), TALENTS.length - 1 - talentsTaken())) : 0;
  var retry = o.why === 'fell' && !o.daily && isBossFloor(o.floor) && o.floor <= save.best;
  openDialog('summary', title, [
    h('div', { class: 'lf-desc' }, [h('p', { text: 'Everything you found is in your bag.' + (o.daily ? (o.daily.glints ? ' The ' + o.daily.name.toLowerCase() + ' gave you ' + o.daily.glints + ' Glints.' : !o.daily.pays ? ' No Glints this time: ' + (o.daily.kind === 'week' ? 'this week’s' : 'today’s') + ' were already earned, or your device’s date is earlier than your last one.' : ' No Glints this run: each floor you light for the first time pays ' + o.daily.per + '.') : '') }),
    h('ul', null, [h('li', { text: 'Monsters beaten: ' + o.kills + '.' }), h('li', { text: 'XP gained: ' + fmt(o.xp) + (o.levels ? ' (' + o.levels + ' level' + (o.levels > 1 ? 's' : '') + ' up)' : '') + '.' }), h('li', { text: 'Time: ' + Math.floor(o.time / 60) + ' min ' + Math.round(o.time % 60) + ' s.' }), h('li', { text: 'Items found: ' + o.found.length + '.' })].concat(o.blessings && o.blessings.length ? [h('li', { text: 'Blessings: ' + blessList(o.blessings) + '.' })] : [])),
    o.feats && o.feats.length ? h('p', { text: 'Feats done: ' + o.feats.join(', ') + ' (+' + o.featG + ' Glints).' }) : null,
    o.recs && o.recs.length ? h('p', { text: o.recs.map(function (r) { return 'Guardian record: ' + r.name + ' on floor ' + r.floor + (r.diff !== 'normal' && DIFF[r.diff] ? ' (' + DIFF[r.diff].label + ')' : '') + ', ' + fmtT(r.t) + (r.old ? ' (was ' + fmtT(r.old) + ')' : '') + '.'; }).join(' ') }) : null,
    o.filled && o.filled.length ? h('p', { text: 'Empty slots filled for you: ' + o.filled.join(', ') + '.' }) : null,
    tp ? h('p', { text: 'You have ' + tp + ' talent point' + (tp > 1 ? 's' : '') + ' to spend.' }) : null]),
    best.length ? h('ul', null, best.map(function (it) { return h('li', { style: 'color:' + itemColor(it) }, [itemTag(it) + ' ', it.tier != null ? h('span', { 'aria-hidden': 'true', text: TIERS[it.tier].pips + ' ' }) : null, itemName(it)]); })) : null,
    h('div', { class: 'lf-col' }, [
      h('button', { class: 'lf-go', text: 'Back to camp', onclick: function () { closeDialog(); } }),
      retry ? h('button', { 'data-k': 'retry', text: 'Try ' + ENEMY[bossFor(o.floor)].name.replace(/^The /, 'the ') + ' again, keeping your blessings', onclick: function () { leaveRunScreen(true); startRun(o.floor, false, o.blessings); } }) : null,
      tp ? h('button', { 'data-k': 'spendtal', text: 'Spend talent points', onclick: function () { ui.section = 'talents'; leaveRunScreen(true); var t = ui.root && ui.root.querySelector('.lf-tn.can'); if (t) t.focus(); } }) : null,
      o.daily ? null : h('button', { text: 'Descend again from floor ' + cp, onclick: function () { leaveRunScreen(true); startRun(cp); } })
    ])
  ]);
  say(o.kills + (o.kills === 1 ? ' monster' : ' monsters') + ' beaten, ' + o.found.length + (o.found.length === 1 ? ' item' : ' items') + ' found.');
};
function leaveRunScreen(quiet) {
  var fromK = R && R.daily ? (R.daily.kind === 'week' ? 'weekly' : 'daily') : 'descend';   // back to the button you started from
  stopLoop(); musicOff(); dropWake();
  if (ui.dlg) { ui.dlg.el.remove(); ui.dlg = null; }
  if (ui.run) { ui.run.el.remove(); ui.run = null; }
  (ui.inerted || []).forEach(function (n) { n.inert = false; n.removeAttribute('aria-hidden'); }); ui.inerted = null;
  R = null; cv = null; cx = null; floorFor = null;
  document.documentElement.style.overflow = ''; document.body.style.overflow = '';
  writeSave(); renderCamp();
  if (!quiet) { var b = ui.root && (ui.root.querySelector('[data-k="' + fromK + '"]') || ui.root.querySelector('[data-k="descend"]')); if (b) b.focus(); }
}
function takeWake() { try { if ('wakeLock' in navigator && !wake && document.visibilityState === 'visible') navigator.wakeLock.request('screen').then(function (w) { if (loop.on || R) wake = w; else w.release().catch(function () {}); }).catch(function () {}); } catch (e) {} }
function dropWake() { if (wake) { try { wake.release().catch(function () {}); } catch (e) {} wake = null; } }

/* ----- controller in the camp menus: D-pad moves between buttons, A presses, B goes back ----- */
var menuPad = { on: false, prev: [], rep: 0 };
function menuPadStart() { if (menuPad.on || !padState()) return; menuPad.on = true; requestAnimationFrame(menuPadTick); }
function menuPadTick() {
  var gp = padState();
  if (!gp || !ui.root) { menuPad.on = false; return; }
  requestAnimationFrame(menuPadTick);
  if (loop.on || (ui.dlg && Date.now() - ui.dlg.t < 450)) { menuPad.prev = padButtons(gp); return; }   // the run reads the controller itself; a new menu waits a moment
  var scope = ui.dlg ? ui.dlg.el : (ui.root.offsetParent || ui.root.getClientRects().length ? ui.root : null);
  var b = padButtons(gp), prev = menuPad.prev; menuPad.prev = b;
  if (!scope) return;
  var ay = gp.axes[1] || 0, ax = gp.axes[0] || 0, now = Date.now();
  var dir = b[12] || ay < -0.6 || b[14] || ax < -0.6 ? -1 : b[13] || ay > 0.6 || b[15] || ax > 0.6 ? 1 : 0;
  if (dir && now > menuPad.rep) {
    menuPad.rep = now + ((prev[12] || prev[13] || prev[14] || prev[15]) ? 140 : 260);
    document.documentElement.classList.add('lf-padnav');
    var ae = document.activeElement, horiz = b[14] || b[15] || Math.abs(ax) > 0.6;
    if (horiz && ae && scope.contains(ae) && (ae.tagName === 'SELECT' || ae.type === 'range')) {   // left/right changes a list or slider
      if (ae.tagName === 'SELECT') ae.selectedIndex = clamp(ae.selectedIndex + dir, 0, ae.options.length - 1); else if (dir > 0) ae.stepUp(); else ae.stepDown();
      ae.dispatchEvent(new Event('change', { bubbles: true }));
    } else {
      var list = focusables(scope);
      var i = list.indexOf(ae), n = list[i < 0 ? 0 : clamp(i + dir, 0, list.length - 1)];
      if (i >= 0 && n === ae) { var sc = ui.dlg ? ui.dlg.el : window; if (sc.scrollBy) sc.scrollBy(0, dir * 240); }   // past the first or last button: scroll the page so text below can be read
      if (n) { n.focus(); if (n.scrollIntoView) n.scrollIntoView({ block: 'nearest' }); }
    }
  } else if (!dir) menuPad.rep = 0;
  if (b[0] && !prev[0] && document.activeElement && scope.contains(document.activeElement)) { audioUnlock(); document.documentElement.classList.add('lf-padnav'); var ae2 = document.activeElement; if (ae2.type === 'checkbox' || ae2.type === 'radio') { ae2.click(); } else ae2.click(); }
  else if (b[0] && !prev[0]) { var fl = focusables(scope); if (fl[0]) { document.documentElement.classList.add('lf-padnav'); fl[0].focus(); } }
  if (b[1] && !prev[1]) { if (ui.dlg) ui.closeDialog(); else if (ui.section !== 'hero') { ui.section = 'hero'; renderCamp(); } }
  if (b[9] && !prev[9] && ui.dlg && ui.dlg.kind === 'pause') closeDialog();
}

/* ---------- what the companion page can call ---------- */
window.Lanternfall = {
  mounted: true, version: VERSION, KEY: KEY,
  mount: mount,
  // The companion calls this when you switch to another tab or open one of its own windows.
  pause: function () { pauseRun('host'); },
  isRunning: function () { return !!(R && loop.on); },
  inRun: function () { return runShown(); },
  // For the automated checks only: lets tests drive the game without a screen.
  _t: {
    setSeed: function (n) { seed = n >>> 0; }, get save() { return save; }, get run() { return R; }, get stats() { return ST; },
    loadSave: loadSave, writeSave: writeSave, cleanSave: cleanSave, newSave: newSave, deleteSave: deleteSave, startHero: startHero, startRun: startRun, newRun: newRun,
    step: function (n, inp) { for (var i = 0; i < (n || 1); i++) step(FIXED, inp || {}); }, endRun: endRun, leave: function () { leaveRunScreen(true); },
    makeGear: makeGear, makeArt: makeArt, makeLens: makeLens, lensFits: lensFits, computeStats: computeStats, canTake: canTake, canRefund: canRefund, equipItem: equipItem, useArt: useArt,
    updateHud: function () { updateHud(); }, killAll: function () { R.en.slice().forEach(function (e) { if (!e.dead) killEnemy(e); }); R.en = R.en.filter(function (e) { return !e.dead; }); },
    itemScore: itemScore, talentPoints: talentPoints, dayStr: dayStr, dailyTwist: dailyTwist, dailyFloors: dailyFloors, TWISTS: TWISTS, regionName: regionName, tip: tip, openChest: openChest, addPool: addPool, spawnEnemy: spawnEnemy, nextWave: nextWave, aimDir: aimDir, ABOUT: ABOUT, brighten: brighten, brightenOffer: brightenOffer, reroll: reroll, stoke: stoke, rankUp: rankUp, breakDown: breakDown, itemDiff: itemDiff, makeCode: makeCode, readCode: readCode, loadFromCode: loadFromCode, undoLoad: undoLoad, showGear: showGear, glintValue: glintValue,
    takeBlessing: takeBlessing, blessOffer: blessOffer, refreshStats: refreshStats, fillEmptySlots: fillEmptySlots, weakerGear: weakerGear, equipItem: equipItem, BOONS: BOONS, boonOn: boonOn, placeLamp: placeLamp, setLamp: function (k, x, y) { R.lamp = { x: x, y: y, boon: k, used: false }; }, FEATS: FEATS, sweepFeats: sweepFeats, grantFeats: grantFeats, featCount: featCount, floorCleared: floorCleared, phoneLandscape: phoneLandscape, zoomFor: zoomFor, sizeCanvas: sizeCanvas, view: view, screenToWorld: function (x, y) { return screenToWorld(x, y); }, BLESSINGS: BLESSINGS, bossFor: bossFor, litBraziers: litBraziers, playerLight: playerLight, checkBossPhase: checkBossPhase,
    hitEnemy: hitEnemy, castArt: castArt, artInfo: artInfo, hurtPlayer: hurtPlayer, gainXp: gainXp, enterFloor: enterFloor, pauseRun: pauseRun, closeDialog: closeDialog, renderCamp: renderCamp,
    edgeBox: edgeBox, readSafe: readSafe, spawnTwins: spawnTwins, sparePtr: sparePtr, liveCopies: liveCopies,
    loopOn: function () { return loop.on; }, inCone: inCone, weekStr: weekStr, weeklyTwists: weeklyTwists, weeklyFloors: weeklyFloors, weeklyStart: weeklyStart, btnRect: btnRect, dodgeBtns: dodgeBtns, fmtT: fmtT, input: input, view: view, floorPool: floorPool, nextWave: nextWave, ui: ui, TALENTS: TALENTS, ARTS: ARTS, LENSES: LENSES, FABLED: FABLED, ENEMY: ENEMY, TIERS: TIERS, xpToNext: xpToNext, draw: draw
  }
};
})();
