# Lanternfall — design notes

*An experiment: an AI (Claude) designing and building a small action RPG from start to finish, inside the PoE 2 Leveling Companion. These notes record the decisions and why they were made. Everything in the game — name, world, rules, numbers, pictures and sounds — was made for it.*

## The brief (from Adem, December 19, 2026)
- "Can we create a mini path of exile 2 like game in app?" Adem picked: a new tab inside the companion.
- "This is an experiment to see how an AI can build its own game from start to finish. This will be all you… Take it as far as you can go taking inspiration from poe2."
- Fixed rules: original (no Path of Exile names, classes, items, skills, areas, characters, art, sounds, look or lore); its own save, never touching the leveling progress; loads only when its tab opens; works on iPhone/iPad touch and with an Xbox controller; pauses when you leave the tab; accessible; tested; nothing goes live without Adem's yes.

## What "inspired by the genre" means here
The game uses ideas that the whole action-RPG genre shares: top-down fighting, loot in quality tiers, levels, a talent tree, two skills you can change with add-ons, a dodge, healing drinks, short runs, and guardians every few floors. The names, monsters, items, skills, places, pictures and sounds are all its own. An originality check compared every name with Path of Exile 1 and 2 (see "Checks" below).

## Name and world
**Lanternfall.** Under the drowned town of Lowmere lie the Sunken Halls. Their lights went out one by one. You are a Lanternbearer: you carry the last flame down, floor by floor, relighting each hall. The screen is dark outside your lantern's glow; when a floor is cleared, the four braziers in its corners catch fire and the hall brightens.

## The loop
1. **Camp** (inside the Game tab): hero, bag, Arts, talents, settings, how to play.
2. **Descend**: each floor is a dark hall. Clear the waves (2 on floors 1–2, then 3) and the braziers light, then step on the glowing stairs.
3. **Guardians** every 5th floor. Beating one lets later runs start below it (floor 6, 11, …).
4. After each cleared floor (not guardian floors) you pick one of three **Lantern Blessings**, small boons for the rest of the run (Hot Coals +15% damage, Deep Breath +2 Tonics, Swift Wick, Mending Light, Wide Glow, Keen Edge, Spare Oil, Thick Wax, Tallow Heart, Quick Flame), or skip. At most 3 of each, with caps so nothing breaks (dash, damage taken, Art cost). Starting a run lower down gives two random blessings for every five floors skipped. Blessings aren't saved; they end with the run.
5. A run ends when you fall or leave. You always keep your levels and every item you picked up: this is meant to be a relaxing game between real play sessions.
6. Floors go on past 15, the guardians return stronger, and the game records your deepest floor.

## Hero
- One hero. The **weapon** sets how you attack: **Blade** (close swings that hit everything in front), **Sling** (fast stones), **Rod** (slower bolts that pass through two monsters).
- Stats: Life, Focus (spent by Arts, refills over time and with each basic hit), damage, attack speed, critical chance, Guard (less damage taken), move speed, Life per second, area size, faster cooldowns, Life per kill.
- **Dash**: a short dodge that can't be hit, every 1.1 s. **Tonics**: 3 healing drinks, topped up to 3 on each new floor; monsters sometimes drop one.

