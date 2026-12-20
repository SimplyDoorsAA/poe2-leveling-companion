// Checks for Lanternfall, the game tab (4.17). The most important ones prove the game can't touch the companion's saved progress.
import fs from 'fs'; import path from 'path';

export async function gameChecks({ check, ok, eq, boot, ROOT, fixture, onboarded }) {
  const gameSrc = fs.readFileSync(path.join(ROOT, 'game/lanternfall.js'), 'utf8');
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const T = 'Lanternfall._t';
  // jsdom doesn't run the injected script tag, so the checks put the file in the page themselves after the tab asks for it.
  async function withGame(opts = {}) {
    const a = await boot(opts);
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
    calls.forEach(c => ok(/localStorage\.(getItem|setItem|removeItem)\((KEY|KEY_DAMAGED)\b/.test(c), 'unexpected storage use: ' + c));
    ok(/var KEY = 'lanternfall_save_v1'/.test(gameSrc) && /var KEY_DAMAGED = 'lanternfall_save_v1_damaged'/.test(gameSrc), 'keys start with lanternfall_');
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
    eq(a.run(`${T}.bossFor(5) + ',' + ${T}.bossFor(10) + ',' + ${T}.bossFor(15) + ',' + ${T}.bossFor(20)`), 'mire,warden,bell,mire');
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
    const saved = JSON.parse(a.run(`localStorage.getItem('lanternfall_save_v1')`)); eq(saved.bag.length, bag, 'items kept'); eq(saved.level, lvl, 'level kept'); eq(saved.stats.falls, 1);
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
  await check('game: no Path of Exile names in the game', async () => {
    const banned = ['Path of Exile', 'Exile', 'Wraeclast', 'Ascendan', 'Spirit', 'Uncut', 'Support gem', 'Skill gem', 'Waystone', 'Atlas', 'Chaos Orb', 'Exalted', 'Divine Orb', 'Mirror of', 'Sekhema', 'Kalguur', 'Oriath', 'Hideout', 'Keystone', 'Notable', 'Flask', 'Energy Shield', 'Ward', 'Magic', 'Unique', 'Rare ', 'Rune', 'Jewel', 'Witch', 'Warrior', 'Ranger', 'Monk', 'Mercenary', 'Sorceress', 'Huntress', 'Druid', 'Duelist', 'Templar', 'Shadow', 'Marauder', 'Scion'];
    const text = gameSrc.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
    banned.forEach(w => ok(!new RegExp('\\b' + w.trim() + '\\b').test(text), 'found "' + w + '"'));
  });
}
