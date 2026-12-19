# Lanternfall — design notes

*An experiment: an AI designing and building a small action RPG from start to finish, inside the PoE 2 Leveling Companion. These notes record every decision and why.*

## The brief (from Adem, Dec 19 2026)
- "Can we create a mini path of exile 2 like game in app?" → picked: a new tab inside the companion.
- "This is an experiment to see how an AI can build its own game from start to finish. This will be all you… Take it as far as you can go taking inspiration from poe2."
- Hard rules: original (no Path of Exile names, classes, items, skills, areas, characters, art, sounds, UI look or lore); its own save, never touching the companion's progress; loads only when its tab opens; works on iPhone/iPad touch and an Xbox controller; pauses when you leave the tab; accessible; tested; nothing goes live without Adem's yes.

## What "inspired by the genre" means here
The genre ideas used are generic action-RPG staples: top-down fighting, loot with rarity tiers, levels, a talent tree you grow with points, skills you upgrade by slotting modifiers into them, a dodge, and short runs with bosses. Every name, monster, item, skill, place, picture and sound is invented for this game.

## Name and world
**Lanternfall.** Beneath a drowned town lie the Sunken Halls. Their lights went out one by one. You are a Lanternbearer: you carry the last flame down, floor by floor, relighting the halls and fighting what grew in the dark. Your lantern is your light radius on screen: the world is dark outside it.

## The loop (short runs)
1. **Camp** (menus): your hero, gear, skills, talents, settings.
2. **Descend**: each floor is a dark arena. Clear 2–3 waves, then a glowing stairwell appears. Step on it to go down.
3. **Bosses** every 5th floor. Beating one unlocks a checkpoint (start a run on floor 6, 11, …).
4. A run ends when you fall or choose to leave. You always keep XP, levels and every item you picked up. Nothing is lost on death — this is meant to be relaxing between real play sessions.
5. Floors keep going past 10 and get harder (endless depth, best depth recorded).

## Hero
- One hero, three **weapon styles** set by the weapon you hold: **Blade** (close arc swing), **Sling** (fast stones), **Rod** (slower piercing bolt). Switch any time by equipping another weapon.
- Stats: Life, Focus (spent by skills), Power (damage), Haste (attack speed), Crit, Ward (damage reduction), Stride (move speed), Mend (life regen).
- **Dash**: a short dodge with brief invulnerability, 1.2 s cooldown.
- **Tonics**: 3 healing charges, refilled at the start of each floor; monsters sometimes drop one.

## Skills: Skill Stones and Runes
Two skill buttons. Each holds a **Skill Stone**; each stone has **2 rune sockets**.
Stones (tags in brackets):
- **Cinder Orb** [projectile, area, fire] — slow orb that bursts.
- **Spinning Reel** [melee, area] — spin and hit everything around you.
- **Rime Ring** [area, cold] — expanding ring that chills (slows).
- **Lunge** [melee, movement] — dash forward, hurting along the path.
- **Wisp Pair** [summon] — two lantern wisps orbit and zap.
- **Thornseed** [trap, area] — plant a seed that bursts into thorns.
Runes (each says which tags it works with; a rune that doesn't fit shows "won't work here"):
- **Twin** (projectile/summon/trap: one more), **Wide** (area +40%), **Quick** (cooldown −25%), **Kindle** (adds burning), **Chill** (adds slow), **Thirst** (heal 3% of damage), **Force** (+35% damage, +20% Focus cost), **Echo** (repeats once, half damage).

## Loot
Rarity tiers, chosen to read for colour-blind players: each tier has its own **colour + word + pip count**, never colour alone (Okabe–Ito palette):
- **Common** — light grey, 1 pip, no bonuses.
- **Fine** — sky blue, 2 pips, 1–2 bonuses.
- **Heroic** — yellow, 3 pips, 3–4 bonuses.
- **Storied** — orange, 4 pips, a named item with a unique effect (6 of them).
Item types: weapon (Blade/Sling/Rod), coat, charm; plus Skill Stones, Runes and Tonics. Items scale with floor depth. Bag holds 24; extras can be **salvaged** into Embers, which buy a re-roll at camp. Walking over loot picks it up; a short label shows rarity and name.

## Talents
A small tree: one start node and three branches — **Iron** (life, ward, melee), **Wind** (haste, stride, crit, dash), **Ember** (power, focus, skills) — about 24 nodes with 3 big "keystone" nodes at the ends. One point per level; you can only take a node next to one you already have. Free reset at camp.

## Monsters (all original)
- **Mudling** — slow, tough walker.
- **Moth Flurry** — fast, weak, flutters.
- **Reed Archer** — keeps away and shoots darts.
- **Puffcap** — mushroom that bursts into a spore cloud when killed.
- **Shellback** — beetle that charges in straight lines; tough from the front.
- **Glowing elites** — any monster can be empowered with one trait (Swift, Burning, Stout, Splitting), shown by a written label above it.
Bosses:
- **Mother Mire** (floor 5) — a huge slime: lobs globs (warning circles), splits mudlings off at 2/3 and 1/3 life, slams.
- **The Wick Warden** (floor 10) — a candle knight: sweeping flame spokes, rings of embers, calls moths, speeds up below 30% life.
Past floor 10 the bosses return stronger, alternating.

## Controls
- **Touch**: left half of the play area = floating stick; right side = big buttons (Attack, Skill 1, Skill 2, Dash, Tonic). Attacks auto-aim at the nearest monster, so one thumb can move and one can fight.
- **Xbox controller**: left stick move, right stick aim (optional), A attack, X skill 1, Y skill 2, B dash, RB tonic, Start/Menu pause. In camp menus the D-pad moves between buttons, A presses, B goes back.
- **Keyboard**: WASD/arrows move, Space/J attack, K skill 1, L skill 2, Shift dash, Q tonic, Esc pause. While a run is on, these keys don't trigger the companion's shortcuts.

## Accessibility
- Text in menus uses the app's normal sizes; the in-run bars also show numbers.
- Colour-blind-safe rarity (colour + word + pips), warning circles have a dashed edge, not just a colour.
- **Reduced motion** (system setting or game setting): no screen shake, no flashes, fewer particles.
- **High contrast** option: brighter outlines on everything.
- Spoken-style updates for screen readers through a polite live region (level up, boss, loot, run over).
- Pause menu and every camp screen are ordinary buttons, reachable by keyboard and controller.

## Technical decisions
- **Separate file** `game/lanternfall.js`, loaded only the first time the Game tab opens. Cached for offline use after the first load. The companion page grows only by the tab button and an empty panel.
- **Separate save**: one storage key, `lanternfall_save_v1`, plus nothing else. The game never reads, writes or clears any `poe2_companion_*` key, and the companion's backups, sync codes, undo and "other tab" logic never see the game key. Tests prove this.
- Save is written on floor change, level-up, pickup (batched) and run end. A damaged save is kept aside as `lanternfall_save_v1_damaged` and the game starts fresh instead of crashing.
- Game logic (update) is separate from drawing, so tests can run it without a screen.
- The loop runs only while a run is on, the tab is showing and the page is visible. Leaving the tab, hiding the app or losing focus pauses it.
- Sound: tiny synthesized effects (Web Audio), own on/off switch, off until you first press Play (iPhone needs a tap to allow sound).
- Drawing: all art drawn in code on a canvas (shapes, gradients, light), sized to the screen and capped at 2× pixel density for speed.
