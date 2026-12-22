// Automated checks for the PoE 2 Leveling Companion.
// Run from this folder: npm ci && node run.mjs   (exits with an error if any check fails)
import { boot, ROOT } from './harness.mjs';
import fs from 'fs'; import path from 'path';

const results = []; let failed = 0, nth = 0;
const [part, parts] = (process.env.PART || '0/1').split('/').map(Number);   // PART=0/3, 1/3 and 2/3 split the checks over three runs
async function check(name, fn, opts) {
  if (nth++ % parts !== part) return;
  if (process.env.ONLY && name.indexOf(process.env.ONLY) < 0) return;
  if (opts && opts.notWeekly && process.env.GITHUB_WORKFLOW === 'Refresh game data') return;   // a renamed passive shouldn't hold back the weekly data; the app points it out by itself
  try { await fn(); results.push('PASS  ' + name); }
  catch (e) { failed++; results.push('FAIL  ' + name + '\n      ' + (e && e.message || e)); }
}
function ok(cond, msg) { if (!cond) throw new Error(msg || 'expected true'); }
function eq(a, b, msg) { if (a !== b) throw new Error((msg ? msg + ': ' : '') + 'expected ' + JSON.stringify(b) + ', got ' + JSON.stringify(a)); }
const fixture = JSON.parse(fs.readFileSync(path.join(ROOT, 'tests/fixtures/storage-4.13.1.json'), 'utf8'));
const onboarded = { poe2_companion_ui: JSON.stringify({ onboarded: true, toured: true, tourOffered: true }) };
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const OLD_WORDS = `{ 'p-01': ['Two-Handed', 'First damage nodes.'], 'p-05': ['Blood Tearing', ''], 'p-11': ['Battle-hardened', ''] }`;   // the bleed guide's search words up to 4.36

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


