# Lanternfall 2.6 plan: a smoother first hour

A tester played the first hour headless like a casual phone player (auto-attack, little dodging), 25 sessions. Findings: talent points pile up unspent (5–7 after the first run; players who skip camp stall at floor 6), empty Coat/Trinket/Art 2 slots stay empty with spares in the bag, the bag fills with junk in the first run, Mother Mire wins most first tries and a fall sends you back to floor 1, and about 28% of fight time is spent hunting the last 1–3 monsters.

## Changes
1. **Talent nudge.** The run summary says "You have N talent points to spend." with a button "Spend talent points" that closes the summary and opens camp on Talents. (No mid-run talent picking.)
2. **Fill empty slots at the end of a run.** When a run ends, an empty Coat or Trinket slot is filled with the best one in the bag (by itemScore), and an empty Art slot with an Art from the bag (a different Art from the other slot when possible). The summary lists what was put on ("Put on: Mossy coat (Coat), Wisps (Art 2)"). Never replaces something already worn. A new hero starts with the Quick Lens fitted to Art 1 when it fits (lensFits), instead of in the bag.
3. **Tidy the bag in one go.** In the Bag, a two-press button: "Break down gear weaker than what you wear (+N Glints)": weapons, coats and trinkets with a lower itemScore than the worn item of the same slot (a weapon counts only against the worn weapon), never Fabled, never new marks. Uses the existing breakDown.
4. **Try the guardian again.** When you fall on a guardian floor you have reached, the summary adds "Try <guardian> again" which starts a run on that floor. Checkpoints, best and Feats are unchanged (starting on a reached floor never raises best).
5. **Find the last monsters.** On a normal floor, when 3 or fewer monsters are left, any that are off screen get an edge arrow labelled "monster" (reusing the brazier pointer code), white in high contrast.
6. **Equip shows what changed.** Equipping an item from the Bag shows a short note at camp, also spoken: "Life 144 → 166 · Damage 10–14 → 12–17" (only the stats that changed, at most 3).

## Not changing
- Wave sizes and floor length (would change dailies and balance tests); maybe later.
- Saves: no new fields.

## Checks to add
- Summary offers Spend talent points when points wait, and the button opens Talents.
- End of run fills empty Coat/Trinket/Art slots, never replaces worn items, and the new hero's Quick Lens is fitted.
- The bulk break-down only takes weaker non-Fabled gear and pays the right Glints.
- Falling on floor 5 offers a retry that starts on floor 5; best and checkpoints don't change.
- Edge arrows draw for the last monsters without errors in calm and high contrast.
- Equip note lists changed stats.