## Arts and Lenses (skills)
Two Arts, each with two Lens slots.
- **Cinder Orb** (a slow fire orb that bursts and sets monsters burning), **Spinning Reel** (spin and hit all around you), **Rime Ring** (a ring of frost that slows), **Lunge** (leap forward, untouchable mid-leap), **Wisp Pair** (two wisps circle you and zap), **Thornseed** (plant a seed that bursts when a monster comes close).
- **Lenses**: Twin (one more orb, wisp or seed), Wide (bigger area), Quick (shorter cooldown), Kindle (burning), Chill (slow), Thirst (heal from damage), Force (more damage, more Focus), Afterglow (leaves a burning patch).
- Most Lenses suit every Art; Twin, Wide and Afterglow suit only the Arts where they make sense. The screen says "Suits every Lens except …" rather than showing tags. *(Originality check: matching add-ons by shared tags is how Path of Exile's support gems work, so the game avoids that wording and keeps most Lenses universal.)*

## Loot
Four tiers, each with a **word + dots + colour**, so colour is never the only clue (colour-blind safe):
- **Dim ●** (grey, no bonus), **Bright ●●** (teal, one bonus), **Radiant ●●●** (violet, two or three bonuses), **Fabled ★** (pale gold, a named item with a special effect).
- *(The plan first had grey/blue/yellow/orange. The plan check pointed out that this is Path of Exile's exact rarity ladder, so the colours and names were changed before any code was written.)*
- Fabled items: Saltmarrow (Blade; swings chill), Boatwright's Pebble (Sling; stones bounce), Lamplighter's Rod (Rod; bolts leave burning oil), The Last Wick (coat; tougher when low on Life), Moth-Silk Shawl (coat; faster dash), Grandmother's Thimble (charm; stronger Tonics).
- Arts drop as round pickups, Lenses as ovals, gear as diamonds. Items scale with the floor. The bag holds 30. When it's nearly full, Dim items are left on the floor; when it's full, a better find replaces your weakest Dim item.

## Talents
A start node (Kindled Heart) and three paths of five: **Iron** (toughness), **Wind** (speed; ends in Gale Step: after a dash your next hit deals double), **Ember** (damage and Arts; ends in Roaring Flame). One point per level; a talent needs a neighbour you already have; only the end of a path can be given back; giving everything back is free. Levels after the tree is full become **Deep Embers** (+2% damage and +5 Life each).

## Monsters
Mudling (slow, tough), Moth Flurry (fast, weak, in groups), Reed Archer (keeps away, aims with a visible line, then shoots), Puffcap (bursts into spores when killed; a warning circle shows first), Shellback (turns to face you, winds up with a visible line, then charges; its front shell halves damage). From floor 3, glowing monsters have one trait (Swift, Burning, Stout or Splitting), written above them.
Guardians: **Mother Mire** (floor 5; lobs globs with warning circles, slams, splits off mudlings at 2/3 and 1/3 Life), **The Wick Warden** (floor 10; turning flame spokes, rings of embers, calls moths, charges, and blazes up below 30%) and **The Bellwright** (floor 15; a drowned bell-ringer: its Toll sends rolling rings you dash through or stay beyond, its chain shows a line first and pulls you in if it catches you, and at half Life it calls three Reed Archers). Then they come round again, stronger.

## Controls
- **Touch**: drag on the left side to move; big Attack button (auto-attack is on by default), two Art buttons, Dash and Tonic on the right. Attacks aim at the nearest monster. A left-handed layout and an "on-screen buttons: automatic / always / never" setting are in Settings.
- **Xbox controller**: left stick moves, right stick aims, A attack, X/Y Arts, B dash, RB Tonic, Menu pauses. In camp the D-pad moves between buttons (with a visible ring), left/right changes lists and the volume slider, A presses, B goes back.
- **Keyboard**: WASD/arrows, Space or J, K and L, Shift, Q, Esc; a mouse aims.

## Accessibility
- Text in camp uses normal sizes; every colour pair was measured at 4.5:1 or better; the bars show numbers.
- Warning circles have a dashed edge plus a growing fill, not just a colour.
- **Calm effects** (and the device's reduced-motion setting) turn off shaking, blinking and bobbing and cut sparks. **High contrast** brightens the dark and adds white outlines.
- Screen readers hear floors, level-ups, good finds and the end of a run (at most one message every 1.5 s). The fighting itself needs to be seen, and the How to play page says so.
- During a run the page behind is made inert so focus can't wander there. Confirmations use "press again" instead of browser pop-ups, which a controller can't answer.

## How it's built
- **Separate file** `game/lanternfall.js`, loaded the first time the Game tab opens, never at start-up (even if you were last on that tab). The service worker saves it for offline use after that first load.
- **Separate save** under keys that start with `lanternfall_`. The game never reads, writes or clears any companion key, and the companion's backups, sync codes, undo and "another tab changed this" logic never see the game's keys. Automated checks prove each of these.
- A damaged save, or one holding an item the game doesn't know (e.g. after going back to an older version), is kept aside and repaired or replaced, never a blank tab.
- Game rules run in fixed 1/60 s steps, separate from drawing, so tests can play the game without a screen and fast (120 Hz) screens don't change the speed. Presses are kept until a step uses them.
- The loop only runs during a run, with the tab showing and the app visible. Switching tabs, hiding the app, losing focus or unplugging a controller pauses it. The run screen is full screen above the app.
- All art is drawn in code on a canvas, capped at about 1400 px on the long side for battery. The darkness is a layer with soft holes cut by the lantern, lit braziers, the stairs and fire.
- Sound effects and a low background hum are made on the fly with Web Audio, start only after a tap (an iPhone rule), and have their own switches.

## Checks (December 19–20)
- **Plan check (Fable):** 6 high findings, all taken before building: the app's letter shortcuts would have ticked steps while playing; arrow keys would switch tabs; the game file wouldn't work offline; the inline panel was too small on iPhone (now a full-screen run); the scope needed milestones; and several names and the rarity colours were too close to Path of Exile.
- **Gameplay tester:** 9 findings, fixed: a save with an unknown item could break the tab; knockback cancelled Spinning Reel and made the Sling too safe; dash and tonic presses were lost on 120 Hz screens; the bag filled by floor 6; floors 15–20 hit a wall (monster Life now grows 12% a floor instead of 16%, weapons grow faster); Gale Step and critical hits were locked in for a whole Art; Cinder Orb never burned; leaving during a fall said "climbed out".
- **Accessibility and layout tester:** 14 findings, fixed: no visible focus with a controller; focus lost after camp actions; the page behind the run reachable; browser pop-ups a controller can't answer; lists and the slider not changeable by controller; low-contrast bar labels; cut-off button labels; notch and home-bar padding in dialogs; and more.
- **Originality check:** game code "original enough"; renamed Harvest, Second Wind, Oak Heart, Bonfire and Ferryman's Pebble; reworded the Lens system away from tags and sockets. The name "Lanternfall" is also used by two small hobby games online; fine for a private tab.

- **Extras plan check (Fable):** Blessings were first planned as walk-in shrines; Fable showed that this was unfair on touch and for screen readers, so it became a menu with Skip. It also caught that a level-up would wipe blessings, that stacking could make dashing free or Arts cost less than nothing (caps added), that the new guardian would have used the Warden's moves and been invisible, and that "altar" and a bell's shockwave skill echo Path of Exile (the move is called Toll and there are no altars).
- **Second round (gameplay and accessibility testers):** confirmed every earlier fix, then found 16 smaller things, all fixed: stepping on the stairs early skipped the blessing; the Bellwright's second ring couldn't be dashed (rings now 1.5 s apart); dash spam made you untouchable (dash now never recovers faster than 0.45 s); a dash now breaks the chain; a beaten guardian's last attacks vanish; Stout monsters had four times the Life (now under three); touch buttons could disappear on an iPad with a paired controller (a touch now always brings them back); controller and keyboard presses from the fight no longer press menu buttons when a menu opens; the move stick no longer reaches under the buttons or the home bar.
- **A bot played floors 1 to 25** with every weapon: first runs end around floors 7–10, and each weapon reaches floor 25 in 4–5 runs.

## Lanternfall 2.0 (December 20)
Adem's ask after seeing 1.0: "Go as far as you can with this full polish and full mechanics... take it to the next level." The plan is in [LANTERNFALL_2_PLAN.md](LANTERNFALL_2_PLAN.md). It was built in three rounds.

**Round A: things to do with your loot**
- **Glints and the Kiln.** Break down items you don't need to get Glints (1 for Dim, 3 Bright, 8 Radiant, 20 Fabled, 10 an Art, 6 a Lens). At the Kiln you can:
  - **Brighten** an item one tier. You pick the new bonus from three on offer, and the three stay the same for that item, so reopening can't be used to fish.
  - **Re-roll** one bonus. Each re-roll on the same item costs more.
  - **Stoke** an item up to your deepest floor. Fabled items are rebuilt from their own recipe.
  - **Rank up an Art** to rank 5. Each rank gives +12% damage and costs 5% less Focus.
  - Fabled items can't be brightened or re-rolled. When the bag is nearly full, Dim items you walk over turn into a Glint.
- **Compare.** Every bag card has a line comparing the item with what you wear, using + and − signs.
- **Swap gear mid-run.** Once a floor is lit, the pause menu shows your best spare items for each slot, compared with what you wear.
- **Save codes.** In Settings, "Move your game to another device" gives a code (LF1., the save as text, and a checksum). Loading a code first keeps a copy of the current game save, and Undo stays available even after a reload. The companion's own progress is never part of it.
- **Older saves.** A 1.x save opens unchanged and gets the new parts. A one-time copy of the 1.x save is kept under its own game key, and Delete game save removes it too.

**Round B: more to meet**
- **The Silt Eel** (floor 20) is the fourth guardian. Guardians now come round as Mire, Warden, Bellwright, Eel.
  - It slips into a drain grate and comes out of another one; the grate it will use rattles and shows a warning circle first. Nothing can hit it while it is under the floor, and stones fly past.
  - It sprays a fan of brine that hurts only once per fan, and leaves up to four patches of slick silt that slow you (a dash is never slowed).
  - Below half Life it thrashes and moves faster.
- **Mudling Chanter** (from floor 7) puts a shield on a nearby monster every 6–8 seconds. Ranged auto-aim goes for it first. Only one comes per wave.
- **Fuse Tick** (from floor 9) lights a 0.9-second fuse when it gets close, then bursts; killing it first cancels the burst. At most three come per wave.
- **Chests** open on 30% of lit floors and on every guardian floor, holding Bright or better. When the bag is full, they give Glints instead.
- **Four new Fabled items:**
  - Undertow Hook (Sling; stones pass through two more monsters)
  - Gravewax Wrap (coat; untouchable for 1.5 seconds after a Tonic)
  - Glowworm Bead (trinket; every defeat gives 3 Focus)
  - Ferrous Chime (trinket; every fifth attack rings out around you)
- **Journal.** It lists the monsters and guardians you've met (with what they do and how many you've beaten), every Fabled item you've found (with "Not found yet" for the rest), and your deepest floor with each weapon.

**Round C: game feel**
- A tiny freeze on critical hits, glowing-monster defeats and guardian defeats. It runs in the drawing loop, never in the game rules, and is off in calm mode.
- Defeated monsters squash and fade, and gold sparks fly to you.
- A red glow shows at the screen edge when you're hurt or low on Life. It's gentle and steady in calm mode.
- A soft generated tune plays over the hum, using the game's own clock and not its dice.
- First-time tips (move, warning circles, dash, tonic, loot, stairs, Arts), each shown once and worded for the controls you're using. They can be turned off or shown again in Settings.

**2.0 checks**
- **Plan check (Fable):** it split the work into rounds, made save changes safe (clean twice, same save; a frozen 1.x save still opens), and put limits on the Kiln economy and the Eel. It also renamed Embers to Glints, Temper to Stoke, Bogling Shaman to Mudling Chanter, Ember Tick to Fuse Tick and Tidecaller to Undertow Hook. The daily challenge, bag sorting and new-item badges were left for later.
- **Bot play:** a bot played 12 runs with each weapon.
  - The bot found a crash in both 1.0 and 2.0: when a guardian fell to a stone while other shots were in the air, the game stopped. It's fixed and has a check.
  - Blade reached floor 50. Sling and Rod reached floor 35, where the bot never dodges the Bellwright's chain; a person can.
  - Level 40 is reached around floor 35–45.
- **Gameplay tester (6 findings, all fixed):**
  - Stoking low Fabled items made them far too strong.
  - The 100th re-roll would have dropped the item on the next load.
  - Shots were swallowed by the hidden Eel.
  - Music sometimes didn't start on iPhone.
  - Blade swings turned toward a distant Chanter.
  - Undo for a save code vanished after a reload.
- **Accessibility tester (10 findings, all fixed):**
  - The selected Kiln item was unreadable.
  - After Break down or Brighten, focus landed on another paid button.
  - Unaffordable buttons couldn't be reached to hear why.
  - The paste box made iPhones zoom.
  - The Fuse Tick and the hurt flash blinked faster than 3 times a second.
  - The shield bar looked like the slowed-Life bar.
  - Some buttons had no item names.
  - Announcements didn't say what changed.
  - The tip box covered the guardian's bar.
  - Mud looked smaller than it was.
- **Originality check:** it passed the hard rule, and these changes were made anyway:
  - The Eel first came up right under you, which is too much like a burrowing boss in Path of Exile 2's first act, so it now travels between drain grates.
  - Brighten first added a random bonus, which is too much like an upgrade orb, so you now pick the bonus.
  - "Thick Skin" became "Weathered", the Charm slot became the Trinket slot, and the Cutlass became a Boathook.
- **Automated checks:** 96 in all, up from 77.

## Lanternfall 2.1 (December 20)
Adem played 2.0 on the live site and said: "Keep iterating... keep just going." He also said yes to putting each finished round live without asking. The plan is in [LANTERNFALL_2_1_PLAN.md](LANTERNFALL_2_1_PLAN.md).

**A fairer Bellwright**
- **The problem:** a bot found that Sling and Rod lost 7 of 8 fights at floor 35, and Blade lost 3 of 8.
- **The cause:** deeper than floor 30, every ring of a Toll could hit. Ranged fights last longer, so they took more Tolls.
- **The fix:** each Toll now hurts once at most, like the Eel's brine fan. All three weapons then won 8 of 8.

**Daily lantern**
- **One per day:** three floors, starting 4 below your deepest floor. Guardian floors are skipped.
- **The same halls for everyone that day:** each hall and wave is built from the day's own numbers, then the game's normal dice take over.
- **One twist a day:**
  - Swift halls: the monsters are faster, but there's no extra loot or XP.
  - Treasure: a chest on every floor while today's Glints are still to be earned.
  - Glass lantern: +50% damage and −30% Life. It survives level-ups.
  - Dim halls: a slightly smaller light. High contrast mode is not affected.
  - Crowded: +40% monsters.
- **Reward:** up to 45 Glints a day, paid floor by floor (10 a floor, plus 15 for all three), so a reload neither loses nor repeats them. A device clock set back pays nothing.
- **What it never changes:** your deepest floor, the Journal's deepest floors and your checkpoints.

**Bag and looks**
- **Sorting:** the Bag sorts by Newest, Best first or By kind. Only the view is sorted; the bag itself keeps its order.
- **"New" marks:** finds show "New" until you leave the Bag.
- **Deeper floors:** floors 21–40 are the Sunken Halls (blue-green) and floor 41 and deeper are the Ember Deeps (warm brown). Each region is named on its floor banner.

**Plan check (Fable)**
- **4 high findings, all taken:**
  - The game's single set of dice couldn't give everyone the same daily, so the daily now has its own per-floor numbers.
  - Dailies would have moved your deepest floor and checkpoints.
  - Adding a fifth guardian would shift every guardian from floor 25 on. So the Dimkeeper moved to 2.2, with its own balance pass.
  - The reward could have been farmed or lost.
- **Other fixes it suggested:**
  - Swift gives speed only.
  - Glass lantern lasts through level-ups.
  - The Crowded cap was raised.
  - No streaks.
  - "Exposed" is avoided as a word.

**Testers and bot (2.1)**
- **Gameplay tester (7 findings, all fixed):**
  - Loot left on the floor was lost when the daily ended; it now goes into the bag.
  - Treasure chests could be farmed by restarting; now there's one chest per paid floor.
  - The no-Glints message was wrong after an early fall.
  - Later waves differed depending on where you stood; monsters are now placed with a fixed number of draws.
  - A clock set far ahead could lock the daily; a saved date more than 2 days ahead now resets.
  - Worn items came back marked "New".
  - You could fall during the finish.
- **Accessibility tester (10 findings, all fixed):**
  - Fire and oil now have dashed edges on every floor.
  - The Sunken Halls floor is quieter, so blue-green guardians stand out.
  - Dim halls says plainly that high contrast is unchanged.
  - A daily fall says so.
  - Daily Glints are announced.
  - The daily HUD shows the enemy count.
  - The "New" mark is a clear badge.
  - The region is announced, and the guardians' rules are explained in the Journal.
- **Originality:** clear. "Glass lantern" is reworded to "Your hits are half again as strong, but you have a third less Life."
- **Bot balance:**
  - A second wall showed up at floor 30: Blade lost 7 of 8 fights to the Wick Warden, because all its spokes met at its centre.
  - The fix: the spokes now start a step away from the Warden, so standing right beside it is safe, and crossing spokes hit one at a time.
  - Result: with level-appropriate Bright gear, every weapon wins 8 of 8 at floors 25, 30, 35 and 40.
- **Automated checks:** 104.

## Lanternfall 2.2 (December 20)
- **A fifth guardian, the Dimkeeper (floor 25).** A hooded keeper with a dark cone on a pole. It was first called the Snuffer; the originality tester found that name on a light-eating creature in another game, so it was renamed. Guardians now come in the order Mire, Warden, Bellwright, Eel and Dimkeeper every five floors, then round again.
  - **Snuff:** your light shrinks to 200 for 5 s, with a ring around you that counts down.
  - **Smoke:** three slow clouds with dashed edges drift after you. However many overlap, they hurt at most twice a second.
  - **Wick lines:** three straight dashed lines warn for 0.9 s, then flare. One volley hurts at most once.
  - **Braziers:** stand by a brazier for a second to light it (off-screen ones get a pointer at the edge). With two lit it takes 40% more damage, and its bar says so in words. Below 40% Life, each Snuff puts one out.
- **Plan check (Fable): 6 high findings, all taken.** An old check expected the Mire at floor 25. The Journal would have dropped the Dimkeeper on reload. Overlapping smoke could have hurt (and flashed) many times a second. Unlit braziers were hidden in the dark, so they are now drawn on top with a "brazier" label. The Dimkeeper needed its own move list and drawing. Its lines got their own path so they can't hit twice.
- **Bot balance pass:** every guardian floor from 25 to 50, with each weapon.
  - At floor 50 the first version's lines took nearly half your Life, so lines were softened (and smoke a little).
  - The bot now steps out of warning lines and smoke, as a person would. With that, every weapon wins 8 of 8 on floors 25 to 50.
  - With weaker Bright gear, the Dimkeeper at 25 takes longer than the Eel at 20 and less than the Mire at 30, so the climb stays smooth.
- **Testers:**
  - **Originality:** nothing from Path of Exile; the name overlapped another game's creature, so it is now the Dimkeeper, and more words were added to the banned list.
  - **Looks and accessibility:** stacked smoke hid the hero, so the smoke's fill now sits under the bodies and only its dashed edge is on top. Off-screen braziers got pointers, the low phase shows "(putting out braziers)" on its bar, "Light shrinks" appears over you, Snuff has its own sound, and reaching two lit braziers is spoken.
  - **Gameplay:** no crashes or soft-locks in about 80 fights. New smoke could hit a Blade user the moment it appeared, so it now waits 0.6 s. Lighting braziers didn't pay off, so they sit closer in and give 40% instead of 25%. A half-filled brazier ring now slowly empties.
- **Automated checks:** 109.

## Lanternfall 2.3 (December 20): sideways on a phone
Adem played sideways on his iPhone and sent two screenshots. This round fixes what they showed.
- **Closer view sideways:** a phone held sideways (shorter than 520 px) now shows the halls a little closer (about 7%). Desktop windows, iPads and portrait are unchanged.
- **Empty Art button:** it says "Empty" in a dashed ring, and screen readers hear "Art 2: empty, equip one at camp", instead of a lone dash.
- **A visible move stick:** a faint stick rests in the move area, jumps to your thumb and goes back when you let go, pause or turn the phone.
- **Brighter halls:** the floor and the dark outside your light are a little lighter. Warnings, fire and oil are still drawn on top.
- **Roomier thumb buttons sideways:** about 8 px more space between them, in both right- and left-handed layouts, inside the notch-safe area.
- **Plan check (Fable):** the sideways test is shared by the code and the layout, so short desktop windows don't zoom; the stick returns to rest after a pause or a turn; turning the phone mid-run re-measures the screen.
- **Tester (touch, looks, originality): nothing serious.** Fixed: the empty Art button was still drawn faint by an older rule; a Safari toolbar moving could drop the stick mid-drag (now only a real turn does); the view was eased back a touch so archers above you stay on screen; long tips no longer cover the Tonic button on small phones; the resting stick fits narrow upright phones; monster outlines are a bit stronger on the brighter floor.
- **Automated checks:** 112.

## Lanternfall 2.4 (December 20): Feats
- **16 Feats**, short goals that each pay Glints once (285 in all): first lit hall, each of the five guardians, floors 10/25/40, levels 10/25, a Radiant item (found or made), a Fabled item, a full daily, all four braziers in one Dimkeeper fight, and a floor (3 or deeper) cleared without a hit.
- **Where they show:** a small banner and one spoken line during a run (several at once share one line; a Feat pushed aside by another banner waits its turn), the run summary, a "Feats (n of 16)" list at the top of the Journal with "Done" in words, and a count on the Hero card.
- **Earlier progress counts:** an older save gets the Feats it already earned, paid once, with a note at camp.
- **Plan check (Fable):** "Every corner" would have paid on every Dimkeeper win (a win lights all braziers), so it only counts braziers you light. Banners and spoken lines could be lost, so they queue and combine. First light, Bright idea and Daily done can be seen from the save too. Rolling back to 4.20 and forward again could have paid old Feats twice, so Feat flags also live in their own key.
- **Tester: no double or lost pay.** Fixed: Feat lines are now spoken when their banner shows, so a boss kill no longer drops "the stairs are glowing"; first-time tips wait while a banner covers them; a level-up banner isn't swallowed by "The hall is lit"; the daily's end waits for a waiting Feat; camp notes add up instead of replacing each other; a controller can scroll past the last button to read the Journal; two Feat texts were reworded.
- **Automated checks:** 116.

## Lanternfall 2.5 (December 20): wayside lamps
- **Wayside lamps:** about one normal floor in three has a lamp standing somewhere in the hall (never a guardian floor). Walk onto it for a 20-second boon: **Quickstep** (move 30% faster), **Fury** (40% more damage), **Far Sight** (a wider light) or **Steady Breath** (Life comes back quickly).
- **Easy to find and read:** the lamp is drawn above the dark with its boon written under the flame; the floor's spoken line says which way it is ("A wayside lamp glows to the north-east."); the HUD shows the boon and its seconds left in words.
- **Plan check (Fable):** the lamp uses its own numbers from the floor's seed, so the game's dice, the bots and the daily stay exactly as before; Fury doesn't boost burns twice; names don't clash with the blessings; lamps keep clear of walls and pillars.
- **Tester: nothing serious.** Fixed: an off-screen lamp now gets an arrow at the edge with its boon's name; lamp labels grow on small screens; the healing boon stops once you fall and the HUD hides it; taking a lamp no longer uses the game's dice; the blessing menu says "blessing" instead of "boon"; Second Wind was renamed Steady Breath (a support gem in another game shares the old name).
- **Automated checks:** 118.

## Lanternfall 2.6 (December 20): an easier first hour

- **Why:** a play-through as a brand-new player found talent points left unspent, empty gear and Art slots, a bag that filled fast, guardian fights that sent you back to the last checkpoint, and a lot of time spent hunting the last few monsters.
- **After a run:** empty coat, charm and Art slots are filled from your bag (it never replaces what you wear), and the summary says what was put on. If you have talent points, a **Spend talent points** button takes you straight to Talents.
- **Retry a guardian:** falling on a guardian floor you've reached offers **Try (guardian) again**, starting on that floor with the blessings you had. Your deepest floor and checkpoints don't change.
- **Cleaner bag:** **Break down weaker items** (press twice) clears bag gear that is better at nothing than what you wear in the same slot. Weapons are only compared with the same kind of weapon; Fabled items and new Radiant finds are kept.
- **First steps:** a new hero starts with the Quick Lens fitted. Equipping shows what changed (Life, damage, less damage taken or critical chance).
- **Last monsters:** when three or fewer are left on the last wave, each gets an arrow at the screen edge, and a spoken line says so once.
- **Plan check (Fable):** the retry is only offered on guardian floors you've reached and doesn't move your checkpoints; the clean-out leaves other weapon kinds alone; no new dice rolls, so dailies and the bots stay the same.
- **Testers: two serious finds, both fixed.** The clean-out button now only breaks down gear that is better at nothing (it could have broken real upgrades), and the guardian retry keeps all your blessings and extra Tonics (it had cut them to 12). Also fixed: arrows only on the last wave, a monster-arrow colour of its own, a stale equip note, a capped talent count, plainer spoken numbers, and the talent tree's taken and can-take styles, which had never shown.
- **Automated checks:** 122.

## Lanternfall 2.7 (December 20): the Sootwing and a clearer game

- **Sootwing (floor 42 and below):** circles at a distance, shows a dashed orange line with an arrowhead for 0.85 s, then swoops along it once and rests (with "resting" over it) for 0.8 s. The swoop hurts at most once and stops at a pillar or wall. Two a wave at most; it can't be Splitting. Its line is drawn above the dark and goes white in high contrast.
- **Clearer help:** How to play now covers talents, Feats, the Daily lantern, falling and guardian retries, the clean-out button and the edge arrows.
- **Edge arrows:** labels are at least 14 px; arrows that would overlap become one ("2 monsters"); on a phone held sideways they stay above the thumb controls.
- **Screen readers:** the run summary's lines are the dialog's description, so they're read with it, and the spoken line no longer repeats the title. A new hero also sees the welcome (with the Quick Lens) as a note at camp.
- **Plan check (Fable):** don't reuse the Silt Eel's "under the floor" flag; one hit per swoop instead of the usual touch damage; no knockback or crowd-pushing off the shown line; a pillar ends the swoop; the swoop length fits the distance; floors 1 to 41 and every daily floor (dailies stop at 33) are unchanged; "Sootwing" picked over "Ashwing".
- **Testers: nothing serious.** Fixed: How to play now describes the daily lantern and the clean-out button correctly; a Sootwing next to a pillar no longer cancels its own swoop (a tiny rounding overlap counted as a bump, which also affected the Shellback's charge); the line is a warning orange with a dark edge and stops exactly at walls; "resting" is larger and drawn above the dark; it shows its line a little longer and circles closer on a phone held sideways; edge-arrow labels stay on screen; the brazier pointer also keeps clear of the thumb controls; the summary's list reads as separate sentences. Bot runs on floors 43 and 46 cleared about as often as before.
- **Automated checks:** 125.

## Lanternfall 2.8 (December 20): guardian records

- **Best times:** each guardian fight is timed from the moment it can be hit to its defeat. The fastest win is kept per floor and per difficulty (Gentle, Normal, Hard), because the same guardian is much tougher on floor 30 than on floor 5.
- **Where it shows:** the guardian's banner and spoken line say the time and whether it is a new record (and by how much); the run summary lists records set that run; the Journal shows the best times for the current difficulty, deepest floors first.
- **Fair clock:** it only runs while the game runs (pauses and menus add nothing); a tie isn't a record; a guardian that falls in the same moment you do doesn't count; daily runs never have guardians.
- **Thumb buttons:** on a phone held sideways, edge arrows (braziers, lamps, last monsters) are moved out from under the thumb-button block, on whichever side it is; a monster hidden under the buttons gets an arrow too.
- **Daily lantern text:** now says its floors are near your deepest floor (never past floor 33), with the same halls for every hero at that depth that day.
- **Plan check (Fable):** records keyed by floor and difficulty (not just by guardian); difficulty stamped when the guardian appears; bad saved times are dropped, never clamped; folded into the existing banner and spoken line so nothing gets lost; going back to an older version would lose records (accepted, they are only for fun).
- **Tester: nothing serious.** Fixed: arrows now avoid the real thumb-button block (read from the page, so it also works upright, with safe areas and left-handed), move sideways when there is no room above, and put their label above them; no "NaN" on a very long first fight; "best" instead of "record" when you didn't beat it; the spoken line also says "your first record here" or your best time; the Journal lists every difficulty that has a record; the summary names the difficulty when it isn't Normal; the daily text says "near your deepest floor (never past floor 33)".
- **Automated checks:** 127.

## Lanternfall 2.9 (December 20): the Weekly lantern

- **What it is:** from floor 7, a second challenge beside the daily: five floors near your deepest floor with two twists at once, the same halls for every hero at that depth for the whole week (Monday to Sunday, by the device's date). It pays 15 Glints the first time you light each floor that week and 25 more for all five, so up to 100 a week. It never changes your deepest floor, checkpoints or guardian records, and has no guardian floors.
- **Floors stay put:** the week's floors are fixed on your first weekly run of the week, so a deeper run mid-week doesn't move them.
- **One shared engine:** the daily's run object was generalised (how many floors, Glints per floor, bonus, name, a second twist), so every banner, HUD line, spoken line and summary reads from it. A fixed-seed fingerprint of a daily run (halls, lamp, every wave's monsters and positions) is byte-identical before and after.
- **Plan check (Fable):** the week is saved as its Monday's date (so the clock-moved-back guard works) and only gets a "W" in the seed; the daily keeps its own Feat; the run ends after the last of its own floors; Glints never pass the cap; hidden until floor 7 so new heroes aren't sent past the first guardian with two twists.
- **Difficulty:** a robot played all ten twist pairs: a mid-geared hero cleared every floor of every pair, and a weak hero (plain gear, level 22) cleared 49 of 50 floors.
- **Tester: nothing serious.** Fixed: the camp card showed last week's floors on a new week until the first weekly run; clearer Treasure and "no Glints this run" wording. Going back to an older version and forward again within a week would pay the weekly again (accepted).
- **Automated checks:** 128.

## Lanternfall 3.0 (December 20): the Great Bellows

- **Where:** from floor 45, the guardian that would be the Silt Eel (floors 45, 70, 95 …) is the Great Bellows. Floors 5 to 40 keep their guardians; dailies and the weekly lantern never have guardians.
- **Inhale:** a dashed circle appears around it and it draws you in at half your own speed for 1.6 s (never during a dash, never into its body); when the circle fills, a gust hits inside it once.
- **Exhale:** it locks onto where you stand and shows a dashed cone (about 60°, 380 px) for 0.9 s; then one blast of embers, and two small fire patches along the cone for 3 s.
- **Cinders:** four falling cinders (six when angry) land on and around you one after another, each with a warning circle; one cast hurts at most once.
- **Angry below 40% Life:** "Roars!", moves come faster, the cone widens to about 70° and its warning lengthens to 1.1 s so it can still be walked out of.
- **Fair play:** the cone is drawn exactly where it hits; every move can be dashed through; pillars don't block the blast; old Silt Eel best times on its floors are cleared once.
- **Plan check (Fable):** its own move picker (otherwise it would borrow the Wick Warden's); a gentle half-speed pull instead of the Bellwright's chain; one shared hit for staggered cinders; the cone test matches the drawn wedge; a fairer angry cone; the robot learned to step out of cones.
- **Balance (robot, floor 45, modest gear):** it won 23 of 24 fights across all three weapons, after its cooldowns were shortened and its cinders and blast strengthened (a first version was too easy). The robot dodges perfectly, so people will find it harder.
- **Tester: nothing serious.** Fixed: gentler, later-starting fire patches; a doubled pair of eyes; clearer spoken and Journal lines; the warning tip now says "dashed shapes".
- **Automated checks:** 129.

## Lanternfall 3.1 (December 20): small polish

- After a daily or weekly run, "Back to camp" (and Escape or B) puts focus on that lantern's button, so a controller or keyboard player can go again at once. Normal runs still land on Descend.
- Treasure now reads "A chest opens on every floor that pays you Glints."
- The Dim twist's spoken line says "No change while High contrast is on." when it doesn't apply.
- **Plan check (Fable):** do it in leaveRunScreen (the camp's own focus restore would have dropped it); leave "Spend talent points" going to Talents; keep the banner short.
- **Tester: nothing serious.**
- **Automated checks:** 130.

## Lanternfall 3.2 (December 20): notched phones and the Ashdigger
- **Notch-safe pointers:** the edge pointers (last monsters, wayside lamp, unlit braziers) read the phone's real safe-area insets and stay clear of the notch, the rounded corners and the home bar. The lamp and brazier labels are kept on screen too.
- **The Ashdigger (floor 47 and below):** walks in, sinks into the floor, and a dashed circle appears where you stood. It tunnels there under the floor (dusty ripples, can't be hit), bursts out in the middle of the circle after 1.1 seconds (one hit if you are still inside), then sits dazed for a second: the time to hit it. Two a wave at most. It doesn't touch-hurt while under or dazed.
- Testers found nothing serious. Small fixes from them: edge pointers also stay below the Life bars and the Pause button; a Blade swing, a lunge or a chime ring no longer counts a buried Ashdigger as hit; the "dazed" and "resting" labels sit above an elite's name; a first-time tip explains the Ashdigger.
- Daily runs are unchanged (checked against the old version's fingerprint).



## Lanternfall 3.3 (December 20): the Threadwright
- **A new guardian on floor 55** (and every 25 floors after), in Mother Mire's place on the deep floors. It lays rows of dashed threads across the hall with one gap, then they flare: stand in the gap or step out of the row. It spins sticky webs that slow you, calls two Ashdiggers below 60% and again below 30% Life, and below 40% its rows cross both ways.
- One weave hurts at most once. Old Mother Mire times on its floors are cleared once.
- Robot players at mid gear won 22 of 24 fights on floor 55. Testers then asked for a rename (the first name was too close to another game's boss) and fairer walls: the gap in a row is now always one row from yours, called Ashdiggers come from the middle of the hall, and the warning lines are thicker.

## Lanternfall 3.4 (December 20): the Starless Vaults and Twinwicks
- **A new region from floor 61, the Starless Vaults**, with violet-blue floors.
- **Twinwicks:** pairs of sparks circling each other, joined by a crackling line that hurts to walk through (a dash is safe). Beat either spark to break the line.
- Testers found nothing serious. Small fixes from them: clearer wording ("keep out of the line"), a dark edge on the arriving line, the line hurts exactly where it is drawn, slowing either spark slows the pair, and pairs never start squashed against a wall.
- Daily runs are unchanged (checked against the old version's fingerprint).

## Lanternfall 3.5 (December 20): the Pale Astronomer
- **A new guardian on floor 60** (and every 25 floors after), in the Wick Warden's place deep down. Its starfall is a new kind of warning: bright circles marked "safe", and starlight falls everywhere else. It also sends quick lines of falling stars and calls a pair of Twinwicks as it weakens.
- Testers found nothing serious. Fixes from them: a first-time tip ("stand INSIDE a bright circle marked SAFE"), a warm danger colour that fills up everywhere outside the circles, a light "SAFE" label, circles kept clear of pillars and the Astronomer, a slightly kinder safe edge, a softer starfall hit, and a wider gap between the star lines.

## Lanternfall 3.6 (December 20): fairer deep floors
- **Past floor 50 monster damage grows more slowly** (2.5% a floor instead of 8%; Puffcap spores too), so one hit no longer takes a whole Life bar on floors 70 to 90. Monster Life grows as before, so guardian fights keep their length. Floors 1 to 50 and daily runs are unchanged.
- **Edge pointers** for braziers, the lamp and the last monsters no longer sit on top of each other.

## Lanternfall 3.7 (December 20): the Glass Pilgrim
- **A new guardian on floor 65** (and every 25 floors after), in the Bellwright's place deep down. It throws fans of glass shards and sets a pane of glass under you that bursts into shards (short lines show where they fly). As it weakens it splits into look-alikes: only the real one has a flame inside, hits on a copy do nothing, and a hit on the real one shatters them all. The screen reader says which side the real one is on.
- Testers found nothing serious. Fixes from them: figures stand on a flatter ring so they stay on screen on a sideways phone and never land on top of you by a wall, one huge hit brings only the deepest split, a darker hollow core for copies, no eye glints on any of the figures (they gave the real one away), shards with a red edge so they don't look like your own bolts, bolder pane lines, clearer wording ("Copy!", "get closest to it"), and the look-alike tip shows only once.
- Daily runs are unchanged (checked against the old version's fingerprint).

## Lanternfall 3.8 (December 20): the Gloam Tide
- **A new guardian on floor 75** (and every 25 floors after), in the Dimkeeper's place deep down. It darkens one side of the hall with a bright dashed line and a LIGHT label: cross the line before the dark side is hit. It sends two rings of dark water, each with one gap marked by bright ticks: walk through each gap in turn, or dash through. It calls two Sootwings as it weakens, and near the end a second dark side follows on the other axis.
- A tester's fixes: you are safe a few pixels past the line, an arrow beside you points to the light (so it shows even when the line is under the boss bar on a sideways phone), the second dark side gives the full 1.5 s, and a first-time tip for the rings. Robot Blade players were hit by rings that formed right on them, so a ring is harmless while it forms (standing right next to the Tide is safe from rings), its first gap shows before it rolls out, and rings are slower, softer and have wider gaps. Robots then won 21 of 24 (Blade 6, Sling 7, Rod 8), against 22 of 24 for the Dimkeeper there.
- Daily runs are unchanged (checked against the old version's fingerprint).

## Ideas for later
- Rounds are paused here at Adem's request (Dec 20). Next ideas: a guardian for the Great Bellows' deep floors (70, 95), more monsters for the Starless Vaults.