// ---------- 4.16: your week ----------
const H = 3600e3;
function seedWeek(a, extra = '') {
  const now = Date.now();
  a.run(`var o = sesLoad(); o.past = [
    { start: ${now} - 26 * ${H}, end: ${now} - 25 * ${H}, play: 50 * 60000, lv0: 14, lv1: 16, steps: [{ t: 'Kill Crowbell', a: 'Act 1' }, { t: 'Step B', a: 'Act 2' }], gain: { passives: 2 }, gems: ['Skewer'], ready: [], next: '' },
    { start: ${now} - 50 * ${H}, end: ${now} - 48 * ${H}, play: 110 * 60000, lv0: 12, lv1: 14, steps: [{ t: 'Kill Crowbell', a: 'Act 1' }], gain: { passives: 1, spirit: 30 }, gems: ['Skewer', 'Berserk'], ready: [], next: '' },
    { start: ${now} - 240 * ${H}, end: ${now} - 239 * ${H}, play: 60 * 60000, lv0: 5, lv1: 12, steps: [{ t: 'Old step', a: 'Act 1' }], gain: { spirit: 30 }, gems: ['Old gem'], ready: [], next: '' }];
    o.cur = null; ${extra} sesSave(o); renderAll();`);
}
await check('week: totals count only the last 7 days, with no double counting', async () => {
  const a = await boot({ storage: { ...fixture, ...onboarded } }); seedWeek(a);
  a.run(`var o = sesLoad(); o.past.unshift({ start: Date.now() + 5 * ${H}, end: Date.now() + 6 * ${H}, play: 3600000, lv0: 1, lv1: 2, steps: [], gain: null, gems: [], ready: [], next: '' }); sesSave(o);`);   // clock-skewed, ignored
  const r = JSON.parse(a.run('JSON.stringify(weekRecap())'));
  eq(r.n, 2, 'sessions'); eq(r.days, 2, 'days'); eq(r.play, 160 * 60000, 'play time'); eq(r.lv0, 12, 'start level'); eq(r.lv1, 17, 'level now');
  eq(r.steps, 2, 'Kill Crowbell counted once'); eq(JSON.stringify(r.acts), '["Act 1","Act 2"]'); eq(JSON.stringify(r.gain), '{"passives":3,"spirit":30}'); eq(JSON.stringify(r.gems), '["Skewer","Berserk"]');
  const L = a.run(`weekLines(weekRecap(), false).join(' ')`);
  ok(/You played 2 sessions on 2 days, about 2 h 40 min in all\./.test(L), L); ok(/from level 12 to level 17/.test(L), L); ok(!/Old step|Old gem/.test(L), 'old week left out');
  a.close();
});
await check('week: a session left open past 90 quiet minutes is still counted', async () => {
  const a = await boot({ storage: { ...fixture, ...onboarded } }); seedWeek(a);
  a.run(`var n = nextStep(activeAct()); setChecked('step', n.id, true, n.title); var o = sesLoad(); o.cur.start -= 3 * ${H}; o.cur.last -= 3 * ${H}; o.cur.play = 40 * 60000; sesSave(o);`);
  const r = JSON.parse(a.run('JSON.stringify(weekRecap())')); eq(r.n, 3, 'old open session counted'); eq(a.run('sesLoad().cur'), null, 'and closed');
  a.close();
});
await check('week: the card on the Run tab, and an empty week', async () => {
  const a = await boot({ storage: { ...fixture, ...onboarded } });
  ok(/No play in the last 7 days yet/.test(a.$('wkCard').textContent), 'empty text'); ok(!a.$('wkCard').querySelector('[data-wk]'), 'no read button when empty');
  seedWeek(a); const c = a.$('wkCard'); ok(/You played 2 sessions/.test(c.textContent), c.textContent); ok(!/Permanent rewards/.test(c.textContent), 'card is the short version');
  ok(a.w.document.querySelector('#tab-run #sesCard + #wkCard'), 'right after This session'); eq(a.errors.length, 0, a.errors.join(' / ')); a.close();
});
await check('week: other characters get one line each (read only)', async () => {
  const a = await boot({ storage: { ...fixture, ...onboarded } }); seedWeek(a);
  const alt = a.run('profiles.list[1].id'), key = 'poe2_companion_state_v1__' + alt + '_sessions';
  const before = JSON.stringify({ past: [{ start: Date.now() - 5 * H, end: Date.now() - 4 * H, play: 70 * 60000, lv0: 25, lv1: 26, steps: [], gems: [], ready: [], next: '' }], greeted: 0 });
  a.w.localStorage.setItem(key, before);
  const L = a.run(`weekLines(weekRecap(), false).join(' ')`); ok(/You also played Bow alt: 1 session, about 1 h 10 min\./.test(L), L);
  eq(a.w.localStorage.getItem(key), before, 'other character\u2019s sessions untouched'); a.close();
});
await check('week: read aloud as short parts in words, with Next up last', async () => {
  const a = await boot({ storage: { ...fixture, ...onboarded } }); seedWeek(a);
  a.w.__spoken = []; a.$('wkCard').querySelector('[data-wk]').click();
  const parts = a.w.__spoken; ok(parts.length >= 6, 'several parts: ' + parts.length); ok(parts.every(p => p.length <= 221), 'all parts short');
  ok(/^Here\u2019s your week\./.test(parts[0]), parts[0]); ok(/^Next up:/.test(parts[parts.length - 1]), parts[parts.length - 1]);
  const all = parts.join(' '); ok(!/[\u2192+%]| h\b| min\b/.test(all), all); ok(/2 hours 40 minutes/.test(all) && /plus 30 Spirit/.test(all), all); a.close();
});
await check('week: the read button turns into Stop, stops, and resets when reading ends', async () => {
  const a = await boot({ storage: { ...fixture, ...onboarded } }); seedWeek(a);
  const btn = () => a.$('wkCard').querySelector('[data-wk]');
  btn().click(); eq(btn().textContent, 'Stop reading'); a.run('renderAll()'); eq(btn().textContent, 'Stop reading', 'label survives a redraw');
  const c0 = a.w.speechSynthesis.cancels; btn().click(); ok(a.w.speechSynthesis.cancels > c0, 'speech cancelled'); eq(btn().textContent, 'Read my full week');
  await new Promise(r => setTimeout(r, 20)); eq(btn().textContent, 'Read my full week', 'late cancel events ignored');
  btn().click(); a.w.__finishSpeech(); eq(btn().textContent, 'Read my full week', 'reset when finished');
  btn().click(); a.run(`speak('Next: something')`); eq(btn().textContent, 'Read my full week', 'another read (e.g. Done with auto-read) resets it'); a.close();
});
await check('week: full week dialog, and closing it stops the reading', async () => {
  const a = await boot({ storage: { ...fixture, ...onboarded } }); seedWeek(a);
  a.$('wkCard').querySelectorAll('button')[1].click(); ok(!a.$('dlgModal').classList.contains('hidden'), 'open');
  ok(/Permanent rewards: \+3 Weapon Set Passives, \+30 Spirit\./.test(a.$('dlgBody').textContent), a.$('dlgBody').textContent);
  a.$('dlgBody').querySelector('[data-wk]').click(); ok(a.run('weekReading'), 'reading');
  a.run('closeDialog()'); ok(!a.run('weekReading'), 'stopped on close'); a.close();
});
await check('week: couch mode button and voice command read the week without ticking a step', async () => {
  const a = await boot({ storage: { ...fixture, ...onboarded } }); seedWeek(a); a.run('openHud()');
  ok(!a.$('hudWeekRow').classList.contains('hidden'), 'button shown');
  a.w.__spoken = []; a.$('hudWeek').click(); ok(/^Here\u2019s your week/.test(a.w.__spoken[0]), 'reads'); ok(!/Permanent rewards/.test(a.w.__spoken.join(' ')), 'couch version is short'); eq(a.$('hudWeek').textContent, 'Stop reading');
  a.$('hudWeek').click(); eq(a.$('hudWeek').textContent, 'My week');
  const ticks = a.run('Object.keys(state.checkedSteps).length');
  eq(a.run(`handleCommand('read my week')`), 'Reading your week.'); a.run('stopSpeech()'); a.run(`handleCommand('next week')`);
  eq(a.run('Object.keys(state.checkedSteps).length'), ticks, 'no step ticked');
  a.run(`handleCommand('my week')`); ok(a.run('weekReading'), 'a second "my week" starts again, not stops');
  eq(a.run(`handleCommand('stop')`), 'Stopped reading.'); ok(!a.run('weekReading'), '"stop" stops'); a.run(`handleCommand('my week')`); a.run('closeHud()'); ok(!a.run('weekReading'), 'closing couch mode stops it'); a.close();
});
await check('week: couch button hidden for a character that has never played', async () => {
  const a = await boot({ storage: onboarded }); a.run('openHud()'); ok(a.$('hudWeekRow').classList.contains('hidden'), 'hidden'); a.close();
});
await check('week: damaged session data does not break the week card', async () => {
  const bad = { ...fixture, ...onboarded, poe2_companion_state_v1_sessions: JSON.stringify({ past: [{ start: Date.now() - 2 * H, end: Date.now() - H, steps: 'x', gems: 5, gain: { spirit: 'lots' } }, null, 7], cur: { start: 'x' } }) };
  const a = await boot({ storage: bad }); eq(a.errors.length, 0, a.errors.join(' / '));
  ok(/You played 1 session/.test(a.$('wkCard').textContent), a.$('wkCard').textContent); a.close();
});
await check('gem tiers are read as numbers, and the pronoun I is left alone', async () => {
  const a = await boot(); eq(a.run(`speechWords('Socket Rage I and Impaling Blade II. Then I go.')`), 'Socket Rage 1 and Impaling Blade 2. Then I go.'); a.close();
});

