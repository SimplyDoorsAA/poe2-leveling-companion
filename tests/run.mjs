// Automated checks for the PoE 2 Leveling Companion.
// Run from this folder: npm ci && node run.mjs   (exits with an error if any check fails)
import { boot, ROOT } from './harness.mjs';
import fs from 'fs'; import path from 'path';

const results = []; let failed = 0;
async function check(name, fn) {
  try { await fn(); results.push('PASS  ' + name); }
  catch (e) { failed++; results.push('FAIL  ' + name + '\n      ' + (e && e.message || e)); }
}
function ok(cond, msg) { if (!cond) throw new Error(msg || 'expected true'); }
function eq(a, b, msg) { if (a !== b) throw new Error((msg ? msg + ': ' : '') + 'expected ' + JSON.stringify(b) + ', got ' + JSON.stringify(a)); }
const fixture = JSON.parse(fs.readFileSync(path.join(ROOT, 'tests/fixtures/storage-4.13.1.json'), 'utf8'));
const onboarded = { poe2_companion_ui: JSON.stringify({ onboarded: true, toured: true, tourOffered: true }) };
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');

await check('app starts with no script errors', async () => {
  const a = await boot(); eq(a.errors.length, 0, a.errors.join(' / ')); ok(a.run('state.guide.acts.length') === 6, 'six acts'); a.close();
});
await check('app version matches the offline cache name in sw.js', async () => {
  const v = /var APP_VERSION = '([^']+)'/.exec(html)[1], sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  ok(sw.includes("var CACHE = 'poe2-companion-v" + v + "'"), 'sw.js CACHE should be poe2-companion-v' + v);
});
await check('guides use the 1.0 bench name', async () => { ok(!/Reforging Bench/.test(html), 'found "Reforging Bench"'); });
await check('built-in guide gem levels are not earlier than the game allows', async () => {
  const a = await boot(); await a.run('loadGems()');
  const bad = JSON.parse(a.run(`JSON.stringify([].concat.apply([], BUILTIN_GUIDES.map(function (b) { return b.guide.skills.filter(function (s) { var need = gemNeedLevel(s.name); return need > 1 && (s.level || 1) < need; }).map(function (s) { return b.id + ': ' + s.name + ' ' + s.level + ' < ' + gemNeedLevel(s.name); }); })))`));
  eq(bad.length, 0, bad.join(', ')); a.close();
});
await check('every gem named in the built-in guides exists in the gem data', async () => {
  const a = await boot(); await a.run('loadGems()');
  const missing = JSON.parse(a.run(`JSON.stringify([].concat.apply([], BUILTIN_GUIDES.map(function (b) { return b.guide.skills.filter(function (s) { return !gemFind(s.name); }).map(function (s) { return b.id + ': ' + s.name; }); })))`));
  eq(missing.length, 0, 'missing: ' + missing.join(', ')); a.close();
});
await check('saved progress from 4.13.1 carries over (both characters)', async () => {
  const a = await boot({ storage: fixture });
  const m = JSON.parse(a.run(`JSON.stringify({ lvl: state.level, steps: Object.keys(state.checkedSteps).length, sk: Object.keys(state.checkedSkills).length, bid: builtinIdOf(state.guide), note: state.actNotes[state.guide.acts[0].id], skew: state.guide.skills.filter(function (k) { return k.name === 'Skewer'; })[0].level })`));
  eq(m.lvl, 17, 'level'); eq(m.steps, 6, 'ticked steps'); eq(m.sk, 3, 'ticked gems'); eq(m.bid, 'bleed-maa', 'upgraded to the current built-in guide'); eq(m.note, 'my note', 'notes'); eq(m.skew, 22, 'corrected Skewer level');
  const alt = a.run(`profiles.list[1].id`); a.run(`switchProfile('${alt}')`);
  const m2 = JSON.parse(a.run(`JSON.stringify({ lvl: state.level, steps: Object.keys(state.checkedSteps).length, bid: builtinIdOf(state.guide) })`));
  eq(m2.lvl, 25); eq(m2.steps, 2); eq(m2.bid, 'la-deadeye'); eq(a.errors.length, 0, a.errors.join(' / ')); a.close();
});
await check('clearing progress keeps a safety copy that Undo puts back', async () => {
  const a = await boot({ storage: fixture });
  a.$('rProgress').click();
  eq(a.run('Object.keys(state.checkedSteps).length'), 0, 'cleared');
  ok(a.run('!!safetyCopy()'), 'safety copy kept'); ok(/Undo/.test(a.$('toastUndo').textContent) && !a.$('toastUndo').classList.contains('hidden'), 'undo button shown');
  a.$('toastUndo').click();
  eq(a.run('Object.keys(state.checkedSteps).length'), 6, 'ticks back'); eq(a.run('state.level'), 17, 'level back'); eq(a.run('state.actNotes[state.guide.acts[0].id]'), 'my note', 'notes back');
  ok(!a.run('safetyCopy()'), 'safety copy used up'); a.close();
});
await check('switching build can be undone, including the old guide', async () => {
  const a = await boot({ storage: fixture });
  a.run(`switchBuild('storm-sorc')`); eq(a.run('builtinIdOf(state.guide)'), 'storm-sorc');
  a.run('restoreSafetyCopy()'); eq(a.run('builtinIdOf(state.guide)'), 'bleed-maa'); eq(a.run('Object.keys(state.checkedSkills).length'), 3, 'gem ticks back'); a.close();
});
await check('restoring a sync code can be undone', async () => {
  const a = await boot({ storage: fixture });
  const code = await a.run('encodeSync(true)');
  a.run(`state.checkedSteps = Object.create(null); state.level = 3; save();`);
  a.$('syncIn').value = code; a.$('syncRestore').click(); await new Promise(r => setTimeout(r, 300));
  eq(a.run('state.level'), 17, 'restored'); a.run('restoreSafetyCopy()'); eq(a.run('state.level'), 3, 'undone'); a.close();
});
await check('loading progress from a link can be undone', async () => {
  const a = await boot({ storage: fixture });
  const code = await a.run('encodeSync(false)');
  a.run(`state.level = 40; save(); location.hash = '#sync=' + encodeURIComponent(${JSON.stringify(code)});`);
  await new Promise(r => setTimeout(r, 400));
  const btn = Array.from(a.$('dlgBody').querySelectorAll('button')).find(b => /^Replace/.test(b.textContent)); ok(btn, 'replace button'); btn.click();
  eq(a.run('state.level'), 17, 'replaced'); a.run('restoreSafetyCopy()'); eq(a.run('state.level'), 40, 'undone'); a.close();
});
await check('damaged saved data is set aside, not overwritten', async () => {
  const a = await boot({ storage: { poe2_companion_state_v1: '{broken', ...onboarded } });
  eq(a.run(`localStorage.getItem(storeKey() + '_damaged')`), '{broken'); ok(!a.$('banner').classList.contains('hidden'), 'banner shown'); a.close();
});
await check('deleting a character also removes its safety copy and sessions', async () => {
  const a = await boot({ storage: fixture });
  const alt = a.run('profiles.list[1].id');
  a.run(`localStorage.setItem(storeKey('${alt}') + '_safety', '{}'); localStorage.setItem(storeKey('${alt}') + '_sessions', '{}'); renderProfiles();`);
  const del = Array.from(a.w.document.querySelectorAll('#profList button, button')).find(b => b.textContent === 'Delete'); ok(del, 'delete button'); del.click();
  eq(a.run(`localStorage.getItem(storeKey('${alt}') + '_safety')`), null); eq(a.run(`localStorage.getItem(storeKey('${alt}') + '_sessions')`), null); eq(a.run(`localStorage.getItem(storeKey('${alt}'))`), null); a.close();
});
await check('holding a key down does not tick several steps', async () => {
  const a = await boot({ storage: onboarded });
  const k = (rep) => a.w.document.body.dispatchEvent(new a.w.KeyboardEvent('keydown', { key: 'd', repeat: rep, bubbles: true }));
  k(false); k(true); k(true);
  eq(a.run('Object.keys(state.checkedSteps).length'), 1); a.close();
});
await check('a change made in another tab is loaded, not overwritten', async () => {
  const a = await boot({ storage: fixture });
  const other = JSON.parse(a.run('localStorage.getItem(storeKey())')); other.level = 33; const txt = JSON.stringify(other);
  a.run(`localStorage.setItem(storeKey(), ${JSON.stringify(txt)})`);
  a.w.dispatchEvent(new a.w.StorageEvent('storage', { key: 'poe2_companion_state_v1', newValue: txt, storageArea: a.w.localStorage }));
  eq(a.run('state.level'), 33, 'reloaded'); eq(a.run('undoStack.length'), 0, 'old undo steps dropped'); a.close();
});
await check('switching characters pauses the run timer', async () => {
  const a = await boot({ storage: fixture });
  a.run('startTimer()'); ok(a.run('state.timer.running'));
  const alt = a.run('profiles.list[1].id'); a.run(`switchProfile('${alt}'); switchProfile('main');`);
  ok(!a.run('state.timer.running'), 'paused'); a.close();
});
await check('an old OpenRouter key is removed; backups never carry the AI key', async () => {
  const a = await boot({ storage: { ...fixture, poe2_companion_vision_cfg: JSON.stringify({ key: 'sk-or-v1-abc', provider: 'gemini' }) } });
  ok(!/sk-or/.test(a.run('localStorage.getItem(VISION_KEY)') || ''), 'old key gone');
  a.run(`saveJson(VISION_KEY, { provider: 'gemini', key: 'AIzaTESTKEY123' })`);
  ok(!/AIzaTESTKEY123/.test(a.run('JSON.stringify(backupData())')), 'key in backup');
  ok(!/AIzaTESTKEY123/.test(await a.run('encodeSync(true)')), 'key in sync code'); a.close();
});
await check('backup reminder shows once when there is progress and no recent backup', async () => {
  const a = await boot({ storage: fixture });
  a.run('maybeRemindBackup()'); ok(/Back up now/.test(a.$('toastUndo').textContent) && !a.$('toast').classList.contains('hidden'), 'reminder shown');
  a.run('hideToast(); maybeRemindBackup()'); ok(a.$('toast').classList.contains('hidden'), 'not again the same day');
  a.run(`setPref('bkNudgeAt', 0); markBackup(); hideToast(); maybeRemindBackup()`); ok(a.$('toast').classList.contains('hidden'), 'not after a backup');
  ok(/Last backup of/.test(a.$('bkLast').textContent), 'settings line'); a.close();
});
await check('storage persistence is requested after a tap once there is progress', async () => {
  const a = await boot({ storage: fixture });
  a.w.document.body.dispatchEvent(new a.w.Event('pointerup', { bubbles: true })); await new Promise(r => setTimeout(r, 50));
  eq(a.w.__persistCalls, 1); a.close();
});
await check('session: ticks and levels are recorded and the recap lists them', async () => {
  const a = await boot({ storage: fixture });
  a.run(`var n = nextStep(activeAct()); setChecked('step', n.id, true, n.title); setLevel(19);`);
  const cur = JSON.parse(a.run('JSON.stringify(sesLoad().cur)')); eq(cur.steps.length, 1); eq(cur.lv0, 17);
  ok(/End session/.test(a.$('tab-run').textContent), 'session card on Run tab');
  a.run('endSession()');
  const body = a.$('dlgBody').textContent; ok(/Level 17 to 19/.test(body) && /1 step done/.test(body) && /Next up/.test(body), body.slice(0, 200));
  a.$('dlgBody').querySelector('button[data-ic="speaker"]').click(); ok((a.w.__spoken || []).some(t => /This session/.test(t)), 'read aloud');
  eq(a.run('sesLoad().past.length'), 1); eq(a.run('sesLoad().cur'), null); a.close();
});
await check('session: an undone tick is left out of the recap', async () => {
  const a = await boot({ storage: fixture });
  a.run(`var n = nextStep(activeAct()); setChecked('step', n.id, true, n.title); setChecked('step', n.id, false, n.title);`);
  a.run('endSession()'); ok(/No steps ticked/.test(a.$('dlgBody').textContent), a.$('dlgBody').textContent.slice(0, 120)); a.close();
});
await check('session: closes after 90 quiet minutes and greets you 4 hours later', async () => {
  const a = await boot({ storage: fixture });
  a.run(`var n = nextStep(activeAct()); setChecked('step', n.id, true, n.title);`);
  a.run(`var o = sesLoad(); o.cur.start -= 5 * 3600000; o.cur.last -= 5 * 3600000; o.greeted -= 5 * 3600000; sesSave(o); sesExpire(); renderAll();`);
  eq(a.run('sesLoad().cur'), null, 'expired'); ok(!a.$('welcomeBack').classList.contains('hidden'), 'welcome back card shown');
  ok(/Next up/.test(a.$('welcomeBack').textContent), 'shows next step');
  Array.from(a.$('welcomeBack').querySelectorAll('button')).find(b => b.textContent === 'Got it').click();
  ok(a.$('welcomeBack').classList.contains('hidden'), 'dismissed'); a.close();
});
await check('session: replacing the guide closes the open session', async () => {
  const a = await boot({ storage: fixture });
  a.run(`var n = nextStep(activeAct()); setChecked('step', n.id, true, n.title); switchBuild('storm-sorc');`);
  eq(a.run('sesLoad().cur'), null); a.close();
});
await check('session: couch mode shows End session', async () => {
  const a = await boot({ storage: fixture });
  a.run(`var n = nextStep(activeAct()); setChecked('step', n.id, true, n.title); openHud();`);
  ok(!a.$('hudEnd').classList.contains('hidden'), 'shown'); a.$('hudEnd').click(); ok(!a.$('dlgModal').classList.contains('hidden'), 'recap open'); a.close();
});

