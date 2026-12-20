# Lanternfall 3.0 plan: a guardian of the Ember Deeps, the Great Bellows

## Where
- From floor 45, the guardian that would be the Silt Eel (floors 45, 70, 95 …) is instead **the Great Bellows**. Floors 5 to 40 keep their guardians. Dailies and the weekly lantern never have guardian floors.

## What it does (three moves, each shown before it lands)
1. **Inhale:** a dashed warning circle (135 px) appears around it and it draws you in for 1.6 s (about 85 px a second, half your walking speed, nothing while you dash). When the circle fills, a gust hits anyone inside it, once. Walk or dash out.
2. **Exhale:** it locks onto where you are and shows a dashed cone (about 60°, 380 px long) for 0.9 s, then a blast of embers hits anyone inside, once, and leaves two small fire patches along the middle of the cone for 3 s.
3. **Cinders:** four falling cinders (six when angry) land with warning circles on and around you, one after another.
- Below 40% Life it gets angry like the other guardians (moves come faster) and its cone widens to about 70° with a longer warning (1.1 s).
- Stats like the Dimkeeper: Life 900, damage 19, slow walker; the bots must win 8 of 8 at floor 45 with matching gear, like the other guardians.

## Code
- `bossFor(f)`: 'bellows' replaces 'eel' when f ≥ 45. ENEMY, ABOUT, ENEMY_KEYS, the Journal's guardian list, drawEnemy (a round body with folds and a nozzle that points at you).
- The inhale gust and the cinders reuse the existing "warning circle, then one hit" zones. The cone is a new warning-zone shape that hits once if you're inside its angle and range.
- Guardian records already key by floor, so a floor-45 record set against the Silt Eel would now show under the Bellows (rare; accepted).
- No Feat (the count stays 16).

## Tests
- Floors 5–40 keep their guardians; floor 45 and 70 are the Bellows; each move shows its warning before it hurts; each hits at most once; dash avoids them; Journal lists it; no errors in high contrast.