await check('week: switching character stops the reading; an Earlier sessions dialog does not', async () => {
  const a = await boot({ storage: { ...fixture, ...onboarded } }); seedWeek(a);
  a.$('wkCard').querySelector('[data-wk]').click(); ok(a.run('weekReading'), 'reading');
  a.run(`openPastSession(sesLoad().past[0])`); a.run('closeDialog()'); ok(a.run('weekReading'), 'still reading after closing another dialog');
  a.run(`switchProfile(profiles.list[1].id)`); ok(!a.run('weekReading'), 'stopped on character switch'); a.close();
});
await check('week: an open session with nothing done yet is not counted; highest level is used', async () => {
  const a = await boot({ storage: { ...fixture, ...onboarded } }); seedWeek(a);
  a.run(`var o = sesLoad(); o.cur = { start: Date.now() - 60000, last: Date.now(), lv0: state.level, play: 60000, steps: [], gems: [] }; sesSave(o);`);
  eq(a.run('weekRecap().n'), 2, 'empty open session left out');
  a.run(`state.level = 15; save();`); eq(a.run('weekRecap().lv1'), 16, 'highest level reached'); a.close();
});
await check('week: one session reads naturally', async () => {
  const a = await boot({ storage: { ...fixture, ...onboarded } }); seedWeek(a, 'o.past.splice(1, 1);');
  const L = a.run(`weekLines(weekRecap(), true)[0]`); eq(L, 'You played 1 session, about 50 min.'); a.close();
});
await check('week: a voice that never starts gives a message and resets the button', async () => {
  const a = await boot({ storage: { ...fixture, ...onboarded } }); seedWeek(a);
  a.run(`speechSynthesis.speak = function () {};`);   // engine there, but silent
  a.$('wkCard').querySelector('[data-wk]').click(); ok(a.run('weekReading'), 'started');
  await new Promise(r => setTimeout(r, 3800));
  ok(!a.run('weekReading'), 'reset'); ok(/couldn\u2019t be read aloud/.test(a.$('toast').textContent), a.$('toast').textContent); a.close();
});
await check('Start the timer moves focus to the timer button, not another Pause-looking button', async () => {
  const a = await boot({ storage: onboarded }); a.run(`showTab('run')`);
  const b = Array.from(a.w.document.querySelectorAll('#tab-run button')).find(x => x.textContent === 'Start the timer'); b.click();
  eq(a.w.document.activeElement && a.w.document.activeElement.getAttribute('data-cid'), 'run:toggle'); a.close();
});
await check('speech words: plus, percent and two-handed', async () => {
  const a = await boot(); eq(a.run(`speechWords('a high % Physical at level 60+ with a 2H sword')`), 'a high percent Physical at level 60 plus with a two-handed sword'); a.close();
});

