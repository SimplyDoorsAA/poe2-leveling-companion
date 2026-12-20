# Lanternfall 2.0 plan (Adem, Dec 20: "Go as far as you can with this full polish and full mechanics.. take it to the next level")

Same rules: own save under lanternfall_ keys, lazy-loaded, never touches companion data; original; touch/controller/keyboard; accessible; tests; not live without his yes.

## Round A: deeper mechanics
1. **Embers and the Kiln (crafting)**: discarding an item gives Embers (Dim 1, Bright 3, Radiant 8, Fabled 20, Art 10, Lens 6). Bag gets "Break down" instead of plain Discard (with press-again for good items). Camp gets a **Kiln** section: on any gear item (equipped or bagged): Brighten (Dim->Bright->Radiant, adds a bonus; cost 10/30), Re-roll one bonus (cost 6), Temper (raise strength to your deepest floor; cost 2 per level). Arts get **ranks** 1–5 (+12% damage each, -5% cost each; cost 15/30/50/80). Save adds: save.embers (number), art.rank (number). cleanSave accepts both with defaults, so old saves load.
2. **Gear in the pause menu**: a "Swap gear" button listing up to 6 bag items per slot with "+12 Life, -3% Haste" style differences against what's worn; equip applies refreshStats() mid-run.
3. **Chests**: 1 in 3 normal floors has a locked Ember Chest that opens when the floor is cleared (walk into it): 2 items + Embers.
4. **Two new monsters**: Bogling Shaman (floor 6+; keeps distance, every 4 s gives nearby monsters a shield that soaks 30% of their Life, shown as a ring; priority target) and Ember Tick (floor 8+; small, fast, stops near you, flashes for 0.6 s and bursts in a warning circle).
5. **Fourth guardian, The Silt Eel** (floor 20; cycle becomes Mire 5, Warden 10, Bellwright 15, Eel 20): dives into the floor (can't be hit, ripple shows where it will rise 1 s ahead), rises with a bite in a warning circle, spits a fan of 5 silt globs, and below 40% it leaves mud pools that slow.
6. **Six more Fabled items** (total 12), each with a new effect: e.g. Tidecaller's Hook (Blade: every 4th swing sends a wave), Glowworm Sling (stones light monsters up: +20% damage taken), Gravewax Rod (kills leave a wisp for 5 s), Wren-Feather Cloak (coat: dashing drops an ember trail), Ferrous Bell (charm: getting hit sends a small ring), Saltglass Lens-Box (charm: Arts with no Lens get +30% damage).
7. **Journal**: a camp section listing monsters met and beaten (counts), guardians beaten, Fabled items found (12 slots, unfound ones shown as "???"), deepest floor per weapon. Stored in save.journal (small counts object).
8. **Save code**: Settings > "Copy save code" and "Load save code" (text, base64 of compressed JSON with a checksum) to move the game between iPhone and PC. Loading keeps the previous save as lanternfall_save_v1_before_load and offers Undo.

## Round B: feel and polish
9. **Hit feel**: short hit-stop on crits and big kills (40–70 ms; off in Calm), monsters squash and fade when they die, a red screen-edge pulse when you're hit, XP sparks that fly to you, weapon swing trails, damage numbers that pop then drift.
10. **Music**: a gentle generated tune (slow notes from a minor scale over the hum), changing key per floor band, faster and lower during guardian fights; own switch.
11. **First-run tips**: three short hints during the first run only (move / attack / dash), shown as a small card, dismiss on action.
12. **Item compare**: bag cards show "+8 Life, -2% crit vs yours" lines; a "New" badge on items found since last visit; bag sort (newest / best / type).
13. **Daily Descent**: a daily challenge: same floors for everyone each day (seeded from the date), starts at floor 1 with 2 twists from a list (Darker halls, Swift monsters, Double glowing monsters, No Tonics from drops, Fragile: 25% less Life); records today's deepest floor; loot is kept like a normal run. Stored in save.daily {date, best}.
14. Balance pass with the bot to floor 30; update docs and tests.


**Outcome (December 20):** rounds A, B and C were all built. The daily challenge, bag sorting and new-item badges were left for later, as the plan check advised. What changed after testing is in GAME_DESIGN.md under "Lanternfall 2.0".
