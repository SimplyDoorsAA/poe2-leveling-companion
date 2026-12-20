# Lanternfall 2.2 plan: the fifth guardian

2.1 is live as app 4.18.0. This round adds the guardian that was moved out of 2.1, and re-balances every guardian floor it shifts.

## 1. The Snuffer (floor 25, then every 25 floors)
- **Who it is:** a tall, hooded keeper with a candle-snuffer cone for a head. It wants the halls dark. Original design: no names or moves taken from Path of Exile. (Renamed from "the Snuffer" to "the Dimkeeper" after the originality check; its code key stays `snuffer`.)
- **Guardian order:** bossFor cycles over 5 guardians. Floors 5 Mire, 10 Warden, 15 Bellwright, 20 Eel, 25 Snuffer, then round again (30 Mire, 35 Warden, 40 Bellwright, 45 Eel, 50 Snuffer).
  - isBossFloor stays "every fifth floor", so dailies, checkpoints and the deepest floor are not affected.
  - A saved checkpoint is just a floor number, so old saves stay valid. Players who had reached floor 26+ will meet the Snuffer on floor 25 and different guardians from 30 on when they replay those floors.
- **Stats (before floor scaling):** r 38, Life 880, speed 50, damage 19, xp 320. Same floor scaling as the other guardians.
- **Its arena:** the four corner braziers start unlit, as on every guardian floor.
  - Standing within 70 px of an unlit brazier for 1 s lights it. A ring fills around it as you stand there, and it stays filled if you step away.
  - While 2 or more braziers are lit, the Snuffer takes 25% more damage. Its Life bar shows this in words ("Lit braziers: it takes more damage"), not by colour alone. The word "exposed" is not used.
- **Its moves (one at a time, like the other guardians):**
  - **Snuff:** your lantern shrinks for 5 s to 60% of its normal size, never below 200 px. A countdown ring shows around you. Lit braziers keep their own light. It can't be used again within 9 s.
  - **Smoke:** 3 slow clouds (speed 55, radius 46) drift toward you for 6 s. Each has a dashed edge and hurts a little every half second while you stand in it. At most 6 clouds at once.
  - **Wick lines:** 3 straight lines toward you warn for 0.9 s, then flare for 0.35 s. They don't spin. One volley hurts at most once (the "hits once" rule the Eel and Bellwright use).
  - **Below 40% Life:** each Snuff also puts out one lit brazier (the one nearest the Snuffer), so you have to relight it. Announced once when this starts, and every time a brazier goes out.
- **When it falls:** its smoke, lines and snuff end at once, and your light returns to normal.
- **Accessibility:**
  - calm mode: no flicker on the smoke or the countdown ring;
  - high contrast: white edges on smoke and lines;
  - warning lines and smoke are drawn on top of the dark layer, so the snuff never hides them;
  - spoken: "Your light shrinks", "A brazier went out", "You lit a brazier".
- **Journal and About text:** "Floor 25. Shrinks your light, sends drifting smoke and flaring lines. Light the corner braziers to make it take more damage."

## 2. Balance pass on the shifted guardian floors
- A bot plays every guardian floor from 25 to 50 with each weapon, with gear that a player would fairly have by then.
- Target: every weapon wins most tries on every guardian floor, like 2.1 (8 of 8 at floors 25 to 40).
- If a guardian walls a weapon at its new floor, fix the move that does it (like 2.1's Toll and spoke fixes), not by cutting its Life.

## 3. Small polish
- The How to play text and the camp Journal list the fifth guardian.
- Version 2.2.0 for the game, 4.19.0 for the app.

## Checks to add
- The guardian order is Mire, Warden, Bellwright, Eel, Snuffer from floor 5, and floor 25 is the Snuffer.
- Standing by a brazier for 1 s lights it, and 2 lit braziers make the Snuffer take 25% more damage.
- Snuff shrinks the light, never below 200, and it returns to normal after 5 s and when the Snuffer falls.
- Below 40% Life, a Snuff puts out a lit brazier.
- A volley of wick lines hurts once; smoke is capped at 6 clouds.
- The Snuffer uses all three moves in a long fight, and its moves are cleared when it is beaten.
- A daily never lands on a guardian floor; an old save with checkpoints still opens.
- The banned-words check covers the new text, and nothing touches the companion's keys.

## After the Fable plan check (6 high findings, all taken)
- bossFor is `['snuffer','mire','warden','bell','eel'][(f/5)%5]`; the old check that expected the Mire at floor 25 now expects the Snuffer.
- 'snuffer' is added to ENEMY_KEYS (so cleanSave keeps its Journal counts) and to the Journal's guardian list.
- Smoke has its own kind with one shared half-second gate, so overlapping clouds hurt at most twice a second.
- Unlit braziers, their fill rings and a "brazier" label are drawn on top of the dark layer, white in high contrast.
- The Snuffer has its own move list and drawing; its lines are their own beam type (fixed start point, a volley id and the hits-once rule).
- Brazier lighting only works on the Snuffer's floor; its low phase uses its own flag; the bar text is in the guardian bar; the 25% is applied in hitEnemy; snuff state lives on the run and resets on the next floor and when it falls; the snuffed light is simply 200; "Your light shrinks" is spoken at most once every 10 s.

## After the testers
- Renamed to the Dimkeeper; braziers inset 160 px on its floor and worth 40%; smoke fill under the bodies, a 0.6 s arm time, at most 3 clouds before it stops making more; off-screen brazier pointers; low-phase bar text; spoken cues; its own Snuff sound.
