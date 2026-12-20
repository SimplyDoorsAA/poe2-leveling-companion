# Lanternfall 2.9 plan: the Weekly lantern

## What it is
- A second, longer challenge beside the Daily lantern: **five floors** near your deepest floor, with **two twists** at once, the same halls for every hero at that depth for the whole week (Monday to Sunday, the device's own date like the daily).
- Pays **15 Glints a floor** and **25 more** for all five, so up to **100 Glints a week**, paid floor by floor the first time each floor is lit that week. It never changes your deepest floor, checkpoints or guardian records, and it has no guardian floors.
- The camp shows a "Weekly lantern" card under the daily one: its two twists, its floors, what you've earned this week, and a button "Light this week's lantern" / "Play this week's again".
- If the device's date moves back to an earlier week than the saved one, it pays nothing (same guard as the daily).

## How (code)
- Generalise the daily run object instead of copying it: `R.daily` gains `kind` ('day' or 'week'), `n` (3 or 5), `per` (10 or 15), `bonus` (15 or 25), `name` ('Daily lantern' / 'Weekly lantern') and `twists` (one or two). Every place that says "3", "10", "15" or "Daily" reads these instead. `twist(k)` checks the list.
- The week key is the date of that week's Monday, written "W" + date, used in the floor and wave seeds exactly like the day string, so the daily's seeds don't change at all.
- Saved as `save.weekly = { week, paid, bonus, best }`, cleaned like `save.daily`.
- Weekly floors: five non-guardian floors from `clamp(best − 6, 1, 30)`.
- Two weekly twists: picked from the week key with hashNum, always two different ones; "Treasure" means a chest on every floor of your first paying run that week.
- startRun(floor, daily) gains a third mode: `startRun(null, 'week')`. The old `true` still means the daily.

## Not changed
- Daily seeds, payments and text; Feats (no new Feat, the count stays 16); guardian records; random numbers outside weekly runs.

## Tests
- Weekly run: five floors, two twists, 15 a floor + 25 bonus once per week, no double pay after reload, no pay for an earlier week, never changes best/checkpoints, same halls for the same week and depth, the daily still works exactly as before.