await check('week: another character left mid-session still counts; a 60-step session is not "at least 1 session"', async () => {
  const a = await boot({ storage: { ...fixture, ...onboarded } }); seedWeek(a);
  const alt = a.run('profiles.list[1].id');
  a.w.localStorage.setItem('poe2_companion_state_v1__' + alt + '_sessions', JSON.stringify({ cur: { start: Date.now() - 4 * H, last: Date.now() - 3 * H, lv0: 25, play: 30 * 60000, steps: ['x'], gems: [] }, past: [], greeted: 0 }));
  eq(a.run('weekRecap().others.length'), 1, 'other character counted');
  a.run(`var o = sesLoad(); o.past.splice(1); o.past[0].steps = Array.from({ length: 60 }, function (_, i) { return { t: 's' + i, a: 'Act 1' }; }); sesSave(o);`);
  const L = a.run(`weekLines(weekRecap(), true).join(' ')`); ok(/^You played 1 session,/.test(L), L); ok(/at least 60 steps/.test(L), L); a.close();
});
await check('week: a voice error before speaking shows a message', async () => {
  const a = await boot({ storage: { ...fixture, ...onboarded } }); seedWeek(a);
  a.run(`speechSynthesis.speak = function (u) { if (u.onerror) setTimeout(function () { u.onerror({ error: 'synthesis-failed' }); }, 0); };`);
  a.$('wkCard').querySelector('[data-wk]').click(); await new Promise(r => setTimeout(r, 30));
  ok(!a.run('weekReading'), 'reset'); ok(/couldn\u2019t be read aloud/.test(a.$('toast').textContent), a.$('toast').textContent); a.close();
});

