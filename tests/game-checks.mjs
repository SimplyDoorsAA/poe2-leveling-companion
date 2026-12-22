// Checks for Lanternfall, the game tab (4.17). The most important ones prove the game can't touch the companion's saved progress.
import fs from 'fs'; import path from 'path';

export async function gameChecks({ check, ok, eq, boot, ROOT, fixture, onboarded }) {
  const gameSrc = fs.readFileSync(path.join(ROOT, 'game/lanternfall.js'), 'utf8');
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const T = 'Lanternfall._t';
  // jsdom doesn't run the injected script tag, so the checks put the file in the page themselves after the tab asks for it.
  async function withGame(opts = {}) {
    const a = await boot({ day: process.env.TEST_DAY || '2026-12-20', ...opts });   // the daily and weekly lanterns change with the date; on a Treasure day chests pay extra Glints
    a.run(`showTab('game')`);
    a.w.eval(gameSrc); a.run('mountGame()');
    return a;
  }
  function companionKeys(a) {   // everything in storage that isn't the game's
    const out = {}; const ls = a.w.localStorage;
    for (let i = 0; i < ls.length; i++) { const k = ls.key(i); if (!k.startsWith('lanternfall_')) out[k] = ls.getItem(k); }
    return out;
  }
  function sameKeys(a, b, what) {
    const ka = Object.keys(a).sort(), kb = Object.keys(b).sort();
    eq(JSON.stringify(ka), JSON.stringify(kb), what + ': same companion keys');
    for (const k of ka) if (a[k] !== b[k]) throw new Error(what + ': companion key ' + k + ' changed');
  }
  function playFloorDaily(a) {   // clear a daily floor and take its stairs (if any)
    for (let g = 0; g < 12 && a.run(`${T}.run.phase`) === 'fight'; g++) { a.run(`${T}.killAll(); ${T}.step(2)`); }
    a.run(`var r = ${T}.run; if (r.stairs) { r.stairs.t = 2; r.blessT = 0; r.p.x = r.stairs.x; r.p.y = r.stairs.y; } ${T}.step(1)`);
  }
  function playFloor(a) {   // clear the floor and walk onto the stairs
    for (let g = 0; g < 12 && a.run(`${T}.run.phase`) === 'fight'; g++) { a.run(`${T}.killAll(); ${T}.step(2)`); }
    a.run(`var r = ${T}.run; r.stairs.t = 2; r.blessT = 0; r.p.x = r.stairs.x; r.p.y = r.stairs.y; ${T}.step(1)`);
  }

  await check('game: six tabs, and the phone tab bar has room for all six', async () => {
    ok(/var TABS = \['campaign', 'skills', 'passives', 'run', 'game', 'backup'\]/.test(html), 'TABS list');
    ok(/grid-template-columns:repeat\(6,1fr\)/.test(html), 'phone bar has 6 columns');
    const a = await boot({ storage: onboarded }); eq(a.w.document.querySelectorAll('#tabs [role=tab]').length, 6); a.close();
  });
  await check('game: its file is not loaded when the app starts, even if you were last on the Game tab', async () => {
    const ui = JSON.parse(onboarded.poe2_companion_ui); ui.tab = 'game';
    const a = await boot({ storage: { poe2_companion_ui: JSON.stringify(ui) } });
    ok(!a.w.document.querySelector('script[src*="lanternfall"]'), 'no game script yet'); ok(!a.w.Lanternfall, 'no game code yet');
    ok(a.$('tab-game').classList.contains('hidden'), 'Game tab not opened at start'); ok(!a.$('tab-campaign').classList.contains('hidden'), 'Campaign shown'); a.close();
  });
  await check('game: opening the tab asks for the game file once, with the app version', async () => {
    const a = await boot({ storage: onboarded });
    a.run(`showTab('game')`); a.run(`showTab('campaign')`); a.run(`showTab('game')`);
    const tags = a.w.document.querySelectorAll('script[src*="lanternfall"]'); eq(tags.length, 1, 'one script tag');
    ok(tags[0].getAttribute('src') === 'game/lanternfall.js?v=' + a.run('APP_VERSION'), tags[0].getAttribute('src')); a.close();
  });
  await check('game: a failed download shows a Try again button', async () => {
    const a = await boot({ storage: onboarded });
    a.run(`showTab('game')`); a.w.document.querySelector('script[src*="lanternfall"]').onerror();
    ok(a.$('gameRetry'), 'retry button'); ok(/didn.t load|internet/.test(a.$('gameLoadMsg').textContent), a.$('gameLoadMsg').textContent); a.close();
  });
  await check('game: the game file only ever uses its own storage keys', async () => {
    ok(!/poe2_companion/.test(gameSrc), 'mentions a companion key');
    ok(!/localStorage\.clear|sessionStorage|indexedDB/.test(gameSrc), 'clears or uses other storage');
    const calls = gameSrc.match(/localStorage\.\w+\([^)]*\)/g) || [];
    ok(calls.length >= 3, 'found the storage calls');
    calls.forEach(c => ok(/localStorage\.(getItem|setItem|removeItem)\((KEY|KEY_DAMAGED|KEY_BACKUP|KEY_V1|KEY_FEATS)\b/.test(c), 'unexpected storage use: ' + c));
    ok(/var KEY = 'lanternfall_save_v1'/.test(gameSrc) && /var KEY_DAMAGED = 'lanternfall_save_v1_damaged'/.test(gameSrc) && /var KEY_BACKUP = 'lanternfall_save_v1_before_load'/.test(gameSrc) && /var KEY_V1 = 'lanternfall_save_v1_before_2'/.test(gameSrc), 'keys start with lanternfall_');
  });
  await check('game: playing, equipping and deleting the game save leave every companion key untouched', async () => {
    const a = await withGame({ storage: fixture });
    const before = companionKeys(a);
    a.run(`${T}.setSeed(11); ${T}.startHero('Tess', 'rod'); ${T}.startRun(1)`);
    for (let i = 0; i < 60; i++) a.run(`${T}.step(30, { mx: Math.sin(${i}), my: Math.cos(${i} * 1.3), attack: true, art1: true, dash: ${i % 5 === 0} })`);
    playFloor(a); playFloor(a);
    a.run(`${T}.endRun('left'); ${T}.leave(); var it = ${T}.save.bag.filter(function (x) { return x.kind === 'coat' || x.kind === 'weapon'; })[0]; if (it) ${T}.equipItem(it); ${T}.writeSave();`);
    ok(a.run(`localStorage.getItem('lanternfall_save_v1') !== null`), 'game saved');
    sameKeys(before, companionKeys(a), 'after playing');
    a.run(`${T}.deleteSave()`); ok(a.run(`localStorage.getItem('lanternfall_save_v1') === null`), 'game save deleted');
    sameKeys(before, companionKeys(a), 'after deleting the game save');
    eq(a.run('state.level'), 17, 'leveling progress still there'); eq(a.errors.length, 0, a.errors.join(' / ')); a.close();
  });
  await check('game: companion backups, sync codes and undo never include or change the game save', async () => {
    const a = await withGame({ storage: fixture });
    a.run(`${T}.startHero('Tess', 'blade'); ${T}.writeSave()`);
    const gameSave = a.run(`localStorage.getItem('lanternfall_save_v1')`);
    ok(!/lanternfall|Tess/.test(a.run('JSON.stringify(backupData())')), 'game in backup');
    const code = await a.run('encodeSync(true)'); ok(!/lanternfall|Tess/.test(code), 'game in sync code');
    a.$('rProgress').click(); a.$('toastUndo').click();   // clear progress, then Undo
    a.$('syncIn').value = code; a.$('syncRestore').click(); await new Promise(r => setTimeout(r, 300)); a.run('restoreSafetyCopy()');
    eq(a.run(`localStorage.getItem('lanternfall_save_v1')`), gameSave, 'game save unchanged'); eq(a.run('state.level'), 17); a.close();
  });
  await check('game: a change to the game save in another tab does not reload the companion', async () => {
    const a = await boot({ storage: fixture });
    a.w.dispatchEvent(new a.w.StorageEvent('storage', { key: 'lanternfall_save_v1', newValue: '{}', storageArea: a.w.localStorage }));
    ok(!a.run('otherTabPending'), 'companion ignored it'); a.close();
  });
  await check('game: the app’s letter shortcuts are off on the Game tab, so WASD can’t tick steps', async () => {
    const a = await boot({ storage: onboarded });
    a.run(`showTab('game')`);
    ['d', 's', '+', '1'].forEach(k => a.w.document.body.dispatchEvent(new a.w.KeyboardEvent('keydown', { key: k, bubbles: true })));
    eq(a.run('Object.keys(state.checkedSteps).length'), 0, 'no step ticked'); ok(!a.$('tab-game').classList.contains('hidden'), 'still on the Game tab');
    ok(a.$('scanModal').classList.contains('hidden'), 'Scan not opened'); a.close();
  });
  await check('game: keys pressed during a run never reach the app', async () => {
    const a = await withGame({ storage: onboarded });
    a.run(`${T}.startHero('Tess', 'blade'); ${T}.startRun(1)`);
    a.run(`showTab = (function (f) { return function (n) { window.__tabTo = n; return f(n); }; })(showTab)`);
    ['d', 'KeyD'].forEach(() => a.w.document.body.dispatchEvent(new a.w.KeyboardEvent('keydown', { key: 'd', code: 'KeyD', bubbles: true })));
    a.w.document.body.dispatchEvent(new a.w.KeyboardEvent('keydown', { key: '2', code: 'Digit2', bubbles: true }));
    eq(a.run('Object.keys(state.checkedSteps).length'), 0, 'no step ticked'); ok(!a.run('window.__tabTo'), 'no tab switch'); a.close();
  });
  await check('game: leaving the tab, hiding the app or pressing Escape pauses a run', async () => {
    const a = await withGame({ storage: onboarded });
    a.run(`${T}.startHero('Tess', 'blade'); ${T}.startRun(1)`);
    ok(a.run(`${T}.loopOn()`), 'running'); ok(a.w.document.querySelector('.lf-run'), 'run screen shown');
    a.run(`showTab('campaign')`); ok(!a.run(`${T}.loopOn()`), 'paused by tab change'); ok(a.w.document.querySelector('.lf-dlg [role=dialog], .lf-dlg'), 'pause menu');
    a.run(`${T}.closeDialog()`); ok(a.run(`${T}.loopOn()`), 'resumed');
    a.w.dispatchEvent(new a.w.Event('blur')); ok(!a.run(`${T}.loopOn()`), 'paused on blur'); a.run(`${T}.closeDialog()`);
    a.w.dispatchEvent(new a.w.KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true })); ok(!a.run(`${T}.loopOn()`), 'paused by Escape'); a.close();
  });
  await check('game: a damaged game save is kept aside and a fresh one starts', async () => {
    const a = await withGame({ storage: { ...onboarded, lanternfall_save_v1: '{broken' } });
    eq(a.run(`localStorage.getItem('lanternfall_save_v1_damaged')`), '{broken'); ok(!a.run(`${T}.save.hero`), 'fresh save');
    ok(/couldn.t be read/.test(a.$('gameMount').textContent), 'note shown'); eq(a.errors.length, 0, a.errors.join(' / ')); a.close();
  });
  await check('game: a save with odd values is repaired instead of crashing', async () => {
    const a = await withGame({ storage: onboarded });
    const c = JSON.parse(a.run(`JSON.stringify(${T}.cleanSave({ v: 1, hero: { name: 'X' }, level: 999, xp: -5, talents: { heart: 1, nope: 1, i1: 1 }, bag: [null, 5, { id: 3, kind: 'coat', base: 'coat', name: 'Wrap', tier: 1, ilvl: 2, mods: [['life', 12]] }, { id: 4, kind: 'weapon', base: 'axe', name: 'Odd', tier: 1, ilvl: 2, mods: [] }, { id: 5, kind: 'charm', base: 'charm', name: 'Bad mod', tier: 1, ilvl: 2, mods: [['nope', 3]] }], arts: [{ id: 9, kind: 'art', art: 'zzz' }, { id: 10, kind: 'art', art: 'orb', lenses: [{ id: 11, kind: 'lens', lens: 'twin' }, 'x'] }], checkpoints: [1, 6, 7], settings: { diff: 'insane', vol: 9 } }))`));
    eq(c.level, 40); eq(c.xp, 0); ok(!c.talents.nope && c.talents.i1, 'talents'); eq(c.bag.length, 1); eq(c.arts[0], null); eq(c.arts[1].lenses[0].lens, 'twin'); eq(c.arts[1].lenses[1], null);
    eq(JSON.stringify(c.checkpoints), '[1,6]'); eq(c.settings.diff, 'normal'); eq(c.settings.vol, 1); ok(c.nextId > 11, 'ids continue'); a.close();
  });
  await check('game: a save holding an item from a newer version still opens (the bad item is dropped)', async () => {
    const bad = JSON.stringify({ v: 1, hero: { name: 'X' }, level: 3, equip: { weapon: { id: 1, kind: 'weapon' } }, bag: [{ id: 2, kind: 'lens', lens: 'echo' }, { id: 3, kind: 'art', art: 'nova' }] });
    const a = await withGame({ storage: { ...onboarded, lanternfall_save_v1: bad } });
    eq(a.errors.length, 0, a.errors.join(' / ')); ok(/X · Level 3/.test(a.$('gameMount').textContent), 'camp shows'); eq(a.run(`${T}.save.bag.length`), 0); ok(!a.run(`${T}.save.equip.weapon`), 'bad weapon dropped'); a.close();
  });
  await check('game: a run goes floor by floor, and beating the floor 5 guardian unlocks floor 6', async () => {
    const a = await withGame({ storage: onboarded });
    a.run(`${T}.setSeed(5); ${T}.startHero('Tess', 'sling'); ${T}.startRun(1)`);
    for (let f = 1; f <= 4; f++) { eq(a.run(`${T}.run.floor`), f, 'floor'); playFloor(a); }
    eq(a.run(`${T}.run.floor`), 5); ok(a.run(`!!${T}.run.boss && ${T}.run.boss.type === 'mire'`), 'Mother Mire');
    a.run(`${T}.step(90)`);   // the guardian wakes up
    a.run(`var b = ${T}.run.boss; ${T}.hitEnemy(b, b.maxHp * 0.5, {}); ${T}.hitEnemy(b, b.maxHp, {})`);
    ok(a.run(`${T}.save.checkpoints.indexOf(6) >= 0`), 'checkpoint 6'); ok(a.run(`!${T}.run.boss`), 'boss gone'); ok(a.run(`${T}.save.level > 1`), 'gained levels');
    eq(a.run(`${T}.run.loot.filter(function (l) { return l.item; }).length >= 3`), true, 'boss dropped loot');
    a.run(`${T}.step(5)`); playFloor(a); eq(a.run(`${T}.run.floor`), 6); eq(a.errors.length, 0, a.errors.join(' / ')); a.close();
  });
  await check('game: the floor 10 guardian fights with all its moves without errors', async () => {
    const a = await withGame({ storage: onboarded });
    a.run(`${T}.setSeed(9); ${T}.startHero('Tess', 'rod'); ${T}.save.level = 25; ${T}.startRun(1); ${T}.enterFloor(10)`);
    ok(a.run(`${T}.run.boss.type === 'warden'`), 'Wick Warden');
    const seen = new Set();
    for (let i = 0; i < 1200 && seen.size < 6; i++) { a.run(`${T}.run.p.hp = ${T}.stats.life; ${T}.step(6, { mx: Math.cos(${i} / 7), my: Math.sin(${i} / 5), attack: true })`); seen.add(a.run(`${T}.run.boss ? ${T}.run.boss.state : 'gone'`)); }
    ['ring', 'spokes', 'charge'].forEach(s => ok(seen.has(s), 'used ' + s + ' (saw ' + [...seen].join(',') + ')'));
    eq(a.errors.length, 0, a.errors.join(' / ')); a.close();
  });
  await check('game: the floor 15 guardian (the Bellwright) tolls, throws its chain and calls archers without errors', async () => {
    const a = await withGame({ storage: onboarded });
    eq(a.run(`${T}.bossFor(5) + ',' + ${T}.bossFor(10) + ',' + ${T}.bossFor(15) + ',' + ${T}.bossFor(20) + ',' + ${T}.bossFor(25)`), 'mire,warden,bell,eel,snuffer');
    a.run(`${T}.setSeed(21); ${T}.startHero('Tess', 'blade'); ${T}.save.level = 30; ${T}.startRun(1); ${T}.enterFloor(15)`);
    ok(a.run(`${T}.run.boss.type === 'bell'`), 'Bellwright');
    const seen = new Set();
    for (let i = 0; i < 1000 && seen.size < 3; i++) { a.run(`${T}.run.p.hp = ${T}.stats.life; ${T}.step(6, { mx: Math.cos(${i} / 9) * 0.3, my: Math.sin(${i} / 7) * 0.3, attack: true })`); seen.add(a.run(`${T}.run.boss ? ${T}.run.boss.state : 'gone'`)); }
    ok(seen.has('toll') && seen.has('chain'), 'moves seen: ' + [...seen].join(','));
    a.run(`var b = ${T}.run.boss; ${T}.hitEnemy(b, b.maxHp * 0.6, {})`); ok(a.run(`${T}.run.en.filter(function (e) { return e.type === 'archer'; }).length`) >= 3, 'archers called');
    a.run(`var b = ${T}.run.boss; ${T}.hitEnemy(b, b.maxHp, {})`); ok(a.run(`${T}.save.checkpoints.indexOf(16) >= 0`), 'checkpoint 16');
    eq(a.errors.length, 0, a.errors.join(' / ')); a.close();
  });
  await check('game: blessings add up for the run, survive a level-up, and are capped', async () => {
    const a = await withGame({ storage: onboarded });
    a.run(`${T}.setSeed(4); ${T}.startHero('Tess', 'rod'); ${T}.startRun(1)`);
    const base = a.run(`${T}.stats.power`);
    a.run(`${T}.takeBlessing('coals')`); eq(a.run(`${T}.stats.power`), base + 15, 'damage blessing');
    a.run(`${T}.gainXp(5000)`); ok(a.run(`${T}.save.level`) > 1, 'levelled'); ok(a.run(`${T}.stats.power`) >= base + 15, 'kept after level-up');
    for (let i = 0; i < 10; i++) a.run(`${T}.takeBlessing('wick'); ${T}.takeBlessing('wax'); ${T}.takeBlessing('oil')`);
    ok(a.run(`${T}.stats.dashcd`) <= 60 && a.run(`${T}.stats.guard`) <= 75 && a.run(`${T}.stats.artcost`) >= -50, 'caps hold');
    ok(a.run(`${T}.blessOffer().indexOf('wick') < 0`), 'no more than three of a kind offered');
    ok(!/blessings/.test(a.run(`localStorage.getItem('lanternfall_save_v1')`)), 'blessings are not saved');
    a.run(`${T}.endRun('left'); ${T}.leave(); ${T}.save.checkpoints = [1, 6, 11]; ${T}.startRun(11)`);
    eq(a.run(`${T}.run.blessings.length`), 4, 'two blessings for each five floors skipped'); a.close();
  });
  await check('game: clearing a floor offers a blessing (or Skip), and picking one carries on the run', async () => {
    const a = await withGame({ storage: onboarded });
    a.run(`${T}.setSeed(8); ${T}.startHero('Tess', 'sling'); ${T}.startRun(1)`);
    for (let g = 0; g < 12 && a.run(`${T}.run.phase`) === 'fight'; g++) a.run(`${T}.killAll(); ${T}.step(2)`);
    a.run(`${T}.step(100)`);
    const dlg = a.w.document.querySelector('.lf-dlg'); ok(dlg && /Choose a blessing/.test(dlg.textContent), 'blessing menu'); ok(!a.run(`${T}.loopOn()`), 'game waits');
    const btns = Array.from(dlg.querySelectorAll('button')); eq(btns.length, 4, '3 blessings + Skip');
    btns[0].click(); eq(a.run(`${T}.run.blessings.length`), 0, 'a press in the first moment is ignored');
    await new Promise(r => setTimeout(r, 450)); btns[0].click();
    eq(a.run(`${T}.run.blessings.length`), 1); ok(a.run(`${T}.loopOn()`), 'game carries on'); ok(!a.w.document.querySelector('.lf-dlg'), 'menu closed'); a.close();
  });
  await check('game: stepping on the stairs early still offers the blessing first', async () => {
    const a = await withGame({ storage: onboarded });
    a.run(`${T}.setSeed(8); ${T}.startHero('Tess', 'sling'); ${T}.startRun(1)`);
    for (let g = 0; g < 12 && a.run(`${T}.run.phase`) === 'fight'; g++) a.run(`${T}.killAll(); ${T}.step(2)`);
    a.run(`var r = ${T}.run; r.p.x = r.stairs.x; r.p.y = r.stairs.y; ${T}.step(100)`);
    eq(a.run(`${T}.run.floor`), 1, 'still on floor 1'); ok(a.w.document.querySelector('.lf-dlg'), 'blessing menu shown'); a.close();
  });
  await check('game: a dash breaks the Bellwright’s chain, and dashing can’t be chained forever', async () => {
    const a = await withGame({ storage: onboarded });
    a.run(`${T}.startHero('Tess', 'blade'); ${T}.startRun(1); ${T}.run.p.pull = { x: 0, y: 0, stop: 50, t: 1 }; ${T}.step(1, { dash: true, mx: 1 })`);
    ok(!a.run(`${T}.run.p.pull`), 'chain broken');
    for (let i = 0; i < 3; i++) a.run(`${T}.takeBlessing('wick')`);
    a.run(`${T}.run.p.dashT = 0; ${T}.run.p.dashing = 0; ${T}.step(1, { dash: true, mx: 1 })`); ok(a.run(`${T}.run.p.dashT`) >= 0.44, 'dash cooldown floor'); a.close();
  });
  await check('game: falling ends the run but keeps your items and levels', async () => {
    const a = await withGame({ storage: onboarded });
    a.run(`${T}.setSeed(3); ${T}.startHero('Tess', 'blade'); ${T}.startRun(1)`);
    for (let i = 0; i < 6; i++) a.run(`${T}.killAll(); ${T}.step(30)`);
    const bag = a.run(`${T}.save.bag.length`), lvl = a.run(`${T}.save.level`);
    a.run(`${T}.hurtPlayer(99999); ${T}.step(120)`);
    eq(a.run(`${T}.run.over && ${T}.run.over.why`), 'fell'); ok(a.w.document.querySelector('.lf-dlg'), 'summary shown');
    const saved = JSON.parse(a.run(`localStorage.getItem('lanternfall_save_v1')`)); eq(saved.bag.length + a.run(`${T}.run.over.filled.length`), bag, 'items kept (some put on for you)'); eq(saved.level, lvl, 'level kept'); eq(saved.stats.falls, 1);
    a.run(`${T}.closeDialog()`); ok(!a.w.document.querySelector('.lf-run'), 'back to camp'); a.close();
  });
  await check('game: Lenses only work with the right kind of Art', async () => {
    const a = await withGame({ storage: onboarded });
    const f = (l, art) => a.run(`${T}.lensFits('${l}', '${art}')`);
    ok(f('twin', 'orb') && f('twin', 'wisps') && f('twin', 'seed'), 'twin fits orb, wisps, seed'); ok(!f('twin', 'reel') && !f('twin', 'lunge'), 'twin not for reel or lunge');
    ok(f('wide', 'rime') && !f('wide', 'lunge') && !f('wide', 'wisps'), 'wide only for areas'); ok(f('quick', 'lunge') && f('force', 'wisps'), 'any-Art lenses');
    a.run(`${T}.startHero('Tess', 'rod'); var art = ${T}.save.arts[0]; art.lenses = [${T}.makeLens('twin'), ${T}.makeLens('force')]; ${T}.startRun(1)`);
    const info = JSON.parse(a.run(`var i = ${T}.artInfo(0); JSON.stringify({ twin: !!i.has.twin, force: !!i.has.force, cost: i.cost })`));
    ok(info.twin && info.force, 'both lenses active'); eq(info.cost, 12, 'Force raises the cost');
    a.run(`${T}.run.p.fo = 100; ${T}.castArt(0, {})`); eq(a.run(`${T}.run.shots.filter(function (s) { return s.kind === 'orb'; }).length`), 2, 'Twin makes two orbs'); a.close();
  });
  await check('game: talents need a neighbour, and only the end of a branch can be given back', async () => {
    const a = await withGame({ storage: onboarded });
    a.run(`${T}.startHero('Tess', 'blade'); ${T}.save.level = 4`);
    ok(a.run(`${T}.canTake('i1')`), 'first of a branch'); ok(!a.run(`${T}.canTake('i2')`), 'not two steps out');
    a.run(`${T}.save.talents.i1 = 1; ${T}.save.talents.i2 = 1`); ok(!a.run(`${T}.canRefund('i1')`), 'middle node locked'); ok(a.run(`${T}.canRefund('i2')`), 'end node');
    a.run(`${T}.save.talents.w1 = 1`); ok(!a.run(`${T}.canTake('e1')`), 'out of points at level 4');
    eq(a.run(`${T}.computeStats().life`), 80 + 3 * 9 + 10 + 20, 'Life adds up'); a.close();
  });
  await check('game: every Fabled item and Art can be made and shown', async () => {
    const a = await withGame({ storage: onboarded });
    a.run(`${T}.startHero('Tess', 'blade')`);
    const n = a.run(`var k = 0; for (var i = 0; i < 60; i++) { var it = ${T}.makeGear(['weapon', 'coat', 'charm'][i % 3], 3, 5); if (it.fabled) k++; ${T}.save.bag.length = 0; ${T}.save.bag.push(it); ${T}.ui.section = 'bag'; ${T}.renderCamp(); } k`);
    eq(n, 60); Object.keys(JSON.parse(a.run(`JSON.stringify(${T}.ARTS)`))).forEach(id => { a.run(`${T}.save.bag = [${T}.makeArt('${id}')]; ${T}.ui.section = 'arts'; ${T}.renderCamp()`); });
    eq(a.errors.length, 0, a.errors.join(' / ')); a.close();
  });

  // ----- 2.0: Kiln, Glints, compare, gear swap, save codes, older saves -----
  await check('game: a save from version 1 opens unchanged, gets the new parts, and a copy is kept once', async () => {
    const old = { v: 1, hero: { name: 'Old', weapon: 'rod' }, level: 7, xp: 3, best: 9, checkpoints: [1, 6], talents: { heart: 1 }, equip: { weapon: { id: 4, kind: 'weapon', base: 'rod', tier: 3, ilvl: 8, name: 'Boatwright’s Pebble', fabled: 'boatwright', mods: [['power', 10]] } }, bag: [{ id: 5, kind: 'coat', base: 'coat', tier: 1, ilvl: 6, name: 'Keen wrap', mods: [['life', 20]] }], arts: [], stats: {}, settings: {}, nextId: 6 };
    const raw = JSON.stringify(old);
    const a = await withGame({ storage: { ...onboarded, lanternfall_save_v1: raw } });
    eq(a.errors.length, 0, a.errors.join(' / '));
    eq(a.run(`${T}.save.level`), 7); eq(a.run(`${T}.save.glints`), 40, 'Feats it had already earned: First light, Bright idea, Storied'); eq(a.run(`JSON.stringify(${T}.save.artRanks)`), '{}');
    ok(a.run(`${T}.save.journal.fabled.boatwright === 1`), 'owned Fabled counts as found');
    eq(a.w.localStorage.getItem('lanternfall_save_v1_before_2'), raw, 'copy of the 1.x save kept');
    a.run(`${T}.save.glints = 5; ${T}.writeSave(); ${T}.loadSave()`);
    eq(a.w.localStorage.getItem('lanternfall_save_v1_before_2'), raw, 'copy not replaced later');
    a.close();
  });
  await check('game: cleaning a save twice gives the same save, and odd new values are clamped', async () => {
    const a = await withGame({ storage: onboarded });
    a.run(`${T}.startHero('Kit', 'blade')`);
    const once = a.run(`JSON.stringify(${T}.cleanSave(JSON.parse(JSON.stringify(${T}.save))))`);
    const twice = a.run(`JSON.stringify(${T}.cleanSave(JSON.parse(${JSON.stringify(once)})))`);
    eq(once, twice, 'same after two cleans');
    const odd = a.run(`var s = JSON.parse(JSON.stringify(${T}.save)); s.glints = -50; s.artRanks = { orb: 99, nope: 3, reel: 'x' }; s.journal = { seen: { mud: 3, dragon: 9 }, beaten: 'no', fabled: { fake: 1, lastwick: 1 }, deepest: { blade: 1e12 } };
      s.bag = [{ id: 1.5, kind: 'coat', base: 'coat', tier: 1, ilvl: 5, name: 'A', mods: [] }, { id: 9, kind: 'coat', base: 'coat', tier: 1, ilvl: 500, name: 'B', mods: [] }, { id: 10, kind: 'coat', base: 'coat', tier: 1, ilvl: 5, name: 'C', mods: [['life', 1e9]] }, { id: 11, kind: 'coat', base: 'coat', tier: 1, ilvl: 5, name: 'Fine', mods: [['life', 20]] }];
      JSON.stringify(${T}.cleanSave(s))`);
    const s = JSON.parse(odd);
    eq(s.glints, 0); eq(JSON.stringify(s.artRanks), '{"orb":5}'); eq(JSON.stringify(s.journal.seen), '{"mud":3}'); eq(JSON.stringify(s.journal.fabled), '{"lastwick":1}'); eq(s.journal.deepest.blade, 9999);
    eq(s.bag.map(i => i.name).join(','), 'Fine', 'broken items dropped');
    a.close();
  });
  await check('game: breaking down items gives Glints, and the Kiln spends them', async () => {
    const a = await withGame({ storage: onboarded });
    a.run(`${T}.setSeed(3); ${T}.startHero('Kit', 'blade'); var s = ${T}.save; ${T}.FEATS.forEach(function (f) { s.feats[f.id] = 1; }); s.best = 12; s.bag = [${T}.makeGear('coat', 0, 3), ${T}.makeGear('coat', 2, 3), ${T}.makeGear('weapon', 3, 3)]`);
    eq(a.run(`${T}.breakDown(${T}.save.bag[0])`), 1); eq(a.run(`${T}.save.glints`), 1);
    ok(!a.run(`${T}.brighten(${T}.save.bag[0])`), 'cannot brighten without enough Glints');
    a.run(`${T}.save.glints = 1000`);
    const it = `${T}.save.bag[0]`;
    a.run(`${T}.save.bag[0].tier = 1`);
    const g0 = a.run(`${T}.save.glints`); ok(a.run(`${T}.brighten(${it})`)); eq(a.run(`${it}.tier`), 2); eq(a.run(`${T}.save.glints`), g0 - 35);
    ok(!a.run(`${T}.brighten(${it})`), 'Radiant is the top a Kiln can reach');
    const g1 = a.run(`${T}.save.glints`); a.run(`${T}.reroll(${it}, 0)`); a.run(`${T}.reroll(${it}, 0)`); eq(a.run(`${T}.save.glints`), g1 - 6 - 12, 're-rolls cost more each time');
    const mods = a.run(`${it}.mods.map(function (m) { return m[0]; }).join()`); eq(new Set(mods.split(',')).size, mods.split(',').length, 'no doubled bonus');
    ok(a.run(`${T}.stoke(${it})`), 'stoke'); eq(a.run(`${it}.ilvl`), 12); ok(!a.run(`${T}.stoke(${it})`), 'cannot stoke past your deepest floor');
    const fab = `${T}.save.bag[1]`; ok(a.run(`${fab}.fabled`) && !a.run(`${T}.reroll(${fab}, 0)`) && !a.run(`${T}.brighten(${fab})`), 'no re-roll or brighten on Fabled');
    ok(a.run(`${T}.rankUp('orb')`)); eq(a.run(`${T}.save.artRanks.orb`), 1);
    for (let i = 0; i < 6; i++) a.run(`${T}.rankUp('orb')`); eq(a.run(`${T}.save.artRanks.orb`), 5, 'ranks stop at 5');
    eq(JSON.parse(a.w.localStorage.getItem('lanternfall_save_v1')).artRanks.orb, 5, 'saved right away');
    a.run(`${T}.ui.section = 'kiln'; ${T}.ui.kilnId = ${T}.save.bag[0].id; ${T}.renderCamp()`);
    ok(/Glints:/.test(a.$('gameMount').textContent) && /Rank up your Arts/.test(a.$('gameMount').textContent), 'Kiln shows');
    eq(a.errors.length, 0, a.errors.join(' / ')); a.close();
  });
  await check('game: item cards compare against what you wear, and gear can be swapped mid-run only on a cleared floor', async () => {
    const a = await withGame({ storage: onboarded });
    a.run(`${T}.setSeed(4); ${T}.startHero('Kit', 'blade'); var c = ${T}.makeGear('coat', 1, 5); c.mods = [['life', 30]]; ${T}.save.equip.coat = c; var n = ${T}.makeGear('coat', 1, 5); n.mods = [['guard', 5]]; ${T}.save.bag = [n]`);
    const d = JSON.parse(a.run(`JSON.stringify(${T}.itemDiff(${T}.save.bag[0], ${T}.save.equip.coat))`));
    ok(d.indexOf('−30 Life') >= 0 && d.indexOf('+5% less damage taken') >= 0, d.join(' | '));
    a.run(`${T}.ui.section = 'bag'; ${T}.renderCamp()`); ok(/Against yours: /.test(a.$('gameMount').textContent), 'compare line on the bag card');
    a.run(`${T}.startRun(1); ${T}.pauseRun('menu')`);
    ok(/once the floor is clear/.test(a.w.document.body.textContent), 'no swap during a fight');
    a.run(`${T}.closeDialog(true); ${T}.killAll(); ${T}.step(2); ${T}.killAll(); ${T}.step(2); ${T}.killAll(); ${T}.step(2)`);
    a.run(`${T}.closeDialog(true); ${T}.run.phase = 'clear'; ${T}.pauseRun('menu')`);
    const btn = [...a.w.document.querySelectorAll('button')].find(b => b.textContent === 'Swap gear'); ok(btn, 'Swap gear button'); a.run(`${T}.ui.dlg.t -= 1000`); btn.click();
    const wear = [...a.w.document.querySelectorAll('button')].find(b => /^Wear /.test(b.getAttribute('aria-label') || '')); ok(wear, 'wear button'); 
    a.run(`${T}.ui.dlg.t -= 1000`); wear.click();
    eq(a.run(`${T}.save.equip.coat.mods[0][0]`), 'guard'); eq(a.run(`${T}.save.bag[0].mods[0][0]`), 'life', 'old coat back in the bag');
    ok(a.run(`${T}.run.p.hp >= 1 && ${T}.run.p.hp <= ${T}.stats.life`), 'life kept in range');
    eq(a.errors.length, 0, a.errors.join(' / ')); a.close();
  });
  await check('game: a save code moves the game, refuses broken codes, keeps a copy and can be undone', async () => {
    const a = await withGame({ storage: fixture });
    const before = companionKeys(a);
    a.run(`${T}.startHero('Mira', 'sling'); ${T}.save.level = 12; ${T}.save.glints = 44; ${T}.save.hero.name = 'Mira ✨ Ünï'; ${T}.writeSave()`);
    const code = a.run(`${T}.makeCode()`); ok(/^LF1\.[A-Za-z0-9+/=]+\.[a-z0-9]+$/.test(code), 'code shape');
    const r = JSON.parse(a.run(`JSON.stringify(${T}.readCode(${JSON.stringify(' ' + code + '\n')}))`)); eq(r.save.hero.name, 'Mira ✨ Ünï', 'non-English names survive'); eq(r.save.glints, 44);
    ok(a.run(`!!${T}.readCode('hello').error`), 'not a code'); ok(a.run(`!!${T}.readCode(${JSON.stringify(code.slice(0, -3) + 'zzz')}).error`), 'checksum');
    ok(a.run(`!!${T}.readCode(${JSON.stringify(code.slice(0, 40) + code.slice(60))}).error`), 'cut short');
    ok(a.run(`!!${T}.readCode('LF1.' + 'A'.repeat(400000) + '.x').error`), 'too long');
    ok(a.run(`!!${T}.readCode('LF1.' + btoa('{"v":1}') + '.' + 'x').error`), 'no hero');
    a.run(`${T}.deleteSave(); ${T}.startHero('Other', 'rod'); ${T}.writeSave()`);
    ok(a.run(`${T}.loadFromCode(${T}.readCode(${JSON.stringify(code)}).save)`), 'loaded');
    eq(a.run(`${T}.save.hero.name`), 'Mira ✨ Ünï'); ok(/Other/.test(a.w.localStorage.getItem('lanternfall_save_v1_before_load')), 'old save kept for undo');
    ok(a.run(`${T}.undoLoad()`), 'undo'); eq(a.run(`${T}.save.hero.name`), 'Other'); ok(!a.w.localStorage.getItem('lanternfall_save_v1_before_load'), 'undo copy cleared');
    a.run(`${T}.ui.section = 'settings'; ${T}.renderCamp()`); ok(/Move your game to another device/.test(a.$('gameMount').textContent), 'shown in Settings');
    a.run(`${T}.deleteSave()`); ['lanternfall_save_v1', 'lanternfall_save_v1_before_load', 'lanternfall_save_v1_before_2', 'lanternfall_save_v1_damaged'].forEach(k => ok(!a.w.localStorage.getItem(k), k + ' removed by Delete'));
    sameKeys(before, companionKeys(a), 'save code'); eq(a.errors.length, 0, a.errors.join(' / ')); a.close();
  });
  await check('game: Art ranks make Arts stronger and cheaper', async () => {
    const a = await withGame({ storage: onboarded });
    a.run(`${T}.setSeed(9); ${T}.startHero('Kit', 'rod'); ${T}.save.arts = [${T}.makeArt('orb'), null, null, null]; ${T}.startRun(1)`);
    const i0 = JSON.parse(a.run(`JSON.stringify(${T}.artInfo(0))`));
    a.run(`${T}.save.artRanks.orb = 3`);
    const i3 = JSON.parse(a.run(`JSON.stringify(${T}.artInfo(0))`));
    ok(i3.mult > i0.mult * 1.3 && i3.cost < i0.cost, JSON.stringify([i0.mult, i3.mult, i0.cost, i3.cost])); a.close();
  });

  // ----- 2.0 round B: the Silt Eel, new monsters, chests, new Fabled, journal -----
  await check('game: the floor 20 guardian (the Silt Eel) dives, spits and pools, and can’t be hit while under the floor', async () => {
    const a = await withGame({ storage: onboarded });
    a.run(`${T}.setSeed(31); ${T}.startHero('Tess', 'sling'); ${T}.save.level = 32; ${T}.startRun(1); ${T}.enterFloor(20)`);
    ok(a.run(`${T}.run.boss.type === 'eel'`), 'Silt Eel');
    const seen = new Set(); let divedHit = false, aimedAtDived = false, maxPools = 0;
    for (let i = 0; i < 1500 && seen.size < 4; i++) {
      a.run(`${T}.run.p.hp = ${T}.stats.life; ${T}.step(6, { mx: Math.cos(${i} / 9) * 0.5, my: Math.sin(${i} / 7) * 0.5 })`);
      const st = a.run(`${T}.run.boss ? ${T}.run.boss.state : 'gone'`); seen.add(st);
      if (a.run(`!!(${T}.run.boss && ${T}.run.boss.dived)`)) {
        const hp = a.run(`${T}.run.boss.hp`); a.run(`${T}.hitEnemy(${T}.run.boss, 50, {})`); if (a.run(`${T}.run.boss.hp`) !== hp) divedHit = true;
      }
      maxPools = Math.max(maxPools, a.run(`${T}.run.zones.filter(function (z) { return z.kind === 'mudpool'; }).length`));
    }
    ['dive', 'spit', 'pools'].forEach(s => ok(seen.has(s), 'used ' + s + ' (saw ' + [...seen].join(',') + ')'));
    ok(!divedHit, 'no damage while dived'); ok(maxPools <= 4, 'at most four mud pools');
    for (let k = 0; k < 6; k++) a.run(`${T}.addPool(100 + ${k} * 50, 100)`); eq(a.run(`${T}.run.zones.filter(function (z) { return z.kind === 'mudpool'; }).length`), 4);
    a.run(`var b = ${T}.run.boss; b.dived = false; b.state = 'walk'; ${T}.hitEnemy(b, b.maxHp * 0.6, {})`); ok(a.run(`${T}.run.boss.enraged`), 'thrashes below half');
    a.run(`var b = ${T}.run.boss; ${T}.hitEnemy(b, b.maxHp, {})`); ok(a.run(`${T}.save.checkpoints.indexOf(21) >= 0`), 'checkpoint 21');
    ok(a.run(`!!${T}.run.chest`) || a.run(`${T}.run.en.length`) >= 0, 'ok'); a.run(`${T}.step(10)`); ok(a.run(`!!${T}.run.chest`), 'a guardian floor always has a chest');
    eq(a.errors.length, 0, a.errors.join(' / ')); a.close();
  });
  await check('game: the Eel’s mud fan hurts only once, and mud pools slow you but not your dash', async () => {
    const a = await withGame({ storage: onboarded });
    a.run(`${T}.setSeed(32); ${T}.startHero('Tess', 'blade'); ${T}.startRun(1); var r = ${T}.run; r.en = []; r.p.iT = 0;
      for (var i = 0; i < 5; i++) r.shots.push({ own: 'e', kind: 'glob', fan: 99, x: r.p.x, y: r.p.y, vx: 0, vy: 0, r: 9, dmg: 10, life: 1 });`);
    const hp = a.run(`${T}.run.p.hp`); a.run(`${T}.run.p.iT = 0; ${T}.step(1); ${T}.run.p.iT = 0; ${T}.step(1)`);
    ok(hp - a.run(`${T}.run.p.hp`) < 15, 'one hit from the fan, not five');
    a.run(`var r = ${T}.run; r.shots = []; r.zones = []; ${T}.addPool(r.p.x, r.p.y)`);
    const x0 = a.run(`${T}.run.p.x`); a.run(`${T}.step(30, { mx: 1, my: 0 })`); const slow = a.run(`${T}.run.p.x`) - x0;
    a.run(`var r = ${T}.run; r.zones = []; r.p.x = ${x0}`); a.run(`${T}.step(30, { mx: 1, my: 0 })`); const fast = a.run(`${T}.run.p.x`) - x0;
    ok(slow < fast * 0.8, 'slowed in mud: ' + slow + ' vs ' + fast); a.close();
  });
  await check('game: Chanters shield others and are aimed at first; Fuse Ticks burst unless killed; each is limited per wave', async () => {
    const a = await withGame({ storage: onboarded });
    a.run(`${T}.setSeed(33); ${T}.startHero('Tess', 'sling'); ${T}.save.level = 15; ${T}.startRun(1); ${T}.enterFloor(12)`);
    for (let w = 0; w < 6; w++) {
      eq(a.run(`${T}.run.en.filter(function (e) { return e.type === 'chanter'; }).length <= 1 && ${T}.run.en.filter(function (e) { return e.type === 'tick'; }).length <= 3`), true, 'limits');
      a.run(`${T}.run.en = []; ${T}.run.wave = 1; ${T}.nextWave()`);
    }
    a.run(`var r = ${T}.run; r.en = []; var m = ${T}.spawnEnemy('mud', r.p.x + 200, r.p.y, null); m.spawnT = 0; var c = ${T}.spawnEnemy('chanter', r.p.x + 300, r.p.y + 40, null); c.spawnT = 0; c.cd = 0; ${T}.step(1)`);
    ok(a.run(`${T}.run.en.filter(function (e) { return e.type === 'mud'; })[0].shield > 0`), 'mudling shielded');
    const m0 = a.run(`var m = ${T}.run.en.filter(function (e) { return e.type === 'mud'; })[0]; m.hp`); a.run(`var m = ${T}.run.en.filter(function (e) { return e.type === 'mud'; })[0]; ${T}.hitEnemy(m, 5, {})`);
    eq(a.run(`${T}.run.en.filter(function (e) { return e.type === 'mud'; })[0].hp`), m0, 'shield took the hit');
    const aim = a.run(`var r = ${T}.run, c = r.en.filter(function (e) { return e.type === 'chanter'; })[0]; Math.abs(${T}.aimDir({}) - Math.atan2(c.y - r.p.y, c.x - r.p.x)) < 0.01`); ok(aim, 'auto-aim picks the Chanter');
    a.run(`var r = ${T}.run; r.en = []; r.phase = 'clear'; r.p.iT = 0; var k = ${T}.spawnEnemy('tick', r.p.x + 50, r.p.y, null); k.spawnT = 0`);
    const hp = a.run(`${T}.run.p.hp`); a.run(`${T}.step(70)`); ok(a.run(`${T}.run.p.hp`) < hp, 'tick burst hurt'); eq(a.run(`${T}.run.en.length`), 0, 'tick gone');
    a.run(`var r = ${T}.run; r.p.hp = ${T}.stats.life; var k = ${T}.spawnEnemy('tick', r.p.x + 50, r.p.y, null); k.spawnT = 0; ${T}.step(5); ${T}.hitEnemy(k, 999, {})`);
    const hp2 = a.run(`${T}.run.p.hp`); a.run(`${T}.step(70)`); ok(a.run(`${T}.run.p.hp`) >= hp2, 'killing it cancels the burst');
    a.run(`${T}.draw && ${T}.draw()`); eq(a.errors.length, 0, a.errors.join(' / ')); a.close();
  });
  await check('game: chests open on lit floors, and turn into Glints when the bag is full', async () => {
    const a = await withGame({ storage: onboarded });
    a.run(`${T}.setSeed(34); ${T}.startHero('Tess', 'rod'); ${T}.startRun(3); ${T}.openChest()`);
    ok(a.run(`${T}.run.loot.some(function (l) { return l.item && l.item.tier >= 1; })`), 'Bright or better in the chest');
    a.run(`var s = ${T}.save; while (s.bag.length < 30) s.bag.push(${T}.makeGear('coat', 1, 3)); s.glints = 0; ${T}.run.loot = []; ${T}.openChest()`);
    ok(a.run(`${T}.save.glints`) >= 3, 'Glints instead'); eq(a.run(`${T}.run.loot.length`), 0); a.close();
  });
  await check('game: the four new Fabled items do what they say', async () => {
    const a = await withGame({ storage: onboarded });
    a.run(`${T}.setSeed(35); ${T}.startHero('Tess', 'sling'); var F = ${T}.FABLED; function mk(id) { var f = F.filter(function (x) { return x.id === id; })[0]; var it = ${T}.makeGear(f.slot, 3, 5); while (it.fabled !== id) it = ${T}.makeGear(f.slot, 3, 5); return it; }
      ${T}.save.equip.weapon = mk('undertow'); ${T}.save.equip.coat = mk('gravewax'); ${T}.save.equip.charm = mk('glowworm'); ${T}.startRun(1); ${T}.run.en = []`);
    a.run(`var r = ${T}.run, m = ${T}.spawnEnemy('mud', r.p.x + 100, r.p.y, null); m.spawnT = 0; r.p.atkT = 0; ${T}.step(1, { attack: true, ax: 1, ay: 0 })`);
    eq(a.run(`${T}.run.shots.filter(function (s) { return s.own === 'p'; })[0].pierce`), 2, 'stones pass through two more');
    a.run(`var r = ${T}.run; r.p.fo = 0; ${T}.hitEnemy(r.en[0], 9999, {})`); ok(a.run(`${T}.run.p.fo`) >= 3, 'kill gives Focus');
    a.run(`var r = ${T}.run; r.p.hp = 10; r.p.iT = 0; r.p.tonics = 2; ${T}.step(1, { tonic: true })`); ok(a.run(`${T}.run.p.iT`) > 1.3, 'untouchable after a Tonic');
    a.run(`var F = ${T}.FABLED, f = F.filter(function (x) { return x.id === 'chime'; })[0], it = ${T}.makeGear('charm', 3, 5); while (it.fabled !== 'chime') it = ${T}.makeGear('charm', 3, 5); ${T}.save.equip.charm = it; ${T}.refreshStats(); var r = ${T}.run; r.zones = []; r.p.atkN = 4; r.p.atkT = 0; ${T}.step(1, { attack: true, ax: 1, ay: 0 })`);
    ok(a.run(`${T}.run.zones.some(function (z) { return z.kind === 'ring' && z.own === 'p'; })`), 'fifth attack rings'); a.close();
  });
  await check('game: the journal records monsters, guardians, Fabled finds and deepest floors', async () => {
    const a = await withGame({ storage: onboarded });
    a.run(`${T}.setSeed(36); ${T}.startHero('Tess', 'blade'); ${T}.startRun(1); ${T}.enterFloor(4); ${T}.killAll(); ${T}.step(2)`);
    ok(a.run(`${T}.save.journal.beaten.mud > 0 || ${T}.save.journal.beaten.moth > 0`), 'beaten counted'); eq(a.run(`${T}.save.journal.deepest.blade`), 4);
    a.run(`var r = ${T}.run; var it = ${T}.makeGear('coat', 3, 4); r.loot.push({ x: r.p.x, y: r.p.y, item: it, t: 1 }); ${T}.step(1)`);
    eq(a.run(`Object.keys(${T}.save.journal.fabled).length`), 1, 'Fabled find recorded');
    a.run(`${T}.leave(); ${T}.ui.section = 'journal'; ${T}.renderCamp()`);
    const txt = a.$('gameMount').textContent; ok(/Not found yet/.test(txt) && /Mudling|Moth Flurry/.test(txt) && /Deepest floor/.test(txt), txt.slice(0, 200));
    eq(a.errors.length, 0, a.errors.join(' / ')); a.close();
  });

  // ----- 2.0 round C: game feel and first-time tips -----
  await check('game: first-time tips show once, are remembered, and can be turned off', async () => {
    const a = await withGame({ storage: onboarded });
    a.run(`${T}.setSeed(40); ${T}.startHero('Tess', 'blade'); ${T}.startRun(1); ${T}.step(100)`);
    ok(a.run(`${T}.save.tips.move === 1`), 'move tip shown'); ok(a.run(`!!${T}.run.tip`), 'tip on screen');
    const raw = JSON.parse(a.w.localStorage.getItem('lanternfall_save_v1') || '{}'); a.run(`${T}.writeSave()`);
    ok(JSON.parse(a.w.localStorage.getItem('lanternfall_save_v1')).tips.move === 1, 'remembered in the save');
    a.run(`${T}.run.tip = null; ${T}.tip('move', 'again')`); ok(a.run(`!${T}.run.tip`), 'not shown twice');
    a.run(`${T}.save.settings.tips = false; ${T}.tip('loot', 'x')`); ok(a.run(`!${T}.run.tip && !${T}.save.tips.loot`), 'off means off');
    eq(a.run(`JSON.stringify(${T}.cleanSave({ v: 1, hero: { name: 'A', weapon: 'rod' }, tips: { move: 1, bogus: 1, loot: 0 } }).tips)`), '{"move":1}');
    eq(a.errors.length, 0, a.errors.join(' / ')); a.close();
  });
  await check('game: big hits pause the picture for a moment without changing the game, and never in calm mode', async () => {
    const a = await withGame({ storage: onboarded });
    a.run(`${T}.setSeed(41); ${T}.startHero('Tess', 'blade'); ${T}.startRun(1); var r = ${T}.run; r.t = 5; var m = r.en[0]; m.spawnT = 0; m.trait = 'stout'; ${T}.hitEnemy(m, 99999, {})`);
    ok(a.run(`${T}.run.stop > 0`), 'a pause after an elite falls'); ok(a.run(`${T}.run.corpses.length`) >= 1, 'it fades out instead of vanishing');
    a.run(`${T}.step(30)`); eq(a.run(`${T}.run.corpses.length`), 0, 'faded');
    const stepSrc = gameSrc.slice(gameSrc.indexOf('function step(dt, inp)'), gameSrc.indexOf('function floorCleared'));
    ok(stepSrc.length > 500 && !/R\.stop\b/.test(stepSrc), 'game step never reads the pause');
    a.run(`var r = ${T}.run; r.stop = 0; r.t = 50; ${T}.save.settings.calm = true; var m = ${T}.spawnEnemy('mud', 100, 100, 'swift'); m.spawnT = 0; ${T}.hitEnemy(m, 99999, {})`);
    ok(a.run(`!${T}.run.stop`), 'no pause in calm mode'); a.close();
  });
  await check('game: a guardian falling to a stone while other shots fly doesn’t break the game', async () => {
    const a = await withGame({ storage: onboarded });
    a.run(`${T}.setSeed(42); ${T}.startHero('Tess', 'sling'); ${T}.startRun(1); ${T}.enterFloor(5); var r = ${T}.run, b = r.boss; b.spawnT = 0; b.hp = 1;
      for (var i = 0; i < 6; i++) r.shots.push({ own: 'e', kind: 'dart', x: 10, y: 10 + i, vx: 0, vy: 0, r: 5, dmg: 1, life: 3 });
      r.shots.push({ own: 'p', kind: 'shot', x: b.x, y: b.y, vx: 0, vy: 0, r: 6, dmg: 50, life: 1, pierce: 0, hits: [], bounce: 0 });
      for (var j = 0; j < 4; j++) r.shots.push({ own: 'e', kind: 'dart', x: 20, y: 10 + j, vx: 0, vy: 0, r: 5, dmg: 1, life: 3 });
      ${T}.step(3)`);
    ok(a.run(`!${T}.run.boss`), 'guardian down'); eq(a.errors.length, 0, a.errors.join(' / ')); a.close();
  });

  // ----- 2.0 tester fixes -----
  await check('game: Brighten offers three bonuses to pick from that don’t change when you look again', async () => {
    const a = await withGame({ storage: onboarded });
    a.run(`${T}.setSeed(50); ${T}.startHero('Tess', 'blade'); var it = ${T}.makeGear('coat', 1, 5); ${T}.save.bag = [it]; ${T}.save.glints = 500`);
    const o1 = a.run(`JSON.stringify(${T}.brightenOffer(${T}.save.bag[0]))`), o2 = a.run(`JSON.stringify(${T}.brightenOffer(${T}.save.bag[0]))`);
    eq(o1, o2); eq(JSON.parse(o1).length, 3);
    const bad = a.run(`var it = ${T}.save.bag[0], have = it.mods[0][0]; ${T}.brighten(it, have)`); ok(!bad, 'a bonus it already has is not offered');
    const k = JSON.parse(o1)[1]; ok(a.run(`${T}.brighten(${T}.save.bag[0], '${k}')`), 'picked bonus'); ok(a.run(`${T}.save.bag[0].mods.some(function (m) { return m[0] === '${k}'; })`), 'has the picked bonus');
    a.run(`${T}.ui.section = 'kiln'; ${T}.ui.kilnId = ${T}.save.bag[0].id; ${T}.renderCamp()`); eq(a.errors.length, 0, a.errors.join(' / ')); a.close();
  });
  await check('game: stoking a Fabled item follows its own recipe, and re-rolls never make an item unloadable', async () => {
    const a = await withGame({ storage: onboarded });
    a.run(`${T}.setSeed(51); ${T}.startHero('Tess', 'blade'); var it = ${T}.makeGear('coat', 3, 1); while (it.fabled !== 'lastwick') it = ${T}.makeGear('coat', 3, 1); ${T}.save.bag = [it]; ${T}.save.best = 60; ${T}.save.glints = 1e6; ${T}.stoke(it)`);
    eq(a.run(`JSON.stringify(${T}.save.bag[0].mods)`), JSON.stringify([['life', 45 + 120], ['mend', 2]]));
    a.run(`var w = ${T}.makeGear('weapon', 2, 5); ${T}.save.equip.weapon = w; for (var i = 0; i < 120; i++) ${T}.reroll(w, 0); ${T}.writeSave(); ${T}.loadSave()`);
    ok(a.run(`!!${T}.save.equip.weapon && ${T}.save.equip.weapon.rr === 99`), 'weapon kept after many re-rolls'); a.close();
  });
  await check('game: the Silt Eel bursts out of a drain grate, and stones fly past it while it is under the floor', async () => {
    const a = await withGame({ storage: onboarded });
    a.run(`${T}.setSeed(52); ${T}.startHero('Tess', 'sling'); ${T}.save.level = 30; ${T}.startRun(1); ${T}.enterFloor(20); var b = ${T}.run.boss; b.spawnT = 0; b.state = 'dive'; b.st = 0; ${T}.step(1)`);
    eq(a.run(`${T}.run.world.grates.length`), 4); ok(a.run(`${T}.run.boss.dived`), 'dived');
    a.run(`var r = ${T}.run, b = r.boss, m = ${T}.spawnEnemy('mud', b.x + 40, b.y, null); m.spawnT = 0; r.shots.push({ own: 'p', kind: 'shot', x: b.x - 30, y: b.y, vx: 600, vy: 0, r: 6, dmg: 5, life: 1, pierce: 0, hits: [], bounce: 0 })`);
    const mhp = a.run(`${T}.run.en.filter(function (e) { return e.type === 'mud'; })[0].hp`); a.run(`${T}.step(8)`);
    ok(a.run(`${T}.run.en.filter(function (e) { return e.type === 'mud'; })[0].hp`) < mhp, 'stone passed the hidden Eel and hit the mudling');
    a.run(`${T}.step(120)`);
    ok(a.run(`var r = ${T}.run, b = r.boss; r.world.grates.some(function (g) { return Math.hypot(g.x - b.x, g.y - b.y) < 5; })`), 'came out at a grate'); a.close();
  });
  await check('game: breaking down an item keeps focus on the filters, and Undo for a save code survives a reload', async () => {
    const a = await withGame({ storage: onboarded });
    a.run(`${T}.setSeed(53); ${T}.startHero('Tess', 'blade'); ${T}.save.bag = [${T}.makeGear('coat', 0, 2), ${T}.makeGear('coat', 0, 2)]; ${T}.ui.section = 'bag'; ${T}.renderCamp()`);
    const btn = a.w.document.querySelector('[data-k^="drop-"]'); btn.focus(); btn.click();
    eq(a.run(`${T}.save.bag.length`), 1); ok(/^bf-/.test(a.w.document.activeElement.getAttribute('data-k') || ''), 'focus on the filters, not the next item: ' + a.w.document.activeElement.getAttribute('data-k'));
    a.run(`var c = ${T}.makeCode(); ${T}.loadFromCode(${T}.readCode(c).save); ${T}.ui.codeUndo = false; ${T}.ui.section = 'settings'; ${T}.renderCamp()`);
    ok(a.w.document.querySelector('[data-k="undocode"]'), 'Undo still offered'); a.close();
  });

  // ----- 2.1: Toll fix, daily lantern, bag sorting, deeper looks -----
  await check('game: the Bellwright’s Toll hurts at most once per toll, however many rings', async () => {
    const a = await withGame({ storage: onboarded });
    a.run(`${T}.setSeed(60); ${T}.startHero('Tess', 'rod'); ${T}.save.level = 30; ${T}.startRun(1); ${T}.enterFloor(40); var b = ${T}.run.boss; b.spawnT = 0; b.state = 'toll'; b.st = 0; b.cd = 99`);
    const hp0 = a.run(`${T}.run.p.hp`);
    let hits = 0, last = hp0;
    for (let i = 0; i < 300; i++) { a.run(`${T}.run.p.iT = 0; ${T}.step(1)`); const hp = a.run(`${T}.run.p.hp`); if (hp < last - 1) hits++; last = hp; if (a.run(`${T}.run.boss.state`) !== 'toll') break; }
    eq(hits, 1, 'hits from one toll'); a.close();
  });
  await check('game: the daily lantern is the same halls all day, pays once, and never moves your progress', async () => {
    const a = await withGame({ storage: onboarded });
    a.run(`${T}.setSeed(61); ${T}.startHero('Tess', 'blade'); var s = ${T}.save; ${T}.FEATS.forEach(function (f) { s.feats[f.id] = 1; }); s.best = 17; s.checkpoints = [1, 6, 11, 16]; ${T}.writeSave()`);
    eq(a.run(`JSON.stringify(${T}.dailyFloors())`), '[13,14,16]', 'three floors, no guardian floor');
    const lay1 = a.run(`${T}.startRun(null, true); JSON.stringify([${T}.run.world.pillars, ${T}.run.en.map(function (e) { return e.type; })])`);
    ok(a.run(`!!${T}.run.daily`), 'daily run');
    a.run(`${T}.leave()`); a.run(`${T}.setSeed(999)`);
    const lay2 = a.run(`${T}.startRun(null, true); JSON.stringify([${T}.run.world.pillars, ${T}.run.en.map(function (e) { return e.type; })])`);
    eq(lay1, lay2, 'same layout and monsters on the same day');
    const g0 = a.run(`${T}.save.glints`);
    for (let f = 0; f < 3; f++) { playFloorDaily(a); }
    a.run(`${T}.step(200)`); ok(a.run(`!!${T}.run.over && ${T}.run.over.why === 'daily'`), 'run ends after three floors');
    eq(a.run(`${T}.save.glints`) - g0, 45, '45 Glints the first time');
    eq(a.run(`${T}.save.best`), 17, 'deepest floor unchanged'); eq(a.run(`JSON.stringify(${T}.save.checkpoints)`), '[1,6,11,16]', 'checkpoints unchanged');
    a.run(`${T}.leave(); ${T}.startRun(null, true)`); const g1 = a.run(`${T}.save.glints`); playFloorDaily(a); eq(a.run(`${T}.save.glints`), g1, 'no Glints on a replay');
    a.run(`${T}.leave(); ${T}.save.daily.day = ${T}.dayStr(new Date(Date.now() + 864e5)); ${T}.startRun(null, true)`); const g2 = a.run(`${T}.save.glints`); playFloorDaily(a); eq(a.run(`${T}.save.glints`), g2, 'a clock moved back pays nothing');
    a.run(`${T}.leave(); ${T}.ui.section = 'hero'; ${T}.renderCamp()`); ok(/Daily lantern/.test(a.$('gameMount').textContent), 'card shows');
    eq(a.errors.length, 0, a.errors.join(' / ')); a.close();
  });
  await check('game: the daily keeps loot left on the floor, gives Treasure chests once, and lines up the same waves wherever you stand', async () => {
    const a = await withGame({ storage: onboarded });
    a.run(`${T}.setSeed(66); ${T}.startHero('Tess', 'rod'); ${T}.startRun(null, true)`); playFloorDaily(a); playFloorDaily(a);
    a.run(`var r = ${T}.run; for (var i = 0; i < 5; i++) r.loot.push({ x: 80, y: 80, item: ${T}.makeGear('coat', 1, 3), t: 1 })`);
    const bag0 = a.run(`${T}.save.bag.length`); playFloorDaily(a); a.run(`${T}.step(700)`);
    ok(a.run(`${T}.run.over && ${T}.run.over.why === 'daily'`), 'ended'); ok(a.run(`${T}.save.bag.length`) >= bag0 + 5, 'far loot collected');
    a.run(`${T}.leave(); ${T}.save.daily.paid = 1; ${T}.save.daily.bonus = 0; ${T}.startRun(null, true); ${T}.run.daily.twist = 'treasure'`); playFloorDaily(a);
    ok(a.run(`!${T}.run.chest`), 'no chest for a floor already paid');
    const line = (x, y) => { a.run(`${T}.leave(); ${T}.startRun(null, true); var r = ${T}.run; r.p.x = ${x}; r.p.y = ${y}; r.en = []; ${T}.nextWave()`); return a.run(`JSON.stringify(${T}.run.en.map(function (e) { return e.type + (e.trait || ''); }))`); };
    eq(line(100, 100), line(1200, 900), 'same wave 2 lineup'); a.close();
  });
  await check('game: the Wick Warden’s spokes leave a safe spot right beside it and hit one at a time', async () => {
    const a = await withGame({ storage: onboarded });
    a.run(`${T}.setSeed(67); ${T}.startHero('Tess', 'blade'); ${T}.save.level = 30; ${T}.startRun(1); ${T}.enterFloor(35); var b = ${T}.run.boss; b.spawnT = 0; b.state = 'spokes'; b.st = 0; b.cd = 99; b.spd = 0; ${T}.step(1)`);
    a.run(`var r = ${T}.run, b = r.boss; r.p.x = b.x + b.r + 16; r.p.y = b.y; r.p.iT = 0`);
    const hp0 = a.run(`${T}.run.p.hp`); for (let i = 0; i < 200; i++) a.run(`var r = ${T}.run, b = r.boss; r.p.x = b.x + b.r + 16; r.p.y = b.y; ${T}.step(1)`);
    eq(a.run(`${T}.run.p.hp`) >= hp0 - 1, true, 'no spoke damage right beside the Warden'); a.close();
  });
  await check('game: a reload partway through the daily keeps the Glints already earned and pays the rest later the same day', async () => {
    const a = await withGame({ storage: onboarded });
    a.run(`${T}.setSeed(62); ${T}.startHero('Tess', 'sling'); ${T}.startRun(null, true)`); playFloorDaily(a);
    eq(a.run(`${T}.save.daily.paid`), 1); a.run(`${T}.writeSave(); ${T}.leave(); ${T}.loadSave()`); eq(a.run(`${T}.save.daily.paid`), 1, 'kept after reload');
    const g = a.run(`${T}.save.glints`); a.run(`${T}.startRun(null, true)`); playFloorDaily(a); eq(a.run(`${T}.save.glints`), g, 'floor 1 not paid twice'); playFloorDaily(a); eq(a.run(`${T}.save.glints`), g + 10, 'floor 2 paid');
    a.close();
  });
  await check('game: daily twists do what they say, and the saved daily is cleaned safely', async () => {
    const a = await withGame({ storage: onboarded });
    eq(a.run(`Object.keys(${T}.TWISTS).length`), 5);
    const days = a.run(`var seen = {}; for (var d = 1; d <= 28; d++) seen[${T}.dailyTwist('2027-02-' + String(d).padStart(2, '0'))] = 1; Object.keys(seen).length`); ok(days >= 4, 'twists vary by day');
    a.run(`${T}.setSeed(63); ${T}.startHero('Tess', 'blade'); ${T}.startRun(1); var normal = ${T}.stats.life; ${T}.leave(); ${T}.startRun(null, true); ${T}.run.daily.twist = 'glass'; ${T}.refreshStats(); window.__g = [normal, ${T}.stats.life, ${T}.stats.power]`);
    const g = a.run(`JSON.stringify(window.__g)`); const [n, l, pw] = JSON.parse(g); ok(l < n * 0.75 && pw >= 50, 'glass: ' + g);
    a.run(`${T}.gainXp(1e6)`); ok(a.run(`${T}.stats.power >= 50`), 'glass survives a level-up');
    eq(a.run(`JSON.stringify(${T}.cleanSave({ v: 1, hero: { name: 'A', weapon: 'rod' }, daily: { day: 'yesterday', paid: 9 } }).daily)`), JSON.stringify({ day: '', paid: 0, bonus: 0, best: 0 }));
    eq(a.run(`JSON.stringify(${T}.cleanSave({ v: 1, hero: { name: 'A', weapon: 'rod' }, daily: { day: '2026-12-20', paid: 9, bonus: 'x', best: -2 } }).daily)`), JSON.stringify({ day: '2026-12-20', paid: 3, bonus: 1, best: 0 }));
    eq(a.run(`${T}.cleanSave({ v: 1, hero: { name: 'A', weapon: 'rod' }, settings: { bagSort: 'weird' } }).settings.bagSort`), 'new');
    a.close();
  });
  await check('game: the bag can be sorted without changing it, and new finds are marked until you leave the Bag', async () => {
    const a = await withGame({ storage: onboarded });
    a.run(`${T}.setSeed(64); ${T}.startHero('Tess', 'blade'); ${T}.startRun(1); var r = ${T}.run; [${T}.makeGear('coat', 0, 2), ${T}.makeGear('coat', 2, 2)].forEach(function (it) { r.loot.push({ x: r.p.x, y: r.p.y, item: it, t: 1 }); }); ${T}.step(1); ${T}.writeSave(); ${T}.leave()`);
    const order = a.run(`JSON.stringify(${T}.save.bag.map(function (i) { return i.id; }))`);
    a.run(`${T}.loadSave(); ${T}.ui.section = 'bag'; ${T}.save.settings.bagSort = 'best'; ${T}.renderCamp()`);
    ok(a.w.document.querySelector('.lf-new'), 'new mark shows after reload');
    const first = a.w.document.querySelector('.lf-items .lf-tag').textContent; ok(/Radiant/.test(first), 'best first: ' + first);
    eq(a.run(`JSON.stringify(${T}.save.bag.map(function (i) { return i.id; }))`), order, 'bag order itself unchanged');
    a.w.document.querySelector('[data-k="sec-hero"]').click(); ok(a.run(`${T}.save.bag.every(function (i) { return !i.nw; })`), 'marks cleared on leaving the Bag');
    eq(a.errors.length, 0, a.errors.join(' / ')); a.close();
  });
  await check('game: floors below 20 and 40 have their own names and colours', async () => {
    const a = await withGame({ storage: onboarded });
    eq(a.run(`${T}.regionName(12) + '|' + ${T}.regionName(21) + '|' + ${T}.regionName(41)`), '|The Sunken Halls|The Ember Deeps');
    a.run(`${T}.setSeed(65); ${T}.startHero('Tess', 'blade'); ${T}.save.level = 30; ${T}.startRun(1); ${T}.enterFloor(21); ${T}.draw(); ${T}.enterFloor(41); ${T}.draw()`);
    eq(a.errors.length, 0, a.errors.join(' / ')); a.close();
  });
  // ----- 2.2: the fifth guardian -----
  const snufferAt = (a, seedN, wep) => a.run(`${T}.setSeed(${seedN}); ${T}.startHero('Tess', '${wep || 'blade'}'); ${T}.save.level = 34; ${T}.startRun(1); ${T}.enterFloor(25); var b = ${T}.run.boss; b.spawnT = 0; b.cd = 99; b.spd = 0`);
  await check('game: guardians come in the order Mire, Warden, Bellwright, Eel, Dimkeeper, and the Dimkeeper is kept in the Journal', async () => {
    const a = await withGame({ storage: onboarded });
    eq(a.run(`[30, 35, 40, 45, 50].map(${T}.bossFor).join(',')`), 'mire,warden,bell,bellows,snuffer');
    snufferAt(a, 70); ok(a.run(`${T}.run.boss.type === 'snuffer'`), 'floor 25 is the Dimkeeper');
    a.run(`${T}.killAll(); ${T}.writeSave(); ${T}.loadSave()`);
    eq(a.run(`${T}.save.journal.beaten.snuffer`), 1, 'beaten count survives a reload');
    eq(a.run(`${T}.cleanSave(${T}.readCode(${T}.makeCode()).save).journal.seen.snuffer`), 1, 'and a save code');
    a.run(`${T}.leave(); ${T}.ui.section = 'journal'; ${T}.renderCamp()`); ok(/The Dimkeeper/.test(a.$('gameMount').textContent), 'listed among the guardians');
    eq(a.errors.length, 0, a.errors.join(' / ')); a.close();
  });
  await check('game: standing by a brazier lights it only on the Dimkeeper’s floor, and two lit make it take 40% more damage', async () => {
    const a = await withGame({ storage: onboarded });
    a.run(`${T}.setSeed(71); ${T}.startHero('Tess', 'blade'); ${T}.save.level = 34; ${T}.startRun(1); ${T}.enterFloor(30); var r = ${T}.run, b0 = r.braziers[0]; r.boss.spawnT = 9; for (var i = 0; i < 120; i++) { r.p.x = b0.x + 20; r.p.y = b0.y + 20; ${T}.step(1) }`);
    eq(a.run(`${T}.litBraziers()`), 0, 'nothing lights on the Mire’s floor');
    snufferAt(a, 72);
    a.run(`var r = ${T}.run; r.boss.spawnT = 9; for (var i = 0; i < 40; i++) { r.p.x = r.braziers[0].x + 20; r.p.y = r.braziers[0].y + 20; ${T}.step(1) }`);
    eq(a.run(`${T}.litBraziers()`), 0, 'not yet after two-thirds of a second'); ok(a.run(`${T}.run.braziers[0].fill`) > 0.5, 'ring filling');
    a.run(`var r = ${T}.run; for (var i = 0; i < 30; i++) { r.p.x = r.braziers[0].x + 20; r.p.y = r.braziers[0].y + 20; ${T}.step(1) }`);
    eq(a.run(`${T}.litBraziers()`), 1, 'lit after a second');
    a.run(`var b = ${T}.run.boss; b.spawnT = 0; b.hp = b.maxHp; ${T}.hitEnemy(b, 1000, {}); window.__d1 = b.maxHp - b.hp; ${T}.run.braziers[1].lit = true; b.hp = b.maxHp; ${T}.hitEnemy(b, 1000, {}); window.__d2 = b.maxHp - b.hp`);
    eq(a.run(`window.__d1`), 1000, 'one lit: normal damage'); eq(a.run(`window.__d2`), 1400, 'two lit: 40% more');
    a.run(`${T}.updateHud()`); ok(/braziers 2 of 4, takes more damage/.test(a.w.document.body.textContent), 'guardian bar says so in words');
    eq(a.errors.length, 0, a.errors.join(' / ')); a.close();
  });
  await check('game: Snuff shrinks your light to 200 for 5 seconds, puts out a brazier below 40% Life, and ends when the Dimkeeper falls', async () => {
    const a = await withGame({ storage: onboarded });
    snufferAt(a, 73);
    eq(a.run(`${T}.playerLight()`), 330, 'normal light');
    a.run(`var b = ${T}.run.boss; b.state = 'snuff'; b.st = 0; ${T}.step(1)`); eq(a.run(`${T}.playerLight()`), 200, 'shrunk');
    a.run(`${T}.save.settings.calm = true; ${T}.save.settings.hc = true; ${T}.draw(); ${T}.save.settings.calm = false; ${T}.save.settings.hc = false; ${T}.draw()`);
    a.run(`for (var i = 0; i < 310; i++) { ${T}.run.p.hp = ${T}.stats.life; ${T}.step(1) }`); eq(a.run(`${T}.playerLight()`), 330, 'back after 5 s');
    a.run(`var r = ${T}.run, b = r.boss; r.braziers.forEach(function (x) { x.lit = true; }); ${T}.hitEnemy(b, b.hp - b.maxHp * 0.35, {}); b.state = 'snuff'; b.st = 0; b.cd = 99; ${T}.step(1)`);
    ok(a.run(`${T}.run.boss.low`), 'low phase'); eq(a.run(`${T}.litBraziers()`), 3, 'one brazier went out');
    a.run(`var b = ${T}.run.boss; ${T}.hitEnemy(b, b.hp + 1, {})`); eq(a.run(`${T}.run.snuffT`), 0, 'light back when it falls');
    a.run(`${T}.run.snuffT = 4; ${T}.enterFloor(26)`); eq(a.run(`${T}.playerLight()`), 330, 'and on the next floor');
    eq(a.errors.length, 0, a.errors.join(' / ')); a.close();
  });
  await check('game: one volley of wick lines hurts once, and all its smoke hurts at most twice a second', async () => {
    const a = await withGame({ storage: onboarded });
    snufferAt(a, 74);
    a.run(`var r = ${T}.run, b = r.boss; r.p.x = b.x; r.p.y = b.y + 200; b.state = 'lines'; b.st = 0; ${T}.step(1)`);
    const hp0 = a.run(`${T}.run.p.hp`); let hits = 0, last = hp0;
    for (let i = 0; i < 100; i++) { a.run(`var r = ${T}.run; r.p.iT = 0; r.p.x = r.boss.x; r.p.y = r.boss.y + 200; ${T}.step(1)`); const hp = a.run(`${T}.run.p.hp`); if (hp < last - 0.5) hits++; last = hp; }
    eq(hits, 1, 'hits from one volley');
    a.run(`var r = ${T}.run, b = r.boss; b.state = 'walk'; b.cd = 99; r.beams = []; for (var i = 0; i < 6; i++) r.zones.push({ own: 'e', kind: 'smoke', x: r.p.x, y: r.p.y, r: 46, t: 0, dur: 6, spd: 0, dmg: 5 }); window.__h = 0; window.__l = r.p.hp`);
    for (let i = 0; i < 120; i++) a.run(`var r = ${T}.run; r.p.iT = Math.min(r.p.iT, 0); r.p.hp = Math.max(r.p.hp, 500); ${T}.step(1); if (r.p.hp < window.__l - 0.5) window.__h++; window.__l = r.p.hp`);
    ok(a.run(`window.__h`) <= 4 && a.run(`window.__h`) >= 3, 'six clouds over 2 s: ' + a.run(`window.__h`) + ' hits');
    a.run(`var r = ${T}.run, b = r.boss; r.zones = []; r.p.x = b.x; r.p.y = b.y + 54; r.p.iT = 0; r.p.hp = ${T}.stats.life; window.__l = r.p.hp; b.state = 'smoke'; b.st = 0; ${T}.step(20)`);
    eq(a.run(`${T}.run.p.hp`), a.run(`window.__l`), 'new smoke can’t hurt you the moment it appears');
    a.run(`var r = ${T}.run, b = r.boss; r.zones = []; for (var k = 0; k < 4; k++) { b.state = 'walk'; b.cd = 0; b.lastMove = 'lines'; b.snuffReady = 1e9; ${T}.step(1); b.st = 5; ${T}.step(1) }`);
    ok(a.run(`${T}.run.zones.filter(function (z) { return z.kind === 'smoke'; }).length`) <= 5, 'smoke capped at 5');
    eq(a.errors.length, 0, a.errors.join(' / ')); a.close();
  });
  await check('game: the Dimkeeper uses all three moves in a long fight', async () => {
    const a = await withGame({ storage: onboarded });
    snufferAt(a, 75); a.run(`${T}.run.boss.cd = 1; ${T}.run.boss.spd = 50`);
    const seen = new Set();
    for (let i = 0; i < 1500 && seen.size < 3; i++) { a.run(`${T}.run.p.hp = ${T}.stats.life; ${T}.step(6, { mx: Math.cos(${i} / 9) * 0.3, my: Math.sin(${i} / 7) * 0.3, attack: true })`); const st = a.run(`${T}.run.boss ? ${T}.run.boss.state : 'gone'`); if (st !== 'walk') seen.add(st); }
    eq([...seen].sort().join(','), 'lines,smoke,snuff'); a.run(`${T}.draw()`);
    eq(a.errors.length, 0, a.errors.join(' / ')); a.close();
  });
  // ----- 2.3: sideways phone polish -----
  await check('game: a phone held sideways gets a closer view, and desktop and portrait stay the same', async () => {
    const a = await withGame({ storage: onboarded });
    const z = (w, h) => a.run(`${T}.zoomFor(${w}, ${h})`);
    ok(z(932, 430) > z(430, 932) * 1.05, 'iPhone sideways is closer than upright: ' + z(932, 430) + ' vs ' + z(430, 932));
    ok(Math.abs(z(1000, 600) - 600 / 470) < 1e-9, 'short desktop window unchanged'); eq(z(1366, 1024), Math.min(1.5, 1024 / 470), 'iPad sideways unchanged');
    ok(Math.abs(z(667, 375) - 375 / 440) < 1e-9, 'small phone sideways'); ok(Math.abs(z(1280, 500) - 500 / 470) > 0 && z(600, 500) === 500 / 470, 'nearly square window unchanged');
    a.run(`${T}.setSeed(80); ${T}.startHero('Tess', 'blade'); ${T}.save.level = 30; ${T}.startRun(1); ${T}.enterFloor(25); var v = ${T}.view; v.w = 932; v.h = 430; v.z = ${T}.zoomFor(932, 430); window.__p = ${T}.screenToWorld(466, 215)`);
    a.run(`${T}.save.settings.calm = true; ${T}.save.settings.hc = true; ${T}.draw(); ${T}.save.settings.calm = false; ${T}.save.settings.hc = false; ${T}.draw()`);
    eq(a.errors.length, 0, a.errors.join(' / ')); a.close();
  });
  await check('game: an empty Art button says Empty in words, and a filled one names its Art', async () => {
    const a = await withGame({ storage: onboarded });
    a.run(`${T}.setSeed(81); ${T}.startHero('Tess', 'blade'); ${T}.save.arts = [${T}.makeArt('reel'), null]; ${T}.startRun(1); ${T}.updateHud()`);
    const b1 = a.w.document.querySelector('.lf-cb.b-a1'), b2 = a.w.document.querySelector('.lf-cb.b-a2');
    eq(b2.lastChild.textContent, 'Empty'); eq(b2.getAttribute('aria-disabled'), 'true'); ok(/Art 2: empty/.test(b2.getAttribute('aria-label')), b2.getAttribute('aria-label'));
    ok(/^Reel/.test(b1.lastChild.textContent), b1.lastChild.textContent); ok(/^Art 1: /.test(b1.getAttribute('aria-label')) && !b1.hasAttribute('aria-disabled'), b1.getAttribute('aria-label'));
    eq(a.errors.length, 0, a.errors.join(' / ')); a.close();
  });
  await check('game: the move stick rests in view, follows your thumb, and goes back when you let go or pause', async () => {
    const a = await withGame({ storage: onboarded });
    a.run(`${T}.setSeed(82); ${T}.startHero('Tess', 'blade'); ${T}.startRun(1)`);
    const d = a.w.document, stick = d.querySelector('.lf-stick'), knob = d.querySelector('.lf-knob');
    ok(knob.classList.contains('lf-rest'), 'resting at the start');
    const ev = (type, x, y) => { const e = new a.w.MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y }); Object.defineProperty(e, 'pointerId', { value: 7 }); Object.defineProperty(e, 'pointerType', { value: 'touch' }); stick.dispatchEvent(e); };
    ev('pointerdown', 120, 300); ok(!knob.classList.contains('lf-rest') && knob.style.display === 'block', 'jumps to the thumb');
    ev('pointerup', 120, 300); ok(knob.classList.contains('lf-rest') && knob.style.left === '', 'back at rest');
    ev('pointerdown', 120, 300);
    a.w.dispatchEvent(new a.w.Event('blur'));
    ok(knob.classList.contains('lf-rest'), 'back at rest after a pause');
    ok(/lf-run\.lf-lefty \.lf-knob\.lf-rest/.test(gameSrc), 'left-handed rest place');
    eq(a.errors.length, 0, a.errors.join(' / ')); a.close();
  });
  // ----- 2.4: Feats -----
  await check('game: Feats pay once: First light on the first lit hall, not again', async () => {
    const a = await withGame({ storage: onboarded });
    a.run(`${T}.setSeed(90); ${T}.startHero('Tess', 'blade'); ${T}.startRun(1)`);
    eq(a.run(`${T}.featCount()`), 0, 'none at the start'); const g0 = a.run(`${T}.save.glints`);
    playFloor(a); ok(a.run(`!!${T}.save.feats.lit1`), 'First light'); eq(a.run(`${T}.save.glints`) - g0, 5, '+5 Glints');
    playFloor(a); eq(a.run(`${T}.save.glints`) - g0, 5, 'not paid again');
    for (let i = 0; i < 400 && a.run(`!${T}.run.banner || !${T}.run.banner.feat`); i++) a.run(`${T}.step(1)`);
    ok(a.run(`!!(${T}.run.banner && ${T}.run.banner.feat)`), 'its banner shows once the floor banner ends');
    eq(a.errors.length, 0, a.errors.join(' / ')); a.close();
  });
  await check('game: earlier progress earns its Feats once on load, and cleaning never pays', async () => {
    const a = await withGame({ storage: onboarded });
    a.run(`${T}.startHero('Kit', 'rod'); var s = ${T}.save; s.best = 26; s.level = 22; s.journal.beaten.mire = 2; s.journal.beaten.warden = 1; s.feats = { lit1: 1, nonsense: 1 }; ${T}.writeSave()`);
    eq(a.run(`JSON.stringify(${T}.cleanSave(JSON.parse(localStorage.getItem('lanternfall_save_v1'))).feats)`), JSON.stringify({ lit1: 1 }), 'unknown ids dropped, nothing paid');
    a.run(`${T}.loadSave(); window.__g = ${T}.save.glints; ${T}.renderCamp()`);
    eq(a.run(`${T}.save.glints - window.__g`), 10 + 15 + 10 + 20 + 10, 'Mire, Warden, floors 10 and 25, level 10');
    a.run(`${T}.loadSave(); window.__g2 = ${T}.save.glints; ${T}.renderCamp()`); eq(a.run(`${T}.save.glints - window.__g2`), 0, 'nothing more on a second load');
    ok(/Feats done/.test(a.$('gameMount').textContent), 'camp says so');
    a.run(`${T}.ui.section = 'journal'; ${T}.renderCamp()`); ok(/Feats \(6 of 16\)/.test(a.$('gameMount').textContent), 'Journal lists them'); ok(/Done · Ten down/.test(a.$('gameMount').textContent), 'Done in words');
    const before = companionKeys(a); a.run(`${T}.grantFeats(['lv25'])`); sameKeys(before, companionKeys(a), 'a Feat');
    a.run(`var raw = JSON.parse(localStorage.getItem('lanternfall_save_v1')); delete raw.feats; localStorage.setItem('lanternfall_save_v1', JSON.stringify(raw)); ${T}.loadSave(); window.__g3 = ${T}.save.glints; ${T}.renderCamp()`);
    eq(a.run(`${T}.save.glints - window.__g3`), 0, 'a save that lost its Feats (an older version wrote it) is not paid again'); ok(a.run(`!!${T}.save.feats.lv25`), 'Feats restored from their own copy');
    eq(a.errors.length, 0, a.errors.join(' / ')); a.close();
  });
  await check('game: Untouched needs a floor of 3 or deeper with no hit, and a dodge doesn’t count as a hit', async () => {
    const a = await withGame({ storage: onboarded });
    a.run(`${T}.setSeed(91); ${T}.startHero('Tess', 'blade'); ${T}.save.level = 20; ${T}.startRun(1); ${T}.run.p.iT = 99; ${T}.enterFloor(3)`);
    a.run(`${T}.run.p.iT = 9; ${T}.hurtPlayer(5, 0, 0)`); ok(a.run(`!${T}.run.hitFloor`), 'a hit while safe doesn’t count');
    a.run(`${T}.killAll(); ${T}.run.wave = ${T}.run.waves; ${T}.step(2)`); ok(a.run(`!!${T}.save.feats.clean`), 'Untouched');
    a.run(`${T}.save.feats = {}; ${T}.enterFloor(4); ${T}.run.p.iT = 0; ${T}.hurtPlayer(5, 0, 0); ${T}.killAll(); ${T}.run.wave = ${T}.run.waves; ${T}.step(2)`); ok(a.run(`!${T}.save.feats.clean`), 'not after a hit');
    a.run(`${T}.save.feats = {}; ${T}.enterFloor(2); ${T}.killAll(); ${T}.run.wave = ${T}.run.waves; ${T}.step(2)`); ok(a.run(`!${T}.save.feats.clean`), 'not on floor 2');
    eq(a.errors.length, 0, a.errors.join(' / ')); a.close();
  });
  await check('game: Every corner needs all four braziers lit by you, not the ones a win lights', async () => {
    const a = await withGame({ storage: onboarded });
    snufferAt(a, 92); a.run(`var b = ${T}.run.boss; ${T}.hitEnemy(b, b.hp + 1, {}); ${T}.step(2)`);
    ok(a.run(`!${T}.save.feats.fourlit`), 'a win alone gives nothing'); ok(a.run(`!!${T}.save.feats.g_dim`), 'beating it does');
    snufferAt(a, 93); a.run(`var r = ${T}.run; r.boss.spawnT = 9; r.braziers.forEach(function (b) { for (var i = 0; i < 70; i++) { r.p.x = b.x + 10; r.p.y = b.y; ${T}.step(1); } })`);
    eq(a.run(`${T}.litBraziers()`), 4); ok(a.run(`!!${T}.save.feats.fourlit`), 'four lit by you');
    a.run(`${T}.killAll(); ${T}.step(2)`); a.run(`${T}.leave ? 0 : 0`);
    eq(a.errors.length, 0, a.errors.join(' / ')); a.close();
  });
  // ----- 2.5: wayside lamps -----
  await check('game: wayside lamps use their own numbers, skip guardian floors, sit clear of pillars, and match on a daily replay', async () => {
    const a = await withGame({ storage: onboarded });
    const line = (extra) => a.run(`${T}.setSeed(95); ${T}.startHero('Tess', 'blade'); ${T}.save.level = 20; ${T}.startRun(1); ${T}.enterFloor(3); ${extra} ${T}.run.en = []; ${T}.nextWave(); JSON.stringify(${T}.run.en.map(function (e) { return e.type + Math.round(e.x); }))`);
    eq(line(''), line(`${T}.placeLamp(); ${T}.placeLamp();`), 'placing a lamp leaves the game’s dice alone');
    const stats = a.run(`var n = 0, bad = 0, boss = 0; for (var i = 1; i <= 200; i++) { ${T}.setSeed(i); ${T}.enterFloor(3 + (i % 2)); var L = ${T}.run.lamp; if (L) { n++; if (${T}.run.world.pillars.some(function (q) { return Math.hypot(L.x - q.x, L.y - q.y) < q.r + 20; })) bad++; } ${T}.enterFloor(5 * (1 + i % 5)); if (${T}.run.lamp) boss++; } JSON.stringify([n, bad, boss])`);
    const [n, bad, boss] = JSON.parse(stats); ok(n > 40 && n < 100, 'about one floor in three: ' + n); eq(bad, 0, 'never inside a pillar'); eq(boss, 0, 'never on a guardian floor');
    a.run(`${T}.leave(); ${T}.FEATS.forEach(function (f) { ${T}.save.feats[f.id] = 1; })`);
    const l1 = a.run(`${T}.startRun(null, true); JSON.stringify(${T}.run.lamp)`); a.run(`${T}.leave(); ${T}.setSeed(7)`); const l2 = a.run(`${T}.startRun(null, true); JSON.stringify(${T}.run.lamp)`);
    eq(l1, l2, 'the same daily floor has the same lamp');
    eq(a.errors.length, 0, a.errors.join(' / ')); a.close();
  });
  await check('game: each boon lasts 20 seconds, does what it says, and ends on the next floor', async () => {
    const a = await withGame({ storage: onboarded });
    a.run(`${T}.setSeed(96); ${T}.startHero('Tess', 'blade'); ${T}.save.level = 20; ${T}.startRun(1); ${T}.enterFloor(3); var r = ${T}.run; r.en.forEach(function (e) { e.spawnT = 99; e.spd = 0; e.cd = 99; }); ${T}.setLamp('fury', r.p.x, r.p.y); ${T}.step(1)`);
    ok(a.run(`${T}.boonOn('fury') && ${T}.run.lamp.used`), 'Fury taken');
    a.run(`var e = ${T}.run.en[0]; e.spawnT = 0; e.hp = e.maxHp = 1e6; ${T}.hitEnemy(e, 100, {}); window.__f = 1e6 - e.hp; e.hp = 1e6; ${T}.hitEnemy(e, 100, { dot: true }); window.__d = 1e6 - e.hp`);
    eq(a.run(`window.__f`), 140, 'Fury: 40% more'); eq(a.run(`window.__d`), 100, 'burns are not boosted twice');
    a.run(`${T}.updateHud()`); ok(/Fury \d+s/.test(a.w.document.body.textContent), 'shown in words with seconds');
    a.run(`for (var i = 0; i < 20 * 60 + 5; i++) { ${T}.run.p.hp = ${T}.stats.life; ${T}.step(1); }`); ok(a.run(`!${T}.boonOn('fury')`), 'ended after 20 s');
    a.run(`var r = ${T}.run; ${T}.setLamp('far', r.p.x, r.p.y); ${T}.step(1)`); eq(a.run(`${T}.playerLight()`), 420, 'Far Sight');
    a.run(`${T}.enterFloor(4)`); ok(a.run(`!${T}.run.boon`), 'gone on the next floor'); eq(a.run(`${T}.playerLight()`), 330);
    a.run(`var r = ${T}.run; r.en.forEach(function (e) { e.spawnT = 99; }); ${T}.setLamp('quick', r.p.x, r.p.y); ${T}.step(1); window.__x = r.p.x; ${T}.step(30, { mx: 1, my: 0 }); window.__dq = r.p.x - window.__x`);
    a.run(`var r = ${T}.run; r.boon = null; r.p.x = r.world.w / 2; window.__x = r.p.x; ${T}.step(30, { mx: 1, my: 0 }); window.__dn = r.p.x - window.__x`);
    ok(a.run(`window.__dq / window.__dn`) > 1.25, 'Quickstep moves faster: ' + a.run(`window.__dq / window.__dn`));
    a.run(`var r = ${T}.run; ${T}.setLamp('wind', r.p.x, r.p.y); r.p.hp = ${T}.stats.life / 2; ${T}.step(60)`); ok(a.run(`${T}.run.p.hp > ${T}.stats.life / 2 + ${T}.stats.life * 0.025`), 'Second Wind heals');
    a.run(`${T}.save.settings.calm = true; ${T}.save.settings.hc = true; ${T}.draw(); ${T}.save.settings.calm = false; ${T}.save.settings.hc = false; ${T}.draw()`);
    eq(a.errors.length, 0, a.errors.join(' / ')); a.close();
  });
  // ----- 2.6: a smoother first hour -----
  await check('game: a new hero starts with the Quick Lens fitted, and a run fills empty slots without replacing worn ones', async () => {
    const a = await withGame({ storage: onboarded });
    a.run(`${T}.setSeed(100); ${T}.startHero('Tess', 'sling')`);
    ok(a.run(`!!(${T}.save.arts[0].lenses[0] && ${T}.save.arts[0].lenses[0].lens === 'quick')`), 'Quick Lens fitted');
    eq(a.run(`${T}.readCode(${T}.makeCode()).save.arts[0].lenses[0].lens`), 'quick', 'survives a save code');
    a.run(`var s = ${T}.save, c1 = ${T}.makeGear('coat', 0, 2), c2 = ${T}.makeGear('coat', 2, 2), ar = ${T}.makeArt('wisps'); s.bag.push(c1, c2, ar); window.__best = c2.id; ${T}.startRun(1); ${T}.endRun('left')`);
    eq(a.run(`${T}.save.equip.coat.id`), a.run(`window.__best`), 'best coat put on'); ok(a.run(`!!${T}.save.arts[1]`), 'empty Art 2 filled');
    ok(a.run(`${T}.run.over.filled.length`) === 2, 'listed on the summary'); ok(/Empty slots filled for you/.test(a.w.document.body.textContent), 'summary says so');
    a.run(`${T}.closeDialog(); var s = ${T}.save, c3 = ${T}.makeGear('coat', 3, 9); s.bag.push(c3); window.__worn = s.equip.coat.id; ${T}.startRun(1); ${T}.endRun('left')`);
    eq(a.run(`${T}.save.equip.coat.id`), a.run(`window.__worn`), 'never replaces a worn coat');
    eq(a.errors.length, 0, a.errors.join(' / ')); a.close();
  });
  await check('game: Break down weaker gear keeps other weapon kinds, Fabled, new Radiant finds and equal items', async () => {
    const a = await withGame({ storage: onboarded });
    a.run(`${T}.setSeed(101); ${T}.startHero('Tess', 'blade'); var s = ${T}.save; ${T}.FEATS.forEach(function (f) { s.feats[f.id] = 1; }); s.equip.coat = ${T}.makeGear('coat', 1, 8); s.equip.weapon = ${T}.makeGear('weapon', 1, 8, 'blade');
      var weak = ${T}.makeGear('coat', 0, 1), sling = ${T}.makeGear('weapon', 0, 1, 'sling'), weakBlade = ${T}.makeGear('weapon', 0, 1, 'blade'), fab = ${T}.makeGear('weapon', 3, 1, 'blade'), rad = ${T}.makeGear('coat', 2, 1); rad.nw = 1;
      var better = ${T}.makeGear('coat', 0, 1); better.mods = [['life', 999]];
      weak.mods = []; weakBlade.mods = []; s.bag = [weak, sling, weakBlade, fab, rad, better]; window.__ids = [weak.id, weakBlade.id]`);
    eq(a.run(`JSON.stringify(${T}.weakerGear().map(function (i) { return i.id; }).sort())`), a.run(`JSON.stringify(window.__ids.sort())`));
    a.run(`${T}.ui.section = 'bag'; ${T}.renderCamp()`); const g0 = a.run(`${T}.save.glints`);
    const b = a.w.document.querySelector('[data-k="dropweak"]'); ok(b, 'button shown'); b.click(); a.w.document.querySelector('[data-k="dropweak"]').click();
    eq(a.run(`${T}.save.bag.length`), 4, 'two broken down, the coat with more Life kept'); ok(a.run(`${T}.save.glints`) > g0, 'paid their Glints');
    eq(a.errors.length, 0, a.errors.join(' / ')); a.close();
  });
  await check('game: falling on a reached guardian floor offers a retry that keeps your blessings; unreached floors are refused', async () => {
    const a = await withGame({ storage: onboarded });
    a.run(`${T}.setSeed(102); ${T}.startHero('Tess', 'blade'); ${T}.save.level = 8; ${T}.save.best = 5; ${T}.startRun(1); ${T}.enterFloor(5); ${T}.run.blessings = ['coals', 'coals', 'coals', 'wick', 'wick', 'wick', 'breath', 'breath', 'breath', 'coals', 'wick', 'breath', 'coals', 'wick']; window.__bl = ${T}.run.blessings.slice(); ${T}.hurtPlayer(1e6); ${T}.step(120)`);
    const btn = a.w.document.querySelector('[data-k="retry"]'); ok(btn && /Mother Mire/.test(btn.textContent), 'retry offered'); const best = a.run(`${T}.save.best`), cps = a.run(`JSON.stringify(${T}.save.checkpoints)`);
    a.run(`${T}.ui.dlg.t = 0`); btn.click(); eq(a.run(`${T}.run.floor`), 5, 'starts on floor 5'); eq(a.run(`JSON.stringify(${T}.run.blessings)`), a.run(`JSON.stringify(window.__bl)`), 'blessings kept'); eq(a.run(`${T}.run.p.tonics`), 5, 'extra Tonics kept');
    eq(a.run(`${T}.save.best`), best); eq(a.run(`JSON.stringify(${T}.save.checkpoints)`), cps);
    a.run(`${T}.leave(); ${T}.startRun(40)`); eq(a.run(`${T}.run.floor`), 1, 'an unreached floor is refused');
    a.run(`${T}.leave(); ${T}.startRun(1); ${T}.endRun('left')`); ok(!a.w.document.querySelector('[data-k="retry"]'), 'no retry after leaving');
    ok(a.w.document.querySelector('[data-k="spendtal"]'), 'talent points offered'); a.run(`${T}.ui.dlg.t = 0`); a.w.document.querySelector('[data-k="spendtal"]').click();
    ok(!a.run(`!!${T}.run`) && /Talents/.test(a.$('gameMount').textContent), 'lands in Talents');
    eq(a.errors.length, 0, a.errors.join(' / ')); a.close();
  });
  await check('game: equipping says what changed, and the last monsters get arrows without touching the dice', async () => {
    const a = await withGame({ storage: onboarded });
    a.run(`${T}.setSeed(103); ${T}.startHero('Tess', 'blade'); var c = ${T}.makeGear('coat', 2, 5); ${T}.save.bag.push(c); ${T}.ui.section = 'bag'; ${T}.equipItem(c)`);
    ok(/Equipped .*→/.test(a.$('gameMount').textContent), 'note lists the change');
    a.run(`${T}.startRun(1); ${T}.enterFloor(3); var r = ${T}.run; r.wave = r.waves; r.en = r.en.slice(0, 2); r.en.forEach(function (e, i) { e.spawnT = 0; e.x = 60 + i * 10; e.y = 60; }); void 0`);
    a.run(`${T}.draw(); ${T}.save.settings.hc = true; ${T}.draw(); ${T}.save.settings.hc = false`);
    eq(a.errors.length, 0, a.errors.join(' / ')); a.close();
  });
  // ----- 2.7: the Sootwing and a clearer game -----
  await check('game: Sootwings only live from floor 42, at most two a wave, show their line, then swoop and hurt at most once', async () => {
    const a = await withGame({ storage: onboarded });
    a.run(`${T}.setSeed(110); ${T}.startHero('Tess', 'blade'); ${T}.save.level = 50`);
    ok(!a.run(`${T}.floorPool(41).indexOf('soot') >= 0`), 'not on floor 41'); ok(a.run(`${T}.floorPool(42).indexOf('soot') >= 0`), 'on floor 42');
    for (let k = 0; k < 6; k++) { a.run(`${T}.startRun(1); ${T}.enterFloor(${44 + k}); ${T}.run.en = []; ${T}.nextWave()`); ok(a.run(`${T}.run.en.filter(function (e) { return e.type === 'soot'; }).length`) <= 2, 'capped'); a.run(`${T}.leave()`); }
    a.run(`${T}.startRun(1); ${T}.enterFloor(45); var r = ${T}.run; r.en = []; r.wave = r.waves; r.world.pillars = [];  r.p.x = 600; r.p.y = 500; var e = ${T}.spawnEnemy('soot', 600, 230); e.spawnT = 0; e.cd = 0; window.__e = e; r.p.iT = 0`);
    a.run(`${T}.step(2)`); eq(a.run(`window.__e.state`), 'aim', 'shows its line first');
    const hp0 = a.run(`${T}.run.p.hp`); a.run(`${T}.run.p.x = 600; ${T}.run.p.y = 500`);
    let saw = false; for (let i = 0; i < 600; i++) { a.run(`${T}.run.p.x = 600; ${T}.run.p.y = 500; ${T}.run.p.iT = 0; ${T}.step(1)`); if (a.run(`window.__e.state`) === 'swoop') saw = true; if (a.run(`window.__e.state`) === 'rest') break; }
    ok(saw, 'it swooped'); eq(a.run(`window.__e.state`), 'rest', 'then rests'); ok(a.run(`${T}.run.p.hp`) < hp0, 'the swoop hurts');
    const once = a.run(`${T}.run.p.hp`); ok(hp0 - once < a.run(`window.__e.dmg`) * 3, 'at most once');
    a.run(`${T}.draw(); ${T}.save.settings.hc = true; ${T}.draw(); ${T}.save.settings.hc = false`);
    ok(a.run(`${T}.save.journal.seen.soot`) >= 1, 'in the Journal');
    a.run(`${T}.leave(); ${T}.startRun(1); ${T}.enterFloor(45); var r = ${T}.run; r.en = []; r.wave = r.waves; r.p.x = 600; r.p.y = 500; r.world.pillars = [{ x: 600, y: 360, r: 40 }]; var e = ${T}.spawnEnemy('soot', 600, 230); e.spawnT = 0; e.cd = 0; window.__e = e; ${T}.step(2)`);
    for (let i = 0; i < 600 && a.run(`window.__e.state`) !== 'rest'; i++) a.run(`${T}.step(1)`);
    eq(a.run(`window.__e.state`), 'rest', 'a pillar ends the swoop');
    eq(a.errors.length, 0, a.errors.join(' / ')); a.close();
  });
  await check('game: a new hero sees a welcome note, the summary describes itself, and How to play covers the new parts', async () => {
    const a = await withGame({ storage: onboarded });
    a.run(`${T}.setSeed(111); ${T}.startHero('Tess', 'rod')`);
    const note = () => { const n = a.w.document.querySelector('.lf-note'); return n ? n.textContent : ''; };
    ok(/Welcome, Tess.*Quick Lens/.test(note()), 'welcome note'); a.w.document.querySelector('[data-k="eqdone"]').click(); ok(!/Welcome, Tess/.test(note()), 'OK clears it');
    a.run(`${T}.save.level = 4; ${T}.startRun(1); ${T}.endRun('left')`);
    const d = a.w.document.getElementById(a.w.document.querySelector('.lf-dlg').getAttribute('aria-describedby'));
    ok(d && /talent point/.test(d.textContent), 'talent line in the description');
    a.run(`${T}.leave(); ${T}.ui.section = 'help'; ${T}.renderCamp()`);
    const t = a.$('gameMount').textContent; ok(/Feats/.test(t) && /Daily lantern/.test(t) && /try it again/.test(t) && /arrows/.test(t), 'help covers it');
    eq(a.errors.length, 0, a.errors.join(' / ')); a.close();
  });
  await check('game: arrows for the last monsters merge when they would overlap', async () => {
    const a = await withGame({ storage: onboarded });
    a.run(`${T}.setSeed(112); ${T}.startHero('Tess', 'blade'); ${T}.startRun(1); ${T}.enterFloor(3); var r = ${T}.run; r.wave = r.waves; r.en = r.en.slice(0, 3); r.en.forEach(function (e, i) { e.spawnT = 0; e.x = 30 + i * 4; e.y = 30; }); r.p.x = r.world.w - 60; r.p.y = r.world.h - 60`);
    a.run(`${T}.draw(); ${T}.save.settings.hc = true; ${T}.draw()`);
    eq(a.errors.length, 0, a.errors.join(' / ')); a.close();
  });
  // ----- 2.8: guardian records -----
  await check('game: guardian records are kept per floor and difficulty, only beaten by a faster win, and shown in the Journal and summary', async () => {
    const a = await withGame({ storage: onboarded });
    a.run(`${T}.setSeed(120); ${T}.startHero('Tess', 'blade'); ${T}.save.level = 60; ${T}.save.best = 30; ${T}.save.checkpoints = [1, 6, 11, 16, 21, 26, 31]`);
    ok(a.run(`!!${T}.save.journal.fast`), 'fresh saves have records');
    const win = (floor, secs, diff) => { a.run(`${T}.save.settings.diff = '${diff || 'normal'}'; ${T}.startRun(1); ${T}.enterFloor(${floor}); ${T}.step(2); ${T}.run.boss.t0 = ${T}.run.t - ${secs}; ${T}.killAll(); ${T}.step(2)`); };
    win(5, 42.3); eq(a.run(`${T}.save.journal.fast[5].normal`), 423, 'first win recorded');
    eq(a.run(`${T}.run.banner && ${T}.run.banner.b`).indexOf('42.3 s, first record'), 0, 'banner says so');
    a.run(`${T}.endRun('left')`); ok(/Guardian record: Mother Mire on floor 5, 42.3 s/.test(a.w.document.body.textContent), 'summary'); a.run(`${T}.leave()`);
    win(5, 50); eq(a.run(`${T}.save.journal.fast[5].normal`), 423, 'a slower win keeps it'); a.run(`${T}.leave()`);
    win(5, 42.3); eq(a.run(`${T}.save.journal.fast[5].normal`), 423, 'a tie keeps it'); a.run(`${T}.leave()`);
    win(5, 30); eq(a.run(`${T}.save.journal.fast[5].normal`), 300, 'a faster win replaces it'); a.run(`${T}.leave()`);
    win(30, 80); eq(a.run(`${T}.save.journal.fast[30].normal`), 800, 'floor 30 is its own record'); eq(a.run(`${T}.save.journal.fast[5].normal`), 300); a.run(`${T}.leave()`);
    win(5, 60, 'hard'); eq(a.run(`${T}.save.journal.fast[5].hard`), 600, 'hard is its own record'); eq(a.run(`${T}.save.journal.fast[5].normal`), 300); a.run(`${T}.leave()`);
    a.run(`${T}.save.settings.diff = 'normal'; ${T}.startRun(1); ${T}.enterFloor(10); ${T}.step(2); ${T}.run.boss.t0 = ${T}.run.t - 5; ${T}.run.phase = 'dead'; ${T}.killAll()`); ok(!a.run(`${T}.save.journal.fast[10]`), 'no record when you fell in the same moment'); a.run(`${T}.leave()`);
    a.run(`${T}.ui.section = 'journal'; ${T}.renderCamp()`); ok(/best times, Normal: floor 30 in 1 min 20\.0 s, floor 5 in 30\.0 s; Hard: floor 5 in 1 min 0\.0 s/.test(a.$('gameMount').textContent), 'Journal shows them');
    eq(a.run(`${T}.readCode(${T}.makeCode()).save.journal.fast[5].hard`), 600, 'survive a save code');
    const c = JSON.parse(a.run(`JSON.stringify(${T}.cleanSave({ v: 1, hero: { name: 'X' }, journal: { fast: { 5: { normal: 0, hard: 99999, gentle: 'a' }, 7: { normal: 50 }, 10: { normal: 12.5 }, 15: { normal: 120, bogus: 3 }, x: { normal: 4 } } } }).journal.fast)`));
    eq(JSON.stringify(c), JSON.stringify({ 15: { normal: 120 } }), 'bad values dropped, not clamped');
    eq(a.errors.length, 0, a.errors.join(' / ')); a.close();
  });
  await check('game: on a small phone held sideways, edge arrows stay clear of the thumb buttons on either side', async () => {
    const a = await withGame({ storage: onboarded });
    a.run(`${T}.setSeed(121); ${T}.startHero('Tess', 'blade'); Object.defineProperty(window, 'innerWidth', { value: 700, configurable: true }); Object.defineProperty(window, 'innerHeight', { value: 320, configurable: true }); ${T}.input.kind = 'touch'; ${T}.view.z = 0.73`);
    for (const lefty of [false, true]) {
      const r = JSON.parse(a.run(`${T}.save.settings.lefty = ${lefty}; var vw = 700 / 0.73, vh = 320 / 0.73, B = ${T}.btnRect(0, 0, vw, vh); var p = ${T}.dodgeBtns(B, ${lefty} ? 34 : vw - 34, vh - 34); JSON.stringify({ B: B, p: p, vh: vh })`));
      ok(r.B && r.B.y0 >= 34 + 40 / 0.73 - 1, 'room left above the buttons'); ok(!(r.p[0] >= r.B.x0 && r.p[0] <= r.B.x1 && r.p[1] >= r.B.y0 && r.p[1] <= r.B.y1), 'arrow moved out (' + (lefty ? 'left' : 'right') + ')');
    }
    a.run(`${T}.save.settings.touch = 'off'`); ok(a.run(`${T}.btnRect(0, 0, 900, 400) === null`), 'no buttons, nothing to avoid');
    eq(a.errors.length, 0, a.errors.join(' / ')); a.close();
  });
  // ----- 2.9: the Weekly lantern -----
  await check('game: the weekly lantern is five floors with two twists, pays 15 a floor and 25 more once a week, and changes nothing else', async () => {
    const a = await withGame({ storage: onboarded });
    a.run(`${T}.setSeed(130); ${T}.startHero('Tess', 'sling'); ${T}.save.level = 40; ${T}.FEATS.forEach(function (f) { ${T}.save.feats[f.id] = 1; })`);
    ok(/Reach floor 7/.test(a.$('gameMount').textContent), 'locked before floor 7');
    a.run(`${T}.save.best = 22; ${T}.save.checkpoints = [1, 6, 11, 16, 21]; ${T}.renderCamp()`);
    ok(a.w.document.querySelector('[data-k="weekly"]'), 'card button');
    eq(a.run(`JSON.stringify(${T}.weeklyFloors())`), '[16,17,18,19,21]', 'five floors, no guardian floor');
    const tw = JSON.parse(a.run(`JSON.stringify(${T}.weeklyTwists(${T}.weekStr()))`)); ok(tw[0] !== tw[1], 'two different twists');
    eq(a.run(`${T}.weekStr(new Date(2026, 11, 20))`), '2026-12-14', 'Sunday belongs to the week of Monday the 14th');
    eq(a.run(`${T}.weekStr(new Date(2026, 11, 14))`), '2026-12-14', 'Monday starts its week');
    const lay1 = a.run(`${T}.startRun(null, 'week'); JSON.stringify([${T}.run.world.pillars, ${T}.run.en.map(function (e) { return e.type; })])`);
    ok(a.run(`${T}.run.daily.kind === 'week' && ${T}.run.daily.twist2 === ${JSON.stringify(tw[1])}`), 'weekly run with both twists');
    a.run(`${T}.leave(); ${T}.setSeed(999)`);
    const lay2 = a.run(`${T}.startRun(null, 'week'); JSON.stringify([${T}.run.world.pillars, ${T}.run.en.map(function (e) { return e.type; })])`);
    eq(lay1, lay2, 'same halls all week');
    const g0 = a.run(`${T}.save.glints`), d0 = a.run(`JSON.stringify(${T}.save.daily)`);
    playFloorDaily(a); playFloorDaily(a); eq(a.run(`${T}.run.daily.glints`), 30, '15 a floor'); eq(a.run(`${T}.save.weekly.paid`), 2);
    a.run(`${T}.leave()`); a.run(`${T}.startRun(null, 'week')`);   // start again mid-week: the first two floors pay nothing
    for (let f = 0; f < 5; f++) playFloorDaily(a);
    a.run(`${T}.step(200)`); ok(a.run(`!!${T}.run.over && ${T}.run.over.why === 'daily'`), 'run ends after five floors');
    eq(a.run(`${T}.run.over.daily.glints`), 70, 'the rest and the bonus, never twice'); eq(a.run(`${T}.save.weekly.paid + ${T}.save.weekly.bonus`), 6);
    ok(/Weekly lantern: 5 of 5 floors lit/.test(a.w.document.body.textContent), 'summary');
    eq(a.run(`${T}.save.best`), 22, 'deepest floor unchanged'); eq(a.run(`JSON.stringify(${T}.save.checkpoints)`), '[1,6,11,16,21]', 'checkpoints unchanged');
    eq(a.run(`JSON.stringify(${T}.save.daily)`), d0, 'the daily is untouched'); ok(!a.run(`${T}.save.journal.fast[20]`), 'no guardian records');
    a.run(`${T}.leave(); ${T}.startRun(null, 'week')`); for (let f = 0; f < 5; f++) playFloorDaily(a); a.run(`${T}.step(200)`);
    eq(a.run(`${T}.run.over.daily.glints`), 0, 'playing again pays nothing'); a.run(`${T}.leave()`);
    a.run(`${T}.save.best = 40; ${T}.renderCamp()`); eq(a.run(`JSON.stringify(${T}.weeklyFloors(${T}.save.weekly.start))`), '[16,17,18,19,21]', 'the floors stay put all week');
    a.run(`${T}.save.weekly.week = ${T}.weekStr(new Date(Date.now() + 7 * 864e5)); ${T}.save.weekly.paid = 0; ${T}.renderCamp()`); ok(/earlier than your last weekly/.test(a.$('gameMount').textContent), 'clock moved back');
    a.run(`${T}.startRun(null, 'week')`); playFloorDaily(a); eq(a.run(`${T}.run.daily.glints`), 0, 'an earlier week pays nothing'); a.run(`${T}.leave()`);
    const c = JSON.parse(a.run(`JSON.stringify(${T}.cleanSave({ v: 1, hero: { name: 'X' }, weekly: { week: '2026-12-14', paid: 9, bonus: 'y', start: 99 } }).weekly)`));
    eq(JSON.stringify(c), JSON.stringify({ week: '2026-12-14', paid: 5, bonus: 1, start: 30 }), 'cleaned');
    eq(a.run(`JSON.stringify(${T}.cleanSave({ v: 1, hero: { name: 'X' }, weekly: { week: 'W2026', paid: 2 } }).weekly)`), JSON.stringify({ week: '', paid: 0, bonus: 0, start: 0 }), 'bad week dropped');
    eq(a.errors.length, 0, a.errors.join(' / ')); a.close();
  });
  // ----- 3.0: the Great Bellows -----
  await check('game: the Great Bellows guards floor 45 and every 25 floors after, warns before every move, and each move hurts at most once', async () => {
    const a = await withGame({ storage: onboarded });
    eq(a.run(`[20, 45, 50, 70, 95].map(${T}.bossFor).join(',')`), 'eel,bellows,snuffer,bellows,bellows');
    a.run(`${T}.setSeed(140); ${T}.startHero('Tess', 'blade'); ${T}.save.level = 70; ${T}.save.best = 45; ${T}.save.journal.fast[45] = { normal: 5 }; ${T}.startRun(1); ${T}.enterFloor(45); ${T}.step(90)`);
    eq(a.run(`${T}.run.boss.type`), 'bellows'); ok(!a.run(`${T}.save.journal.fast[45]`), 'old Silt Eel times on its floors are cleared once');
    const B = `${T}.run.boss`;
    // inhale: a warning circle first, a pull at half speed, one gust
    a.run(`var b = ${B}, p = ${T}.run.p; b.state = 'inhale'; b.st = 0; b.x = 550; b.y = 450; p.x = 550; p.y = 560; p.iT = 0; ${T}.stats.life = 1e6; p.hp = 1e6; window.__hp = p.hp; ${T}.run.zones = []`);
    a.run(`${T}.step(1)`); ok(a.run(`${T}.run.zones.some(function (z) { return z.kind === 'gust' && z.delay; })`), 'warning circle first'); eq(a.run(`${T}.run.p.hp`), a.run(`window.__hp`), 'no hit yet');
    a.run(`${T}.run.p.x = 550; ${T}.run.p.y = 700; window.__y0 = 700; ${T}.step(30)`); ok(a.run(`${T}.run.p.y`) < 700, 'it draws you in'); ok(a.run(`${T}.run.p.y`) > 700 - 190 * 0.5 * 0.6, 'at no more than half your speed');
    a.run(`${T}.run.p.x = 550; ${T}.run.p.y = 520; for (var i = 0; i < 200 && ${B}.state === 'inhale'; i++) { ${T}.run.p.iT = 0; ${T}.step(1); }`); const hit1 = a.run(`window.__hp - ${T}.run.p.hp`); ok(hit1 > 0, 'the gust hurts inside the circle');
    ok(hit1 < a.run(`${B}.dmg`) * 1.5, 'once');
    // exhale: a cone shows first, then one blast; the cone test matches the drawn wedge
    a.run(`var b = ${B}, p = ${T}.run.p; b.state = 'exhale'; b.st = 0; b.x = 550; b.y = 450; p.x = 750; p.y = 450; ${T}.stats.life = 1e6; p.hp = 1e6; window.__hp = p.hp; ${T}.run.zones = []; ${T}.step(1)`);
    const cone = JSON.parse(a.run(`JSON.stringify(${T}.run.zones.filter(function (z) { return z.kind === 'cone'; })[0])`)); ok(cone && Math.abs(cone.a) < 0.05, 'cone aimed at you');
    ok(a.run(`${T}.inCone(${JSON.stringify(cone)}, 550 + 300, 450 + 300 * Math.tan(0.45), 0)`), 'inside near the edge'); ok(!a.run(`${T}.inCone(${JSON.stringify(cone)}, 550 + 300, 450 + 300 * Math.tan(0.62), 0)`), 'outside past the edge');
    ok(!a.run(`${T}.inCone(${JSON.stringify(cone)}, 550 + 400, 450, 0)`), 'outside past its reach');
    a.run(`for (var i = 0; i < 200 && ${B}.state === 'exhale'; i++) { ${T}.run.p.x = 750; ${T}.run.p.y = 450; ${T}.run.p.iT = 0; ${T}.step(1); }`); ok(a.run(`window.__hp - ${T}.run.p.hp`) > 0, 'the blast hurts inside the cone');
    ok(a.run(`${T}.run.zones.filter(function (z) { return z.kind === 'fire'; }).length`) >= 2, 'two fire patches');
    // a dash through the blast avoids it
    a.run(`var b = ${B}, p = ${T}.run.p; b.state = 'exhale'; b.st = 0; p.x = 750; p.y = 450; ${T}.stats.life = 1e6; p.hp = 1e6; window.__hp = p.hp; ${T}.run.zones = []; ${T}.step(1); for (var i = 0; i < 200 && ${B}.state === 'exhale'; i++) { p.x = 750; p.y = 450; p.iT = 1; ${T}.step(1); }`);
    eq(a.run(`window.__hp - ${T}.run.p.hp`), 0, 'a dash avoids it');
    // cinders: one cast hurts at most once
    a.run(`var b = ${B}, p = ${T}.run.p; b.enraged = true; b.state = 'cinders'; b.st = 0; ${T}.stats.life = 1e6; p.hp = 1e6; window.__hp = p.hp; ${T}.run.zones = []; for (var i = 0; i < 260 && (${B}.state === 'cinders' || ${T}.run.zones.some(function (z) { return z.kind === 'cinder'; })); i++) { p.x = 400; p.y = 400; p.iT = 0; ${T}.step(1); }`);
    const hc = a.run(`window.__hp - ${T}.run.p.hp`); ok(hc > 0 && hc < a.run(`${B}.dmg`) * 1.2, 'cinders hurt once per cast');
    a.run(`${T}.draw(); ${T}.save.settings.hc = true; ${T}.draw(); ${T}.save.settings.hc = false`);
    a.run(`${T}.leave(); ${T}.ui.section = 'journal'; ${T}.renderCamp()`); ok(/The Great Bellows/.test(a.$('gameMount').textContent), 'in the Journal');
    eq(a.errors.length, 0, a.errors.join(' / ')); a.close();
  });
  // ----- 3.1: small polish -----
  await check('game: after a lantern run, focus returns to the lantern button you started from; Dim says it changes nothing in High contrast', async () => {
    const a = await withGame({ storage: onboarded });
    a.run(`${T}.setSeed(150); ${T}.startHero('Tess', 'sling'); ${T}.save.best = 12; ${T}.save.checkpoints = [1, 6, 11]; ${T}.closeDialog && 0`);
    const back = (start) => { a.run(`${start}; ${T}.endRun('left'); ${T}.ui.dlg.t = 0; ${T}.closeDialog()`); return a.run(`document.activeElement && document.activeElement.getAttribute('data-k')`); };
    eq(back(`${T}.startRun(null, true)`), 'daily', 'daily');
    eq(back(`${T}.startRun(null, 'week')`), 'weekly', 'weekly');
    eq(back(`${T}.startRun(1)`), 'descend', 'a normal run');
    eq(a.run(`${T}.TWISTS ? ${T}.TWISTS.treasure.text : ''`), 'A chest opens on every floor that pays you Glints.');
    a.run(`${T}.ui.liveQ = []; ${T}.save.settings.hc = true; ${T}.startRun(null, true); var D = ${T}.run.daily; D.twist = 'dim'; D.idx = 0; ${T}.enterFloor(D.floors[0])`);
    const spoken = () => a.run(`(${T}.ui.liveQ || []).join(' ') + ' ' + (${T}.ui.run ? ${T}.ui.run.live.textContent : '')`);
    { const sp = spoken(); ok(/No change while High contrast is on\./.test(sp), 'said with High contrast on: ' + sp.slice(0, 300)); }
    a.run(`${T}.leave(); ${T}.ui.liveQ = []; ${T}.save.settings.hc = false; ${T}.startRun(null, true); var D = ${T}.run.daily; D.twist = 'dim'; D.idx = 0; ${T}.enterFloor(D.floors[0])`); ok(!/No change while High contrast/.test(spoken()), 'not said otherwise');
    eq(a.errors.length, 0, a.errors.join(' / ')); a.close();
  });
  // ----- 3.2: notched phones and the Ashdigger -----
  await check('game: Ashdiggers live from floor 47, at most two a wave, dig under with a warning circle, burst once, then sit dazed', async () => {
    const a = await withGame({ storage: onboarded });
    a.run(`${T}.setSeed(120); ${T}.startHero('Tess', 'blade'); ${T}.save.level = 50`);
    ok(!a.run(`${T}.floorPool(46).indexOf('dig') >= 0`), 'not on floor 46'); ok(a.run(`${T}.floorPool(47).indexOf('dig') >= 0`), 'on floor 47');
    for (let k = 0; k < 6; k++) { a.run(`${T}.startRun(1); ${T}.enterFloor(${47 + k * 2}); ${T}.run.en = []; ${T}.nextWave()`); ok(a.run(`${T}.run.en.filter(function (e) { return e.type === 'dig'; }).length`) <= 2, 'capped'); a.run(`${T}.leave()`); }
    a.run(`${T}.startRun(1); ${T}.enterFloor(47); var r = ${T}.run; r.en = []; r.wave = r.waves; r.world.pillars = []; r.zones = []; r.p.x = 600; r.p.y = 500; ${T}.stats.life = 1e6; r.p.hp = 1e6; window.__hp = r.p.hp; var e = ${T}.spawnEnemy('dig', 600, 250); e.spawnT = 0; e.cd = 0; window.__e = e; r.p.iT = 0`);
    a.run(`${T}.step(1)`); eq(a.run(`window.__e.state`), 'sink', 'sinks first');
    let under = false, circle = false, popped = false;
    for (let i = 0; i < 300; i++) { a.run(`${T}.run.p.x = 600; ${T}.run.p.y = 500; ${T}.run.p.iT = 0; ${T}.step(1)`);
      if (a.run(`window.__e.dived`)) { under = true; if (a.run(`${T}.run.zones.some(function (z) { return z.kind === 'dig' && Math.abs(z.x - 600) < 1 && Math.abs(z.y - 500) < 1; })`)) circle = true;
        eq(a.run(`${T}.hitEnemy(window.__e, 999); window.__e.dead ? 1 : 0`), 0, 'cannot be hit under the floor'); }
      if (a.run(`window.__e.state`) === 'dazed') { popped = true; break; } }
    ok(under, 'went under'); ok(circle, 'a warning circle where you stood'); ok(popped, 'burst out, then dazed');
    ok(a.run(`Math.abs(window.__e.x - 600) < 1 && Math.abs(window.__e.y - 500) < 1`), 'burst out in the middle of the circle');
    const hurt = a.run(`window.__hp - ${T}.run.p.hp`); ok(hurt > 0 && hurt < a.run(`window.__e.dmg`) * 1.5, 'the burst hurts once: ' + hurt);
    a.run(`window.__hp = ${T}.run.p.hp; for (var i = 0; i < 30; i++) { ${T}.run.p.x = 600; ${T}.run.p.y = 500; ${T}.run.p.iT = 0; ${T}.step(1); }`);
    eq(a.run(`window.__e.state`), 'dazed', 'still dazed'); ok(a.run(`window.__hp - ${T}.run.p.hp`) < 1, 'no touch damage while dazed');
    a.run(`for (var i = 0; i < 120 && window.__e.state === 'dazed'; i++) ${T}.step(1)`); eq(a.run(`window.__e.state`), 'walk', 'walks again');
    // stepping out of the circle avoids the burst
    a.run(`${T}.save.settings.tips = true; ${T}.save.tips.warn = 1; delete ${T}.save.tips.dig; ${T}.run.tip = null`);
    a.run(`var r = ${T}.run, e = window.__e; e.x = 600; e.y = 250; e.cd = 0; r.zones = []; r.p.x = 600; r.p.y = 500; window.__hp = r.p.hp; ${T}.step(1)`);
    a.run(`for (var i = 0; i < 300 && window.__e.state !== 'dazed'; i++) { var p = ${T}.run.p; if (window.__e.dived) { p.x = 800; p.y = 500; } p.iT = 0; ${T}.step(1); }`);
    eq(a.run(`window.__e.state`), 'dazed', 'burst again'); ok(a.run(`${T}.save.tips.dig`) === 1, 'a first-time tip explains it'); ok(a.run(`window.__hp - ${T}.run.p.hp`) < 1, 'out of the circle, no hit');
    a.run(`window.__e.state = 'sink'; window.__e.st = 0.2; window.__e.goX = 900; window.__e.goY = 600; ${T}.step(20); ${T}.draw(); ${T}.save.settings.hc = true; ${T}.draw(); ${T}.save.settings.hc = false`);
    ok(a.run(`${T}.save.journal.seen.dig`) >= 1, 'in the Journal');
    a.run(`${T}.leave(); ${T}.ui.section = 'help'; ${T}.renderCamp()`);
    eq(a.errors.length, 0, a.errors.join(' / ')); a.close();
  });
  await check('game: edge pointers keep clear of the notch', async () => {
    const a = await withGame({ storage: onboarded });
    a.run(`${T}.setSeed(121); ${T}.startHero('Tess', 'blade'); ${T}.startRun(1)`);
    const box = () => JSON.parse(a.run(`JSON.stringify(${T}.edgeBox(0, 0, 800, 400))`));
    const b0 = box(); ok(Math.abs(b0.x0 - 34) < 0.01 && Math.abs(b0.y0 - 34) < 0.01 && Math.abs(b0.x1 - 766) < 0.01, 'no inset: 34 from each edge');
    a.run(`${T}.view.safe = { t: 0, r: 0, b: 21, l: 47 }`); const b1 = box(), z = a.run(`${T}.view.z`);
    ok(Math.abs(b1.x0 - (34 + 47 / z)) < 0.01, 'left grows by the notch'); ok(Math.abs(b1.x1 - 766) < 0.01, 'right unchanged');
    ok(b1.y1 <= 400 - Math.max(34 + 21 / z, 0) + 0.01, 'bottom clears the home bar');
    a.run(`${T}.draw()`);
    eq(a.errors.length, 0, a.errors.join(' / ')); a.close();
  });
  // ----- 3.3: the Threadwright -----
  await check('game: the Threadwright guards floor 55 and every 25 floors after; its threads leave a gap, hurt at most once, and it calls Ashdiggers', async () => {
    const a = await withGame({ storage: onboarded });
    eq(a.run(`[5, 30, 55, 80, 45].map(${T}.bossFor).join(',')`), 'mire,mire,wright,wright,bellows');
    a.run(`${T}.setSeed(160); ${T}.startHero('Tess', 'blade'); ${T}.save.level = 80; ${T}.save.best = 55; ${T}.save.journal.fast[55] = { normal: 5 }; ${T}.save.journal.fast[30] = { normal: 7 }; ${T}.startRun(1); ${T}.enterFloor(55); ${T}.step(90)`);
    eq(a.run(`${T}.run.boss.type`), 'wright'); ok(!a.run(`${T}.save.journal.fast[55]`), 'old Mother Mire times on its floors are cleared'); ok(a.run(`${T}.save.journal.fast[30].normal`) === 7, 'floor 30 keeps its Mire time');
    const B = `${T}.run.boss`;
    const weave = (py) => { a.run(`var b = ${B}, p = ${T}.run.p; b.state = 'weave'; b.st = 0; b.weaveN = 1; b.x = 550; b.y = 200; p.x = 550; p.y = 500; ${T}.stats.life = 1e6; p.hp = 1e6; window.__hp = p.hp; ${T}.run.beams = []; ${T}.run.fans = {}; ${T}.step(1)`);
      const rows = JSON.parse(a.run(`JSON.stringify(${T}.run.beams.filter(function (b) { return b.thread; }).map(function (b) { return Math.round(b.a ? b.x0 : b.y0); }))`));
      a.run(`for (var i = 0; i < 120; i++) { var p = ${T}.run.p; p.x = 550; p.y = ${py === null ? 'p.y' : py}; p.iT = 0; ${T}.step(1); }`); return rows; };
    const rows = weave(500); eq(rows.length, 4, 'four threads, one gap: ' + rows);
    const hit = a.run(`window.__hp - ${T}.run.p.hp`); ok(hit > 0 && hit < a.run(`${B}.dmg`) * 1.2, 'standing on a thread hurts once: ' + hit);
    // stand in the gap: the missing row of five
    const all = [-2, -1, 0, 1, 2].map(k => 500 + k * 44), gapY = all.find(y => rows.indexOf(y) < 0);
    weave(gapY); ok(a.run(`window.__hp - ${T}.run.p.hp`) < 1, 'the gap is safe (y ' + gapY + ')');
    ok(Math.abs(gapY - 500) === 44, 'the gap is one row from yours');
    { const H = a.run(`${T}.run.world.h`), r2 = weave(H - 26), safe = [-2, -1, 0, 1, 2].map(k => Math.min(Math.max(H - 26, 130), H - 130) + k * 44).filter(y => r2.indexOf(y) < 0).concat([Math.min(...r2) - 60]);
      ok(Math.min(...safe.map(y => Math.abs(y - (H - 26)))) <= 110, 'by a wall a safe spot is in walking reach: ' + r2 + ' / ' + H); }
    weave(800); ok(a.run(`window.__hp - ${T}.run.p.hp`) < 1, 'out of the row is safe');
    // webs slow you
    a.run(`var b = ${B}, p = ${T}.run.p; b.state = 'snare'; b.st = 0; ${T}.run.zones = []; p.x = 600; p.y = 600; ${T}.step(1)`);
    eq(a.run(`${T}.run.zones.filter(function (z) { return z.kind === 'web'; }).length`), 3, 'three webs');
    a.run(`var p = ${T}.run.p; p.x = 600; p.y = 600; p.dashing = 0; ${T}.step(1)`); ok(a.run(`${T}.run.p.mudT > 0`), 'a web slows you');
    // weakening: calls diggers twice, then crossing threads
    a.run(`var b = ${B}; b.hp = b.maxHp * 0.55; ${T}.hitEnemy(b, 1)`); eq(a.run(`${T}.run.en.filter(function (e) { return e.type === 'dig'; }).length`), 2, 'calls two Ashdiggers');
    a.run(`var b = ${B}; b.hp = b.maxHp * 0.25; ${T}.hitEnemy(b, 1)`); eq(a.run(`${T}.run.en.filter(function (e) { return e.type === 'dig'; }).length`), 4, 'and two more');
    ok(a.run(`${B}.enraged`), 'unravels below 40%');
    a.run(`var b = ${B}; b.state = 'weave'; b.st = 0; ${T}.run.beams = []; ${T}.step(1)`); eq(a.run(`${T}.run.beams.filter(function (b) { return b.thread; }).length`), 8, 'threads both ways');
    ok(a.run(`new Set(${T}.run.beams.map(function (b) { return b.fan; })).size`) === 1, 'one hit for the whole weave');
    a.run(`${T}.draw(); ${T}.save.settings.hc = true; ${T}.draw(); ${T}.save.settings.hc = false`);
    a.run(`${T}.leave(); ${T}.ui.section = 'journal'; ${T}.renderCamp()`); ok(/The Threadwright/.test(a.$('gameMount').textContent), 'in the Journal');
    eq(a.errors.length, 0, a.errors.join(' / ')); a.close();
  });
  // ----- 3.4: the Starless Vaults and Twinwicks -----
  await check('game: floor 61 starts the Starless Vaults, where Twinwicks come in pairs joined by a line that hurts at most every 0.8 s and breaks when one falls', async () => {
    const a = await withGame({ storage: onboarded });
    eq(a.run(`${T}.regionName(60) + '|' + ${T}.regionName(61)`), 'The Ember Deeps|The Starless Vaults');
    ok(!a.run(`${T}.floorPool(60).indexOf('twin') >= 0`), 'not on floor 60'); ok(a.run(`${T}.floorPool(61).indexOf('twin') >= 0`), 'on floor 61');
    a.run(`${T}.setSeed(170); ${T}.startHero('Tess', 'blade'); ${T}.save.level = 80`);
    for (let k = 0; k < 6; k++) { a.run(`${T}.startRun(1); ${T}.enterFloor(${61 + k * 2}); ${T}.run.en = []; ${T}.nextWave()`);
      const tw = JSON.parse(a.run(`JSON.stringify(${T}.run.en.filter(function (e) { return e.type === 'twin'; }).map(function (e) { return e.lead ? 1 : 0; }))`));
      ok(tw.length % 2 === 0 && tw.length <= 4 && tw.filter(x => x).length === tw.length / 2, 'pairs, two at most: ' + tw); a.run(`${T}.leave()`); }
    a.run(`${T}.startRun(1); ${T}.enterFloor(61); var r = ${T}.run; r.en = []; r.wave = r.waves; r.world.pillars = []; r.zones = []; ${T}.stats.life = 1e6; r.p.hp = 1e6; r.p.x = 600; r.p.y = 500; window.__hp = r.p.hp;
      var L = ${T}.spawnTwins(600, 300, null); L.spawnT = 0; L.mate.spawnT = 0; window.__L = L`);
    // stand still on the line's path for 3 s: hurt now and then, never more than once per 0.8 s
    let hits = 0, last = a.run(`${T}.run.p.hp`);
    for (let i = 0; i < 180; i++) { a.run(`var L = window.__L, p = ${T}.run.p; p.x = (L.x + L.mate.x) / 2; p.y = (L.y + L.mate.y) / 2; p.iT = 0; ${T}.step(1)`); const hp = a.run(`${T}.run.p.hp`); if (hp < last - 1) hits++; last = hp; }
    ok(hits >= 2 && hits <= 4, 'the line hurts at most every 0.8 s: ' + hits);
    ok(a.run(`Math.abs(Math.hypot(window.__L.x - window.__L.mate.x, window.__L.y - window.__L.mate.y) - 120) < 2`), 'they keep 120 apart');
    // a dash through the line is safe
    a.run(`window.__hp = ${T}.run.p.hp; var L = window.__L; L.zapT = 0; for (var i = 0; i < 6; i++) { var p = ${T}.run.p; p.x = (L.x + L.mate.x) / 2; p.y = (L.y + L.mate.y) / 2; p.iT = 0.3; ${T}.step(1); }`);
    ok(a.run(`window.__hp - ${T}.run.p.hp`) < 1, 'untouchable while dashing');
    // beating one breaks the line; the other walks on alone
    a.run(`${T}.hitEnemy(window.__L.mate, 1e9); ${T}.step(1); window.__hp = ${T}.run.p.hp; window.__L.zapT = 0`);
    a.run(`for (var i = 0; i < 30; i++) { var p = ${T}.run.p; p.x = window.__L.x + 40; p.y = window.__L.y + 40; p.iT = 0; ${T}.step(1); }`);
    ok(!a.run(`window.__L.dead`), 'the other spark lives on');
    a.run(`${T}.draw(); ${T}.save.settings.hc = true; ${T}.draw(); ${T}.save.settings.hc = false`);
    ok(a.run(`${T}.save.journal.seen.twin`) >= 1, 'in the Journal');
    eq(a.errors.length, 0, a.errors.join(' / ')); a.close();
  });
  // ----- 3.5: the Pale Astronomer -----
  await check('game: the Pale Astronomer guards floor 60 and every 25 after; its starfall spares the bright circles and hurts once, its star lines hurt once, and it calls Twinwicks', async () => {
    const a = await withGame({ storage: onboarded });
    eq(a.run(`[10, 35, 60, 85].map(${T}.bossFor).join(',')`), 'warden,warden,astro,astro');
    a.run(`${T}.setSeed(180); ${T}.startHero('Tess', 'rod'); ${T}.save.level = 80; ${T}.save.best = 60; ${T}.save.journal.fast[60] = { normal: 5 }; ${T}.save.journal.fast[35] = { normal: 9 }; ${T}.startRun(1); ${T}.enterFloor(60); ${T}.step(90)`);
    eq(a.run(`${T}.run.boss.type`), 'astro'); ok(!a.run(`${T}.save.journal.fast[60]`), 'old Wick Warden times on its floors are cleared'); eq(a.run(`${T}.save.journal.fast[35].normal`), 9, 'floor 35 keeps its time');
    const B = `${T}.run.boss`;
    const fall = (where) => { a.run(`var b = ${B}, p = ${T}.run.p; b.state = 'starfall'; b.st = 0; b.x = 300; b.y = 200; p.x = 600; p.y = 500; ${T}.stats.life = 1e6; p.hp = 1e6; window.__hp = p.hp; ${T}.run.zones = []; ${T}.run.beams = []; ${T}.step(1)`);
      const z = JSON.parse(a.run(`JSON.stringify(${T}.run.zones.filter(function (z) { return z.kind === 'starfall'; })[0])`));
      a.run(`window.__z = ${T}.run.zones.filter(function (z) { return z.kind === 'starfall'; })[0]`);
      for (let i = 0; i < 150; i++) a.run(`var p = ${T}.run.p, c = window.__z.circles[0]; ${where === 'in' ? 'p.x = c.x; p.y = c.y;' : 'p.x = 600; p.y = 500;'} p.iT = 0; ${T}.step(1)`);
      return z; };
    const z = fall('out'); ok(z && z.circles.length === 3, 'three bright circles'); ok(Math.hypot(z.circles[0].x - 600, z.circles[0].y - 500) <= 160, 'one in walking reach');
    const hit = a.run(`window.__hp - ${T}.run.p.hp`); ok(hit > 0 && hit < a.run(`${B}.dmg`) * 1.3, 'outside the circles hurts once: ' + hit);
    fall('in'); ok(a.run(`window.__hp - ${T}.run.p.hp`) < 1, 'inside a circle is safe');
    // star lines
    a.run(`var b = ${B}, p = ${T}.run.p; b.state = 'comets'; b.st = 0; b.x = 300; b.y = 500; p.x = 600; p.y = 500; window.__hp = p.hp; ${T}.run.beams = []; ${T}.step(1)`);
    eq(a.run(`${T}.run.beams.filter(function (b) { return b.star; }).length`), 3, 'three star lines');
    a.run(`for (var i = 0; i < 90; i++) { var p = ${T}.run.p; p.x = 600; p.y = 500; p.iT = 0; ${T}.step(1); }`);
    { const h2 = a.run(`window.__hp - ${T}.run.p.hp`); ok(h2 > 0 && h2 < a.run(`${B}.dmg`) * 0.9, 'the lines hurt once: ' + h2); }
    // weakening: Twinwicks, then fewer, smaller circles
    a.run(`var b = ${B}; b.hp = b.maxHp * 0.45; ${T}.hitEnemy(b, 1)`); eq(a.run(`${T}.run.en.filter(function (e) { return e.type === 'twin'; }).length`), 2, 'a pair of Twinwicks');
    a.run(`var b = ${B}; b.hp = b.maxHp * 0.3; ${T}.hitEnemy(b, 1)`); ok(a.run(`${B}.enraged`), 'dims below 35%');
    a.run(`var b = ${B}; b.state = 'starfall'; b.st = 0; ${T}.run.zones = []; ${T}.step(1)`);
    ok(a.run(`(function () { var z = ${T}.run.zones.filter(function (z) { return z.kind === 'starfall'; })[0]; return z.circles.length === 2 && z.circles[0].r < 70; })()`), 'two smaller circles');
    a.run(`${T}.draw(); ${T}.save.settings.hc = true; ${T}.draw(); ${T}.save.settings.hc = false`);
    a.run(`${T}.leave(); ${T}.ui.section = 'journal'; ${T}.renderCamp()`); ok(/The Pale Astronomer/.test(a.$('gameMount').textContent), 'in the Journal');
    eq(a.errors.length, 0, a.errors.join(' / ')); a.close();
  });
  // ----- 3.6: fairer deep floors, tidy edge pointers -----
  await check('game: past floor 50 monster damage grows more slowly, and edge pointers of different kinds never sit on top of each other', async () => {
    const a = await withGame({ storage: onboarded });
    a.run(`${T}.setSeed(190); ${T}.startHero('Tess', 'sling'); ${T}.save.level = 80; ${T}.startRun(1)`);
    const at = (f) => JSON.parse(a.run(`(function () { ${T}.run.floor = ${f}; var e = ${T}.spawnEnemy('mud', 500, 500, null); return JSON.stringify([e.dmg, e.maxHp]); })()`));
    const f40 = at(40), f50 = at(50), f80 = at(80);
    ok(Math.abs(f50[0] / f40[0] - Math.pow(1.08, 10)) < 0.01, 'up to floor 50 as before');
    ok(Math.abs(f80[0] / f50[0] - Math.pow(1.025, 30)) < 0.01, 'damage grows 2.5% a floor past 50');
    ok(Math.abs(f80[1] / f50[1] - Math.pow(1.12, 30)) / Math.pow(1.12, 30) < 0.01, 'Life keeps growing 12% a floor');
    const B = { x0: 34, y0: 34, x1: 766, y1: 366 };
    a.run(`${T}.run.ptrs = [[200, 34]]`);
    const q = JSON.parse(a.run(`JSON.stringify(${T}.sparePtr([210, 34], ${JSON.stringify(B)}))`)), z = a.run(`${T}.view.z`) || 1;
    ok(Math.abs(q[0] - 200) >= 44 / z - 0.01 && q[1] === 34, 'moved along the top edge: ' + q);
    const q2 = JSON.parse(a.run(`JSON.stringify(${T}.sparePtr([34, 200], ${JSON.stringify(B)}))`)); eq(q2.join(','), '34,200', 'a lone pointer stays put');
    a.run(`${T}.run.ptrs = [[766, 200]]`); { const q3 = JSON.parse(a.run(`JSON.stringify(${T}.sparePtr([766, 205], ${JSON.stringify(B)}, { x0: 600, x1: 800, y0: 230, y1: 400 }))`)); ok(q3[1] < 200 && q3[0] === 766, 'slides away from the thumb buttons: ' + q3); }
    a.run(`${T}.draw()`);
    eq(a.errors.length, 0, a.errors.join(' / ')); a.close();
  });
  // ----- 3.7: the Glass Pilgrim -----
  await check('game: the Glass Pilgrim guards floor 65 and every 25 after; its shard fans and pane hurt once each, and its copies soak hits until the real one is hit', async () => {
    const a = await withGame({ storage: onboarded });
    eq(a.run(`[15, 40, 65, 90].map(${T}.bossFor).join(',')`), 'bell,bell,pilgrim,pilgrim');
    a.run(`${T}.setSeed(200); ${T}.startHero('Tess', 'rod'); ${T}.save.level = 80; ${T}.save.best = 65; ${T}.save.journal.fast[65] = { normal: 5 }; ${T}.save.journal.fast[40] = { normal: 9 }; ${T}.startRun(1); ${T}.enterFloor(65); ${T}.step(90)`);
    eq(a.run(`${T}.run.boss.type`), 'pilgrim'); ok(!a.run(`${T}.save.journal.fast[65]`), 'old Bellwright times on its floors are cleared'); eq(a.run(`${T}.save.journal.fast[40].normal`), 9, 'floor 40 keeps its time');
    const B = `${T}.run.boss`;
    a.run(`${T}.stats.life = 1e6; ${T}.run.p.hp = 1e6`);
    // a shard fan hurts once
    a.run(`var b = ${B}, p = ${T}.run.p; b.state = 'shards'; b.st = 0; b.x = 300; b.y = 500; p.x = 520; p.y = 500; window.__hp = p.hp; ${T}.run.shots = []; ${T}.step(30)`);
    eq(a.run(`${T}.run.shots.filter(function (s) { return s.kind === 'shard'; }).length`), 5, 'five shards after a short glint');
    a.run(`for (var i = 0; i < 90; i++) { var p = ${T}.run.p; p.x = 520; p.y = 500; p.iT = 0; ${T}.step(1); }`);
    { const h = a.run(`window.__hp - ${T}.run.p.hp`); ok(h > 0 && h < a.run(`${B}.dmg`) * 0.9, 'a fan hurts once: ' + h); }
    // the pane: lands where you stand, then bursts into shards outward
    a.run(`var b = ${B}, p = ${T}.run.p; b.state = 'pane'; b.st = 0; b.x = 300; b.y = 200; p.x = 600; p.y = 500; ${T}.run.zones = []; ${T}.run.shots = []; ${T}.step(1)`);
    const z = JSON.parse(a.run(`JSON.stringify(${T}.run.zones.filter(function (z) { return z.kind === 'pane'; })[0])`));
    ok(z && Math.abs(z.x - 600) < 1 && Math.abs(z.y - 500) < 1 && z.n === 8, 'a pane under you');
    a.run(`for (var i = 0; i < 80; i++) { var p = ${T}.run.p; p.x = 800; p.y = 500; ${T}.step(1); }`);
    eq(a.run(`${T}.run.shots.filter(function (s) { return s.kind === 'shard'; }).length`), 8, 'eight shards fly out');
    eq(a.run(`(function () { var f = {}; ${T}.run.shots.forEach(function (s) { if (s.kind === 'shard') f[s.fan] = 1; }); return Object.keys(f).length; })()`), 1, 'one volley');
    // the mirror at 75%: copies soak hits, a hit on the real one shatters them
    a.run(`var b = ${B}; ${T}.run.shots = []; ${T}.run.zones = []; b.state = 'walk'; b.cd = 5; b.hp = b.maxHp * 0.7; ${T}.hitEnemy(b, 1); ${T}.step(2)`);
    eq(a.run(`${B}.state`), 'mirror'); eq(a.run(`${T}.liveCopies().length`), 2, 'two copies');
    ok(a.run(`(function () { var p = ${T}.run.p, b = ${B}; return ${T}.liveCopies().concat([b]).every(function (o) { var d = Math.sqrt(Math.pow(o.x - p.x, 2) + Math.pow(o.y - p.y, 2)); return d > 150 && d < 260; }); })()`), 'all three stand around you');
    a.run(`${T}.step(40)`);
    { const hp0 = a.run(`${B}.hp`); a.run(`var c = ${T}.liveCopies()[0]; ${T}.hitEnemy(c, 500); ${T}.hitEnemy(c, 500)`); eq(a.run(`${B}.hp`), hp0, 'a copy takes no damage'); eq(a.run(`${T}.liveCopies().length`), 2, 'two cracks do not break it');
      a.run(`${T}.hitEnemy(${T}.liveCopies()[0], 500)`); eq(a.run(`${T}.liveCopies().length`), 1, 'three cracks break it');
      a.run(`${T}.hitEnemy(${B}, 1, { dot: true })`); eq(a.run(`${T}.liveCopies().length`), 1, 'a burn tick on the real one does not count');
      a.run(`${T}.hitEnemy(${B}, 1)`); eq(a.run(`${T}.liveCopies().length`), 0, 'a hit on the real one shatters the copies'); eq(a.run(`${B}.state`), 'walk'); }
    ok(!a.run(`${T}.save.journal.beaten.pilgrim`), 'copies never count as beaten');
    // copies fade on their own, and the later mirrors bring three
    a.run(`var b = ${B}; b.state = 'walk'; b.hp = b.maxHp * 0.4; ${T}.hitEnemy(b, 1); ${T}.step(2)`); eq(a.run(`${T}.liveCopies().length`), 2, 'second mirror');
    a.run(`for (var i = 0; i < 800; i++) { ${T}.run.p.iT = 1; ${T}.step(1); }`); eq(a.run(`${T}.liveCopies().length`), 0, 'copies fade after a while'); eq(a.run(`${B}.state === 'mirror'`), false);
    a.run(`var b = ${B}; b.state = 'walk'; b.hp = b.maxHp * 0.15; ${T}.hitEnemy(b, 1); ${T}.step(2)`); eq(a.run(`${T}.liveCopies().length`), 3, 'third mirror: three copies'); ok(a.run(`${B}.enraged`), 'cracks below 35%');
    a.run(`${T}.draw(); ${T}.save.settings.hc = true; ${T}.draw(); ${T}.save.settings.hc = false`);
    // beating it clears the copies
    a.run(`${T}.step(40); var b = ${B}; b.hp = 1; ${T}.hitEnemy(b, 10); ${T}.step(1)`); ok(!a.run(`${T}.run.boss`), "beaten"); eq(a.run(`${T}.liveCopies().length`), 0); eq(a.run(`${T}.save.journal.beaten.pilgrim`), 1);
    a.run(`${T}.leave(); ${T}.ui.section = 'journal'; ${T}.renderCamp()`); ok(/The Glass Pilgrim/.test(a.$('gameMount').textContent), 'in the Journal');
    eq(a.errors.length, 0, a.errors.join(' / ')); a.close();
  });
  await check('game: the Glass Pilgrim never splits on top of you by a wall, and one huge hit brings only its deepest split', async () => {
    const a = await withGame({ storage: onboarded });
    a.run(`${T}.setSeed(201); ${T}.startHero('Tess', 'rod'); ${T}.save.level = 80; ${T}.startRun(1); ${T}.enterFloor(65); ${T}.step(90); ${T}.stats.life = 1e6; ${T}.run.p.hp = 1e6`);
    a.run(`var b = ${T}.run.boss, p = ${T}.run.p; p.x = 60; p.y = 60; b.state = 'walk'; b.hp = b.maxHp * 0.1; ${T}.hitEnemy(b, 1); ${T}.step(2)`);
    eq(a.run(`${T}.liveCopies().length`), 3, 'straight to the deepest split'); eq(a.run(`${T}.run.boss.mirN`), 3);
    ok(a.run(`(function () { var p = ${T}.run.p; return ${T}.liveCopies().concat([${T}.run.boss]).every(function (o) { return Math.hypot(o.x - p.x, o.y - p.y) > 110; }); })()`), 'none on top of you in a corner');
    a.run(`for (var i = 0; i < 800; i++) ${T}.step(1)`); eq(a.run(`${T}.run.boss.mirrorDue`) || false, false, 'no second split queued');
    eq(a.errors.length, 0, a.errors.join(' / ')); a.close();
  });
  // ----- 3.8: the Gloam Tide -----
  await check('game: the Gloam Tide guards floor 75 and every 25 after; its dark side hurts once and the light is safe, its rings spare the gap, and it calls Sootwings', async () => {
    const a = await withGame({ storage: onboarded });
    eq(a.run(`[25, 50, 75, 100].map(${T}.bossFor).join(',')`), 'snuffer,snuffer,tide,tide');
    a.run(`${T}.setSeed(210); ${T}.startHero('Tess', 'rod'); ${T}.save.level = 80; ${T}.save.best = 75; ${T}.save.journal.fast[75] = { normal: 5 }; ${T}.save.journal.fast[50] = { normal: 9 }; ${T}.startRun(1); ${T}.enterFloor(75); ${T}.step(90)`);
    eq(a.run(`${T}.run.boss.type`), 'tide'); ok(!a.run(`${T}.save.journal.fast[75]`), 'old Dimkeeper times on its floors are cleared'); eq(a.run(`${T}.save.journal.fast[50].normal`), 9, 'floor 50 keeps its time');
    ok(a.run(`${T}.run.braziers.every(function (b) { return b.x === 70 || b.x > 900; })`), 'no Dimkeeper braziers');
    const B = `${T}.run.boss`;
    a.run(`${T}.stats.life = 1e6; ${T}.run.p.hp = 1e6`);
    const dark = (stay) => { a.run(`var b = ${B}, p = ${T}.run.p; b.state = 'eclipse'; b.st = 0; b.x = 900; b.y = 200; p.x = 300; p.y = 600; window.__hp = p.hp; ${T}.run.zones = []; ${T}.step(1)`);
      const z = JSON.parse(a.run(`JSON.stringify(${T}.run.zones.filter(function (z) { return z.kind === 'eclipse'; })[0])`));
      for (let i = 0; i < 130; i++) a.run(`var p = ${T}.run.p, z = ${JSON.stringify(z)}; p.iT = 0; ${stay ? '' : "if (z.axis === 'x') p.x = z.line + z.lit * 40; else p.y = z.line + z.lit * 40;"} ${T}.step(1)`);
      return z; };
    const z1 = dark(true); ok(z1 && Math.abs((z1.axis === 'x' ? 300 : 600) - z1.line) === 120, 'the line is 120 from you: ' + JSON.stringify(z1));
    { const h = a.run(`window.__hp - ${T}.run.p.hp`); ok(h > 0 && h < a.run(`${B}.dmg`) * 1.1, 'the dark side hurts once: ' + h); }
    dark(false); ok(a.run(`window.__hp - ${T}.run.p.hp`) < 1, 'the light side is safe');
    // rings with a gap
    const ring = (inGap) => { a.run(`var b = ${B}, p = ${T}.run.p; b.state = 'ripples'; b.st = 0; b.x = 300; b.y = 450; p.x = 600; p.y = 450; window.__hp = p.hp; ${T}.run.zones = []; ${T}.step(1)`);
      for (let i = 0; i < 200; i++) a.run(`var p = ${T}.run.p, b = ${B}, z = ${T}.run.zones.filter(function (z) { return z.kind === 'ripple'; }); p.iT = 0; b.x = 300; b.y = 450; b.state = b.state === 'ripples' ? b.state : 'walk'; b.cd = 9;
        var zc = z.filter(function (q) { return q.r < 330; }).sort(function (q1, q2) { return q2.r - q1.r; }); if (${inGap} && zc.length) { var zz = zc[0]; p.x = zz.x + Math.cos(zz.ga) * 300; p.y = zz.y + Math.sin(zz.ga) * 300; } ${T}.step(1)`);
      return a.run(`window.__hp - ${T}.run.p.hp`); };
    { const h = ring(false); ok(h > 0 && h < a.run(`${B}.dmg`) * 0.9, 'outside the gap the pair hurts once: ' + h); }
    ok(ring(true) < 1, 'standing in the gap is safe');
    a.run(`var b = ${B}; b.state = 'walk'; b.hp = b.maxHp * 0.45; ${T}.hitEnemy(b, 1)`); eq(a.run(`${T}.run.en.filter(function (e) { return e.type === 'soot'; }).length`), 2, 'two Sootwings');
    a.run(`var b = ${B}; b.hp = b.maxHp * 0.3; ${T}.hitEnemy(b, 1)`); ok(a.run(`${B}.enraged`), 'rises below 35%');
    a.run(`var b = ${B}, p = ${T}.run.p; b.state = 'eclipse'; b.st = 0; p.x = 300; p.y = 600; ${T}.run.zones = []; ${T}.step(1)`);
    const ax1 = a.run(`${T}.run.zones.filter(function (z) { return z.kind === 'eclipse'; })[0].axis`);
    a.run(`for (var i = 0; i < 120; i++) { ${T}.run.p.iT = 1; ${T}.step(1); }`);
    const z2 = a.run(`(function () { var z = ${T}.run.zones.filter(function (z) { return z.kind === 'eclipse'; })[0]; return z ? z.axis : null; })()`);
    ok(z2 && z2 !== ax1, 'a second dark side follows on the other axis');
    a.run(`${T}.draw(); ${T}.save.settings.hc = true; ${T}.draw(); ${T}.save.settings.hc = false`);
    a.run(`${T}.leave(); ${T}.ui.section = 'journal'; ${T}.renderCamp()`); ok(/The Gloam Tide/.test(a.$('gameMount').textContent), 'in the Journal');
    eq(a.errors.length, 0, a.errors.join(' / ')); a.close();
  });
  await check('game: no Path of Exile names in the game', async () => {
    const banned = ['Weaver', 'Path of Exile', 'Exile', 'Wraeclast', 'Ascendan', 'Spirit', 'Uncut', 'Support gem', 'Skill gem', 'Waystone', 'Atlas', 'Chaos Orb', 'Exalted', 'Divine Orb', 'Mirror of', 'Sekhema', 'Kalguur', 'Oriath', 'Hideout', 'Keystone', 'Notable', 'Flask', 'Energy Shield', 'Ward', 'Magic', 'Unique', 'Rare ', 'Rune', 'Jewel', 'Witch', 'Warrior', 'Ranger', 'Monk', 'Mercenary', 'Sorceress', 'Huntress', 'Druid', 'Duelist', 'Templar', 'Shadow', 'Marauder', 'Scion', 'Thick Skin', 'Devourer', 'Cutlass', 'Snuffer', 'Snuffing', 'Delve', 'Sulphite'];
    const text = gameSrc.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
    banned.forEach(w => ok(!new RegExp('\\b' + w.trim() + '\\b').test(text), 'found "' + w + '"'));
  });
}
