# Lanternfall 2.1 plan (December 20)

Adem's ask after 2.0 went live: "Keep iterating, keep updating, keep just going." Built on a new branch and PR with a test copy. It doesn't go live until he says yes.

## 1. Fix the floor 35 wall (done, needs checks)
- **The problem:** a bot played the Bellwright at floor 35 with level 40 and Bright gear. Sling and Rod lost 7 of 8 fights, and Blade lost 3 of 8.
- **The cause:** over 90% of the damage came from the Toll. At floor 30 and deeper, each Toll sends 3 rings, and every ring could hit. Ranged fights last longer, so they took more Tolls.
- **The fix:** each Toll now hurts at most once, however many rings it sends, the same rule as the Silt Eel's brine fan.
- **The result:** every weapon won 8 of 8, in 30–50 s. The bot still never dashes through the rings, so a person who dodges takes less.

## 2. Daily lantern (a daily challenge)
- **One per day:** a short run of 3 floors, the same for everyone on the same day. The day's date picks the layouts and monsters (setSeed from a hash of the day).
- **Start floor:** max(1, deepest floor − 4), capped at 30. Daily runs never move checkpoints or the deepest floor.
- **One twist per day,** picked by date from:
  - **Swift halls:** every monster is Swift.
  - **Treasure:** a chest on every floor.
  - **Glass lantern:** you deal +50% damage and have −30% Life.
  - **Dim halls:** a smaller lantern light, never below 250 px, and less shrinking in high contrast.
  - **Crowded:** +40% monsters.
- **Reward:** the first daily run each day gives Glints: 10 per floor cleared, plus 15 for clearing all 3. Replays are allowed but give no Glints. XP and loot are normal.
- **Save:** `save.daily = { day: 'YYYY-MM-DD', done: bool, best: floorsCleared, streak }`, cleaned and clamped in cleanSave. The day uses the device's local date.
- **UI:**
  - a "Daily lantern" card on the Hero section: today's twist, whether today's run is done, and a button;
  - the run's HUD says "Daily lantern · floor 2 of 3";
  - the summary shows the reward.

## 3. Fifth guardian: The Snuffer (floor 25)
- **Who it is:** a tall, hooded keeper with a candle-snuffer cone for a head. It wants the halls dark. bossFor cycles over 5 guardians: Mire, Warden, Bellwright, Eel, Snuffer. The guardian floors are therefore 5 Mire, 10 Warden, 15 Bellwright, 20 Eel, 25 Snuffer, then round again.
- **Its arena:** the four corner braziers start unlit. Standing next to one for 1 s lights it. While 2 or more are lit, the Snuffer takes 25% more damage, shown in text on its bar ("exposed").
- **Its moves:**
  - **Snuff:** your lantern shrinks for 5 s, to 60% of normal, never below 200 px, with a visible countdown ring. Lit braziers keep their own light.
  - **Smoke:** 3 slow clouds drift toward you. Each has a dashed edge and burns over time.
  - **Wick lines:** 3 straight lines on the floor warn for 0.9 s, then flare up. They are static and don't spin.
  - **Below 40% Life:** it puts out one lit brazier every time it uses Snuff.
- **Accessibility:**
  - calm mode: no flicker;
  - high contrast: white edges;
  - the darkness never hides warning circles or lines, which are drawn on top of the dark layer;
  - say() announces "Your light shrinks" and "A brazier went out".

## 4. Bag sorting and a "new" mark
- **Sort:** Newest, Best first, or By kind. The choice is saved in settings.
- **"New" mark:** items picked up since you last opened the Bag show "New" in text. `it.nw = 1` is set on pickup and cleared when you leave the Bag section. validItem accepts nw.

## 5. Deeper floors look different
- **Floors 21–40:** the floor tint shifts to a drowned blue-green, named "The Sunken Halls" on the floor banner.
- **Floors 41 and deeper:** "The Ember Deeps", warm red-brown.
- **How:** only the floor drawing palette and the banner text change.

## Checks to add
- The Toll hurts once per volley.
- The daily is the same layout for the same day, and its reward is paid once a day.
- cleanSave clamps the daily save and gives the same result when run twice.
- A daily never moves checkpoints or the deepest floor.
- The Snuffer uses all its moves, braziers light and expose it, its moves are cleared when it is beaten, and the light never goes below the limit.
- Sort and "new" marks survive a reload.
- Nothing touches the companion's keys.