// ---- 4.30: week vs the 7 days before, loot filter help, Send to the game from the Build Creator ----
function seedTwoWeeks(a, prevPlay) {
  const now = Date.now();
  a.run(`var o = sesLoad(); o.past = [
    { start: ${now} - 26 * ${H}, end: ${now} - 25 * ${H}, play: 120 * 60000, lv0: 14, lv1: 16, steps: [{ t: 'Kill Crowbell', a: 'Act 1' }], gain: null, gems: [], ready: [], next: '' },
    ${prevPlay ? `{ start: ${now} - 220 * ${H}, end: ${now} - 219 * ${H}, play: ${prevPlay}, lv0: 10, lv1: 14, steps: [{ t: 'Step B', a: 'Act 1' }], gain: null, gems: [], ready: [], next: '' },` : ''}
    { start: ${now} - 400 * ${H}, end: ${now} - 399 * ${H}, play: 30 * 60000, lv0: 2, lv1: 10, steps: [{ t: 'Old step', a: 'Act 1' }], gain: null, gems: [], ready: [], next: '' }];
    o.cur = null; sesSave(o); renderAll();`);
}
await check('week: compares with the 7 days before when the kept sessions reach back that far', async () => {
  const a = await boot({ storage: { ...fixture, ...onboarded } }); seedTwoWeeks(a, 60 * 60000);
  const L = a.run(`weekLines(weekRecap(), true).join(' ')`); ok(/about 1 h more than the week before\./.test(L), L);
  ok(/more than the week before/.test(a.$('wkCard').textContent), 'shown on the card');
  seedTwoWeeks(a, 240 * 60000); ok(/about 2 h less than the week before\./.test(a.run(`weekLines(weekRecap(), true).join(' ')`)), 'less');
  seedTwoWeeks(a, 115 * 60000); ok(/About the same play time as the week before/.test(a.run(`weekLines(weekRecap(), true).join(' ')`)), 'same');
  seedTwoWeeks(a, 0); ok(/No play sessions were saved for this character the week before\./.test(a.run(`weekLines(weekRecap(), false).join(' ')`)), 'no play before');
  eq(a.errors.length, 0, a.errors.join(' / ')); a.close();
});
await check('week: no comparison when older sessions might be missing, and nothing new is saved', async () => {
  const a = await boot({ storage: { ...fixture, ...onboarded } }); seedWeek(a);   // oldest kept session is 10 days old: the week before isn't fully known
  ok(!/week before/.test(a.run(`weekLines(weekRecap(), false).join(' ')`)), 'no comparison');
  seedTwoWeeks(a, 60 * 60000); const key = a.run('sesKey()'), before = a.w.localStorage.getItem(key);
  a.run('weekRecap(); renderRun();'); eq(a.w.localStorage.getItem(key), before, 'sessions untouched');
  ok(!('prev' in JSON.parse(before)), 'no new saved field'); a.close();
});
await check('loot filter card: on the Run tab, links open in a new tab, PC text differs', async () => {
  const a = await boot({ storage: { ...fixture, ...onboarded } }); a.run(`showTab('run')`);
  const c = a.$('lootCard'); ok(c, 'card'); ok(/GeForce NOW/.test(c.textContent), 'cloud text by default'); ok(/Semi-Strict/.test(c.textContent) && /Save & Sync/.test(c.textContent), 'fact-checked wording');
  const links = Array.from(c.querySelectorAll('a')); eq(links.length, 2, 'two links');
  links.forEach(l => { eq(l.target, '_blank'); ok(/noopener/.test(l.rel)); ok(/^https:\/\/www\.(pathofexile\.com|filterblade\.xyz)\//.test(l.href), l.href); ok(/opens in a new tab/.test(l.textContent)); });
  ok(c.querySelector('details') && !c.querySelector('details').open, 'steps folded');
  a.run(`setGamePlace('pc'); renderRun();`); ok(/On a PC you can also put a downloaded \.filter file/.test(a.$('lootCard').textContent), 'pc text'); a.run(`setGamePlace('deck'); renderRun();`); ok(/Steam Deck you can also/.test(a.$('lootCard').textContent), 'deck text');
  eq(a.errors.length, 0, a.errors.join(' / ')); a.close();
});
await check('Build Creator: Make the game file works on an unsaved draft and records nothing as sent', async () => {
  const a = await boot({ storage: { ...fixture, ...onboarded } });
  await a.run('Promise.all([loadTree(), loadGems(), loadGameIds()])');
  const gem = a.run(`BUILTIN_GUIDES[0].guide.skills.map(function (s) { return gemFind(s.name); }).filter(function (g) { return g && !g.support && g.gameId && g.source !== 2 && g.source !== 3; })[0].name`);
  a.run(`openCreator({ draft: { name: 'Test plan', cls: 'Mercenary', skills: [{ n: ${JSON.stringify(gem)}, lv: 1, sup: [] }] }, step: CR_STEPS.length - 1 });`); await new Promise(r => setTimeout(r, 300));
  const btn = a.w.document.querySelector('[data-cid="cr:send"]'); ok(btn && !btn.disabled, 'button ready'); eq(btn.getAttribute('aria-expanded'), 'false');
  const sentBefore = a.run('JSON.stringify(gameSentGet())'), guideBefore = a.run('JSON.stringify(state.guide)');
  btn.click(); await new Promise(r => setTimeout(r, 300));
  eq(btn.getAttribute('aria-expanded'), 'true'); const reg = a.$('crGexp'); ok(!reg.hidden, 'shown');
  ok(/Test plan/.test(reg.textContent), reg.textContent.slice(0, 200)); ok(/skill gem/.test(reg.textContent), 'lists the gem');
  a.run(`setGamePlace('cloud')`); reg.querySelector('[data-place="cloud"]').click();
  await new Promise(r => setTimeout(r, 500)); reg.querySelector('[data-cid="gx:dl"]').click();
  ok(/Downloaded Test plan\.build/.test(reg.textContent), 'download message');
  eq(a.run('JSON.stringify(gameSentGet())'), sentBefore, 'nothing recorded as sent');
  eq(a.run('JSON.stringify(state.guide)'), guideBefore, 'the character still follows its old build');
  ok(a.w.document.querySelectorAll('[id="crxName"]').length === 1 && !a.$('gxName'), 'creator ids are its own');
  btn.click(); ok(a.$('crGexp').hidden, 'hides again'); eq(btn.getAttribute('aria-expanded'), 'false');
  a.run('closeCreator()'); ok(!a.$('crGexp'), 'nothing left in the page after closing');
  a.run(`openCreator({ draft: { cls: '', skills: [] }, step: CR_STEPS.length - 1 })`); await new Promise(r => setTimeout(r, 300));
  ok(a.w.document.querySelector('[data-cid="cr:send"]').disabled, 'disabled with no class');
  eq(a.errors.length, 0, a.errors.join(' / ')); a.close();
});

await check('Build Creator keeps an ascendancy pick named by the skill it grants (Blood of the Arena -> Pit Fighter)', async () => {
  const a = await boot({ storage: { ...fixture, ...onboarded } });
  await a.run('Promise.all([loadTree(), loadGems(), loadGameIds()])');
  const g = 'BUILTIN_GUIDES.filter(function (b) { return b.id === "bleed-maa"; })[0].guide';
  const d = JSON.parse(a.run(`JSON.stringify(crValidate(crDraftFromGuide(${g})))`));
  ok(d.ascNodes.indexOf('Pit Fighter') >= 0, 'kept: ' + d.ascNodes.join(', ')); ok(d.ascNodes.indexOf('Manifold Master') >= 0, 'Manifold Master kept');
  const n = JSON.parse(a.run(`JSON.stringify(buildFileFor(crToGuide(crValidate(crDraftFromGuide(${g})))).sum)`)); ok(n.asc >= 4, 'ascendancy points in the file: ' + n.asc);
  const fromGuide = JSON.parse(a.run(`JSON.stringify(buildFileFor(${g}).sum)`)); eq(n.asc, fromGuide.asc, 'draft file has the same ascendancy points as the guide');
  ok(/Formative Years and pick Pit Fighter/.test(a.run(`${g}.acts[1].steps.map(function (s) { return s.title; }).join(' | ')`)), 'guide step names the notable and the pick');
  eq(a.errors.length, 0, a.errors.join(' / ')); a.close();
}, { notWeekly: true });

await check('a saved copy of the 4.14-4.30.1 bleed guide upgrades to the Formative Years wording and keeps ticks', async () => {
  const a = await boot({ storage: { ...fixture, ...onboarded } });
  const h = a.run(`(function () { var g = clone(builtinById('bleed-maa').guide), s = g.acts[1].steps.filter(function (x) { return x.id === 'a2-03'; })[0];
    s.title = 'Ascend Master-at-Arms: take Blood of the Arena'; s.detail = '20% of physical hit damage becomes Blood Loss, plus leech when Blood Loss is consumed or the enemy dies.';
    g.ascendancy.filter(function (x) { return x.id === 'as-01'; })[0].note = '20% of physical hit damage as Blood Loss, plus leech.';
    var old = ${OLD_WORDS}; g.passives.forEach(function (p) { if (old[p.id]) { p.term = old[p.id][0]; p.note = old[p.id][1]; } });
    window.__oldG = g; return strHash(stableStringify(g)); })()`);
  eq(h, '1cugli1.22221', 'rebuilt the old guide exactly');
  eq(a.run(`builtinIdOf(upgradeGuide(__oldG))`), 'bleed-maa', 'upgrades');
  a.run(`var s = clone(state); s.guide = __oldG; s.checkedSteps['a2-03'] = Date.now(); localStorage.setItem(storeKey(profiles.active), JSON.stringify(s));`);
  const saved = {}; for (let i = 0; i < a.w.localStorage.length; i++) { const k = a.w.localStorage.key(i); saved[k] = a.w.localStorage.getItem(k); } a.close();
  const b = await boot({ storage: saved });
  eq(b.run(`builtinIdOf(state.guide)`), 'bleed-maa', 'saved guide is today\u2019s built-in after reload'); ok(b.run(`!!state.checkedSteps['a2-03']`), 'tick kept');
  eq(b.errors.length, 0, b.errors.join(' / ')); b.close();
});

await check('data/status.json describes the passive map that is in the repo, and every point can be reached', async () => {
  const st = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/status.json'), 'utf8')), raw = fs.readFileSync(path.join(ROOT, 'data/tree-1.0.json'));
  const { createHash } = await import('crypto');
  eq(st.treeHash, createHash('sha256').update(raw).digest('hex').slice(0, 12), 'treeHash');
  const a = await boot(); await a.run('loadTree()');
  const r = JSON.parse(a.run(`(function () { var seen = {}, q = [treeData.starts.Duelist]; while (q.length) { var i = q.pop(); if (seen[i]) continue; seen[i] = 1; q = q.concat(treeData.adj[i]); }
    var all = Object.keys(treeData.nodes); return JSON.stringify({ all: all.length, cut: all.filter(function (i) { return !seen[i]; }).length, asc: Object.keys(treeData.asc).length }); })()`));
  ok(r.all > 4000, 'passives: ' + r.all); ok(r.cut < r.all * 0.02, 'cut off: ' + r.cut); ok(r.asc >= 26, 'ascendancies: ' + r.asc); a.close();
});

await check('the passive map loads by its weekly version, and falls back when that copy is missing', async () => {
  const a = await boot(); const st = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/status.json'), 'utf8'));
  a.w.__urls = []; a.run(`(function () { var f = window.fetch; window.fetch = function (u) { __urls.push(String(u)); return f.apply(this, arguments); }; })()`);
  await a.run('loadTree()'); ok(a.w.__urls.some(u => u.endsWith('tree-1.0.json?v=' + st.treeHash)), 'asked for ' + a.w.__urls.join(', ')); a.close();
  const b = await boot(); b.run(`(function () { var f = window.fetch; window.fetch = function (u) { return /tree-1/.test(u) && String(u).indexOf(TREE_URL) < 0 ? Promise.reject(new Error('gone')) : f.apply(this, arguments); }; })()`);
  await b.run('loadTree()'); ok(b.run('!!treeData'), 'loaded from the fallback address'); b.close();
});

await check('ascendancy picks from an imported tree use the right name (Master at Arms Warbands, Pathfinder paths)', async () => {
  const a = await boot(); await a.run('loadTree()');
  const pick = (asc, ids) => JSON.parse(a.run(`JSON.stringify(ascPlan({ tree: { asc: ${JSON.stringify(asc)}, nodes: ${JSON.stringify(ids)} }, ascendancy: [] }, ${JSON.stringify(asc)}).picks)`));
  const m = pick('Master at Arms', [62386, 42459, 635, 29066, 52449, 26959, 62321]);
  eq(m[9029], 'From the Ashes'); eq(m[2349], 'Forged in Pain'); eq(m[2714], 'Avalanche'); eq(m[15234], "Tsoatha's Blessing");
  eq(pick('Pathfinder', [1583, 12183, 16433, 12795])[16433], 'Path of the Sorceress'); a.close();
}, { notWeekly: true });

await check('every search word in the built-in guides finds something in the game for that class', async () => {
  const a = await boot(); await a.run('loadTree()');
  eq(a.run(`BUILTIN_GUIDES.map(function (b) { return b.guide.passives.filter(function (p) { return termCheck(p.term, b.guide.meta.className); }).map(function (p) { return b.id + ': ' + p.term; }).join(', '); }).filter(Boolean).join('; ')`), '');
  const t = (q, c) => JSON.parse(a.run(`JSON.stringify(termCheck(${JSON.stringify(q)}, ${JSON.stringify(c)}))`));
  eq(t('Battle-hardened', 'Duelist').use, 'Untouchable'); eq(t('Battle-hardened', 'Mercenary'), null); eq(t('Battle-hardened', ''), null, 'no class known: any version counts');
  ok(t('Blood Tearing', 'Duelist').none, 'left the game in 1.0'); eq(t('magnitude of bleeding', 'duelist'), null, 'effect text counts'); eq(t('bleed.*speed|rage', 'Duelist'), null, 'patterns are left alone'); a.close();
}, { notWeekly: true });

await check('Passive Search Order warns about dead words in an imported guide, and Copy gives the name this class sees', async () => {
  const a = await boot({ storage: { ...fixture, ...onboarded } });
  a.run(`var g = clone(state.guide); g.meta.buildId = 'imported'; g.passives = [{ id: 'x1', term: 'Battle-hardened', note: '' }, { id: 'x2', term: 'Blood Tearing', note: '' }, { id: 'x3', term: 'Bloodletting', note: '' }]; state.guide = g; renderPassives();`);
  a.w.__copied = []; a.run(`copyText = function (t) { __copied.push(t); return Promise.resolve(true); }`);
  a.run(`showTab('passives')`); await a.run('loadTree()'); await new Promise(r => setTimeout(r, 50));
  const h = [...a.w.document.querySelectorAll('.termhint')]; eq(h.length, 3);
  ok(/Duelist sees this passive as Untouchable/.test(h[0].textContent), h[0].textContent); ok(/won\u2019t find these exact words/.test(h[1].textContent), h[1].textContent); eq(h[1].id, a.w.document.querySelectorAll('#tab-passives .prow button')[1].getAttribute('aria-describedby'), 'Copy says why'); ok(!a.w.document.querySelectorAll('#tab-passives .prow input')[2].hasAttribute('aria-describedby')); ok(h[2].classList.contains('hidden') && !h[2].textContent, 'good words stay quiet');
  [...a.w.document.querySelectorAll('#tab-passives .prow button')].slice(0, 3).forEach(b => b.click());
  eq(a.w.__copied.join('|'), 'Untouchable|Blood Tearing|Bloodletting');
  a.run(`var g = clone(state.guide); g.passives = [{ id: 'x1', term: 'Passive tree from the build', note: '' }, { id: 'x2', term: 'Giant\u2019s  Blood', note: '' }]; state.guide = g; renderPassives();`);
  eq([...a.w.document.querySelectorAll('.termhint')].map(x => x.textContent).join(''), '', 'the import row and curly apostrophes are fine'); eq(a.run('termRows[1].use'), "Giant's Blood");
  a.run(`state.guide.passives[0].term = 'Blood Tearing'; dataStatus.treeChanged = true; renderPassives();`); eq(a.w.document.querySelector('.termhint').textContent, '', 'quiet while the map is known to be out of date');
  await new Promise(r => setTimeout(r, 100));   // let the redrawn map finish before the page closes
  eq(a.errors.length, 0, a.errors.join(' / ')); a.close();
}, { notWeekly: true });

await check('a saved copy of the 4.30.2-4.36 bleed guide upgrades to the new search words and keeps ticks', async () => {
  const a = await boot({ storage: { ...fixture, ...onboarded } });
  const h = a.run(`(function () { var g = clone(builtinById('bleed-maa').guide), old = ${OLD_WORDS};
    g.passives.forEach(function (p) { if (old[p.id]) { p.term = old[p.id][0]; p.note = old[p.id][1]; } }); window.__oldG = g; return strHash(stableStringify(g)); })()`);
  eq(h, '1hay431.22367', 'rebuilt the old guide exactly');
  a.run(`var s = clone(state); s.guide = __oldG; s.checkedPassives['p-05'] = 1; s.checkedPassives['p-11'] = 1; localStorage.setItem(storeKey(profiles.active), JSON.stringify(s));`);
  const saved = {}; for (let i = 0; i < a.w.localStorage.length; i++) { const k = a.w.localStorage.key(i); saved[k] = a.w.localStorage.getItem(k); } a.close();
  const b = await boot({ storage: saved });
  eq(b.run('builtinIdOf(state.guide)'), 'bleed-maa'); eq(b.run(`state.guide.passives[10].term`), 'Untouchable'); ok(b.run(`!!state.checkedPassives['p-05'] && !!state.checkedPassives['p-11']`), 'ticks kept'); eq(b.run('Object.keys(state.checkedSteps).length'), 6, 'steps kept');
  eq(b.errors.length, 0, b.errors.join(' / ')); b.close();
});

await check('offline, the saved copy of a data file opens even when the weekly version changed', async () => {
  const vm = await import('vm'), on = {}, store = new Map([['https://x.test/app/data/tree-1.0.json?v=old', 'old copy']]);
  const caches = { open: async () => ({ put: async () => {}, keys: async () => [], delete: async () => {} }), keys: async () => [], match: async (r, o) => { const u = r.url || String(r); for (const [k, v] of store) if (k === u || (o && o.ignoreSearch && k.split('?')[0] === u.split('?')[0])) return v; } };
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8'), { self: { addEventListener: (n, f) => { on[n] = f; }, location: { origin: 'https://x.test' } }, caches, fetch: async () => { throw new Error('offline'); }, URL, Promise, setTimeout, Response, Request });
  const get = u => { let p; on.fetch({ request: { method: 'GET', url: u, mode: 'cors' }, respondWith: x => { p = x; }, waitUntil() {} }); return p; };
  eq(await get('https://x.test/app/data/tree-1.0.json?v=new'), 'old copy');
  let failedOk = false; try { await get('https://x.test/app/icons/none.png'); } catch (e) { failedOk = true; } ok(failedOk, 'other files still report being offline');
  eq((html.match(/\.controller\)\) caches\.open\('poe2-companion-v'/g) || []).length, 2, 'the page leaves saving data files to the offline worker once it runs, so an old copy is never saved under a new address');
});

await check('the passive map builder reads a tree file, joins wrapped lines and refuses a broken map', async () => {
  const { spawnSync } = await import('child_process');
  const r = spawnSync('python3', ['tests/build_tree_check.py'], { cwd: ROOT, encoding: 'utf8', env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' } });
  eq((r.stdout || '').trim(), 'fine', (r.stderr || String(r.error || '')).slice(-600));
});

await (await import('./game-checks.mjs')).gameChecks({ check, ok, eq, boot, ROOT, fixture, onboarded });

console.log(results.join('\n'));
console.log(failed ? '\n' + failed + ' check(s) failed.' : '\nAll ' + results.length + ' checks passed.');
process.exit(failed ? 1 : 0);