await check('session: clearing progress records the session as it was, before the clear', async () => {
  const a = await boot({ storage: fixture });
  a.run(`setLevel(18); var n = nextStep(activeAct()); setChecked('step', n.id, true, n.title);`);
  a.$('rProgress').click();
  const p = JSON.parse(a.run('JSON.stringify(sesLoad().past[0])')); eq(p.lv0, 17); eq(p.lv1, 18); eq(p.steps.length, 1);
  a.$('toastUndo').click(); eq(a.run('sesLoad().past.length'), 1, 'still one session after Undo'); a.close();
});
await check('with no room for a safety copy, you can still choose to go ahead (no Undo offered)', async () => {
  const a = await boot({ storage: fixture });
  a.run(`var _set = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (/_safety$/.test(k)) throw new Error('QuotaExceededError'); return _set.call(this, k, v); };`);
  a.$('rProgress').click();
  eq(a.run('Object.keys(state.checkedSteps).length'), 0, 'cleared after you said yes'); ok(a.$('toastUndo').classList.contains('hidden'), 'no Undo button'); a.close();
});
await check('a damaged saved session does not break the app', async () => {
  const bad = { ...fixture, poe2_companion_state_v1_sessions: JSON.stringify({ past: [{ start: Date.now() - 6 * 3600e3, end: Date.now() - 5 * 3600e3 }, { start: 'x' }], greeted: 0 }) };
  const a = await boot({ storage: bad });
  eq(a.errors.length, 0, a.errors.join(' / ')); ok(a.$('acts').children.length >= 6, 'acts drawn'); ok(!a.$('welcomeBack').classList.contains('hidden'), 'card still shown'); a.close();
});
await check('session: coming back to a tab left open closes the old session', async () => {
  const a = await boot({ storage: fixture });
  a.run(`var n = nextStep(activeAct()); setChecked('step', n.id, true, n.title); var o = sesLoad(); o.cur.start -= 6 * 3600000; o.cur.last -= 6 * 3600000; o.greeted -= 6 * 3600000; sesSave(o);`);
  a.w.document.dispatchEvent(new a.w.Event('visibilitychange'));
  eq(a.run('sesLoad().cur'), null, 'closed'); ok(!a.$('welcomeBack').classList.contains('hidden'), 'welcome back shown'); a.close();
});
await check('session: the read-aloud recap uses words, not symbols, and starts with what is next', async () => {
  const a = await boot({ storage: fixture });
  const txt = a.run(`sesSpeech({ start: 0, end: 0, play: 80 * 60000, lv0: 10, lv1: 12, steps: [{ t: 'a', a: 'Act 1' }], gain: { spirit: 30, coldRes: 10 }, gems: [], ready: [], next: 'Kill Beira \u2192 +10% Cold Resistance (Act 1)' }, 'This session.')`);
  ok(/^This session\. Next up:/.test(txt), txt); ok(!/[\u2192+%]| h\b| min\b/.test(txt), txt); ok(/1 hour 20 minutes/.test(txt), txt); a.close();
});
await check('session: ending from couch mode goes back to couch mode after Done', async () => {
  const a = await boot({ storage: fixture });
  a.run(`var n = nextStep(activeAct()); setChecked('step', n.id, true, n.title); openHud();`);
  a.$('hudEnd').click(); ok(!a.run('hudOpen()'), 'couch mode closed for the recap');
  Array.from(a.$('dlgBody').querySelectorAll('button')).find(b => b.textContent === 'Done').click();
  ok(a.run('hudOpen()'), 'back in couch mode'); a.close();
});

await check('act buttons under the steps move between acts and stop at the ends', async () => {
  const a = await boot({ storage: fixture });
  ok(!a.w.document.querySelector('#actPanel .actnav .prev'), 'no back button on Act 1');
  a.w.document.querySelector('#actPanel .actnav .next').click(); eq(a.run('state.guide.acts.indexOf(activeAct())'), 1);
  eq(a.w.document.activeElement && a.w.document.activeElement.tagName, 'H2', 'focus on the act heading');
  a.w.document.querySelector('#actPanel .actnav .prev').click(); eq(a.run('state.guide.acts.indexOf(activeAct())'), 0);
  a.run('state.activeActId = state.guide.acts[5].id; renderAll();'); ok(!a.w.document.querySelector('#actPanel .actnav .next'), 'no next on the last act'); a.close();
});
await check('couch mode shows how many steps this session', async () => {
  const a = await boot({ storage: fixture });
  a.run(`var n = nextStep(activeAct()); setChecked('step', n.id, true, n.title); openHud();`);
  ok(/1 step this session/.test(a.$('hudProg').textContent), a.$('hudProg').textContent); a.close();
});

await check('focus stays on the act buttons and heading after the page redraws', async () => {
  const a = await boot({ storage: fixture });
  const nx = a.w.document.querySelector('#actPanel .actnav .next'); nx.focus(); a.run('renderAll()');
  eq(a.w.document.activeElement && a.w.document.activeElement.getAttribute('data-cid'), 'an:next', 'button keeps focus');
  a.w.document.querySelector('#actPanel .actnav .next').click(); a.run('renderAll()');
  ok(/^ah:/.test(a.w.document.activeElement && a.w.document.activeElement.getAttribute('data-cid') || ''), 'heading keeps focus'); a.close();
});

console.log(results.join('\n'));
console.log(failed ? '\n' + failed + ' check(s) failed.' : '\nAll ' + results.length + ' checks passed.');
process.exit(failed ? 1 : 0);
